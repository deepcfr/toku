import { Button } from "@/components/ui/button";
import { CornerFrame } from "@/components/ui/corner-frame";
import { ArrowRight02Icon, Key01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import GridCrosses from "../layout/GridCrosses";
import CipherLock from "./cipher-lock/CipherLock";

export default function Hero() {
  return (
    <section className="relative border-b-[0.5px] border-zinc-300/50 bg-white">
      <div className="grid grid-cols-1 items-center gap-8 px-6 py-12 md:grid-cols-[1.06fr_0.94fr] md:gap-5 md:px-10 md:py-16">
        <div className="min-w-0">
          <p className="font-mono text-[10px] font-semibold tracking-tight text-zinc-500 uppercase">
            E2EE · Ephemeral Rooms · No Accounts
          </p>

          {/* TODO: Verify encryption and browser keypair phrasing against packages/crypto */}
          <h1 className="mt-4 text-[34px] leading-[1.16] font-semibold tracking-tighter text-zinc-950 md:text-[38px]">
            <CornerFrame>Encrypted</CornerFrame> rooms that expire on schedule.
          </h1>

          <p className="mt-4 max-w-[38ch] text-[15px] leading-relaxed font-medium text-zinc-500/95">
            Create an identity keypair in your browser, share a room token, and
            exchange binary frames over WebSockets. Fixed lifespans never
            extend.
          </p>

          <div className="mt-7 flex flex-wrap items-center gap-2">
            <Button
              size="lg"
              className="h-10 gap-1 px-4 [--raise-bg:var(--color-blue-600)]"
            >
              <span className="tracking-tighter">Create a room</span>
              <HugeiconsIcon
                icon={ArrowRight02Icon}
                size={14}
                strokeWidth={2}
              />
            </Button>

            <Button variant="outline" size="lg" className="h-10 gap-1.5 px-4">
              <HugeiconsIcon icon={Key01Icon} size={14} strokeWidth={2} />
              <span className="tracking-tighter">Join with token</span>
            </Button>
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
