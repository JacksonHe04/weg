import { plan } from './plan';
import { ROOM } from './constants';
import {
  CAMPUS_PERIMETER,
  MAIN_COMPLEX,
  OUTER_ROADS,
  SW_CORNER_BLDG,
  UNDERGROUND_GARAGE,
  WATER_FEATURES,
} from './campusPlan';
import {
  pushCircleOutOfCollider3D,
  solidColliders3D,
  type SolidCollider3D,
} from './parts';
export type SitePoint = readonly [number, number];
export type Outline = readonly SitePoint[];
const [east, south, rotation] = plan.t1;
const angle = (rotation * Math.PI) / 180;
const c = Math.cos(angle),
  s = Math.sin(angle);
export const grade = -0.45;
// +X is south at both doors. -Z is east at the front blackboard.
// Fit two full-size rooms and the dogleg stair inside the 90 m outline.
// The small SVG badge indicates a bay, not the dimensions of room 602.
export const bay = ROOM.length + 2 * ROOM.wallThick;
export const wall = ROOM.halfW + ROOM.wallThick;
export const stairWidth = 4.72;
export const wingEast = -1.5 * bay - stairWidth;
export const wingWest = wingEast + 90;
export const centre = (wingWest + wingEast) / 2;
export const parapet = wall + ROOM.corridorWidth;
export const stairCentre = wingEast + stairWidth / 2;
// North from 601: the left (west) flight climbs, the right (east) bay
// steps down twice. One level approach serves both flights.
export const entranceZ = stairCentre - stairWidth / 4;
export const climbZ = stairCentre + stairWidth / 4;
export const approach = 1.68;
export const landingX = wall - approach;
export const flightRun = 3.6;
export const stairFront = landingX - flightRun - 1.32;
export const entranceLevel = (x: number) =>
  x >= landingX ? galleryY : x >= landingX - tread ? (galleryY + grade) * 0.5 : grade;
export function locate([e, v]: SitePoint): SitePoint {
  return [(v - south) * c - (e - east) * s, centre - (e - east) * c - (v - south) * s];
}
export function unlocate(x: number, z: number): SitePoint {
  const dz = centre - z;
  return [east + dz * c - x * s, south + x * c + dz * s];
}
export function worldYawToPlanHeading(yaw: number): number {
  const fx = -Math.sin(yaw);
  const fz = -Math.cos(yaw);
  const fe = -fz * c - fx * s;
  const fv = fx * c - fz * s;
  // Return SVG clockwise rotation from North (-v): 0 = North, +PI/2 = East
  return Math.atan2(fe, -fv);
}
export function planLookYaw(from: SitePoint, target: SitePoint): number {
  const [px, pz] = locate(from);
  const [tx, tz] = locate(target);
  return Math.atan2(-(tx - px), -(tz - pz));
}

// Geometric center of the full Qingyang campus perimeter (half width, half length).
let campusMinE = Infinity;
let campusMaxE = -Infinity;
let campusMinV = Infinity;
let campusMaxV = -Infinity;
for (const [e, v] of CAMPUS_PERIMETER) {
  if (e < campusMinE) campusMinE = e;
  if (e > campusMaxE) campusMaxE = e;
  if (v < campusMinV) campusMinV = v;
  if (v > campusMaxV) campusMaxV = v;
}

export const CAMPUS_PLAN_BOUNDS = {
  minE: campusMinE,
  maxE: campusMaxE,
  minV: campusMinV,
  maxV: campusMaxV,
  width: campusMaxE - campusMinE,
  height: campusMaxV - campusMinV,
} as const;

export const CAMPUS_CENTER_PLAN: SitePoint = [
  (campusMinE + campusMaxE) * 0.5,
  (campusMinV + campusMaxV) * 0.5,
];
export const CAMPUS_CENTER_WORLD: SitePoint = locate(CAMPUS_CENTER_PLAN);

// --- Outer-road air wall polygon (outer curb of 翰林路 / 校东道路 / 芙蓉大道 S219 / 临城南路) ---
function lineIntersection(
  a1: SitePoint,
  a2: SitePoint,
  b1: SitePoint,
  b2: SitePoint,
): { pt: SitePoint; ta: number; tb: number } | null {
  const dax = a2[0] - a1[0];
  const day = a2[1] - a1[1];
  const dbx = b2[0] - b1[0];
  const dby = b2[1] - b1[1];
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-8) return null;
  const dx = b1[0] - a1[0];
  const dy = b1[1] - a1[1];
  const ta = (dx * dby - dy * dbx) / denom;
  const tb = (dx * day - dy * dax) / denom;
  return { pt: [a1[0] + ta * dax, a1[1] + ta * day], ta, tb };
}

function offsetClockwiseRoadOuter(pts: Outline, halfWidth: number): SitePoint[] {
  const segs: [SitePoint, SitePoint][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    // Outward normal for clockwise traversal in (+e right, +v down)
    const nx = dy / len;
    const ny = -dx / len;
    segs.push([
      [a[0] + nx * halfWidth, a[1] + ny * halfWidth],
      [b[0] + nx * halfWidth, b[1] + ny * halfWidth],
    ]);
  }
  const out: SitePoint[] = [segs[0][0]];
  for (let i = 0; i < segs.length - 1; i++) {
    const hit = lineIntersection(segs[i][0], segs[i][1], segs[i + 1][0], segs[i + 1][1]);
    out.push(hit ? hit.pt : segs[i][1]);
  }
  out.push(segs[segs.length - 1][1]);
  return out;
}

function findCornerIntersection(lineA: Outline, lineB: Outline): { pt: SitePoint; ia: number; ib: number; ta: number; tb: number } {
  let best: { pt: SitePoint; ia: number; ib: number; ta: number; tb: number; score: number } | null = null;
  for (let ia = 0; ia < lineA.length - 1; ia++) {
    for (let ib = 0; ib < lineB.length - 1; ib++) {
      const hit = lineIntersection(lineA[ia], lineA[ia + 1], lineB[ib], lineB[ib + 1]);
      if (!hit) continue;
      const penA = hit.ta < 0 ? -hit.ta : hit.ta > 1 ? hit.ta - 1 : 0;
      const penB = hit.tb < 0 ? -hit.tb : hit.tb > 1 ? hit.tb - 1 : 0;
      const score = penA + penB;
      if (!best || score < best.score) {
        best = { ...hit, ia, ib, score };
      }
    }
  }
  if (!best) {
    return { pt: lineA[lineA.length - 1], ia: lineA.length - 2, ib: 0, ta: 1, tb: 0 };
  }
  return best;
}

function buildOuterRoadBoundaryPlan(): SitePoint[] {
  const byId = new Map(OUTER_ROADS.map((r) => [r.id, r]));
  const hanlin = byId.get('road-hanlin');
  const eastLane = byId.get('road-east-lane');
  const furong = byId.get('road-furong-ave');
  const lincheng = byId.get('road-lincheng-south');
  if (!hanlin || !eastLane || !furong || !lincheng) {
    return [
      [6, 18],
      [325, 9],
      [419, 540],
      [12, 531],
    ];
  }
  const chains: SitePoint[][] = [
    offsetClockwiseRoadOuter(hanlin.pts, hanlin.width * 0.5),
    offsetClockwiseRoadOuter(eastLane.pts, eastLane.width * 0.5),
    offsetClockwiseRoadOuter([...furong.pts].reverse(), furong.width * 0.5),
    offsetClockwiseRoadOuter([...lincheng.pts].reverse(), lincheng.width * 0.5),
  ];
  const corners = chains.map((chain, idx) => findCornerIntersection(chain, chains[(idx + 1) % chains.length]));
  const poly: SitePoint[] = [];
  for (let i = 0; i < chains.length; i++) {
    const startCorner = corners[(i + chains.length - 1) % chains.length];
    const endCorner = corners[i];
    const chain = chains[i];
    poly.push(startCorner.pt);
    const firstInterior = startCorner.ib + 1;
    const lastInterior = endCorner.ia;
    for (let k = firstInterior; k <= lastInterior; k++) {
      if (k > 0 && k < chain.length - 1) {
        poly.push(chain[k]);
      }
    }
  }
  return poly;
}

export const OUTER_ROAD_BOUNDARY_PLAN: readonly SitePoint[] = buildOuterRoadBoundaryPlan();
export const OUTER_ROAD_BOUNDARY_WORLD: readonly SitePoint[] = OUTER_ROAD_BOUNDARY_PLAN.map(locate);

interface BoundaryEdge {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  inX: number;
  inZ: number;
}

function buildWorldBoundaryEdges(poly: Outline): BoundaryEdge[] {
  let signedArea = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    signedArea += x1 * z2 - x2 * z1;
  }
  const ccw = signedArea >= 0;
  return poly.map((a, i) => {
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    return {
      ax: a[0],
      az: a[1],
      bx: b[0],
      bz: b[1],
      inX: ccw ? -dz / len : dz / len,
      inZ: ccw ? dx / len : -dx / len,
    };
  });
}

const outerRoadWorldEdges: readonly BoundaryEdge[] = buildWorldBoundaryEdges(OUTER_ROAD_BOUNDARY_WORLD);

export function isInsideOuterRoadBoundary(x: number, z: number): boolean {
  let inside = false;
  const poly = OUTER_ROAD_BOUNDARY_WORLD;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Smoothly slides/clamps a world (x, z) coordinate inside the outer edges of the four
 * surrounding roads (临城南路, 翰林路, 校东道路, 芙蓉大道 S219).
 * Allows walking/flying outside the school perimeter wall onto the roads to view gates,
 * while strictly preventing escaping beyond the outer road curbs.
 */
export function clampToOuterRoadBoundary(pos: { x: number; y: number }, radius = 0.25): boolean {
  let clamped = false;
  if (!isInsideOuterRoadBoundary(pos.x, pos.y)) {
    let bestDistSq = Infinity;
    let bestCx = pos.x;
    let bestCz = pos.y;
    let bestEdge = outerRoadWorldEdges[0];
    for (const e of outerRoadWorldEdges) {
      const vx = e.bx - e.ax;
      const vz = e.bz - e.az;
      const lenSq = vx * vx + vz * vz;
      const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((pos.x - e.ax) * vx + (pos.y - e.az) * vz) / lenSq)) : 0;
      const cx = e.ax + vx * t;
      const cz = e.az + vz * t;
      const dx = pos.x - cx;
      const dz = pos.y - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestCx = cx;
        bestCz = cz;
        bestEdge = e;
      }
    }
    pos.x = bestCx + bestEdge.inX * (radius + 0.02);
    pos.y = bestCz + bestEdge.inZ * (radius + 0.02);
    clamped = true;
  }

  for (let iter = 0; iter < 2; iter++) {
    for (const e of outerRoadWorldEdges) {
      const vx = e.bx - e.ax;
      const vz = e.bz - e.az;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 1e-8) continue;
      const t = Math.max(0, Math.min(1, ((pos.x - e.ax) * vx + (pos.y - e.az) * vz) / lenSq));
      const cx = e.ax + vx * t;
      const cz = e.az + vz * t;
      const dx = pos.x - cx;
      const dz = pos.y - cz;
      const dSq = dx * dx + dz * dz;
      if (dSq >= radius * radius) continue;
      const d = Math.sqrt(dSq);
      const pushDist = radius - d;
      if (d > 1e-6 && dx * e.inX + dz * e.inZ > 0) {
        pos.x += (dx / d) * pushDist;
        pos.y += (dz / d) * pushDist;
      } else {
        pos.x += e.inX * pushDist;
        pos.y += e.inZ * pushDist;
      }
      clamped = true;
    }
  }
  return clamped;
}
export const links = plan.links.map((p) => {
  const [[x0, z1], , [x1, z0]] = p.map(locate);
  return { x0, x1, z0, z1, z: (z0 + z1) / 2 };
});
export const office = links[0].z0 - bay / 2;
export const westClasses = links[0].z1 + office;
export const roomOffsets = [0, -bay, westClasses + bay / 2, westClasses + 1.5 * bay, wingWest - bay / 2];
export const northern = plan.blocks.map(([e, v], i) => {
  const [x, z] = locate([e, v]);
  const incoming = links[i],
    outgoing = links[i + 1] ?? incoming;
  return { x, z, opening: (incoming.z + outgoing.z) / 2 };
});
export function oval([e, v, degrees, rx, ry]: readonly number[]): SitePoint[] {
  const a = (degrees * Math.PI) / 180;
  return Array.from({ length: 48 }, (_, i) => {
    const b = (i * Math.PI) / 24,
      u = rx * Math.cos(b),
      w = ry * Math.sin(b);
    return locate([e + u * Math.cos(a) - w * Math.sin(a), v + u * Math.sin(a) + w * Math.cos(a)]);
  });
}
export function edges(points: Outline, loop = true) {
  return points.slice(0, loop ? points.length : -1).map((a, i) => [a, points[(i + 1) % points.length]] as const);
}
export const bank: SitePoint[] = [];
for (let i = 0; i < plan.lake.length - 1; i += 2) {
  const [a, b, d] = plan.lake.slice(i, i + 3).map(locate);
  for (let j = 0; j < 7; j++) {
    const t = j / 7,
      q = 1 - t;
    bank.push([q * q * a[0] + 2 * q * t * b[0] + t * t * d[0], q * q * a[1] + 2 * q * t * b[1] + t * t * d[1]]);
  }
}
export const arts = oval(plan.art),
  hall = oval(plan.hall);
export const rotunda = oval([
  MAIN_COMPLEX.m1Rotunda.cx,
  MAIN_COMPLEX.m1Rotunda.cy,
  MAIN_COMPLEX.m1Rotunda.deg,
  MAIN_COMPLEX.m1Rotunda.rx,
  MAIN_COMPLEX.m1Rotunda.ry,
]);
export const m1EastWing = MAIN_COMPLEX.m1EastWing.map(locate);
export const libraryWing = MAIN_COMPLEX.libraryWing.map(locate);
export const swCorner = SW_CORNER_BLDG.poly.map(locate);
export const creek = WATER_FEATURES.pondCreek.map(locate);
export const archBridge = WATER_FEATURES.archBridge.map(locate);
export const annex = plan.annex.map(locate),
  artsWing = plan.wing.map(locate);
export const POND_JETTY_PLAN: readonly SitePoint[] = [
  [293.6, 382.45],
  [272.34, 382.45],
  [272.34, 392.02],
  [263.83, 392.02],
  [263.83, 400.53],
];
export const jetty = edges(POND_JETTY_PLAN.map(locate), false);
const bankEdges = edges(bank);
const walls = edges(plan.stone.map(locate));

export type WallSegment = readonly [SitePoint, SitePoint];
export interface CampusInteriorProvider {
  sampleFloorY: (x: number, z: number, currentFootY: number) => number | null;
  getWallSegments: (x: number, z: number, currentFootY: number) => readonly WallSegment[];
  getObstacles3D: (x: number, z: number, minY: number, maxY: number) => readonly SolidCollider3D[];
}

let interiorProvider: CampusInteriorProvider | null = null;
let trackedPlayerX = 0;
let trackedPlayerFootY = 0;
let trackedPlayerZ = 0;
let trackedPlayerAt = -Infinity;

export function registerCampusInteriorProvider(provider: CampusInteriorProvider): void {
  interiorProvider = provider;
}

export function updateTrackedPlayerPose(x: number, footY: number, z: number): void {
  trackedPlayerX = x;
  trackedPlayerFootY = footY;
  trackedPlayerZ = z;
  trackedPlayerAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function getActiveFootY(x: number, z: number): number {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - trackedPlayerAt < 1500 && Math.hypot(x - trackedPlayerX, z - trackedPlayerZ) < 3.5) {
    return trackedPlayerFootY;
  }
  return grade + 0.15;
}

interface BoundedPoly {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  segments: readonly WallSegment[];
}
function boundPoly(pts: Outline, openEdges = false): BoundedPoly {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const [x, z] of pts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  return { minX: minX - 2, maxX: maxX + 2, minZ: minZ - 2, maxZ: maxZ + 2, segments: edges(pts, !openEdges) };
}

const rampWorldPoly = UNDERGROUND_GARAGE.carRamp.poly.map(locate);
// Ramp open at North entry (0->1) and bottom West exit into garage hall (lower 20% of 3->0)
const rampWestSplit: SitePoint = [
  rampWorldPoly[0][0] + (rampWorldPoly[3][0] - rampWorldPoly[0][0]) * 0.8,
  rampWorldPoly[0][1] + (rampWorldPoly[3][1] - rampWorldPoly[0][1]) * 0.8,
];
const rampRetainingCollider = boundPoly([rampWorldPoly[1], rampWorldPoly[2], rampWorldPoly[3]], true);
const rampUpperWestCollider = boundPoly([rampWorldPoly[0], rampWestSplit], true);

const extraCampusColliders: BoundedPoly[] = [
  rampRetainingCollider,
  rampUpperWestCollider,
];
const creekCollider = boundPoly(creek);
const bridgeCenter = locate([WATER_FEATURES.archBridgeSpec.cx, WATER_FEATURES.archBridgeSpec.cy]);
const bridgeCos = Math.cos(((WATER_FEATURES.archBridgeSpec.deg - rotation) * Math.PI) / 180);
const bridgeSin = Math.sin(((WATER_FEATURES.archBridgeSpec.deg - rotation) * Math.PI) / 180);

function toPlanLocal(pe: number, pv: number, cx: number, cy: number, deg: number): [number, number] {
  const de = pe - cx;
  const dv = pv - cy;
  const rad = (deg * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  return [de * ca + dv * sa, -de * sa + dv * ca];
}

function sampleGarageEntryY(x: number, z: number): number | null {
  const [pe, pv] = unlocate(x, z);
  const ramp = UNDERGROUND_GARAGE.carRamp;
  const [rE, rV] = toPlanLocal(pe, pv, ramp.cx, ramp.cy, ramp.deg);
  if (Math.abs(rE) <= ramp.w * 0.5 && Math.abs(rV) <= ramp.h * 0.5) {
    const t = Math.max(0, Math.min(1, (rV + ramp.h * 0.5) / (ramp.h * 0.88)));
    return grade + UNDERGROUND_GARAGE.hall.floorYOffset * t;
  }
  const st = UNDERGROUND_GARAGE.pedStairHouse;
  const [sE, sV] = toPlanLocal(pe, pv, st.cx, st.cy, st.deg);
  if (Math.abs(sE) <= st.w * 0.5 && sV > st.h * 0.5 && sV <= st.h * 0.5 + 1.25) {
    // 3 exterior concrete steps rising from road curb to glass stairhouse threshold (+0.36m)
    const stepT = Math.max(0, Math.min(1, (st.h * 0.5 + 1.25 - sV) / 1.25));
    return grade + 0.36 * stepT;
  }
  if (Math.abs(sE) <= st.w * 0.5 && Math.abs(sV) <= st.h * 0.5) {
    // Switchback stair flights: South entry -> go East down flight 1 -> mid-landing -> go West down flight 2 -> North-West bottom landing
    const midOffset = UNDERGROUND_GARAGE.hall.floorYOffset * 0.45;
    if (sV >= 1.75) {
      return grade + 0.36;
    }
    if (sV >= -0.15) {
      const t = Math.max(0, Math.min(1, (sE + 1.35) / 3.2));
      return grade + 0.36 + (midOffset - 0.36) * t;
    }
    if (sV >= -2.25) {
      const t = Math.max(0, Math.min(1, (1.85 - sE) / 3.2));
      return grade + midOffset + (UNDERGROUND_GARAGE.hall.floorYOffset - midOffset) * t;
    }
    return grade + UNDERGROUND_GARAGE.hall.floorYOffset;
  }
  return null;
}

/**
 * Multi-level floor sampler for the SE underground garage hall & connecting tunnel (used by floorNav in Phase 2).
 */
export function sampleGarageFloorY(x: number, z: number, refFootY: number): number | null {
  const entryY = sampleGarageEntryY(x, z);
  if (entryY !== null) {
    if (refFootY < grade - 1.2) {
      const [pe, pv] = unlocate(x, z);
      const tunnel = UNDERGROUND_GARAGE.pedTunnel;
      const [tE, tV] = toPlanLocal(pe, pv, tunnel.cx, tunnel.cy, tunnel.deg);
      if (Math.abs(tE) <= tunnel.w * 0.5 && Math.abs(tV) <= tunnel.h * 0.5) {
        return grade + UNDERGROUND_GARAGE.hall.floorYOffset;
      }
    }
    return entryY;
  }
  if (refFootY >= grade - 1.2) return null;
  const [pe, pv] = unlocate(x, z);
  const hallSpec = UNDERGROUND_GARAGE.hall;
  const [hE, hV] = toPlanLocal(pe, pv, hallSpec.cx, hallSpec.cy, hallSpec.deg);
  if (Math.abs(hE) <= hallSpec.w * 0.5 && Math.abs(hV) <= hallSpec.h * 0.5) {
    return grade + hallSpec.floorYOffset;
  }
  const tunnel = UNDERGROUND_GARAGE.pedTunnel;
  const [tE, tV] = toPlanLocal(pe, pv, tunnel.cx, tunnel.cy, tunnel.deg);
  if (Math.abs(tE) <= tunnel.w * 0.5 && Math.abs(tV) <= tunnel.h * 0.5) {
    return grade + hallSpec.floorYOffset;
  }
  return null;
}

export const POND_WATER_Y = grade - 0.21;

export interface PondWaterSample {
  inWater: boolean;
  surfaceY: number;
  bedY: number;
  shoreDist: number;
}

const jettyApronPoints: readonly SitePoint[] = [
  locate([293.6, 382.45]),
  locate([263.83, 400.53]),
];

function pointInPoly(x: number, z: number, poly: Outline): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    const intersect = zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function minDistToSegments(x: number, z: number, segs: readonly WallSegment[]): number {
  let minSq = Infinity;
  for (const [[ax, az], [bx, bz]] of segs) {
    const vx = bx - ax;
    const vz = bz - az;
    const lenSq = vx * vx + vz * vz;
    const t = lenSq > 1e-8 ? Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / lenSq)) : 0;
    const dx = x - (ax + vx * t);
    const dz = z - (az + vz * t);
    const dSq = dx * dx + dz * dz;
    if (dSq < minSq) minSq = dSq;
  }
  return Math.sqrt(minSq);
}

export function onJettyDeck(x: number, z: number): boolean {
  if (x >= -22.0 && x <= 0.2 && z >= -144.0 && z <= -109.0) {
    if (minDistToSegments(x, z, jetty) <= 1.24) return true;
  }
  for (const [ax, az] of jettyApronPoints) {
    if (Math.abs(x - ax) <= 1.36 && Math.abs(z - az) <= 1.36) return true;
  }
  return false;
}

function getArchBridgeDeckY(x: number, z: number): number | null {
  const dx = x - bridgeCenter[0];
  const dz = z - bridgeCenter[1];
  if (dx * dx + dz * dz > 64) return null;
  const localAcross = dx * bridgeCos + dz * bridgeSin;
  const localAlong = Math.abs(-dx * bridgeSin + dz * bridgeCos);
  const halfLen = WATER_FEATURES.archBridgeSpec.length * 0.5;
  if (localAlong <= halfLen * 1.12 && Math.abs(localAcross) <= WATER_FEATURES.archBridgeSpec.width * 0.52) {
    const t = Math.max(0, 1 - localAlong / halfLen);
    return grade + 0.14 + 2.52 * Math.sin(t * Math.PI * 0.5);
  }
  return null;
}

export function onArchBridge(x: number, z: number): boolean {
  return getArchBridgeDeckY(x, z) !== null;
}

/**
 * Samples whether (x, z, footY) is inside the central pond or creek water body.
 * Excludes dry Z-walkway concrete deck and upper arch bridge deck (while allowing
 * swimming underneath the high bridge arch).
 */
export function getPondWaterSample(x: number, z: number, footY = grade - 0.5): PondWaterSample | null {
  if (onJettyDeck(x, z)) return null;
  const bridgeY = getArchBridgeDeckY(x, z);
  if (bridgeY !== null && footY >= POND_WATER_Y + 0.25) return null;

  const inBank =
    x >= -43.5 && x <= 2.2 && z >= -144.0 && z <= -57.5 && pointInPoly(x, z, bank);
  const inCreek =
    !inBank &&
    x >= creekCollider.minX &&
    x <= creekCollider.maxX &&
    z >= creekCollider.minZ &&
    z <= creekCollider.maxZ &&
    pointInPoly(x, z, creek);
  if (!inBank && !inCreek) return null;

  const shoreDist = inBank
    ? minDistToSegments(x, z, bankEdges)
    : minDistToSegments(x, z, creekCollider.segments);
  const depth = 0.34 + Math.min(1, shoreDist / 1.75) * 1.85;
  return {
    inWater: true,
    surfaceY: POND_WATER_Y,
    bedY: POND_WATER_Y - depth,
    shoreDist,
  };
}

// Exposes active campus walls & interior boundaries without blocking entry into pond water or Z-walkway.
export function shoreLimit(pos: { x: number; y: number }): readonly WallSegment[] {
  const x = pos.x,
    z = pos.y;
  const activeFootY = getActiveFootY(x, z);
  const extra: WallSegment[] = [];
  if (activeFootY < 2.2) {
    for (const poly of extraCampusColliders) {
      if (x >= poly.minX && x <= poly.maxX && z >= poly.minZ && z <= poly.maxZ) {
        extra.push(...poly.segments);
      }
    }
  }
  if (interiorProvider) {
    const interiorSegs = interiorProvider.getWallSegments(x, z, activeFootY);
    if (interiorSegs.length > 0) extra.push(...interiorSegs);
  }
  const activeStone = activeFootY < 3.6 ? walls : [];
  if (activeFootY >= 2.2) {
    return extra;
  }
  if (z > -54) {
    const base = x > 18 ? activeStone : [];
    return extra.length ? [...base, ...extra] : base;
  }
  return extra.length ? [...activeStone, ...extra] : activeStone;
}
export const tread = 0.4,
  rise = 0.145,
  galleryY = -0.015;
export const stepLevel = (distance: number) => galleryY - rise * Math.min(3, Math.max(0, Math.ceil(distance / tread)));

function baseTerrainLevel(x: number, z: number): number {
  const activeFootY = getActiveFootY(x, z);
  const bridgeY = getArchBridgeDeckY(x, z);
  if (bridgeY !== null && activeFootY >= POND_WATER_Y + 0.25) {
    return bridgeY;
  }
  if (onJettyDeck(x, z)) {
    return grade + 0.062;
  }
  const water = getPondWaterSample(x, z, activeFootY);
  if (water) {
    return water.bedY;
  }
  const garageEntryY = sampleGarageEntryY(x, z);
  if (garageEntryY !== null) return garageEntryY;
  if (z >= wingEast && z < wingEast + stairWidth && x <= wall) {
    return x >= landingX || z < stairCentre ? entranceLevel(x) : grade;
  }
  if (x < -wall) {
    for (const link of links) if (x >= link.x0 - 1 && x <= link.x1 + 2.4 && z > link.z0 && z < link.z1) return galleryY;
    for (const block of northern)
      if (Math.abs(x - block.x) < 7.25 && Math.abs(z - block.opening) < 3.8) return galleryY;
    return grade;
  }
  if (x > parapet || z < wingEast) return grade;
  if (z > wingWest) return x >= wall ? stepLevel(z - wingWest) : grade;
  return x < wall ? 0 : galleryY;
}

/**
 * Multi-storey & rooftop walkable floor height query across all non-teaching buildings,
 * underground garage, arch bridge, grandstand tiers, and outdoor terrain.
 */
export function sampleCampusFloorY(x: number, z: number, currentFootY: number): number | null {
  const garageY = sampleGarageFloorY(x, z, currentFootY);
  if (garageY !== null) return garageY;
  return interiorProvider?.sampleFloorY(x, z, currentFootY) ?? null;
}

export function walkableFloorHeight(x: number, z: number, currentFootY = grade + 0.15): number {
  const garageY = sampleGarageFloorY(x, z, currentFootY);
  if (garageY !== null) return garageY;
  const interiorY = interiorProvider?.sampleFloorY(x, z, currentFootY);
  if (typeof interiorY === 'number' && Number.isFinite(interiorY)) return interiorY;
  return baseTerrainLevel(x, z);
}

export function siteLevel(x: number, z: number) {
  return walkableFloorHeight(x, z, getActiveFootY(x, z));
}

const query3DBuf: SolidCollider3D[] = [];

/**
 * Returns all active 3D solid colliders (building walls, floor/ceiling slabs, roofs, closed doors, props)
 * intersecting the vertical band [minY, maxY] near (x, z). Dynamically omits opened doors.
 */
export function queryCampus3DObstacles(
  x: number,
  z: number,
  minY: number,
  maxY: number,
  reach = 4.5,
): readonly SolidCollider3D[] {
  query3DBuf.length = 0;
  for (const col of solidColliders3D) {
    if (col.isOpen?.()) continue;
    if (maxY < col.minY || minY > col.maxY) continue;
    const maxExt = Math.max(col.hw, col.hd) + reach;
    if (Math.abs(x - col.x) > maxExt || Math.abs(z - col.z) > maxExt) continue;
    query3DBuf.push(col);
  }
  if (interiorProvider) {
    const extra = interiorProvider.getObstacles3D(x, z, minY, maxY);
    for (const col of extra) {
      if (col.isOpen?.()) continue;
      query3DBuf.push(col);
    }
  }
  return query3DBuf;
}

/**
 * Unified 3D solid collision resolver for both walking and fly mode (zero-clipping across walls,
 * floors, ceilings, roofs, closed doors, and campus props).
 */
export function resolveCampus3DCollision(
  pos: { x: number; footY: number; z: number },
  prevPos: { x: number; footY: number; z: number },
  radius: number,
  bodyHeight = 1.66,
  options?: { flying?: boolean },
): {
  x: number;
  footY: number;
  z: number;
  groundedY: number | null;
  hitHorizontal: boolean;
  hitVertical: boolean;
} {
  const xz = { x: pos.x, y: pos.z };
  let hitHorizontal = clampToOuterRoadBoundary(xz, radius);
  let footY = pos.footY;
  let hitVertical = false;
  let groundedY: number | null = null;

  const minY = Math.min(prevPos.footY, footY) - 0.5;
  const maxY = Math.max(prevPos.footY, footY) + bodyHeight + 0.5;
  const colliders = queryCampus3DObstacles(xz.x, xz.y, minY, maxY, 6.0);

  // 1. Vertical slab & roof surface clamping (prevents flying/falling through floors, ceilings & roofs)
  for (const col of colliders) {
    if (col.kind !== 'slab' && col.kind !== 'roof') continue;
    const dx = xz.x - col.x;
    const dz = xz.y - col.z;
    const lx = dx * col.cosY - dz * col.sinY;
    const lz = dx * col.sinY + dz * col.cosY;
    if (Math.abs(lx) > col.hw + radius * 0.65 || Math.abs(lz) > col.hd + radius * 0.65) continue;

    if (footY <= prevPos.footY + 0.05 && prevPos.footY >= col.maxY - 0.34 && footY < col.maxY) {
      footY = col.maxY;
      groundedY = groundedY === null ? col.maxY : Math.max(groundedY, col.maxY);
      hitVertical = true;
    } else if (
      footY > prevPos.footY - 0.05 &&
      prevPos.footY + bodyHeight <= col.minY + 0.34 &&
      footY + bodyHeight > col.minY
    ) {
      footY = col.minY - bodyHeight;
      hitVertical = true;
    }
  }

  // 2. Terrain / floor support check (respect underground garage hall & tunnel when below grade)
  const garageFloorY = sampleGarageFloorY(xz.x, xz.y, prevPos.footY);
  const terrainY = garageFloorY !== null ? garageFloorY : baseTerrainLevel(xz.x, xz.y);
  if (footY < terrainY) {
    footY = terrainY;
    groundedY = groundedY === null ? terrainY : Math.max(groundedY, terrainY);
    hitVertical = true;
  }

  // 3. Horizontal OBB push-out against walls, closed doors, railings, props, and slab edges
  for (let iter = 0; iter < 2; iter++) {
    for (const col of colliders) {
      const isSlab = col.kind === 'slab' || col.kind === 'roof';
      const botTol = isSlab ? 0.24 : 0.06;
      const topTol = isSlab ? 0.32 : 0.24;
      if (footY >= col.maxY - topTol || footY + bodyHeight <= col.minY + botTol) continue;
      if (pushCircleOutOfCollider3D(xz, radius, col)) {
        hitHorizontal = true;
      }
    }
    if (clampToOuterRoadBoundary(xz, radius)) hitHorizontal = true;
  }

  if (!options?.flying && footY < 1.5) {
    for (const [[ax, az], [bx, bz]] of shoreLimit(xz)) {
      const vx = bx - ax;
      const vz = bz - az;
      const lenSq = vx * vx + vz * vz;
      if (lenSq < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((xz.x - ax) * vx + (xz.y - az) * vz) / lenSq));
      const cx = ax + vx * t;
      const cz = az + vz * t;
      const dx = xz.x - cx;
      const dz = xz.y - cz;
      const minDist = radius + 0.095;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDist * minDist && dSq >= 1e-9) {
        const d = Math.sqrt(dSq);
        const push = (minDist - d) / d;
        xz.x += dx * push;
        xz.y += dz * push;
        hitHorizontal = true;
      }
    }
  }

  return {
    x: xz.x,
    footY,
    z: xz.y,
    groundedY,
    hitHorizontal,
    hitVertical,
  };
}
