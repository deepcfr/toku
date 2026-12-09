import GridCrosses from "@/components/layout/GridCrosses";
import TokuLogo from "@/components/layout/TokuLogo";
import { Button } from "@/components/ui/button";
import { CornerFrame } from "@/components/ui/corner-frame";
import {
  PastelBoltIcon,
  PastelClockIcon,
  PastelMailboxIcon,
  PastelPlaneIcon,
} from "@/components/ui/pastel-icons";
import {
  ArrowRight02Icon,
  ArrowUpRight01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

interface QuickChannelCell {
  code: string;
  label: string;
  href: string;
  icon: ReactNode;
}

const QUICK_CHANNELS: readonly QuickChannelCell[] = [
  {
    code: "/ask",
    label: "Anonymous Inbox",
    href: "#inbox",
    icon: <PastelMailboxIcon size={14} />,
  },
  {
    code: "dm_",
    label: "1:1 Direct Chat",
    href: "#direct-messages",
    icon: <PastelPlaneIcon size={14} />,
  },
  {
    code: "rm_",
    label: "Ephemeral Room",
    href: "#channels",
    icon: <PastelClockIcon size={14} />,
  },
  {
    code: "0xaa",
    label: "Wire Inspector",
    href: "#wire-inspector",
    icon: <PastelBoltIcon size={14} />,
  },
];

const FOOTER_COLUMNS: readonly {
  heading: string;
  links: readonly { label: string; href: string; external?: boolean }[];
}[] = [
  {
    heading: "Channels",
    links: [
      { label: "Anonymous Inbox", href: "#inbox" },
      { label: "1:1 Direct Messages", href: "#direct-messages" },
      { label: "Ephemeral Rooms", href: "#channels" },
    ],
  },
  {
    heading: "Protocol",
    links: [
      { label: "How It Works", href: "#how-it-works" },
      { label: "0xaa Wire Spec", href: "#wire-inspector" },
      {
        label: "GitHub",
        href: "https://github.com/deepcfr/toku",
        external: true,
      },
    ],
  },
  {
    heading: "Guarantees",
    links: [
      { label: "Zero Accounts", href: "#how-it-works" },
      { label: "Browser-Only Keys", href: "#wire-inspector" },
      { label: "Fixed Session TTL", href: "#channels" },
    ],
  },
];

function WordmarkBand() {
  return (
    <div className="relative overflow-hidden bg-white bg-[radial-gradient(rgb(161_161_170/0.18)_0.65px,transparent_0.65px)] bg-size-[12px_12px] px-6 py-10 select-none md:px-10 md:py-14">
      <div className="flex flex-col items-center justify-center gap-3 text-center">
        <p className="font-departure text-[clamp(2rem,8.4vw,4.35rem)] leading-none tracking-tight whitespace-nowrap text-zinc-950">
          trytoku
          <CornerFrame size="md" variant="dashed" animate="trace">
            <span className="text-blue-600">.xyz</span>
          </CornerFrame>
        </p>

        <span className="font-departure text-[9.5px] tracking-wide text-zinc-400 uppercase">
          0xaa Binary Wire · Zero-Knowledge Relay
        </span>
      </div>
    </div>
  );
}

export default function ClosingFooter() {
  return (
    <footer aria-label="Closing call to action and site footer">
      <div className="relative grid grid-cols-1 divide-y-[0.5px] divide-zinc-300/50 border-b-[0.5px] border-zinc-300/50 bg-white md:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)] md:divide-x-[0.5px] md:divide-y-0">
        <div className="flex flex-col justify-between gap-6 p-6 md:p-10">
          <div>
            <p className="font-departure text-[10.5px] tracking-tight text-zinc-500 uppercase">
              05 / Start A Session
            </p>
            <h2 className="mt-2.5 text-[24px] leading-[1.14] font-semibold tracking-tighter text-zinc-950 md:text-[28px]">
              Say it cleanly.{" "}
              <CornerFrame size="sm" variant="solid" animate="snap">
                Leave
              </CornerFrame>{" "}
              no trace behind.
            </h2>
            <p className="mt-3 max-w-[38ch] text-[13.5px] leading-relaxed font-medium text-zinc-500">
              No accounts, no saved passwords, no server-readable plaintext.
              Open a private room, 1:1 DM, or /ask inbox directly from your
              browser.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link to="/dashboard">
              <Button
                type="button"
                size="lg"
                data-sound="open"
                className="h-10 gap-1 px-4 [--raise-bg:var(--color-blue-600)]"
              >
                <span className="tracking-tighter">Start a session</span>
                <HugeiconsIcon
                  icon={ArrowRight02Icon}
                  size={14}
                  strokeWidth={2}
                />
              </Button>
            </Link>

            <Link to="/dashboard?tab=inbox">
              <Button
                type="button"
                variant="outline"
                size="lg"
                data-sound="select"
                className="h-10 gap-1.5 px-4"
              >
                <PastelMailboxIcon size={15} />
                <span className="tracking-tighter">Claim inbox link</span>
              </Button>
            </Link>
          </div>
        </div>

        <div className="flex min-w-0 flex-col divide-y-[0.5px] divide-zinc-300/50">
          <div className="grid flex-1 grid-cols-2">
            {QUICK_CHANNELS.map((cell, index) => (
              <a
                key={cell.code}
                href={cell.href}
                data-sound="select"
                className={`group flex flex-col justify-between gap-4 border-zinc-300/50 p-4 transition-colors duration-150 hover:bg-zinc-50/80 focus-visible:bg-zinc-50 focus-visible:outline-none sm:p-5 ${
                  index % 2 === 0 ? "border-r-[0.5px]" : ""
                } ${index < 2 ? "border-b-[0.5px]" : ""}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-departure text-[11px] text-zinc-800">
                    {cell.icon}
                    {cell.code}
                  </span>
                  <HugeiconsIcon
                    icon={ArrowRight02Icon}
                    size={13}
                    strokeWidth={2}
                    className="text-zinc-400 transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:text-zinc-900 motion-reduce:transition-none"
                  />
                </div>
                <span className="text-[13px] font-medium tracking-tight text-zinc-900">
                  {cell.label}
                </span>
              </a>
            ))}
          </div>

          <a
            href="https://github.com/deepcfr/toku"
            target="_blank"
            rel="noreferrer"
            data-sound="open"
            className="group flex items-center justify-between gap-3 bg-zinc-50/40 px-5 py-4 transition-colors duration-150 hover:bg-zinc-50 focus-visible:outline-none"
          >
            <div className="flex items-center gap-2">
              <span className="font-mono text-[10px] font-semibold text-zinc-500 uppercase">
                Audit Crypto &amp; Protocol
              </span>
              <span className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-departure text-[9px] text-blue-600 uppercase">
                MIT
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-zinc-700 group-hover:text-zinc-950">
              <span>View source</span>
              <HugeiconsIcon
                icon={ArrowUpRight01Icon}
                size={13}
                strokeWidth={2}
                className="transition-transform duration-150 ease-out group-hover:translate-x-0.5 group-hover:-translate-y-0.5 motion-reduce:transition-none"
              />
            </span>
          </a>
        </div>

        <GridCrosses />
      </div>

      <div className="relative border-b-[0.5px] border-zinc-300/50 bg-white px-6 py-8 md:px-10 md:py-10">
        <div className="flex flex-col justify-between gap-8 md:flex-row">
          <div className="max-w-[26ch]">
            <TokuLogo />
            <p className="mt-3 text-[13px] leading-relaxed font-medium text-zinc-500">
              Zero-knowledge ephemeral rooms, 1:1 DMs, and anonymous inboxes.
            </p>
          </div>

          <nav
            aria-label="Footer navigation"
            className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 sm:gap-x-10"
          >
            {FOOTER_COLUMNS.map(column => (
              <div key={column.heading}>
                <p className="font-mono text-[9.5px] font-semibold tracking-tight text-zinc-400 uppercase">
                  {column.heading}
                </p>
                <ul className="mt-3 space-y-2">
                  {column.links.map(link => (
                    <li key={link.label}>
                      <a
                        href={link.href}
                        target={link.external ? "_blank" : undefined}
                        rel={link.external ? "noreferrer" : undefined}
                        className="inline-flex items-center gap-1 text-[12.5px] font-medium text-zinc-600 transition-colors duration-150 hover:text-zinc-950 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
                      >
                        <span>{link.label}</span>
                        {link.external ? (
                          <HugeiconsIcon
                            icon={ArrowUpRight01Icon}
                            size={11}
                            strokeWidth={2}
                            className="text-zinc-400"
                          />
                        ) : null}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>

        <GridCrosses />
      </div>

      <div className="relative border-b-[0.5px] border-zinc-300/50 bg-white">
        <WordmarkBand />
        <GridCrosses />
      </div>

      <div className="relative flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b-[0.5px] border-zinc-300/50 bg-zinc-50/40 px-6 py-4 md:px-10">
        <span className="text-[11.5px] font-medium text-zinc-500">
          © 2026 trytoku.xyz · Made with{" "}
          <span aria-label="love" role="img">
            ❤️
          </span>{" "}
          by{" "}
          <a
            href="https://github.com/deepcfr"
            target="_blank"
            rel="noreferrer"
            className="text-zinc-900 underline decoration-zinc-300 underline-offset-3 transition-colors duration-150 hover:text-blue-600 hover:decoration-blue-600"
          >
            deepcfr
          </a>
        </span>

        <span className="inline-flex items-center gap-2 font-departure text-[10px] text-zinc-700 uppercase">
          <span className="size-1.5 rounded-full bg-emerald-500" />
          Zero Plaintext On Relay
        </span>
      </div>

      <div aria-hidden="true" className="h-16 bg-white" />
    </footer>
  );
}
