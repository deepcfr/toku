import type { ReactNode } from "react";
import type { Flat, LineTone, SolidPaths, Tone } from "./iso-kit";

const crisp = (value: number) => Math.round(value * 100) / 100;

export function Solid({
  paths,
  tone = "hi",
  crease = "faint",
  lit = false,
  flat = false,
  accent,
}: {
  paths: SolidPaths;
  tone?: Tone;
  crease?: Tone | "none";
  lit?: boolean;
  flat?: boolean;
  accent?: "blue";
}) {
  return (
    <g
      className="iso-solid"
      data-lit={lit ? "" : undefined}
      data-accent={accent}
    >
      <path className="iso-fill" d={paths.fill} />
      {flat
        ? null
        : paths.shades.map((d, shade) =>
            d ? (
              <path
                key={shade}
                className="iso-shade"
                data-shade={shade}
                d={d}
              />
            ) : null
          )}
      {flat ? null : <path className="iso-top" d={paths.top} />}
      {crease === "none" || !paths.crease ? null : (
        <path
          className="iso-line iso-crease"
          data-tone={crease}
          d={paths.crease}
        />
      )}
      <path className="iso-line iso-edge" data-tone={tone} d={paths.outline} />
    </g>
  );
}

export function Line({ d, tone = "lo" }: { d: string; tone?: LineTone }) {
  if (!d) return null;
  return <path className="iso-line" data-tone={tone} d={d} />;
}

export function Dots({
  points,
  size = 0.5,
  tone = "mid",
}: {
  points: Flat[];
  size?: number;
  tone?: Tone | "blue";
}) {
  return (
    <g className="iso-dots" data-tone={tone}>
      {points.map(([x, y], index) => (
        <circle key={index} cx={crisp(x)} cy={crisp(y)} r={size} />
      ))}
    </g>
  );
}

export function FaceText({
  transform,
  children,
  size = 3,
  tone = "lo",
  anchor = "middle",
}: {
  transform: string;
  children: ReactNode;
  size?: number;
  tone?: Tone;
  anchor?: "start" | "middle" | "end";
}) {
  return (
    <text
      className="iso-face-text"
      data-tone={tone}
      transform={transform}
      fontSize={size}
      textAnchor={anchor}
    >
      {children}
    </text>
  );
}
