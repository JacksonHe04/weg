import * as T from 'three';
import { addBall, addRod, batchStaticGroup, makePaint, seededRandom } from './parts';

type Point = [number, number, number];
type Section = [y: number, width: number, depth: number, z: number, x?: number];
type Cloth = T.MeshStandardMaterial;

// Loft horizontal cross sections. Distort the outline slightly at the seams,
// keeping neighbouring rings aligned so the normals follow the drape.
function loft(group: T.Group, mat: Cloth, rings: Section[], crease = 0, sides = 16) {
  const coords: number[] = [];
  const faces: number[] = [];
  const colors: number[] = [];
  const phase = rings[0][3] * 49 + rings[rings.length - 1][0] * 18;
  rings.forEach(([y, w, d, z, x = 0], i) => {
    for (let k = 0; k < sides; k++) {
      const a = (k * Math.PI * 2) / sides;
      const b = a + 0.16 * Math.sin(3 * a + y * 6 + phase);
      const ridges = Math.sin(7 * b + y * 6) + 0.68 * Math.sin(11 * b - y * 13 + phase);
      const tension = Math.sin(y * 68 - 3 * a + Math.sin(5 * a) * 1.5 + phase);
      const f = crease * (0.74 * ridges + 0.48 * tension);
      const shade = crease ? 0.86 + 0.11 * ridges + 0.1 * tension : 1;
      colors.push(shade, shade, shade);
      coords.push(x + Math.sin(a) * (w + f), y + crease * Math.sin(b * 3 + phase), z + Math.cos(a) * (d + f));
      if (i) {
        const p = (i - 1) * sides + k;
        const q = (i - 1) * sides + ((k + 1) % sides);
        faces.push(p, q, p + sides, p + sides, q, q + sides);
      }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  const mesh = new T.Mesh(g, mat);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}

// Cross sections run from the proximal joint to the distal one.
function limb(g: T.Group, mat: Cloth, start: Point, end: Point, r0: number, r1: number, folds = 0) {
  const v = new T.Vector3(...end).sub(new T.Vector3(...start));
  const length = v.length();
  const mesh = loft(
    g,
    mat,
    [
      [-0.013, 0.006, 0.006, 0],
      [0, r0, r0, 0],
      [length * 0.33, r0 * 1.04, r0, 0],
      [length * 0.78, r1 * 1.08, r1 * 1.08, 0],
      [length, r1, r1, 0],
      [length + 0.008, 0.003, 0.003, 0],
    ],
    folds,
    r0 < 0.015 ? 5 : 9,
  );
  mesh.position.set(...start);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
}

// Hair sections grow from an irregular hairline behind each ear towards a
// swept crown. Short tapered locks use the same surface as the underlying cap.
function haircut(head: T.Group, hair: Cloth, style: number, rand: () => number) {
  const long = style >= 3,
    swept = rand() > 0.5 ? 1 : -1;
  const volume = 0.003 + rand() * 0.01 + (style === 2 ? 0.013 : 0);
  const point = (a: number, t: number, lift = 0): Point => {
    const side = Math.sin(a),
      back = Math.cos(a);
    const brow = T.MathUtils.smoothstep(-back, 0.12, 0.9);
    const bottom =
      (long ? -0.023 : 0.003) +
      0.037 * Math.pow(side, 4) +
      brow * (long ? 0.135 : 0.091) +
      0.005 * Math.sin(7 * a) +
      0.003 * Math.sin(19 * a);
    const theta = Math.asin(T.MathUtils.clamp((bottom - 0.075) / 0.116, -0.94, 0.88));
    const p = T.MathUtils.lerp(theta, Math.PI / 2, t);
    const angle = a + swept * t * (0.38 + 0.26 * brow);
    const bulge = volume * (0.52 + 0.48 * Math.sin(p)) + 0.002 * Math.cos(14 * a + 3 * t) + lift;
    const r = Math.cos(p);
    return [
      Math.sin(angle) * (0.09 + bulge) * r + swept * t * t * 0.014,
      0.075 + Math.sin(p) * (0.116 + bulge),
      Math.cos(angle) * (0.108 + bulge) * r - 0.006 + t * t * 0.014 + 0.014 * back * (1 - t),
    ];
  };
  const positions: number[] = [],
    colors: number[] = [],
    indices: number[] = [];
  const vertex = (a: number, t: number, lift: number, v: number) => {
    positions.push(...point(a, t, lift));
    colors.push(v, v, v);
  };
  const quad = (u: number, v: number, w: number, x: number) => indices.push(u, v, w, w, v, x);
  const cols = 29;
  for (let j = 0; j <= 9; j++)
    for (let i = 0; i < cols; i++) {
      const a = (Math.PI * 2 * i) / cols;
      vertex(a, j / 9, 0, 0.57 + rand() * 0.36 + j * 0.036);
      const k = j * cols + i,
        n = j * cols + ((i + 1) % cols);
      if (j) quad(k - cols, n - cols, k, n);
    }
  for (let i = 0; i < 74; i++) {
    const a = i * 2.39996;
    const width = 0.016 + rand() * 0.082;
    const start = i < 43 ? -rand() * (long ? 0.09 : 0.064) : rand() * 0.73;
    const length = 0.16 + rand() * 0.27;
    const k = positions.length / 3;
    const light = 0.7 + rand() * 1.31;
    for (let j = 0; j <= 3; j++) {
      const t = start + (length * j) / 3;
      const d = a + swept * (j - 1) * 0.033;
      const l = [0.001, 0.005, 0.004, -0.001][j] * (style === 2 ? 1.52 : 1);
      for (const s of [-1, 1])
        vertex(d + s * width * (j === 0 ? 0.028 : 0.55), Math.min(0.999, t), l, light * (s < 0 ? 0.65 : 1));
      if (j) quad(k + j * 2 - 2, k + j * 2 - 1, k + j * 2, k + j * 2 + 1);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const cap = new T.Mesh(geo, hair);
  cap.castShadow = cap.receiveShadow = true;
  head.add(cap);
  if (style === 3 || style === 4) {
    const high = style === 3 ? 0.055 : 0;
    const swing = (rand() - 0.5) * 0.133;
    loft(
      head,
      hair,
      [
        [-0.201 + 2 * high, 0.009, 0.008, 0.171, swing],
        [-0.166 + 2 * high, 0.029, 0.023, 0.167, swing * 0.9],
        [-0.114 + 2 * high, 0.039, 0.03, 0.162, swing * 0.5],
        [-0.059 + high, 0.042, 0.038, 0.153, swing * 0.18],
        [0.016 + high, 0.034, 0.036, 0.145],
        [0.054 + high, 0.022, 0.025, 0.116],
        [0.067 + high, 0.019, 0.016, 0.101],
      ],
      0.0036,
      22,
    );
    addBall(head, makePaint(0x373039), 0, 0.048 + high, 0.122, 0.029, 0.023, 0.02);
  } else if (style === 5) {
    loft(
      head,
      hair,
      [
        [-0.134, 0.081, 0.034, 0.056],
        [-0.107, 0.111, 0.063, 0.048],
        [-0.032, 0.107, 0.068, 0.046],
        [0.051, 0.095, 0.082, 0.037],
        [0.124, 0.076, 0.061, 0.02],
      ],
      0.005,
      27,
    );
  }
}
function portrait(skin: Cloth, hair: Cloth, style: number, glasses: boolean, rand: () => number) {
  const head = new T.Group();
  const face = loft(
    head,
    skin,
    [
      [-0.038, 0.017, 0.023, -0.065],
      [-0.034, 0.035, 0.041, -0.054],
      [-0.026, 0.049, 0.052, -0.044],
      [-0.015, 0.059, 0.065, -0.035],
      [0.008, 0.066, 0.078, -0.024],
      [0.021, 0.071, 0.085, -0.016],
      [0.036, 0.077, 0.088, -0.013],
      [0.056, 0.077, 0.09, -0.009],
      [0.07, 0.078, 0.094, -0.009],
      [0.095, 0.08, 0.092, -0.009],
      [0.132, 0.073, 0.083, -0.002],
      [0.17, 0.046, 0.051, 0],
    ],
    0,
    32,
  );
  // Sculpt eye sockets, nose bridge and philtrum into the cheek surface.
  const { position, color } = face.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i),
      x = Math.abs(position.getX(i)),
      z = position.getZ(i);
    if (z > -0.03) continue;
    const bell = (dx: number, dy: number, w: number, h: number) => Math.exp(-((dx / w) ** 2 + (dy / h) ** 2));
    const eye = bell(x - 0.032, y - 0.054, 0.023, 0.014);
    const nose = bell(x, y - 0.032, 0.012, 0.022);
    position.setZ(i, z + eye * 0.006 - 0.022 * nose - 0.004 * bell(x, y - 0.005, 0.027, 0.012));
    const light = 1 - 0.34 * eye - 0.11 * nose - 0.24 * bell(x, y + 0.044, 0.1, 0.02);
    color.setXYZ(i, light, light - 0.057, light - 0.051);
  }
  face.geometry.computeVertexNormals();
  const ink = makePaint(0x2d2224, 0.87),
    lip = makePaint(0x915344, 0.89);
  for (const s of [-1, 1]) {
    addBall(head, skin, s * 0.076, 0.043, -0.001, 0.012, 0.026, 0.015);
    addBall(head, lip, s * 0.085, 0.046, -0.001, 0.003, 0.016, 0.008);
    addBall(head, skin, s * 0.087, 0.04, -0.005, 0.003, 0.008, 0.006);
    const sclera = addBall(head, makePaint(0xc6a997, 0.36, 0), s * 0.032, 0.054, -0.087, 0.012, 0.0032, 0.003);
    sclera.rotation.y = -s * 0.46;
    const eye = addBall(head, ink, s * 0.032, 0.054, -0.09, 0.0038, 0.0032, 0.002);
    addRod(head, lip, s * 0.019, 0.057, -0.095, s * 0.044, 0.057, -0.081, 0.0011, 4);
    eye.rotation.y = -s * 0.46;
    addRod(head, ink, s * 0.017, 0.069, -0.102, s * 0.04, 0.073, -0.091, 0.0028, 5);
    addRod(head, ink, s * 0.04, 0.073, -0.091, s * 0.055, 0.068, -0.076, 0.0019, 5);
    if (glasses) {
      addRod(head, ink, s * 0.078, 0.061, 0.012, s * 0.066, 0.066, -0.111, 0.0019, 5);
      for (let k = 0; k < 12; k++) {
        const p = (a: number): Point => [
          s * (0.035 + 0.029 * Math.cos(a)),
          0.055 + 0.019 * Math.sin(a),
          -0.112 + 0.006 * Math.cos(a),
        ];
        addRod(head, ink, ...p((k * Math.PI) / 6), ...p(((k + 1) * Math.PI) / 6), 0.00145, 4);
      }
    }
  }
  if (glasses) addRod(head, ink, -0.01, 0.059, -0.117, 0.01, 0.059, -0.117, 0.0016, 5);
  addRod(head, lip, -0.016, 0.003, -0.103, 0, 0.002, -0.106, 0.0016, 6);
  addRod(head, lip, 0.016, 0.003, -0.103, 0, 0.002, -0.106, 0.0016, 6);
  haircut(head, hair, style, rand);
  head.scale.set(0.955 + rand() * 0.12, 0.96 + rand() * 0.08, 0.96 + rand() * 0.1);
  return batchStaticGroup(head);
}

const tops = [0xe6e5df, 0xf3efe6, 0xece9e3, 0xd5dbe2, 0x242431, 0x25242a, 0x8cbdc7, 0x537864, 0xd6b4b3, 0x315477];
const trousers = [0x23242a, 0x232838, 0x3e4147, 0x1b1b20, 0x565664];
type Motion = (t: number) => void;

export function seatClassmate(chair: T.Group, dynamic: T.Group, motions: Motion[], row: number, col: number) {
  const rand = seededRandom(63012 + row * 7229 + col * 131);
  const pick = (colors: number[]) => colors[Math.floor(rand() * colors.length)];
  const skin = makePaint(pick([0xdda484, 0xcb9473, 0xe3b294, 0xb67c5f]), 0.83, 0);
  const hair = makePaint(pick([0x292225, 0x201d23, 0x352a28, 0x201c20]), 0.76, 0.01);
  const pants = makePaint(pick(trousers), 0.94, 0);
  const jacket = row === 6 ? col === 5 : rand() < 0.09;
  const backRow = [0xf5f2ea, 0xedebe6, 0x51765b, 0x24232a, 0x588d8b, 0x1e1d24, 0x28282b, 0xe1dfda];
  const color =
    row === 6
      ? backRow[col]
      : row === 5 && col === 4
        ? 0x68a9a1
        : row === 5 && col === 3
          ? 0xe9d8b8
          : row < 4 && rand() < 0.8
            ? tops[col % 4]
            : pick(tops);
  const shirt = makePaint(jacket ? 0x35353e : color, 0.91, 0);
  const trim = makePaint(jacket ? 0xeae6de : pick([0x375181, 0x314267, 0xc9ceda]), 0.85, 0);
  const style = row === 6 ? [4, 2, 1, 2, 1, 0, 1, 5][col] : Math.floor(rand() * 6);
  const bent = (row === 6 && (col === 5 || col === 6)) || (row < 6 && rand() < 0.16);
  const tilt = rand() * 0.126 - 0.063;
  const lean = bent ? 0.255 + rand() * 0.062 : 0.072 + rand() * 0.091;
  const shoulder = 0.981 + rand() * 0.109 - (bent ? 0.081 : 0);
  const w = 0.94 + rand() * 0.22;
  const torso = new T.Group();
  chair.add(torso);
  torso.rotation.y = (col - 3.5) * 0.057 + (rand() - 0.5) * 0.35;

  // A few school bags tucked under the chair on the aisle side.
  if ((row * 5 + col) % 4 === 3 || (col === 5 && row === 6)) {
    const bag = new T.Group();
    bag.position.set(col % 2 === 0 ? -0.225 : 0.225, 0, 0.03);
    bag.rotation.z = col % 2 === 0 ? -0.065 : 0.065;
    const fabric = makePaint(col % 3 ? 0x22212d : 0x323947, 0.92);
    loft(
      bag,
      fabric,
      [
        [0.002, 0.062, 0.129, 0],
        [0.061, 0.076, 0.139, 0],
        [0.28, 0.064, 0.127, 0],
        [0.345, 0.053, 0.093, 0],
        [0.36, 0.006, 0.008, 0],
      ],
      0.004,
      12,
    );
    addBall(bag, fabric, 0, 0.143, 0.107, 0.062, 0.104, 0.057);
    addRod(bag, trim, -0.038, 0.18, 0.151, 0.038, 0.18, 0.151, 0.003);
    addRod(bag, fabric, 0, 0.34, -0.04, 0, 0.395, 0, 0.009);
    addRod(bag, fabric, 0, 0.395, 0, 0, 0.34, 0.04, 0.009);
    chair.add(bag);
  }

  const shoe = makePaint(rand() < 0.5 ? 0xe7e3d8 : 0x2a2c32, 0.7);
  for (const s of [-1, 1]) {
    const hip: Point = [s * 0.082, 0.505, 0.01];
    const knee: Point = [s * (0.097 + rand() * 0.042), 0.488, -0.34];
    const ankle: Point = [knee[0] + rand() * 0.05 - 0.025, 0.103, -0.22 - rand() * 0.17];
    limb(chair, pants, hip, knee, 0.079, 0.064, 0.005);
    limb(chair, pants, knee, ankle, 0.067, 0.044, 0.004);
    addBall(chair, pants, ...knee, 0.065, 0.066, 0.06);
    addBall(chair, shoe, ankle[0], 0.063, ankle[2] - 0.038, 0.054, 0.055, 0.118);
    addBall(chair, makePaint(0xb9b9b7), ankle[0], 0.025, ankle[2] - 0.039, 0.055, 0.024, 0.119);
  }
  const shoulderZ = 0.01 - lean;
  const pattern: Section[] = [
    [0.462, 0.139 * w, 0.099, 0.017],
    [0.512, 0.176 * w, 0.126, 0.013],
    [0.537, 0.179 * w, 0.124, 0.009],
    [0.556, 0.162 * w, 0.116, 0.006],
    [0.583, 0.174 * w, 0.121, 0.004],
    [0.61, 0.16 * w, 0.107, 0.001],
    [0.638, 0.166 * w, 0.118, -0.003],
    [0.677, 0.162 * w, 0.117, -lean * 0.105, tilt * 0.23],
    [0.724, 0.165 * w, 0.123, -lean * 0.25, tilt * 0.46],
    [shoulder - 0.125, 0.179 * w, 0.127, shoulderZ + 0.056, tilt * 0.89],
    [shoulder - 0.079, 0.19 * w, 0.126, shoulderZ + 0.024, tilt],
    [shoulder - 0.043, 0.196 * w, 0.117, shoulderZ + 0.009, tilt],
    [shoulder - 0.017, 0.188 * w, 0.103, shoulderZ, tilt],
    [shoulder + 0.004, 0.15 * w, 0.088, shoulderZ - 0.004, tilt],
    [shoulder + 0.027, 0.091, 0.072, shoulderZ - 0.014, tilt],
    [shoulder + 0.034, 0.056, 0.054, shoulderZ - 0.022, tilt],
  ];
  const plain = makePaint(0xeeeae2, 0.86);
  const stitch = makePaint(jacket ? 0x626774 : color, 0.93);
  const top = loft(torso, shirt, pattern, 0.0062, 36);
  const { position, color: dye } = top.geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i),
      x = position.getX(i);
    const hem = T.MathUtils.smoothstep(y, 0.46, 0.78);
    const high = T.MathUtils.smoothstep(y, shoulder - 0.08, shoulder + 0.034);
    const occlusion = (0.51 + 0.49 * hem) * (1 - 0.38 * high);
    const band = shoulder - y + (x - tilt) * 0.16;
    const contrast = jacket && ((band > 0.115 && band < 0.205) || (x - tilt > 0.058 && band > 0.15 && band < 0.31));
    const value = occlusion * dye.getX(i);
    for (let k = 0; k < 3; k++) {
      const channel = ['r', 'g', 'b'][k] as 'r' | 'g' | 'b';
      dye.setComponent(i, k, value * (contrast ? plain.color[channel] / shirt.color[channel] : 1));
    }
    position.setY(i, y + (x - tilt) * tilt * 1.6 * hem);
  }
  top.geometry.computeVertexNormals();
  if (row === 6 && col === 3) {
    // A screen-printed line drawing following the actual folds of the shirt.
    const surface = (column: number, ring: number): Point => {
      const i = ring * 36 + ((36 + column) % 36);
      return [position.getX(i), position.getY(i), position.getZ(i) + 0.0023];
    };
    const ink = makePaint(0xcac9c4, 0.93);
    for (let i = -4; i <= 4; i++)
      for (let j = 5; j <= 11; j++) {
        if (i < 4) addRod(torso, ink, ...surface(i, j), ...surface(i + 1, j), 0.00084, 4);
        if (j < 11) addRod(torso, ink, ...surface(i, j), ...surface(i, j + 1), 0.00084, 4);
      }
  }
  const collar = rand() < 0.48 ? trim : stitch;
  loft(
    torso,
    collar,
    [
      [shoulder + 0.019, 0.105, 0.081, shoulderZ - 0.011, tilt],
      [shoulder + 0.031, 0.088, 0.076, shoulderZ - 0.014, tilt],
      [shoulder + 0.041, 0.074, 0.065, shoulderZ - 0.019, tilt],
      [shoulder + 0.042, 0.059, 0.052, shoulderZ - 0.021, tilt],
    ],
    0.001,
    24,
  );
  const neck: Point = [tilt, shoulder + (bent ? 0.056 : 0.078), shoulderZ - 0.052];
  loft(torso, skin, [
    [shoulder - 0.018, 0.069, 0.063, shoulderZ - 0.027, tilt],
    [shoulder + 0.04, 0.061, 0.054, shoulderZ - 0.032, tilt],
    [shoulder + 0.072, 0.054, 0.051, shoulderZ - 0.048, tilt],
    [shoulder + 0.102, 0.057, 0.055, shoulderZ - 0.057, tilt],
  ]);
  if (jacket) {
    loft(
      torso,
      shirt,
      [
        [shoulder - 0.152, 0.041, 0.016, shoulderZ + 0.175, tilt - 0.034],
        [shoulder - 0.122, 0.106, 0.041, shoulderZ + 0.145, tilt - 0.026],
        [shoulder - 0.085, 0.137, 0.058, shoulderZ + 0.113, tilt - 0.008],
        [shoulder - 0.05, 0.138, 0.063, shoulderZ + 0.098, tilt],
        [shoulder - 0.01, 0.132, 0.052, shoulderZ + 0.082, tilt],
        [shoulder + 0.021, 0.109, 0.057, shoulderZ + 0.038, tilt],
        [shoulder + 0.049, 0.072, 0.039, shoulderZ + 0.017, tilt],
      ],
      0.009,
      26,
    );
  }
  // Fit the sleeve above the deltoid, easing out towards a folded hem.
  // No exposed ball joint between the shirt yoke and the upper arm.
  for (const s of [-1, 1]) {
    const joint: Point = [tilt + s * 0.154 * w, shoulder - 0.038 + s * 0.15 * tilt * 1.6, shoulderZ];
    const elbow: Point = [s * (0.187 + rand() * 0.043), 0.794, -0.269 + rand() * 0.062];
    const thinking = !bent && (row * 8 + col) % 5 === 0 && s === 1;
    const hand: Point = thinking
      ? [tilt + 0.055, shoulder + 0.06, shoulderZ - 0.153]
      : [s * (0.053 + rand() * 0.069), 0.779, -0.372 - rand() * 0.085];
    const sleeve: Section[] = [];
    for (const [t, r] of [
      [0.79, 0.064],
      [0.78, 0.069],
      [0.74, 0.07],
      [0.71, 0.068],
      [0.61, 0.069],
      [0.49, 0.068],
      [0.35, 0.072],
      [0.2, 0.076],
      [0.07, 0.068],
      [-0.06, 0.046],
      [-0.113, 0.024],
      [-0.14, 0.003],
    ]) {
      const q = T.MathUtils.lerp;
      sleeve.push([
        q(joint[1], elbow[1], t),
        r,
        r * 1.13,
        q(joint[2], elbow[2], t),
        q(joint[0], elbow[0], t) + s * (0.003 - 0.03 * Math.max(0, 0.27 - t) * 2.8),
      ]);
    }
    loft(torso, shirt, sleeve, 0.0022, 14);
    loft(
      torso,
      jacket ? plain : stitch,
      sleeve.slice(1, 3).map(([y, w, d, z, x]) => [y, w + 0.002, d + 0.002, z, x]),
      0.0022,
      14,
    );
    const arm = jacket ? shirt : skin;
    const upper = joint.map((q, i) => T.MathUtils.lerp(q, elbow[i], 0.46)) as Point;
    limb(torso, arm, upper, elbow, jacket ? 0.064 : 0.048, jacket ? 0.057 : 0.04);
    addBall(torso, arm, ...elbow, jacket ? 0.057 : 0.042, jacket ? 0.052 : 0.039, jacket ? 0.056 : 0.044);
    const wrist = elbow.map((q, i) => T.MathUtils.lerp(q, hand[i], 0.852)) as Point;
    limb(torso, arm, elbow, wrist, jacket ? 0.057 : 0.041, jacket ? 0.038 : 0.025, jacket ? 0.004 : 0.0006);
    limb(torso, skin, wrist, hand, 0.024, 0.022);
    const palm = new T.Group();
    torso.add(palm);
    palm.position.set(...hand);
    palm.rotation.y = s * 0.64;
    if (thinking) palm.rotation.x = Math.PI * 0.43;
    addBall(palm, skin, 0, 0, 0, 0.033, 0.018, 0.047);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.014;
      const end = 0.086 - Math.abs(i - 1) * 0.009;
      limb(palm, skin, [x, 0, -0.025], [x * 1.17, -0.008, -end], 0.0086, 0.006);
    }
    limb(palm, skin, [-s * 0.019, 0, 0.006], [-s * 0.041, -0.005, -0.049], 0.013, 0.009);
    if (bent && s === 1) addRod(palm, makePaint(0x374670), -0.041, -0.023, -0.064, 0.022, 0.068, 0.025, 0.004);
    if (jacket || col % 3 === 0) {
      const stripe = col === 5 && row === 6 ? plain : trim;
      for (let i = 2; i < 9; i++) {
        const [ay, aw, , az, ax = 0] = sleeve[i],
          [by, bw, , bz, bx = 0] = sleeve[i + 1];
        addRod(torso, stripe, ax + s * aw, ay, az, bx + s * bw, by, bz, 0.005, 4);
      }
    }
  }
  // Bake the chair transform into a fixed neck joint. Only the head needs
  // updating per frame, so the rest of the class joins the furniture batch.
  torso.updateWorldMatrix(true, false);
  const pivot = new T.Group();
  pivot.position.set(...neck).applyMatrix4(torso.matrixWorld);
  torso.getWorldQuaternion(pivot.quaternion);
  const head = portrait(skin, hair, style, rand() < 0.43, rand);
  pivot.name = 'classmate-head';
  pivot.add(head);
  dynamic.add(pivot);
  const look = (col - 3.5) * 0.038 + rand() * 0.58 - 0.29;
  const pitch = bent ? -0.52 - rand() * 0.21 : 0.093 - rand() * 0.26;
  const phase = rand() * 17;
  const speed = 0.36 + rand() * 0.65;
  const animate = (t: number) => {
    const a = t * speed + phase;
    head.rotation.set(
      pitch + 0.028 * Math.sin(a * 1.4),
      look + 0.078 * Math.sin(a * 0.7),
      tilt + 0.022 * Math.cos(a),
      'YXZ',
    );
  };
  animate(0);
  motions.push(animate);
}
