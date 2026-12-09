import { beforeAll, describe, expect, it } from "bun:test";
import {
  bytesToHex,
  computePubKeyHash,
  derivePairingLookupHash,
  generateIdentityKeypair,
  generatePairingCode,
  hexToBytes,
  openForIdentity,
  openPairingPayload,
  sealForIdentity,
  sealPairingPayload,
  sign,
  SignedAuthMessages,
} from "@toku/crypto";
import { RedisKeys } from "@toku/redis";
import app from "../src/app";
import { connectRedis, redis } from "../src/redis";

const utf8 = new TextEncoder();
const decoder = new TextDecoder();

let testIpCounter = 100;
function nextTestIp() {
  return `10.99.${Math.floor(testIpCounter / 250)}.${(testIpCounter++ % 250) + 1}`;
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

async function registerIdentity(
  kp: ReturnType<typeof generateIdentityKeypair>,
  ip = nextTestIp()
) {
  const pubKeyHash = await computePubKeyHash(kp.publicKey);
  const timestamp = Date.now();
  const msg = utf8.encode(
    SignedAuthMessages.registerIdentity(pubKeyHash, timestamp)
  );
  const sig = sign({
    identityPriv: kp.privateKey,
    message: Uint8Array.from(msg),
  });

  const res = await testRequest(
    "/v1/api/identities",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        identityPubHex: bytesToHex(kp.publicKey),
        timestamp,
        signatureHex: bytesToHex(sig),
      }),
    },
    ip
  );

  return { res, pubKeyHash };
}

beforeAll(async () => {
  await connectRedis();
});

describe("Identity Directory & Cross-Device Invites API", () => {
  describe("/v1/api/identities", () => {
    it("registers and resolves a peer public key card", async () => {
      const bob = generateIdentityKeypair();
      const { res, pubKeyHash } = await registerIdentity(bob);

      expect(res.status).toBe(201);
      const createJson = await res.json();
      expect(createJson.success).toBe(true);
      expect(createJson.data.pubKeyHash).toBe(pubKeyHash);

      const getRes = await testRequest(`/v1/api/identities/${pubKeyHash}`);
      expect(getRes.status).toBe(200);
      const getJson = await getRes.json();
      expect(getJson.data.identityPubHex).toBe(bytesToHex(bob.publicKey));
      expect(getJson.data.xPubHex).toHaveLength(64);

      await redis.client.del(RedisKeys.identity(pubKeyHash));
    });

    it("rejects invalid Ed25519 signature or stale timestamp (401)", async () => {
      const alice = generateIdentityKeypair();
      const imposter = generateIdentityKeypair();
      const aliceHash = await computePubKeyHash(alice.publicKey);
      const timestamp = Date.now();

      const badSig = sign({
        identityPriv: imposter.privateKey,
        message: Uint8Array.from(
          utf8.encode(SignedAuthMessages.registerIdentity(aliceHash, timestamp))
        ),
      });

      const badSigRes = await testRequest("/v1/api/identities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identityPubHex: bytesToHex(alice.publicKey),
          timestamp,
          signatureHex: bytesToHex(badSig),
        }),
      });
      expect(badSigRes.status).toBe(401);

      const staleTs = Date.now() - 120_000;
      const staleSig = sign({
        identityPriv: alice.privateKey,
        message: Uint8Array.from(
          utf8.encode(SignedAuthMessages.registerIdentity(aliceHash, staleTs))
        ),
      });
      const staleRes = await testRequest("/v1/api/identities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identityPubHex: bytesToHex(alice.publicKey),
          timestamp: staleTs,
          signatureHex: bytesToHex(staleSig),
        }),
      });
      expect(staleRes.status).toBe(401);
    });
  });

  describe("/v1/api/invites/pairing", () => {
    it("creates a single-use pairing drop, claims & decrypts it once, then deletes it", async () => {
      const code = generatePairingCode();
      const payload = JSON.stringify({
        token: "dm_pair_token_01",
        isDm: true,
        secret: "frag_secret_123",
      });
      const sealed = await sealPairingPayload({
        code,
        plaintext: Uint8Array.from(utf8.encode(payload)),
      });

      const createRes = await testRequest("/v1/api/invites/pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lookupHash: sealed.lookupHash,
          ciphertextHex: sealed.ciphertextHex,
          ivHex: sealed.ivHex,
          saltHex: sealed.saltHex,
          ttlSeconds: 300,
        }),
      });
      expect(createRes.status).toBe(201);

      // Duplicate pairing lookup hash is rejected with 409
      const dupRes = await testRequest("/v1/api/invites/pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lookupHash: sealed.lookupHash,
          ciphertextHex: sealed.ciphertextHex,
          ivHex: sealed.ivHex,
          saltHex: sealed.saltHex,
        }),
      });
      expect(dupRes.status).toBe(409);

      const claimRes = await testRequest("/v1/api/invites/pairing/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lookupHash: sealed.lookupHash }),
      });
      expect(claimRes.status).toBe(200);
      const claimJson = await claimRes.json();

      const decrypted = await openPairingPayload({
        code,
        saltHex: claimJson.data.saltHex,
        ivHex: claimJson.data.ivHex,
        ciphertextHex: claimJson.data.ciphertextHex,
      });
      expect(decoder.decode(decrypted)).toBe(payload);

      // Single-use atomic GETDEL removes key immediately
      const secondClaimRes = await testRequest(
        "/v1/api/invites/pairing/claim",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lookupHash: sealed.lookupHash }),
        }
      );
      expect(secondClaimRes.status).toBe(404);
    });

    it("rate-limits pairing claim brute-force attempts at 5 req/min per IP", async () => {
      const attackerIp = `10.91.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250) + 1}`;
      const missingHash = await derivePairingLookupHash("ABCDEF");

      for (let i = 0; i < 5; i++) {
        const res = await testRequest(
          "/v1/api/invites/pairing/claim",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lookupHash: missingHash }),
          },
          attackerIp
        );
        expect(res.status).toBe(404);
      }

      const throttled = await testRequest(
        "/v1/api/invites/pairing/claim",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ lookupHash: missingHash }),
        },
        attackerIp
      );
      expect(throttled.status).toBe(429);
    });
  });

  describe("/v1/api/invites/direct", () => {
    it("delivers an encrypted in-app invite end-to-end and acknowledges it", async () => {
      const alice = generateIdentityKeypair();
      const bob = generateIdentityKeypair();

      const aliceReg = await registerIdentity(alice);
      const bobReg = await registerIdentity(bob);
      const bobCard = (await bobReg.res.json()).data;

      const invitePayload = JSON.stringify({
        token: "rm_direct_invite_99",
        isDm: false,
        secret: "room_secret_key_xyz",
      });

      const sealed = await sealForIdentity({
        recipientXPub: Uint8Array.from(hexToBytes(bobCard.xPubHex)),
        plaintext: Uint8Array.from(utf8.encode(invitePayload)),
      });
      const ciphertextHex = bytesToHex(sealed.ciphertext);
      const sendTs = Date.now();
      const sendSig = sign({
        identityPriv: alice.privateKey,
        message: Uint8Array.from(
          utf8.encode(
            SignedAuthMessages.sendDirectInvite(
              bobReg.pubKeyHash,
              ciphertextHex,
              sendTs
            )
          )
        ),
      });

      const sendRes = await testRequest("/v1/api/invites/direct", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipientHash: bobReg.pubKeyHash,
          senderIdentityPubHex: bytesToHex(alice.publicKey),
          ephemeralPubHex: bytesToHex(sealed.ephemeralPub),
          ivHex: bytesToHex(sealed.iv),
          ciphertextHex,
          timestamp: sendTs,
          signatureHex: bytesToHex(sendSig),
        }),
      });
      expect(sendRes.status).toBe(201);
      const { inviteId } = (await sendRes.json()).data;

      // Imposter cannot read Bob's inbox
      const listTs = Date.now();
      const wrongListSig = sign({
        identityPriv: alice.privateKey,
        message: Uint8Array.from(
          utf8.encode(
            SignedAuthMessages.listDirectInvites(bobReg.pubKeyHash, listTs)
          )
        ),
      });
      const unauthListRes = await testRequest("/v1/api/invites/direct", {
        headers: {
          "x-toku-pub": bytesToHex(bob.publicKey),
          "x-toku-ts": String(listTs),
          "x-toku-sig": bytesToHex(wrongListSig),
        },
      });
      expect(unauthListRes.status).toBe(401);

      // Bob fetches and decrypts his invite locally
      const bobListSig = sign({
        identityPriv: bob.privateKey,
        message: Uint8Array.from(
          utf8.encode(
            SignedAuthMessages.listDirectInvites(bobReg.pubKeyHash, listTs)
          )
        ),
      });
      const listRes = await testRequest("/v1/api/invites/direct", {
        headers: {
          "x-toku-pub": bytesToHex(bob.publicKey),
          "x-toku-ts": String(listTs),
          "x-toku-sig": bytesToHex(bobListSig),
        },
      });
      expect(listRes.status).toBe(200);
      const { invites } = (await listRes.json()).data;
      expect(invites).toHaveLength(1);
      expect(invites[0].senderHash).toBe(aliceReg.pubKeyHash);

      const openedBytes = await openForIdentity({
        recipientPriv: bob.privateKey,
        ephemeralPub: Uint8Array.from(hexToBytes(invites[0].ephemeralPubHex)),
        iv: Uint8Array.from(hexToBytes(invites[0].ivHex)),
        ciphertext: Uint8Array.from(hexToBytes(invites[0].ciphertextHex)),
      });
      expect(decoder.decode(openedBytes)).toBe(invitePayload);

      // Bob acknowledges invite -> O(1) HDEL eviction
      const ackTs = Date.now();
      const ackSig = sign({
        identityPriv: bob.privateKey,
        message: Uint8Array.from(
          utf8.encode(
            SignedAuthMessages.ackDirectInvite(
              bobReg.pubKeyHash,
              inviteId,
              ackTs
            )
          )
        ),
      });
      const ackRes = await testRequest(`/v1/api/invites/direct/${inviteId}`, {
        method: "DELETE",
        headers: {
          "x-toku-pub": bytesToHex(bob.publicKey),
          "x-toku-ts": String(ackTs),
          "x-toku-sig": bytesToHex(ackSig),
        },
      });
      expect(ackRes.status).toBe(200);

      // Re-list confirms inbox is empty
      const verifyListRes = await testRequest("/v1/api/invites/direct", {
        headers: {
          "x-toku-pub": bytesToHex(bob.publicKey),
          "x-toku-ts": String(listTs),
          "x-toku-sig": bytesToHex(bobListSig),
        },
      });
      expect((await verifyListRes.json()).data.invites).toHaveLength(0);

      await redis.client.del(RedisKeys.identity(aliceReg.pubKeyHash));
      await redis.client.del(RedisKeys.identity(bobReg.pubKeyHash));
    });
  });
});
