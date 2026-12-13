import * as T from 'three';
import { ROOM, DESK_LAYOUT, NORTH_WINDOWS } from './constants';
import { addBox, addObstacle, addRod, makePaint } from './parts';
import { buildArchitecture } from './architecture';
import {
  grade,
  wall,
  parapet,
  wingEast,
  wingWest,
  office,
  links,
  roomOffsets,
  westClasses,
  bay,
  centre,
  northern,
  landingX,
  stairWidth,
  entranceZ,
  galleryY,
  tread,
  stepLevel,
} from './site';
import type { ClassroomTextures } from './textures';

const storey = 3.78,
  height = storey * 5,
  length = 90;
const cement = makePaint(0xd1cec4, 0.87, 0.01);
const stone = makePaint(0x615e59, 0.73, 0.1);
const trim = makePaint(0xdadbd6, 0.37, 0.38);
const mullion = makePaint(0x737879, 0.28, 0.46);
const roof = makePaint(0x52687e, 0.51, 0.28);
const dark = makePaint(0x203341, 0.25, 0.32, { finish: 'pane' });
const wood = makePaint(0x724f36, 0.7);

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

function deck(g: T.Group, mat: T.Material, x: number, z: number, w: number, d: number, y = galleryY) {
  addBox(g, mat, x, (grade + y) / 2 - 0.05, z, w, y - grade + 0.1, d);
}
function pane(g: T.Group, x: number, y: number, z: number, width: number, side: number, detail = true) {
  addBox(g, dark, x + side * 0.03, y, z, 0.062, 1.77, width);
  addBox(g, trim, x + side * 0.09, y - 0.921, z, 0.21, 0.09, width + 0.15);
  if (!detail) return;
  for (const k of [-2, -1, 0, 1, 2]) addBox(g, trim, x + side * 0.083, y, z + width * k * 0.25, 0.063, 1.78, 0.049);
  for (const h of [0.37, 0.88]) addBox(g, mullion, x + side * 0.08, y + h, z, 0.066, 0.053, width);
}
// The 20 cm gap above the masonry runs right through the first storey too.
function rail(
  g: T.Group,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  n: number,
  axis: 'x' | 'z',
  solid: boolean,
  detail = true,
) {
  const along = axis === 'x';
  const span = (m: T.Material, h: number, w: number, t: number) =>
    addBox(g, m, x, y + h, z, along ? n : w, t, along ? w : n);
  span(mat, 0.43, 0.195, 0.86);
  span(stone, 0.878, 0.235, 0.046);
  span(mullion, ROOM.corridorRailingH - 0.02, 0.062, 0.046);
  if (detail) {
    const count = Math.ceil(n / 1.43);
    for (let j = 0; j < count; j++) {
      const d = n * ((j + 0.5) / count - 0.5);
      addBox(g, mullion, x + (along ? d : 0), y + 0.998, z + (along ? 0 : d), 0.037, 0.217, 0.037);
    }
  }
  if (solid) addObstacle(x, z, along ? n : 0.235, along ? 0.235 : n, 'gallery-rail');
}
function plate(texture: T.Texture) {
  return new T.MeshStandardMaterial({ map: texture, metalness: 0.15, roughness: 0.46 });
}

// The unoccupied rooms share 602's walls, glazing, doors and desk grid.
function emptyClass(g: T.Group, tex: ClassroomTextures, z: number, first: boolean) {
  const room = buildArchitecture(tex, z, tex.wingSigns[first ? 0 : 1]).staticGroup;
  for (const k of [-1, 1]) {
    addBox(room, trim, 0, 1.58, k * 4.53, 4.67, 1.44, 0.097);
    addBox(room, makePaint(0x163934), 0, 1.58, k * 4.47, 4.57, 1.34, 0.044);
  }
  addBox(room, wood, 0, 0.47, -3.77, 1.41, 0.94, 0.57);
  addObstacle(0, z - 3.77, 1.41, 0.57, 'lectern');
  const blue = makePaint(0x4669ac, 0.47),
    shell = makePaint(0xd6d6cf, 0.66);
  const { rowCentersZ, pairCentersX, deskW, deskH, deskD, pairGap } = DESK_LAYOUT;
  for (const rz of rowCentersZ)
    for (const px of pairCentersX) {
      addObstacle(px, z + rz + 0.185, deskW * 2 + pairGap, 0.79, 'empty-pair');
      for (const side of [-1, 1]) {
        const x = px + side * (deskW + pairGap) * 0.5;
        addBox(room, blue, x, deskH - 0.02, rz, deskW, 0.043, deskD);
        addBox(room, shell, x, deskH - 0.108, rz - 0.028, deskW - 0.043, 0.146, deskD - 0.053);
        addBox(room, blue, x, 0.452, rz + 0.391, 0.371, 0.042, 0.341);
        addBox(room, blue, x, 0.693, rz + 0.545, 0.367, 0.196, 0.033);
        for (const k of [-1, 1]) {
          addBox(room, mullion, x + 0.223 * k, 0.301, rz, 0.033, 0.603, 0.142);
          addBox(room, stone, x + 0.223 * k, 0.027, rz, 0.044, 0.05, 0.41);
          addBox(room, mullion, x + 0.153 * k, 0.37, rz + 0.51, 0.026, 0.74, 0.028);
          addBox(room, mullion, x + 0.153 * k, 0.219, rz + 0.251, 0.026, 0.438, 0.028);
        }
      }
    }
  g.add(room);
}

// Facing north, the west (left) flight rises alongside 601. The east
// passage drops to grade under the landing and leaves through the north wall.
function northeastStair(g: T.Group, tex: ClassroomTextures, facade: T.Material, floor: T.Material) {
  const z = wingEast + stairWidth / 2,
    side = wingEast + 2.15;
  const length = wall - landingX;
  deck(g, floor, (wall + landingX) / 2, z, length, stairWidth);
  for (let i = 0; i < 3; i++) {
    const d = tread * (i + 0.5),
      y = stepLevel(d);
    deck(g, cement, landingX - d, entranceZ, tread, 2.15, y);
    addBox(g, stone, landingX - tread * i - 0.013, y + 0.004, entranceZ, 0.024, 0.009, 2.07);
  }
  deck(g, cement, landingX - 3 * tread - 0.893, entranceZ, 1.785, 2.15, grade);
  const eastWall = wingEast + 0.1;
  addBox(g, facade, -5.545, height / 2, wingEast + stairWidth - 0.093, 3.41, height, 0.186);
  addObstacle(-5.545, wingEast + stairWidth - 0.093, 3.41, 0.186, 'stair-west-wall');
  for (const z of [eastWall, side + 0.09, side + 1.285]) {
    const long = z === eastWall;
    addBox(g, stone, long ? -1.705 : -5.545, grade * 0.5, z, long ? 11.09 : 3.41, -grade, long ? 0.207 : 0.183);
  }
  addBox(g, stone, -7.14, grade * 0.5, side + 1.285, 0.227, -grade, 2.57);
  addBox(g, stone, -5.545, grade * 0.5, wingEast + stairWidth - 0.093, 3.41, -grade, 0.19);
  for (const p of [-3.5, -1.75, 0, 1.75]) {
    addBox(g, mullion, p, 0.422, side + 0.023, 0.036, 0.838, 0.036);
  }
  addRod(g, mullion, -3.84, 0.846, side + 0.023, 1.76, 0.846, side + 0.023, 0.031);
  addBox(g, facade, -2.755, storey - 0.096, entranceZ, 8.992, 0.19, 2.15);
  addBox(g, stone, -1.65, 0.094, wingEast + 0.207, 10.93, 0.189, 0.027);
  addBox(g, facade, -1.705, height / 2, eastWall, 11.09, height, 0.2);
  addObstacle(-1.705, eastWall, 11.09, 0.2, 'east-stair-wall');
  addBox(g, facade, -7.14, height / 2, side + 1.285, 0.22, height, 2.57);
  addObstacle(-7.14, side + 1.285, 0.22, 2.57, 'landing-wall');
  addBox(g, facade, -5.545, height / 2, side + 0.09, 3.41, height, 0.18);
  addObstacle(-5.545, side + 0.09, 3.41, 0.18, 'entry-return');
  addObstacle(-1.107, side + 1.285, 5.655, 2.57, 'upper-flight');
  addBox(g, stone, -1.07, 0.068, side + 0.043, 5.54, 0.135, 0.086);
  for (let i = 0; i < 5; i++) {
    const y = i * storey;
    if (i) addBox(g, facade, -7.14, y + 1.89, entranceZ, 0.22, storey, 2.15);
    addBox(g, facade, -7.14, y + 3.28, entranceZ, 0.22, 1, 2.15);
    for (const k of [0, 1, 2]) {
      const xc = -5.55 + 3.175 * k;
      addBox(g, dark, xc, y + 1.83, wingEast - 0.018, 2.67, 2.06, 0.058);
      for (const f of [-1, 0, 1]) addBox(g, trim, xc + 1.32 * f, y + 1.83, wingEast - 0.067, 0.046, 2.092, 0.064);
      addBox(g, trim, xc, y + 2.24, wingEast - 0.067, 2.71, 0.053, 0.051);
    }
    if (i === 4) continue;
    const run = 0.31,
      rise = storey / 22;
    for (const f of [0, 1]) {
      const start = 1.686 - f * run * 11,
        dir = f ? 1 : -1,
        base = y + f * storey * 0.5;
      const edge = side + 0.081 + (1 - f) * 1.23;
      for (let j = 0; j < 11; j++) {
        const x = start + dir * (j + 0.5) * run,
          h = base + rise * (j + 1);
        addBox(g, cement, x, h - 0.148, edge + 0.556, run, 0.296, 1.189);
        addBox(g, stone, x - dir * 0.137, h + 0.001, edge + 0.556, 0.034, 0.009, 1.184);
        if (j % 2 === 0) addBox(g, mullion, x, h + 0.406, edge, 0.038, 0.84, 0.038);
      }
      addRod(g, mullion, start, base + 0.91, edge, start + dir * run * 11, base + storey * 0.5 + 0.91, edge, 0.037);
    }
    addBox(g, cement, -4.48, y + storey * 0.5 - 0.11, side + 1.27, 5.52, 0.22, 2.56);
    addBox(g, cement, 2.76, y + storey - 0.093, z, 2.141, 0.19, stairWidth);
  }
  addBox(g, plate(tex.campusSigns[0]), -7.29, 3.256, z, 0.075, 0.766, 2.285);
  addBox(g, plate(tex.wingSigns[4]), -7.011, 3.16, entranceZ, 0.049, 0.322, 0.894);
  addBox(g, plate(tex.wingSigns[5]), 2.121, 2.719, side + 1.34, 0.067, 0.336, 0.95);
  addBox(g, cement, 2.06, 2.897, z, 0.156, 0.35, stairWidth);
}

function corridorFloor(tex: ClassroomTextures) {
  const mat = new T.MeshStandardMaterial({
    map: tex.terrazzo.map,
    normalMap: tex.terrazzo.normalMap,
    normalScale: new T.Vector2(0.23, 0.23),
    roughness: 0.68,
  });
  mat.userData.finish = 'floor';
  return mat;
}
export function teachingBlock(tex: ClassroomTextures) {
  const g = new T.Group(),
    stucco = facadeMaterial(tex);
  const tile = new T.MeshStandardMaterial({ map: tex.whiteTile.map, roughness: 0.49 });
  const floor = corridorFloor(tex);
  const gallery = (wall + parapet) / 2;
  deck(g, floor, gallery, centre, parapet - wall, length);
  const endOf601 = wingEast + stairWidth;
  deck(g, stone, 0, (wingWest + endOf601) / 2, 2 * wall, wingWest - endOf601, -0.04);
  for (const [i, z] of roomOffsets.entries()) if (i) emptyClass(g, tex, z, i === 1);
  northeastStair(g, tex, stucco, floor);
  const { z0, z1, z: axis } = links[0];
  const placeDoor = (z: number, side: number, sign: T.Texture) => {
    const frame = new T.MeshStandardMaterial({ map: tex.doorWood.map, color: 0xdcb994, roughness: 0.53 });
    addBox(g, wood, wall + 0.024, 1.385, z, 0.064, 2.77, 1.147);
    addBox(g, frame, wall + 0.071, 1.088, z, 0.042, 2.147, 1.01);
    addBox(g, dark, wall + 0.076, 2.481, z, 0.039, 0.423, 1.01);
    addBox(g, dark, wall + 0.107, 1.647, z, 0.024, 0.604, 0.644);
    addBox(g, mullion, wall + 0.119, 1.647, z, 0.03, 0.604, 0.028);
    addBox(g, trim, wall + 0.119, 0.969, z + side * 0.341, 0.091, 0.036, 0.19);
    addBox(g, plate(sign), wall + 0.061, 1.982, z + side * 0.826, 0.036, 0.19, 0.51);
  };
  const staff = (z: number, width: number, side: number) => {
    addBox(g, stucco, 0, storey / 2, z, 2 * wall, storey, width);
    addBox(g, tile, wall + 0.014, 0.585, z, 0.025, 1.17, width);
    addBox(g, stone, wall + 0.03, 0.064, z, 0.038, 0.126, width);
    addObstacle(0, z, 2 * wall, width, 'staff');
    pane(g, wall, 1.962, z + side * 0.72, width * 0.506, 1);
    for (const s of [-1, 1]) pane(g, -wall, 1.96, z + s * width * 0.234, width * 0.367, -1);
    placeDoor(z - side * (width / 2 - 1.28), side, tex.wingSigns[2]);
  };
  staff(z0 - office * 0.5, office, 1);
  staff(z1 + office * 0.5, office, -1);
  const wcStart = westClasses + 2 * bay,
    wcEnd = wingWest - bay,
    wc = (wcEnd + wcStart) / 2;
  addBox(g, stucco, 0, 1.88, wc, wall * 2, 3.76, wcEnd - wcStart);
  addObstacle(0, wc, wall * 2, wcEnd - wcStart, 'wc');
  placeDoor(wc - 2.16, 1, tex.wingSigns[3]);
  placeDoor(wc + 2.16, -1, tex.wingSigns[3]);
  for (let i = 0; i < 5; i++) addBox(g, dark, wall + 0.066, 2.671, wc + i * 0.51 - 1.02, 0.076, 0.55, 0.395);

  const postZ = [
    endOf601,
    endOf601 + bay / 2,
    -bay / 2,
    0,
    bay / 2,
    z0 - office / 2,
    z0,
    z1,
    z1 + office / 2,
    westClasses,
  ];
  for (let j = 1; j <= 4; j++) postZ.push(westClasses + bay * 0.5 * j);
  postZ.push(wc, wcEnd, wingWest - bay / 2, wingWest - 0.21, wingEast + 0.22);
  for (const z of postZ) {
    addBox(g, stucco, parapet - 0.235, height / 2, z, 0.461, height, 0.448);
    addBox(g, stone, parapet - 0.235, 0.229, z, 0.477, 0.479, 0.466);
    addObstacle(parapet - 0.235, z, 0.48, 0.467, 'arcade-post');
  }
  for (let i = 0; i < 5; i++) {
    const y = storey * i;
    rail(g, stucco, parapet - 0.12, y, centre, length, 'z', !i);
    rail(g, stucco, gallery, y, wingEast + 0.109, parapet - wall, 'x', !i);
    if (i) rail(g, stucco, gallery, y, wingWest - 0.104, parapet - wall, 'x', false);
    addBox(g, stucco, parapet - 0.17, y + storey - 0.274, centre, 0.412, 0.554, length);
    addBox(g, cement, gallery, y + storey - 0.094, centre, parapet - wall + 0.18, 0.19, length + 0.14);
    for (const end of [wingEast + 0.13, wingWest - 0.13])
      addBox(g, stucco, gallery, y + storey - 0.26, end, parapet - wall, 0.52, 0.28);
    if (i) {
      for (const [a, b] of [
        [endOf601, z0],
        [z1, wingWest],
      ]) {
        addBox(g, stucco, 0, y + storey * 0.5, (a + b) / 2, 2 * wall, storey, b - a);
      }
      for (const z of [...roomOffsets, z0 - office * 0.5, z1 + office * 0.5, wc]) {
        for (const w of NORTH_WINDOWS) pane(g, -wall, y + 1.93, z + (w.z0 + w.z1) * 0.5, w.z1 - w.z0, -1, false);
        pane(g, wall, y + 1.99, z, 4.625, 1, false);
        for (const side of [-1, 1]) {
          if ((z === z0 - office * 0.5 && side > 0) || (z === z1 + office * 0.5 && side < 0)) continue;
          addBox(g, wood, wall + 0.037, y + 1.094, z + side * 3.45, 0.072, 2.188, 1.04);
          addBox(g, dark, wall + 0.037, y + 2.494, z + side * 3.45, 0.072, 0.49, 1.04);
        }
      }
    }
    addBox(g, cement, -1.7, y + storey - 0.094, axis, 11.116, 0.19, z1 - z0);
    if (i > 0) addBox(g, cement, -1.7, y + storey - 0.094, wingEast + stairWidth / 2, 11.116, 0.19, stairWidth);
    addBox(g, stucco, -wall, y + storey - 0.159, (wingWest + endOf601) * 0.5, 0.244, 0.318, wingWest - endOf601);
    addBox(g, stucco, wall, y + storey - 0.266, centre, 0.213, 0.531, length);
    if (!i)
      for (const z of postZ.slice(0, -1)) {
        addBox(g, trim, gallery, 3.514, z, 0.092, 0.092, 1.145);
        addBox(g, makePaint(0xfff6df, 0.4, 0, { emissiveIntensity: 1.87 }), gallery, 3.458, z, 0.068, 0.027, 1.087);
      }
  }
  for (const z of roomOffsets) {
    addRod(g, mullion, -wall - 0.157, grade, z + 4.48, -wall - 0.157, height, z + 4.48, 0.063, 8);
    addObstacle(-wall - 0.157, z + 4.48, 0.19, 0.19, 'drain');
  }
  for (let i = 0; i < 3; i++) {
    const d = tread * (i + 0.5);
    deck(g, cement, gallery, wingWest + d, parapet - wall, tread, stepLevel(d));
  }
  for (const dir of [-1, 1]) {
    addBox(g, roof, dir * 3.72, height + 0.782, centre - 7.5, 7.76, 0.16, 75.23, 0, 0, -dir * 0.193);
    addBox(g, trim, dir * 7.54, height + 0.082, centre - 7.5, 0.123, 0.22, 75.26);
  }
  addBox(g, roof, 0, height + 1.54, centre - 7.5, 0.223, 0.166, 75.31);
  addBox(g, cement, 0, height + 0.304, wingWest - 7.5, 14.8, 0.612, 15.02);
  return g;
}

export function skywalk(g: T.Group, tex: ClassroomTextures) {
  const facade = facadeMaterial(tex);
  const first = links[0],
    flooring = corridorFloor(tex);
  for (const side of [-1, 1]) {
    addBox(g, stone, 0, 0.084, first.z + side * 3.775, 2 * wall, 0.169, 0.064);
    addBox(g, trim, 0, 1.221, first.z + side * 3.774, 2 * wall, 0.046, 0.069);
  }
  deck(g, flooring, 0, first.z, 2 * wall, first.z1 - first.z0, 0);
  for (const [i, link] of links.entries()) {
    const xa = northern[i].x + 7.25,
      xb = i ? northern[i - 1].x - 7.25 : -wall;
    const { z0, z1, z } = link;
    const d = xb - xa,
      x = (xb + xa) / 2;
    deck(g, flooring, x, z, d, z1 - z0);
    for (let k = 0; k < 6; k++) {
      const dx = xa + (d * (k + 0.5)) / 6;
      addBox(g, trim, dx, 3.49, z, 0.112, 0.107, 1.413);
      addBox(g, makePaint(0xfff6df, 0.4, 0, { emissiveIntensity: 1.87 }), dx, 3.422, z, 0.087, 0.031, 1.374);
      addBox(g, stone, dx, 0.001, z, 0.039, 0.033, z1 - z0);
    }
    for (let floor = 0; floor < 5; floor++) {
      const y = floor * storey;
      addBox(g, cement, x, y + storey - 0.12, z, d, 0.25, z1 - z0);
      for (const side of [-1, 1]) {
        const edge = z + side * ((z1 - z0) / 2 - 0.177);
        rail(g, cement, x, y, edge, d, 'x', !floor, !i);
        for (let j = 1; j < 6; j++) {
          const px = xa + (j * d) / 6;
          addBox(g, facade, px, y + storey * 0.5, edge, 0.48, storey, 0.439);
          if (!floor) addObstacle(px, edge, 0.48, 0.439, 'link-post');
        }
      }
    }
  }
  // Leave an opening through each subsequent block, aligned with both
  // adjoining links. Their slight eastward jog is present in the survey.
  for (const [index, { x, z, opening }] of northern.entries()) {
    const east = z - 45,
      west = z + 45;
    const left = opening - 3.8,
      right = opening + 3.8;
    const south = x + 7.25,
      north = x - 7.25;
    deck(g, flooring, x, opening, 14.5, 7.6);
    for (const [a, b] of [
      [east, left],
      [right, west],
    ]) {
      const mid = (a + b) / 2;
      addBox(g, facade, x - 1.6, (height + grade) / 2, mid, 11.3, height - grade, b - a);
      addObstacle(x - 1.6, mid, 11.3, b - a, 'northern-classrooms');
      addObstacle(x + 5.65, mid, 3.2, b - a, 'northern-gallery');
      for (let f = 0; f < 5; f++) {
        const y = f * storey;
        rail(g, facade, south - 0.146, y, mid, b - a, 'z', false, false);
        const count = Math.round((b - a) / 4.7);
        for (let j = 0; j < count; j++) {
          const p = a + ((j + 0.5) * (b - a)) / count;
          addBox(g, cement, south - 0.234, y + 1.89, a + (j * (b - a)) / count, 0.437, storey, 0.41);
          pane(g, north, y + 1.936, p, 3.344, -1, false);
          if (j % 2 === 0) addBox(g, wood, x + 4.087, y + 1.136, p, 0.094, 2.272, 1.01);
          else pane(g, x + 4.05, y + 1.998, p, 3.44, 1, false);
        }
      }
    }
    for (let f = 0; f < 5; f++) addBox(g, cement, x, (f + 1) * storey - 0.109, z, 14.81, 0.218, 90.13);
    for (const sign of [-1, 1])
      addBox(g, roof, x + sign * 3.72, height + 0.78, z - 7.5, 7.77, 0.16, 75.33, 0, 0, -sign * 0.194);
    if (index === northern.length - 1) rail(g, facade, north, 0, opening, 7.6, 'z', true);
  }
}
