import { beforeAll, describe, expect, it } from "bun:test";
import {
  bytesToHex,
  computePubKeyHash,
  generateIdentityKeypair,
  hexToBytes,
  openForIdentity,
  sealForIdentity,
  sign,
  SignedAuthMessages,
  solveInboxPow,
  toAgreementPublic,
} from "@toku/crypto";
import app from "../src/app";
import { connectRedis } from "../src/redis";

const utf8 = new TextEncoder();
const decode = new TextDecoder();

let ipCounter = 10;
function nextTestIp() {
  return `10.98.${Math.floor(ipCounter / 250)}.${(ipCounter++ % 250) + 1}`;
}

function testRequest(
  path: string,
  options: RequestInit = {},
  ip = nextTestIp()
) {
  const headers = new Headers(options.headers);
  if (!headers.has("x-forwarded-for")) {
    headers.set("x-forwarded-for", ip);
  }
  return app.request(path, { ...options, headers });
}

function signPayload(
  kp: ReturnType<typeof generateIdentityKeypair>,
  message: string
) {
  return bytesToHex(
    sign({
      identityPriv: kp.privateKey,
      message: Uint8Array.from(utf8.encode(message)),
    })
  );
}

beforeAll(async () => {
  await connectRedis();
});

describe("Signed @handle Directory & Anonymous Inbox (/v1/api/handles, /v1/api/inbox)", () => {
  it("claims unique signed @handles, resolves identity & conflicts, and handles renames cleanly", async () => {
    const owner = generateIdentityKeypair();
    const rival = generateIdentityKeypair();
    const ownerHash = await computePubKeyHash(owner.publicKey);
    const rivalHash = await computePubKeyHash(rival.publicKey);

    const suffix = Math.floor(Math.random() * 1_000_000)
      .toString(36)
      .padStart(4, "0");
    const handleA = `snigdha_${suffix}`;
    const handleB = `vutu_${suffix}`;

    const ts1 = Date.now();
    const claimRes = await testRequest("/v1/api/handles", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(owner.publicKey),
        timestamp: ts1,
        signatureHex: signPayload(
          owner,
          SignedAuthMessages.claimHandle(ownerHash, handleA, ts1)
        ),
        handle: handleA,
        displayName: "Snigdha",
        bio: "Ask anything",
      }),
    });
    expect(claimRes.status).toBe(200);
    const claimJson = await claimRes.json();
    expect(claimJson.data.handle).toBe(handleA);
    expect(claimJson.data.pubKeyHash).toBe(ownerHash);
    expect(claimJson.data.senderSalt).toBeUndefined();

    // Rival cannot steal claimed handle
    const tsRival = Date.now();
    const conflictRes = await testRequest("/v1/api/handles", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(rival.publicKey),
        timestamp: tsRival,
        signatureHex: signPayload(
          rival,
          SignedAuthMessages.claimHandle(rivalHash, handleA, tsRival)
        ),
        handle: handleA,
      }),
    });
    expect(conflictRes.status).toBe(409);

    // Lookup by handle & by identity work cleanly
    const lookupRes = await testRequest(`/v1/api/handles/${handleA}`);
    expect(lookupRes.status).toBe(200);
    const lookupJson = await lookupRes.json();
    expect(lookupJson.data.xPubHex).toBe(
      bytesToHex(toAgreementPublic(owner.publicKey))
    );

    // Rename releases old handle and binds new handle
    const tsRename = Date.now();
    const renameRes = await testRequest("/v1/api/handles", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(owner.publicKey),
        timestamp: tsRename,
        signatureHex: signPayload(
          owner,
          SignedAuthMessages.claimHandle(ownerHash, handleB, tsRename)
        ),
        handle: handleB,
        displayName: "Snigdha",
      }),
    });
    expect(renameRes.status).toBe(200);

    const oldLookup = await testRequest(`/v1/api/handles/${handleA}`);
    expect(oldLookup.status).toBe(404);

    const byId = await testRequest(`/v1/api/handles/by-identity/${ownerHash}`);
    expect(byId.status).toBe(200);
    const byIdJson = await byId.json();
    expect(byIdJson.data.handle).toBe(handleB);

    // Release
    const tsRel = Date.now();
    const relRes = await testRequest(`/v1/api/handles/${handleB}`, {
      method: "DELETE",
      headers: {
        "x-toku-pub": bytesToHex(owner.publicKey),
        "x-toku-ts": String(tsRel),
        "x-toku-sig": signPayload(
          owner,
          SignedAuthMessages.releaseHandle(ownerHash, handleB, tsRel)
        ),
      },
    });
    expect(relRes.status).toBe(200);
  });

  it("verifies Hashcash PoW, auto-sweeps sealed questions, enforces blocklist, and delivers encrypted anonymous replies", async () => {
    const owner = generateIdentityKeypair();
    const ownerHash = await computePubKeyHash(owner.publicKey);
    const handle = `deep_${Math.floor(Math.random() * 1_000_000).toString(36)}`;
    const senderIp = nextTestIp();

    const tsClaim = Date.now();
    const claimRes = await testRequest("/v1/api/handles", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(owner.publicKey),
        timestamp: tsClaim,
        signatureHex: signPayload(
          owner,
          SignedAuthMessages.claimHandle(ownerHash, handle, tsClaim)
        ),
        handle,
        displayName: "Deep",
      }),
    });
    expect(claimRes.status).toBe(200);
    const ownerCard = (await claimRes.json()).data;

    // Visitor prepares throwaway reply keypair and encrypts question locally
    const visitorReplyKp = generateIdentityKeypair();
    const visitorReplyXPub = toAgreementPublic(visitorReplyKp.publicKey);
    const visitorReplyHash = await computePubKeyHash(visitorReplyKp.publicKey);

    const questionPayload = JSON.stringify({
      q: "are you a goru?",
      replyXPubHex: bytesToHex(visitorReplyXPub),
      replyPubKeyHash: visitorReplyHash,
      ts: Date.now(),
    });

    const sealedQuestion = await sealForIdentity({
      recipientXPub: hexToBytes(ownerCard.xPubHex),
      plaintext: Uint8Array.from(utf8.encode(questionPayload)),
    });
    const ciphertextHex = bytesToHex(sealedQuestion.ciphertext);

    const chalRes = await testRequest(
      `/v1/api/inbox/${handle}/challenge`,
      {},
      senderIp
    );
    expect(chalRes.status).toBe(200);
    const challenge = (await chalRes.json()).data;

    const solved = await solveInboxPow({
      challengeId: challenge.challengeId,
      handle,
      ciphertextHex,
      difficultyBits: challenge.difficultyBits,
    });

    const submitBody = {
      challengeId: challenge.challengeId,
      powNonce: solved.nonce,
      ephemeralPubHex: bytesToHex(sealedQuestion.ephemeralPub),
      ivHex: bytesToHex(sealedQuestion.iv),
      ciphertextHex,
    };

    const submitRes = await testRequest(
      `/v1/api/inbox/${handle}/questions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submitBody),
      },
      senderIp
    );
    expect(submitRes.status).toBe(201);

    // Reusing the same single-use challenge must fail
    const replayRes = await testRequest(
      `/v1/api/inbox/${handle}/questions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(submitBody),
      },
      senderIp
    );
    expect(replayRes.status).toBe(400);

    // Owner fetches and atomically sweeps questions (?sweep=1)
    const tsList = Date.now();
    const listRes = await testRequest(
      `/v1/api/inbox/${handle}/questions?sweep=1`,
      {
        headers: {
          "x-toku-pub": bytesToHex(owner.publicKey),
          "x-toku-ts": String(tsList),
          "x-toku-sig": signPayload(
            owner,
            SignedAuthMessages.listInboxQuestions(ownerHash, handle, tsList)
          ),
        },
      }
    );
    expect(listRes.status).toBe(200);
    const questions = (await listRes.json()).data;
    expect(questions).toHaveLength(1);
    const qItem = questions[0];
    expect(qItem.senderTag).toHaveLength(24);

    // Second fetch shows buffer was wiped by sweep=1
    const tsList2 = Date.now();
    const emptyRes = await testRequest(`/v1/api/inbox/${handle}/questions`, {
      headers: {
        "x-toku-pub": bytesToHex(owner.publicKey),
        "x-toku-ts": String(tsList2),
        "x-toku-sig": signPayload(
          owner,
          SignedAuthMessages.listInboxQuestions(ownerHash, handle, tsList2)
        ),
      },
    });
    expect(emptyRes.status).toBe(200);
    expect((await emptyRes.json()).data).toHaveLength(0);

    // Owner decrypts question and sends encrypted reply to visitor's throwaway replyPubKeyHash
    const openedQuestionBytes = await openForIdentity({
      recipientPriv: owner.privateKey,
      ephemeralPub: hexToBytes(qItem.ephemeralPubHex),
      iv: hexToBytes(qItem.ivHex),
      ciphertext: hexToBytes(qItem.ciphertextHex),
    });
    const parsedQ = JSON.parse(decode.decode(openedQuestionBytes));
    expect(parsedQ.q).toBe("are you a goru?");
    expect(parsedQ.replyPubKeyHash).toBe(visitorReplyHash);

    const sealedReply = await sealForIdentity({
      recipientXPub: hexToBytes(parsedQ.replyXPubHex),
      plaintext: Uint8Array.from(
        utf8.encode(
          JSON.stringify({
            a: "han r tui loru",
            handle,
            repliedAt: Date.now(),
          })
        )
      ),
    });
    const replyCipherHex = bytesToHex(sealedReply.ciphertext);
    const tsReply = Date.now();
    const replyRes = await testRequest(`/v1/api/inbox/${handle}/reply`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(owner.publicKey),
        timestamp: tsReply,
        signatureHex: signPayload(
          owner,
          SignedAuthMessages.sendInboxReply(
            ownerHash,
            handle,
            parsedQ.replyPubKeyHash,
            replyCipherHex,
            tsReply
          )
        ),
        recipientHash: parsedQ.replyPubKeyHash,
        ephemeralPubHex: bytesToHex(sealedReply.ephemeralPub),
        ivHex: bytesToHex(sealedReply.iv),
        ciphertextHex: replyCipherHex,
      }),
    });
    expect(replyRes.status).toBe(201);

    // Wrong key cannot read visitor's reply dead-drop
    const intruder = generateIdentityKeypair();
    const tsBadRead = Date.now();
    const badReadRes = await testRequest(
      `/v1/api/inbox/replies/${visitorReplyHash}`,
      {
        headers: {
          "x-toku-pub": bytesToHex(intruder.publicKey),
          "x-toku-ts": String(tsBadRead),
          "x-toku-sig": signPayload(
            intruder,
            SignedAuthMessages.readInboxReplies(
              await computePubKeyHash(intruder.publicKey),
              tsBadRead
            )
          ),
        },
      }
    );
    expect(badReadRes.status).toBe(403);

    // Visitor reads, sweeps, and decrypts reply with throwaway keypair
    const tsRead = Date.now();
    const visitorReadRes = await testRequest(
      `/v1/api/inbox/replies/${visitorReplyHash}?sweep=1`,
      {
        headers: {
          "x-toku-pub": bytesToHex(visitorReplyKp.publicKey),
          "x-toku-ts": String(tsRead),
          "x-toku-sig": signPayload(
            visitorReplyKp,
            SignedAuthMessages.readInboxReplies(visitorReplyHash, tsRead)
          ),
        },
      }
    );
    expect(visitorReadRes.status).toBe(200);
    const replies = (await visitorReadRes.json()).data;
    expect(replies).toHaveLength(1);

    const openedReply = await openForIdentity({
      recipientPriv: visitorReplyKp.privateKey,
      ephemeralPub: hexToBytes(replies[0].ephemeralPubHex),
      iv: hexToBytes(replies[0].ivHex),
      ciphertext: hexToBytes(replies[0].ciphertextHex),
    });
    expect(JSON.parse(decode.decode(openedReply)).a).toBe("han r tui loru");

    // Owner blocks senderTag; subsequent PoW submission from same IP is rejected with 403
    const tsBlock = Date.now();
    const blockRes = await testRequest(`/v1/api/inbox/${handle}/block`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(owner.publicKey),
        timestamp: tsBlock,
        signatureHex: signPayload(
          owner,
          SignedAuthMessages.blockInboxSender(
            ownerHash,
            handle,
            qItem.senderTag,
            tsBlock
          )
        ),
        senderTag: qItem.senderTag,
      }),
    });
    expect(blockRes.status).toBe(200);

    const chal2 = (
      await (
        await testRequest(`/v1/api/inbox/${handle}/challenge`, {}, senderIp)
      ).json()
    ).data;
    const solved2 = await solveInboxPow({
      challengeId: chal2.challengeId,
      handle,
      ciphertextHex,
      difficultyBits: chal2.difficultyBits,
    });
    const blockedRes = await testRequest(
      `/v1/api/inbox/${handle}/questions`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: chal2.challengeId,
          powNonce: solved2.nonce,
          ephemeralPubHex: bytesToHex(sealedQuestion.ephemeralPub),
          ivHex: bytesToHex(sealedQuestion.iv),
          ciphertextHex,
        }),
      },
      senderIp
    );
    expect(blockedRes.status).toBe(403);
  });
});
