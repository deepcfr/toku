import { SignedAuthMessages } from "@toku/crypto";
import {
  createLobbyStore,
  createPresenceStore,
  createRoomStore,
  type HeartbeatResult,
  type RoomMemberKey,
  type SetRoomPresenceInput,
} from "@toku/redis";
import {
  verifySignedAction,
  type ParsedSignedHeaders,
} from "../lib/signedAuth";
import { redis } from "../redis";
import type {
  PresenceHeartbeatBody,
  PresenceQueryBody,
} from "../schemas/presenceSchema";

const presenceStore = createPresenceStore(redis.client);
const lobbyStore = createLobbyStore(redis.client);
const roomStore = createRoomStore(redis.client);

export interface DashboardRoomPresence {
  active: boolean;
  isDm: boolean;
  memberCount: number;
  onlineCount: number;
  remainingSeconds: number | null;
}

export interface DashboardPresenceResult {
  onlinePeers: Record<string, boolean>;
  rooms: Record<string, DashboardRoomPresence>;
}

// marks a user active in a room on initial socket open (visible or ghost)
export async function setUserOnline(input: SetRoomPresenceInput) {
  await presenceStore.setPresence(input);
}

// renews the 20s lease periodically and handles live ghost-mode transitions
export async function refreshHeartbeat(
  input: SetRoomPresenceInput
): Promise<HeartbeatResult> {
  return presenceStore.heartbeat(input);
}

// removes room presence on explicit exit or socket close
export async function setUserOffline(input: RoomMemberKey) {
  await presenceStore.removePresence(input);
}

// returns true ONLY when visibly online (ghost mode returns false)
export async function isUserOnline(input: RoomMemberKey) {
  return presenceStore.isPresent(input);
}

// returns true whenever socket lease is active (both visible and ghost mode)
export async function isUserConnected(input: RoomMemberKey) {
  return presenceStore.isLiveConnected(input);
}

// scans all visibly online pubKeyHashes in a room (never leaks ghost mode users)
export async function getAllOnlineMembers(roomToken: string) {
  return presenceStore.getOnlineMembers(roomToken);
}

// updates global user presence lease (supports dashboard green dots even outside rooms)
export async function syncGlobalUserPresence(input: {
  pubKeyHash: string;
  ghost?: boolean;
}) {
  await presenceStore.setUserPresence(input);
  if (input.ghost) {
    await Promise.all([
      lobbyStore.removePeerCard(input.pubKeyHash),
      lobbyStore.leaveMatchQueue(input.pubKeyHash),
    ]);
  }
}

export async function heartbeatUserPresence(
  body: PresenceHeartbeatBody
): Promise<{ pubKeyHash: string; ghost: boolean; ttlSeconds: number }> {
  const ghost = body.ghost ?? false;
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: body.identityPubHex,
    timestamp: body.timestamp,
    signatureHex: body.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.heartbeatPresence(hash, ghost, body.timestamp),
  });

  await syncGlobalUserPresence({ pubKeyHash, ghost });
  return { pubKeyHash, ghost, ttlSeconds: 20 };
}

export async function goOfflineUserPresence(
  auth: ParsedSignedHeaders
): Promise<void> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: auth.pubHex,
    timestamp: auth.timestamp,
    signatureHex: auth.sigHex,
    buildMessage: hash =>
      SignedAuthMessages.offlinePresence(hash, auth.timestamp),
  });

  await Promise.all([
    presenceStore.removeUserPresence(pubKeyHash),
    lobbyStore.removePeerCard(pubKeyHash),
    lobbyStore.leaveMatchQueue(pubKeyHash),
  ]);
}

export async function queryDashboardPresence(
  input: PresenceQueryBody
): Promise<DashboardPresenceResult> {
  const onlinePeers = await presenceStore.queryVisibleUsers(
    input.peerHashes ?? []
  );

  const rooms: Record<string, DashboardRoomPresence> = {};
  const uniqueTokens = [...new Set(input.roomTokens ?? [])];

  await Promise.all(
    uniqueTokens.map(async token => {
      const meta = await roomStore.getRoom(token);
      if (!meta) {
        rooms[token] = {
          active: false,
          isDm: token.startsWith("dm_"),
          memberCount: 0,
          onlineCount: 0,
          remainingSeconds: null,
        };
        return;
      }

      const onlineMembers = await presenceStore.getOnlineMembers(token);
      rooms[token] = {
        active: true,
        isDm: meta.isDm,
        memberCount: meta.memberCount,
        onlineCount: onlineMembers.length,
        remainingSeconds: meta.remainingSeconds,
      };
    })
  );

  return { onlinePeers, rooms };
}
