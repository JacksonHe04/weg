import * as T from 'three';
import { createQualitySampler } from '../../../engine/rendering/adaptiveQuality';
import { DAYTIME_PRESET, ROOM } from '../campus/constants';
import { seededRandom } from '../campus/parts';
import type { OpticsPostPass, PostStageState } from './opticsPost';

export interface OpticsLightInput {
  id?: 'daytime' | 'dusk';
  sunDir: T.Vector3;
  exposure: number;
  shaftStrength: number;
  duskWeight?: number;
  nightWeight?: number;
  overcastWeight?: number;
  stormWeight?: number;
}

export interface OpticsPipeline {
  prepare: () => Promise<void>;
  light: (moment: OpticsLightInput) => void;
  resize: (cssW: number, cssH: number) => void;
  render: (time: number) => void;
  getSceneRenderInfo: () => { calls: number; triangles: number };
  getQualityTierName: () => 'ultra' | 'high' | 'balanced' | 'low';
  dispose: () => void;
}

interface QualityTier {
  name: 'ultra' | 'high' | 'balanced' | 'low';
  renderScale: number;
  msaaSamples: number;
  bloom: boolean;
  shafts: boolean;
  ao: boolean;
  glare: boolean;
  shadowMaxSize: number;
}

const QUALITY_TIERS: readonly QualityTier[] = [
  { name: 'ultra', renderScale: 1.0, msaaSamples: 2, bloom: true, shafts: true, ao: true, glare: true, shadowMaxSize: 2048 },
  { name: 'high', renderScale: 0.85, msaaSamples: 0, bloom: true, shafts: false, ao: true, glare: true, shadowMaxSize: 1536 },
  { name: 'balanced', renderScale: 0.75, msaaSamples: 0, bloom: false, shafts: false, ao: false, glare: false, shadowMaxSize: 1024 },
  { name: 'low', renderScale: 0.55, msaaSamples: 0, bloom: false, shafts: false, ao: false, glare: false, shadowMaxSize: 512 },
];

// These static batches span multiple buildings. Compact a copy of the original
// transforms into the visible prefix; keep the original conservative bounds.
function detailBatches(scene: T.Scene) {
  const buffers: Array<(position: T.Vector3, parkRangeSq: number, farDeskRangeSq: number) => void> = [];
  scene.updateMatrixWorld();
  scene.traverse(obj => {
    if (!(obj instanceof T.InstancedMesh)) return;
    const { deskRange, parkingSlots } = obj.userData;
    if (!deskRange && !parkingSlots) return;
    const entries = Array.from({ length: obj.count }, (_, i) => {
      const matrix = new T.Matrix4();
      obj.getMatrixAt(i, matrix);
      const center = parkingSlots
        ? new T.Vector3().copy(parkingSlots[i])
        : new T.Vector3().setFromMatrixPosition(matrix).applyMatrix4(obj.matrixWorld);
      const color = obj.instanceColor ? new T.Color() : undefined;
      if (color) obj.getColorAt(i, color);
      return { matrix, center, color, selected: true };
    });
    buffers.push((position, parkRangeSq, farDeskRangeSq) => {
      let dirty = false;
      const nearCutSq = 18 ** 2;
      for (const entry of entries) {
        const d = position.distanceToSquared(entry.center);
        // Keep near rooms crisp while culling sub-pixel far desks behind tinted glass (>farDeskRange).
        const selected = parkingSlots
          ? d < parkRangeSq
          : deskRange === 'near'
            ? d < nearCutSq
            : d >= nearCutSq && d < farDeskRangeSq;
        if (selected !== entry.selected) dirty = true;
        entry.selected = selected;
      }
      if (!dirty) return;
      obj.count = 0;
      for (const entry of entries) {
        if (!entry.selected) continue;
        obj.setMatrixAt(obj.count, entry.matrix);
        if (entry.color) obj.setColorAt(obj.count, entry.color);
        obj.count++;
      }
      obj.visible = obj.count > 0;
      obj.instanceMatrix.needsUpdate = true;
      if (obj.instanceColor) obj.instanceColor.needsUpdate = true;
    });
  });
  const last = new T.Vector3(Infinity, Infinity, Infinity);
  let lastTier = '';
  return (position: T.Vector3, tierName: QualityTier['name']) => {
    if (lastTier === tierName && last.distanceToSquared(position) < 0.25) return;
    last.copy(position);
    lastTier = tierName;
    const parkRange = tierName === 'low' ? 62 : tierName === 'balanced' ? 80 : 100;
    const farDeskRange = tierName === 'low' ? 52 : tierName === 'balanced' ? 65 : 85;
    for (const update of buffers) update(position, parkRange * parkRange, farDeskRange * farDeskRange);
  };
}

export function createOpticsPipeline(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  camera: T.PerspectiveCamera,
  sun: T.DirectionalLight,
  updateGrass: (position: T.Vector3) => void,
): OpticsPipeline {
  const updateBatches = detailBatches(scene);
  const maxTexSize = Math.max(1024, renderer.capabilities.maxTextureSize || 4096);
  const maxSamples = renderer.capabilities.maxSamples ?? 0;
  const isMobile =
    typeof navigator !== 'undefined' &&
    (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
      (navigator.maxTouchPoints > 1 && Math.min(window.innerWidth, window.innerHeight) < 900));
  const lowMem = typeof navigator !== 'undefined' && ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4;
  const compact = renderer.domElement.hasAttribute('data-compact');
  const lowTierDevice = compact || isMobile || lowMem || maxTexSize <= 4096;
  const minTierIndex = compact ? 3 : lowTierDevice ? 1 : 0;
  // Start on low (mobile/compact) or balanced (desktop) with direct-to-screen rendering (zero offscreen VRAM).
  let tierIndex = lowTierDevice ? 3 : 2;

  const needsPost = (tier: QualityTier) => !compact && (tier.ao || tier.bloom || tier.shafts || tier.glare);

  const initialTier = QUALITY_TIERS[tierIndex];
  const postState: PostStageState = {
    dusk: 0,
    night: 0,
    overcast: 0,
    storm: 0,
    bloomThreshold: 0.88,
    shaftStrength: DAYTIME_PRESET.shaftStrength,
    sunDir: DAYTIME_PRESET.sunDir.clone(),
    ao: initialTier.ao,
    bloom: initialTier.bloom,
    shafts: initialTier.shafts,
    glare: initialTier.glare,
    samples: initialTier.msaaSamples,
  };

  let postPass: OpticsPostPass | null = null;
  let postLoading = false;
  let disposed = false;
  let outdoorExposure = DAYTIME_PRESET.exposure;
  let lastSceneCalls = 0;
  let lastSceneTriangles = 0;
  let lastCssW = Math.max(1, window.innerWidth || 1280);
  let lastCssH = Math.max(1, window.innerHeight || 720);
  let lastRenderW = 1;
  let lastRenderH = 1;
  let contextLost = renderer.getContext().isContextLost();

  const ensurePostPass = () => {
    if (postPass || postLoading || disposed || compact) return;
    postLoading = true;
    void import('./opticsPost')
      .then(({ createOpticsPostPass }) => {
        if (disposed || contextLost) return;
        postPass = createOpticsPostPass(camera, sun, maxSamples, QUALITY_TIERS[tierIndex].msaaSamples);
        postPass.syncState(postState);
        postPass.setSize(lastRenderW, lastRenderH);
      })
      .catch(() => {
        // Keep direct-to-screen rendering if optional post-processing chunk fails.
      })
      .finally(() => {
        postLoading = false;
      });
  };

  const applyShadowCap = (cap: number) => {
    const targetShadow = Math.min(cap, maxTexSize, lowTierDevice ? 1024 : 2048);
    if (sun.shadow.mapSize.x !== targetShadow || sun.shadow.mapSize.y !== targetShadow) {
      sun.shadow.mapSize.set(targetShadow, targetShadow);
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
      renderer.shadowMap.needsUpdate = true;
    }
  };
  applyShadowCap(initialTier.shadowMaxSize);

  const applySize = (cssW = lastCssW, cssH = lastCssH) => {
    lastCssW = cssW;
    lastCssH = cssH;
    if (contextLost) return;
    const tier = QUALITY_TIERS[tierIndex];
    const maxDpr = compact ? 1.2 : isMobile ? 1.5 : 2.0;
    const pixelBudget = compact ? 640000 : isMobile ? 921600 : 1382400;
    const baseDpr = Math.min(maxDpr, window.devicePixelRatio || 1, Math.sqrt(pixelBudget / Math.max(1, cssW * cssH)));
    const maxRenderDim = Math.min(maxTexSize, 4096);
    const w = Math.min(maxRenderDim, Math.max(2, Math.ceil(cssW * baseDpr * tier.renderScale)));
    const h = Math.min(maxRenderDim, Math.max(2, Math.ceil(cssH * baseDpr * tier.renderScale)));
    lastRenderW = w;
    lastRenderH = h;
    renderer.setSize(w, h, false);
    postPass?.setSize(w, h);
    renderer.domElement.dataset.qualityLevel = `${tierIndex}:${tier.name}`;
    renderer.domElement.dataset.renderScale = String(tier.renderScale);
  };

  const syncTierState = (tier: QualityTier) => {
    postState.ao = tier.ao;
    postState.bloom = tier.bloom;
    postState.shafts = tier.shafts;
    postState.glare = tier.glare;
    postState.samples = tier.msaaSamples;
    if (needsPost(tier)) {
      ensurePostPass();
      postPass?.setSamples(tier.msaaSamples);
      postPass?.syncState(postState);
    }
  };

  const applyQualityTier = (nextIndex: number) => {
    const clamped = Math.max(minTierIndex, Math.min(QUALITY_TIERS.length - 1, nextIndex));
    if (clamped === tierIndex) return;
    tierIndex = clamped;
    const tier = QUALITY_TIERS[tierIndex];
    syncTierState(tier);
    applyShadowCap(tier.shadowMaxSize);
    applySize();
  };

  const canvas = renderer.domElement;
  const onContextLost = (e: Event) => {
    e.preventDefault();
    contextLost = true;
    canvas.dataset.webglContext = 'lost';
  };
  const onContextRestored = () => {
    contextLost = false;
    canvas.dataset.webglContext = 'restored';
    postPass?.dispose();
    postPass = null;
    tierIndex = Math.min(QUALITY_TIERS.length - 1, Math.max(minTierIndex, tierIndex + 1));
    const tier = QUALITY_TIERS[tierIndex];
    syncTierState(tier);
    applyShadowCap(tier.shadowMaxSize);
    applySize();
    renderer.shadowMap.needsUpdate = true;
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  const sampleQuality = createQualitySampler(performance.now(), {
    windowMs: 500,
    warmupMs: 1200,
    maxGapMs: 450,
    lowFps: isMobile ? 28 : 32,
    criticalFps: 18,
    highFps: 52,
    slowWindows: 2,
    fastWindows: 8,
    recoveryDelayMs: 12_000,
  });

  return {
    light(moment: OpticsLightInput) {
      const duskW = moment.duskWeight ?? (moment.id === 'dusk' ? 1 : 0);
      const nightW = moment.nightWeight ?? 0;
      const overcastW = moment.overcastWeight ?? 0;
      const stormW = moment.stormWeight ?? 0;
      postState.dusk = duskW;
      postState.night = nightW;
      postState.overcast = overcastW;
      postState.storm = stormW;
      postState.bloomThreshold = T.MathUtils.lerp(0.88, 0.52, nightW);
      outdoorExposure = moment.exposure;
      postState.sunDir.copy(moment.sunDir);
      postState.shaftStrength = moment.shaftStrength;
      postPass?.syncState(postState);
    },
    resize(cssW: number, cssH: number) {
      applySize(cssW, cssH);
    },
    async prepare() {
      // Submit program links together so desktop drivers can compile in parallel.
      // Skip on compact/mobile and never let optional precompile abort startup.
      if (compact || isMobile || !renderer.extensions.has('KHR_parallel_shader_compile')) return;
      const previous = renderer.getRenderTarget();
      const prevTone = renderer.toneMapping;
      try {
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.setRenderTarget(null);
        await renderer.compileAsync(scene, camera);
      } catch {
        // Optional parallel warmup failed (e.g. Safari/WebKit quirk); fall back to normal first-frame compile.
      } finally {
        renderer.toneMapping = prevTone;
        renderer.setRenderTarget(previous);
      }
    },
    render(time: number) {
      if (contextLost || renderer.getContext().isContextLost()) return;
      if (document.hidden && lastSceneCalls > 0) return;

      const step = sampleQuality(document.hidden ? undefined : performance.now(), tierIndex > minTierIndex);
      if (step) applyQualityTier(tierIndex + step);
      const tier = QUALITY_TIERS[tierIndex];
      updateGrass(camera.position);
      updateBatches(camera.position, tier.name);
      // Compensate for the lower light level under the roof, fading out across
      // the gallery so sunlit paving keeps its contrast as we leave the room.
      const { x, z } = camera.position;
      const distance = Math.max(Math.abs(x) - ROOM.halfW, Math.abs(z) - ROOM.halfL);
      const inside = 1 - T.MathUtils.smoothstep(distance, 0, ROOM.corridorWidth + 1);
      const exposure = outdoorExposure * (1 + inside * (0.255 - 0.12 * postState.dusk));

      if (!needsPost(tier) || !postPass) {
        if (needsPost(tier)) ensurePostPass();
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.toneMappingExposure = exposure * 0.94;
        renderer.setRenderTarget(null);
        renderer.render(scene, camera);
        lastSceneCalls = renderer.info.render.calls;
        lastSceneTriangles = renderer.info.render.triangles;
        return;
      }

      const info = postPass.render(renderer, scene, camera, sun, time, exposure, postState);
      lastSceneCalls = info.calls;
      lastSceneTriangles = info.triangles;
    },
    getSceneRenderInfo() {
      return { calls: lastSceneCalls, triangles: lastSceneTriangles };
    },
    getQualityTierName() {
      return QUALITY_TIERS[tierIndex].name;
    },
    dispose() {
      disposed = true;
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      postPass?.dispose();
      postPass = null;
    },
  };
}

/**
 * Floating sunlit chalk/afternoon dust motes inside the classroom.
 * Samples the live sun shadow map so motes ONLY sparkle inside diagonal window sunbeams.
 */
export function createSunlitDust(scene: T.Scene, sun: T.DirectionalLight): (t: number) => void {
  const rng = seededRandom(433802);
  const count = 950;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rng() - 0.5) * (ROOM.width - 0.5);
    positions[i * 3 + 1] = 0.25 + rng() * (ROOM.height - 0.55);
    positions[i * 3 + 2] = (rng() - 0.5) * (ROOM.length - 0.6);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));

  const timeUniform = { value: 0 };
  const sunDepthUniform = { value: null as T.DepthTexture | null };

  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: {
      uTime: timeUniform,
      uSunDir: { value: DAYTIME_PRESET.sunDir.clone() },
      uWorldToSun: { value: sun.shadow.matrix },
      uSunDepth: sunDepthUniform,
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform mat4 uWorldToSun;
      varying vec3 vShadowUV;
      varying float vAlpha;

      void main() {
        float id = float(gl_VertexID);
        float t = uTime * 0.42 + id * 2.137;
        vec3 p = position + vec3(
          0.16 * cos(t * 0.9),
          0.08 * sin(t * 1.3),
          0.22 * sin(t * 0.65)
        );
        vec3 toP = p - cameraPosition;
        float dist = length(toP);
        vec4 sCoord = uWorldToSun * vec4(p, 1.0);
        vShadowUV = sCoord.xyz / sCoord.w;

        float phase = 0.08 + 0.72 * pow(max(0.0, dot(normalize(toP), uSunDir)), 5.0);
        vAlpha = phase * (1.0 - smoothstep(2.5, 8.5, dist)) * smoothstep(0.25, 1.0, dist) * (0.65 + 0.35 * sin(t * 4.2));
        gl_PointSize = clamp(4.2 / max(0.25, dist), 1.4, 5.8);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform highp sampler2DShadow uSunDepth;
      varying vec3 vShadowUV;
      varying float vAlpha;

      void main() {
        if (vShadowUV.x <= 0.0 || vShadowUV.x >= 1.0 || vShadowUV.y <= 0.0 || vShadowUV.y >= 1.0) discard;
        float glow = 1.0 - smoothstep(0.0, 0.5, length(gl_PointCoord - 0.5));
        float lit = texture(uSunDepth, vShadowUV);
        gl_FragColor = vec4(1.0, 0.91, 0.72, glow * vAlpha * lit * 0.65);
      }
    `,
  });

  const points = new T.Points(geo, mat);
  points.frustumCulled = true;
  scene.add(points);

  return (t: number) => {
    timeUniform.value = t;
    mat.uniforms.uSunDir.value.subVectors(sun.position, sun.target.position).normalize();
    if (sun.shadow.map?.depthTexture && sunDepthUniform.value !== sun.shadow.map.depthTexture) {
      sunDepthUniform.value = sun.shadow.map.depthTexture;
    }
  };
}
