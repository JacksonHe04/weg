import { plan } from './plan';
import { ROOM } from './constants';
export type SitePoint = readonly [number, number];
export type Outline = readonly SitePoint[];
const [east, south, rotation] = plan.t1;
const angle = (rotation * Math.PI) / 180;
const c = Math.cos(angle),
  s = Math.sin(angle);
export const grade = -0.45;
export const wingWest = -77,
  wingEast = 13;
export const southWall = -(ROOM.halfW + ROOM.wallThick);
export const northEdge = southWall + 14.5;
const centre = southWall + 7.25;

// 602 uses +X north, +Z east in T1's frame. Register the occupied room
// against the southern facade and the longitudinal centre of its SVG marker.
export function locate([e, v]: SitePoint): SitePoint {
  return [centre + (e - east) * s - (v - south) * c, (e - east) * c + (v - south) * s - 32];
}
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
  if (z < 48) return x < -18 ? walls : [];
  if (x < 0 || z < 99 || z > 128) return allEdges;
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
export function siteLevel(x: number, z: number) {
  if (x > southWall && x < -southWall && Math.abs(z) < 4.84) return 0;
  if (x < southWall || (x < -southWall && (z < wingWest || z > wingEast))) return grade;
  const edge = Math.max(x - northEdge, wingWest - z, z - wingEast);
  if (edge <= 0) return -0.015;
  return grade + (0.435 - Math.min(0.435, 0.145 * Math.ceil(edge / 0.4)));
}
