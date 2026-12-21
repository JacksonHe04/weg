import * as T from 'three';
import {
  ensureCampusInteriorsRegistered,
  getBuildingDoorSpecs,
  setBuildingDoorOpenLookup,
  type BuildingDoorSpec,
} from '../buildings/buildingInteriors';
import { makePaint } from '../campus/parts';
import { updateTrackedPlayerPose } from '../campus/site';
import type { ClassroomTextures } from '../environment/textures';

export type BuildingInteractionKind = 'curtain' | 'terrace-window' | 'floor5-lock' | 'building-door';

export interface BuildingInteractionHit {
  id: string;
  kind: BuildingInteractionKind;
  /** Verb-only label without "按 E " prefix (UI #action-key renders the [E] keycap separately). */
  prompt: string;
  distance: number;
}

export interface BuildingInteractionResult {
  teleport?: { x: number; y: number; z: number; yaw?: number };
  sound?: 'curtain' | 'climb' | 'unlock';
  message?: string;
}

export interface CurtainRegistration {
  id: string;
  buildingIndex: number;
  floor: number;
  gender: 'men' | 'women';
  /** Corridor face X of the 2-door-wide square doorway opening */
  x: number;
  floorY: number;
  z: number;
  width: number;
  height: number;
}

export interface TerraceWindowRegistration {
  id: string;
  buildingIndex: number;
  x: number;
  floorY: number;
  z: number;
}

export interface Floor5LockRegistration {
  id: string;
  buildingIndex: number;
  /** Gate plane X (top of 4F->5F returning stair flight) */
  x: number;
  floorY: number;
  /** Center Z of the returning-flight half */
  z: number;
  width: number;
  hingeZ: number;
}

export interface TroughWaterRegistration {
  x: number;
  y: number;
  z: number;
  lengthX: number;
  widthZ: number;
}

interface CurtainState {
  reg: CurtainRegistration;
  isOpen: boolean;
  anim: number; // 0 = hanging closed, 1 = swept wide open
  openedAt: number;
  instMesh?: T.InstancedMesh;
  leftIdx?: number;
  rightIdx?: number;
}

interface Floor5LockState {
  reg: Floor5LockRegistration;
  unlocked: boolean;
  anim: number; // 0 = closed & locked, 1 = swung open
  gateInst?: T.InstancedMesh;
  padlockBodyInst?: T.InstancedMesh;
  padlockShackleInst?: T.InstancedMesh;
  instIdx?: number;
}

interface InteriorDoorState {
  spec: BuildingDoorSpec;
  isOpen: boolean;
  anim: number;
  frameInst?: T.InstancedMesh;
  panelInst?: T.InstancedMesh;
  leftIdx?: number;
  rightIdx?: number;
}

let interactionsRoot: T.Group | null = null;
let hiddenStaticClassroomDoorsDone = false;
const probeMat4 = new T.Matrix4();

const curtainStates = new Map<string, CurtainState>();
const terraceWindowRegs = new Map<string, TerraceWindowRegistration>();
const floor5LockStates = new Map<string, Floor5LockState>();
const floor5LockByBuilding = new Map<number, Floor5LockState>();
const troughWaterRegs: TroughWaterRegistration[] = [];
const interiorDoorStates = new Map<string, InteriorDoorState>();

setBuildingDoorOpenLookup((id) => interiorDoorStates.get(id)?.isOpen ?? false);

function syncInteriorDoorStates(): void {
  ensureCampusInteriorsRegistered();
  const specs = getBuildingDoorSpecs();
  const seen = new Set<string>();
  for (const spec of specs) {
    seen.add(spec.id);
    const existing = interiorDoorStates.get(spec.id);
    if (existing) {
      existing.spec = spec;
    } else {
      const openInit = Boolean(spec.initialOpen);
      interiorDoorStates.set(spec.id, { spec, isOpen: openInit, anim: openInit ? 1 : 0 });
    }
  }
  for (const id of [...interiorDoorStates.keys()]) {
    if (!seen.has(id)) interiorDoorStates.delete(id);
  }
}

function writeInteriorDoorMatrices(state: InteriorDoorState): void {
  const s = state.spec;
  if (s.style === 'gate') {
    const inst = state.frameInst;
    if (!inst || state.leftIdx === undefined) return;
    const scaleLen = T.MathUtils.lerp(1.0, 0.14, state.anim);
    const hingeX = s.centerX - s.sinY * (s.width * 0.5);
    const hingeZ = s.centerZ - s.cosY * (s.width * 0.5);
    tmpObj.position.set(hingeX, s.floorY, hingeZ);
    tmpObj.rotation.set(0, s.baseRotY, 0);
    tmpObj.scale.set(1, s.height, s.width * scaleLen);
    tmpObj.updateMatrix();
    inst.setMatrixAt(state.leftIdx, tmpObj.matrix);
    inst.instanceMatrix.needsUpdate = true;
    return;
  }

  const maxAngle = s.maxOpenAngle ?? (s.doubleLeaf ? 1.54 : 1.58);
  const openAngle = state.anim * maxAngle * s.swingSign;
  const leafW = s.doubleLeaf ? s.width * 0.5 : s.width;
  const yOffset = s.style === 'enamel' ? 0.012 : 0;

  const setLeaf = (idx: number | undefined, px: number, pz: number, rotY: number) => {
    if (idx === undefined) return;
    tmpObj.position.set(px, s.floorY + yOffset, pz);
    tmpObj.rotation.set(0, rotY, 0);
    tmpObj.scale.set(1, s.height, leafW);
    tmpObj.updateMatrix();
    if (state.frameInst) {
      state.frameInst.setMatrixAt(idx, tmpObj.matrix);
      state.frameInst.instanceMatrix.needsUpdate = true;
    }
    if (state.panelInst) {
      state.panelInst.setMatrixAt(idx, tmpObj.matrix);
      state.panelInst.instanceMatrix.needsUpdate = true;
    }
  };

  setLeaf(state.leftIdx, s.hingeX, s.hingeZ, s.baseRotY + openAngle);
  if (s.doubleLeaf && state.rightIdx !== undefined) {
    const hx2 = s.centerX + s.sinY * (s.width * 0.5);
    const hz2 = s.centerZ + s.cosY * (s.width * 0.5);
    setLeaf(state.rightIdx, hx2, hz2, s.baseRotY + Math.PI - openAngle);
  }
}

/**
 * Returns the top-level Three.js scene containing the building interactions group,
 * enabling decoupled zone particle/ripple effects without passing scene references around.
 */
export function getBuildingInteractionsSceneRoot(): T.Object3D | null {
  if (!interactionsRoot) return null;
  let root: T.Object3D = interactionsRoot;
  while (root.parent) root = root.parent;
  return root === interactionsRoot ? null : root;
}

function hideStaticTeachingClassroomDoors(): void {
  if (hiddenStaticClassroomDoorsDone) return;
  const sceneRoot = getBuildingInteractionsSceneRoot();
  if (!sceneRoot) return;

  let hiddenCount = 0;
  sceneRoot.traverse((obj) => {
    if (!(obj instanceof T.InstancedMesh)) return;
    const isOpenBatch = obj.count === 124;
    const isClosedBatch = obj.count === 5;
    if (!isOpenBatch && !isClosedBatch) return;
    obj.getMatrixAt(0, probeMat4);
    const ex = probeMat4.elements[12];
    const ey = probeMat4.elements[13];
    if (Math.abs(ex) > 0.1) return;
    if (isOpenBatch && Math.abs(ey - 3.78) > 0.1) return;
    if (isClosedBatch && Math.abs(ey - 11.34) > 0.1) return;
    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
    const bb = obj.geometry.boundingBox;
    if (!bb || bb.min.x < 3.4) return;
    obj.visible = false;
    hiddenCount++;
  });
  if (hiddenCount >= 4) {
    hiddenStaticClassroomDoorsDone = true;
  }
}

let simTime = 0;
let flushWaterTex: T.CanvasTexture | null = null;
const tmpObj = new T.Object3D();

interface LocalBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

const unitBox = new T.BoxGeometry(1, 1, 1);

function mergeLocalBoxes(boxes: readonly LocalBox[]): T.BufferGeometry {
  const sp = unitBox.attributes.position;
  const sn = unitBox.attributes.normal;
  const su = unitBox.attributes.uv;
  const si = unitBox.index!;
  const vPer = sp.count;
  const iPer = si.count;
  const pos = new Float32Array(boxes.length * vPer * 3);
  const norm = new Float32Array(boxes.length * vPer * 3);
  const uv = new Float32Array(boxes.length * vPer * 2);
  const idx = new Uint16Array(boxes.length * iPer);
  let vb = 0;
  let io = 0;
  for (const b of boxes) {
    for (let i = 0; i < vPer; i++) {
      const o3 = (vb + i) * 3;
      const o2 = (vb + i) * 2;
      pos[o3] = b.x + sp.getX(i) * b.w;
      pos[o3 + 1] = b.y + sp.getY(i) * b.h;
      pos[o3 + 2] = b.z + sp.getZ(i) * b.d;
      norm[o3] = sn.getX(i);
      norm[o3 + 1] = sn.getY(i);
      norm[o3 + 2] = sn.getZ(i);
      uv[o2] = su.getX(i);
      uv[o2 + 1] = su.getY(i);
    }
    for (let i = 0; i < iPer; i++) idx[io++] = vb + si.getX(i);
    vb += vPer;
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(new T.BufferAttribute(idx, 1));
  geo.setAttribute('position', new T.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new T.BufferAttribute(norm, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uv, 2));
  return geo;
}

function writeCurtainMatrices(state: CurtainState): void {
  const mesh = state.instMesh;
  if (!mesh || state.leftIdx === undefined || state.rightIdx === undefined) return;
  const { x, floorY, z, width, height } = state.reg;
  const halfW = width * 0.5;
  const t = state.anim;
  const scaleZ = T.MathUtils.lerp(1, 0.22, t);
  const swingY = t * 0.34;
  const liftZ = t * 0.18;

  // Left half (hinged at z - halfW, extending +Z toward center)
  tmpObj.position.set(x, floorY + height - 0.05, z - halfW);
  tmpObj.rotation.set(0, -swingY, -liftZ);
  tmpObj.scale.set(1, 1, scaleZ);
  tmpObj.updateMatrix();
  mesh.setMatrixAt(state.leftIdx, tmpObj.matrix);

  // Right half (hinged at z + halfW, mirrored along Z to extend -Z toward center)
  tmpObj.position.set(x, floorY + height - 0.05, z + halfW);
  tmpObj.rotation.set(0, swingY, -liftZ);
  tmpObj.scale.set(1, 1, -scaleZ);
  tmpObj.updateMatrix();
  mesh.setMatrixAt(state.rightIdx, tmpObj.matrix);
  mesh.instanceMatrix.needsUpdate = true;
}

function writeGateMatrices(state: Floor5LockState): void {
  if (state.instIdx === undefined) return;
  const { x, floorY, hingeZ, width } = state.reg;
  const angle = state.anim * 1.74;
  const leafW = width - 0.12;

  if (state.gateInst) {
    tmpObj.position.set(x, floorY, hingeZ + 0.06);
    tmpObj.rotation.set(0, angle, 0);
    tmpObj.scale.set(1, 1, 1);
    tmpObj.updateMatrix();
    state.gateInst.setMatrixAt(state.instIdx, tmpObj.matrix);
    state.gateInst.instanceMatrix.needsUpdate = true;
  }

  const lockScale = state.anim < 0.25 ? 1 : 0.0001;
  const localZ = leafW - 0.04;
  const px = x + Math.sin(angle) * localZ;
  const pz = hingeZ + 0.06 + Math.cos(angle) * localZ;
  const py = floorY + 1.07 - state.anim * 0.25;

  for (const inst of [state.padlockBodyInst, state.padlockShackleInst]) {
    if (!inst) continue;
    tmpObj.position.set(px, py, pz);
    tmpObj.rotation.set(0, angle, 0);
    tmpObj.scale.set(lockScale, lockScale, lockScale);
    tmpObj.updateMatrix();
    inst.setMatrixAt(state.instIdx, tmpObj.matrix);
    inst.instanceMatrix.needsUpdate = true;
  }
}

export function clearBuildingInteractionRegistry(): void {
  curtainStates.clear();
  terraceWindowRegs.clear();
  floor5LockStates.clear();
  floor5LockByBuilding.clear();
  troughWaterRegs.length = 0;
}

export function registerCurtain(reg: CurtainRegistration): void {
  curtainStates.set(reg.id, { reg, isOpen: false, anim: 0, openedAt: 0 });
}

export function registerTerraceWindow(reg: TerraceWindowRegistration): void {
  terraceWindowRegs.set(reg.id, reg);
}

export function registerFloor5Lock(reg: Floor5LockRegistration): void {
  const state: Floor5LockState = { reg, unlocked: false, anim: 0 };
  floor5LockStates.set(reg.id, state);
  floor5LockByBuilding.set(reg.buildingIndex, state);
}

export function registerTroughWater(reg: TroughWaterRegistration): void {
  troughWaterRegs.push(reg);
}

export function isCurtainOpen(id: string): boolean {
  return curtainStates.get(id)?.isOpen ?? false;
}

export function isFloor5Unlocked(buildingIndex: number): boolean {
  return floor5LockByBuilding.get(buildingIndex)?.unlocked ?? false;
}

export function isFloor5LockUnlocked(id: string): boolean {
  return floor5LockStates.get(id)?.unlocked ?? false;
}

function makeFlushWaterTexture(): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 64);
  grad.addColorStop(0, '#5a8090');
  grad.addColorStop(0.5, '#76a4b8');
  grad.addColorStop(1, '#587d8d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 64);
  // Subtle directional flow streaks along X (South -> North flush flow)
  for (let i = 0; i < 42; i++) {
    const x = (i * 37) % 256;
    const y = 6 + ((i * 19) % 52);
    const len = 18 + (i % 4) * 14;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(232,248,255,0.34)' : 'rgba(42,72,88,0.22)';
    ctx.fillRect(x, y, len, 2);
    if (x + len > 256) ctx.fillRect(0, y, x + len - 256, 2);
  }
  const tex = new T.CanvasTexture(c);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(3.2, 1);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeCurtainFabricTexture(baseHex: string, stripeHex: string): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 128, 256);
  // Vertical fabric pleats + subtle woven grain & bottom damp hem
  for (let x = 0; x < 128; x += 16) {
    const g = ctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.16)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.09)');
    g.addColorStop(1, 'rgba(0,0,0,0.18)');
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 16, 256);
  }
  ctx.fillStyle = stripeHex;
  ctx.fillRect(0, 224, 128, 12);
  ctx.fillStyle = 'rgba(20,24,28,0.18)';
  ctx.fillRect(0, 240, 128, 16);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds the unbatched dynamic Three.js group containing:
 * - All 50 interactive split cloth/PVC restroom curtains (T1-T5, 1F-5F, Men's & Women's)
 * - All 5 interactive 4F->5F barred iron stairwell gates with brass padlocks
 * - Animated South->North flushing trough water surface across all 75 squat channels (1 InstancedMesh)
 */
export function buildBuildingInteractionsGroup(_tex: ClassroomTextures): T.Group {
  const root = new T.Group();
  root.name = 'building-interactions';
  interactionsRoot = root;
  hiddenStaticClassroomDoorsDone = false;

  const menCurtainMat = new T.MeshStandardMaterial({
    map: makeCurtainFabricTexture('#4c6b8a', '#35506c'),
    roughness: 0.86,
    metalness: 0.02,
    side: T.DoubleSide,
  });
  const womenCurtainMat = new T.MeshStandardMaterial({
    map: makeCurtainFabricTexture('#8c6872', '#6e4e58'),
    roughness: 0.86,
    metalness: 0.02,
    side: T.DoubleSide,
  });
  const rodMat = makePaint(0xb8bec2, 0.36, 0.72);
  const gateIronMat = makePaint(0x2d433d, 0.52, 0.62);
  const brassLockMat = makePaint(0xd8a83c, 0.32, 0.84);
  const shackleMat = makePaint(0xc8cdd2, 0.28, 0.9);

  // 1. GPU-Instanced Restroom Curtains (1 DC rods + 2 DCs for all 50 animated men's & women's split curtains!)
  const allCurtains = [...curtainStates.values()];
  if (allCurtains.length > 0) {
    const sample = allCurtains[0].reg;
    const halfW = sample.width * 0.5;
    const panelH = sample.height - 0.14;
    const subStrips = 3;
    const stripW = (halfW + 0.02) / subStrips;
    const pleatBoxes: LocalBox[] = [];
    for (let i = 0; i < subStrips; i++) {
      pleatBoxes.push({
        x: (i % 2 === 0 ? 1 : -1) * 0.016,
        y: -panelH * 0.5,
        z: (i + 0.5) * stripW,
        w: 0.032,
        h: panelH,
        d: stripW * 1.04,
      });
    }
    const curtainHalfGeo = mergeLocalBoxes(pleatBoxes);

    const rodGeo = new T.CylinderGeometry(0.018, 0.018, sample.width + 0.14, 8);
    rodGeo.rotateX(Math.PI * 0.5);
    const rodInst = new T.InstancedMesh(rodGeo, rodMat, allCurtains.length);
    for (let i = 0; i < allCurtains.length; i++) {
      const r = allCurtains[i].reg;
      tmpObj.position.set(r.x, r.floorY + r.height - 0.04, r.z);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      rodInst.setMatrixAt(i, tmpObj.matrix);
    }
    rodInst.instanceMatrix.needsUpdate = true;
    rodInst.computeBoundingSphere();
    root.add(rodInst);

    const menList = allCurtains.filter((s) => s.reg.gender === 'men');
    const womenList = allCurtains.filter((s) => s.reg.gender === 'women');
    for (const [list, mat] of [
      [menList, menCurtainMat],
      [womenList, womenCurtainMat],
    ] as const) {
      if (list.length === 0) continue;
      const inst = new T.InstancedMesh(curtainHalfGeo, mat, list.length * 2);
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.frustumCulled = false; // covers T1-T5 across campus
      list.forEach((state, idx) => {
        state.instMesh = inst;
        state.leftIdx = idx * 2;
        state.rightIdx = idx * 2 + 1;
        state.isOpen = false;
        state.anim = 0;
        writeCurtainMatrices(state);
      });
      root.add(inst);
    }
  }

  // 2. GPU-Instanced 4F->5F Iron Stairwell Security Gates + Brass Padlocks (4 DCs total for all 5 buildings!)
  const allLocks = [...floor5LockStates.values()];
  if (allLocks.length > 0) {
    const sample = allLocks[0].reg;
    const width = sample.width;
    const gateH = 2.34;
    const ceilH = 3.6 - gateH;
    const leafW = width - 0.12;

    // Fixed upper security transom & frame posts
    const transomBoxes: LocalBox[] = [
      { x: 0, y: gateH + 0.03, z: 0, w: 0.065, h: 0.06, d: width },
      { x: 0, y: 3.55, z: 0, w: 0.065, h: 0.06, d: width },
      { x: 0, y: gateH * 0.5, z: -width * 0.5 + 0.03, w: 0.07, h: gateH, d: 0.06 },
      { x: 0, y: gateH * 0.5, z: width * 0.5 - 0.03, w: 0.07, h: gateH, d: 0.06 },
    ];
    for (let i = 0; i <= 12; i++) {
      transomBoxes.push({ x: 0, y: gateH + ceilH * 0.5, z: -width * 0.5 + (width * i) / 12, w: 0.026, h: ceilH, d: 0.026 });
    }
    const transomInst = new T.InstancedMesh(mergeLocalBoxes(transomBoxes), gateIronMat, allLocks.length);
    transomInst.castShadow = true;
    transomInst.receiveShadow = true;
    transomInst.frustumCulled = false;

    // Hinged iron barred gate leaf (local origin at hinge)
    const leafBoxes: LocalBox[] = [
      { x: 0, y: gateH * 0.5, z: 0.025, w: 0.055, h: gateH - 0.02, d: 0.05 },
      { x: 0, y: gateH * 0.5, z: leafW - 0.025, w: 0.055, h: gateH - 0.02, d: 0.05 },
      { x: 0, y: gateH - 0.04, z: leafW * 0.5, w: 0.055, h: 0.055, d: leafW },
      { x: 0, y: 1.16, z: leafW * 0.5, w: 0.055, h: 0.055, d: leafW },
      { x: 0, y: 0.14, z: leafW * 0.5, w: 0.055, h: 0.055, d: leafW },
      { x: 0, y: 1.16, z: leafW - 0.12, w: 0.072, h: 0.24, d: 0.18 },
    ];
    for (let i = 1; i < 10; i++) {
      leafBoxes.push({ x: 0, y: gateH * 0.5, z: (leafW * i) / 10, w: 0.024, h: gateH - 0.16, d: 0.024 });
    }
    const gateInst = new T.InstancedMesh(mergeLocalBoxes(leafBoxes), gateIronMat, allLocks.length);
    gateInst.castShadow = true;
    gateInst.receiveShadow = true;
    gateInst.frustumCulled = false;

    // Brass padlock body + steel U-shackle
    const padlockBodyInst = new T.InstancedMesh(
      mergeLocalBoxes([{ x: 0, y: -0.045, z: 0, w: 0.095, h: 0.095, d: 0.068 }]),
      brassLockMat,
      allLocks.length,
    );
    padlockBodyInst.frustumCulled = false;
    const padlockShackleInst = new T.InstancedMesh(
      mergeLocalBoxes([
        { x: 0, y: 0.028, z: -0.02, w: 0.022, h: 0.068, d: 0.018 },
        { x: 0, y: 0.028, z: 0.02, w: 0.022, h: 0.068, d: 0.018 },
        { x: 0, y: 0.058, z: 0, w: 0.022, h: 0.018, d: 0.056 },
      ]),
      shackleMat,
      allLocks.length,
    );
    padlockShackleInst.frustumCulled = false;

    allLocks.forEach((state, idx) => {
      const r = state.reg;
      tmpObj.position.set(r.x, r.floorY, r.z);
      tmpObj.rotation.set(0, 0, 0);
      tmpObj.scale.set(1, 1, 1);
      tmpObj.updateMatrix();
      transomInst.setMatrixAt(idx, tmpObj.matrix);

      state.instIdx = idx;
      state.gateInst = gateInst;
      state.padlockBodyInst = padlockBodyInst;
      state.padlockShackleInst = padlockShackleInst;
      state.unlocked = false;
      state.anim = 0;
      writeGateMatrices(state);
    });
    transomInst.instanceMatrix.needsUpdate = true;
    root.add(transomInst, gateInst, padlockBodyInst, padlockShackleInst);
  }

  // 3. Single InstancedMesh for animated South->North flowing water across ALL restroom squat troughs
  if (troughWaterRegs.length > 0) {
    flushWaterTex = makeFlushWaterTexture();
    const waterGeo = new T.PlaneGeometry(1, 1);
    waterGeo.rotateX(-Math.PI * 0.5);
    const waterMat = new T.MeshStandardMaterial({
      map: flushWaterTex,
      roughness: 0.14,
      metalness: 0.12,
      transparent: true,
      opacity: 0.78,
    });
    const waterInst = new T.InstancedMesh(waterGeo, waterMat, troughWaterRegs.length);
    const dummy = new T.Object3D();
    for (let i = 0; i < troughWaterRegs.length; i++) {
      const r = troughWaterRegs[i];
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(r.lengthX, 1, r.widthZ);
      dummy.updateMatrix();
      waterInst.setMatrixAt(i, dummy.matrix);
    }
    waterInst.instanceMatrix.needsUpdate = true;
    waterInst.castShadow = false;
    waterInst.receiveShadow = true;
    waterInst.computeBoundingSphere();
    root.add(waterInst);
  }

  // 4. GPU-Instanced Campus Building Entrance, Rooftop & Retractable Gate Doors (5 DCs total across ALL buildings!)
  syncInteriorDoorStates();
  const allInteriorDoors = [...interiorDoorStates.values()];
  if (allInteriorDoors.length > 0) {
    const leafFrameGeo = mergeLocalBoxes([
      { x: 0, y: 0.96, z: 0.5, w: 0.055, h: 0.05, d: 1.0 },
      { x: 0, y: 0.04, z: 0.5, w: 0.055, h: 0.08, d: 1.0 },
      { x: 0, y: 0.5, z: 0.03, w: 0.058, h: 1.0, d: 0.06 },
      { x: 0, y: 0.5, z: 0.97, w: 0.058, h: 1.0, d: 0.06 },
      { x: 0, y: 0.48, z: 0.5, w: 0.052, h: 0.035, d: 0.92 },
      // Stainless vertical push-pull handles on both faces
      { x: 0.065, y: 0.46, z: 0.85, w: 0.028, h: 0.28, d: 0.028 },
      { x: -0.065, y: 0.46, z: 0.85, w: 0.028, h: 0.28, d: 0.028 },
    ]);
    const leafPaneGeo = mergeLocalBoxes([{ x: 0, y: 0.5, z: 0.5, w: 0.028, h: 0.88, d: 0.88 }]);
    const metalLeafGeo = mergeLocalBoxes([{ x: 0, y: 0.5, z: 0.5, w: 0.05, h: 0.98, d: 0.98 }]);
    const gateBarGeo = mergeLocalBoxes([
      { x: 0, y: 0.95, z: 0.5, w: 0.14, h: 0.07, d: 1.0 },
      { x: 0, y: 0.12, z: 0.5, w: 0.16, h: 0.08, d: 1.0 },
      ...[0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].map((z) => ({ x: 0, y: 0.52, z, w: 0.06, h: 0.88, d: 0.03 })),
    ]);

    const glassDoorFrameMat = makePaint(0x4a545d, 0.42, 0.58);
    const glassDoorPaneMat = new T.MeshStandardMaterial({
      color: 0x7da4b8,
      roughness: 0.14,
      metalness: 0.28,
      transparent: true,
      opacity: 0.48,
      side: T.DoubleSide,
    });
    const metalDoorMat = makePaint(0x3a6486, 0.52, 0.25);
    const gateSteelMat = makePaint(0x6e767d, 0.44, 0.68);

    const makeScrollMat = (): T.MeshStandardMaterial => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 512;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#253948';
      ctx.fillRect(0, 0, 256, 512);
      ctx.fillStyle = 'rgba(225,235,244,0.88)';
      ctx.fillRect(68, 56, 120, 400);
      ctx.strokeStyle = '#735a38';
      ctx.lineWidth = 4;
      ctx.strokeRect(72, 60, 112, 392);
      ctx.fillStyle = '#28241e';
      ctx.font = 'bold 42px "Kaiti SC", "Songti SC", serif';
      ctx.textAlign = 'center';
      ['書', '山', '有', '路', '勤', '為', '徑'].forEach((ch, idx) => ctx.fillText(ch, 128, 108 + idx * 50));
      const map = new T.CanvasTexture(c);
      map.colorSpace = T.SRGBColorSpace;
      return new T.MeshStandardMaterial({ map, roughness: 0.28, metalness: 0.18, side: T.DoubleSide });
    };

    const glassList = allInteriorDoors.filter((s) => s.spec.style === 'glass' || s.spec.style === 'wood');
    const scrollList = allInteriorDoors.filter((s) => s.spec.style === 'scroll');
    const metalList = allInteriorDoors.filter((s) => s.spec.style === 'metal');
    const enamelList = allInteriorDoors.filter((s) => s.spec.style === 'enamel');
    const gateList = allInteriorDoors.filter((s) => s.spec.style === 'gate');

    const mountSwingBatch = (
      list: InteriorDoorState[],
      frameMat: T.Material,
      panelMat: T.Material,
      paneGeo: T.BufferGeometry,
      overrideFrameGeo?: T.BufferGeometry,
    ) => {
      if (list.length === 0) return;
      const leafCount = list.reduce((sum, s) => sum + (s.spec.doubleLeaf ? 2 : 1), 0);
      const frameInst = new T.InstancedMesh(overrideFrameGeo ?? leafFrameGeo, frameMat, leafCount);
      const panelInst = new T.InstancedMesh(paneGeo, panelMat, leafCount);
      frameInst.castShadow = true;
      frameInst.receiveShadow = true;
      frameInst.frustumCulled = false;
      panelInst.castShadow = false;
      panelInst.receiveShadow = true;
      panelInst.frustumCulled = false;
      let cursor = 0;
      for (const st of list) {
        st.frameInst = frameInst;
        st.panelInst = panelInst;
        st.leftIdx = cursor++;
        if (st.spec.doubleLeaf) st.rightIdx = cursor++;
        writeInteriorDoorMatrices(st);
      }
      root.add(frameInst, panelInst);
    };

    mountSwingBatch(glassList, glassDoorFrameMat, glassDoorPaneMat, leafPaneGeo);
    mountSwingBatch(scrollList, glassDoorFrameMat, makeScrollMat(), leafPaneGeo);
    mountSwingBatch(metalList, glassDoorFrameMat, metalDoorMat, metalLeafGeo);

    if (enamelList.length > 0) {
      const enamelLeafGeo = mergeLocalBoxes([{ x: 0, y: 0.5, z: 0.5, w: 0.046, h: 1.0, d: 1.0 }]);
      const enamelHardwareGeo = mergeLocalBoxes([
        { x: 0, y: 0.055, z: 0.5, w: 0.058, h: 0.09, d: 0.94 },
        { x: 0, y: 0.44, z: 0.89, w: 0.145, h: 0.016, d: 0.09 },
      ]);
      const enamelBlueMat = makePaint(0x0c428f, 0.42, 0.08);
      const enamelHardwareMat = makePaint(0xaab1b7, 0.3, 0.85);
      mountSwingBatch(enamelList, enamelBlueMat, enamelHardwareMat, enamelHardwareGeo, enamelLeafGeo);

      // Doorway blue jamb frames + steel thresholds replacing hidden static casings on T1 2F-5F & T2-T5 1F-5F
      const jambW = 0.042;
      const dh = 2.28;
      const jambFrameGeo = mergeLocalBoxes([
        { x: 0, y: dh * 0.5, z: -0.5 + jambW * 0.5, w: 0.24, h: dh, d: jambW },
        { x: 0, y: dh * 0.5, z: 0.5 - jambW * 0.5, w: 0.24, h: dh, d: jambW },
        { x: 0, y: dh - jambW * 0.5, z: 0, w: 0.24, h: jambW, d: 1.0 },
        { x: 0, y: 0.006, z: 0, w: 0.24, h: 0.012, d: 1.0 - jambW * 2 },
      ]);
      const jambBlueMat = makePaint(0x1e4d82, 0.52, 0.04);
      const jambInst = new T.InstancedMesh(jambFrameGeo, jambBlueMat, enamelList.length);
      jambInst.castShadow = true;
      jambInst.receiveShadow = true;
      jambInst.frustumCulled = false;
      enamelList.forEach((st, idx) => {
        tmpObj.position.set(st.spec.centerX - 0.102, st.spec.floorY, st.spec.centerZ);
        tmpObj.rotation.set(0, 0, 0);
        tmpObj.scale.set(1, 1, 1);
        tmpObj.updateMatrix();
        jambInst.setMatrixAt(idx, tmpObj.matrix);
      });
      jambInst.instanceMatrix.needsUpdate = true;
      root.add(jambInst);
    }

    if (gateList.length > 0) {
      const gateInst = new T.InstancedMesh(gateBarGeo, gateSteelMat, gateList.length);
      gateInst.castShadow = true;
      gateInst.receiveShadow = true;
      gateInst.frustumCulled = false;
      gateList.forEach((st, idx) => {
        st.frameInst = gateInst;
        st.leftIdx = idx;
        writeInteriorDoorMatrices(st);
      });
      root.add(gateInst);
    }
  }

  return root;
}

/**
 * Finds the nearest actionable building interaction in front of the player across 1F–5F:
 * - Toilet door curtains (掀开/放下男/女厕所门帘)
 * - 4F west-end climbable terrace window (翻窗到四楼露台 / 翻窗回走廊)
 * - 4F->5F locked iron stairwell gate (开锁进入五楼)
 * - Campus building entrance, rooftop & retractable gate doors (开/关...)
 */
export function queryBuildingInteraction(
  pos: { x: number; y: number; z: number },
  yaw: number,
): BuildingInteractionHit | null {
  const footY = pos.y - 1.54;
  updateTrackedPlayerPose(pos.x, footY, pos.z);
  const lookX = -Math.sin(yaw);
  const lookZ = -Math.cos(yaw);

  let best: BuildingInteractionHit | null = null;
  const consider = (
    id: string,
    kind: BuildingInteractionKind,
    prompt: string,
    ax: number,
    az: number,
    floorY: number,
    maxDist: number,
    minDot: number,
    yTol = 1.25,
  ) => {
    if (Math.abs(footY - floorY) > yTol) return;
    const dx = ax - pos.x;
    const dz = az - pos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxDist) return;
    if (dist > 0.65) {
      const dot = (dx * lookX + dz * lookZ) / dist;
      if (dot < minDot) return;
    }
    if (!best || dist < best.distance) {
      best = { id, kind, prompt, distance: dist };
    }
  };

  // 1. Restroom curtains (men's & women's across all 5 floors of T1-T5)
  for (const state of curtainStates.values()) {
    const r = state.reg;
    const label = r.gender === 'men' ? '男厕所门帘' : '女厕所门帘';
    const prompt = state.isOpen ? `放下${label}` : `掀开${label}`;
    consider(r.id, 'curtain', prompt, r.x, r.z, r.floorY, 2.45, 0.2);
  }

  // 2. 4F west-end outdoor terrace climbable window
  for (const r of terraceWindowRegs.values()) {
    const onTerrace = pos.z >= r.z;
    const prompt = onTerrace ? '翻窗回走廊' : '翻窗到四楼露台';
    consider(r.id, 'terrace-window', prompt, r.x, r.z, r.floorY, 2.55, 0.25, 1.1);
  }

  // 3. 4F->5F stairwell locked iron gate (only prompts while locked)
  for (const state of floor5LockStates.values()) {
    if (state.unlocked) continue;
    const r = state.reg;
    consider(r.id, 'floor5-lock', '开锁进入五楼', r.x, r.z, r.floorY, 2.75, 0.18, 1.65);
  }

  // 4. Campus building entrance, rooftop & retractable gate doors
  syncInteriorDoorStates();
  for (const state of interiorDoorStates.values()) {
    const r = state.spec;
    const prompt = state.isOpen ? `关${r.label}` : `开${r.label}`;
    const reach = r.style === 'gate' ? Math.min(4.8, r.width * 0.55 + 1.5) : Math.max(2.55, Math.min(3.4, r.width * 0.85));
    consider(r.id, 'building-door', prompt, r.centerX, r.centerZ, r.floorY, reach, 0.16, 1.45);
  }

  return best;
}

/**
 * Triggers a building interaction by ID when the player presses E.
 */
export function triggerBuildingInteraction(
  id: string,
  playerPos: { x: number; y: number; z: number },
): BuildingInteractionResult | null {
  // 1. Restroom curtain toggle
  const curtain = curtainStates.get(id);
  if (curtain) {
    curtain.isOpen = !curtain.isOpen;
    if (curtain.isOpen) curtain.openedAt = simTime;
    const name = curtain.reg.gender === 'men' ? '男厕所' : '女厕所';
    return {
      sound: 'curtain',
      message: curtain.isOpen ? `已掀开${name}门帘` : `已放下${name}门帘`,
    };
  }

  // 2. 4F west terrace climbable window
  const tw = terraceWindowRegs.get(id);
  if (tw) {
    const onTerrace = playerPos.z >= tw.z;
    if (onTerrace) {
      return {
        teleport: { x: tw.x, y: tw.floorY, z: tw.z - 1.15, yaw: 0 },
        sound: 'climb',
        message: '翻窗回到四楼走廊',
      };
    }
    return {
      teleport: { x: tw.x, y: tw.floorY, z: tw.z + 1.15, yaw: Math.PI },
      sound: 'climb',
      message: '翻窗来到四楼露台',
    };
  }

  // 3. 4F->5F iron stairwell security gate unlock
  const lock = floor5LockStates.get(id);
  if (lock && !lock.unlocked) {
    lock.unlocked = true;
    return {
      sound: 'unlock',
      message: '已开锁，铁门打开，可进入五楼',
    };
  }

  // 4. Campus building entrance, rooftop & gate door toggle
  const bDoor = interiorDoorStates.get(id);
  if (bDoor) {
    const r = bDoor.spec;
    if (bDoor.isOpen) {
      // Anti-pinch: avoid slamming a door onto the player standing in the threshold
      const dx = playerPos.x - r.centerX;
      const dz = playerPos.z - r.centerZ;
      const lx = dx * r.cosY - dz * r.sinY;
      const lz = dx * r.sinY + dz * r.cosY;
      if (Math.abs(lx) < 0.36 && Math.abs(lz) < r.width * 0.5 + 0.06) {
        return { message: '请先走出门框再关门' };
      }
    }
    bDoor.isOpen = !bDoor.isOpen;
    if (r.pairedId) {
      const paired = interiorDoorStates.get(r.pairedId);
      if (paired) paired.isOpen = bDoor.isOpen;
    }
    return {
      sound: 'unlock',
      message: bDoor.isOpen ? `已打开${r.label}` : `已关闭${r.label}`,
    };
  }

  return null;
}

/**
 * Advances curtain sweep animations, 4F->5F iron gate opening swing, building door swings, and flush water flow.
 */
export function updateBuildingInteractions(dt: number): void {
  hideStaticTeachingClassroomDoors();
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  simTime += safeDt;

  // Scroll restroom flushing trough water smoothly from South (+X) toward North (-X)
  if (flushWaterTex) {
    flushWaterTex.offset.x = (flushWaterTex.offset.x + safeDt * 0.48) % 1;
  }

  // Animate split restroom curtains parting sideways & lifting slightly (dirty-tracked per instance!)
  for (const state of curtainStates.values()) {
    const target = state.isOpen ? 1 : 0;
    if (Math.abs(state.anim - target) > 0.001) {
      state.anim = T.MathUtils.damp(state.anim, target, 7.5, safeDt);
      if (Math.abs(state.anim - target) < 0.002) state.anim = target;
      writeCurtainMatrices(state);
    }
  }

  // Animate unlocked 4F->5F iron security gates swinging open onto the 5F landing
  for (const state of floor5LockStates.values()) {
    const target = state.unlocked ? 1 : 0;
    if (Math.abs(state.anim - target) > 0.001) {
      state.anim = T.MathUtils.damp(state.anim, target, 4.6, safeDt);
      if (Math.abs(state.anim - target) < 0.002) state.anim = target;
      writeGateMatrices(state);
    }
  }

  // Animate campus building doors & retractable gates
  for (const state of interiorDoorStates.values()) {
    const target = state.isOpen ? 1 : 0;
    if (Math.abs(state.anim - target) > 0.001) {
      state.anim = T.MathUtils.damp(state.anim, target, 6.2, safeDt);
      if (Math.abs(state.anim - target) < 0.002) state.anim = target;
      writeInteriorDoorMatrices(state);
    }
  }
}

/**
 * Helper for QA / debug scripts to inspect registered interactions and states.
 */
export function getBuildingInteractionStats(): {
  curtains: number;
  terraceWindows: number;
  floor5Locks: number;
  buildingDoors: number;
  openCurtains: string[];
  unlockedFloor5: string[];
  openBuildingDoors: string[];
} {
  syncInteriorDoorStates();
  return {
    curtains: curtainStates.size,
    terraceWindows: terraceWindowRegs.size,
    floor5Locks: floor5LockStates.size,
    buildingDoors: interiorDoorStates.size,
    openCurtains: [...curtainStates.values()].filter((s) => s.isOpen).map((s) => s.reg.id),
    unlockedFloor5: [...floor5LockStates.values()].filter((s) => s.unlocked).map((s) => s.reg.id),
    openBuildingDoors: [...interiorDoorStates.values()].filter((s) => s.isOpen).map((s) => s.spec.id),
  };
}
