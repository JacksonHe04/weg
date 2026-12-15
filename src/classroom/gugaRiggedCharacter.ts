import * as T from 'three';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

export const FATGUGA_PROTOTYPE_ID = 'fatguga';
export const FATGUGA_BASE_HEIGHT_M = 1.16;
export const FATGUGA_COLLIDER_RADIUS_M = 0.38;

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
  hips?: BoneBinding;
  spine?: BoneBinding;
  spine1?: BoneBinding;
  spine2?: BoneBinding;
  neck?: BoneBinding;
  head?: BoneBinding;
  leftShoulder?: BoneBinding;
  leftArm?: BoneBinding;
  leftForeArm?: BoneBinding;
  rightShoulder?: BoneBinding;
  rightArm?: BoneBinding;
  rightForeArm?: BoneBinding;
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
 * Clones the 37-bone SkinnedMesh FatGuga prototype via SkeletonUtils.clone()
 * so each campus instance owns an independent skeleton and bone hierarchy.
 */
export function createRiggedGugaVisual(
  proto: T.Group,
  heightScale = FATGUGA_BASE_HEIGHT_M,
  seed = 0,
): GugaRiggedVisual {
  const root = SkeletonUtils.clone(proto) as T.Group;
  root.scale.setScalar(heightScale);

  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof T.MeshStandardMaterial)) continue;
      mat.transparent = false;
      mat.depthWrite = true;
      mat.roughness = Math.max(mat.roughness, 0.92);
      mat.envMapIntensity = 0.85;
    }
  });

  root.updateMatrixWorld(true);
  const rootWorldInv = root.getWorldQuaternion(new T.Quaternion()).invert();

  return {
    root,
    heightScale,
    seed,
    hips: captureBoneBinding(root, rootWorldInv, 'Hips'),
    spine: captureBoneBinding(root, rootWorldInv, 'Spine'),
    spine1: captureBoneBinding(root, rootWorldInv, 'Spine1'),
    spine2: captureBoneBinding(root, rootWorldInv, 'Spine2'),
    neck: captureBoneBinding(root, rootWorldInv, 'Neck'),
    head: captureBoneBinding(root, rootWorldInv, 'Head'),
    leftShoulder: captureBoneBinding(root, rootWorldInv, 'LeftShoulder'),
    leftArm: captureBoneBinding(root, rootWorldInv, 'LeftArm'),
    leftForeArm: captureBoneBinding(root, rootWorldInv, 'LeftForeArm'),
    rightShoulder: captureBoneBinding(root, rootWorldInv, 'RightShoulder'),
    rightArm: captureBoneBinding(root, rootWorldInv, 'RightArm'),
    rightForeArm: captureBoneBinding(root, rootWorldInv, 'RightForeArm'),
    leftUpLeg: captureBoneBinding(root, rootWorldInv, 'LeftUpLeg'),
    leftLeg: captureBoneBinding(root, rootWorldInv, 'LeftLeg'),
    leftFoot: captureBoneBinding(root, rootWorldInv, 'LeftFoot'),
    rightUpLeg: captureBoneBinding(root, rootWorldInv, 'RightUpLeg'),
    rightLeg: captureBoneBinding(root, rootWorldInv, 'RightLeg'),
    rightFoot: captureBoneBinding(root, rootWorldInv, 'RightFoot'),
  };
}

/**
 * Drives the 37-bone FatGuga rig with smooth blended Walk and Idle animations:
 * - Walk: short-legged penguin waddle (hips bounce & rock, alternating thigh/knee/ankle cycle,
 *   counter-swinging arms angled slightly outward to stay clear of the chubby belly).
 * - Idle: gentle breathing chest/hips swell, subtle arm sway, and curious head look-around.
 */
export function updateRiggedGugaPose(vis: GugaRiggedVisual, params: GugaPoseParams): void {
  const moveAmp = params.standing ? 0 : T.MathUtils.clamp(params.motionWeight, 0, 1);
  const idleAmp = 1 - moveAmp;
  const phase = params.stridePhase;
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  const t = params.elapsed;
  const seed = vis.seed;

  // Hips: vertical bounce stays >= 0 so feet never sink below ground y=0
  if (vis.hips) {
    const walkBounce = Math.abs(s) * 0.017 * moveAmp;
    const idleBreath = (Math.sin(t * 2.1 + seed) * 0.5 + 0.5) * 0.005 * idleAmp;
    vis.hips.bone.position.y = vis.hips.restPos.y + walkBounce + idleBreath;
    applyCharacterSpaceDelta(
      vis.hips,
      composeEulerXYZ(
        0.045 * moveAmp,
        s * 0.065 * moveAmp,
        s * 0.06 * moveAmp,
        _tmpQ1,
      ),
    );
  }

  // Spine chain: soft breathing & gentle counter-twist against hip waddle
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

  // Legs: -X rotates downward leg forward (+Z); +X bends knee backward
  const legAmp = params.speed > 1.8 ? 0.5 : 0.4;
  const leftLegPitch = -s * legAmp * moveAmp;
  const rightLegPitch = s * legAmp * moveAmp;
  applyCharacterSpaceDelta(vis.leftUpLeg, composeEulerXYZ(leftLegPitch, 0, 0.02 * moveAmp, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightUpLeg, composeEulerXYZ(rightLegPitch, 0, -0.02 * moveAmp, _tmpQ1));

  const leftKneeBend = (Math.max(0, c) * 0.34 + 0.06) * moveAmp;
  const rightKneeBend = (Math.max(0, -c) * 0.34 + 0.06) * moveAmp;
  applyCharacterSpaceDelta(vis.leftLeg, composeEulerXYZ(leftKneeBend, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightLeg, composeEulerXYZ(rightKneeBend, 0, 0, _tmpQ1));

  const leftAnkle = (s * 0.14 - Math.max(0, c) * 0.16) * moveAmp;
  const rightAnkle = (-s * 0.14 - Math.max(0, -c) * 0.16) * moveAmp;
  applyCharacterSpaceDelta(vis.leftFoot, composeEulerXYZ(leftAnkle, 0, 0, _tmpQ1));
  applyCharacterSpaceDelta(vis.rightFoot, composeEulerXYZ(rightAnkle, 0, 0, _tmpQ1));

  // Arms: keep mild outward clearance (+Z on left, -Z on right) so hoodie sleeves never clip the belly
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

  // Neck & Head: curious look-around in idle + polite gaze toward nearby player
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
