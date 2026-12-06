import { SignedAuthMessages, type IdentityKeypair } from "@toku/crypto";
import { api } from "./api";
import { sendEncryptedDirectInvite } from "./share";
import { createClientSecretAndHash, signIdentityAction } from "./signed-client";

export interface LobbyPeerItem {
  pubKeyHash: string;
  identityPubHex: string;
  xPubHex: string;
  displayLabel: string;
  topic: string;
  updatedAt: number;
  online: boolean;
}

export interface LobbyRoomItem {
  roomToken: string;
  creatorHash: string;
  title: string;
  topic: string;
  openSecret: string;
  maxParticipants: number;
  createdAt: number;
  expiresAt: number | null;
  memberCount: number;
  onlineCount: number;
  remainingSeconds: number | null;
}

export interface OpenLobbySnapshot {
  peers: LobbyPeerItem[];
  rooms: LobbyRoomItem[];
}

export async function fetchOpenLobby(limit = 30): Promise<OpenLobbySnapshot> {
  const res = await api.v1.api.lobby.$get({
    query: { limit: String(limit) },
  });
  if (!res.ok) throw new Error("Failed to load Open Lobby");
  const json = await res.json();
  return json.data;
}

export async function setDiscoverableInLobby(input: {
  identity: IdentityKeypair;
  discoverable: boolean;
  ghost?: boolean;
  displayLabel?: string;
  topic?: string;
}): Promise<{ discoverable: boolean; pubKeyHash: string }> {
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.setLobbyPresence(hash, input.discoverable, ts)
  );

  const res = await api.v1.api.lobby.presence.$put({
    json: {
      identityPubHex: auth.identityPubHex,
      timestamp: auth.timestamp,
      signatureHex: auth.signatureHex,
      discoverable: input.discoverable,
      ghost: input.ghost,
      displayLabel: input.displayLabel,
      topic: input.topic,
    },
  });
  if (!res.ok) throw new Error("Failed to update Open Lobby presence");
  const json = await res.json();
  return json.data;
}

/** Enters the 1:1 Quick Match queue and automatically initiates an E2EE DM if paired immediately. */
export async function startQuickDmMatch(input: {
  identity: IdentityKeypair;
  ghost?: boolean;
  displayLabel?: string;
  topic?: string;
}): Promise<
  | { status: "waiting"; expiresInSeconds: number }
  | {
      status: "matched";
      roomToken: string;
      roomSecret: string;
      creatorKey: string;
      peer: {
        pubKeyHash: string;
        identityPubHex: string;
        xPubHex: string;
        displayLabel: string;
        topic?: string;
      };
    }
> {
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.matchLobby(hash, ts)
  );

  const res = await api.v1.api.lobby.match.$post({
    json: {
      identityPubHex: auth.identityPubHex,
      timestamp: auth.timestamp,
      signatureHex: auth.signatureHex,
      ghost: input.ghost,
      displayLabel: input.displayLabel,
      topic: input.topic,
    },
  });
  if (!res.ok) throw new Error("Failed to enter 1:1 Quick Match");
  const json = await res.json();

  if (json.data.status === "waiting") {
    return json.data;
  }

  const { secret, passwordHash } = await createClientSecretAndHash();
  const roomRes = await api.v1.api.rooms.$post({
    json: {
      isDm: true,
      passwordHash,
      maxParticipants: 2,
    },
  });
  if (!roomRes.ok) throw new Error("Failed to initialize matched DM room");
  const roomJson = await roomRes.json();

  await sendEncryptedDirectInvite({
    sender: input.identity,
    recipientHash: json.data.peer.pubKeyHash,
    payload: {
      token: roomJson.data.token,
      isDm: true,
      secret,
    },
  });

  return {
    status: "matched",
    roomToken: roomJson.data.token,
    roomSecret: secret,
    creatorKey: roomJson.data.creatorKey,
    peer: json.data.peer,
  };
}

export async function cancelQuickDmMatch(
  identity: IdentityKeypair
): Promise<void> {
  const auth = await signIdentityAction(identity, (hash, ts) =>
    SignedAuthMessages.matchLobby(hash, ts)
  );

  const res = await api.v1.api.lobby.match.$delete(
    {},
    { headers: auth.headers }
  );
  if (!res.ok) throw new Error("Failed to cancel 1:1 Quick Match");
}

export async function publishRoomToLobby(input: {
  identity: IdentityKeypair;
  roomToken: string;
  creatorKey: string;
  title: string;
  topic?: string;
  openSecret?: string;
}): Promise<{ published: boolean; roomToken: string }> {
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.publishLobbyRoom(hash, input.roomToken, ts)
  );

  const res = await api.v1.api.lobby.rooms.$post({
    json: {
      identityPubHex: auth.identityPubHex,
      timestamp: auth.timestamp,
      signatureHex: auth.signatureHex,
      roomToken: input.roomToken,
      creatorKey: input.creatorKey,
      title: input.title,
      topic: input.topic,
      openSecret: input.openSecret,
    },
  });
  if (!res.ok) throw new Error("Failed to list room in Open Lobby");
  const json = await res.json();
  return json.data;
}

export async function unpublishRoomFromLobby(input: {
  identity: IdentityKeypair;
  roomToken: string;
  creatorKey: string;
}): Promise<void> {
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.unpublishLobbyRoom(hash, input.roomToken, ts)
  );

  const res = await api.v1.api.lobby.rooms[":token"].$delete(
    { param: { token: input.roomToken } },
    {
      headers: {
        ...auth.headers,
        "x-creator-key": input.creatorKey,
      },
    }
  );
  if (!res.ok) throw new Error("Failed to remove room from Open Lobby");
}
