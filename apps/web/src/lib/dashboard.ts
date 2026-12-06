import { type IdentityKeypair } from "@toku/crypto";
import { api } from "./api";
import { sendEncryptedDirectInvite } from "./share";
import { createClientSecretAndHash } from "./signed-client";

const DASHBOARD_STORAGE_PREFIX = "toku:dashboard:v1:";
const MAX_HISTORY_ENTRIES = 100;

export interface SavedDmPeer {
  peerHash: string;
  identityPubHex: string;
  xPubHex: string;
  displayLabel: string;
  roomToken: string;
  roomSecret: string;
  creatorKey?: string;
  lastTalkedAt: number;
}

export interface SavedRoomEntry {
  roomToken: string;
  roomSecret: string;
  title: string;
  creatorKey?: string;
  isPublic: boolean;
  expiresAt: number | null;
  lastVisitedAt: number;
}

export interface DashboardHistory {
  peers: SavedDmPeer[];
  rooms: SavedRoomEntry[];
}

function emptyHistory(): DashboardHistory {
  return { peers: [], rooms: [] };
}

function storageKey(pubKeyHash: string): string {
  return `${DASHBOARD_STORAGE_PREFIX}${pubKeyHash}`;
}

function writeHistory(pubKeyHash: string, history: DashboardHistory): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      storageKey(pubKeyHash),
      JSON.stringify(history)
    );
  } catch {
    // Ignore storage failures cleanly
  }
}

/** Loads recent DM peers and saved rooms stored locally in this browser for the active identity. */
export function loadDashboardHistory(pubKeyHash: string): DashboardHistory {
  if (typeof window === "undefined") return emptyHistory();
  try {
    const raw = window.localStorage.getItem(storageKey(pubKeyHash));
    if (!raw) return emptyHistory();
    const parsed = JSON.parse(raw) as Partial<DashboardHistory>;
    return {
      peers: Array.isArray(parsed.peers) ? parsed.peers : [],
      rooms: Array.isArray(parsed.rooms) ? parsed.rooms : [],
    };
  } catch {
    return emptyHistory();
  }
}

/** Records or updates a DM peer on the Dashboard so the user can restart a talk after leaving. */
export function upsertDmPeerHistory(
  pubKeyHash: string,
  peer: SavedDmPeer
): DashboardHistory {
  const history = loadDashboardHistory(pubKeyHash);
  const remaining = history.peers.filter(p => p.peerHash !== peer.peerHash);
  const nextPeers = [peer, ...remaining]
    .sort((a, b) => b.lastTalkedAt - a.lastTalkedAt)
    .slice(0, MAX_HISTORY_ENTRIES);

  const next = { ...history, peers: nextPeers };
  writeHistory(pubKeyHash, next);
  return next;
}

export function removeDmPeerHistory(
  pubKeyHash: string,
  peerHash: string
): DashboardHistory {
  const history = loadDashboardHistory(pubKeyHash);
  const next = {
    ...history,
    peers: history.peers.filter(p => p.peerHash !== peerHash),
  };
  writeHistory(pubKeyHash, next);
  return next;
}

/** Records or updates a joined room on the Dashboard until its TTL expires. */
export function upsertSavedRoomHistory(
  pubKeyHash: string,
  room: SavedRoomEntry
): DashboardHistory {
  const history = loadDashboardHistory(pubKeyHash);
  const remaining = history.rooms.filter(r => r.roomToken !== room.roomToken);
  const nextRooms = [room, ...remaining]
    .sort((a, b) => b.lastVisitedAt - a.lastVisitedAt)
    .slice(0, MAX_HISTORY_ENTRIES);

  const next = { ...history, rooms: nextRooms };
  writeHistory(pubKeyHash, next);
  return next;
}

export function removeSavedRoomHistory(
  pubKeyHash: string,
  roomToken: string
): DashboardHistory {
  const history = loadDashboardHistory(pubKeyHash);
  const next = {
    ...history,
    rooms: history.rooms.filter(r => r.roomToken !== roomToken),
  };
  writeHistory(pubKeyHash, next);
  return next;
}

/** Reopens an existing long-lived DM or provisions and invites a fresh DM if the previous one was purged. */
export async function reopenOrStartDmWithPeer(input: {
  identity: IdentityKeypair;
  selfPubKeyHash: string;
  peer: SavedDmPeer;
}): Promise<{
  action: "rejoin" | "created_and_invited";
  roomToken: string;
  roomSecret: string;
  creatorKey?: string;
}> {
  const checkRes = await api.v1.api.rooms[":token"].$get({
    param: { token: input.peer.roomToken },
  });

  if (checkRes.ok) {
    upsertDmPeerHistory(input.selfPubKeyHash, {
      ...input.peer,
      lastTalkedAt: Date.now(),
    });
    return {
      action: "rejoin",
      roomToken: input.peer.roomToken,
      roomSecret: input.peer.roomSecret,
      creatorKey: input.peer.creatorKey,
    };
  }

  const { secret, passwordHash } = await createClientSecretAndHash();
  const createRes = await api.v1.api.rooms.$post({
    json: {
      isDm: true,
      passwordHash,
      maxParticipants: 2,
    },
  });
  if (!createRes.ok) throw new Error("Failed to create 1:1 DM session");

  const created = await createRes.json();
  const roomToken = created.data.token;
  const creatorKey = created.data.creatorKey;

  await sendEncryptedDirectInvite({
    sender: input.identity,
    recipientHash: input.peer.peerHash,
    payload: {
      token: roomToken,
      isDm: true,
      secret,
    },
  });

  upsertDmPeerHistory(input.selfPubKeyHash, {
    ...input.peer,
    roomToken,
    roomSecret: secret,
    creatorKey,
    lastTalkedAt: Date.now(),
  });

  return {
    action: "created_and_invited",
    roomToken,
    roomSecret: secret,
    creatorKey,
  };
}
