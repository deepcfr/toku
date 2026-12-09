import { z } from "zod";
import { hexString } from "./shared";

export const MIN_ROOM_DURATION_SECONDS = 60;
export const MAX_ROOM_DURATION_SECONDS = 7 * 24 * 60 * 60;

// validates POST /rooms req body
export const createRoomSchema = z
  .object({
    durationSeconds: z
      .number()
      .int("Duration must be an integer")
      .min(MIN_ROOM_DURATION_SECONDS, "Duration must be at least 60 seconds")
      .max(MAX_ROOM_DURATION_SECONDS, "Duration cannot exceed 7 days")
      .optional(),
    passwordHash: z.string().min(1, "Password hash is required"),
    maxParticipants: z
      .number()
      .int("Max participants must be an integer")
      .min(2, "Room must allow at least 2 participants")
      .max(16, "Room cannot exceed 16 participants")
      .optional(),
    isDm: z.boolean().optional(),
  })
  .refine(data => data.isDm === true || data.durationSeconds !== undefined, {
    message: "Duration is required for group rooms",
    path: ["durationSeconds"],
  });

// validates POST /rooms/:token/verify req body
export const verifyPasswordSchema = z.object({
  passwordProof: z.string().min(1, "Password proof is required"),
});

// validates :token route parameter (like GET /rooms/:token)
export const roomTokenParamsSchema = z.object({
  token: z.string().min(1, "Room token is required"),
});

// validates DELETE /rooms/:token req body (optional)
export const purgeRoomSchema = z
  .object({
    creatorKey: z.string().optional(),
    passwordProof: z.string().optional(),
  })
  .optional();

// validates POST /rooms/:token/join req body
export const joinRoomSchema = z.object({
  passwordProof: z.string().min(1, "Password proof is required"),
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
});

// validates POST /rooms/:token/leave req body
export const leaveRoomSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
});

// validates DELETE /rooms/:token/messages/:msgId params
export const burnMessageParamsSchema = z.object({
  token: z.string().min(1, "Room token is required"),
  msgId: z.coerce.number().int().min(0).max(65_535),
});

export type CreateRoomBody = z.infer<typeof createRoomSchema>;
export type VerifyPasswordBody = z.infer<typeof verifyPasswordSchema>;
export type RoomTokenParams = z.infer<typeof roomTokenParamsSchema>;
export type PurgeRoomBody = z.infer<typeof purgeRoomSchema>;
export type JoinRoomBody = z.infer<typeof joinRoomSchema>;
export type LeaveRoomBody = z.infer<typeof leaveRoomSchema>;
