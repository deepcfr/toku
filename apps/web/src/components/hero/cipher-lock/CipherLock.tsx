import { useEffect, useRef, useState } from "react";
import { Dots, FaceText, Line, Solid } from "../../iso/draw";
import {
  BASE_ART,
  CARRIAGE_ART,
  DIAL_ART,
  frameOf,
  RIDER_ART,
  TRACK_BACK_ART,
  TRACK_FRONT_ART,
} from "./geometry";
import { HEIGHT, WIDTH } from "./view";

const PRESETS = [
  { id: "15m", label: "15m", level: 1 / 3 },
  { id: "1h", label: "1h", level: 2 / 3 },
  { id: "24h", label: "24h", level: 1 },
] as const;

type PresetId = (typeof PRESETS)[number]["id"];

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";
const DRAIN_RATE = 0.085;
const HOLD_LOCKED_SECONDS = 1.6;
const REWIND_SECONDS = 0.7;

const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);

export default function CipherLock() {
  const [preset, setPreset] = useState<PresetId>("1h");
  const [isExpired, setIsExpired] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const coilBackRef = useRef<SVGPathElement>(null);
  const coilFrontRef = useRef<SVGPathElement>(null);
  const carriageRef = useRef<SVGGElement>(null);
  const riderRef = useRef<SVGGElement>(null);
  const arcRef = useRef<SVGPathElement>(null);
  const needleRef = useRef<SVGPathElement>(null);
  const lampRef = useRef<SVGGElement>(null);

  const presetLevelRef = useRef<number>(PRESETS[1].level);
  const progressRef = useRef<number>(PRESETS[1].level);
  const modeRef = useRef<"drain" | "hold" | "rewind">("drain");
  const timerRef = useRef<number>(0);
  const rewindFromRef = useRef<number>(PRESETS[1].level);
  const pausedRef = useRef<boolean>(false);
  const expiredRef = useRef<boolean>(false);

  const initialFrame = frameOf(PRESETS[1].level);

  const applyFrame = (value: number) => {
    const frame = frameOf(value);
    coilBackRef.current?.setAttribute("d", frame.coilBack);
    coilFrontRef.current?.setAttribute("d", frame.coilFront);
    carriageRef.current?.setAttribute("transform", frame.carriageTransform);
    riderRef.current?.setAttribute("transform", frame.carriageTransform);
    arcRef.current?.setAttribute("d", frame.arc);
    if (needleRef.current) {
      needleRef.current.setAttribute("d", frame.needle);
      needleRef.current.setAttribute(
        "data-tone",
        frame.active ? "blue" : "lit"
      );
    }
    if (lampRef.current) {
      if (frame.active) lampRef.current.setAttribute("data-active", "");
      else lampRef.current.removeAttribute("data-active");
    }
    const nextExpired = !frame.active;
    if (nextExpired !== expiredRef.current) {
      expiredRef.current = nextExpired;
      setIsExpired(nextExpired);
    }
  };

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const motionQuery = window.matchMedia(REDUCED_MOTION_QUERY);
    let inView = false;
    let rafId = 0;
    let lastTime = 0;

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

        if (!pausedRef.current || modeRef.current === "rewind") {
          const mode = modeRef.current;
          if (mode === "drain") {
            const next = Math.max(0, progressRef.current - DRAIN_RATE * dt);
            progressRef.current = next;
            applyFrame(next);
            if (next === 0) {
              modeRef.current = "hold";
              timerRef.current = 0;
            }
          } else if (mode === "hold") {
            timerRef.current += dt;
            if (timerRef.current >= HOLD_LOCKED_SECONDS) {
              modeRef.current = "rewind";
              timerRef.current = 0;
              rewindFromRef.current = progressRef.current;
            }
          } else {
            timerRef.current += dt;
            const t = Math.min(1, timerRef.current / REWIND_SECONDS);
            const next =
              rewindFromRef.current +
              (presetLevelRef.current - rewindFromRef.current) *
                easeOutCubic(t);
            progressRef.current = next;
            applyFrame(next);
            if (t >= 1) {
              modeRef.current = "drain";
              timerRef.current = 0;
            }
          }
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
        progressRef.current = presetLevelRef.current;
        applyFrame(presetLevelRef.current);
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

  const selectPreset = (nextId: PresetId) => {
    const found = PRESETS.find(item => item.id === nextId);
    if (!found) return;
    setPreset(found.id);
    presetLevelRef.current = found.level;

    if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
      progressRef.current = found.level;
      applyFrame(found.level);
      return;
    }

    rewindFromRef.current = progressRef.current;
    modeRef.current = "rewind";
    timerRef.current = 0;
  };

  return (
    <div
      ref={stageRef}
      className="iso select-none"
      onMouseEnter={() => {
        pausedRef.current = true;
      }}
      onMouseLeave={() => {
        pausedRef.current = false;
      }}
    >
      <svg
        className="iso-svg"
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label="Isometric timed cipher lock demonstrating fixed room expiration without extension"
        focusable="false"
      >
        <g>
          {BASE_ART.feet.map((parts, index) => (
            <g key={index}>
              {parts.map((paths, part) => (
                <Solid
                  key={part}
                  paths={paths}
                  tone={part ? "mid" : "lo"}
                  crease="faint"
                />
              ))}
            </g>
          ))}
          <Solid paths={BASE_ART.slab} tone="mid" crease="faint" />
          <Line d={BASE_ART.groove} tone="lo" />
          <Line d={BASE_ART.screwRings} tone="lo" />
          <Dots points={BASE_ART.screws} size={0.5} tone="mid" />
          <Solid paths={BASE_ART.plate} tone="lo" crease="none" />
          <Line d={BASE_ART.plateLine} tone="faint" />
          <Line d={BASE_ART.plateRule} tone="lo" />
          <Dots points={BASE_ART.plateScrews} size={0.45} tone="mid" />
        </g>

        <g>
          <Solid paths={TRACK_BACK_ART.backRail} tone="mid" crease="faint" />
          <Dots points={TRACK_BACK_ART.backRailScrews} size={0.45} tone="mid" />
          <Solid paths={TRACK_BACK_ART.floor} tone="lo" crease="none" flat />
          <Line d={TRACK_BACK_ART.grid} tone="faint" />
          <Solid paths={TRACK_BACK_ART.stopL} tone="mid" crease="faint" />
          <Dots points={TRACK_BACK_ART.stopLScrews} size={0.45} tone="mid" />
          <Solid
            paths={TRACK_BACK_ART.bridgeBackPillar}
            tone="mid"
            crease="faint"
          />
          <Solid paths={TRACK_BACK_ART.rodBack} tone="mid" crease="none" />
          <path
            ref={coilBackRef}
            className="iso-line"
            data-tone="lo"
            d={initialFrame.coilBack}
          />
          <Solid paths={TRACK_BACK_ART.driveRod} tone="mid" crease="none" />
          <path
            ref={coilFrontRef}
            className="iso-line"
            data-tone="mid"
            d={initialFrame.coilFront}
          />
          <Solid paths={TRACK_BACK_ART.rodFront} tone="mid" crease="none" />
        </g>

        <g ref={carriageRef} transform={initialFrame.carriageTransform}>
          <Solid paths={CARRIAGE_ART.tongue} tone="hi" crease="faint" />
          <Line d={CARRIAGE_ART.tongueSlot} tone="lo" />
          <Solid paths={CARRIAGE_ART.plate} tone="hi" crease="faint" lit />
          <Line d={CARRIAGE_ART.groove} tone="faint" />
          {CARRIAGE_ART.bushes.map((paths, index) => (
            <Solid key={index} paths={paths} tone="mid" crease="faint" />
          ))}
          <Line d={CARRIAGE_ART.bushBores} tone="lo" />
          <Solid paths={CARRIAGE_ART.thumbBase} tone="mid" crease="faint" />
          <Solid paths={CARRIAGE_ART.thumbCap} tone="hi" crease="faint" />
          <Line d={CARRIAGE_ART.thumbRing} tone="lo" />
          <Dots points={CARRIAGE_ART.screws} size={0.45} tone="mid" />
        </g>

        <g>
          <Solid
            paths={TRACK_FRONT_ART.bridgeFrontPillar}
            tone="mid"
            crease="faint"
          />
          <Solid paths={TRACK_FRONT_ART.bridgeCap} tone="hi" crease="faint" />
          <Line d={TRACK_FRONT_ART.bridgeLine} tone="faint" />
          {TRACK_FRONT_ART.pinCollars.map((paths, index) => (
            <Solid key={index} paths={paths} tone="mid" crease="none" />
          ))}
          {TRACK_FRONT_ART.pinCaps.map((paths, index) => (
            <Solid key={index} paths={paths} tone="hi" crease="faint" />
          ))}
          <Solid paths={TRACK_FRONT_ART.stopR} tone="mid" crease="faint" />
          <Dots points={TRACK_FRONT_ART.stopRScrews} size={0.45} tone="mid" />
          <Line d={TRACK_FRONT_ART.rodEnds} tone="lo" />
          <Dots points={TRACK_FRONT_ART.rodNuts} size={0.5} tone="mid" />
          <Solid paths={TRACK_FRONT_ART.frontRail} tone="mid" crease="faint" />
          <Dots
            points={TRACK_FRONT_ART.frontRailScrews}
            size={0.45}
            tone="mid"
          />
          <Solid paths={TRACK_FRONT_ART.ruleStrip} tone="lo" crease="none" />
          <Line d={TRACK_FRONT_ART.ruleMinor} tone="lo" />
          <Line d={TRACK_FRONT_ART.ruleMajor} tone="mid" />
        </g>

        <g ref={riderRef} transform={initialFrame.carriageTransform}>
          <Solid paths={RIDER_ART.body} tone="hi" crease="faint" />
          <Line d={RIDER_ART.tick} tone="lit" />
        </g>

        <g>
          <Solid paths={DIAL_ART.coupling} tone="mid" crease="faint" />
          <Solid paths={DIAL_ART.clamp} tone="mid" crease="none" />
          <Solid paths={DIAL_ART.plinth} tone="lo" crease="faint" />
          <Dots points={DIAL_ART.plinthScrews} size={0.45} tone="mid" />
          <Solid paths={DIAL_ART.puckBase} tone="hi" crease="faint" />
          <Solid paths={DIAL_ART.puckTop} tone="hi" crease="faint" />
          <Line d={DIAL_ART.face} tone="faint" />
          <Line d={DIAL_ART.innerTrack} tone="faint" />
          <Line d={DIAL_ART.minor} tone="lo" />
          <Line d={DIAL_ART.major} tone="mid" />
          <Dots points={[DIAL_ART.zeroStop]} size={0.75} tone="hi" />
          <Dots points={DIAL_ART.detents} size={0.65} tone="blue" />
          <FaceText
            transform={DIAL_ART.label}
            size={3}
            tone="lo"
            anchor="middle"
          >
            TTL
          </FaceText>
          <path
            ref={arcRef}
            className="iso-line iso-arc"
            data-tone="blue"
            d={initialFrame.arc}
          />
          <path
            ref={needleRef}
            className="iso-line iso-needle"
            data-tone="blue"
            d={initialFrame.needle}
          />
          <Solid paths={DIAL_ART.hub} tone="hi" crease="none" />
          <Line d={DIAL_ART.hubRing} tone="lo" />
          <Solid paths={DIAL_ART.crownNeck} tone="mid" crease="faint" />
          <Solid paths={DIAL_ART.crownCap} tone="hi" crease="faint" />
          <g ref={lampRef} className="iso-lamp" data-active="">
            <Solid paths={DIAL_ART.statusLamp} tone="hi" crease="none" />
          </g>
        </g>
      </svg>

      <div className="mt-2 flex items-center justify-between border-t-[0.5px] border-zinc-200/80 pt-2.5 font-mono text-[11px] font-medium">
        <span className="inline-flex items-center gap-1.5 text-zinc-500">
          <span
            aria-hidden="true"
            className={
              isExpired
                ? "size-1.5 rounded-full bg-zinc-300 transition-colors"
                : "size-1.5 rounded-full bg-blue-600 transition-colors"
            }
          />
          {isExpired ? "LOCKED · EXPIRED" : `TTL · ${preset.toUpperCase()}`}
        </span>

        <div
          role="group"
          aria-label="Room lifespan presets"
          className="flex items-center gap-1"
        >
          {PRESETS.map(item => {
            const active = preset === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectPreset(item.id)}
                className={
                  active
                    ? "cursor-pointer rounded bg-zinc-950 px-1.5 py-0.5 text-white transition-colors"
                    : "cursor-pointer rounded px-1.5 py-0.5 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900"
                }
              >
                {item.label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
