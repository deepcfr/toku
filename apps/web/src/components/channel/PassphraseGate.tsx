import GridCrosses from "@/components/layout/GridCrosses";
import { Button } from "@/components/ui/button";
import { CornerFrame } from "@/components/ui/corner-frame";
import { PastelLockIcon, StatusShape } from "@/components/ui/pastel-icons";
import type { RoomMetadataSummary } from "@/lib/channel-actions";
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";

interface PassphraseGateProps {
  token: string;
  room: RoomMetadataSummary;
  initialError?: string | null;
  unlocking: boolean;
  onUnlock: (secret: string) => Promise<void>;
}

export function PassphraseGate({
  token,
  room,
  initialError,
  unlocking,
  onUnlock,
}: PassphraseGateProps) {
  const [secretInput, setSecretInput] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = secretInput.trim();
    if (!cleaned) {
      setLocalError("Enter the room passphrase or invite secret.");
      return;
    }
    setLocalError(null);
    await onUnlock(cleaned);
  };

  const errorText = localError ?? initialError;

  return (
    <div className="divide-y-[0.5px] divide-zinc-300/50">
      <section className="relative flex items-center justify-between px-6 py-4 md:px-8">
        <Link to="/dashboard">
          <Button variant="outline" size="sm" className="gap-1.5">
            <HugeiconsIcon icon={ArrowLeft02Icon} size={13} strokeWidth={1.8} />
            <span>Dashboard</span>
          </Button>
        </Link>
        <span className="font-mono text-xs font-medium tracking-tight text-zinc-500">
          {token}
        </span>
        <GridCrosses />
      </section>

      <section className="px-6 py-12 md:px-8">
        <div className="mx-auto max-w-md rounded-lg border border-zinc-200 bg-white p-6">
          <div className="flex items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 font-departure text-[10.5px] tracking-tight text-blue-700 uppercase">
              <StatusShape
                variant={room.isDm ? "online" : "timed"}
                pulse={false}
                size={9}
              />
              <span>
                {room.isDm ? "1:1 Direct Message" : "Ephemeral Group Room"}
              </span>
            </p>
            <PastelLockIcon size={16} />
          </div>

          <h1 className="mt-3 text-lg font-semibold tracking-tight text-zinc-950">
            Unlock <CornerFrame size="xs">channel</CornerFrame> key
          </h1>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">
            This link omits the client secret. Enter the passphrase or invite
            secret to verify locally and join the{" "}
            {room.isDm ? "1:1 DM" : "room"}.
          </p>

          <form onSubmit={e => void handleSubmit(e)} className="mt-5 space-y-3">
            <input
              type="password"
              autoFocus
              value={secretInput}
              onChange={e => setSecretInput(e.target.value)}
              placeholder="Passphrase or invite secret"
              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
            />

            {errorText ? (
              <p className="text-xs font-medium text-red-600">{errorText}</p>
            ) : null}

            <Button
              type="submit"
              disabled={unlocking}
              className="w-full [--raise-bg:var(--color-blue-600)]"
            >
              {unlocking ? "Verifying key..." : "Unlock and enter"}
            </Button>
          </form>
        </div>
      </section>
    </div>
  );
}
