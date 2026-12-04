import {
  boreClipPath,
  coil,
  corners,
  cylinder,
  depthOf,
  insetPlan,
  joinPaths,
  lineOnTop,
  onTop,
  pathOf,
  planOutline,
  radialTicks,
  ring,
  segment,
  sideRing,
  slabOf,
  topMatrix,
  topTicks,
  type Flat,
  type Plan,
  type Plane,
  type Point3,
} from "../../iso/iso-kit";
import {
  at,
  BASE,
  BASE_H,
  BRIDGE_H,
  BRIDGE_W,
  BRIDGE_X0,
  BRIDGE_Z,
  CARRIAGE_D,
  CARRIAGE_H,
  CARRIAGE_TOP,
  CARRIAGE_W,
  CARRIAGE_X0,
  CARRIAGE_Y0,
  CARRIAGE_Z,
  COIL_R,
  COIL_TURNS,
  DIAL_CX,
  DIAL_CY,
  DIAL_H,
  DIAL_R,
  DIAL_SWEEP,
  DIAL_TOP,
  DIAL_Z,
  DIAL_ZERO_ANGLE,
  FOOT_H,
  P,
  RAIL_H,
  ROD_BACK_Y,
  ROD_FRONT_Y,
  ROD_Z,
  shiftX,
  shiftZ,
  STROKE,
  TRACK_CY,
  TRACK_X0,
  TRACK_X1,
  TRACK_Y0,
  TRACK_Y1,
} from "./view";

const solid = (plan: Plan, z: number, h: number, steps = 10) =>
  slabOf(plan, z, h, P, steps);

const byDepth = (pts: Plane[]) =>
  [...pts].sort(
    (a, b) => depthOf([a[0], a[1], 0], P) - depthOf([b[0], b[1], 0], P)
  );

const FEET = byDepth(corners(BASE, 13));
const BASE_SCREWS = corners(BASE, 9);
const NAMEPLATE: Plan = { x: -80, y: 37, w: 54, d: 11, r: 1.8 };

export const BASE_ART = {
  feet: FEET.map(([x, y]) => [
    cylinder(x, y, 6.5, -BASE_H - FOOT_H, 1.4, P, 24),
    cylinder(x, y, 5, -BASE_H - FOOT_H + 1.4, FOOT_H - 1.4, P, 24),
  ]),
  slab: solid(BASE, -BASE_H, BASE_H, 16),
  groove: planOutline(insetPlan(BASE, 4.5), 0, P, 16),
  screwRings: joinPaths(BASE_SCREWS.map(([x, y]) => ring(x, y, 2.1, 0, P, 24))),
  screws: BASE_SCREWS.map(([x, y]) => at([x, y, 0])),
  plate: solid(NAMEPLATE, 0, 0.8, 8),
  plateLine: planOutline(insetPlan(NAMEPLATE, 1.5), 0.8, P, 8),
  plateRule: joinPaths(
    [0, 1, 2].map(row =>
      lineOnTop(
        [NAMEPLATE.x + 8, NAMEPLATE.y + 3.4 + row * 2.1],
        [NAMEPLATE.x + (row === 1 ? 33 : 43), NAMEPLATE.y + 3.4 + row * 2.1],
        0.8,
        P
      )
    )
  ),
  plateScrews: [
    at([NAMEPLATE.x + 3.4, NAMEPLATE.y + NAMEPLATE.d / 2, 0.8]),
    at([NAMEPLATE.x + NAMEPLATE.w - 3.4, NAMEPLATE.y + NAMEPLATE.d / 2, 0.8]),
  ],
};

const BACK_RAIL: Plan = { x: -80, y: -32, w: 78, d: 6, r: 1.4 };
const FRONT_RAIL: Plan = { x: -80, y: TRACK_Y1, w: 78, d: 6, r: 1.4 };
const FLOOR: Plan = {
  x: TRACK_X0,
  y: TRACK_Y0,
  w: TRACK_X1 - TRACK_X0,
  d: TRACK_Y1 - TRACK_Y0,
  r: 0,
};
const STOP_L: Plan = {
  x: -80,
  y: TRACK_Y0,
  w: 6,
  d: TRACK_Y1 - TRACK_Y0,
  r: 1.4,
};
const STOP_R: Plan = {
  x: TRACK_X1,
  y: TRACK_Y0,
  w: 6,
  d: TRACK_Y1 - TRACK_Y0,
  r: 1.4,
};

function floorGrid() {
  const lines: string[] = [];
  for (let x = TRACK_X0 + 11; x < TRACK_X1; x += 11) {
    lines.push(
      onTop(
        [
          [x, TRACK_Y0],
          [x, TRACK_Y1],
        ],
        0.7,
        P
      )
    );
  }
  for (let y = TRACK_Y0 + 8; y < TRACK_Y1; y += 8) {
    lines.push(
      onTop(
        [
          [TRACK_X0, y],
          [TRACK_X1, y],
        ],
        0.7,
        P
      )
    );
  }
  return joinPaths(lines);
}

const RULE_FROM = -66;
const RULE_TO = -18;
const RULE_STRIP: Plan = {
  x: RULE_FROM - 4,
  y: TRACK_Y1 + 0.6,
  w: RULE_TO - RULE_FROM + 8,
  d: 4.8,
  r: 0.8,
};
const RULE_Z = RAIL_H + 0.5;
const RULE_TICKS = topTicks(
  RULE_FROM,
  RULE_TO,
  6,
  2,
  RULE_STRIP.y,
  RULE_Z,
  [1.6, 2.9],
  P
);

const BRIDGE_BACK_PILLAR: Plan = {
  x: BRIDGE_X0,
  y: TRACK_Y0,
  w: BRIDGE_W,
  d: 6,
  r: 1.2,
};
const BRIDGE_FRONT_PILLAR: Plan = {
  x: BRIDGE_X0,
  y: TRACK_Y1 - 6,
  w: BRIDGE_W,
  d: 6,
  r: 1.2,
};
const BRIDGE_CAP: Plan = {
  x: BRIDGE_X0,
  y: TRACK_Y0,
  w: BRIDGE_W,
  d: TRACK_Y1 - TRACK_Y0,
  r: 2,
};
const PIN_YS = [-12, -2, 8];
const BRIDGE_TOP = BRIDGE_Z + BRIDGE_H;

const rodSlab = (y: number, r: number) =>
  solid(
    { x: TRACK_X0, y: y - r, w: TRACK_X1 - TRACK_X0, d: r * 2, r: r * 0.85 },
    ROD_Z - r,
    r * 2,
    3
  );

export const TRACK_BACK_ART = {
  backRail: solid(BACK_RAIL, 0, RAIL_H, 6),
  backRailScrews: [
    at([BACK_RAIL.x + 5, BACK_RAIL.y + 3, RAIL_H]),
    at([BACK_RAIL.x + BACK_RAIL.w - 5, BACK_RAIL.y + 3, RAIL_H]),
  ],
  floor: solid(FLOOR, 0, 0.7, 2),
  grid: floorGrid(),
  stopL: solid(STOP_L, 0, 10, 6),
  stopLScrews: [
    at([STOP_L.x + 3, TRACK_Y0 + 5, 10]),
    at([STOP_L.x + 3, TRACK_Y1 - 5, 10]),
  ],
  bridgeBackPillar: solid(BRIDGE_BACK_PILLAR, 0, BRIDGE_Z, 6),
  rodBack: rodSlab(ROD_BACK_Y, 1.5),
  driveRod: rodSlab(TRACK_CY, 1.2),
  rodFront: rodSlab(ROD_FRONT_Y, 1.5),
};

const CARRIAGE_PLAN: Plan = {
  x: CARRIAGE_X0,
  y: CARRIAGE_Y0,
  w: CARRIAGE_W,
  d: CARRIAGE_D,
  r: 2.8,
};
const CARRIAGE_X1 = CARRIAGE_X0 + CARRIAGE_W;
const TONGUE_PLAN: Plan = {
  x: CARRIAGE_X1 - 1,
  y: TRACK_CY - 5.5,
  w: 11.5,
  d: 11,
  r: 1.6,
};
const BUSH_W = 8;
const BUSH_D = 7;
const BUSHES: Plan[] = [-1, 1].flatMap(side =>
  [ROD_BACK_Y, ROD_FRONT_Y].map(ry => ({
    x: side < 0 ? CARRIAGE_X0 : CARRIAGE_X1 - BUSH_W,
    y: ry - BUSH_D / 2,
    w: BUSH_W,
    d: BUSH_D,
    r: 1.4,
  }))
);
const LATCH_CX = CARRIAGE_X0 + 10.5;
const LATCH_CY = TRACK_CY;

export const CARRIAGE_ART = {
  tongue: solid(TONGUE_PLAN, CARRIAGE_Z + 1, 4.3, 6),
  tongueSlot: lineOnTop(
    [TONGUE_PLAN.x + 2, TRACK_CY],
    [TONGUE_PLAN.x + TONGUE_PLAN.w - 2.5, TRACK_CY],
    CARRIAGE_Z + 5.3,
    P
  ),
  plate: solid(CARRIAGE_PLAN, CARRIAGE_Z, CARRIAGE_H, 10),
  groove: planOutline(insetPlan(CARRIAGE_PLAN, 3), CARRIAGE_TOP, P, 8),
  bushes: byDepth(BUSHES.map(b => [b.x + b.w / 2, b.y + b.d / 2] as Plane)).map(
    ([cx, cy]) =>
      solid(
        {
          x: cx - BUSH_W / 2,
          y: cy - BUSH_D / 2,
          w: BUSH_W,
          d: BUSH_D,
          r: 1.4,
        },
        CARRIAGE_Z - 0.5,
        CARRIAGE_H + 1.8,
        6
      )
  ),
  bushBores: joinPaths(
    [ROD_BACK_Y, ROD_FRONT_Y].map(ry =>
      sideRing([CARRIAGE_X1, ry, ROD_Z], 2.1, "x", P, 24)
    )
  ),
  thumbBase: cylinder(LATCH_CX, LATCH_CY, 5.4, CARRIAGE_TOP, 1.8, P, 48),
  thumbBore: ring(LATCH_CX, LATCH_CY, 3.8, CARRIAGE_TOP + 1.8, P, 36),
  thumbClip: boreClipPath(LATCH_CX, LATCH_CY, 3.85, CARRIAGE_TOP + 1.8, P),
  thumbCap: cylinder(LATCH_CX, LATCH_CY, 3.8, CARRIAGE_TOP - 0.6, 4.4, P, 48),
  thumbRing: ring(LATCH_CX, LATCH_CY, 2.2, CARRIAGE_TOP + 3.8, P, 36),
  screws: [
    at([CARRIAGE_X0 + 4, CARRIAGE_Y0 + 4, CARRIAGE_TOP]),
    at([CARRIAGE_X0 + 4, CARRIAGE_Y0 + CARRIAGE_D - 4, CARRIAGE_TOP]),
    at([CARRIAGE_X1 - 4, CARRIAGE_Y0 + 4, CARRIAGE_TOP]),
    at([CARRIAGE_X1 - 4, CARRIAGE_Y0 + CARRIAGE_D - 4, CARRIAGE_TOP]),
  ],
};

export const RIDER_ART = {
  body: solid(
    { x: CARRIAGE_X1 - 2, y: TRACK_Y1 - 0.4, w: 3.6, d: 6.8, r: 0.9 },
    RULE_Z,
    1.5,
    3
  ),
  tick: segment(
    [CARRIAGE_X1 - 0.2, TRACK_Y1 + 6.4, RULE_Z + 1.5],
    [CARRIAGE_X1 - 0.2, TRACK_Y1 + 6.4, RAIL_H - 2.6],
    P
  ),
};

export const TRACK_FRONT_ART = {
  bridgeFrontPillar: solid(BRIDGE_FRONT_PILLAR, 0, BRIDGE_Z, 6),
  bridgeCap: solid(BRIDGE_CAP, BRIDGE_Z, BRIDGE_H, 8),
  bridgeLine: planOutline(insetPlan(BRIDGE_CAP, 2.2), BRIDGE_TOP, P, 8),
  pinCollars: PIN_YS.map(py =>
    cylinder(BRIDGE_X0 + BRIDGE_W / 2, py, 3.2, BRIDGE_TOP, 1.5, P, 36)
  ),
  pinBores: PIN_YS.map(py =>
    ring(BRIDGE_X0 + BRIDGE_W / 2, py, 2.2, BRIDGE_TOP + 1.5, P, 32)
  ),
  pinClips: PIN_YS.map(py =>
    boreClipPath(BRIDGE_X0 + BRIDGE_W / 2, py, 2.25, BRIDGE_TOP + 1.5, P)
  ),
  pinCaps: PIN_YS.map(py =>
    cylinder(BRIDGE_X0 + BRIDGE_W / 2, py, 2.2, BRIDGE_TOP - 1.2, 5.1, P, 36)
  ),
  stopR: solid(STOP_R, 0, 10, 6),
  stopRScrews: [
    at([STOP_R.x + 3, TRACK_Y0 + 5, 10]),
    at([STOP_R.x + 3, TRACK_Y1 - 5, 10]),
  ],
  rodEnds: joinPaths(
    [ROD_BACK_Y, ROD_FRONT_Y].map(ry =>
      sideRing([STOP_R.x + STOP_R.w, ry, ROD_Z], 2.1, "x", P, 24)
    )
  ),
  rodNuts: [ROD_BACK_Y, ROD_FRONT_Y].map(ry =>
    at([STOP_R.x + STOP_R.w, ry, ROD_Z])
  ),
  frontRail: solid(FRONT_RAIL, 0, RAIL_H, 6),
  frontRailScrews: [
    at([FRONT_RAIL.x + 5, FRONT_RAIL.y + 3, RAIL_H]),
    at([FRONT_RAIL.x + FRONT_RAIL.w - 5, FRONT_RAIL.y + 3, RAIL_H]),
  ],
  ruleStrip: solid(RULE_STRIP, RAIL_H, 0.5, 6),
  ruleMinor: RULE_TICKS.minor,
  ruleMajor: RULE_TICKS.major,
};

const PLINTH: Plan = {
  x: DIAL_CX - 32,
  y: DIAL_CY - 32,
  w: 64,
  d: 64,
  r: 9,
};
const COUPLING: Plan = {
  x: STOP_R.x + STOP_R.w,
  y: TRACK_CY - 2.5,
  w: 13.5,
  d: 5,
  r: 1.2,
};
const DIAL_UPPER_R = DIAL_R - 1.6;
const DIAL_TICKS = radialTicks(
  DIAL_CX,
  DIAL_CY,
  DIAL_UPPER_R - 2.6,
  12,
  3,
  DIAL_TOP,
  [1.8, 3.5],
  P,
  DIAL_ZERO_ANGLE
);
const PRESET_ANGLES = [0, 1 / 3, 2 / 3, 1].map(
  f => DIAL_ZERO_ANGLE - f * DIAL_SWEEP
);

export const DIAL_ART = {
  coupling: solid(COUPLING, 3, 4.8, 6),
  clamp: cylinder(COUPLING.x + 4.2, TRACK_CY, 1.5, 7.8, 1.6, P, 24),
  plinth: solid(PLINTH, 0, DIAL_Z, 12),
  plinthScrews: corners(PLINTH, 5.5).map(([x, y]) => at([x, y, DIAL_Z])),
  puckBase: cylinder(DIAL_CX, DIAL_CY, DIAL_R, DIAL_Z, 4.5, P, 96),
  puckTop: cylinder(
    DIAL_CX,
    DIAL_CY,
    DIAL_UPPER_R,
    DIAL_Z + 4.5,
    DIAL_H - 4.5,
    P,
    96
  ),
  face: ring(DIAL_CX, DIAL_CY, DIAL_UPPER_R - 2.6, DIAL_TOP, P, 96),
  innerTrack: ring(DIAL_CX, DIAL_CY, 15.5, DIAL_TOP, P, 80),
  minor: DIAL_TICKS.minor,
  major: DIAL_TICKS.major,
  zeroStop: at([
    DIAL_CX + Math.sin(DIAL_ZERO_ANGLE) * (DIAL_UPPER_R - 1.4),
    DIAL_CY - Math.cos(DIAL_ZERO_ANGLE) * (DIAL_UPPER_R - 1.4),
    DIAL_TOP,
  ]),
  detents: PRESET_ANGLES.slice(1).map(angle =>
    at([
      DIAL_CX + Math.sin(angle) * (DIAL_UPPER_R - 1.4),
      DIAL_CY - Math.cos(angle) * (DIAL_UPPER_R - 1.4),
      DIAL_TOP,
    ])
  ),
  label: topMatrix([DIAL_CX, DIAL_CY - 9.5], DIAL_TOP, P, "x"),
  hub: cylinder(DIAL_CX, DIAL_CY, 3, DIAL_TOP + 0.1, 1.8, P, 40),
  hubRing: ring(DIAL_CX, DIAL_CY, 1.4, DIAL_TOP + 1.9, P, 28),
  crownNeck: solid(
    { x: DIAL_CX + DIAL_R - 1.2, y: DIAL_CY - 2.4, w: 7.4, d: 4.8, r: 1.0 },
    DIAL_Z + 2,
    4.6,
    6
  ),
  crownCap: solid(
    { x: DIAL_CX + DIAL_R + 2.8, y: DIAL_CY - 3.4, w: 3.4, d: 6.8, r: 1.2 },
    DIAL_Z + 1.2,
    6.2,
    6
  ),
  statusLamp: cylinder(
    PLINTH.x + PLINTH.w - 6.5,
    PLINTH.y + PLINTH.d - 6.5,
    2.8,
    DIAL_Z,
    2.2,
    P,
    36
  ),
};

export interface LockPose {
  dial: number;
  thumbLock: number;
  pins: readonly [number, number, number];
  crownPull: number;
  active: boolean;
}

export interface LockFrame {
  carriageTransform: string;
  thumbTransform: string;
  pinTransforms: [string, string, string];
  crownTransform: string;
  coilBack: string;
  coilFront: string;
  needle: string;
  arc: string;
  active: boolean;
}

const ARC_STEPS = 64;
const ARC_R = 19.5;
const PIN_DROP = -1.8;
const THUMB_DROP = -1.4;
const CROWN_PULL = 2.4;

const clamp01 = (t: number) => Math.max(0, Math.min(1, t));

export function frameOf({
  dial,
  thumbLock,
  pins,
  crownPull,
  active,
}: LockPose): LockFrame {
  const clamped = clamp01(dial);
  const dx = (1 - clamped) * STROKE;
  const carriageLeft = CARRIAGE_X0 + dx;
  const spring = coil(
    TRACK_X0,
    carriageLeft,
    [TRACK_CY, ROD_Z],
    COIL_R,
    COIL_TURNS,
    "x",
    P,
    32
  );

  const angle = DIAL_ZERO_ANGLE - clamped * DIAL_SWEEP;
  const sx = Math.sin(angle);
  const sy = -Math.cos(angle);
  const tail: Point3 = [DIAL_CX - sx * 6.5, DIAL_CY - sy * 6.5, DIAL_TOP + 0.3];
  const tip: Point3 = [
    DIAL_CX + sx * (DIAL_UPPER_R - 7.5),
    DIAL_CY + sy * (DIAL_UPPER_R - 7.5),
    DIAL_TOP + 0.3,
  ];
  const needle = pathOf([at(tail), at(tip)]);

  let arc = "";
  if (clamped > 0.015) {
    const arcPts: Flat[] = [];
    const steps = Math.max(4, Math.round(ARC_STEPS * clamped));
    for (let step = 0; step <= steps; step++) {
      const a = angle + (step / steps) * (DIAL_ZERO_ANGLE - angle);
      arcPts.push(
        at([
          DIAL_CX + Math.sin(a) * ARC_R,
          DIAL_CY - Math.cos(a) * ARC_R,
          DIAL_TOP + 0.15,
        ])
      );
    }
    arc = pathOf(arcPts);
  }

  return {
    carriageTransform: shiftX(dx),
    thumbTransform: shiftZ(THUMB_DROP * clamp01(thumbLock)),
    pinTransforms: [
      shiftZ(PIN_DROP * clamp01(pins[0])),
      shiftZ(PIN_DROP * clamp01(pins[1])),
      shiftZ(PIN_DROP * clamp01(pins[2])),
    ],
    crownTransform: shiftX(CROWN_PULL * clamp01(crownPull)),
    coilBack: spring.back,
    coilFront: spring.front,
    needle,
    arc,
    active,
  };
}
