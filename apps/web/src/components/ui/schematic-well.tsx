import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export function CornerMarker({ className }: { className: string }) {
  return (
    <svg
      viewBox="0 0 6 6"
      width="6"
      height="6"
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute z-10 text-zinc-400",
        className
      )}
      fill="none"
    >
      <rect
        x="0.5"
        y="0.5"
        width="5"
        height="5"
        fill="#ffffff"
        stroke="currentColor"
        strokeWidth="1"
      />
    </svg>
  );
}

/** Framed architectural CAD well with radial dot grid and hollow corner squares. */
export function SchematicWell({
  children,
  className,
  ariaHidden,
}: {
  children: ReactNode;
  className?: string;
  ariaHidden?: boolean;
}) {
  return (
    <div
      aria-hidden={ariaHidden}
      className={cn(
        "relative border border-zinc-200/90 bg-zinc-50/45 bg-[radial-gradient(rgb(161_161_170/0.22)_0.65px,transparent_0.65px)] bg-size-[12px_12px] p-3",
        className
      )}
    >
      <CornerMarker className="-top-[3.5px] -left-[3.5px]" />
      <CornerMarker className="-top-[3.5px] -right-[3.5px]" />
      <CornerMarker className="-bottom-[3.5px] -left-[3.5px]" />
      <CornerMarker className="-right-[3.5px] -bottom-[3.5px]" />
      {children}
    </div>
  );
}
