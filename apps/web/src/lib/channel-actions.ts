import { SignedAuthMessages, type IdentityKeypair } from "@toku/crypto";
import { api } from "./api";
import { sha256Hex } from "./channel-crypto";
import { signIdentityAction } from "./signed-client";

export interface RoomMetadataSummary {
  token: string;
  memberCount: number;
  maxParticipants: number;
  remainingSeconds: number | null;
  isDm: boolean;
  createdAt: number;
  expiresAt: number | null;
}

/** Fetches active metadata for a DM or room token from the relay. */
export async function fetchRoomMetadata(
  token: string
): Promise<RoomMetadataSummary> {
  const res = await api.v1.api.rooms[":token"].$get({
    param: { token },
  });
  if (!res.ok) {
    const status: number = res.status;
    if (status === 410) {
      throw new Error("Session has expired");
    }
    if (status === 404) {
      throw new Error("Session was not found or has already been purged");
    }
    throw new Error("Could not load session metadata");
  }
  const json = await res.json();
  return json.data;
}

/** Fetches the latest member X25519 keyring for a joined room. */
export async function fetchSignedRoomKeyring(
  identity: IdentityKeypair,
  token: string
): Promise<{
  room: RoomMetadataSummary;
  keyring: Record<string, string>;
}> {
  const auth = await signIdentityAction(identity, (hash, ts) =>
    SignedAuthMessages.getRoomKeys(hash, token, ts)
  );

  const res = await api.v1.api.rooms[":token"].keys.$get(
    { param: { token } },
    { headers: auth.headers }
  );
  if (!res.ok) {
    throw new Error("Failed to refresh room keyring");
  }
  const json = await res.json();
  return json.data;
}

/** Deletes a burned message ciphertext from the relay database and offline queues. */
export async function burnRoomMessageOnServer(input: {
  identity: IdentityKeypair;
  token: string;
  msgId: number;
}): Promise<void> {
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.burnRoomMessage(hash, input.token, input.msgId, ts)
  );

  await api.v1.api.rooms[":token"].messages[":msgId"]
    .$delete(
      {
        param: {
          token: input.token,
          msgId: String(input.msgId),
        },
      },
      { headers: auth.headers }
    )
    .catch(() => undefined);
}

/** Cleanly leaves a room keyring without destroying it for remaining peers. */
export async function leaveRoomMembership(input: {
  identity: IdentityKeypair;
  token: string;
}): Promise<void> {
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.leaveRoom(hash, input.token, ts)
  );

  await api.v1.api.rooms[":token"].leave
    .$post({
      param: { token: input.token },
      json: {
        identityPubHex: auth.identityPubHex,
        timestamp: auth.timestamp,
        signatureHex: auth.signatureHex,
      },
    })
    .catch(() => undefined);
}

/** Purges a DM or group room across all active sockets, Redis, and PostgreSQL. */
export async function purgeChannelForEveryone(input: {
  token: string;
  creatorKey?: string;
  secret?: string;
}): Promise<void> {
  const passwordProof = input.secret
    ? await sha256Hex(input.secret)
    : undefined;

  const res = await api.v1.api.rooms[":token"].$delete({
    param: { token: input.token },
    json: {
      creatorKey: input.creatorKey,
      passwordProof,
    },
  });

  const status: number = res.status;
  if (!res.ok && status !== 404) {
    const err = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(err?.error?.message ?? "Failed to purge session");
  }
}
