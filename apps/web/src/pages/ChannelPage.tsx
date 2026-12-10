import { ChannelComposer } from "@/components/channel/ChannelComposer";
import { ChannelHeader } from "@/components/channel/ChannelHeader";
import {
  BlackoutVeil,
  ChannelEndedPanel,
  StrangerMatchOverlay,
} from "@/components/channel/ChannelStates";
import { MessageBubble } from "@/components/channel/MessageBubble";
import { PassphraseGate } from "@/components/channel/PassphraseGate";
import { SafetyDrawer } from "@/components/channel/SafetyDrawer";
import type {
  ChannelMemberSummary,
  ChatTimelineItem,
} from "@/components/channel/types";
import { PastelLockIcon } from "@/components/ui/pastel-icons";
import {
  burnRoomMessageOnServer,
  fetchRoomMetadata,
  fetchSignedRoomKeyring,
  leaveRoomMembership,
  purgeChannelForEveryone,
  type RoomMetadataSummary,
} from "@/lib/channel-actions";
import {
  computeSafetyCode,
  createUint16MsgId,
  deriveChannelKey,
  openChatPayload,
  sealChatPayload,
  sha256Hex,
} from "@/lib/channel-crypto";
import {
  ChannelSocketClient,
  type ChannelSocketStatus,
} from "@/lib/channel-ws";
import {
  loadDashboardHistory,
  removeDmPeerHistory,
  removeSavedRoomHistory,
  upsertDmPeerHistory,
} from "@/lib/dashboard";
import {
  loadOrCreateIdentity,
  syncIdentityDirectory,
  type BrowserIdentityState,
} from "@/lib/identity";
import { cancelQuickDmMatch, pollQuickDmMatch } from "@/lib/lobby";
import { getGhostMode, setGhostMode } from "@/lib/presence";
import { joinRoomWithSecret } from "@/lib/sessions";
import {
  buildShareUrl,
  extractFragmentSecret,
  shareInviteLink,
} from "@/lib/share";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useLocation,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ErrorCode } from "@toku/protocol";

interface ChannelPageProps {
  isDm: boolean;
}

export default function ChannelPage({ isDm }: ChannelPageProps) {
  const { token = "" } = useParams();
  return <ChannelSessionView key={token} token={token} isDm={isDm} />;
}

function ChannelSessionView({ token, isDm }: { token: string; isDm: boolean }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const isStrangerMatch = isDm && searchParams.get("match") === "1";
  const matchTopic = searchParams.get("topic") ?? undefined;

  const [identity, setIdentity] = useState<BrowserIdentityState | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [room, setRoom] = useState<RoomMetadataSummary | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  const [secret, setSecret] = useState<string | null>(null);
  const [channelKey, setChannelKey] = useState<Uint8Array<ArrayBuffer> | null>(
    null
  );
  const [passwordHashHex, setPasswordHashHex] = useState<string | null>(null);
  const [creatorKey, setCreatorKey] = useState<string | undefined>(undefined);
  const [savedTitle, setSavedTitle] = useState<string | undefined>(undefined);
  const [peerSaved, setPeerSaved] = useState(false);

  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [joined, setJoined] = useState(false);

  const [keyring, setKeyring] = useState<Record<string, string>>({});
  const [onlineHashes, setOnlineHashes] = useState<string[]>([]);
  const [socketStatus, setSocketStatus] =
    useState<ChannelSocketStatus>("connecting");
  const [endedReason, setEndedReason] = useState<string | null>(null);
  const [protocolError, setProtocolError] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatTimelineItem[]>([]);
  const [ghost, setGhost] = useState(false);
  const [blackoutArmed, setBlackoutArmed] = useState(false);
  const [blackedOut, setBlackedOut] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [safetyCode, setSafetyCode] = useState<string | null>(null);

  const [copied, setCopied] = useState(false);
  const [purging, setPurging] = useState(false);
  const [matchingNext, setMatchingNext] = useState(false);

  const socketRef = useRef<ChannelSocketClient | null>(null);
  const keyringRef = useRef<Record<string, string>>({});
  const channelKeyRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const identityRef = useRef<BrowserIdentityState | null>(null);
  const seenClientIdsRef = useRef<Set<string>>(new Set());
  const timelineEndRef = useRef<HTMLDivElement | null>(null);
  const matchStartedAtRef = useRef<number>(0);

  useEffect(() => {
    keyringRef.current = keyring;
  }, [keyring]);

  useEffect(() => {
    channelKeyRef.current = channelKey;
  }, [channelKey]);

  useEffect(() => {
    identityRef.current = identity;
  }, [identity]);

  useEffect(() => {
    timelineEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    if (!blackoutArmed) return;

    const syncVisibility = () => {
      setBlackedOut(document.hidden || !document.hasFocus());
    };

    window.addEventListener("blur", syncVisibility);
    window.addEventListener("focus", syncVisibility);
    document.addEventListener("visibilitychange", syncVisibility);

    return () => {
      window.removeEventListener("blur", syncVisibility);
      window.removeEventListener("focus", syncVisibility);
      document.removeEventListener("visibilitychange", syncVisibility);
    };
  }, [blackoutArmed]);

  const attemptJoin = useCallback(
    async (
      idState: BrowserIdentityState,
      roomMeta: RoomMetadataSummary,
      candidateSecret: string
    ) => {
      setUnlocking(true);
      setUnlockError(null);
      try {
        const res = await joinRoomWithSecret({
          identity: idState.keypair,
          token,
          secret: candidateSecret,
        });

        const [derivedKey, passHash] = await Promise.all([
          deriveChannelKey(token, candidateSecret),
          sha256Hex(candidateSecret),
        ]);

        const nextKeyring = {
          ...res.keyring,
          [idState.pubKeyHash]: idState.xPubHex,
        };

        keyringRef.current = nextKeyring;
        setKeyring(nextKeyring);
        setRoom(prev =>
          prev
            ? {
                ...prev,
                isDm: res.isDm,
                expiresAt: res.expiresAt,
              }
            : roomMeta
        );
        setSecret(candidateSecret);
        setChannelKey(derivedKey);
        setPasswordHashHex(passHash);
        setJoined(true);
      } catch (err) {
        setJoined(false);
        setUnlockError(
          err instanceof Error ? err.message : "Failed to verify channel key"
        );
      } finally {
        setUnlocking(false);
      }
    },
    [token]
  );

  // Boot identity, read metadata, and auto-unlock from #fragment or saved Dashboard history.
  useEffect(() => {
    let cancelled = false;

    async function boot() {
      if (!token) {
        setRoomError("Missing session token.");
        return;
      }

      try {
        const idState = await loadOrCreateIdentity();
        if (cancelled) return;
        setIdentity(idState);
        setGhost(getGhostMode(idState.pubKeyHash));
        void syncIdentityDirectory(idState.keypair);

        const history = loadDashboardHistory(idState.pubKeyHash);
        const savedPeer = history.peers.find(p => p.roomToken === token);
        const savedRoom = history.rooms.find(r => r.roomToken === token);

        setCreatorKey(savedPeer?.creatorKey ?? savedRoom?.creatorKey);
        setSavedTitle(savedPeer?.displayLabel ?? savedRoom?.title);
        setPeerSaved(Boolean(savedPeer && !isStrangerMatch));

        const fragmentSecret = extractFragmentSecret(location.hash);
        const resolvedSecret =
          fragmentSecret ??
          savedPeer?.roomSecret ??
          savedRoom?.roomSecret ??
          null;

        const roomMeta = await fetchRoomMetadata(token);
        if (cancelled) return;
        setRoom(roomMeta);

        if (resolvedSecret) {
          await attemptJoin(idState, roomMeta, resolvedSecret);
        }
      } catch (err) {
        if (cancelled) return;
        const insecure =
          typeof window !== "undefined" &&
          (!window.isSecureContext || !globalThis.crypto?.subtle);
        if (insecure) {
          setBootError(
            "Browser encryption (WebCrypto) requires HTTPS or localhost."
          );
          return;
        }
        setRoomError(
          err instanceof Error ? err.message : "Failed to open session"
        );
      }
    }

    void boot();
    return () => {
      cancelled = true;
    };
  }, [token, location.hash, isStrangerMatch, attemptJoin]);

  // Keep shared Safety Code computed whenever keyring changes.
  useEffect(() => {
    let active = true;
    const keys = Object.values(keyring);
    void computeSafetyCode(keys).then(code => {
      if (active) setSafetyCode(code);
    });
    return () => {
      active = false;
    };
  }, [keyring]);

  // Connect live 0xaa binary WebSocket once joined.
  useEffect(() => {
    if (!joined || !identity || !room || !channelKey || !passwordHashHex) {
      return;
    }

    const client = new ChannelSocketClient({
      roomToken: token,
      pubKeyHash: identity.pubKeyHash,
      xPubHex: identity.xPubHex,
      passwordHashHex,
      initialGhost: ghost,
      callbacks: {
        onStatusChange: (status, reason) => {
          setSocketStatus(status);
          if (status === "purged") {
            setMessages([]);
            setEndedReason(
              isStrangerMatch
                ? "Stranger moved on. All messages cleared cleanly."
                : reason || "Session purged across all connected devices."
            );
            if (isStrangerMatch) {
              const peerHash = Object.keys(keyringRef.current).find(
                h => h !== identity.pubKeyHash
              );
              if (peerHash) {
                removeDmPeerHistory(identity.pubKeyHash, peerHash);
              }
            }
          }
        },
        onRoomState: hashes => {
          setOnlineHashes(hashes);
          const missing = hashes.some(h => !keyringRef.current[h]);
          if (missing) {
            void fetchSignedRoomKeyring(identity.keypair, token)
              .then(res => {
                const next = {
                  ...keyringRef.current,
                  ...res.keyring,
                };
                keyringRef.current = next;
                setKeyring(next);
              })
              .catch(() => undefined);
          }
        },
        onKeyExchange: (fromHash, xPubHex) => {
          const next = {
            ...keyringRef.current,
            [fromHash]: xPubHex,
          };
          keyringRef.current = next;
          setKeyring(next);
        },
        onDeliveryAck: (_fromHash, msgId) => {
          setMessages(prev =>
            prev.map(m => (m.msgId === msgId ? { ...m, acked: true } : m))
          );
        },
        onProtocolError: (code, msg) => {
          setProtocolError(msg);
          if (code === ErrorCode.ROOM_NOT_FOUND) {
            setEndedReason(msg);
          }
        },
        onChatMessage: frame => {
          void (async () => {
            const activeKey = channelKeyRef.current;
            const activeId = identityRef.current;
            if (!activeKey || !activeId) return;

            if (
              frame.from !== activeId.pubKeyHash &&
              !keyringRef.current[frame.from]
            ) {
              const refreshed = await fetchSignedRoomKeyring(
                activeId.keypair,
                token
              ).catch(() => null);
              if (refreshed) {
                const next = {
                  ...keyringRef.current,
                  ...refreshed.keyring,
                };
                keyringRef.current = next;
                setKeyring(next);
              }
            }

            const opened = await openChatPayload({
              identity: activeId.keypair,
              selfPubKeyHash: activeId.pubKeyHash,
              roomToken: token,
              channelKey: activeKey,
              isDm: room.isDm,
              frameFromHash: frame.from,
              keyring: keyringRef.current,
              iv: frame.iv,
              cipherText: frame.cipherText,
            });
            if (!opened) return;

            const { payload, suite } = opened;
            if (seenClientIdsRef.current.has(payload.clientMsgId)) {
              return;
            }
            seenClientIdsRef.current.add(payload.clientMsgId);

            const isSelf = payload.senderHash === activeId.pubKeyHash;
            const expiresAtMs = payload.ttlSeconds
              ? Date.now() + payload.ttlSeconds * 1000
              : null;

            setMessages(prev => [
              ...prev,
              {
                clientMsgId: payload.clientMsgId,
                msgId: frame.msgId,
                senderHash: payload.senderHash,
                isSelf,
                text: payload.text,
                sentAt: payload.sentAt,
                ttlSeconds: payload.ttlSeconds,
                expiresAtMs,
                hidden: Boolean(payload.hidden),
                suite,
                acked: false,
                dissolving: false,
              },
            ]);
          })();
        },
      },
    });

    socketRef.current = client;
    client.connect();

    return () => {
      client.dispose();
      if (socketRef.current === client) {
        socketRef.current = null;
      }
    };
    // Keep socket anchored strictly to channel identity & secret rather than toggling ghost.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    joined,
    identity,
    room?.isDm,
    token,
    channelKey,
    passwordHashHex,
    isStrangerMatch,
  ]);

  // Inline matchmaking loop when user clicks "Next" (Skip) or "Match next stranger".
  useEffect(() => {
    if (!matchingNext || !identity) return;
    let cancelled = false;

    const tick = async () => {
      try {
        const res = await pollQuickDmMatch({
          identity: identity.keypair,
          ghost: false,
          displayLabel: "Anonymous",
          topic: matchTopic,
          sinceMs: matchStartedAtRef.current,
        });
        if (cancelled) return;
        if (res.status === "matched") {
          setMatchingNext(false);
          const topicQuery = matchTopic
            ? `&topic=${encodeURIComponent(matchTopic)}`
            : "";
          navigate(
            `/dm/${res.roomToken}?match=1${topicQuery}#${encodeURIComponent(res.roomSecret)}`
          );
        }
      } catch {
        // Retry quietly while waiting in queue
      }
    };

    void tick();
    const id = window.setInterval(() => void tick(), 2_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [matchingNext, identity, matchTopic, navigate]);

  const otherPeerHashes = useMemo(() => {
    if (!identity) return [];
    return Object.keys(keyring).filter(h => h !== identity.pubKeyHash);
  }, [keyring, identity]);

  const primaryPeerHash = isDm ? otherPeerHashes[0] : undefined;
  const primaryPeerXPub = primaryPeerHash
    ? keyring[primaryPeerHash]
    : undefined;

  const members: ChannelMemberSummary[] = useMemo(() => {
    if (!identity) return [];
    const onlineSet = new Set(onlineHashes);
    const list: ChannelMemberSummary[] = [
      {
        pubKeyHash: identity.pubKeyHash,
        xPubHex: identity.xPubHex,
        label: ghost ? "You (Ghost mode)" : "You",
        online: socketStatus === "connected" && !ghost,
        isSelf: true,
      },
    ];

    for (const hash of otherPeerHashes) {
      list.push({
        pubKeyHash: hash,
        xPubHex: keyring[hash],
        label:
          hash === primaryPeerHash && savedTitle
            ? savedTitle
            : isStrangerMatch
              ? `Stranger #${hash.slice(0, 4).toUpperCase()}`
              : `Peer #${hash.slice(0, 6)}`,
        online: onlineSet.has(hash),
        isSelf: false,
      });
    }

    return list;
  }, [
    identity,
    keyring,
    otherPeerHashes,
    onlineHashes,
    ghost,
    socketStatus,
    primaryPeerHash,
    savedTitle,
    isStrangerMatch,
  ]);

  const handleToggleGhost = () => {
    if (!identity) return;
    const next = !ghost;
    setGhost(next);
    setGhostMode(identity.pubKeyHash, next);
    socketRef.current?.sendPresencePing(next);
  };

  const handleSendMessage = async (input: {
    text: string;
    ttlSeconds: number | null;
    hidden: boolean;
  }): Promise<boolean> => {
    if (!identity || !channelKey || !room || !socketRef.current) return false;

    const clientMsgId = `${identity.pubKeyHash.slice(0, 8)}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 7)}`;
    const msgId = createUint16MsgId();
    const sentAt = Date.now();

    const sealed = await sealChatPayload({
      identity: identity.keypair,
      roomToken: token,
      channelKey,
      isDm: room.isDm,
      peerXPubHex: primaryPeerXPub,
      payload: {
        v: 1,
        clientMsgId,
        senderHash: identity.pubKeyHash,
        sentAt,
        text: input.text,
        ttlSeconds: input.ttlSeconds,
        hidden: input.hidden,
      },
    });

    seenClientIdsRef.current.add(clientMsgId);

    const sent = socketRef.current.sendChat({
      msgId,
      timestamp: BigInt(sentAt),
      iv: sealed.iv,
      cipherText: sealed.cipherText,
      burn: input.ttlSeconds !== null,
    });

    if (!sent) return false;

    setMessages(prev => [
      ...prev,
      {
        clientMsgId,
        msgId,
        senderHash: identity.pubKeyHash,
        isSelf: true,
        text: input.text,
        sentAt,
        ttlSeconds: input.ttlSeconds,
        expiresAtMs: input.ttlSeconds ? sentAt + input.ttlSeconds * 1000 : null,
        hidden: input.hidden,
        suite: sealed.suite,
        acked: false,
        dissolving: false,
      },
    ]);

    return true;
  };

  const handleBurnExpired = useCallback(
    (clientMsgId: string, msgId: number) => {
      setMessages(prev =>
        prev.map(m =>
          m.clientMsgId === clientMsgId ? { ...m, dissolving: true } : m
        )
      );

      window.setTimeout(() => {
        setMessages(prev => prev.filter(m => m.clientMsgId !== clientMsgId));
      }, 260);

      if (identityRef.current) {
        void burnRoomMessageOnServer({
          identity: identityRef.current.keypair,
          token,
          msgId,
        });
      }
    },
    [token]
  );

  const handleConfirmPurge = async () => {
    if (!identity) return;
    setPurging(true);
    try {
      await purgeChannelForEveryone({
        token,
        creatorKey,
        secret: secret ?? undefined,
      });
      if (isDm && primaryPeerHash) {
        removeDmPeerHistory(identity.pubKeyHash, primaryPeerHash);
      } else {
        removeSavedRoomHistory(identity.pubKeyHash, token);
      }
      setMessages([]);
      socketRef.current?.dispose();
      setEndedReason("Channel wiped across all connected devices.");
    } catch (err) {
      setProtocolError(
        err instanceof Error ? err.message : "Failed to purge channel"
      );
    } finally {
      setPurging(false);
    }
  };

  const startNextStrangerSearch = async () => {
    if (!identity) return;
    if (ghost) {
      setGhost(false);
      setGhostMode(identity.pubKeyHash, false);
    }
    matchStartedAtRef.current = Date.now();
    setMatchingNext(true);
  };

  const handleSkipStranger = async () => {
    if (!identity) return;
    setPurging(true);
    try {
      socketRef.current?.dispose();
      if (primaryPeerHash) {
        removeDmPeerHistory(identity.pubKeyHash, primaryPeerHash);
      }
      await purgeChannelForEveryone({
        token,
        creatorKey,
        secret: secret ?? undefined,
      }).catch(() => undefined);
      setMessages([]);
      await startNextStrangerSearch();
    } finally {
      setPurging(false);
    }
  };

  const handleSaveStrangerContact = () => {
    if (!identity || !primaryPeerHash || !primaryPeerXPub || !secret) return;
    upsertDmPeerHistory(identity.pubKeyHash, {
      peerHash: primaryPeerHash,
      identityPubHex: "",
      xPubHex: primaryPeerXPub,
      displayLabel: `Stranger #${primaryPeerHash.slice(0, 4).toUpperCase()}`,
      roomToken: token,
      roomSecret: secret,
      creatorKey,
      lastTalkedAt: Date.now(),
    });
    setPeerSaved(true);
  };

  const handleCopyInvite = () => {
    if (!room) return;
    const url = buildShareUrl({
      token,
      isDm: room.isDm,
      secret: secret ?? undefined,
    });
    void shareInviteLink({
      title: room.isDm ? "Join 1:1 DM on toku" : "Join ephemeral room on toku",
      url,
    }).then(outcome => {
      if (outcome !== "unsupported") {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      }
    });
  };

  if (bootError) {
    return (
      <div className="px-6 py-12 md:px-10">
        <p className="text-sm font-medium text-red-600">{bootError}</p>
      </div>
    );
  }

  if (matchingNext && identity) {
    return (
      <div className="flex min-h-[78vh] flex-col">
        <StrangerMatchOverlay
          topic={matchTopic}
          onCancel={() => {
            setMatchingNext(false);
            void cancelQuickDmMatch(identity.keypair).catch(() => undefined);
            navigate("/lobby");
          }}
        />
      </div>
    );
  }

  if (roomError) {
    return (
      <div className="flex min-h-[78vh] flex-col">
        <ChannelEndedPanel
          isDm={isDm}
          isStrangerMatch={isStrangerMatch}
          reason={roomError}
          onFindNextStranger={() => void startNextStrangerSearch()}
        />
      </div>
    );
  }

  if (!room || !identity) {
    return (
      <div className="px-6 py-12 md:px-10">
        <div className="h-44 animate-pulse rounded-lg border border-zinc-200 bg-zinc-50/50" />
      </div>
    );
  }

  if (!joined) {
    return (
      <PassphraseGate
        token={token}
        room={room}
        initialError={unlockError}
        unlocking={unlocking}
        onUnlock={candidate => attemptJoin(identity, room, candidate)}
      />
    );
  }

  const headerTitle = isStrangerMatch
    ? primaryPeerHash
      ? `Stranger #${primaryPeerHash.slice(0, 4).toUpperCase()}`
      : "Random 1:1 Match"
    : savedTitle
      ? savedTitle
      : room.isDm
        ? primaryPeerHash
          ? `Peer #${primaryPeerHash.slice(0, 6)}`
          : "1:1 Direct Message"
        : `Room ${token.slice(3, 9)}`;

  const suiteLabel =
    room.isDm && primaryPeerXPub ? "X25519 + AES-GCM" : "HKDF + AES-GCM";

  const canPurge = Boolean(room.isDm || creatorKey);

  return (
    <div className="relative flex min-h-[calc(100vh-1px)] flex-col bg-white">
      {blackoutArmed && blackedOut ? <BlackoutVeil /> : null}

      <ChannelHeader
        token={token}
        isDm={room.isDm}
        isStrangerMatch={isStrangerMatch}
        title={headerTitle}
        peerHash={primaryPeerHash}
        socketStatus={socketStatus}
        onlineCount={onlineHashes.length}
        maxParticipants={room.maxParticipants}
        expiresAt={room.expiresAt}
        ghost={ghost}
        blackoutArmed={blackoutArmed}
        safetyOpen={safetyOpen}
        purging={purging}
        skipping={matchingNext}
        copied={copied}
        canPurge={canPurge}
        onToggleGhost={handleToggleGhost}
        onToggleBlackout={() =>
          setBlackoutArmed(b => {
            if (b) setBlackedOut(false);
            return !b;
          })
        }
        onToggleSafety={() => setSafetyOpen(s => !s)}
        onCopyInvite={handleCopyInvite}
        onSkipStranger={
          isStrangerMatch ? () => void handleSkipStranger() : undefined
        }
        onConfirmPurge={handleConfirmPurge}
        onLeaveRoom={() => {
          if (!room.isDm && identity) {
            void leaveRoomMembership({
              identity: identity.keypair,
              token,
            });
          }
        }}
      />

      {safetyOpen ? (
        <SafetyDrawer
          isDm={room.isDm}
          isStrangerMatch={isStrangerMatch}
          safetyCode={safetyCode}
          suiteLabel={suiteLabel}
          members={members}
          peerSaved={peerSaved}
          onSaveStrangerContact={handleSaveStrangerContact}
          onClose={() => setSafetyOpen(false)}
        />
      ) : null}

      {endedReason ? (
        <ChannelEndedPanel
          isDm={room.isDm}
          isStrangerMatch={isStrangerMatch}
          reason={endedReason}
          onFindNextStranger={() => void startNextStrangerSearch()}
        />
      ) : (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
            <div className="mx-auto flex max-w-3xl flex-col gap-3">
              <div className="mb-2 flex flex-col items-center gap-1.5 text-center">
                <button
                  type="button"
                  onClick={() => setSafetyOpen(true)}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:text-zinc-950"
                >
                  <PastelLockIcon size={12} />
                  <span>
                    {isStrangerMatch
                      ? `Connected anonymously · ${suiteLabel}`
                      : `End-to-end encrypted · ${suiteLabel}`}
                  </span>
                </button>

                {matchTopic ? (
                  <span className="rounded-full border border-zinc-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-zinc-500">
                    Topic: {matchTopic}
                  </span>
                ) : null}

                {safetyCode ? (
                  <span className="font-departure text-[10px] tracking-tight text-zinc-400 uppercase">
                    Safety {safetyCode}
                  </span>
                ) : null}
              </div>

              {protocolError ? (
                <div className="mx-auto rounded-md border border-red-200 bg-red-50/70 px-3 py-1.5 text-xs font-medium text-red-700">
                  {protocolError}
                </div>
              ) : null}

              {messages.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-400">
                  {room.isDm
                    ? isStrangerMatch
                      ? "Say hi, or click Next anytime to match someone else."
                      : "Encrypted channel ready. Messages travel over 0xaa binary frames."
                    : "Room connected. Send an encrypted note to participants."}
                </div>
              ) : (
                messages.map(msg => {
                  const memberLabel =
                    members.find(m => m.pubKeyHash === msg.senderHash)?.label ??
                    `Peer #${msg.senderHash.slice(0, 6)}`;
                  return (
                    <MessageBubble
                      key={msg.clientMsgId}
                      message={msg}
                      senderLabel={memberLabel}
                      showSenderMeta={!room.isDm || !msg.isSelf}
                      onBurnExpired={handleBurnExpired}
                    />
                  );
                })
              )}

              <div ref={timelineEndRef} />
            </div>
          </div>

          <ChannelComposer
            disabled={socketStatus !== "connected"}
            suiteBadge={suiteLabel}
            onSendMessage={handleSendMessage}
          />
        </>
      )}
    </div>
  );
}
