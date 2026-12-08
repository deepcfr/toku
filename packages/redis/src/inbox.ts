import type { RedisClientType } from "redis";
import { RedisKeys } from "./keys";

const HANDLE_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const INBOX_TTL_SECONDS = 14 * 24 * 60 * 60; // 14 days
const INBOX_REPLY_TTL_SECONDS = 24 * 60 * 60; // 24 hours
const BLOCKLIST_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 days
const MAX_PENDING_QUESTIONS = 100;
const MAX_PENDING_REPLIES = 10;

const CLAIM_HANDLE_LUA = `
local handleKey = KEYS[1]
local identityHandleKey = KEYS[2]
local handle = ARGV[1]
local pubKeyHash = ARGV[2]
local identityPubHex = ARGV[3]
local xPubHex = ARGV[4]
local displayName = ARGV[5]
local bio = ARGV[6]
local newSenderSalt = ARGV[7]
local nowStr = ARGV[8]
local ttl = tonumber(ARGV[9])
local handlePrefix = ARGV[10]

local existingOwner = redis.call("HGET", handleKey, "pub_key_hash")
if existingOwner and existingOwner ~= pubKeyHash then
  return {"CONFLICT"}
end

local prevHandle = redis.call("GET", identityHandleKey)
if prevHandle and prevHandle ~= handle then
  local prevKey = handlePrefix .. prevHandle
  local prevOwner = redis.call("HGET", prevKey, "pub_key_hash")
  if prevOwner == pubKeyHash then
    redis.call("DEL", prevKey)
  end
end

local existingClaimedAt = redis.call("HGET", handleKey, "claimed_at")
local existingSalt = redis.call("HGET", handleKey, "sender_salt")
local claimedAt = existingClaimedAt or nowStr
local senderSalt = existingSalt or newSenderSalt

redis.call("HSET", handleKey,
  "handle", handle,
  "pub_key_hash", pubKeyHash,
  "identity_pub_hex", identityPubHex,
  "x_pub_hex", xPubHex,
  "display_name", displayName,
  "bio", bio,
  "sender_salt", senderSalt,
  "claimed_at", claimedAt,
  "updated_at", nowStr
)
redis.call("EXPIRE", handleKey, ttl)
redis.call("SET", identityHandleKey, handle, "EX", ttl)

return {"OK", claimedAt, senderSalt}
`;

const RELEASE_HANDLE_LUA = `
local handleKey = KEYS[1]
local identityHandleKey = KEYS[2]
local pubKeyHash = ARGV[1]
local handle = ARGV[2]

local owner = redis.call("HGET", handleKey, "pub_key_hash")
if not owner then
  return 0
end
if owner ~= pubKeyHash then
  return -1
end

redis.call("DEL", handleKey)
if redis.call("GET", identityHandleKey) == handle then
  redis.call("DEL", identityHandleKey)
end

return 1
`;

export interface HandleRecord {
  handle: string;
  pubKeyHash: string;
  identityPubHex: string;
  xPubHex: string;
  displayName: string;
  bio: string;
  senderSalt: string;
  claimedAt: number;
  updatedAt: number;
}

export interface ClaimHandleInput {
  handle: string;
  pubKeyHash: string;
  identityPubHex: string;
  xPubHex: string;
  displayName: string;
  bio: string;
  senderSalt: string;
  now: number;
}

export type ClaimHandleResult =
  { status: "claimed"; record: HandleRecord } | { status: "conflict" };

export type ReleaseHandleResult = "released" | "not_found" | "forbidden";

export interface PowChallengeRecord {
  challengeId: string;
  handle: string;
  difficultyBits: number;
  issuedAt: number;
  expiresAt: number;
}

export interface InboxQuestionRecord {
  questionId: string;
  ephemeralPubHex: string;
  ivHex: string;
  ciphertextHex: string;
  senderTag: string;
  createdAt: number;
}

export interface EnqueueInboxQuestionResult {
  status: "enqueued" | "inbox_full";
  expiresAt?: number;
}

export interface InboxReplyRecord {
  replyId: string;
  handle: string;
  ephemeralPubHex: string;
  ivHex: string;
  ciphertextHex: string;
  createdAt: number;
}

export interface EnqueueInboxReplyResult {
  status: "enqueued" | "inbox_full";
  expiresAt?: number;
}

function parseHandleHash(
  fallbackHandle: string,
  data: Record<string, string>
): HandleRecord | null {
  if (!data || Object.keys(data).length === 0) return null;
  if (!data.pub_key_hash || !data.identity_pub_hex || !data.x_pub_hex) {
    return null;
  }

  return {
    handle: data.handle ?? fallbackHandle,
    pubKeyHash: data.pub_key_hash,
    identityPubHex: data.identity_pub_hex,
    xPubHex: data.x_pub_hex,
    displayName: data.display_name ?? "",
    bio: data.bio ?? "",
    senderSalt: data.sender_salt ?? "",
    claimedAt: Number(data.claimed_at ?? 0),
    updatedAt: Number(data.updated_at ?? 0),
  };
}

async function readSortedHashRecords<T extends { createdAt: number }>(
  redis: RedisClientType,
  key: string,
  sweep: boolean
): Promise<T[]> {
  let values: string[] = [];

  if (sweep) {
    const results = await redis.multi().hVals(key).del(key).exec();
    const first = results?.[0];
    if (Array.isArray(first)) {
      values = first.filter((v): v is string => typeof v === "string");
    }
  } else {
    values = await redis.hVals(key);
  }

  const parsed: T[] = [];
  for (const raw of values) {
    try {
      parsed.push(JSON.parse(raw) as T);
    } catch {
      // Ignore malformed entries
    }
  }

  return parsed.sort((a, b) => b.createdAt - a.createdAt);
}

export function createInboxStore(redis: RedisClientType) {
  /** Atomically claims or updates a unique @handle bound to one Ed25519 identity. */
  async function claimHandle(
    input: ClaimHandleInput
  ): Promise<ClaimHandleResult> {
    const raw = (await redis.eval(CLAIM_HANDLE_LUA, {
      keys: [
        RedisKeys.handle(input.handle),
        RedisKeys.identityHandle(input.pubKeyHash),
      ],
      arguments: [
        input.handle,
        input.pubKeyHash,
        input.identityPubHex,
        input.xPubHex,
        input.displayName,
        input.bio,
        input.senderSalt,
        String(input.now),
        String(HANDLE_TTL_SECONDS),
        "toku:handle:",
      ],
    })) as unknown[];

    if (!Array.isArray(raw) || raw[0] !== "OK") {
      return { status: "conflict" };
    }

    const claimedAt = Number(raw[1] ?? input.now);
    const senderSalt = String(raw[2] ?? input.senderSalt);

    return {
      status: "claimed",
      record: {
        handle: input.handle,
        pubKeyHash: input.pubKeyHash,
        identityPubHex: input.identityPubHex,
        xPubHex: input.xPubHex,
        displayName: input.displayName,
        bio: input.bio,
        senderSalt,
        claimedAt,
        updatedAt: input.now,
      },
    };
  }

  /** Resolves an active @handle directory record by handle name. */
  async function getHandle(handle: string): Promise<HandleRecord | null> {
    const normalized = handle.toLowerCase();
    const data = await redis.hGetAll(RedisKeys.handle(normalized));
    return parseHandleHash(normalized, data);
  }

  /** Looks up the active @handle currently claimed by a pubKeyHash, if any. */
  async function getHandleByIdentity(
    pubKeyHash: string
  ): Promise<HandleRecord | null> {
    const handle = await redis.get(RedisKeys.identityHandle(pubKeyHash));
    if (!handle) return null;
    const record = await getHandle(handle);
    if (!record || record.pubKeyHash !== pubKeyHash) {
      return null;
    }
    return record;
  }

  /** Releases a handle if owned by pubKeyHash. */
  async function releaseHandle(
    handle: string,
    pubKeyHash: string
  ): Promise<ReleaseHandleResult> {
    const normalized = handle.toLowerCase();
    const res = Number(
      await redis.eval(RELEASE_HANDLE_LUA, {
        keys: [
          RedisKeys.handle(normalized),
          RedisKeys.identityHandle(pubKeyHash),
        ],
        arguments: [pubKeyHash, normalized],
      })
    );

    if (res === 1) return "released";
    if (res === -1) return "forbidden";
    return "not_found";
  }

  /** Refreshes handle TTL when active inbox operations occur. */
  async function refreshHandleTtl(
    handle: string,
    pubKeyHash: string
  ): Promise<void> {
    await redis
      .multi()
      .expire(RedisKeys.handle(handle), HANDLE_TTL_SECONDS)
      .expire(RedisKeys.identityHandle(pubKeyHash), HANDLE_TTL_SECONDS)
      .exec();
  }

  /** Stores a single-use Hashcash PoW challenge with short TTL. */
  async function createPowChallenge(
    record: PowChallengeRecord,
    ttlSeconds: number
  ): Promise<void> {
    await redis.set(
      RedisKeys.inboxChallenge(record.challengeId),
      JSON.stringify(record),
      { expiration: { type: "EX", value: ttlSeconds } }
    );
  }

  /** Atomically consumes and returns a single-use Hashcash PoW challenge via GETDEL. */
  async function consumePowChallenge(
    challengeId: string
  ): Promise<PowChallengeRecord | null> {
    const raw = await redis.getDel(RedisKeys.inboxChallenge(challengeId));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as PowChallengeRecord;
    } catch {
      return null;
    }
  }

  /** Buffers an encrypted anonymous question envelope for a handle owner. */
  async function enqueueInboxQuestion(input: {
    handle: string;
    question: InboxQuestionRecord;
  }): Promise<EnqueueInboxQuestionResult> {
    const key = RedisKeys.inboxMessages(input.handle);
    const currentCount = await redis.hLen(key);
    if (currentCount >= MAX_PENDING_QUESTIONS) {
      return { status: "inbox_full" };
    }

    await redis
      .multi()
      .hSet(key, input.question.questionId, JSON.stringify(input.question))
      .expire(key, INBOX_TTL_SECONDS)
      .exec();

    return {
      status: "enqueued",
      expiresAt: input.question.createdAt + INBOX_TTL_SECONDS * 1000,
    };
  }

  /** Lists encrypted inbox questions (optionally sweeping the hash atomically on read). */
  async function listInboxQuestions(
    handle: string,
    sweep = false
  ): Promise<InboxQuestionRecord[]> {
    return readSortedHashRecords<InboxQuestionRecord>(
      redis,
      RedisKeys.inboxMessages(handle),
      sweep
    );
  }

  /** Deletes acknowledged questions (named IDs or entire buffer). */
  async function ackInboxQuestions(
    handle: string,
    questionIds?: string[]
  ): Promise<number> {
    const key = RedisKeys.inboxMessages(handle);
    if (!questionIds || questionIds.length === 0) {
      return redis.del(key);
    }
    return redis.hDel(key, questionIds);
  }

  /** Adds a salted anonymous senderTag to a handle's recipient-controlled blocklist. */
  async function blockSender(handle: string, senderTag: string): Promise<void> {
    const key = RedisKeys.inboxBlocked(handle);
    await redis
      .multi()
      .sAdd(key, senderTag)
      .expire(key, BLOCKLIST_TTL_SECONDS)
      .exec();
  }

  async function unblockSender(
    handle: string,
    senderTag: string
  ): Promise<boolean> {
    const removed = await redis.sRem(RedisKeys.inboxBlocked(handle), senderTag);
    return removed > 0;
  }

  async function isSenderBlocked(
    handle: string,
    senderTag: string
  ): Promise<boolean> {
    const member = await redis.sIsMember(
      RedisKeys.inboxBlocked(handle),
      senderTag
    );
    return Boolean(member);
  }

  async function listBlockedSenders(handle: string): Promise<string[]> {
    return redis.sMembers(RedisKeys.inboxBlocked(handle));
  }

  /** Stores a short-TTL (24h) sealed anonymous reply dead-drop keyed by visitor replyPubKeyHash. */
  async function enqueueInboxReply(input: {
    recipientHash: string;
    reply: InboxReplyRecord;
  }): Promise<EnqueueInboxReplyResult> {
    const key = RedisKeys.inboxReplies(input.recipientHash);
    const currentCount = await redis.hLen(key);
    if (currentCount >= MAX_PENDING_REPLIES) {
      return { status: "inbox_full" };
    }

    await redis
      .multi()
      .hSet(key, input.reply.replyId, JSON.stringify(input.reply))
      .expire(key, INBOX_REPLY_TTL_SECONDS)
      .exec();

    return {
      status: "enqueued",
      expiresAt: input.reply.createdAt + INBOX_REPLY_TTL_SECONDS * 1000,
    };
  }

  /** Lists encrypted anonymous replies for a throwaway replyPubKeyHash (optional atomic sweep). */
  async function listInboxReplies(
    replyPubKeyHash: string,
    sweep = false
  ): Promise<InboxReplyRecord[]> {
    return readSortedHashRecords<InboxReplyRecord>(
      redis,
      RedisKeys.inboxReplies(replyPubKeyHash),
      sweep
    );
  }

  /** Deletes acknowledged anonymous reply dead-drops for a throwaway replyPubKeyHash. */
  async function ackInboxReplies(
    replyPubKeyHash: string,
    replyIds?: string[]
  ): Promise<number> {
    const key = RedisKeys.inboxReplies(replyPubKeyHash);
    if (!replyIds || replyIds.length === 0) {
      return redis.del(key);
    }
    return redis.hDel(key, replyIds);
  }

  return {
    claimHandle,
    getHandle,
    getHandleByIdentity,
    releaseHandle,
    refreshHandleTtl,
    createPowChallenge,
    consumePowChallenge,
    enqueueInboxQuestion,
    listInboxQuestions,
    ackInboxQuestions,
    blockSender,
    unblockSender,
    isSenderBlocked,
    listBlockedSenders,
    enqueueInboxReply,
    listInboxReplies,
    ackInboxReplies,
  };
}
