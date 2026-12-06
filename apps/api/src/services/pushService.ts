import { SignedAuthMessages } from "@toku/crypto";
import type { PushEventType, PushSubscriptionRow } from "@toku/db";
import { db } from "../db";
import { NotFoundError } from "../lib/errors";
import { logger } from "../lib/logger";
import { verifySignedAction } from "../lib/signedAuth";
import type {
  SubscribePushBody,
  UnsubscribePushBody,
} from "../schemas/pushSchema";
import { pushSendPushJob } from "./messageService";

export interface PublicPushSubscription {
  id: string;
  pubKeyHash: string;
  endpoint: string;
  updatedAt: number;
}

/** Registers or refreshes a Web Push device subscription bound to a signed pubKeyHash. */
export async function subscribeDevicePush(
  input: SubscribePushBody,
  userAgent?: string
): Promise<PublicPushSubscription> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.subscribePush(hash, input.endpoint, input.timestamp),
  });

  const [row] = await db<PushSubscriptionRow[]>`
    INSERT INTO push_subscriptions (
      pub_key_hash,
      endpoint,
      p256dh,
      auth,
      user_agent
    )
    VALUES (
      ${pubKeyHash},
      ${input.endpoint},
      ${input.keys.p256dh},
      ${input.keys.auth},
      ${userAgent ?? null}
    )
    ON CONFLICT (endpoint) DO UPDATE
    SET
      pub_key_hash = EXCLUDED.pub_key_hash,
      p256dh = EXCLUDED.p256dh,
      auth = EXCLUDED.auth,
      user_agent = COALESCE(EXCLUDED.user_agent, push_subscriptions.user_agent),
      updated_at = NOW()
    RETURNING id, pub_key_hash, endpoint, updated_at
  `;

  if (!row) {
    throw new Error("Failed to store push subscription");
  }

  return {
    id: row.id,
    pubKeyHash: row.pub_key_hash,
    endpoint: row.endpoint,
    updatedAt: row.updated_at.getTime(),
  };
}

/** Removes a Web Push subscription owned by the authenticated identity key. */
export async function unsubscribeDevicePush(
  input: UnsubscribePushBody
): Promise<void> {
  const { pubKeyHash } = await verifySignedAction({
    identityPubHex: input.identityPubHex,
    timestamp: input.timestamp,
    signatureHex: input.signatureHex,
    buildMessage: hash =>
      SignedAuthMessages.unsubscribePush(hash, input.endpoint, input.timestamp),
  });

  const deleted = await db<{ id: string }[]>`
    DELETE FROM push_subscriptions
    WHERE endpoint = ${input.endpoint}
      AND pub_key_hash = ${pubKeyHash}
    RETURNING id
  `;

  if (deleted.length === 0) {
    throw new NotFoundError("Push subscription not found");
  }
}

/** Dispatches an opaque push notification wake job without blocking live delivery. */
export async function dispatchPushWake(input: {
  recipientHashes: string[];
  eventType: PushEventType;
  channelToken?: string;
}): Promise<void> {
  if (input.recipientHashes.length === 0) return;

  try {
    await pushSendPushJob({
      type: "SEND_PUSH",
      recipientHashes: input.recipientHashes,
      eventType: input.eventType,
      channelToken: input.channelToken,
    });
  } catch (error) {
    logger.warn(
      { error, eventType: input.eventType, channelToken: input.channelToken },
      "failed to enqueue push wake job"
    );
  }
}
