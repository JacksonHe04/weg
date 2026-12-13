import { plan } from './plan';
import { ROOM } from './constants';
import {
  ADMIN_OFFICE,
  BINGGONG_BLDG,
  CANTEEN_BLDG,
  DORM_CORRIDORS,
  MAIN_COMPLEX,
  N1_BLDG,
  SPORTS_COMPLEX,
  STUDENT_DORMS,
  TEACHER_DORM,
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
function boundPoly(pts: Outline): BoundedPoly {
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
  return { minX: minX - 2, maxX: maxX + 2, minZ: minZ - 2, maxZ: maxZ + 2, segments: edges(pts) };
}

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
];
const creekCollider = boundPoly(creek);
const bridgeCenter = locate([WATER_FEATURES.archBridgeSpec.cx, WATER_FEATURES.archBridgeSpec.cy]);
const bridgeCos = Math.cos(((WATER_FEATURES.archBridgeSpec.deg - rotation) * Math.PI) / 180);
const bridgeSin = Math.sin(((WATER_FEATURES.archBridgeSpec.deg - rotation) * Math.PI) / 180);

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
