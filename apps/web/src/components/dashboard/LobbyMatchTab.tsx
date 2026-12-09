import { Button } from "@/components/ui/button";
import { KeyIdenticon } from "@/components/ui/key-identicon";
import { SchematicWell } from "@/components/ui/schematic-well";
import { upsertDmPeerHistory } from "@/lib/dashboard";
import {
  cancelQuickDmMatch,
  fetchOpenLobby,
  setDiscoverableInLobby,
  startQuickDmMatch,
  type LobbyPeerItem,
  type LobbyRoomItem,
  type OpenLobbySnapshot,
} from "@/lib/lobby";
import { createDirectDmSession, recordPublicRoomEntry } from "@/lib/sessions";
import {
  ArrowRight02Icon,
  RefreshIcon,
  SparklesIcon,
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
  const [error, setError] = useState<string | null>(null);

  const [displayLabel, setDisplayLabel] = useState("Anonymous");
  const [topic, setTopic] = useState("");
  const [discoverable, setDiscoverable] = useState(false);

  const [matchState, setMatchState] = useState<"idle" | "waiting" | "matched">(
    "idle"
  );
  const [busyPeerHash, setBusyPeerHash] = useState<string | null>(null);

  const loadLobby = useCallback(async () => {
    try {
      const next = await fetchOpenLobby(30);
      setError(null);
      setSnapshot({
        peers: next.peers.filter(p => p.pubKeyHash !== selfPubKeyHash),
        rooms: next.rooms,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load lobby");
    } finally {
      setLoading(false);
    }
  }, [selfPubKeyHash]);

  useEffect(() => {
    let active = true;
    const tick = async () => {
      try {
        const next = await fetchOpenLobby(30);
        if (!active) return;
        setError(null);
        setSnapshot({
          peers: next.peers.filter(p => p.pubKeyHash !== selfPubKeyHash),
          rooms: next.rooms,
        });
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
  }, [selfPubKeyHash]);

  useEffect(() => {
    if (!discoverable || ghost) return;
    let active = true;

    const pushCard = async () => {
      try {
        await setDiscoverableInLobby({
          identity,
          discoverable: true,
          ghost: false,
          displayLabel: displayLabel.trim() || "Anonymous",
          topic: topic.trim(),
        });
        if (active) void loadLobby();
      } catch {
        // Retry next interval
      }
    };

    void pushCard();
    const id = window.setInterval(() => void pushCard(), 15_000);

    return () => {
      active = false;
      window.clearInterval(id);
      void setDiscoverableInLobby({
        identity,
        discoverable: false,
        ghost,
      }).catch(() => undefined);
    };
  }, [discoverable, ghost, identity, displayLabel, topic, loadLobby]);

  useEffect(() => {
    if (matchState !== "waiting") return;
    let cancelled = false;

    const pollMatch = async () => {
      try {
        const res = await startQuickDmMatch({
          identity,
          ghost,
          displayLabel: displayLabel.trim() || "Anonymous",
          topic: topic.trim(),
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
          navigate(
            `/dm/${res.roomToken}#${encodeURIComponent(res.roomSecret)}`
          );
        }
      } catch {
        // Retry quietly while waiting
      }
    };

    const id = window.setInterval(() => void pollMatch(), 2_500);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [
    matchState,
    identity,
    ghost,
    displayLabel,
    topic,
    selfPubKeyHash,
    onRefreshDashboard,
    navigate,
  ]);

  const handleToggleDiscoverable = async () => {
    if (ghost) return;
    const next = !discoverable;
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
      setError(
        err instanceof Error ? err.message : "Failed to update discoverability"
      );
    }
  };

  const handleStartQuickMatch = async () => {
    setError(null);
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
        navigate(`/dm/${res.roomToken}#${encodeURIComponent(res.roomSecret)}`);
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
    <div className="space-y-5">
      <SchematicWell className="p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-[1.15fr_0.85fr]">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-blue-700">
                1:1 Quick Match &amp; Discoverability
              </p>
              <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-zinc-400">
                Identities stay hidden
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <input
                type="text"
                maxLength={32}
                value={displayLabel}
                onChange={e => setDisplayLabel(e.target.value)}
                placeholder="Display alias (e.g. Deep)"
                className="border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
              />
              <input
                type="text"
                maxLength={60}
                value={topic}
                onChange={e => setTopic(e.target.value)}
                placeholder="Optional topic (crypto, late night...)"
                className="border border-zinc-200 bg-white px-3 py-1.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-blue-600 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {matchState === "waiting" ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCancelMatch()}
                  className="border-red-200 text-red-600 hover:bg-red-50"
                >
                  Searching 1:1 queue... Cancel
                </Button>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => void handleStartQuickMatch()}
                  className="gap-1.5 [--raise-bg:var(--color-blue-600)]"
                >
                  <HugeiconsIcon
                    icon={SparklesIcon}
                    size={13}
                    strokeWidth={1.8}
                  />
                  <span>Find random 1:1 match</span>
                </Button>
              )}

              <button
                type="button"
                disabled={ghost}
                onClick={() => void handleToggleDiscoverable()}
                className={`inline-flex cursor-pointer items-center gap-1.5 border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  ghost
                    ? "cursor-not-allowed border-dashed border-zinc-200 bg-zinc-50 text-zinc-400"
                    : discoverable
                      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                      : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300"
                }`}
              >
                <span
                  className={`size-2 rounded-full ${
                    discoverable && !ghost ? "bg-emerald-500" : "bg-zinc-300"
                  }`}
                />
                <span>
                  {ghost
                    ? "Hidden in Ghost Mode"
                    : discoverable
                      ? "Listed in Open Pool"
                      : "List me in Open Pool"}
                </span>
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-between border border-dashed border-zinc-200 bg-white/80 p-3 text-xs leading-relaxed text-zinc-600">
            <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-zinc-500">
              How pairing works
            </p>
            <p className="mt-1.5">
              Quick Match pairs two waiting keys atomically into a fresh DM and
              seals an X25519 invite directly in-app. Zero accounts or external
              links needed.
            </p>
          </div>
        </div>
      </SchematicWell>

      {error ? <p className="text-xs text-red-600">{error}</p> : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500">
              Open Pool Peers ({snapshot.peers.length})
            </p>
            <button
              type="button"
              onClick={() => void loadLobby()}
              className="inline-flex cursor-pointer items-center gap-1 font-mono text-[10px] uppercase text-zinc-500 hover:text-zinc-950"
            >
              <HugeiconsIcon icon={RefreshIcon} size={11} strokeWidth={1.8} />
              Refresh
            </button>
          </div>

          {loading ? (
            <div className="h-28 animate-pulse border border-zinc-200 bg-zinc-50/40" />
          ) : snapshot.peers.length === 0 ? (
            <div className="border border-dashed border-zinc-200 bg-zinc-50/40 px-4 py-6 text-xs text-zinc-500">
              No peers listed in the Open Pool right now. Toggle{" "}
              <strong>List me in Open Pool</strong> or enter Random 1:1 Match.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 border border-zinc-200 bg-white">
              {snapshot.peers.map(peer => (
                <div
                  key={peer.pubKeyHash}
                  className="flex items-center justify-between gap-2.5 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <KeyIdenticon
                      pubKeyHash={peer.pubKeyHash}
                      className="size-8"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`size-2 shrink-0 rounded-full ${
                            peer.online ? "bg-emerald-500" : "bg-zinc-300"
                          }`}
                        />
                        <span className="truncate text-sm font-medium text-zinc-950">
                          {peer.displayLabel}
                        </span>
                      </div>
                      <p className="truncate font-mono text-[10px] uppercase tracking-[0.06em] text-zinc-400">
                        {peer.topic || `#${peer.pubKeyHash.slice(0, 8)}`}
                      </p>
                    </div>
                  </div>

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
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-zinc-500">
            Public Timed Rooms ({snapshot.rooms.length})
          </p>

          {loading ? (
            <div className="h-28 animate-pulse border border-zinc-200 bg-zinc-50/40" />
          ) : snapshot.rooms.length === 0 ? (
            <div className="border border-dashed border-zinc-200 bg-zinc-50/40 px-4 py-6 text-xs text-zinc-500">
              No public group rooms active right now. Create a timed room and
              opt in to list it here.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200 border border-zinc-200 bg-white">
              {snapshot.rooms.map(room => (
                <div
                  key={room.roomToken}
                  className="flex items-center justify-between gap-2.5 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-950">
                      {room.title}
                    </p>
                    <p className="truncate font-mono text-[10px] uppercase tracking-[0.06em] text-zinc-500">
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
