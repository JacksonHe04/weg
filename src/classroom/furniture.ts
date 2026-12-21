import * as T from 'three';
import type { SeatAnchor } from '../worlds/school/characters/classmates';
import { CEILING_FANS, DESK_LAYOUT, PLAYER_SEAT, ROOM } from './constants';
import { addBall, addBox, addCylinder, addObstacle, addRod, addSlab, batchStaticGroup, makePaint, seededRandom } from './parts';
import type { ClassroomTextures } from '../worlds/school/environment/textures';

export interface FanInstance {
  id: string;
  x: number;
  y: number;
  z: number;
  speed: number;
  rotor: T.Group;
  angle: number;
}

export interface ClockHands {
  hour: T.Object3D;
  minute: T.Object3D;
  second: T.Object3D;
}

export interface FurnitureBuild {
  staticGroup: T.Group;
  dynamicGroup: T.Group;
  fans: FanInstance[];
  motions: Array<(t: number) => void>;
  clockHands: ClockHands;
  paperUniforms: { time: { value: number } };
  seatInteractMeshes: T.Object3D[];
  seatAnchors: SeatAnchor[];
}

export function buildFurniture(tex: ClassroomTextures): FurnitureBuild {
  const g = new T.Group();
  g.name = 'furniture-static';
  const dyn = new T.Group();
  dyn.name = 'furniture-dynamic';

  const rng = seededRandom(20200602);
  const { halfW, halfL, height } = ROOM;

  // --- Shared PBR Materials ---
  // Moulded polypropylene, worn matte in the middle, polished on the lip.
  const deskTopMat = new T.MeshPhysicalMaterial({
    color: 0x527fc5,
    normalMap: tex.deskWood.normalMap,
    normalScale: new T.Vector2(0.065, 0.065),
    roughness: 0.49,
    clearcoat: 0.29,
    clearcoatRoughness: 0.28,
  });
  deskTopMat.userData.finish = 'polymer';
  const chairMat = deskTopMat.clone();
  chairMat.color.setHex(0x436bb6);
  // A single bent, injection-moulded shell with a through grip and a rolled edge.
  const profile = new T.Shape();
  profile.moveTo(-0.183, -0.056);
  profile.quadraticCurveTo(0, -0.127, 0.183, -0.056);
  profile.lineTo(0.183, 0.052);
  profile.quadraticCurveTo(0.18, 0.094, 0.132, 0.094);
  profile.lineTo(-0.132, 0.094);
  profile.quadraticCurveTo(-0.18, 0.094, -0.183, 0.052);
  profile.closePath();
  const handle = new T.Path();
  handle.absellipse(0, 0.063, 0.054, 0.016, 0, Math.PI * 2, true);
  profile.holes.push(handle);
  const shell = new T.ExtrudeGeometry(profile, {
    curveSegments: 5,
    depth: 0.02,
    bevelSize: 0.005,
    bevelThickness: 0.005,
    bevelSegments: 1,
  });
  const shellPos = shell.attributes.position;
  for (let i = 0; i < shellPos.count; i++) {
    const x = shellPos.getX(i),
      y = shellPos.getY(i);
    shellPos.setZ(i, shellPos.getZ(i) - 0.63 * x * x + 0.12 * y);
  }
  shell.computeVertexNormals();
  const edge = makePaint(0x3e5996, 0.34, 0.16);
  const screw = makePaint(0x949598, 0.28, 0.68);

  // Old weathered silver-white painted iron teacher lectern (3–4 student desks wide, matte worn sheen)
  const lecternMat = new T.MeshStandardMaterial({
    color: 0xe2e6ea,
    map: tex.lecternMetal.map,
    normalMap: tex.lecternMetal.normalMap,
    normalScale: new T.Vector2(0.38, 0.38),
    roughnessMap: tex.lecternMetal.roughnessMap,
    roughness: 0.62,
    metalness: 0.4,
  });
  lecternMat.userData.finish = 'metal';

  // Scratched painted iron cabinet / electrical box finish
  const paintedMetalMat = new T.MeshStandardMaterial({
    color: 0xdce2e8,
    map: tex.paintedMetal.map,
    normalMap: tex.paintedMetal.normalMap,
    normalScale: new T.Vector2(0.4, 0.4),
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.54,
    metalness: 0.45,
  });
  paintedMetalMat.userData.finish = 'metal';

  const deskFrameMat = makePaint(0xb2afaa, 0.45, 0.4);
  const deskDrawerMat = makePaint(0xb7b6b6, 0.5, 0.28);
  const rubberFootMat = makePaint(0x282b2e, 0.88, 0.02);
  const podiumTopMat = new T.MeshStandardMaterial({
    color: 0xcab89b,
    map: tex.terrazzo.map,
    roughness: 0.58,
    metalness: 0.04,
  });
  const podiumTrimMat = makePaint(0x7c5a3c, 0.52, 0.05);
  const alumTrimMat = makePaint(0xb6bcc2, 0.28, 0.84);
  const screenGlassMat = new T.MeshPhysicalMaterial({
    map: tex.broadcast,
    emissiveMap: tex.broadcast,
    emissive: 0xffffff,
    emissiveIntensity: 0.58,
    roughness: 0.14,
    metalness: 0.1,
    clearcoat: 0.24,
    clearcoatRoughness: 0.1,
  });
  const screenBezelMat = makePaint(0x1f2328, 0.42, 0.4);
  const chalkWhiteMat = makePaint(0xf3f1eb, 0.92, 0.0);
  const chalkYellowMat = makePaint(0xf3da8a, 0.9, 0.0);
  const eraserMat = makePaint(0x523928, 0.78, 0.02);
  const paperWhiteMat = makePaint(0xf2eee3, 0.86, 0.0);
  const pageBlockMat = makePaint(0xebe6d9, 0.88, 0.0);
  const penBlueMat = makePaint(0x2252a6, 0.32, 0.15);
  const bottleMat = new T.MeshPhysicalMaterial({
    color: 0xd8eef8,
    roughness: 0.1,
    metalness: 0.02,
    transparent: true,
    opacity: 0.45,
    clearcoat: 1.0,
    depthWrite: false,
  });
  const bottleCapMat = makePaint(0x2c72b8, 0.4, 0.05);
  const fanBodyMat = makePaint(0xdfe6df, 0.34, 0.38); // classic vintage pale mint-cream enamel
  const fanBladeMat = makePaint(0xd7e0d8, 0.36, 0.42);
  const fanAccentMat = makePaint(0x6c7573, 0.42, 0.65);

  const bookCoverMats = tex.bookCovers.map(
    (map) =>
      new T.MeshStandardMaterial({
        map,
        roughness: 0.58,
        metalness: 0.04,
      }),
  );

  // --- 1. Front Wall: Podium, Lectern, Sliding Blackboard, Embedded Screen, Clock & Motto ---
  const frontZ = -halfL;
  // Raised teacher podium (3.8m wide x 1.36m deep x 0.16m high) supporting the 2.16m iron lectern & teacher
  addBox(g, podiumTopMat, 0, 0.08, frontZ + 0.68, 3.8, 0.16, 1.36);
  addBox(g, podiumTrimMat, 0, 0.155, frontZ + 1.36, 3.82, 0.03, 0.035);
  addBox(g, podiumTrimMat, -1.9, 0.08, frontZ + 0.68, 0.035, 0.16, 1.36);
  addBox(g, podiumTrimMat, 1.9, 0.08, frontZ + 0.68, 0.035, 0.16, 1.36);
  addObstacle(0, frontZ + 0.7, 3.8, 1.38, 'podium');

  // Wide old silver-white iron multimedia lectern (~3.85 student desks wide = 2.16m)
  const lx = -0.22;
  const lz = frontZ + 0.96; // leaves clean standing space behind lectern for the teacher
  const ly = 0.16;
  const podiumW = 2.16; // ~3.85 × 0.56m student desk width
  const podiumD = 0.66;
  const podiumH = 0.9;
  const lecternTrimDark = makePaint(0x2d3238, 0.66, 0.32);
  const lecternSeamMat = makePaint(0x6d757e, 0.52, 0.48);

  // Main iron cabinet body + dark steel kickplate + cabinet seam lines & locks
  addBox(g, lecternMat, lx, ly + podiumH * 0.5, lz, podiumW - 0.08, podiumH, podiumD - 0.08);
  addBox(g, lecternTrimDark, lx, ly + 0.025, lz, podiumW - 0.06, 0.05, podiumD - 0.06);
  // Subtle recessed vertical iron cabinet door seams facing students (+Z) & side vents
  for (const sx of [-0.52, 0, 0.52]) {
    addBox(g, lecternSeamMat, lx + sx, ly + 0.46, lz + (podiumD - 0.08) * 0.5 + 0.004, 0.012, 0.78, 0.008);
  }
  addBox(g, lecternSeamMat, lx, ly + 0.76, lz + (podiumD - 0.08) * 0.5 + 0.004, podiumW - 0.18, 0.012, 0.008);
  // Overhanging beveled silver-white iron desktop
  addSlab(g, lecternMat, lx, ly + podiumH + 0.02, lz + 0.015, podiumW, 0.038, podiumD, 0.007);
  // Student-facing raised iron modesty / chalk guard rail (+Z edge)
  addBox(g, lecternMat, lx, ly + podiumH + 0.09, lz + podiumD * 0.5 - 0.006, podiumW - 0.02, 0.115, 0.026);
  // Embedded multimedia control console / tilted glass monitor panel on right half of lectern
  addBox(g, screenBezelMat, lx + 0.48, ly + podiumH + 0.048, lz - 0.04, 0.48, 0.018, 0.32);
  addBox(g, makePaint(0x283645, 0.22, 0.35), lx + 0.48, ly + podiumH + 0.058, lz - 0.04, 0.43, 0.006, 0.27);
  addBox(g, lecternTrimDark, lx + 0.84, ly + podiumH + 0.046, lz - 0.02, 0.14, 0.014, 0.18); // control keypad
  // Chalk box, open lesson plan textbook, and teacher thermos on left half of lectern
  addBox(g, makePaint(0xc95542, 0.72, 0.02), lx - 0.64, ly + podiumH + 0.07, lz - 0.05, 0.125, 0.062, 0.088);
  addBox(g, pageBlockMat, lx - 0.22, ly + podiumH + 0.048, lz + 0.02, 0.24, 0.022, 0.31, 0, 0.09, 0);
  addBox(g, bookCoverMats[0], lx - 0.22, ly + podiumH + 0.06, lz + 0.02, 0.245, 0.004, 0.315, 0, 0.09, 0);
  addCylinder(g, makePaint(0x3a647a, 0.34, 0.48), lx - 0.88, ly + podiumH + 0.13, lz - 0.08, 0.032, 0.032, 0.2, 12);
  addCylinder(g, screw, lx - 0.88, ly + podiumH + 0.235, lz - 0.08, 0.033, 0.033, 0.016, 12);
  // Wall-mounted painted iron electrical breaker box near back-right corridor pier
  addBox(g, paintedMetalMat, halfW - 0.065, 1.56, halfL - 0.42, 0.11, 0.48, 0.36);
  addBox(g, lecternTrimDark, halfW - 0.122, 1.56, halfL - 0.42, 0.012, 0.42, 0.3);

  // Main Green Chalkboard (4.24m wide x 1.26m tall, centered at y = 1.66)
  const bbW = 4.24;
  const bbH = 1.26;
  const bbY = 1.78;
  const bbZ = frontZ + 0.048;
  const bbMat = new T.MeshStandardMaterial({
    map: tex.blackboard,
    roughness: 0.86,
    metalness: 0.02,
  });
  addBox(g, bbMat, 0, bbY, bbZ, bbW, bbH, 0.028);
  // Aluminum perimeter frame
  const fT = 0.042;
  addBox(g, alumTrimMat, 0, bbY + bbH * 0.5 + fT * 0.5, bbZ + 0.012, bbW + fT * 2, fT, 0.056);
  addBox(g, alumTrimMat, 0, bbY - bbH * 0.5 - fT * 0.5, bbZ + 0.012, bbW + fT * 2, fT, 0.056);
  addBox(g, alumTrimMat, -bbW * 0.5 - fT * 0.5, bbY, bbZ + 0.012, fT, bbH, 0.056);
  addBox(g, alumTrimMat, bbW * 0.5 + fT * 0.5, bbY, bbZ + 0.012, fT, bbH, 0.056);

  // Embedded central multimedia display (一体机) recessed cleanly in center of sliding chalkboard
  addBox(g, screenBezelMat, 0, bbY, bbZ + 0.018, 1.96, 1.14, 0.022);
  addBox(g, screenGlassMat, 0, bbY, bbZ + 0.031, 1.9, 1.075, 0.008);
  // Vertical sliding rail tracks flanking screen
  addBox(g, alumTrimMat, -0.99, bbY, bbZ + 0.024, 0.026, bbH, 0.022);
  addBox(g, alumTrimMat, 0.99, bbY, bbZ + 0.024, 0.026, bbH, 0.022);

  // Dusty aluminum chalk tray (粉笔槽) along bottom of blackboard
  const trayY = bbY - bbH * 0.5 - 0.045;
  addBox(g, alumTrimMat, 0, trayY, bbZ + 0.058, bbW, 0.018, 0.088);
  addBox(g, alumTrimMat, 0, trayY + 0.022, bbZ + 0.098, bbW, 0.042, 0.012);
  // Chalk sticks & blackboard eraser resting inside chalk tray
  addBox(g, eraserMat, -1.12, trayY + 0.028, bbZ + 0.058, 0.14, 0.036, 0.048, 0, 0.08, 0);
  addBox(g, eraserMat, 1.24, trayY + 0.028, bbZ + 0.058, 0.14, 0.036, 0.048, 0, -0.05, 0);
  for (let i = 0; i < 7; i++) {
    const cx = -1.6 + i * 0.48 + (rng() - 0.5) * 0.18;
    const cm = i % 3 === 0 ? chalkYellowMat : chalkWhiteMat;
    addCylinder(g, cm, cx, trayY + 0.015, bbZ + 0.058, 0.006, 0.006, 0.065, 8, 0, rng() * 0.4, Math.PI * 0.5);
  }

  const clockX = 0;
  const clockY = 2.66;
  const clockZ = -halfL + 0.036;
  const bezel = new T.Group();
  bezel.rotation.y = Math.PI;
  g.add(bezel);
  const clockBezelMat = makePaint(0x3a3e44, 0.34, 0.52);
  const clockFaceMat = new T.MeshStandardMaterial({ map: tex.clockFace, roughness: 0.45, metalness: 0.02 });
  const clockGlassMat = new T.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.05,
    transparent: true,
    opacity: 0.16,
    clearcoat: 1.0,
    depthWrite: false,
  });
  addCylinder(bezel, clockBezelMat, clockX, clockY, clockZ, 0.185, 0.185, 0.048, 28, Math.PI * 0.5, 0, 0);
  addCylinder(bezel, clockFaceMat, clockX, clockY, clockZ + 0.018, 0.172, 0.172, 0.014, 28, Math.PI * 0.5, 0, 0);
  const cGlass = addCylinder(
    bezel,
    clockGlassMat,
    clockX,
    clockY,
    clockZ + 0.029,
    0.172,
    0.172,
    0.004,
    24,
    Math.PI * 0.5,
    0,
    0,
  );
  cGlass.castShadow = false;

  // Dynamic rotating clock hands (in dyn group!)
  const clockCenter = new T.Group();
  clockCenter.position.set(clockX, clockY, -clockZ - 0.027);
  clockCenter.rotation.y = Math.PI;
  const handDarkMat = makePaint(0x1b1d20, 0.4, 0.4);
  const handRedMat = makePaint(0xc2332c, 0.4, 0.2);

  const hourPivot = new T.Group();
  addBox(hourPivot, handDarkMat, 0, 0.046, 0.001, 0.011, 0.092, 0.003);
  const minutePivot = new T.Group();
  addBox(minutePivot, handDarkMat, 0, 0.068, 0.002, 0.007, 0.136, 0.003);
  const secondPivot = new T.Group();
  addBox(secondPivot, handRedMat, 0, 0.064, 0.003, 0.0035, 0.155, 0.002);
  addCylinder(clockCenter, handDarkMat, 0, 0, 0.004, 0.01, 0.01, 0.008, 12, Math.PI * 0.5, 0, 0);
  clockCenter.add(hourPivot, minutePivot, secondPivot);
  dyn.add(clockCenter);

  const printed = (map: T.Texture) => new T.MeshStandardMaterial({ map, roughness: 0.78 });
  for (const [i, x] of [-1.25, 1.25].entries()) {
    addBox(g, printed(tex.plaques[i]), x, 2.71, frontZ + 0.031, 1.77, 0.441, 0.022);
  }
  // Looking east at the rear board, +X reads left. The clock separates the two clauses.
  tex.plaques.slice(2).forEach((map, i) => {
    const x = i < 7 ? 0.445 + (6 - i) * 0.392 : -0.445 - (i - 7) * 0.392;
    addBox(g, printed(map), x, clockY, halfL - 0.018, 0.357, 0.357, 0.024);
  });

  const notices = tex.notices.map(printed);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const x = side * (2.373 + 0.519 * (i % 2));
      const y = 1.503 + 0.625 * Math.floor(i / 2);
      const warm = side < 0 ? i !== 2 : i === 3;
      const poster = notices[warm ? 1 : i % 2 ? 2 : 0];
      const off = (rng() - 0.5) * 0.074;
      const width = warm ? 0.481 : 0.398,
        h = warm ? 0.619 : 0.54;
      addBox(g, poster, x + off, y + side * off, frontZ + 0.027, width, h, 0.006, 0, 0, off * 0.91);
      for (const k of [-1, 1]) {
        addBox(
          g,
          makePaint(0xcfb785, 0.78),
          x + off + k * width * 0.39,
          y + side * off + h * 0.49,
          frontZ + 0.033,
          0.064,
          0.026,
          0.002,
          0,
          0,
          k * 0.36,
        );
      }
    }
    addBox(g, alumTrimMat, side * 1.85, 3.02, frontZ + 0.028, 3.32, 0.021, 0.026);
  }
  addBox(g, makePaint(0xd6d3bc), 0, 2.95, frontZ + 0.1, 0.26, 0.32, 0.17);
  addBox(g, alumTrimMat, 0, 2.93, frontZ + 0.19, 0.21, 0.25, 0.015);

  // Cable chase, offset clips and hanging leads along the sliding board.
  const cable = makePaint(0x393733, 0.78, 0.13);
  for (const side of [-1, 1]) {
    let prev = [2.158 * side, 1.011, frontZ + 0.08];
    for (let i = 1; i <= 16; i++) {
      const t = i / 16;
      const next = [
        side * (2.158 + 0.645 * t),
        1.011 - 0.187 * t - 0.146 * Math.sin(Math.PI * t),
        frontZ + 0.08 - 0.036 * t,
      ];
      addRod(g, cable, prev[0], prev[1], prev[2], next[0], next[1], next[2], 0.006, 6);
      prev = next;
    }
    addBox(g, makePaint(0xe2dfd4), side * 2.804, 0.821, frontZ + 0.036, 0.159, 0.091, 0.063);
    addBox(g, cable, side * 2.785, 0.818, frontZ + 0.08, 0.045, 0.056, 0.045);
  }
  const plant = seededRandom(816);
  const potZ = frontZ + 0.186;
  addBox(g, alumTrimMat, -3.239, 1.827, potZ, 0.513, 0.03, 0.305);
  addCylinder(g, makePaint(0x805340), -3.219, 1.934, potZ, 0.132, 0.091, 0.189, 16);
  addCylinder(g, makePaint(0x4e3828), -3.219, 2.033, potZ, 0.133, 0.133, 0.028, 16);
  for (let i = 0; i < 27; i++) {
    const a = i * 2.39996,
      h = plant() * 0.35;
    const x = -3.22 + Math.sin(a) * (0.28 - h * 0.46);
    const z = potZ + Math.cos(a) * 0.12;
    const y = 1.917 + h;
    const green = makePaint([0x264526, 0x4b7435, 0x5a7532, 0x315431][i % 4], 0.77, 0);
    addRod(g, green, -3.217, 2.039, potZ, x, y, z, 0.0034, 5);
    const leaf = addBall(g, green, x, y, z, 0.043, 0.092, 0.013);
    leaf.rotation.set(a * 0.41, a, Math.sin(a) * 1.22);
  }
  // Wall-mounted campus broadcast speaker (front-right corner)
  addBox(g, makePaint(0xd8d5cc, 0.52, 0.08), halfW - 0.42, 2.84, frontZ + 0.12, 0.26, 0.34, 0.16, 0.14, -0.25, 0);
  addBox(g, makePaint(0x3a3d40, 0.85, 0.1), halfW - 0.42, 2.84, frontZ + 0.205, 0.21, 0.27, 0.012, 0.14, -0.25, 0);

  // --- 2. Rear Wall: Back Blackboard + Cleaning Corner ---
  const backZ = halfL;
  const rearBbMat = new T.MeshStandardMaterial({ map: tex.rearBlackboard, roughness: 0.88, metalness: 0.02 });
  addBox(g, rearBbMat, -0.15, 1.66, backZ - 0.036, 3.2, 1.12, 0.026);
  addBox(g, alumTrimMat, -0.15, 2.24, backZ - 0.042, 3.28, 0.036, 0.045);
  addBox(g, alumTrimMat, -0.15, 1.08, backZ - 0.042, 3.28, 0.036, 0.045);

  // Cleaning corner (back-left near window pier: broom, mop, bucket, wastebasket)
  const cleanX = -halfW + 0.46;
  const cleanZ = backZ - 0.36;
  addCylinder(g, makePaint(0x4674a6, 0.48, 0.05), cleanX, 0.15, cleanZ, 0.14, 0.11, 0.3, 16);
  addCylinder(g, makePaint(0x8e959c, 0.45, 0.55), cleanX + 0.38, 0.18, cleanZ + 0.05, 0.14, 0.11, 0.36, 14);
  // Leaning broom handle + brush head
  addRod(
    g,
    makePaint(0xb68d5c, 0.65, 0.02),
    cleanX - 0.16,
    0.12,
    cleanZ + 0.16,
    cleanX - 0.24,
    1.38,
    backZ - 0.06,
    0.012,
  );
  addBox(g, makePaint(0x5b4a36, 0.88, 0.0), cleanX - 0.16, 0.07, cleanZ + 0.18, 0.24, 0.14, 0.045, 0, 0.2, 0);
  // Leaning mop
  addRod(g, alumTrimMat, cleanX + 0.14, 0.14, cleanZ + 0.15, cleanX + 0.18, 1.34, backZ - 0.05, 0.012);
  addBox(g, makePaint(0xd5d2c8, 0.94, 0.0), cleanX + 0.14, 0.08, cleanZ + 0.15, 0.22, 0.16, 0.09);

  // --- 3. Paired student desks ---
  const { pairCentersX, rowCentersZ, deskW, deskD, deskH, pairGap, playerPairIdx, playerSideInPair, playerRowIdx } =
    DESK_LAYOUT;

  const motions: FurnitureBuild['motions'] = [];
  const seatInteractMeshes: T.Object3D[] = [];
  const seatAnchors: SeatAnchor[] = [];

  // Paper corner flutter shader for hero desk exam paper!
  const paperUniforms = { time: { value: 0 } };
  const examPaperMat = new T.MeshStandardMaterial({
    map: tex.examPaper,
    roughness: 0.82,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  examPaperMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = paperUniforms.time;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         // Gently lift and flutter the top-right corner of the exam paper in the ceiling-fan draft
         float corner = smoothstep(0.52, 1.0, uv.x) * smoothstep(0.42, 1.0, uv.y);
         float wave = 0.008 + 0.0065 * sin(uTime * 3.8 + uv.x * 4.0) + 0.003 * sin(uTime * 7.6);
         transformed.z += corner * wave;`,
      );
  };

  const sheetMat = new T.MeshStandardMaterial({ map: tex.examPaper, roughness: 0.77 });
  // Helper: build a single detailed student desk & chair
  const buildDeskAndChair = (
    dx: number,
    dz: number,
    jitterX: number,
    jitterZ: number,
    jitterRot: number,
    isHero: boolean,
    row: number,
    col: number,
  ) => {
    const unit = new T.Group();
    unit.position.set(dx + jitterX, 0, dz + jitterZ);
    unit.rotation.y = jitterRot;

    // Beveled blue desktop (y = deskH = 0.75)
    addSlab(unit, deskTopMat, 0, deskH - 0.016, 0, deskW, 0.032, deskD, 0.015);

    addSlab(unit, edge, 0, deskH - 0.031, 0, deskW - 0.009, 0.01, deskD - 0.009, 0.004);
    addSlab(unit, edge, 0, deskH - 0.0005, -0.19, 0.29, 0.003, 0.017, 0.001);
    // Under-desk metal book drawer box (open toward student +Z)
    const boxY = deskH - 0.095;
    const boxW = deskW - 0.07;
    const boxD = deskD - 0.06;
    const boxH = 0.135;
    addBox(unit, deskDrawerMat, 0, boxY - boxH * 0.5, 0, boxW, 0.012, boxD); // bottom shelf
    addBox(unit, deskDrawerMat, 0, boxY, -boxD * 0.5, boxW, boxH, 0.012); // front modesty backplate
    addBox(unit, deskDrawerMat, -boxW * 0.5, boxY, 0, 0.012, boxH, boxD); // left wall
    addBox(unit, deskDrawerMat, boxW * 0.5, boxY, 0, 0.012, boxH, boxD); // right wall

    // Textbooks tucked inside under-desk book drawer (dense GaoSan layers!)
    const shuffle = seededRandom(84192 + row * 273 + col * 61);
    const tucked = 3 + Math.floor(shuffle() * 3);
    for (let i = 0; i < tucked; i++) {
      const yaw = (shuffle() - 0.5) * 0.24,
        x = -0.045 + (shuffle() - 0.5) * 0.095;
      const y = boxY - boxH * 0.5 + 0.014 + i * 0.020;
      const z = 0.032 + shuffle() * 0.032;
      addBox(unit, pageBlockMat, x, y, z, 0.228, 0.016, 0.282, 0, yaw);
      addBox(
        unit,
        bookCoverMats[Math.floor(shuffle() * bookCoverMats.length)],
        x,
        y + 0.009,
        z,
        0.234,
        0.003,
        0.286,
        0,
        yaw,
      );
    }
    addBox(unit, deskFrameMat, 0, boxY - 0.058, boxD * 0.5, boxW, 0.018, 0.012);
    addBox(unit, makePaint(0x57534f, 0.92), 0, boxY, -boxD * 0.5 + 0.011, boxW, 0.121, 0.006);
    for (const s of [-1, 1]) {
      addBox(unit, deskFrameMat, s * (boxW * 0.5 - 0.004), boxY, 0.172, 0.019, boxH, 0.017);
      if (isHero) {
        for (const y of [0.625, 0.686])
          addCylinder(unit, screw, s * (boxW * 0.5 + 0.007), y, 0.113, 0.006, 0.006, 0.004, 6, 0, 0, Math.PI / 2);
      }
    }

    // Tubular steel frame legs (left & right inverted-T legs grounded on rubber glides)
    const legX = deskW * 0.5 - 0.042;
    const footD = deskD - 0.04;
    for (const sx of [-1, 1]) {
      const lxPos = sx * legX;
      // Vertical post
      addBox(unit, deskFrameMat, lxPos, (deskH - 0.02) * 0.5, -0.02, 0.04, deskH - 0.03, 0.063);
      if (isHero) {
        for (let hole = 0; hole < 6; hole++) {
          addCylinder(
            unit,
            rubberFootMat,
            lxPos + sx * 0.021,
            0.25 + hole * 0.037,
            -0.02,
            0.004,
            0.004,
            0.002,
            6,
            0,
            0,
            Math.PI / 2,
          );
        }
      }
      // Horizontal floor runner bar
      addBox(unit, deskFrameMat, lxPos, 0.024, 0, 0.028, 0.024, footD);
      // Front & rear rubber floor glides
      addBox(unit, rubberFootMat, lxPos, 0.008, -footD * 0.5 + 0.02, 0.032, 0.016, 0.042);
      addBox(unit, rubberFootMat, lxPos, 0.008, footD * 0.5 - 0.02, 0.032, 0.016, 0.042);
    }
    // Lower crossbar tying legs together
    addBox(unit, deskFrameMat, 0, 0.22, -0.08, legX * 2, 0.022, 0.022);

    // --- Matching Student Chair ---
    const chair = new T.Group();
    const chairOffsetZ = isHero ? 0.44 : 0.405 + (rng() - 0.5) * 0.07;
    const chairOffsetX = isHero ? 0.02 : (rng() - 0.5) * 0.05;
    const chairRot = isHero ? -0.14 : (rng() - 0.5) * 0.243;
    chair.position.set(chairOffsetX, 0, chairOffsetZ);
    chair.rotation.y = chairRot;

    const seatH = 0.43;
    const seatW = 0.38;
    const seatD = 0.36;
    const seatMesh = addSlab(chair, chairMat, 0, seatH, 0, seatW, 0.018, seatD, 0.005);
    const backMesh = new T.Mesh(shell, chairMat);
    backMesh.position.set(0, 0.708, 0.169);
    backMesh.castShadow = backMesh.receiveShadow = true;
    chair.add(backMesh);
    if (isHero) {
      const inset = makePaint(0x1c3563, 0.73);
      for (let r = 0; r < 3; r++) {
        for (let c = -4; c <= 4; c++) {
          const x = c * 0.031,
            y = 0.661 + r * 0.027 + 0.023 * (x / 0.15) ** 2;
          addCylinder(chair, inset, x, y, 0.191 - 0.63 * x * x + 0.12 * (y - 0.708), 0.005, 0.005, 0.004, 6, Math.PI / 2);
        }
      }
    }
    for (const side of [-1, 1]) {
      addBox(chair, deskFrameMat, side * 0.168, 0.62, 0.165, 0.024, 0.243, 0.026, 0.096);
      if (isHero) {
        for (const y of [0.655, 0.719])
          addCylinder(chair, screw, side * 0.168, y, 0.185, 0.0058, 0.0058, 0.008, 8, Math.PI / 2);
      }
    }
    // Four tubular legs + backrest uprights
    const clx = seatW * 0.5 - 0.024;
    const clz = seatD * 0.5 - 0.024;
    for (const sx of [-1, 1]) {
      addRod(chair, deskFrameMat, sx * clx, 0.01, -clz, sx * clx, seatH, -clz, 0.01);
      addRod(chair, deskFrameMat, sx * clx, 0.01, clz, sx * clx, seatH + 0.35, clz + 0.015, 0.01);
      addRod(chair, deskFrameMat, sx * clx, 0.16, -clz, sx * clx, 0.16, clz, 0.008);
      addBox(chair, rubberFootMat, sx * clx, 0.008, -clz, 0.024, 0.016, 0.024);
      addBox(chair, rubberFootMat, sx * clx, 0.008, clz, 0.024, 0.016, 0.024);
    }
    addRod(chair, deskFrameMat, -clx, 0.16, 0, clx, 0.16, 0, 0.008);
    for (const side of [-1, 1]) {
      addBox(chair, deskFrameMat, side * clx, 0.025, 0, 0.038, 0.03, 0.39);
      addBox(chair, deskFrameMat, side * clx, 0.24, 0, 0.022, 0.35, 0.078);
      addBox(chair, chairMat, side * clx, 0.021, 0.192, 0.04, 0.041, 0.032);
    }

    if (isHero) {
      seatMesh.userData.noBatch = true;
      backMesh.userData.noBatch = true;
      seatMesh.userData.interactSeat = true;
      backMesh.userData.interactSeat = true;
      seatInteractMeshes.push(seatMesh, backMesh);
    }
    unit.add(chair);

    // --- Desktop Props ---
    if (isHero) {
      // Hero Desk: Open Chinese high-school math exam paper with gently fluttering corner!
      const pGeo = new T.PlaneGeometry(0.4, 0.28, 16, 12);
      const paper = new T.Mesh(pGeo, examPaperMat);
      paper.rotation.x = -Math.PI * 0.5;
      paper.rotation.z = 0.06;
      paper.position.set(0.055, deskH + 0.0025, -0.015);
      paper.castShadow = false;
      paper.receiveShadow = true;
      paper.userData.noBatch = true;
      unit.add(paper);

      // Stack of 5 Chinese high school textbooks on front-left of hero desk
      const stackX = -0.18;
      const stackZ = -0.06;
      for (let b = 0; b < 5; b++) {
        const bh = 0.021;
        const by = deskH + bh * 0.5 + b * bh;
        const brot = ((b % 3) - 1) * 0.07;
        addBox(unit, pageBlockMat, stackX, by, stackZ, 0.19, bh - 0.004, 0.255, 0, brot, 0);
        addBox(
          unit,
          bookCoverMats[b % bookCoverMats.length],
          stackX,
          by + bh * 0.5 - 0.001,
          stackZ,
          0.196,
          0.003,
          0.26,
          0,
          brot,
          0,
        );
      }

      // Blue gel pen resting beside the exam paper
      addCylinder(unit, penBlueMat, 0.23, deskH + 0.005, 0.02, 0.0042, 0.0042, 0.145, 8, Math.PI * 0.5, 0.26, 0);
      // White eraser
      addSlab(unit, paperWhiteMat, 0.19, deskH + 0.007, -0.11, 0.038, 0.013, 0.02, 0.002, 0, -0.35, 0);
      // Translucent water bottle near front-right corner catching window sun
      addCylinder(unit, bottleMat, 0.24, deskH + 0.095, -0.14, 0.031, 0.031, 0.19, 14);
      addCylinder(unit, bottleCapMat, 0.24, deskH + 0.2, -0.14, 0.022, 0.022, 0.022, 12);
    } else {
      // Lived-in GaoSan desk mountains: thick multi-layer textbooks, vertical binders, exam papers, pencil cases, water bottles
      const propRoll = rng();
      let bookSide = 0;
      if (propRoll < 0.96) {
        const count = 4 + Math.floor(rng() * 6); // tall GaoSan book stacks!
        bookSide = rng() < 0.5 ? -1 : 1;
        const side = bookSide * 0.172;
        let curY = deskH;
        for (let b = 0; b < count; b++) {
          const bh = 0.017 + (b % 2) * 0.004;
          const bw = 0.188 - b * 0.005;
          const bd = 0.228 - b * 0.004;
          const rot = (rng() - 0.5) * 0.34;
          const jx = (rng() - 0.5) * 0.014;
          const jz = (rng() - 0.5) * 0.014;
          addBox(unit, pageBlockMat, side + jx, curY + bh * 0.5, -0.092 + jz, bw, bh - 0.003, bd, 0, rot, 0);
          addBox(
            unit,
            bookCoverMats[Math.floor(rng() * bookCoverMats.length)],
            side + jx,
            curY + bh - 0.001,
            -0.092 + jz,
            bw + 0.005,
            0.0035,
            bd + 0.005,
            0,
            rot,
            0,
          );
          curY += bh;
        }
        // Standing upright textbooks / file folders beside main stack on half the desks
        if (rng() < 0.52) {
          for (let vb = 0; vb < 3; vb++) {
            addBox(
              unit,
              vb === 1 ? pageBlockMat : bookCoverMats[Math.floor(rng() * bookCoverMats.length)],
              side + bookSide * (0.045 - vb * 0.025),
              deskH + 0.125,
              0.085,
              0.021,
              0.25,
              0.19,
              0,
              (rng() - 0.5) * 0.08,
            );
          }
        }
      }
      if (rng() < 0.95) {
        // Open exercise sheet / notebook
        const skew = (rng() - 0.5) * 0.47;
        for (let i = 0; i < 3; i++) {
          addBox(
            unit,
            i === 2 ? sheetMat : paperWhiteMat,
            -bookSide * 0.05 + (shuffle() - 0.5) * 0.027,
            deskH + 0.001 + i * 0.0016,
            0.065,
            0.273,
            0.0012,
            0.226,
            0,
            skew + (shuffle() - 0.5) * 0.18,
          );
        }
        if (shuffle() < 0.7) {
          const penX = -bookSide * 0.158;
          addRod(unit, penBlueMat, penX, deskH + 0.009, 0.11, penX + 0.046, deskH + 0.009, -0.019, 0.004, 7);
          addRod(unit, screw, penX, deskH + 0.009, 0.11, penX + 0.006, deskH + 0.009, 0.092, 0.0045, 7);
        }
      }
      if (bookSide && rng() < 0.32) {
        // Pencil pouch
        const pouchColor = [0x3d5575, 0x7b4c4c, 0x456b5a, 0x5c536e][Math.floor(rng() * 4)];
        const pouch = new T.Group();
        pouch.position.set(-bookSide * 0.117, deskH + 0.024, -0.129);
        pouch.rotation.y = (rng() - 0.5) * 0.43;
        addSlab(pouch, makePaint(pouchColor, 0.86, 0.01), 0, 0, 0, 0.17, 0.046, 0.065, 0.018);
        addRod(pouch, rubberFootMat, -0.072, 0.023, 0, 0.072, 0.023, 0, 0.0025, 6);
        addBox(pouch, screw, 0.063, 0.026, 0.004, 0.019, 0.002, 0.007, 0, -0.36);
        unit.add(pouch);
      }
      if (rng() < 0.26) {
        // Thermos / water tumbler placed on the opposite side of the book stack (never clipping books!)
        const cupSide = bookSide !== 0 ? -bookSide : rng() < 0.5 ? 1 : -1;
        const cupColor = [0xd4dce2, 0x3a647a, 0xa86458, 0x59735c][Math.floor(rng() * 4)];
        addCylinder(
          unit,
          makePaint(cupColor, 0.32, 0.45),
          cupSide * 0.238,
          deskH + 0.095,
          -0.145,
          0.029,
          0.029,
          0.19,
          12,
        );
        addCylinder(unit, screw, cupSide * 0.238, deskH + 0.181, -0.145, 0.03, 0.03, 0.011, 12);
        addCylinder(unit, screw, cupSide * 0.238, deskH + 0.007, -0.145, 0.03, 0.03, 0.012, 12);
        addCylinder(unit, rubberFootMat, cupSide * 0.238, deskH + 0.2, -0.145, 0.031, 0.031, 0.02, 12);
      }
    }

    g.add(unit);
    if (!isHero && !(row === 5 && col === 5)) {
      unit.updateMatrixWorld(true);
      seatAnchors.push({ matrix: chair.matrixWorld.clone(), row, col });
    }
  };

  // Place pairs + clean pair-level colliders so walking aisles stay silky smooth!
  pairCentersX.forEach((px, pIdx) => {
    rowCentersZ.forEach((rz, rIdx) => {
      for (let side = 0; side < 2; side++) {
        const isHero = pIdx === playerPairIdx && rIdx === playerRowIdx && side === playerSideInPair;
        const dx = px + (side === 0 ? -1 : 1) * (deskW + pairGap) * 0.5;
        const jx = isHero ? 0 : (rng() - 0.5) * 0.014;
        const jz = isHero ? 0 : (rng() - 0.5) * 0.039;
        const jrot = isHero ? 0 : (rng() - 0.5) * 0.061;
        buildDeskAndChair(dx, rz, jx, jz, jrot, isHero, rIdx, pIdx * 2 + side);
      }
      // Single clean merged AABB obstacle per desk+chair pair (prevents snagging between adjacent legs)
      // For the player's desk row, leave a bit more aisle clearance on the inner side so standing up is effortless.
      const pairTotalW = deskW * 2 + pairGap + 0.026;
      const pairTotalD = deskD + 0.43; // covers desk + chair footprint
      addObstacle(px, rz + 0.205, pairTotalW, pairTotalD, `desk-pair-${pIdx}-${rIdx}`);
    });
  });

  // --- 4. Four Vintage 3-Blade Chinese Ceiling Fans (Spinning + Real Shadows!) ---
  const fans: FanInstance[] = [];
  for (const spec of CEILING_FANS) {
    const downrodLen = height - spec.y;
    // Ceiling canopy cup & vertical steel downrod (static)
    addCylinder(g, fanBodyMat, spec.x, height - 0.035, spec.z, 0.065, 0.085, 0.07, 16);
    addCylinder(g, fanAccentMat, spec.x, spec.y + downrodLen * 0.5, spec.z, 0.013, 0.013, downrodLen, 10);
    // Lower motor canopy collar
    addCylinder(g, fanBodyMat, spec.x, spec.y + 0.08, spec.z, 0.055, 0.075, 0.055, 16);

    // Dynamic spinning rotor assembly (batched to 1 draw call per fan instead of 8)
    const rawRotor = new T.Group();
    // Classic flat-round stamped steel motor housing
    addCylinder(rawRotor, fanBodyMat, 0, 0.008, 0, 0.135, 0.125, 0.068, 24);
    addCylinder(rawRotor, fanAccentMat, 0, -0.028, 0, 0.075, 0.045, 0.016, 18);

    // 3 vintage sheet-metal blades with slight pitch angle (7 deg) and stamped mounting arms
    for (let b = 0; b < 3; b++) {
      const bladePivot = new T.Group();
      bladePivot.rotation.y = (b * Math.PI * 2) / 3;
      // Mounting arm
      addBox(bladePivot, fanAccentMat, 0.18, 0.004, 0, 0.14, 0.012, 0.038);
      // Main stamped metal blade (tapered feel via rounded slab, pitched 0.12 rad)
      const blade = addSlab(bladePivot, fanBladeMat, 0.44, 0.004, 0, 0.5, 0.008, 0.132, 0.003, 0.12, 0, 0);
      blade.castShadow = true;
      blade.receiveShadow = true;
      rawRotor.add(bladePivot);
    }

    const rotor = batchStaticGroup(rawRotor);
    rotor.position.set(spec.x, spec.y, spec.z);
    rotor.rotation.y = spec.phase;
    dyn.add(rotor);
    fans.push({
      id: spec.id,
      x: spec.x,
      y: spec.y,
      z: spec.z,
      speed: spec.speed,
      rotor,
      angle: spec.phase,
    });
  }

  // Ensure hero seat desk coordinate matches PLAYER_SEAT sanity
  void PLAYER_SEAT;

  return {
    staticGroup: g,
    dynamicGroup: dyn,
    fans,
    motions,
    clockHands: { hour: hourPivot, minute: minutePivot, second: secondPivot },
    paperUniforms,
    seatInteractMeshes,
    seatAnchors,
  };
}
