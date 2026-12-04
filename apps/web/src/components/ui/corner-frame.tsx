import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

type CornerFrameSize = "xs" | "sm" | "md";
type CornerFrameVariant = "solid" | "dashed";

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

function CornerHandles({ size }: { size: CornerFrameSize }) {
  const handleSize = HANDLE_SIZE_CLASSES[size];

  return (
    <>
      {CORNER_OFFSETS[size].map(offset => (
        <span
          key={offset}
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute z-10 bg-[color-mix(in_oklab,#3074fe_25%,white)] shadow-[0_0_3px_rgb(48_116_254/0.3)] ring-1 ring-[#3074fe]",
            handleSize,
            offset
          )}
        />
      ))}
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
  animate?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "relative inline-block leading-none",
        animate ? "border border-transparent" : VARIANT_CLASSES[variant],
        FRAME_SIZE_CLASSES[size],
        className
      )}
    >
      <span className={animate ? "relative z-0" : undefined}>{children}</span>

      {animate ? (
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
            <svg
              viewBox="0 0 16 16"
              width="13"
              height="13"
              fill="none"
              className="cf-draw-cursor pointer-events-none absolute top-full left-full z-20"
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
          </span>
        </span>
      ) : (
        <CornerHandles size={size} />
      )}
    </span>
  );
}
