import { Button } from "@/components/ui/button";
import { CornerFrame } from "@/components/ui/corner-frame";
import { KeyIdenticon } from "@/components/ui/key-identicon";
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
}: DashboardIdentityHeaderProps) {
  const [confirmReroll, setConfirmReroll] = useState(false);
  const [rerolling, setRerolling] = useState(false);

  const handleConfirmReroll = async () => {
    setRerolling(true);
    try {
      await onRerollIdentity();
      setConfirmReroll(false);
    } finally {
      setRerolling(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <KeyIdenticon pubKeyHash={identity.pubKeyHash} className="size-11" />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-lg font-semibold tracking-tight text-zinc-950">
                Key #{identity.pubKeyHash.slice(0, 8)}
              </h1>
              {activeHandle ? (
                <Link to={`/ask/${activeHandle.handle}`}>
                  <CornerFrame size="xs" variant="solid">
                    <span className="font-mono text-[11px] uppercase tracking-[0.06em] text-blue-700">
                      @{activeHandle.handle}
                    </span>
                  </CornerFrame>
                </Link>
              ) : (
                <span className="border border-dashed border-zinc-300 px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-500">
                  No Handle Claimed
                </span>
              )}
            </div>
            <p className="mt-1 font-mono text-[11px] uppercase tracking-[0.08em] text-zinc-500">
              Browser-Only Ed25519 + X25519 · Zero Accounts
            </p>
          </div>
        </div>

        <Button
          type="button"
          size="lg"
          data-sound="open"
          onClick={onOpenLauncher}
          className="h-9 gap-1 px-4 [--raise-bg:var(--color-blue-600)]"
        >
          <span className="tracking-tighter">New session</span>
          <HugeiconsIcon icon={ArrowRight02Icon} size={14} strokeWidth={2} />
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onToggleGhost}
          data-sound="select"
          aria-pressed={ghost}
          className={`inline-flex cursor-pointer items-center gap-2 border px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 ${
            ghost
              ? "border-zinc-950 bg-zinc-950 text-white"
              : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950"
          }`}
        >
          <span
            className={`size-2 rounded-full ${
              ghost
                ? "border border-dashed border-zinc-400 bg-transparent"
                : "bg-emerald-500"
            }`}
          />
          <span>{ghost ? "Ghost Mode ON" : "Online (Visible)"}</span>
        </button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={
            pushBusy || (!pushCaps.supported && !pushCaps.needsIosHomeScreen)
          }
          onClick={onEnablePush}
          className="h-8 gap-1.5"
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
                ? "Push Alerts Ready"
                : pushCaps.needsIosHomeScreen
                  ? "iOS Push Guide"
                  : "Enable Web Push"}
          </span>
        </Button>

        {confirmReroll ? (
          <div className="inline-flex items-center gap-1.5 border border-red-200 bg-red-50/70 px-2.5 py-1">
            <span className="text-[11px] font-medium text-red-700">
              Replace keypair?
            </span>
            <button
              type="button"
              disabled={rerolling}
              onClick={() => void handleConfirmReroll()}
              className="cursor-pointer bg-red-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-red-700"
            >
              {rerolling ? "Rotating..." : "Confirm"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmReroll(false)}
              className="cursor-pointer px-1.5 py-0.5 text-[11px] text-zinc-600 hover:text-zinc-950"
            >
              Cancel
            </button>
          </div>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setConfirmReroll(true)}
            className="h-8 gap-1.5"
          >
            <HugeiconsIcon icon={RefreshIcon} size={13} strokeWidth={1.8} />
            <span>Reroll key</span>
          </Button>
        )}

        <span className="ml-auto hidden items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-400 sm:inline-flex">
          <HugeiconsIcon icon={Key01Icon} size={12} strokeWidth={1.8} />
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
