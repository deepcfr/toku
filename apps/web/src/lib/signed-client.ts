import {
  bytesToHex,
  computePubKeyHash,
  randomBytes,
  sha256,
  sign,
  type IdentityKeypair,
} from "@toku/crypto";

const utf8 = new TextEncoder();

export interface SignedRequestAuth {
  identityPubHex: string;
  pubKeyHash: string;
  timestamp: number;
  signatureHex: string;
  headers: {
    "x-toku-pub": string;
    "x-toku-ts": string;
    "x-toku-sig": string;
  };
}

/** Signs a canonical action payload with the browser identity's Ed25519 private key. */
export async function signIdentityAction(
  identity: IdentityKeypair,
  buildMessage: (pubKeyHash: string, timestamp: number) => string
): Promise<SignedRequestAuth> {
  const identityPubHex = bytesToHex(identity.publicKey);
  const pubKeyHash = await computePubKeyHash(identity.publicKey);
  const timestamp = Date.now();
  const payload = Uint8Array.from(
    utf8.encode(buildMessage(pubKeyHash, timestamp))
  );
  const signatureHex = bytesToHex(
    sign({
      identityPriv: identity.privateKey,
      message: payload,
    })
  );

  return {
    identityPubHex,
    pubKeyHash,
    timestamp,
    signatureHex,
    headers: {
      "x-toku-pub": identityPubHex,
      "x-toku-ts": String(timestamp),
      "x-toku-sig": signatureHex,
    },
  };
}

/** Generates a client-only room secret and its server-verifiable SHA-256 hash. */
export async function createClientSecretAndHash(): Promise<{
  secret: string;
  passwordHash: string;
}> {
  const secret = bytesToHex(randomBytes(24));
  const digest = await sha256(utf8.encode(secret));
  return {
    secret,
    passwordHash: bytesToHex(digest),
  };
}
