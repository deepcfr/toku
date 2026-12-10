import { DmDitherDissolveOverlay } from "@/components/sections/direct-messages/dm-iso";
import { KeyIdenticon } from "@/components/ui/key-identicon";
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

  return (
    <div
      className={cn(
        "flex w-full flex-col",
        message.isSelf ? "items-end" : "items-start"
      )}
    >
      {showSenderMeta ? (
        <div className="mb-1 flex items-center gap-1.5 px-0.5">
          <KeyIdenticon
            pubKeyHash={message.senderHash}
            className="size-3.5 rounded"
          />
          <span className="text-[11px] font-medium text-zinc-500">
            {senderLabel}
          </span>
        </div>
      ) : null}

      <article
        className={cn(
          "relative w-fit max-w-[78%] overflow-hidden rounded-lg border px-3 py-1.5 transition-all duration-200 sm:max-w-[64%]",
          isTimed
            ? urgentBurn
              ? "border-red-300 bg-red-50/70"
              : "border-red-200/90 bg-red-50/35"
            : message.isSelf
              ? "border-blue-200/90 bg-blue-50/55"
              : "border-zinc-200 bg-white",
          message.dissolving ? "scale-[0.98] opacity-0" : "opacity-100"
        )}
      >
        {message.dissolving ? <DmDitherDissolveOverlay /> : null}

        <div className="flex items-end gap-2.5">
          <p className="text-[13.5px] leading-snug font-normal break-words whitespace-pre-wrap text-zinc-950 select-text">
            {message.text}
          </p>

          <div className="flex shrink-0 items-center gap-1 pb-0.5 text-[10px] text-zinc-400 tabular-nums">
            {isTimed ? (
              <span
                className={cn(
                  "inline-flex items-center gap-1 font-medium",
                  urgentBurn ? "text-red-600" : "text-red-500"
                )}
              >
                <span>{left}s</span>
                <svg
                  viewBox="0 0 12 12"
                  className="size-3 -rotate-90"
                  aria-hidden="true"
                >
                  <circle
                    cx="6"
                    cy="6"
                    r="5"
                    fill="none"
                    stroke="rgb(220 38 38 / 0.2)"
                    strokeWidth="1.5"
                  />
                  <circle
                    cx="6"
                    cy="6"
                    r="5"
                    fill="none"
                    stroke="#dc2626"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    strokeDashoffset={dashOffset}
                  />
                </svg>
              </span>
            ) : (
              <span>{formatClockTime(message.sentAt)}</span>
            )}

            {message.isSelf && message.acked ? (
              <HugeiconsIcon
                icon={CheckmarkCircle02Icon}
                size={10}
                strokeWidth={2}
                className="text-emerald-600"
              />
            ) : null}
          </div>
        </div>
      </article>
    </div>
  );
}
