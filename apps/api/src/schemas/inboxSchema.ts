import { z } from "zod";
import { hexString } from "./shared";

const RESERVED_HANDLES = new Set([
  "admin",
  "api",
  "ask",
  "auth",
  "dashboard",
  "dm",
  "help",
  "inbox",
  "lobby",
  "login",
  "privacy",
  "root",
  "room",
  "settings",
  "support",
  "terms",
  "toku",
  "www",
]);

const boundedHexCiphertext = z
  .string()
  .min(32, "Ciphertext is too short")
  .max(16_384, "Encrypted envelope exceeds 8KB limit")
  .regex(/^[0-9a-f]+$/i, "Ciphertext must be hexadecimal")
  .refine(v => v.length % 2 === 0, "Ciphertext hex length must be even")
  .transform(v => v.toLowerCase());

export const handleValueSchema = z
  .string()
  .trim()
  .transform(v => v.replace(/^@+/, "").toLowerCase())
  .refine(
    v => /^[a-z0-9][a-z0-9_]{1,22}[a-z0-9]$/.test(v),
    "Handle must be 3-24 chars using lowercase letters, numbers, or underscores"
  )
  .refine(
    v => !v.includes("__"),
    "Handle cannot contain consecutive underscores"
  )
  .refine(v => !RESERVED_HANDLES.has(v), "This handle is reserved");

export const handleParamsSchema = z.object({
  handle: handleValueSchema,
});

export const replyPubKeyHashParamsSchema = z.object({
  replyPubKeyHash: hexString(32, "replyPubKeyHash"),
});

export const claimHandleSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
  handle: handleValueSchema,
  displayName: z
    .string()
    .trim()
    .max(40, "Display name must be at most 40 characters")
    .optional(),
  bio: z
    .string()
    .trim()
    .max(160, "Bio must be at most 160 characters")
    .optional(),
});

export const submitInboxQuestionSchema = z.object({
  challengeId: z
    .string()
    .regex(/^pow_[0-9a-f]{32}$/, "Invalid PoW challenge format"),
  powNonce: z
    .string()
    .min(1, "PoW nonce is required")
    .max(64, "PoW nonce is too long")
    .regex(/^[0-9a-zA-Z_-]+$/, "Invalid PoW nonce characters"),
  ephemeralPubHex: hexString(32, "ephemeralPubHex"),
  ivHex: hexString(12, "ivHex"),
  ciphertextHex: boundedHexCiphertext,
});

export const listQuestionsQuerySchema = z.object({
  sweep: z
    .enum(["0", "1", "false", "true"])
    .optional()
    .transform(v => v === "1" || v === "true"),
});

export const ackInboxQuestionsSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
  questionIds: z
    .array(z.string().regex(/^q_[0-9a-f]{32}$/, "Invalid question ID"))
    .max(100)
    .optional(),
});

export const senderTagSchema = z
  .string()
  .regex(/^[0-9a-f]{24}$/i, "Invalid senderTag format")
  .transform(v => v.toLowerCase());

export const blockSenderSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
  senderTag: senderTagSchema,
});

export const sendInboxReplySchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
  recipientHash: hexString(32, "recipientHash"),
  ephemeralPubHex: hexString(32, "ephemeralPubHex"),
  ivHex: hexString(12, "ivHex"),
  ciphertextHex: boundedHexCiphertext,
});

export const ackInboxRepliesSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
  replyIds: z
    .array(z.string().regex(/^rep_[0-9a-f]{32}$/, "Invalid reply ID"))
    .max(10)
    .optional(),
});

export type ClaimHandleBody = z.infer<typeof claimHandleSchema>;
export type SubmitInboxQuestionBody = z.infer<typeof submitInboxQuestionSchema>;
export type AckInboxQuestionsBody = z.infer<typeof ackInboxQuestionsSchema>;
export type BlockSenderBody = z.infer<typeof blockSenderSchema>;
export type SendInboxReplyBody = z.infer<typeof sendInboxReplySchema>;
export type AckInboxRepliesBody = z.infer<typeof ackInboxRepliesSchema>;
