import { Dots, Line, Solid } from "@/components/iso/draw";
import {
  fitProjection,
  iso,
  segment,
  slabOf,
  type Flat,
  type Plan,
  type Point3,
  type Projection,
} from "@/components/iso/iso-kit";

const ISO_WIDTH = 132;
const ISO_HEIGHT = 82;

function boxPoints({ x, y, w, d }: Plan, z0: number, z1: number): Point3[] {
  const out: Point3[] = [];
  for (const px of [x, x + w]) {
    for (const py of [y, y + d]) {
      for (const z of [z0, z1]) out.push([px, py, z]);
    }
  }
  return out;
}

const BASE_PLAN: Plan = { x: -34, y: -18, w: 68, d: 36, r: 5 };

const DM_PROJECTION: Projection = fitProjection(
  [...boxPoints(BASE_PLAN, -4, 13)],
  ISO_WIDTH,
  ISO_HEIGHT,
  { pad: 8, azimuth: 45, elevation: 30 }
);

const pt = (point: Point3): Flat => iso(point, DM_PROJECTION);
const solid = (plan: Plan, z: number, h: number, steps = 8) =>
  slabOf(plan, z, h, DM_PROJECTION, steps);

const BRIDGE_ART = {
  base: solid(BASE_PLAN, -4, 4, 8),
  leftKey: solid({ x: -29, y: -11, w: 18, d: 22, r: 3 }, 0, 8, 6),
  rightKey: solid({ x: 11, y: -11, w: 18, d: 22, r: 3 }, 0, 8, 6),
  coupler: solid({ x: -7, y: -8, w: 14, d: 16, r: 2.5 }, 0, 6, 6),
  shuttle: solid({ x: -5, y: -4.5, w: 8, d: 9, r: 1.5 }, 6, 3.5, 5),
  trackLine: segment([-11, 0, 0.2], [11, 0, 0.2], DM_PROJECTION),
  screws: [
    pt([-30, -14, 0]),
    pt([30, -14, 0]),
    pt([-30, 14, 0]),
    pt([30, 14, 0]),
  ],
  travelX: pt([6, 0, 6])[0] - pt([-6, 0, 6])[0],
  travelY: pt([6, 0, 6])[1] - pt([-6, 0, 6])[1],
};

/** Compact isometric dual-key relay figure with soft edge fade inside its grid cell. */
export function DualKeyBridgeFigure({ purged }: { purged: boolean }) {
  return (
    <div className="iso relative flex h-full min-h-[84px] w-[108px] shrink-0 items-center justify-center overflow-hidden bg-zinc-50/50 bg-[radial-gradient(rgb(161_161_170/0.22)_0.65px,transparent_0.65px)] bg-size-[10px_10px] p-1.5 sm:w-[116px]">
      <div className="w-full [mask-image:radial-gradient(ellipse_at_center,black_62%,transparent_100%)]">
        <svg
          viewBox={`0 0 ${ISO_WIDTH} ${ISO_HEIGHT}`}
          className="iso-svg h-full w-full"
          role="img"
          aria-label="Isometric dual-key exchange relay block"
          focusable="false"
        >
          <Solid paths={BRIDGE_ART.base} tone="mid" crease="faint" />
          <Dots points={BRIDGE_ART.screws} size={0.65} tone="mid" />
          <Line d={BRIDGE_ART.trackLine} tone="lo" />
          <Solid paths={BRIDGE_ART.leftKey} tone="hi" crease="faint" lit />
          <Solid paths={BRIDGE_ART.coupler} tone="mid" crease="faint" />
          <g
            className={purged ? undefined : "iso-wire-shuttle"}
            style={
              {
                "--wire-x": `${BRIDGE_ART.travelX}px`,
                "--wire-y": `${BRIDGE_ART.travelY}px`,
                opacity: purged ? 0.3 : 1,
              } as React.CSSProperties
            }
          >
            <Solid
              paths={BRIDGE_ART.shuttle}
              tone="hi"
              crease="none"
              accent={purged ? undefined : "blue"}
            />
          </g>
          <Solid paths={BRIDGE_ART.rightKey} tone="hi" crease="faint" lit />
        </svg>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-gradient-to-l from-white/75 to-transparent"
      />
    </div>
  );
}

const BAYER_COLS = 24;
const BAYER_ROWS = 8;
const BAYER_ORDER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

const DISSOLVE_CELLS = Array.from(
  { length: BAYER_COLS * BAYER_ROWS },
  (_, index) => {
    const col = index % BAYER_COLS;
    const row = Math.floor(index / BAYER_COLS);
    const rank = BAYER_ORDER[(row % 4) * 4 + (col % 4)] ?? 0;
    return {
      x: col * 9,
      y: row * 5,
      delayMs: rank * 16,
      fill: rank % 5 === 0 ? "#fee2e2" : rank % 3 === 0 ? "#fef2f2" : "#ffffff",
    };
  }
);

/** Fine 24x8 Bayer ordered-dither dissolve mask played when a DM row burns. */
export function DmDitherDissolveOverlay() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 216 40"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      shapeRendering="crispEdges"
    >
      {DISSOLVE_CELLS.map((cell, idx) => (
        <rect
          key={idx}
          x={cell.x}
          y={cell.y}
          width="9.2"
          height="5.2"
          fill={cell.fill}
          style={{ animationDelay: `${cell.delayMs}ms` }}
          className="dm-dither-cell"
        />
      ))}
    </svg>
  );
}
