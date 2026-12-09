import GridCrosses from "@/components/layout/GridCrosses";
import { Button } from "@/components/ui/button";
import { CopyIcon } from "@/components/ui/morphing-icons";
import { PastelLockIcon, StatusShape } from "@/components/ui/pastel-icons";
import { shareInviteLink } from "@/lib/share";
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";

interface RoomStatusSummary {
  token: string;
  isDm: boolean;
  memberCount: number;
  maxParticipants: number;
  remainingSeconds: number | null;
}

export default function ChannelStagingPage({ isDm }: { isDm: boolean }) {
  const { token = "" } = useParams();
  const location = useLocation();
  const [room, setRoom] = useState<RoomStatusSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const shareUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}${location.pathname}${location.hash}`
      : `${location.pathname}${location.hash}`;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!token) return;
      try {
        const res = await fetch(`/v1/api/rooms/${encodeURIComponent(token)}`);
        if (!res.ok) {
          throw new Error("Room not found or expired");
        }
        const json = (await res.json()) as { data?: RoomStatusSummary };
        if (!cancelled && json.data) {
          setRoom(json.data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load room");
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="divide-y-[0.5px] divide-zinc-300/50">
      <section className="relative px-6 py-8 md:px-10">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link to="/dashboard">
              <Button variant="outline" size="sm" className="gap-1.5">
                <HugeiconsIcon
                  icon={ArrowLeft02Icon}
                  size={13}
                  strokeWidth={1.8}
                />
                <span>Dashboard</span>
              </Button>
            </Link>
            <div className="flex items-center gap-2">
              <PastelLockIcon size={15} />
              <span className="font-mono text-xs font-medium tracking-tight text-zinc-950">
                {token}
              </span>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void shareInviteLink({
                title: isDm ? "Join 1:1 DM on toku" : "Join room on toku",
                url: shareUrl,
              }).then(outcome => {
                if (outcome !== "unsupported") {
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 1600);
                }
              });
            }}
            className="gap-1.5"
          >
            <CopyIcon size={13} />
            <span>{copied ? "Copied link" : "Copy invite link"}</span>
          </Button>
        </div>
        <GridCrosses />
      </section>

      <section className="px-6 py-12 md:px-10">
        {error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : !room ? (
          <div className="h-32 animate-pulse rounded-lg border border-zinc-200 bg-zinc-50/50" />
        ) : (
          <div className="space-y-4 rounded-lg border border-zinc-200 bg-white p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="inline-flex items-center gap-1.5 font-departure text-[10.5px] tracking-tight text-blue-700 uppercase">
                <StatusShape
                  variant={room.isDm ? "online" : "timed"}
                  pulse={room.isDm}
                  size={9}
                />
                <span>
                  {room.isDm ? "1:1 Direct Message" : "Timed Group Room"}
                </span>
              </p>
              <span className="font-mono text-xs font-medium tracking-tight text-zinc-500 tabular-nums">
                {room.memberCount}/{room.maxParticipants} members
                {room.remainingSeconds === null
                  ? " · Persistent"
                  : ` · ${Math.max(1, Math.ceil(room.remainingSeconds / 60))}m left`}
              </span>
            </div>
            <p className="text-sm font-medium text-zinc-950">
              Channel verified and active on the relay.
            </p>
            <p className="font-mono text-[11px] font-medium tracking-tighter break-all text-zinc-500">
              {shareUrl}
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
