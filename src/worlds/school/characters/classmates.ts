import * as T from 'three';
import {
  clearCharacterColliders,
  registerCharacterCollider,
  setCharacterColliderActive,
  type CharacterCollider,
} from './characterCollision';
import { DESK_LAYOUT, ROOM } from '../../../classroom/constants';
import { rosterByRole, type WorldPersonaMode } from './characterRoster';
import {
  bakeSeatedGugaVariant,
  createRiggedGugaVisual,
  FATGUGA_PROTOTYPE_ID,
  GUGA_TEACHER_TINTS,
  GUGA_TINT_PALETTE,
  isRiggedGugaPrototype,
  updateRiggedGugaLecturingPose,
  type GugaRiggedVisual,
  type SeatedGugaPoseSpec,
} from './gugaRiggedCharacter';
import { addBall, addBox, addCylinder, addRod, makePaint, seededRandom } from '../../../classroom/parts';

export interface SeatAnchor {
  matrix: T.Matrix4;
  row: number;
  col: number;
}

export interface ClassroomPeopleBuild {
  group: T.Group;
  teacher: T.Group;
  refreshModels: () => void;
  update: (t: number, nightWeight: number, outage: boolean) => void;
  studentDrawCalls: number;
  setWorldPersonaMode: (mode: WorldPersonaMode) => void;
  getWorldPersonaMode: () => WorldPersonaMode;
}

// Realistic Chinese summer high school uniform & casual tops palette (sRGB hex)
const SHIRT_PALETTE = [
  0xf2f5f8, // crisp white summer uniform shirt
  0xeaf1f8, // cool white-blue school polo
  0xd7e6f5, // classic Qingyang pale sky-blue school uniform
  0xf5f2e9, // warm off-white cotton tee
  0xdbe5ef, // mist blue school shirt
  0xe4ece8, // pale mint-grey uniform tee
  0xc8d8ea, // soft uniform blue
  0x30425c, // dark navy polo
  0x46525e, // charcoal slate tee
  0x5f746c, // muted sage tee
];

const PANTS_PALETTE = [
  0x1f2636, // classic dark navy school uniform trousers
  0x242a38, // deep ink blue uniform pants
  0x2b2e35, // charcoal grey slacks
  0x1c1f26, // near-black athletic trousers
  0x323b4c, // slate navy school pants
];

interface MergedSlot {
  geo: T.BufferGeometry;
  mat: T.MeshStandardMaterial;
}

interface AtlasSource {
  mesh: T.Mesh;
  mat: T.MeshStandardMaterial;
  quadrant: [number, number]; // [qx, qy] in [0, 1] grid of size cols x rows
}

/**
 * Packs a small set of textured GLB sub-meshes (e.g. Body + Shoes + Eyes + Glasses,
 * or Hair + Eyebrows) into a single merged BufferGeometry + Canvas2D atlas texture.
 * Keeps draw calls <= 24 for all 54 realistic GLB students without losing any texture detail.
 */
function mergeTexturedParts(
  parts: AtlasSource[],
  cols: number,
  rows: number,
  atlasSize: number,
  opts: { roughness: number; alphaTest?: number; doubleSide?: boolean },
): MergedSlot | null {
  if (!parts.length) return null;

  const canvas = document.createElement('canvas');
  canvas.width = atlasSize;
  canvas.height = atlasSize;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, atlasSize, atlasSize);

  const cellW = atlasSize / cols;
  const cellH = atlasSize / rows;

  let totalVerts = 0;
  let totalIdx = 0;
  for (const p of parts) {
    const g = p.mesh.geometry;
    totalVerts += g.attributes.position.count;
    totalIdx += g.index ? g.index.count : g.attributes.position.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = new Float32Array(totalVerts * 3);
  const indices = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);

  const v = new T.Vector3();
  const n = new T.Vector3();
  const nm = new T.Matrix3();
  let vBase = 0;
  let iOff = 0;

  for (const { mesh, mat, quadrant } of parts) {
    const [qx, qy] = quadrant;
    const dx = qx * cellW;
    const dy = qy * cellH;
    const img = mat.map?.image as CanvasImageSource | undefined;
    if (img) {
      ctx.drawImage(img, dx, dy, cellW, cellH);
    } else {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(dx, dy, cellW, cellH);
    }

    mesh.updateMatrix();
    const g = mesh.geometry;
    if (!g.attributes.normal) g.computeVertexNormals();
    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    const uv = g.attributes.uv;
    nm.getNormalMatrix(mesh.matrix);

    // GLTF textures have flipY=false (v=0 is top of image), while CanvasTexture defaults to flipY=true (v=1 is top).
    // Keep flipY=false on our atlas texture so UV v=0 directly maps to canvas y=0!
    const uScale = 1 / cols;
    const vScale = 1 / rows;
    const uOff = qx * uScale;
    const vOff = qy * vScale;
    const padU = 1 / atlasSize;
    const padV = 1 / atlasSize;

    const cr = mat.color.r;
    const cg = mat.color.g;
    const cb = mat.color.b;

    for (let i = 0; i < pos.count; i++) {
      const o3 = (vBase + i) * 3;
      const o2 = (vBase + i) * 2;
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrix);
      positions[o3] = v.x;
      positions[o3 + 1] = v.y;
      positions[o3 + 2] = v.z;

      n.fromBufferAttribute(norm, i).applyNormalMatrix(nm).normalize();
      normals[o3] = n.x;
      normals[o3 + 1] = n.y;
      normals[o3 + 2] = n.z;

      const rawU = uv ? T.MathUtils.clamp(uv.getX(i), 0, 1) : 0.5;
      const rawV = uv ? T.MathUtils.clamp(uv.getY(i), 0, 1) : 0.5;
      uvs[o2] = uOff + padU + rawU * (uScale - padU * 2);
      uvs[o2 + 1] = vOff + padV + rawV * (vScale - padV * 2);

      colors[o3] = cr;
      colors[o3 + 1] = cg;
      colors[o3 + 2] = cb;
    }

    const len = g.index ? g.index.count : pos.count;
    for (let i = 0; i < len; i += 3) {
      indices[iOff++] = vBase + (g.index ? g.index.getX(i) : i);
      indices[iOff++] = vBase + (g.index ? g.index.getX(i + 1) : i + 1);
      indices[iOff++] = vBase + (g.index ? g.index.getX(i + 2) : i + 2);
    }
    vBase += pos.count;
  }

  const atlas = new T.CanvasTexture(canvas);
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.flipY = false;
  atlas.anisotropy = 4;
  atlas.needsUpdate = true;

  const mergedGeo = new T.BufferGeometry();
  mergedGeo.setIndex(new T.BufferAttribute(indices, 1));
  mergedGeo.setAttribute('position', new T.BufferAttribute(positions, 3));
  mergedGeo.setAttribute('normal', new T.BufferAttribute(normals, 3));
  mergedGeo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  mergedGeo.setAttribute('color', new T.BufferAttribute(colors, 3));

  const mat = new T.MeshStandardMaterial({
    map: atlas,
    vertexColors: true,
    roughness: opts.roughness,
    metalness: 0.0,
    side: opts.doubleSide ? T.DoubleSide : T.FrontSide,
    alphaTest: opts.alphaTest ?? 0,
    transparent: false,
  });
  mat.userData.finish = 'character';

  return { geo: mergedGeo, mat };
}

interface PreparedPrototype {
  id: string;
  bodySlot: MergedSlot | null;
  hairSlot: MergedSlot | null;
  shirtSlot: MergedSlot | null;
  pantsSlot: MergedSlot | null;
  headLocalX: number;
  headLocalZ: number;
  headMinY: number;
  headMaxY: number;
  maxY: number;
}

function prepareStudentPrototype(id: string, scene: T.Group): PreparedPrototype {
  const byName = new Map<string, T.Mesh>();
  scene.updateMatrixWorld(true);
  scene.traverse((obj) => {
    if (obj instanceof T.Mesh && obj.name) {
      byName.set(obj.name, obj);
    }
  });

  const getMat = (m: T.Mesh): T.MeshStandardMaterial =>
    (Array.isArray(m.material) ? m.material[0] : m.material) as T.MeshStandardMaterial;

  // 1. Opaque non-recolored details: Body + Shoes + Eyes + Glasses -> 2x2 atlas (1 draw call)
  const opaqueParts: AtlasSource[] = [];
  const slots: [string, [number, number]][] = [
    ['Body', [0, 0]],
    ['Shoes', [1, 0]],
    ['Eyes', [0, 1]],
    ['Glasses', [1, 1]],
  ];
  for (const [name, q] of slots) {
    const mesh = byName.get(name);
    if (mesh) opaqueParts.push({ mesh, mat: getMat(mesh), quadrant: q });
  }
  const bodySlot = mergeTexturedParts(opaqueParts, 2, 2, 1024, { roughness: 0.66, doubleSide: true });

  // 2. Cutout hair & eyebrows -> 2x1 atlas with soft non-plastic roughness >= 0.74 (1 draw call)
  const hairParts: AtlasSource[] = [];
  const hairMesh = byName.get('Hair');
  const browMesh = byName.get('Eyebrows');
  if (hairMesh) hairParts.push({ mesh: hairMesh, mat: getMat(hairMesh), quadrant: [0, 0] });
  if (browMesh) hairParts.push({ mesh: browMesh, mat: getMat(browMesh), quadrant: [1, 0] });
  const hairSlot = mergeTexturedParts(hairParts, 2, 1, 512, {
    roughness: 0.76,
    alphaTest: 0.42,
    doubleSide: true,
  });

  // 3. Shirt -> independent InstancedMesh with white base so instanceColor tints cleanly (1 draw call)
  let shirtSlot: MergedSlot | null = null;
  const shirtMesh = byName.get('Shirt');
  if (shirtMesh) {
    const geo = shirtMesh.geometry.clone();
    // Gently pull low shirt hem inward/upward to eliminate any chair-back/seat clipping
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (y < 0.56) {
        const k = T.MathUtils.smoothstep(0.56 - y, 0, 0.14);
        pos.setY(i, y + k * 0.012);
        if (z > 0.08) pos.setZ(i, z - k * 0.012);
      }
    }
    pos.needsUpdate = true;
    const srcMat = getMat(shirtMesh);
    const mat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: srcMat.map ?? null,
      roughness: 0.88,
      metalness: 0.0,
      side: T.DoubleSide,
    });
    mat.userData.finish = 'character';
    shirtSlot = { geo, mat };
  }

  // 4. Pants -> independent InstancedMesh tinted via instanceColor (1 draw call)
  let pantsSlot: MergedSlot | null = null;
  const pantsMesh = byName.get('Pants');
  if (pantsMesh) {
    const geo = pantsMesh.geometry.clone();
    const srcMat = getMat(pantsMesh);
    const mat = new T.MeshStandardMaterial({
      color: 0xffffff,
      map: srcMat.map ?? null,
      roughness: 0.9,
      metalness: 0.0,
      side: T.DoubleSide,
    });
    mat.userData.finish = 'character';
    pantsSlot = { geo, mat };
  }

  // Compute accurate head & top-of-body local bounds for cylinder collision
  const headBox = new T.Box3();
  const bodyBox = new T.Box3();
  const meshBox = new T.Box3();
  for (const name of ['Hair', 'Eyes', 'Eyebrows', 'Glasses']) {
    const m = byName.get(name);
    if (m) {
      m.geometry.computeBoundingBox();
      if (m.geometry.boundingBox) {
        meshBox.copy(m.geometry.boundingBox).applyMatrix4(m.matrix);
        headBox.union(meshBox);
      }
    }
  }
  for (const m of byName.values()) {
    m.geometry.computeBoundingBox();
    if (m.geometry.boundingBox) {
      meshBox.copy(m.geometry.boundingBox).applyMatrix4(m.matrix);
      bodyBox.union(meshBox);
    }
  }
  const headCenter = headBox.isEmpty() ? new T.Vector3(0, 1.08, -0.14) : headBox.getCenter(new T.Vector3());
  const headMinY = headBox.isEmpty() ? 0.84 : Math.max(0.75, headBox.min.y);
  const headMaxY = headBox.isEmpty() ? 1.28 : headBox.max.y;
  const maxY = bodyBox.isEmpty() ? 1.28 : Math.max(1.2, bodyBox.max.y);

  return {
    id,
    bodySlot,
    hairSlot,
    shirtSlot,
    pantsSlot,
    headLocalX: headCenter.x,
    headLocalZ: headCenter.z,
    headMinY,
    headMaxY,
    maxY,
  };
}

/**
 * Builds an adult Chinese high school teacher standing at the widened silver-iron lectern.
 * Uses a loaded teacher GLB if present in characters-v2, otherwise builds a clean realistic
 * articulated figure with subtle lecturing gestures.
 */
function buildPodiumTeacher(prototypes: Map<string, T.Group>): {
  group: T.Group;
  animate: (t: number) => void;
} {
  const root = new T.Group();
  root.name = 'classroom-teacher';
  // Stand on the 0.16m podium just behind/right-center of the widened 2.16m silver-iron lectern, facing +Z (students)
  const frontZ = -ROOM.halfL;
  root.position.set(-0.08, 0.16, frontZ + 0.34);

  const teacherRoster = rosterByRole('teacher');
  const loadedTeacher =
    prototypes.get('teacher_male_senior') ?? teacherRoster.map((e) => prototypes.get(e.id)).find(Boolean);
  if (loadedTeacher) {
    const model = loadedTeacher.clone(true);
    model.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        const isHair = /hair|eyebrow/i.test(obj.name);
        obj.castShadow = !isHair;
        obj.receiveShadow = true;
        const mat = obj.material as T.MeshStandardMaterial;
        if (mat) {
          if (isHair) {
            mat.alphaTest = 0.42;
            mat.transparent = false;
            mat.depthWrite = true;
            mat.roughness = Math.max(mat.roughness, 0.74);
            mat.metalness = 0.0;
            mat.side = T.DoubleSide;
          } else {
            // Ensure head/skin/eyes/outfit meshes stay strictly opaque with solid depth writes
            mat.transparent = false;
            mat.depthWrite = true;
          }
        }
      }
    });
    const headNode = model.getObjectByName('Head');
    const torsoNode = model.getObjectByName('Torso');
    const rightArmNode = model.getObjectByName('RightArm');
    const leftArmNode = model.getObjectByName('LeftArm');
    const baseHeadRotY = headNode?.rotation.y ?? 0;
    const baseRightX = rightArmNode?.rotation.x ?? 0;
    const baseLeftX = leftArmNode?.rotation.x ?? 0;
    root.add(model);
    return {
      group: root,
      animate(t: number) {
        if (torsoNode) torsoNode.rotation.y = Math.sin(t * 0.34) * 0.07;
        if (headNode) {
          headNode.rotation.y = baseHeadRotY + Math.sin(t * 0.52 + 0.6) * 0.22;
          headNode.rotation.x = 0.04 + Math.sin(t * 0.78) * 0.04;
        }
        if (rightArmNode) rightArmNode.rotation.x = baseRightX - 0.14 + Math.sin(t * 1.15) * 0.12;
        if (leftArmNode) leftArmNode.rotation.x = baseLeftX - 0.06 + Math.cos(t * 0.85) * 0.04;
      },
    };
  }

  // Clean articulated standing high-school math teacher (1.72m tall, collared light-blue shirt, dark slacks, glasses)
  const skinMat = makePaint(0xdca989, 0.68, 0.0);
  const hairMat = makePaint(0x1f1d22, 0.78, 0.02);
  const shirtMat = makePaint(0xcad9e8, 0.86, 0.0);
  const collarMat = makePaint(0xedf2f7, 0.84, 0.0);
  const pantsMat = makePaint(0x252831, 0.9, 0.0);
  const beltMat = makePaint(0x2a1f1a, 0.52, 0.12);
  const shoeMat = makePaint(0x1e1d20, 0.48, 0.08);
  const glassesMat = makePaint(0x24262b, 0.35, 0.65);
  const chalkMat = makePaint(0xf4f2ea, 0.92, 0.0);

  // Legs & shoes (grounded at y = 0 in podium local space)
  for (const s of [-1, 1]) {
    addCylinder(root, pantsMat, s * 0.095, 0.44, 0, 0.072, 0.056, 0.82, 10);
    addBox(root, shoeMat, s * 0.095, 0.036, 0.03, 0.092, 0.072, 0.23);
  }

  // Pelvis & torso
  const upperBody = new T.Group();
  upperBody.position.set(0, 0.86, 0);
  root.add(upperBody);

  addCylinder(upperBody, pantsMat, 0, 0.02, 0, 0.155, 0.145, 0.14, 12);
  addCylinder(upperBody, beltMat, 0, 0.085, 0, 0.158, 0.158, 0.032, 12);
  // Collared shirt torso
  const torso = addCylinder(upperBody, shirtMat, 0, 0.33, 0, 0.175, 0.15, 0.48, 14);
  torso.scale.set(1.16, 1, 0.72);
  // Shoulders & collar
  addBall(upperBody, shirtMat, -0.2, 0.52, 0, 0.068, 0.064, 0.064);
  addBall(upperBody, shirtMat, 0.2, 0.52, 0, 0.068, 0.064, 0.064);
  addCylinder(upperBody, collarMat, 0, 0.575, 0.01, 0.072, 0.088, 0.055, 12);
  // Neck
  addCylinder(upperBody, skinMat, 0, 0.625, 0.005, 0.052, 0.058, 0.085, 10);

  // Head pivot (scans calmly across the classroom rows)
  const headPivot = new T.Group();
  headPivot.position.set(0, 0.67, 0.01);
  upperBody.add(headPivot);

  addBall(headPivot, skinMat, 0, 0.095, 0, 0.086, 0.106, 0.094);
  // Short neat hair cap
  const hair = addBall(headPivot, hairMat, 0, 0.122, -0.012, 0.091, 0.092, 0.096);
  hair.scale.set(0.091, 0.094, 0.098);
  // Ears & subtle brow/glasses facing +Z
  for (const s of [-1, 1]) {
    addBall(headPivot, skinMat, s * 0.084, 0.09, -0.006, 0.014, 0.025, 0.016);
    addBox(headPivot, glassesMat, s * 0.032, 0.102, 0.093, 0.036, 0.022, 0.005);
    addRod(headPivot, glassesMat, s * 0.052, 0.104, 0.09, s * 0.082, 0.105, 0.01, 0.0025, 5);
  }
  addBox(headPivot, glassesMat, 0, 0.104, 0.094, 0.02, 0.004, 0.004);

  // Left arm resting near the lectern surface
  const leftArm = new T.Group();
  leftArm.position.set(0.21, 0.52, 0);
  upperBody.add(leftArm);
  addRod(leftArm, shirtMat, 0, 0, 0, 0.04, -0.22, 0.08, 0.046, 8);
  addRod(leftArm, skinMat, 0.04, -0.22, 0.08, 0.01, -0.34, 0.28, 0.032, 8);
  addBall(leftArm, skinMat, 0.01, -0.34, 0.29, 0.032, 0.022, 0.042);

  // Right arm lecturing / gesturing with white chalk
  const rightArm = new T.Group();
  rightArm.position.set(-0.21, 0.52, 0);
  upperBody.add(rightArm);
  addRod(rightArm, shirtMat, 0, 0, 0, -0.06, -0.21, 0.09, 0.046, 8);
  addRod(rightArm, skinMat, -0.06, -0.21, 0.09, -0.08, -0.14, 0.31, 0.032, 8);
  addBall(rightArm, skinMat, -0.08, -0.14, 0.32, 0.03, 0.024, 0.04);
  addCylinder(rightArm, chalkMat, -0.08, -0.13, 0.355, 0.005, 0.005, 0.055, 6, Math.PI * 0.38, 0, 0.25);

  return {
    group: root,
    animate(t: number) {
      upperBody.position.y = 0.86 + Math.sin(t * 1.45) * 0.004;
      upperBody.rotation.y = Math.sin(t * 0.32) * 0.08;
      headPivot.rotation.y = Math.sin(t * 0.48 + 0.7) * 0.24;
      headPivot.rotation.x = 0.05 + Math.sin(t * 0.71) * 0.045;
      rightArm.rotation.x = -0.08 + Math.sin(t * 1.15) * 0.12;
      rightArm.rotation.z = Math.sin(t * 0.85) * 0.05;
    },
  };
}

/**
 * Clean minimalist fallback if GLB character assets are disabled (e.g., plain no-asset build).
 */
function buildFallbackSeatedClassmates(seats: SeatAnchor[], group: T.Group): number {
  const count = seats.length;
  if (!count) return 0;
  const rng = seededRandom(20260602);
  const dummy = new T.Object3D();
  const color = new T.Color();

  const torsoGeo = new T.CylinderGeometry(0.14, 0.16, 0.44, 10);
  const headGeo = new T.SphereGeometry(0.095, 10, 8);
  const legsGeo = new T.BoxGeometry(0.32, 0.38, 0.38);

  const torsoMesh = new T.InstancedMesh(torsoGeo, new T.MeshStandardMaterial({ roughness: 0.88 }), count);
  const headMesh = new T.InstancedMesh(headGeo, makePaint(0x282325, 0.78, 0.01).clone(), count);
  const legsMesh = new T.InstancedMesh(legsGeo, new T.MeshStandardMaterial({ roughness: 0.9 }), count);

  const basePos = new T.Vector3();
  const baseQuat = new T.Quaternion();
  const baseScale = new T.Vector3();
  const offset = new T.Vector3();

  seats.forEach((seat, idx) => {
    seat.matrix.decompose(basePos, baseQuat, baseScale);
    const placePart = (inst: T.InstancedMesh, ox: number, oy: number, oz: number) => {
      offset.set(ox, oy, oz).applyQuaternion(baseQuat);
      dummy.position.copy(basePos).add(offset);
      dummy.quaternion.copy(baseQuat);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
    };
    placePart(torsoMesh, 0, 0.74, -0.04);
    placePart(headMesh, 0, 1.09, -0.09);
    placePart(legsMesh, 0, 0.38, -0.14);

    color.setHex(SHIRT_PALETTE[Math.floor(rng() * SHIRT_PALETTE.length)]);
    torsoMesh.setColorAt(idx, color);
    color.setHex(PANTS_PALETTE[Math.floor(rng() * PANTS_PALETTE.length)]);
    legsMesh.setColorAt(idx, color);
  });

  for (const m of [torsoMesh, headMesh, legsMesh]) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    group.add(m);
  }
  return 3;
}

const SEATED_GUGA_POSES: readonly SeatedGugaPoseSpec[] = [
  { leanYaw: 0.0, headPitch: 0.03, headYaw: 0.0, armForward: 0.05 },
  { leanYaw: 0.06, headPitch: 0.0, headYaw: 0.2, armForward: 0.12 },
  { leanYaw: -0.06, headPitch: 0.0, headYaw: -0.2, armForward: 0.12 },
  { leanYaw: 0.02, headPitch: 0.16, headYaw: 0.05, armForward: 0.34 },
];

function buildMomentClass(occupiedSeats: SeatAnchor[], prototypes: Map<string, T.Group>) {
  const momentGroup = new T.Group();
  momentGroup.name = 'classroom-people-moment';
  const momentColliders: CharacterCollider[] = [];
  // --- 1. Past Moment Layer (54 realistic East Asian classmates + standing human lecturer) ---
  const seatedRoster = rosterByRole('student-seated');
  const loadedPrototypes: PreparedPrototype[] = [];
  for (const entry of seatedRoster) {
    const raw = prototypes.get(entry.id);
    if (raw) loadedPrototypes.push(prepareStudentPrototype(entry.id, raw));
  }

  let momentDrawCalls = 0;

  if (loadedPrototypes.length > 0 && occupiedSeats.length > 0) {
    const rng = seededRandom(6022026);
    const buckets: Array<{ seat: SeatAnchor; shirtHex: number; pantsHex: number; matrix: T.Matrix4 }[]> =
      loadedPrototypes.map(() => []);

    const assigned = new Map<string, number>();
    const pos = new T.Vector3();
    const quat = new T.Quaternion();
    const scale = new T.Vector3();
    const jitterEuler = new T.Euler();
    const jitterQuat = new T.Quaternion();
    const finalMat = new T.Matrix4();
    const bodyWorld = new T.Vector3();
    const headWorld = new T.Vector3();

    for (const seat of occupiedSeats) {
      const leftNeighbor = assigned.get(`${seat.row}:${seat.col - 1}`);
      const frontNeighbor = assigned.get(`${seat.row - 1}:${seat.col}`);
      let protoIdx = Math.floor(rng() * loadedPrototypes.length);
      for (let tries = 0; tries < loadedPrototypes.length; tries++) {
        if (protoIdx !== leftNeighbor && protoIdx !== frontNeighbor) break;
        protoIdx = (protoIdx + 1) % loadedPrototypes.length;
      }
      assigned.set(`${seat.row}:${seat.col}`, protoIdx);

      seat.matrix.decompose(pos, quat, scale);
      const yawJitter = (seat.col - 3.5) * 0.032 + (rng() - 0.5) * 0.135;
      jitterEuler.set(0, yawJitter, 0, 'YXZ');
      jitterQuat.setFromEuler(jitterEuler);
      quat.multiply(jitterQuat);

      const sXZ = 0.97 + rng() * 0.06;
      const sY = 0.96 + rng() * 0.07;
      pos.y -= 0.01;
      scale.set(sXZ, sY, sXZ);
      finalMat.compose(pos, quat, scale);

      const proto = loadedPrototypes[protoIdx];
      bodyWorld.set(0, 0, -0.06).applyMatrix4(finalMat);
      headWorld.set(proto.headLocalX, 0, proto.headLocalZ).applyMatrix4(finalMat);
      momentColliders.push({
        id: `student-${seat.row}-${seat.col}`,
        x: bodyWorld.x,
        z: bodyWorld.z,
        minY: 0,
        maxY: proto.maxY * sY + 0.04,
        radius: 0.245,
        kind: 'seated',
        headX: headWorld.x,
        headZ: headWorld.z,
        headMinY: proto.headMinY * sY,
        headMaxY: proto.headMaxY * sY + 0.04,
        headRadius: 0.24,
        active: true,
      });

      const uniformRoll = rng();
      const shirtHex =
        uniformRoll < 0.68
          ? SHIRT_PALETTE[Math.floor(rng() * 7)]
          : SHIRT_PALETTE[7 + Math.floor(rng() * (SHIRT_PALETTE.length - 7))];
      const pantsHex = PANTS_PALETTE[Math.floor(rng() * PANTS_PALETTE.length)];

      buckets[protoIdx].push({
        seat,
        shirtHex,
        pantsHex,
        matrix: finalMat.clone(),
      });
    }

    const tmpColor = new T.Color();
    for (let p = 0; p < loadedPrototypes.length; p++) {
      const proto = loadedPrototypes[p];
      const items = buckets[p];
      if (!items.length) continue;

      const mountInstanced = (slot: MergedSlot | null, castShadow: boolean, colorPicker?: (idx: number) => number) => {
        if (!slot) return;
        const inst = new T.InstancedMesh(slot.geo, slot.mat, items.length);
        for (let i = 0; i < items.length; i++) {
          inst.setMatrixAt(i, items[i].matrix);
          if (colorPicker) {
            tmpColor.setHex(colorPicker(i));
            inst.setColorAt(i, tmpColor);
          }
        }
        inst.castShadow = castShadow;
        inst.receiveShadow = true;
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        inst.computeBoundingSphere();
        momentGroup.add(inst);
        momentDrawCalls++;
      };

      mountInstanced(proto.bodySlot, true);
      mountInstanced(proto.hairSlot, false);
      mountInstanced(proto.shirtSlot, true, (i) => items[i].shirtHex);
      mountInstanced(proto.pantsSlot, true, (i) => items[i].pantsHex);
    }
  } else {
    momentDrawCalls = buildFallbackSeatedClassmates(occupiedSeats, momentGroup);
    const bodyWorld = new T.Vector3();
    const headWorld = new T.Vector3();
    for (const seat of occupiedSeats) {
      bodyWorld.set(0, 0, -0.04).applyMatrix4(seat.matrix);
      headWorld.set(0, 0, -0.09).applyMatrix4(seat.matrix);
      momentColliders.push({
        id: `student-${seat.row}-${seat.col}`,
        x: bodyWorld.x,
        z: bodyWorld.z,
        minY: 0,
        maxY: 1.24,
        radius: 0.245,
        kind: 'seated',
        headX: headWorld.x,
        headZ: headWorld.z,
        headMinY: 0.9,
        headMaxY: 1.24,
        headRadius: 0.24,
        active: true,
      });
    }
  }

  const teacherBuild = buildPodiumTeacher(prototypes);
  momentGroup.add(teacherBuild.group);
  momentColliders.push({
    id: 'classroom-teacher',
    x: teacherBuild.group.position.x,
    z: teacherBuild.group.position.z,
    minY: teacherBuild.group.position.y,
    maxY: teacherBuild.group.position.y + 1.82,
    radius: 0.36,
    kind: 'teacher',
    headX: teacherBuild.group.position.x,
    headZ: teacherBuild.group.position.z + 0.04,
    headMinY: teacherBuild.group.position.y + 1.38,
    headMaxY: teacherBuild.group.position.y + 1.82,
    headRadius: 0.35,
    active: true,
  });

  return { momentGroup, momentColliders, teacherBuild, momentDrawCalls };
}

function buildPresentClass(occupiedSeats: SeatAnchor[], prototypes: Map<string, T.Group>, momentColliders: CharacterCollider[]) {
  const presentGroup = new T.Group();
  presentGroup.name = 'classroom-people-present';
  const presentColliders: CharacterCollider[] = [];
  // --- 2. Present World Layer (54 instanced seated FatGugas + 1 animated FatGuga lecturer) ---
  const gugaProto = prototypes.get(FATGUGA_PROTOTYPE_ID);
  let gugaTeacherVis: GugaRiggedVisual | null = null;
  let presentDrawCalls = 0;

  if (isRiggedGugaPrototype(gugaProto) && occupiedSeats.length > 0) {
    const bakedVariants = SEATED_GUGA_POSES.map((spec) => bakeSeatedGugaVariant(gugaProto, spec)).filter(
      (b): b is NonNullable<typeof b> => Boolean(b),
    );
    const rng = seededRandom(6022027);
    const pos = new T.Vector3();
    const quat = new T.Quaternion();
    const scale = new T.Vector3();
    const flipY = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI);
    const jitterQuat = new T.Quaternion();
    const jitterEuler = new T.Euler();
    const finalMat = new T.Matrix4();
    const gugaBuckets: Array<{ matrix: T.Matrix4; tintHex: number }[]> = bakedVariants.map(() => []);
    const scarfMatrices: { matrix: T.Matrix4; colorHex: number }[] = [];
    const scarfColors = [0x2f5a8c, 0x7c3e45, 0x3b6653, 0x8a6539, 0x455a78];
    const scarfOffset = new T.Vector3();

    for (const seat of occupiedSeats) {
      seat.matrix.decompose(pos, quat, scale);
      quat.multiply(flipY);
      const yawJitter = (seat.col - 3.5) * -0.025 + (rng() - 0.5) * 0.14;
      jitterEuler.set(0, yawJitter, 0, 'YXZ');
      jitterQuat.setFromEuler(jitterEuler);
      quat.multiply(jitterQuat);

      const sXZ = 1.0 + rng() * 0.09;
      const sY = 1.02 + rng() * 0.11;
      pos.y = 0.34;
      scale.set(sXZ, sY, sXZ);
      finalMat.compose(pos, quat, scale);

      const variantIdx = (seat.row * 3 + seat.col + Math.floor(rng() * bakedVariants.length)) % bakedVariants.length;
      const tintHex = GUGA_TINT_PALETTE[Math.floor(rng() * GUGA_TINT_PALETTE.length)];
      gugaBuckets[variantIdx].push({ matrix: finalMat.clone(), tintHex });

      // Give ~30% of seated FatGugas a cozy colored scarf around the neck collar
      if (rng() < 0.3) {
        const sMat = new T.Matrix4();
        scarfOffset.set(0, 0.445 * sY, 0.045 * sXZ).applyQuaternion(quat).add(pos);
        sMat.compose(scarfOffset, quat, new T.Vector3(sXZ, sY, sXZ));
        scarfMatrices.push({
          matrix: sMat,
          colorHex: scarfColors[Math.floor(rng() * scarfColors.length)],
        });
      }

      presentColliders.push({
        id: `student-${seat.row}-${seat.col}`,
        x: pos.x,
        z: pos.z,
        minY: 0,
        maxY: pos.y + sY + 0.04,
        radius: 0.245,
        kind: 'seated',
        headX: pos.x,
        headZ: pos.z,
        headMinY: pos.y + 0.44 * sY,
        headMaxY: pos.y + sY + 0.04,
        headRadius: 0.24,
        active: true,
      });
    }

    const tmpCol = new T.Color();
    for (let v = 0; v < bakedVariants.length; v++) {
      const items = gugaBuckets[v];
      if (!items.length) continue;
      const baked = bakedVariants[v];
      const inst = new T.InstancedMesh(baked.geometry, baked.material, items.length);
      for (let i = 0; i < items.length; i++) {
        inst.setMatrixAt(i, items[i].matrix);
        inst.setColorAt(i, tmpCol.setHex(items[i].tintHex));
      }
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      presentGroup.add(inst);
      presentDrawCalls++;
    }

    if (scarfMatrices.length > 0) {
      const scarfGeo = new T.TorusGeometry(0.205, 0.036, 8, 18);
      scarfGeo.rotateX(Math.PI * 0.5);
      scarfGeo.scale(1.06, 0.85, 1.02);
      const scarfMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0.0 });
      const scarfInst = new T.InstancedMesh(scarfGeo, scarfMat, scarfMatrices.length);
      for (let i = 0; i < scarfMatrices.length; i++) {
        scarfInst.setMatrixAt(i, scarfMatrices[i].matrix);
        scarfInst.setColorAt(i, tmpCol.setHex(scarfMatrices[i].colorHex));
      }
      scarfInst.castShadow = true;
      scarfInst.receiveShadow = true;
      scarfInst.instanceMatrix.needsUpdate = true;
      if (scarfInst.instanceColor) scarfInst.instanceColor.needsUpdate = true;
      scarfInst.computeBoundingSphere();
      presentGroup.add(scarfInst);
      presentDrawCalls++;
    }

    gugaTeacherVis = createRiggedGugaVisual(gugaProto, 1.32, 42, {
      tintHex: GUGA_TEACHER_TINTS[0],
      accessory: 'glasses',
    });
    gugaTeacherVis.root.name = 'classroom-teacher-guga';
    gugaTeacherVis.root.position.set(-0.08, 0.16, -ROOM.halfL + 0.34);
    presentGroup.add(gugaTeacherVis.root);
    presentColliders.push({
      id: 'classroom-teacher',
      x: gugaTeacherVis.root.position.x,
      z: gugaTeacherVis.root.position.z,
      minY: 0.16,
      maxY: 0.16 + 1.32,
      radius: 0.38,
      kind: 'teacher',
      headX: gugaTeacherVis.root.position.x,
      headZ: gugaTeacherVis.root.position.z,
      headMinY: 0.16 + 0.56,
      headMaxY: 0.16 + 1.32,
      headRadius: 0.36,
      active: true,
    });
  } else {
    // Fallback when FatGuga GLB is absent (e.g. stripped no-asset build)
    presentDrawCalls = buildFallbackSeatedClassmates(occupiedSeats, presentGroup);
    if (momentColliders.length > 0) {
      for (const c of momentColliders) presentColliders.push({ ...c });
    } else {
      const p = new T.Vector3();
      const q = new T.Quaternion();
      const s = new T.Vector3();
      for (const seat of occupiedSeats) {
        seat.matrix.decompose(p, q, s);
        presentColliders.push({
          id: `student-${seat.row}-${seat.col}`,
          x: p.x,
          z: p.z,
          minY: 0,
          maxY: 1.38,
          radius: 0.24,
          kind: 'seated',
          headX: p.x,
          headZ: p.z,
          headMinY: 0.96,
          headMaxY: 1.38,
          headRadius: 0.21,
          active: true,
        });
      }
      presentColliders.push({
        id: 'classroom-teacher',
        x: -0.08,
        z: -ROOM.halfL + 0.34,
        minY: 0.16,
        maxY: 1.88,
        radius: 0.36,
        kind: 'teacher',
        headX: -0.08,
        headZ: -ROOM.halfL + 0.34,
        headMinY: 1.45,
        headMaxY: 1.88,
        headRadius: 0.32,
        active: true,
      });
    }
  }

  return { presentGroup, presentColliders, gugaTeacherVis, presentDrawCalls };
}

/**
 * Builds both the past-Moment realistic East Asian classmates/lecturer layer
 * and the Present-world 37-bone FatGuga replacement layer, switching cleanly
 * via setWorldPersonaMode('present' | 'moment') with synced collision bounds.
 */
export function buildClassroomPeople(
  seats: SeatAnchor[],
  prototypes: Map<string, T.Group>,
  initialMode: WorldPersonaMode = 'present',
): ClassroomPeopleBuild {
  const group = new T.Group();
  group.name = 'classroom-people';

  const playerSeatRow = DESK_LAYOUT.playerRowIdx;
  const playerSeatCol = DESK_LAYOUT.playerPairIdx * 2 + DESK_LAYOUT.playerSideInPair;
  const occupiedSeats = seats.filter((s) => !(s.row === playerSeatRow && s.col === playerSeatCol));

  // Build only the initial persona layer at boot; lazily construct the inactive layer on first switch.
  let momentLayer: ReturnType<typeof buildMomentClass> | null = null;
  let presentLayer: ReturnType<typeof buildPresentClass> | null = null;
  let hadStudents = false;

  const ensureMomentLayer = () => {
    if (momentLayer) return momentLayer;
    momentLayer = buildMomentClass(occupiedSeats, prototypes);
    hadStudents = rosterByRole('student-seated').some((entry) => prototypes.has(entry.id));
    group.add(momentLayer.momentGroup);
    return momentLayer;
  };
  const ensurePresentLayer = () => {
    if (presentLayer) return presentLayer;
    const fallbackColliders = momentLayer ? momentLayer.momentColliders : [];
    presentLayer = buildPresentClass(occupiedSeats, prototypes, fallbackColliders);
    group.add(presentLayer.presentGroup);
    return presentLayer;
  };

  // The fallback teacher shares unit geometry with the campus. Release only owned seat buffers.
  function retire(layer: T.Group) {
    group.remove(layer);
    layer.traverse(obj => {
      if (!(obj instanceof T.InstancedMesh)) return;
      obj.dispose();
      obj.geometry.dispose();
      (obj.material as T.Material).dispose();
    });
  }

  let personaMode: WorldPersonaMode = initialMode;
  let lastTeacherPresent = true;

  const setWorldPersonaMode = (mode: WorldPersonaMode) => {
    personaMode = mode;
    if (mode === 'present') {
      const pl = ensurePresentLayer();
      pl.presentGroup.visible = true;
      if (momentLayer) momentLayer.momentGroup.visible = false;
    } else {
      const ml = ensureMomentLayer();
      ml.momentGroup.visible = true;
      if (presentLayer) presentLayer.presentGroup.visible = false;
    }

    clearCharacterColliders('seated');
    clearCharacterColliders('teacher');
    const source = mode === 'present'
      ? ensurePresentLayer().presentColliders
      : ensureMomentLayer().momentColliders;
    for (const c of source) {
      registerCharacterCollider(c);
    }
    setCharacterColliderActive('classroom-teacher', lastTeacherPresent);
  };

  setWorldPersonaMode(initialMode);

  return {
    group,
    get teacher() { return ensureMomentLayer().teacherBuild.group; },
    refreshModels() {
      if (momentLayer && !hadStudents && rosterByRole('student-seated').some(entry => prototypes.has(entry.id))) {
        const next = buildMomentClass(occupiedSeats, prototypes);
        retire(momentLayer.momentGroup);
        momentLayer = next;
        hadStudents = true;
        group.add(momentLayer.momentGroup);
      }
      if (presentLayer && !presentLayer.gugaTeacherVis && isRiggedGugaPrototype(prototypes.get(FATGUGA_PROTOTYPE_ID))) {
        const next = buildPresentClass(occupiedSeats, prototypes, momentLayer ? momentLayer.momentColliders : []);
        retire(presentLayer.presentGroup);
        presentLayer = next;
        group.add(presentLayer.presentGroup);
      }
      setWorldPersonaMode(personaMode);
    },
    get studentDrawCalls() {
      return personaMode === 'present'
        ? (presentLayer?.presentDrawCalls ?? 0)
        : (momentLayer?.momentDrawCalls ?? 0);
    },
    setWorldPersonaMode,
    getWorldPersonaMode: () => personaMode,
    update(t: number, nightWeight: number, outage: boolean) {
      const teacherPresent = !outage && nightWeight < 0.72;
      lastTeacherPresent = teacherPresent;
      setCharacterColliderActive('classroom-teacher', teacherPresent);

      if (personaMode === 'present') {
        const gugaTeacherVis = presentLayer?.gugaTeacherVis;
        if (gugaTeacherVis) {
          gugaTeacherVis.root.visible = teacherPresent;
          if (teacherPresent) {
            updateRiggedGugaLecturingPose(gugaTeacherVis, t);
          }
        }
      } else if (momentLayer) {
        momentLayer.teacherBuild.group.visible = teacherPresent;
        if (teacherPresent) {
          momentLayer.teacherBuild.animate(t);
        }
      }
    },
  };
}
