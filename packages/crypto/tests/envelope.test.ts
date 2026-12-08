import { describe, expect, it } from "bun:test";
import {
  computePubKeyHash,
  countLeadingZeroBits,
  derivePairingLookupHash,
  generateIdentityKeypair,
  generatePairingCode,
  openForIdentity,
  openPairingPayload,
  sealForIdentity,
  sealPairingPayload,
  solveInboxPow,
  toAgreementPublic,
  verifyInboxPow,
} from "../src";

const utf8 = new TextEncoder();
const decode = new TextDecoder();

describe("@toku/crypto sealed envelope & pairing", () => {
  it("seals and opens an encrypted envelope using recipient Ed25519 identity", async () => {
    const bob = generateIdentityKeypair();
    const bobXPub = toAgreementPublic(bob.publicKey);

    const payload = JSON.stringify({
      token: "dm_test_1234",
      isDm: true,
      secret: "url-fragment-secret-xyz",
    });

    const sealed = await sealForIdentity({
      recipientXPub: bobXPub,
      plaintext: Uint8Array.from(utf8.encode(payload)),
    });

    const decrypted = await openForIdentity({
      recipientPriv: bob.privateKey,
      ephemeralPub: sealed.ephemeralPub,
      iv: sealed.iv,
      ciphertext: sealed.ciphertext,
    });

    expect(decode.decode(decrypted)).toBe(payload);
    expect(await computePubKeyHash(bob.publicKey)).toHaveLength(64);
  });

  it("rejects envelope decryption with wrong identity key", async () => {
    const bob = generateIdentityKeypair();
    const eve = generateIdentityKeypair();

    const sealed = await sealForIdentity({
      recipientXPub: toAgreementPublic(bob.publicKey),
      plaintext: Uint8Array.from(utf8.encode("top-secret-invite")),
    });

    await expect(
      openForIdentity({
        recipientPriv: eve.privateKey,
        ephemeralPub: sealed.ephemeralPub,
        iv: sealed.iv,
        ciphertext: sealed.ciphertext,
      })
    ).rejects.toThrow();
  });

  it("creates and decrypts a zero-knowledge 6-char pairing payload regardless of formatting", async () => {
    const code = generatePairingCode();
    expect(code).toMatch(/^[2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3}$/);

    const secretBlob = JSON.stringify({ token: "rm_abc", secret: "pass123" });
    const drop = await sealPairingPayload({
      code,
      plaintext: Uint8Array.from(utf8.encode(secretBlob)),
    });

    expect(drop.lookupHash).toBe(
      await derivePairingLookupHash(code.toLowerCase().replace("-", " "))
    );

    const opened = await openPairingPayload({
      code: code.toLowerCase().replace("-", ""),
      saltHex: drop.saltHex,
      ivHex: drop.ivHex,
      ciphertextHex: drop.ciphertextHex,
    });

    expect(decode.decode(opened)).toBe(secretBlob);
  });

  it("solves and verifies inbox Hashcash PoW bound to challenge, handle, and ciphertext", async () => {
    const challengeId = "pow_test_1234";
    const handle = "snigdha";
    const ciphertextHex = "deadbeefcafebabe0123456789abcdef";
    const difficultyBits = 12;

    const solved = await solveInboxPow({
      challengeId,
      handle,
      ciphertextHex,
      difficultyBits,
    });

    expect(
      await verifyInboxPow({
        challengeId,
        handle: "SNIGDHA",
        ciphertextHex,
        nonce: solved.nonce,
        difficultyBits,
      })
    ).toBe(true);

    // Changing ciphertext or handle must invalidate the nonce
    expect(
      await verifyInboxPow({
        challengeId,
        handle: "vutu",
        ciphertextHex,
        nonce: solved.nonce,
        difficultyBits,
      })
    ).toBe(false);
    expect(
      await verifyInboxPow({
        challengeId,
        handle,
        ciphertextHex: `${ciphertextHex}00`,
        nonce: solved.nonce,
        difficultyBits,
      })
    ).toBe(false);

    expect(countLeadingZeroBits(new Uint8Array([0x00, 0x0f, 0xff]))).toBe(12);
    expect(countLeadingZeroBits(new Uint8Array([0x00, 0x10]))).toBe(11);
  });
});
