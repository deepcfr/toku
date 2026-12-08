import {
  bytesToHex,
  computePubKeyHash,
  generateIdentityKeypair,
  hexToBytes,
  identityKeypairFromPrivate,
  openForIdentity,
  sealForIdentity,
  SignedAuthMessages,
  solveInboxPow,
  toAgreementPublic,
  type IdentityKeypair,
} from "@toku/crypto";
import { api } from "./api";
import { detectPushCapabilities, subscribeToWebPush } from "./push";
import { signIdentityAction } from "./signed-client";

const utf8 = new TextEncoder();
const decode = new TextDecoder();
const RECEIPT_STORAGE_KEY = "toku:ask-receipts:v1";
const MAX_LOCAL_RECEIPTS = 40;

export interface PublicHandleProfile {
  handle: string;
  pubKeyHash: string;
  identityPubHex: string;
  xPubHex: string;
  displayName: string;
  bio: string;
  claimedAt: number;
  updatedAt: number;
}

export interface AskReceiptRecord {
  questionId: string;
  handle: string;
  questionPreview: string;
  replyPubKeyHash: string;
  replyPrivHex: string;
  replyUrl: string;
  pushEnabled: boolean;
  sentAt: number;
}

export interface DecryptedInboxQuestion {
  questionId: string;
  senderTag: string;
  question: string;
  replyXPubHex?: string;
  replyPubKeyHash?: string;
  createdAt: number;
}

export interface DecryptedInboxReply {
  replyId: string;
  handle: string;
  reply: string;
  questionPreview?: string;
  replyPubKeyHash: string;
  repliedAt: number;
}

function readAllReceipts(): AskReceiptRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECEIPT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as AskReceiptRecord[]) : [];
  } catch {
    return [];
  }
}

function writeAllReceipts(items: AskReceiptRecord[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      RECEIPT_STORAGE_KEY,
      JSON.stringify(items.slice(0, MAX_LOCAL_RECEIPTS))
    );
  } catch {
    // Ignore storage quota failures cleanly
  }
}

export function loadAskReceipts(handle?: string): AskReceiptRecord[] {
  const all = readAllReceipts();
  if (!handle) return all;
  const normalized = handle.replace(/^@+/, "").toLowerCase();
  return all.filter(item => item.handle === normalized);
}

export function saveAskReceipt(receipt: AskReceiptRecord): void {
  const existing = readAllReceipts().filter(
    item => item.replyPubKeyHash !== receipt.replyPubKeyHash
  );
  writeAllReceipts([receipt, ...existing]);
}

export function removeAskReceipt(replyPubKeyHash: string): void {
  writeAllReceipts(
    readAllReceipts().filter(item => item.replyPubKeyHash !== replyPubKeyHash)
  );
}

export function buildAskReceiptUrl(
  handle: string,
  replyPrivHex: string
): string {
  const normalized = handle.replace(/^@+/, "").toLowerCase();
  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://trytoku.xyz";
  return `${origin}/ask/${encodeURIComponent(normalized)}#rk=${replyPrivHex}`;
}

/** Imports a throwaway reply receipt key from #rk=... URL fragment without sending it over HTTP. */
export async function importReceiptFromUrlHash(
  handle: string
): Promise<AskReceiptRecord | null> {
  if (typeof window === "undefined") return null;
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return null;

  const params = new URLSearchParams(hash);
  const privHex = params.get("rk");
  if (!privHex || !/^[0-9a-f]{64}$/i.test(privHex)) {
    return null;
  }

  const kp = identityKeypairFromPrivate(hexToBytes(privHex));
  const replyPubKeyHash = await computePubKeyHash(kp.publicKey);
  const normalized = handle.replace(/^@+/, "").toLowerCase();
  const existing = loadAskReceipts(normalized).find(
    r => r.replyPubKeyHash === replyPubKeyHash
  );

  const receipt: AskReceiptRecord = existing ?? {
    questionId: `q_imported_${replyPubKeyHash.slice(0, 8)}`,
    handle: normalized,
    questionPreview: "Imported reply receipt",
    replyPubKeyHash,
    replyPrivHex: privHex.toLowerCase(),
    replyUrl: buildAskReceiptUrl(normalized, privHex.toLowerCase()),
    pushEnabled: false,
    sentAt: Date.now(),
  };

  saveAskReceipt(receipt);
  window.history.replaceState(
    null,
    "",
    window.location.pathname + window.location.search
  );
  return receipt;
}

/** Claims or updates a unique signed @handle. */
export async function claimHandle(input: {
  identity: IdentityKeypair;
  handle: string;
  displayName?: string;
  bio?: string;
}): Promise<PublicHandleProfile> {
  const normalized = input.handle.replace(/^@+/, "").toLowerCase();
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.claimHandle(hash, normalized, ts)
  );

  const res = await api.v1.api.handles.$put({
    json: {
      identityPubHex: auth.identityPubHex,
      timestamp: auth.timestamp,
      signatureHex: auth.signatureHex,
      handle: normalized,
      displayName: input.displayName,
      bio: input.bio,
    },
  });

  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(err?.error?.message ?? "Failed to claim handle");
  }

  const json = await res.json();
  return json.data;
}

/** Looks up a claimed @handle for /ask/:handle or direct DM lookup. */
export async function lookupHandle(
  handle: string
): Promise<PublicHandleProfile | null> {
  const normalized = handle.replace(/^@+/, "").toLowerCase();
  const res = await api.v1.api.handles[":handle"].$get({
    param: { handle: normalized },
  });
  if ((res.status as number) === 404) return null;
  if (!res.ok) throw new Error("Failed to resolve @handle");
  const json = await res.json();
  return json.data;
}

export async function lookupHandleByIdentity(
  pubKeyHash: string
): Promise<PublicHandleProfile | null> {
  const res = await api.v1.api.handles["by-identity"][":pubKeyHash"].$get({
    param: { pubKeyHash },
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data;
}

export async function releaseHandle(
  identity: IdentityKeypair,
  handle: string
): Promise<void> {
  const normalized = handle.replace(/^@+/, "").toLowerCase();
  const auth = await signIdentityAction(identity, (hash, ts) =>
    SignedAuthMessages.releaseHandle(hash, normalized, ts)
  );

  const res = await api.v1.api.handles[":handle"].$delete(
    { param: { handle: normalized } },
    { headers: auth.headers }
  );
  if (!res.ok) throw new Error("Failed to release handle");
}

/** Encrypts a question with X25519, solves Hashcash PoW, and stores a local throwaway reply receipt. */
export async function submitAnonymousQuestion(input: {
  recipient: PublicHandleProfile;
  question: string;
  onProgress?: (stage: "pow" | "sealing" | "sending") => void;
}): Promise<AskReceiptRecord> {
  const trimmed = input.question.trim();
  if (!trimmed) {
    throw new Error("Question cannot be empty");
  }

  const replyKp = generateIdentityKeypair();
  const replyXPubHex = bytesToHex(toAgreementPublic(replyKp.publicKey));
  const replyPubKeyHash = await computePubKeyHash(replyKp.publicKey);
  const replyPrivHex = bytesToHex(replyKp.privateKey);
  const now = Date.now();

  input.onProgress?.("sealing");
  const envelopePayload = JSON.stringify({
    q: trimmed,
    replyXPubHex,
    replyPubKeyHash,
    ts: now,
  });

  const sealed = await sealForIdentity({
    recipientXPub: hexToBytes(input.recipient.xPubHex),
    plaintext: Uint8Array.from(utf8.encode(envelopePayload)),
  });
  const ciphertextHex = bytesToHex(sealed.ciphertext);

  const chalRes = await api.v1.api.inbox[":handle"].challenge.$get({
    param: { handle: input.recipient.handle },
  });
  if (!chalRes.ok) {
    throw new Error("Unable to request inbox PoW challenge");
  }
  const challenge = (await chalRes.json()).data;

  input.onProgress?.("pow");
  const solved = await solveInboxPow({
    challengeId: challenge.challengeId,
    handle: input.recipient.handle,
    ciphertextHex,
    difficultyBits: challenge.difficultyBits,
  });

  input.onProgress?.("sending");
  const submitRes = await api.v1.api.inbox[":handle"].questions.$post({
    param: { handle: input.recipient.handle },
    json: {
      challengeId: challenge.challengeId,
      powNonce: solved.nonce,
      ephemeralPubHex: bytesToHex(sealed.ephemeralPub),
      ivHex: bytesToHex(sealed.iv),
      ciphertextHex,
    },
  });

  if (!submitRes.ok) {
    const err = (await submitRes.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(err?.error?.message ?? "Failed to send anonymous question");
  }

  const submitted = (await submitRes.json()).data;
  const receipt: AskReceiptRecord = {
    questionId: submitted.questionId,
    handle: input.recipient.handle,
    questionPreview: trimmed.slice(0, 140),
    replyPubKeyHash,
    replyPrivHex,
    replyUrl: buildAskReceiptUrl(input.recipient.handle, replyPrivHex),
    pushEnabled: false,
    sentAt: now,
  };

  saveAskReceipt(receipt);
  return receipt;
}

/** Binds zero-knowledge Web Push solely to the throwaway reply keypair created for one question. */
export async function enableAnonymousReplyPush(receipt: AskReceiptRecord) {
  const caps = detectPushCapabilities();
  if (!caps.supported && !caps.needsIosHomeScreen) {
    return { subscribed: false, reason: "unsupported" as const };
  }

  const kp = identityKeypairFromPrivate(hexToBytes(receipt.replyPrivHex));
  const result = await subscribeToWebPush(kp);
  if (result.subscribed) {
    saveAskReceipt({ ...receipt, pushEnabled: true });
  }
  return result;
}

/** Fetches and decrypts anonymous replies across all local receipts for a given @handle. */
export async function fetchAnonymousRepliesForHandle(
  handle: string,
  sweep = false
): Promise<DecryptedInboxReply[]> {
  const receipts = loadAskReceipts(handle);
  if (receipts.length === 0) return [];

  const allReplies: DecryptedInboxReply[] = [];

  for (const receipt of receipts) {
    const kp = identityKeypairFromPrivate(hexToBytes(receipt.replyPrivHex));
    const auth = await signIdentityAction(kp, (hash, ts) =>
      SignedAuthMessages.readInboxReplies(hash, ts)
    );

    const res = await api.v1.api.inbox.replies[":replyPubKeyHash"].$get(
      {
        param: { replyPubKeyHash: receipt.replyPubKeyHash },
        query: { sweep: sweep ? "1" : "0" },
      },
      { headers: auth.headers }
    );

    if (!res.ok) continue;
    const rawItems = (await res.json()).data;

    for (const item of rawItems) {
      try {
        const plain = await openForIdentity({
          recipientPriv: kp.privateKey,
          ephemeralPub: hexToBytes(item.ephemeralPubHex),
          iv: hexToBytes(item.ivHex),
          ciphertext: hexToBytes(item.ciphertextHex),
        });
        const decoded = JSON.parse(decode.decode(plain)) as {
          a?: string;
          handle?: string;
          repliedAt?: number;
        };
        if (typeof decoded.a === "string") {
          allReplies.push({
            replyId: item.replyId,
            handle: decoded.handle ?? receipt.handle,
            reply: decoded.a,
            questionPreview: receipt.questionPreview,
            replyPubKeyHash: receipt.replyPubKeyHash,
            repliedAt: decoded.repliedAt ?? item.createdAt,
          });
        }
      } catch {
        // Skip unreadable entry cleanly
      }
    }
  }

  return allReplies.sort((a, b) => b.repliedAt - a.repliedAt);
}

/** Owner helper: lists, optionally sweeps, and decrypts sealed anonymous inbox questions. */
export async function fetchMyInboxQuestions(input: {
  identity: IdentityKeypair;
  handle: string;
  sweep?: boolean;
}): Promise<DecryptedInboxQuestion[]> {
  const normalized = input.handle.replace(/^@+/, "").toLowerCase();
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.listInboxQuestions(hash, normalized, ts)
  );

  const res = await api.v1.api.inbox[":handle"].questions.$get(
    {
      param: { handle: normalized },
      query: { sweep: input.sweep ? "1" : "0" },
    },
    { headers: auth.headers }
  );

  if (!res.ok) {
    throw new Error("Failed to load inbox questions");
  }

  const rawItems = (await res.json()).data;
  const decrypted: DecryptedInboxQuestion[] = [];

  for (const item of rawItems) {
    try {
      const bytes = await openForIdentity({
        recipientPriv: input.identity.privateKey,
        ephemeralPub: hexToBytes(item.ephemeralPubHex),
        iv: hexToBytes(item.ivHex),
        ciphertext: hexToBytes(item.ciphertextHex),
      });
      const parsed = JSON.parse(decode.decode(bytes)) as {
        q?: string;
        replyXPubHex?: string;
        replyPubKeyHash?: string;
        ts?: number;
      };
      if (typeof parsed.q === "string") {
        decrypted.push({
          questionId: item.questionId,
          senderTag: item.senderTag,
          question: parsed.q,
          replyXPubHex: parsed.replyXPubHex,
          replyPubKeyHash: parsed.replyPubKeyHash,
          createdAt: parsed.ts ?? item.createdAt,
        });
      }
    } catch {
      // Skip malformed/unreadable item
    }
  }

  return decrypted;
}

/** Owner helper: encrypts an answer to a visitor's throwaway reply key and triggers anonymous push. */
export async function sendAnonymousInboxReply(input: {
  identity: IdentityKeypair;
  handle: string;
  recipientHash: string;
  recipientXPubHex: string;
  answer: string;
}): Promise<{ replyId: string; expiresAt: number }> {
  const normalized = input.handle.replace(/^@+/, "").toLowerCase();
  const sealed = await sealForIdentity({
    recipientXPub: hexToBytes(input.recipientXPubHex),
    plaintext: Uint8Array.from(
      utf8.encode(
        JSON.stringify({
          a: input.answer.trim(),
          handle: normalized,
          repliedAt: Date.now(),
        })
      )
    ),
  });
  const ciphertextHex = bytesToHex(sealed.ciphertext);

  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.sendInboxReply(
      hash,
      normalized,
      input.recipientHash,
      ciphertextHex,
      ts
    )
  );

  const res = await api.v1.api.inbox[":handle"].reply.$post({
    param: { handle: normalized },
    json: {
      identityPubHex: auth.identityPubHex,
      timestamp: auth.timestamp,
      signatureHex: auth.signatureHex,
      recipientHash: input.recipientHash,
      ephemeralPubHex: bytesToHex(sealed.ephemeralPub),
      ivHex: bytesToHex(sealed.iv),
      ciphertextHex,
    },
  });

  if (!res.ok) {
    throw new Error("Failed to deliver anonymous reply");
  }

  return (await res.json()).data;
}

export async function blockInboxSender(input: {
  identity: IdentityKeypair;
  handle: string;
  senderTag: string;
}): Promise<void> {
  const normalized = input.handle.replace(/^@+/, "").toLowerCase();
  const auth = await signIdentityAction(input.identity, (hash, ts) =>
    SignedAuthMessages.blockInboxSender(hash, normalized, input.senderTag, ts)
  );

  const res = await api.v1.api.inbox[":handle"].block.$post({
    param: { handle: normalized },
    json: {
      identityPubHex: auth.identityPubHex,
      timestamp: auth.timestamp,
      signatureHex: auth.signatureHex,
      senderTag: input.senderTag,
    },
  });
  if (!res.ok) throw new Error("Failed to block sender");
}
