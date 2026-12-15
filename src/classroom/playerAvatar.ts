import * as T from 'three';
import {
  createRiggedGugaVisual,
  FATGUGA_PLAYER_HEIGHT_M,
  isRiggedGugaPrototype,
  setRiggedGugaHeadVisible,
  updateRiggedGugaPlayerPose,
  type GugaPlayerPosture,
  type GugaRiggedVisual,
} from './gugaRiggedCharacter';

export type CameraMode = 'first' | 'third';
export type PlayerAvatarPosture = GugaPlayerPosture;

export interface PlayerAvatarState {
  x: number;
  footY: number;
  z: number;
  yaw: number;
  pitch: number;
  speed: number;
  walkCycle: number;
  walkWeight: number;
  posture: PlayerAvatarPosture;
  cameraMode: CameraMode;
  hidden?: boolean;
}

export interface PlayerAvatarBuild {
  group: T.Group;
  setPrototype: (proto: T.Group | undefined) => void;
  setVisible: (visible: boolean) => void;
  setHeadVisible: (visible: boolean) => void;
  update: (dt: number, elapsed: number, state: PlayerAvatarState) => void;
  dispose: () => void;
}

const SEATED_GUGA_HEIGHT_M = 1.08;
const SEATED_GUGA_OFFSET_Y = 0.34;

let defaultPlayerAvatar: PlayerAvatarBuild | null = null;

/**
 * Registers the auto-mounted campus player avatar so controls.ts can drive it
 * automatically even when callers omit explicit avatar wiring.
 */
export function registerDefaultPlayerAvatar(avatar: PlayerAvatarBuild | null): void {
  defaultPlayerAvatar = avatar;
}

export function getDefaultPlayerAvatar(): PlayerAvatarBuild | null {
  return defaultPlayerAvatar;
}

/**
 * Creates the player's own 37-bone FatGuga avatar for 1P body-awareness
 * (head/neck hidden cleanly when looking down) and 3P over-the-shoulder follow.
 */
export function createPlayerAvatar(proto?: T.Group): PlayerAvatarBuild {
  const group = new T.Group();
  group.name = 'player-guga-avatar';
  // Stay hidden during opening sweeps until controls drives its first active frame
  group.visible = false;

  let vis: GugaRiggedVisual | null = null;
  let explicitVisible = true;
  let explicitHeadVisible: boolean | null = null;

  const mountPrototype = (nextProto: T.Group | undefined) => {
    if (vis) {
      group.remove(vis.root);
      vis = null;
    }
    if (!isRiggedGugaPrototype(nextProto)) return;
    vis = createRiggedGugaVisual(nextProto, FATGUGA_PLAYER_HEIGHT_M, 0, {
      tintHex: 0xffffff,
      hideHead: true,
    });
    vis.root.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        obj.frustumCulled = false;
      }
    });
    group.add(vis.root);
  };

  mountPrototype(proto);

  return {
    group,
    setPrototype(nextProto) {
      mountPrototype(nextProto);
    },
    setVisible(visible) {
      explicitVisible = visible;
      if (!visible) group.visible = false;
    },
    setHeadVisible(visible) {
      explicitHeadVisible = visible;
      if (vis) setRiggedGugaHeadVisible(vis, visible);
    },
    update(_dt, elapsed, state) {
      if (!vis || !explicitVisible || state.hidden) {
        group.visible = false;
        return;
      }
      group.visible = true;

      const isSeated = state.posture === 'sit' || state.posture === 'drive';
      const targetScale = isSeated ? SEATED_GUGA_HEIGHT_M : FATGUGA_PLAYER_HEIGHT_M;
      if (Math.abs(vis.root.scale.y - targetScale) > 0.001) {
        vis.root.scale.setScalar(targetScale);
      }

      const yOffset = isSeated ? SEATED_GUGA_OFFSET_Y : 0;
      const backShift = state.cameraMode === 'first' && !isSeated ? 0.14 : 0;
      group.position.set(
        state.x + Math.sin(state.yaw) * backShift,
        state.footY + yOffset,
        state.z + Math.cos(state.yaw) * backShift,
      );
      // FatGuga prototype faces +Z; player look yaw=0 faces -Z
      group.rotation.set(0, state.yaw + Math.PI, 0);

      const firstPerson = explicitHeadVisible !== null ? !explicitHeadVisible : state.cameraMode === 'first';
      updateRiggedGugaPlayerPose(vis, {
        elapsed,
        stridePhase: state.walkCycle,
        speed: state.speed,
        motionWeight: state.walkWeight,
        posture: state.posture,
        firstPerson,
        lookPitch: state.pitch,
      });
    },
    dispose() {
      if (vis) {
        for (const mat of vis.materials) {
          mat.dispose();
        }
        group.remove(vis.root);
        vis = null;
      }
      if (defaultPlayerAvatar === this) {
        defaultPlayerAvatar = null;
      }
    },
  };
}
