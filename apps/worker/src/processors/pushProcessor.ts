import {
  sendNotification,
  setVapidDetails,
  WebPushError,
  type PushSubscription,
  type RequestOptions,
  type SendResult,
} from "web-push";
import type { PushSubscriptionRow, SendPushJob } from "@toku/db";
import { config } from "../config";
import { db } from "../db";
import { logger } from "../logger";

export type PushSender = (
  subscription: PushSubscription,
  payload?: string | Buffer | null,
  options?: RequestOptions
) => Promise<SendResult>;

export interface PushDeliveryStats {
  sent: number;
  pruned: number;
  skipped: boolean;
}

let vapidConfigured = false;

function ensureVapidConfigured(): boolean {
  if (!config.VAPID_PUBLIC_KEY || !config.VAPID_PRIVATE_KEY) {
    return false;
  }

  if (!vapidConfigured) {
    setVapidDetails(
      config.VAPID_SUBJECT,
      config.VAPID_PUBLIC_KEY,
      config.VAPID_PRIVATE_KEY
    );
    vapidConfigured = true;
  }

  return true;
}

/** Sends opaque Web Push wake notifications and prunes expired 404/410 endpoints. */
export async function processSendPush(
  job: SendPushJob,
  sender: PushSender = sendNotification
): Promise<PushDeliveryStats> {
  if (job.recipientHashes.length === 0) {
    return { sent: 0, pruned: 0, skipped: false };
  }

  if (sender === sendNotification && !ensureVapidConfigured()) {
    logger.debug(
      { eventType: job.eventType },
      "VAPID keys not configured; skipping Web Push delivery"
    );
    return { sent: 0, pruned: 0, skipped: true };
  }

  const rows = await db<PushSubscriptionRow[]>`
    SELECT id, pub_key_hash, endpoint, p256dh, auth
    FROM push_subscriptions
    WHERE pub_key_hash = ANY(${job.recipientHashes})
  `;

  if (rows.length === 0) {
    return { sent: 0, pruned: 0, skipped: false };
  }

  // Push carriers (APNs / FCM) see only opaque wake metadata — never plaintext or sender IDs.
  const opaquePayload = JSON.stringify({
    type: job.eventType,
    channelToken: job.channelToken ?? null,
    ts: Date.now(),
  });

  let sent = 0;
  const expiredEndpoints: string[] = [];

  for (const row of rows) {
    const subscription: PushSubscription = {
      endpoint: row.endpoint,
      keys: {
        p256dh: row.p256dh,
        auth: row.auth,
      },
    };

    try {
      await sender(subscription, opaquePayload, {
        TTL: 3600,
        urgency: "normal",
      });
      sent += 1;
    } catch (error) {
      if (
        error instanceof WebPushError &&
        (error.statusCode === 404 || error.statusCode === 410)
      ) {
        expiredEndpoints.push(row.endpoint);
      } else {
        throw error;
      }
    }
  }

  if (expiredEndpoints.length > 0) {
    await db`
      DELETE FROM push_subscriptions
      WHERE endpoint = ANY(${expiredEndpoints})
    `;
  }

  logger.info(
    {
      eventType: job.eventType,
      sent,
      pruned: expiredEndpoints.length,
    },
    "Completed Web Push dispatch cycle"
  );

  return {
    sent,
    pruned: expiredEndpoints.length,
    skipped: false,
  };
}
