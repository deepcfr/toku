import { Button } from "@/components/ui/button";
import { KeyIdenticon } from "@/components/ui/key-identicon";
import { SchematicWell } from "@/components/ui/schematic-well";
import {
  removeDmPeerHistory,
  removeSavedRoomHistory,
  reopenOrStartDmWithPeer,
  type DashboardHistory,
  type SavedDmPeer,
  type SavedRoomEntry,
} from "@/lib/dashboard";
import type { DashboardPresenceSnapshot } from "@/lib/presence";
import {
  createDirectDmSession,
  parseJoinInput,
  resolvePairingCodeToPath,
} from "@/lib/sessions";
import {
  acknowledgeDirectInvite,
  type DecryptedDirectInvite,
} from "@/lib/share";
import {
  ArrowRight02Icon,
  Clock01Icon,
  Link01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import type { IdentityKeypair } from "@toku/crypto";

interface ChatsRoomsTabProps {
  identity: IdentityKeypair;
  selfPubKeyHash: string;
  history: DashboardHistory;
  presence: DashboardPresenceSnapshot;
  invites: DecryptedDirectInvite[];
  onRefresh: () => Promise<void>;
}

function formatRemaining(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined) return "Persistent";
  if (seconds < 60) return `${seconds}s left`;
  if (seconds < 3600) return `${Math.ceil(seconds / 60)}m left`;
  if (seconds < 86400) return `${Math.ceil(seconds / 3600)}h left`;
  return `${Math.ceil(seconds / 86400)}d left`;
}

export function ChatsRoomsTab({
  identity,
  selfPubKeyHash,
  history,
  presence,
  invites,
  onRefresh,
}: ChatsRoomsTabProps) {
  const navigate = useNavigate();
  const [joinInput, setJoinInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    const parsed = parseJoinInput(joinInput);

    if (parsed.kind === "invalid") {
      setJoinError(
        "Paste a link, room/DM token (rm_ / dm_), 6-char pairing code, or @handle."
      );
      return;
    }

    setJoining(true);
    try {
      if (parsed.kind === "pairing") {
        const res = await resolvePairingCodeToPath(parsed.code);
        navigate(res.path);
        return;
      }

      if (parsed.kind === "handle") {
        const dm = await createDirectDmSession({
          identity,
          selfPubKeyHash,
          peerHandleOrHash: parsed.handle,
        });
        await onRefresh();
        navigate(`/dm/${dm.roomToken}#${encodeURIComponent(dm.secret)}`);
        return;
      }

      const hash = parsed.secret ? `#${encodeURIComponent(parsed.secret)}` : "";
      navigate(`${parsed.isDm ? "/dm" : "/room"}/${parsed.token}${hash}`);
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : "Could not open target"
      );
    } finally {
      setJoining(false);
    }
  };

  const handleAcceptInvite = async (invite: DecryptedDirectInvite) => {
    setBusyKey(invite.inviteId);
    try {
      await acknowledgeDirectInvite(identity, invite.inviteId);
      await onRefresh();
      const hash = invite.secret ? `#${encodeURIComponent(invite.secret)}` : "";
      navigate(`${invite.isDm ? "/dm" : "/room"}/${invite.token}${hash}`);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDismissInvite = async (inviteId: string) => {
    setBusyKey(inviteId);
    try {
      await acknowledgeDirectInvite(identity, inviteId);
      await onRefresh();
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenPeer = async (peer: SavedDmPeer) => {
    setBusyKey(peer.peerHash);
    try {
      const result = await reopenOrStartDmWithPeer({
        identity,
        selfPubKeyHash,
        peer,
      });
      await onRefresh();
      navigate(
        `/dm/${result.roomToken}#${encodeURIComponent(result.roomSecret)}`
      );
    } finally {
      setBusyKey(null);
    }
  };

  const handleOpenRoom = (room: SavedRoomEntry) => {
    const hash = room.roomSecret
      ? `#${encodeURIComponent(room.roomSecret)}`
      : "";
    navigate(`/room/${room.roomToken}${hash}`);
  };

  return (
    <div className="space-y-5">
      <SchematicWell className="p-4">
        <form onSubmit={e => void handleJoinSubmit(e)} className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="dashboard-join-input"
              className="font-mono text-[11px] uppercase tracking-[0.1em] text-zinc-500"
            >
              Join by link, pairing code, or @handle
            </label>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-400">
              #fragment stays local
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              id="dashboard-join-input"
              type="text"
              value={joinInput}
              onChange={e => setJoinInput(e.target.value)}
              placeholder="Paste /dm/... link, XXX-XXX pairing code, rm_ token, or @snigdha"
              className="min-w-0 flex-1 border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
            />
            <Button
              type="submit"
              size="lg"
              disabled={joining || !joinInput.trim()}
              className="h-9.5 gap-1 px-4 [--raise-bg:var(--color-blue-600)]"
            >
              <span>{joining ? "Opening..." : "Open"}</span>
              <HugeiconsIcon
                icon={ArrowRight02Icon}
                size={14}
                strokeWidth={2}
              />
            </Button>
          </div>
          {joinError ? (
            <p className="text-xs text-red-600">{joinError}</p>
          ) : null}
        </form>
      </SchematicWell>

      {invites.length > 0 ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-blue-700">
              Sealed Direct Invites ({invites.length})
            </p>
          </div>
          <div className="divide-y divide-zinc-200 border border-blue-200 bg-blue-50/25">
            {invites.map(invite => (
              <div
                key={invite.inviteId}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex items-center gap-3">
                  <KeyIdenticon
                    pubKeyHash={invite.senderHash}
                    className="size-8"
                  />
                  <div>
                    <p className="text-sm font-medium text-zinc-950">
                      {invite.isDm ? "1:1 Direct Message" : "Timed Group Room"}
                    </p>
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-zinc-500">
                      From #{invite.senderHash.slice(0, 10)} ·{" "}
                      {invite.token.slice(0, 11)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={busyKey === invite.inviteId}
                    onClick={() => void handleAcceptInvite(invite)}
                    className="[--raise-bg:var(--color-blue-600)]"
                  >
                    Accept &amp; Open
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={busyKey === invite.inviteId}
                    onClick={() => void handleDismissInvite(invite.inviteId)}
                  >
                    Dismiss
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500">
            Recent 1:1 DMs ({history.peers.length})
          </p>

          {history.peers.length === 0 ? (
            <div className="border border-dashed border-zinc-200 bg-zinc-50/40 px-4 py-6 text-xs leading-relaxed text-zinc-500">
              No saved 1:1 peers yet. Start a DM from New session, paste a
              friend&apos;s @handle, or match in the Open Lobby.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 border border-zinc-200 bg-white">
              {history.peers.map(peer => {
                const isOnline = Boolean(presence.onlinePeers[peer.peerHash]);
                return (
                  <div
                    key={peer.peerHash}
                    className="flex items-center justify-between gap-2.5 px-3.5 py-2.5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <KeyIdenticon
                        pubKeyHash={peer.peerHash}
                        className="size-8"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`size-2 shrink-0 rounded-full ${
                              isOnline ? "bg-emerald-500" : "bg-zinc-300"
                            }`}
                          />
                          <span className="truncate text-sm font-medium text-zinc-950">
                            {peer.displayLabel}
                          </span>
                        </div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.06em] text-zinc-400">
                          #{peer.peerHash.slice(0, 8)} ·{" "}
                          {isOnline ? "Online" : "Offline"}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyKey === peer.peerHash}
                        onClick={() => void handleOpenPeer(peer)}
                      >
                        {busyKey === peer.peerHash ? "Opening..." : "Chat"}
                      </Button>
                      <button
                        type="button"
                        onClick={() => {
                          removeDmPeerHistory(selfPubKeyHash, peer.peerHash);
                          void onRefresh();
                        }}
                        className="cursor-pointer px-1.5 py-1 font-mono text-[10px] uppercase text-zinc-400 hover:text-red-600"
                        title="Remove from Dashboard history"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500">
            Saved Rooms ({history.rooms.length})
          </p>

          {history.rooms.length === 0 ? (
            <div className="border border-dashed border-zinc-200 bg-zinc-50/40 px-4 py-6 text-xs leading-relaxed text-zinc-500">
              No active group rooms saved on this device. Timed rooms live 60s
              to 7d with zero extension.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 border border-zinc-200 bg-white">
              {history.rooms.map(room => {
                const live = presence.rooms[room.roomToken];
                const isActive = live ? live.active : true;
                const remaining =
                  live?.remainingSeconds ??
                  (room.expiresAt
                    ? Math.max(0, Math.floor((room.expiresAt - nowMs) / 1000))
                    : null);

                return (
                  <div
                    key={room.roomToken}
                    className="flex items-center justify-between gap-2.5 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <HugeiconsIcon
                          icon={Link01Icon}
                          size={12}
                          strokeWidth={1.8}
                          className={
                            isActive ? "text-blue-600" : "text-zinc-400"
                          }
                        />
                        <span className="truncate text-sm font-medium text-zinc-950">
                          {room.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.06em] text-zinc-500">
                        <span className="inline-flex items-center gap-1">
                          <HugeiconsIcon
                            icon={Clock01Icon}
                            size={10}
                            strokeWidth={1.8}
                          />
                          {isActive ? formatRemaining(remaining) : "Expired"}
                        </span>
                        {live && live.onlineCount > 0 ? (
                          <span className="text-emerald-600">
                            {live.onlineCount} online
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenRoom(room)}
                      >
                        Enter
                      </Button>
                      <button
                        type="button"
                        onClick={() => {
                          removeSavedRoomHistory(
                            selfPubKeyHash,
                            room.roomToken
                          );
                          void onRefresh();
                        }}
                        className="cursor-pointer px-1.5 py-1 font-mono text-[10px] uppercase text-zinc-400 hover:text-red-600"
                        title="Remove from Dashboard history"
                      >
                        ×
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
