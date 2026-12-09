import { cn } from "@/lib/utils";
import { Avatar, Style } from "@dicebear/core";
import jonnaKidsDefinition from "@dicebear/styles/jonna-kids.json";
import { useMemo } from "react";

const jonnaKidsStyle = new Style(
  jonnaKidsDefinition as ConstructorParameters<typeof Style>[0]
);

/** Deterministic DiceBear jonna-kids avatar seeded from pubKeyHash. */
export function KeyIdenticon({
  pubKeyHash,
  className = "size-8",
}: {
  pubKeyHash: string;
  className?: string;
}) {
  const dataUri = useMemo(
    () =>
      new Avatar(jonnaKidsStyle, {
        seed: pubKeyHash || "toku",
        backgroundColor: ["fafafa", "f4f4f5"],
      }).toDataUri(),
    [pubKeyHash]
  );

  return (
    <img
      src={dataUri}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={cn(
        "shrink-0 rounded-md border border-zinc-200 bg-zinc-50 object-cover select-none",
        className
      )}
    />
  );
}
