import { EyeIcon } from "@/components/ui/morphing-icons";
import { StatusDot } from "@/components/ui/status-dot";
import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  title?: string;
  activeClassName?: string;
}

/** Accessible bordered CAD segmented control with unambiguous visible states. */
export function SegmentedSwitch<T extends string>({
  ariaLabel,
  prefixLabel,
  value,
  options,
  disabled = false,
  onChange,
  className,
}: {
  ariaLabel: string;
  prefixLabel?: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  disabled?: boolean;
  onChange: (nextValue: T) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "inline-flex h-8 items-center rounded-md border border-zinc-200 bg-zinc-100/75 p-0.5",
        disabled && "opacity-65",
        className
      )}
    >
      {prefixLabel ? (
        <span className="mr-0.5 border-r border-zinc-200/90 px-2 font-departure text-[9.5px] tracking-tight text-zinc-500 uppercase select-none">
          {prefixLabel}
        </span>
      ) : null}

      {options.map(option => {
        const active = option.value === value;
        const itemDisabled = disabled || Boolean(option.disabled);

        return (
          <button
            key={option.value}
            type="button"
            disabled={itemDisabled}
            aria-pressed={active}
            title={option.title}
            data-sound="select"
            onClick={() => {
              if (!active && !itemDisabled) {
                onChange(option.value);
              }
            }}
            className={cn(
              "inline-flex h-[26px] items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-medium whitespace-nowrap transition-all duration-150 select-none",
              itemDisabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
              active
                ? (option.activeClassName ??
                    "bg-white text-zinc-950 shadow-[0_1px_1px_rgb(0_0_0/0.06)] ring-1 ring-zinc-200/80")
                : "text-zinc-500 hover:text-zinc-950"
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

/** Shared Online / Ghost segmented visibility toggle for Dashboard and live channels. */
export function VisibilitySwitch({
  ghost,
  onChange,
  compact = false,
}: {
  ghost: boolean;
  onChange: (nextGhost: boolean) => void;
  compact?: boolean;
}) {
  return (
    <SegmentedSwitch<"online" | "ghost">
      ariaLabel="Presence visibility"
      value={ghost ? "ghost" : "online"}
      onChange={next => onChange(next === "ghost")}
      options={[
        {
          value: "online",
          title: "Show green availability status",
          activeClassName:
            "bg-white text-zinc-950 shadow-[0_1px_1px_rgb(0_0_0/0.06)] ring-1 ring-zinc-200/90",
          label: (
            <>
              <StatusDot active={!ghost} pulse={!ghost} size={7} />
              <span className={compact ? "hidden sm:inline" : undefined}>
                Online
              </span>
            </>
          ),
        },
        {
          value: "ghost",
          title: "Stay connected while appearing offline",
          activeClassName:
            "bg-zinc-900 text-white shadow-[0_1px_1px_rgb(0_0_0/0.12)]",
          label: (
            <>
              <EyeIcon
                closed
                size={12}
                strokeWidth={2}
                className={ghost ? "text-zinc-200" : "text-zinc-500"}
              />
              <span className={compact ? "hidden sm:inline" : undefined}>
                Ghost
              </span>
            </>
          ),
        },
      ]}
    />
  );
}
