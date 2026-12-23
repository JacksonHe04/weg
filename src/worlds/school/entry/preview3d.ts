import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { loadGuestAvatar } from '../avatarAssets';
import { resource, worldKey } from '../../../platform/storage';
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
} from '../characters/gugaAppearance';
import {
  createGuestAvatarController,
  disposeGuestAvatarModel,
  type GuestAvatarController,
} from '../characters/guestAvatarRig';
import {
  createRiggedGugaVisual,
  isRiggedGugaPrototype,
  updateRiggedGugaPose,
  type GugaRiggedVisual,
} from '../characters/gugaRiggedCharacter';
import { parseAvatarSelection, type ParsedAvatarSelection } from './catalog';

export interface AvatarPreviewStatus {
  state: 'loading' | 'ready' | 'error';
  message?: string;
}

export interface AvatarPreviewHandle {
  setAvatar: (avatarRaw: string) => void;
  retry: () => void;
  resetView: () => void;
  dispose: () => void;
}

const FATGUGA_KEY = worldKey('school', 'characters/fatguga.glb');

let cachedFatGugaProto: T.Group | null = null;
let pendingFatGugaLoad: Promise<T.Group | null> | null = null;

function loadFatGugaPrototype(): Promise<T.Group | null> {
  if (cachedFatGugaProto) return Promise.resolve(cachedFatGugaProto);
  if (pendingFatGugaLoad) return pendingFatGugaLoad;
  pendingFatGugaLoad = (async () => {
    try {
      const blob = await resource(FATGUGA_KEY);
      if (!blob) return null;
      const loader = new GLTFLoader();
      const parsed = await loader.parseAsync(await blob.arrayBuffer(), '');
      if (!isRiggedGugaPrototype(parsed.scene)) return null;
      cachedFatGugaProto = parsed.scene;
      return parsed.scene;
    } catch {
      return null;
    } finally {
      pendingFatGugaLoad = null;
    }
  })();
  return pendingFatGugaLoad;
}

function createContactShadowTexture(): T.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(6, 10, 14, 0.56)');
    grad.addColorStop(0.55, 'rgba(6, 10, 14, 0.24)');
    grad.addColorStop(1, 'rgba(6, 10, 14, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createGroundGlowMaterial(): { geo: T.BufferGeometry; mat: T.MeshBasicMaterial } {
  const geo = new T.RingGeometry(0.38, 0.405, 48);
  geo.rotateX(-Math.PI / 2);
  const mat = new T.MeshBasicMaterial({
    color: 0xf0d295,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  return { geo, mat };
}

/**
 * Lightweight transparent 3D turntable for the entry screen.
 * Shares real FatGuga + Sculta accessories and parent-supplied `loadGuestAvatar()`.
 */
export function createAvatarPreview(
  container: HTMLElement,
  options?: {
    initialAvatar?: string;
    onStatus?: (status: AvatarPreviewStatus) => void;
    onInteract?: () => void;
  },
): AvatarPreviewHandle {
  const reducedMotion =
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(34, 1, 0.1, 20);
  camera.position.set(0, 0.72, 2.38);
  camera.lookAt(0, 0.52, 0);

  const compact =
    document.documentElement.hasAttribute('data-serial') ||
    document.documentElement.hasAttribute('data-qq');
  let renderer: T.WebGLRenderer | null = null;
  try {
    renderer = new T.WebGLRenderer({
      antialias: !compact,
      alpha: true,
      powerPreference: 'default',
    });
  } catch {
    options?.onStatus?.({ state: 'error', message: '当前浏览器暂不支持 3D 预览' });
    return {
      setAvatar() {},
      retry() {},
      resetView() {},
      dispose() {},
    };
  }

  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact ? 1 : 1.75));
  const canvas = renderer.domElement;
  canvas.className = 'weg-entry-canvas';
  canvas.setAttribute('aria-label', '3D 角色预览，可左右拖拽旋转');
  container.appendChild(canvas);

  // Dusk campus-matched 3-point lighting (warm 17:45 west sun + cool sky fill + subtle rim).
  const hemi = new T.HemisphereLight(0xcbe0fa, 0x62503e, 1.38);
  const key = new T.DirectionalLight(0xffd29a, 2.15);
  key.position.set(2.3, 3.1, 2.8);
  const rim = new T.DirectionalLight(0x9bc4ff, 1.05);
  rim.position.set(-2.5, 2.0, -2.2);
  const fill = new T.DirectionalLight(0xffe7c5, 0.45);
  fill.position.set(-0.6, 1.2, 2.2);
  scene.add(hemi, key, rim, fill);

  const stageGroup = new T.Group();
  scene.add(stageGroup);

  const shadowTex = createContactShadowTexture();
  const shadowGeo = new T.PlaneGeometry(1.18, 1.18);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new T.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
  });
  const shadowMesh = new T.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.002;
  stageGroup.add(shadowMesh);

  const groundRing = createGroundGlowMaterial();
  const ringMesh = new T.Mesh(groundRing.geo, groundRing.mat);
  ringMesh.position.y = 0.004;
  stageGroup.add(ringMesh);

  const avatarRoot = new T.Group();
  stageGroup.add(avatarRoot);

  // Interaction & inertia state
  let yaw = 0.24;
  let pitch = 0.04;
  let yawVel = 0;
  let dragging = false;
  let interacted = false;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let lastDragAt = -10;
  let activePointerId: number | null = null;
  let startYaw = 0.24;
  let elapsed = 0;

  let gugaVis: GugaRiggedVisual | null = null;
  let guestCtrl: GuestAvatarController | null = null;
  let lastRequestedRaw = options?.initialAvatar ?? 'helper-black';
  let currentSelection: ParsedAvatarSelection = parseAvatarSelection(lastRequestedRaw);
  let loadToken = 0;
  let disposed = false;
  let rafId = 0;
  let lastFrameMs = performance.now();
  let flourishUntil = 0;

  const clearVisuals = () => {
    if (gugaVis) {
      for (const mat of gugaVis.materials) mat.dispose();
      avatarRoot.remove(gugaVis.root);
      gugaVis = null;
    }
    if (guestCtrl) {
      avatarRoot.remove(guestCtrl.root);
      guestCtrl.dispose();
      guestCtrl = null;
    }
  };

  const emitStatus = (status: AvatarPreviewStatus) => {
    if (!disposed) options?.onStatus?.(status);
  };

  const loadSelection = (sel: ParsedAvatarSelection, force = false) => {
    if (disposed) return;
    currentSelection = sel;
    const token = ++loadToken;
    flourishUntil = elapsed + 2.4;

    if (sel.species === 'guga') {
      const mountGuga = (proto: T.Group) => {
        if (disposed || token !== loadToken) return;
        clearVisuals();
        const cachedMask = getCachedGugaSuitMask();
        const sharedTexCache = getSharedGugaTextureCache();
        const pendingBindings: GugaPresetMaterialBinding[] = [];
        const scultaAccessories: Partial<Record<GugaAccessoryId, T.Group>> = extractGugaAccessories();

        gugaVis = createRiggedGugaVisual(proto, 1.0, 0.35, {
          appearancePreset: sel.gugaPreset,
          extraAccessories: sel.accessories,
          overrideAccessories: true,
          scultaAccessories,
          maskImage: cachedMask,
          textureCache: sharedTexCache,
          pendingBindings,
        });
        avatarRoot.add(gugaVis.root);
        emitStatus({ state: 'ready' });

        if (pendingBindings.length > 0 && !cachedMask) {
          void loadGugaSuitMask().then((maskImg) => {
            if (disposed || token !== loadToken || !maskImg) return;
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

        const missingAcc = sel.accessories.filter((id) => !getCachedGugaAccessoryPrototype(id));
        if (missingAcc.length > 0) {
          void Promise.all(missingAcc.map((id) => loadGugaAccessoryPrototype(id).then((m) => [id, m] as const))).then(
            (entries) => {
              if (disposed || token !== loadToken || !gugaVis) return;
              const merged = extractGugaAccessories();
              let changed = false;
              for (const [id, model] of entries) {
                if (model) {
                  merged[id] = model;
                  changed = true;
                }
              }
              if (!changed) return;
              const mounted = applyGugaAccessories(gugaVis.root, sel.accessories, merged);
              gugaVis.headAccessories = mounted.headAccessories;
            },
          );
        }
      };

      if (cachedFatGugaProto && !force) {
        mountGuga(cachedFatGugaProto);
        return;
      }
      if (!gugaVis) {
        emitStatus({ state: 'loading' });
      }
      void loadFatGugaPrototype().then((proto) => {
        if (disposed || token !== loadToken) return;
        if (!proto) {
          clearVisuals();
          emitStatus({ state: 'error', message: '形象加载失败' });
          return;
        }
        mountGuga(proto);
      });
      return;
    }

    // Guest real GLB avatars (奶蛙 / 大肥鱼) — lazy-loaded only when selected.
    const guestId = sel.species;
    clearVisuals();
    emitStatus({ state: 'loading' });
    void loadGuestAvatar(guestId)
      .then((model) => {
        if (disposed || token !== loadToken) {
          disposeGuestAvatarModel(model);
          return;
        }
        const ctrl = createGuestAvatarController(guestId, model, {
          enableShadows: false,
          previewMode: true,
          ownsAssets: true,
        });
        if (guestId === 'dafeiyu') {
          ctrl.playClip(['look', 'idle'], 0.15);
          flourishUntil = elapsed + 2.8;
        }
        guestCtrl = ctrl;
        avatarRoot.add(ctrl.root);
        emitStatus({ state: 'ready' });
      })
      .catch(() => {
        if (disposed || token !== loadToken) return;
        clearVisuals();
        emitStatus({ state: 'error', message: '形象加载失败' });
      });
  };

  const resize = () => {
    if (disposed || !renderer) return;
    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);
    camera.aspect = width / height;
    const tightAspect = width / height;
    const dist = tightAspect < 0.95 ? 2.52 : tightAspect > 1.3 ? 2.28 : 2.38;
    camera.position.set(0, 0.72, dist);
    camera.lookAt(0, 0.50, 0);
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  };

  const observer = new ResizeObserver(resize);
  observer.observe(container);
  resize();

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragging = true;
    activePointerId = e.pointerId;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    yawVel = 0;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events without capture support.
    }
    if (!interacted) {
      interacted = true;
      options?.onInteract?.();
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!dragging || activePointerId !== e.pointerId) return;
    const dx = e.clientX - lastPointerX;
    const dy = e.clientY - lastPointerY;
    lastPointerX = e.clientX;
    lastPointerY = e.clientY;
    yaw += dx * 0.011;
    pitch = T.MathUtils.clamp(pitch + dy * 0.0045, -0.18, 0.32);
    yawVel = dx * 0.16;
    lastDragAt = elapsed;
  };

  const endDrag = (e: PointerEvent) => {
    if (activePointerId !== e.pointerId) return;
    dragging = false;
    activePointerId = null;
    lastDragAt = elapsed;
  };

  const onDoubleClick = () => {
    yaw = startYaw;
    pitch = 0.04;
    yawVel = 0;
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);
  canvas.addEventListener('dblclick', onDoubleClick);

  const tick = (nowMs: number) => {
    if (disposed || !renderer) return;
    rafId = requestAnimationFrame(tick);
    const dt = Math.min((nowMs - lastFrameMs) / 1000, 0.05);
    lastFrameMs = nowMs;
    elapsed += dt;

    if (!dragging) {
      if (Math.abs(yawVel) > 0.005) {
        yaw += yawVel * dt;
        yawVel *= Math.exp(-5.5 * dt);
      } else if (!reducedMotion && elapsed - lastDragAt > 2.6) {
        yaw += Math.sin(elapsed * 0.45) * 0.09 * dt;
      }
      pitch = T.MathUtils.damp(pitch, 0.04, 3.2, dt);
    }

    stageGroup.rotation.y = yaw;
    stageGroup.rotation.x = pitch;

    if (gugaVis) {
      updateRiggedGugaPose(gugaVis, {
        elapsed,
        stridePhase: 0,
        speed: 0,
        motionWeight: 0,
        standing: true,
        gazeYawOffset: Math.sin(elapsed * 0.7) * 0.12,
      });
    } else if (guestCtrl) {
      if (guestCtrl.id === 'dafeiyu' && elapsed > flourishUntil) {
        guestCtrl.playClip(['idle'], 0.45);
        flourishUntil = Number.POSITIVE_INFINITY;
      }
      guestCtrl.update(dt, {
        elapsed,
        stridePhase: 0,
        speed: 0,
        motionWeight: 0,
        posture: 'stand',
        firstPerson: false,
        lookPitch: 0,
      });
    }

    renderer.render(scene, camera);
  };

  rafId = requestAnimationFrame(tick);
  loadSelection(currentSelection);

  return {
    setAvatar(avatarRaw: string) {
      const next = parseAvatarSelection(avatarRaw);
      const sameSelection =
        next.species === currentSelection.species &&
        next.gugaPreset === currentSelection.gugaPreset &&
        next.accessories.length === currentSelection.accessories.length &&
        next.accessories.every((a, i) => a === currentSelection.accessories[i]);
      lastRequestedRaw = avatarRaw;
      if (sameSelection) return;
      loadSelection(next);
    },
    retry() {
      loadSelection(parseAvatarSelection(lastRequestedRaw), true);
    },
    resetView() {
      yaw = startYaw;
      pitch = 0.04;
      yawVel = 0;
    },
    dispose() {
      disposed = true;
      loadToken++;
      cancelAnimationFrame(rafId);
      observer.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', endDrag);
      canvas.removeEventListener('pointercancel', endDrag);
      canvas.removeEventListener('dblclick', onDoubleClick);
      clearVisuals();
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      groundRing.geo.dispose();
      groundRing.mat.dispose();
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
        // Zero backing-store dimensions immediately so iOS WebKit reclaims VRAM before iframe boot.
        canvas.width = 0;
        canvas.height = 0;
        canvas.remove();
        renderer = null;
      }
    },
  };
}
