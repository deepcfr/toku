import { z } from "zod";
import { hexString } from "./shared";

export const lobbyListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const lobbyPeerSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int().positive(),
  signatureHex: hexString(64, "signatureHex"),
  discoverable: z.boolean(),
  ghost: z.boolean().optional(),
  displayLabel: z.string().trim().max(32).optional(),
  topic: z.string().trim().max(80).optional(),
});

export const lobbyMatchSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int().positive(),
  signatureHex: hexString(64, "signatureHex"),
  ghost: z.boolean().optional(),
  displayLabel: z.string().trim().max(32).optional(),
  topic: z.string().trim().max(80).optional(),
});

export const lobbyRoomPublishSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int().positive(),
  signatureHex: hexString(64, "signatureHex"),
  roomToken: z.string().min(1).max(64),
  creatorKey: z.string().min(1).max(128),
  title: z.string().trim().min(1).max(48),
  topic: z.string().trim().max(96).optional(),
  openSecret: z.string().max(128).optional(),
});

export const lobbyRoomTokenParamsSchema = z.object({
  token: z.string().min(1).max(64),
});

export type LobbyPeerBody = z.infer<typeof lobbyPeerSchema>;
export type LobbyMatchBody = z.infer<typeof lobbyMatchSchema>;
export type LobbyRoomPublishBody = z.infer<typeof lobbyRoomPublishSchema>;
