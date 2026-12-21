import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { resource, worldKey } from '../../../platform/storage';

export type GugaAccessoryId = 'glasses' | 'headphones' | 'tie' | 'backpack';

export type GugaPresetId =
  | 'helper-black'
  | 'researcher-blue'
  | 'engineer-green'
  | 'agent-pink'
  | 'student-butter'
  | 'student-lavender';

export interface GugaAppearancePreset {
  id: GugaPresetId;
  label: string;
  /** Target suit/hood sRGB hex, or null to keep the original black plush texture with zero overhead. */
  suitHex: number | null;
  accessories: readonly GugaAccessoryId[];
}

export const GUGA_PRESETS: Record<GugaPresetId, GugaAppearancePreset> = {
  'helper-black': {
    id: 'helper-black',
    label: '黑帽小助手',
    suitHex: null,
    accessories: [],
  },
  'researcher-blue': {
    id: 'researcher-blue',
    label: '蓝帽研究员',
    suitHex: 0x5ba8f0,
    accessories: [],
  },
  'engineer-green': {
    id: 'engineer-green',
    label: '草绿帽工程师',
    suitHex: 0x4db85c,
    accessories: ['glasses', 'headphones'],
  },
  'agent-pink': {
    id: 'agent-pink',
    label: '蜜桃粉帽经纪人',
    suitHex: 0xf092a8,
    accessories: ['tie'],
  },
  'student-butter': {
    id: 'student-butter',
    label: '奶黄帽同学',
    suitHex: 0xf4cb64,
    accessories: ['backpack'],
  },
  'student-lavender': {
    id: 'student-lavender',
    label: '香芋紫帽同学',
    suitHex: 0xa48be8,
    accessories: [],
  },
};

export interface AccessoryMountSpec {
  bone: 'Head' | 'Spine2';
  /** Anchor in unit-height FatGuga character space (+X left, +Y up, +Z forward). */
  anchor: readonly [number, number, number];
}

export const GUGA_ACCESSORY_MOUNTS: Record<GugaAccessoryId, AccessoryMountSpec> = {
  glasses: { bone: 'Head', anchor: [0, 0.628, 0.232] },
  headphones: { bone: 'Head', anchor: [0, 0.72, -0.015] },
  tie: { bone: 'Spine2', anchor: [0, 0.43, 0.14] },
  backpack: { bone: 'Spine2', anchor: [0, 0.31, -0.205] },
};

export interface GugaAppearanceAssets {
  maskImage: HTMLImageElement;
  accessories: Record<GugaAccessoryId, T.Group>;
  textureCache: Map<string, T.CanvasTexture>;
}

export interface GugaAppliedAppearance {
  preset: GugaAppearancePreset;
  headAccessories: T.Object3D[];
  bodyAccessories: T.Object3D[];
  allAccessories: T.Object3D[];
  dispose: () => void;
}

export const GUGA_SUIT_MASK_FILE = 'textures/fatguga_suit_mask.webp';

export const GUGA_ACCESSORY_FILES: Record<GugaAccessoryId, string> = {
  glasses: 'characters/accessories/glasses.glb',
  headphones: 'characters/accessories/headphones.glb',
  tie: 'characters/accessories/tie.glb',
  backpack: 'characters/accessories/backpack.glb',
};

const ACCESSORY_IDS: readonly GugaAccessoryId[] = ['glasses', 'headphones', 'tie', 'backpack'];
const MOUNT_TAG = 'gugaWardrobeAccessory';

const sharedTextureCache = new Map<string, T.CanvasTexture>();
const cachedAccessoryPrototypes = new Map<GugaAccessoryId, T.Group>();
const pendingAccessoryLoads = new Map<GugaAccessoryId, Promise<T.Group | null>>();
let cachedMaskImage: HTMLImageElement | null = null;
let pendingMaskLoad: Promise<HTMLImageElement | null> | null = null;

function decodeImageBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to decode FatGuga suit mask image'));
    };
    img.src = url;
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load guga suit mask: ${url}`));
    img.src = url;
  });
}

export function getCachedGugaSuitMask(): HTMLImageElement | null {
  return cachedMaskImage;
}

export function getSharedGugaTextureCache(): Map<string, T.CanvasTexture> {
  return sharedTextureCache;
}

/**
 * Loads the 3D-projected FatGuga suit mask through WEG's unified `resource()` pipeline
 * (`worlds/school/textures/fatguga_suit_mask.webp`), caching the decoded image globally.
 */
export function loadGugaSuitMask(signal?: AbortSignal): Promise<HTMLImageElement | null> {
  if (cachedMaskImage) return Promise.resolve(cachedMaskImage);
  if (pendingMaskLoad) return pendingMaskLoad;
  pendingMaskLoad = (async () => {
    try {
      const blob = await resource(worldKey('school', GUGA_SUIT_MASK_FILE), signal);
      signal?.throwIfAborted();
      if (!blob) return null;
      const img = await decodeImageBlob(blob);
      cachedMaskImage = img;
      return img;
    } catch (err) {
      if (signal?.aborted) throw err;
      return null;
    } finally {
      pendingMaskLoad = null;
    }
  })();
  return pendingMaskLoad;
}

/**
 * Returns a globally cached Sculta accessory prototype if already loaded.
 */
export function getCachedGugaAccessoryPrototype(id: GugaAccessoryId): T.Group | undefined {
  return cachedAccessoryPrototypes.get(id);
}

/**
 * Loads a single Sculta accessory GLB through WEG's unified `resource()` pipeline,
 * caching the parsed scene globally across preview and in-game player avatar.
 */
export function loadGugaAccessoryPrototype(
  id: GugaAccessoryId,
  signal?: AbortSignal,
): Promise<T.Group | null> {
  const existing = cachedAccessoryPrototypes.get(id);
  if (existing) return Promise.resolve(existing);
  const pending = pendingAccessoryLoads.get(id);
  if (pending && !signal) return pending;

  const task = (async () => {
    try {
      const blob = await resource(worldKey('school', GUGA_ACCESSORY_FILES[id]), signal);
      signal?.throwIfAborted();
      if (!blob) return null;
      const loader = new GLTFLoader();
      const parsed = await loader.parseAsync(await blob.arrayBuffer(), '');
      signal?.throwIfAborted();
      configureAccessoryMeshes(parsed.scene);
      cachedAccessoryPrototypes.set(id, parsed.scene);
      return parsed.scene;
    } catch (err) {
      if (signal?.aborted) throw err;
      return null;
    } finally {
      if (!signal) {
        pendingAccessoryLoads.delete(id);
      }
    }
  })();

  if (!signal) {
    pendingAccessoryLoads.set(id, task);
  }
  return task;
}

/**
 * Extracts already-loaded Sculta accessory prototypes from `loadCharacterPrototypes()`.
 */
export function extractGugaAccessories(
  prototypes?: Map<string, T.Group>,
): Partial<Record<GugaAccessoryId, T.Group>> {
  const result: Partial<Record<GugaAccessoryId, T.Group>> = {};
  for (const id of ACCESSORY_IDS) {
    const proto = prototypes?.get(`accessories/${id}`) ?? cachedAccessoryPrototypes.get(id);
    if (proto) {
      configureAccessoryMeshes(proto);
      cachedAccessoryPrototypes.set(id, proto);
      result[id] = proto;
    }
  }
  return result;
}

function findBone(root: T.Object3D, shortName: 'Head' | 'Spine2'): T.Object3D | undefined {
  return root.getObjectByName(`mixamorig:${shortName}`) ?? root.getObjectByName(`mixamorig${shortName}`);
}

function configureAccessoryMeshes(group: T.Group): void {
  group.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    obj.castShadow = true;
    obj.receiveShadow = true;
  });
}

/**
 * Loads the 3D-baked FatGuga suit mask and the 4 Sculta-generated accessory GLBs.
 * When `baseUrl` is omitted, resolves via WEG's unified `/api/weg-assets/worlds/school/...` `resource()` pipeline.
 */
export async function loadGugaAppearanceAssets(
  baseUrl?: string,
  loader = new GLTFLoader(),
  signal?: AbortSignal,
): Promise<GugaAppearanceAssets> {
  if (baseUrl) {
    const cleanBase = baseUrl.replace(/\/+$/, '');
    const [maskImage, ...loadedGlbs] = await Promise.all([
      loadImage(`${cleanBase}/textures/fatguga_suit_mask.webp`).catch(() =>
        loadImage(`${cleanBase}/characters/fatguga-suit-mask.png`),
      ),
      ...ACCESSORY_IDS.map((id) => loader.loadAsync(`${cleanBase}/characters/accessories/${id}.glb`)),
    ]);

    const accessories = {} as Record<GugaAccessoryId, T.Group>;
    ACCESSORY_IDS.forEach((id, idx) => {
      const scene = loadedGlbs[idx].scene;
      configureAccessoryMeshes(scene);
      accessories[id] = scene;
    });

    return {
      maskImage,
      accessories,
      textureCache: sharedTextureCache,
    };
  }

  const [maskImage, ...glbs] = await Promise.all([
    loadGugaSuitMask(signal),
    ...ACCESSORY_IDS.map(async (id) => {
      const blob = await resource(worldKey('school', GUGA_ACCESSORY_FILES[id]), signal);
      signal?.throwIfAborted();
      if (!blob) throw new Error(`Missing FatGuga accessory asset: ${GUGA_ACCESSORY_FILES[id]}`);
      const parsed = await loader.parseAsync(await blob.arrayBuffer(), '');
      return parsed.scene;
    }),
  ]);
  if (!maskImage) {
    throw new Error(`Missing FatGuga suit mask asset: ${GUGA_SUIT_MASK_FILE}`);
  }

  const accessories = {} as Record<GugaAccessoryId, T.Group>;
  ACCESSORY_IDS.forEach((id, idx) => {
    const scene = glbs[idx];
    configureAccessoryMeshes(scene);
    accessories[id] = scene;
  });

  return {
    maskImage,
    accessories,
    textureCache: sharedTextureCache,
  };
}

/**
 * Generates a plush-shaded tinted CanvasTexture by remapping dark charcoal suit/hood pixels
 * (where mask > 0) onto the target sRGB color while preserving hair, eyes, belly, beak, feet & zipper.
 */
export function createTintedGugaTexture(
  baseMap: T.Texture,
  maskImage: CanvasImageSource,
  suitHex: number,
  cache?: Map<string, T.CanvasTexture>,
): T.CanvasTexture {
  const cacheKey = `${baseMap.uuid}:${suitHex.toString(16)}`;
  const cached = cache?.get(cacheKey);
  if (cached) return cached;

  const srcImage = baseMap.image as (CanvasImageSource & { width?: number; height?: number }) | undefined;
  const width = srcImage?.width ?? 1024;
  const height = srcImage?.height ?? 1024;

  const baseCanvas = document.createElement('canvas');
  baseCanvas.width = width;
  baseCanvas.height = height;
  const baseCtx = baseCanvas.getContext('2d', { willReadFrequently: true });
  if (!baseCtx || !srcImage) {
    throw new Error('Cannot access 2D canvas context for FatGuga texture tinting');
  }
  baseCtx.drawImage(srcImage, 0, 0, width, height);
  const baseData = baseCtx.getImageData(0, 0, width, height);

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = width;
  maskCanvas.height = height;
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true });
  if (!maskCtx) {
    throw new Error('Cannot access 2D canvas context for FatGuga suit mask');
  }
  maskCtx.drawImage(maskImage, 0, 0, width, height);
  const maskData = maskCtx.getImageData(0, 0, width, height);

  const tr = (suitHex >> 16) & 0xff;
  const tg = (suitHex >> 8) & 0xff;
  const tb = suitHex & 0xff;

  const px = baseData.data;
  const mp = maskData.data;
  for (let i = 0; i < px.length; i += 4) {
    const m = mp[i];
    if (m === 0) continue;
    const alpha = m / 255;
    const r = px[i];
    const g = px[i + 1];
    const b = px[i + 2];

    const luma = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    const lumaNorm = Math.min(1, Math.max(0, (luma - 0.04) / 0.18));
    const shade = 0.62 + 0.45 * lumaNorm;

    const nr = Math.min(255, tr * shade);
    const ng = Math.min(255, tg * shade);
    const nb = Math.min(255, tb * shade);

    px[i] = Math.round(r * (1 - alpha) + nr * alpha);
    px[i + 1] = Math.round(g * (1 - alpha) + ng * alpha);
    px[i + 2] = Math.round(b * (1 - alpha) + nb * alpha);
  }

  baseCtx.putImageData(baseData, 0, 0);

  const tex = new T.CanvasTexture(baseCanvas);
  tex.flipY = baseMap.flipY;
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = baseMap.wrapS;
  tex.wrapT = baseMap.wrapT;
  tex.anisotropy = baseMap.anisotropy;
  tex.needsUpdate = true;

  cache?.set(cacheKey, tex);
  return tex;
}

function mountInRootSpace(root: T.Object3D, bone: T.Object3D, child: T.Object3D, unitPos: readonly [number, number, number]): void {
  root.updateMatrixWorld(true);
  const worldPos = new T.Vector3(unitPos[0], unitPos[1], unitPos[2]);
  root.localToWorld(worldPos);
  const localPos = bone.worldToLocal(worldPos);

  const boneWorldQ = new T.Quaternion();
  bone.getWorldQuaternion(boneWorldQ);
  const rootWorldQ = new T.Quaternion();
  root.getWorldQuaternion(rootWorldQ);

  child.position.copy(localPos);
  child.quaternion.copy(boneWorldQ.invert().multiply(rootWorldQ));
  child.scale.setScalar(1);
  bone.add(child);
}

function removeExistingAccessories(root: T.Object3D): void {
  const toRemove: T.Object3D[] = [];
  root.traverse((obj) => {
    if (obj.userData?.[MOUNT_TAG]) {
      toRemove.push(obj);
    }
  });
  for (const item of toRemove) {
    item.parent?.remove(item);
  }
}

export interface GugaPresetMaterialBinding {
  material: T.MeshStandardMaterial;
  baseMap: T.Texture;
  suitHex: number;
}

function traverseNonAccessoryMeshes(root: T.Object3D, visitor: (mesh: T.Mesh) => void): void {
  if (root.userData?.[MOUNT_TAG]) return;
  if (root instanceof T.Mesh) visitor(root);
  for (const child of root.children) {
    traverseNonAccessoryMeshes(child, visitor);
  }
}

/**
 * Mounts the given Sculta accessory IDs onto FatGuga's `Head` and `Spine2` bones.
 */
export function applyGugaAccessories(
  root: T.Object3D,
  accessoryIds: readonly GugaAccessoryId[],
  accessories: Partial<Record<GugaAccessoryId, T.Group>>,
): { headAccessories: T.Object3D[]; bodyAccessories: T.Object3D[]; allAccessories: T.Object3D[] } {
  removeExistingAccessories(root);
  const headBone = findBone(root, 'Head');
  const spine2Bone = findBone(root, 'Spine2');
  const headAccessories: T.Object3D[] = [];
  const bodyAccessories: T.Object3D[] = [];

  for (const id of accessoryIds) {
    const proto = accessories[id];
    const spec = GUGA_ACCESSORY_MOUNTS[id];
    if (!proto || !spec) continue;
    const targetBone = spec.bone === 'Head' ? headBone : spine2Bone;
    if (!targetBone) continue;
    const accGroup = proto.clone(true);
    accGroup.name = `guga-accessory-${id}`;
    accGroup.userData[MOUNT_TAG] = true;
    configureAccessoryMeshes(accGroup);
    mountInRootSpace(root, targetBone, accGroup, spec.anchor);
    if (spec.bone === 'Head') {
      headAccessories.push(accGroup);
    } else {
      bodyAccessories.push(accGroup);
    }
  }

  return {
    headAccessories,
    bodyAccessories,
    allAccessories: [...headAccessories, ...bodyAccessories],
  };
}

/**
 * Applies masked plush suit/hood recoloring to a FatGuga root using an optional shared
 * per-preset material pool (so all NPCs of the same color share 1 material & 1 CanvasTexture).
 * If `maskImage` is omitted (e.g. still loading asynchronously), clones and binds the preset
 * material immediately and records bindings so the caller can assign the tinted map once decoded.
 */
export function applyGugaSuitTint(
  root: T.Object3D,
  suitHex: number,
  maskImage: CanvasImageSource | null,
  textureCache: Map<string, T.CanvasTexture> = sharedTextureCache,
  materialPool?: Map<string, T.MeshStandardMaterial>,
  pendingBindings?: GugaPresetMaterialBinding[],
): T.MeshStandardMaterial[] {
  const ownedMaterials: T.MeshStandardMaterial[] = [];

  traverseNonAccessoryMeshes(root, (obj) => {
    const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const nextMats = rawMats.map((mat) => {
      if (!(mat instanceof T.MeshStandardMaterial) || !mat.map) return mat;
      const baseMap = mat.map;
      const poolKey = `${baseMap.uuid}:${suitHex.toString(16)}`;
      const pooled = materialPool?.get(poolKey);
      if (pooled) {
        if (maskImage && pooled.map === baseMap) {
          pooled.map = createTintedGugaTexture(baseMap, maskImage, suitHex, textureCache);
          pooled.needsUpdate = true;
        }
        return pooled;
      }

      const cloned = mat.clone();
      cloned.map = maskImage ? createTintedGugaTexture(baseMap, maskImage, suitHex, textureCache) : baseMap;
      cloned.color.setHex(0xffffff);
      cloned.roughness = Math.max(cloned.roughness, 0.92);
      cloned.envMapIntensity = 0.85;
      cloned.transparent = false;
      cloned.depthWrite = true;
      cloned.needsUpdate = true;

      if (materialPool) {
        materialPool.set(poolKey, cloned);
      } else {
        ownedMaterials.push(cloned);
      }
      if (!maskImage && pendingBindings) {
        pendingBindings.push({ material: cloned, baseMap, suitHex });
      }
      return cloned;
    });
    obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
  });

  return ownedMaterials;
}

/**
 * Applies a FatGuga preset (masked plush recolor + bone-mounted Sculta accessories)
 * to a cloned `fatguga.glb` hierarchy without altering its skeleton or geometry.
 */
export function applyGugaAppearance(
  root: T.Object3D,
  presetOrId: GugaPresetId | GugaAppearancePreset,
  assets: GugaAppearanceAssets,
): GugaAppliedAppearance {
  const preset = typeof presetOrId === 'string' ? GUGA_PRESETS[presetOrId] : presetOrId;
  const clonedMaterials =
    preset.suitHex !== null
      ? applyGugaSuitTint(root, preset.suitHex, assets.maskImage, assets.textureCache)
      : [];
  const { headAccessories, bodyAccessories, allAccessories } = applyGugaAccessories(
    root,
    preset.accessories,
    assets.accessories,
  );

  return {
    preset,
    headAccessories,
    bodyAccessories,
    allAccessories,
    dispose() {
      for (const acc of allAccessories) {
        acc.parent?.remove(acc);
      }
      for (const mat of clonedMaterials) {
        mat.dispose();
      }
    },
  };
}
