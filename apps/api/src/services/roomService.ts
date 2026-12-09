import {
  bytesToHex,
  randomToken,
  sha256,
  SignedAuthMessages,
  timingSafeEqual,
} from "@toku/crypto";
import type { RoomRow } from "@toku/db";
import {
  createInviteStore,
  createLobbyStore,
  createRoomStore,
  type AddRoomMemberInput,
  type AddRoomMemberResult,
  type RoomMemberKey,
} from "@toku/redis";
import { db } from "../db";
import {
  ConflictError,
  ForbiddenError,
  GoneError,
  NotFoundError,
  UnauthorizedError,
} from "../lib/errors";
import { verifySignedAction } from "../lib/signedAuth";
import { redis } from "../redis";
import type {
  CreateRoomBody,
  JoinRoomBody,
  LeaveRoomBody,
} from "../schemas/roomSchema";
import { MAX_ROOM_DURATION_SECONDS } from "../schemas/roomSchema";
import {
  broadcastToRoom,
  evictOfflineMessage,
  ROOM_PURGED_CONTROL,
} from "./messageService";

export interface PublicRoomMetadata {
  token: string;
  memberCount: number;
  maxParticipants: number;
  remainingSeconds: number | null;
  isDm: boolean;
  createdAt: number;
  expiresAt: number | null;
}

export interface CreateRoomResult extends PublicRoomMetadata {
  creatorKey: string;
}

export interface VerifyPasswordInput {
  token: string;
  passwordProof: string;
}

export interface PurgeRoomInput {
  token: string;
  creatorKey?: string;
  passwordProof?: string;
}

// create the room store
const roomStore = createRoomStore(redis.client);
const lobbyStore = createLobbyStore(redis.client);
const inviteStore = createInviteStore(redis.client);

// create room
export async function createRoom(
  input: CreateRoomBody
): Promise<CreateRoomResult> {
  const isDm = input.isDm ?? false;
  const token = randomToken(isDm ? "dm_" : "rm_");
  const creatorKey = randomToken("cr_");
  const now = Date.now();
  // DMs stay open until explicitly purged; group rooms expire on a fixed schedule
  const effectiveDuration = isDm
    ? null
    : (input.durationSeconds ?? MAX_ROOM_DURATION_SECONDS);
  const expiresAt =
    effectiveDuration === null ? null : now + effectiveDuration * 1000;
  const maxParticipants = isDm ? 2 : (input.maxParticipants ?? 16);

  // hash the creatorKey before storing into redis
  const creatorKeyHash = bytesToHex(
    await sha256(new TextEncoder().encode(creatorKey))
  );

  // insert into db
  await db`
    INSERT INTO rooms (token, created_at, expires_at, is_dm)
    VALUES (${token}, ${new Date(now)}, ${expiresAt === null ? null : new Date(expiresAt)}, ${isDm})
  `;

  // store in redis cache (with fixed TTL for rooms, or persistent for DMs)
  await roomStore.createRoom({
    roomToken: token,
    passwordHash: input.passwordHash,
    creatorKeyHash,
    durationSeconds: effectiveDuration,
    isDm,
    maxParticipants,
  });

  return {
    token,
    creatorKey,
    memberCount: 0,
    maxParticipants,
    remainingSeconds: effectiveDuration,
    isDm,
    createdAt: now,
    expiresAt,
  };
}

// get room metadata
export async function getRoomMetadata(
  token: string
): Promise<PublicRoomMetadata> {
  // check from redis first, then postgres
  // if its expired in postgres throw error
  const cached = await roomStore.getRoom(token);

  if (cached) {
    const expiresAt =
      cached.lifetimeSeconds === null
        ? null
        : cached.createdAt + cached.lifetimeSeconds * 1000;
    return {
      token,
      memberCount: cached.memberCount,
      maxParticipants: cached.maxParticipants,
      remainingSeconds: cached.remainingSeconds,
      isDm: cached.isDm,
      createdAt: cached.createdAt,
      expiresAt,
    };
  }

  const [row] = await db<RoomRow[]>`
    SELECT token, created_at, expires_at, is_dm
    FROM rooms
    WHERE token = ${token}
  `;

  if (!row) throw new NotFoundError("Room not found");

  const isDm = row.is_dm || token.startsWith("dm_");
  if (row.expires_at === null) {
    return {
      token: row.token,
      memberCount: 0,
      maxParticipants: isDm ? 2 : 16,
      remainingSeconds: null,
      isDm,
      createdAt: row.created_at.getTime(),
      expiresAt: null,
    };
  }

  const now = Date.now();
  const expiresAt = row.expires_at.getTime();
  if (expiresAt <= now) throw new GoneError("Room has expired");

  const remainingSeconds = Math.max(0, Math.floor((expiresAt - now) / 1000));

  return {
    token: row.token,
    memberCount: 0,
    maxParticipants: isDm ? 2 : 16,
    remainingSeconds,
    isDm,
    createdAt: row.created_at.getTime(),
    expiresAt,
  };
}

// verify the passwordHash
export async function verifyPassword(
  input: VerifyPasswordInput
): Promise<boolean> {
  const cached = await roomStore.getRoom(input.token);
  if (!cached) throw new NotFoundError("Room not found");

  const encoder = new TextEncoder();
  const storedBytes = encoder.encode(cached.passwordHash);
  const clientBytes = encoder.encode(input.passwordProof);

  const isValid = timingSafeEqual(storedBytes, clientBytes);
  if (!isValid) throw new UnauthorizedError("Invalid room password proof");

  return true;
}

// delete room and all its related data
export async function purgeRoom(input: PurgeRoomInput): Promise<void> {
  const cached = await roomStore.getRoom(input.token);
  if (!cached) throw new NotFoundError("Room not found");

  const encoder = new TextEncoder();

  if (cached.isDm) {
    // for 1:1 dm, either the creatorKey or the shared passwordProof can delete for both
    let authorized = false;

    // the creator wants to delete it
    if (input.creatorKey) {
      const inputHash = bytesToHex(
        await sha256(encoder.encode(input.creatorKey))
      );

      if (
        timingSafeEqual(
          encoder.encode(cached.creatorKeyHash),
          encoder.encode(inputHash)
        )
      )
        authorized = true;
    }

    // the other user
    if (!authorized && input.passwordProof) {
      if (
        timingSafeEqual(
          encoder.encode(cached.passwordHash),
          encoder.encode(input.passwordProof)
        )
      )
        authorized = true;
    }

    if (!authorized)
      throw new UnauthorizedError("Invalid creator key or password proof");
  } else {
    // group room -> only the creator can delete the room
    if (!input.creatorKey)
      throw new ForbiddenError("Only the room creator can delete this room");

    const inputHash = bytesToHex(
      await sha256(encoder.encode(input.creatorKey))
    );
    const isValid = timingSafeEqual(
      encoder.encode(cached.creatorKeyHash),
      encoder.encode(inputHash)
    );

    if (!isValid) throw new ForbiddenError("Invalid creator key");
  }

  await broadcastToRoom(input.token, ROOM_PURGED_CONTROL);
  await Promise.all([
    roomStore.deleteRoom(input.token),
    lobbyStore.unpublishRoom(input.token),
  ]);
  await db`
    DELETE FROM rooms WHERE token = ${input.token}
  `;
}

export interface JoinRoomResult {
  room: PublicRoomMetadata;
  pubKeyHash: string;
  xPubHex: string;
  keyring: Record<string, string>;
}

/** Verifies password proof + Ed25519 identity signature, joins room atomically, and returns keyring. */
export async function joinRoom(
  token: string,
  input: JoinRoomBody
): Promise<JoinRoomResult> {
  const { pubKeyHash, xPubHex } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.joinRoom(hash, token, input.timestamp),
  });

  await verifyPassword({ token, passwordProof: input.passwordProof });

  const status = await roomStore.addMember({
    roomToken: token,
    pubKeyHash,
    publicKeyBytes: xPubHex,
  });

  if (status === "not_found") {
    throw new NotFoundError("Room not found");
  }
  if (status === "room_full") {
    throw new ConflictError("Room has reached capacity", "ROOM_FULL");
  }

  await inviteStore.registerIdentity({
    pubKeyHash,
    identityPubHex: input.identityPubHex,
    xPubHex,
    updatedAt: Date.now(),
  });

  const [room, keyring] = await Promise.all([
    getRoomMetadata(token),
    roomStore.getAllPublicKeys(token),
  ]);

  return {
    room,
    pubKeyHash,
    xPubHex,
    keyring,
  };
}

/** Returns room metadata + active peer X25519 keyring for a signed room member. */
export async function getRoomKeyring(input: {
  token: string;
  identityPubHex: string;
  timestamp: number;
  signatureHex: string;
}): Promise<{ room: PublicRoomMetadata; keyring: Record<string, string> }> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.getRoomKeys(hash, input.token, input.timestamp),
  });

  const member = await isRoomMember({ roomToken: input.token, pubKeyHash });
  if (!member) {
    throw new ForbiddenError("Only room members can access the room keyring");
  }

  const [room, keyring] = await Promise.all([
    getRoomMetadata(input.token),
    roomStore.getAllPublicKeys(input.token),
  ]);

  return { room, keyring };
}

/** Removes a signed caller from a room's active membership set and keyring. */
export async function leaveRoom(
  token: string,
  input: LeaveRoomBody
): Promise<string> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.leaveRoom(hash, token, input.timestamp),
  });

  await roomStore.removeMember({ roomToken: token, pubKeyHash });
  return pubKeyHash;
}

/** Deletes a burned message ciphertext from PostgreSQL and Redis offline queues. */
export async function burnRoomMessage(input: {
  token: string;
  msgId: number;
  identityPubHex: string;
  timestamp: number;
  signatureHex: string;
}): Promise<{ purged: boolean }> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.burnRoomMessage(
        hash,
        input.token,
        input.msgId,
        input.timestamp
      ),
  });

  const member = await isRoomMember({ roomToken: input.token, pubKeyHash });
  if (!member) {
    throw new ForbiddenError("Only room members can burn messages");
  }

  const members = await roomStore.getMembers(input.token);
  await Promise.all([
    ...members.map(recipientHash =>
      evictOfflineMessage({
        pubKeyHash: recipientHash,
        roomToken: input.token,
        msgId: input.msgId,
      })
    ),
  ]);

  const deleted = await db<{ message_id: number }[]>`
    DELETE FROM room_messages
    WHERE room_token = ${input.token}
      AND message_id = ${input.msgId}
    RETURNING message_id
  `;

  return { purged: deleted.length > 0 };
}

// add member to active member set & keyring (used when joining a room)
export async function addMemberToRoom(
  input: AddRoomMemberInput
): Promise<AddRoomMemberResult> {
  return roomStore.addMember(input);
}

// remove member when socket closes or disconnects
export async function removeMemberFromRoom(
  input: RoomMemberKey
): Promise<void> {
  return roomStore.removeMember(input);
}

// fast O(1) membership check
export async function isRoomMember(input: RoomMemberKey): Promise<boolean> {
  return roomStore.isMember(input);
}

// fetch all member hashes in the room
export async function getRoomMembers(roomToken: string): Promise<string[]> {
  return roomStore.getMembers(roomToken);
}

// fetch all public keys in the room for end-to-end encryption
export async function getRoomPublicKeys(
  roomToken: string
): Promise<Record<string, string>> {
  return roomStore.getAllPublicKeys(roomToken);
}
