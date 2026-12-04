import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

type CornerFrameSize = "sm" | "md";

const CORNER_OFFSETS: Record<CornerFrameSize, readonly string[]> = {
  sm: [
    "-top-[1.5px] -left-[1.5px]",
    "-top-[1.5px] -right-[1.5px]",
    "-right-[1.5px] -bottom-[1.5px]",
    "-bottom-[1.5px] -left-[1.5px]",
  ],
  md: [
    "-top-[2.5px] -left-[2.5px]",
    "-top-[2.5px] -right-[2.5px]",
    "-right-[2.5px] -bottom-[2.5px]",
    "-bottom-[2.5px] -left-[2.5px]",
  ],
};

const FRAME_SIZE_CLASSES: Record<CornerFrameSize, string> = {
  sm: "px-1 pt-0.5 pb-[3px]",
  md: "px-[0.15em] pt-[0.03em] pb-[0.18em]",
};

/** Inline accent frame with square corner handles for emphasizing key text or badges. */
export function CornerFrame({
  children,
  size = "md",
  className,
}: {
  children: ReactNode;
  size?: CornerFrameSize;
  className?: string;
}) {
  const handleSize = size === "sm" ? "size-0.5" : "size-1";

  return (
    <span
      className={cn(
        "relative inline-block border border-[#3074fe]/45 bg-[#3074fe]/10 leading-none",
        FRAME_SIZE_CLASSES[size],
        className
      )}
    >
      {children}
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
    </span>
  );
}
