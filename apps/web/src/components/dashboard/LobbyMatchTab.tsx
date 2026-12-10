import { Button } from "@/components/ui/button";
import { KeyIdenticon } from "@/components/ui/key-identicon";
import {
  PastelBoltIcon,
  PastelMegaphoneIcon,
  StatusShape,
} from "@/components/ui/pastel-icons";
import { SegmentedSwitch } from "@/components/ui/segmented-toggle";
import { StatusDot } from "@/components/ui/status-dot";
import { upsertDmPeerHistory } from "@/lib/dashboard";
import {
  cancelQuickDmMatch,
  fetchOpenLobby,
  pollQuickDmMatch,
  setDiscoverableInLobby,
  startQuickDmMatch,
  type LobbyPeerItem,
  type LobbyRoomItem,
  type OpenLobbySnapshot,
} from "@/lib/lobby";
import { createDirectDmSession, recordPublicRoomEntry } from "@/lib/sessions";
import {
  ArrowRight02Icon,
  Radar01Icon,
  RefreshIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { IdentityKeypair } from "@toku/crypto";

interface LobbyMatchTabProps {
  identity: IdentityKeypair;
  selfPubKeyHash: string;
  ghost: boolean;
  onRefreshDashboard: () => Promise<void>;
}

export function LobbyMatchTab({
  identity,
  selfPubKeyHash,
  ghost,
  onRefreshDashboard,
}: LobbyMatchTabProps) {
  const navigate = useNavigate();
  const [snapshot, setSnapshot] = useState<OpenLobbySnapshot>({
    peers: [],
    rooms: [],
  });
  const [loading, setLoading] = useState(true);
  const [discoverable, setDiscoverable] = useState(false);
  const [displayLabel, setDisplayLabel] = useState("Anonymous");
  const [topic, setTopic] = useState("");
  const [matchState, setMatchState] = useState<"idle" | "waiting" | "matched">(
    "idle"
  );
  const [matchStartedAt, setMatchStartedAt] = useState<number>(0);
  const [busyPeerHash, setBusyPeerHash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const applyLobbySnapshot = useCallback(
    (next: OpenLobbySnapshot) => {
      const selfCard = next.peers.find(p => p.pubKeyHash === selfPubKeyHash);
      const others = next.peers.filter(p => p.pubKeyHash !== selfPubKeyHash);
      setDiscoverable(Boolean(selfCard));
      setSnapshot({
        peers: selfCard ? [selfCard, ...others] : others,
        rooms: next.rooms,
      });
    },
    [selfPubKeyHash]
  );

  const loadLobby = useCallback(async () => {
    try {
      const next = await fetchOpenLobby(30);
      setError(null);
      applyLobbySnapshot(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load lobby");
    } finally {
      setLoading(false);
    }
  }, [applyLobbySnapshot]);

  useEffect(() => {
    let active = true;
    const tick = async () => {
      try {
        const next = await fetchOpenLobby(30);
        if (!active) return;
        setError(null);
        applyLobbySnapshot(next);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : "Failed to load lobby");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void tick();
    const id = window.setInterval(() => {
      void tick();
    }, 10_000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [applyLobbySnapshot]);

  useEffect(() => {
    if (!discoverable || ghost) return;
    const id = window.setInterval(() => {
      void setDiscoverableInLobby({
        identity,
        discoverable: true,
        ghost: false,
        displayLabel: displayLabel.trim() || "Anonymous",
        topic: topic.trim(),
      })
        .then(() => loadLobby())
        .catch(() => undefined);
    }, 15_000);

    return () => {
      window.clearInterval(id);
    };
  }, [discoverable, ghost, identity, displayLabel, topic, loadLobby]);

  useEffect(() => {
    if (matchState !== "waiting") return;
    let cancelled = false;

    const pollMatch = async () => {
      try {
        const res = await pollQuickDmMatch({
          identity,
          ghost,
          displayLabel: displayLabel.trim() || "Anonymous",
          topic: topic.trim(),
          sinceMs: matchStartedAt,
        });
        if (cancelled) return;
        if (res.status === "matched") {
          setMatchState("matched");
          upsertDmPeerHistory(selfPubKeyHash, {
            peerHash: res.peer.pubKeyHash,
            identityPubHex: res.peer.identityPubHex,
            xPubHex: res.peer.xPubHex,
            displayLabel: res.peer.displayLabel,
            roomToken: res.roomToken,
            roomSecret: res.roomSecret,
            creatorKey: res.creatorKey,
            lastTalkedAt: Date.now(),
          });
          await onRefreshDashboard();
          const topicQuery = topic.trim()
            ? `&topic=${encodeURIComponent(topic.trim())}`
            : "";
          navigate(
            `/dm/${res.roomToken}?match=1${topicQuery}#${encodeURIComponent(res.roomSecret)}`
          );
        }
      } catch {
        // Retry quietly while waiting
      }
    };

    const id = window.setInterval(() => void pollMatch(), 2_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [
    matchState,
    matchStartedAt,
    identity,
    ghost,
    displayLabel,
    topic,
    selfPubKeyHash,
    onRefreshDashboard,
    navigate,
  ]);

  const handleSetDiscoverable = async (next: boolean) => {
    if (ghost && next) return;
    setError(null);
    setDiscoverable(next);
    try {
      await setDiscoverableInLobby({
        identity,
        discoverable: next,
        ghost: false,
        displayLabel: displayLabel.trim() || "Anonymous",
        topic: topic.trim(),
      });
      await loadLobby();
    } catch (err) {
      setDiscoverable(!next);
      setError(
        err instanceof Error ? err.message : "Failed to update pool status"
      );
    }
  };

  const handleStartQuickMatch = async () => {
    setError(null);
    const now = Date.now();
    setMatchStartedAt(now);
    setMatchState("waiting");
    try {
      const res = await startQuickDmMatch({
        identity,
        ghost,
        displayLabel: displayLabel.trim() || "Anonymous",
        topic: topic.trim(),
      });
      if (res.status === "matched") {
        setMatchState("matched");
        upsertDmPeerHistory(selfPubKeyHash, {
          peerHash: res.peer.pubKeyHash,
          identityPubHex: res.peer.identityPubHex,
          xPubHex: res.peer.xPubHex,
          displayLabel: res.peer.displayLabel,
          roomToken: res.roomToken,
          roomSecret: res.roomSecret,
          creatorKey: res.creatorKey,
          lastTalkedAt: Date.now(),
        });
        await onRefreshDashboard();
        const topicQuery = topic.trim()
          ? `&topic=${encodeURIComponent(topic.trim())}`
          : "";
        navigate(
          `/dm/${res.roomToken}?match=1${topicQuery}#${encodeURIComponent(res.roomSecret)}`
        );
      }
    } catch (err) {
      setMatchState("idle");
      setError(err instanceof Error ? err.message : "Quick Match failed");
    }
  };

  const handleCancelMatch = async () => {
    setMatchState("idle");
    try {
      await cancelQuickDmMatch(identity);
    } catch {
      // Ignore queue expiration
    }
  };

  const handleStartDmWithPeer = async (peer: LobbyPeerItem) => {
    setBusyPeerHash(peer.pubKeyHash);
    setError(null);
    try {
      const dm = await createDirectDmSession({
        identity,
        selfPubKeyHash,
        peerHandleOrHash: peer.pubKeyHash,
      });
      await onRefreshDashboard();
      navigate(`/dm/${dm.roomToken}#${encodeURIComponent(dm.secret)}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to invite peer");
    } finally {
      setBusyPeerHash(null);
    }
  };

  const handleJoinPublicRoom = (room: LobbyRoomItem) => {
    const path = recordPublicRoomEntry({
      selfPubKeyHash,
      roomToken: room.roomToken,
      openSecret: room.openSecret,
      title: room.title,
      expiresAt: room.expiresAt,
    });
    navigate(path);
  };

  return (
    <div className="space-y-6">
      <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50/40 p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <input
            type="text"
            maxLength={32}
            value={displayLabel}
            onChange={e => setDisplayLabel(e.target.value)}
            placeholder="Display alias (e.g. Deep)"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
          />
          <input
            type="text"
            maxLength={60}
            value={topic}
            onChange={e => setTopic(e.target.value)}
            placeholder="Topic (optional)"
            className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {matchState === "waiting" ? (
            <>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => void handleCancelMatch()}
                className="h-8 px-3"
              >
                Cancel queue
              </Button>
              <span className="inline-flex h-8 items-center gap-2 rounded-md border border-zinc-200 bg-white px-2.5 font-departure text-[10px] tracking-tight text-zinc-700 uppercase">
                <StatusShape variant="relay" pulse size={9} />
                Waiting in queue
              </span>
            </>
          ) : (
            <Button
              type="button"
              size="sm"
              disabled={ghost}
              onClick={() => void handleStartQuickMatch()}
              className="h-8 gap-1.5 px-3 [--raise-bg:var(--color-blue-600)]"
            >
              <HugeiconsIcon icon={Radar01Icon} size={13} strokeWidth={1.8} />
              <span>Find random 1:1 match</span>
            </Button>
          )}

          <SegmentedSwitch<"hidden" | "listed">
            ariaLabel="Open Pool visibility"
            prefixLabel="Open Pool"
            disabled={ghost}
            value={discoverable && !ghost ? "listed" : "hidden"}
            onChange={next => void handleSetDiscoverable(next === "listed")}
            options={[
              {
                value: "hidden",
                title: "Hide your key from Open Pool",
                label: <span>Hidden</span>,
              },
              {
                value: "listed",
                disabled: ghost,
                title: ghost
                  ? "Disable Ghost mode to appear in Open Pool"
                  : "List your anonymous card in Open Pool",
                activeClassName:
                  "bg-white text-zinc-950 shadow-[0_1px_1px_rgb(0_0_0/0.06)] ring-1 ring-emerald-300/90",
                label: (
                  <>
                    <StatusDot
                      active={discoverable && !ghost}
                      pulse={discoverable && !ghost}
                      size={7}
                    />
                    <span>Listed</span>
                  </>
                ),
              },
            ]}
          />

          {ghost ? (
            <span className="font-mono text-[10px] font-medium tracking-tight text-zinc-500">
              Switch visibility from Ghost to Online to enter pool or match
            </span>
          ) : null}
        </div>
      </div>

      {error ? <p className="text-xs text-red-600">{error}</p> : null}

      <div className="grid grid-cols-1 divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white md:grid-cols-2 md:divide-x md:divide-y-0">
        <div className="flex flex-col">
          <div className="flex h-10 items-center justify-between border-b border-zinc-200 bg-zinc-50/60 px-4">
            <p className="inline-flex items-center gap-1.5 font-departure text-[10.5px] tracking-tight text-zinc-600 uppercase">
              <PastelBoltIcon size={13} />
              <span>Open Pool ({snapshot.peers.length})</span>
            </p>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => void loadLobby()}
              className="gap-1 font-departure text-[10px] tracking-tight text-zinc-500 uppercase"
            >
              <HugeiconsIcon icon={RefreshIcon} size={11} strokeWidth={1.8} />
              <span>Refresh</span>
            </Button>
          </div>

          {loading ? (
            <div className="m-4 h-28 animate-pulse rounded-md bg-zinc-100/70" />
          ) : snapshot.peers.length === 0 ? (
            <div className="flex min-h-36 flex-1 items-center justify-center px-6 py-8 text-center text-xs text-zinc-400">
              No peers listed right now.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {snapshot.peers.map(peer => {
                const isSelf = peer.pubKeyHash === selfPubKeyHash;
                return (
                  <div
                    key={peer.pubKeyHash}
                    className="flex items-center justify-between gap-2.5 px-4 py-3"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <KeyIdenticon
                        pubKeyHash={peer.pubKeyHash}
                        className="size-8"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <StatusDot active={peer.online} pulse={peer.online} />
                          <span className="truncate text-sm font-medium text-zinc-950">
                            {peer.displayLabel}
                          </span>
                          {isSelf ? (
                            <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-departure text-[9px] tracking-tight text-zinc-500 uppercase">
                              You
                            </span>
                          ) : null}
                        </div>
                        <p className="truncate font-mono text-[10px] font-medium tracking-tighter text-zinc-400 uppercase">
                          {peer.topic || `#${peer.pubKeyHash.slice(0, 8)}`}
                        </p>
                      </div>
                    </div>

                    {isSelf ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => void handleSetDiscoverable(false)}
                        className="text-zinc-500 hover:text-red-600"
                      >
                        Leave
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyPeerHash === peer.pubKeyHash}
                        onClick={() => void handleStartDmWithPeer(peer)}
                      >
                        {busyPeerHash === peer.pubKeyHash
                          ? "Inviting..."
                          : "Start DM"}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col">
          <div className="flex h-10 items-center justify-between border-b border-zinc-200 bg-zinc-50/60 px-4">
            <p className="inline-flex items-center gap-1.5 font-departure text-[10.5px] tracking-tight text-zinc-600 uppercase">
              <PastelMegaphoneIcon size={13} />
              <span>Public Timed Rooms ({snapshot.rooms.length})</span>
            </p>
          </div>

          {loading ? (
            <div className="m-4 h-28 animate-pulse rounded-md bg-zinc-100/70" />
          ) : snapshot.rooms.length === 0 ? (
            <div className="flex min-h-36 flex-1 items-center justify-center px-6 py-8 text-center text-xs text-zinc-400">
              No public rooms active right now.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {snapshot.rooms.map(room => (
                <div
                  key={room.roomToken}
                  className="flex items-center justify-between gap-2.5 px-4 py-3"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <StatusShape variant="timed" size={9} />
                      <p className="truncate text-sm font-medium text-zinc-950">
                        {room.title}
                      </p>
                    </div>
                    <p className="truncate font-mono text-[10px] font-medium tracking-tighter text-zinc-500 uppercase tabular-nums">
                      {room.memberCount}/{room.maxParticipants} seats ·{" "}
                      {room.topic || "Open group"}
                    </p>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleJoinPublicRoom(room)}
                    className="gap-1"
                  >
                    <span>Join</span>
                    <HugeiconsIcon
                      icon={ArrowRight02Icon}
                      size={12}
                      strokeWidth={2}
                    />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
