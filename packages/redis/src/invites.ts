import type { RedisClientType } from "redis";
import { RedisKeys } from "./keys";

const IDENTITY_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days
const INVITE_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const MAX_PENDING_DIRECT_INVITES = 50;

export interface IdentityRecord {
  pubKeyHash: string;
  identityPubHex: string;
  xPubHex: string;
  updatedAt: number;
}

export interface PairingDropRecord {
  ciphertextHex: string;
  ivHex: string;
  saltHex: string;
  createdAt: number;
}

export interface DirectInviteRecord {
  inviteId: string;
  senderHash: string;
  ephemeralPubHex: string;
  ivHex: string;
  ciphertextHex: string;
  createdAt: number;
}

export interface EnqueueDirectInviteInput extends DirectInviteRecord {
  recipientHash: string;
}

export type EnqueueDirectInviteResult =
  { status: "enqueued"; expiresAt: number } | { status: "inbox_full" };

export function createInviteStore(redis: RedisClientType) {
  /** Registers or refreshes a browser identity public key card in Redis (30-day TTL). */
  async function registerIdentity(input: IdentityRecord): Promise<void> {
    const key = RedisKeys.identity(input.pubKeyHash);
    await redis
      .multi()
      .hSet(key, {
        pub_key_hash: input.pubKeyHash,
        identity_pub_hex: input.identityPubHex,
        x_pub_hex: input.xPubHex,
        updated_at: String(input.updatedAt),
      })
      .expire(key, IDENTITY_TTL_SECONDS)
      .exec();
  }

  /** Reads a peer's public key card by pubKeyHash. */
  async function getIdentity(
    pubKeyHash: string
  ): Promise<IdentityRecord | null> {
    const key = RedisKeys.identity(pubKeyHash);
    const data = await redis.hGetAll(key);
    if (!data || Object.keys(data).length === 0) return null;
    if (!data.identity_pub_hex || !data.x_pub_hex) return null;

    return {
      pubKeyHash: data.pub_key_hash ?? pubKeyHash,
      identityPubHex: data.identity_pub_hex,
      xPubHex: data.x_pub_hex,
      updatedAt: Number(data.updated_at ?? 0),
    };
  }

  /** Atomically stores a short-TTL encrypted pairing drop (returns false on collision). */
  async function createPairingDrop(input: {
    lookupHash: string;
    record: PairingDropRecord;
    ttlSeconds: number;
  }): Promise<boolean> {
    const key = RedisKeys.pairing(input.lookupHash);
    const res = await redis.set(key, JSON.stringify(input.record), {
      condition: "NX",
      expiration: { type: "EX", value: input.ttlSeconds },
    });
    return res === "OK";
  }

  /** Atomically claims and deletes a single-use pairing drop via GETDEL. */
  async function claimPairingDrop(
    lookupHash: string
  ): Promise<PairingDropRecord | null> {
    const key = RedisKeys.pairing(lookupHash);
    const raw = await redis.getDel(key);
    if (!raw) return null;

    try {
      return JSON.parse(raw) as PairingDropRecord;
    } catch {
      return null;
    }
  }

  /** Buffers an encrypted invite envelope for a peer (7d TTL, capped at 50 pending items). */
  async function enqueueDirectInvite(
    input: EnqueueDirectInviteInput
  ): Promise<EnqueueDirectInviteResult> {
    const key = RedisKeys.directInvites(input.recipientHash);
    const currentCount = await redis.hLen(key);
    if (currentCount >= MAX_PENDING_DIRECT_INVITES) {
      return { status: "inbox_full" };
    }

    const record: DirectInviteRecord = {
      inviteId: input.inviteId,
      senderHash: input.senderHash,
      ephemeralPubHex: input.ephemeralPubHex,
      ivHex: input.ivHex,
      ciphertextHex: input.ciphertextHex,
      createdAt: input.createdAt,
    };

    await redis
      .multi()
      .hSet(key, input.inviteId, JSON.stringify(record))
      .expire(key, INVITE_TTL_SECONDS)
      .exec();

    return {
      status: "enqueued",
      expiresAt: input.createdAt + INVITE_TTL_SECONDS * 1000,
    };
  }

  /** Lists all encrypted pending invite envelopes for a recipient (newest first). */
  async function listDirectInvites(
    recipientHash: string
  ): Promise<DirectInviteRecord[]> {
    const key = RedisKeys.directInvites(recipientHash);
    const values = await redis.hVals(key);
    const parsed: DirectInviteRecord[] = [];

    for (const raw of values) {
      try {
        parsed.push(JSON.parse(raw) as DirectInviteRecord);
      } catch {
        // Skip corrupted entry cleanly
      }
    }

    return parsed.sort((a, b) => b.createdAt - a.createdAt);
  }

  /** Surgically deletes one invite envelope in O(1) once accepted/dismissed. */
  async function ackDirectInvite(
    recipientHash: string,
    inviteId: string
  ): Promise<boolean> {
    const key = RedisKeys.directInvites(recipientHash);
    const removed = await redis.hDel(key, inviteId);
    return removed > 0;
  }

  return {
    registerIdentity,
    getIdentity,
    createPairingDrop,
    claimPairingDrop,
    enqueueDirectInvite,
    listDirectInvites,
    ackDirectInvite,
  };
}
