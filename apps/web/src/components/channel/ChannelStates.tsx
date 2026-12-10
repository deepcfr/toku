import { Button } from "@/components/ui/button";
import { CornerFrame } from "@/components/ui/corner-frame";
import {
  PastelBoltIcon,
  PastelShieldIcon,
  PastelWarningTriangleIcon,
  StatusShape,
} from "@/components/ui/pastel-icons";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router-dom";

export function BlackoutVeil() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-40 flex items-center justify-center bg-white/95 backdrop-blur-md"
    >
      <div className="max-w-sm rounded-lg border border-zinc-200 bg-white p-6 text-center shadow-sm">
        <div className="mx-auto flex size-10 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50">
          <PastelShieldIcon size={18} />
        </div>
        <p className="mt-3 font-departure text-[10.5px] tracking-tight text-zinc-600 uppercase">
          Window Blackout Guard
        </p>
        <p className="mt-1.5 text-sm font-medium text-zinc-950">
          Messages hidden while this tab or window is out of focus.
        </p>
        <p className="mt-1 text-xs text-zinc-500">
          Return focus to resume reading transparently.
        </p>
      </div>
    </div>
  );
}

export function StrangerMatchOverlay({
  topic,
  onCancel,
}: {
  topic?: string;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-dashed border-zinc-300 bg-zinc-50/40 p-6 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-md border border-zinc-200 bg-white">
          <PastelBoltIcon size={18} />
        </div>

        <p className="mt-3 inline-flex items-center gap-2 font-departure text-[10.5px] tracking-tight text-blue-700 uppercase">
          <StatusShape variant="relay" pulse size={9} />
          <span>Finding next random 1:1 stranger</span>
        </p>

        <h2 className="mt-2 text-base font-semibold tracking-tight text-zinc-950">
          Pairing over <CornerFrame size="xs">0xaa</CornerFrame> relay
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-zinc-500">
          As soon as another anonymous peer joins the queue, fresh X25519 keys
          negotiate automatically.
        </p>

        {topic ? (
          <p className="mt-3 inline-block rounded border border-zinc-200 bg-white px-2.5 py-0.5 font-mono text-[11px] font-medium tracking-tight text-zinc-700">
            Topic: {topic}
          </p>
        ) : null}

        <div className="mt-5 flex justify-center">
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>
            Cancel and return to Lobby
          </Button>
        </div>
      </div>
    </div>
  );
}

export function ChannelEndedPanel({
  isDm,
  isStrangerMatch,
  reason,
  onFindNextStranger,
}: {
  isDm: boolean;
  isStrangerMatch: boolean;
  reason?: string;
  onFindNextStranger?: () => void;
}) {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <div className="w-full max-w-md rounded-lg border border-zinc-200 bg-white p-6 text-center">
        <div className="mx-auto flex size-10 items-center justify-center rounded-md border border-red-200 bg-red-50/70">
          <PastelWarningTriangleIcon size={18} />
        </div>

        <p className="mt-3 font-departure text-[10.5px] tracking-tight text-red-600 uppercase">
          {isStrangerMatch
            ? "Stranger skipped or left"
            : isDm
              ? "1:1 DM purged"
              : "Room expired or purged"}
        </p>
        <p className="mt-1.5 text-sm font-medium text-zinc-950">
          {reason ||
            "All relay keys and encrypted frames for this session are cleared."}
        </p>

        <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
          {isStrangerMatch && onFindNextStranger ? (
            <Button
              type="button"
              size="sm"
              data-sound="open"
              onClick={onFindNextStranger}
              className="gap-1.5 [--raise-bg:var(--color-blue-600)]"
            >
              <span>Match next stranger</span>
              <HugeiconsIcon
                icon={ArrowRight02Icon}
                size={13}
                strokeWidth={2}
              />
            </Button>
          ) : null}

          <Link to={isStrangerMatch ? "/lobby" : "/dashboard"}>
            <Button type="button" variant="outline" size="sm">
              {isStrangerMatch ? "Back to Open Lobby" : "Return to Dashboard"}
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
