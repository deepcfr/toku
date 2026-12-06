import {
  bytesToHex,
  computePubKeyHash,
  hexToBytes,
  toAgreementPublic,
  verify,
} from "@toku/crypto";
import { ForbiddenError, UnauthorizedError } from "../lib/errors";
import { signedAuthHeadersSchema } from "../schemas/shared";
import { isUserBanned } from "../services/messageService";

const MAX_AUTH_SKEW_MS = 60_000;
const utf8 = new TextEncoder();

export interface ParsedSignedHeaders {
  pubHex: string;
  timestamp: number;
  sigHex: string;
}

/** Extracts and validates canonical x-toku-* authentication headers from a request. */
export function parseSignedHeaders(req: {
  header: (name: string) => string | undefined;
}): ParsedSignedHeaders {
  const parsed = signedAuthHeadersSchema.safeParse({
    pubHex: req.header("x-toku-pub"),
    timestamp: req.header("x-toku-ts"),
    sigHex: req.header("x-toku-sig"),
  });

  if (!parsed.success) {
    throw new UnauthorizedError(
      "Missing or invalid x-toku-pub / x-toku-ts / x-toku-sig headers"
    );
  }

  return parsed.data;
}

export interface SignedActionInput {
  identityPubHex: string;
  timestamp: number;
  signatureHex: string;
  buildMessage: (pubKeyHash: string) => string;
}

export interface VerifiedIdentity {
  pubKeyHash: string;
  xPubHex: string;
}

/** Verifies timestamp freshness, Ed25519 signature, and ban status for an identity-bound request. */
export async function verifySignedAction(
  input: SignedActionInput
): Promise<VerifiedIdentity> {
  if (Math.abs(Date.now() - input.timestamp) > MAX_AUTH_SKEW_MS) {
    throw new UnauthorizedError("Signature timestamp outside allowed window");
  }

  const identityPub = hexToBytes(input.identityPubHex);
  const signature = hexToBytes(input.signatureHex);
  const pubKeyHash = await computePubKeyHash(identityPub);
  const xPubHex = bytesToHex(toAgreementPublic(identityPub));
  const payload = Uint8Array.from(utf8.encode(input.buildMessage(pubKeyHash)));

  const valid = verify({
    identityPub,
    message: payload,
    sig: signature,
  });

  if (!valid) {
    throw new UnauthorizedError("Invalid cryptographic signature");
  }

  if (await isUserBanned(pubKeyHash)) {
    throw new ForbiddenError("Identity is temporarily restricted");
  }

  return { pubKeyHash, xPubHex };
}
