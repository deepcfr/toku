import {
  bytesToHex,
  computePubKeyHash,
  generateIdentityKeypair,
  hexToBytes,
  identityKeypairFromPrivate,
  toAgreementPublic,
  type IdentityKeypair,
} from "@toku/crypto";
import { registerLocalIdentity } from "./share";

const IDENTITY_STORAGE_KEY = "toku:identity:v1";

export interface BrowserIdentityState {
  keypair: IdentityKeypair;
  pubKeyHash: string;
  identityPubHex: string;
  xPubHex: string;
  createdAt: number;
}

interface StoredIdentityRecord {
  privateKeyHex: string;
  createdAt: number;
}

function readStoredIdentity(): StoredIdentityRecord | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(IDENTITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredIdentityRecord>;
    if (
      typeof parsed.privateKeyHex !== "string" ||
      !/^[0-9a-f]{64}$/i.test(parsed.privateKeyHex)
    ) {
      return null;
    }
    return {
      privateKeyHex: parsed.privateKeyHex.toLowerCase(),
      createdAt:
        typeof parsed.createdAt === "number" ? parsed.createdAt : Date.now(),
    };
  } catch {
    return null;
  }
}

function writeStoredIdentity(record: StoredIdentityRecord): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(record));
  } catch {
    // Ignore storage failures cleanly
  }
}

async function hydrateIdentity(
  keypair: IdentityKeypair,
  createdAt: number
): Promise<BrowserIdentityState> {
  const pubKeyHash = await computePubKeyHash(keypair.publicKey);
  const identityPubHex = bytesToHex(keypair.publicKey);
  const xPubHex = bytesToHex(toAgreementPublic(keypair.publicKey));
  return {
    keypair,
    pubKeyHash,
    identityPubHex,
    xPubHex,
    createdAt,
  };
}

/** Restores the browser's Ed25519 identity keypair or creates a fresh zero-account keypair. */
export async function loadOrCreateIdentity(): Promise<BrowserIdentityState> {
  const stored = readStoredIdentity();
  if (stored) {
    const keypair = identityKeypairFromPrivate(
      hexToBytes(stored.privateKeyHex)
    );
    return hydrateIdentity(keypair, stored.createdAt);
  }

  const keypair = generateIdentityKeypair();
  const createdAt = Date.now();
  writeStoredIdentity({
    privateKeyHex: bytesToHex(keypair.privateKey),
    createdAt,
  });
  return hydrateIdentity(keypair, createdAt);
}

/** Generates and persists a fresh local Ed25519 keypair, replacing the current device identity. */
export async function rerollLocalIdentity(): Promise<BrowserIdentityState> {
  const keypair = generateIdentityKeypair();
  const createdAt = Date.now();
  writeStoredIdentity({
    privateKeyHex: bytesToHex(keypair.privateKey),
    createdAt,
  });
  return hydrateIdentity(keypair, createdAt);
}

/** Registers this identity's public key card in Redis silently (non-fatal if offline). */
export async function syncIdentityDirectory(
  identity: IdentityKeypair
): Promise<boolean> {
  try {
    await registerLocalIdentity(identity);
    return true;
  } catch {
    return false;
  }
}
