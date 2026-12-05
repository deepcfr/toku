import { CipherRevealText } from "@/components/ui/cipher-reveal-text";
import { CornerFrame } from "@/components/ui/corner-frame";
import {
  Clock01Icon,
  EyeIcon,
  EyeOffIcon,
  Key01Icon,
  Link01Icon,
  SquareLock02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState, type ReactNode } from "react";

type IdenticonKind = "a" | "b" | "card";

/** Delicate 1px hairline geometric sigil representing a deterministic key fingerprint. */
export function MiniIdenticon({
  pattern,
  className = "size-3.5",
}: {
  pattern: IdenticonKind;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={className}
      fill="none"
    >
      {pattern === "a" ? (
        <>
          <circle
            cx="8"
            cy="8"
            r="6.25"
            fill="#fafafa"
            stroke="#d4d4d8"
            strokeWidth="1"
          />
          <path
            d="M8 3.6L12.4 8L8 12.4L3.6 8Z"
            fill="#ffffff"
            stroke="#3f3f46"
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <circle cx="8" cy="8" r="1.4" fill="#2563eb" />
        </>
      ) : null}

      {pattern === "b" ? (
        <>
          <circle
            cx="8"
            cy="8"
            r="6.25"
            fill="#fafafa"
            stroke="#d4d4d8"
            strokeWidth="1"
          />
          <polygon
            points="8,3.6 11.8,5.8 11.8,10.2 8,12.4 4.2,10.2 4.2,5.8"
            fill="#ffffff"
            stroke="#3f3f46"
            strokeWidth="1.05"
            strokeLinejoin="round"
          />
          <path
            d="M8 5.2V10.8"
            stroke="#a1a1aa"
            strokeWidth="0.9"
            strokeLinecap="round"
          />
          <circle cx="8" cy="8" r="1.35" fill="#18181b" />
        </>
      ) : null}

      {pattern === "card" ? (
        <>
          <rect
            x="2.25"
            y="2.25"
            width="11.5"
            height="11.5"
            rx="2.5"
            fill="#fafafa"
            stroke="#d4d4d8"
            strokeWidth="1"
          />
          <circle
            cx="8"
            cy="8"
            r="3.2"
            fill="#ffffff"
            stroke="#3f3f46"
            strokeWidth="1.05"
          />
          <circle cx="8" cy="8" r="1.25" fill="#2563eb" />
        </>
      ) : null}
    </svg>
  );
}

function CornerMarker({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 6 6"
      width="6"
      height="6"
      aria-hidden="true"
      className={`pointer-events-none absolute z-10 text-zinc-400 ${className}`}
      fill="none"
    >
      <rect
        x="0.5"
        y="0.5"
        width="5"
        height="5"
        fill="#ffffff"
        stroke="currentColor"
        strokeWidth="1"
      />
    </svg>
  );
}

function SchematicWell({
  children,
  className = "",
  ariaHidden,
}: {
  children: ReactNode;
  className?: string;
  ariaHidden?: boolean;
}) {
  return (
    <div
      aria-hidden={ariaHidden}
      className={`relative border border-zinc-200/90 bg-zinc-50/45 bg-[radial-gradient(rgb(161_161_170/0.22)_0.65px,transparent_0.65px)] bg-size-[12px_12px] p-3 ${className}`}
    >
      <CornerMarker className="-top-[3.5px] -left-[3.5px]" />
      <CornerMarker className="-top-[3.5px] -right-[3.5px]" />
      <CornerMarker className="-bottom-[3.5px] -left-[3.5px]" />
      <CornerMarker className="-right-[3.5px] -bottom-[3.5px]" />
      {children}
    </div>
  );
}

type InboxStage = "sealing" | "transfer" | "revealed";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const INBOX_SEALING_MS = 850;
const INBOX_TRANSFER_MS = 550;
const INBOX_REVEALED_MS = 3600;

/** Dashed-border schematic for the Anonymous Inbox and Shareable Q&A Card flow. */
export function InboxSchematic() {
  const wellRef = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<InboxStage>("revealed");
  const [cycle, setCycle] = useState(0);
  const [inView, setInView] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia(REDUCED_MOTION_QUERY).matches
  );

  useEffect(() => {
    const el = wellRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      entries => {
        setInView(Boolean(entries.at(-1)?.isIntersecting));
      },
      { rootMargin: "60px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const motionQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    const onMotionChange = () => setReducedMotion(motionQuery.matches);
    motionQuery.addEventListener("change", onMotionChange);
    return () => motionQuery.removeEventListener("change", onMotionChange);
  }, []);

  useEffect(() => {
    if (!inView || reducedMotion) {
      return;
    }

    let t0 = 0;
    let t1 = 0;
    let t2 = 0;
    let t3 = 0;
    let cancelled = false;

    const runCycle = () => {
      if (cancelled) return;
      setStage("sealing");
      setCycle(c => c + 1);

      t1 = window.setTimeout(() => {
        if (cancelled) return;
        setStage("transfer");

        t2 = window.setTimeout(() => {
          if (cancelled) return;
          setStage("revealed");

          t3 = window.setTimeout(() => {
            runCycle();
          }, INBOX_REVEALED_MS);
        }, INBOX_TRANSFER_MS);
      }, INBOX_SEALING_MS);
    };

    t0 = window.setTimeout(runCycle, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(t0);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [inView, reducedMotion]);

  const effectiveStage: InboxStage =
    inView && !reducedMotion ? stage : "revealed";
  const isSealing = effectiveStage === "sealing";
  const isTransfer = effectiveStage === "transfer";
  const isRevealed = effectiveStage === "revealed";

  return (
    <div ref={wellRef}>
      <SchematicWell ariaHidden>
        <div className="flex h-7 items-center justify-between gap-2 border-b border-dashed border-zinc-300/80 pb-2">
          <span className="inline-flex min-w-0 items-center gap-1.5 rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium tracking-tight text-zinc-700">
            <HugeiconsIcon
              icon={Link01Icon}
              size={11}
              strokeWidth={2}
              className="shrink-0 text-zinc-400"
            />
            <span className="truncate">trytoku.xyz/ask/snigdha</span>
          </span>
          <CornerFrame
            size="xs"
            variant="dashed"
            className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[9px] font-semibold text-blue-700 uppercase"
          >
            <span className="relative flex size-1.5 items-center justify-center">
              {isSealing ? (
                <span className="cm-pow-ping absolute inset-0 rounded-full bg-blue-600" />
              ) : null}
              <span
                className={`relative size-1.5 rounded-full transition-colors duration-300 ${
                  isSealing ? "bg-blue-600" : "bg-blue-600/75"
                }`}
              />
            </span>
            POW · SEALED
          </CornerFrame>
        </div>

        <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch">
          <div
            className={`flex flex-col justify-between rounded-md border border-dashed bg-white/95 p-2.5 transition-all duration-300 ${
              isSealing
                ? "border-blue-500/55 shadow-[0_2px_10px_rgb(37_99_235/0.07)]"
                : "border-zinc-300"
            }`}
          >
            <div>
              <div className="flex items-center justify-between font-mono text-[9px] text-zinc-400 uppercase">
                <span
                  className={`transition-colors duration-300 ${
                    isSealing ? "text-blue-600" : ""
                  }`}
                >
                  INBOUND
                </span>
                <span
                  className={`inline-flex items-center gap-1 transition-colors duration-300 ${
                    isSealing ? "text-zinc-800" : "text-zinc-500"
                  }`}
                >
                  <HugeiconsIcon
                    icon={SquareLock02Icon}
                    size={10}
                    strokeWidth={2}
                  />
                  148 B
                </span>
              </div>
              <div className="mt-2.5 space-y-1.5">
                {[
                  { width: "w-full", delay: "0ms" },
                  { width: "w-4/5", delay: "90ms" },
                  { width: "w-2/3", delay: "180ms" },
                ].map((bar, idx) => (
                  <div
                    key={idx}
                    className={`relative h-1.5 overflow-hidden rounded-[2px] bg-zinc-200/80 ${bar.width}`}
                  >
                    <span
                      key={`${cycle}-${idx}`}
                      style={{ animationDelay: bar.delay }}
                      className={`absolute inset-0 rounded-[2px] bg-blue-600/75 ${
                        isSealing
                          ? "cm-inbound-scan opacity-100"
                          : "opacity-0 transition-opacity duration-300"
                      }`}
                    />
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-dashed border-zinc-200 pt-1.5 font-mono text-[8.5px] text-zinc-400 uppercase">
              <span
                className={`transition-colors duration-300 ${
                  isSealing ? "text-blue-600" : ""
                }`}
              >
                AES-GCM
              </span>
              <span>AUTO-SWEEP</span>
            </div>
          </div>

          <div className="flex items-center justify-center">
            <svg
              viewBox="0 0 24 12"
              className="hidden h-3 w-6 shrink-0 sm:block"
              fill="none"
            >
              <path
                d="M1 6H20"
                stroke="#d4d4d8"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              {isTransfer ? (
                <path
                  key={`pulse-${cycle}`}
                  d="M1 6H20"
                  stroke="#2563eb"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeDasharray="7 24"
                  className="cm-arrow-sweep"
                />
              ) : null}
              <path
                d="M16.5 2.5L20.5 6L16.5 9.5"
                stroke={isTransfer || isRevealed ? "#2563eb" : "#a1a1aa"}
                strokeWidth="1.15"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="transition-colors duration-200"
              />
            </svg>
            <svg
              viewBox="0 0 12 18"
              className="block h-4 w-3 shrink-0 sm:hidden"
              fill="none"
            >
              <path
                d="M6 1V15"
                stroke="#d4d4d8"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
              <path
                d="M3 12L6 15.5L9 12"
                stroke={isTransfer || isRevealed ? "#2563eb" : "#a1a1aa"}
                strokeWidth="1.15"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="transition-colors duration-200"
              />
            </svg>
          </div>

          <div
            className={`flex flex-col justify-between rounded-md border bg-white p-2.5 transition-all duration-300 ease-out ${
              isRevealed
                ? "-translate-y-0.5 border-zinc-300 shadow-[0_4px_12px_rgb(37_99_235/0.07),0_1px_2px_rgb(0_0_0/0.04)]"
                : "translate-y-0 border-zinc-200 shadow-[0_1px_2px_rgb(0_0_0/0.03)]"
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1 font-mono text-[9px] font-medium text-zinc-700 uppercase">
                  <MiniIdenticon pattern="card" className="size-3" />
                  CARD
                </span>
                <CornerFrame
                  size="xs"
                  variant="solid"
                  className="font-mono text-[8.5px] font-semibold text-blue-700 uppercase"
                >
                  9:16 PNG
                </CornerFrame>
              </div>
              <div className="mt-2 flex min-h-[26px] items-center rounded-[3px] border border-zinc-200/70 bg-zinc-50/75 px-2 py-1 text-[10px] leading-snug font-medium text-zinc-700">
                {isRevealed ? (
                  <p className="truncate">
                    &ldquo;
                    <CipherRevealText
                      key={`q-${cycle}`}
                      text="are you a goru?🐮"
                      durationMs={560}
                    />
                    &rdquo;
                  </p>
                ) : (
                  <div className="flex w-full items-center gap-1.5">
                    <span className="cm-redacted-bar h-1.5 w-16 rounded-[2px] bg-zinc-200" />
                    <span className="cm-redacted-bar h-1.5 w-8 rounded-[2px] bg-zinc-200/70" />
                  </div>
                )}
              </div>
            </div>
            <div className="mt-2.5 flex items-center justify-between border-t border-zinc-100 pt-1.5 text-[10px] font-medium text-zinc-400">
              <span
                className={`transition-colors duration-300 ${
                  isRevealed ? "text-zinc-700" : "text-zinc-400"
                }`}
              >
                {isRevealed ? "Reply ready" : "Sealing..."}
              </span>
              <span
                className={`inline-flex items-center gap-1 transition-colors duration-300 ${
                  isRevealed ? "text-blue-600" : "text-zinc-400"
                }`}
              >
                <span
                  className={`size-1 rounded-full transition-transform duration-300 ${
                    isRevealed
                      ? "cm-share-dot scale-100 bg-blue-600"
                      : "scale-75 bg-zinc-300"
                  }`}
                />
                Share
              </span>
            </div>
          </div>
        </div>
      </SchematicWell>
    </div>
  );
}

/** Peer-verified schematic showing 1:1 safety identicons, tap/hold reveal, burn timer, and mutual purge. */
export function DirectMessageSchematic() {
  const [revealed, setRevealed] = useState(false);

  return (
    <SchematicWell className="my-4">
      <div className="flex h-[26px] items-center justify-between gap-1.5">
        <span className="inline-flex h-full items-center gap-1.5 rounded border border-zinc-200 bg-white px-2 text-[10.5px] font-medium tracking-tight text-zinc-800">
          <MiniIdenticon pattern="a" className="size-3.5" />
          Vutu
        </span>

        <div
          aria-hidden="true"
          className="flex min-w-0 flex-1 items-center gap-1"
        >
          <div className="relative flex h-2 min-w-0 flex-1 items-center overflow-hidden">
            <span className="h-px w-full border-t border-dashed border-zinc-300" />
            <span className="cm-dm-packet-l pointer-events-none absolute inset-0 flex items-center">
              <span className="h-[1.5px] w-3 rounded-full bg-blue-600/80" />
            </span>
          </div>
          <span className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[8.5px] text-zinc-500 uppercase">
            X25519
          </span>
          <div className="relative flex h-2 min-w-0 flex-1 items-center overflow-hidden">
            <span className="h-px w-full border-t border-dashed border-zinc-300" />
            <span className="cm-dm-packet-r pointer-events-none absolute inset-0 flex items-center">
              <span className="h-[1.5px] w-3 rounded-full bg-blue-600/80" />
            </span>
          </div>
        </div>

        <span className="inline-flex h-full items-center gap-1.5 rounded border border-zinc-200 bg-white px-2 text-[10.5px] font-medium tracking-tight text-zinc-800">
          Deep
          <MiniIdenticon pattern="b" className="size-3.5" />
        </span>
      </div>

      <div className="mt-2.5 space-y-1.5">
        <button
          type="button"
          aria-pressed={revealed}
          onClick={() => setRevealed(current => !current)}
          className="flex h-[30px] w-full cursor-pointer items-center justify-between gap-2 rounded border border-dashed border-zinc-300 bg-white/95 px-2.5 text-left transition-colors duration-150 hover:border-zinc-400 hover:bg-white focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none motion-reduce:transition-none"
        >
          {revealed ? (
            <span
              key="open"
              className="cm-reveal-in min-w-0 flex-1 truncate text-[11px] font-medium tracking-tight text-zinc-900"
            >
              <CipherRevealText
                text="jttsb..jao to jalaton korona👊🏻"
                durationMs={560}
              />
            </span>
          ) : (
            <span
              key="closed"
              className="flex items-center gap-1.5"
              aria-hidden="true"
            >
              <span className="cm-redacted-bar h-1.5 w-14 rounded-[2px] bg-zinc-200" />
              <span
                className="cm-redacted-bar h-1.5 w-8 rounded-[2px] bg-zinc-200/75"
                style={{ animationDelay: "180ms" }}
              />
            </span>
          )}
          <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-medium text-zinc-500">
            <HugeiconsIcon
              icon={revealed ? EyeIcon : EyeOffIcon}
              size={10}
              strokeWidth={2}
            />
            {revealed ? "Hide" : "Reveal"}
          </span>
        </button>

        <div
          aria-hidden="true"
          className="cm-burn-row flex h-[30px] items-center justify-between gap-2 rounded border border-zinc-200 bg-white px-2.5"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <svg viewBox="0 0 14 14" className="size-3.5 shrink-0">
              <circle
                cx="7"
                cy="7"
                r="5"
                fill="none"
                stroke="#e4e4e7"
                strokeWidth="1.4"
              />
              <circle
                cx="7"
                cy="7"
                r="5"
                fill="none"
                stroke="#2563eb"
                strokeWidth="1.4"
                strokeDasharray="31.42"
                strokeDashoffset="0"
                strokeLinecap="round"
                transform="rotate(-90 7 7)"
                className="cm-burn-ring"
              />
            </svg>
            <span className="truncate text-[10.5px] font-medium text-zinc-700 tabular-nums">
              Burns in 04s
            </span>
          </div>
          <span className="cm-purge-chip shrink-0 rounded-[3px] border border-red-200/90 bg-red-50/70 px-1.5 py-0.5 text-[10px] font-semibold text-red-600">
            Purge
          </span>
        </div>
      </div>
    </SchematicWell>
  );
}

const ROOM_TTL_OPTIONS = ["15m", "1h", "24h"] as const;
type RoomTtl = (typeof ROOM_TTL_OPTIONS)[number];

/** Group-room schematic with seat slots, passphrase badge, and interactive fixed TTL toggle. */
export function RoomSchematic() {
  const [selectedTtl, setSelectedTtl] = useState<RoomTtl>("1h");

  return (
    <SchematicWell className="my-4">
      <div className="flex h-[26px] items-center justify-between gap-2">
        <div aria-hidden="true" className="flex items-center gap-1">
          {["DP", "SN", "MN"].map((seat, idx) => (
            <span
              key={seat}
              style={{ animationDelay: `${idx * 180}ms` }}
              className="cm-seat-ping inline-flex h-[22px] w-[22px] items-center justify-center rounded border border-zinc-200 bg-white font-mono text-[8.5px] font-medium text-zinc-700 uppercase"
            >
              {seat}
            </span>
          ))}
          <span
            style={{ animationDelay: "540ms" }}
            className="cm-seat-ping inline-flex h-[22px] w-[22px] items-center justify-center rounded border border-dashed border-zinc-300 bg-white/60 text-[11px] font-medium text-zinc-400"
          >
            +
          </span>
        </div>

        <span
          aria-hidden="true"
          className="inline-flex h-full items-center gap-1 rounded border border-zinc-200 bg-white px-2 text-[10.5px] font-medium text-zinc-600"
        >
          <HugeiconsIcon icon={Key01Icon} size={10} strokeWidth={2} />
          Passphrase
        </span>
      </div>

      <div className="mt-2.5 space-y-1.5">
        <div className="flex h-[30px] items-center justify-between gap-2 rounded border border-zinc-200 bg-white px-2.5">
          <span className="inline-flex items-center gap-1 font-mono text-[9px] font-medium text-zinc-500 uppercase">
            <HugeiconsIcon icon={Clock01Icon} size={10} strokeWidth={2} />
            FIXED TTL
          </span>

          <div
            role="group"
            aria-label="Preview fixed room TTL"
            className="flex items-center gap-1"
          >
            {ROOM_TTL_OPTIONS.map(ttl => {
              const active = selectedTtl === ttl;
              return (
                <button
                  key={ttl}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedTtl(ttl)}
                  className={
                    active
                      ? "cursor-pointer rounded-[3px] bg-zinc-950 px-1.5 py-0.5 text-[10px] font-medium text-white tabular-nums transition-transform duration-150 active:scale-[0.95] motion-reduce:transition-none"
                      : "cursor-pointer rounded-[3px] border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600 tabular-nums transition-colors duration-150 hover:border-zinc-300 hover:text-zinc-950 active:scale-[0.95] motion-reduce:transition-none"
                  }
                >
                  {ttl}
                </button>
              );
            })}
          </div>
        </div>

        <div
          aria-hidden="true"
          className="relative flex h-[30px] items-center justify-between gap-2 overflow-hidden rounded border border-dashed border-zinc-300 bg-white/90 px-2.5 text-[10.5px] font-medium text-zinc-500"
        >
          <span key={selectedTtl} className="cm-reveal-in tabular-nums">
            Expires in {selectedTtl}
          </span>
          <span className="cm-ttl-guard text-zinc-700">No extensions</span>
          <span
            key={`bar-${selectedTtl}`}
            className="cm-ttl-progress pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] bg-blue-600/60"
          />
        </div>
      </div>
    </SchematicWell>
  );
}
