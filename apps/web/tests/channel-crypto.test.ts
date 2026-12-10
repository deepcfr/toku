import { describe, expect, it } from "bun:test";
import {
  bytesToHex,
  computePubKeyHash,
  generateIdentityKeypair,
  toAgreementPublic,
} from "@toku/crypto";
import {
  computeSafetyCode,
  deriveChannelKey,
  openChatPayload,
  sealChatPayload,
} from "../src/lib/channel-crypto";

describe("channel-crypto E2EE primitives", () => {
  it("encrypts and decrypts pairwise X25519 DM payloads including DB fallback", async () => {
    const alice = generateIdentityKeypair();
    const bob = generateIdentityKeypair();

    const [aliceHash, bobHash] = await Promise.all([
      computePubKeyHash(alice.publicKey),
      computePubKeyHash(bob.publicKey),
    ]);

    const aliceXPubHex = bytesToHex(toAgreementPublic(alice.publicKey));
    const bobXPubHex = bytesToHex(toAgreementPublic(bob.publicKey));
    const roomToken = "dm_test_pair";
    const secret = "client-only-secret-42";
    const channelKey = await deriveChannelKey(roomToken, secret);

    const keyring = {
      [aliceHash]: aliceXPubHex,
      [bobHash]: bobXPubHex,
    };

    const sealed = await sealChatPayload({
      identity: alice,
      roomToken,
      channelKey,
      isDm: true,
      peerXPubHex: bobXPubHex,
      payload: {
        v: 1,
        clientMsgId: "msg-1",
        senderHash: aliceHash,
        sentAt: 1700000000000,
        text: "hello anonymous stranger",
        ttlSeconds: 30,
        hidden: true,
      },
    });

    expect(sealed.suite).toBe("pairwise");

    const openedLive = await openChatPayload({
      identity: bob,
      selfPubKeyHash: bobHash,
      roomToken,
      channelKey,
      isDm: true,
      frameFromHash: aliceHash,
      keyring,
      iv: sealed.iv,
      cipherText: sealed.cipherText,
    });

    expect(openedLive?.suite).toBe("pairwise");
    expect(openedLive?.payload.text).toBe("hello anonymous stranger");
    expect(openedLive?.payload.ttlSeconds).toBe(30);
    expect(openedLive?.payload.hidden).toBe(true);

    // DB fallback replaces frame.from with recipient hash; payload senderHash still holds aliceHash.
    const openedDbFallback = await openChatPayload({
      identity: bob,
      selfPubKeyHash: bobHash,
      roomToken,
      channelKey,
      isDm: true,
      frameFromHash: bobHash,
      keyring,
      iv: sealed.iv,
      cipherText: sealed.cipherText,
    });

    expect(openedDbFallback?.payload.senderHash).toBe(aliceHash);
    expect(openedDbFallback?.payload.text).toBe("hello anonymous stranger");
  });

  it("encrypts and decrypts group room payloads and rejects wrong secret", async () => {
    const alice = generateIdentityKeypair();
    const carol = generateIdentityKeypair();
    const [aliceHash, carolHash] = await Promise.all([
      computePubKeyHash(alice.publicKey),
      computePubKeyHash(carol.publicKey),
    ]);

    const roomToken = "rm_group_test";
    const aliceKey = await deriveChannelKey(roomToken, "correct-passphrase");
    const wrongKey = await deriveChannelKey(roomToken, "wrong-passphrase");

    const sealed = await sealChatPayload({
      identity: alice,
      roomToken,
      channelKey: aliceKey,
      isDm: false,
      payload: {
        v: 1,
        clientMsgId: "rm-msg-1",
        senderHash: aliceHash,
        sentAt: 1700000001000,
        text: "group note",
        ttlSeconds: null,
        hidden: false,
      },
    });

    expect(sealed.suite).toBe("channel");

    const openedByCarol = await openChatPayload({
      identity: carol,
      selfPubKeyHash: carolHash,
      roomToken,
      channelKey: aliceKey,
      isDm: false,
      frameFromHash: aliceHash,
      keyring: {},
      iv: sealed.iv,
      cipherText: sealed.cipherText,
    });

    expect(openedByCarol?.payload.text).toBe("group note");

    const rejected = await openChatPayload({
      identity: carol,
      selfPubKeyHash: carolHash,
      roomToken,
      channelKey: wrongKey,
      isDm: false,
      frameFromHash: aliceHash,
      keyring: {},
      iv: sealed.iv,
      cipherText: sealed.cipherText,
    });

    expect(rejected).toBeNull();
  });

  it("derives identical safety code regardless of key ordering", async () => {
    const k1 = "a".repeat(64);
    const k2 = "b".repeat(64);
    const codeA = await computeSafetyCode([k1, k2]);
    const codeB = await computeSafetyCode([k2, k1]);

    expect(codeA).not.toBeNull();
    expect(codeA).toBe(codeB);
  });
});
