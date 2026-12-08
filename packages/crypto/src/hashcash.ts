import { sha256 } from "./kdf";
import { bytesToHex } from "./random";

const utf8 = new TextEncoder();

export interface InboxPowInput {
  challengeId: string;
  handle: string;
  ciphertextHex: string;
  nonce: string;
  difficultyBits: number;
}

export interface SolveInboxPowInput {
  challengeId: string;
  handle: string;
  ciphertextHex: string;
  difficultyBits: number;
  maxIterations?: number;
  batchSize?: number;
}

export interface SolvedInboxPow {
  nonce: string;
  iterations: number;
  digestHex: string;
}

/** Counts leading zero bits across a byte digest from MSB to LSB. */
export function countLeadingZeroBits(bytes: Uint8Array): number {
  let zeroBits = 0;
  for (const byte of bytes) {
    if (byte === 0) {
      zeroBits += 8;
      continue;
    }
    zeroBits += Math.clz32(byte) - 24;
    break;
  }
  return zeroBits;
}

/** Builds the canonical SHA-256 preimage tying Hashcash work to one challenge, handle, and ciphertext. */
export function buildInboxPowInput(input: {
  challengeId: string;
  handle: string;
  ciphertextHex: string;
  nonce: string;
}): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(
    utf8.encode(
      `toku:pow:v1:${input.challengeId}:${input.handle.toLowerCase()}:${input.ciphertextHex.toLowerCase()}:${input.nonce}`
    )
  );
}

/** Verifies that a submitted nonce satisfies the required leading-zero-bit difficulty. */
export async function verifyInboxPow(input: InboxPowInput): Promise<boolean> {
  if (
    !Number.isInteger(input.difficultyBits) ||
    input.difficultyBits < 1 ||
    input.difficultyBits > 32
  ) {
    return false;
  }
  if (input.nonce.length === 0 || input.nonce.length > 64) {
    return false;
  }

  const digest = await sha256(buildInboxPowInput(input));
  return countLeadingZeroBits(digest) >= input.difficultyBits;
}

/** Solves an inbox Hashcash challenge in small non-blocking WebCrypto batches. */
export async function solveInboxPow(
  input: SolveInboxPowInput
): Promise<SolvedInboxPow> {
  if (
    !Number.isInteger(input.difficultyBits) ||
    input.difficultyBits < 1 ||
    input.difficultyBits > 28
  ) {
    throw new RangeError("difficultyBits must be an integer between 1 and 28");
  }

  const maxIterations = input.maxIterations ?? 5_000_000;
  const batchSize = Math.max(16, Math.min(2048, input.batchSize ?? 512));
  const prefix = `toku:pow:v1:${input.challengeId}:${input.handle.toLowerCase()}:${input.ciphertextHex.toLowerCase()}:`;

  let counter = 0;
  while (counter < maxIterations) {
    const count = Math.min(batchSize, maxIterations - counter);
    const pending: Promise<Uint8Array<ArrayBuffer>>[] = [];
    const nonces: string[] = [];

    for (let i = 0; i < count; i++) {
      const nonce = (counter + i).toString(36);
      nonces.push(nonce);
      pending.push(sha256(Uint8Array.from(utf8.encode(`${prefix}${nonce}`))));
    }

    const digests = await Promise.all(pending);
    for (let i = 0; i < digests.length; i++) {
      const digest = digests[i];
      const nonce = nonces[i];
      if (!digest || nonce === undefined) continue;
      if (countLeadingZeroBits(digest) >= input.difficultyBits) {
        return {
          nonce,
          iterations: counter + i + 1,
          digestHex: bytesToHex(digest),
        };
      }
    }

    counter += count;
  }

  throw new Error("Failed to solve Hashcash challenge within maxIterations");
}
