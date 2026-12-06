import {
  bytesToHex,
  sha256,
  SignedAuthMessages,
  timingSafeEqual,
} from "@toku/crypto";
import {
  createInviteStore,
  createLobbyStore,
  createRoomStore,
  type ActiveLobbyPeer,
  type ActiveLobbyRoom,
  type MatchResult,
} from "@toku/redis";
import { BadRequestError, ForbiddenError, NotFoundError } from "../lib/errors";
import {
  verifySignedAction,
  type ParsedSignedHeaders,
} from "../lib/signedAuth";
import { redis } from "../redis";
import type {
  LobbyMatchBody,
  LobbyPeerBody,
  LobbyRoomPublishBody,
} from "../schemas/lobbySchema";
import { syncGlobalUserPresence } from "./presenceService";

const lobbyStore = createLobbyStore(redis.client);
const inviteStore = createInviteStore(redis.client);
const roomStore = createRoomStore(redis.client);
const utf8 = new TextEncoder();

export async function listOpenLobby(limit = 30): Promise<{
  peers: ActiveLobbyPeer[];
  rooms: ActiveLobbyRoom[];
}> {
  const [peers, rooms] = await Promise.all([
    lobbyStore.listActivePeers(limit),
    lobbyStore.listActiveRooms(limit),
  ]);

  return { peers, rooms };
}

export async function setLobbyPeerPresence(
  body: LobbyPeerBody
): Promise<{ discoverable: boolean; pubKeyHash: string }> {
  const { pubKeyHash, xPubHex } = await verifySignedAction({
    identityPubHex: body.identityPubHex,
    timestamp: body.timestamp,
    signatureHex: body.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.setLobbyPresence(
        hash,
        body.discoverable,
        body.timestamp
      ),
  });

  if (!body.discoverable) {
    await lobbyStore.removePeerCard(pubKeyHash);
    return { discoverable: false, pubKeyHash };
  }

  if (body.ghost) {
    await lobbyStore.removePeerCard(pubKeyHash);
    throw new BadRequestError(
      "Disable Ghost Mode before joining the Open Lobby"
    );
  }

  const now = Date.now();
  await Promise.all([
    syncGlobalUserPresence({ pubKeyHash, ghost: false }),
    inviteStore.registerIdentity({
      pubKeyHash,
      identityPubHex: body.identityPubHex,
      xPubHex,
      updatedAt: now,
    }),
    lobbyStore.upsertPeerCard({
      pubKeyHash,
      identityPubHex: body.identityPubHex,
      xPubHex,
      displayLabel: body.displayLabel ?? "",
      topic: body.topic ?? "",
      updatedAt: now,
    }),
  ]);

  return { discoverable: true, pubKeyHash };
}

export async function requestQuickDmMatch(
  body: LobbyMatchBody
): Promise<MatchResult> {
  const { pubKeyHash, xPubHex } = await verifySignedAction({
    identityPubHex: body.identityPubHex,
    timestamp: body.timestamp,
    signatureHex: body.signatureHex,
    buildMessage: hash => SignedAuthMessages.matchLobby(hash, body.timestamp),
  });

  if (body.ghost) {
    throw new BadRequestError(
      "Disable Ghost Mode before entering 1:1 Quick Match"
    );
  }

  const now = Date.now();
  await Promise.all([
    syncGlobalUserPresence({ pubKeyHash, ghost: false }),
    inviteStore.registerIdentity({
      pubKeyHash,
      identityPubHex: body.identityPubHex,
      xPubHex,
      updatedAt: now,
    }),
  ]);

  return lobbyStore.enqueueOrMatchPeer({
    pubKeyHash,
    identityPubHex: body.identityPubHex,
    xPubHex,
    displayLabel: body.displayLabel ?? "",
    topic: body.topic ?? "",
    enqueuedAt: now,
  });
}

export async function cancelQuickDmMatch(
  auth: ParsedSignedHeaders
): Promise<void> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: auth.pubHex,
    timestamp: auth.timestamp,
    signatureHex: auth.sigHex,
    buildMessage: hash => SignedAuthMessages.matchLobby(hash, auth.timestamp),
  });

  await lobbyStore.leaveMatchQueue(pubKeyHash);
}

export async function publishPublicLobbyRoom(
  body: LobbyRoomPublishBody
): Promise<{ published: boolean; roomToken: string }> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: body.identityPubHex,
    timestamp: body.timestamp,
    signatureHex: body.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.publishLobbyRoom(hash, body.roomToken, body.timestamp),
  });

  const meta = await roomStore.getRoom(body.roomToken);
  if (!meta) throw new NotFoundError("Room not found");
  if (meta.isDm) {
    throw new BadRequestError("Direct message rooms cannot be listed publicly");
  }

  const creatorHash = bytesToHex(await sha256(utf8.encode(body.creatorKey)));
  const validCreator = timingSafeEqual(
    utf8.encode(meta.creatorKeyHash),
    utf8.encode(creatorHash)
  );
  if (!validCreator) {
    throw new ForbiddenError("Invalid creator key for room");
  }

  const expiresAt =
    meta.remainingSeconds === null
      ? null
      : Date.now() + meta.remainingSeconds * 1000;

  const published = await lobbyStore.publishRoom({
    roomToken: body.roomToken,
    creatorHash: pubKeyHash,
    title: body.title,
    topic: body.topic ?? "",
    openSecret: body.openSecret ?? "",
    maxParticipants: meta.maxParticipants,
    createdAt: meta.createdAt,
    expiresAt,
  });

  if (!published) {
    throw new NotFoundError("Room has already expired");
  }

  return { published: true, roomToken: body.roomToken };
}

export async function unpublishPublicLobbyRoom(input: {
  roomToken: string;
  creatorKey?: string;
  auth: ParsedSignedHeaders;
}): Promise<void> {
  await verifySignedAction({
    identityPubHex: input.auth.pubHex,
    timestamp: input.auth.timestamp,
    signatureHex: input.auth.sigHex,
    buildMessage: hash =>
      SignedAuthMessages.unpublishLobbyRoom(
        hash,
        input.roomToken,
        input.auth.timestamp
      ),
  });

  if (!input.creatorKey) {
    throw new ForbiddenError("Creator key is required to unlist a public room");
  }

  const meta = await roomStore.getRoom(input.roomToken);
  if (meta) {
    const creatorHash = bytesToHex(await sha256(utf8.encode(input.creatorKey)));
    const validCreator = timingSafeEqual(
      utf8.encode(meta.creatorKeyHash),
      utf8.encode(creatorHash)
    );
    if (!validCreator) {
      throw new ForbiddenError("Invalid creator key for room");
    }
  }

  await lobbyStore.unpublishRoom(input.roomToken);
}
