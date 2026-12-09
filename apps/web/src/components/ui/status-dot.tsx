import { StatusShape } from "@/components/ui/pastel-icons";

/** Bordered pastel status shape: lime circle when online, silver diamond when offline. */
export function StatusDot({
  active = true,
  pulse = true,
  size = 8,
}: {
  active?: boolean;
  pulse?: boolean;
  size?: number;
}) {
  return (
    <StatusShape
      variant={active ? "online" : "offline"}
      pulse={active && pulse}
      size={size}
    />
  );
}
