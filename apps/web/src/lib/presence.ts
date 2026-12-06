import { SignedAuthMessages, type IdentityKeypair } from "@toku/crypto";
import { encode, MessageType } from "@toku/protocol";
import { api } from "./api";
import { signIdentityAction } from "./signed-client";

const GHOST_STORAGE_PREFIX = "toku:ghost:v1:";

export interface DashboardRoomStatus {
  active: boolean;
  isDm: boolean;
  memberCount: number;
  onlineCount: number;
  remainingSeconds: number | null;
}

export interface DashboardPresenceSnapshot {
  onlinePeers: Record<string, boolean>;
  rooms: Record<string, DashboardRoomStatus>;
}

export function getGhostMode(pubKeyHash: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(`${GHOST_STORAGE_PREFIX}${pubKeyHash}`) ===
      "1"
    );
  } catch {
    return false;
  }
}

export function setGhostMode(pubKeyHash: string, ghost: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${GHOST_STORAGE_PREFIX}${pubKeyHash}`,
      ghost ? "1" : "0"
    );
  } catch {
    // Ignore storage quota errors cleanly
  }
}

/** Renews the 20s global presence lease for Dashboard green dots, honoring Ghost Mode. */
export async function sendPresenceHeartbeat(
  identity: IdentityKeypair,
  ghost = false
): Promise<{ ghost: boolean; ttlSeconds: number }> {
  const auth = await signIdentityAction(identity, (hash, ts) =>
    SignedAuthMessages.heartbeatPresence(hash, ghost, ts)
  );

  const res = await api.v1.api.presence.heartbeat.$put({
    json: {
      identityPubHex: auth.identityPubHex,
      timestamp: auth.timestamp,
      signatureHex: auth.signatureHex,
      ghost,
    },
  });
  if (!res.ok) throw new Error("Failed to renew presence lease");
  const json = await res.json();
  return json.data;
}

/** Immediately clears the global presence lease on explicit disconnect or page hide. */
export async function clearPresence(identity: IdentityKeypair): Promise<void> {
  const auth = await signIdentityAction(identity, (hash, ts) =>
    SignedAuthMessages.offlinePresence(hash, ts)
  );

  await api.v1.api.presence.heartbeat.$delete({}, { headers: auth.headers });
}

/** Queries live green-dot status across DM peers and saved rooms (ghost peers return false). */
export async function queryDashboardPresence(input: {
  peerHashes?: string[];
  roomTokens?: string[];
}): Promise<DashboardPresenceSnapshot> {
  const res = await api.v1.api.presence.query.$post({
    json: {
      peerHashes: input.peerHashes?.slice(0, 50) ?? [],
      roomTokens: input.roomTokens?.slice(0, 50) ?? [],
    },
  });
  if (!res.ok) throw new Error("Failed to query dashboard presence");
  const json = await res.json();
  return json.data;
}

/** Encodes a binary PRESENCE_PING frame that also switches Ghost Mode inside active WebSockets. */
export function encodeRoomPresenceFrame(input: {
  roomToken: string;
  pubKeyHash: string;
  ghost?: boolean;
}): Uint8Array {
  return encode({
    type: MessageType.PRESENCE_PING,
    roomToken: input.roomToken,
    from: input.pubKeyHash,
    ghost: input.ghost,
  });
}
