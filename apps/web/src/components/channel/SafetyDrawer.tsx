import { Button } from "@/components/ui/button";
import { KeyIdenticon } from "@/components/ui/key-identicon";
import { PastelKeyIcon, StatusShape } from "@/components/ui/pastel-icons";
import { cn } from "@/lib/utils";
import type { ChannelMemberSummary } from "./types";

interface SafetyDrawerProps {
  token: string;
  isDm: boolean;
  isStrangerMatch: boolean;
  safetyCode: string | null;
  suiteLabel: string;
  members: ChannelMemberSummary[];
  peerSaved: boolean;
  onSaveStrangerContact?: () => void;
  onClose: () => void;
}

export function SafetyDrawer({
  token,
  isDm,
  isStrangerMatch,
  safetyCode,
  suiteLabel,
  members,
  peerSaved,
  onSaveStrangerContact,
  onClose,
}: SafetyDrawerProps) {
  return (
    <div className="border-b-[0.5px] border-zinc-300/50 bg-zinc-50/55 px-4 py-4 md:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <PastelKeyIcon size={15} />
          <span className="font-departure text-[10.5px] tracking-tight text-zinc-800 uppercase">
            Key Verification
          </span>
          <span className="rounded border border-zinc-200 bg-white px-2 py-0.5 font-departure text-[9.5px] tracking-tight text-zinc-600 uppercase">
            {suiteLabel}
          </span>
          <span className="font-departure text-[9.5px] tracking-tight text-zinc-400 uppercase">
            {token}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {isDm && isStrangerMatch && onSaveStrangerContact && !peerSaved ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={onSaveStrangerContact}
              className="h-7 px-2.5 text-[11px]"
            >
              Keep peer on Dashboard
            </Button>
          ) : null}
          {isDm && isStrangerMatch && peerSaved ? (
            <span className="font-departure text-[10px] tracking-tight text-emerald-700 uppercase">
              Saved to Chats
            </span>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={onClose}
            className="h-7 px-2 font-departure text-[10px] tracking-tight text-zinc-500 uppercase"
          >
            Close
          </Button>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {members.map(member => (
            <div
              key={member.pubKeyHash}
              className={cn(
                "flex items-center justify-between gap-2.5 rounded-md border px-3 py-2",
                member.isSelf
                  ? "border-zinc-300 bg-white"
                  : "border-zinc-200 bg-white/90"
              )}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <KeyIdenticon
                  pubKeyHash={member.pubKeyHash}
                  className="size-7"
                />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-zinc-950">
                    {member.label}
                  </p>
                  <p className="truncate font-departure text-[9.5px] tracking-tight text-zinc-500 uppercase">
                    {member.pubKeyHash.slice(0, 10)}...
                    {member.pubKeyHash.slice(-6)}
                  </p>
                </div>
              </div>
              <StatusShape
                variant={member.online ? "online" : "offline"}
                pulse={false}
                size={8}
              />
            </div>
          ))}
        </div>

        <div className="flex flex-col justify-center rounded-md border border-zinc-200 bg-white px-4 py-2.5 lg:min-w-[230px]">
          <span className="font-departure text-[9.5px] tracking-tight text-zinc-500 uppercase">
            Shared Safety Code
          </span>
          <p className="mt-1 font-departure text-xs font-medium tracking-tight text-zinc-950 uppercase">
            {safetyCode ?? "Awaiting peer key"}
          </p>
          <p className="mt-0.5 text-[11px] text-zinc-500">
            Compare sigils &amp; code to verify zero interception.
          </p>
        </div>
      </div>
    </div>
  );
}
