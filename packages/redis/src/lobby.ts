import type { RedisClientType } from "redis";
import { RedisKeys } from "./keys";
import { createPresenceStore } from "./presence";
import { createRoomStore } from "./rooms";

const LOBBY_PEER_TTL_SECONDS = 25;
const MATCH_QUEUE_TTL_SECONDS = 30;
const FALLBACK_PUBLIC_ROOM_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface LobbyPeerCard {
  pubKeyHash: string;
  identityPubHex: string;
  xPubHex: string;
  displayLabel: string;
  topic: string;
  updatedAt: number;
}

export interface ActiveLobbyPeer extends LobbyPeerCard {
  online: boolean;
}

export interface MatchCandidate {
  pubKeyHash: string;
  identityPubHex: string;
  xPubHex: string;
  displayLabel: string;
  topic?: string;
  enqueuedAt: number;
}

export type MatchResult =
  | { status: "waiting"; expiresInSeconds: number }
  | { status: "matched"; role: "initiator"; peer: MatchCandidate };

export interface LobbyRoomListing {
  roomToken: string;
  creatorHash: string;
  title: string;
  topic: string;
  openSecret: string;
  maxParticipants: number;
  createdAt: number;
  expiresAt: number | null;
}

export interface ActiveLobbyRoom extends LobbyRoomListing {
  memberCount: number;
  onlineCount: number;
  remainingSeconds: number | null;
}

export function createLobbyStore(redis: RedisClientType) {
  const presence = createPresenceStore(redis);
  const rooms = createRoomStore(redis);

  /** Publishes or refreshes an opt-in discoverable peer card in the Open Lobby (25s TTL). */
  async function upsertPeerCard(card: LobbyPeerCard): Promise<void> {
    const cardKey = RedisKeys.lobbyPeer(card.pubKeyHash);
    const indexKey = RedisKeys.lobbyPeers();

    await redis
      .multi()
      .set(cardKey, JSON.stringify(card), {
        expiration: { type: "EX", value: LOBBY_PEER_TTL_SECONDS },
      })
      .zAdd(indexKey, { score: card.updatedAt, value: card.pubKeyHash })
      .exec();
  }

  /** Removes a peer card from the Open Lobby immediately (used on exit or Ghost Mode). */
  async function removePeerCard(pubKeyHash: string): Promise<void> {
    await redis
      .multi()
      .del(RedisKeys.lobbyPeer(pubKeyHash))
      .zRem(RedisKeys.lobbyPeers(), pubKeyHash)
      .exec();
  }

  /** Lists currently active, non-ghost discoverable peers in the Open Lobby. */
  async function listActivePeers(limit = 30): Promise<ActiveLobbyPeer[]> {
    const indexKey = RedisKeys.lobbyPeers();
    const candidates = await redis.zRange(indexKey, 0, limit * 2 - 1, {
      REV: true,
    });
    if (candidates.length === 0) return [];

    const cardKeys = candidates.map(hash => RedisKeys.lobbyPeer(hash));
    const presenceKeys = candidates.map(hash => RedisKeys.userPresence(hash));
    const [rawCards, presenceVals] = await Promise.all([
      redis.mGet(cardKeys),
      redis.mGet(presenceKeys),
    ]);

    const staleHashes: string[] = [];
    const active: ActiveLobbyPeer[] = [];

    for (let i = 0; i < candidates.length; i++) {
      const hash = candidates[i];
      const raw = rawCards[i];
      if (!hash) continue;

      if (!raw) {
        staleHashes.push(hash);
        continue;
      }

      // Skip peers who switched into Ghost Mode
      if (presenceVals[i] === "ghost") continue;

      try {
        const parsed = JSON.parse(raw) as LobbyPeerCard;
        active.push({
          ...parsed,
          online: presenceVals[i] === "1",
        });
      } catch {
        staleHashes.push(hash);
      }

      if (active.length >= limit) break;
    }

    if (staleHashes.length > 0) {
      await redis.zRem(indexKey, staleHashes);
    }

    return active;
  }

  /** Pairs with a waiting non-ghost peer in Redis, or enqueues caller for up to 30s. */
  async function enqueueOrMatchPeer(
    candidate: MatchCandidate
  ): Promise<MatchResult> {
    const queueKey = RedisKeys.lobbyMatchQueue();
    const selfActiveKey = RedisKeys.lobbyMatchActive(candidate.pubKeyHash);
    const now = Date.now();
    const skippedSelfEntries: string[] = [];

    for (let attempt = 0; attempt < 25; attempt++) {
      const raw = await redis.lPop(queueKey);
      if (!raw) break;

      let other: MatchCandidate | null = null;
      try {
        other = JSON.parse(raw) as MatchCandidate;
      } catch {
        continue;
      }

      if (other.pubKeyHash === candidate.pubKeyHash) {
        skippedSelfEntries.push(raw);
        continue;
      }

      if (now - other.enqueuedAt > MATCH_QUEUE_TTL_SECONDS * 1000) {
        continue;
      }

      const [stillActive, presenceVal] = await Promise.all([
        redis.get(RedisKeys.lobbyMatchActive(other.pubKeyHash)),
        redis.get(RedisKeys.userPresence(other.pubKeyHash)),
      ]);

      if (!stillActive || presenceVal === "ghost") {
        continue;
      }

      await redis.del([
        RedisKeys.lobbyMatchActive(other.pubKeyHash),
        selfActiveKey,
      ]);

      if (skippedSelfEntries.length > 0) {
        await redis.rPush(queueKey, skippedSelfEntries);
      }

      return {
        status: "matched",
        role: "initiator",
        peer: other,
      };
    }

    const encodedSelf = JSON.stringify(candidate);
    const tx = redis
      .multi()
      .set(selfActiveKey, "1", {
        expiration: { type: "EX", value: MATCH_QUEUE_TTL_SECONDS },
      })
      .rPush(queueKey, encodedSelf)
      .expire(queueKey, MATCH_QUEUE_TTL_SECONDS);

    await tx.exec();

    return {
      status: "waiting",
      expiresInSeconds: MATCH_QUEUE_TTL_SECONDS,
    };
  }

  async function leaveMatchQueue(pubKeyHash: string): Promise<void> {
    await redis.del(RedisKeys.lobbyMatchActive(pubKeyHash));
  }

  /** Lists an existing room in the opt-in Open Lobby synced with the room's TTL. */
  async function publishRoom(listing: LobbyRoomListing): Promise<boolean> {
    const ttl = await redis.ttl(RedisKeys.room(listing.roomToken));
    if (ttl === -2 || ttl === 0) return false;

    const effectiveTtl = ttl > 0 ? ttl : FALLBACK_PUBLIC_ROOM_TTL_SECONDS;
    const roomListingKey = RedisKeys.lobbyRoom(listing.roomToken);

    await redis
      .multi()
      .set(roomListingKey, JSON.stringify(listing), {
        expiration: { type: "EX", value: effectiveTtl },
      })
      .zAdd(RedisKeys.lobbyRooms(), {
        score: listing.createdAt,
        value: listing.roomToken,
      })
      .exec();

    return true;
  }

  async function unpublishRoom(roomToken: string): Promise<void> {
    await redis
      .multi()
      .del(RedisKeys.lobbyRoom(roomToken))
      .zRem(RedisKeys.lobbyRooms(), roomToken)
      .exec();
  }

  /** Lists currently active opt-in public rooms with non-ghost online participant counts. */
  async function listActiveRooms(limit = 30): Promise<ActiveLobbyRoom[]> {
    const indexKey = RedisKeys.lobbyRooms();
    const tokens = await redis.zRange(indexKey, 0, limit * 2 - 1, {
      REV: true,
    });
    if (tokens.length === 0) return [];

    const rawListings = await redis.mGet(
      tokens.map(token => RedisKeys.lobbyRoom(token))
    );

    const staleTokens: string[] = [];
    const active: ActiveLobbyRoom[] = [];

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      const raw = rawListings[i];
      if (!token) continue;

      if (!raw) {
        staleTokens.push(token);
        continue;
      }

      const meta = await rooms.getRoom(token);
      if (!meta || meta.isDm) {
        staleTokens.push(token);
        await redis.del(RedisKeys.lobbyRoom(token));
        continue;
      }

      try {
        const parsed = JSON.parse(raw) as LobbyRoomListing;
        const onlineHashes = await presence.getOnlineMembers(token);
        active.push({
          ...parsed,
          memberCount: meta.memberCount,
          onlineCount: onlineHashes.length,
          remainingSeconds: meta.remainingSeconds,
        });
      } catch {
        staleTokens.push(token);
      }

      if (active.length >= limit) break;
    }

    if (staleTokens.length > 0) {
      await redis.zRem(indexKey, staleTokens);
    }

    return active;
  }

  return {
    upsertPeerCard,
    removePeerCard,
    listActivePeers,
    enqueueOrMatchPeer,
    leaveMatchQueue,
    publishRoom,
    unpublishRoom,
    listActiveRooms,
  };
}
