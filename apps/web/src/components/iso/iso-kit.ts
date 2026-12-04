export type Flat = [number, number];
export type Point3 = [number, number, number];
export type Plane = [number, number];

export interface Projection {
  origin: Flat;
  scale: number;
  azimuth?: number;
  elevation?: number;
}

export interface Plan {
  x: number;
  y: number;
  w: number;
  d: number;
  r: number;
}

export interface SolidPaths {
  fill: string;
  outline: string;
  crease: string;
  top: string;
  shades: string[];
}

export type Tone = "hi" | "mid" | "lo" | "faint";
export type LineTone = Tone | "lit" | "blue";

const AZIMUTH = 45;
const ELEVATION = 30;
const SHADES = 4;
const RADIANS = Math.PI / 180;
const UNIT = Math.sqrt(1.6);

interface Camera {
  sinA: number;
  cosA: number;
  sinE: number;
  cosE: number;
  k: number;
}

function cameraOf({
  scale,
  azimuth = AZIMUTH,
  elevation = ELEVATION,
}: Projection): Camera {
  const a = azimuth * RADIANS;
  const e = elevation * RADIANS;
  return {
    sinA: Math.sin(a),
    cosA: Math.cos(a),
    sinE: Math.sin(e),
    cosE: Math.cos(e),
    k: scale * UNIT,
  };
}

export function iso([x, y, z]: Point3, projection: Projection): Flat {
  const { origin } = projection;
  const { sinA, cosA, sinE, cosE, k } = cameraOf(projection);
  return [
    origin[0] + (x * sinA - y * cosA) * k,
    origin[1] + ((x * cosA + y * sinA) * sinE - z * cosE) * k,
  ];
}

function towardViewer(projection: Projection): Plane {
  const { sinA, cosA } = cameraOf(projection);
  return [cosA, sinA];
}

export function depthOf([x, y, z]: Point3, projection: Projection) {
  const { sinA, cosA, sinE, cosE } = cameraOf(projection);
  return (x * cosA + y * sinA) * cosE + z * sinE;
}

const crisp = (value: number) => {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? "0" : String(rounded);
};

export function pathOf(points: Flat[], closed = false) {
  if (!points.length) return "";
  return (
    points
      .map(([x, y], at) => `${at ? "L" : "M"}${crisp(x)} ${crisp(y)}`)
      .join("") + (closed ? "Z" : "")
  );
}

export const joinPaths = (paths: string[]) => paths.filter(Boolean).join("");

export function roundedPlan({ x, y, w, d, r }: Plan, steps = 8): Plane[] {
  const radius = Math.max(0, Math.min(r, w / 2, d / 2));
  const cornerDefs: [number, number, number][] = [
    [x + w - radius, y + radius, -90],
    [x + w - radius, y + d - radius, 0],
    [x + radius, y + d - radius, 90],
    [x + radius, y + radius, 180],
  ];
  const out: Plane[] = [];
  for (const [cx, cy, start] of cornerDefs) {
    const count = radius > 0 ? steps : 0;
    for (let step = 0; step <= count; step++) {
      const angle = (start + (count ? (90 * step) / count : 45)) * RADIANS;
      out.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
    }
  }
  return out;
}

function signedArea(points: Plane[] | Flat[]) {
  let area = 0;
  for (let index = 0; index < points.length; index++) {
    const [ax, ay] = points[index]!;
    const [bx, by] = points[(index + 1) % points.length]!;
    area += ax * by - bx * ay;
  }
  return area / 2;
}

const oriented = (points: Flat[]) =>
  signedArea(points) < 0 ? [...points].reverse() : points;

function convexHull(points: Flat[]): Flat[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (sorted.length < 3) return sorted;
  const cross = (o: Flat, a: Flat, b: Flat) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Flat[] = [];
  for (const point of sorted) {
    while (
      lower.length >= 2 &&
      cross(lower[lower.length - 2]!, lower[lower.length - 1]!, point) <= 0
    ) {
      lower.pop();
    }
    lower.push(point);
  }
  const upper: Flat[] = [];
  for (let index = sorted.length - 1; index >= 0; index--) {
    const point = sorted[index]!;
    while (
      upper.length >= 2 &&
      cross(upper[upper.length - 2]!, upper[upper.length - 1]!, point) <= 0
    ) {
      upper.pop();
    }
    upper.push(point);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

function runsOf(flags: boolean[], want: boolean) {
  const count = flags.length;
  const runs: number[][] = [];
  const start = flags.findIndex(
    (flag, index) => flag !== flags[(index + count - 1) % count]
  );
  if (start < 0) {
    return flags[0] === want
      ? [Array.from({ length: count + 1 }, (_, index) => index % count)]
      : [];
  }
  let run: number[] | null = null;
  for (let step = 0; step < count; step++) {
    const index = (start + step) % count;
    if (flags[index] === want) {
      if (!run) run = [index];
      run.push((index + 1) % count);
    } else if (run) {
      runs.push(run);
      run = null;
    }
  }
  if (run) runs.push(run);
  return runs;
}

export function extrude(
  ringPts: Plane[],
  z: number,
  height: number,
  projection: Projection
): SolidPaths {
  const count = ringPts.length;
  const counter = signedArea(ringPts) > 0;
  const [vx, vy] = towardViewer(projection);
  const { sinA, cosA } = cameraOf(projection);
  const normals = ringPts.map(([ax, ay], index) => {
    const [bx, by] = ringPts[(index + 1) % count]!;
    const dx = bx - ax;
    const dy = by - ay;
    const length = Math.hypot(dx, dy) || 1;
    return (
      counter ? [dy / length, -dx / length] : [-dy / length, dx / length]
    ) as Plane;
  });
  const facing = normals.map(([nx, ny]) => nx * vx + ny * vy > 1e-9);
  const top = ringPts.map(([x, y]) => iso([x, y, z + height], projection));
  const bottom = ringPts.map(([x, y]) => iso([x, y, z], projection));
  const crease = runsOf(facing, true).map(run =>
    pathOf(run.map(index => top[index]!))
  );
  const fill = pathOf(convexHull([...top, ...bottom]), true);

  const buckets: string[][] = Array.from({ length: SHADES }, () => []);
  if (height > 0) {
    const [lx, ly] = [-sinA, cosA];
    const shadeOf = (faceIndex: number) => {
      const [nx, ny] = normals[faceIndex]!;
      const lit = (nx * lx + ny * ly + 1) / 2;
      return Math.min(SHADES - 1, Math.max(0, Math.floor(lit * SHADES)));
    };
    for (const run of runsOf(facing, true)) {
      let step = 0;
      while (step < run.length - 1) {
        const shade = shadeOf(run[step]!);
        let end = step + 1;
        while (end < run.length - 1 && shadeOf(run[end]!) === shade) {
          end++;
        }
        const slice = run.slice(step, end + 1);
        const topChain = slice.map(index => top[index]!);
        const bottomChain = slice.reverse().map(index => bottom[index]!);
        buckets[shade]!.push(
          pathOf(oriented([...topChain, ...bottomChain]), true)
        );
        step = end;
      }
    }
  }

  return {
    fill,
    outline: fill,
    crease: crease.join(""),
    top: pathOf(oriented(top), true),
    shades: buckets.map(paths => paths.join("")),
  };
}

export function slabOf(
  plan: Plan,
  z: number,
  height: number,
  projection: Projection,
  steps = 8
) {
  return extrude(roundedPlan(plan, steps), z, height, projection);
}

export function circleRing(
  cx: number,
  cy: number,
  radius: number,
  steps = 40
): Plane[] {
  return Array.from({ length: steps }, (_, step) => {
    const angle = (step / steps) * Math.PI * 2;
    return [
      cx + radius * Math.cos(angle),
      cy + radius * Math.sin(angle),
    ] as Plane;
  });
}

export function cylinder(
  cx: number,
  cy: number,
  radius: number,
  z: number,
  height: number,
  projection: Projection,
  steps = 32
) {
  return extrude(circleRing(cx, cy, radius, steps), z, height, projection);
}

export const insetPlan = ({ x, y, w, d, r }: Plan, by: number): Plan => ({
  x: x + by,
  y: y + by,
  w: w - by * 2,
  d: d - by * 2,
  r: Math.max(0, r - by),
});

export function onTop(
  points: Plane[],
  z: number,
  projection: Projection,
  closed = false
) {
  return pathOf(
    points.map(([x, y]) => iso([x, y, z], projection)),
    closed
  );
}

export const planOutline = (
  plan: Plan,
  z: number,
  projection: Projection,
  steps = 8
) => onTop(roundedPlan(plan, steps), z, projection, true);

export const lineOnTop = (
  from: Plane,
  to: Plane,
  z: number,
  projection: Projection
) => onTop([from, to], z, projection);

export const segment = (from: Point3, to: Point3, projection: Projection) =>
  pathOf([iso(from, projection), iso(to, projection)]);

export const ring = (
  cx: number,
  cy: number,
  radius: number,
  z: number,
  projection: Projection,
  steps = 40
) => onTop(circleRing(cx, cy, radius, steps), z, projection, true);

export function boreClipPath(
  cx: number,
  cy: number,
  radius: number,
  z: number,
  projection: Projection,
  topY = -30
) {
  const [vx, vy] = towardViewer(projection);
  const facing = Math.atan2(vy, vx);
  const arc: Flat[] = [];
  for (let step = 0; step <= 36; step++) {
    const angle = facing - Math.PI / 2 + (step / 36) * Math.PI;
    arc.push(
      iso(
        [cx + radius * Math.cos(angle), cy + radius * Math.sin(angle), z],
        projection
      )
    );
  }
  const leftEdge = arc[arc.length - 1]!;
  const rightEdge = arc[0]!;
  return pathOf([...arc, [leftEdge[0], topY], [rightEdge[0], topY]], true);
}

export function corners({ x, y, w, d }: Plan, inset = 0): Plane[] {
  return [
    [x + inset, y + inset],
    [x + w - inset, y + inset],
    [x + inset, y + d - inset],
    [x + w - inset, y + d - inset],
  ];
}

export function sideRing(
  center: Point3,
  radius: number,
  axis: "x" | "y",
  projection: Projection,
  steps = 16
) {
  const [px, py, pz] = center;
  const points: Flat[] = [];
  for (let step = 0; step < steps; step++) {
    const angle = (step / steps) * Math.PI * 2;
    const u = radius * Math.cos(angle);
    const v = radius * Math.sin(angle);
    points.push(
      iso(
        axis === "x" ? [px, py + u, pz + v] : [px + u, py, pz + v],
        projection
      )
    );
  }
  return pathOf(points, true);
}

export function coil(
  from: number,
  to: number,
  center: Plane,
  radius: number,
  turns: number,
  axis: "x" | "y",
  projection: Projection,
  perTurn = 16
) {
  const count = Math.max(1, Math.round(turns * perTurn));
  const back: string[] = [];
  const front: string[] = [];
  let run: Flat[] = [];
  let near: boolean | null = null;
  for (let index = 0; index <= count; index++) {
    const share = index / count;
    const angle = share * turns * Math.PI * 2;
    const u = radius * Math.cos(angle);
    const v = radius * Math.sin(angle);
    const along = from + (to - from) * share;
    const point: Point3 =
      axis === "x"
        ? [along, center[0] + u, center[1] + v]
        : [center[0] + u, along, center[1] + v];
    const normal: Point3 =
      axis === "x"
        ? [0, Math.cos(angle), Math.sin(angle)]
        : [Math.cos(angle), 0, Math.sin(angle)];
    const facing = depthOf(normal, projection) > 0;
    const flat = iso(point, projection);
    if (near === null) near = facing;
    if (facing !== near) {
      run.push(flat);
      (near ? front : back).push(pathOf(run));
      run = [flat];
      near = facing;
      continue;
    }
    run.push(flat);
  }
  if (run.length > 1) (near ? front : back).push(pathOf(run));
  return { back: back.join(""), front: front.join("") };
}

export interface Ticks {
  minor: string;
  major: string;
}

export function topTicks(
  from: number,
  to: number,
  step: number,
  every: number,
  edge: number,
  z: number,
  lengths: [number, number],
  projection: Projection
): Ticks {
  const minor: string[] = [];
  const major: string[] = [];
  const first = Math.ceil(from / step) * step;
  for (
    let at = first, index = Math.round(first / step);
    at <= to + 1e-9;
    at += step, index++
  ) {
    const big = index % every === 0;
    const length = big ? lengths[1] : lengths[0];
    (big ? major : minor).push(
      lineOnTop([at, edge], [at, edge + length], z, projection)
    );
  }
  return { minor: minor.join(""), major: major.join("") };
}

export function radialTicks(
  cx: number,
  cy: number,
  radius: number,
  count: number,
  every: number,
  z: number,
  lengths: [number, number],
  projection: Projection,
  from = 0
): Ticks {
  const minor: string[] = [];
  const major: string[] = [];
  for (let index = 0; index < count; index++) {
    const angle = from + (index / count) * Math.PI * 2;
    const big = index % every === 0;
    const inner = radius - (big ? lengths[1] : lengths[0]);
    const sx = Math.sin(angle);
    const sy = -Math.cos(angle);
    (big ? major : minor).push(
      lineOnTop(
        [cx + sx * inner, cy + sy * inner],
        [cx + sx * radius, cy + sy * radius],
        z,
        projection
      )
    );
  }
  return { minor: minor.join(""), major: major.join("") };
}

export function axisVector(projection: Projection, [dx, dy, dz]: Point3): Flat {
  const origin = iso([0, 0, 0], projection);
  const moved = iso([dx, dy, dz], projection);
  return [moved[0] - origin[0], moved[1] - origin[1]];
}

const fine = (value: number) => Math.round(value * 100) / 100;

export function translateAlong(projection: Projection, by: Point3) {
  const [x, y] = axisVector(projection, by);
  return `translate(${fine(x)} ${fine(y)})`;
}

const thousandth = (value: number) => Math.round(value * 1000) / 1000;

export function topMatrix(
  at: Plane,
  z: number,
  projection: Projection,
  along: "x" | "y" = "x"
) {
  const origin = iso([at[0], at[1], z], projection);
  const px = iso([at[0] + 1, at[1], z], projection);
  const py = iso([at[0], at[1] + 1, z], projection);
  const ux = [px[0] - origin[0], px[1] - origin[1]] as Flat;
  const uy = [py[0] - origin[0], py[1] - origin[1]] as Flat;
  const [u, v] =
    along === "x" ? [ux, uy] : ([[-uy[0], -uy[1]], ux] as [Flat, Flat]);
  return `matrix(${thousandth(u[0])} ${thousandth(u[1])} ${thousandth(v[0])} ${thousandth(v[1])} ${thousandth(origin[0])} ${thousandth(origin[1])})`;
}

export function fitProjection(
  points: Point3[],
  width: number,
  height: number,
  {
    pad = 24,
    azimuth = AZIMUTH,
    elevation = ELEVATION,
  }: { pad?: number; azimuth?: number; elevation?: number } = {}
): Projection {
  const unit: Projection = { origin: [0, 0], scale: 1, azimuth, elevation };
  const flat = points.map(point => iso(point, unit));
  const xs = flat.map(([x]) => x);
  const ys = flat.map(([, y]) => y);
  const left = Math.min(...xs);
  const right = Math.max(...xs);
  const up = Math.min(...ys);
  const down = Math.max(...ys);
  const scale = Math.min(
    (width - pad * 2) / (right - left),
    (height - pad * 2) / (down - up)
  );
  return {
    origin: [
      width / 2 - ((left + right) / 2) * scale,
      height / 2 - ((up + down) / 2) * scale,
    ],
    scale,
    azimuth,
    elevation,
  };
}
