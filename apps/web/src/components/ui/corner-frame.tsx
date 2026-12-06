import { cn } from "@/lib/utils";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

type CornerFrameSize = "xs" | "sm" | "md";
type CornerFrameVariant = "solid" | "dashed";
export type CornerFrameAnimation = boolean | "draw" | "snap" | "trace";

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const CORNER_OFFSETS: Record<CornerFrameSize, readonly string[]> = {
  xs: [
    "-top-[1.5px] -left-[1.5px]",
    "-top-[1.5px] -right-[1.5px]",
    "-right-[1.5px] -bottom-[1.5px]",
    "-bottom-[1.5px] -left-[1.5px]",
  ],
  sm: [
    "-top-[2px] -left-[2px]",
    "-top-[2px] -right-[2px]",
    "-right-[2px] -bottom-[2px]",
    "-bottom-[2px] -left-[2px]",
  ],
  md: [
    "-top-[2.5px] -left-[2.5px]",
    "-top-[2.5px] -right-[2.5px]",
    "-right-[2.5px] -bottom-[2.5px]",
    "-bottom-[2.5px] -left-[2.5px]",
  ],
};

const SNAP_VECTORS: readonly { x: string; y: string }[] = [
  { x: "-6px", y: "-6px" },
  { x: "6px", y: "-6px" },
  { x: "6px", y: "6px" },
  { x: "-6px", y: "6px" },
];

const FRAME_SIZE_CLASSES: Record<CornerFrameSize, string> = {
  xs: "px-1.5 py-[3px]",
  sm: "px-[0.15em] pt-[0.06em] pb-[0.22em]",
  md: "px-[0.15em] pt-[0.03em] pb-[0.18em]",
};

const HANDLE_SIZE_CLASSES: Record<CornerFrameSize, string> = {
  xs: "size-0.5",
  sm: "size-[3px]",
  md: "size-1",
};

const VARIANT_CLASSES: Record<CornerFrameVariant, string> = {
  solid: "border border-[#3074fe]/45 bg-[#3074fe]/10",
  dashed: "border border-dashed border-[#3074fe]/50 bg-[#3074fe]/[0.05]",
};

function CornerHandles({
  size,
  snap,
}: {
  size: CornerFrameSize;
  snap?: boolean;
}) {
  const handleSize = HANDLE_SIZE_CLASSES[size];

  return (
    <>
      {CORNER_OFFSETS[size].map((offset, index) => {
        const vector = SNAP_VECTORS[index];
        return (
          <span
            key={offset}
            aria-hidden="true"
            style={
              snap && vector
                ? ({
                    "--snap-x": vector.x,
                    "--snap-y": vector.y,
                  } as CSSProperties)
                : undefined
            }
            className={cn(
              "pointer-events-none absolute z-10 bg-[color-mix(in_oklab,#3074fe_25%,white)] shadow-[0_0_3px_rgb(48_116_254/0.3)] ring-1 ring-[#3074fe]",
              handleSize,
              offset,
              snap && "cf-snap-handle"
            )}
          />
        );
      })}
    </>
  );
}

const TRACE_CORNERS: readonly {
  origin: string;
  boxDelay: string;
}[] = [
  { origin: "top left", boxDelay: "1130ms" },
  { origin: "top right", boxDelay: "1468ms" },
  { origin: "bottom right", boxDelay: "1804ms" },
  { origin: "bottom left", boxDelay: "2140ms" },
];

function CursorGlyph({ size, className }: { size: number; className: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      fill="none"
      aria-hidden="true"
      className={cn("pointer-events-none", className)}
    >
      <path
        d="M2.2 1.8L13.2 7.2L8.4 8.7L6.3 13.4L2.2 1.8Z"
        fill="#18181b"
        stroke="#ffffff"
        strokeWidth="1.6"
        strokeLinejoin="round"
        paintOrder="stroke"
      />
    </svg>
  );
}

function CornerTraceHandles({ size }: { size: CornerFrameSize }) {
  const handleSize = HANDLE_SIZE_CLASSES[size];

  return (
    <>
      {CORNER_OFFSETS[size].map((offset, index) => {
        const spec = TRACE_CORNERS[index];
        if (!spec) return null;
        return (
          <span
            key={offset}
            aria-hidden="true"
            style={
              {
                transformOrigin: spec.origin,
                "--trace-box-delay": spec.boxDelay,
              } as CSSProperties
            }
            className={cn(
              "cf-trace-box pointer-events-none absolute z-10 bg-[color-mix(in_oklab,#3074fe_25%,white)] shadow-[0_0_3px_rgb(48_116_254/0.3)] ring-1 ring-[#3074fe]",
              handleSize,
              offset
            )}
          />
        );
      })}
    </>
  );
}

/** Inline accent frame with square corner handles for emphasizing key text or badges. */
export function CornerFrame({
  children,
  size = "md",
  variant = "solid",
  animate = false,
  className,
}: {
  children: ReactNode;
  size?: CornerFrameSize;
  variant?: CornerFrameVariant;
  animate?: CornerFrameAnimation;
  className?: string;
}) {
  const mode = animate === true ? "draw" : animate === false ? "none" : animate;
  const scrollTriggered = mode === "snap" || mode === "trace";
  const rootRef = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(
    () =>
      scrollTriggered &&
      typeof window !== "undefined" &&
      window.matchMedia(REDUCED_MOTION_QUERY).matches
  );

  useEffect(() => {
    if (!scrollTriggered || inView) return;

    const el = rootRef.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { threshold: 0.35, rootMargin: "0px 0px -8% 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [scrollTriggered, inView]);

  return (
    <span
      ref={rootRef}
      className={cn(
        "relative inline-block leading-none",
        mode === "none"
          ? VARIANT_CLASSES[variant]
          : "border border-transparent",
        FRAME_SIZE_CLASSES[size],
        className
      )}
    >
      {mode === "draw" ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -inset-px z-10"
        >
          <span
            className={cn(
              "cf-draw-rect pointer-events-none absolute top-0 left-0",
              VARIANT_CLASSES[variant]
            )}
          >
            <CornerHandles size={size} />
            <CursorGlyph
              size={13}
              className="cf-draw-cursor absolute top-full left-full z-20"
            />
          </span>
        </span>
      ) : null}

      {mode === "snap" ? (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -inset-px z-10",
            !inView && "opacity-0"
          )}
        >
          <span
            className={cn(
              "pointer-events-none absolute inset-0",
              VARIANT_CLASSES[variant],
              inView && "cf-snap-rect"
            )}
          >
            <CornerHandles size={size} snap={inView} />
          </span>
        </span>
      ) : null}

      {mode === "trace" ? (
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -inset-px z-10",
            !inView && "opacity-0"
          )}
        >
          {inView ? (
            <>
              <span
                className={cn(
                  "cf-trace-rect pointer-events-none absolute top-0 left-0",
                  VARIANT_CLASSES[variant]
                )}
              />
              <CornerTraceHandles size={size} />
              <CursorGlyph
                size={13}
                className="cf-trace-cursor absolute z-20"
              />
            </>
          ) : null}
        </span>
      ) : null}

      {children}

      {mode === "none" ? <CornerHandles size={size} /> : null}
    </span>
  );
}
