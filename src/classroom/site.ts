import { plan } from './plan';
import { ROOM } from './constants';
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
export const annex = plan.annex.map(locate),
  artsWing = plan.wing.map(locate);
export const jetty = edges(plan.jetty.map(locate), false);
const bankEdges = edges(bank);
const walls = [arts, hall, artsWing, annex, plan.stone.map(locate)].flatMap((p) => edges(p));
const allEdges = [...walls, ...bankEdges];
// A narrow deck crosses the bank. Treat its entire width as walkable, but
// keep a walker who steps sideways off the deck from entering the pond.
export function shoreLimit(pos: { x: number; y: number }) {
  const x = pos.x,
    z = pos.y;
  if (z > -54) return x > 18 ? walls : [];
  if (x > 1 || z < -134 || z > -108) return allEdges;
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
  if (closest <= 0.96) return walls;
  if (closest < 1.29) {
    let wet = false;
    for (const [[ax, az], [bx, bz]] of bankEdges) {
      if (az > z !== bz > z && x < ax + ((z - az) * (bx - ax)) / (bz - az)) wet = !wet;
    }
    if (wet) {
      pos.x = cx + ((x - cx) * 0.952) / closest;
      pos.y = cz + ((z - cz) * 0.952) / closest;
      return walls;
    }
  }
  return allEdges;
}
export const tread = 0.4,
  rise = 0.145,
  galleryY = -0.015;
export const stepLevel = (distance: number) => galleryY - rise * Math.min(3, Math.max(0, Math.ceil(distance / tread)));
export function siteLevel(x: number, z: number) {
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
