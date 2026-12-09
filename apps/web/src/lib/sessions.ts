import {
  bytesToHex,
  sha256,
  SignedAuthMessages,
  type IdentityKeypair,
} from "@toku/crypto";
import { api } from "./api";
import { upsertDmPeerHistory, upsertSavedRoomHistory } from "./dashboard";
import { lookupHandle } from "./inbox";
import { publishRoomToLobby } from "./lobby";
import {
  buildShareUrl,
  claimCrossDevicePairing,
  sendEncryptedDirectInvite,
} from "./share";
import { createClientSecretAndHash, signIdentityAction } from "./signed-client";

const utf8 = new TextEncoder();

export interface CreatedRoomSession {
  roomToken: string;
  secret: string;
  creatorKey: string;
  expiresAt: number | null;
  shareUrl: string;
}

export interface CreatedDmSession {
  roomToken: string;
  secret: string;
  creatorKey: string;
  shareUrl: string;
}

export type ParsedJoinTarget =
  | { kind: "pairing"; code: string }
  | { kind: "handle"; handle: string }
  | { kind: "channel"; token: string; isDm: boolean; secret?: string }
  | { kind: "invalid" };

/** Parses a pasted URL, token, 6-char pairing code, or @handle into a typed action. */
export function parseJoinInput(raw: string): ParsedJoinTarget {
  const trimmed = raw.trim();
  if (!trimmed) return { kind: "invalid" };

  if (trimmed.startsWith("@")) {
    const cleaned = trimmed.replace(/^@+/, "").toLowerCase();
    return /^[a-z0-9][a-z0-9_]{1,22}[a-z0-9]$/.test(cleaned)
      ? { kind: "handle", handle: cleaned }
      : { kind: "invalid" };
  }

  try {
    const asUrl = trimmed.includes("://")
      ? new URL(trimmed)
      : trimmed.startsWith("/")
        ? new URL(`https://trytoku.xyz${trimmed}`)
        : null;

    if (asUrl) {
      const dmMatch = asUrl.pathname.match(/^\/dm\/(dm_[0-9a-zA-Z_-]+)$/);
      if (dmMatch?.[1]) {
        const secret = asUrl.hash
          ? decodeURIComponent(asUrl.hash.slice(1))
          : undefined;
        return { kind: "channel", token: dmMatch[1], isDm: true, secret };
      }

      const rmMatch = asUrl.pathname.match(/^\/room\/(rm_[0-9a-zA-Z_-]+)$/);
      if (rmMatch?.[1]) {
        const secret = asUrl.hash
          ? decodeURIComponent(asUrl.hash.slice(1))
          : undefined;
        return { kind: "channel", token: rmMatch[1], isDm: false, secret };
      }

      const askMatch = asUrl.pathname.match(/^\/ask\/([a-zA-Z0-9_]{3,24})$/);
      if (askMatch?.[1]) {
        return { kind: "handle", handle: askMatch[1].toLowerCase() };
      }
    }
  } catch {
    // Fall through to token/code matching
  }

  if (trimmed.startsWith("dm_") && trimmed.length >= 8) {
    return { kind: "channel", token: trimmed, isDm: true };
  }
  if (trimmed.startsWith("rm_") && trimmed.length >= 8) {
    return { kind: "channel", token: trimmed, isDm: false };
  }

  const compact = trimmed.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (/^[2-9A-HJ-NP-Z]{6}$/.test(compact)) {
    return { kind: "pairing", code: trimmed };
  }

  return { kind: "invalid" };
}

/** Authenticates with the server keyring and joins an existing room or DM. */
export async function joinRoomWithSecret(input: {
  identity: IdentityKeypair;
  token: string;
  secret: string;
}): Promise<{
  isDm: boolean;
  expiresAt: number | null;
  keyring: Record<string, string>;
}> {
  const passwordProof = bytesToHex(await sha256(utf8.encode(input.secret)));
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.joinRoom(hash, input.token, ts)
  );

  const res = await api.v1.api.rooms[":token"].join.$post({
    param: { token: input.token },
    json: {
      passwordProof,
      identityPubHex: auth.identityPubHex,
      timestamp: auth.timestamp,
      signatureHex: auth.signatureHex,
    },
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(
      err?.error?.message ?? "Failed to verify passphrase or join"
    );
  }

  const json = await res.json();
  return {
    isDm: json.data.room.isDm,
    expiresAt: json.data.room.expiresAt,
    keyring: json.data.keyring,
  };
}

/** Creates a timed ephemeral group room (60s..7d), joins it, saves history, and optionally lists in Lobby. */
export async function createTimedRoom(input: {
  identity: IdentityKeypair;
  selfPubKeyHash: string;
  title: string;
  durationSeconds: number;
  passphrase?: string;
  maxParticipants?: number;
  publishToLobby?: boolean;
  topic?: string;
}): Promise<CreatedRoomSession> {
  const trimmedPass = input.passphrase?.trim();
  const { secret, passwordHash } = trimmedPass
    ? {
        secret: trimmedPass,
        passwordHash: bytesToHex(await sha256(utf8.encode(trimmedPass))),
      }
    : await createClientSecretAndHash();

  const createRes = await api.v1.api.rooms.$post({
    json: {
      durationSeconds: input.durationSeconds,
      passwordHash,
      maxParticipants: input.maxParticipants ?? 16,
      isDm: false,
    },
  });

  if (!createRes.ok) {
    throw new Error("Failed to create group room");
  }

  const created = (await createRes.json()).data;
  await joinRoomWithSecret({
    identity: input.identity,
    token: created.token,
    secret,
  });

  const cleanTitle = input.title.trim() || `Room ${created.token.slice(3, 8)}`;

  if (input.publishToLobby) {
    await publishRoomToLobby({
      identity: input.identity,
      roomToken: created.token,
      creatorKey: created.creatorKey,
      title: cleanTitle,
      topic: input.topic?.trim() || undefined,
      openSecret: secret,
    });
  }

  upsertSavedRoomHistory(input.selfPubKeyHash, {
    roomToken: created.token,
    roomSecret: secret,
    title: cleanTitle,
    creatorKey: created.creatorKey,
    isPublic: Boolean(input.publishToLobby),
    expiresAt: created.expiresAt,
    lastVisitedAt: Date.now(),
  });

  return {
    roomToken: created.token,
    secret,
    creatorKey: created.creatorKey,
    expiresAt: created.expiresAt,
    shareUrl: buildShareUrl({ token: created.token, isDm: false, secret }),
  };
}

/** Creates a persistent 1:1 DM, optionally seals an invite to a peer hash or @handle, and saves history. */
export async function createDirectDmSession(input: {
  identity: IdentityKeypair;
  selfPubKeyHash: string;
  peerHandleOrHash?: string;
}): Promise<CreatedDmSession> {
  let targetPeer:
    | {
        pubKeyHash: string;
        identityPubHex: string;
        xPubHex: string;
        displayLabel: string;
      }
    | undefined;

  const targetRaw = input.peerHandleOrHash?.trim();
  if (targetRaw) {
    if (/^[0-9a-f]{64}$/i.test(targetRaw)) {
      const hash = targetRaw.toLowerCase();
      const idRes = await api.v1.api.identities[":pubKeyHash"].$get({
        param: { pubKeyHash: hash },
      });
      if (!idRes.ok) {
        throw new Error("Peer key hash is not registered in directory yet");
      }
      const card = (await idRes.json()).data;
      targetPeer = {
        pubKeyHash: card.pubKeyHash,
        identityPubHex: card.identityPubHex,
        xPubHex: card.xPubHex,
        displayLabel: `Peer #${card.pubKeyHash.slice(0, 6)}`,
      };
    } else {
      const handleProfile = await lookupHandle(targetRaw);
      if (!handleProfile) {
        throw new Error(`@${targetRaw.replace(/^@+/, "")} was not found`);
      }
      targetPeer = {
        pubKeyHash: handleProfile.pubKeyHash,
        identityPubHex: handleProfile.identityPubHex,
        xPubHex: handleProfile.xPubHex,
        displayLabel: handleProfile.displayName || `@${handleProfile.handle}`,
      };
    }
  }

  const { secret, passwordHash } = await createClientSecretAndHash();
  const createRes = await api.v1.api.rooms.$post({
    json: {
      isDm: true,
      passwordHash,
      maxParticipants: 2,
    },
  });
  if (!createRes.ok) {
    throw new Error("Failed to create 1:1 DM room");
  }
  const created = (await createRes.json()).data;

  await joinRoomWithSecret({
    identity: input.identity,
    token: created.token,
    secret,
  });

  if (targetPeer) {
    await sendEncryptedDirectInvite({
      sender: input.identity,
      recipientHash: targetPeer.pubKeyHash,
      payload: {
        token: created.token,
        isDm: true,
        secret,
      },
    });

    upsertDmPeerHistory(input.selfPubKeyHash, {
      peerHash: targetPeer.pubKeyHash,
      identityPubHex: targetPeer.identityPubHex,
      xPubHex: targetPeer.xPubHex,
      displayLabel: targetPeer.displayLabel,
      roomToken: created.token,
      roomSecret: secret,
      creatorKey: created.creatorKey,
      lastTalkedAt: Date.now(),
    });
  } else {
    upsertSavedRoomHistory(input.selfPubKeyHash, {
      roomToken: created.token,
      roomSecret: secret,
      title: `1:1 DM (${created.token.slice(3, 8)})`,
      creatorKey: created.creatorKey,
      isPublic: false,
      expiresAt: null,
      lastVisitedAt: Date.now(),
    });
  }

  return {
    roomToken: created.token,
    secret,
    creatorKey: created.creatorKey,
    shareUrl: buildShareUrl({ token: created.token, isDm: true, secret }),
  };
}

/** Resolves a pairing code drop via blind lookup and returns its navigation URL with #fragment. */
export async function resolvePairingCodeToPath(code: string): Promise<{
  token: string;
  isDm: boolean;
  secret?: string;
  path: string;
}> {
  const payload = await claimCrossDevicePairing(code);
  const hash = payload.secret ? `#${encodeURIComponent(payload.secret)}` : "";
  const path = `${payload.isDm ? "/dm" : "/room"}/${payload.token}${hash}`;
  return {
    token: payload.token,
    isDm: payload.isDm,
    secret: payload.secret,
    path,
  };
}

/** Saves an Open Lobby public room locally and returns its navigation URL. */
export function recordPublicRoomEntry(input: {
  selfPubKeyHash: string;
  roomToken: string;
  openSecret: string;
  title: string;
  expiresAt: number | null;
}): string {
  upsertSavedRoomHistory(input.selfPubKeyHash, {
    roomToken: input.roomToken,
    roomSecret: input.openSecret,
    title: input.title,
    isPublic: true,
    expiresAt: input.expiresAt,
    lastVisitedAt: Date.now(),
  });
  const hash = input.openSecret
    ? `#${encodeURIComponent(input.openSecret)}`
    : "";
  return `/room/${input.roomToken}${hash}`;
}
