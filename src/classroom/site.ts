import { plan } from './plan';
import { ROOM } from './constants';
import {
  ADMIN_OFFICE,
  BINGGONG_BLDG,
  CAMPUS_PERIMETER,
  CANTEEN_BLDG,
  DORM_CORRIDORS,
  MAIN_COMPLEX,
  N1_BLDG,
  OUTER_ROADS,
  SPORTS_COMPLEX,
  STUDENT_DORMS,
  SW_CORNER_BLDG,
  TEACHER_DORM,
  UNDERGROUND_GARAGE,
  WATER_FEATURES,
} from './campusPlan';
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
export const jetty = edges(plan.jetty.map(locate), false);
const bankEdges = edges(bank);
const walls = [arts, hall, artsWing, annex, plan.stone.map(locate)].flatMap((p) => edges(p));
const allEdges = [...walls, ...bankEdges];

type WallSegment = readonly [SitePoint, SitePoint];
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
// Ramp open at North edge (index 0->1: NW to NE); side & south walls prevent sideways drop into cut
const rampRetainingCollider = boundPoly([rampWorldPoly[1], rampWorldPoly[2], rampWorldPoly[3], rampWorldPoly[0]], true);
const stairWorldPoly = UNDERGROUND_GARAGE.pedStairHouse.poly.map(locate);
// Stair house open at South edge (index 2->3: SE to SW); north, east, west walls enclosed
const stairHouseCollider = boundPoly([stairWorldPoly[3], stairWorldPoly[0], stairWorldPoly[1], stairWorldPoly[2]], true);

const extraCampusColliders: BoundedPoly[] = [
  ...STUDENT_DORMS.map((b) => boundPoly(b.poly.map(locate))),
  ...DORM_CORRIDORS.map((b) => boundPoly(b.poly.map(locate))),
  boundPoly(TEACHER_DORM.poly.map(locate)),
  boundPoly(CANTEEN_BLDG.poly.map(locate)),
  boundPoly(N1_BLDG.poly.map(locate)),
  boundPoly(ADMIN_OFFICE.poly.map(locate)),
  boundPoly(BINGGONG_BLDG.poly.map(locate)),
  boundPoly(SPORTS_COMPLEX.grandstand.poly.map(locate)),
  boundPoly(rotunda),
  boundPoly(m1EastWing),
  boundPoly(libraryWing),
  boundPoly(swCorner),
  rampRetainingCollider,
  stairHouseCollider,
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
    const t = Math.max(0, Math.min(1, (rV + ramp.h * 0.5) / ramp.h));
    return grade + UNDERGROUND_GARAGE.hall.floorYOffset * t;
  }
  const st = UNDERGROUND_GARAGE.pedStairHouse;
  const [sE, sV] = toPlanLocal(pe, pv, st.cx, st.cy, st.deg);
  if (Math.abs(sE) <= st.w * 0.5 && Math.abs(sV) <= st.h * 0.5) {
    // South (+sV) enters up a small step, then descends north/east/west switchback down to garage floor
    const u = Math.max(0, Math.min(1, (st.h * 0.5 - sV) / st.h));
    if (u < 0.14) return grade + (u / 0.14) * 0.36;
    const d = (u - 0.14) / 0.86;
    return grade + 0.36 + (UNDERGROUND_GARAGE.hall.floorYOffset - 0.36) * d;
  }
  return null;
}

/**
 * Multi-level floor sampler for the SE underground garage hall (used by floorNav in Phase 2).
 */
export function sampleGarageFloorY(x: number, z: number, refFootY: number): number | null {
  const entryY = sampleGarageEntryY(x, z);
  if (entryY !== null) return entryY;
  if (refFootY >= grade - 1.2) return null;
  const [pe, pv] = unlocate(x, z);
  const hallSpec = UNDERGROUND_GARAGE.hall;
  const [hE, hV] = toPlanLocal(pe, pv, hallSpec.cx, hallSpec.cy, hallSpec.deg);
  if (Math.abs(hE) <= hallSpec.w * 0.5 && Math.abs(hV) <= hallSpec.h * 0.5) {
    return grade + hallSpec.floorYOffset;
  }
  return null;
}

function onArchBridge(x: number, z: number): boolean {
  const dx = x - bridgeCenter[0];
  const dz = z - bridgeCenter[1];
  if (dx * dx + dz * dz > 64) return false;
  // Convert to bridge local frame (length along local Z/E, width along local X/S)
  const localAcross = dx * bridgeCos + dz * bridgeSin;
  const localAlong = -dx * bridgeSin + dz * bridgeCos;
  return Math.abs(localAlong) <= WATER_FEATURES.archBridgeSpec.length * 0.54 &&
    Math.abs(localAcross) <= WATER_FEATURES.archBridgeSpec.width * 0.52;
}

// A narrow deck crosses the bank. Treat its entire width as walkable, but
// keep a walker who steps sideways off the deck from entering the pond.
export function shoreLimit(pos: { x: number; y: number }): readonly WallSegment[] {
  const x = pos.x,
    z = pos.y;
  const extra: WallSegment[] = [];
  for (const poly of extraCampusColliders) {
    if (x >= poly.minX && x <= poly.maxX && z >= poly.minZ && z <= poly.maxZ) {
      extra.push(...poly.segments);
    }
  }
  const bridge = onArchBridge(x, z);
  if (!bridge && x >= creekCollider.minX && x <= creekCollider.maxX && z >= creekCollider.minZ && z <= creekCollider.maxZ) {
    extra.push(...creekCollider.segments);
  }
  if (z > -54) {
    const base = x > 18 ? walls : [];
    return extra.length ? [...base, ...extra] : base;
  }
  if (bridge) return extra.length ? [...walls, ...extra] : walls;
  if (x > 1 || z < -134 || z > -108) {
    return extra.length ? [...allEdges, ...extra] : allEdges;
  }
  let closest = Infinity,
    cx = x,
    cz = z;
  for (const [[ax, az], [bx, bz]] of jetty) {
    const u = bx - ax,
      v = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * u + (z - az) * v) / (u * u + v * v)));
    const dx = ax + u * t - x,
      dz = az + v * t - z;
    const d = Math.hypot(dx, dz);
    if (d < closest) {
      closest = d;
      cx = x + dx;
      cz = z + dz;
    }
  }
  if (closest <= 0.96) return extra.length ? [...walls, ...extra] : walls;
  if (closest < 1.29) {
    let wet = false;
    for (const [[ax, az], [bx, bz]] of bankEdges) {
      if (az > z !== bz > z && x < ax + ((z - az) * (bx - ax)) / (bz - az)) wet = !wet;
    }
    if (wet) {
      pos.x = cx + ((x - cx) * 0.952) / closest;
      pos.y = cz + ((z - cz) * 0.952) / closest;
      return extra.length ? [...walls, ...extra] : walls;
    }
  }
  return extra.length ? [...allEdges, ...extra] : allEdges;
}
export const tread = 0.4,
  rise = 0.145,
  galleryY = -0.015;
export const stepLevel = (distance: number) => galleryY - rise * Math.min(3, Math.max(0, Math.ceil(distance / tread)));
export function siteLevel(x: number, z: number) {
  if (onArchBridge(x, z)) {
    const dx = x - bridgeCenter[0];
    const dz = z - bridgeCenter[1];
    const localAlong = Math.abs(-dx * bridgeSin + dz * bridgeCos);
    const t = Math.max(0, 1 - localAlong / (WATER_FEATURES.archBridgeSpec.length * 0.5));
    return grade + 0.1 + 0.85 * Math.sin(t * Math.PI * 0.5);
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
