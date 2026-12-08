import { cn } from "@/lib/utils";

/** Deterministic 1px CAD geometric fingerprint SVG seeded from a 64-char pubKeyHash. */
export function KeyIdenticon({
  pubKeyHash,
  className = "size-8",
}: {
  pubKeyHash: string;
  className?: string;
}) {
  const bytes: number[] = [];
  for (let i = 0; i < 8; i++) {
    const hex = pubKeyHash.slice(i * 2, i * 2 + 2);
    const val = Number.parseInt(hex || "00", 16);
    bytes.push(Number.isNaN(val) ? 0 : val);
  }

  const b0 = bytes[0] ?? 0;
  const b1 = bytes[1] ?? 0;
  const b2 = bytes[2] ?? 0;
  const b3 = bytes[3] ?? 0;

  const angle = (b0 % 8) * 22.5;
  const ringRadius = 9.5 + (b1 % 3) * 1.2;
  const innerKind = b2 % 3;
  const dotAngle = ((b3 % 8) * Math.PI) / 4;
  const dotX = 16 + Math.cos(dotAngle) * ringRadius;
  const dotY = 16 + Math.sin(dotAngle) * ringRadius;

  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("shrink-0", className)}
      fill="none"
    >
      <rect
        x="1"
        y="1"
        width="30"
        height="30"
        fill="#fafafa"
        stroke="#e4e4e7"
        strokeWidth="1"
      />
      <circle
        cx="16"
        cy="16"
        r={ringRadius}
        stroke="#d4d4d8"
        strokeWidth="0.9"
        strokeDasharray={b1 % 2 === 0 ? "2 2" : undefined}
      />
      <g transform={`rotate(${angle} 16 16)`}>
        {innerKind === 0 ? (
          <path
            d="M16 7.5L24.5 16L16 24.5L7.5 16Z"
            fill="#ffffff"
            stroke="#3f3f46"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        ) : null}
        {innerKind === 1 ? (
          <rect
            x="9.5"
            y="9.5"
            width="13"
            height="13"
            fill="#ffffff"
            stroke="#3f3f46"
            strokeWidth="1.1"
          />
        ) : null}
        {innerKind === 2 ? (
          <path
            d="M16 7L23.8 11.5V20.5L16 25L8.2 20.5V11.5Z"
            fill="#ffffff"
            stroke="#3f3f46"
            strokeWidth="1.1"
            strokeLinejoin="round"
          />
        ) : null}
      </g>
      <circle cx="16" cy="16" r="2.2" fill="#2563eb" />
      <circle cx={dotX} cy={dotY} r="1.4" fill="#09090b" />
    </svg>
  );
}
