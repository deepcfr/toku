import {
  bytesToHex,
  computePubKeyHash,
  derivePairingLookupHash,
  generatePairingCode,
  hexToBytes,
  openForIdentity,
  openPairingPayload,
  sealForIdentity,
  sealPairingPayload,
  sign,
  SignedAuthMessages,
  type IdentityKeypair,
} from "@toku/crypto";
import { api } from "./api";

const utf8 = new TextEncoder();
const decoder = new TextDecoder();

export interface SharePayload {
  token: string;
  isDm: boolean;
  secret?: string;
}

export interface DecryptedDirectInvite extends SharePayload {
  inviteId: string;
  senderHash: string;
  createdAt: number;
}

/** Builds a zero-knowledge invite URL carrying the optional secret in the HTTP-invisible #fragment. */
export function buildShareUrl(input: {
  token: string;
  isDm: boolean;
  secret?: string;
  origin?: string;
}): string {
  const baseOrigin =
    input.origin ??
    (typeof window !== "undefined"
      ? window.location.origin
      : "https://trytoku.xyz");
  const path = input.isDm ? `/dm/${input.token}` : `/room/${input.token}`;
  const hash = input.secret ? `#${encodeURIComponent(input.secret)}` : "";
  return `${baseOrigin}${path}${hash}`;
}

/** Extracts the client-only decryption or room secret from window.location.hash. */
export function extractFragmentSecret(hash: string): string | null {
  const cleaned = hash.startsWith("#") ? hash.slice(1) : hash;
  if (!cleaned) return null;
  try {
    return decodeURIComponent(cleaned);
  } catch {
    return cleaned;
  }
}

/** Shares a link through the OS share sheet when supported (macOS, iOS, Android) or copies to clipboard. */
export async function shareInviteLink(input: {
  title: string;
  text?: string;
  url: string;
}): Promise<"native" | "clipboard" | "unsupported"> {
  if (
    typeof navigator !== "undefined" &&
    typeof navigator.share === "function"
  ) {
    try {
      await navigator.share({
        title: input.title,
        text: input.text,
        url: input.url,
      });
      return "native";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return "native";
      }
    }
  }

  if (typeof navigator !== "undefined" && navigator.clipboard) {
    await navigator.clipboard.writeText(input.url);
    return "clipboard";
  }

  return "unsupported";
}

/** Registers the local browser identity public key card so peers can send encrypted invites directly in-app. */
export async function registerLocalIdentity(identity: IdentityKeypair) {
  const pubKeyHash = await computePubKeyHash(identity.publicKey);
  const timestamp = Date.now();
  const signature = sign({
    identityPriv: identity.privateKey,
    message: Uint8Array.from(
      utf8.encode(SignedAuthMessages.registerIdentity(pubKeyHash, timestamp))
    ),
  });

  const res = await api.v1.api.identities.$post({
    json: {
      identityPubHex: bytesToHex(identity.publicKey),
      timestamp,
      signatureHex: bytesToHex(signature),
    },
  });
  if (!res.ok) throw new Error("Failed to register identity key card");
  return res.json();
}

/** Creates a 5-minute single-use cross-device pairing drop encrypted locally with a 6-character code. */
export async function createCrossDevicePairing(payload: SharePayload): Promise<{
  code: string;
  expiresAt: number;
}> {
  const code = generatePairingCode();
  const sealed = await sealPairingPayload({
    code,
    plaintext: Uint8Array.from(utf8.encode(JSON.stringify(payload))),
  });

  const res = await api.v1.api.invites.pairing.$post({
    json: {
      lookupHash: sealed.lookupHash,
      ciphertextHex: sealed.ciphertextHex,
      ivHex: sealed.ivHex,
      saltHex: sealed.saltHex,
      ttlSeconds: 300,
    },
  });
  if (!res.ok) throw new Error("Failed to create pairing drop");
  const json = await res.json();
  return { code, expiresAt: json.data.expiresAt };
}

/** Claims and decrypts a cross-device pairing code locally without exposing secrets to the server. */
export async function claimCrossDevicePairing(
  code: string
): Promise<SharePayload> {
  const lookupHash = await derivePairingLookupHash(code);
  const res = await api.v1.api.invites.pairing.claim.$post({
    json: { lookupHash },
  });
  if (!res.ok) throw new Error("Pairing code invalid or expired");
  const json = await res.json();

  const plainBytes = await openPairingPayload({
    code,
    saltHex: json.data.saltHex,
    ivHex: json.data.ivHex,
    ciphertextHex: json.data.ciphertextHex,
  });
  return JSON.parse(decoder.decode(plainBytes)) as SharePayload;
}

/** Seals and sends a room or DM invite directly to a peer inside toku without external messaging apps. */
export async function sendEncryptedDirectInvite(input: {
  sender: IdentityKeypair;
  recipientHash: string;
  payload: SharePayload;
}): Promise<{ inviteId: string; expiresAt: number }> {
  const peerRes = await api.v1.api.identities[":pubKeyHash"].$get({
    param: { pubKeyHash: input.recipientHash },
  });
  if (!peerRes.ok) throw new Error("Recipient identity not found");
  const peerJson = await peerRes.json();

  const sealed = await sealForIdentity({
    recipientXPub: Uint8Array.from(hexToBytes(peerJson.data.xPubHex)),
    plaintext: Uint8Array.from(utf8.encode(JSON.stringify(input.payload))),
  });
  const ciphertextHex = bytesToHex(sealed.ciphertext);
  const timestamp = Date.now();
  const signature = sign({
    identityPriv: input.sender.privateKey,
    message: Uint8Array.from(
      utf8.encode(
        SignedAuthMessages.sendDirectInvite(
          input.recipientHash,
          ciphertextHex,
          timestamp
        )
      )
    ),
  });

  const res = await api.v1.api.invites.direct.$post({
    json: {
      recipientHash: input.recipientHash,
      senderIdentityPubHex: bytesToHex(input.sender.publicKey),
      ephemeralPubHex: bytesToHex(sealed.ephemeralPub),
      ivHex: bytesToHex(sealed.iv),
      ciphertextHex,
      timestamp,
      signatureHex: bytesToHex(signature),
    },
  });
  if (!res.ok) throw new Error("Failed to dispatch encrypted direct invite");
  const json = await res.json();
  return json.data;
}

/** Fetches and locally decrypts pending in-app invites addressed to this browser identity. */
export async function fetchDirectInvites(
  identity: IdentityKeypair
): Promise<DecryptedDirectInvite[]> {
  const pubKeyHash = await computePubKeyHash(identity.publicKey);
  const timestamp = Date.now();
  const signature = sign({
    identityPriv: identity.privateKey,
    message: Uint8Array.from(
      utf8.encode(SignedAuthMessages.listDirectInvites(pubKeyHash, timestamp))
    ),
  });

  const res = await api.v1.api.invites.direct.$get(
    {},
    {
      headers: {
        "x-toku-pub": bytesToHex(identity.publicKey),
        "x-toku-ts": String(timestamp),
        "x-toku-sig": bytesToHex(signature),
      },
    }
  );
  if (!res.ok) throw new Error("Failed to fetch direct invites");
  const json = await res.json();

  const results: DecryptedDirectInvite[] = [];
  for (const item of json.data.invites) {
    try {
      const plainBytes = await openForIdentity({
        recipientPriv: identity.privateKey,
        ephemeralPub: Uint8Array.from(hexToBytes(item.ephemeralPubHex)),
        iv: Uint8Array.from(hexToBytes(item.ivHex)),
        ciphertext: Uint8Array.from(hexToBytes(item.ciphertextHex)),
      });
      const parsed = JSON.parse(decoder.decode(plainBytes)) as SharePayload;
      results.push({
        ...parsed,
        inviteId: item.inviteId,
        senderHash: item.senderHash,
        createdAt: item.createdAt,
      });
    } catch {
      // Ignore unreadable or malformed envelope cleanly
    }
  }

  return results;
}

/** Evicts an acknowledged in-app invite from the server queue in O(1). */
export async function acknowledgeDirectInvite(
  identity: IdentityKeypair,
  inviteId: string
): Promise<void> {
  const pubKeyHash = await computePubKeyHash(identity.publicKey);
  const timestamp = Date.now();
  const signature = sign({
    identityPriv: identity.privateKey,
    message: Uint8Array.from(
      utf8.encode(
        SignedAuthMessages.ackDirectInvite(pubKeyHash, inviteId, timestamp)
      )
    ),
  });

  const res = await api.v1.api.invites.direct[":inviteId"].$delete(
    { param: { inviteId } },
    {
      headers: {
        "x-toku-pub": bytesToHex(identity.publicKey),
        "x-toku-ts": String(timestamp),
        "x-toku-sig": bytesToHex(signature),
      },
    }
  );
  if (!res.ok) throw new Error("Failed to acknowledge direct invite");
}
