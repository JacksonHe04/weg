import * as T from 'three';
import { loadGuestAvatar } from '../worlds/school/avatarAssets';
import {
  getSelectionLabel,
  parseAvatarSelection,
  type ParsedAvatarSelection,
} from '../worlds/school/entry/catalog';
import {
  AVATAR_CHANGED_EVENT,
  ENTRY_PROFILE_STORAGE_KEY,
  readEntryProfile,
} from '../platform/entry/profile';
import {
  applyGugaAccessories,
  createTintedGugaTexture,
  extractGugaAccessories,
  getCachedGugaAccessoryPrototype,
  getCachedGugaSuitMask,
  getSharedGugaTextureCache,
  loadGugaAccessoryPrototype,
  loadGugaSuitMask,
  type GugaAccessoryId,
  type GugaPresetMaterialBinding,
} from './gugaAppearance';
import {
  createGuestAvatarController,
  disposeGuestAvatarModel,
  type GuestAvatarController,
} from './guestAvatarRig';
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

function readCurrentSelection(): ParsedAvatarSelection {
  if (typeof window === 'undefined') return parseAvatarSelection();
  return parseAvatarSelection(readEntryProfile()?.avatar);
}

/**
 * Creates the player's avatar (FatGuga with preset/Sculta accessories, 奶蛙, or 大肥鱼)
 * supporting 1P body-awareness, 3P over-the-shoulder follow, and live switching via
 * `window.dispatchEvent(new Event('weg:avatar-changed'))`.
 */
export function createPlayerAvatar(proto?: T.Group): PlayerAvatarBuild {
  const group = new T.Group();
  group.name = 'player-guga-avatar';
  // Stay hidden during opening sweeps until controls drives its first active frame.
  group.visible = false;

  let gugaProto: T.Group | undefined = isRiggedGugaPrototype(proto) ? proto : undefined;
  let gugaVis: GugaRiggedVisual | null = null;
  let guestCtrl: GuestAvatarController | null = null;
  let currentSelection: ParsedAvatarSelection = readCurrentSelection();
  let explicitVisible = true;
  let explicitHeadVisible: boolean | null = null;
  let disposed = false;
  let selectionToken = 0;

  const clearGugaVisual = () => {
    if (!gugaVis) return;
    for (const mat of gugaVis.materials) {
      mat.dispose();
    }
    group.remove(gugaVis.root);
    gugaVis = null;
  };

  const clearGuestVisual = () => {
    if (!guestCtrl) return;
    group.remove(guestCtrl.root);
    guestCtrl.dispose();
    guestCtrl = null;
  };

  const mountGugaSelection = (sel: ParsedAvatarSelection, token: number) => {
    clearGuestVisual();
    clearGugaVisual();
    if (!isRiggedGugaPrototype(gugaProto)) return;

    const cachedMask = getCachedGugaSuitMask();
    const sharedTexCache = getSharedGugaTextureCache();
    const pendingBindings: GugaPresetMaterialBinding[] = [];
    const scultaAccessories: Partial<Record<GugaAccessoryId, T.Group>> = extractGugaAccessories();

    gugaVis = createRiggedGugaVisual(gugaProto, FATGUGA_PLAYER_HEIGHT_M, 0, {
      appearancePreset: sel.gugaPreset,
      extraAccessories: sel.accessories,
      overrideAccessories: true,
      scultaAccessories,
      maskImage: cachedMask,
      textureCache: sharedTexCache,
      pendingBindings,
    });
    gugaVis.root.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        obj.frustumCulled = false;
      }
    });
    group.add(gugaVis.root);
    group.name = `player-avatar-${sel.gugaPreset}`;

    if (explicitHeadVisible !== null) {
      setRiggedGugaHeadVisible(gugaVis, explicitHeadVisible);
    }

    // Lazily load suit mask if a tinted preset was chosen before mask finished decoding.
    if (pendingBindings.length > 0 && !cachedMask) {
      void loadGugaSuitMask().then((maskImg) => {
        if (disposed || token !== selectionToken || !maskImg) return;
        for (const binding of pendingBindings) {
          binding.material.map = createTintedGugaTexture(
            binding.baseMap,
            maskImg,
            binding.suitHex,
            sharedTexCache,
          );
          binding.material.needsUpdate = true;
        }
      });
    }

    // Lazily fetch any selected Sculta accessories not yet in the global cache.
    const missingAccessories = sel.accessories.filter((id) => !getCachedGugaAccessoryPrototype(id));
    if (missingAccessories.length > 0) {
      void Promise.all(
        missingAccessories.map(async (id) => {
          const loaded = await loadGugaAccessoryPrototype(id);
          return [id, loaded] as const;
        }),
      ).then((entries) => {
        if (disposed || token !== selectionToken || !gugaVis) return;
        const merged: Partial<Record<GugaAccessoryId, T.Group>> = extractGugaAccessories();
        let added = false;
        for (const [id, model] of entries) {
          if (model) {
            merged[id] = model;
            added = true;
          }
        }
        if (!added) return;
        const mounted = applyGugaAccessories(gugaVis.root, sel.accessories, merged);
        gugaVis.headAccessories = mounted.headAccessories;
        if (!gugaVis.headVisible) {
          for (const acc of gugaVis.headAccessories) {
            acc.visible = false;
          }
        }
      });
    }
  };

  const mountGuestSelection = (sel: ParsedAvatarSelection, token: number) => {
    const id = sel.species === 'frog' ? 'frog' : 'dafeiyu';
    clearGugaVisual();
    clearGuestVisual();
    group.name = `player-avatar-${id}`;

    void loadGuestAvatar(id)
      .then((model) => {
        if (disposed || token !== selectionToken) {
          disposeGuestAvatarModel(model);
          return;
        }
        const ctrl = createGuestAvatarController(id, model, {
          enableShadows: true,
          ownsAssets: true,
        });
        ctrl.root.scale.setScalar(FATGUGA_PLAYER_HEIGHT_M);
        if (explicitHeadVisible !== null) {
          ctrl.setFirstPerson(!explicitHeadVisible);
        }
        guestCtrl = ctrl;
        group.add(ctrl.root);
      })
      .catch((err) => {
        if (disposed || token !== selectionToken) return;
        mountGugaSelection(parseAvatarSelection('helper-black'), token);
        console.warn(`[playerAvatar] failed to load ${getSelectionLabel(sel)} (${id}):`, err);
      });
  };

  const applySelection = (sel: ParsedAvatarSelection, force = false) => {
    if (disposed) return;
    if (
      !force &&
      sel.species === currentSelection.species &&
      sel.gugaPreset === currentSelection.gugaPreset &&
      sel.accessories.length === currentSelection.accessories.length &&
      sel.accessories.every((a, i) => a === currentSelection.accessories[i])
    ) {
      if (sel.species === 'guga' && gugaVis) return;
      if (sel.species !== 'guga' && guestCtrl?.id === sel.species) return;
    }

    currentSelection = sel;
    const token = ++selectionToken;
    if (sel.species === 'guga') {
      mountGugaSelection(sel, token);
    } else {
      mountGuestSelection(sel, token);
    }
  };

  const syncFromProfile = () => {
    if (disposed) return;
    applySelection(readCurrentSelection());
  };

  const onAvatarChanged = (event: Event) => {
    const avatar = (event as CustomEvent<unknown>).detail;
    if (typeof avatar === 'string' && avatar) applySelection(parseAvatarSelection(avatar));
    else syncFromProfile();
  };

  const onStorageChanged = (event: StorageEvent) => {
    if (event.key === null || event.key === ENTRY_PROFILE_STORAGE_KEY) {
      syncFromProfile();
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener(AVATAR_CHANGED_EVENT, onAvatarChanged);
    window.addEventListener('storage', onStorageChanged);
  }

  // Mount initial avatar selection immediately.
  applySelection(currentSelection, true);

  return {
    group,
    setPrototype(nextProto) {
      if (disposed) return;
      gugaProto = isRiggedGugaPrototype(nextProto) ? nextProto : undefined;
      if (currentSelection.species === 'guga') {
        const token = ++selectionToken;
        mountGugaSelection(currentSelection, token);
      }
    },
    setVisible(visible) {
      explicitVisible = visible;
      if (!visible) group.visible = false;
    },
    setHeadVisible(visible) {
      explicitHeadVisible = visible;
      if (gugaVis) setRiggedGugaHeadVisible(gugaVis, visible);
      if (guestCtrl) guestCtrl.setFirstPerson(!visible);
    },
    update(dt, elapsed, state) {
      const activeVisual = gugaVis ?? guestCtrl;
      if (!activeVisual || !explicitVisible || state.hidden) {
        group.visible = false;
        return;
      }
      group.visible = true;

      const isSeated = state.posture === 'sit' || state.posture === 'drive';
      const targetScale = isSeated ? SEATED_GUGA_HEIGHT_M : FATGUGA_PLAYER_HEIGHT_M;
      const yOffset = isSeated ? SEATED_GUGA_OFFSET_Y : 0;
      const backShift = state.cameraMode === 'first' && !isSeated ? 0.14 : 0;
      group.position.set(
        state.x + Math.sin(state.yaw) * backShift,
        state.footY + yOffset,
        state.z + Math.cos(state.yaw) * backShift,
      );
      // All player avatar roots face +Z; player look yaw=0 faces -Z.
      group.rotation.set(0, state.yaw + Math.PI, 0);

      const firstPerson = explicitHeadVisible !== null ? !explicitHeadVisible : state.cameraMode === 'first';
      if (gugaVis) {
        if (Math.abs(gugaVis.root.scale.y - targetScale) > 0.001) {
          gugaVis.root.scale.setScalar(targetScale);
        }
        updateRiggedGugaPlayerPose(gugaVis, {
          elapsed,
          stridePhase: state.walkCycle,
          speed: state.speed,
          motionWeight: state.walkWeight,
          posture: state.posture,
          firstPerson,
          lookPitch: state.pitch,
        });
        return;
      }

      if (guestCtrl) {
        if (Math.abs(guestCtrl.root.scale.y - targetScale) > 0.001) {
          guestCtrl.root.scale.setScalar(targetScale);
        }
        guestCtrl.update(dt, {
          elapsed,
          stridePhase: state.walkCycle,
          speed: state.speed,
          motionWeight: state.walkWeight,
          posture: state.posture,
          firstPerson,
          lookPitch: state.pitch,
        });
      }
    },
    dispose() {
      disposed = true;
      selectionToken++;
      if (typeof window !== 'undefined') {
        window.removeEventListener(AVATAR_CHANGED_EVENT, onAvatarChanged);
        window.removeEventListener('storage', onStorageChanged);
      }
      clearGugaVisual();
      clearGuestVisual();
      if (defaultPlayerAvatar === this) {
        defaultPlayerAvatar = null;
      }
    },
  };
}
