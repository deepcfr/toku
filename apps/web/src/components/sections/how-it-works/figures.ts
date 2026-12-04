import {
  axisVector,
  coil,
  corners,
  cylinder,
  fitProjection,
  insetPlan,
  iso,
  lineOnTop,
  pathOf,
  planOutline,
  ring,
  segment,
  slabOf,
  topTicks,
  translateAlong,
  type Flat,
  type Plan,
  type Point3,
  type Projection,
} from "../../iso/iso-kit";

export const MINI_WIDTH = 164;
export const MINI_HEIGHT = 112;

function boxCorners({ x, y, w, d }: Plan, z0: number, z1: number): Point3[] {
  const out: Point3[] = [];
  for (const px of [x, x + w]) {
    for (const py of [y, y + d]) {
      for (const z of [z0, z1]) out.push([px, py, z]);
    }
  }
  return out;
}

const MINI_BASE: Plan = { x: -38, y: -26, w: 76, d: 52, r: 6 };

export const MINI_P: Projection = fitProjection(
  [...boxCorners(MINI_BASE, -5, 14)],
  MINI_WIDTH,
  MINI_HEIGHT,
  { pad: 12, azimuth: 45, elevation: 30 }
);

const solid = (plan: Plan, z: number, h: number, steps = 10) =>
  slabOf(plan, z, h, MINI_P, steps);

const pt = (point: Point3): Flat => iso(point, MINI_P);

const ID_BASE: Plan = { x: -34, y: -26, w: 68, d: 52, r: 6 };
const ID_BLOCK: Plan = { x: -22, y: -15, w: 44, d: 30, r: 4 };
const ID_SLOT: Plan = { x: -16, y: -4.5, w: 32, d: 9, r: 1.6 };
const PIN_COLLAR_TOP = 8.3;
const PIN_SHAFT_Z0 = 4.5;
const Z_PX_PER_UNIT = iso([0, 0, 1], MINI_P)[1] - iso([0, 0, 0], MINI_P)[1];

function boreClipPath(cx: number, cy: number, radius: number, z: number) {
  const arc: Flat[] = [];
  for (let step = 0; step <= 24; step++) {
    const angle = (-45 + (step / 24) * 180) * (Math.PI / 180);
    arc.push(
      pt([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), z])
    );
  }
  const leftEdge = arc[arc.length - 1]!;
  const rightEdge = arc[0]!;
  return pathOf([...arc, [leftEdge[0], -20], [rightEdge[0], -20]], true);
}

const PIN_SPECS = [
  { x: -10, restHeight: 2.4, shearHeight: 4.6, delayMs: 0, accent: undefined },
  {
    x: 0,
    restHeight: 3.6,
    shearHeight: 4.8,
    delayMs: 100,
    accent: "blue" as const,
  },
  { x: 10, restHeight: 1.8, shearHeight: 4.6, delayMs: 200, accent: undefined },
] as const;

export const IDENTITY_ART = {
  base: solid(ID_BASE, -5, 5, 12),
  groove: planOutline(insetPlan(ID_BASE, 4), 0, MINI_P, 10),
  screws: corners(ID_BASE, 7.5).map(([x, y]) => pt([x, y, 0])),
  block: solid(ID_BLOCK, 0, 7, 10),
  slot: planOutline(ID_SLOT, 7, MINI_P, 6),
  pins: PIN_SPECS.map(pin => ({
    collar: cylinder(pin.x, 0, 3.6, 7, 1.3, MINI_P, 40),
    bore: ring(pin.x, 0, 2.3, PIN_COLLAR_TOP, MINI_P, 36),
    clip: boreClipPath(pin.x, 0, 2.35, PIN_COLLAR_TOP),
    cap: cylinder(
      pin.x,
      0,
      2.3,
      PIN_SHAFT_Z0,
      PIN_COLLAR_TOP - PIN_SHAFT_Z0 + pin.restHeight,
      MINI_P,
      40
    ),
    liftPx:
      Math.round((pin.shearHeight - pin.restHeight) * Z_PX_PER_UNIT * 100) /
      100,
    delayMs: pin.delayMs,
    accent: pin.accent,
  })),
};

const WIRE_BASE: Plan = { x: -38, y: -22, w: 76, d: 44, r: 6 };
const WIRE_CARTRIDGE: Plan = { x: -26, y: -10, w: 24, d: 20, r: 3 };
const WIRE_HEADER: Plan = { x: -11, y: -10, w: 9, d: 20, r: 2 };
const WIRE_SHIFT = axisVector(MINI_P, [28, 0, 0]);

export const WIRE_ART = {
  base: solid(WIRE_BASE, -5, 5, 12),
  groove: planOutline(insetPlan(WIRE_BASE, 3.8), 0, MINI_P, 10),
  trackLine: lineOnTop([-27, 0], [27, 0], 0, MINI_P),
  stopL: solid({ x: -32, y: -15, w: 5, d: 30, r: 1.2 }, 0, 5, 6),
  backRail: solid({ x: -27, y: -14, w: 54, d: 3.6, r: 1.2 }, 0, 2.8, 6),
  cartridge: solid(WIRE_CARTRIDGE, 2.8, 7.6, 8),
  cartridgeSeam: planOutline(insetPlan(WIRE_CARTRIDGE, 2.6), 10.4, MINI_P, 6),
  header: solid(WIRE_HEADER, 10.4, 1.8, 6),
  frontRail: solid({ x: -27, y: 10.4, w: 54, d: 3.6, r: 1.2 }, 0, 2.8, 6),
  stopR: solid({ x: 27, y: -15, w: 5, d: 30, r: 1.2 }, 0, 5, 6),
  screws: corners(WIRE_BASE, 7).map(([x, y]) => pt([x, y, 0])),
  travelX: Math.round(WIRE_SHIFT[0] * 100) / 100,
  travelY: Math.round(WIRE_SHIFT[1] * 100) / 100,
};

const TTL_BASE: Plan = { x: -34, y: -26, w: 68, d: 52, r: 6 };
const TTL_FLOOR: Plan = { x: -24, y: -16, w: 48, d: 32, r: 2.5 };
const TTL_GATE_X0 = -13;
const TTL_GATE_W = 14;
const TTL_GATE: Plan = {
  x: TTL_GATE_X0,
  y: -15.5,
  w: TTL_GATE_W,
  d: 31,
  r: 2.4,
};
const TTL_FRONT_RAIL: Plan = { x: -26, y: 16, w: 44, d: 5, r: 1.2 };
const TTL_TICKS = topTicks(-21, 9, 6, 2, 16.5, 5, [1.3, 2.4], MINI_P);
const TTL_STROKE = 11;

export const TTL_ART = {
  base: solid(TTL_BASE, -5, 5, 12),
  groove: planOutline(insetPlan(TTL_BASE, 4), 0, MINI_P, 10),
  floor: solid(TTL_FLOOR, 0, 0.7, 6),
  backStop: solid({ x: -26, y: -16, w: 4, d: 32, r: 1.2 }, 0, 8, 6),
  backRail: solid({ x: -26, y: -21, w: 44, d: 5, r: 1.2 }, 0, 5, 6),
  driveRod: solid({ x: -22, y: -1.1, w: 34, d: 2.2, r: 1 }, 3.5, 2.2, 4),
  gate: solid(TTL_GATE, 0.7, 9.5, 8),
  gateRidge: solid({ x: -9, y: -9, w: 6, d: 18, r: 1.2 }, 10.2, 1.6, 6),
  strikeWall: solid({ x: 12, y: -16, w: 6, d: 32, r: 1.4 }, 0, 10.2, 6),
  stopPin: cylinder(15, 0, 2.6, 10.2, 2.2, MINI_P, 36),
  frontRail: solid(TTL_FRONT_RAIL, 0, 5, 6),
  ticksMinor: TTL_TICKS.minor,
  ticksMajor: TTL_TICKS.major,
  riderBody: solid(
    { x: TTL_GATE_X0 + TTL_GATE_W - 2.6, y: 15.6, w: 3.2, d: 5.8, r: 0.8 },
    5,
    1.3,
    4
  ),
  riderTick: segment(
    [TTL_GATE_X0 + TTL_GATE_W - 1, 21.4, 6.3],
    [TTL_GATE_X0 + TTL_GATE_W - 1, 21.4, 2.6],
    MINI_P
  ),
};

export function ttlFrameOf(progress: number) {
  const clamped = Math.max(0, Math.min(1, progress));
  const dx = clamped * TTL_STROKE;
  const spring = coil(-22, TTL_GATE_X0 + dx, [0, 4.6], 3.3, 3, "x", MINI_P, 18);
  return {
    gateTransform: translateAlong(MINI_P, [dx, 0, 0]),
    coilBack: spring.back,
    coilFront: spring.front,
    active: clamped < 0.96,
  };
}
