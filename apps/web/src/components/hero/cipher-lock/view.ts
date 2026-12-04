import {
  fitProjection,
  iso,
  translateAlong,
  type Flat,
  type Plan,
  type Point3,
  type Projection,
} from "../../iso/iso-kit";

export const WIDTH = 340;
export const HEIGHT = 278;
export const AZIMUTH = 45;
export const ELEVATION = 30;

export const BASE: Plan = { x: -92, y: -58, w: 184, d: 116, r: 9 };
export const BASE_H = 8;
export const FOOT_H = 5.5;

export const TRACK_X0 = -74;
export const TRACK_X1 = -8;
export const TRACK_Y0 = -26;
export const TRACK_Y1 = 22;
export const TRACK_CY = -2;

export const ROD_BACK_Y = -15;
export const ROD_FRONT_Y = 11;
export const ROD_Z = 5.5;
export const COIL_R = 3.6;
export const COIL_TURNS = 4;

export const CARRIAGE_X0 = -60;
export const CARRIAGE_W = 25;
export const CARRIAGE_Y0 = -19;
export const CARRIAGE_D = 34;
export const CARRIAGE_Z = 2.5;
export const CARRIAGE_H = 6.5;
export const CARRIAGE_TOP = CARRIAGE_Z + CARRIAGE_H;
export const STROKE = 11;

export const RAIL_H = 7;

export const BRIDGE_X0 = -23;
export const BRIDGE_W = 13;
export const BRIDGE_Z = 13;
export const BRIDGE_H = 5.5;

export const DIAL_CX = 42;
export const DIAL_CY = -2;
export const DIAL_R = 30;
export const DIAL_Z = 3;
export const DIAL_H = 9;
export const DIAL_TOP = DIAL_Z + DIAL_H;
export const DIAL_ZERO_ANGLE = -Math.PI / 4;
export const DIAL_SWEEP = Math.PI * 1.5;

function boxCorners({ x, y, w, d }: Plan, z0: number, z1: number): Point3[] {
  const out: Point3[] = [];
  for (const px of [x, x + w]) {
    for (const py of [y, y + d]) {
      for (const z of [z0, z1]) out.push([px, py, z]);
    }
  }
  return out;
}

export const P: Projection = fitProjection(
  [
    ...boxCorners(BASE, -BASE_H - FOOT_H, 0),
    ...boxCorners(
      { x: BRIDGE_X0, y: TRACK_Y0, w: BRIDGE_W, d: TRACK_Y1 - TRACK_Y0, r: 0 },
      BRIDGE_Z,
      BRIDGE_Z + BRIDGE_H + 5
    ),
    ...boxCorners(
      {
        x: DIAL_CX - DIAL_R,
        y: DIAL_CY - DIAL_R,
        w: DIAL_R * 2 + 10,
        d: DIAL_R * 2,
        r: 0,
      },
      DIAL_Z,
      DIAL_TOP + 2
    ),
  ],
  WIDTH,
  HEIGHT,
  { pad: 16, azimuth: AZIMUTH, elevation: ELEVATION }
);

export const at = (point: Point3): Flat => iso(point, P);

export const shiftX = (x: number) => translateAlong(P, [x, 0, 0]);

export const shiftZ = (z: number) => translateAlong(P, [0, 0, z]);
