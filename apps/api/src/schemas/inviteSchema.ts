import { z } from "zod";
import { hexString, signedAuthHeadersSchema } from "./shared";

export { signedAuthHeadersSchema };

const boundedHexCiphertext = z
  .string()
  .min(32, "Ciphertext is too short")
  .max(16_384, "Encrypted envelope exceeds 8KB limit")
  .regex(/^[0-9a-f]+$/i, "Ciphertext must be hexadecimal")
  .refine(v => v.length % 2 === 0, "Ciphertext hex length must be even")
  .transform(v => v.toLowerCase());

export const registerIdentitySchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
});

export const pubKeyHashParamsSchema = z.object({
  pubKeyHash: hexString(32, "pubKeyHash"),
});

export const createPairingSchema = z.object({
  lookupHash: hexString(32, "lookupHash"),
  ciphertextHex: boundedHexCiphertext,
  ivHex: hexString(12, "ivHex"),
  saltHex: hexString(16, "saltHex"),
  ttlSeconds: z.number().int().min(60).max(600).optional(),
});

export const claimPairingSchema = z.object({
  lookupHash: hexString(32, "lookupHash"),
});

export const sendDirectInviteSchema = z.object({
  recipientHash: hexString(32, "recipientHash"),
  senderIdentityPubHex: hexString(32, "senderIdentityPubHex"),
  ephemeralPubHex: hexString(32, "ephemeralPubHex"),
  ivHex: hexString(12, "ivHex"),
  ciphertextHex: boundedHexCiphertext,
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
});

export const inviteIdParamsSchema = z.object({
  inviteId: z.string().regex(/^inv_[0-9a-f]{32}$/, "Invalid invite ID format"),
});

export type RegisterIdentityBody = z.infer<typeof registerIdentitySchema>;
export type CreatePairingBody = z.infer<typeof createPairingSchema>;
export type ClaimPairingBody = z.infer<typeof claimPairingSchema>;
export type SendDirectInviteBody = z.infer<typeof sendDirectInviteSchema>;
