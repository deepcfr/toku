import { DmDitherDissolveOverlay } from "@/components/sections/direct-messages/dm-iso";
import { CipherRevealText } from "@/components/ui/cipher-reveal-text";
import { KeyIdenticon } from "@/components/ui/key-identicon";
import { EyeIcon } from "@/components/ui/morphing-icons";
import { cn } from "@/lib/utils";
import { CheckmarkCircle02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import type { ChatTimelineItem } from "./types";

const RING_CIRCUMFERENCE = 31.42;

interface MessageBubbleProps {
  message: ChatTimelineItem;
  senderLabel: string;
  showSenderMeta: boolean;
  onBurnExpired: (clientMsgId: string, msgId: number) => void;
}

function formatClockTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function MessageBubble({
  message,
  senderLabel,
  showSenderMeta,
  onBurnExpired,
}: MessageBubbleProps) {
  const [revealed, setRevealed] = useState(false);
  const [holding, setHolding] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(() => {
    if (!message.expiresAtMs || !message.ttlSeconds) return null;
    return Math.max(0, Math.ceil((message.expiresAtMs - Date.now()) / 1000));
  });

  useEffect(() => {
    if (!message.expiresAtMs || !message.ttlSeconds || message.dissolving) {
      return;
    }

    const tick = () => {
      const remainingMs = (message.expiresAtMs ?? 0) - Date.now();
      const nextSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
      setSecondsLeft(nextSeconds);
      if (remainingMs <= 0) {
        onBurnExpired(message.clientMsgId, message.msgId);
      }
    };

    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [
    message.expiresAtMs,
    message.ttlSeconds,
    message.dissolving,
    message.clientMsgId,
    message.msgId,
    onBurnExpired,
  ]);

  const isTimed = message.ttlSeconds !== null;
  const total = message.ttlSeconds ?? 15;
  const left = secondsLeft ?? total;
  const dashOffset =
    RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, left / total)));
  const urgentBurn = isTimed && left <= 5;
  const isTextVisible = !message.hidden || revealed || holding;

  return (
    <div
      className={cn(
        "flex w-full",
        message.isSelf ? "justify-end" : "justify-start"
      )}
    >
      <article
        className={cn(
          "relative max-w-[85%] min-w-[180px] overflow-hidden rounded-md border px-3.5 py-2.5 transition-all duration-200 sm:max-w-[72%]",
          message.hidden && "border-dashed",
          isTimed
            ? urgentBurn
              ? "border-red-300 bg-red-50/70"
              : "border-red-200/90 bg-red-50/35"
            : message.isSelf
              ? "border-blue-200/90 bg-blue-50/45"
              : "border-zinc-200 bg-white",
          message.dissolving ? "scale-[0.98] opacity-0" : "opacity-100"
        )}
      >
        {message.dissolving ? <DmDitherDissolveOverlay /> : null}

        {showSenderMeta || message.hidden || isTimed ? (
          <div className="mb-1.5 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-1.5">
              {showSenderMeta ? (
                <>
                  <KeyIdenticon
                    pubKeyHash={message.senderHash}
                    className="size-4 rounded"
                  />
                  <span className="truncate text-[11px] font-semibold text-zinc-700">
                    {senderLabel}
                  </span>
                </>
              ) : null}

              {message.hidden ? (
                <span className="font-mono text-[9px] font-semibold tracking-tight text-amber-700 uppercase">
                  WHISPER
                </span>
              ) : null}

              {isTimed ? (
                <span className="font-mono text-[9px] font-semibold tracking-tight text-red-600 uppercase">
                  BURN
                </span>
              ) : null}
            </div>

            {isTimed ? (
              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  className={cn(
                    "font-mono text-[10px] font-semibold tracking-tight tabular-nums",
                    urgentBurn ? "text-red-600" : "text-zinc-600"
                  )}
                >
                  {left}s
                </span>
                <svg
                  viewBox="0 0 12 12"
                  className="size-3.5 -rotate-90"
                  aria-hidden="true"
                >
                  <circle
                    cx="6"
                    cy="6"
                    r="5"
                    fill="none"
                    stroke="rgb(220 38 38 / 0.2)"
                    strokeWidth="1.4"
                  />
                  <circle
                    cx="6"
                    cy="6"
                    r="5"
                    fill="none"
                    stroke="#dc2626"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={dashOffset}
                  />
                </svg>
              </div>
            ) : message.hidden ? (
              <button
                type="button"
                aria-pressed={revealed}
                onClick={() => setRevealed(r => !r)}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950"
              >
                <EyeIcon closed={!isTextVisible} size={11} strokeWidth={2} />
                <span>{isTextVisible ? "Hide" : "Reveal"}</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {isTextVisible ? (
          <p className="text-[13.5px] leading-relaxed font-normal break-words whitespace-pre-wrap text-zinc-950 select-text">
            {message.hidden ? (
              <CipherRevealText text={message.text} durationMs={320} />
            ) : (
              message.text
            )}
          </p>
        ) : (
          <button
            type="button"
            onPointerDown={() => setHolding(true)}
            onPointerUp={() => setHolding(false)}
            onPointerLeave={() => setHolding(false)}
            onPointerCancel={() => setHolding(false)}
            onClick={() => setRevealed(r => !r)}
            className="flex w-full cursor-pointer items-center gap-1.5 rounded bg-zinc-200/70 px-2.5 py-1.5 text-left select-none"
          >
            <span className="cm-redacted-bar h-2 w-20 rounded-[2px] bg-zinc-400/50" />
            <span className="cm-redacted-bar h-2 w-12 rounded-[2px] bg-zinc-400/35" />
            <span className="ml-auto font-mono text-[8.5px] font-medium tracking-tight text-zinc-600 uppercase">
              HOLD OR TAP
            </span>
          </button>
        )}

        <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-zinc-400">
          <span className="font-mono tracking-tight tabular-nums">
            {formatClockTime(message.sentAt)}
          </span>
          {message.isSelf && message.acked ? (
            <HugeiconsIcon
              icon={CheckmarkCircle02Icon}
              size={11}
              strokeWidth={2}
              className="text-emerald-600"
            />
          ) : null}
        </div>
      </article>
    </div>
  );
}
