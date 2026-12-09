import GridCrosses from "@/components/layout/GridCrosses";
import { Button } from "@/components/ui/button";
import { CornerFrame } from "@/components/ui/corner-frame";
import { KeyIdenticon } from "@/components/ui/key-identicon";
import { CopyIcon } from "@/components/ui/morphing-icons";
import {
  PastelLockIcon,
  PastelMailboxIcon,
  PastelShieldIcon,
} from "@/components/ui/pastel-icons";
import { SchematicWell } from "@/components/ui/schematic-well";
import {
  enableAnonymousReplyPush,
  fetchAnonymousRepliesForHandle,
  importReceiptFromUrlHash,
  loadAskReceipts,
  lookupHandle,
  removeAskReceipt,
  submitAnonymousQuestion,
  type AskReceiptRecord,
  type DecryptedInboxReply,
  type PublicHandleProfile,
} from "@/lib/inbox";
import { detectPushCapabilities } from "@/lib/push";
import { shareInviteLink } from "@/lib/share";
import {
  ArrowRight02Icon,
  Key01Icon,
  Link01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";

type SendStage = "idle" | "sealing" | "pow" | "sending" | "sent";

const STAGE_LABEL: Record<SendStage, string> = {
  idle: "Zero account required · Hashcash + X25519",
  sealing: "Sealing note locally with X25519...",
  pow: "Solving Hashcash spam proof...",
  sending: "Delivering ciphertext to relay...",
  sent: "Delivered · Sweeps from server on read",
};

export default function AskPage() {
  const { handle: rawHandle = "" } = useParams();
  const normalizedHandle = rawHandle.replace(/^@+/, "").toLowerCase();

  const [profile, setProfile] = useState<PublicHandleProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [question, setQuestion] = useState("");
  const [stage, setStage] = useState<SendStage>("idle");
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [latestReceipt, setLatestReceipt] = useState<AskReceiptRecord | null>(
    null
  );
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const [pushStatus, setPushStatus] = useState<
    | "idle"
    | "subscribing"
    | "enabled"
    | "ios_pwa_needed"
    | "unavailable"
    | "error"
  >("idle");
  const [pushNote, setPushNote] = useState<string | null>(null);

  const [replies, setReplies] = useState<DecryptedInboxReply[]>([]);
  const [checkingReplies, setCheckingReplies] = useState(false);
  const [receiptCount, setReceiptCount] = useState(0);

  const pushCaps = detectPushCapabilities();

  const refreshReplies = useCallback(async () => {
    if (!normalizedHandle) return;
    setCheckingReplies(true);
    try {
      await importReceiptFromUrlHash(normalizedHandle);
      const localReceipts = loadAskReceipts(normalizedHandle);
      setReceiptCount(localReceipts.length);
      if (localReceipts.length > 0) {
        const fetched = await fetchAnonymousRepliesForHandle(
          normalizedHandle,
          false
        );
        setReplies(fetched);
      } else {
        setReplies([]);
      }
    } finally {
      setCheckingReplies(false);
    }
  }, [normalizedHandle]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoadingProfile(true);
      setProfileError(null);
      setLatestReceipt(null);
      setStage("idle");

      try {
        const resolved = await lookupHandle(normalizedHandle);
        if (!cancelled) {
          setProfile(resolved);
        }
      } catch (err) {
        if (!cancelled) {
          setProfileError(
            err instanceof Error ? err.message : "Failed to load inbox"
          );
        }
      } finally {
        if (!cancelled) {
          setLoadingProfile(false);
        }
      }

      if (!cancelled) {
        await refreshReplies();
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [normalizedHandle, refreshReplies]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (
      !profile ||
      !question.trim() ||
      stage === "sealing" ||
      stage === "pow" ||
      stage === "sending"
    ) {
      return;
    }

    setSubmitError(null);
    setPushStatus("idle");
    setPushNote(null);

    try {
      const receipt = await submitAnonymousQuestion({
        recipient: profile,
        question,
        onProgress: next => setStage(next),
      });
      setLatestReceipt(receipt);
      setReceiptCount(loadAskReceipts(normalizedHandle).length);
      setQuestion("");
      setStage("sent");
    } catch (err) {
      setStage("idle");
      setSubmitError(
        err instanceof Error ? err.message : "Could not send question"
      );
    }
  };

  const handleEnablePush = async () => {
    if (!latestReceipt) return;
    setPushStatus("subscribing");
    setPushNote(null);

    const res = await enableAnonymousReplyPush(latestReceipt);
    if (res.subscribed) {
      setLatestReceipt({ ...latestReceipt, pushEnabled: true });
      setPushStatus("enabled");
      setPushNote(
        "Anonymous reply alerts enabled for your throwaway receipt key."
      );
      return;
    }

    if (res.reason === "ios_home_screen_required") {
      setPushStatus("ios_pwa_needed");
      setPushNote(
        "On iOS Safari, tap Share -> Add to Home Screen first, then open your saved reply link to allow notifications."
      );
      return;
    }

    if (res.reason === "vapid_not_configured" || res.reason === "unsupported") {
      setPushStatus("unavailable");
      setPushNote(
        "Browser push is unavailable here. Copy your private reply link below to check replies anytime."
      );
      return;
    }

    setPushStatus("error");
    setPushNote(
      "Notification permission was denied. Keep your private reply link to check replies manually."
    );
  };

  const handleCopyReceipt = async () => {
    if (!latestReceipt) return;
    const outcome = await shareInviteLink({
      title: `Private reply link for @${latestReceipt.handle}`,
      url: latestReceipt.replyUrl,
    });
    if (outcome !== "unsupported") {
      setCopiedReceipt(true);
      window.setTimeout(() => setCopiedReceipt(false), 1800);
    }
  };

  const handleWipeReceipt = (replyPubKeyHash: string) => {
    removeAskReceipt(replyPubKeyHash);
    setReplies(prev =>
      prev.filter(item => item.replyPubKeyHash !== replyPubKeyHash)
    );
    setReceiptCount(loadAskReceipts(normalizedHandle).length);
  };

  return (
    <div className="divide-y-[0.5px] divide-zinc-300/50">
      <section className="relative px-6 py-10 md:px-10 md:py-12">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Link
              to="/"
              className="font-departure text-sm tracking-tight text-zinc-950 transition-opacity hover:opacity-70"
            >
              toku.
            </Link>
            <span className="text-zinc-300" aria-hidden="true">
              /
            </span>
            <p className="inline-flex items-center gap-1.5 font-departure text-[10.5px] tracking-tight text-zinc-600 uppercase">
              <PastelMailboxIcon size={13} />
              <span>Anonymous Public Inbox</span>
            </p>
          </div>
          <span className="font-mono text-[11px] font-medium tracking-tighter text-zinc-400 uppercase">
            /ask/{normalizedHandle || "handle"}
          </span>
        </div>

        {loadingProfile ? (
          <SchematicWell className="p-6">
            <div className="flex items-center gap-3">
              <div className="size-9 animate-pulse border border-zinc-200 bg-zinc-100" />
              <div className="space-y-2">
                <div className="h-4 w-32 animate-pulse bg-zinc-100" />
                <div className="h-3 w-48 animate-pulse bg-zinc-100" />
              </div>
            </div>
          </SchematicWell>
        ) : profileError ? (
          <SchematicWell className="p-6">
            <p className="text-sm text-red-600">{profileError}</p>
          </SchematicWell>
        ) : !profile ? (
          <SchematicWell className="space-y-4 p-6">
            <p className="font-departure text-[10.5px] tracking-tight text-zinc-500 uppercase">
              404 · Handle unclaimed
            </p>
            <h1 className="text-xl font-semibold tracking-tight text-zinc-950">
              @{normalizedHandle} has no active inbox key
            </h1>
            <p className="max-w-md text-sm leading-relaxed text-zinc-600">
              No account or keypair is registered under this handle yet. Ask the
              recipient to share an active `/ask/:handle` link or claim it on
              their device.
            </p>
            <Link to="/">
              <Button variant="outline" size="sm">
                Back to trytoku.xyz
              </Button>
            </Link>
          </SchematicWell>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <KeyIdenticon
                  pubKeyHash={profile.pubKeyHash}
                  className="size-11"
                />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-semibold tracking-tight text-zinc-950">
                      {profile.displayName || `@${profile.handle}`}
                    </h1>
                    <CornerFrame size="xs" variant="solid">
                      <span className="font-departure text-[11px] tracking-tight text-blue-700 uppercase">
                        @{profile.handle}
                      </span>
                    </CornerFrame>
                  </div>
                  <p className="mt-1 font-mono text-[11px] font-medium tracking-tighter text-zinc-500 uppercase">
                    Key Fingerprint #{profile.pubKeyHash.slice(0, 12)}
                  </p>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50 px-2.5 py-1">
                <PastelShieldIcon size={13} active />
                <span className="font-departure text-[10px] tracking-tight text-zinc-600 uppercase">
                  Sealed X25519
                </span>
              </div>
            </div>

            <SchematicWell className="p-5">
              {latestReceipt ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <PastelLockIcon size={15} />
                      <span className="text-sm font-medium text-zinc-950">
                        Encrypted & delivered to @{profile.handle}
                      </span>
                    </div>
                    <span className="font-mono text-[11px] font-medium tracking-tighter text-zinc-500 uppercase">
                      Receipt #{latestReceipt.replyPubKeyHash.slice(0, 10)}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-zinc-600">
                    Your browser created a one-time reply keypair strictly on
                    this device. Only you can decrypt if @{profile.handle}{" "}
                    replies.
                  </p>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {!latestReceipt.pushEnabled ? (
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => void handleEnablePush()}
                        disabled={pushStatus === "subscribing"}
                        className="gap-1.5 [--raise-bg:var(--color-blue-600)]"
                      >
                        <HugeiconsIcon
                          icon={Key01Icon}
                          size={14}
                          strokeWidth={1.8}
                        />
                        <span>
                          {pushStatus === "subscribing"
                            ? "Enabling alerts..."
                            : pushCaps.needsIosHomeScreen
                              ? "How to enable iPhone alerts"
                              : "Notify me when they reply"}
                        </span>
                      </Button>
                    ) : (
                      <span className="border border-blue-200 bg-blue-50 px-2.5 py-1 font-departure text-[10.5px] tracking-tight text-blue-700 uppercase">
                        Push Alerts Armed
                      </span>
                    )}

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleCopyReceipt()}
                      className="gap-1.5"
                    >
                      <CopyIcon size={14} />
                      <span>
                        {copiedReceipt
                          ? "Private reply link copied"
                          : "Copy private reply link"}
                      </span>
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setLatestReceipt(null);
                        setStage("idle");
                      }}
                    >
                      Ask another
                    </Button>
                  </div>

                  {pushNote ? (
                    <p className="border-l-2 border-blue-600/40 pl-3 text-xs leading-relaxed text-zinc-600">
                      {pushNote}
                    </p>
                  ) : null}
                </div>
              ) : (
                <form
                  onSubmit={e => void handleSubmit(e)}
                  className="space-y-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <label
                        htmlFor="ask-question-input"
                        className="text-xs font-medium text-zinc-700"
                      >
                        Ask anything anonymously
                      </label>
                      <span className="font-mono text-[11px] font-medium tracking-tighter text-zinc-400 tabular-nums">
                        {question.length}/600
                      </span>
                    </div>
                    <textarea
                      id="ask-question-input"
                      rows={4}
                      maxLength={600}
                      value={question}
                      onChange={e => setQuestion(e.target.value)}
                      placeholder={`Send an anonymous note to @${profile.handle}...`}
                      className="w-full resize-none border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
                    />
                  </div>

                  {submitError ? (
                    <p className="text-xs text-red-600">{submitError}</p>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="font-mono text-[10.5px] font-medium tracking-tighter text-zinc-500 uppercase">
                      {STAGE_LABEL[stage]}
                    </span>

                    <Button
                      type="submit"
                      size="lg"
                      disabled={
                        !question.trim() ||
                        stage === "sealing" ||
                        stage === "pow" ||
                        stage === "sending"
                      }
                      className="h-9 gap-1 px-4 [--raise-bg:var(--color-blue-600)]"
                    >
                      <span>
                        {stage === "pow"
                          ? "Verifying..."
                          : stage === "sealing" || stage === "sending"
                            ? "Encrypting..."
                            : "Send sealed note"}
                      </span>
                      <HugeiconsIcon
                        icon={ArrowRight02Icon}
                        size={14}
                        strokeWidth={2}
                      />
                    </Button>
                  </div>
                </form>
              )}
            </SchematicWell>
          </div>
        )}
        <GridCrosses />
      </section>

      <section className="relative px-6 py-8 md:px-10">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-departure text-[10.5px] tracking-tight text-zinc-500 uppercase">
              Anonymous Reply Dead-Drops
            </p>
            <h2 className="mt-1 text-base font-medium text-zinc-950">
              Your local reply receipts ({receiptCount})
            </h2>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refreshReplies()}
            disabled={checkingReplies}
            className="gap-1.5"
          >
            <HugeiconsIcon icon={Link01Icon} size={13} strokeWidth={1.8} />
            <span>{checkingReplies ? "Checking..." : "Check replies"}</span>
          </Button>
        </div>

        {replies.length === 0 ? (
          <div className="border border-dashed border-zinc-200 bg-zinc-50/40 px-4 py-5 text-xs leading-relaxed text-zinc-500">
            No encrypted replies ready yet for @{normalizedHandle}. Replies stay
            sealed for 24 hours with zero account history.
          </div>
        ) : (
          <div className="space-y-3">
            {replies.map(item => (
              <div
                key={item.replyId}
                className="border border-zinc-200 bg-white p-4"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="font-departure text-[10.5px] tracking-tight text-blue-700 uppercase">
                    @{item.handle} replied
                  </span>
                  <button
                    type="button"
                    onClick={() => handleWipeReceipt(item.replyPubKeyHash)}
                    className="font-mono text-[10px] font-medium tracking-tighter text-zinc-400 uppercase transition-colors hover:text-zinc-950"
                  >
                    Clear receipt
                  </button>
                </div>
                {item.questionPreview ? (
                  <p className="mb-1.5 text-xs text-zinc-500">
                    &ldquo;{item.questionPreview}&rdquo;
                  </p>
                ) : null}
                <p className="text-sm leading-relaxed text-zinc-950">
                  {item.reply}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
