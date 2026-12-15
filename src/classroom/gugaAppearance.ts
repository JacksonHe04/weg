import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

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

const ACCESSORY_IDS: readonly GugaAccessoryId[] = ['glasses', 'headphones', 'tie', 'backpack'];
const MOUNT_TAG = 'gugaWardrobeAccessory';

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load guga suit mask: ${url}`));
    img.src = url;
  });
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
 */
export async function loadGugaAppearanceAssets(
  baseUrl = '/classroom/characters',
  loader = new GLTFLoader(),
): Promise<GugaAppearanceAssets> {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const [maskImage, ...loadedGlbs] = await Promise.all([
    loadImage(`${cleanBase}/fatguga-suit-mask.png`),
    ...ACCESSORY_IDS.map((id) => loader.loadAsync(`${cleanBase}/accessories/${id}.glb`)),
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
    textureCache: new Map(),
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
  removeExistingAccessories(root);

  const clonedMaterials: T.MeshStandardMaterial[] = [];

  if (preset.suitHex !== null) {
    root.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return;
      const rawMats = Array.isArray(obj.material) ? obj.material : [obj.material];
      const nextMats = rawMats.map((mat) => {
        if (!(mat instanceof T.MeshStandardMaterial) || !mat.map) return mat;
        const cloned = mat.clone();
        cloned.map = createTintedGugaTexture(mat.map, assets.maskImage, preset.suitHex!, assets.textureCache);
        cloned.color.setHex(0xffffff);
        cloned.roughness = Math.max(cloned.roughness, 0.92);
        cloned.envMapIntensity = 0.85;
        cloned.needsUpdate = true;
        clonedMaterials.push(cloned);
        return cloned;
      });
      obj.material = Array.isArray(obj.material) ? nextMats : nextMats[0];
    });
  }

  const headBone = findBone(root, 'Head');
  const spine2Bone = findBone(root, 'Spine2');
  const headAccessories: T.Object3D[] = [];
  const bodyAccessories: T.Object3D[] = [];

  for (const id of preset.accessories) {
    const spec = GUGA_ACCESSORY_MOUNTS[id];
    const targetBone = spec.bone === 'Head' ? headBone : spine2Bone;
    if (!targetBone) continue;
    const accGroup = assets.accessories[id].clone(true);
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

  const allAccessories = [...headAccessories, ...bodyAccessories];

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
