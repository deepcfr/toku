import {
  STAMP_CONFIG,
  type PixelStampKind,
} from "@/components/sections/inbox-spotlight/card-art";
import {
  detectPii,
  exportQuestionCardPng,
  type CardFormat,
  type CardTemplate,
} from "@/components/sections/inbox-spotlight/card-export";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CopyIcon, DownloadIcon } from "@/components/ui/morphing-icons";
import {
  PastelMailboxIcon,
  PastelPlaneIcon,
  PastelWarningTriangleIcon,
  StatusShape,
} from "@/components/ui/pastel-icons";
import {
  blockInboxSender,
  claimHandle,
  fetchMyInboxQuestions,
  releaseHandle,
  sendAnonymousInboxReply,
  type DecryptedInboxQuestion,
  type PublicHandleProfile,
} from "@/lib/inbox";
import { shareInviteLink } from "@/lib/share";
import { ArrowUpRight01Icon, RefreshIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMemo, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import type { IdentityKeypair } from "@toku/crypto";

const OWNER_QUESTIONS_PREFIX = "toku:owner-questions:v1:";
const STAMP_ORDER: readonly PixelStampKind[] = ["frog", "cat", "octopus"];

interface CachedOwnerQuestion extends DecryptedInboxQuestion {
  replied?: boolean;
  lastReply?: string;
}

function readCachedQuestions(pubKeyHash: string): CachedOwnerQuestion[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(
      `${OWNER_QUESTIONS_PREFIX}${pubKeyHash}`
    );
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as CachedOwnerQuestion[]) : [];
  } catch {
    return [];
  }
}

function writeCachedQuestions(
  pubKeyHash: string,
  items: CachedOwnerQuestion[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${OWNER_QUESTIONS_PREFIX}${pubKeyHash}`,
      JSON.stringify(items.slice(0, 100))
    );
  } catch {
    // Ignore storage quota failures cleanly
  }
}

interface InboxManagerTabProps {
  identity: IdentityKeypair;
  selfPubKeyHash: string;
  activeHandle: PublicHandleProfile | null;
  onHandleChanged: (next: PublicHandleProfile | null) => void;
}

export function InboxManagerTab({
  identity,
  selfPubKeyHash,
  activeHandle,
  onHandleChanged,
}: InboxManagerTabProps) {
  const [handleInput, setHandleInput] = useState(activeHandle?.handle ?? "");
  const [displayName, setDisplayName] = useState(
    activeHandle?.displayName ?? ""
  );
  const [claiming, setClaiming] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [handleError, setHandleError] = useState<string | null>(null);
  const [copiedAsk, setCopiedAsk] = useState(false);

  const [questions, setQuestions] = useState<CachedOwnerQuestion[]>(() =>
    readCachedQuestions(selfPubKeyHash)
  );
  const [selectedId, setSelectedId] = useState<string | null>(
    () => readCachedQuestions(selfPubKeyHash)[0]?.questionId ?? null
  );
  const [fetching, setFetching] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);

  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const [replySentNote, setReplySentNote] = useState<string | null>(null);

  const [cardFormat, setCardFormat] = useState<CardFormat>("4:5");
  const [cardTemplate, setCardTemplate] = useState<CardTemplate>("slip");
  const [cardStamp, setCardStamp] = useState<PixelStampKind>("frog");
  const [exported, setExported] = useState(false);

  const activeQuestion = useMemo(
    () =>
      questions.find(q => q.questionId === selectedId) ?? questions[0] ?? null,
    [questions, selectedId]
  );

  const pii = useMemo(() => detectPii(replyText), [replyText]);
  const hasPii = pii.hasEmail || pii.hasPhone;

  const askUrl = activeHandle
    ? `${typeof window !== "undefined" ? window.location.origin : "https://trytoku.xyz"}/ask/${activeHandle.handle}`
    : "";

  const handleSaveHandle = async (e: FormEvent) => {
    e.preventDefault();
    setHandleError(null);
    setClaiming(true);
    try {
      const saved = await claimHandle({
        identity,
        handle: handleInput,
        displayName,
      });
      onHandleChanged(saved);
    } catch (err) {
      setHandleError(
        err instanceof Error ? err.message : "Could not claim handle"
      );
    } finally {
      setClaiming(false);
    }
  };

  const handleRelease = async () => {
    if (!activeHandle) return;
    setClaiming(true);
    setHandleError(null);
    try {
      await releaseHandle(identity, activeHandle.handle);
      onHandleChanged(null);
      setHandleInput("");
      setDisplayName("");
      setReleaseOpen(false);
    } catch (err) {
      setHandleError(
        err instanceof Error ? err.message : "Failed to release handle"
      );
    } finally {
      setClaiming(false);
    }
  };

  const handleFetchQuestions = async () => {
    if (!activeHandle) return;
    setFetching(true);
    setInboxError(null);
    try {
      const swept = await fetchMyInboxQuestions({
        identity,
        handle: activeHandle.handle,
        sweep: true,
      });
      if (swept.length > 0) {
        const mergedMap = new Map<string, CachedOwnerQuestion>();
        for (const q of swept) mergedMap.set(q.questionId, q);
        for (const existing of questions) {
          if (!mergedMap.has(existing.questionId)) {
            mergedMap.set(existing.questionId, existing);
          }
        }
        const merged = Array.from(mergedMap.values()).sort(
          (a, b) => b.createdAt - a.createdAt
        );
        setQuestions(merged);
        writeCachedQuestions(selfPubKeyHash, merged);
        setSelectedId(swept[0]?.questionId ?? selectedId);
      }
    } catch (err) {
      setInboxError(
        err instanceof Error ? err.message : "Failed to fetch questions"
      );
    } finally {
      setFetching(false);
    }
  };

  const handleSendReply = async () => {
    if (!activeHandle || !activeQuestion || !replyText.trim()) return;
    setSendingReply(true);
    setInboxError(null);
    setReplySentNote(null);

    try {
      if (activeQuestion.replyPubKeyHash && activeQuestion.replyXPubHex) {
        await sendAnonymousInboxReply({
          identity,
          handle: activeHandle.handle,
          recipientHash: activeQuestion.replyPubKeyHash,
          recipientXPubHex: activeQuestion.replyXPubHex,
          answer: replyText,
        });
        setReplySentNote(
          "Encrypted reply delivered to visitor dead-drop + Web Push sent."
        );
      } else {
        setReplySentNote(
          "No visitor reply key attached; answer saved locally for PNG export."
        );
      }

      const next = questions.map(q =>
        q.questionId === activeQuestion.questionId
          ? { ...q, replied: true, lastReply: replyText.trim() }
          : q
      );
      setQuestions(next);
      writeCachedQuestions(selfPubKeyHash, next);
    } catch (err) {
      setInboxError(
        err instanceof Error ? err.message : "Failed to deliver reply"
      );
    } finally {
      setSendingReply(false);
    }
  };

  const handleBlockSender = async (q: CachedOwnerQuestion) => {
    if (!activeHandle) return;
    setInboxError(null);
    try {
      await blockInboxSender({
        identity,
        handle: activeHandle.handle,
        senderTag: q.senderTag,
      });
      const remaining = questions.filter(
        item => item.senderTag !== q.senderTag
      );
      setQuestions(remaining);
      writeCachedQuestions(selfPubKeyHash, remaining);
      setSelectedId(remaining[0]?.questionId ?? null);
    } catch (err) {
      setInboxError(
        err instanceof Error ? err.message : "Failed to block sender"
      );
    }
  };

  const handleRemoveLocalQuestion = (questionId: string) => {
    const remaining = questions.filter(item => item.questionId !== questionId);
    setQuestions(remaining);
    writeCachedQuestions(selfPubKeyHash, remaining);
    if (selectedId === questionId) {
      setSelectedId(remaining[0]?.questionId ?? null);
    }
  };

  const handleExportCard = () => {
    if (!activeHandle || !activeQuestion) return;
    const ok = exportQuestionCardPng({
      handle: activeHandle.handle,
      question: activeQuestion.question,
      reply: replyText.trim() || activeQuestion.lastReply || "",
      format: cardFormat,
      template: cardTemplate,
      stamp: cardStamp,
    });
    if (ok) {
      setExported(true);
      window.setTimeout(() => setExported(false), 1800);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-lg border border-zinc-200 bg-zinc-50/40 p-4">
        <form onSubmit={e => void handleSaveHandle(e)} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 font-departure text-[10.5px] tracking-tight text-zinc-600 uppercase">
              <PastelMailboxIcon size={14} />
              <span>@handle &amp; /ask Link</span>
            </p>
            {activeHandle ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    void shareInviteLink({
                      title: `Ask @${activeHandle.handle} on toku`,
                      url: askUrl,
                    }).then(outcome => {
                      if (outcome !== "unsupported") {
                        setCopiedAsk(true);
                        window.setTimeout(() => setCopiedAsk(false), 1600);
                      }
                    });
                  }}
                  className="h-7 gap-1 px-2.5 text-xs"
                >
                  <CopyIcon size={12} />
                  <span>{copiedAsk ? "Copied /ask" : "Copy /ask link"}</span>
                </Button>
                <Link to={`/ask/${activeHandle.handle}`}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 px-2.5 text-xs"
                  >
                    <span>Preview</span>
                    <HugeiconsIcon
                      icon={ArrowUpRight01Icon}
                      size={12}
                      strokeWidth={1.8}
                    />
                  </Button>
                </Link>
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              maxLength={24}
              value={handleInput}
              onChange={e => setHandleInput(e.target.value)}
              placeholder="@deep (3-24 chars)"
              className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
            />
            <input
              type="text"
              maxLength={40}
              value={displayName}
              onChange={e => setDisplayName(e.target.value)}
              placeholder="Display name (optional)"
              className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-zinc-500">
              Powers{" "}
              <strong className="font-medium text-zinc-900">
                /ask/{handleInput.replace(/^@+/, "") || "handle"}
              </strong>{" "}
              and 1:1 lookups.
            </span>

            <div className="flex items-center gap-2">
              {activeHandle ? (
                <AlertDialog open={releaseOpen} onOpenChange={setReleaseOpen}>
                  <AlertDialogTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={claiming}
                        className="text-red-600 hover:bg-red-50 hover:text-red-700"
                      />
                    }
                  >
                    Release
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>
                        Release @{activeHandle.handle}?
                      </AlertDialogTitle>
                      <AlertDialogDescription>
                        Visitors will no longer be able to reach /ask/
                        {activeHandle.handle} until claimed again.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel disabled={claiming}>
                        Cancel
                      </AlertDialogCancel>
                      <AlertDialogAction
                        variant="destructive"
                        disabled={claiming}
                        onClick={() => void handleRelease()}
                      >
                        {claiming ? "Releasing..." : "Release handle"}
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              ) : null}
              <Button
                type="submit"
                size="sm"
                disabled={claiming || !handleInput.trim()}
                className="[--raise-bg:var(--color-blue-600)]"
              >
                {claiming
                  ? "Saving..."
                  : activeHandle
                    ? "Update handle"
                    : "Claim handle"}
              </Button>
            </div>
          </div>

          {handleError ? (
            <p className="text-xs text-red-600">{handleError}</p>
          ) : null}
        </form>
      </div>

      {inboxError ? <p className="text-xs text-red-600">{inboxError}</p> : null}

      <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white md:grid-cols-[0.95fr_1.05fr] md:divide-x md:divide-y-0">
        <div className="flex flex-col">
          <div className="flex h-10 items-center justify-between border-b border-zinc-200 bg-zinc-50/60 px-4">
            <p className="inline-flex items-center gap-1.5 font-departure text-[10.5px] tracking-tight text-zinc-600 uppercase">
              <PastelMailboxIcon size={13} />
              <span>Questions ({questions.length})</span>
            </p>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={!activeHandle || fetching}
              onClick={() => void handleFetchQuestions()}
              className="gap-1 font-departure text-[10px] tracking-tight text-zinc-500 uppercase"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                size={11}
                strokeWidth={1.8}
                className={fetching ? "animate-spin" : ""}
              />
              <span>{fetching ? "Sweeping..." : "Fetch & Sweep"}</span>
            </Button>
          </div>

          {questions.length === 0 ? (
            <div className="flex min-h-48 flex-1 items-center justify-center px-6 py-8 text-center text-xs text-zinc-400">
              {activeHandle
                ? "No questions yet. Share your /ask link or click Fetch & Sweep."
                : "Claim a @handle above first."}
            </div>
          ) : (
            <div className="max-h-80 divide-y divide-zinc-200 overflow-y-auto">
              {questions.map(item => {
                const isSelected =
                  activeQuestion?.questionId === item.questionId;
                return (
                  <div
                    key={item.questionId}
                    className={`flex items-start justify-between gap-2 px-4 py-3 transition-colors ${
                      isSelected ? "bg-blue-50/60" : "hover:bg-zinc-50"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(item.questionId);
                        setReplyText(item.lastReply ?? "");
                        setReplySentNote(null);
                      }}
                      className="min-w-0 flex-1 cursor-pointer text-left"
                    >
                      <p className="line-clamp-2 text-xs font-medium text-zinc-950">
                        {item.question}
                      </p>
                      <p className="mt-1 inline-flex items-center gap-1.5 font-mono text-[10px] font-medium tracking-tighter text-zinc-400 uppercase">
                        <StatusShape
                          variant={item.replied ? "online" : "relay"}
                          size={8}
                        />
                        <span>
                          Sender #{item.senderTag.slice(0, 8)}
                          {item.replied ? " · Replied" : ""}
                        </span>
                      </p>
                    </button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => handleRemoveLocalQuestion(item.questionId)}
                      className="text-zinc-400 hover:text-red-600"
                      title="Delete locally"
                    >
                      ×
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col">
          <div className="flex h-10 items-center justify-between border-b border-zinc-200 bg-zinc-50/60 px-4">
            <p className="inline-flex items-center gap-1.5 font-departure text-[10.5px] tracking-tight text-zinc-600 uppercase">
              <PastelPlaneIcon size={13} />
              <span>Reply &amp; Export</span>
            </p>
          </div>

          <div className="flex flex-1 flex-col space-y-3 p-4">
            {!activeQuestion ? (
              <div className="flex h-full min-h-48 items-center justify-center text-center text-xs text-zinc-400">
                Select a decrypted question to reply anonymously or export a
                shareable PNG card.
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2 border-b border-zinc-100 pb-2.5">
                  <div className="min-w-0">
                    <p className="font-mono text-[10px] font-medium tracking-tighter text-zinc-400 uppercase">
                      Question · Sender #{activeQuestion.senderTag.slice(0, 8)}
                    </p>
                    <p className="mt-1 text-sm font-medium text-zinc-950">
                      {activeQuestion.question}
                    </p>
                  </div>

                  <AlertDialog open={blockOpen} onOpenChange={setBlockOpen}>
                    <AlertDialogTrigger
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-7 shrink-0 gap-1.5 border-rose-200 px-2.5 text-xs text-rose-700 hover:border-rose-300 hover:bg-rose-50/70"
                        />
                      }
                    >
                      <StatusShape variant="blocked" size={9} />
                      <span>Block</span>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Block this sender?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Future anonymous notes from Sender #
                          {activeQuestion.senderTag.slice(0, 8)} to @
                          {activeHandle?.handle} will be rejected cleanly.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          variant="destructive"
                          onClick={() => {
                            setBlockOpen(false);
                            void handleBlockSender(activeQuestion);
                          }}
                        >
                          Block sender
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>

                <div className="space-y-2">
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={replyText}
                    onChange={e => setReplyText(e.target.value)}
                    placeholder="Write an anonymous answer (encrypted to their one-time key)..."
                    className="w-full resize-none rounded-md border border-zinc-200 bg-zinc-50/40 px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white focus:outline-none"
                  />

                  {hasPii ? (
                    <p className="inline-flex items-center gap-1.5 text-[11px] text-amber-700">
                      <PastelWarningTriangleIcon size={14} />
                      <span>
                        Detected possible{" "}
                        {pii.hasEmail ? "email" : "phone number"} in reply
                        before exporting PNG.
                      </span>
                    </p>
                  ) : null}

                  {replySentNote ? (
                    <p className="text-xs text-emerald-700">{replySentNote}</p>
                  ) : null}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        setCardFormat(f => (f === "4:5" ? "9:16" : "4:5"))
                      }
                      className="font-mono text-[10px] font-medium tracking-tighter uppercase"
                    >
                      {cardFormat}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        setCardTemplate(t =>
                          t === "slip" ? "receipt" : "slip"
                        )
                      }
                      className="font-mono text-[10px] font-medium tracking-tighter uppercase"
                    >
                      {cardTemplate}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        setCardStamp(curr => {
                          const idx = STAMP_ORDER.indexOf(curr);
                          return STAMP_ORDER[(idx + 1) % STAMP_ORDER.length]!;
                        })
                      }
                      className="font-mono text-[10px] font-medium tracking-tighter uppercase"
                    >
                      {STAMP_CONFIG[cardStamp].label}
                    </Button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={!replyText.trim() && !activeQuestion.lastReply}
                      onClick={handleExportCard}
                      className="h-8 gap-1 px-2.5"
                    >
                      <DownloadIcon size={13} />
                      <span>{exported ? "Exported PNG" : "PNG Card"}</span>
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      disabled={sendingReply || !replyText.trim()}
                      onClick={() => void handleSendReply()}
                      className="h-8 [--raise-bg:var(--color-blue-600)]"
                    >
                      {sendingReply ? "Sending..." : "Send Reply"}
                    </Button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
