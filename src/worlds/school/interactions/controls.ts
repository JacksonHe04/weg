import * as T from 'three';
import type { ClassroomAudio } from '../sound/audio';
import { PLAYER_SEAT, REAR_VIEW, ROOM } from '../campus/constants';
import type { DoorController } from '../buildings/doors';
import { staticObstacles, type StaticObstacle } from '../campus/parts';
import {
  getBuildingInteractionsSceneRoot,
  queryBuildingInteraction,
  triggerBuildingInteraction,
  updateBuildingInteractions,
  type BuildingInteractionHit,
} from './buildingInteractions';
import { resolveCharacterCollision } from '../characters/characterCollision';
import {
  getDefaultPlayerAvatar,
  type CameraMode,
  type PlayerAvatarBuild,
  type PlayerAvatarPosture,
} from '../characters/playerAvatar';
import {
  clampToOuterRoadBoundary,
  getPondWaterSample,
  grade,
  isInsideOuterRoadBoundary,
  onJettyDeck,
  POND_WATER_Y,
  resolveCampus3DCollision,
  sampleCampusFloorY,
  shoreLimit,
  siteLevel,
  unlocate,
  updateTrackedPlayerPose,
} from '../campus/site';
import type { VehicleCollisionChecker, VehicleInstance, VehicleSystem } from './vehicles';
import {
  BUILDING_FLOORS,
  BUILDING_STOREY_H,
  SKYWALK_LAYOUT,
  getBuildingObstacles,
  sampleBuildingFloorY,
} from '../buildings/teachingBuildings';
import { updatePondSwimEffects } from '../campus/zones/pondAndBridge';
import { computeOverviewPose, createSweepingArcTrajectory } from '../runtime/cameraRig';
import { sampleCameraArc, type CameraArcPose, type CameraArcTrajectory } from '../../../engine/camera/arc.ts';

const { clamp, damp } = T.MathUtils;

const GRAVITY = 13.8; // m/s^2 natural gravity for jump & V-toggle free-fall
const JUMP_VELOCITY = 5.45; // m/s -> ~1.07m apex, ~0.79s airtime
const FLY_VERTICAL_SPEED = 8.5; // m/s steady climb/descent speed

let globalAllowNoclip = false;

/**
 * Controls whether fly mode bypasses solid buildings, walls, floors, roofs and characters.
 * Strictly defaults to false; exposed for Wave 3D local-only debug tooling.
 */
export function setAllowNoclip(enabled: boolean): void {
  globalAllowNoclip = Boolean(enabled);
}

export function isAllowNoclip(): boolean {
  return globalAllowNoclip;
}

export interface MovementModes {
  fly: boolean;
  boost: boolean;
  seated: boolean;
  muted: boolean;
  airborne: boolean;
  cameraMode?: CameraMode;
  driving?: boolean;
  vehicleLabel?: string;
  swimming?: boolean;
  submerged?: boolean;
}

export interface CameraStateSnapshot {
  worldPos: { x: number; y: number; z: number };
  planPos: { e: number; v: number };
  yaw: number;
  pitch: number;
  fov: number;
  fly: boolean;
  boost: boolean;
  seated: boolean;
  airborne: boolean;
  grounded: boolean;
  verticalVel: number;
  cameraMode?: CameraMode;
  noclip?: boolean;
  driving?: boolean;
  swimming?: boolean;
  submerged?: boolean;
}

export interface FloorNavProvider {
  sampleFloorY: (x: number, z: number, currentFootY: number) => number | null;
  getObstacles?: (x: number, z: number, currentFootY: number) => readonly StaticObstacle[];
}

export interface ControlsAPI {
  dispose(): void;
  update: (dt: number, time: number) => void;
  standUp: () => void;
  sitDown: () => void;
  isSeated: () => boolean;
  setFlyMode: (on: boolean) => void;
  getFlyMode: () => boolean;
  setBoostMode: (on: boolean) => void;
  getBoostMode: () => boolean;
  getCameraMode: () => CameraMode;
  setCameraMode: (mode: CameraMode) => void;
  toggleCameraMode: () => CameraMode;
  onCameraModeChange: (cb: (mode: CameraMode) => void) => () => void;
  setAllowNoclip: (enabled: boolean) => void;
  isAllowNoclip: () => boolean;
  setSpeedMultiplier: (multiplier: number) => void;
  getSpeedMultiplier: () => number;
  setFovOverride: (fov: number | null) => void;
  getFovOverride: () => number | null;
  setVehicleSystem: (system: VehicleSystem | null) => void;
  setNightWeight: (nightWeight: number) => void;
  getVehicleState: () => { mounted: boolean; kind?: string; label?: string; speed?: number };
  exitVehicle: () => boolean;
  attachPlayerAvatar: (avatar: PlayerAvatarBuild | null) => void;
  setAvatarPostureOverride: (posture: PlayerAvatarPosture | null) => void;
  landToGround: () => void;
  enterOverview: () => void;
  toggleMute: () => boolean;
  getMovementModes: () => MovementModes;
  onMovementModeChange: (cb: (state: MovementModes) => void) => () => void;
  getPosition: () => T.Vector3;
  getAngles: () => { yaw: number; pitch: number };
  getCameraState: () => CameraStateSnapshot;
  setFloorNav: (provider: FloorNavProvider | null) => void;
  /** Place the shared camera for view changes, landmark teleport and QA */
  setPose: (
    x: number,
    z: number,
    yaw: number,
    pitch: number,
    seated?: boolean,
    explicitEyeY?: number,
    explicitFly?: boolean,
    explicitFov?: number | null,
  ) => void;
  setPaused: (paused: boolean) => void;
  triggerLookedTarget: () => string | null;
}

type LayeredStaticObstacle = StaticObstacle & { minY?: number; maxY?: number };

const skywalkEastRailPosts: readonly StaticObstacle[] = (() => {
  const posts: StaticObstacle[] = [];
  for (const sw of SKYWALK_LAYOUT) {
    const wZ = sw.z1 - sw.z0;
    const eastEdgeZ = sw.zMid - (wZ * 0.5 - 0.18);
    const spanX = sw.xb - sw.xa;
    for (let bj = 0; bj <= 6; bj++) {
      posts.push({
        x: sw.xa + (bj * spanX) / 6,
        z: eastEdgeZ,
        hw: 0.14,
        hd: 0.14,
        tag: 'tb-skywalk-post-1f',
      });
    }
  }
  return posts;
})();

const filteredBuildingObsBuf: StaticObstacle[] = [];

function getFilteredBuildingObstacles(
  x: number,
  z: number,
  sampleFootY: number,
  floorNav: FloorNavProvider | null,
): readonly StaticObstacle[] | undefined {
  const raw = floorNav?.getObstacles?.(x, z, sampleFootY);
  if (!raw) return undefined;
  if (sampleFootY >= 2.2) return raw;
  let strippedEastRail = false;
  filteredBuildingObsBuf.length = 0;
  for (let i = 0; i < raw.length; i++) {
    const obs = raw[i];
    if (obs.tag === 'tb-skywalk-rail') {
      const isOpenEastColonnade = SKYWALK_LAYOUT.some(
        (sw) => Math.abs(obs.z - (sw.zMid - ((sw.z1 - sw.z0) * 0.5 - 0.18))) < 0.28,
      );
      if (isOpenEastColonnade) {
        strippedEastRail = true;
        continue;
      }
    }
    filteredBuildingObsBuf.push(obs);
  }
  if (!strippedEastRail) return raw;
  for (let i = 0; i < skywalkEastRailPosts.length; i++) {
    const post = skywalkEastRailPosts[i];
    if (Math.abs(x - post.x) <= 2.5 && Math.abs(z - post.z) <= 2.5) {
      filteredBuildingObsBuf.push(post);
    }
  }
  return filteredBuildingObsBuf;
}

function resolveStaticObstacleBounds(obs: LayeredStaticObstacle): [number, number] {
  if (typeof obs.minY === 'number' && typeof obs.maxY === 'number') {
    return [obs.minY, obs.maxY];
  }
  const tag = obs.tag ?? '';
  if (tag === 'podium') return [-0.5, 0.35];
  if (tag.startsWith('desk-pair')) return [-0.5, 0.85];
  if (tag === 'granite-bench') return [-0.5, 0.65];
  if (tag === 'a1-plaza-bollard' || tag === 'flagpole-dais') return [-0.5, 1.3];
  if (tag === 'yongquan-stone') return [-0.5, 2.2];
  if (tag === 'pergola-post' || tag === 'garage-shed-post') return [-0.5, 3.2];
  if (
    tag === 'front-wall' ||
    tag === 'back-wall' ||
    tag === 'north-wall' ||
    tag === 'corridor-pier' ||
    tag === 'corridor-window-wall'
  ) {
    return [-0.5, 3.55];
  }
  if (tag === 'tree' || tag === 'willow-tree' || tag === 'pergola-lawn-tree') return [-0.5, 6.5];
  if (tag === 'lamp' || tag === 'campus-lamp' || tag === 'courtyard-lamp') return [-0.5, 5.5];
  if (tag === 'art-entrance' || tag === 'zhixiu-pavilion' || tag === 'qyzx-sculpture') return [-0.5, 5.2];
  if (tag === 'art-column') return [-0.5, 10.5];
  if (tag === 'library-north-wing') return [-0.5, 14.5];
  if (tag === 'stadium-floodlight') return [-0.5, 22.0];
  return [-0.6, 3.6];
}

/**
 * Resolves circle (px, pz, r) against a 2D line segment (ax, az)-(bx, bz) with half-thickness halfT.
 */
function pushCircleOutOfSegment(
  pos: T.Vector2,
  r: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  halfT: number,
): void {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq < 1e-6) return;
  const t = clamp(((pos.x - ax) * vx + (pos.y - az) * vz) / lenSq, 0, 1);
  const cx = ax + vx * t;
  const cz = az + vz * t;
  const dx = pos.x - cx;
  const dz = pos.y - cz;
  const minDist = r + halfT;
  const dSq = dx * dx + dz * dz;
  if (dSq >= minDist * minDist || dSq < 1e-9) return;
  const d = Math.sqrt(dSq);
  const push = (minDist - d) / d;
  pos.x += dx * push;
  pos.y += dz * push;
}

function pushCircleOutOfObstacle(pos: T.Vector2, r: number, obs: StaticObstacle): void {
  const cx = clamp(pos.x, obs.x - obs.hw, obs.x + obs.hw);
  const cz = clamp(pos.y, obs.z - obs.hd, obs.z + obs.hd);
  const dx = pos.x - cx;
  const dz = pos.y - cz;
  const dSq = dx * dx + dz * dz;
  if (dSq >= r * r) return;
  if (dSq < 1e-8) {
    const penX = obs.hw - Math.abs(pos.x - obs.x);
    const penZ = obs.hd - Math.abs(pos.y - obs.z);
    if (penX < penZ) {
      pos.x = obs.x + (pos.x >= obs.x ? obs.hw + r : -(obs.hw + r));
    } else {
      pos.y = obs.z + (pos.y >= obs.z ? obs.hd + r : -(obs.hd + r));
    }
    return;
  }
  const d = Math.sqrt(dSq);
  const push = (r - d) / d;
  pos.x += dx * push;
  pos.y += dz * push;
}

function constrainPosition(
  pos: T.Vector2,
  currentFootY: number,
  currentEyeY: number,
  doors: DoorController[],
  floorNav: FloorNavProvider | null,
  flying = false,
  vehicleSystem: VehicleSystem | null = null,
): void {
  const r = PLAYER_SEAT.radius;
  clampToOuterRoadBoundary(pos, r);
  updateTrackedPlayerPose(pos.x, currentFootY, pos.y);
  const boundaries = shoreLimit(pos);
  const floorObsLow = getFilteredBuildingObstacles(pos.x, pos.y, currentFootY, floorNav);
  const floorObsHigh = flying
    ? getFilteredBuildingObstacles(pos.x, pos.y, Math.max(currentFootY, currentEyeY - 0.12), floorNav)
    : undefined;
  const spanMinY = currentFootY;
  const spanMaxY = currentEyeY + 0.16;
  const applyDoors = spanMaxY >= -0.4 && spanMinY <= 2.35;
  const applyShoreWalls = currentFootY < 18.5;

  // Two solver iterations prevent corner tunneling when sliding along desk + wall + human figures simultaneously
  for (let iter = 0; iter < 2; iter++) {
    for (let i = 0; i < staticObstacles.length; i++) {
      const obs = staticObstacles[i] as LayeredStaticObstacle;
      if (flying || typeof obs.minY === 'number' || typeof obs.maxY === 'number') {
        const [oMinY, oMaxY] = resolveStaticObstacleBounds(obs);
        if (spanMaxY < oMinY || spanMinY > oMaxY) continue;
      } else if (currentFootY >= 2.6) {
        continue;
      }
      pushCircleOutOfObstacle(pos, r, obs);
    }
    if (floorObsLow) {
      for (const obs of floorObsLow) {
        pushCircleOutOfObstacle(pos, r, obs);
      }
    }
    if (floorObsHigh) {
      for (const obs of floorObsHigh) {
        pushCircleOutOfObstacle(pos, r, obs);
      }
    }

    if (applyShoreWalls) {
      for (const [[ax, az], [bx, bz]] of boundaries) {
        pushCircleOutOfSegment(pos, r, ax, az, bx, bz, 0.095);
      }
    }
    // Live dynamic door leaf collision (driven by exact same door.angle as 3D hinge!)
    if (applyDoors) {
      for (const door of doors) {
        const [ax, az, bx, bz] = door.getLeafSegment();
        pushCircleOutOfSegment(pos, r, ax, az, bx, bz, 0.045);
      }
    }
    const charRes = resolveCharacterCollision(pos.x, pos.y, currentFootY, currentEyeY, r, { flying });
    if (charRes.hit) {
      pos.x = charRes.x;
      pos.y = charRes.z;
    }
    if (vehicleSystem) {
      const vehRes = vehicleSystem.resolveCollision(pos.x, pos.y, currentFootY, currentEyeY, r);
      if (vehRes.hit) {
        pos.x = vehRes.x;
        pos.y = vehRes.z;
      }
    }
    clampToOuterRoadBoundary(pos, r);
  }
}

const defaultFloorNav: FloorNavProvider = {
  sampleFloorY: (x, z, currentFootY) => {
    const bldgY = sampleBuildingFloorY(x, z, currentFootY);
    const campusY = sampleCampusFloorY(x, z, currentFootY);
    if (bldgY !== null && campusY !== null) {
      return Math.abs(bldgY - currentFootY) <= Math.abs(campusY - currentFootY) ? bldgY : campusY;
    }
    return bldgY ?? campusY;
  },
  getObstacles: getBuildingObstacles,
};

export function createClassroomControls(
  canvas: HTMLCanvasElement,
  camera: T.PerspectiveCamera,
  doors: DoorController[],
  seatMeshes: T.Object3D[],
  audio: ClassroomAudio,
  onStand?: () => void,
  initialFloorNav: FloorNavProvider | null = defaultFloorNav,
): ControlsAPI {
  const pos = new T.Vector2(PLAYER_SEAT.seatEyeX, PLAYER_SEAT.seatEyeZ);
  const velocity = new T.Vector2();
  const desiredVel = new T.Vector2();
  const flyVelocity = new T.Vector3();
  const desiredFlyVel = new T.Vector3();
  const prevPos = new T.Vector2();
  const keys = new Set<string>();
  let floorNav: FloorNavProvider | null = initialFloorNav;

  let seated = true;
  let flyMode = false;
  let boostMode = false;
  let cameraMode: CameraMode = 'first';
  let thirdPersonArmT = 1;
  let explicitAvatar: PlayerAvatarBuild | null = null;
  let avatarPostureOverride: PlayerAvatarPosture | null = null;
  let vehicleSystem: VehicleSystem | null = null;
  let envNightWeight = 0;
  let speedMultiplier = 1;
  let fovOverride: number | null = null;
  let driveLookYawOffset = 0;
  let driveLookPitch = -0.05;
  let driveLastLookAt = 0;
  let lastMovedSpeed = 0;
  let grounded = true;
  let verticalVel = 0;
  let lastAirborne = false;
  let overviewReturnPose: CameraArcPose | null = null;
  let overviewAnchor: T.Vector3 | null = null;
  let activeArc:
    | {
        kind: 'overview' | 'land';
        trajectory: CameraArcTrajectory;
        elapsed: number;
      }
    | null = null;
  let windowVault:
    | {
        fromX: number;
        fromFootY: number;
        fromZ: number;
        fromYaw: number;
        toX: number;
        toFootY: number;
        toZ: number;
        toYaw: number;
        elapsed: number;
        duration: number;
      }
    | null = null;
  let seatTransition = 0; // 0 = seated, 1 = standing
  let yaw: number = PLAYER_SEAT.initialYaw;
  let pitch: number = PLAYER_SEAT.initialPitch;
  let targetYaw: number = yaw;
  let targetPitch: number = pitch;
  let footY = 0;
  let visualFootY = 0;
  let stairClimbWeight = 0;
  let stairClimbDir = 0;
  let eyeY: number = PLAYER_SEAT.seatEyeY;
  let roll = 0;
  let walkCycle = 0;
  let walkWeight = 0;
  let isSwimming = false;
  let swimSubmerged = false;
  let swimCycle = 0;
  let swimDiveWeight = 0;
  let virtualSwimUp = false;
  let virtualSwimDown = false;
  let lastSwimEventSentAt = 0;
  let lastSwimEventSwimming = false;
  let lastSwimEventSubmerged = false;
  let lastSwimEventSpeed = -1;
  const modeListeners = new Set<(state: MovementModes) => void>();
  const cameraModeListeners = new Set<(mode: CameraMode) => void>();

  // Underwater blue-green light tint overlay (fades in smoothly when camera dips under pond surface)
  let underwaterTintEl: HTMLDivElement | null = typeof document !== 'undefined' ? (document.getElementById('weg-underwater-tint') as HTMLDivElement | null) : null;
  const setUnderwaterTint = (depth01: number) => {
    if (typeof document === 'undefined') return;
    if (depth01 <= 0.005) {
      if (underwaterTintEl && underwaterTintEl.style.opacity !== '0') {
        underwaterTintEl.style.opacity = '0';
      }
      return;
    }
    if (!underwaterTintEl) {
      underwaterTintEl = document.createElement('div');
      underwaterTintEl.id = 'weg-underwater-tint';
      underwaterTintEl.setAttribute('aria-hidden', 'true');
      underwaterTintEl.style.cssText =
        'position:fixed;inset:0;pointer-events:none;z-index:4;opacity:0;transition:opacity 120ms ease-out;' +
        'background:radial-gradient(circle at 50% 38%, rgba(44,172,184,0.26) 0%, rgba(16,104,124,0.54) 68%, rgba(6,52,72,0.74) 100%);' +
        'backdrop-filter:blur(1.2px) saturate(1.16);';
      document.body.appendChild(underwaterTintEl);
    }
    underwaterTintEl.style.opacity = clamp(depth01, 0, 1).toFixed(3);
  };

  // First-person webbed paddling hands shown cleanly when swimming in 1P view
  let fpSwimArmsGroup: T.Group | null = null;
  let fpLeftArm: T.Group | null = null;
  let fpRightArm: T.Group | null = null;
  const updateFirstPersonSwimArms = (active: boolean, phase: number, speedVal: number) => {
    if (!active || cameraMode !== 'first') {
      if (fpSwimArmsGroup) fpSwimArmsGroup.visible = false;
      return;
    }
    if (!fpSwimArmsGroup) {
      fpSwimArmsGroup = new T.Group();
      fpSwimArmsGroup.name = 'weg-fp-swim-arms';
      const armMat = new T.MeshStandardMaterial({ color: 0xf7f2e7, roughness: 0.72, metalness: 0.02 });
      const flipperMat = new T.MeshStandardMaterial({ color: 0xe8983e, roughness: 0.54, metalness: 0.04 });
      const buildArm = (side: -1 | 1) => {
        const arm = new T.Group();
        arm.position.set(side * 0.25, -0.31, -0.34);
        const sleeve = new T.Mesh(new T.CapsuleGeometry(0.052, 0.16, 4, 8), armMat);
        sleeve.rotation.x = Math.PI * 0.44;
        sleeve.position.set(0, 0, -0.08);
        const paw = new T.Mesh(new T.BoxGeometry(0.115, 0.032, 0.14), flipperMat);
        paw.position.set(0, -0.015, -0.22);
        arm.add(sleeve, paw);
        return arm;
      };
      fpLeftArm = buildArm(-1);
      fpRightArm = buildArm(1);
      fpSwimArmsGroup.add(fpLeftArm, fpRightArm);
      camera.add(fpSwimArmsGroup);
    }
    fpSwimArmsGroup.visible = true;
    const strokeAmp = clamp(0.35 + speedVal * 0.22, 0.35, 1.0);
    const lPhase = phase;
    const rPhase = phase + Math.PI;
    if (fpLeftArm) {
      fpLeftArm.position.set(-0.26 - Math.sin(lPhase) * 0.05 * strokeAmp, -0.31 + Math.cos(lPhase) * 0.045 * strokeAmp, -0.34 - Math.cos(lPhase) * 0.09 * strokeAmp);
      fpLeftArm.rotation.set(0.28 + Math.sin(lPhase) * 0.36 * strokeAmp, 0.22 - Math.cos(lPhase) * 0.24 * strokeAmp, 0.15);
    }
    if (fpRightArm) {
      fpRightArm.position.set(0.26 + Math.sin(rPhase) * 0.05 * strokeAmp, -0.31 + Math.cos(rPhase) * 0.045 * strokeAmp, -0.34 - Math.cos(rPhase) * 0.09 * strokeAmp);
      fpRightArm.rotation.set(0.28 + Math.sin(rPhase) * 0.36 * strokeAmp, -0.22 + Math.cos(rPhase) * 0.24 * strokeAmp, -0.15);
    }
  };

  // Cached FatGuga skeleton bones for cute 3P breaststroke/paddle swimming animation
  type SwimBoneSet = {
    rootGroup: T.Group;
    bones: Record<string, T.Object3D | undefined>;
  };
  let cachedSwimBones: SwimBoneSet | null = null;
  const swimTmpQ = new T.Quaternion();
  const swimTmpE = new T.Euler();
  const applySwimAvatarPose = (avatar: PlayerAvatarBuild, swimmingNow: boolean, speedVal: number, phase: number, timeVal: number) => {
    if (!swimmingNow || cameraMode !== 'third') return;
    if (!cachedSwimBones || cachedSwimBones.rootGroup !== avatar.group) {
      const bones: Record<string, T.Object3D | undefined> = {};
      const want = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm', 'LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg'];
      avatar.group.traverse((obj) => {
        for (const w of want) {
          if (obj.name === w || obj.name.endsWith(w)) {
            if (!bones[w]) bones[w] = obj;
          }
        }
      });
      cachedSwimBones = { rootGroup: avatar.group, bones };
    }
    const b = cachedSwimBones.bones;
    const strokeWeight = clamp(speedVal / 2.2, 0.22, 1.0);
    const s = Math.sin(phase);
    const c = Math.cos(phase);
    const bob = Math.sin(timeVal * 2.2) * 0.03;

    // Tilt FatGuga prone into water & animate breaststroke paddles + webbed kicks
    const horizTilt = T.MathUtils.lerp(0.32, 0.92, strokeWeight);
    avatar.group.position.y += 0.38 + bob;
    avatar.group.rotateX(-horizTilt);

    const rotBone = (name: string, rx: number, ry: number, rz: number) => {
      const obj = b[name];
      if (!obj) return;
      swimTmpE.set(rx, ry, rz, 'XYZ');
      swimTmpQ.setFromEuler(swimTmpE);
      obj.quaternion.multiply(swimTmpQ);
    };
    rotBone('Head', horizTilt * 0.68, Math.sin(timeVal * 1.6) * 0.05, 0);
    rotBone('Neck', horizTilt * 0.22, 0, 0);
    rotBone('LeftArm', -0.45 + c * 0.65 * strokeWeight, 0.35 + s * 0.55 * strokeWeight, 0.55);
    rotBone('RightArm', -0.45 - c * 0.65 * strokeWeight, -0.35 - s * 0.55 * strokeWeight, -0.55);
    rotBone('LeftForeArm', -0.55 + Math.max(0, s) * 0.45 * strokeWeight, 0, 0.18);
    rotBone('RightForeArm', -0.55 + Math.max(0, -s) * 0.45 * strokeWeight, 0, -0.18);
    rotBone('LeftUpLeg', s * 0.52 * strokeWeight, 0, 0.14);
    rotBone('RightUpLeg', -s * 0.52 * strokeWeight, 0, -0.14);
    rotBone('LeftLeg', Math.max(0, -c) * 0.58 * strokeWeight, 0, 0);
    rotBone('RightLeg', Math.max(0, c) * 0.58 * strokeWeight, 0, 0);
  };

  const emitSwimStateEvent = (swimmingNow: boolean, submergedNow: boolean, speedVal: number, force = false) => {
    if (typeof window === 'undefined') return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const stateChanged =
      swimmingNow !== lastSwimEventSwimming ||
      submergedNow !== lastSwimEventSubmerged ||
      (!swimmingNow && lastSwimEventSpeed > 0);
    if (!force && !stateChanged && (!swimmingNow || (now - lastSwimEventSentAt < 65 && Math.abs(speedVal - lastSwimEventSpeed) < 0.08))) {
      return;
    }
    lastSwimEventSentAt = now;
    lastSwimEventSwimming = swimmingNow;
    lastSwimEventSubmerged = submergedNow;
    lastSwimEventSpeed = +speedVal.toFixed(2);
    window.dispatchEvent(
      new CustomEvent('weg:swim-state', {
        detail: {
          swimming: swimmingNow,
          submerged: submergedNow,
          speed: lastSwimEventSpeed,
        },
      }),
    );
  };

  const resolveGroundBelow = (x: number, z: number, refFootY: number, isGrounded: boolean): number => {
    const bldgY = floorNav?.sampleFloorY(x, z, refFootY);
    if (typeof bldgY === 'number' && Number.isFinite(bldgY)) {
      if (!isGrounded && bldgY > refFootY + 0.45) {
        // Avoid snapping upward to the ceiling storey while airborne; find the floor strictly below feet.
        const lowerY = floorNav?.sampleFloorY(x, z, refFootY - 1.95);
        if (typeof lowerY === 'number' && Number.isFinite(lowerY) && lowerY <= refFootY + 0.45) {
          return lowerY;
        }
        return siteLevel(x, z);
      }
      return bldgY;
    }
    return siteLevel(x, z);
  };

  const computeAirborne = (): boolean => {
    if (flyMode || activeArc) return true;
    if (seated || grounded || isSwimming) return false;
    const groundY = resolveGroundBelow(pos.x, pos.y, footY, false);
    return footY - groundY > 0.18;
  };

  const getMovementModes = (): MovementModes => {
    const mounted = vehicleSystem?.getMountedVehicle() ?? null;
    return {
      fly: flyMode,
      boost: boostMode,
      seated,
      muted: audio.isMuted,
      airborne: computeAirborne(),
      cameraMode,
      driving: Boolean(mounted),
      vehicleLabel: mounted?.spec.label,
      swimming: isSwimming,
      submerged: swimSubmerged,
    };
  };

  const emitModeChange = () => {
    const snap = getMovementModes();
    lastAirborne = snap.airborne;
    for (const cb of modeListeners) {
      try {
        cb(snap);
      } catch {
        /* ignore subscriber errors */
      }
    }
  };

  const setCameraMode = (mode: CameraMode) => {
    const next: CameraMode = mode === 'third' ? 'third' : 'first';
    if (cameraMode === next) return;
    cameraMode = next;
    document.body.classList.toggle('third-person', cameraMode === 'third');
    if (cameraMode === 'third') {
      thirdPersonArmT = 1;
    }
    for (const cb of cameraModeListeners) {
      try {
        cb(cameraMode);
      } catch {
        /* ignore subscriber errors */
      }
    }
    emitModeChange();
  };

  const toggleCameraMode = (): CameraMode => {
    setCameraMode(cameraMode === 'first' ? 'third' : 'first');
    return cameraMode;
  };

  let dragging = false;
  let paused = false;
  let dragDistance = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let hasInteracted = false;
  let reportedMovement = false;

  // Touch joystick state
  let joyActive = false;
  let joyId = -1;
  let joyX = 0;
  let joyY = 0;
  let lookPointerId: number | undefined;

  // UI DOM handles
  const promptBtn = document.getElementById('action-prompt') as HTMLButtonElement | null;
  const promptKey = document.getElementById('action-key') as HTMLElement | null;
  const promptLabel = document.getElementById('action-label') as HTMLElement | null;
  const postureBtn = document.getElementById('btn-posture') as HTMLButtonElement | null;
  const muteBtn = document.getElementById('btn-mute') as HTMLButtonElement | null;
  const touchPad = document.getElementById('touch-pad') as HTMLElement | null;
  const touchKnob = document.getElementById('touch-knob') as HTMLElement | null;

  const raycaster = new T.Raycaster();
  const screenCenter = new T.Vector2(0, 0);
  const tmpV = new T.Vector3();

  type ActiveTarget =
    | { kind: 'door'; door: DoorController; distance: number }
    | { kind: 'building'; hit: BuildingInteractionHit }
    | { kind: 'vehicle'; vehicle: VehicleInstance; prompt: string; distance: number }
    | { kind: 'dismount'; label: string }
    | { kind: 'seat'; distance: number }
    | null;
  let currentTarget: ActiveTarget = null;

  const vehicleCollisionCheck: VehicleCollisionChecker = (vx, vz, vFootY, vRadius) => {
    if (globalAllowNoclip) return { x: vx, z: vz, hit: false };
    updateTrackedPlayerPose(vx, vFootY, vz);
    const res3d = resolveCampus3DCollision(
      { x: vx, footY: vFootY, z: vz },
      { x: vx, footY: vFootY, z: vz },
      vRadius,
      1.55,
      { flying: false },
    );
    return { x: res3d.x, z: res3d.z, hit: res3d.hitHorizontal };
  };

  const enterMountedVehicle = (vehicle: VehicleInstance) => {
    if (!vehicleSystem) return;
    markInteracted();
    activeArc = null;
    windowVault = null;
    overviewReturnPose = null;
    overviewAnchor = null;
    flyMode = false;
    document.body.classList.remove('fly-mode');
    seated = false;
    seatTransition = 1;
    grounded = true;
    verticalVel = 0;
    velocity.set(0, 0);
    flyVelocity.set(0, 0, 0);
    const pose = vehicleSystem.enterVehicle(vehicle);
    driveLookYawOffset = 0;
    driveLookPitch = -0.05;
    driveLastLookAt = 0;
    pos.set(pose.riderAnchorPos.x, pose.riderAnchorPos.z);
    footY = pose.riderAnchorPos.y - 0.34;
    eyeY = pose.eyePos.y;
    yaw = targetYaw = pose.yaw;
    pitch = targetPitch = driveLookPitch;
    audio.playDoorToggle(true);
    syncPostureButton();
    emitModeChange();
  };

  const exitMountedVehicle = (): boolean => {
    if (!vehicleSystem?.isMounted()) return false;
    markInteracted();
    const exitPos = vehicleSystem.exitVehicle(vehicleCollisionCheck);
    if (!exitPos) return false;
    pos.set(exitPos.x, exitPos.z);
    footY = resolveGroundBelow(pos.x, pos.y, exitPos.y, true);
    eyeY = footY + PLAYER_SEAT.standEyeY;
    grounded = true;
    verticalVel = 0;
    velocity.set(0, 0);
    flyVelocity.set(0, 0, 0);
    yaw = targetYaw = exitPos.yaw;
    pitch = targetPitch = 0;
    driveLookYawOffset = 0;
    driveLookPitch = -0.05;
    audio.playDoorToggle(false);
    syncPostureButton();
    emitModeChange();
    return true;
  };

  const isLocked = () => document.pointerLockElement === canvas;

  const markInteracted = () => {
    audio.start();
    if (!hasInteracted) {
      hasInteracted = true;
      window.setTimeout(() => {
        document.body.classList.remove('show-hints');
      }, 2600);
    }
  };

  const syncPostureButton = () => {
    if (postureBtn && !postureBtn.querySelector('svg')) {
      postureBtn.textContent = seated ? '起身' : '回座';
    }
  };

  const syncMuteButton = (muted: boolean) => {
    if (muteBtn) {
      if (!muteBtn.querySelector('svg')) {
        muteBtn.textContent = muted ? '静音' : '声音';
      }
      muteBtn.setAttribute('aria-pressed', String(muted));
    }
  };

  const toggleMute = (): boolean => {
    const muted = audio.toggleMute();
    syncMuteButton(muted);
    emitModeChange();
    return muted;
  };

  const setFlyMode = (on: boolean) => {
    const next = Boolean(on);
    if (next && vehicleSystem?.isMounted()) {
      exitMountedVehicle();
    }
    if (flyMode === next && !activeArc) return;
    markInteracted();
    activeArc = null;
    flyMode = next;
    velocity.set(0, 0);
    flyVelocity.set(0, 0, 0);
    if (flyMode) {
      if (seated) {
        seated = false;
        seatTransition = 1;
        onStand?.();
        syncPostureButton();
      }
      grounded = false;
      verticalVel = 0;
      document.body.classList.add('fly-mode');
    } else {
      // Disable hover & immediately enter real gravitational free-fall from current altitude!
      document.body.classList.remove('fly-mode');
      footY = eyeY - PLAYER_SEAT.standEyeY;
      const groundBelow = resolveGroundBelow(pos.x, pos.y, footY, false);
      if (footY <= groundBelow + 0.05) {
        footY = groundBelow;
        grounded = true;
        verticalVel = 0;
        if (!globalAllowNoclip) {
          updateTrackedPlayerPose(pos.x, footY, pos.y);
          const res3d = resolveCampus3DCollision(
            { x: pos.x, footY, z: pos.y },
            { x: pos.x, footY, z: pos.y },
            PLAYER_SEAT.radius,
            1.66,
            { flying: false },
          );
          pos.set(res3d.x, res3d.z);
          constrainPosition(pos, footY, footY + PLAYER_SEAT.standEyeY, doors, floorNav, false, vehicleSystem);
        }
      } else {
        grounded = false;
        verticalVel = 0;
      }
      targetPitch = clamp(targetPitch, -1.28, 1.25);
    }
    emitModeChange();
  };

  const landToGround = () => {
    markInteracted();
    if (vehicleSystem?.isMounted()) {
      exitMountedVehicle();
      return;
    }
    const isAscendingOverview = activeArc?.kind === 'overview';
    const nearOverviewAnchor = Boolean(
      overviewReturnPose &&
        overviewAnchor &&
        Math.hypot(pos.x - overviewAnchor.x, eyeY - overviewAnchor.y, pos.y - overviewAnchor.z) < 3.0,
    );

    const startPose: CameraArcPose = {
      x: pos.x,
      y: eyeY,
      z: pos.y,
      yaw,
      pitch,
      fov: camera.fov,
      seated: false,
      fly: true,
    };

    let endPose: CameraArcPose;
    let focusPoint: T.Vector3 | undefined;

    if ((nearOverviewAnchor || isAscendingOverview) && overviewReturnPose) {
      // Return seamlessly along the unified sweeping arc right back to the pre-overview ground/room pose!
      endPose = { ...overviewReturnPose, fly: false };
      focusPoint = undefined; // defaults to campusCenter (identical to initial page-load opening!)
    } else {
      // Flew elsewhere in campus: sweep gracefully down to the legal ground or upper floor directly below
      const landPos = new T.Vector2(pos.x, pos.y);
      clampToOuterRoadBoundary(landPos, PLAYER_SEAT.radius);
      let targetFootY = resolveGroundBelow(landPos.x, landPos.y, eyeY - PLAYER_SEAT.standEyeY, false);
      updateTrackedPlayerPose(landPos.x, targetFootY, landPos.y);
      const landRes3d = resolveCampus3DCollision(
        { x: landPos.x, footY: targetFootY, z: landPos.y },
        { x: landPos.x, footY: targetFootY, z: landPos.y },
        PLAYER_SEAT.radius,
        1.66,
        { flying: false },
      );
      landPos.set(landRes3d.x, landRes3d.z);
      constrainPosition(landPos, targetFootY, targetFootY + PLAYER_SEAT.standEyeY, doors, floorNav, false, vehicleSystem);
      targetFootY = resolveGroundBelow(landPos.x, landPos.y, targetFootY, false);
      const targetEyeY = targetFootY + PLAYER_SEAT.standEyeY;
      const targetFov =
        Math.abs(landPos.x) > 7.5 || Math.abs(landPos.y) > 8.5 || targetFootY < -0.1 || targetFootY > 2.2
          ? 68
          : REAR_VIEW.fov;
      const targetPitch = clamp(pitch, -0.22, 0.14);

      if (Math.abs(eyeY - targetEyeY) < 0.25 && Math.hypot(pos.x - landPos.x, pos.y - landPos.y) < 0.25) {
        activeArc = null;
        overviewReturnPose = null;
        overviewAnchor = null;
        flyMode = false;
        document.body.classList.remove('fly-mode');
        pos.copy(landPos);
        footY = targetFootY;
        eyeY = targetEyeY;
        grounded = true;
        verticalVel = 0;
        velocity.set(0, 0);
        flyVelocity.set(0, 0, 0);
        emitModeChange();
        return;
      }

      endPose = {
        x: landPos.x,
        y: targetEyeY,
        z: landPos.y,
        yaw,
        pitch: targetPitch,
        fov: targetFov,
        seated: false,
        fly: false,
      };
      // Keep gaze naturally oriented toward the landing vicinity rather than whipping across campus
      const cosP = Math.cos(targetPitch);
      focusPoint = new T.Vector3(
        landPos.x - Math.sin(yaw) * cosP * 26,
        targetEyeY + Math.sin(targetPitch) * 26,
        landPos.y - Math.cos(yaw) * cosP * 26,
      );
    }

    const trajectory = createSweepingArcTrajectory(startPose, endPose, {
      mode: 'descent',
      focusPoint,
    });
    flyMode = true;
    grounded = false;
    verticalVel = 0;
    velocity.set(0, 0);
    flyVelocity.set(0, 0, 0);
    document.body.classList.add('fly-mode');
    activeArc = {
      kind: 'land',
      trajectory,
      elapsed: 0,
    };
    emitModeChange();
  };

  const enterOverview = () => {
    markInteracted();
    if (vehicleSystem?.isMounted()) {
      exitMountedVehicle();
    }
    const startPose: CameraArcPose = {
      x: pos.x,
      y: eyeY,
      z: pos.y,
      yaw,
      pitch,
      fov: camera.fov,
      seated,
      fly: false,
    };
    overviewReturnPose = startPose;
    const overview = computeOverviewPose(startPose);
    overviewAnchor = new T.Vector3(overview.x, overview.y, overview.z);

    if (seated) {
      seated = false;
      seatTransition = 1;
      onStand?.();
      syncPostureButton();
    }
    const endPose: CameraArcPose = {
      x: overview.x,
      y: overview.y,
      z: overview.z,
      yaw: overview.yaw,
      pitch: overview.pitch,
      fov: overview.fov,
      seated: false,
      fly: true,
    };
    const trajectory = createSweepingArcTrajectory(startPose, endPose, {
      mode: 'ascent',
    });

    flyMode = true;
    grounded = false;
    verticalVel = 0;
    velocity.set(0, 0);
    flyVelocity.set(0, 0, 0);
    document.body.classList.add('fly-mode');
    activeArc = {
      kind: 'overview',
      trajectory,
      elapsed: 0,
    };
    emitModeChange();
  };

  const setBoostMode = (on: boolean) => {
    const next = Boolean(on);
    if (boostMode === next) return;
    markInteracted();
    boostMode = next;
    document.body.classList.toggle('boost-mode', boostMode);
    emitModeChange();
  };

  const standUp = () => {
    if (!seated) return;
    markInteracted();
    activeArc = null;
    seated = false;
    footY = 0;
    grounded = true;
    verticalVel = 0;
    onStand?.();
    audio.playChairScrape();
    syncPostureButton();
    emitModeChange();
  };

  const sitDown = () => {
    if (vehicleSystem?.isMounted()) {
      exitMountedVehicle();
    }
    if (seated && !flyMode) return;
    markInteracted();
    activeArc = null;
    overviewReturnPose = null;
    overviewAnchor = null;
    flyMode = false;
    document.body.classList.remove('fly-mode');
    flyVelocity.set(0, 0, 0);
    if (pos.distanceTo(new T.Vector2(PLAYER_SEAT.standX, PLAYER_SEAT.standZ)) > 0.85 || footY > 1.2) {
      pos.set(PLAYER_SEAT.standX, PLAYER_SEAT.standZ);
    }
    footY = 0;
    grounded = true;
    verticalVel = 0;
    seated = true;
    targetYaw = PLAYER_SEAT.initialYaw;
    targetPitch = PLAYER_SEAT.initialPitch;
    velocity.set(0, 0);
    audio.playChairScrape();
    syncPostureButton();
    emitModeChange();
  };

  const canSitNearDesk = (): boolean => {
    if (seated || flyMode || Math.abs(footY) > 1.0) return false;
    const dx = pos.x - PLAYER_SEAT.standX;
    const dz = pos.y - PLAYER_SEAT.standZ;
    return dx * dx + dz * dz < 2.2 * 2.2;
  };

  const applyLookDelta = (dx: number, dy: number) => {
    if (vehicleSystem?.isMounted()) {
      driveLastLookAt = performance.now();
      const maxYawOff = cameraMode === 'first' && vehicleSystem.getMountedVehicle()?.kind === 'sedan' ? 1.55 : Math.PI;
      driveLookYawOffset = clamp(driveLookYawOffset - clamp(dx, -260, 260) * 0.0022, -maxYawOff, maxYawOff);
      driveLookPitch = clamp(driveLookPitch - clamp(dy, -260, 260) * 0.0022, -0.85, 0.72);
      return;
    }
    const maxPitch = flyMode ? 1.48 : 1.25;
    const minPitch = flyMode ? -1.48 : -1.28;
    targetYaw -= clamp(dx, -260, 260) * 0.0022;
    targetPitch = clamp(targetPitch - clamp(dy, -260, 260) * 0.0022, minPitch, maxPitch);
  };

  const toggleTarget = (): string | null => {
    markInteracted();
    if (!currentTarget) {
      updateInteractionTarget();
    }
    if (currentTarget?.kind === 'dismount') {
      return exitMountedVehicle() ? 'vehicle:exited' : null;
    }
    if (currentTarget?.kind === 'vehicle') {
      enterMountedVehicle(currentTarget.vehicle);
      return `vehicle:${currentTarget.vehicle.id}`;
    }
    if (currentTarget?.kind === 'door') {
      const res = currentTarget.door.toggle(pos.x, pos.y);
      if (res === 'opened' || res === 'closed') {
        audio.playDoorToggle(res === 'opened');
      }
      return `${currentTarget.door.id}:${res}`;
    }
    if (currentTarget?.kind === 'building') {
      const hit = currentTarget.hit;
      const res = triggerBuildingInteraction(hit.id, { x: pos.x, y: eyeY, z: pos.y });
      if (!res) return null;
      if (res.sound === 'unlock') {
        audio.playDoorToggle(true);
      } else if (res.sound === 'curtain') {
        audio.playStep(1.4, false);
      } else if (res.sound === 'climb') {
        audio.playStep(3.4, true);
      }
      if (res.teleport) {
        const tp = res.teleport;
        const targetYawVal = typeof tp.yaw === 'number' && Number.isFinite(tp.yaw) ? tp.yaw : yaw;
        let deltaYaw = (targetYawVal - yaw + Math.PI) % (Math.PI * 2);
        if (deltaYaw < 0) deltaYaw += Math.PI * 2;
        deltaYaw -= Math.PI;
        windowVault = {
          fromX: pos.x,
          fromFootY: footY,
          fromZ: pos.y,
          fromYaw: yaw,
          toX: tp.x,
          toFootY: tp.y,
          toZ: tp.z,
          toYaw: yaw + deltaYaw,
          elapsed: 0,
          duration: 0.42,
        };
        velocity.set(0, 0);
        flyVelocity.set(0, 0, 0);
        verticalVel = 0;
        grounded = false;
      }
      updateInteractionTarget();
      return `${hit.id}:${hit.kind}`;
    }
    if (currentTarget?.kind === 'seat') {
      sitDown();
      return 'seat:sat';
    }
    return null;
  };

  // --- Mouse & Pointer Lock with Graceful Drag Fallback ---
  const inputLifetime = new AbortController();
  const { signal } = inputLifetime;
  document.addEventListener('pointerlockchange', () => {
    const locked = isLocked();
    document.body.classList.toggle('pointer-locked', locked);
    if (!locked) {
      dragging = false;
      keys.clear();
    }
  }, { signal });

  canvas.addEventListener('pointerdown', (e) => {
    if (paused || (e.pointerType !== 'touch' && e.button !== 0) || !document.body.classList.contains('ready')) return;
    markInteracted();
    if (e.pointerType === 'touch') {
      if (lookPointerId !== undefined) return;
      lookPointerId = e.pointerId;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch { /* Window listeners handle release. */ }
      return;
    }
    dragging = true;
    dragDistance = 0;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    canvas.focus();
  }, { signal });

  window.addEventListener('pointermove', (e) => {
    if (paused) return;
    if (e.pointerType === 'touch') {
      if (e.pointerId !== lookPointerId) return;
      applyLookDelta((e.clientX - lastPointerX) * 1.4, (e.clientY - lastPointerY) * 1.4);
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      return;
    }
    if (isLocked()) {
      applyLookDelta(e.movementX, e.movementY);
    } else if (dragging) {
      // The mouse can be released outside the scene iframe.
      if (!(e.buttons & 1)) {
        dragging = false;
        return;
      }
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      dragDistance += Math.hypot(dx, dy);
      applyLookDelta(dx, dy);
    }
  }, { signal });

  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') return;
    if (dragging && dragDistance < 6) {
      // Short click: interact with looked-at door/seat/vehicle, or gently attempt pointer lock
      if (currentTarget && currentTarget.kind !== 'dismount') {
        toggleTarget();
      } else if (!isLocked() && !seated) {
        try {
          const req = canvas.requestPointerLock?.() as Promise<void> | undefined;
          req?.catch(() => {
            /* Graceful fallback: drag-to-look always stays active */
          });
        } catch {
          /* Ignore pointer lock rejection */
        }
      }
    }
    dragging = false;
  }, { signal });

  // Joystick, actions and camera share the scene window. Only the pointer
  // that started on the canvas can move or release the camera.
  function endLook(event: PointerEvent) {
    if (event.pointerId === lookPointerId) lookPointerId = undefined;
  }
  function releaseNativeJoystick() {
    joyActive = false;
    joyId = -1;
    joyX = joyY = 0;
    if (touchKnob) touchKnob.style.transform = 'translate(0px, 0px)';
  }
  function resetInput() {
    keys.clear();
    virtualSwimUp = virtualSwimDown = false;
    velocity.set(0, 0);
    flyVelocity.set(0, 0, 0);
    const id = lookPointerId;
    lookPointerId = undefined;
    if (id !== undefined && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
    dragging = false;
    releaseNativeJoystick();
  }
  window.addEventListener('pointerup', endLook, { signal });
  canvas.addEventListener('lostpointercapture', endLook, { signal });
  window.addEventListener('pointercancel', event => {
    endLook(event);
    if (event.pointerType !== 'touch') dragging = false;
  }, { signal });
  // Hiding a page and rotating a phone don't always produce blur or keyup.
  window.addEventListener('orientationchange', resetInput, { signal });
  window.addEventListener('resize', resetInput, { signal });
  window.addEventListener('pagehide', resetInput, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetInput();
  }, { signal });

  if (touchPad && touchKnob) {
    const updateJoy = (clientX: number, clientY: number) => {
      const rect = touchPad.getBoundingClientRect();
      // A touch can keep its original target after the platform hides this pad.
      if (!rect.width || !rect.height) return releaseNativeJoystick();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = rect.width * 0.36;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      joyX = dx / maxR;
      joyY = -dy / maxR;
      touchKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      if (seated && dist > 12) standUp();
    };

    touchPad.addEventListener('touchstart', (e) => {
      if (paused || joyActive || !e.changedTouches.length) return;
      e.stopPropagation();
      markInteracted();
      const t = e.changedTouches[0];
      joyActive = true;
      joyId = t.identifier;
      updateJoy(t.clientX, t.clientY);
    }, { signal });
    touchPad.addEventListener('touchmove', (e) => {
      if (!joyActive) return;
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyId) {
          updateJoy(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
        }
      }
    }, { signal });
    const endJoy = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyId) {
          releaseNativeJoystick();
          break;
        }
      }
    };
    touchPad.addEventListener('touchend', endJoy, { signal });
    touchPad.addEventListener('touchcancel', endJoy, { signal });
  }

  // --- Keyboard & HUD Buttons ---
  window.addEventListener('keydown', (e) => {
    if (paused || e.isComposing || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !document.body.classList.contains('ready')) return;

    if (e.code === 'KeyM') {
      toggleMute();
      return;
    }
    if (e.code === 'KeyP') {
      e.preventDefault();
      markInteracted();
      toggleCameraMode();
      return;
    }
    if (e.code === 'KeyV') {
      e.preventDefault();
      setFlyMode(!flyMode);
      return;
    }
    if (e.code === 'KeyE') {
      toggleTarget();
      return;
    }
    if (e.code === 'KeyF') {
      e.preventDefault();
      if (vehicleSystem?.isMounted()) {
        exitMountedVehicle();
        return;
      }
      if (seated) {
        standUp();
        return;
      }
      if (vehicleSystem) {
        const nearby = vehicleSystem.getNearbyVehicle({ x: pos.x, y: eyeY, z: pos.y });
        if (nearby) {
          enterMountedVehicle(nearby.vehicle);
          return;
        }
      }
      if (canSitNearDesk()) {
        sitDown();
      }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      markInteracted();
      if (vehicleSystem?.isMounted()) {
        keys.add(e.code);
        return;
      }
      if (activeArc) {
        activeArc = null;
        if (flyMode) {
          keys.add(e.code);
          return;
        }
      }
      if (flyMode) {
        keys.add(e.code);
        return;
      }
      if (seated) {
        standUp();
        return;
      }
      if (isSwimming) {
        keys.add(e.code);
        return;
      }
      // Single physics jump only when grounded (strictly no mid-air double jump!)
      if (grounded) {
        verticalVel = JUMP_VELOCITY;
        grounded = false;
      }
      return;
    }
    if (/^(Key[WASD]|ShiftLeft|ShiftRight)$/.test(e.code)) {
      e.preventDefault();
      markInteracted();
      if (/^Key[WASD]$/.test(e.code)) activeArc = null;
      keys.add(e.code);
      if (seated && /^Key[WASD]$/.test(e.code)) {
        standUp();
      }
    }
  }, { signal });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  }, { signal });

  window.addEventListener('blur', () => {
    resetInput();
    audio.pause();
  }, { signal });

  // Decoupled touch-action bridge for S4 mobile HUD (jump / interact / fly / vehicle / swim-up / swim-down)
  window.addEventListener('weg:touch-action', (evt: Event) => {
    const detail = (evt as CustomEvent<{ action?: string; pressed?: boolean }>).detail;
    // The platform emits phase notifications alongside virtual keyboard events.
    // Only standalone callers using the explicit pressed flag need this bridge.
    if (paused || typeof detail?.pressed !== 'boolean') return;
    const pressed = detail.pressed;
    markInteracted();
    switch (detail.action) {
      case 'jump':
        if (pressed) {
          keys.add('Space');
          if (seated) standUp();
          else if (grounded && !flyMode && !isSwimming) {
            verticalVel = JUMP_VELOCITY;
            grounded = false;
          }
        } else {
          keys.delete('Space');
        }
        break;
      case 'swim-up':
        virtualSwimUp = pressed;
        if (pressed) keys.add('Space');
        else keys.delete('Space');
        break;
      case 'swim-down':
        virtualSwimDown = pressed;
        break;
      case 'interact':
        if (pressed) toggleTarget();
        break;
      case 'fly':
        if (pressed) setFlyMode(!flyMode);
        break;
      case 'vehicle':
        if (pressed) {
          if (vehicleSystem?.isMounted()) {
            exitMountedVehicle();
          } else if (vehicleSystem) {
            const nearby = vehicleSystem.getNearbyVehicle({ x: pos.x, y: eyeY, z: pos.y });
            if (nearby) enterMountedVehicle(nearby.vehicle);
          }
        }
        break;
    }
  }, { signal });

  window.addEventListener('focus', () => {
    audio.resume();
  }, { signal });

  promptBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleTarget();
  }, { signal });

  postureBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (seated) {
      standUp();
    } else {
      // Allow clicking "回座" either near the desk or cleanly returning to desk
      sitDown();
    }
  }, { signal });

  muteBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMute();
  }, { signal });

  const isDown = (code: string) => (keys.has(code) ? 1 : 0);

  const allDoorMeshes = doors.flatMap((d) => d.interactMeshes);
  const allInteractMeshes = [...allDoorMeshes, ...seatMeshes];

  const updateInteractionTarget = () => {
    if (vehicleSystem?.isMounted()) {
      const mounted = vehicleSystem.getMountedVehicle()!;
      currentTarget = { kind: 'dismount', label: mounted.spec.label };
      document.body.classList.add('has-target');
      if (promptBtn && promptKey && promptLabel) {
        promptBtn.hidden = false;
        promptKey.textContent = 'F';
        promptLabel.textContent = mounted.kind === 'sedan' ? '下车' : `离开${mounted.spec.label}`;
      }
      return;
    }

    if (flyMode || activeArc || windowVault) {
      currentTarget = null;
      document.body.classList.remove('has-target');
      if (promptBtn) promptBtn.hidden = true;
      return;
    }

    let next: ActiveTarget = null;
    let bestDist = Infinity;

    // 1. 602 1F doors & seat (only active near 1F floor height)
    if (Math.abs(footY) <= 1.8) {
      if (cameraMode === 'third') {
        const cosP = Math.cos(pitch);
        raycaster.set(
          new T.Vector3(pos.x, eyeY, pos.y),
          new T.Vector3(-Math.sin(yaw) * cosP, Math.sin(pitch), -Math.cos(yaw) * cosP).normalize(),
        );
      } else {
        raycaster.setFromCamera(screenCenter, camera);
      }
      raycaster.far = 2.6;
      const hits = raycaster.intersectObjects(allInteractMeshes, false);

      if (hits.length > 0) {
        const obj = hits[0].object;
        const doorId = obj.userData.doorId as string | undefined;
        if (doorId) {
          const door = doors.find((d) => d.id === doorId);
          if (door && hits[0].distance < 2.35) {
            next = { kind: 'door', door, distance: hits[0].distance };
            bestDist = hits[0].distance;
          }
        } else if (obj.userData.interactSeat && !seated && hits[0].distance < 2.2) {
          next = { kind: 'seat', distance: hits[0].distance };
          bestDist = hits[0].distance;
        }
      }

      // Gentle proximity fallback when standing right near a closed or open 602 doorway facing it
      if (!next && !seated) {
        const lookDir = tmpV.set(-Math.sin(yaw), 0, -Math.cos(yaw));
        for (const door of doors) {
          const dc = door.centerWorld(new T.Vector3());
          const threshX = ROOM.halfW + ROOM.wallThick * 0.5;
          const threshZ = door.hingeZ + (door.swingDir === 1 ? door.width * 0.5 : -door.width * 0.5);
          const candidates: [number, number][] = [
            [dc.x, dc.z],
            [threshX, threshZ],
          ];
          let matchedDist = Infinity;
          for (const [tx, tz] of candidates) {
            const dx = tx - pos.x;
            const dz = tz - pos.y;
            const dist = Math.hypot(dx, dz);
            if (dist < 2.25) {
              const dot = (dx * lookDir.x + dz * lookDir.z) / Math.max(dist, 0.001);
              if (dot > 0.45 && dist < matchedDist) {
                matchedDist = dist;
              }
            }
          }
          if (matchedDist < bestDist) {
            next = { kind: 'door', door, distance: matchedDist };
            bestDist = matchedDist;
          }
        }
      }
    }

    // 2. All-floor teaching building interactions (restroom curtains, 2F terrace window, 4F->5F stairwell lock)
    if (!seated) {
      const bldgHit = queryBuildingInteraction({ x: pos.x, y: eyeY, z: pos.y }, yaw);
      if (bldgHit && (!next || bldgHit.distance < bestDist)) {
        next = { kind: 'building', hit: bldgHit };
        bestDist = bldgHit.distance;
      }
      // 3. Nearby campus vehicles ([F] ride / drive)
      if (vehicleSystem) {
        const vehHit = vehicleSystem.getNearbyVehicle({ x: pos.x, y: eyeY, z: pos.y });
        if (vehHit && (!next || vehHit.distance < bestDist)) {
          next = {
            kind: 'vehicle',
            vehicle: vehHit.vehicle,
            prompt: vehHit.prompt.replace(/^\[F\]\s*/, ''),
            distance: vehHit.distance,
          };
          bestDist = vehHit.distance;
        }
      }
    }

    currentTarget = next;
    document.body.classList.toggle('has-target', next !== null);
    if (promptBtn && promptKey && promptLabel) {
      if (!next) {
        promptBtn.hidden = true;
      } else if (next.kind === 'door') {
        promptBtn.hidden = false;
        promptKey.textContent = 'E';
        promptLabel.textContent = next.door.isOpen ? `关${next.door.label}` : `开${next.door.label}`;
      } else if (next.kind === 'building') {
        promptBtn.hidden = false;
        promptKey.textContent = 'E';
        promptLabel.textContent = next.hit.prompt;
      } else if (next.kind === 'vehicle') {
        promptBtn.hidden = false;
        promptKey.textContent = 'F';
        promptLabel.textContent = next.prompt;
      } else {
        promptBtn.hidden = false;
        promptKey.textContent = 'F';
        promptLabel.textContent = '坐回座位';
      }
    }
  };

  const getCameraState = (): CameraStateSnapshot => {
    const [e, v] = unlocate(camera.position.x, camera.position.z);
    return {
      worldPos: {
        x: +camera.position.x.toFixed(3),
        y: +camera.position.y.toFixed(3),
        z: +camera.position.z.toFixed(3),
      },
      planPos: {
        e: +e.toFixed(2),
        v: +v.toFixed(2),
      },
      yaw: +yaw.toFixed(4),
      pitch: +pitch.toFixed(4),
      fov: +camera.fov.toFixed(2),
      fly: flyMode,
      boost: boostMode,
      seated,
      airborne: computeAirborne(),
      grounded,
      verticalVel: +verticalVel.toFixed(3),
      cameraMode,
      noclip: globalAllowNoclip,
      driving: Boolean(vehicleSystem?.isMounted()),
      swimming: isSwimming,
      submerged: swimSubmerged,
    };
  };

  const resolveCeilingFootMaxY = (x: number, z: number, refFootY: number): number | null => {
    const bldgHere = floorNav?.sampleFloorY(x, z, refFootY);
    if (typeof bldgHere !== 'number' || !Number.isFinite(bldgHere)) return null;
    const upperFloor = floorNav?.sampleFloorY(x, z, refFootY + BUILDING_STOREY_H);
    const hasUpperFloor = typeof upperFloor === 'number' && Number.isFinite(upperFloor) && upperFloor > bldgHere + 1.5;
    const isUnderTopRoof =
      bldgHere >= (BUILDING_FLOORS - 1) * BUILDING_STOREY_H - 0.5 && refFootY < BUILDING_FLOORS * BUILDING_STOREY_H - 0.3;
    if (!hasUpperFloor && !isUnderTopRoof) return null;
    const floorIdx = Math.max(0, Math.floor((refFootY + 0.35) / BUILDING_STOREY_H));
    if (floorIdx >= BUILDING_FLOORS) return null;
    // Allow stairwells to climb smoothly along angled flights while keeping classroom ceilings solid
    const baseCeilFootY = floorIdx * BUILDING_STOREY_H + 3.38 - PLAYER_SEAT.standEyeY;
    if (bldgHere > floorIdx * BUILDING_STOREY_H + 0.35 && hasUpperFloor) {
      return Math.max(baseCeilFootY, bldgHere + 3.38 - PLAYER_SEAT.standEyeY);
    }
    return baseCeilFootY;
  };

  const resolveMinFlyFootY = (x: number, z: number, prevFootY: number): number => {
    if (prevFootY < grade - 1.2) {
      updateTrackedPlayerPose(x, z, prevFootY);
    }
    const groundBelow = resolveGroundBelow(x, z, prevFootY, false);
    let minFoot = prevFootY < grade - 1.2 ? groundBelow : Math.max(grade, siteLevel(x, z), groundBelow);
    if (prevFootY >= BUILDING_FLOORS * BUILDING_STOREY_H - 0.25) {
      const topFloor = floorNav?.sampleFloorY(x, z, (BUILDING_FLOORS - 1) * BUILDING_STOREY_H);
      if (typeof topFloor === 'number' && topFloor >= (BUILDING_FLOORS - 1) * BUILDING_STOREY_H - 0.5) {
        minFoot = Math.max(minFoot, BUILDING_FLOORS * BUILDING_STOREY_H);
      }
    }
    return minFoot;
  };

  const isCameraProbeBlocked = (sx: number, sy: number, sz: number): boolean => {
    if (!isInsideOuterRoadBoundary(sx, sz)) return true;
    const probeR = 0.22;
    for (let i = 0; i < staticObstacles.length; i++) {
      const obs = staticObstacles[i] as LayeredStaticObstacle;
      const [oMinY, oMaxY] = resolveStaticObstacleBounds(obs);
      if (sy < oMinY || sy > oMaxY) continue;
      if (Math.abs(sx - obs.x) < obs.hw + probeR && Math.abs(sz - obs.z) < obs.hd + probeR) {
        return true;
      }
    }
    const bldgObs = getFilteredBuildingObstacles(sx, sz, sy - 0.35, floorNav);
    if (bldgObs) {
      for (const obs of bldgObs) {
        if (Math.abs(sx - obs.x) < obs.hw + probeR && Math.abs(sz - obs.z) < obs.hd + probeR) {
          return true;
        }
      }
    }
    if (sy < 2.35) {
      for (const door of doors) {
        const [ax, az, bx, bz] = door.getLeafSegment();
        const vx = bx - ax;
        const vz = bz - az;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1e-6) continue;
        const t = clamp(((sx - ax) * vx + (sz - az) * vz) / lenSq, 0, 1);
        const dx = sx - (ax + vx * t);
        const dz = sz - (az + vz * t);
        if (dx * dx + dz * dz < (probeR + 0.05) * (probeR + 0.05)) return true;
      }
    }
    if (sy < 18.5) {
      const boundaries = shoreLimit({ x: sx, y: sz });
      for (const [[ax, az], [bx, bz]] of boundaries) {
        const vx = bx - ax;
        const vz = bz - az;
        const lenSq = vx * vx + vz * vz;
        if (lenSq < 1e-6) continue;
        const t = clamp(((sx - ax) * vx + (sz - az) * vz) / lenSq, 0, 1);
        const dx = sx - (ax + vx * t);
        const dz = sz - (az + vz * t);
        if (dx * dx + dz * dz < (probeR + 0.095) * (probeR + 0.095)) return true;
      }
    }
    return false;
  };

  const applySharedCameraPose = (
    dt: number,
    firstPersonX: number,
    firstPersonY: number,
    firstPersonZ: number,
    firstPersonPitch: number,
    firstPersonYaw: number,
    firstPersonRoll: number,
  ) => {
    if (cameraMode === 'first') {
      camera.position.set(firstPersonX, firstPersonY, firstPersonZ);
      camera.rotation.set(firstPersonPitch, firstPersonYaw, firstPersonRoll, 'YXZ');
      return;
    }

    const pivotX = pos.x;
    const activeFootForCam = isSwimming || flyMode ? footY : visualFootY;
    const pivotY = activeFootForCam + (seated ? 1.02 : isSwimming ? 1.32 : 1.24);
    const pivotZ = pos.y;
    const armDist = isSwimming ? 3.55 : 3.85;
    const camPitch = clamp(pitch - 0.35, -1.18, 0.62);
    const cosCamP = Math.cos(camPitch);
    const backX = Math.sin(yaw) * cosCamP * armDist;
    const backZ = Math.cos(yaw) * cosCamP * armDist;
    let desiredY = pivotY - Math.sin(camPitch) * armDist + 0.3;

    const ceilFootMax = resolveCeilingFootMaxY(pivotX, pivotZ, footY);
    if (ceilFootMax !== null) {
      desiredY = Math.min(desiredY, ceilFootMax + PLAYER_SEAT.standEyeY - 0.14);
    }

    const desiredX = pivotX + backX;
    const desiredZ = pivotZ + backZ;

    let hitT = 1;
    const samples = 16;
    for (let s = 1; s <= samples; s++) {
      const t = s / samples;
      const sx = T.MathUtils.lerp(pivotX, desiredX, t);
      const sy = T.MathUtils.lerp(pivotY, desiredY, t);
      const sz = T.MathUtils.lerp(pivotZ, desiredZ, t);
      if (isCameraProbeBlocked(sx, sy, sz)) {
        hitT = Math.max(0.18, (s - 0.9) / samples);
        break;
      }
    }

    thirdPersonArmT = damp(thirdPersonArmT, hitT, hitT < thirdPersonArmT ? 26 : 8, Math.max(dt, 0.001));
    const finalT = Math.min(thirdPersonArmT, hitT);
    const camVec = new T.Vector2(
      T.MathUtils.lerp(pivotX, desiredX, finalT),
      T.MathUtils.lerp(pivotZ, desiredZ, finalT),
    );
    clampToOuterRoadBoundary(camVec, 0.25);

    let camY = T.MathUtils.lerp(pivotY, desiredY, finalT);
    const groundHere = siteLevel(camVec.x, camVec.y);
    const floorHere = floorNav?.sampleFloorY(camVec.x, camVec.y, footY);
    const minCamY = Math.max(groundHere, typeof floorHere === 'number' && floorHere <= footY + 0.5 ? floorHere : groundHere) + 0.28;
    camY = Math.max(camY, minCamY);

    const ceilAtCam = resolveCeilingFootMaxY(camVec.x, camVec.y, footY);
    if (ceilAtCam !== null) {
      camY = Math.min(camY, ceilAtCam + PLAYER_SEAT.standEyeY - 0.14);
    }

    camera.position.set(camVec.x, camY, camVec.y);
    const lookTargetX = pivotX - Math.sin(yaw) * 0.65;
    const lookTargetY = pivotY + 0.06 + Math.sin(pitch) * 0.85;
    const lookTargetZ = pivotZ - Math.cos(yaw) * 0.65;
    camera.lookAt(lookTargetX, lookTargetY, lookTargetZ);
  };

  const syncPlayerAvatar = (dt: number, time: number, hidden = false) => {
    const avatar = explicitAvatar ?? getDefaultPlayerAvatar();
    if (!avatar) return;
    let posture: PlayerAvatarPosture;
    if (avatarPostureOverride) {
      posture = avatarPostureOverride;
    } else if (flyMode) {
      posture = 'fly';
    } else if (seated) {
      posture = 'sit';
    } else if (!grounded) {
      posture = 'jump';
    } else if (lastMovedSpeed > 3.2) {
      posture = 'run';
    } else if (lastMovedSpeed > 0.14) {
      posture = 'walk';
    } else {
      posture = 'stand';
    }

    const avatarFootY = isSwimming || flyMode ? footY : visualFootY;
    avatar.update(dt, time, {
      x: pos.x,
      footY: avatarFootY,
      z: pos.y,
      yaw,
      pitch,
      speed: isSwimming ? 0 : lastMovedSpeed,
      walkCycle,
      walkWeight: isSwimming ? 0 : walkWeight,
      posture: isSwimming ? 'stand' : posture,
      cameraMode,
      hidden,
    });
    if (isSwimming && !hidden) {
      applySwimAvatarPose(avatar, true, lastMovedSpeed, swimCycle, time);
    }
  };

  syncPostureButton();

  return {
    dispose() {
      resetInput();
      inputLifetime.abort();
      modeListeners.clear();
      explicitAvatar = null;
      vehicleSystem = null;
    },
    update(dt: number, time: number) {
      // The main controls may finish loading while a stationary thumb is down.
      if (joyActive && document.body.dataset.wegMobileHost === '1') releaseNativeJoystick();
      updateBuildingInteractions(dt);
      if (paused) {
        vehicleSystem?.update(dt, { throttle: 0, steer: 0, brake: true }, vehicleCollisionCheck, envNightWeight);
        return;
      }

      // Include keyboard and touch movement without recording keys or every frame.
      if (!reportedMovement && document.visibilityState === 'visible' &&
          (isDown('KeyW') !== isDown('KeyS') || isDown('KeyA') !== isDown('KeyD') ||
           (joyActive && Math.hypot(joyX, joyY) > 0.15))) {
        reportedMovement = true;
        window.dispatchEvent(new Event('weg:first-movement'));
      }

      if (vehicleSystem?.isMounted()) {
        const throttle = isDown('KeyW') - isDown('KeyS') + (joyActive ? joyY : 0);
        const steer = isDown('KeyD') - isDown('KeyA') + (joyActive ? joyX : 0);
        const brake = Boolean(isDown('Space'));
        const boost = boostMode || Boolean(isDown('ShiftLeft') || isDown('ShiftRight'));

        const pose = vehicleSystem.update(dt, { throttle, steer, brake, boost }, vehicleCollisionCheck, envNightWeight);
        if (pose) {
          if (Math.abs(pose.speed) > 1.5 && performance.now() - driveLastLookAt > 900) {
            driveLookYawOffset = damp(driveLookYawOffset, 0, 4.5, dt);
          }
          const camPose = vehicleSystem.getSeatPose(cameraMode, driveLookYawOffset, driveLookPitch) ?? pose;
          pos.set(camPose.riderAnchorPos.x, camPose.riderAnchorPos.z);
          footY = camPose.riderAnchorPos.y - 0.34;
          eyeY = camPose.eyePos.y;
          lastMovedSpeed = Math.abs(camPose.speed);
          grounded = true;
          verticalVel = 0;

          if (cameraMode === 'first') {
            camera.position.copy(camPose.eyePos);
            camera.rotation.set(
              camPose.pitch + driveLookPitch,
              camPose.yaw + driveLookYawOffset,
              camPose.roll * 0.45,
              'YXZ',
            );
          } else {
            camera.position.copy(camPose.thirdPersonCameraPos);
            camera.lookAt(camPose.thirdPersonLookAt);
          }
          yaw = targetYaw = camPose.yaw + driveLookYawOffset;
          pitch = targetPitch = camPose.pitch + driveLookPitch;

          const avatar = explicitAvatar ?? getDefaultPlayerAvatar();
          if (avatar) {
            const showRider = cameraMode === 'third' || camPose.showRiderInFirstPerson;
            avatar.update(dt, time, {
              x: camPose.riderAnchorPos.x,
              footY: camPose.riderAnchorPos.y - 0.34,
              z: camPose.riderAnchorPos.z,
              yaw: camPose.yaw,
              pitch: camPose.pitch,
              speed: Math.abs(camPose.speed),
              walkCycle,
              walkWeight: 0,
              posture: 'drive',
              cameraMode,
              hidden: !showRider,
            });
          }

          const targetFov = fovOverride ?? (cameraMode === 'third' ? 68 : 70);
          const fov = damp(camera.fov, targetFov, 9, dt);
          if (Math.abs(camera.fov - fov) > 0.001) {
            camera.fov = fov;
            camera.updateProjectionMatrix();
          }
        }
        updateInteractionTarget();
        return;
      }

      if (vehicleSystem) {
        vehicleSystem.update(dt, { throttle: 0, steer: 0 }, undefined, envNightWeight);
      }

      if (windowVault) {
        windowVault.elapsed += dt;
        const u = clamp(windowVault.elapsed / windowVault.duration, 0, 1);
        const s = u * u * (3 - 2 * u);
        const hop = Math.sin(u * Math.PI) * 0.42;
        pos.x = T.MathUtils.lerp(windowVault.fromX, windowVault.toX, s);
        pos.y = T.MathUtils.lerp(windowVault.fromZ, windowVault.toZ, s);
        footY = T.MathUtils.lerp(windowVault.fromFootY, windowVault.toFootY, s) + hop;
        eyeY = footY + PLAYER_SEAT.standEyeY;
        yaw = targetYaw = T.MathUtils.lerp(windowVault.fromYaw, windowVault.toYaw, s);
        pitch = damp(pitch, clamp(targetPitch, -0.45, 0.35), 14, dt);
        roll = damp(roll, 0, 12, dt);
        applySharedCameraPose(dt, pos.x, eyeY, pos.y, pitch, yaw, roll);
        syncPlayerAvatar(dt, time, false);
        if (u >= 1) {
          const endFoot = windowVault.toFootY;
          windowVault = null;
          footY = resolveGroundBelow(pos.x, pos.y, endFoot, true);
          constrainPosition(pos, footY, footY + PLAYER_SEAT.standEyeY, doors, floorNav, false, vehicleSystem);
          footY = resolveGroundBelow(pos.x, pos.y, footY, true);
          eyeY = footY + PLAYER_SEAT.standEyeY;
          grounded = true;
          verticalVel = 0;
          audio.playStep(2.6, true);
        }
        updateInteractionTarget();
        return;
      }

      if (activeArc) {
        if (dragging) {
          activeArc = null;
        } else {
          activeArc.elapsed += dt;
          const sample = sampleCameraArc(activeArc.elapsed, activeArc.trajectory, camera.aspect, false);
          pos.set(sample.x, sample.z);
          eyeY = sample.y;
          footY = Math.max(grade, eyeY - PLAYER_SEAT.standEyeY);
          yaw = targetYaw = sample.yaw;
          pitch = targetPitch = sample.pitch;
          roll = damp(roll, 0, 12, dt);
          camera.position.set(sample.x, sample.y, sample.z);
          camera.rotation.set(sample.pitch, sample.yaw, roll, 'YXZ');
          if (Math.abs(camera.fov - sample.fov) > 0.001) {
            camera.fov = sample.fov;
            camera.updateProjectionMatrix();
          }
          syncPlayerAvatar(dt, time, cameraMode === 'first');
          if (sample.u >= 1) {
            const finished = activeArc;
            activeArc = null;
            if (finished.kind === 'land') {
              const end = finished.trajectory.endPose;
              overviewReturnPose = null;
              overviewAnchor = null;
              flyMode = false;
              document.body.classList.remove('fly-mode');
              seated = Boolean(end.seated);
              seatTransition = seated ? 0 : 1;
              pos.set(end.x, end.z);
              eyeY = end.y;
              footY = seated ? 0 : resolveGroundBelow(pos.x, pos.y, Math.max(grade, end.y - PLAYER_SEAT.standEyeY), true);
              grounded = true;
              verticalVel = 0;
              velocity.set(0, 0);
              flyVelocity.set(0, 0, 0);
              yaw = targetYaw = end.yaw;
              pitch = targetPitch = end.pitch;
              applySharedCameraPose(dt, pos.x, eyeY, pos.y, pitch, yaw, 0);
              camera.fov = end.fov;
              camera.updateProjectionMatrix();
              syncPostureButton();
              emitModeChange();
              syncPlayerAvatar(dt, time, false);
            }
          }
          updateInteractionTarget();
          return;
        }
      }

      yaw = damp(yaw, targetYaw, 22, dt);
      pitch = damp(pitch, targetPitch, 22, dt);

      const shiftHeld = Boolean(isDown('ShiftLeft') || isDown('ShiftRight'));
      const spaceHeld = Boolean(isDown('Space'));
      const targetStand = seated && !flyMode ? 0 : 1;
      const prevTransition = seatTransition;
      seatTransition = damp(seatTransition, targetStand, 6.8, dt);
      let pondSplashImpulse = 0;

      if (flyMode) {
        if (isSwimming) {
          isSwimming = false;
          swimSubmerged = false;
          emitSwimStateEvent(false, false, 0, true);
          emitModeChange();
        }
        // Strictly horizontal WASD along camera yaw ONLY (pitch never alters altitude!)
        const forward = isDown('KeyW') - isDown('KeyS') + (joyActive ? joyY : 0);
        const strafe = isDown('KeyD') - isDown('KeyA') + (joyActive ? joyX : 0);
        // Altitude ONLY controlled by Space (steady up) and Shift+Space (steady down)
        const vertical = spaceHeld ? (shiftHeld ? -1 : 1) : 0;

        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        const moveX = -sinY * forward + cosY * strafe;
        const moveZ = -cosY * forward - sinY * strafe;

        // Avoid Shift+Space triggering temporary Shift horizontal boost while descending
        const shiftSprint = shiftHeld && !spaceHeld;
        const baseFlySpeed = 11.5 * speedMultiplier;
        const flySpeed =
          boostMode && shiftSprint
            ? baseFlySpeed * 3.8
            : boostMode || shiftSprint
              ? baseFlySpeed * 3.0
              : baseFlySpeed;
        // Shift+Space descends at uniform steady speed; persistent boost speeds up climb cleanly
        const baseVert = vertical < 0 ? FLY_VERTICAL_SPEED : boostMode ? FLY_VERTICAL_SPEED * 2.0 : FLY_VERTICAL_SPEED;
        const vertSpeed = baseVert * speedMultiplier;

        const horizLen = Math.hypot(moveX, moveZ);
        const normX = horizLen > 1 ? moveX / horizLen : moveX;
        const normZ = horizLen > 1 ? moveZ / horizLen : moveZ;

        desiredFlyVel.set(normX * flySpeed, vertical * vertSpeed, normZ * flySpeed);
        const movingHoriz = Math.hypot(desiredFlyVel.x, desiredFlyVel.z) > 0.01;
        const hAlpha = 1 - Math.exp(-dt * (movingHoriz ? 9.5 : 11.5));
        flyVelocity.x = T.MathUtils.lerp(flyVelocity.x, desiredFlyVel.x, hAlpha);
        flyVelocity.z = T.MathUtils.lerp(flyVelocity.z, desiredFlyVel.z, hAlpha);
        // Crisp uniform vertical velocity (zero unwanted drift after releasing Space)
        const vAlpha = 1 - Math.exp(-dt * (vertical !== 0 ? 18 : 22));
        flyVelocity.y = T.MathUtils.lerp(flyVelocity.y, desiredFlyVel.y, vAlpha);
        if (vertical === 0 && Math.abs(flyVelocity.y) < 0.02) flyVelocity.y = 0;

        prevPos.copy(pos);
        const totalDist = Math.hypot(flyVelocity.x, flyVelocity.y, flyVelocity.z) * dt;
        const steps = Math.max(1, Math.ceil(totalDist / (globalAllowNoclip ? 0.5 : 0.14)));
        let curFootY = eyeY - PLAYER_SEAT.standEyeY;
        for (let i = 0; i < steps; i++) {
          const prevSubX = pos.x;
          const prevSubZ = pos.y;
          const prevSubFootY = curFootY;
          const candX = prevSubX + (flyVelocity.x * dt) / steps;
          const candZ = prevSubZ + (flyVelocity.z * dt) / steps;
          const candFootY = prevSubFootY + (flyVelocity.y * dt) / steps;
          if (globalAllowNoclip) {
            pos.set(candX, candZ);
            curFootY = clamp(candFootY, grade - 12, 160 - PLAYER_SEAT.standEyeY);
          } else {
            updateTrackedPlayerPose(candX, candFootY, candZ);
            const res3d = resolveCampus3DCollision(
              { x: candX, footY: candFootY, z: candZ },
              { x: prevSubX, footY: prevSubFootY, z: prevSubZ },
              PLAYER_SEAT.radius,
              1.66,
              { flying: true },
            );
            pos.set(res3d.x, res3d.z);
            const minFoot = resolveMinFlyFootY(pos.x, pos.y, prevSubFootY);
            const ceilFootMax = resolveCeilingFootMaxY(pos.x, pos.y, prevSubFootY);
            const maxFoot = ceilFootMax !== null ? Math.max(minFoot, ceilFootMax) : 120 - PLAYER_SEAT.standEyeY;
            curFootY = clamp(res3d.footY, minFoot, maxFoot);
            constrainPosition(pos, curFootY, curFootY + PLAYER_SEAT.standEyeY, doors, floorNav, true, vehicleSystem);
          }
        }
        footY = curFootY;
        visualFootY = footY;
        eyeY = footY + PLAYER_SEAT.standEyeY;

        lastMovedSpeed = pos.distanceTo(prevPos) / Math.max(dt, 0.0001);
        grounded = false;
        verticalVel = 0;
        velocity.set(0, 0);
        walkWeight = damp(walkWeight, 0, 12, dt);
        roll = damp(roll, clamp((yaw - targetYaw) * 0.06, -0.04, 0.04) - 0.014 * strafe, 9, dt);

        applySharedCameraPose(dt, pos.x, eyeY, pos.y, pitch, yaw, roll);
      } else if (seated) {
        if (isSwimming) {
          isSwimming = false;
          swimSubmerged = false;
          emitSwimStateEvent(false, false, 0, true);
        }
        // Smoothly glide back onto the window-side seat
        pos.x = damp(pos.x, PLAYER_SEAT.seatEyeX, 6.5, dt);
        pos.y = damp(pos.y, PLAYER_SEAT.seatEyeZ, 6.5, dt);
        footY = 0;
        visualFootY = 0;
        lastMovedSpeed = 0;
        grounded = true;
        verticalVel = 0;
        velocity.set(0, 0);
        walkWeight = damp(walkWeight, 0, 12, dt);
        const breath = 0.0032 * Math.sin(time * 1.55);
        eyeY = damp(eyeY, PLAYER_SEAT.seatEyeY + breath, 12, dt);
        roll = damp(roll, clamp((yaw - targetYaw) * 0.05, -0.03, 0.03), 10, dt);
        applySharedCameraPose(dt, pos.x, eyeY, pos.y, pitch + breath * 0.35, yaw, roll);
      } else {
        // During initial rise out of chair, glide smoothly from desk seat into the adjacent aisle
        if (prevTransition < 0.72) {
          pos.x = damp(pos.x, PLAYER_SEAT.standX, 7.5, dt);
          pos.y = damp(pos.y, PLAYER_SEAT.standZ, 7.5, dt);
        }

        const forward = isDown('KeyW') - isDown('KeyS') + (joyActive ? joyY : 0);
        const strafe = isDown('KeyD') - isDown('KeyA') + (joyActive ? joyX : 0);
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);

        const waterSample = getPondWaterSample(pos.x, pos.y, footY);
        const shouldSwim =
          !globalAllowNoclip &&
          Boolean(
            waterSample &&
              (isSwimming ||
                footY <= waterSample.surfaceY - 0.34 ||
                (!grounded && verticalVel < 0.2 && footY <= waterSample.surfaceY - 0.14)),
          );

        if (shouldSwim && waterSample) {
          if (!isSwimming) {
            isSwimming = true;
            grounded = false;
            stairClimbWeight = 0;
            pondSplashImpulse = clamp(Math.abs(verticalVel) * 0.25 + 0.9, 0.9, 1.8);
            verticalVel *= 0.35;
            emitModeChange();
          }

          const swimUp = spaceHeld || virtualSwimUp;
          const swimDown = shiftHeld || virtualSwimDown;
          swimDiveWeight = damp(swimDiveWeight, swimDown && !swimUp ? 1 : 0, 7.5, dt);
          const swimEyeOffset = T.MathUtils.lerp(PLAYER_SEAT.standEyeY, 0.64, swimDiveWeight);
          const swimPace = (swimDown || boostMode ? 4.8 : 3.25) * speedMultiplier;
          desiredVel.set(strafe * cosY - forward * sinY, -forward * cosY - strafe * sinY);
          if (desiredVel.lengthSq() > 1) desiredVel.normalize();
          desiredVel.multiplyScalar(swimPace);
          velocity.lerp(desiredVel, 1 - Math.exp(-dt * (desiredVel.lengthSq() > 0.01 ? 5.2 : 3.6)));

          const surfaceEquilibriumFootY = Math.max(waterSample.bedY, waterSample.surfaceY - 1.12);
          let targetVertVel = (surfaceEquilibriumFootY - footY) * 4.2;
          if (swimDown && !swimUp) {
            targetVertVel = -2.25;
          } else if (swimUp) {
            targetVertVel = 2.45;
          } else {
            targetVertVel = clamp(targetVertVel, -1.75, 2.35);
          }
          verticalVel = damp(verticalVel, targetVertVel, 8.5, dt);

          prevPos.copy(pos);
          const steps = Math.max(1, Math.ceil((velocity.length() * dt) / 0.12));
          for (let i = 0; i < steps; i++) {
            const prevSubX = pos.x;
            const prevSubZ = pos.y;
            pos.addScaledVector(velocity, dt / steps);
            footY += (verticalVel * dt) / steps;
            const liveWater = getPondWaterSample(pos.x, pos.y, footY);
            const floorLimit = liveWater ? liveWater.bedY : resolveGroundBelow(pos.x, pos.y, footY, true);
            if (footY < floorLimit) {
              footY = floorLimit;
              if (verticalVel < 0) verticalVel = 0;
            }
            const maxSwimFootY = waterSample.surfaceY - 0.65;
            if (!swimUp && footY > maxSwimFootY) {
              footY = maxSwimFootY;
            }
            updateTrackedPlayerPose(pos.x, footY, pos.y);
            const res3d = resolveCampus3DCollision(
              { x: pos.x, footY, z: pos.y },
              { x: prevSubX, footY, z: prevSubZ },
              PLAYER_SEAT.radius,
              1.66,
              { flying: false },
            );
            pos.set(res3d.x, res3d.z);
            constrainPosition(pos, footY, footY + swimEyeOffset, doors, floorNav, false, vehicleSystem);
          }

          // Smooth climb-out onto shore / Z-walkway / arch bridge when pressing Space or wading onto dry edge
          const afterWater = getPondWaterSample(pos.x, pos.y, footY);
          let exitedWater = false;
          if (!afterWater) {
            const dryY = resolveGroundBelow(pos.x, pos.y, Math.max(grade, footY + 0.45), true);
            footY = dryY;
            exitedWater = true;
          } else if (swimUp && afterWater.shoreDist < 1.05 && footY >= afterWater.surfaceY - 1.38) {
            // Probe short step forward (or toward closest bank/deck) to smoothly hop up onto the bank or Z-walkway
            const dirX = desiredVel.lengthSq() > 0.04 ? desiredVel.x / desiredVel.length() : -sinY;
            const dirZ = desiredVel.lengthSq() > 0.04 ? desiredVel.y / desiredVel.length() : -cosY;
            for (const stepDist of [0.65, 1.05, 1.38]) {
              const probeX = pos.x + dirX * stepDist;
              const probeZ = pos.y + dirZ * stepDist;
              const wCheck = getPondWaterSample(probeX, probeZ, footY + 0.85);
              if (!wCheck) {
                const dryFloor = resolveGroundBelow(probeX, probeZ, POND_WATER_Y + 0.6, true);
                if (dryFloor >= POND_WATER_Y - 0.1 && dryFloor <= POND_WATER_Y + 1.05) {
                  pos.set(probeX, probeZ);
                  footY = dryFloor;
                  exitedWater = true;
                  break;
                }
              }
            }
          }

          if (exitedWater) {
            isSwimming = false;
            swimSubmerged = false;
            swimDiveWeight = 0;
            grounded = true;
            verticalVel = 0;
            visualFootY = footY;
            pondSplashImpulse = 1.05;
            audio.playStep(2.2, true);
            emitSwimStateEvent(false, false, 0, true);
            emitModeChange();
          } else {
            const swimMoved = pos.distanceTo(prevPos);
            const swimSpeed = swimMoved / Math.max(dt, 0.0001);
            lastMovedSpeed = swimSpeed;
            swimCycle += dt * (2.6 + swimSpeed * 1.45);
            walkWeight = damp(walkWeight, clamp(swimSpeed / 2.2, 0.15, 1.0), 8, dt);
            visualFootY = footY;
            const buoyBob = Math.sin(time * 2.15) * 0.032 + Math.sin(swimCycle * 2) * 0.014 * walkWeight;
            const targetSwimEyeY = footY + swimEyeOffset + buoyBob;
            eyeY = damp(eyeY, targetSwimEyeY, 14, dt);
            roll = damp(roll, clamp((yaw - targetYaw) * 0.09, -0.05, 0.05) - 0.018 * strafe, 8, dt);
            applySharedCameraPose(
              dt,
              pos.x,
              eyeY,
              pos.y,
              pitch + Math.sin(swimCycle * 2) * 0.006 * walkWeight,
              yaw,
              roll,
            );
          }
        } else {
          if (isSwimming) {
            isSwimming = false;
            swimSubmerged = false;
            swimDiveWeight = 0;
            emitSwimStateEvent(false, false, 0, true);
            emitModeChange();
          }

          const outdoors = footY < -0.1 || Math.abs(pos.x) > 7.5;
          const baseWalk = outdoors ? 2.45 : 1.75;
          const stairPaceFactor =
            stairClimbWeight > 0.1 ? (stairClimbDir > 0 ? 0.88 : stairClimbDir < 0 ? 0.94 : 1.0) : 1.0;
          const pace =
            (boostMode && shiftHeld
              ? outdoors
                ? 9.2
                : 5.4
              : boostMode || shiftHeld
                ? outdoors
                  ? 6.8
                  : 4.4
                : baseWalk) *
            stairPaceFactor *
            speedMultiplier;

          desiredVel.set(strafe * cosY - forward * sinY, -forward * cosY - strafe * sinY);
          if (desiredVel.lengthSq() > 1) desiredVel.normalize();
          desiredVel.multiplyScalar(pace * clamp(seatTransition * 1.4, 0, 1));

          velocity.lerp(desiredVel, 1 - Math.exp(-dt * (desiredVel.lengthSq() > 0.01 ? 10 : 14)));
          prevPos.copy(pos);
          const prevFrameFootY = footY;
          const steps = Math.max(1, Math.ceil((velocity.length() * dt) / 0.12));
          for (let i = 0; i < steps; i++) {
            const prevSubX = pos.x;
            const prevSubZ = pos.y;
            const prevSubFootY = footY;
            pos.addScaledVector(velocity, dt / steps);
            if (grounded) {
              const candFloor = resolveGroundBelow(pos.x, pos.y, footY, true);
              if (candFloor >= footY - 0.58 && candFloor <= footY + 0.62) {
                footY = candFloor;
              }
            }
            if (seatTransition > 0.62 && !globalAllowNoclip) {
              updateTrackedPlayerPose(pos.x, footY, pos.y);
              const res3d = resolveCampus3DCollision(
                { x: pos.x, footY, z: pos.y },
                { x: prevSubX, footY: prevSubFootY, z: prevSubZ },
                PLAYER_SEAT.radius,
                1.66,
                { flying: false },
              );
              pos.set(res3d.x, res3d.z);
              constrainPosition(pos, footY, footY + PLAYER_SEAT.standEyeY, doors, floorNav, false, vehicleSystem);
            }
            if (grounded) {
              const nextFloor = resolveGroundBelow(pos.x, pos.y, footY, true);
              if (nextFloor < footY - 0.62) {
                // Stepped off a ledge/balcony -> enter real gravitational fall
                grounded = false;
                verticalVel = 0;
              } else {
                footY = nextFloor;
              }
            }
          }

          // Track stair slope & smooth visual riser steps without foot snagging or discrete step snapping
          const frameFloorDelta = footY - prevFrameFootY;
          const onStepSlope = grounded && Math.abs(frameFloorDelta) > 0.004 && Math.abs(frameFloorDelta) < 0.64;
          stairClimbWeight = damp(stairClimbWeight, onStepSlope ? 1 : 0, onStepSlope ? 12 : 7, dt);
          if (onStepSlope) {
            stairClimbDir = frameFloorDelta > 0 ? 1 : -1;
          } else if (stairClimbWeight < 0.08) {
            stairClimbDir = 0;
          }

          // Vertical jump & gravitational free-fall integration
          if (!grounded) {
            const prevFootY = footY;
            verticalVel = Math.max(verticalVel - GRAVITY * dt, -40);
            footY += verticalVel * dt;

            // Prevent head-clipping into indoor ceilings when jumping
            if (verticalVel > 0 && !globalAllowNoclip) {
              const ceilMax = resolveCeilingFootMaxY(pos.x, pos.y, prevFootY);
              if (ceilMax !== null && footY > ceilMax) {
                footY = ceilMax;
                verticalVel = 0;
              }
            }

            if (!globalAllowNoclip) {
              updateTrackedPlayerPose(pos.x, footY, pos.y);
              const airRes3d = resolveCampus3DCollision(
                { x: pos.x, footY, z: pos.y },
                { x: pos.x, footY: prevFootY, z: pos.y },
                PLAYER_SEAT.radius,
                1.66,
                { flying: false },
              );
              pos.set(airRes3d.x, airRes3d.z);
              if (airRes3d.hitVertical && airRes3d.groundedY === null && verticalVel > 0) {
                footY = airRes3d.footY;
                verticalVel = 0;
              } else if (airRes3d.groundedY !== null && verticalVel <= 0 && footY <= airRes3d.groundedY + 0.02) {
                footY = airRes3d.groundedY;
              }
            }

            if (verticalVel <= 0) {
              const midFootY = (prevFootY + footY) * 0.5;
              const groundMid = resolveGroundBelow(pos.x, pos.y, midFootY, false);
              const groundNow = resolveGroundBelow(pos.x, pos.y, footY, false);
              const catchFloor = groundMid <= prevFootY + 0.3 && groundMid >= footY ? groundMid : groundNow;
              const jumpWater = getPondWaterSample(pos.x, pos.y, footY);
              if (jumpWater && footY <= jumpWater.surfaceY - 0.14) {
                isSwimming = true;
                grounded = false;
                visualFootY = footY;
                pondSplashImpulse = clamp(Math.abs(verticalVel) * 0.28 + 0.9, 0.95, 1.85);
                verticalVel *= 0.32;
                emitModeChange();
              } else if (footY <= catchFloor) {
                const impact = Math.abs(verticalVel);
                footY = catchFloor;
                visualFootY = catchFloor;
                verticalVel = 0;
                grounded = true;
                if (!globalAllowNoclip) {
                  constrainPosition(pos, footY, footY + PLAYER_SEAT.standEyeY, doors, floorNav, false, vehicleSystem);
                }
                if (impact > 2.2) {
                  audio.playStep(Math.min(impact, 7.5), footY < -0.1 || pos.x > ROOM.halfW + 0.15);
                }
              }
            }
          }

          if (!isSwimming) {
            if (!grounded || Math.abs(visualFootY - footY) > 0.65) {
              visualFootY = footY;
            } else {
              visualFootY = damp(visualFootY, footY, stairClimbWeight > 0.15 ? 16 : 24, dt);
            }

            const moved = pos.distanceTo(prevPos);
            const speed = moved / Math.max(dt, 0.0001);
            lastMovedSpeed = speed;
            const stride = stairClimbWeight > 0.2 ? 0.54 + 0.05 * speed : 0.64 + 0.07 * speed;
            const prevStepIdx = Math.floor(walkCycle / Math.PI);
            if (grounded) {
              walkCycle += (moved * Math.PI) / stride;
              if (Math.floor(walkCycle / Math.PI) !== prevStepIdx && speed > 0.25) {
                audio.playStep(speed, outdoors || pos.x > ROOM.halfW + 0.15);
              }
            }

            walkWeight = damp(walkWeight, grounded ? clamp(speed / 1.72, 0, 1.3) : 0, 11, dt);
            const shift = Math.sin(walkCycle);
            const bob = -Math.cos(walkCycle * 2);
            const stairStepBob = stairClimbWeight * Math.sin(walkCycle * 2) * 0.014 * clamp(walkWeight, 0, 1);
            const sway =
              cameraMode === 'first'
                ? walkWeight * 0.032 * shift + (grounded ? 0.0018 * Math.sin(time * 1.3) : 0)
                : 0;
            const breath = grounded ? 0.0036 * Math.sin(time * 1.7) : 0;
            const targetEyeY =
              visualFootY +
              T.MathUtils.lerp(PLAYER_SEAT.seatEyeY, PLAYER_SEAT.standEyeY, seatTransition) +
              walkWeight * (bob * 0.024 + Math.sin(walkCycle * 4) * 0.0035) +
              stairStepBob +
              breath;
            // Direct physics eyeY while airborne so jump arc & gravitational free-fall feel razor-sharp
            eyeY = grounded ? damp(eyeY, targetEyeY, stairClimbWeight > 0.15 ? 18 : 24, dt) : footY + PLAYER_SEAT.standEyeY;
            roll = damp(
              roll,
              clamp((yaw - targetYaw) * 0.075, -0.042, 0.042) - 0.011 * strafe - 0.012 * walkWeight * shift,
              11,
              dt,
            );

            applySharedCameraPose(
              dt,
              pos.x + cosY * sway,
              eyeY,
              pos.y - sinY * sway,
              pitch + walkWeight * (bob * 0.0048) + stairClimbWeight * 0.006 * stairClimbDir + breath * 0.35,
              yaw + 0.006 * shift * walkWeight,
              roll + 0.0014 * Math.cos(time * 0.85),
            );
          }
        }
      }

      // Pond ripples/splashes, underwater light filter, 1P paddle arms & decoupled swim events
      const camWaterSample = getPondWaterSample(camera.position.x, camera.position.z, footY);
      const camSubDepth =
        camWaterSample && !onJettyDeck(camera.position.x, camera.position.z)
          ? clamp((POND_WATER_Y + 0.03 - camera.position.y) / 0.45, 0, 1)
          : 0;
      const submergedNow = Boolean(isSwimming && camSubDepth > 0.06);
      if (submergedNow !== swimSubmerged) {
        swimSubmerged = submergedNow;
        emitModeChange();
      }
      setUnderwaterTint(camSubDepth);
      updateFirstPersonSwimArms(isSwimming, swimCycle, lastMovedSpeed);
      updatePondSwimEffects(dt, camera.parent ?? getBuildingInteractionsSceneRoot(), {
        swimming: isSwimming,
        submerged: swimSubmerged,
        x: pos.x,
        z: pos.y,
        speed: lastMovedSpeed,
        splashImpulse: pondSplashImpulse,
      });
      emitSwimStateEvent(isSwimming, swimSubmerged, isSwimming ? lastMovedSpeed : 0);

      syncPlayerAvatar(dt, time, false);

      const nowAirborne = computeAirborne();
      if (nowAirborne !== lastAirborne) {
        emitModeChange();
      }

      const targetFov =
        fovOverride ??
        (flyMode
          ? 68
          : seated
            ? PLAYER_SEAT.fov
            : Math.abs(pos.x) > 7.5 || Math.abs(pos.y) > 8.5 || footY < -0.1 || footY > 2.2
              ? 68
              : REAR_VIEW.fov);
      const fov = damp(camera.fov, targetFov, 9, dt);
      if (Math.abs(camera.fov - fov) > 0.001) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      updateInteractionTarget();
    },
    standUp,
    sitDown,
    isSeated: () => seated,
    setFlyMode,
    getFlyMode: () => flyMode,
    setBoostMode,
    getBoostMode: () => boostMode,
    getCameraMode: () => cameraMode,
    setCameraMode,
    toggleCameraMode,
    onCameraModeChange(cb) {
      cameraModeListeners.add(cb);
      return () => {
        cameraModeListeners.delete(cb);
      };
    },
    setAllowNoclip,
    isAllowNoclip,
    setSpeedMultiplier(multiplier: number) {
      speedMultiplier = Number.isFinite(multiplier) ? clamp(multiplier, 0.25, 8) : 1;
    },
    getSpeedMultiplier: () => speedMultiplier,
    setFovOverride(fov: number | null) {
      fovOverride = typeof fov === 'number' && Number.isFinite(fov) ? clamp(fov, 25, 115) : null;
      if (fovOverride !== null) {
        camera.fov = fovOverride;
        camera.updateProjectionMatrix();
      }
    },
    getFovOverride: () => fovOverride,
    setVehicleSystem(system: VehicleSystem | null) {
      vehicleSystem = system;
    },
    setNightWeight(nightWeight: number) {
      envNightWeight = Number.isFinite(nightWeight) ? clamp(nightWeight, 0, 1) : 0;
    },
    getVehicleState() {
      const v = vehicleSystem?.getMountedVehicle();
      return v ? { mounted: true, kind: v.kind, label: v.spec.label, speed: +v.speed.toFixed(2) } : { mounted: false };
    },
    exitVehicle: exitMountedVehicle,
    attachPlayerAvatar(avatar) {
      const prevDefault = getDefaultPlayerAvatar();
      if (avatar && prevDefault && prevDefault !== avatar) {
        prevDefault.setVisible(false);
      } else if (!avatar && prevDefault) {
        prevDefault.setVisible(true);
      }
      explicitAvatar = avatar;
    },
    setAvatarPostureOverride(posture) {
      avatarPostureOverride = posture;
    },
    landToGround,
    enterOverview,
    toggleMute,
    getMovementModes,
    onMovementModeChange(cb) {
      modeListeners.add(cb);
      return () => {
        modeListeners.delete(cb);
      };
    },
    getPosition: () => new T.Vector3(pos.x, eyeY, pos.y),
    getAngles: () => ({ yaw, pitch }),
    getCameraState,
    setFloorNav(provider) {
      floorNav = provider;
    },
    setPose(
      x: number,
      z: number,
      newYaw: number,
      newPitch: number,
      isSeat = false,
      explicitEyeY?: number,
      explicitFly?: boolean,
      explicitFov?: number | null,
    ) {
      if (vehicleSystem?.isMounted()) {
        vehicleSystem.exitVehicle();
      }
      activeArc = null;
      windowVault = null;
      overviewReturnPose = null;
      overviewAnchor = null;
      seated = isSeat;
      if (typeof explicitFly === 'boolean') {
        flyMode = isSeat ? false : explicitFly;
        document.body.classList.toggle('fly-mode', flyMode);
      } else if (isSeat) {
        flyMode = false;
        document.body.classList.remove('fly-mode');
      }
      resetInput();
      seatTransition = isSeat ? 0 : 1;
      pos.set(x, z);
      if (!globalAllowNoclip) {
        clampToOuterRoadBoundary(pos, PLAYER_SEAT.radius);
      }
      const refFoot =
        typeof explicitEyeY === 'number' && Number.isFinite(explicitEyeY)
          ? explicitEyeY - PLAYER_SEAT.standEyeY
          : grade;
      updateTrackedPlayerPose(pos.x, refFoot, pos.y);
      isSwimming = false;
      swimSubmerged = false;
      swimDiveWeight = 0;
      stairClimbWeight = 0;
      stairClimbDir = 0;
      setUnderwaterTint(0);
      emitSwimStateEvent(false, false, 0, true);
      footY = isSeat ? 0 : flyMode ? refFoot : resolveGroundBelow(pos.x, pos.y, refFoot, true);
      if (!isSeat && !flyMode && !globalAllowNoclip) {
        updateTrackedPlayerPose(pos.x, footY, pos.y);
        const res3d = resolveCampus3DCollision(
          { x: pos.x, footY, z: pos.y },
          { x: pos.x, footY, z: pos.y },
          PLAYER_SEAT.radius,
          1.66,
          { flying: false },
        );
        pos.set(res3d.x, res3d.z);
        constrainPosition(pos, footY, footY + PLAYER_SEAT.standEyeY, doors, floorNav, false, vehicleSystem);
        footY = resolveGroundBelow(pos.x, pos.y, footY, true);
      }
      visualFootY = footY;
      grounded = !flyMode;
      verticalVel = 0;
      yaw = targetYaw = newYaw;
      const maxPitch = flyMode ? 1.48 : 1.25;
      const minPitch = flyMode ? -1.48 : -1.28;
      pitch = targetPitch = clamp(newPitch, minPitch, maxPitch);
      roll = 0;
      walkWeight = 0;
      lastMovedSpeed = 0;
      if (isSeat) {
        eyeY = PLAYER_SEAT.seatEyeY;
      } else if (flyMode && typeof explicitEyeY === 'number' && Number.isFinite(explicitEyeY)) {
        if (globalAllowNoclip) {
          eyeY = clamp(explicitEyeY, grade - 12, 160);
        } else {
          const minFloor = resolveMinFlyFootY(pos.x, pos.y, refFoot);
          const minY = minFloor + (minFloor < grade - 0.5 ? 0.12 : 0.45) + PLAYER_SEAT.standEyeY;
          eyeY = clamp(explicitEyeY, minY, 120);
          footY = eyeY - PLAYER_SEAT.standEyeY;
        }
      } else {
        eyeY = PLAYER_SEAT.standEyeY + footY;
      }
      if (typeof explicitFov === 'number' && Number.isFinite(explicitFov)) {
        fovOverride = clamp(explicitFov, 25, 115);
      } else if (explicitFov === null) {
        fovOverride = null;
      }
      camera.fov =
        fovOverride ??
        (flyMode
          ? 68
          : seated
            ? PLAYER_SEAT.fov
            : footY < -0.1 || footY > 2.2
              ? 68
              : REAR_VIEW.fov);
      camera.updateProjectionMatrix();
      applySharedCameraPose(0.016, pos.x, eyeY, pos.y, pitch, yaw, 0);
      syncPlayerAvatar(0.016, 0, false);
      syncPostureButton();
      updateInteractionTarget();
      emitModeChange();
    },
    setPaused(nextPaused: boolean) {
      paused = nextPaused;
      if (paused) {
        resetInput();
        if (document.pointerLockElement === canvas) {
          document.exitPointerLock?.();
        }
      }
    },
    triggerLookedTarget: toggleTarget,
  };
}
