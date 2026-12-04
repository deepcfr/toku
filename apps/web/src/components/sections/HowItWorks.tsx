import {
  useEffect,
  useId,
  useRef,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { Dots, Line, Solid } from "../iso/draw";
import GridCrosses from "../layout/GridCrosses";
import {
  IDENTITY_ART,
  MINI_HEIGHT,
  MINI_WIDTH,
  TTL_ART,
  ttlFrameOf,
  WIRE_ART,
} from "./how-it-works/figures";

function MiniStage({
  label,
  stageRef,
  children,
}: {
  label: string;
  stageRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}) {
  return (
    <div
      ref={stageRef}
      className="iso my-5 flex h-28 items-center justify-center"
    >
      <svg
        className="iso-svg max-w-42"
        viewBox={`0 0 ${MINI_WIDTH} ${MINI_HEIGHT}`}
        role="img"
        aria-label={label}
        focusable="false"
      >
        {children}
      </svg>
    </div>
  );
}

function IdentityFigure() {
  const baseId = useId();

  return (
    <MiniStage label="Isometric key-pin block representing browser-generated Ed25519 and X25519 identity keys">
      <defs>
        {IDENTITY_ART.pins.map((pin, index) => (
          <clipPath key={index} id={`${baseId}-pin-${index}`}>
            <path d={pin.clip} />
          </clipPath>
        ))}
      </defs>
      <Solid paths={IDENTITY_ART.base} tone="mid" crease="faint" />
      <Line d={IDENTITY_ART.groove} tone="lo" />
      <Dots points={IDENTITY_ART.screws} size={0.5} tone="mid" />
      <Solid paths={IDENTITY_ART.block} tone="hi" crease="faint" />
      <Line d={IDENTITY_ART.slot} tone="faint" />
      {IDENTITY_ART.pins.map((pin, index) => (
        <g key={index}>
          <Solid paths={pin.collar} tone="mid" crease="none" />
          <Line d={pin.bore} tone="lo" />
          <g clipPath={`url(#${baseId}-pin-${index})`}>
            <g
              className="iso-pin"
              style={
                {
                  "--pin-lift": `${pin.liftPx}px`,
                  animationDelay: `${pin.delayMs}ms`,
                } as CSSProperties
              }
            >
              <Solid
                paths={pin.cap}
                tone="hi"
                crease="faint"
                accent={pin.accent}
              />
            </g>
          </g>
        </g>
      ))}
    </MiniStage>
  );
}

function WireFigure() {
  return (
    <MiniStage label="Isometric sealed cartridge riding on rails representing 0xaa binary WebSocket frames">
      <Solid paths={WIRE_ART.base} tone="mid" crease="faint" />
      <Line d={WIRE_ART.groove} tone="lo" />
      <Line d={WIRE_ART.trackLine} tone="faint" />
      <Dots points={WIRE_ART.screws} size={0.5} tone="mid" />
      <Solid paths={WIRE_ART.stopL} tone="mid" crease="faint" />
      <Solid paths={WIRE_ART.backRail} tone="mid" crease="faint" />
      <g
        className="iso-wire-shuttle"
        style={
          {
            "--wire-x": `${WIRE_ART.travelX}px`,
            "--wire-y": `${WIRE_ART.travelY}px`,
          } as CSSProperties
        }
      >
        <Solid paths={WIRE_ART.cartridge} tone="hi" crease="faint" lit />
        <Line d={WIRE_ART.cartridgeSeam} tone="faint" />
        <Solid paths={WIRE_ART.header} tone="hi" crease="none" accent="blue" />
      </g>
      <Solid paths={WIRE_ART.frontRail} tone="mid" crease="faint" />
      <Solid paths={WIRE_ART.stopR} tone="mid" crease="faint" />
    </MiniStage>
  );
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const TTL_SWEEP_SECONDS = 1.6;
const TTL_LOCKED_SECONDS = 0.65;
const TTL_RESET_SECONDS = 0.85;
const TTL_OPEN_SECONDS = 0.5;
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

function ExpiryFigure() {
  const stageRef = useRef<HTMLDivElement>(null);
  const coilBackRef = useRef<SVGPathElement>(null);
  const coilFrontRef = useRef<SVGPathElement>(null);
  const gateRef = useRef<SVGGElement>(null);
  const riderRef = useRef<SVGGElement>(null);
  const pinRef = useRef<SVGGElement>(null);

  const initialFrame = ttlFrameOf(0);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const motionQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    let inView = false;
    let rafId = 0;
    let lastTime = 0;
    let phase: "sweep" | "locked" | "reset" | "open" = "sweep";
    let elapsed = 0;

    const apply = (progress: number) => {
      const frame = ttlFrameOf(progress);
      coilBackRef.current?.setAttribute("d", frame.coilBack);
      coilFrontRef.current?.setAttribute("d", frame.coilFront);
      gateRef.current?.setAttribute("transform", frame.gateTransform);
      riderRef.current?.setAttribute("transform", frame.gateTransform);
      const pinSolid = pinRef.current?.firstElementChild;
      if (pinSolid) {
        if (frame.active) pinSolid.setAttribute("data-accent", "blue");
        else pinSolid.removeAttribute("data-accent");
      }
    };

    const stop = () => {
      cancelAnimationFrame(rafId);
      rafId = 0;
      lastTime = 0;
    };

    const start = () => {
      if (rafId || !inView || motionQuery.matches) return;
      const tick = (now: number) => {
        const dt = lastTime
          ? Math.min((now - lastTime) / 1000, 1 / 30)
          : 1 / 60;
        lastTime = now;
        elapsed += dt;

        if (phase === "sweep") {
          const t = Math.min(1, elapsed / TTL_SWEEP_SECONDS);
          apply(easeInOutCubic(t));
          if (t >= 1) {
            phase = "locked";
            elapsed = 0;
          }
        } else if (phase === "locked") {
          if (elapsed >= TTL_LOCKED_SECONDS) {
            phase = "reset";
            elapsed = 0;
          }
        } else if (phase === "reset") {
          const t = Math.min(1, elapsed / TTL_RESET_SECONDS);
          apply(1 - easeOutCubic(t));
          if (t >= 1) {
            phase = "open";
            elapsed = 0;
          }
        } else if (elapsed >= TTL_OPEN_SECONDS) {
          phase = "sweep";
          elapsed = 0;
        }

        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      entries => {
        inView = Boolean(entries.at(-1)?.isIntersecting);
        if (inView && !motionQuery.matches) start();
        else stop();
      },
      { rootMargin: "80px 0px" }
    );
    observer.observe(stage);

    const onMotionChange = () => {
      if (motionQuery.matches) {
        stop();
        apply(0);
      } else if (inView) {
        start();
      }
    };
    motionQuery.addEventListener("change", onMotionChange);

    return () => {
      stop();
      observer.disconnect();
      motionQuery.removeEventListener("change", onMotionChange);
    };
  }, []);

  return (
    <MiniStage
      stageRef={stageRef}
      label="Isometric mechanical cutoff gate representing fixed non-extending session expiration"
    >
      <Solid paths={TTL_ART.base} tone="mid" crease="faint" />
      <Line d={TTL_ART.groove} tone="lo" />
      <Solid paths={TTL_ART.floor} tone="lo" crease="none" flat />
      <Solid paths={TTL_ART.backRail} tone="mid" crease="faint" />
      <Solid paths={TTL_ART.backStop} tone="mid" crease="faint" />
      <path
        ref={coilBackRef}
        className="iso-line"
        data-tone="lo"
        d={initialFrame.coilBack}
      />
      <Solid paths={TTL_ART.driveRod} tone="mid" crease="none" />
      <path
        ref={coilFrontRef}
        className="iso-line"
        data-tone="mid"
        d={initialFrame.coilFront}
      />
      <g ref={gateRef} transform={initialFrame.gateTransform}>
        <Solid paths={TTL_ART.gate} tone="hi" crease="faint" lit />
        <Solid paths={TTL_ART.gateRidge} tone="hi" crease="faint" />
      </g>
      <Solid paths={TTL_ART.strikeWall} tone="mid" crease="faint" />
      <g ref={pinRef}>
        <Solid paths={TTL_ART.stopPin} tone="hi" crease="none" accent="blue" />
      </g>
      <Solid paths={TTL_ART.frontRail} tone="mid" crease="faint" />
      <Line d={TTL_ART.ticksMinor} tone="lo" />
      <Line d={TTL_ART.ticksMajor} tone="mid" />
      <g ref={riderRef} transform={initialFrame.gateTransform}>
        <Solid paths={TTL_ART.riderBody} tone="hi" crease="faint" />
        <Line d={TTL_ART.riderTick} tone="lit" />
      </g>
    </MiniStage>
  );
}

const STEPS = [
  {
    num: "01 / Identity",
    title: "Browser-only keypair",
    body: "Generates an Ed25519 and X25519 keypair locally. Only your key hash is shared, with no accounts.",
    figure: <IdentityFigure />,
  },
  {
    num: "02 / Binary Wire",
    title: "Sealed binary frames",
    body: "Payloads encrypt via AES-GCM with a 12-byte IV and 16-byte auth tag inside 0xaa binary frames. Zero JSON hits the wire.",
    figure: <WireFigure />,
  },
  {
    num: "03 / Fixed TTL",
    title: "Strict expiration",
    body: "Rooms and DMs lock to 15m, 1h, or 24h on creation. Activity never extends the clock, and expired state deletes at zero.",
    figure: <ExpiryFigure />,
  },
] as const;

export default function HowItWorks() {
  return (
    <section id="how-it-works" aria-labelledby="how-it-works-heading">
      <div className="relative border-b-[0.5px] border-zinc-300/50 bg-white px-6 py-8 md:px-10 md:py-10">
        <p className="font-mono text-[10px] font-semibold tracking-tight text-zinc-500 uppercase">
          How It Works
        </p>
        <h2
          id="how-it-works-heading"
          className="mt-2.5 text-[24px] leading-[1.14] font-semibold tracking-tighter text-zinc-950 md:text-[28px]"
        >
          Keys stay local. Servers read nothing.
        </h2>
        <GridCrosses />
      </div>

      {/* TODO: Verify client keypair, AES-GCM framing, and TTL cascade-delete claims against packages/crypto, packages/protocol, and packages/db */}
      <div className="relative grid grid-cols-1 divide-y-[0.5px] divide-zinc-300/50 border-b-[0.5px] border-zinc-300/50 bg-white md:grid-cols-3 md:divide-x-[0.5px] md:divide-y-0">
        {STEPS.map(step => (
          <div key={step.num} className="flex flex-col p-6 md:p-7">
            <p className="font-mono text-[10px] font-semibold tracking-tight text-zinc-400 uppercase">
              {step.num}
            </p>
            {step.figure}
            <h3 className="text-[15px] font-semibold tracking-tight text-zinc-950">
              {step.title}
            </h3>
            <p className="mt-1.5 text-[13.5px] leading-relaxed font-medium text-zinc-500">
              {step.body}
            </p>
          </div>
        ))}
        <GridCrosses />
      </div>
    </section>
  );
}
