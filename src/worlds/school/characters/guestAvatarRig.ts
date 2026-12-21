import * as T from 'three';
import type { GugaPlayerPosture } from './gugaRiggedCharacter';

export type GuestAvatarId = 'frog' | 'dafeiyu';

export interface GuestAvatarPoseParams {
  elapsed: number;
  stridePhase: number;
  speed: number;
  motionWeight: number;
  posture: GugaPlayerPosture;
  firstPerson: boolean;
  lookPitch: number;
}

export interface GuestAvatarController {
  id: GuestAvatarId;
  /** Wrapper group mounted into scene or playerAvatar.group; feet at local y = 0, facing +Z. */
  root: T.Group;
  /** The normalized 1m model group returned by `loadGuestAvatar()`. */
  model: T.Group;
  /** Updates animation / procedural motion. */
  update: (dt: number, params: GuestAvatarPoseParams) => void;
  /** Triggers a gentle preview flourish clip (e.g. `look` on dafeiyu). */
  playClip: (names: readonly string[], fadeSec?: number) => boolean;
  /** Sets head visibility for 1P body-awareness (hides whole mesh cleanly when no safe split). */
  setFirstPerson: (firstPerson: boolean) => void;
  /** Stops mixer and releases cloned GPU resources owned by this instance. */
  dispose: () => void;
}

const HEAD_NODE_RE = /^(Head|Neck|HairMantle|WhaleFace|FaceInk|ClosedEyes|FaceCurl|Wearables_Head)/i;

export function disposeGuestAvatarModel(root: T.Object3D): void {
  const geometries = new Set<T.BufferGeometry>();
  const materials = new Set<T.Material>();
  root.traverse((obj) => {
    if (obj instanceof T.Mesh) {
      if (obj.geometry) geometries.add(obj.geometry);
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) materials.add(m);
      }
    }
  });
  for (const geo of geometries) {
    geo.dispose();
  }
  for (const mat of materials) {
    const std = mat as T.MeshStandardMaterial;
    if (std.map) std.map.dispose();
    if (std.normalMap) std.normalMap.dispose();
    if (std.roughnessMap) std.roughnessMap.dispose();
    if (std.metalnessMap) std.metalnessMap.dispose();
    if (std.emissiveMap) std.emissiveMap.dispose();
    mat.dispose();
  }
}

function findClip(clips: readonly T.AnimationClip[], candidates: readonly string[]): T.AnimationClip | undefined {
  for (const name of candidates) {
    const target = name.toLowerCase();
    const exact = clips.find((c) => c.name.toLowerCase() === target);
    if (exact) return exact;
  }
  for (const name of candidates) {
    const target = name.toLowerCase();
    const partial = clips.find((c) => c.name.toLowerCase().includes(target));
    if (partial) return partial;
  }
  return undefined;
}

function configureGuestMeshes(model: T.Group): void {
  model.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of materials) mat.userData.finish = 'character';
    obj.castShadow = true;
    obj.receiveShadow = true;
    obj.frustumCulled = false;
  });
}

function collectSafeHeadNodes(model: T.Group): T.Object3D[] {
  const nodes: T.Object3D[] = [];
  model.traverse((obj) => {
    if (obj instanceof T.Bone) return;
    if (HEAD_NODE_RE.test(obj.name)) {
      nodes.push(obj);
    }
  });
  return nodes;
}

/**
 * Wraps a normalized (1m tall, feet at origin, facing +Z) guest avatar group
 * returned by `loadGuestAvatar('frog' | 'dafeiyu')` with shared runtime animation,
 * posture blending, and clean 1P head-hiding.
 */
export function createGuestAvatarController(
  id: GuestAvatarId,
  model: T.Group,
  options?: { enableShadows?: boolean; previewMode?: boolean; ownsAssets?: boolean },
): GuestAvatarController {
  const root = new T.Group();
  root.name = `guest-avatar-${id}`;
  // Preserve avatarAssets.ts normalization (model.scale = 1/height, centered feet at y=0)
  // by applying all procedural bounce/squash/tilt onto an intermediate pivot.
  const animPivot = new T.Group();
  animPivot.name = `guest-avatar-pivot-${id}`;
  animPivot.add(model);
  root.add(animPivot);

  if (options?.enableShadows !== false) {
    configureGuestMeshes(model);
  } else {
    model.traverse((obj) => {
      if (obj instanceof T.Mesh) obj.frustumCulled = false;
    });
  }

  const clips = Array.isArray(model.animations) ? model.animations : [];
  const hasNativeAnims = clips.length > 0;
  const mixer = hasNativeAnims ? new T.AnimationMixer(model) : null;
  const actionMap = new Map<T.AnimationClip, T.AnimationAction>();
  let activeAction: T.AnimationAction | null = null;
  let activeClipName = '';
  let currentFirstPerson = false;

  // For rigged dafeiyu, check whether head meshes can be hidden separately without skull clipping.
  const hasSkinnedMesh = (() => {
    let found = false;
    model.traverse((obj) => {
      if (obj instanceof T.SkinnedMesh) found = true;
    });
    return found;
  })();
  const headNodes = id === 'dafeiyu' ? collectSafeHeadNodes(model) : [];
  const headBone = id === 'dafeiyu' ? model.getObjectByName('Head') : undefined;
  const canPartialHideHead = id === 'dafeiyu' && (headNodes.length > 0 || Boolean(headBone)) && !hasSkinnedMesh;

  const getAction = (clip: T.AnimationClip): T.AnimationAction | null => {
    if (!mixer) return null;
    let action = actionMap.get(clip);
    if (!action) {
      action = mixer.clipAction(clip);
      action.enabled = true;
      action.setLoop(T.LoopRepeat, Infinity);
      actionMap.set(clip, action);
    }
    return action;
  };

  const switchToClip = (candidates: readonly string[], fadeSec = 0.2, timeScale = 1): boolean => {
    if (!mixer) return false;
    const clip = findClip(clips, candidates);
    if (!clip) return false;
    const nextAction = getAction(clip);
    if (!nextAction) return false;

    nextAction.timeScale = timeScale;
    if (activeAction === nextAction) return true;

    nextAction.reset();
    nextAction.setEffectiveWeight(1);
    nextAction.play();
    if (activeAction) {
      activeAction.crossFadeTo(nextAction, fadeSec, false);
    }
    activeAction = nextAction;
    activeClipName = clip.name.toLowerCase();
    return true;
  };

  const setFirstPerson = (firstPerson: boolean) => {
    if (currentFirstPerson === firstPerson) return;
    currentFirstPerson = firstPerson;
    if (canPartialHideHead) {
      for (const node of headNodes) {
        node.visible = !firstPerson;
      }
      if (headBone) {
        headBone.scale.setScalar(firstPerson ? 0.0001 : 1);
      }
      model.visible = true;
    } else {
      // Static single-mesh frog or multi-skin dafeiyu: hide model cleanly in 1P to prevent skull clipping.
      model.visible = !firstPerson;
    }
  };

  // Start idle clip immediately if available.
  if (mixer) {
    switchToClip(['idle', 'look'], 0, 1);
    mixer.update(0);
  }

  let proceduralRoll = 0;
  let proceduralPitch = 0;

  return {
    id,
    root,
    model,
    playClip(names, fadeSec = 0.25) {
      return switchToClip(names, fadeSec, 1);
    },
    setFirstPerson,
    update(dt, params) {
      const clampedDt = Math.min(Math.max(dt, 0), 0.08);
      setFirstPerson(params.firstPerson);

      if (mixer) {
        let desiredScale = 1;
        if (params.posture === 'sit' || params.posture === 'drive') {
          switchToClip(['bench', 'bench-read', 'idle'], 0.22, params.posture === 'drive' ? 0.9 : 1);
        } else if (params.posture === 'run') {
          desiredScale = T.MathUtils.clamp(params.speed / 3.0, 1.35, 1.85);
          switchToClip(['walk', 'play', 'idle'], 0.16, desiredScale);
        } else if (params.posture === 'walk') {
          desiredScale = T.MathUtils.clamp(params.speed / 1.85, 0.72, 1.35);
          switchToClip(['walk', 'idle'], 0.18, desiredScale);
        } else if (params.posture === 'jump') {
          switchToClip(['swing', 'play', 'idle'], 0.14, 1.1);
        } else if (params.posture === 'fly') {
          switchToClip(['look', 'idle'], 0.2, 0.85);
        } else if (!options?.previewMode || activeClipName !== 'look') {
          switchToClip(['idle'], 0.24, 1);
        }

        if (activeAction && (params.posture === 'walk' || params.posture === 'run')) {
          activeAction.timeScale = desiredScale;
        }
        mixer.update(clampedDt);

        // Subtle root tilt during fly / high-speed run while keeping feet anchored on stand/walk.
        const targetPitch =
          params.posture === 'fly'
            ? T.MathUtils.clamp(params.speed / 10, 0, 1) * 0.22
            : params.posture === 'run'
              ? 0.06
              : 0;
        proceduralPitch = T.MathUtils.damp(proceduralPitch, targetPitch, 8, clampedDt || 0.016);
        animPivot.rotation.set(proceduralPitch, 0, 0);
        animPivot.position.set(0, params.posture === 'fly' ? Math.sin(params.elapsed * 2.8) * 0.045 : 0, 0);
        animPivot.scale.setScalar(1);
        return;
      }

      // Procedural motion for static avatars (奶蛙 / frog).
      const t = params.elapsed;
      const moveWeight = T.MathUtils.clamp(params.motionWeight, 0, 1);
      const phase = params.stridePhase;
      const s = Math.sin(phase);
      const hop = Math.abs(s);

      let posY = 0;
      let scaleY = 1;
      let scaleXZ = 1;
      let targetRoll = 0;
      let targetPitch = 0;

      if (params.posture === 'walk' || params.posture === 'run') {
        const isRun = params.posture === 'run' || params.speed > 3.2;
        const hopAmp = isRun ? 0.085 : 0.048;
        posY = hop * hopAmp * moveWeight;
        const squash = (hop - 0.35) * (isRun ? 0.08 : 0.05) * moveWeight;
        scaleY = 1 + squash;
        scaleXZ = 1 - squash * 0.55;
        targetRoll = s * (isRun ? 0.11 : 0.075) * moveWeight;
        targetPitch = (isRun ? 0.11 : 0.05) * moveWeight;
      } else if (params.posture === 'jump') {
        posY = 0.02;
        scaleY = 1.07;
        scaleXZ = 0.96;
        targetPitch = 0.07;
      } else if (params.posture === 'fly') {
        posY = Math.sin(t * 2.9) * 0.045 + 0.03;
        scaleY = 1 + Math.sin(t * 2.9) * 0.02;
        scaleXZ = 1 - Math.sin(t * 2.9) * 0.012;
        targetPitch = T.MathUtils.clamp(params.speed / 10, 0, 1) * 0.2;
        targetRoll = Math.sin(t * 1.9) * 0.04;
      } else if (params.posture === 'sit' || params.posture === 'drive') {
        const breath = Math.sin(t * 2.1);
        scaleY = 0.94 + breath * 0.015;
        scaleXZ = 1.04 - breath * 0.008;
        targetPitch = params.posture === 'drive' ? 0.06 : 0;
      } else {
        // Calm idle breathing + subtle curious tilt
        const breath = Math.sin(t * 2.2);
        scaleY = 1 + breath * 0.022;
        scaleXZ = 1 - breath * 0.011;
        targetRoll = Math.sin(t * 0.85) * 0.032;
        targetPitch = Math.sin(t * 1.25) * 0.018;
      }

      const dampDt = clampedDt || 0.016;
      proceduralRoll = T.MathUtils.damp(proceduralRoll, targetRoll, 9, dampDt);
      proceduralPitch = T.MathUtils.damp(proceduralPitch, targetPitch, 9, dampDt);

      animPivot.position.set(0, posY, 0);
      animPivot.scale.set(scaleXZ, scaleY, scaleXZ);
      animPivot.rotation.set(proceduralPitch, 0, proceduralRoll);
    },
    dispose() {
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(model);
      }
      animPivot.remove(model);
      root.remove(animPivot);
      if (options?.ownsAssets) {
        disposeGuestAvatarModel(model);
      }
    },
  };
}
