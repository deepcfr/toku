import {
  SmoothTab,
  type SwipeTabItem,
} from "@/components/kokonutui/smooth-tab";
import GridCrosses from "@/components/layout/GridCrosses";
import { CornerFrame } from "@/components/ui/corner-frame";
import { Marquee } from "@/components/ui/marquee";
import { CopyIcon, LockIcon } from "@/components/ui/morphing-icons";
import { SchematicWell } from "@/components/ui/schematic-well";
import {
  Grid3X3Icon,
  RefreshIcon,
  Shield01Icon,
  SquareLock02Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useMemo, useRef, useState } from "react";
import {
  buildProtocolFrame,
  formatHexGrid,
  type ByteSpanKind,
  type InspectOpcode,
} from "./wire-inspector/wire-frames";
import { WireGateIsoFigure } from "./wire-inspector/wire-iso";

const WIRE_OPCODES_TAPE: readonly {
  code: string;
  name: string;
  dot: string;
}[] = [
  { code: "0x01", name: "JOIN_ROOM", dot: "bg-blue-600" },
  { code: "0x02", name: "LEAVE_ROOM", dot: "bg-zinc-400" },
  { code: "0x03", name: "CHAT_MESSAGE", dot: "bg-emerald-500" },
  { code: "0x04", name: "KEY_EXCHANGE", dot: "bg-amber-500" },
  { code: "0x05", name: "DELIVERY_ACK", dot: "bg-blue-500" },
  { code: "0x06", name: "PRESENCE_PING", dot: "bg-emerald-500" },
  { code: "0x07", name: "ROOM_STATE", dot: "bg-zinc-500" },
  { code: "0x08", name: "ERROR", dot: "bg-red-600" },
];

const OPCODE_BUTTONS: readonly {
  id: InspectOpcode;
  hex: string;
  label: string;
}[] = [
  { id: "chat", hex: "0x03", label: "CHAT" },
  { id: "key", hex: "0x04", label: "KEY" },
  { id: "ack", hex: "0x05", label: "ACK" },
  { id: "join", hex: "0x01", label: "JOIN" },
];

const SHORT_LABELS: Record<string, string> = {
  magic: "0xaa",
  type: "Type",
  header: "Header",
  iv: "12B IV",
  crypto: "Cipher+Tag",
  burn: "Burn",
};

const SPAN_CHIP_STYLES: Record<
  ByteSpanKind,
  { base: string; active: string; byte: string }
> = {
  magic: {
    base: "border-blue-200 bg-blue-50/70 text-blue-700",
    active: "border-blue-600 bg-blue-600 text-white",
    byte: "bg-blue-600 text-white font-semibold",
  },
  type: {
    base: "border-amber-200 bg-amber-50/70 text-amber-700",
    active: "border-amber-500 bg-amber-500 text-white",
    byte: "bg-amber-500 text-white font-semibold",
  },
  header: {
    base: "border-zinc-200 bg-zinc-50 text-zinc-700",
    active: "border-zinc-400 bg-zinc-200/80 text-zinc-950",
    byte: "bg-zinc-200 text-zinc-950 font-semibold",
  },
  iv: {
    base: "border-emerald-200 bg-emerald-50/70 text-emerald-700",
    active: "border-emerald-600 bg-emerald-600 text-white",
    byte: "bg-emerald-600 text-white",
  },
  crypto: {
    base: "border-blue-200/80 bg-zinc-50 text-blue-700",
    active: "border-blue-700 bg-blue-700 text-white",
    byte: "bg-blue-100 text-blue-900 font-semibold",
  },
  burn: {
    base: "border-red-200 bg-red-50/70 text-red-600",
    active: "border-red-600 bg-red-600 text-white",
    byte: "bg-red-600 text-white font-semibold",
  },
};

export default function WireInspector() {
  const [opcode, setOpcode] = useState<InspectOpcode>("chat");
  const [plaintext, setPlaintext] = useState("han r tui loru");
  const [burn, setBurn] = useState(true);
  const [ivSeed, setIvSeed] = useState(1);
  const [activeSpanId, setActiveSpanId] = useState<string | null>(null);
  const [copiedHex, setCopiedHex] = useState(false);

  const copyTimerRef = useRef(0);

  const frame = useMemo(
    () => buildProtocolFrame({ opcode, plaintext, burn, ivSeed }),
    [opcode, plaintext, burn, ivSeed]
  );

  const activeSpan = useMemo(
    () => frame.spans.find(span => span.id === activeSpanId) ?? null,
    [frame.spans, activeSpanId]
  );

  const handleCopyHex = () => {
    const hex = formatHexGrid(frame.bytes);
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(hex).catch(() => {});
    }
    window.clearTimeout(copyTimerRef.current);
    setCopiedHex(true);
    copyTimerRef.current = window.setTimeout(() => setCopiedHex(false), 1600);
  };

  const tabItems: readonly SwipeTabItem[] = [
    {
      id: "binary",
      title: "Binary Frame",
      icon: (
        <HugeiconsIcon
          icon={Grid3X3Icon}
          size={13}
          strokeWidth={2}
          aria-hidden="true"
        />
      ),
      content: (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 border-b border-dashed border-zinc-200 pb-2">
            <span className="font-departure text-[10.5px] text-zinc-700 uppercase tabular-nums">
              {frame.bytes.length} BYTES · UINT8ARRAY
            </span>
            <span className="text-[11px] font-medium text-zinc-400">
              Click field to highlight
            </span>
          </div>

          <div className="flex flex-wrap gap-1">
            {frame.spans.map(span => {
              const selected = activeSpan?.id === span.id;
              const palette = SPAN_CHIP_STYLES[span.kind];
              const shortLabel = SHORT_LABELS[span.id] ?? span.label;
              return (
                <button
                  key={span.id}
                  type="button"
                  data-sound="select"
                  onClick={() =>
                    setActiveSpanId(current =>
                      current === span.id ? null : span.id
                    )
                  }
                  className={`cursor-pointer rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-medium whitespace-nowrap transition-colors duration-150 ${
                    selected ? palette.active : palette.base
                  }`}
                >
                  {shortLabel}
                </button>
              );
            })}
          </div>

          <div
            aria-label="Encoded binary wire frame in hexadecimal"
            className="rounded border border-zinc-200 bg-zinc-50/75 p-2.5 font-departure text-[10.5px] leading-[1.65] tracking-wide tabular-nums"
          >
            <div className="flex flex-wrap gap-x-1 gap-y-0.5">
              {Array.from(frame.bytes).map((byte, index) => {
                const span = frame.spans.find(
                  s => index >= s.start && index < s.end
                );
                const isHighlighted =
                  activeSpan !== null &&
                  index >= activeSpan.start &&
                  index < activeSpan.end;
                const dimOthers = activeSpan !== null && !isHighlighted;
                const hex = byte.toString(16).padStart(2, "0");

                return (
                  <span
                    key={index}
                    title={
                      span
                        ? `Offset ${index}: ${span.label}`
                        : `Offset ${index}`
                    }
                    className={`rounded-[3px] px-1 transition-colors duration-150 ${
                      isHighlighted && span
                        ? SPAN_CHIP_STYLES[span.kind].byte
                        : dimOthers
                          ? "text-zinc-300"
                          : index === 0
                            ? "bg-blue-600 text-white"
                            : index === 1
                              ? "bg-amber-100 text-amber-800"
                              : "text-zinc-700"
                    }`}
                  >
                    {hex}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-zinc-500">
            <span className="min-w-0 truncate">
              {activeSpan
                ? `Bytes [${activeSpan.start}..${activeSpan.end - 1}] · ${activeSpan.label}`
                : frame.summary}
            </span>
            <button
              type="button"
              data-sound="copy"
              onClick={handleCopyHex}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-zinc-700 hover:border-zinc-300 hover:text-zinc-950"
            >
              <CopyIcon copied={copiedHex} size={12} strokeWidth={2} />
              <span>{copiedHex ? "Copied" : "Copy hex"}</span>
            </button>
          </div>
        </div>
      ),
    },
    {
      id: "boundary",
      title: "Trust Boundary",
      icon: (
        <HugeiconsIcon
          icon={Shield01Icon}
          size={13}
          strokeWidth={2}
          aria-hidden="true"
        />
      ),
      content: (
        <div className="space-y-3">
          <div className="rounded-md border border-emerald-200/80 bg-emerald-50/35 p-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9.5px] font-semibold text-emerald-700 uppercase">
                YOUR BROWSER · TRUSTED
              </span>
              <span className="size-1.5 rounded-full bg-emerald-500" />
            </div>
            <ul className="mt-2 space-y-1.5 text-[12px] font-medium text-zinc-700">
              <li className="flex items-center justify-between gap-2">
                <span>Private keys (Ed25519 / X25519)</span>
                <span className="shrink-0 font-mono text-[9.5px] text-emerald-700 uppercase">
                  LOCAL RAM
                </span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Plaintext message</span>
                <span className="truncate font-mono text-[10px] text-zinc-900">
                  &ldquo;{plaintext || "han r tui loru"}&rdquo;
                </span>
              </li>
            </ul>
          </div>

          <div className="flex items-center justify-center gap-2 font-mono text-[9px] font-semibold text-zinc-400 uppercase">
            <span className="h-px flex-1 border-t border-dashed border-zinc-300" />
            <LockIcon
              unlocked={false}
              size={12}
              strokeWidth={2}
              className="text-blue-600"
            />
            <span>0xaa BINARY BOUNDARY</span>
            <span className="h-px flex-1 border-t border-dashed border-zinc-300" />
          </div>

          <div className="rounded-md border border-zinc-200 bg-zinc-50/75 p-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9.5px] font-semibold text-zinc-500 uppercase">
                TOKU RELAY &amp; DB · BLIND
              </span>
              <span className="font-mono text-[9px] text-blue-600 uppercase">
                ZERO KEYS
              </span>
            </div>
            <ul className="mt-2 space-y-1.5 text-[12px] font-medium text-zinc-600">
              <li className="flex items-center justify-between gap-2">
                <span>Wire header + 12B IV</span>
                <span className="font-departure text-[10.5px] text-zinc-800">
                  0xaa{" "}
                  {opcode === "chat"
                    ? "0x03"
                    : opcode === "key"
                      ? "0x04"
                      : opcode === "ack"
                        ? "0x05"
                        : "0x01"}{" "}
                  ...
                </span>
              </li>
              <li className="flex items-center justify-between gap-2">
                <span>Stored payload</span>
                <span className="shrink-0 font-mono text-[9.5px] text-zinc-500 uppercase">
                  AES-GCM BYTES
                </span>
              </li>
            </ul>
          </div>
        </div>
      ),
    },
  ];

  return (
    <section id="wire-inspector" aria-labelledby="wire-heading">
      <div className="relative border-b-[0.5px] border-zinc-300/50 bg-white px-6 py-8 md:px-10 md:py-10">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-departure text-[10.5px] tracking-tight text-zinc-500 uppercase">
              04 / 0xaa Wire Protocol
            </p>
            <h2
              id="wire-heading"
              className="mt-2.5 text-[24px] leading-[1.14] font-semibold tracking-tighter text-zinc-950 md:text-[28px]"
            >
              Zero JSON on the wire.{" "}
              <CornerFrame size="sm" variant="dashed" animate="snap">
                Inspect
              </CornerFrame>{" "}
              every byte.
            </h2>
          </div>

          <p className="max-w-[38ch] text-[13px] leading-relaxed font-medium text-zinc-500 md:text-right">
            Every WebSocket frame starts with magic byte{" "}
            <span className="font-departure text-[12px] text-blue-600">
              0xaa
            </span>{" "}
            and carries compact binary bytes. Servers relay ciphertext without
            ever holding keys.
          </p>
        </div>

        <GridCrosses />
      </div>

      <div className="relative overflow-hidden border-b-[0.5px] border-zinc-300/50 bg-zinc-50/40">
        <Marquee
          pauseOnHover
          className="py-2.5 [--duration:28s] [--gap:0.75rem]"
        >
          {WIRE_OPCODES_TAPE.map(item => (
            <span
              key={item.code}
              className="inline-flex items-center gap-2 rounded border border-zinc-200/90 bg-white px-2.5 py-1 font-departure text-[10.5px] tracking-tight text-zinc-800 shadow-[0_1px_1px_rgb(0_0_0/0.02)]"
            >
              <span className={`size-1.5 rounded-full ${item.dot}`} />
              <span className="text-blue-600">{item.code}</span>
              <span>{item.name}</span>
            </span>
          ))}
        </Marquee>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-white to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-white to-transparent"
        />
      </div>

      {/* TODO: Verify AES-GCM IV/tag byte layout, X25519 key lengths, and blind relay persistence claims against packages/protocol, packages/crypto, and apps/api */}
      <div className="relative grid grid-cols-1 divide-y-[0.5px] divide-zinc-300/50 border-b-[0.5px] border-zinc-300/50 bg-white md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] md:divide-x-[0.5px] md:divide-y-0">
        <div className="flex min-w-0 flex-col justify-between gap-5 p-6 md:p-8">
          <div className="space-y-5">
            <div className="grid grid-cols-1 items-stretch divide-y divide-zinc-200/80 overflow-hidden rounded-md border border-zinc-200 bg-white sm:grid-cols-[112px_1fr] sm:divide-x sm:divide-y-0">
              <WireGateIsoFigure />

              <div className="flex min-w-0 flex-col justify-between gap-2 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] font-semibold text-zinc-400 uppercase">
                    Frame Gate
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-[10.5px] font-medium text-emerald-600">
                    <HugeiconsIcon
                      icon={SquareLock02Icon}
                      size={11}
                      strokeWidth={2}
                    />
                    Zero JSON
                  </span>
                </div>

                <div className="flex items-baseline gap-2">
                  <span className="font-departure text-[18px] leading-none text-blue-600">
                    0xaa
                  </span>
                  <span className="font-mono text-[10px] font-medium text-zinc-500 uppercase tabular-nums">
                    {frame.bytes.length} B Frame
                  </span>
                </div>

                <p className="border-t border-dashed border-zinc-200 pt-1.5 text-[11px] font-medium text-zinc-500">
                  Non-0xaa frames drop on arrival.
                </p>
              </div>
            </div>

            <div>
              <span className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-400 uppercase">
                Select Frame Opcode
              </span>
              <div
                role="group"
                aria-label="Binary protocol opcodes"
                className="mt-2 grid grid-cols-4 gap-1.5"
              >
                {OPCODE_BUTTONS.map(item => {
                  const active = opcode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      data-sound="select"
                      aria-pressed={active}
                      onClick={() => {
                        setOpcode(item.id);
                        setActiveSpanId(null);
                      }}
                      className={
                        active
                          ? "relative flex cursor-pointer flex-col items-center rounded-md border border-blue-600/80 bg-blue-50/45 px-2 py-2 text-zinc-950 shadow-[0_1px_2px_rgb(37_99_235/0.08)] transition-colors"
                          : "relative flex cursor-pointer flex-col items-center rounded-md border border-zinc-200 bg-white px-2 py-2 text-zinc-500 transition-colors hover:border-zinc-300 hover:bg-zinc-50/70 hover:text-zinc-900"
                      }
                    >
                      {active ? (
                        <span
                          aria-hidden="true"
                          className="absolute top-1.5 right-1.5 size-1 rounded-full bg-blue-600"
                        />
                      ) : null}
                      <span
                        className={`font-departure text-[11px] ${
                          active ? "text-blue-600" : "text-blue-600/75"
                        }`}
                      >
                        {item.hex}
                      </span>
                      <span
                        className={`mt-0.5 text-[10px] tracking-tight ${
                          active ? "font-semibold text-zinc-950" : "font-medium"
                        }`}
                      >
                        {item.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {opcode === "chat" ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="wire-plaintext-input"
                    className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-400 uppercase"
                  >
                    Plaintext (Browser Only)
                  </label>
                  <button
                    type="button"
                    data-sound="select"
                    aria-pressed={burn}
                    onClick={() => setBurn(current => !current)}
                    className={`shrink-0 cursor-pointer rounded border px-2 py-0.5 text-[10.5px] font-medium whitespace-nowrap transition-colors ${
                      burn
                        ? "border-red-200 bg-red-50/70 text-red-600"
                        : "border-zinc-200 bg-white text-zinc-500 hover:text-zinc-900"
                    }`}
                  >
                    Burn: {burn ? "1" : "0"}
                  </button>
                </div>

                <input
                  id="wire-plaintext-input"
                  type="text"
                  maxLength={32}
                  value={plaintext}
                  onChange={event => setPlaintext(event.target.value)}
                  placeholder="Type to encode binary bytes..."
                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-[13px] font-medium text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15"
                />
              </div>
            ) : (
              <div className="rounded-md border border-dashed border-zinc-200 bg-zinc-50/50 p-3 text-[12px] leading-relaxed font-medium text-zinc-600">
                {opcode === "key"
                  ? "Sends your 32-byte X25519 public key across the relay. Private keys never leave browser memory."
                  : opcode === "ack"
                    ? "Confirms delivery and evicts the queued offline message in O(1) via Redis HDEL without scanning."
                    : "Joins a room with your 32-byte public key and optional 32-byte passphrase hash."}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-dashed border-zinc-200 pt-4">
            <span className="truncate font-mono text-[9.5px] font-medium text-zinc-400 uppercase">
              @toku/protocol
            </span>

            <button
              type="button"
              data-sound="open"
              onClick={() => setIvSeed(s => s + 1)}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-[11.5px] font-medium whitespace-nowrap text-zinc-800 transition-colors hover:border-zinc-300 hover:text-zinc-950"
            >
              <HugeiconsIcon
                icon={RefreshIcon}
                size={12}
                strokeWidth={2}
                className="text-blue-600"
              />
              <span>Rotate IV</span>
            </button>
          </div>
        </div>

        <div className="flex min-w-0 flex-col justify-center bg-zinc-50/25 p-6 md:p-8">
          <SchematicWell className="min-w-0 p-4">
            <SmoothTab
              items={tabItems}
              label="Binary wire and trust inspector"
              className="min-w-0"
            />
          </SchematicWell>
        </div>

        <GridCrosses />
      </div>
    </section>
  );
}
