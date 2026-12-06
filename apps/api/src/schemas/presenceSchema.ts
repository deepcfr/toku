import { z } from "zod";
import { hexString } from "./shared";

export const presenceHeartbeatSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int().positive(),
  signatureHex: hexString(64, "signatureHex"),
  ghost: z.boolean().optional(),
});

export const presenceQuerySchema = z.object({
  peerHashes: z
    .array(hexString(32, "peerHash"))
    .max(50, "Maximum 50 peer hashes per query")
    .optional(),
  roomTokens: z
    .array(z.string().min(1).max(64))
    .max(50, "Maximum 50 room tokens per query")
    .optional(),
});

export type PresenceHeartbeatBody = z.infer<typeof presenceHeartbeatSchema>;
export type PresenceQueryBody = z.infer<typeof presenceQuerySchema>;
