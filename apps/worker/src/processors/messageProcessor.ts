import { db } from "../db";
import { logger } from "../logger";
import type { MarkDeliveredJob, TrackMessageJob } from "../types";

export async function processTrackMessage(job: TrackMessageJob): Promise<void> {
  const ciphertext = Buffer.from(job.ciphertextHex, "hex");
  const iv = Buffer.from(job.ivHex, "hex");
  const createdAt = new Date(job.createdAt);
  const burnAfterRead = Boolean(job.burn);

  try {
    await db.begin(async sql => {
      await sql`
        INSERT INTO room_messages (room_token, message_id, ciphertext, iv, burn_after_read, created_at)
        VALUES (
          ${job.roomToken},
          ${job.msgId},
          ${ciphertext},
          ${iv},
          ${burnAfterRead},
          ${createdAt}
        )
        ON CONFLICT (room_token, message_id) DO NOTHING
      `;

      if (job.recipientHashes.length > 0) {
        const rows = job.recipientHashes.map(recipientHash => ({
          room_token: job.roomToken,
          recipient_hash: recipientHash,
          message_id: job.msgId,
          status: "PENDING" as const,
          attempted_at: createdAt,
        }));

        await sql`
          INSERT INTO delivery_receipts ${sql(
            rows,
            "room_token",
            "recipient_hash",
            "message_id",
            "status",
            "attempted_at"
          )}
        `;
      }
    });

    logger.debug(
      {
        roomToken: job.roomToken,
        msgId: job.msgId,
        recipients: job.recipientHashes.length,
      },
      "Tracked message and delivery receipts in database"
    );
  } catch (err: unknown) {
    // PostgreSQL foreign key violation error code
    // If the room was already deleted or expired, gracefully discard the job
    if ((err as { code?: string }).code === "23503") {
      logger.debug(
        { roomToken: job.roomToken, msgId: job.msgId },
        "Room or message no longer exists; dropped track message job"
      );
      return;
    }
    throw err;
  }
}

export async function processMarkDelivered(
  job: MarkDeliveredJob
): Promise<void> {
  const deliveredAt = new Date(job.deliveredAt);

  const { updatedCount, burnedCount } = await db.begin(async sql => {
    const updated = await sql`
      UPDATE delivery_receipts
      SET status = 'DELIVERED', delivered_at = ${deliveredAt}
      WHERE room_token = ${job.roomToken}
        AND message_id = ${job.msgId}
        AND recipient_hash = ${job.recipientHash}
        AND delivered_at IS NULL
      RETURNING id
    `;

    const burned = await sql`
      DELETE FROM room_messages m
      WHERE m.room_token = ${job.roomToken}
        AND m.message_id = ${job.msgId}
        AND m.burn_after_read = TRUE
        AND NOT EXISTS (
          SELECT 1 FROM delivery_receipts dr
          WHERE dr.room_token = m.room_token
            AND dr.message_id = m.message_id
            AND dr.status = 'PENDING'
        )
      RETURNING m.message_id
    `;

    return {
      updatedCount: updated.length,
      burnedCount: burned.length,
    };
  });

  logger.debug(
    {
      roomToken: job.roomToken,
      msgId: job.msgId,
      recipientHash: job.recipientHash,
      rowsUpdated: updatedCount,
      burned: burnedCount > 0,
    },
    "Updated delivery receipt status"
  );
}
