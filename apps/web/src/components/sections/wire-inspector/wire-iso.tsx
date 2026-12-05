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

const WIRE_PROJECTION: Projection = fitProjection(
  [...boxPoints(BASE_PLAN, -4, 14)],
  ISO_WIDTH,
  ISO_HEIGHT,
  { pad: 8, azimuth: 45, elevation: 30 }
);

const pt = (point: Point3): Flat => iso(point, WIRE_PROJECTION);
const solid = (plan: Plan, z: number, h: number, steps = 8) =>
  slabOf(plan, z, h, WIRE_PROJECTION, steps);

const GATE_ART = {
  base: solid(BASE_PLAN, -4, 4, 8),
  gateWall: solid({ x: -5, y: -15, w: 10, d: 30, r: 2.5 }, 0, 11, 6),
  headerCap: solid({ x: -7, y: -6, w: 14, d: 12, r: 2 }, 11, 2.5, 6),
  leftSlot: solid({ x: -29, y: -7, w: 14, d: 14, r: 2.5 }, 0, 5, 6),
  rightSlot: solid({ x: 15, y: -7, w: 14, d: 14, r: 2.5 }, 0, 5, 6),
  packet: solid({ x: -24, y: -4, w: 7, d: 8, r: 1.5 }, 5, 3, 5),
  trackLine: segment([-24, 0, 0.2], [24, 0, 0.2], WIRE_PROJECTION),
  screws: [
    pt([-30, -14, 0]),
    pt([30, -14, 0]),
    pt([-30, 14, 0]),
    pt([30, 14, 0]),
  ],
  travelX: pt([17, 0, 5])[0] - pt([-24, 0, 5])[0],
  travelY: pt([17, 0, 5])[1] - pt([-24, 0, 5])[1],
};

/** Compact isometric CAD wire-gate rig showing binary frame inspection at the relay boundary. */
export function WireGateIsoFigure() {
  return (
    <div className="iso relative flex h-full min-h-[84px] w-full items-center justify-center overflow-hidden bg-zinc-50/50 bg-[radial-gradient(rgb(161_161_170/0.22)_0.65px,transparent_0.65px)] bg-size-[10px_10px] p-2 sm:w-[112px]">
      <div className="w-[104px] [mask-image:radial-gradient(ellipse_at_center,black_62%,transparent_100%)] sm:w-full">
        <svg
          viewBox={`0 0 ${ISO_WIDTH} ${ISO_HEIGHT}`}
          className="iso-svg h-full w-full"
          role="img"
          aria-label="Isometric 0xaa binary wire gate"
          focusable="false"
        >
          <Solid paths={GATE_ART.base} tone="mid" crease="faint" />
          <Dots points={GATE_ART.screws} size={0.65} tone="mid" />
          <Line d={GATE_ART.trackLine} tone="lo" />
          <Solid paths={GATE_ART.leftSlot} tone="hi" crease="faint" />
          <Solid paths={GATE_ART.rightSlot} tone="hi" crease="faint" />
          <g
            className="iso-wire-shuttle"
            style={
              {
                "--wire-x": `${GATE_ART.travelX}px`,
                "--wire-y": `${GATE_ART.travelY}px`,
              } as React.CSSProperties
            }
          >
            <Solid
              paths={GATE_ART.packet}
              tone="hi"
              crease="none"
              accent="blue"
            />
          </g>
          <Solid paths={GATE_ART.gateWall} tone="hi" crease="faint" lit />
          <Solid
            paths={GATE_ART.headerCap}
            tone="hi"
            crease="none"
            accent="blue"
          />
        </svg>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 right-0 w-4 bg-gradient-to-l from-white/75 to-transparent"
      />
    </div>
  );
}
