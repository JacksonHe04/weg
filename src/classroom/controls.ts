import * as T from 'three';
import type { ClassroomAudio } from './audio';
import { PLAYER_SEAT, REAR_VIEW, ROOM } from './constants';
import type { DoorController } from './doors';
import { staticObstacles, type StaticObstacle } from './parts';
import { clampToOuterRoadBoundary, grade, shoreLimit, siteLevel, unlocate } from './site';
import { getBuildingObstacles, sampleBuildingFloorY } from './teachingBuildings';

const { clamp, damp } = T.MathUtils;

export interface MovementModes {
  fly: boolean;
  boost: boolean;
  seated: boolean;
  muted: boolean;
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
  doors: DoorController[],
  floorNav: FloorNavProvider | null,
): void {
  const r = PLAYER_SEAT.radius;
  clampToOuterRoadBoundary(pos, r);
  const boundaries = shoreLimit(pos);
  const floorObs = floorNav?.getObstacles ? floorNav.getObstacles(pos.x, pos.y, currentFootY) : undefined;
  const applyGroundObstacles = currentFootY < 2.6;
  const applyFirstFloorDoors = currentFootY < 2.4;

  // Two solver iterations prevent corner tunneling when sliding along desk + wall simultaneously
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

  const resolveFloorY = (x: number, z: number, refFootY: number): number => {
    const bldgY = floorNav?.sampleFloorY(x, z, refFootY);
    if (typeof bldgY === 'number' && Number.isFinite(bldgY)) return bldgY;
    return siteLevel(x, z);
  };

  const getMovementModes = (): MovementModes => ({
    fly: flyMode,
    boost: boostMode,
    seated,
    muted: audio.isMuted,
  });

  const emitModeChange = () => {
    const snap = getMovementModes();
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

  type ActiveTarget = { kind: 'door'; door: DoorController } | { kind: 'seat' } | null;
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
    if (flyMode === next) return;
    markInteracted();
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
      document.body.classList.add('fly-mode');
    } else {
      document.body.classList.remove('fly-mode');
      const approxFootY = Math.max(grade, eyeY - PLAYER_SEAT.standEyeY);
      footY = resolveFloorY(pos.x, pos.y, approxFootY);
      constrainPosition(pos, footY, doors, floorNav);
      footY = resolveFloorY(pos.x, pos.y, footY);
      targetPitch = clamp(targetPitch, -1.28, 1.25);
    }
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
    seated = false;
    footY = 0;
    onStand?.();
    audio.playChairScrape();
    syncPostureButton();
    emitModeChange();
  };

  const sitDown = () => {
    if (seated && !flyMode) return;
    markInteracted();
    flyMode = false;
    document.body.classList.remove('fly-mode');
    flyVelocity.set(0, 0, 0);
    if (pos.distanceTo(new T.Vector2(PLAYER_SEAT.standX, PLAYER_SEAT.standZ)) > 0.85 || footY > 1.2) {
      pos.set(PLAYER_SEAT.standX, PLAYER_SEAT.standZ);
    }
    footY = 0;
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
    if (currentTarget?.kind === 'door') {
      const res = currentTarget.door.toggle(pos.x, pos.y);
      if (res === 'opened' || res === 'closed') {
        audio.playDoorToggle(res === 'opened');
      }
      return `${currentTarget.door.id}:${res}`;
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
    if (flyMode && /^(Space|KeyE|KeyQ|KeyC)$/.test(e.code)) {
      e.preventDefault();
      markInteracted();
      keys.add(e.code);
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
    if (e.code === 'Space' && seated) {
      e.preventDefault();
      standUp();
      return;
    }
    if (/^(Key[WASD]|ShiftLeft|ShiftRight|Arrow(Up|Down|Left|Right))$/.test(e.code)) {
      e.preventDefault();
      markInteracted();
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
    if (flyMode || Math.abs(footY) > 1.8) {
      currentTarget = null;
      document.body.classList.remove('has-target');
      if (promptBtn) promptBtn.hidden = true;
      return;
    }
    raycaster.setFromCamera(screenCenter, camera);
    raycaster.far = 2.6;
    const hits = raycaster.intersectObjects(allInteractMeshes, false);

    let next: ActiveTarget = null;
    if (hits.length > 0) {
      const obj = hits[0].object;
      const doorId = obj.userData.doorId as string | undefined;
      if (doorId) {
        const door = doors.find((d) => d.id === doorId);
        if (door && hits[0].distance < 2.35) {
          next = { kind: 'door', door };
        }
      } else if (obj.userData.interactSeat && !seated && hits[0].distance < 2.2) {
        next = { kind: 'seat' };
      }
    }

    // Gentle proximity fallback when standing right near a closed or open doorway facing it
    if (!next && !seated) {
      const lookDir = tmpV.set(-Math.sin(yaw), 0, -Math.cos(yaw));
      for (const door of doors) {
        const dc = door.centerWorld(new T.Vector3());
        // Check both the current door leaf center and the doorway threshold center
        const threshX = ROOM.halfW + ROOM.wallThick * 0.5;
        const threshZ = door.hingeZ + (door.swingDir === 1 ? door.width * 0.5 : -door.width * 0.5);
        const candidates: [number, number][] = [
          [dc.x, dc.z],
          [threshX, threshZ],
        ];
        let matched = false;
        for (const [tx, tz] of candidates) {
          const dx = tx - pos.x;
          const dz = tz - pos.y;
          const dist = Math.hypot(dx, dz);
          if (dist < 2.25) {
            const dot = (dx * lookDir.x + dz * lookDir.z) / Math.max(dist, 0.001);
            if (dot > 0.45) {
              matched = true;
              break;
            }
          }
        }
        if (matched) {
          next = { kind: 'door', door };
          break;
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
    };
  };

  syncPostureButton();

  return {
    update(dt: number, time: number) {
      if (paused) {
        keys.clear();
        dragging = false;
        velocity.set(0, 0);
        flyVelocity.set(0, 0, 0);
        return;
      }
      // Arrow-key look fallback
      const arrowLookX = isDown('ArrowRight') - isDown('ArrowLeft');
      const arrowLookY = isDown('ArrowDown') - isDown('ArrowUp');
      if (arrowLookX || arrowLookY) {
        applyLookDelta(arrowLookX * 620 * dt, arrowLookY * 460 * dt);
      }

      yaw = damp(yaw, targetYaw, 22, dt);
      pitch = damp(pitch, targetPitch, 22, dt);

      const shiftHeld = isDown('ShiftLeft') || isDown('ShiftRight');
      const targetStand = seated && !flyMode ? 0 : 1;
      const prevTransition = seatTransition;
      seatTransition = damp(seatTransition, targetStand, 6.8, dt);

      if (flyMode) {
        const forward = isDown('KeyW') - isDown('KeyS') + (joyActive ? joyY : 0);
        const strafe = isDown('KeyD') - isDown('KeyA') + (joyActive ? joyX : 0);
        const vertical =
          (isDown('Space') || isDown('KeyE') ? 1 : 0) - (isDown('KeyQ') || isDown('KeyC') ? 1 : 0);

        const sinY = Math.sin(yaw);
        const cosY = Math.cos(yaw);
        const cosP = Math.cos(pitch);
        const sinP = Math.sin(pitch);

        // 3D camera forward + horizontal strafe + world vertical up/down
        const moveX = -sinY * cosP * forward + cosY * strafe;
        const moveY = sinP * forward;
        const moveZ = -cosY * cosP * forward - sinY * strafe;

        const baseFlySpeed = 11.5;
        const flySpeed =
          boostMode && shiftHeld ? baseFlySpeed * 3.8 : boostMode || shiftHeld ? baseFlySpeed * 3.0 : baseFlySpeed;
        const vertSpeed =
          boostMode && shiftHeld ? 26.0 : boostMode || shiftHeld ? 22.0 : 8.0;

        desiredFlyVel.set(moveX, moveY, moveZ);
        if (desiredFlyVel.lengthSq() > 1) desiredFlyVel.normalize();
        desiredFlyVel.multiplyScalar(flySpeed);
        desiredFlyVel.y += vertical * vertSpeed;

        const moving = desiredFlyVel.lengthSq() > 0.01;
        flyVelocity.lerp(desiredFlyVel, 1 - Math.exp(-dt * (moving ? 8.5 : 10.5)));

        const horizDist = Math.hypot(flyVelocity.x, flyVelocity.z) * dt;
        const steps = Math.max(1, Math.ceil(horizDist / 0.5));
        for (let i = 0; i < steps; i++) {
          pos.x += (flyVelocity.x * dt) / steps;
          pos.y += (flyVelocity.z * dt) / steps;
          clampToOuterRoadBoundary(pos, PLAYER_SEAT.radius);
        }

        const minY = Math.max(grade + 0.45, siteLevel(pos.x, pos.y) + 0.35);
        eyeY = clamp(eyeY + flyVelocity.y * dt, minY, 118);
        footY = Math.max(grade, eyeY - PLAYER_SEAT.standEyeY);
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
          if (seatTransition > 0.62) constrainPosition(pos, footY, doors, floorNav);
          footY = resolveFloorY(pos.x, pos.y, footY);
        }

        const moved = pos.distanceTo(prevPos);
        const speed = moved / Math.max(dt, 0.0001);
        const stride = 0.64 + 0.07 * speed;
        const prevStepIdx = Math.floor(walkCycle / Math.PI);
        walkCycle += (moved * Math.PI) / stride;
        if (Math.floor(walkCycle / Math.PI) !== prevStepIdx && speed > 0.25) {
          audio.playStep(speed, outdoors || pos.x > ROOM.halfW + 0.15);
        }

        walkWeight = damp(walkWeight, clamp(speed / 1.72, 0, 1.3), 11, dt);
        const shift = Math.sin(walkCycle);
        const bob = -Math.cos(walkCycle * 2);
        const sway = walkWeight * 0.032 * shift + 0.0018 * Math.sin(time * 1.3);
        const breath = 0.0036 * Math.sin(time * 1.7);
        const targetEyeY =
          footY +
          T.MathUtils.lerp(PLAYER_SEAT.seatEyeY, PLAYER_SEAT.standEyeY, seatTransition) +
          walkWeight * (bob * 0.024 + Math.sin(walkCycle * 4) * 0.0035) +
          breath;
        // Smooth landing descent after disabling fly mode; crisp floor tracking while walking/climbing stairs
        const eyeDamp = Math.abs(eyeY - targetEyeY) > 1.2 ? 7.5 : 24;
        eyeY = damp(eyeY, targetEyeY, eyeDamp, dt);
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

      const targetFov = flyMode
        ? 68
        : seated
          ? PLAYER_SEAT.fov
          : footY < -0.1 || footY > 2.2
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
      footY = isSeat ? 0 : flyMode ? refFoot : resolveFloorY(pos.x, pos.y, refFoot);
      if (!isSeat && !flyMode) {
        constrainPosition(pos, footY, doors, floorNav);
        footY = resolveFloorY(pos.x, pos.y, footY);
      }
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
        eyeY = clamp(explicitEyeY, minY, 118);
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
