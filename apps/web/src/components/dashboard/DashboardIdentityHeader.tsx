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
import { CornerFrame } from "@/components/ui/corner-frame";
import { EyeIcon } from "@/components/ui/morphing-icons";
import { StatusDot } from "@/components/ui/status-dot";
import type { BrowserIdentityState } from "@/lib/identity";
import type { PublicHandleProfile } from "@/lib/inbox";
import type { PushCapabilityState } from "@/lib/push";
import {
  ArrowRight02Icon,
  Key01Icon,
  RefreshIcon,
  Shield01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";
import { Link } from "react-router-dom";

interface DashboardIdentityHeaderProps {
  identity: BrowserIdentityState;
  activeHandle: PublicHandleProfile | null;
  ghost: boolean;
  onToggleGhost: () => void;
  pushCaps: PushCapabilityState;
  pushArmed: boolean;
  pushBusy: boolean;
  pushStatusMessage: string | null;
  onEnablePush: () => void;
  onRerollIdentity: () => Promise<void>;
  onOpenLauncher: () => void;
  onClaimHandleClick: () => void;
}

export function DashboardIdentityHeader({
  identity,
  activeHandle,
  ghost,
  onToggleGhost,
  pushCaps,
  pushArmed,
  pushBusy,
  pushStatusMessage,
  onEnablePush,
  onRerollIdentity,
  onOpenLauncher,
  onClaimHandleClick,
}: DashboardIdentityHeaderProps) {
  const [rerollOpen, setRerollOpen] = useState(false);
  const [rerolling, setRerolling] = useState(false);

  const handleConfirmReroll = async () => {
    setRerolling(true);
    try {
      await onRerollIdentity();
      setRerollOpen(false);
    } finally {
      setRerolling(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/"
            className="font-departure text-base tracking-tight text-zinc-950 transition-opacity hover:opacity-70"
          >
            toku.
          </Link>
          <span className="text-zinc-300" aria-hidden="true">
            /
          </span>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-950">
            {activeHandle
              ? `@${activeHandle.handle}`
              : `Key #${identity.pubKeyHash.slice(0, 8)}`}
          </h1>
          {activeHandle ? (
            <Link to={`/ask/${activeHandle.handle}`}>
              <CornerFrame size="xs" variant="solid">
                <span className="font-departure text-[10.5px] tracking-tight text-blue-700 uppercase">
                  /ask/{activeHandle.handle}
                </span>
              </CornerFrame>
            </Link>
          ) : (
            <button
              type="button"
              onClick={onClaimHandleClick}
              className="cursor-pointer rounded-md border border-dashed border-zinc-300 bg-zinc-50/70 px-2 py-0.5 font-departure text-[10px] tracking-tight text-zinc-600 uppercase transition-colors hover:border-blue-400 hover:text-blue-700"
            >
              + Claim @handle
            </button>
          )}
          {ghost ? (
            <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2 py-0.5 font-departure text-[10px] tracking-tight text-zinc-100 uppercase">
              <EyeIcon closed size={11} strokeWidth={2} />
              <span>Hidden</span>
            </span>
          ) : null}
        </div>

        <Button
          type="button"
          size="lg"
          data-sound="open"
          onClick={onOpenLauncher}
          className="h-9 gap-1.5 px-4 [--raise-bg:var(--color-blue-600)]"
        >
          <span className="tracking-tighter">New session</span>
          <HugeiconsIcon icon={ArrowRight02Icon} size={14} strokeWidth={2} />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant={ghost ? "default" : "outline"}
          size="sm"
          onClick={onToggleGhost}
          data-sound="select"
          aria-pressed={ghost}
          className={`h-8 gap-2 px-3 ${
            ghost ? "[--raise-bg:var(--color-zinc-900)]" : "text-zinc-800"
          }`}
        >
          {ghost ? (
            <EyeIcon
              closed
              size={14}
              strokeWidth={2}
              className="text-zinc-200"
            />
          ) : (
            <StatusDot active pulse />
          )}
          <span>{ghost ? "Ghost Mode" : "Online"}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={
            pushBusy || (!pushCaps.supported && !pushCaps.needsIosHomeScreen)
          }
          onClick={onEnablePush}
          className="h-8 gap-1.5 px-3"
        >
          <HugeiconsIcon
            icon={Shield01Icon}
            size={13}
            strokeWidth={1.8}
            className={pushArmed ? "text-emerald-600" : "text-blue-600"}
          />
          <span>
            {pushBusy
              ? "Enabling..."
              : pushArmed
                ? "Push Ready"
                : pushCaps.needsIosHomeScreen
                  ? "iOS Push Guide"
                  : "Enable Push"}
          </span>
        </Button>

        <AlertDialog open={rerollOpen} onOpenChange={setRerollOpen}>
          <AlertDialogTrigger
            render={
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 px-3"
              />
            }
          >
            <HugeiconsIcon icon={RefreshIcon} size={13} strokeWidth={1.8} />
            <span>Reroll key</span>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Generate a new local keypair?</AlertDialogTitle>
              <AlertDialogDescription>
                This replaces your browser-only Ed25519 + X25519 keys and clears
                saved chats, rooms, and handle sessions from this device.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={rerolling}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={rerolling}
                onClick={() => void handleConfirmReroll()}
              >
                {rerolling ? "Rotating..." : "Generate new key"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <span className="ml-auto hidden items-center gap-1.5 font-mono text-[10px] font-medium tracking-tighter text-zinc-400 uppercase sm:inline-flex">
          <HugeiconsIcon icon={Key01Icon} size={11} strokeWidth={1.8} />
          {identity.pubKeyHash.slice(0, 16)}
        </span>
      </div>

      {pushStatusMessage ? (
        <p className="border-l-2 border-blue-600/45 pl-3 text-xs leading-relaxed text-zinc-600">
          {pushStatusMessage}
        </p>
      ) : null}
    </div>
  );
}
