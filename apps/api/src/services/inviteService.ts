import { randomToken, SignedAuthMessages } from "@toku/crypto";
import {
  createInviteStore,
  type DirectInviteRecord,
  type IdentityRecord,
  type PairingDropRecord,
} from "@toku/redis";
import { BadRequestError, ConflictError, NotFoundError } from "../lib/errors";
import { verifySignedAction } from "../lib/signedAuth";
import { redis } from "../redis";
import type {
  CreatePairingBody,
  RegisterIdentityBody,
  SendDirectInviteBody,
} from "../schemas/inviteSchema";
import { dispatchPushWake } from "./pushService";

const DEFAULT_PAIRING_TTL_SECONDS = 300;
const inviteStore = createInviteStore(redis.client);

export async function registerPeerIdentity(
  input: RegisterIdentityBody
): Promise<IdentityRecord> {
  const { pubKeyHash, xPubHex } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.registerIdentity(hash, input.timestamp),
  });

  const record: IdentityRecord = {
    pubKeyHash,
    identityPubHex: input.identityPubHex,
    xPubHex,
    updatedAt: Date.now(),
  };

  await inviteStore.registerIdentity(record);
  return record;
}

export async function getPeerIdentity(
  pubKeyHash: string
): Promise<IdentityRecord> {
  const record = await inviteStore.getIdentity(pubKeyHash);
  if (!record) {
    throw new NotFoundError("Peer identity not found");
  }
  return record;
}

export async function createPairingDrop(
  input: CreatePairingBody
): Promise<{ ttlSeconds: number; expiresAt: number }> {
  const ttlSeconds = input.ttlSeconds ?? DEFAULT_PAIRING_TTL_SECONDS;
  const now = Date.now();
  const created = await inviteStore.createPairingDrop({
    lookupHash: input.lookupHash,
    ttlSeconds,
    record: {
      ciphertextHex: input.ciphertextHex,
      ivHex: input.ivHex,
      saltHex: input.saltHex,
      createdAt: now,
    },
  });

  if (!created) {
    throw new ConflictError("Pairing code already active, please retry");
  }

  return {
    ttlSeconds,
    expiresAt: now + ttlSeconds * 1000,
  };
}

export async function claimPairingDrop(
  lookupHash: string
): Promise<PairingDropRecord> {
  const record = await inviteStore.claimPairingDrop(lookupHash);
  if (!record) {
    throw new NotFoundError("Pairing code is invalid, expired, or used");
  }
  return record;
}

export async function sendDirectInvite(
  input: SendDirectInviteBody
): Promise<{ inviteId: string; expiresAt: number }> {
  const { pubKeyHash: senderHash } = await verifySignedAction({
    identityPubHex: input.senderIdentityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: () =>
      SignedAuthMessages.sendDirectInvite(
        input.recipientHash,
        input.ciphertextHex,
        input.timestamp
      ),
  });

  const recipient = await inviteStore.getIdentity(input.recipientHash);
  if (!recipient) {
    throw new NotFoundError("Recipient identity not found");
  }

  const inviteId = randomToken("inv_");
  const createdAt = Date.now();
  const result = await inviteStore.enqueueDirectInvite({
    inviteId,
    recipientHash: input.recipientHash,
    senderHash,
    ephemeralPubHex: input.ephemeralPubHex,
    ivHex: input.ivHex,
    ciphertextHex: input.ciphertextHex,
    createdAt,
  });

  if (result.status === "inbox_full") {
    throw new BadRequestError(
      "Recipient invite inbox has reached pending capacity",
      "INVITE_INBOX_FULL"
    );
  }

  await dispatchPushWake({
    recipientHashes: [input.recipientHash],
    eventType: "DIRECT_INVITE",
  });

  return { inviteId, expiresAt: result.expiresAt };
}

export async function listDirectInvites(auth: {
  pubHex: string;
  timestamp: number;
  sigHex: string;
}): Promise<DirectInviteRecord[]> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: auth.pubHex,
    timestamp: auth.timestamp,
    signatureHex: auth.sigHex,
    buildMessage: hash =>
      SignedAuthMessages.listDirectInvites(hash, auth.timestamp),
  });

  return inviteStore.listDirectInvites(pubKeyHash);
}

export async function ackDirectInvite(input: {
  inviteId: string;
  pubHex: string;
  timestamp: number;
  sigHex: string;
}): Promise<void> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.pubHex,
    timestamp: input.timestamp,
    signatureHex: input.sigHex,
    buildMessage: hash =>
      SignedAuthMessages.ackDirectInvite(hash, input.inviteId, input.timestamp),
  });

  const deleted = await inviteStore.ackDirectInvite(pubKeyHash, input.inviteId);
  if (!deleted) {
    throw new NotFoundError("Invite not found");
  }
}
