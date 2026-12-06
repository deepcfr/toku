import { z } from "zod";
import { hexString } from "./shared";

const endpointUrl = z
  .url("Subscription endpoint must be a valid URL")
  .max(2048, "Subscription endpoint is too long");

export const subscribePushSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  endpoint: endpointUrl,
  keys: z.object({
    p256dh: z.string().min(16, "Missing p256dh key").max(512),
    auth: z.string().min(8, "Missing auth secret").max(256),
  }),
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
});

export const unsubscribePushSchema = z.object({
  identityPubHex: hexString(32, "identityPubHex"),
  endpoint: endpointUrl,
  timestamp: z.number().int("Timestamp must be an integer"),
  signatureHex: hexString(64, "signatureHex"),
});

export type SubscribePushBody = z.infer<typeof subscribePushSchema>;
export type UnsubscribePushBody = z.infer<typeof unsubscribePushSchema>;
