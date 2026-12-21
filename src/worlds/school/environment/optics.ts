import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { DAYTIME_PRESET, ROOM } from '../../../classroom/constants';
import { seededRandom } from '../../../classroom/parts';

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const RECONSTRUCT_GLSL = /* glsl */ `
  varying vec2 vUv;
  uniform highp sampler2D uDepthTex;
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform vec3 uSunDir;

  float hash12(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  vec3 viewPoint(vec2 uv) {
    float z = textureLod(uDepthTex, uv, 0.0).r;
    z = z * 2.0 - 1.0;
    vec4 h = uInvProj * vec4(uv * 2.0 - 1.0, z, 1.0);
    return h.xyz / h.w;
  }
`;

const CONTACT_AO_GLSL = /* glsl */ `
  uniform vec2 uPx;

  float horizonAO(vec2 uv, vec3 p) {
    float distZ = -p.z;
    if (distZ > 18.0 || distZ < 0.08) return 1.0;
    vec3 a = viewPoint(uv + vec2(uPx.x, 0.0)) - p;
    vec3 b = p - viewPoint(uv - vec2(uPx.x, 0.0));
    vec3 c = viewPoint(uv + vec2(0.0, uPx.y)) - p;
    vec3 d = p - viewPoint(uv - vec2(0.0, uPx.y));
    vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));

    float ang = 6.2831853 * hash12(gl_FragCoord.xy);
    vec2 dir = vec2(cos(ang), sin(ang));
    float occ = 0.0;
    float r = min(84.0, 0.34 / (distZ * uPx.y));
    mat2 turn = mat2(-0.73737, 0.67549, -0.67549, -0.73737);

    for (int j = 0; j < 10; j++) {
      float t = (float(j) + 0.5) / 10.0;
      vec2 tap = uv + round(dir * (1.4 + r * t * t)) * uPx;
      if (tap.x <= 0.001 || tap.x >= 0.999 || tap.y <= 0.001 || tap.y >= 0.999) {
        dir = turn * dir;
        continue;
      }
      vec3 v = viewPoint(tap) - p;
      float len = length(v);
      float h = max(0.0, dot(n, v) / max(len, 0.0001) - 0.085);
      occ += h * max(0.0, 1.0 - len * len * 3.8);
      dir = turn * dir;
    }
    return clamp(1.0 - occ * 0.232, 0.32, 1.0);
  }
`;

const SHAFTS_FRAG = /* glsl */ `
  ${RECONSTRUCT_GLSL}
  uniform highp sampler2DShadow uShadowTex;
  uniform mat4 uWorldToSun;
  uniform float uShaftStrength;

  void main() {
    vec3 viewPos = viewPoint(vUv);
    vec3 rayW = mat3(uCamWorld) * viewPos;
    float maxDist = min(13.5, length(rayW));
    vec3 dirW = normalize(rayW);
    vec3 camPos = uCamWorld[3].xyz;

    vec3 stepW = dirW * (maxDist / 26.0);
    float jitter = fract(hash12(gl_FragCoord.xy)*5.237);
    vec3 sampleW = camPos + stepW * jitter;

    float lit = 0.0;
    for (int i = 0; i < 26; i++) {
      // Confine dust-shaft scattering predominantly to the classroom interior volume
      float inRoom =
        step(${(-ROOM.halfW - 0.1).toFixed(2)}, sampleW.x) *
        step(sampleW.x, ${(ROOM.halfW + 0.15).toFixed(2)}) *
        step(${(-ROOM.halfL - 0.1).toFixed(2)}, sampleW.z) *
        step(sampleW.z, ${(ROOM.halfL + 0.1).toFixed(2)}) *
        step(0.05, sampleW.y) *
        step(sampleW.y, ${(ROOM.height - 0.05).toFixed(2)});
      if (inRoom > 0.5) {
        vec4 sCoord = uWorldToSun * vec4(sampleW, 1.0);
        vec3 suv = sCoord.xyz / sCoord.w;
        if (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0 && suv.z > 0.0 && suv.z < 1.0) {
          lit += textureLod(uShadowTex, suv, 0.0);
        }
      }
      sampleW += stepW;
    }

    float mu = max(0.0, dot(dirW, uSunDir));
    float mie = 0.45 + 1.25 / (0.13 + (1.0 - mu) * (1.0 - mu) * 4.5);
    float density = (lit / 26.0) * maxDist * 0.0115 * mie * uShaftStrength;
    vec3 beamCol = vec3(1.0, 0.89, 0.68) * min(density, 0.48);
    gl_FragColor = vec4(beamCol, 1.0);
  }
`;

const DOWNSAMPLE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 uTexel;
  uniform sampler2D uSrc;
  uniform float uFirst;
  uniform float uBloomThreshold;

  vec3 tap(vec2 offset) {
    vec3 c = texture2D(uSrc, vUv + offset * uTexel).rgb;
    if (uFirst > 0.5) {
      c = max(min(c, vec3(10.0)) - vec3(uBloomThreshold), vec3(0.0));
    }
    return c;
  }

  void main() {
    vec3 sum = 4.0 * tap(vec2(0.0));
    for (int i = 0; i < 4; i++) {
      vec2 d = vec2(i >= 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0);
      sum += 2.0 * tap(d * 0.95) + tap(d * 2.1);
    }
    gl_FragColor = vec4(sum / 16.0, 1.0);
  }
`;

const FILM_FRAG = /* glsl */ `
  ${RECONSTRUCT_GLSL}
  ${CONTACT_AO_GLSL}

  uniform sampler2D uSceneHDR;
  uniform sampler2D uBeams;
  uniform sampler2D uBlur0;
  uniform sampler2D uBlur1;
  uniform sampler2D uBlur2;
  uniform sampler2D uBlur3;
  uniform sampler2D uBlur4;
  uniform float uTime;
  uniform float uExposure;
  uniform vec3 uSunScreen;
  uniform float uDusk;
  uniform float uNight;
  uniform float uOvercast;
  uniform float uStorm;
  uniform float uEnableAO;
  uniform float uEnableBloom;
  uniform float uEnableShafts;
  uniform float uEnableGlare;
  // Estimate visible area of the sun through muntins, moving blades and leaves.
  vec3 veilingGlare(){
    if(uNight > 0.85 || uStorm > 0.78 || uOvercast > 0.72) return vec3(0.);
    vec2 centre=uSunScreen.xy;
    if(uSunScreen.z<.1||max(abs(centre.x-.5),abs(centre.y-.5))>.501)return vec3(0.);
    vec2 delta=(vUv-centre)*vec2(uPx.y/uPx.x,1.);
    float d2=dot(delta,delta);
    float open=0.;
    for(int i=0;i<7;i++){
      float a=2.39996*float(i);
      vec2 tap=centre+vec2(cos(a),sin(a))*.004*sqrt(float(i));
      open+=step(.999992,textureLod(uDepthTex,tap,0.).r);
    }
    vec2 ghost=(vUv-.5)+.515*(centre-.5);
    float halo=.0055/(.004+d2)+.042*exp(-5.4*d2);
    float flare=.075*exp(-240.*dot(ghost,ghost));
    float streak=exp(-abs(delta.y)*240.-abs(delta.x)*9.);
    float weatherFade = (1.0 - smoothstep(0.15, 0.78, uStorm)) * (1.0 - smoothstep(0.18, 0.72, uOvercast));
    return weatherFade * (1.0 - smoothstep(0.25, 0.85, uNight)) * open/7.*(halo+flare+.36*streak)*mix(.24,.64,uDusk)*mix(vec3(1.,.95,.86),vec3(1.,.62,.28),uDusk);
  }

  vec3 filmicShoulder(vec3 x) {
    x = max(x - vec3(0.003), vec3(0.0));
    float y = dot(x, vec3(0.24, 0.68, 0.08));
    x = mix(x, vec3(y), 0.08 * smoothstep(1.1, 4.2, y));
    vec3 f = (x * (2.48 * x + 0.04)) / (x * (2.43 * x + 0.72) + 0.145);
    return clamp(f, 0.0, 1.0);
  }

  void main() {
    vec2 centered = vUv * 2.0 - 1.0;
    float r2 = dot(centered, centered);
    // Very gentle optical CA at screen corners
    vec2 ca = centered * r2 * 0.00028;

    vec3 col = vec3(
      texture2D(uSceneHDR, vUv + ca).r,
      texture2D(uSceneHDR, vUv).g,
      texture2D(uSceneHDR, vUv - ca).b
    );

    if (uEnableAO > 0.5) {
      vec3 vp = viewPoint(vUv);
      float lumaPre = dot(col, vec3(0.3, 0.6, 0.1));
      if (lumaPre < 1.8) {
        float ao = horizonAO(vUv, vp);
        col *= mix(ao, 1.0, smoothstep(0.55, 1.6, lumaPre));
      }
    }

    vec3 bloom = vec3(0.0);
    if (uEnableBloom > 0.5) {
      bloom =
        0.24 * texture2D(uBlur0, vUv).rgb +
        0.22 * texture2D(uBlur1, vUv).rgb +
        0.20 * texture2D(uBlur2, vUv).rgb +
        0.24 * texture2D(uBlur3, vUv).rgb +
        0.26 * texture2D(uBlur4, vUv).rgb;
    }
    vec3 beams = vec3(0.0);
    if (uEnableShafts > 0.5) {
      // Average jitter in the low-resolution volume before composing the shafts.
      vec2 span=3.23*uPx;
      beams=texture2D(uBeams,vUv).rgb*.24;
      beams+=.19*(texture2D(uBeams,vUv+span).rgb+texture2D(uBeams,vUv-span).rgb+
        texture2D(uBeams,vUv+vec2(span.x,-span.y)).rgb+texture2D(uBeams,vUv+vec2(-span.x,span.y)).rgb);
    }

    float sunnyDay = (1.0 - smoothstep(0.12, 0.75, uDusk)) * (1.0 - smoothstep(0.12, 0.72, uNight)) * (1.0 - 0.78 * uOvercast) * (1.0 - 0.85 * uStorm);
    float bloomGain = mix(mix(mix(0.14, 0.095, sunnyDay), 0.22, uDusk), 0.28, uNight);
    vec3 glare = uEnableGlare > 0.5 ? veilingGlare() : vec3(0.0);
    col += bloom * bloomGain + beams * mix(vec3(.96,.95,.93),vec3(1.,.64,.32),uDusk)+glare;
    // Gentle optical vignette
    col *= 1.0 - 0.07 * r2 - 0.075*r2*r2;

    vec3 film = filmicShoulder(col * uExposure);
    float luma = dot(film, vec3(0.23, 0.69, 0.08));
    // Crisp, bright neutral-white daylight ("阳光灿烂") on clear sunny days; subtle film split-tone at dusk/night
    float sat = mix(mix(0.94, 0.90, uDusk), 1.045, sunnyDay);
    film = mix(vec3(luma), film, sat);
    film += vec3(0.001, 0.003, 0.006) * (1.0 - smoothstep(0.0, 0.28, luma)) * (1.0 - 0.60 * sunnyDay);
    vec3 loTint = mix(vec3(0.955, 1.008, 1.048), vec3(0.988, 1.002, 1.018), sunnyDay);
    vec3 hiTint = mix(vec3(1.024, 1.005, 0.968), vec3(1.004, 1.003, 1.002), sunnyDay);
    film *= mix(loTint, hiTint, smoothstep(0.18, 0.78, luma));

    gl_FragColor = vec4(max(film, vec3(0.0)), 1.0);
    #include <colorspace_fragment>

    // Delicate organic 35mm grain
    float grain = hash12(gl_FragCoord.xy + fract(uTime * 11.0) * 197.0) - 0.5;
    gl_FragColor.rgb += grain * (0.015 - 0.007 * luma);
  }
`;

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
  const lowTierDevice = isMobile || lowMem || maxTexSize <= 4096;
  const minTierIndex = lowTierDevice ? 1 : 0;
  // Avoid allocating multisampled HDR buffers before measuring the device.
  let tierIndex = lowTierDevice ? 3 : 2;

  const makeHdrTarget = (samples: number) => {
    const rt = new T.WebGLRenderTarget(1, 1, {
      depthBuffer: true,
      samples: Math.min(samples, maxSamples),
      format: T.RGBAFormat,
      type: T.HalfFloatType,
    });
    rt.depthTexture = new T.DepthTexture(1, 1, T.FloatType);
    return rt;
  };

  let currentSamples = Math.min(QUALITY_TIERS[tierIndex].msaaSamples, maxSamples);
  let hdrTarget = makeHdrTarget(currentSamples);

  const makeHalfTarget = () =>
    new T.WebGLRenderTarget(1, 1, {
      depthBuffer: false,
      format: T.RGBAFormat,
      type: T.HalfFloatType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
    });

  let beamsTarget = makeHalfTarget();
  let blurTargets = Array.from({ length: 5 }, () => makeHalfTarget());
  const px = new T.Vector2(1 / 1280, 1 / 720);

  const commonUniforms = {
    uDepthTex: { value: hdrTarget.depthTexture as T.DepthTexture },
    uInvProj: { value: camera.projectionMatrixInverse },
    uCamWorld: { value: camera.matrixWorld },
    uSunDir: { value: DAYTIME_PRESET.sunDir.clone() },
  };

  const makeQuad = (fragmentShader: string, uniforms: Record<string, T.IUniform>) =>
    new FullScreenQuad(
      new T.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
      }),
    );

  const shadowTexUniform = { value: sun.shadow.map ? sun.shadow.map.depthTexture : null };
  const worldToSunUniform = { value: sun.shadow.matrix };

  const strength = { value: DAYTIME_PRESET.shaftStrength };
  const shaftsQuad = makeQuad(SHAFTS_FRAG, {
    ...commonUniforms,
    uShadowTex: shadowTexUniform,
    uWorldToSun: worldToSunUniform,
    uShaftStrength: strength,
  });

  const downUniforms = {
    uTexel: { value: new T.Vector2() },
    uSrc: { value: hdrTarget.texture as T.Texture },
    uFirst: { value: 1 },
    uBloomThreshold: { value: 0.88 },
  };
  const downQuad = makeQuad(DOWNSAMPLE_FRAG, downUniforms);

  const sunScreen = new T.Vector3();
  const initialTier = QUALITY_TIERS[tierIndex];
  const filmUniforms = {
    uSunScreen: { value: sunScreen },
    uDusk: { value: 0 },
    uNight: { value: 0 },
    uOvercast: { value: 0 },
    uStorm: { value: 0 },
    uEnableAO: { value: initialTier.ao ? 1 : 0 },
    uEnableBloom: { value: initialTier.bloom ? 1 : 0 },
    uEnableShafts: { value: initialTier.shafts ? 1 : 0 },
    uEnableGlare: { value: initialTier.glare ? 1 : 0 },
    ...commonUniforms,
    uPx: { value: px },
    uSceneHDR: { value: hdrTarget.texture },
    uBeams: { value: beamsTarget.texture },
    uBlur0: { value: blurTargets[0].texture },
    uBlur1: { value: blurTargets[1].texture },
    uBlur2: { value: blurTargets[2].texture },
    uBlur3: { value: blurTargets[3].texture },
    uBlur4: { value: blurTargets[4].texture },
    uTime: { value: 0 },
    uExposure: { value: DAYTIME_PRESET.exposure },
  };
  const filmQuad = makeQuad(FILM_FRAG, filmUniforms);

  let outdoorExposure = DAYTIME_PRESET.exposure;
  let lastSceneCalls = 0;
  let lastSceneTriangles = 0;
  let lastCssW = Math.max(1, window.innerWidth || 1280);
  let lastCssH = Math.max(1, window.innerHeight || 720);
  let contextLost = renderer.getContext().isContextLost();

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
    const maxDpr = isMobile ? 1.5 : 2.0;
    const pixelBudget = isMobile ? 921600 : 1382400;
    const baseDpr = Math.min(maxDpr, window.devicePixelRatio || 1, Math.sqrt(pixelBudget / Math.max(1, cssW * cssH)));
    const maxRenderDim = Math.min(maxTexSize, 4096);
    const w = Math.min(maxRenderDim, Math.max(2, Math.ceil(cssW * baseDpr * tier.renderScale)));
    const h = Math.min(maxRenderDim, Math.max(2, Math.ceil(cssH * baseDpr * tier.renderScale)));
    renderer.setSize(w, h, false);
    px.set(1 / w, 1 / h);
    hdrTarget.setSize(w, h);
    beamsTarget.setSize(Math.max(2, Math.ceil(w / 3)), Math.max(2, Math.ceil(h / 3)));
    blurTargets.forEach((rt, idx) => {
      rt.setSize(Math.max(1, w >> (idx + 1)), Math.max(1, h >> (idx + 1)));
    });
    renderer.domElement.dataset.qualityLevel = `${tierIndex}:${tier.name}`;
    renderer.domElement.dataset.renderScale = String(tier.renderScale);
  };

  const applyQualityTier = (nextIndex: number) => {
    const clamped = Math.max(minTierIndex, Math.min(QUALITY_TIERS.length - 1, nextIndex));
    if (clamped === tierIndex) return;
    tierIndex = clamped;
    const tier = QUALITY_TIERS[tierIndex];
    const nextSamples = Math.min(tier.msaaSamples, maxSamples);
    if (nextSamples !== currentSamples) {
      currentSamples = nextSamples;
      hdrTarget.dispose();
      hdrTarget = makeHdrTarget(currentSamples);
      commonUniforms.uDepthTex.value = hdrTarget.depthTexture as T.DepthTexture;
      downUniforms.uSrc.value = hdrTarget.texture;
      filmUniforms.uSceneHDR.value = hdrTarget.texture;
    }
    filmUniforms.uEnableAO.value = tier.ao ? 1 : 0;
    filmUniforms.uEnableBloom.value = tier.bloom ? 1 : 0;
    filmUniforms.uEnableGlare.value = tier.glare ? 1 : 0;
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
    hdrTarget.dispose();
    beamsTarget.dispose();
    blurTargets.forEach((rt) => rt.dispose());
    tierIndex = Math.min(QUALITY_TIERS.length - 1, Math.max(minTierIndex, tierIndex + 1));
    const tier = QUALITY_TIERS[tierIndex];
    currentSamples = Math.min(tier.msaaSamples, maxSamples);
    hdrTarget = makeHdrTarget(currentSamples);
    beamsTarget = makeHalfTarget();
    blurTargets = Array.from({ length: 5 }, () => makeHalfTarget());
    commonUniforms.uDepthTex.value = hdrTarget.depthTexture as T.DepthTexture;
    downUniforms.uSrc.value = hdrTarget.texture;
    filmUniforms.uSceneHDR.value = hdrTarget.texture;
    filmUniforms.uBeams.value = beamsTarget.texture;
    blurTargets.forEach((rt, i) => {
      (filmUniforms as Record<string, T.IUniform>)[`uBlur${i}`].value = rt.texture;
    });
    filmUniforms.uEnableAO.value = tier.ao ? 1 : 0;
    filmUniforms.uEnableBloom.value = tier.bloom ? 1 : 0;
    filmUniforms.uEnableGlare.value = tier.glare ? 1 : 0;
    applyShadowCap(tier.shadowMaxSize);
    applySize();
    renderer.shadowMap.needsUpdate = true;
  };
  canvas.addEventListener('webglcontextlost', onContextLost);
  canvas.addEventListener('webglcontextrestored', onContextRestored);

  // 500ms sliding-window adaptive quality guard (with warmup grace & hysteresis recovery)
  const createdAt = performance.now();
  let lastTickMs = 0;
  let winStartMs = 0;
  let winFrames = 0;
  let lowFpsStreak = 0;
  let highFpsStreak = 0;
  let lastDowngradeAt = -Infinity;

  const sampleAdaptiveFrame = () => {
    if (document.hidden) {
      winStartMs = 0;
      winFrames = 0;
      lastTickMs = 0;
      return;
    }
    const now = performance.now();
    if (!lastTickMs) {
      lastTickMs = now;
      winStartMs = now;
      winFrames = 1;
      return;
    }
    const gap = now - lastTickMs;
    lastTickMs = now;
    if (gap > 450) {
      winStartMs = now;
      winFrames = 1;
      return;
    }
    winFrames++;
    const winElapsed = now - winStartMs;
    if (winElapsed < 500) return;

    const fps = (winFrames * 1000) / winElapsed;
    winStartMs = now;
    winFrames = 0;

    if (now - createdAt < 1200) return;

    const targetLowFps = isMobile ? 28 : 32;
    if (fps < targetLowFps) {
      lowFpsStreak++;
      highFpsStreak = 0;
      if (lowFpsStreak >= 2 || fps < 18) {
        lowFpsStreak = 0;
        lastDowngradeAt = now;
        applyQualityTier(tierIndex + 1);
      }
    } else if (fps >= 52 && tierIndex > minTierIndex && now - lastDowngradeAt >= 12_000) {
      highFpsStreak++;
      lowFpsStreak = 0;
      if (highFpsStreak >= 8) {
        highFpsStreak = 0;
        applyQualityTier(tierIndex - 1);
      }
    } else {
      lowFpsStreak = 0;
      highFpsStreak = 0;
    }
  };

  return {
    light(moment: OpticsLightInput) {
      const duskW = moment.duskWeight ?? (moment.id === 'dusk' ? 1 : 0);
      const nightW = moment.nightWeight ?? 0;
      const overcastW = moment.overcastWeight ?? 0;
      const stormW = moment.stormWeight ?? 0;
      filmUniforms.uDusk.value = duskW;
      filmUniforms.uNight.value = nightW;
      filmUniforms.uOvercast.value = overcastW;
      filmUniforms.uStorm.value = stormW;
      downUniforms.uBloomThreshold.value = T.MathUtils.lerp(0.88, 0.52, nightW);
      outdoorExposure = moment.exposure;
      commonUniforms.uSunDir.value.copy(moment.sunDir);
      strength.value = moment.shaftStrength;
    },
    resize(cssW: number, cssH: number) {
      applySize(cssW, cssH);
    },
    async prepare() {
      // Submit program links together so the driver can compile in parallel.
      // Match the HDR pass, including its output color space and scene lights.
      if (!renderer.extensions.has('KHR_parallel_shader_compile')) return;
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(hdrTarget);
        return renderer.compileAsync(scene, camera).then(() => undefined);
      } finally {
        renderer.setRenderTarget(previous);
      }
    },
    render(time: number) {
      if (contextLost || renderer.getContext().isContextLost()) return;
      if (document.hidden && lastSceneCalls > 0) return;

      sampleAdaptiveFrame();
      const tier = QUALITY_TIERS[tierIndex];
      updateGrass(camera.position);
      updateBatches(camera.position, tier.name);
      filmUniforms.uTime.value = time;
      // Compensate for the lower light level under the roof, fading out across
      // the gallery so sunlit paving keeps its contrast as we leave the room.
      const { x, z } = camera.position;
      const distance = Math.max(Math.abs(x) - ROOM.halfW, Math.abs(z) - ROOM.halfL);
      const inside = 1 - T.MathUtils.smoothstep(distance, 0, ROOM.corridorWidth + 1);
      filmUniforms.uExposure.value = outdoorExposure * (1 + inside * (0.255 - 0.12 * filmUniforms.uDusk.value));

      // 1. Main HDR scene pass (updates dynamic shadow map for ceiling fans & doors)
      renderer.setRenderTarget(hdrTarget);
      renderer.render(scene, camera);
      sunScreen.copy(commonUniforms.uSunDir.value).transformDirection(camera.matrixWorldInverse);
      const facing = -sunScreen.z;
      sunScreen.applyMatrix4(camera.projectionMatrix).multiplyScalar(0.5).addScalar(0.5);
      sunScreen.z = facing;
      lastSceneCalls = renderer.info.render.calls;
      lastSceneTriangles = renderer.info.render.triangles;

      // Update shadow depth binding (exists right after first shadow pass)
      if (sun.shadow.map?.depthTexture) {
        shadowTexUniform.value = sun.shadow.map.depthTexture;
      }

      // 2. Volumetric sun shafts pass (skip cleanly when disabled by weather or adaptive quality)
      const shaftsActive = tier.shafts && Boolean(shadowTexUniform.value) && strength.value > 0.005;
      filmUniforms.uEnableShafts.value = shaftsActive ? 1 : 0;
      if (shaftsActive) {
        renderer.setRenderTarget(beamsTarget);
        shaftsQuad.render(renderer);
      }

      // 3. 5-level multi-tap bloom pyramid (skipped when adaptive guard disables bloom)
      if (tier.bloom) {
        let src = hdrTarget;
        for (const rt of blurTargets) {
          downUniforms.uTexel.value.set(1 / src.width, 1 / src.height);
          downUniforms.uSrc.value = src.texture;
          downUniforms.uFirst.value = src === hdrTarget ? 1 : 0;
          renderer.setRenderTarget(rt);
          downQuad.render(renderer);
          src = rt;
        }
      }

      // 4. Final optical film composite (Contact AO + Bloom + Shafts + Filmic Tone Map + Grain)
      renderer.setRenderTarget(null);
      filmQuad.render(renderer);
    },
    getSceneRenderInfo() {
      return { calls: lastSceneCalls, triangles: lastSceneTriangles };
    },
    getQualityTierName() {
      return QUALITY_TIERS[tierIndex].name;
    },
    dispose() {
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      hdrTarget.dispose();
      beamsTarget.dispose();
      blurTargets.forEach((rt) => rt.dispose());
      shaftsQuad.dispose();
      downQuad.dispose();
      filmQuad.dispose();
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
