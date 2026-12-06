import { z } from "zod";

export const hexString = (bytes: number, label: string) =>
  z
    .string()
    .regex(
      new RegExp(`^[0-9a-f]{${bytes * 2}}$`, "i"),
      `${label} must be a ${bytes * 2}-character hex string`
    )
    .transform(v => v.toLowerCase());

export const signedAuthHeadersSchema = z.object({
  pubHex: hexString(32, "x-toku-pub"),
  timestamp: z.coerce
    .number()
    .int("x-toku-ts must be an integer timestamp")
    .positive(),
  sigHex: hexString(64, "x-toku-sig"),
});
