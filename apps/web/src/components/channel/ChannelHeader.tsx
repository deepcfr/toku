import GridCrosses from "@/components/layout/GridCrosses";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { KeyIdenticon } from "@/components/ui/key-identicon";
import {
  PastelBoltIcon,
  PastelClockIcon,
  PastelLockIcon,
  PastelShieldIcon,
  StatusShape,
  type StatusShapeVariant,
} from "@/components/ui/pastel-icons";
import { VisibilitySwitch } from "@/components/ui/segmented-toggle";
import type { ChannelSocketStatus } from "@/lib/channel-ws";
import { cn } from "@/lib/utils";
import {
  ArrowLeft02Icon,
  ArrowRight02Icon,
  Delete02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

interface ChannelHeaderProps {
  isDm: boolean;
  isStrangerMatch: boolean;
  title: string;
  peerHash?: string;
  socketStatus: ChannelSocketStatus;
  onlineCount: number;
  maxParticipants: number;
  expiresAt: number | null;
  ghost: boolean;
  safetyOpen: boolean;
  purging: boolean;
  skipping: boolean;
  canPurge: boolean;
  onToggleGhost: () => void;
  onToggleSafety: () => void;
  onSkipStranger?: () => void;
  onConfirmPurge: () => Promise<void>;
  onLeaveRoom?: () => void;
}

function formatCountdown(
  expiresAt: number | null,
  nowMs: number
): string | null {
  if (expiresAt === null) return null;
  const remainingSec = Math.max(0, Math.floor((expiresAt - nowMs) / 1000));
  if (remainingSec < 60) return `${remainingSec}s left`;
  if (remainingSec < 3600) {
    const mins = Math.floor(remainingSec / 60);
    const secs = remainingSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  if (remainingSec < 86_400) {
    const hrs = Math.floor(remainingSec / 3600);
    const mins = Math.floor((remainingSec % 3600) / 60);
    return `${hrs}h ${mins}m left`;
  }
  return `${Math.ceil(remainingSec / 86_400)}d left`;
}

function resolveSocketShape(
  status: ChannelSocketStatus,
  ghost: boolean
): { variant: StatusShapeVariant; pulse: boolean; label: string } {
  if (status === "purged") {
    return { variant: "blocked", pulse: false, label: "Ended" };
  }
  if (status === "closed") {
    return { variant: "offline", pulse: false, label: "Offline" };
  }
  if (status === "connecting" || status === "reconnecting") {
    return {
      variant: "relay",
      pulse: true,
      label: status === "reconnecting" ? "Reconnecting" : "Connecting",
    };
  }
  if (ghost) {
    return { variant: "ghost", pulse: false, label: "Ghost" };
  }
  return { variant: "online", pulse: true, label: "Live" };
}

export function ChannelHeader({
  isDm,
  isStrangerMatch,
  title,
  peerHash,
  socketStatus,
  onlineCount,
  maxParticipants,
  expiresAt,
  ghost,
  safetyOpen,
  purging,
  skipping,
  canPurge,
  onToggleGhost,
  onToggleSafety,
  onSkipStranger,
  onConfirmPurge,
  onLeaveRoom,
}: ChannelHeaderProps) {
  const [purgeDialogOpen, setPurgeDialogOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (expiresAt === null) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(id);
  }, [expiresAt]);

  const shape = resolveSocketShape(socketStatus, ghost);
  const countdown = formatCountdown(expiresAt, nowMs);
  const urgentTtl =
    expiresAt !== null && Math.max(0, expiresAt - nowMs) <= 60_000;

  return (
    <header className="relative border-b-[0.5px] border-zinc-300/50 bg-white px-4 py-3 md:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Link
            to={isStrangerMatch ? "/lobby" : "/dashboard"}
            onClick={onLeaveRoom}
            aria-label={isStrangerMatch ? "Back to Lobby" : "Back to Dashboard"}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 gap-1 px-2.5 text-xs"
            >
              <HugeiconsIcon
                icon={ArrowLeft02Icon}
                size={13}
                strokeWidth={1.8}
              />
              <span className="hidden sm:inline">
                {isStrangerMatch ? "Lobby" : "Back"}
              </span>
            </Button>
          </Link>

          <div className="flex min-w-0 items-center gap-2.5">
            {isDm && peerHash ? (
              <KeyIdenticon pubKeyHash={peerHash} className="size-8" />
            ) : (
              <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md border border-zinc-200 bg-zinc-50">
                {isStrangerMatch ? (
                  <PastelBoltIcon size={15} />
                ) : isDm ? (
                  <PastelLockIcon size={15} />
                ) : (
                  <PastelClockIcon size={15} />
                )}
              </span>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-sm font-semibold tracking-tight text-zinc-950">
                  {title}
                </h1>
                <span className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-departure text-[9px] tracking-tight text-zinc-700 uppercase">
                  <StatusShape
                    variant={shape.variant}
                    pulse={shape.pulse}
                    size={7}
                  />
                  <span>{shape.label}</span>
                </span>
              </div>

              <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-zinc-500 tabular-nums">
                <span>
                  {isDm
                    ? `${Math.min(2, onlineCount)}/2 active`
                    : `${onlineCount}/${maxParticipants} active`}
                </span>
                {countdown ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={cn(urgentTtl && "font-semibold text-red-600")}
                    >
                      {countdown}
                    </span>
                  </>
                ) : null}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <VisibilitySwitch
            ghost={ghost}
            compact
            onChange={nextGhost => {
              if (nextGhost !== ghost) onToggleGhost();
            }}
          />

          <Button
            type="button"
            variant={safetyOpen ? "default" : "outline"}
            size="sm"
            onClick={onToggleSafety}
            aria-pressed={safetyOpen}
            className={cn(
              "h-8 gap-1.5 px-2.5 text-xs",
              safetyOpen && "[--raise-bg:var(--color-zinc-900)]"
            )}
          >
            <PastelShieldIcon size={13} />
            <span className="hidden sm:inline">Safety</span>
          </Button>

          {isStrangerMatch && onSkipStranger ? (
            <Button
              type="button"
              size="sm"
              disabled={skipping}
              data-sound="open"
              onClick={onSkipStranger}
              className="h-8 gap-1.5 px-3 text-xs [--raise-bg:var(--color-blue-600)]"
            >
              <span>{skipping ? "Skipping..." : "Next"}</span>
              <HugeiconsIcon
                icon={ArrowRight02Icon}
                size={13}
                strokeWidth={2}
              />
            </Button>
          ) : null}

          {canPurge ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={purging}
              onClick={() => setPurgeDialogOpen(true)}
              className="h-8 gap-1.5 px-2.5 text-xs"
            >
              <HugeiconsIcon icon={Delete02Icon} size={13} strokeWidth={1.9} />
              <span>Purge</span>
            </Button>
          ) : null}
        </div>
      </div>

      <AlertDialog open={purgeDialogOpen} onOpenChange={setPurgeDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Purge this {isDm ? "1:1 DM" : "room"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This immediately deletes all relay keys and encrypted history from
              all connected devices. It cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={purging}
              onClick={() => {
                setPurgeDialogOpen(false);
                void onConfirmPurge();
              }}
            >
              {purging ? "Purging..." : "Purge for everyone"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <GridCrosses />
    </header>
  );
}
