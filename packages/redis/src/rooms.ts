import type { RedisClientType } from "redis";
import { RedisKeys } from "./keys";

// all types
export interface CreateRoomInput {
  roomToken: string;
  passwordHash: string;
  creatorKeyHash: string;
  durationSeconds: number | null; // null = long-lived DM without fixed expiry
  maxParticipants?: number;
  isDm?: boolean;
}

export interface RoomMemberKey {
  roomToken: string;
  pubKeyHash: string;
}

export interface AddRoomMemberInput extends RoomMemberKey {
  publicKeyBytes: string;
}

export type AddRoomMemberResult =
  "joined" | "already_member" | "room_full" | "not_found";

const ADD_MEMBER_LUA = `
local roomKey = KEYS[1]
local membersKey = KEYS[2]
local keyringKey = KEYS[3]
local pubKeyHash = ARGV[1]
local publicKeyBytes = ARGV[2]

local ttl = redis.call("TTL", roomKey)
if ttl == -2 or ttl == 0 then
  return "NOT_FOUND"
end

local already = redis.call("SISMEMBER", membersKey, pubKeyHash)
local maxCap = tonumber(redis.call("HGET", roomKey, "max_participants") or "16")
local currentCount = redis.call("SCARD", membersKey)

if already == 0 and currentCount >= maxCap then
  return "ROOM_FULL"
end

redis.call("SADD", membersKey, pubKeyHash)
redis.call("HSET", keyringKey, pubKeyHash, publicKeyBytes)
local nextCount = redis.call("SCARD", membersKey)
redis.call("HSET", roomKey, "member_count", tostring(nextCount))

if ttl > 0 then
  redis.call("EXPIRE", roomKey, ttl)
  redis.call("EXPIRE", membersKey, ttl)
  redis.call("EXPIRE", keyringKey, ttl)
end

if already == 1 then
  return "ALREADY_MEMBER"
end
return "JOINED"
`;

const REMOVE_MEMBER_LUA = `
local roomKey = KEYS[1]
local membersKey = KEYS[2]
local keyringKey = KEYS[3]
local pubKeyHash = ARGV[1]

local ttl = redis.call("TTL", roomKey)
if ttl == -2 or ttl == 0 then
  return "NOT_FOUND"
end

redis.call("SREM", membersKey, pubKeyHash)
redis.call("HDEL", keyringKey, pubKeyHash)
local nextCount = redis.call("SCARD", membersKey)
redis.call("HSET", roomKey, "member_count", tostring(nextCount))

if ttl > 0 then
  redis.call("EXPIRE", roomKey, ttl)
  redis.call("EXPIRE", membersKey, ttl)
  redis.call("EXPIRE", keyringKey, ttl)
end

return "REMOVED"
`;

export interface RoomMetadata {
  createdAt: number;
  memberCount: number;
  passwordHash: string;
  creatorKeyHash: string;
  lifetimeSeconds: number | null;
  maxParticipants: number;
  isDm: boolean;
  remainingSeconds: number | null;
}

// Redis hash fields use snake_case by convention, it gives autocomplete for hSet/hGetAll
export type RoomHashFields = Record<string, string> & {
  created_at: string;
  member_count: string;
  password_hash: string;
  creator_key_hash: string;
  lifetime_seconds: string;
  max_participants: string;
  is_dm: string;
};

// create room store
export function createRoomStore(redis: RedisClientType) {
  function getKeys(roomToken: string) {
    return {
      roomKey: RedisKeys.room(roomToken),
      membersKey: RedisKeys.roomMembers(roomToken),
      keyringKey: RedisKeys.roomKeys(roomToken),
    };
  }

  // initialize room metadata with caller-provided lifetime
  async function createRoom({
    roomToken,
    passwordHash,
    creatorKeyHash,
    durationSeconds,
    maxParticipants,
    isDm = false,
  }: CreateRoomInput) {
    const { roomKey, membersKey, keyringKey } = getKeys(roomToken);
    const now = Date.now();
    const capacity = maxParticipants ?? (isDm ? 2 : 16);

    const hash: RoomHashFields = {
      created_at: String(now),
      member_count: "0",
      password_hash: passwordHash,
      creator_key_hash: creatorKeyHash,
      lifetime_seconds:
        durationSeconds === null ? "0" : String(durationSeconds),
      max_participants: String(capacity),
      is_dm: isDm ? "1" : "0",
    };

    // synchronize TTL across all three keys when bounded; omit expire for long-lived DMs
    const tx = redis.multi().hSet(roomKey, hash);
    if (durationSeconds !== null) {
      tx.expire(roomKey, durationSeconds)
        .expire(membersKey, durationSeconds)
        .expire(keyringKey, durationSeconds);
    }
    await tx.exec();
  }

  // return room metadata — hGetAll returns Record<string,string> so we cast to RoomHashFields for suggestions
  async function getRoom(roomToken: string): Promise<RoomMetadata | null> {
    const roomKey = RedisKeys.room(roomToken);
    const [data, remainingSeconds] = await Promise.all([
      redis.hGetAll(roomKey) as Promise<Partial<RoomHashFields>>,
      redis.ttl(roomKey),
    ]);

    if (!data || Object.keys(data).length === 0) return null;

    // -1 in Redis TTL means key exists with no expiration (long-lived DM)
    const isPersistent = remainingSeconds === -1;
    if (!isPersistent && remainingSeconds <= 0) return null;

    const rawLifetime = Number(data.lifetime_seconds ?? 86400);

    return {
      createdAt: Number(data.created_at ?? 0),
      memberCount: Number(data.member_count ?? 0),
      passwordHash: data.password_hash ?? "",
      creatorKeyHash: data.creator_key_hash ?? "",
      lifetimeSeconds: rawLifetime <= 0 ? null : rawLifetime,
      maxParticipants: Number(data.max_participants ?? 16),
      isDm: data.is_dm === "1",
      remainingSeconds: isPersistent ? null : remainingSeconds,
    };
  }

  // atomically deletes all the keys for a room
  async function deleteRoom(roomToken: string) {
    const { roomKey, membersKey, keyringKey } = getKeys(roomToken);
    await redis.del([roomKey, membersKey, keyringKey]);
  }

  // add a member in the room atomically, preserving exact TTL and capacity
  async function addMember({
    roomToken,
    pubKeyHash,
    publicKeyBytes,
  }: AddRoomMemberInput): Promise<AddRoomMemberResult> {
    const { roomKey, membersKey, keyringKey } = getKeys(roomToken);
    const res = String(
      await redis.eval(ADD_MEMBER_LUA, {
        keys: [roomKey, membersKey, keyringKey],
        arguments: [pubKeyHash, publicKeyBytes],
      })
    );

    if (res === "ROOM_FULL") return "room_full";
    if (res === "ALREADY_MEMBER") return "already_member";
    if (res === "NOT_FOUND") return "not_found";
    return "joined";
  }

  // remove member atomically
  async function removeMember({ roomToken, pubKeyHash }: RoomMemberKey) {
    const { roomKey, membersKey, keyringKey } = getKeys(roomToken);
    await redis.eval(REMOVE_MEMBER_LUA, {
      keys: [roomKey, membersKey, keyringKey],
      arguments: [pubKeyHash],
    });
  }

  // fast O(1) check
  async function isMember({
    roomToken,
    pubKeyHash,
  }: RoomMemberKey): Promise<boolean> {
    const { membersKey } = getKeys(roomToken);
    return (await redis.sIsMember(membersKey, pubKeyHash)) === 1;
  }

  // returns all member hashes in the room
  async function getMembers(roomToken: string): Promise<string[]> {
    const { membersKey } = getKeys(roomToken);
    return await redis.sMembers(membersKey);
  }

  // fetches all participants' public keys for pairwise X3DH derivation
  async function getAllPublicKeys(
    roomToken: string
  ): Promise<Record<string, string>> {
    const { keyringKey } = getKeys(roomToken);
    return await redis.hGetAll(keyringKey);
  }

  return {
    createRoom,
    getRoom,
    deleteRoom,
    addMember,
    removeMember,
    isMember,
    getMembers,
    getAllPublicKeys,
  };
}
