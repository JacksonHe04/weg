import * as T from 'three';
import { ROOM } from './constants';
import { addBox, addObstacle, addRod, makePaint, seededRandom } from './parts';
import { grade, locate, northEdge, southWall, wingEast, wingWest } from './site';
import { plan } from './plan';
import type { ClassroomTextures } from './textures';

const storey = 3.78,
  height = storey * 5;
const middle = (wingWest + wingEast) / 2,
  length = wingEast - wingWest;
const corridor = -southWall + ROOM.corridorWidth;
const centre = (northEdge + southWall) / 2;
const cement = makePaint(0xd1cec4, 0.87, 0.01);
const stone = makePaint(0x615e59, 0.73, 0.1);
const trim = makePaint(0xdadbd6, 0.37, 0.38);
const mullion = makePaint(0x878f94, 0.28, 0.46);
const roof = makePaint(0x52687e, 0.51, 0.28);
const dark = makePaint(0x203341, 0.25, 0.32, { finish: 'pane' });
const jamb = makePaint(0x624937, 0.7, 0.02);

export function facadeMaterial(tex: ClassroomTextures) {
  const m = new T.MeshStandardMaterial({
    color: 0xe1dfd9,
    map: tex.exteriorPlaster.map,
    normalMap: tex.exteriorPlaster.normalMap,
    normalScale: new T.Vector2(0.27, 0.27),
    roughness: 0.85,
  });
  m.userData.finish = 'facade';
  return m;
}

export function teachingBlock(tex: ClassroomTextures, neighbor = false) {
  const g = new T.Group();
  const [nx, nz] = locate([plan.t2[0], plan.t2[1]]);
  if (neighbor) g.position.set(nx - centre, 0, nz - middle);
  const rand = seededRandom(neighbor ? 817 : 712);
  const stucco = facadeMaterial(tex);
  const frame = new T.MeshStandardMaterial({ map: tex.doorWood.map, color: 0xdbbb93, roughness: 0.54 });
  const tile = new T.MeshStandardMaterial({ map: tex.whiteTile.map, roughness: 0.45 });
  const terrazzo = new T.MeshStandardMaterial({
    map: tex.terrazzo.map,
    normalMap: tex.terrazzo.normalMap,
    roughness: 0.72,
  });
  terrazzo.userData.finish = 'floor';
  const glass = [0x3e5059, 0x344954, 0x485a5e, 0x2b383e, 0x637477].map((n) =>
    makePaint(n, 0.18, 0.35, { finish: 'pane' }),
  );
  // Classroom bays face south, with a deep open gallery on the north.
  function glazing(x: number, y: number, z: number, w: number, side: number, detail: boolean) {
    const h = 1.71;
    addBox(g, dark, x, y, z, 0.057, h + 0.1, w + 0.11);
    addBox(g, glass[Math.floor(rand() * glass.length)], x + side * 0.039, y, z, 0.021, h, w);
    for (const k of [-1, 1]) {
      addBox(g, trim, x + side * 0.073, y + 0.87 * k, z, 0.102, 0.048, w + 0.1);
      addBox(g, trim, x + side * 0.063, y, z + k * w * 0.5, 0.077, h, 0.059);
    }
    addBox(g, mullion, x + side * 0.083, y + 0.41, z, 0.045, 0.045, w);
    addBox(g, cement, x + side * 0.112, y - 0.932, z, 0.244, 0.084, w + 0.17);
    for (const k of [-1, 0, 1]) addBox(g, trim, x + side * 0.081, y, z + w * 0.25 * k, 0.06, h, 0.035);
    if (detail) {
      for (const k of [-1, 1]) {
        addBox(g, mullion, x + side * 0.103, y - 0.19, z + 0.012 + k * w * 0.25, 0.074, 1.26, 0.017);
        addBox(g, stone, x + side * 0.107, y - 0.83, z + k * 0.29, 0.019, 0.021, 0.42);
      }
    }
  }
  const roomHalf = ROOM.halfL + ROOM.wallThick;
  const spans = neighbor
    ? [[wingWest, wingEast]]
    : [
        [wingWest, -roomHalf],
        [roomHalf, wingEast],
      ];
  for (const [a, b] of spans) {
    const mid = (a + b) / 2;
    addBox(g, stucco, 0, storey / 2, mid, -southWall * 2, storey, b - a);
    if (!neighbor) {
      addObstacle(0, mid, -southWall * 2, b - a, 'adjacent-classrooms');
      addBox(g, tile, -southWall + 0.012, 0.58, mid, 0.022, 1.16, b - a);
      addBox(g, cement, -southWall + 0.034, 1.163, mid, 0.064, 0.046, b - a);
      addBox(g, stone, -southWall + 0.024, 0.062, mid, 0.05, 0.124, b - a);
    }
  }
  addBox(g, stucco, 0, 3 * storey, middle, -southWall * 2, storey * 4, length);
  // Stop the continuous plinth below 602's terrazzo slab.
  addBox(g, stone, 0, grade / 2 - 0.011, middle, -southWall * 2, -grade - 0.022, length);
  addBox(
    g,
    terrazzo,
    (northEdge - southWall) / 2,
    grade / 2 - 0.0075,
    middle,
    northEdge + southWall,
    -grade - 0.015,
    length,
  );
  for (const s of [-1, 1]) {
    const end = s > 0 ? wingEast : wingWest;
    for (let i = 0; i < 3; i++) {
      const rise = 0.145 * (3 - i);
      addBox(
        g,
        cement,
        (northEdge - southWall) * 0.5,
        grade + rise / 2 - 0.217,
        end + s * (0.2 + i * 0.4),
        northEdge + southWall,
        rise + 0.142,
        0.4,
      );
      addBox(
        g,
        stone,
        (northEdge - southWall) * 0.5,
        grade + rise - 0.159,
        end + s * (0.383 + i * 0.4),
        northEdge + southWall,
        0.012,
        0.027,
      );
    }
  }
  for (let i = 0; i < 3; i++) {
    addBox(g, cement, northEdge + 0.2 + i * 0.4, grade - 0.043 - i * 0.145, middle, 0.4, 0.66, length);
  }
  if (!neighbor) {
    const sign = new T.MeshStandardMaterial({ map: tex.campusSigns[0], roughness: 0.61 });
    addBox(g, sign, 5.044, 3.376, wingEast + 0.186, 1.81, 0.675, 0.068);
    for (const end of [wingWest, wingEast]) addObstacle(0, end, 7.75, 0.55, 'end-wall');
  }
  if (neighbor) addObstacle(nx, nz, 14.5, length, 'T2');
  const pillars = Array.from({ length: 21 }, (_, i) => wingWest + 0.22 + ((length - 0.44) * i) / 20);
  for (const z of pillars) {
    addBox(g, stucco, northEdge - 0.22, height / 2, z, 0.42, height, 0.43);
    addBox(g, stone, northEdge - 0.22, 0.255, z, 0.46, 0.545, 0.47);
    if (!neighbor) addObstacle(northEdge - 0.22, z, 0.46, 0.47, 'arcade-post');
    if (z < wingWest + 14 || z > wingEast - 3 || Math.abs(z + 23.7) < 3) {
      addBox(g, stucco, corridor, height / 2, z, 0.42, height, 0.42);
      if (!neighbor) addObstacle(corridor, z, 0.42, 0.42, 'gallery-post');
    }
  }
  for (let i = 0; i < 5; i++) {
    const y = storey * i;
    addBox(g, cement, centre, y + storey - 0.084, middle, 14.72, 0.18, length + 0.12);
    addBox(g, stucco, northEdge - 0.164, y + storey - 0.26, middle, 0.47, 0.53, length);
    addBox(g, stucco, corridor, y + storey - 0.26, middle, 0.32, 0.53, length);
    addBox(g, stucco, southWall - 0.079, y + storey - 0.16, middle, 0.233, 0.32, length);
    if (i) {
      addBox(g, stucco, northEdge - 0.14, y + 0.44, middle, 0.21, 0.88, length);
      addBox(g, stone, northEdge - 0.14, y + 0.899, middle, 0.25, 0.048, length);
      addBox(g, mullion, northEdge - 0.14, y + 1.104, middle, 0.049, 0.055, length);
      for (const z of pillars) addBox(g, mullion, northEdge - 0.14, y + 0.99, z + 1.12, 0.043, 0.23, 0.044);
    }
    for (let j = 0; j < 10; j++) {
      const z = j === 9 ? 8.93 : j === 8 ? 0 : -9.35 - (7 - j) * 8.97;
      if (!neighbor && !i && j === 8) continue;
      const detail = !neighbor && !i;
      for (const side of [-1, 1]) glazing(southWall, y + 1.885, z + side * 1.94, 3.29, -1, detail);
      glazing(-southWall, y + 1.977, z + 0.42, 4.1, 1, detail);
      const dz = z - 3.016;
      addBox(g, jamb, -southWall + 0.045, y + 1.392, dz, 0.09, 2.784, 1.156);
      addBox(g, dark, -southWall + 0.102, y + 2.473, dz, 0.025, 0.463, 0.978);
      addBox(g, detail ? frame : jamb, -southWall + 0.115, y + 1.074, dz, 0.051, 2.115, 0.97);
      addBox(g, dark, -southWall + 0.152, y + 1.646, dz, 0.024, 0.57, 0.61);
      if (detail) {
        addBox(g, mullion, -southWall + 0.16, 1.614, dz, 0.021, 0.623, 0.02);
        addBox(g, mullion, -southWall + 0.148, 0.106, dz, 0.016, 0.17, 0.946);
        addBox(g, trim, -southWall + 0.19, 0.969, dz + 0.319, 0.088, 0.035, 0.167);
        addBox(g, makePaint(0x395975), -southWall + 0.028, 1.93, dz + 0.83, 0.052, 0.169, 0.423);
      }
    }
    for (const end of [wingWest, wingEast]) {
      const sign = end > 0 ? 1 : -1;
      if (i > 0) {
        addBox(g, stucco, 7.18, y + 0.446, end, 6.74, 0.907, 0.201);
        addBox(g, mullion, 7.18, y + 1.11, end, 6.77, 0.063, 0.078);
        for (const x of [4.23, 6.3, 8.39, 10.2]) addBox(g, mullion, x, y + 0.991, end, 0.052, 0.249, 0.048);
      }
      addBox(g, stucco, centre, y + storey - 0.27, end, 0.32 + 14.5, 0.55, 0.33);
      addBox(g, stucco, 1.43, y + 1.896, end + sign * 0.036, 4.32, 3.78, 0.16);
      for (const x of [-0.51, 3.36]) addBox(g, cement, x, y + 1.9, end + sign * 0.17, 0.23, 3.79, 0.36);
      if (i < 4) {
        addBox(g, dark, 1.43, y + 1.885, end + sign * 0.163, 2.52, 3.769, 0.13);
        for (let k = -1; k <= 1; k++)
          addBox(g, mullion, 1.43 + k * 0.64, y + 1.89, end + sign * 0.242, 0.041, 3.78, 0.038);
        for (const h of [0.24, 1.81, 3.36]) addBox(g, mullion, 1.43, y + h, end + sign * 0.241, 2.55, 0.041, 0.041);
      } else {
        addBox(g, stone, 1.43, y + 1.91, end + sign * 0.177, 1.41, 1.41, 0.17, 0, 0, Math.PI / 4);
        addBox(g, dark, 1.43, y + 1.91, end + sign * 0.283, 1.12, 1.12, 0.08, 0, 0, Math.PI / 4);
      }
    }
  }
  for (let j = 0; j < 10; j++) {
    const z = 11.98 - j * 8.92;
    addRod(g, trim, southWall - 0.17, grade, z, southWall - 0.17, height, z, 0.063, 8);
    for (let i = 0; i < 5; i++) addBox(g, mullion, southWall - 0.132, i * storey + 0.52, z, 0.16, 0.065, 0.17);
    if (!neighbor) addObstacle(southWall - 0.15, z, 0.23, 0.19, 'drain');
  }
  for (const dir of [-1, 1]) {
    addBox(g, roof, centre + dir * 3.74, height + 0.776, -24.5, 7.83, 0.164, 75.92, 0, 0, -dir * 0.193);
    addBox(g, trim, centre + dir * 7.54, height + 0.057, -24.5, 0.119, 0.21, 76);
  }
  addBox(g, roof, centre, height + 1.54, -24.5, 0.22, 0.166, 76);
  addBox(g, cement, centre, height + 0.306, -69.5, 14.71, 0.63, 15.05);
  return g;
}

export function skywalk(g: T.Group) {
  const [a, , b] = plan.link.map(locate);
  const w = b[1] - a[1],
    d = a[0] - b[0],
    z = (a[1] + b[1]) / 2;
  for (let i = 1; i <= 5; i++) {
    addBox(g, cement, (a[0] + b[0]) / 2, i * storey - 0.115, z, d, 0.25, w);
    for (const s of [-1, 1]) {
      const edge = z + s * (w * 0.5 - 0.18);
      if (i < 5) addBox(g, cement, (a[0] + b[0]) / 2, i * storey + 0.51, edge, d, 1.02, 0.26);
      for (let j = 1; j < 5; j++) {
        const x = b[0] + (d * j) / 5;
        addBox(g, cement, x, (i - 0.5) * storey, edge, 0.47, storey, 0.47);
        if (i === 1) addObstacle(x, edge, 0.47, 0.47, 'link-post');
      }
    }
  }
}
