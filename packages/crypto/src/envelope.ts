import { x25519 } from "@noble/curves/ed25519.js";
import { decrypt, encrypt } from "./aead";
import { hkdf, sha256 } from "./kdf";
import { getAgreementKey } from "./keys";
import { bytesToHex, hexToBytes, randomBytes } from "./random";

const utf8 = new TextEncoder();
const ENVELOPE_INFO = utf8.encode("toku:envelope:v1");
const PAIRING_INFO = utf8.encode("toku:pairing:v1");
const PAIRING_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export interface SealedEnvelope {
  ephemeralPub: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: Uint8Array<ArrayBuffer>;
}

export interface SealedPairingDrop {
  lookupHash: string;
  saltHex: string;
  ivHex: string;
  ciphertextHex: string;
}

function narrow(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(bytes);
}

/** Encrypts plaintext bytes for a recipient's 32-byte X25519 public key using ephemeral ECDH + HKDF + AES-256-GCM. */
export async function sealForIdentity(input: {
  recipientXPub: Uint8Array<ArrayBuffer>;
  plaintext: Uint8Array<ArrayBuffer>;
}): Promise<SealedEnvelope> {
  const ephemeralPriv = narrow(x25519.utils.randomSecretKey());
  const ephemeralPub = narrow(x25519.getPublicKey(ephemeralPriv));

  const shared = narrow(
    x25519.getSharedSecret(ephemeralPriv, input.recipientXPub)
  );
  if (shared.every(b => b === 0)) {
    throw new Error("zero shared secret");
  }

  const aesKey = await hkdf({
    ikm: shared,
    salt: ephemeralPub,
    info: ENVELOPE_INFO,
    byteLength: 32,
  });
  const iv = randomBytes(12);
  const ciphertext = await encrypt({
    key: aesKey,
    nonce: iv,
    plaintext: input.plaintext,
  });

  return { ephemeralPub, iv, ciphertext };
}

/** Decrypts a sealed envelope using the recipient's Ed25519 identity private key. */
export async function openForIdentity(input: {
  recipientPriv: Uint8Array<ArrayBuffer>;
  ephemeralPub: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  ciphertext: Uint8Array<ArrayBuffer>;
}): Promise<Uint8Array<ArrayBuffer>> {
  const agreementPriv = getAgreementKey(input.recipientPriv);
  const shared = narrow(
    x25519.getSharedSecret(agreementPriv, input.ephemeralPub)
  );
  if (shared.every(b => b === 0)) {
    throw new Error("zero shared secret");
  }

  const aesKey = await hkdf({
    ikm: shared,
    salt: input.ephemeralPub,
    info: ENVELOPE_INFO,
    byteLength: 32,
  });

  return decrypt({
    key: aesKey,
    nonce: input.iv,
    cipherText: input.ciphertext,
  });
}

/** Generates a human-friendly 6-character pairing code formatted as XXX-XXX (omits 0/O/1/I/L). */
export function generatePairingCode(): string {
  const bytes = randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i++) {
    const byte = bytes[i] ?? 0;
    const ch = PAIRING_ALPHABET[byte % PAIRING_ALPHABET.length] ?? "2";
    out += ch;
    if (i === 2) out += "-";
  }
  return out;
}

export function normalizePairingCode(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
}

/** Derives the server lookup hash from a pairing code so servers never observe raw codes. */
export async function derivePairingLookupHash(code: string): Promise<string> {
  const normalized = normalizePairingCode(code);
  if (normalized.length < 6) {
    throw new RangeError("Pairing code must contain at least 6 characters");
  }
  return bytesToHex(await sha256(utf8.encode(`toku:pair:id:${normalized}`)));
}

async function derivePairingWrapKey(
  normalizedCode: string,
  salt: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  const ikm = await sha256(utf8.encode(`toku:pair:key:${normalizedCode}`));
  return hkdf({
    ikm,
    salt,
    info: PAIRING_INFO,
    byteLength: 32,
  });
}

/** Encrypts a pairing payload client-side and computes its blind server lookup hash. */
export async function sealPairingPayload(input: {
  code: string;
  plaintext: Uint8Array<ArrayBuffer>;
}): Promise<SealedPairingDrop> {
  const normalized = normalizePairingCode(input.code);
  const lookupHash = await derivePairingLookupHash(normalized);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = await derivePairingWrapKey(normalized, salt);
  const ciphertext = await encrypt({
    key,
    nonce: iv,
    plaintext: input.plaintext,
  });

  return {
    lookupHash,
    saltHex: bytesToHex(salt),
    ivHex: bytesToHex(iv),
    ciphertextHex: bytesToHex(ciphertext),
  };
}

/** Decrypts a claimed pairing drop payload using the entered pairing code. */
export async function openPairingPayload(input: {
  code: string;
  saltHex: string;
  ivHex: string;
  ciphertextHex: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  const normalized = normalizePairingCode(input.code);
  if (normalized.length < 6) {
    throw new RangeError("Pairing code must contain at least 6 characters");
  }
  const salt = hexToBytes(input.saltHex);
  const iv = hexToBytes(input.ivHex);
  const ciphertext = hexToBytes(input.ciphertextHex);
  const key = await derivePairingWrapKey(normalized, salt);

  return decrypt({
    key,
    nonce: iv,
    cipherText: ciphertext,
  });
}

/** Canonical signed payload format shared by client signers and API verifiers. */
export const SignedAuthMessages = {
  registerIdentity: (pubKeyHash: string, timestamp: number) =>
    `toku:identity:register:${pubKeyHash}:${timestamp}`,
  sendDirectInvite: (
    recipientHash: string,
    ciphertextHex: string,
    timestamp: number
  ) => `toku:invite:send:${recipientHash}:${ciphertextHex}:${timestamp}`,
  listDirectInvites: (pubKeyHash: string, timestamp: number) =>
    `toku:invite:list:${pubKeyHash}:${timestamp}`,
  ackDirectInvite: (pubKeyHash: string, inviteId: string, timestamp: number) =>
    `toku:invite:ack:${pubKeyHash}:${inviteId}:${timestamp}`,
  subscribePush: (pubKeyHash: string, endpoint: string, timestamp: number) =>
    `toku:push:subscribe:${pubKeyHash}:${endpoint}:${timestamp}`,
  unsubscribePush: (pubKeyHash: string, endpoint: string, timestamp: number) =>
    `toku:push:unsubscribe:${pubKeyHash}:${endpoint}:${timestamp}`,
  heartbeatPresence: (pubKeyHash: string, ghost: boolean, timestamp: number) =>
    `toku:presence:heartbeat:${pubKeyHash}:${ghost ? "1" : "0"}:${timestamp}`,
  offlinePresence: (pubKeyHash: string, timestamp: number) =>
    `toku:presence:offline:${pubKeyHash}:${timestamp}`,
  setLobbyPresence: (
    pubKeyHash: string,
    discoverable: boolean,
    timestamp: number
  ) =>
    `toku:lobby:presence:${pubKeyHash}:${discoverable ? "1" : "0"}:${timestamp}`,
  matchLobby: (pubKeyHash: string, timestamp: number) =>
    `toku:lobby:match:${pubKeyHash}:${timestamp}`,
  publishLobbyRoom: (
    pubKeyHash: string,
    roomToken: string,
    timestamp: number
  ) => `toku:lobby:room:publish:${pubKeyHash}:${roomToken}:${timestamp}`,
  unpublishLobbyRoom: (
    pubKeyHash: string,
    roomToken: string,
    timestamp: number
  ) => `toku:lobby:room:unpublish:${pubKeyHash}:${roomToken}:${timestamp}`,
  claimHandle: (pubKeyHash: string, handle: string, timestamp: number) =>
    `toku:handle:claim:${pubKeyHash}:${handle}:${timestamp}`,
  releaseHandle: (pubKeyHash: string, handle: string, timestamp: number) =>
    `toku:handle:release:${pubKeyHash}:${handle}:${timestamp}`,
  listInboxQuestions: (pubKeyHash: string, handle: string, timestamp: number) =>
    `toku:inbox:list:${pubKeyHash}:${handle}:${timestamp}`,
  ackInboxQuestions: (pubKeyHash: string, handle: string, timestamp: number) =>
    `toku:inbox:ack:${pubKeyHash}:${handle}:${timestamp}`,
  blockInboxSender: (
    pubKeyHash: string,
    handle: string,
    senderTag: string,
    timestamp: number
  ) => `toku:inbox:block:${pubKeyHash}:${handle}:${senderTag}:${timestamp}`,
  unblockInboxSender: (
    pubKeyHash: string,
    handle: string,
    senderTag: string,
    timestamp: number
  ) => `toku:inbox:unblock:${pubKeyHash}:${handle}:${senderTag}:${timestamp}`,
  sendInboxReply: (
    pubKeyHash: string,
    handle: string,
    recipientHash: string,
    ciphertextHex: string,
    timestamp: number
  ) =>
    `toku:inbox:reply:${pubKeyHash}:${handle}:${recipientHash}:${ciphertextHex}:${timestamp}`,
  readInboxReplies: (replyPubKeyHash: string, timestamp: number) =>
    `toku:inbox:reply:read:${replyPubKeyHash}:${timestamp}`,
  ackInboxReplies: (replyPubKeyHash: string, timestamp: number) =>
    `toku:inbox:reply:ack:${replyPubKeyHash}:${timestamp}`,
  joinRoom: (pubKeyHash: string, roomToken: string, timestamp: number) =>
    `toku:room:join:${pubKeyHash}:${roomToken}:${timestamp}`,
  getRoomKeys: (pubKeyHash: string, roomToken: string, timestamp: number) =>
    `toku:room:keys:${pubKeyHash}:${roomToken}:${timestamp}`,
  leaveRoom: (pubKeyHash: string, roomToken: string, timestamp: number) =>
    `toku:room:leave:${pubKeyHash}:${roomToken}:${timestamp}`,
  burnRoomMessage: (
    pubKeyHash: string,
    roomToken: string,
    msgId: number,
    timestamp: number
  ) => `toku:room:burn:${pubKeyHash}:${roomToken}:${msgId}:${timestamp}`,
} as const;
