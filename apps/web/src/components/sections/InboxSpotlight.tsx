import GridCrosses from "@/components/layout/GridCrosses";
import { MiniIdenticon } from "@/components/sections/channel-modes/Schematics";
import { Button } from "@/components/ui/button";
import { CipherRevealText } from "@/components/ui/cipher-reveal-text";
import { CornerFrame } from "@/components/ui/corner-frame";
import {
  CopyIcon,
  DownloadIcon,
  LayoutIcon,
  LockIcon,
} from "@/components/ui/morphing-icons";
import { SchematicWell } from "@/components/ui/schematic-well";
import {
  Alert02Icon,
  Shield01Icon,
  SparklesIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  CardGeoAccents,
  DitherCorner,
  PixelStamp,
  PowMicroGlyph,
  ReceiptSawtoothEdge,
  STAMP_CONFIG,
  type PixelStampKind,
} from "./inbox-spotlight/card-art";
import {
  detectPii,
  exportQuestionCardPng,
  type CardFormat,
  type CardTemplate,
} from "./inbox-spotlight/card-export";

type SampleItem = {
  id: string;
  chip: string;
  question: string;
  defaultReply: string;
  defaultStamp: PixelStampKind;
  bytes: number;
};

const SAMPLES: readonly SampleItem[] = [
  {
    id: "goru",
    chip: "are you a goru?🐮",
    question: "are you a goru?🐮",
    defaultReply: "han r tui loru",
    defaultStamp: "frog",
    bytes: 148,
  },
  {
    id: "crush",
    chip: "tor crush ta k?🤨",
    question: "sotti bol, tor crush ta k umm🤨?",
    defaultReply: "naam bolbo na, but tui chintei parbi.",
    defaultStamp: "cat",
    bytes: 174,
  },
  {
    id: "confession",
    chip: "late night confession",
    question: "tell me one secret desire you never say out loud",
    defaultReply: "still wait for your reply before going to sleep.",
    defaultStamp: "octopus",
    bytes: 196,
  },
];

const STAMP_ORDER: readonly PixelStampKind[] = ["frog", "cat", "octopus"];

type PowStep = "idle" | "solving" | "sealed" | "delivered";

const POW_LABELS: Record<PowStep, string> = {
  idle: "Spam shield ready · Browser puzzle",
  solving: "Solving quick puzzle...",
  sealed: "Sealing question...",
  delivered: "Delivered · Swept on read",
};

const RECEIPT_BARS = [2, 4, 1, 3, 1, 5, 2, 1, 4, 3, 1, 3, 2, 4, 1];
const HANDLE = "snigdha";

export default function InboxSpotlight() {
  const [selectedId, setSelectedId] = useState<string>(SAMPLES[0]!.id);
  const activeSample = useMemo(
    () => SAMPLES.find(item => item.id === selectedId) ?? SAMPLES[0]!,
    [selectedId]
  );

  const [reply, setReply] = useState(activeSample.defaultReply);
  const [format, setFormat] = useState<CardFormat>("4:5");
  const [template, setTemplate] = useState<CardTemplate>("slip");
  const [stamp, setStamp] = useState<PixelStampKind>(activeSample.defaultStamp);
  const [powStep, setPowStep] = useState<PowStep>("idle");
  const [revealKey, setRevealKey] = useState(0);
  const [copied, setCopied] = useState(false);
  const [exported, setExported] = useState(false);

  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  useEffect(() => () => clearTimers(), []);

  const pii = useMemo(() => detectPii(reply), [reply]);
  const hasPii = pii.hasEmail || pii.hasPhone;

  const handleSelectSample = (sample: SampleItem) => {
    setSelectedId(sample.id);
    setReply(sample.defaultReply);
    setStamp(sample.defaultStamp);
    setPowStep("idle");
    setRevealKey(k => k + 1);
  };

  const handleCopyLink = () => {
    const url = `https://trytoku.xyz/ask/${HANDLE}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopied(true);
    const id = window.setTimeout(() => setCopied(false), 1600);
    timersRef.current.push(id);
  };

  const handleSimulatePow = () => {
    clearTimers();
    setPowStep("solving");

    const t1 = window.setTimeout(() => {
      setPowStep("sealed");
      const t2 = window.setTimeout(() => {
        setPowStep("delivered");
        setRevealKey(k => k + 1);
      }, 480);
      timersRef.current.push(t2);
    }, 640);

    timersRef.current.push(t1);
  };

  const handleExportPng = () => {
    const ok = exportQuestionCardPng({
      handle: HANDLE,
      question: activeSample.question,
      reply,
      format,
      template,
      stamp,
    });
    if (!ok) return;
    setExported(true);
    const id = window.setTimeout(() => setExported(false), 1800);
    timersRef.current.push(id);
  };

  const isReceipt = template === "receipt";

  return (
    <section id="inbox" aria-labelledby="inbox-heading">
      <div className="relative border-b-[0.5px] border-zinc-300/50 bg-white px-6 py-8 md:px-10 md:py-10">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-mono text-[10px] font-semibold tracking-tight text-zinc-500 uppercase">
              01 / Anonymous Inbox
            </p>
            <h2
              id="inbox-heading"
              className="mt-2.5 text-[24px] leading-[1.14] font-semibold tracking-tighter text-zinc-950 md:text-[28px]"
            >
              Ask what nobody says{" "}
              <CornerFrame size="sm" variant="solid" animate="snap">
                out loud.
              </CornerFrame>
            </h2>
          </div>

          <p className="max-w-[38ch] text-[13px] leading-relaxed font-medium text-zinc-500 md:text-right">
            Drop one link in your bio for confessions, crushes, and late-night
            honesty. Zero accounts, automatic spam filter, and instant card
            exports.
          </p>
        </div>

        <GridCrosses />
      </div>

      {/* TODO: Verify Hashcash PoW difficulty, AES-GCM sealed-box construction, and auto-sweep behavior against apps/api */}
      <div className="relative grid grid-cols-1 divide-y-[0.5px] divide-zinc-300/50 border-b-[0.5px] border-zinc-300/50 bg-white md:grid-cols-[0.98fr_1.02fr] md:divide-x-[0.5px] md:divide-y-0">
        <div className="flex flex-col justify-between gap-5 p-6 md:p-8">
          <div className="space-y-5">
            <div>
              <div className="flex items-center justify-between">
                <span className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-400 uppercase">
                  Bio Link
                </span>
                <span className="font-mono text-[9.5px] font-medium text-zinc-400 uppercase tabular-nums">
                  {activeSample.bytes} B Sealed
                </span>
              </div>

              <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-zinc-200 bg-zinc-50/70 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="size-1.5 shrink-0 rounded-full bg-amber-500" />
                  <span className="truncate text-[13px] font-medium tracking-tight text-zinc-900">
                    trytoku.xyz/ask/{HANDLE}
                  </span>
                </div>

                <button
                  type="button"
                  data-sound="copy"
                  onClick={handleCopyLink}
                  className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors duration-150 hover:border-zinc-300 hover:text-zinc-950 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                >
                  <CopyIcon copied={copied} size={13} strokeWidth={2} />
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
              </div>
            </div>

            <div>
              <span className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-400 uppercase">
                Try a Confession
              </span>
              <div
                role="group"
                aria-label="Sample inbox questions"
                className="mt-2 flex flex-wrap gap-1.5"
              >
                {SAMPLES.map(sample => {
                  const active = sample.id === activeSample.id;
                  return (
                    <button
                      key={sample.id}
                      type="button"
                      data-sound="select"
                      aria-pressed={active}
                      onClick={() => handleSelectSample(sample)}
                      className={
                        active
                          ? "cursor-pointer rounded border border-zinc-950 bg-zinc-950 px-2.5 py-1 text-[11.5px] font-medium tracking-tight text-white transition-colors duration-150"
                          : "cursor-pointer rounded border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11.5px] font-medium tracking-tight text-zinc-600 transition-colors duration-150 hover:border-zinc-300 hover:bg-white hover:text-zinc-950"
                      }
                    >
                      {sample.chip}
                    </button>
                  );
                })}
              </div>
            </div>

            <div
              data-success={powStep === "delivered" ? "true" : undefined}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed px-3 py-2.5 transition-colors duration-200 ${
                powStep === "delivered"
                  ? "border-emerald-300 bg-emerald-50/40"
                  : powStep === "idle"
                    ? "border-zinc-300 bg-zinc-50/50"
                    : "border-blue-300 bg-blue-50/40"
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <PowMicroGlyph step={powStep} />
                <LockIcon
                  unlocked={powStep === "idle"}
                  size={13}
                  strokeWidth={2}
                  className={
                    powStep === "delivered"
                      ? "text-emerald-600"
                      : powStep === "idle"
                        ? "text-zinc-500"
                        : "text-blue-600"
                  }
                />
                <span
                  className={`truncate text-[11.5px] font-medium ${
                    powStep === "delivered"
                      ? "text-emerald-700"
                      : powStep === "idle"
                        ? "text-zinc-600"
                        : "text-blue-700"
                  }`}
                >
                  {POW_LABELS[powStep]}
                </span>
              </div>

              <button
                type="button"
                data-sound="open"
                onClick={handleSimulatePow}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 transition-colors duration-150 hover:border-zinc-300 hover:text-zinc-950 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <HugeiconsIcon
                  icon={SparklesIcon}
                  size={11}
                  strokeWidth={2}
                  className="text-amber-500"
                />
                <span>{powStep === "idle" ? "Test send" : "Replay send"}</span>
              </button>
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="inbox-reply-input"
                  className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-400 uppercase"
                >
                  Your Reply
                </label>
                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                    hasPii ? "text-amber-700" : "text-emerald-700"
                  }`}
                >
                  <HugeiconsIcon
                    icon={hasPii ? Alert02Icon : Shield01Icon}
                    size={11}
                    strokeWidth={2}
                  />
                  {hasPii ? "Email or phone detected" : "Safe-share clear"}
                </span>
              </div>

              <textarea
                id="inbox-reply-input"
                rows={2}
                maxLength={160}
                value={reply}
                onChange={event => setReply(event.target.value)}
                placeholder="Write a reply for your story card..."
                className="mt-2 w-full resize-none rounded-md border border-zinc-200 bg-white px-3 py-2 text-[13px] leading-snug font-medium text-zinc-900 transition-colors outline-none placeholder:text-zinc-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-dashed border-zinc-200 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="group"
                  aria-label="Card template"
                  className="inline-flex rounded-md border border-zinc-200 bg-zinc-50 p-0.5"
                >
                  {(
                    [
                      { id: "slip", label: "Card Slip" },
                      { id: "receipt", label: "Receipt" },
                    ] as const
                  ).map(item => {
                    const active = template === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        data-sound="select"
                        aria-pressed={active}
                        onClick={() => setTemplate(item.id)}
                        className={
                          active
                            ? "cursor-pointer rounded-[4px] bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-950 shadow-[0_1px_2px_rgb(0_0_0/0.06)]"
                            : "cursor-pointer rounded-[4px] px-2.5 py-1 text-[11px] font-medium text-zinc-500 hover:text-zinc-900"
                        }
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>

                <div
                  role="group"
                  aria-label="Card stamp"
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 p-0.5"
                >
                  {STAMP_ORDER.map(kind => {
                    const active = stamp === kind;
                    return (
                      <button
                        key={kind}
                        type="button"
                        data-sound="select"
                        aria-pressed={active}
                        aria-label={`${STAMP_CONFIG[kind].label} stamp`}
                        onClick={() => setStamp(kind)}
                        className={
                          active
                            ? "inline-flex cursor-pointer items-center justify-center rounded-[4px] bg-white px-1.5 py-1 shadow-[0_1px_2px_rgb(0_0_0/0.06)]"
                            : "inline-flex cursor-pointer items-center justify-center rounded-[4px] px-1.5 py-1 opacity-55 transition-opacity hover:opacity-100"
                        }
                      >
                        <PixelStamp kind={kind} className="h-3.5 w-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                data-sound="select"
                aria-pressed={format === "4:5"}
                onClick={() =>
                  setFormat(current => (current === "9:16" ? "4:5" : "9:16"))
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-700 tabular-nums transition-colors duration-150 hover:border-zinc-300 hover:text-zinc-950"
              >
                <LayoutIcon rows={format === "4:5"} size={13} strokeWidth={2} />
                <span>{format === "9:16" ? "9:16 Story" : "4:5 Feed"}</span>
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-[11.5px] font-medium text-zinc-400">
                Exports card only · Transparent edges
              </span>

              <Button
                size="lg"
                data-sound="success"
                onClick={handleExportPng}
                className="h-9 gap-1.5 px-3.5 [--raise-bg:var(--color-blue-600)]"
              >
                <DownloadIcon done={exported} size={14} strokeWidth={2} />
                <span className="tracking-tight">
                  {exported ? "Exported PNG" : "Export PNG"}
                </span>
              </Button>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-center bg-zinc-50/25 p-6 md:p-8">
          <SchematicWell className="p-4">
            <div className="flex items-center justify-between gap-2 border-b border-dashed border-zinc-300/80 pb-2.5">
              <span className="font-mono text-[9.5px] font-semibold text-zinc-500 uppercase tabular-nums">
                {isReceipt ? "RECEIPT" : "SLIP"} ·{" "}
                {format === "9:16" ? "1080×1920" : "1080×1350"}
              </span>
              <span
                className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10.5px] font-medium ${
                  hasPii
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-zinc-200 bg-white text-zinc-600"
                }`}
              >
                <span
                  className={`size-1.5 rounded-full ${
                    hasPii ? "bg-amber-600" : "bg-emerald-500"
                  }`}
                />
                {hasPii ? "Review PII first" : "Ready to post"}
              </span>
            </div>

            <div className="flex items-center justify-center py-5">
              {isReceipt ? (
                <div
                  className={`relative my-2 flex w-full flex-col justify-between border-x border-zinc-300 bg-white px-4 py-4 shadow-[0_6px_20px_rgb(0_0_0/0.045)] transition-all duration-200 ease-out ${
                    format === "9:16"
                      ? "aspect-[9/16] max-w-[244px]"
                      : "aspect-[4/5] max-w-[276px]"
                  }`}
                >
                  <ReceiptSawtoothEdge position="top" />
                  <ReceiptSawtoothEdge position="bottom" />

                  <div className="flex items-start justify-between border-b border-dashed border-zinc-300 pb-2.5">
                    <div>
                      <p className="font-mono text-[8px] font-semibold text-zinc-400 uppercase">
                        TOKU // DROP #042
                      </p>
                      <p className="mt-0.5 text-[11.5px] font-semibold tracking-tight text-zinc-950">
                        trytoku.xyz/ask/{HANDLE}
                      </p>
                    </div>
                    <PixelStamp kind={stamp} className="h-4.5 w-5.5" />
                  </div>

                  <div className="space-y-1 border-b border-dashed border-zinc-200 py-2 font-mono text-[8px] text-zinc-500 uppercase">
                    <div className="flex items-baseline gap-1.5">
                      <span className="shrink-0">CHANNEL</span>
                      <span className="min-w-0 flex-1 border-b border-dotted border-zinc-300" />
                      <span className="shrink-0 text-zinc-900">/ASK</span>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="shrink-0">SENDER</span>
                      <span className="min-w-0 flex-1 border-b border-dotted border-zinc-300" />
                      <span className="shrink-0 text-zinc-900">UNTRACKED</span>
                    </div>
                    <div className="flex items-baseline gap-1.5">
                      <span className="shrink-0">SHIELD</span>
                      <span className="min-w-0 flex-1 border-b border-dotted border-zinc-300" />
                      <span className="shrink-0 text-emerald-600">PASSED</span>
                    </div>
                  </div>

                  <div className="my-auto space-y-2.5 py-2">
                    <div className="rounded-[2px] border border-dashed border-zinc-300 bg-zinc-50/60 p-2.5">
                      <p className="font-mono text-[8px] font-semibold text-amber-600 uppercase">
                        Q01 // ANON DROP
                      </p>
                      <p className="mt-1 text-[12.5px] leading-snug font-semibold tracking-tight text-zinc-950">
                        &ldquo;
                        <CipherRevealText
                          key={`r-${revealKey}`}
                          text={activeSample.question}
                          durationMs={480}
                        />
                        &rdquo;
                      </p>
                    </div>

                    <div>
                      <p className="font-mono text-[8px] font-semibold text-zinc-400 uppercase">
                        REPLY //
                      </p>
                      <p className="mt-0.5 text-[13px] leading-snug font-medium wrap-break-word text-zinc-800">
                        {reply.trim() || "Write your reply..."}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-end justify-between border-t border-dashed border-zinc-300 pt-2.5">
                    <div aria-hidden="true" className="flex items-end gap-0.5">
                      {RECEIPT_BARS.map((w, i) => (
                        <span
                          key={i}
                          style={{ width: `${w}px` }}
                          className="h-3.5 bg-zinc-800"
                        />
                      ))}
                    </div>
                    <span className="font-mono text-[8px] font-semibold text-zinc-500 uppercase">
                      TK-9F2A · SWEPT
                    </span>
                  </div>
                </div>
              ) : (
                <div
                  className={`relative flex w-full flex-col justify-between overflow-hidden rounded-lg border border-zinc-200 bg-white p-4 shadow-[0_6px_22px_rgb(0_0_0/0.045)] transition-all duration-200 ease-out ${
                    format === "9:16"
                      ? "aspect-[9/16] max-w-[244px]"
                      : "aspect-[4/5] max-w-[276px]"
                  }`}
                >
                  <DitherCorner corner="top-right" />
                  <DitherCorner corner="bottom-left" />

                  <div className="relative z-10 flex items-center justify-between gap-2 border-b border-zinc-200/80 pb-2.5">
                    <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium tracking-tight text-zinc-800">
                      <MiniIdenticon pattern="card" className="size-3.5" />
                      <span className="truncate">/{HANDLE}</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <CardGeoAccents />
                      <PixelStamp kind={stamp} className="h-4.5 w-5.5" />
                    </div>
                  </div>

                  <div className="relative z-10 my-auto space-y-3 py-3">
                    <div className="rounded-md border border-zinc-200 bg-white p-3 shadow-[0_1px_2px_rgb(0_0_0/0.025)]">
                      <div className="flex items-center justify-between">
                        <p className="font-mono text-[8.5px] font-semibold text-blue-600 uppercase">
                          Anonymous Note
                        </p>
                        <span
                          aria-hidden="true"
                          className="font-mono text-[8px] text-zinc-300"
                        >
                          + · ::
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-snug font-semibold tracking-tight text-zinc-950">
                        &ldquo;
                        <CipherRevealText
                          key={`s-${revealKey}`}
                          text={activeSample.question}
                          durationMs={480}
                        />
                        &rdquo;
                      </p>
                    </div>

                    <div className="rounded-md border border-dashed border-zinc-200/90 bg-white/85 px-2.5 py-2">
                      <p className="font-mono text-[8.5px] font-semibold text-zinc-400 uppercase">
                        Reply
                      </p>
                      <p className="mt-1 text-[13px] leading-snug font-medium wrap-break-word text-zinc-900">
                        {reply.trim() || "Write your reply..."}
                      </p>
                    </div>
                  </div>

                  <div className="relative z-10 flex items-center justify-between border-t border-zinc-200/80 pt-2.5 text-[10px] font-medium text-zinc-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-1.5 rounded-full bg-emerald-500" />
                      Swept after read
                    </span>
                    <span className="font-semibold tracking-tight text-zinc-950">
                      toku.
                    </span>
                  </div>
                </div>
              )}
            </div>
          </SchematicWell>
        </div>

        <GridCrosses />
      </div>
    </section>
  );
}
