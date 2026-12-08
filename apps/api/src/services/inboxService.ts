import {
  bytesToHex,
  randomBytes,
  randomToken,
  sha256,
  SignedAuthMessages,
  verifyInboxPow,
} from "@toku/crypto";
import {
  createInboxStore,
  createInviteStore,
  type HandleRecord,
  type InboxQuestionRecord,
  type InboxReplyRecord,
} from "@toku/redis";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "../lib/errors";
import { verifySignedAction } from "../lib/signedAuth";
import { redis } from "../redis";
import type {
  AckInboxQuestionsBody,
  AckInboxRepliesBody,
  BlockSenderBody,
  ClaimHandleBody,
  SendInboxReplyBody,
  SubmitInboxQuestionBody,
} from "../schemas/inboxSchema";
import { dispatchPushWake } from "./pushService";

const POW_CHALLENGE_TTL_SECONDS = 300; // 5 minutes
const POW_DIFFICULTY_BITS = 16;
const utf8 = new TextEncoder();

const inboxStore = createInboxStore(redis.client);
const inviteStore = createInviteStore(redis.client);

export interface PublicHandleRecord {
  handle: string;
  pubKeyHash: string;
  identityPubHex: string;
  xPubHex: string;
  displayName: string;
  bio: string;
  claimedAt: number;
  updatedAt: number;
}

function toPublicHandle(record: HandleRecord): PublicHandleRecord {
  return {
    handle: record.handle,
    pubKeyHash: record.pubKeyHash,
    identityPubHex: record.identityPubHex,
    xPubHex: record.xPubHex,
    displayName: record.displayName,
    bio: record.bio,
    claimedAt: record.claimedAt,
    updatedAt: record.updatedAt,
  };
}

async function computeSenderTag(
  senderSalt: string,
  handle: string,
  clientIp: string
): Promise<string> {
  const digest = await sha256(
    Uint8Array.from(utf8.encode(`${senderSalt}:${handle}:${clientIp}`))
  );
  return bytesToHex(digest).slice(0, 24);
}

async function requireOwnedHandle(input: {
  handle: string;
  identityPubHex: string;
  timestamp: number;
  signatureHex: string;
  buildMessage: (pubKeyHash: string) => string;
}): Promise<{ record: HandleRecord; pubKeyHash: string }> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: input.buildMessage,
  });

  const record = await inboxStore.getHandle(input.handle);
  if (!record) {
    throw new NotFoundError("Handle not found");
  }
  if (record.pubKeyHash !== pubKeyHash) {
    throw new ForbiddenError("Only the handle owner can access this inbox");
  }

  return { record, pubKeyHash };
}

/** Claims or updates a unique signed @handle and refreshes the owner's public key directory entry. */
export async function claimSignedHandle(
  input: ClaimHandleBody
): Promise<PublicHandleRecord> {
  const { pubKeyHash, xPubHex } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.claimHandle(hash, input.handle, input.timestamp),
  });

  const now = Date.now();
  const senderSalt = bytesToHex(randomBytes(16));

  const res = await inboxStore.claimHandle({
    handle: input.handle,
    pubKeyHash,
    identityPubHex: input.identityPubHex,
    xPubHex,
    displayName: input.displayName ?? "",
    bio: input.bio ?? "",
    senderSalt,
    now,
  });

  if (res.status === "conflict") {
    throw new ConflictError(`@${input.handle} is already claimed`);
  }

  await inviteStore.registerIdentity({
    pubKeyHash,
    identityPubHex: input.identityPubHex,
    xPubHex,
    updatedAt: now,
  });

  return toPublicHandle(res.record);
}

/** Looks up a claimed @handle's public key card and metadata. */
export async function lookupPublicHandle(
  handle: string
): Promise<PublicHandleRecord> {
  const record = await inboxStore.getHandle(handle);
  if (!record) {
    throw new NotFoundError(`@${handle} is unclaimed`);
  }
  return toPublicHandle(record);
}

/** Resolves an identity's active @handle if claimed. */
export async function lookupHandleByIdentity(
  pubKeyHash: string
): Promise<PublicHandleRecord | null> {
  const record = await inboxStore.getHandleByIdentity(pubKeyHash);
  return record ? toPublicHandle(record) : null;
}

/** Releases a handle owned by the signing keypair. */
export async function releaseSignedHandle(input: {
  handle: string;
  identityPubHex: string;
  timestamp: number;
  signatureHex: string;
}): Promise<void> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.releaseHandle(hash, input.handle, input.timestamp),
  });

  const res = await inboxStore.releaseHandle(input.handle, pubKeyHash);
  if (res === "not_found") {
    throw new NotFoundError(`@${input.handle} not found`);
  }
  if (res === "forbidden") {
    throw new ForbiddenError("Only the handle owner can release this handle");
  }
}

/** Issues a single-use Hashcash PoW challenge for anonymous submissions to :handle. */
export async function issueInboxPowChallenge(handle: string): Promise<{
  challengeId: string;
  handle: string;
  difficultyBits: number;
  expiresAt: number;
}> {
  const record = await inboxStore.getHandle(handle);
  if (!record) {
    throw new NotFoundError(`@${handle} not found`);
  }

  const challengeId = randomToken("pow_");
  const issuedAt = Date.now();
  const expiresAt = issuedAt + POW_CHALLENGE_TTL_SECONDS * 1000;

  await inboxStore.createPowChallenge(
    {
      challengeId,
      handle: record.handle,
      difficultyBits: POW_DIFFICULTY_BITS,
      issuedAt,
      expiresAt,
    },
    POW_CHALLENGE_TTL_SECONDS
  );

  return {
    challengeId,
    handle: record.handle,
    difficultyBits: POW_DIFFICULTY_BITS,
    expiresAt,
  };
}

/** Verifies Hashcash PoW, blocklist status, and enqueues an encrypted question envelope. */
export async function submitAnonymousQuestion(input: {
  handle: string;
  body: SubmitInboxQuestionBody;
  clientIp: string;
}): Promise<{ questionId: string; expiresAt: number }> {
  const record = await inboxStore.getHandle(input.handle);
  if (!record) {
    throw new NotFoundError(`@${input.handle} not found`);
  }

  const challenge = await inboxStore.consumePowChallenge(
    input.body.challengeId
  );
  if (
    !challenge ||
    challenge.handle !== record.handle ||
    Date.now() > challenge.expiresAt
  ) {
    throw new BadRequestError(
      "Hashcash challenge is invalid, expired, or already used",
      "INVALID_POW_CHALLENGE"
    );
  }

  const validPow = await verifyInboxPow({
    challengeId: challenge.challengeId,
    handle: record.handle,
    ciphertextHex: input.body.ciphertextHex,
    nonce: input.body.powNonce,
    difficultyBits: challenge.difficultyBits,
  });

  if (!validPow) {
    throw new BadRequestError(
      "Hashcash proof-of-work verification failed",
      "INVALID_POW_SOLUTION"
    );
  }

  const senderTag = await computeSenderTag(
    record.senderSalt,
    record.handle,
    input.clientIp
  );

  if (await inboxStore.isSenderBlocked(record.handle, senderTag)) {
    throw new ForbiddenError("Sender is blocked from this inbox");
  }

  const now = Date.now();
  const question: InboxQuestionRecord = {
    questionId: randomToken("q_"),
    ephemeralPubHex: input.body.ephemeralPubHex,
    ivHex: input.body.ivHex,
    ciphertextHex: input.body.ciphertextHex,
    senderTag,
    createdAt: now,
  };

  const enqueued = await inboxStore.enqueueInboxQuestion({
    handle: record.handle,
    question,
  });

  if (enqueued.status === "inbox_full") {
    throw new ConflictError("Recipient inbox is temporarily full");
  }

  await dispatchPushWake({
    recipientHashes: [record.pubKeyHash],
    eventType: "INBOX_MESSAGE",
    channelToken: record.handle,
  });

  return {
    questionId: question.questionId,
    expiresAt: enqueued.expiresAt ?? now,
  };
}

/** Reads encrypted questions for the handle owner (optionally sweeping atomically). */
export async function listOwnerInboxQuestions(input: {
  handle: string;
  identityPubHex: string;
  timestamp: number;
  signatureHex: string;
  sweep: boolean;
}): Promise<InboxQuestionRecord[]> {
  const { record, pubKeyHash } = await requireOwnedHandle({
    handle: input.handle,
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.listInboxQuestions(
        hash,
        input.handle,
        input.timestamp
      ),
  });

  await inboxStore.refreshHandleTtl(record.handle, pubKeyHash);
  return inboxStore.listInboxQuestions(record.handle, input.sweep);
}

/** Deletes acknowledged encrypted questions from the handle owner's inbox buffer. */
export async function ackOwnerInboxQuestions(input: {
  handle: string;
  body: AckInboxQuestionsBody;
}): Promise<number> {
  const { record } = await requireOwnedHandle({
    handle: input.handle,
    identityPubHex: input.body.identityPubHex,
    timestamp: input.body.timestamp,
    signatureHex: input.body.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.ackInboxQuestions(
        hash,
        input.handle,
        input.body.timestamp
      ),
  });

  return inboxStore.ackInboxQuestions(record.handle, input.body.questionIds);
}

/** Lists salted blocked senderTags for a handle owner. */
export async function listInboxBlocklist(input: {
  handle: string;
  identityPubHex: string;
  timestamp: number;
  signatureHex: string;
}): Promise<string[]> {
  const { record } = await requireOwnedHandle({
    handle: input.handle,
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.listInboxQuestions(
        hash,
        input.handle,
        input.timestamp
      ),
  });

  return inboxStore.listBlockedSenders(record.handle);
}

/** Blocks a salted anonymous senderTag on the owner's inbox. */
export async function blockInboxSender(input: {
  handle: string;
  body: BlockSenderBody;
}): Promise<void> {
  const { record } = await requireOwnedHandle({
    handle: input.handle,
    identityPubHex: input.body.identityPubHex,
    timestamp: input.body.timestamp,
    signatureHex: input.body.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.blockInboxSender(
        hash,
        input.handle,
        input.body.senderTag,
        input.body.timestamp
      ),
  });

  await inboxStore.blockSender(record.handle, input.body.senderTag);
}

/** Removes a salted senderTag from the owner's inbox blocklist. */
export async function unblockInboxSender(input: {
  handle: string;
  body: BlockSenderBody;
}): Promise<boolean> {
  const { record } = await requireOwnedHandle({
    handle: input.handle,
    identityPubHex: input.body.identityPubHex,
    timestamp: input.body.timestamp,
    signatureHex: input.body.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.unblockInboxSender(
        hash,
        input.handle,
        input.body.senderTag,
        input.body.timestamp
      ),
  });

  return inboxStore.unblockSender(record.handle, input.body.senderTag);
}

/** Delivers an encrypted anonymous reply dead-drop to a visitor's throwaway replyPubKeyHash and triggers push. */
export async function sendAnonymousInboxReply(input: {
  handle: string;
  body: SendInboxReplyBody;
}): Promise<{ replyId: string; expiresAt: number }> {
  const { record } = await requireOwnedHandle({
    handle: input.handle,
    identityPubHex: input.body.identityPubHex,
    timestamp: input.body.timestamp,
    signatureHex: input.body.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.sendInboxReply(
        hash,
        input.handle,
        input.body.recipientHash,
        input.body.ciphertextHex,
        input.body.timestamp
      ),
  });

  const now = Date.now();
  const reply: InboxReplyRecord = {
    replyId: randomToken("rep_"),
    handle: record.handle,
    ephemeralPubHex: input.body.ephemeralPubHex,
    ivHex: input.body.ivHex,
    ciphertextHex: input.body.ciphertextHex,
    createdAt: now,
  };

  const enqueued = await inboxStore.enqueueInboxReply({
    recipientHash: input.body.recipientHash,
    reply,
  });

  if (enqueued.status === "inbox_full") {
    throw new ConflictError("Reply dead-drop buffer is full");
  }

  await dispatchPushWake({
    recipientHashes: [input.body.recipientHash],
    eventType: "INBOX_REPLY",
    channelToken: record.handle,
  });

  return {
    replyId: reply.replyId,
    expiresAt: enqueued.expiresAt ?? now,
  };
}

/** Reads encrypted anonymous reply dead-drops authenticated by the visitor's throwaway replyKeypair. */
export async function listVisitorInboxReplies(input: {
  replyPubKeyHash: string;
  identityPubHex: string;
  timestamp: number;
  signatureHex: string;
  sweep: boolean;
}): Promise<InboxReplyRecord[]> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.readInboxReplies(hash, input.timestamp),
  });

  if (pubKeyHash !== input.replyPubKeyHash) {
    throw new ForbiddenError("Reply key does not match requested dead-drop");
  }

  return inboxStore.listInboxReplies(pubKeyHash, input.sweep);
}

/** Deletes acknowledged anonymous reply dead-drops for a throwaway replyPubKeyHash. */
export async function ackVisitorInboxReplies(input: {
  replyPubKeyHash: string;
  body: AckInboxRepliesBody;
}): Promise<number> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.body.identityPubHex,
    timestamp: input.body.timestamp,
    signatureHex: input.body.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.ackInboxReplies(hash, input.body.timestamp),
  });

  if (pubKeyHash !== input.replyPubKeyHash) {
    throw new ForbiddenError("Reply key does not match requested dead-drop");
  }

  return inboxStore.ackInboxReplies(pubKeyHash, input.body.replyIds);
}
