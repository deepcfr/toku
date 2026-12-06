import GridCrosses from "@/components/layout/GridCrosses";
import { MiniIdenticon } from "@/components/sections/channel-modes/Schematics";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { Button } from "@/components/ui/button";
import { CipherRevealText } from "@/components/ui/cipher-reveal-text";
import { CornerFrame } from "@/components/ui/corner-frame";
import { EncryptedText } from "@/components/ui/encrypted-text";
import { CopyIcon, EyeIcon, LockIcon } from "@/components/ui/morphing-icons";
import { SchematicWell } from "@/components/ui/schematic-well";
import {
  Delete02Icon,
  RefreshIcon,
  SendToMobileIcon,
  Shield01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";
import {
  DmDitherDissolveOverlay,
  DualKeyBridgeFigure,
} from "./direct-messages/dm-iso";

type ConnectMode = "direct" | "random" | "pool";

interface PeerProfile {
  id: string;
  name: string;
  topic: string;
  token: string;
  safetyCode: string;
  online: boolean;
  anonymous?: boolean;
  starterWhisper: string;
}

const DIRECT_PEER: PeerProfile = {
  id: "vutu",
  name: "Vutu",
  topic: "Known peer",
  token: "dm_8f2a9c4e",
  safetyCode: "7F 4A · 9C 12 · E0 B8",
  online: true,
  starterWhisper: "meet behind the library at 9 👀",
};

const RANDOM_MATCH_POOL: readonly PeerProfile[] = [
  {
    id: "anon-4b",
    name: "Anon #4B",
    topic: "late night ideas",
    token: "dm_71c4a0e2",
    safetyCode: "A2 19 · 6D 8F · 3C 04",
    online: true,
    anonymous: true,
    starterWhisper: "hey! random match landed. what are u working on?",
  },
  {
    id: "anon-9e",
    name: "Anon #9E",
    topic: "indie apps & music",
    token: "dm_39b8d4f1",
    safetyCode: "C8 50 · 1E 7B · 94 D2",
    online: true,
    anonymous: true,
    starterWhisper: "real identity stays hidden here. nice to meet u",
  },
  {
    id: "anon-2c",
    name: "Anon #2C",
    topic: "quiet coffee break",
    token: "dm_5e0a3b7d",
    safetyCode: "4D E3 · 88 2A · 1F 6C",
    online: true,
    anonymous: true,
    starterWhisper: "just dropped into 1:1 match. hows your evening?",
  },
];

const OPEN_LOBBY_POOL: readonly PeerProfile[] = [
  {
    id: "vutu-pool",
    name: "Vutu",
    topic: "design & crypto",
    token: "dm_8f2a9c4e",
    safetyCode: "7F 4A · 9C 12 · E0 B8",
    online: true,
    starterWhisper: "meet behind the library at 9 👀",
  },
  {
    id: "snigdha-pool",
    name: "Snigdha",
    topic: "midnight tea & books",
    token: "dm_4a92f1c8",
    safetyCode: "9B 11 · E4 30 · 5A C7",
    online: true,
    starterWhisper: "saw u in the open pool, say hi",
  },
  {
    id: "manish-pool",
    name: "Manish",
    topic: "away · back shortly",
    token: "dm_6c31d8a4",
    safetyCode: "2F 8D · 04 C1 · B3 9A",
    online: false,
    starterWhisper: "leave a burning note for when I'm back",
  },
];

type DmMessage = {
  id: string;
  sender: string;
  isSelf: boolean;
  text: string;
  ttlTotal: number | null;
  secondsLeft: number | null;
  whisper?: boolean;
  dissolving?: boolean;
};

function buildInitialMessages(peer: PeerProfile): DmMessage[] {
  return [
    {
      id: `whisper-${peer.id}`,
      sender: peer.name,
      isSelf: false,
      text: peer.starterWhisper,
      ttlTotal: null,
      secondsLeft: null,
      whisper: true,
    },
    {
      id: `burn-${peer.id}`,
      sender: "Deep",
      isSelf: true,
      text: peer.anonymous
        ? "cool, keys verified cleanly. chat anytime"
        : "screenshot guard is on, send the code",
      ttlTotal: 20,
      secondsLeft: 18,
    },
  ];
}

const QUICK_SENDS: readonly {
  label: string;
  text: string;
  isSelf: boolean;
}[] = [
  { label: "where are u rn?", text: "where are u rn?", isSelf: true },
  { label: "omw 5 mins", text: "omw 5 mins", isSelf: false },
  {
    label: "dont tell anyone",
    text: "dont tell anyone",
    isSelf: true,
  },
];

const RING_CIRCUMFERENCE = 31.42;

export default function DirectMessagesSpotlight() {
  const sectionRef = useRef<HTMLElement>(null);
  const beamContainerRef = useRef<HTMLDivElement>(null);
  const peerRef = useRef<HTMLSpanElement>(null);
  const relayRef = useRef<HTMLSpanElement>(null);
  const deepRef = useRef<HTMLSpanElement>(null);

  const [connectMode, setConnectMode] = useState<ConnectMode>("direct");
  const [activePeer, setActivePeer] = useState<PeerProfile>(DIRECT_PEER);
  const [randomIdx, setRandomIdx] = useState(0);
  const [matching, setMatching] = useState(false);
  const [ghostMode, setGhostMode] = useState(false);
  const [messages, setMessages] = useState<DmMessage[]>(() =>
    buildInitialMessages(DIRECT_PEER)
  );
  const [draft, setDraft] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [blackout, setBlackout] = useState(false);
  const [purged, setPurged] = useState(false);
  const [copied, setCopied] = useState(false);
  const [inView, setInView] = useState(false);
  const [lastBurnedNote, setLastBurnedNote] = useState(false);

  const timersRef = useRef<number[]>([]);
  const nextIdRef = useRef(1);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  useEffect(() => () => clearTimers(), []);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      entries => {
        setInView(Boolean(entries.at(-1)?.isIntersecting));
      },
      { rootMargin: "60px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!inView || purged || blackout) return;

    const interval = window.setInterval(() => {
      setMessages(prev =>
        prev.map(msg => {
          if (msg.secondsLeft === null || msg.dissolving) return msg;
          if (msg.secondsLeft <= 1) {
            return { ...msg, secondsLeft: 0, dissolving: true };
          }
          return { ...msg, secondsLeft: msg.secondsLeft - 1 };
        })
      );
    }, 1000);

    return () => window.clearInterval(interval);
  }, [inView, purged, blackout]);

  useEffect(() => {
    if (purged) return;
    const dissolvingIds = messages
      .filter(msg => msg.dissolving)
      .map(msg => msg.id);

    if (dissolvingIds.length === 0) return;

    const timer = window.setTimeout(() => {
      setMessages(prev => prev.filter(msg => !dissolvingIds.includes(msg.id)));
      setLastBurnedNote(true);
    }, 380);

    return () => window.clearTimeout(timer);
  }, [messages, purged]);

  const switchPeerSession = (peer: PeerProfile) => {
    clearTimers();
    setActivePeer(peer);
    setPurged(false);
    setBlackout(false);
    setRevealed(false);
    setLastBurnedNote(false);
    setMessages(buildInitialMessages(peer));
  };

  const handleModeChange = (mode: ConnectMode) => {
    setConnectMode(mode);
    if (mode === "direct") {
      switchPeerSession(DIRECT_PEER);
    } else if (mode === "random") {
      const next = RANDOM_MATCH_POOL[randomIdx] ?? RANDOM_MATCH_POOL[0]!;
      switchPeerSession(next);
    } else {
      const firstOnline = OPEN_LOBBY_POOL[0] ?? DIRECT_PEER;
      switchPeerSession(firstOnline);
    }
  };

  const handleRandomPair = () => {
    if (matching) return;
    setMatching(true);
    const id = window.setTimeout(() => {
      const nextIdx = (randomIdx + 1) % RANDOM_MATCH_POOL.length;
      const nextPeer = RANDOM_MATCH_POOL[nextIdx] ?? RANDOM_MATCH_POOL[0]!;
      setRandomIdx(nextIdx);
      setMatching(false);
      switchPeerSession(nextPeer);
    }, 360);
    timersRef.current.push(id);
  };

  const handleCopyToken = () => {
    const url = `https://trytoku.xyz/dm/${activePeer.token}`;
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(url).catch(() => {});
    }
    setCopied(true);
    const id = window.setTimeout(() => setCopied(false), 1600);
    timersRef.current.push(id);
  };

  const handleBurnSingle = (id: string) => {
    setMessages(prev =>
      prev.map(msg => (msg.id === id ? { ...msg, dissolving: true } : msg))
    );
  };

  const appendTimedDrop = (text: string, isSelf: boolean) => {
    const trimmed = text.trim();
    if (!trimmed) return;

    const id = `live-${nextIdRef.current++}`;
    const newMsg: DmMessage = {
      id,
      sender: isSelf ? "Deep" : activePeer.name,
      isSelf,
      text: trimmed,
      ttlTotal: 15,
      secondsLeft: 15,
    };

    setLastBurnedNote(false);
    if (purged) {
      setPurged(false);
      setBlackout(false);
      const starter = buildInitialMessages(activePeer)[0];
      setMessages(starter ? [starter, newMsg] : [newMsg]);
      return;
    }

    setBlackout(false);
    setMessages(prev => {
      const whisper = prev.find(m => m.whisper && !m.dissolving);
      const timed = prev.filter(m => !m.whisper && !m.dissolving).slice(-1);
      return whisper ? [whisper, ...timed, newMsg] : [...timed, newMsg];
    });
  };

  const handleDraftSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft.trim()) return;
    appendTimedDrop(draft, true);
    setDraft("");
  };

  const handlePurgeBoth = () => {
    clearTimers();
    setMessages(prev => prev.map(msg => ({ ...msg, dissolving: true })));
    const t = window.setTimeout(() => {
      setMessages([]);
      setRevealed(false);
      setBlackout(false);
      setLastBurnedNote(false);
      setPurged(true);
    }, 380);
    timersRef.current.push(t);
  };

  const handleRestoreDemo = () => {
    switchPeerSession(activePeer);
  };

  return (
    <section id="direct-messages" ref={sectionRef} aria-labelledby="dm-heading">
      <div className="relative border-b-[0.5px] border-zinc-300/50 bg-white px-6 py-8 md:px-10 md:py-10">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-departure text-[10.5px] tracking-tight text-zinc-500 uppercase">
              02 / 1:1 Direct Messages
            </p>
            <h2
              id="dm-heading"
              className="mt-2.5 text-[24px] leading-[1.14] font-semibold tracking-tighter text-zinc-950 md:text-[28px]"
            >
              Private chats that leave{" "}
              <CornerFrame size="sm" variant="solid" animate="snap">
                nothing
              </CornerFrame>{" "}
              behind.
            </h2>
          </div>

          <p className="max-w-[38ch] text-[13px] leading-relaxed font-medium text-zinc-500 md:text-right">
            Meet via random 1:1 matching or the open user pool, track active
            green dots across your dashboard, or switch on ghost mode.
          </p>
        </div>

        <GridCrosses />
      </div>

      {/* TODO: Verify X25519 key agreement, AES-GCM burn timers, and DELETE /v1/api/rooms/:token claims against packages/crypto, packages/protocol, and apps/api */}
      <div className="relative grid grid-cols-1 divide-y-[0.5px] divide-zinc-300/50 border-b-[0.5px] border-zinc-300/50 bg-white md:grid-cols-[0.96fr_1.04fr] md:divide-x-[0.5px] md:divide-y-0">
        <div className="flex flex-col justify-between gap-5 p-6 md:p-8">
          <div className="space-y-4">
            <div>
              <span className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-400 uppercase">
                How You Connect
              </span>
              <div className="mt-2 grid grid-cols-3 rounded-md border border-zinc-200 bg-zinc-50 p-0.5">
                {(
                  [
                    { id: "direct", label: "Direct Link" },
                    { id: "random", label: "Random 1:1" },
                    { id: "pool", label: "Open Pool" },
                  ] as const
                ).map(tab => {
                  const active = connectMode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      data-sound="select"
                      onClick={() => handleModeChange(tab.id)}
                      className={`cursor-pointer rounded-[5px] px-2 py-1.5 text-[11.5px] font-medium tracking-tight whitespace-nowrap transition-colors duration-150 ${
                        active
                          ? "bg-white text-zinc-950 shadow-[0_1px_2px_rgb(0_0_0/0.06)]"
                          : "text-zinc-500 hover:text-zinc-900"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 h-[138px]">
                {connectMode === "direct" ? (
                  <div className="flex h-full flex-col justify-between rounded-md border border-zinc-200 bg-white p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-400 uppercase">
                        Private Chat Link
                      </span>
                      <span className="font-mono text-[9px] font-medium text-blue-600 uppercase">
                        Long-Lived 1:1
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 rounded-md border border-zinc-200 bg-zinc-50/70 px-2.5 py-1.5">
                      <div className="flex min-w-0 items-center gap-2">
                        <span
                          className={`size-1.5 shrink-0 rounded-full ${
                            purged ? "bg-red-600" : "bg-blue-600"
                          }`}
                        />
                        <span className="truncate text-[12.5px] font-medium tracking-tight text-zinc-900">
                          trytoku.xyz/dm/{activePeer.token}
                        </span>
                      </div>

                      <button
                        type="button"
                        data-sound="copy"
                        onClick={handleCopyToken}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 transition-colors duration-150 hover:border-zinc-300 hover:text-zinc-950 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <CopyIcon copied={copied} size={12} strokeWidth={2} />
                        <span>{copied ? "Copied" : "Copy"}</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 border-t border-dashed border-zinc-200 pt-2 text-[11px] font-medium text-zinc-500">
                      <span className="truncate">
                        Secret stays in URL #fragment
                      </span>
                      <span className="shrink-0 font-mono text-[9px] text-zinc-400 uppercase">
                        Saved locally
                      </span>
                    </div>
                  </div>
                ) : null}

                {connectMode === "random" ? (
                  <div className="flex h-full flex-col justify-between rounded-md border border-dashed border-zinc-300 bg-zinc-50/50 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[9.5px] font-semibold text-zinc-500 uppercase">
                        Anonymous 1:1 Match
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1.5 text-[10.5px] font-medium whitespace-nowrap text-blue-600">
                        <span className="size-1.5 rounded-full bg-blue-600" />
                        Identity hidden
                      </span>
                    </div>

                    <p className="text-[12px] leading-snug font-medium text-zinc-600">
                      Pairs two random users with one-time keys so both can talk
                      privately without sharing who they are.
                    </p>

                    <div className="flex items-center justify-between gap-2 border-t border-dashed border-zinc-200 pt-2">
                      <div className="flex min-w-0 items-center gap-1.5 text-[11.5px]">
                        <MiniIdenticon
                          pattern="a"
                          className="size-3.5 shrink-0"
                        />
                        <span className="shrink-0 font-semibold text-zinc-950">
                          {activePeer.name}
                        </span>
                        <span className="truncate text-zinc-500">
                          · {activePeer.topic}
                        </span>
                      </div>

                      <button
                        type="button"
                        data-sound="open"
                        disabled={matching}
                        onClick={handleRandomPair}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded border border-blue-600 bg-blue-600 px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-white transition-colors duration-150 hover:bg-blue-700 disabled:opacity-60"
                      >
                        <HugeiconsIcon
                          icon={RefreshIcon}
                          size={11}
                          strokeWidth={2}
                          className={matching ? "animate-spin" : ""}
                        />
                        {matching ? "Matching..." : "Next match"}
                      </button>
                    </div>
                  </div>
                ) : null}

                {connectMode === "pool" ? (
                  <div className="flex h-full flex-col overflow-hidden rounded-md border border-zinc-200 bg-white">
                    <div className="flex items-center justify-between border-b border-zinc-100 bg-zinc-50/70 px-3 py-1.5">
                      <span className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-500 uppercase">
                        Open Lobby Pool
                      </span>
                      <span className="font-mono text-[9px] font-medium text-emerald-600 uppercase">
                        20s Lease Dots
                      </span>
                    </div>

                    <div className="grid flex-1 grid-rows-3 divide-y divide-zinc-100">
                      {OPEN_LOBBY_POOL.map(peer => {
                        const selected = activePeer.id === peer.id;
                        return (
                          <div
                            key={peer.id}
                            className="flex items-center justify-between gap-2 px-3"
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className={`size-2 shrink-0 rounded-full ${
                                  peer.online ? "bg-emerald-500" : "bg-zinc-300"
                                }`}
                              />
                              <span className="shrink-0 text-[12px] font-semibold text-zinc-900">
                                {peer.name}
                              </span>
                              <span className="truncate text-[11.5px] font-medium text-zinc-500">
                                {peer.topic}
                              </span>
                            </div>
                            <button
                              type="button"
                              data-sound="select"
                              onClick={() => switchPeerSession(peer)}
                              className={`shrink-0 cursor-pointer rounded border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                                selected
                                  ? "border-blue-200 bg-blue-50 text-blue-700"
                                  : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-300 hover:bg-white hover:text-zinc-950"
                              }`}
                            >
                              {selected ? "Active" : "DM"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            <div className="grid grid-cols-[auto_1fr] items-stretch divide-x divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200 bg-white">
              <DualKeyBridgeFigure purged={purged} />

              <div className="flex min-w-0 flex-col justify-between gap-2 px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] font-semibold whitespace-nowrap text-zinc-400 uppercase">
                    Safety Code
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-medium whitespace-nowrap text-emerald-600">
                    <HugeiconsIcon
                      icon={Shield01Icon}
                      size={11}
                      strokeWidth={2}
                    />
                    {purged ? "Cleared" : "Verified"}
                  </span>
                </div>

                <div className="font-departure text-[10px] tracking-normal whitespace-nowrap text-zinc-900 tabular-nums sm:text-[10.5px]">
                  {purged ? (
                    <span className="text-zinc-400">-- -- · -- -- · -- --</span>
                  ) : (
                    <EncryptedText
                      key={activePeer.safetyCode}
                      text={activePeer.safetyCode}
                      revealDelayMs={38}
                      encryptedClassName="text-blue-600/75"
                      revealedClassName="text-zinc-900"
                    />
                  )}
                </div>

                <div className="flex min-w-0 items-center gap-2 border-t border-dashed border-zinc-200 pt-1.5 text-[11px] font-medium text-zinc-500">
                  <span className="inline-flex min-w-0 items-center gap-1 truncate">
                    <MiniIdenticon pattern="a" className="size-3.5 shrink-0" />
                    <span className="truncate">{activePeer.name}</span>
                  </span>
                  <span aria-hidden="true" className="shrink-0 text-zinc-300">
                    /
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1">
                    <MiniIdenticon pattern="b" className="size-3.5 shrink-0" />
                    Deep
                  </span>
                </div>
              </div>
            </div>

            <div>
              <span className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-400 uppercase">
                Send a Disappearing Message (15s)
              </span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {QUICK_SENDS.map(preset => (
                  <button
                    key={preset.label}
                    type="button"
                    data-sound="open"
                    onClick={() => appendTimedDrop(preset.text, preset.isSelf)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-red-200/80 bg-red-50/35 px-2.5 py-1 text-[11.5px] font-medium tracking-tight text-zinc-700 transition-colors duration-150 hover:border-red-300 hover:bg-red-50/70 hover:text-zinc-950 active:scale-[0.98]"
                  >
                    <HugeiconsIcon
                      icon={SendToMobileIcon}
                      size={11}
                      strokeWidth={2}
                      className="text-red-600"
                    />
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-zinc-200 pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-sound="select"
                aria-pressed={ghostMode}
                disabled={purged}
                onClick={() => setGhostMode(current => !current)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
                  ghostMode
                    ? "border-zinc-900 bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:text-zinc-950"
                }`}
              >
                <EyeIcon
                  closed={ghostMode}
                  size={13}
                  strokeWidth={2}
                  className={ghostMode ? "text-zinc-200" : "text-zinc-500"}
                />
                <span>{ghostMode ? "Ghost: On" : "Ghost: Off"}</span>
              </button>

              <button
                type="button"
                data-sound="select"
                aria-pressed={blackout}
                disabled={purged}
                onClick={() => setBlackout(current => !current)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-[11.5px] font-medium text-zinc-700 transition-colors duration-150 hover:border-zinc-300 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <LockIcon
                  unlocked={!blackout}
                  size={13}
                  strokeWidth={2}
                  className={blackout ? "text-amber-600" : "text-zinc-500"}
                />
                <span>{blackout ? "Show screen" : "Hide screen"}</span>
              </button>
            </div>

            {purged ? (
              <Button
                variant="outline"
                size="lg"
                data-sound="open"
                onClick={handleRestoreDemo}
                className="h-9 gap-1.5 px-3.5"
              >
                <HugeiconsIcon icon={RefreshIcon} size={13} strokeWidth={2} />
                <span className="tracking-tight">Restore demo</span>
              </Button>
            ) : (
              <Button
                variant="destructive"
                size="lg"
                data-sound="destructive"
                onClick={handlePurgeBoth}
                className="h-9 gap-1.5 px-3.5"
              >
                <HugeiconsIcon icon={Delete02Icon} size={13} strokeWidth={2} />
                <span className="tracking-tight">Clear both screens</span>
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-center bg-zinc-50/25 p-6 md:p-8">
          <SchematicWell className="p-4">
            <div className="flex items-center justify-between gap-2 border-b border-dashed border-zinc-300/80 pb-2.5">
              <span className="font-departure text-[10px] text-zinc-500 uppercase">
                {activePeer.anonymous ? "RANDOM 1:1 MATCH" : "PRIVATE 1:1 CHAT"}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-zinc-600">
                <span
                  className={`size-1.5 rounded-full ${
                    purged
                      ? "bg-red-600"
                      : blackout
                        ? "bg-amber-500"
                        : ghostMode
                          ? "border border-dashed border-zinc-500 bg-zinc-200"
                          : "bg-emerald-500"
                  }`}
                />
                {purged
                  ? "Session wiped"
                  : blackout
                    ? "Screen shielded"
                    : ghostMode
                      ? "Ghost mode · dot hidden"
                      : activePeer.online
                        ? "2 peers active"
                        : "1 peer offline"}
              </span>
            </div>

            <div className="relative mt-3.5 overflow-hidden rounded-md border border-zinc-200 bg-white p-4 shadow-[0_6px_22px_rgb(0_0_0/0.04)]">
              <div
                ref={beamContainerRef}
                className="relative flex items-center justify-between border-b border-zinc-100 pb-3"
              >
                <span
                  ref={peerRef}
                  className="relative z-10 inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-900"
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      activePeer.online ? "bg-emerald-500" : "bg-zinc-300"
                    }`}
                  />
                  <MiniIdenticon pattern="a" className="size-3.5" />
                  {activePeer.name}
                </span>

                <span
                  ref={relayRef}
                  className="relative z-10 rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-departure text-[9px] text-zinc-600 uppercase"
                >
                  {purged
                    ? "CLOSED"
                    : activePeer.anonymous
                      ? "BLIND"
                      : "PRIVATE"}
                </span>

                <span
                  ref={deepRef}
                  className="relative z-10 inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-900"
                >
                  <span
                    className={`size-1.5 rounded-full ${
                      ghostMode
                        ? "border border-zinc-400 bg-zinc-200"
                        : "bg-emerald-500"
                    }`}
                  />
                  Deep
                  <MiniIdenticon pattern="b" className="size-3.5" />
                </span>

                {!purged ? (
                  <>
                    <AnimatedBeam
                      containerRef={beamContainerRef}
                      fromRef={peerRef}
                      toRef={relayRef}
                      duration={2.4}
                      pathColor="#d4d4d8"
                      pathOpacity={0.75}
                      pathWidth={1.5}
                      gradientStartColor="#2563eb"
                      gradientStopColor="#10b981"
                    />
                    <AnimatedBeam
                      containerRef={beamContainerRef}
                      fromRef={deepRef}
                      toRef={relayRef}
                      reverse
                      duration={2.4}
                      delay={0.6}
                      pathColor="#d4d4d8"
                      pathOpacity={0.75}
                      pathWidth={1.5}
                      gradientStartColor="#10b981"
                      gradientStopColor="#2563eb"
                    />
                  </>
                ) : null}
              </div>

              <div className="relative mt-3 space-y-2">
                {purged ? (
                  <div className="flex min-h-[168px] flex-col items-center justify-center rounded-md border border-dashed border-zinc-200 bg-zinc-50/50 p-4 text-center">
                    <span className="font-mono text-[9.5px] font-semibold text-red-600 uppercase">
                      BOTH SCREENS CLEARED
                    </span>
                    <p className="mt-1.5 text-[12.5px] font-medium text-zinc-500">
                      All messages wiped from both devices.
                    </p>
                    <button
                      type="button"
                      data-sound="open"
                      onClick={handleRestoreDemo}
                      className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-800 hover:border-zinc-300 hover:text-zinc-950"
                    >
                      <HugeiconsIcon
                        icon={RefreshIcon}
                        size={11}
                        strokeWidth={2}
                      />
                      Restore demo
                    </button>
                  </div>
                ) : (
                  <>
                    {messages.map(msg => {
                      if (msg.whisper) {
                        return (
                          <div
                            key={msg.id}
                            className={`relative overflow-hidden rounded-md border border-dashed border-zinc-300 bg-zinc-50/60 p-2.5 transition-opacity duration-300 ${
                              msg.dissolving ? "opacity-0" : "opacity-100"
                            }`}
                          >
                            {msg.dissolving ? (
                              <DmDitherDissolveOverlay />
                            ) : null}
                            <div className="flex items-center justify-between gap-2">
                              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-zinc-700">
                                <MiniIdenticon pattern="a" className="size-3" />
                                {msg.sender}
                                <span className="font-mono text-[8.5px] font-medium text-amber-600 uppercase">
                                  HIDDEN NOTE
                                </span>
                              </span>
                              <button
                                type="button"
                                aria-pressed={revealed}
                                onClick={() => setRevealed(r => !r)}
                                className="inline-flex cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-0.5 text-[10.5px] font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950"
                              >
                                <EyeIcon
                                  closed={!revealed}
                                  size={12}
                                  strokeWidth={2}
                                />
                                <span>{revealed ? "Hide" : "Reveal"}</span>
                              </button>
                            </div>

                            <div className="mt-2 min-h-[22px]">
                              {revealed ? (
                                <p className="cm-reveal-in text-[12.5px] font-medium tracking-tight text-zinc-950">
                                  <CipherRevealText
                                    text={msg.text}
                                    durationMs={460}
                                  />
                                </p>
                              ) : (
                                <button
                                  type="button"
                                  aria-pressed={revealed}
                                  onClick={() => setRevealed(true)}
                                  className="flex w-full cursor-pointer items-center gap-1.5 rounded bg-zinc-200/70 px-2 py-1 text-left"
                                >
                                  <span className="cm-redacted-bar h-2 w-24 rounded-[2px] bg-zinc-300" />
                                  <span className="cm-redacted-bar h-2 w-14 rounded-[2px] bg-zinc-300/80" />
                                  <span className="ml-auto font-mono text-[8.5px] text-zinc-500 uppercase">
                                    TAP TO REVEAL
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      }

                      const total = msg.ttlTotal ?? 15;
                      const left = msg.secondsLeft ?? 0;
                      const dashOffset =
                        RING_CIRCUMFERENCE * (1 - Math.max(0, left) / total);

                      return (
                        <div
                          key={msg.id}
                          className={`relative overflow-hidden rounded-md border p-2.5 shadow-[0_1px_2px_rgb(220_38_38/0.04)] transition-all duration-300 ${
                            left <= 5
                              ? "border-red-300 bg-red-50/60"
                              : "border-red-200/90 bg-red-50/30"
                          } ${msg.dissolving ? "opacity-0" : "opacity-100"}`}
                        >
                          {msg.dissolving ? <DmDitherDissolveOverlay /> : null}
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-zinc-800">
                              <MiniIdenticon
                                pattern={msg.isSelf ? "b" : "a"}
                                className="size-3"
                              />
                              {msg.sender}
                              <span className="font-mono text-[8.5px] font-semibold text-red-600 uppercase">
                                AUTO-BURN
                              </span>
                            </span>

                            <div className="flex items-center gap-2">
                              <span className="inline-flex items-center gap-1 font-departure text-[9.5px] text-red-600 tabular-nums">
                                <svg
                                  viewBox="0 0 14 14"
                                  className="size-3.5 shrink-0"
                                  aria-hidden="true"
                                >
                                  <circle
                                    cx="7"
                                    cy="7"
                                    r="5"
                                    fill="none"
                                    stroke="#fee2e2"
                                    strokeWidth="1.5"
                                  />
                                  <circle
                                    cx="7"
                                    cy="7"
                                    r="5"
                                    fill="none"
                                    stroke="#dc2626"
                                    strokeWidth="1.5"
                                    strokeDasharray={RING_CIRCUMFERENCE}
                                    strokeDashoffset={dashOffset}
                                    strokeLinecap="round"
                                    transform="rotate(-90 7 7)"
                                    className="transition-[stroke-dashoffset] duration-700 ease-linear"
                                  />
                                </svg>
                                {String(left).padStart(2, "0")}s
                              </span>

                              <button
                                type="button"
                                data-sound="chirp"
                                onClick={() => handleBurnSingle(msg.id)}
                                className="cursor-pointer rounded border border-red-200 bg-white px-1.5 py-0.5 text-[9.5px] font-semibold text-red-600 transition-colors hover:border-red-300 hover:bg-red-50"
                              >
                                Burn
                              </button>
                            </div>
                          </div>

                          <p className="mt-1.5 text-[12.5px] font-medium tracking-tight text-zinc-900">
                            {msg.text}
                          </p>
                        </div>
                      );
                    })}

                    <form
                      onSubmit={handleDraftSubmit}
                      className="flex items-center gap-2 border-t border-zinc-100 pt-2.5"
                    >
                      <input
                        type="text"
                        maxLength={90}
                        value={draft}
                        onChange={event => setDraft(event.target.value)}
                        placeholder={
                          lastBurnedNote
                            ? "Burned · Write another..."
                            : "Write a 15s message..."
                        }
                        aria-label="Send a timed DM message"
                        className="min-w-0 flex-1 rounded border border-zinc-200 bg-zinc-50/60 px-2.5 py-1.5 text-[12px] font-medium text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-blue-600 focus:bg-white"
                      />
                      <button
                        type="submit"
                        data-sound="open"
                        disabled={!draft.trim()}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:text-zinc-950 disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        <HugeiconsIcon
                          icon={SendToMobileIcon}
                          size={11}
                          strokeWidth={2}
                          className="text-blue-600"
                        />
                        Send
                      </button>
                    </form>
                  </>
                )}
              </div>
              {blackout && !purged ? (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center rounded-md bg-white/92 p-6 text-center backdrop-blur-md">
                  <div className="inline-flex size-9 items-center justify-center rounded-md border border-amber-200 bg-amber-50/70 text-amber-600">
                    <LockIcon unlocked={false} size={17} strokeWidth={2} />
                  </div>
                  <p className="mt-3 font-mono text-[9.5px] font-semibold text-zinc-700 uppercase">
                    SCREEN HIDDEN
                  </p>
                  <p className="mt-1.5 max-w-[26ch] text-[12.5px] leading-relaxed font-medium text-zinc-500">
                    Messages blur automatically when you switch tabs.
                  </p>
                  <button
                    type="button"
                    data-sound="select"
                    onClick={() => setBlackout(false)}
                    className="mt-4 cursor-pointer rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-[11.5px] font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:text-zinc-950"
                  >
                    Show screen
                  </button>
                </div>
              ) : null}
            </div>
          </SchematicWell>
        </div>

        <GridCrosses />
      </div>
    </section>
  );
}
