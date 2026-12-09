import {
  CornerFrame,
  type CornerFrameAnimation,
} from "@/components/ui/corner-frame";
import {
  PastelBoltIcon,
  PastelClockIcon,
  PastelLockIcon,
  PastelMailboxIcon,
  PastelMegaphoneIcon,
  PastelPlaneIcon,
  PastelShieldIcon,
  StatusShape,
} from "@/components/ui/pastel-icons";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import GridCrosses from "../layout/GridCrosses";
import {
  DirectMessageSchematic,
  InboxSchematic,
  RoomSchematic,
} from "./channel-modes/Schematics";

type SpecChip = {
  icon: ReactNode;
  label: string;
};

const INBOX_SPECS: readonly SpecChip[] = [
  { icon: <PastelShieldIcon size={12} active />, label: "Spam filter" },
  { icon: <StatusShape variant="timed" size={9} />, label: "Deletes on read" },
  { icon: <PastelMegaphoneIcon size={12} />, label: "Story cards" },
];

const DM_SPECS: readonly SpecChip[] = [
  { icon: <PastelBoltIcon size={12} />, label: "Random 1:1 & Pool" },
  { icon: <StatusShape variant="ghost" size={9} />, label: "Ghost mode" },
  { icon: <PastelShieldIcon size={12} active />, label: "Visual verify" },
];

const ROOM_SPECS: readonly SpecChip[] = [
  { icon: <PastelClockIcon size={12} />, label: "15m to 7d" },
  { icon: <PastelMegaphoneIcon size={12} />, label: "Open or private" },
  { icon: <PastelLockIcon size={12} />, label: "Password lock" },
];

function SpecTag({ icon, label }: SpecChip) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium tracking-tight text-zinc-600">
      {icon}
      {label}
    </span>
  );
}

function RoutePill({
  prefix,
  badge,
  frame = "dashed",
  accent,
  animate = false,
}: {
  prefix: string;
  badge: string;
  frame?: "solid" | "dashed";
  accent?: boolean;
  animate?: CornerFrameAnimation;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <CornerFrame
        size="xs"
        variant={frame}
        animate={animate}
        className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-tight text-zinc-900"
      >
        {accent ? <StatusShape variant="relay" pulse size={8} /> : null}
        {prefix}
      </CornerFrame>
      <span className="rounded border border-dashed border-zinc-300 px-1.5 py-0.5 font-mono text-[9.5px] font-medium text-zinc-500 uppercase">
        {badge}
      </span>
    </div>
  );
}

function ChannelLink({ href, label }: { href: string; label: string }) {
  return (
    <a
      href={href}
      className="group inline-flex items-center gap-1 text-[12px] font-medium tracking-tight text-zinc-950 transition-colors duration-150 hover:text-blue-600 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <span>{label}</span>
      <HugeiconsIcon
        icon={ArrowRight02Icon}
        size={12}
        strokeWidth={2}
        className="transition-transform duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none"
      />
    </a>
  );
}

export default function ChannelModes() {
  return (
    <section id="channels" aria-labelledby="channels-heading">
      <div className="relative border-b-[0.5px] border-zinc-300/50 bg-white px-6 py-8 md:px-10 md:py-10">
        <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="font-departure text-[10.5px] tracking-tight text-zinc-500 uppercase">
              Three Channels
            </p>
            <h2
              id="channels-heading"
              className="mt-2.5 text-[24px] leading-[1.14] font-semibold tracking-tighter text-zinc-950 md:text-[28px]"
            >
              Three ways to talk in{" "}
              <CornerFrame size="sm" variant="dashed" animate="snap">
                private.
              </CornerFrame>
            </h2>
          </div>

          <p className="max-w-[34ch] text-[13px] leading-relaxed font-medium text-zinc-500 md:text-right">
            Set up an anonymous link, chat one-on-one, or spin up a quick group.
          </p>
        </div>

        <GridCrosses />
      </div>

      {/* TODO: Verify inbox PoW, DM purge, and room TTL claims against packages/protocol, packages/crypto, and apps/api */}
      <div className="relative border-b-[0.5px] border-zinc-300/50 bg-white">
        <div className="grid grid-cols-1 items-center gap-6 p-6 md:grid-cols-[0.96fr_1.04fr] md:gap-8 md:p-8">
          <div className="min-w-0">
            <RoutePill
              prefix="trytoku.xyz/ask/:handle"
              badge="Public Link"
              frame="solid"
              accent
              animate="snap"
            />

            <div className="mt-4 flex items-center gap-2">
              <PastelMailboxIcon size={18} />
              <h3 className="text-[17px] font-semibold tracking-tight text-zinc-950">
                Anonymous Inbox
              </h3>
            </div>

            <p className="mt-2.5 max-w-[42ch] text-[13.5px] leading-relaxed font-medium text-zinc-500">
              Put one link in your bio for honest questions. Anyone can write to
              you without creating an account, spam gets filtered out, and clean
              replies export straight into Story cards.
            </p>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {INBOX_SPECS.map(spec => (
                <SpecTag key={spec.label} {...spec} />
              ))}
            </div>

            <div className="mt-4 flex items-center justify-between border-t border-dashed border-zinc-200/80 pt-3">
              <span className="text-[11.5px] font-medium text-zinc-400">
                No account to reply
              </span>
              <ChannelLink href="#inbox" label="Preview card flow" />
            </div>
          </div>

          <InboxSchematic />
        </div>

        <GridCrosses />
      </div>

      <div className="relative grid grid-cols-1 divide-y-[0.5px] divide-zinc-300/50 border-b-[0.5px] border-zinc-300/50 bg-white md:grid-cols-2 md:divide-x-[0.5px] md:divide-y-0">
        <div className="flex flex-col p-6 md:p-8">
          <RoutePill prefix="dm_<token>" badge="Private 1:1" frame="dashed" />

          <DirectMessageSchematic />

          <div className="flex items-center gap-2">
            <PastelPlaneIcon size={18} />
            <h3 className="text-[16px] font-semibold tracking-tight text-zinc-950">
              1:1 Direct Messages
            </h3>
          </div>

          <p className="mt-2 flex-1 text-[13.5px] leading-relaxed font-medium text-zinc-500">
            Pair with a random stranger in 1:1 match, pick an active peer from
            the open pool, or share a direct key. Past contacts stay on your
            dashboard with green active dots and ghost mode.
          </p>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {DM_SPECS.map(spec => (
              <SpecTag key={spec.label} {...spec} />
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-dashed border-zinc-200/80 pt-3">
            <span className="text-[11.5px] font-medium text-zinc-400">
              Long-lived · Clears anytime
            </span>
            <ChannelLink href="#direct-messages" label="Try live demo" />
          </div>
        </div>

        <div className="flex flex-col p-6 md:p-8">
          <RoutePill prefix="rm_<token>" badge="Group" frame="dashed" />

          <RoomSchematic />

          <div className="flex items-center gap-2">
            <PastelClockIcon size={18} />
            <h3 className="text-[16px] font-semibold tracking-tight text-zinc-950">
              Timed Group Rooms
            </h3>
          </div>

          <p className="mt-2 flex-1 text-[13.5px] leading-relaxed font-medium text-zinc-500">
            Open a private password-locked room or list it in the open lobby so
            anyone can join. Pick a 15m, 1h, 24h, or 7d timer upfront, and once
            time runs out, the whole chat disappears.
          </p>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {ROOM_SPECS.map(spec => (
              <SpecTag key={spec.label} {...spec} />
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between border-t border-dashed border-zinc-200/80 pt-3">
            <span className="text-[11.5px] font-medium text-zinc-400">
              Timers never extend
            </span>
            <ChannelLink href="#how-it-works" label="How timers work" />
          </div>
        </div>

        <GridCrosses />
      </div>
    </section>
  );
}
