// Tracks active room and global presence leases with Ghost Mode visibility masking.
// Leases expire automatically after 20s if heartbeat pings stop.
import type { RedisClientType } from "redis";
import { RedisKeys } from "./keys";
import type { RoomMemberKey } from "./rooms";

const PRESENCE_LEASE_TTL_SECONDS = 20;
const PRESENCE_VISIBLE = "1";
const PRESENCE_GHOST = "ghost";

export interface SetRoomPresenceInput extends RoomMemberKey {
  ghost?: boolean;
}

export interface HeartbeatResult {
  visibilityChanged: boolean;
  visible: boolean;
}

export function createPresenceStore(redis: RedisClientType) {
  function encodeState(ghost: boolean): string {
    return ghost ? PRESENCE_GHOST : PRESENCE_VISIBLE;
  }

  // set room presence when user connects (visible or ghost mode)
  async function setPresence({
    roomToken,
    pubKeyHash,
    ghost = false,
  }: SetRoomPresenceInput) {
    const key = RedisKeys.presence(roomToken, pubKeyHash);
    await redis.set(key, encodeState(ghost), {
      expiration: { type: "EX", value: PRESENCE_LEASE_TTL_SECONDS },
    });
  }

  // called every ~7s while ws is open to renew the 20s lease and optionally switch ghost mode
  async function heartbeat({
    roomToken,
    pubKeyHash,
    ghost,
  }: SetRoomPresenceInput): Promise<HeartbeatResult> {
    const key = RedisKeys.presence(roomToken, pubKeyHash);
    const previous = await redis.get(key);
    const nextValue =
      ghost === undefined
        ? previous === PRESENCE_GHOST
          ? PRESENCE_GHOST
          : PRESENCE_VISIBLE
        : encodeState(ghost);

    await redis.set(key, nextValue, {
      expiration: { type: "EX", value: PRESENCE_LEASE_TTL_SECONDS },
    });

    const wasVisible = previous === PRESENCE_VISIBLE;
    const isVisible = nextValue === PRESENCE_VISIBLE;
    return {
      visibilityChanged: wasVisible !== isVisible,
      visible: isVisible,
    };
  }

  // remove presence when user goes offline or socket closes
  async function removePresence({ roomToken, pubKeyHash }: RoomMemberKey) {
    const key = RedisKeys.presence(roomToken, pubKeyHash);
    await redis.del(key);
  }

  // returns true ONLY when visibly online (ghost mode appears offline to peers)
  async function isPresent({
    roomToken,
    pubKeyHash,
  }: RoomMemberKey): Promise<boolean> {
    const key = RedisKeys.presence(roomToken, pubKeyHash);
    const value = await redis.get(key);
    return value === PRESENCE_VISIBLE;
  }

  // returns true when socket is actively connected (both visible and ghost mode)
  async function isLiveConnected({
    roomToken,
    pubKeyHash,
  }: RoomMemberKey): Promise<boolean> {
    const key = RedisKeys.presence(roomToken, pubKeyHash);
    const value = await redis.get(key);
    return value === PRESENCE_VISIBLE || value === PRESENCE_GHOST;
  }

  // scans all visibly active members in a room (strictly omits ghost mode users)
  async function getOnlineMembers(roomToken: string): Promise<string[]> {
    const pattern = `toku:presence:${roomToken}:*`;
    const hashes: string[] = [];

    const iterator = redis.scanIterator({
      MATCH: pattern,
      COUNT: 100,
    });

    for await (const keys of iterator) {
      if (keys.length === 0) continue;
      const values = await redis.mGet(keys);
      for (let i = 0; i < keys.length; i++) {
        if (values[i] !== PRESENCE_VISIBLE) continue;
        const hash = keys[i]?.split(":").at(-1);
        if (hash) hashes.push(hash);
      }
    }

    return hashes;
  }

  // renews a user's global dashboard presence lease (visible or ghost)
  async function setUserPresence(input: {
    pubKeyHash: string;
    ghost?: boolean;
  }): Promise<void> {
    const key = RedisKeys.userPresence(input.pubKeyHash);
    await redis.set(key, encodeState(input.ghost ?? false), {
      expiration: { type: "EX", value: PRESENCE_LEASE_TTL_SECONDS },
    });
  }

  async function removeUserPresence(pubKeyHash: string): Promise<void> {
    await redis.del(RedisKeys.userPresence(pubKeyHash));
  }

  async function isUserVisible(pubKeyHash: string): Promise<boolean> {
    const value = await redis.get(RedisKeys.userPresence(pubKeyHash));
    return value === PRESENCE_VISIBLE;
  }

  // batches dashboard green-dot checks across multiple peer hashes in O(N)
  async function queryVisibleUsers(
    pubKeyHashes: string[]
  ): Promise<Record<string, boolean>> {
    const result: Record<string, boolean> = {};
    if (pubKeyHashes.length === 0) return result;

    const unique = [...new Set(pubKeyHashes)];
    const keys = unique.map(hash => RedisKeys.userPresence(hash));
    const values = await redis.mGet(keys);

    for (let i = 0; i < unique.length; i++) {
      const hash = unique[i];
      if (!hash) continue;
      result[hash] = values[i] === PRESENCE_VISIBLE;
    }

    return result;
  }

  return {
    setPresence,
    heartbeat,
    removePresence,
    isPresent,
    isLiveConnected,
    getOnlineMembers,
    setUserPresence,
    removeUserPresence,
    isUserVisible,
    queryVisibleUsers,
  };
}
