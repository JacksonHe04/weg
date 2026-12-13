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
  rings.forEach(([y, w, d, z, x = 0], i) => {
    for (let k = 0; k < sides; k++) {
      const a = (k * Math.PI * 2) / sides;
      const f = crease * (Math.sin(5 * a + y * 9) + 0.6 * Math.sin(7 * a - y * 12));
      coords.push(x + Math.sin(a) * (w + f), y + f * 0.9, z + Math.cos(a) * (d + f));
      if (i) {
        const p = (i - 1) * sides + k;
        const q = (i - 1) * sides + ((k + 1) % sides);
        faces.push(p, q, p + sides, p + sides, q, q + sides);
      }
    }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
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
    10,
  );
  mesh.position.set(...start);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
}

function portrait(skin: Cloth, hair: Cloth, style: number, glasses: boolean) {
  const head = new T.Group();
  // The neck pivot is just below the ears. Faces are deliberately generic.
  loft(head, skin, [
    [-0.03, 0.01, 0.01, -0.069],
    [-0.014, 0.046, 0.054, -0.047],
    [0.026, 0.074, 0.082, -0.024],
    [0.073, 0.082, 0.094, -0.011],
    [0.12, 0.079, 0.089, -0.006],
    [0.16, 0.044, 0.064, 0.001],
  ]);
  const ink = makePaint(0x362b2c, 0.86);
  const lip = makePaint(0x924f46, 0.91);
  for (const s of [-1, 1]) {
    addBall(head, skin, s * 0.078, 0.047, 0.001, 0.014, 0.026, 0.017);
    addBall(head, lip, s * 0.088, 0.049, 0.001, 0.005, 0.016, 0.009);
    const eye = addBall(head, ink, s * 0.032, 0.055, -0.096, 0.012, 0.005, 0.003);
    eye.rotation.y = -s * 0.38;
    addRod(head, hair, s * 0.017, 0.074, -0.104, s * 0.047, 0.077, -0.09, 0.0034, 5);
    if (glasses) {
      addRod(head, ink, s * 0.078, 0.066, 0.012, s * 0.066, 0.067, -0.114, 0.002, 5);
      for (let k = 0; k < 10; k++) {
        const a = (k * Math.PI) / 5;
        const b = ((k + 1) * Math.PI) / 5;
        addRod(
          head,
          ink,
          s * (0.036 + 0.03 * Math.cos(a)),
          0.054 + 0.02 * Math.sin(a),
          -0.114,
          s * (0.036 + 0.03 * Math.cos(b)),
          0.054 + 0.02 * Math.sin(b),
          -0.114,
          0.0017,
          4,
        );
      }
    }
  }
  if (glasses) addRod(head, ink, -0.01, 0.059, -0.114, 0.01, 0.059, -0.114, 0.002, 5);
  addBall(head, skin, 0, 0.039, -0.104, 0.011, 0.021, 0.013);
  addRod(head, lip, -0.017, 0.014, -0.102, 0.017, 0.014, -0.102, 0.0018, 5);

  // Scalp drops behind the ears. Vary crown height, hairline and parting.
  const long = style >= 3;
  const h = 0.182 + (style % 3) * 0.009;
  const cap = loft(
    head,
    hair,
    [
      [0.075, 0.08, 0.102, 0.002],
      [0.101, 0.092, 0.113, -0.002],
      [0.14, 0.089, 0.108, -0.004],
      [h - 0.016, 0.066, 0.083, -0.006],
      [h, 0.036, 0.045, -0.012],
      [h + 0.005, 0.001, 0.001, -0.012],
    ],
    style === 1 ? 0.006 : 0.003,
    24,
  );
  const pos = cap.geometry.attributes.position;
  for (let j = 0; j < 72; j++) {
    const front = Math.cos((j * Math.PI) / 12);
    const k = 1 - Math.floor(j / 24) * 0.45;
    pos.setY(j, pos.getY(j) + k * (0.028 - (long ? 0.149 : 0.114) * T.MathUtils.smoothstep(front, -0.7, 0.48)));
  }
  cap.geometry.computeVertexNormals();
  if (style === 3) {
    addBall(head, hair, 0, 0.114, 0.11, 0.057, 0.062, 0.058);
  } else if (style === 4) {
    addBall(head, hair, 0, 0.054, 0.111, 0.043, 0.04, 0.039);
    loft(
      head,
      hair,
      [
        [-0.19, 0.009, 0.012, 0.167, 0.042],
        [-0.13, 0.036, 0.029, 0.154, 0.026],
        [-0.04, 0.05, 0.044, 0.149],
        [0.056, 0.033, 0.03, 0.114],
      ],
      0.004,
    );
  } else if (style === 5) {
    addBall(head, hair, 0, 0.007, 0.066, 0.093, 0.134, 0.062);
    for (const side of [-1, 1]) addBall(head, hair, side * 0.078, 0, 0.016, 0.027, 0.119, 0.065);
  }
  return batchStaticGroup(head);
}

const tops = [0xe6e5df, 0xf3efe6, 0xece9e3, 0xd5dbe2, 0x242431, 0x25242a, 0x8cbdc7, 0x537864, 0xd6b4b3, 0x315477];
const trousers = [0x23242a, 0x232838, 0x3e4147, 0x1b1b20, 0x565664];
type Motion = (t: number) => void;

export function seatClassmate(chair: T.Group, dynamic: T.Group, motions: Motion[], row: number, col: number) {
  const rand = seededRandom(63012 + row * 7229 + col * 131);
  const pick = (colors: number[]) => colors[Math.floor(rand() * colors.length)];
  const skin = makePaint(pick([0xdda484, 0xcb9473, 0xe3b294, 0xb67c5f]), 0.83, 0);
  const hair = makePaint(pick([0x201c20, 0x16151b, 0x302627, 0x191820]), 0.62, 0.01);
  const pants = makePaint(pick(trousers), 0.94, 0);
  const jacket = row === 6 ? col === 5 : rand() < 0.12;
  const backRow = [0xf5f2ea, 0xedebe6, 0x51765b, 0x24232a, 0x383749, 0x1e1d24, 0x28282b, 0xe1dfda];
  const color = row === 6 ? backRow[col] : row < 4 && rand() < 0.78 ? tops[col % 4] : pick(tops);
  const shirt = makePaint(jacket ? 0x23242b : color, 0.91, 0);
  const trim = makePaint(jacket ? 0xeae6de : pick([0x375181, 0x314267, 0xc9ceda]), 0.85, 0);
  const style = Math.floor(rand() * (row === 6 ? 3 : 6));
  const bent = (row === 6 && col >= 5) || rand() < 0.19;
  const tilt = rand() * 0.092 - 0.046;
  const lean = bent ? 0.215 + rand() * 0.07 : 0.048 + rand() * 0.094;
  const shoulder = 1.001 + rand() * 0.086 - (bent ? 0.105 : 0);
  const w = 0.94 + rand() * 0.18;
  const torso = new T.Group();
  chair.add(torso);
  torso.rotation.y = (col - 3.5) * 0.038 + (rand() - 0.5) * 0.23;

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
  const folds: Section[] = [
    [0.475, 0.137 * w, 0.092, 0.016],
    [0.51, 0.169 * w, 0.121, 0.018],
    [0.545, 0.174 * w, 0.123, 0.008],
    [0.58, 0.158 * w, 0.105, 0],
    [0.62, 0.161 * w, 0.114, -0.004],
    [0.657, 0.153 * w, 0.108, -0.01],
    [0.726, 0.152 * w, 0.115, -lean * 0.25, tilt * 0.4],
    [0.767, 0.167 * w, 0.122, -lean * 0.52, tilt * 0.7],
    [shoulder - 0.086, 0.183 * w, 0.122, shoulderZ + 0.019, tilt],
    [shoulder - 0.032, 0.201 * w, 0.105, shoulderZ + 0.007, tilt],
    [shoulder, 0.163 * w, 0.09, shoulderZ, tilt],
    [shoulder + 0.032, 0.067, 0.062, shoulderZ - 0.017, tilt],
  ];
  if (jacket) {
    loft(torso, shirt, folds.slice(0, 8), 0.007, 24);
    loft(torso, trim, folds.slice(7, 9), 0.007, 24);
    loft(torso, shirt, folds.slice(8), 0.007, 24);
  } else loft(torso, shirt, folds, 0.007, 24);
  loft(
    torso,
    trim,
    [
      [shoulder + 0.023, 0.086, 0.076, shoulderZ - 0.017, tilt],
      [shoulder + 0.04, 0.065, 0.061, shoulderZ - 0.017, tilt],
    ],
    0.001,
  );
  const neck: Point = [tilt, shoulder + 0.072, shoulderZ - 0.055];
  limb(torso, skin, [tilt, shoulder - 0.018, shoulderZ - 0.015], neck, 0.056, 0.049);
  if (jacket) {
    addBall(torso, shirt, tilt, shoulder - 0.033, shoulderZ + 0.076, 0.135, 0.103, 0.074);
  }

  for (const s of [-1, 1]) {
    const joint: Point = [tilt + s * 0.158 * w, shoulder - 0.058, shoulderZ];
    const elbow: Point = [s * (0.164 + rand() * 0.047), 0.793, -0.255 + rand() * 0.057];
    const hand: Point = [s * (0.035 + rand() * 0.041), 0.778, -0.346 - rand() * 0.086];
    const thinking = !bent && (row * 8 + col) % 7 === 0 && s === 1;
    if (thinking) hand.splice(0, 3, tilt + 0.052, shoulder + 0.066, shoulderZ - 0.142);
    const cuff = joint.map((j, i) => T.MathUtils.lerp(j, elbow[i], 0.69)) as Point;
    addBall(torso, shirt, ...joint, 0.073, 0.069, 0.085);
    limb(torso, shirt, joint, cuff, 0.071, 0.065, 0.004);
    limb(torso, jacket ? shirt : skin, cuff, elbow, 0.048, 0.044);
    addBall(torso, jacket ? shirt : skin, ...elbow, 0.046, 0.047, 0.045);
    limb(torso, jacket ? shirt : skin, elbow, hand, jacket ? 0.052 : 0.042, jacket ? 0.039 : 0.026, 0.001);
    const palm = addBall(torso, skin, ...hand, 0.034, 0.021, 0.057);
    palm.rotation.y = s * 0.51;
    if (thinking) palm.rotation.x = Math.PI * 0.4;
    else {
      addBall(torso, skin, hand[0] - s * 0.028, 0.779, hand[2], 0.014, 0.014, 0.031);
      if (bent && s === 1)
        addRod(
          torso,
          makePaint(0x364061),
          hand[0] - 0.026,
          0.757,
          hand[2] - 0.01,
          hand[0] + 0.04,
          0.842,
          hand[2] + 0.05,
          0.004,
        );
    }
    if (jacket || col % 3 === 0) {
      addRod(
        torso,
        trim,
        joint[0] + s * 0.058,
        joint[1] + 0.036,
        joint[2],
        cuff[0] + s * 0.064,
        cuff[1],
        cuff[2],
        0.007,
        6,
      );
    }
  }

  // Bake the chair transform into a fixed neck joint. Only the head needs
  // updating per frame, so the rest of the class joins the furniture batch.
  torso.updateWorldMatrix(true, false);
  const pivot = new T.Group();
  pivot.position.set(...neck).applyMatrix4(torso.matrixWorld);
  torso.getWorldQuaternion(pivot.quaternion);
  const head = portrait(skin, hair, style, rand() < 0.43);
  pivot.name = 'classmate-head';
  pivot.add(head);
  dynamic.add(pivot);
  const look = rand() * 0.42 - 0.21;
  const pitch = bent ? -0.68 : 0.078 - rand() * 0.21;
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
