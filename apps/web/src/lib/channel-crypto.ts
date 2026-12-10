import {
  agree,
  bytesToHex,
  decrypt,
  encrypt,
  hexToBytes,
  hkdf,
  randomBytes,
  sha256,
  type IdentityKeypair,
} from "@toku/crypto";

const utf8 = new TextEncoder();
const decoder = new TextDecoder();

export const CIPHER_SUITE_CHANNEL = 0x01;
export const CIPHER_SUITE_PAIRWISE = 0x02;

export interface EncryptedChatPayload {
  v: 1;
  clientMsgId: string;
  senderHash: string;
  sentAt: number;
  text: string;
  ttlSeconds: number | null;
  hidden?: boolean;
}

export interface DecryptedMessageResult {
  payload: EncryptedChatPayload;
  suite: "pairwise" | "channel";
}

function toArrayBufferBytes(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(bytes);
}

/** Derives the shared 32-byte channel AES key from the client-only secret and room token. */
export async function deriveChannelKey(
  roomToken: string,
  secret: string
): Promise<Uint8Array<ArrayBuffer>> {
  return hkdf({
    ikm: toArrayBufferBytes(utf8.encode(secret)),
    salt: toArrayBufferBytes(utf8.encode(roomToken)),
    info: toArrayBufferBytes(utf8.encode("toku:channel:v1")),
    byteLength: 32,
  });
}

/** Derives a hybrid 32-byte 1:1 key combining X25519 ECDH agreement and the DM channel key. */
export async function derivePairwiseDmKey(input: {
  identityPriv: Uint8Array<ArrayBuffer>;
  peerXPubHex: string;
  channelKey: Uint8Array<ArrayBuffer>;
  roomToken: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  const peerXPub = toArrayBufferBytes(hexToBytes(input.peerXPubHex));
  const shared = agree({
    peerXPub,
    identityPriv: input.identityPriv,
  });

  const combined = new Uint8Array(shared.length + input.channelKey.length);
  combined.set(shared, 0);
  combined.set(input.channelKey, shared.length);

  return hkdf({
    ikm: combined,
    salt: toArrayBufferBytes(utf8.encode(input.roomToken)),
    info: toArrayBufferBytes(utf8.encode("toku:dm-pairwise:v1")),
    byteLength: 32,
  });
}

/** Encrypts a structured chat payload using hybrid X25519+AES-GCM in 1:1 DMs or channel AES-GCM in rooms. */
export async function sealChatPayload(input: {
  identity: IdentityKeypair;
  roomToken: string;
  channelKey: Uint8Array<ArrayBuffer>;
  isDm: boolean;
  peerXPubHex?: string;
  payload: EncryptedChatPayload;
}): Promise<{
  iv: Uint8Array<ArrayBuffer>;
  cipherText: Uint8Array<ArrayBuffer>;
  suite: "pairwise" | "channel";
}> {
  const usePairwise = Boolean(input.isDm && input.peerXPubHex);
  const suiteByte = usePairwise ? CIPHER_SUITE_PAIRWISE : CIPHER_SUITE_CHANNEL;

  const aesKey =
    usePairwise && input.peerXPubHex
      ? await derivePairwiseDmKey({
          identityPriv: input.identity.privateKey,
          peerXPubHex: input.peerXPubHex,
          channelKey: input.channelKey,
          roomToken: input.roomToken,
        })
      : input.channelKey;

  const iv = randomBytes(12);
  const plaintext = toArrayBufferBytes(
    utf8.encode(JSON.stringify(input.payload))
  );
  const encrypted = await encrypt({
    key: aesKey,
    nonce: iv,
    plaintext,
  });

  const cipherText = new Uint8Array(1 + encrypted.length);
  cipherText[0] = suiteByte;
  cipherText.set(encrypted, 1);

  return {
    iv,
    cipherText,
    suite: usePairwise ? "pairwise" : "channel",
  };
}

/** Decrypts an inbound binary frame payload, validating structure and X25519/channel key provenance. */
export async function openChatPayload(input: {
  identity: IdentityKeypair;
  selfPubKeyHash: string;
  roomToken: string;
  channelKey: Uint8Array<ArrayBuffer>;
  isDm: boolean;
  frameFromHash: string;
  keyring: Record<string, string>;
  iv: Uint8Array;
  cipherText: Uint8Array;
}): Promise<DecryptedMessageResult | null> {
  if (input.cipherText.byteLength < 2) return null;

  const suiteByte = input.cipherText[0];
  const sealedBytes = toArrayBufferBytes(input.cipherText.subarray(1));
  const nonce = toArrayBufferBytes(input.iv);

  let aesKey: Uint8Array<ArrayBuffer>;
  let suite: "pairwise" | "channel";

  if (suiteByte === CIPHER_SUITE_PAIRWISE) {
    const candidatePeerHashes = Object.keys(input.keyring).filter(
      hash => hash !== input.selfPubKeyHash
    );
    const peerHash =
      input.frameFromHash !== input.selfPubKeyHash &&
      input.keyring[input.frameFromHash]
        ? input.frameFromHash
        : input.isDm
          ? candidatePeerHashes[0]
          : undefined;

    const peerXPubHex = peerHash ? input.keyring[peerHash] : undefined;
    if (!peerXPubHex) return null;

    aesKey = await derivePairwiseDmKey({
      identityPriv: input.identity.privateKey,
      peerXPubHex,
      channelKey: input.channelKey,
      roomToken: input.roomToken,
    });
    suite = "pairwise";
  } else if (suiteByte === CIPHER_SUITE_CHANNEL) {
    aesKey = input.channelKey;
    suite = "channel";
  } else {
    return null;
  }

  try {
    const plainBytes = await decrypt({
      key: aesKey,
      nonce,
      cipherText: sealedBytes,
    });
    const parsed = JSON.parse(
      decoder.decode(plainBytes)
    ) as Partial<EncryptedChatPayload>;

    if (
      parsed.v !== 1 ||
      typeof parsed.text !== "string" ||
      typeof parsed.senderHash !== "string" ||
      typeof parsed.clientMsgId !== "string"
    ) {
      return null;
    }

    return {
      payload: {
        v: 1,
        clientMsgId: parsed.clientMsgId,
        senderHash: parsed.senderHash,
        sentAt: typeof parsed.sentAt === "number" ? parsed.sentAt : Date.now(),
        text: parsed.text,
        ttlSeconds:
          typeof parsed.ttlSeconds === "number" && parsed.ttlSeconds > 0
            ? parsed.ttlSeconds
            : null,
        hidden: Boolean(parsed.hidden),
      },
      suite,
    };
  } catch {
    return null;
  }
}

/** Derives a symmetric 6-byte formatted safety code (XX XX · XX XX · XX XX) from X25519 keys. */
export async function computeSafetyCode(
  xPubHexList: string[]
): Promise<string | null> {
  const cleaned = xPubHexList
    .map(k => k.trim().toLowerCase())
    .filter(k => /^[0-9a-f]{64}$/.test(k))
    .sort();

  if (cleaned.length === 0) return null;

  const digest = await sha256(
    toArrayBufferBytes(utf8.encode(cleaned.join(":")))
  );
  const hex = bytesToHex(digest.subarray(0, 6)).toUpperCase();
  const pairs = hex.match(/.{2}/g);
  if (!pairs || pairs.length < 6) return null;

  return `${pairs[0]} ${pairs[1]} · ${pairs[2]} ${pairs[3]} · ${pairs[4]} ${pairs[5]}`;
}

export function createUint16MsgId(): number {
  const bytes = randomBytes(2);
  const value = ((bytes[0] ?? 0) << 8) | (bytes[1] ?? 1);
  return value === 0 ? 1 : value;
}

export async function sha256Hex(value: string): Promise<string> {
  return bytesToHex(await sha256(toArrayBufferBytes(utf8.encode(value))));
}
