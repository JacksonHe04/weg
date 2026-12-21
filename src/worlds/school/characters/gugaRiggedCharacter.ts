import * as T from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import {
  applyGugaAccessories,
  applyGugaSuitTint,
  getCachedGugaSuitMask,
  getSharedGugaTextureCache,
  GUGA_PRESETS,
  type GugaAccessoryId,
  type GugaPresetId,
  type GugaPresetMaterialBinding,
} from './gugaAppearance';

export const FATGUGA_PROTOTYPE_ID = 'fatguga';
export const FATGUGA_BASE_HEIGHT_M = 1.16;
export const FATGUGA_PLAYER_HEIGHT_M = 1.46;
export const FATGUGA_COLLIDER_RADIUS_M = 0.38;

export type GugaAccessoryKind = 'none' | 'glasses' | 'backpack' | 'scarf' | 'cap' | 'satchel';

export const GUGA_TINT_PALETTE = [
  0xffffff, // classic crisp FatGuga cream-white
  0xf8ede0, // warm oat milk
  0xe4effa, // Qingyang pale sky uniform tint
  0xe7f2ea, // soft sage mint
  0xf6e6ea, // muted sakura blush
  0xede8f7, // soft lavender mist
  0xfbf2d8, // warm butter cream
  0xdee6ef, // cool slate mist
] as const;

export const GUGA_TEACHER_TINTS = [0xe2e8f0, 0xf2ece3, 0xd9e4ec] as const;

export interface GugaVisualOptions {
  tintHex?: number;
  accessory?: GugaAccessoryKind;
  hideHead?: boolean;
  appearancePreset?: GugaPresetId;
  extraAccessories?: readonly GugaAccessoryId[];
  /** When true, mount `extraAccessories` verbatim instead of unioning with preset defaults. */
  overrideAccessories?: boolean;
  scultaAccessories?: Partial<Record<GugaAccessoryId, T.Group>>;
  maskImage?: CanvasImageSource | null;
  textureCache?: Map<string, T.CanvasTexture>;
  materialPool?: Map<string, T.MeshStandardMaterial>;
  pendingBindings?: GugaPresetMaterialBinding[];
}

interface BoneBinding {
  bone: T.Object3D;
  restPos: T.Vector3;
  restQuat: T.Quaternion;
  parentWorldQuat: T.Quaternion;
  parentWorldQuatInv: T.Quaternion;
}

export interface GugaRiggedVisual {
  root: T.Group;
  heightScale: number;
  seed: number;
  headVisible: boolean;
  headAccessories: T.Object3D[];
  presetId?: GugaPresetId;
  accessoriesApplied?: GugaAccessoryId[];
  collarCap?: T.Object3D;
  bodyMesh?: T.SkinnedMesh;
  fullIndex?: T.BufferAttribute | null;
  headlessIndex?: T.BufferAttribute | null;
  materials: T.MeshStandardMaterial[];
  hips?: BoneBinding;
  spine?: BoneBinding;
  spine1?: BoneBinding;
  spine2?: BoneBinding;
  neck?: BoneBinding;
  head?: BoneBinding;
  leftShoulder?: BoneBinding;
  leftArm?: BoneBinding;
  leftForeArm?: BoneBinding;
  leftHand?: BoneBinding;
  rightShoulder?: BoneBinding;
  rightArm?: BoneBinding;
  rightForeArm?: BoneBinding;
  rightHand?: BoneBinding;
  leftUpLeg?: BoneBinding;
  leftLeg?: BoneBinding;
  leftFoot?: BoneBinding;
  rightUpLeg?: BoneBinding;
  rightLeg?: BoneBinding;
  rightFoot?: BoneBinding;
}

export interface GugaPoseParams {
  elapsed: number;
  stridePhase: number;
  speed: number;
  motionWeight: number;
  standing: boolean;
  gazeYawOffset: number;
}

export type GugaPlayerPosture = 'stand' | 'walk' | 'run' | 'jump' | 'fly' | 'sit' | 'drive';

export interface GugaPlayerPoseParams {
  elapsed: number;
  stridePhase: number;
  speed: number;
  motionWeight: number;
  posture: GugaPlayerPosture;
  firstPerson: boolean;
  lookPitch: number;
}

export interface SeatedGugaPoseSpec {
  leanYaw: number;
  headPitch: number;
  headYaw: number;
  armForward: number;
}

const AXIS_X = new T.Vector3(1, 0, 0);
const AXIS_Y = new T.Vector3(0, 1, 0);
const AXIS_Z = new T.Vector3(0, 0, 1);

const _tmpQ1 = new T.Quaternion();
const _tmpQ2 = new T.Quaternion();
const _tmpQ3 = new T.Quaternion();
const _tmpLocalQ = new T.Quaternion();

function findBone(root: T.Group, shortName: string): T.Object3D | undefined {
  return root.getObjectByName(`mixamorig${shortName}`) ?? root.getObjectByName(`mixamorig:${shortName}`);
}

/**
 * Checks whether a loaded GLTF prototype contains the rigged Mixamo-style FatGuga skeleton.
 */
export function isRiggedGugaPrototype(proto: T.Group | undefined): proto is T.Group {
  if (!proto) return false;
  return Boolean(findBone(proto, 'Hips') && findBone(proto, 'LeftUpLeg'));
}

function captureBoneBinding(root: T.Group, rootWorldInv: T.Quaternion, shortName: string): BoneBinding | undefined {
  const bone = findBone(root, shortName);
  if (!bone) return undefined;
  const parentWorldQuat = new T.Quaternion();
  if (bone.parent) {
    bone.parent.getWorldQuaternion(parentWorldQuat);
    parentWorldQuat.premultiply(rootWorldInv);
  }
  return {
    bone,
    restPos: bone.position.clone(),
    restQuat: bone.quaternion.clone(),
    parentWorldQuat,
    parentWorldQuatInv: parentWorldQuat.clone().invert(),
  };
}

/**
 * Applies a character-root-space rotation delta (+X left, +Y up, +Z forward)
 * onto a bone regardless of its arbitrary Mixamo/Tripo bind-pose orientation.
 */
function applyCharacterSpaceDelta(binding: BoneBinding | undefined, charDelta: T.Quaternion): void {
  if (!binding) return;
  _tmpLocalQ.copy(binding.parentWorldQuatInv).multiply(charDelta).multiply(binding.parentWorldQuat);
  binding.bone.quaternion.copy(_tmpLocalQ).multiply(binding.restQuat);
}

function composeEulerXYZ(rx: number, ry: number, rz: number, target: T.Quaternion): T.Quaternion {
  target.setFromAxisAngle(AXIS_Y, ry);
  if (rx !== 0) {
    _tmpQ2.setFromAxisAngle(AXIS_X, rx);
    target.multiply(_tmpQ2);
  }
  if (rz !== 0) {
    _tmpQ3.setFromAxisAngle(AXIS_Z, rz);
    target.multiply(_tmpQ3);
  }
  return target;
}

/**
 * Attaches lightweight matte procedural accessories onto FatGuga's head or spine2 bones
 * (converted into bone-local space) so campus/classroom FatGugas stay visually distinct.
 */
function attachGugaAccessory(
  root: T.Group,
  headBone: T.Object3D | undefined,
  spine2Bone: T.Object3D | undefined,
  kind: GugaAccessoryKind,
  seed: number,
): T.Object3D[] {
  const headAttachments: T.Object3D[] = [];
  if (kind === 'none') return headAttachments;

  const mountInRootSpace = (bone: T.Object3D, child: T.Object3D, rootPos: T.Vector3) => {
    root.updateMatrixWorld(true);
    const localPos = bone.worldToLocal(rootPos.clone().multiplyScalar(root.scale.y));
    const boneWorldQ = new T.Quaternion();
    bone.getWorldQuaternion(boneWorldQ);
    const rootWorldQ = new T.Quaternion();
    root.getWorldQuaternion(rootWorldQ);
    child.position.copy(localPos);
    child.quaternion.copy(boneWorldQ.invert().multiply(rootWorldQ));
    bone.add(child);
  };

  const accentPalette = [0x2f5a8c, 0x7c3e45, 0x3b6653, 0x454c58, 0x8a6539];
  const accentHex = accentPalette[Math.abs(Math.floor(seed * 7.3)) % accentPalette.length];

  if (kind === 'glasses' && headBone) {
    const g = new T.Group();
    const frameMat = new T.MeshStandardMaterial({ color: 0x262930, roughness: 0.72, metalness: 0.25 });
    const lensMat = new T.MeshStandardMaterial({ color: 0xdbe8f4, roughness: 0.35, metalness: 0.1, transparent: true, opacity: 0.42 });
    const rimGeo = new T.TorusGeometry(0.052, 0.0075, 6, 14);
    const lensGeo = new T.CircleGeometry(0.048, 12);
    for (const s of [-1, 1]) {
      const rim = new T.Mesh(rimGeo, frameMat);
      rim.position.set(s * 0.072, 0, 0);
      const lens = new T.Mesh(lensGeo, lensMat);
      lens.position.set(s * 0.072, 0, 0);
      g.add(rim, lens);
    }
    const bridge = new T.Mesh(new T.BoxGeometry(0.042, 0.009, 0.009), frameMat);
    g.add(bridge);
    mountInRootSpace(headBone, g, new T.Vector3(0, 0.72, 0.255));
    headAttachments.push(g);
  } else if (kind === 'cap' && headBone) {
    const g = new T.Group();
    const capMat = new T.MeshStandardMaterial({ color: accentHex, roughness: 0.88, metalness: 0.0 });
    const crown = new T.Mesh(new T.SphereGeometry(0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), capMat);
    crown.scale.set(1.02, 0.72, 1.05);
    const visor = new T.Mesh(new T.CylinderGeometry(0.14, 0.145, 0.016, 12, 1, false, -0.7, 1.4), capMat);
    visor.position.set(0, 0.008, 0.11);
    visor.rotation.x = 0.12;
    g.add(crown, visor);
    g.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    mountInRootSpace(headBone, g, new T.Vector3(0, 0.915, 0.015));
    headAttachments.push(g);
  } else if (kind === 'scarf' && spine2Bone) {
    const g = new T.Group();
    const scarfMat = new T.MeshStandardMaterial({ color: accentHex, roughness: 0.92, metalness: 0.0 });
    const ring = new T.Mesh(new T.TorusGeometry(0.205, 0.036, 8, 18), scarfMat);
    ring.rotation.x = Math.PI * 0.5;
    ring.scale.set(1.06, 1.02, 0.85);
    const tail = new T.Mesh(new T.BoxGeometry(0.068, 0.16, 0.028), scarfMat);
    tail.position.set(0.07, -0.075, 0.215);
    tail.rotation.set(-0.18, 0, -0.15);
    g.add(ring, tail);
    g.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    mountInRootSpace(spine2Bone, g, new T.Vector3(0, 0.445, 0.01));
  } else if (kind === 'backpack' && spine2Bone) {
    const g = new T.Group();
    const packMat = new T.MeshStandardMaterial({ color: accentHex, roughness: 0.86, metalness: 0.02 });
    const pocketMat = new T.MeshStandardMaterial({ color: 0x22262e, roughness: 0.84, metalness: 0.05 });
    const body = new T.Mesh(new T.BoxGeometry(0.23, 0.24, 0.12), packMat);
    const pocket = new T.Mesh(new T.BoxGeometry(0.17, 0.11, 0.035), pocketMat);
    pocket.position.set(0, -0.04, -0.068);
    g.add(body, pocket);
    g.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    mountInRootSpace(spine2Bone, g, new T.Vector3(0, 0.305, -0.22));
  } else if (kind === 'satchel' && spine2Bone) {
    const g = new T.Group();
    const bagMat = new T.MeshStandardMaterial({ color: 0x5c4230, roughness: 0.82, metalness: 0.04 });
    const bag = new T.Mesh(new T.BoxGeometry(0.065, 0.16, 0.21), bagMat);
    bag.position.set(0.27, -0.08, 0.0);
    bag.rotation.z = -0.14;
    g.add(bag);
    g.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    mountInRootSpace(spine2Bone, g, new T.Vector3(0, 0.32, 0));
  }

  return headAttachments;
}

function buildHeadlessIndex(skinned: T.SkinnedMesh): T.BufferAttribute | null {
  const geo = skinned.geometry;
  const idx = geo.index;
  const posAttr = geo.attributes.position;
  const jointsAttr = geo.attributes.skinIndex;
  const weightsAttr = geo.attributes.skinWeight;
  if (!idx || !posAttr || !jointsAttr || !weightsAttr) return null;

  const headJointIndices = new Set<number>();
  skinned.skeleton.bones.forEach((b, ji) => {
    if (/head|neck/i.test(b.name)) {
      headJointIndices.add(ji);
    }
  });
  if (headJointIndices.size === 0) return null;

  const isHeadVert = (vi: number): boolean => {
    let headW = 0;
    for (let k = 0; k < 4; k++) {
      const ji = Math.round(
        k === 0 ? jointsAttr.getX(vi) : k === 1 ? jointsAttr.getY(vi) : k === 2 ? jointsAttr.getZ(vi) : jointsAttr.getW(vi),
      );
      if (headJointIndices.has(ji)) {
        const w =
          k === 0 ? weightsAttr.getX(vi) : k === 1 ? weightsAttr.getY(vi) : k === 2 ? weightsAttr.getZ(vi) : weightsAttr.getW(vi);
        headW += w;
      }
    }
    return headW > 0.2;
  };

  const kept: number[] = [];
  for (let i = 0; i < idx.count; i += 3) {
    const a = idx.getX(i);
    const b = idx.getX(i + 1);
    const c = idx.getX(i + 2);
    if (isHeadVert(a) || isHeadVert(b) || isHeadVert(c)) continue;
    kept.push(a, b, c);
  }
  const arr = geo.attributes.position.count > 65535 ? new Uint32Array(kept) : new Uint16Array(kept);
  return new T.BufferAttribute(arr, 1);
}

/**
 * Shows or hides FatGuga's head + neck region cleanly (used for 1P body awareness without skull clipping).
 */
export function setRiggedGugaHeadVisible(vis: GugaRiggedVisual, visible: boolean): void {
  if (vis.headVisible === visible) return;
  vis.headVisible = visible;
  const s = visible ? 1 : 0.0001;
  vis.neck?.bone.scale.setScalar(s);
  vis.head?.bone.scale.setScalar(s);
  if (vis.bodyMesh && vis.fullIndex && vis.headlessIndex) {
    vis.bodyMesh.geometry.setIndex(visible ? vis.fullIndex : vis.headlessIndex);
  }
  if (vis.collarCap) {
    vis.collarCap.visible = !visible;
  }
  for (const acc of vis.headAccessories) {
    acc.visible = visible;
  }
}

/**
 * Clones the 37-bone SkinnedMesh FatGuga prototype via SkeletonUtils.clone()
 * so each campus/player instance owns an independent skeleton and bone hierarchy.
 */
export function createRiggedGugaVisual(
  proto: T.Group,
  heightScale = FATGUGA_BASE_HEIGHT_M,
  seed = 0,
  options?: GugaVisualOptions,
): GugaRiggedVisual {
  const root = SkeletonUtils.clone(proto) as T.Group;
  root.scale.setScalar(heightScale);

  const preset = options?.appearancePreset ? GUGA_PRESETS[options.appearancePreset] : undefined;
  const materials: T.MeshStandardMaterial[] = [];
  const needMatClone = !preset && (options?.tintHex !== undefined || options?.hideHead !== undefined);
  let bodyMesh: T.SkinnedMesh | undefined;
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    if (!bodyMesh && obj instanceof T.SkinnedMesh) {
      bodyMesh = obj;
    }
    obj.castShadow = true;
    obj.receiveShadow = true;
    const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const clonedMats = rawMats.map((mat) => {
      if (!(mat instanceof T.MeshStandardMaterial)) return mat;
      const target = needMatClone ? mat.clone() : mat;
      target.transparent = false;
      target.depthWrite = true;
      target.roughness = Math.max(target.roughness, 0.92);
      target.envMapIntensity = 0.85;
      if (!preset && options?.tintHex !== undefined) {
        target.color.setHex(options.tintHex);
      }
      materials.push(target);
      return target;
    });
    if (needMatClone) {
      obj.material = Array.isArray(obj.material) ? clonedMats : clonedMats[0];
    }
  });

  if (preset && preset.suitHex !== null) {
    const maskImg = options?.maskImage ?? getCachedGugaSuitMask();
    const texCache = options?.textureCache ?? getSharedGugaTextureCache();
    const tintedMats = applyGugaSuitTint(
      root,
      preset.suitHex,
      maskImg,
      texCache,
      options?.materialPool,
      options?.pendingBindings,
    );
    materials.push(...tintedMats);
  }

  let fullIndex: T.BufferAttribute | null = null;
  let headlessIndex: T.BufferAttribute | null = null;
  if (bodyMesh && options?.hideHead !== undefined) {
    bodyMesh.geometry = bodyMesh.geometry.clone();
    fullIndex = bodyMesh.geometry.index;
    headlessIndex = buildHeadlessIndex(bodyMesh);
  }

  root.updateMatrixWorld(true);
  const rootWorldInv = root.getWorldQuaternion(new T.Quaternion()).invert();

  const neck = captureBoneBinding(root, rootWorldInv, 'Neck');
  const head = captureBoneBinding(root, rootWorldInv, 'Head');
  const spine2 = captureBoneBinding(root, rootWorldInv, 'Spine2');
  const requestedScultaIds: GugaAccessoryId[] = options?.overrideAccessories
    ? Array.from(new Set(options.extraAccessories ?? []))
    : preset
      ? Array.from(new Set([...preset.accessories, ...(options?.extraAccessories ?? [])]))
      : [...(options?.extraAccessories ?? [])];
  const headAccessories: T.Object3D[] = [];
  if (preset || requestedScultaIds.length > 0) {
    if (options?.scultaAccessories && requestedScultaIds.length > 0) {
      const mounted = applyGugaAccessories(root, requestedScultaIds, options.scultaAccessories);
      headAccessories.push(...mounted.headAccessories);
    }
  } else {
    headAccessories.push(
      ...attachGugaAccessory(root, head?.bone, spine2?.bone, options?.accessory ?? 'none', seed),
    );
  }

  let collarCap: T.Object3D | undefined;
  if (spine2 && options?.hideHead !== undefined) {
    const capMat = new T.MeshBasicMaterial({ color: 0x0b0c11 });
    const capMesh = new T.Mesh(new T.CylinderGeometry(0.11, 0.12, 0.02, 16), capMat);
    const localPos = spine2.bone.worldToLocal(new T.Vector3(0, 0.36 * heightScale, 0));
    const boneWorldQ = new T.Quaternion();
    spine2.bone.getWorldQuaternion(boneWorldQ);
    const rootWorldQ = new T.Quaternion();
    root.getWorldQuaternion(rootWorldQ);
    capMesh.position.copy(localPos);
    capMesh.quaternion.copy(boneWorldQ.invert().multiply(rootWorldQ));
    capMesh.visible = false;
    spine2.bone.add(capMesh);
    collarCap = capMesh;
    if (capMat instanceof T.MeshStandardMaterial) {
      materials.push(capMat);
    }
  }

  const vis: GugaRiggedVisual = {
    root,
    heightScale,
    seed,
    headVisible: true,
    headAccessories,
    presetId: preset?.id,
    accessoriesApplied: requestedScultaIds,
    collarCap,
    bodyMesh,
    fullIndex,
    headlessIndex,
    materials,
    hips: captureBoneBinding(root, rootWorldInv, 'Hips'),
    spine: captureBoneBinding(root, rootWorldInv, 'Spine'),
    spine1: captureBoneBinding(root, rootWorldInv, 'Spine1'),
    spine2,
    neck,
    head,
    leftShoulder: captureBoneBinding(root, rootWorldInv, 'LeftShoulder'),
    leftArm: captureBoneBinding(root, rootWorldInv, 'LeftArm'),
    leftForeArm: captureBoneBinding(root, rootWorldInv, 'LeftForeArm'),
    leftHand: captureBoneBinding(root, rootWorldInv, 'LeftHand'),
    rightShoulder: captureBoneBinding(root, rootWorldInv, 'RightShoulder'),
    rightArm: captureBoneBinding(root, rootWorldInv, 'RightArm'),
    rightForeArm: captureBoneBinding(root, rootWorldInv, 'RightForeArm'),
    rightHand: captureBoneBinding(root, rootWorldInv, 'RightHand'),
    leftUpLeg: captureBoneBinding(root, rootWorldInv, 'LeftUpLeg'),
    leftLeg: captureBoneBinding(root, rootWorldInv, 'LeftLeg'),
    leftFoot: captureBoneBinding(root, rootWorldInv, 'LeftFoot'),
    rightUpLeg: captureBoneBinding(root, rootWorldInv, 'RightUpLeg'),
    rightLeg: captureBoneBinding(root, rootWorldInv, 'RightLeg'),
    rightFoot: captureBoneBinding(root, rootWorldInv, 'RightFoot'),
  };

  if (options?.hideHead) {
    setRiggedGugaHeadVisible(vis, false);
  }
  return vis;
}

/**
 * Drives the 37-bone FatGuga rig with smooth blended Walk and Idle animations.
 */
export function updateRiggedGugaPose(vis: GugaRiggedVisual, params: GugaPoseParams): void {
  const moveAmp = params.standing ? 0 : T.MathUtils.clamp(params.motionWeight, 0, 1);
  const idleAmp = 1 - moveAmp;
  const phase = params.stridePhase;
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const t = params.elapsed;
  const seed = vis.seed;

  if (vis.hips) {
    const walkBounce = Math.abs(s) * 0.017 * moveAmp;
    const idleBreath = (Math.sin(t * 2.1 + seed) * 0.5 + 0.5) * 0.005 * idleAmp;
    vis.hips.bone.position.y = vis.hips.restPos.y + walkBounce + idleBreath;
    applyCharacterSpaceDelta(
      vis.hips,
      composeEulerXYZ(0.045 * moveAmp, s * 0.065 * moveAmp, s * 0.06 * moveAmp, _tmpQ1),
    );
  }

  const breath = Math.sin(t * 2.1 + seed);
  applyCharacterSpaceDelta(
    vis.spine,
    composeEulerXYZ(breath * 0.02 * (0.6 + 0.4 * idleAmp), -s * 0.025 * moveAmp, -s * 0.025 * moveAmp, _tmpQ1),
  );
  applyCharacterSpaceDelta(
    vis.spine1,
    composeEulerXYZ(breath * 0.018 * idleAmp, -s * 0.025 * moveAmp, 0, _tmpQ1),
  );
  applyCharacterSpaceDelta(
    vis.spine2,
    composeEulerXYZ(breath * 0.022 * idleAmp, -s * 0.035 * moveAmp, 0, _tmpQ1),
  );

  const legAmp = params.speed > 1.8 ? 0.5 : 0.4;
  applyCharacterSpaceDelta(vis.leftUpLeg, composeEulerXYZ(-s * legAmp * moveAmp, 0, 0.02 * moveAmp, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightUpLeg, composeEulerXYZ(s * legAmp * moveAmp, 0, -0.02 * moveAmp, _tmpQ1));

  const leftKneeBend = (Math.max(0, c) * 0.34 + 0.06) * moveAmp;
  const rightKneeBend = (Math.max(0, -c) * 0.34 + 0.06) * moveAmp;
  applyCharacterSpaceDelta(vis.leftLeg, composeEulerXYZ(leftKneeBend, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightLeg, composeEulerXYZ(rightKneeBend, 0, 0, _tmpQ1));

  const leftAnkle = (s * 0.14 - Math.max(0, c) * 0.16) * moveAmp;
  const rightAnkle = (-s * 0.14 - Math.max(0, -c) * 0.16) * moveAmp;
  applyCharacterSpaceDelta(vis.leftFoot, composeEulerXYZ(leftAnkle, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightFoot, composeEulerXYZ(rightAnkle, 0, 0, _tmpQ1));

  const armAmp = params.speed > 1.8 ? 0.44 : 0.36;
  const idleArmSway = Math.sin(t * 1.85 + seed) * 0.035 * idleAmp;
  const leftArmPitch = s * armAmp * moveAmp + idleArmSway;
  const rightArmPitch = -s * armAmp * moveAmp - idleArmSway;
  const armRelaxDrop = -0.05 * idleAmp + 0.04 * moveAmp;

  applyCharacterSpaceDelta(vis.leftArm, composeEulerXYZ(leftArmPitch, 0, armRelaxDrop, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightArm, composeEulerXYZ(rightArmPitch, 0, -armRelaxDrop, _tmpQ1));

  const foreArmBend = -0.22 - 0.12 * moveAmp;
  applyCharacterSpaceDelta(
    vis.leftForeArm,
    composeEulerXYZ(foreArmBend + Math.max(0, -s) * 0.1 * moveAmp, 0, 0, _tmpQ1),
  );
  applyCharacterSpaceDelta(
    vis.rightForeArm,
    composeEulerXYZ(foreArmBend + Math.max(0, s) * 0.1 * moveAmp, 0, 0, _tmpQ1),
  );

  const idleLookYaw = Math.sin(t * 0.78 + seed * 1.7) * 0.17 * idleAmp;
  const walkLookYaw = Math.sin(t * 0.55 + seed) * 0.04 * moveAmp;
  const headNod = Math.sin(t * 1.35 + seed) * 0.04 * idleAmp + Math.cos(phase * 2) * 0.025 * moveAmp;
  const headTilt = Math.sin(t * 0.62 + seed * 2.3) * 0.045 * idleAmp - s * 0.025 * moveAmp;

  applyCharacterSpaceDelta(vis.neck, composeEulerXYZ(headNod * 0.35, params.gazeYawOffset * 0.35, 0, _tmpQ1));
  applyCharacterSpaceDelta(
    vis.head,
    composeEulerXYZ(headNod * 0.65, idleLookYaw + walkLookYaw + params.gazeYawOffset * 0.65, headTilt, _tmpQ1),
  );
}

/**
 * Applies a calm seated classroom posture (legs forward, knees bent, arms resting near desk).
 */
export function applySeatedGugaPose(vis: GugaRiggedVisual, spec: SeatedGugaPoseSpec): void {
  if (vis.hips) {
    vis.hips.bone.position.copy(vis.hips.restPos);
    applyCharacterSpaceDelta(vis.hips, composeEulerXYZ(-0.08, spec.leanYaw * 0.35, 0, _tmpQ1));
  }
  applyCharacterSpaceDelta(vis.spine, composeEulerXYZ(0.08, spec.leanYaw * 0.3, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.spine1, composeEulerXYZ(0.06, spec.leanYaw * 0.2, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.spine2, composeEulerXYZ(0.05, spec.leanYaw * 0.15, 0, _tmpQ1));

  applyCharacterSpaceDelta(vis.leftUpLeg, composeEulerXYZ(-1.08, 0.06, 0.08, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightUpLeg, composeEulerXYZ(-1.08, -0.06, -0.08, _tmpQ1));
  applyCharacterSpaceDelta(vis.leftLeg, composeEulerXYZ(1.02, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightLeg, composeEulerXYZ(1.02, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.leftFoot, composeEulerXYZ(0.08, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightFoot, composeEulerXYZ(0.08, 0, 0, _tmpQ1));

  applyCharacterSpaceDelta(vis.leftArm, composeEulerXYZ(-0.48 - spec.armForward * 0.25, 0.08, 0.12, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightArm, composeEulerXYZ(-0.48 - spec.armForward * 0.25, -0.08, -0.12, _tmpQ1));
  applyCharacterSpaceDelta(vis.leftForeArm, composeEulerXYZ(-0.55 - spec.armForward * 0.2, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightForeArm, composeEulerXYZ(-0.55 - spec.armForward * 0.2, 0, 0, _tmpQ1));

  applyCharacterSpaceDelta(vis.neck, composeEulerXYZ(spec.headPitch * 0.35, spec.headYaw * 0.35, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.head, composeEulerXYZ(spec.headPitch * 0.65, spec.headYaw * 0.65, 0, _tmpQ1));
}

/**
 * Drives the 602 podium FatGuga lecturer with natural breathing, gaze scan and lecturing gestures.
 */
export function updateRiggedGugaLecturingPose(vis: GugaRiggedVisual, elapsed: number): void {
  const t = elapsed;
  const breath = Math.sin(t * 1.45);
  if (vis.hips) {
    vis.hips.bone.position.y = vis.hips.restPos.y + breath * 0.0035;
    applyCharacterSpaceDelta(vis.hips, composeEulerXYZ(0, Math.sin(t * 0.32) * 0.06, 0, _tmpQ1));
  }
  applyCharacterSpaceDelta(vis.spine, composeEulerXYZ(breath * 0.015, Math.sin(t * 0.34) * 0.05, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.spine1, composeEulerXYZ(breath * 0.012, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.spine2, composeEulerXYZ(0.02, Math.sin(t * 0.4) * 0.04, 0, _tmpQ1));

  applyCharacterSpaceDelta(vis.leftUpLeg, composeEulerXYZ(0, 0, 0.02, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightUpLeg, composeEulerXYZ(0, 0, -0.02, _tmpQ1));
  applyCharacterSpaceDelta(vis.leftLeg, composeEulerXYZ(0, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightLeg, composeEulerXYZ(0, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.leftFoot, composeEulerXYZ(0, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightFoot, composeEulerXYZ(0, 0, 0, _tmpQ1));

  const gesture = Math.sin(t * 1.15);
  applyCharacterSpaceDelta(vis.leftArm, composeEulerXYZ(-0.22 + Math.cos(t * 0.85) * 0.06, 0, 0.08, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightArm, composeEulerXYZ(-0.36 + gesture * 0.16, 0, -0.1, _tmpQ1));
  applyCharacterSpaceDelta(vis.leftForeArm, composeEulerXYZ(-0.32, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightForeArm, composeEulerXYZ(-0.54 + gesture * 0.14, 0, 0, _tmpQ1));

  const lookYaw = Math.sin(t * 0.52 + 0.6) * 0.24;
  const lookPitch = 0.04 + Math.sin(t * 0.78) * 0.04;
  applyCharacterSpaceDelta(vis.neck, composeEulerXYZ(lookPitch * 0.35, lookYaw * 0.35, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.head, composeEulerXYZ(lookPitch * 0.65, lookYaw * 0.65, 0, _tmpQ1));
}

/**
 * Drives the player's own FatGuga rig across stand/walk/run/jump/fly/sit/drive states
 * and handles 1P head hiding & slightly forward-angled arms so looking down shows hands & feet clearly.
 */
export function updateRiggedGugaPlayerPose(vis: GugaRiggedVisual, params: GugaPlayerPoseParams): void {
  setRiggedGugaHeadVisible(vis, !params.firstPerson);

  if (params.posture === 'sit' || params.posture === 'drive') {
    const isDrive = params.posture === 'drive';
    applySeatedGugaPose(vis, {
      leanYaw: 0,
      headPitch: params.firstPerson ? 0 : T.MathUtils.clamp(-params.lookPitch * 0.45, -0.35, 0.35),
      headYaw: 0,
      armForward: isDrive ? 1.1 : 0.25,
    });
    return;
  }

  if (params.posture === 'fly') {
    const t = params.elapsed;
    const hover = Math.sin(t * 3.1) * 0.012;
    const moveTilt = T.MathUtils.clamp(params.speed / 12, 0, 1) * 0.24;
    if (vis.hips) {
      vis.hips.bone.position.y = vis.hips.restPos.y + hover;
      applyCharacterSpaceDelta(vis.hips, composeEulerXYZ(moveTilt, 0, Math.sin(t * 2.1) * 0.03, _tmpQ1));
    }
    applyCharacterSpaceDelta(vis.spine, composeEulerXYZ(moveTilt * 0.25, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.spine1, composeEulerXYZ(0.04, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.spine2, composeEulerXYZ(0.05, 0, 0, _tmpQ1));

    applyCharacterSpaceDelta(vis.leftUpLeg, composeEulerXYZ(0.26 + Math.sin(t * 2.4) * 0.06, 0, 0.04, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightUpLeg, composeEulerXYZ(0.22 - Math.sin(t * 2.4) * 0.06, 0, -0.04, _tmpQ1));
    applyCharacterSpaceDelta(vis.leftLeg, composeEulerXYZ(0.22, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightLeg, composeEulerXYZ(0.26, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.leftFoot, composeEulerXYZ(0.18, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightFoot, composeEulerXYZ(0.18, 0, 0, _tmpQ1));

    const wingFlap = Math.sin(t * 3.4) * 0.08;
    const armFwd = params.firstPerson ? -0.45 : -0.15;
    applyCharacterSpaceDelta(vis.leftArm, composeEulerXYZ(armFwd, 0, 0.42 + wingFlap, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightArm, composeEulerXYZ(armFwd, 0, -0.42 - wingFlap, _tmpQ1));
    applyCharacterSpaceDelta(vis.leftForeArm, composeEulerXYZ(-0.36, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightForeArm, composeEulerXYZ(-0.36, 0, 0, _tmpQ1));

    const hp = params.firstPerson ? 0 : T.MathUtils.clamp(-params.lookPitch * 0.35, -0.35, 0.35);
    applyCharacterSpaceDelta(vis.neck, composeEulerXYZ(hp * 0.35, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.head, composeEulerXYZ(hp * 0.65, 0, 0, _tmpQ1));
    return;
  }

  if (params.posture === 'jump') {
    if (vis.hips) {
      vis.hips.bone.position.y = vis.hips.restPos.y;
      applyCharacterSpaceDelta(vis.hips, composeEulerXYZ(0.06, 0, 0, _tmpQ1));
    }
    applyCharacterSpaceDelta(vis.spine, composeEulerXYZ(0.04, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.spine1, composeEulerXYZ(0.02, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.spine2, composeEulerXYZ(0.02, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.leftUpLeg, composeEulerXYZ(-0.32, 0, 0.03, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightUpLeg, composeEulerXYZ(0.18, 0, -0.03, _tmpQ1));
    applyCharacterSpaceDelta(vis.leftLeg, composeEulerXYZ(0.42, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightLeg, composeEulerXYZ(0.18, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.leftFoot, composeEulerXYZ(-0.08, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightFoot, composeEulerXYZ(0.12, 0, 0, _tmpQ1));
    const armFwd = params.firstPerson ? -0.48 : -0.25;
    applyCharacterSpaceDelta(vis.leftArm, composeEulerXYZ(armFwd, 0, 0.25, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightArm, composeEulerXYZ(armFwd, 0, -0.25, _tmpQ1));
    applyCharacterSpaceDelta(vis.leftForeArm, composeEulerXYZ(-0.45, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightForeArm, composeEulerXYZ(-0.45, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.neck, composeEulerXYZ(0, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.head, composeEulerXYZ(0, 0, 0, _tmpQ1));
    return;
  }

  // Stand / Walk / Run
  const standing = params.posture === 'stand';
  updateRiggedGugaPose(vis, {
    elapsed: params.elapsed,
    stridePhase: params.stridePhase,
    speed: params.speed,
    motionWeight: params.motionWeight,
    standing,
    gazeYawOffset: 0,
  });

  // In 1P, bias arms slightly forward so hands remain nicely visible when looking downward
  if (params.firstPerson) {
    const moveAmp = standing ? 0 : T.MathUtils.clamp(params.motionWeight, 0, 1);
    const s = Math.sin(params.stridePhase);
    const armAmp = params.speed > 3.5 ? 0.52 : 0.42;
    const sway = Math.sin(params.elapsed * 1.85) * 0.03 * (1 - moveAmp);
    applyCharacterSpaceDelta(vis.leftArm, composeEulerXYZ(-0.34 + s * armAmp * moveAmp + sway, 0, 0.08, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightArm, composeEulerXYZ(-0.34 - s * armAmp * moveAmp - sway, 0, -0.08, _tmpQ1));
    applyCharacterSpaceDelta(vis.leftForeArm, composeEulerXYZ(-0.48 - 0.14 * moveAmp, 0, 0, _tmpQ1));
    applyCharacterSpaceDelta(vis.rightForeArm, composeEulerXYZ(-0.48 - 0.14 * moveAmp, 0, 0, _tmpQ1));
    // Re-lock head scale after pose update
    vis.neck?.bone.scale.setScalar(0.0001);
    vis.head?.bone.scale.setScalar(0.0001);
  }
}

export interface BakedSeatedGuga {
  geometry: T.BufferGeometry;
  material: T.MeshStandardMaterial;
}

/**
 * Bakes a posed 37-bone FatGuga SkinnedMesh into a static unit-height BufferGeometry + shared Material
 * so 54 seated 602 FatGugas render in just a few GPU InstancedMesh draw calls.
 */
export function bakeSeatedGugaVariant(proto: T.Group, spec: SeatedGugaPoseSpec): BakedSeatedGuga | null {
  const vis = createRiggedGugaVisual(proto, 1.0, 0);
  applySeatedGugaPose(vis, spec);
  vis.root.updateMatrixWorld(true);

  let skinned: T.SkinnedMesh | undefined;
  vis.root.traverse((obj) => {
    if (!skinned && obj instanceof T.SkinnedMesh) {
      skinned = obj;
    }
  });
  if (!skinned) return null;

  skinned.skeleton.update();
  const srcGeo = skinned.geometry;
  const posAttr = srcGeo.attributes.position;
  const uvAttr = srcGeo.attributes.uv;
  const count = posAttr.count;

  const positions = new Float32Array(count * 3);
  const uvs = uvAttr ? new Float32Array(count * 2) : null;
  const v = new T.Vector3();

  for (let i = 0; i < count; i++) {
    skinned.getVertexPosition(i, v);
    v.applyMatrix4(skinned.matrixWorld);
    const o3 = i * 3;
    positions[o3] = v.x;
    positions[o3 + 1] = v.y;
    positions[o3 + 2] = v.z;
    if (uvs && uvAttr) {
      const o2 = i * 2;
      uvs[o2] = uvAttr.getX(i);
      uvs[o2 + 1] = uvAttr.getY(i);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  if (uvs) geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  if (srcGeo.index) geo.setIndex(srcGeo.index.clone());
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const srcMat = (Array.isArray(skinned.material) ? skinned.material[0] : skinned.material) as T.MeshStandardMaterial;
  const mat = srcMat.clone();
  mat.color.setHex(0xffffff);
  mat.roughness = Math.max(mat.roughness, 0.92);
  mat.envMapIntensity = 0.85;
  mat.transparent = false;
  mat.depthWrite = true;

  return { geometry: geo, material: mat };
}
