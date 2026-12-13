import * as T from 'three';
import type { ClassroomAudio } from './audio';
import { PLAYER_SEAT, REAR_VIEW, ROOM } from './constants';
import type { DoorController } from './doors';
import { staticObstacles, type StaticObstacle } from './parts';
import {
  queryBuildingInteraction,
  triggerBuildingInteraction,
  updateBuildingInteractions,
  type BuildingInteractionHit,
} from './buildingInteractions';
import { resolveCharacterCollision } from './characterCollision';
import { clampToOuterRoadBoundary, grade, shoreLimit, siteLevel, unlocate } from './site';
import { BUILDING_FLOORS, BUILDING_STOREY_H, getBuildingObstacles, sampleBuildingFloorY } from './teachingBuildings';
import {
  computeOverviewPose,
  createSweepingArcTrajectory,
  sampleCameraArc,
  type CameraArcPose,
  type CameraArcTrajectory,
} from '../worlds/school/opening';

const { clamp, damp } = T.MathUtils;

const GRAVITY = 13.8; // m/s^2 natural gravity for jump & V-toggle free-fall
const JUMP_VELOCITY = 5.45; // m/s -> ~1.07m apex, ~0.79s airtime
const FLY_VERTICAL_SPEED = 8.5; // m/s steady climb/descent speed

export interface MovementModes {
  fly: boolean;
  boost: boolean;
  seated: boolean;
  muted: boolean;
  airborne: boolean;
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
}

export interface FloorNavProvider {
  sampleFloorY: (x: number, z: number, currentFootY: number) => number | null;
  getObstacles?: (x: number, z: number, currentFootY: number) => readonly StaticObstacle[];
}

export interface ControlsAPI {
  update: (dt: number, time: number) => void;
  standUp: () => void;
  sitDown: () => void;
  isSeated: () => boolean;
  setFlyMode: (on: boolean) => void;
  getFlyMode: () => boolean;
  setBoostMode: (on: boolean) => void;
  getBoostMode: () => boolean;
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
  ) => void;
  setPaused: (paused: boolean) => void;
  triggerLookedTarget: () => string | null;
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
): void {
  const r = PLAYER_SEAT.radius;
  clampToOuterRoadBoundary(pos, r);
  const boundaries = shoreLimit(pos);
  const floorObs = floorNav?.getObstacles ? floorNav.getObstacles(pos.x, pos.y, currentFootY) : undefined;
  const applyGroundObstacles = currentFootY < 2.6;
  const applyFirstFloorDoors = currentFootY < 2.4;

  // Two solver iterations prevent corner tunneling when sliding along desk + wall + human figures simultaneously
  for (let iter = 0; iter < 2; iter++) {
    if (applyGroundObstacles) {
      for (const obs of staticObstacles) {
        pushCircleOutOfObstacle(pos, r, obs);
      }
    }
    if (floorObs) {
      for (const obs of floorObs) {
        pushCircleOutOfObstacle(pos, r, obs);
      }
    }

    for (const [[ax, az], [bx, bz]] of boundaries) {
      pushCircleOutOfSegment(pos, r, ax, az, bx, bz, 0.095);
    }
    // Live dynamic door leaf collision (driven by exact same door.angle as 3D hinge!)
    if (applyFirstFloorDoors) {
      for (const door of doors) {
        const [ax, az, bx, bz] = door.getLeafSegment();
        pushCircleOutOfSegment(pos, r, ax, az, bx, bz, 0.045);
      }
    }
    const charRes = resolveCharacterCollision(pos.x, pos.y, currentFootY, currentEyeY, r);
    if (charRes.hit) {
      pos.x = charRes.x;
      pos.y = charRes.z;
    }
    clampToOuterRoadBoundary(pos, r);
  }
}

const defaultFloorNav: FloorNavProvider = {
  sampleFloorY: sampleBuildingFloorY,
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
  let eyeY: number = PLAYER_SEAT.seatEyeY;
  let roll = 0;
  let walkCycle = 0;
  let walkWeight = 0;
  const modeListeners = new Set<(state: MovementModes) => void>();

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
    if (seated || grounded) return false;
    const groundY = resolveGroundBelow(pos.x, pos.y, footY, false);
    return footY - groundY > 0.18;
  };

  const getMovementModes = (): MovementModes => ({
    fly: flyMode,
    boost: boostMode,
    seated,
    muted: audio.isMuted,
    airborne: computeAirborne(),
  });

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

  let dragging = false;
  let paused = false;
  let dragDistance = 0;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let hasInteracted = false;

  // Touch joystick state
  let joyActive = false;
  let joyId = -1;
  let joyX = 0;
  let joyY = 0;
  let lookTouchId = -1;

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
    | { kind: 'seat'; distance: number }
    | null;
  let currentTarget: ActiveTarget = null;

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
      footY = Math.max(grade, eyeY - PLAYER_SEAT.standEyeY);
      const groundBelow = resolveGroundBelow(pos.x, pos.y, footY, false);
      if (footY <= groundBelow + 0.05) {
        footY = groundBelow;
        grounded = true;
        verticalVel = 0;
        constrainPosition(pos, footY, footY + PLAYER_SEAT.standEyeY, doors, floorNav);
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
      let targetFootY = resolveGroundBelow(landPos.x, landPos.y, Math.max(grade, eyeY - PLAYER_SEAT.standEyeY), false);
      constrainPosition(landPos, targetFootY, targetFootY + PLAYER_SEAT.standEyeY, doors, floorNav);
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
  document.addEventListener('pointerlockchange', () => {
    const locked = isLocked();
    document.body.classList.toggle('pointer-locked', locked);
    if (!locked) {
      dragging = false;
      keys.clear();
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    if (paused || e.button !== 0 || !document.body.classList.contains('ready')) return;
    markInteracted();
    dragging = true;
    dragDistance = 0;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    canvas.focus();
  });

  window.addEventListener('pointermove', (e) => {
    if (paused || e.pointerType === 'touch') return;
    if (isLocked()) {
      applyLookDelta(e.movementX, e.movementY);
    } else if (dragging) {
      const dx = e.clientX - lastPointerX;
      const dy = e.clientY - lastPointerY;
      lastPointerX = e.clientX;
      lastPointerY = e.clientY;
      dragDistance += Math.hypot(dx, dy);
      applyLookDelta(dx, dy);
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') return;
    if (dragging && dragDistance < 6) {
      // Short click: interact with looked-at door/seat, or gently attempt pointer lock
      if (currentTarget) {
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
  });

  // --- Touch Look + Virtual Joystick ---
  canvas.addEventListener(
    'touchstart',
    (e) => {
      markInteracted();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (lookTouchId === -1 && t.identifier !== joyId) {
          lookTouchId = t.identifier;
          lastPointerX = t.clientX;
          lastPointerY = t.clientY;
        }
      }
    },
    { passive: true },
  );

  canvas.addEventListener(
    'touchmove',
    (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === lookTouchId) {
          const dx = t.clientX - lastPointerX;
          const dy = t.clientY - lastPointerY;
          lastPointerX = t.clientX;
          lastPointerY = t.clientY;
          applyLookDelta(dx * 1.4, dy * 1.4);
        }
      }
    },
    { passive: true },
  );

  canvas.addEventListener(
    'touchend',
    (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === lookTouchId) lookTouchId = -1;
      }
    },
    { passive: true },
  );

  if (touchPad && touchKnob) {
    const updateJoy = (clientX: number, clientY: number) => {
      const rect = touchPad.getBoundingClientRect();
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
      e.stopPropagation();
      markInteracted();
      const t = e.changedTouches[0];
      joyActive = true;
      joyId = t.identifier;
      updateJoy(t.clientX, t.clientY);
    });
    touchPad.addEventListener('touchmove', (e) => {
      e.stopPropagation();
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyId) {
          updateJoy(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
        }
      }
    });
    const endJoy = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === joyId) {
          joyActive = false;
          joyId = -1;
          joyX = 0;
          joyY = 0;
          touchKnob.style.transform = 'translate(0px, 0px)';
        }
      }
    };
    touchPad.addEventListener('touchend', endJoy);
    touchPad.addEventListener('touchcancel', endJoy);
  }

  // --- Keyboard & HUD Buttons ---
  window.addEventListener('keydown', (e) => {
    if (paused || e.metaKey || e.ctrlKey || e.altKey || !document.body.classList.contains('ready')) return;
    if (e.repeat) return;

    if (e.code === 'KeyM') {
      toggleMute();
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
      if (seated) {
        standUp();
      } else if (canSitNearDesk()) {
        sitDown();
      }
      return;
    }
    if (e.code === 'Space') {
      e.preventDefault();
      markInteracted();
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
      // Single physics jump only when grounded (strictly no mid-air double jump!)
      if (grounded) {
        verticalVel = JUMP_VELOCITY;
        grounded = false;
      }
      return;
    }
    if (/^(Key[WASD]|ShiftLeft|ShiftRight|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
      e.preventDefault();
      markInteracted();
      if (/^Key[WASD]$/.test(e.code)) activeArc = null;
      keys.add(e.code);
      if (seated && /^Key[WASD]$/.test(e.code)) {
        standUp();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    dragging = false;
    velocity.set(0, 0);
    flyVelocity.set(0, 0, 0);
    audio.pause();
  });

  window.addEventListener('focus', () => {
    audio.resume();
  });

  promptBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleTarget();
  });

  postureBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (seated) {
      standUp();
    } else {
      // Allow clicking "回座" either near the desk or cleanly returning to desk
      sitDown();
    }
  });

  muteBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMute();
  });

  const isDown = (code: string) => (keys.has(code) ? 1 : 0);

  const allDoorMeshes = doors.flatMap((d) => d.interactMeshes);
  const allInteractMeshes = [...allDoorMeshes, ...seatMeshes];

  const updateInteractionTarget = () => {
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
      raycaster.setFromCamera(screenCenter, camera);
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
    };
  };

  syncPostureButton();

  return {
    update(dt: number, time: number) {
      updateBuildingInteractions(dt);
      if (paused) {
        keys.clear();
        dragging = false;
        velocity.set(0, 0);
        flyVelocity.set(0, 0, 0);
        return;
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
        camera.position.set(pos.x, eyeY, pos.y);
        camera.rotation.set(pitch, yaw, roll, 'YXZ');
        if (u >= 1) {
          const endFoot = windowVault.toFootY;
          windowVault = null;
          footY = resolveGroundBelow(pos.x, pos.y, endFoot, true);
          constrainPosition(pos, footY, footY + PLAYER_SEAT.standEyeY, doors, floorNav);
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
              camera.position.set(pos.x, eyeY, pos.y);
              camera.rotation.set(pitch, yaw, 0, 'YXZ');
              camera.fov = end.fov;
              camera.updateProjectionMatrix();
              syncPostureButton();
              emitModeChange();
            }
          }
          updateInteractionTarget();
          return;
        }
      }

      // Arrow-key look fallback
      const arrowLookX = isDown('ArrowRight') - isDown('ArrowLeft');
      const arrowLookY = isDown('ArrowDown') - isDown('ArrowUp');
      if (arrowLookX || arrowLookY) {
        applyLookDelta(arrowLookX * 620 * dt, arrowLookY * 460 * dt);
      }

      yaw = damp(yaw, targetYaw, 22, dt);
      pitch = damp(pitch, targetPitch, 22, dt);

      const shiftHeld = Boolean(isDown('ShiftLeft') || isDown('ShiftRight'));
      const spaceHeld = Boolean(isDown('Space'));
      const targetStand = seated && !flyMode ? 0 : 1;
      const prevTransition = seatTransition;
      seatTransition = damp(seatTransition, targetStand, 6.8, dt);

      if (flyMode) {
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
        const baseFlySpeed = 11.5;
        const flySpeed =
          boostMode && shiftSprint
            ? baseFlySpeed * 3.8
            : boostMode || shiftSprint
              ? baseFlySpeed * 3.0
              : baseFlySpeed;
        // Shift+Space descends at uniform steady speed; persistent boost speeds up climb cleanly
        const vertSpeed = vertical < 0 ? FLY_VERTICAL_SPEED : boostMode ? FLY_VERTICAL_SPEED * 2.0 : FLY_VERTICAL_SPEED;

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

        const horizDist = Math.hypot(flyVelocity.x, flyVelocity.z) * dt;
        const steps = Math.max(1, Math.ceil(horizDist / 0.5));
        for (let i = 0; i < steps; i++) {
          pos.x += (flyVelocity.x * dt) / steps;
          pos.y += (flyVelocity.z * dt) / steps;
          const charFly = resolveCharacterCollision(pos.x, pos.y, footY, eyeY, PLAYER_SEAT.radius, { flying: true });
          if (charFly.hit) {
            pos.x = charFly.x;
            pos.y = charFly.z;
          }
          clampToOuterRoadBoundary(pos, PLAYER_SEAT.radius);
        }

        const minY = Math.max(grade + 0.45, siteLevel(pos.x, pos.y) + 0.35);
        eyeY = clamp(eyeY + flyVelocity.y * dt, minY, 120);
        footY = Math.max(grade, eyeY - PLAYER_SEAT.standEyeY);
        grounded = false;
        verticalVel = 0;
        velocity.set(0, 0);
        walkWeight = damp(walkWeight, 0, 12, dt);
        roll = damp(roll, clamp((yaw - targetYaw) * 0.06, -0.04, 0.04) - 0.014 * strafe, 9, dt);

        camera.position.set(pos.x, eyeY, pos.y);
        camera.rotation.set(pitch, yaw, roll, 'YXZ');
      } else if (seated) {
        // Smoothly glide back onto the window-side seat
        pos.x = damp(pos.x, PLAYER_SEAT.seatEyeX, 6.5, dt);
        pos.y = damp(pos.y, PLAYER_SEAT.seatEyeZ, 6.5, dt);
        footY = 0;
        grounded = true;
        verticalVel = 0;
        velocity.set(0, 0);
        walkWeight = damp(walkWeight, 0, 12, dt);
        const breath = 0.0032 * Math.sin(time * 1.55);
        eyeY = damp(eyeY, PLAYER_SEAT.seatEyeY + breath, 12, dt);
        roll = damp(roll, clamp((yaw - targetYaw) * 0.05, -0.03, 0.03), 10, dt);
        camera.position.set(pos.x, eyeY, pos.y);
        camera.rotation.set(pitch + breath * 0.35, yaw, roll, 'YXZ');
      } else {
        // During initial rise out of chair, glide smoothly from desk seat into the adjacent aisle
        if (prevTransition < 0.72) {
          pos.x = damp(pos.x, PLAYER_SEAT.standX, 7.5, dt);
          pos.y = damp(pos.y, PLAYER_SEAT.standZ, 7.5, dt);
        }

        const forward = isDown('KeyW') - isDown('KeyS') + (joyActive ? joyY : 0);
        const strafe = isDown('KeyD') - isDown('KeyA') + (joyActive ? joyX : 0);
        const outdoors = footY < -0.1 || Math.abs(pos.x) > 7.5;
        const baseWalk = outdoors ? 2.45 : 1.75;
        const pace =
          boostMode && shiftHeld
            ? outdoors
              ? 9.2
              : 5.4
            : boostMode || shiftHeld
              ? outdoors
                ? 6.8
                : 4.4
              : baseWalk;
        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);

        desiredVel.set(strafe * cosY - forward * sinY, -forward * cosY - strafe * sinY);
        if (desiredVel.lengthSq() > 1) desiredVel.normalize();
        desiredVel.multiplyScalar(pace * clamp(seatTransition * 1.4, 0, 1));

        velocity.lerp(desiredVel, 1 - Math.exp(-dt * (desiredVel.lengthSq() > 0.01 ? 10 : 14)));
        prevPos.copy(pos);
        const steps = Math.max(1, Math.ceil((velocity.length() * dt) / 0.12));
        for (let i = 0; i < steps; i++) {
          pos.addScaledVector(velocity, dt / steps);
          if (seatTransition > 0.62) constrainPosition(pos, footY, eyeY, doors, floorNav);
          if (grounded) {
            const nextFloor = resolveGroundBelow(pos.x, pos.y, footY, true);
            if (nextFloor < footY - 0.55) {
              // Stepped off a ledge/balcony -> enter real gravitational fall
              grounded = false;
              verticalVel = 0;
            } else {
              footY = nextFloor;
            }
          }
        }

        // Vertical jump & gravitational free-fall integration
        if (!grounded) {
          const prevFootY = footY;
          verticalVel = Math.max(verticalVel - GRAVITY * dt, -40);
          footY += verticalVel * dt;

          // Prevent head-clipping into indoor ceilings when jumping
          if (verticalVel > 0) {
            const bldgProbe = floorNav?.sampleFloorY(pos.x, pos.y, prevFootY);
            if (typeof bldgProbe === 'number' && Number.isFinite(bldgProbe)) {
              const floorIdx = Math.max(0, Math.floor((prevFootY + 0.35) / BUILDING_STOREY_H));
              if (floorIdx < BUILDING_FLOORS) {
                const maxFootY = floorIdx * BUILDING_STOREY_H + 3.38 - PLAYER_SEAT.standEyeY;
                if (footY > maxFootY) {
                  footY = maxFootY;
                  verticalVel = 0;
                }
              }
            }
          }

          if (verticalVel <= 0) {
            const midFootY = (prevFootY + footY) * 0.5;
            const groundMid = resolveGroundBelow(pos.x, pos.y, midFootY, false);
            const groundNow = resolveGroundBelow(pos.x, pos.y, footY, false);
            const catchFloor = groundMid <= prevFootY + 0.3 && groundMid >= footY ? groundMid : groundNow;
            if (footY <= catchFloor) {
              const impact = Math.abs(verticalVel);
              footY = catchFloor;
              verticalVel = 0;
              grounded = true;
              constrainPosition(pos, footY, footY + PLAYER_SEAT.standEyeY, doors, floorNav);
              if (impact > 2.2) {
                audio.playStep(Math.min(impact, 7.5), footY < -0.1 || pos.x > ROOM.halfW + 0.15);
              }
            }
          }
        }

        const moved = pos.distanceTo(prevPos);
        const speed = moved / Math.max(dt, 0.0001);
        const stride = 0.64 + 0.07 * speed;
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
        const sway = walkWeight * 0.032 * shift + (grounded ? 0.0018 * Math.sin(time * 1.3) : 0);
        const breath = grounded ? 0.0036 * Math.sin(time * 1.7) : 0;
        const targetEyeY =
          footY +
          T.MathUtils.lerp(PLAYER_SEAT.seatEyeY, PLAYER_SEAT.standEyeY, seatTransition) +
          walkWeight * (bob * 0.024 + Math.sin(walkCycle * 4) * 0.0035) +
          breath;
        // Direct physics eyeY while airborne so jump arc & gravitational free-fall feel razor-sharp
        eyeY = grounded ? damp(eyeY, targetEyeY, 24, dt) : footY + PLAYER_SEAT.standEyeY;
        roll = damp(
          roll,
          clamp((yaw - targetYaw) * 0.075, -0.042, 0.042) - 0.011 * strafe - 0.012 * walkWeight * shift,
          11,
          dt,
        );

        camera.position.set(pos.x + cosY * sway, eyeY, pos.y - sinY * sway);
        camera.rotation.set(
          pitch + walkWeight * (bob * 0.0048) + breath * 0.35,
          yaw + 0.006 * shift * walkWeight,
          roll + 0.0014 * Math.cos(time * 0.85),
          'YXZ',
        );
      }

      const nowAirborne = computeAirborne();
      if (nowAirborne !== lastAirborne) {
        emitModeChange();
      }

      const targetFov = flyMode
        ? 68
        : seated
          ? PLAYER_SEAT.fov
          : Math.abs(pos.x) > 7.5 || Math.abs(pos.y) > 8.5 || footY < -0.1 || footY > 2.2
            ? 68
            : REAR_VIEW.fov;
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
    ) {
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
      keys.clear();
      dragging = false;
      seatTransition = isSeat ? 0 : 1;
      pos.set(x, z);
      clampToOuterRoadBoundary(pos, PLAYER_SEAT.radius);
      const refFoot =
        typeof explicitEyeY === 'number' && Number.isFinite(explicitEyeY)
          ? Math.max(grade, explicitEyeY - PLAYER_SEAT.standEyeY)
          : 0;
      footY = isSeat ? 0 : flyMode ? refFoot : resolveGroundBelow(pos.x, pos.y, refFoot, true);
      if (!isSeat && !flyMode) {
        constrainPosition(pos, footY, footY + PLAYER_SEAT.standEyeY, doors, floorNav);
        footY = resolveGroundBelow(pos.x, pos.y, footY, true);
      }
      grounded = !flyMode;
      verticalVel = 0;
      velocity.set(0, 0);
      flyVelocity.set(0, 0, 0);
      yaw = targetYaw = newYaw;
      const maxPitch = flyMode ? 1.48 : 1.25;
      const minPitch = flyMode ? -1.48 : -1.28;
      pitch = targetPitch = clamp(newPitch, minPitch, maxPitch);
      roll = 0;
      walkWeight = 0;
      if (isSeat) {
        eyeY = PLAYER_SEAT.seatEyeY;
      } else if (flyMode && typeof explicitEyeY === 'number' && Number.isFinite(explicitEyeY)) {
        const minY = Math.max(grade + 0.45, siteLevel(pos.x, pos.y) + 0.35);
        eyeY = clamp(explicitEyeY, minY, 120);
      } else {
        eyeY = PLAYER_SEAT.standEyeY + footY;
      }
      camera.fov = flyMode
        ? 68
        : seated
          ? PLAYER_SEAT.fov
          : footY < -0.1 || footY > 2.2
            ? 68
            : REAR_VIEW.fov;
      camera.updateProjectionMatrix();
      camera.position.set(pos.x, eyeY, pos.y);
      camera.rotation.set(pitch, yaw, 0, 'YXZ');
      syncPostureButton();
      updateInteractionTarget();
      emitModeChange();
    },
    setPaused(nextPaused: boolean) {
      paused = nextPaused;
      if (paused) {
        keys.clear();
        dragging = false;
        velocity.set(0, 0);
        flyVelocity.set(0, 0, 0);
        if (document.pointerLockElement === canvas) {
          document.exitPointerLock?.();
        }
      }
    },
    triggerLookedTarget: toggleTarget,
  };
}
