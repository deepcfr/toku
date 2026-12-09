import { Button } from "@/components/ui/button";
import { CornerFrame } from "@/components/ui/corner-frame";
import { PastelMailboxIcon } from "@/components/ui/pastel-icons";
import { ArrowRight02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Link } from "react-router-dom";
import GridCrosses from "../layout/GridCrosses";
import CipherLock from "./cipher-lock/CipherLock";

export default function Hero() {
  return (
    <section className="relative border-b-[0.5px] border-zinc-300/50 bg-white">
      <div className="grid grid-cols-1 items-center gap-8 px-6 py-12 md:grid-cols-[1.06fr_0.94fr] md:gap-5 md:px-10 md:py-16">
        <div className="min-w-0">
          {/* TODO: Verify encryption, zero-account, and browser key claims against packages/crypto and apps/api */}
          <p className="font-departure text-[10.5px] tracking-tight text-zinc-500 uppercase">
            Zero Accounts · Rooms · 1:1 DMs · Anon Inbox
          </p>

          <h1 className="mt-4 text-[34px] leading-[1.16] font-semibold tracking-tighter text-zinc-950 md:text-[38px]">
            <CornerFrame animate>Encrypted</CornerFrame> rooms, long-lived DMs,
            and anonymous inboxes.
          </h1>

          <p className="mt-4 max-w-[40ch] text-[15px] leading-relaxed font-medium text-zinc-500/95">
            No signup, no passwords. Start a timed group chat, a persistent 1:1
            DM with burning messages, or an anonymous /ask link.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-2">
            <Link to="/dashboard">
              <Button
                size="lg"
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
              <Button variant="outline" size="lg" className="h-10 gap-1.5 px-4">
                <PastelMailboxIcon size={15} />
                <span className="tracking-tighter">Claim inbox link</span>
              </Button>
            </Link>
          </div>
        </div>

        <div className="mx-auto w-full max-w-85 md:max-w-none">
          <CipherLock />
        </div>
      </div>

      <GridCrosses />
    </section>
  );
}
