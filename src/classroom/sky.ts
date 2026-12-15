import * as T from 'three';
import { DAYTIME_PRESET } from './constants';
import { seededRandom } from './parts';

/**
 * Shared atmospheric & sky uniforms consumed by the sky dome, Sky-PMREM probe,
 * aerial-perspective fog, glass/wet-ground reflections (radiance.ts), and lakeSurface (campus.ts).
 */
export interface SkyAtmosphereUniforms {
  uSunDir: { value: T.Vector3 };
  uMoonDir: { value: T.Vector3 };
  uSunColor: { value: T.Color };
  uSkyTop: { value: T.Color };
  uSkyHorizon: { value: T.Color };
  uSkyGround: { value: T.Color };
  uDusk: { value: number };
  uNight: { value: number };
  uOvercast: { value: number };
  uStorm: { value: number };
  uSnow: { value: number };
  uSunVisible: { value: number };
  uTime: { value: number };
  uCloudDrift: { value: number };
  uCloudCover: { value: number };
  uRareSunset: { value: number };
  uRareMilkyWay: { value: number };
  uCreamy: { value: number };
  uLightning: { value: number };
  uLightningDir: { value: T.Vector3 };
  uCloudNoise: { value: T.DataTexture };
  uPhotoSky: { value: T.Texture | null };
  uHasPhotoSky: { value: number };
  uIsProbe: { value: number };
  uFogDensity: { value: number };
  // Legacy compatibility keys
  dusk: { value: number };
  uStarPhase: { value: number };
  panorama: { value: T.Texture | null };
}

export interface SkyUpdateInput {
  sunDir: T.Vector3;
  sunColor: T.Color;
  skyTop: T.Color;
  skyHorizon: T.Color;
  fillGround: T.Color;
  duskWeight: number;
  nightWeight: number;
  overcastWeight: number;
  stormWeight: number;
  snowWeight?: number;
  cloudCover: number;
  sunVisible: number;
  fogDensity: number;
  rareSunset: number;
  rareMilkyWay: number;
  creamyWeight: number;
  lightningEnabled: boolean;
  minutes: number;
  elapsed: number;
  isFastForward?: boolean;
  forceProbe?: boolean;
  insideRoom?: boolean;
}

export interface DynamicSkySystem {
  skyMesh: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  uniforms: SkyAtmosphereUniforms;
  setPhotoSky: (tex: T.Texture | null) => void;
  update: (input: SkyUpdateInput) => void;
  dispose: () => void;
}

/**
 * Reusable GLSL atmospheric evaluation snippet shared across sky.ts, radiance.ts
 * (aerial perspective, glass pane reflection, wet-ground reflection) so every surface
 * mirrors the exact same physical sky & weather state.
 */
export const SHARED_ATMOS_GLSL = /* glsl */ `
  vec3 evalWegSkyColor(
    vec3 ray,
    vec3 sunDir,
    vec3 sunColor,
    vec3 skyTop,
    vec3 skyHorizon,
    vec3 skyGround,
    float dusk,
    float night,
    float overcast,
    float storm,
    float sunVis,
    float lightning,
    float rareSunset
  ) {
    float y = ray.y;
    float h = clamp(y, 0.0, 1.0);
    // Crisp clear-day Rayleigh curve: luminous Anhui azure zenith tapering cleanly to airy sky-blue horizon
    float clearDay = (1.0 - clamp(dusk, 0.0, 1.0)) * (1.0 - smoothstep(0.18, 0.72, night)) * (1.0 - 0.85 * overcast) * (1.0 - 0.88 * storm);
    vec3 crispTop = mix(skyTop, skyTop * vec3(1.08, 1.22, 1.15) + vec3(0.045, 0.120, 0.110), clearDay * 0.78);
    vec3 crispHorizon = mix(skyHorizon, mix(skyHorizon, crispTop, 0.14) * vec3(0.95, 1.00, 1.04), clearDay * 0.60);
    float rayleighCurve = pow(h, mix(0.43, 0.50, dusk));
    vec3 sky = mix(crispHorizon, crispTop, rayleighCurve);

    float sunCos = dot(ray, sunDir);
    float sunAlign = max(sunCos, 0.0);
    float horizBand = exp(-max(y, 0.0) * mix(7.2, 4.6, dusk));
    float clearFactor = (1.0 - smoothstep(0.32, 0.88, night)) * (1.0 - 0.82 * overcast) * (1.0 - 0.85 * storm);

    // Restrained natural sunlight scatter at everyday dusk/day; dramatic crimson-amber only on rare sunset!
    vec3 everydayWarm = mix(vec3(1.0, 0.97, 0.91), vec3(1.0, 0.68, 0.38), clamp(dusk, 0.0, 1.0));
    vec3 rareWarm = vec3(1.0, 0.42, 0.14);
    vec3 warmGlowCol = mix(everydayWarm, rareWarm, rareSunset * dusk);

    float broadGain = mix(mix(0.08, 0.30, dusk), 0.62, rareSunset * dusk);
    float tightGain = mix(mix(0.07, 0.22, dusk), 0.42, rareSunset * dusk);
    float broadMie = pow(sunAlign, 4.5) * horizBand * broadGain * clearFactor;
    float tightMie = pow(sunAlign, 24.0) * tightGain * clearFactor * max(sunVis, 0.10);
    sky += warmGlowCol * (broadMie + tightMie);

    // Subtle twilight anti-solar horizon cooling (strong violet-rose glow reserved for rare sunset)
    float antiSun = pow(max(-sunCos, 0.0), 2.2) * exp(-max(y, 0.0) * 11.0);
    float antiStrength = mix(0.14, 0.52, rareSunset) * dusk * (1.0 - night * 0.7) * (1.0 - overcast * 0.8);
    sky = mix(sky, sky * vec3(0.86, 0.85, 1.06) + vec3(0.06, 0.035, 0.095) * rareSunset, antiStrength * antiSun);

    // Everyday overcast cool-grey daylight / quiet slate-navy overcast night (dry & realistic, never creamy)
    if (overcast > 0.01) {
      vec3 ovDay = mix(vec3(0.58, 0.62, 0.67), vec3(0.42, 0.47, 0.53), pow(h, 0.55));
      vec3 ovDusk = mix(vec3(0.44, 0.42, 0.46), vec3(0.24, 0.27, 0.35), pow(h, 0.55));
      vec3 ovNight = mix(vec3(0.036, 0.050, 0.078), vec3(0.016, 0.025, 0.044), pow(h, 0.55));
      vec3 ovCol = mix(mix(ovDay, ovDusk, dusk * 0.75), ovNight, smoothstep(0.15, 0.88, night));
      sky = mix(sky, ovCol, overcast * 0.86);
    }

    // Rain / storm darkening + occasional intracloud lightning lift (storm only)
    if (storm > 0.01) {
      vec3 stormDay = mix(vec3(0.27, 0.32, 0.39), vec3(0.16, 0.21, 0.28), pow(h, 0.6));
      vec3 stormNight = mix(vec3(0.046, 0.072, 0.120), vec3(0.018, 0.032, 0.060), pow(h, 0.6));
      vec3 stormBase = mix(stormDay, stormNight, smoothstep(0.12, 0.85, night));
      sky = mix(sky, stormBase, storm * 0.84);
      sky += vec3(0.30, 0.44, 0.72) * lightning * storm * (0.35 + 0.65 * pow(h, 0.4));
    }

    // Lower hemisphere campus ground bounce
    vec3 ground = mix(skyGround * 0.90, vec3(0.020, 0.034, 0.060), night);
    sky = mix(ground, sky, smoothstep(-0.14, 0.035, y));
    return sky;
  }
`;

// ---------------------------------------------------------------------------
// 256x256 Seamless Tileable 4-Channel Procedural Cloud Noise (0 external files)
// Used for overcast/storm decks and preserved rare creamy-dreamy clouds.
// ---------------------------------------------------------------------------
function makePeriodicValueNoise(periodX: number, periodY: number, rand: () => number) {
  const grid = new Float32Array(periodX * periodY);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  const sample = (x: number, y: number) =>
    grid[((y % periodY) + periodY) % periodY * periodX + (((x % periodX) + periodX) % periodX)];
  return (u: number, v: number) => {
    const x = u * periodX;
    const y = v * periodY;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    let fx = x - x0;
    let fy = y - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const a = sample(x0, y0) * (1 - fx) + sample(x0 + 1, y0) * fx;
    const b = sample(x0, y0 + 1) * (1 - fx) + sample(x0 + 1, y0 + 1) * fx;
    return a * (1 - fy) + b * fy;
  };
}

function makePeriodicFBM(baseX: number, baseY: number, octaves: number, rand: () => number) {
  const layers = Array.from({ length: octaves }, (_, i) =>
    makePeriodicValueNoise(baseX << i, baseY << i, rand),
  );
  return (u: number, v: number) => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let i = 0; i < layers.length; i++) {
      sum += amp * layers[i](u, v);
      norm += amp;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

function makePeriodicWorley(cells: number, rand: () => number) {
  const pts = new Float32Array(cells * cells * 2);
  for (let i = 0; i < pts.length; i++) pts[i] = rand();
  return (u: number, v: number) => {
    const x = u * cells;
    const y = v * cells;
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    let minD2 = 8;
    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const cx = ix + ox;
        const cy = iy + oy;
        const wx = ((cx % cells) + cells) % cells;
        const wy = ((cy % cells) + cells) % cells;
        const idx = (wy * cells + wx) * 2;
        const dx = x - (cx + pts[idx]);
        const dy = y - (cy + pts[idx + 1]);
        const d2 = dx * dx + dy * dy;
        if (d2 < minD2) minD2 = d2;
      }
    }
    return Math.max(0, 1 - Math.sqrt(minD2) / 0.95);
  };
}

let cachedCloudNoise: T.DataTexture | null = null;

function getCloudNoiseTexture(): T.DataTexture {
  if (cachedCloudNoise) return cachedCloudNoise;
  const size = 256;
  const rand = seededRandom(20261214);
  const fbmBroad = makePeriodicFBM(4, 4, 4, rand);
  const worleyA = makePeriodicWorley(7, rand);
  const worleyB = makePeriodicWorley(13, rand);
  const fbmFine = makePeriodicFBM(16, 16, 4, rand);
  const cirrusA = makePeriodicValueNoise(6, 22, rand);
  const cirrusB = makePeriodicValueNoise(14, 48, rand);
  const cirrusC = makePeriodicValueNoise(28, 96, rand);

  const data = new Uint8Array(size * size * 4);
  const toByte = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const broad = fbmBroad(u, v);
      const billow = worleyA(u, v) * 0.68 + worleyB(u, v) * 0.32;
      const fine = fbmFine(u, v);
      const cirrus = cirrusA(u, v) * 0.52 + cirrusB(u, v) * 0.31 + cirrusC(u, v) * 0.17;
      data[idx] = toByte(broad);
      data[idx + 1] = toByte(billow);
      data[idx + 2] = toByte(fine);
      data[idx + 3] = toByte(cirrus);
    }
  }

  const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = T.NoColorSpace;
  tex.needsUpdate = true;
  cachedCloudNoise = tex;
  return tex;
}

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
    gl_Position = p.xyww;
  }
`;

const SKY_FRAG = /* glsl */ `
  precision highp float;
  varying vec3 vDir;

  uniform vec3 uSunDir;
  uniform vec3 uMoonDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyGround;
  uniform float uDusk;
  uniform float uNight;
  uniform float uOvercast;
  uniform float uStorm;
  uniform float uSnow;
  uniform float uSunVisible;
  uniform float uTime;
  uniform float uCloudDrift;
  uniform float uCloudCover;
  uniform float uRareSunset;
  uniform float uRareMilkyWay;
  uniform float uCreamy;
  uniform float uLightning;
  uniform vec3 uLightningDir;
  uniform sampler2D uCloudNoise;
  uniform sampler2D uPhotoSky;
  uniform float uHasPhotoSky;
  uniform float uIsProbe;

  const float PI = 3.14159265359;
  const float RP = 520000.0;

  ${SHARED_ATMOS_GLSL}

  float hgPhase(float mu, float g) {
    float g2 = g * g;
    float d = max(1.0 + g2 - 2.0 * g * mu, 0.004);
    return (1.0 - g2) / (d * sqrt(d));
  }

  float shellDist(float y, float heightM) {
    float h = max(y, 0.0);
    return sqrt(RP * RP * h * h + 2.0 * RP * heightM + heightM * heightM) - RP * h;
  }

  vec3 hash33(vec3 p) {
    p = fract(p * vec3(443.897, 441.423, 437.195));
    p += dot(p, p.yxz + 19.19);
    return fract((p.xxy + p.yxx) * p.zyx);
  }

  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }

  float noise3Simple(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash13(i);
    float n100 = hash13(i + vec3(1.0, 0.0, 0.0));
    float n010 = hash13(i + vec3(0.0, 1.0, 0.0));
    float n110 = hash13(i + vec3(1.0, 1.0, 0.0));
    float n001 = hash13(i + vec3(0.0, 0.0, 1.0));
    float n101 = hash13(i + vec3(1.0, 0.0, 1.0));
    float n011 = hash13(i + vec3(0.0, 1.0, 1.0));
    float n111 = hash13(i + vec3(1.0, 1.0, 1.0));
    return mix(
      mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
      mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
      f.z
    );
  }

  vec3 starLayer(vec3 sd, float scale, float density, float gain, float phase, float sizeScale) {
    vec3 p = sd * scale;
    vec3 cell = floor(p);
    vec3 f = fract(p);
    vec3 h = hash33(cell);
    if (h.x > density) return vec3(0.0);
    vec3 c = 0.5 + (h - 0.5) * 0.72;
    float d = length(f - c);
    float px = max(0.030, length(fwidth(p)) * sizeScale);
    float b = exp(-(d * d) / (px * px)) * pow(h.y, 7.0) * gain;
    b *= 0.78 + 0.22 * sin(phase * (1.2 + h.z * 3.2) + h.z * 57.0);
    vec3 tint = mix(vec3(0.78, 0.87, 1.0), vec3(1.0, 0.92, 0.78), h.z);
    return tint * b;
  }

  // Crisp non-creamy natural daytime cumulus & flocculent altocumulus sampler
  float sampleNaturalCumulus(vec2 p, float cover, float detailWeight, float lod, out float dome) {
    vec2 uvA = p / 9200.0 + vec2(0.17, 0.41);
    vec2 uvB = vec2(uvA.x * 0.62 - uvA.y * 0.48, uvA.x * 0.48 + uvA.y * 0.62) + vec2(0.53, 0.29);
    vec4 nA = textureLod(uCloudNoise, uvA, lod);
    vec4 nB = textureLod(uCloudNoise, uvB, lod);
    float broad = nA.r * 0.56 + nB.r * 0.44;
    float billow = nA.g * 0.64 + nB.g * 0.36;
    vec4 fineA = textureLod(uCloudNoise, p / 2600.0 + vec2(0.31, 0.17), max(lod - 0.35, 0.0));
    vec4 fineB = textureLod(uCloudNoise, p / 1050.0 - vec2(0.19, 0.63), max(lod - 0.6, 0.0));
    float tuft = fineA.g * 0.58 + fineB.b * 0.42;
    float shape = broad * 0.48 + billow * 0.34 + tuft * 0.18;
    float eroded = shape - (1.0 - fineB.b) * 0.16 * detailWeight;
    float threshold = mix(0.68, 0.39, cover);
    float dens = smoothstep(threshold, threshold + mix(0.17, 0.11, detailWeight), eroded);
    dome = clamp(billow * 0.65 + tuft * 0.35, 0.0, 1.0);
    return dens;
  }

  // Preserved volumetric-feel creamy cloud sampler (used for rare dreamy phenomenon & storm deck)
  float sampleCumulus(vec2 p, float cover, float detailWeight, float lod, out float dome) {
    vec2 uvA = p / 18500.0;
    vec2 uvB = vec2(uvA.x * 0.47 - uvA.y * 0.31, uvA.x * 0.31 + uvA.y * 0.47) + vec2(0.37, 0.61);
    vec4 nA = textureLod(uCloudNoise, uvA, lod);
    vec4 nB = textureLod(uCloudNoise, uvB, lod);
    float broad = nA.r * 0.58 + nB.r * 0.42;
    float billow = nA.g * 0.66 + nB.g * 0.34;
    float shape = broad * 0.68 + billow * 0.32;
    vec4 fine = textureLod(uCloudNoise, p / 4200.0 + vec2(0.19, 0.43), max(lod - 0.3, 0.0));
    float eroded = shape - (1.0 - fine.b) * 0.18 * detailWeight;
    float threshold = mix(0.71, 0.34, cover);
    float dens = smoothstep(threshold, threshold + mix(0.22, 0.14, detailWeight), eroded);
    dome = clamp(billow * 0.74 + fine.g * 0.26, 0.0, 1.0);
    return dens;
  }

  void main() {
    vec3 ray = normalize(vDir);
    float y = ray.y;
    float mu = dot(ray, uSunDir);
    float sunAlign = max(mu, 0.0);

    // 1. Physical Rayleigh + Mie atmosphere base (identical to aerial perspective & reflections)
    vec3 sky = evalWegSkyColor(
      ray, uSunDir, uSunColor, uSkyTop, uSkyHorizon, uSkyGround,
      uDusk, uNight, uOvercast, uStorm, uSunVisible, uLightning, uRareSunset
    );
    vec3 horizonAir = evalWegSkyColor(
      normalize(vec3(ray.x, 0.045, ray.z)), uSunDir, uSunColor, uSkyTop, uSkyHorizon, uSkyGround,
      uDusk, uNight, uOvercast, uStorm, uSunVisible, uLightning, uRareSunset
    );

    // 2. Night sky: everyday crisp county-town stars vs rare vivid Milky Way phenomenon!
    float nightSkyVis = smoothstep(0.45, 0.90, uNight) * (1.0 - 0.88 * uOvercast) * (1.0 - 0.94 * uStorm);
    if (nightSkyVis > 0.005 && y > -0.02) {
      float celAngle = uCloudDrift * 0.02;
      float ca = cos(celAngle), sa = sin(celAngle);
      vec3 sd = vec3(ray.x * ca - ray.z * sa, ray.y, ray.x * sa + ray.z * ca);
      float ext = smoothstep(0.04, 0.32, y);

      vec3 stars = vec3(0.0);
      vec3 milky = vec3(0.0);

      if (uIsProbe < 0.5) {
        // Everyday clear night: restrained, crisp, realistic pinpoint stars (zero exaggerated sci-fi glitter)
        stars += starLayer(sd, 110.0, 0.026, 1.85, uTime, 0.44);
        stars += starLayer(sd, 220.0, 0.032, 0.75, uTime, 0.42);

        // Rare clear-milkyway phenomenon (~3% natural occurrence): reveals full tilted Milky Way + deep starfield!
        if (uRareMilkyWay > 0.01) {
          vec3 nmw = normalize(vec3(0.62, 0.36, -0.69));
          float lat = dot(sd, nmw);
          float band = exp(-(lat * lat) / 0.055);
          float haloBand = exp(-(lat * lat) / 0.16);
          if (haloBand > 0.005) {
            float neb = noise3Simple(sd * 4.5) * 0.58 + noise3Simple(sd * 10.2 + 4.1) * 0.42;
            float rift = smoothstep(0.40, 0.72, noise3Simple(sd * 12.5 + 7.3)) * exp(-(lat * lat) / 0.0085);
            float mw = band * (0.42 + 1.05 * neb) * (1.0 - 0.72 * rift) + haloBand * 0.22 * neb;
            milky = mix(vec3(0.46, 0.62, 1.00), vec3(0.98, 0.86, 0.72), smoothstep(0.35, 0.75, neb))
                  * mw * 0.26 * uRareMilkyWay;
          }
          stars += uRareMilkyWay * (
            starLayer(sd, 92.0, 0.065, 2.8, uTime, 0.50) +
            starLayer(sd, 190.0, 0.12 + 0.28 * band, 1.55, uTime, 0.48) +
            starLayer(sd, 360.0, 0.26 * band, 1.05, uTime, 0.46)
          );
        }
      }

      // Clean moon disc + restrained lunar halo
      float mCos = clamp(dot(ray, uMoonDir), -1.0, 1.0);
      float mAng = acos(mCos);
      float mDisc = 1.0 - smoothstep(0.010, 0.0145, mAng);
      float mHalo = exp(-mAng * 14.0) * 0.15 + exp(-mAng * 4.2) * 0.032;
      vec3 moonCol = vec3(0.94, 0.96, 1.0) * mDisc * (uIsProbe > 0.5 ? 1.6 : 2.8)
                   + vec3(0.54, 0.68, 0.95) * mHalo;

      sky += nightSkyVis * (milky * ext + stars * ext + moonCol * smoothstep(-0.01, 0.05, y));
    }

    // 3. Crisp photographic solar disc & optical corona (veiled smoothly on overcast/rainy days)
    vec3 sunDiscGlow = vec3(0.0);
    float sunClear = (1.0 - 0.88 * uOvercast) * (1.0 - 0.92 * uStorm);
    if (uSunVisible > 0.01 && y > -0.04 && sunClear > 0.01) {
      float ang = acos(clamp(mu, -1.0, 1.0));
      float discRadius = mix(0.013, 0.019, uDusk);
      float disc = 1.0 - smoothstep(discRadius * 0.72, discRadius * 1.15, ang);
      float corona = 0.014 / (0.0045 + ang * ang) * mix(0.58, 1.05, uDusk);
      vec3 everydaySun = mix(vec3(1.0, 0.98, 0.93), vec3(1.0, 0.72, 0.40), uDusk);
      vec3 rareSun = vec3(1.0, 0.44, 0.14);
      vec3 solarTint = mix(everydaySun, rareSun, uRareSunset * uDusk);
      float discGain = uIsProbe > 0.5 ? 5.0 : 24.0;
      sunDiscGlow = solarTint * uSunVisible * sunClear * (corona + disc * discGain) * smoothstep(-0.025, 0.035, y);
    }

    // 4. Weather-decoupled Cloud Rendering:
    //    (A) Everyday Sunny / Partly-Cloudy -> Real CC0 Photographic Clouds (kloofendal_48d_partly_cloudy.webp)
    //        Zero creaminess! Spotless sunlit blue sky on sunny days, crisp real cumulus on partly-cloudy days.
    //    (B) Overcast / Rain / Storm -> Sharp high-frequency fractured stratocumulus / storm deck + lightning
    //    (C) Rare Creamy/Dreamy Phenomenon (~6% natural) -> Preserved volumetric creamy sunset / night clouds!
    float cloudTransmittance = 1.0;
    if (y > 0.002) {
      float dayFade = 1.0 - smoothstep(0.24, 0.88, uNight);

      // (A) Natural Daytime Cumulus + Flocculent Altocumulus + Photographic Cloud Blend (#115 / #139)
      float natCloudGate = (1.0 - uCreamy) * (1.0 - smoothstep(0.35, 0.85, uOvercast)) * (1.0 - smoothstep(0.15, 0.65, uStorm));
      float natCover = clamp((uCloudCover - 0.03) * 1.65, 0.0, 0.68);
      if (natCloudGate > 0.01 && natCover > 0.01) {
        vec2 windDir = vec2(0.94, 0.34);
        float baseH = 1480.0;
        float thickH = 920.0;
        float t0 = shellDist(y, baseH);
        float t1 = shellDist(y, baseH + thickH);
        int natSteps = uIsProbe > 0.5 ? 2 : 4;
        float fNatSteps = float(natSteps);
        float dtN = (t1 - t0) / fNatSteps;
        float natPhase = 0.48 + 0.28 * min(hgPhase(mu, 0.64), 5.5) + 0.12 * hgPhase(mu, -0.20);
        float natSilver = pow(sunAlign, 12.0) * 0.28 * uSunVisible;
        vec2 sunStepXZ = normalize(uSunDir.xz + vec2(0.0001)) * mix(340.0, 520.0, uDusk);
        float sunElev = clamp(uSunDir.y, 0.08, 1.0);
        float horizonFade = smoothstep(0.004, 0.042, y);

        vec3 cumAcc = vec3(0.0);
        float Tcum = 1.0;
        for (int i = 0; i < 4; i++) {
          if (i >= natSteps || Tcum < 0.04) break;
          float relH = (float(i) + 0.5) / fNatSteps;
          float dist = t0 + (t1 - t0) * relH;
          if (dist > 46000.0) break;
          vec2 p = ray.xz * dist + windDir * (uCloudDrift * 14.0);
          float lod = clamp(log2(max(dist / 1800.0, 1.0)), 0.0, 4.0);
          float dome;
          float dens = sampleNaturalCumulus(p, natCover, 1.0 - 0.45 * uIsProbe, lod, dome);
          float hProf = smoothstep(0.0, 0.20, relH) * (1.0 - smoothstep(0.30 + 0.62 * dome, 1.0, relH));
          float sigma = dens * hProf * 1.15;
          if (sigma > 0.008) {
            float domeSun;
            float sunOcc = sampleNaturalCumulus(p + sunStepXZ * (0.40 + 0.55 * relH), natCover, 0.5, lod + 0.5, domeSun);
            float tau = sunOcc * 1.85 * (1.10 - 0.68 * relH) / max(sunElev + 0.26, 0.34);
            float ms = 0.56 * exp(-tau) + 0.30 * exp(-0.26 * tau) + 0.14 * exp(-0.06 * tau);
            float edgeThin = 1.0 - smoothstep(0.18, 0.80, sigma);
            vec3 dayBelly = mix(horizonAir * 0.44 + vec3(0.24, 0.29, 0.36), vec3(0.56, 0.62, 0.70), relH);
            vec3 dayLit = dayBelly * (0.62 + 0.38 * ms) + vec3(1.06, 1.08, 1.11) * (ms * natPhase * 0.74 + natSilver * (0.30 + 0.70 * edgeThin)) * max(uSunVisible, 0.12);
            vec3 duskBelly = mix(uSkyTop * 0.68 + vec3(0.14, 0.16, 0.22), vec3(0.42, 0.39, 0.44), relH);
            vec3 duskLit = duskBelly * 0.65 + vec3(1.02, 0.76, 0.50) * (ms * natPhase * 0.78 + natSilver * 0.65) * max(uSunVisible, 0.10);
            vec3 nightLit = mix(uSkyHorizon * 0.38, uSkyTop * 1.32 + vec3(0.020, 0.030, 0.050), relH);
            vec3 sampleCol = mix(mix(dayLit, duskLit, uDusk * 0.85), nightLit, smoothstep(0.22, 0.88, uNight));
            float distHaze = 1.0 - exp(-dist * 0.000028);
            sampleCol = mix(sampleCol, horizonAir, distHaze * 0.52);
            float alpha = (1.0 - exp(-sigma * dtN * 0.0046)) * horizonFade * natCloudGate;
            cumAcc += Tcum * alpha * sampleCol;
            Tcum *= (1.0 - alpha);
          }
        }

        // High-altitude cottony flocculent altocumulus tufts (#115 zenith dappled cloud deck, faded cleanly above horizon)
        float highGate = smoothstep(0.20, 0.45, natCover) * smoothstep(0.19, 0.44, y) * natCloudGate;
        if (highGate > 0.01 && uIsProbe < 0.5) {
          float distH = shellDist(y, 3450.0);
          vec2 pH = ray.xz * distH + windDir * (uCloudDrift * 19.0);
          float lodH = clamp(log2(max(distH / 2200.0, 1.0)), 0.0, 3.5);
          vec4 hMacro = textureLod(uCloudNoise, pH / 11500.0 + vec2(0.41, 0.13), lodH);
          vec4 hCell = textureLod(uCloudNoise, pH / 4100.0 + (hMacro.rg - 0.5) * 0.14, lodH);
          vec4 hFine = textureLod(uCloudNoise, pH / 1450.0 - vec2(0.27, 0.51), max(lodH - 0.5, 0.0));
          float floc = hMacro.r * 0.40 + hCell.g * 0.36 + hFine.b * 0.24;
          float flocThresh = mix(0.64, 0.45, natCover);
          float flocAlpha = smoothstep(flocThresh, flocThresh + 0.14, floc) * smoothstep(0.25, 0.65, hCell.g + 0.18 * hFine.b);
          flocAlpha *= highGate * exp(-distH * 0.000045) * 0.80 * mix(1.0, 0.28, smoothstep(0.30, 0.88, uNight));
          if (flocAlpha > 0.004) {
            float sunSide = textureLod(uCloudNoise, (pH + sunStepXZ * 0.45) / 4100.0, lodH + 0.4).g;
            float litT = clamp(0.60 + 0.55 * (floc - sunSide * 0.45) + 0.22 * (hFine.b - 0.5), 0.15, 1.0);
            vec3 flocDay = mix(horizonAir * 0.40 + vec3(0.36, 0.41, 0.49), vec3(1.04, 1.06, 1.09), litT) + uSunColor * natSilver * 0.45;
            vec3 flocDusk = mix(uSkyTop * 0.72 + vec3(0.14, 0.16, 0.22), vec3(1.00, 0.78, 0.54), litT);
            vec3 flocCol = mix(mix(flocDay, flocDusk, uDusk * 0.82), uSkyTop * 1.25, smoothstep(0.22, 0.88, uNight));
            cumAcc += Tcum * flocAlpha * flocCol * 0.86;
            Tcum *= (1.0 - flocAlpha * 0.82);
          }
        }

        sky = sky * Tcum + cumAcc;
        cloudTransmittance *= Tcum;

        // Subtle photographic cloud enrichment from kloofendal_48d_partly_cloudy.webp when partly-cloudy
        float coverNorm = smoothstep(0.16, 0.34, uCloudCover);
        float photoWeight = uHasPhotoSky * coverNorm * natCloudGate * 0.45;
        if (photoWeight > 0.01) {
          float az = atan(ray.z, ray.x) + 1.55 + uCloudDrift * 0.0018;
          float el = asin(clamp(y, 0.0, 1.0));
          vec2 puv = vec2(fract(az * 0.15915494), clamp(0.5 + el * 0.31830989, 0.504, 0.994));
          float lodP = uIsProbe > 0.5 ? 2.5 : 0.0;
          vec3 pLin = textureLod(uPhotoSky, puv, lodP).rgb;
          float sunPatch = 1.0 - smoothstep(0.06, 0.16, length((puv - vec2(0.595, 0.768)) * vec2(2.0, 1.0)));
          if (sunPatch > 0.001) {
            vec3 pAlt = textureLod(uPhotoSky, vec2(fract(puv.x + 0.42), puv.y), lodP).rgb;
            pLin = mix(pLin, pAlt, sunPatch);
          }
          vec3 pSrgb = pow(max(pLin, vec3(0.0)), vec3(0.454545));
          float skyBlueSat = (pSrgb.b - pSrgb.r) / max(0.15, pSrgb.b);
          float satThresh = mix(0.145, 0.31, smoothstep(0.025, 0.26, y));
          float cloudAlpha = 1.0 - smoothstep(satThresh * 0.38, satThresh, skyBlueSat);
          cloudAlpha *= smoothstep(0.004, 0.038, y) * mix(1.0, 0.30, smoothstep(0.35, 0.88, uNight)) * photoWeight;

          if (cloudAlpha > 0.003) {
            float sLuma = dot(pSrgb, vec3(0.26, 0.62, 0.12));
            float relief = smoothstep(0.46, 0.96, sLuma);
            float silver = pow(sunAlign, 10.0) * 0.20 * uSunVisible;
            vec3 litNoon = mix(uSkyHorizon * 0.45 + vec3(0.34, 0.38, 0.45), vec3(1.10, 1.11, 1.13), relief) + uSunColor * silver;
            vec3 litDusk = mix(uSkyTop * 0.72 + vec3(0.13, 0.15, 0.21), vec3(1.04, 0.77, 0.53), relief * (0.50 + 0.50 * sunAlign));
            vec3 litNight = mix(uSkyHorizon * 0.42, uSkyTop * 1.35 + vec3(0.022, 0.032, 0.052), relief);
            vec3 photoCloudCol = mix(mix(litNoon, litDusk, uDusk * 0.85), litNight, smoothstep(0.22, 0.88, uNight));
            float farHaze = 1.0 - smoothstep(0.012, 0.14, y);
            photoCloudCol = mix(photoCloudCol, horizonAir, farHaze * 0.58);
            sky = mix(sky, photoCloudCol, cloudAlpha * 0.85 * Tcum);
            cloudTransmittance *= (1.0 - cloudAlpha * 0.65);
          }
        }
      }

      // (B) Overcast / Rain / Storm High-Detail Deck (sharp fractured stratocumulus/cumulonimbus, zero cream)
      float deckWeight = max(smoothstep(0.22, 0.92, uOvercast), smoothstep(0.08, 0.65, uStorm));
      if (deckWeight > 0.005) {
        float distD = shellDist(y, mix(1400.0, 880.0, uStorm));
        vec2 windDir = vec2(1.0, 0.34);
        vec2 pD = ray.xz * distD + windDir * (uCloudDrift * mix(16.0, 42.0, uStorm));
        float lodD = clamp(log2(max(distD / 2200.0, 1.0)), 0.0, 4.0);

        vec4 n1 = textureLod(uCloudNoise, pD / 14000.0, lodD);
        vec4 n2 = textureLod(uCloudNoise, pD / 5200.0 + vec2(0.27, 0.61), lodD);
        vec4 n3 = textureLod(uCloudNoise, pD / 1800.0 - vec2(0.14, 0.39), max(lodD - 0.5, 0.0));
        // Sharp high-frequency fractured cloud ceiling variation
        float folds = n1.r * 0.45 + n2.g * 0.33 + n3.b * 0.22;
        float breaks = smoothstep(0.30, 0.78, folds);

        // Overcast daylight: clean natural muted grey-white cloud base with subtle bright breaks toward the sun
        vec3 ovShadow = mix(vec3(0.32, 0.36, 0.41), vec3(0.18, 0.20, 0.25), uDusk * 0.6);
        vec3 ovBright = mix(vec3(0.66, 0.70, 0.74), vec3(0.46, 0.42, 0.44), uDusk * 0.6);
        vec3 ovDeckDay = mix(ovShadow, ovBright, breaks) + uSunColor * pow(sunAlign, 5.0) * 0.09 * (1.0 - uStorm);
        vec3 ovDeckNight = mix(vec3(0.015, 0.024, 0.042), vec3(0.040, 0.058, 0.092), breaks);
        vec3 deckCol = mix(ovDeckDay, ovDeckNight, smoothstep(0.15, 0.88, uNight));

        // Heavy rain / storm darkening + localized intracloud sheet lightning
        if (uStorm > 0.02) {
          vec3 stDay = mix(vec3(0.11, 0.14, 0.19), vec3(0.26, 0.31, 0.38), breaks);
          vec3 stNight = mix(vec3(0.012, 0.021, 0.040), vec3(0.042, 0.068, 0.115), breaks);
          vec3 stCol = mix(stDay, stNight, smoothstep(0.12, 0.85, uNight));
          float boltCos = max(dot(ray, uLightningDir), 0.0);
          float boltMask = pow(boltCos, 9.0) * uLightning * uStorm;
          stCol += vec3(0.62, 0.78, 1.0) * boltMask * (0.45 + 1.25 * breaks);
          deckCol = mix(deckCol, stCol, uStorm);
        }

        float distHaze = 1.0 - exp(-distD * mix(0.000045, 0.000068, uStorm));
        deckCol = mix(deckCol, horizonAir, distHaze * 0.85);

        float deckAlpha = deckWeight * smoothstep(0.004, 0.075, y) * mix(0.84, 0.96, uStorm);
        sky = mix(sky, deckCol, deckAlpha);
        cloudTransmittance *= (1.0 - deckAlpha * 0.92);
      }

      // (C) Preserved Low-Frequency Rare Creamy/Dreamy Cloud Layer (ONLY active when uCreamy > 0.01!)
      if (uCreamy > 0.01 && deckWeight < 0.85) {
        vec2 windDir = vec2(1.0, 0.34);
        float rareMix = uCreamy * (1.0 - deckWeight);

        // High-altitude rosy cirrus wisps
        float distHigh = shellDist(y, 7400.0);
        vec2 pHigh = ray.xz * distHigh + windDir * (uCloudDrift * 32.0);
        float highLod = clamp(log2(max(distHigh / 6000.0, 1.0)), 0.0, 4.0);
        vec4 cWarp = textureLod(uCloudNoise, pHigh / 42000.0, highLod);
        float cirrusN = textureLod(uCloudNoise, pHigh / 19000.0 + (cWarp.rg - 0.5) * 0.16, highLod).a;
        float cirrusMask = smoothstep(0.49, 0.80, cirrusN) * smoothstep(0.015, 0.16, y) * exp(-distHigh * 0.000014) * rareMix;
        if (cirrusMask > 0.003) {
          vec3 cirrusDusk = mix(vec3(0.88, 0.40, 0.44), vec3(1.0, 0.66, 0.34), 0.35 + 0.65 * pow(sunAlign, 2.0));
          vec3 cirrusDay = mix(uSkyTop * 0.55 + uSkyHorizon * 0.55, uSunColor * 1.18, 0.58);
          vec3 cirrusNight = uSkyTop * 1.45 + vec3(0.05, 0.075, 0.12) * pow(max(dot(ray, uMoonDir), 0.0), 6.0);
          vec3 cirrusLit = mix(mix(cirrusDay, cirrusDusk, uDusk * 0.9), cirrusNight, uNight);
          sky = mix(sky, cirrusLit, cirrusMask * 0.48);
        }

        // 5-slice sculpted dreamy cumulus (fiery burning sunset / serene silver-rimmed night clouds)
        float baseH = 1580.0;
        float thickH = 1180.0;
        float cover = clamp(mix(0.46, mix(0.22, 0.11, uRareMilkyWay), uNight), 0.10, 0.62);
        float t0 = shellDist(y, baseH);
        float t1 = shellDist(y, baseH + thickH);
        int steps = uIsProbe > 0.5 ? 3 : 5;
        float fSteps = float(steps);
        float dt = (t1 - t0) / fSteps;
        float phase = 0.42 + 0.34 * min(hgPhase(mu, 0.65), 6.5) + 0.14 * hgPhase(mu, -0.24);
        float silverLining = pow(sunAlign, 11.0) * mix(0.65, 1.45, uDusk) * uSunVisible;
        vec2 sunStepXZ = normalize(uSunDir.xz + vec2(0.0001)) * mix(460.0, 680.0, uDusk);
        float sunElev = clamp(uSunDir.y, 0.06, 1.0);
        float horizonFade = smoothstep(0.004, 0.065, y);

        vec3 ambTop = mix(uSkyTop * 0.55 + vec3(0.34, 0.40, 0.48), vec3(0.20, 0.18, 0.30), uDusk * 0.68);
        vec3 ambBase = mix(uSkyHorizon * 0.36 + uSkyTop * 0.26 + uSkyGround * 0.16, vec3(0.22, 0.15, 0.24), uDusk * 0.78);
        vec3 directLit = mix(uSunColor * 1.62, vec3(1.0, 0.50, 0.18) * 1.78, uDusk) * max(uSunVisible, 0.08);
        vec3 nightTop = uSkyTop * 1.45 + vec3(0.024, 0.038, 0.068);
        vec3 nightBottom = uSkyHorizon * 0.58 + vec3(0.018, 0.020, 0.034);

        vec3 cloudAcc = vec3(0.0);
        float T = 1.0;
        for (int i = 0; i < 5; i++) {
          if (i >= steps || T < 0.03) break;
          float relH = (float(i) + 0.5) / fSteps;
          float dist = t0 + (t1 - t0) * relH;
          if (dist > 54000.0) break;
          vec2 p = ray.xz * dist + windDir * (uCloudDrift * 16.0);
          float lod = clamp(log2(max(dist / 2400.0, 1.0)), 0.0, 4.5);
          float dome;
          float dens = sampleCumulus(p, cover, 1.0 - 0.5 * uIsProbe, lod, dome);
          float heightProfile = smoothstep(0.0, 0.18, relH) * (1.0 - smoothstep(0.32 + 0.58 * dome, 1.0, relH));
          float sigma = dens * heightProfile * 0.95;
          if (sigma > 0.008) {
            float domeSun;
            float sunOcc = sampleCumulus(p + sunStepXZ * (0.45 + 0.55 * relH), cover, 0.5, lod + 0.6, domeSun);
            float tau = sunOcc * 2.2 * (1.15 - 0.72 * relH) / max(sunElev + 0.25, 0.32);
            float ms = 0.55 * exp(-tau) + 0.32 * exp(-0.28 * tau) + 0.13 * exp(-0.07 * tau);
            float edgeThin = 1.0 - smoothstep(0.15, 0.82, sigma);
            vec3 ambient = mix(ambBase, ambTop, 0.22 + 0.78 * relH);
            float underlit = uDusk * (1.0 - relH) * (0.32 + 0.68 * pow(sunAlign, 1.8)) * uSunVisible;
            vec3 litDay = ambient * (0.68 + 0.32 * ms)
                        + directLit * (ms * phase * 0.85 + silverLining * (0.35 + 0.65 * edgeThin))
                        + vec3(1.0, 0.38, 0.14) * underlit * (0.50 + 0.50 * ms);
            float moonAlign = max(dot(ray, uMoonDir), 0.0);
            vec3 litNight = mix(nightBottom, nightTop, relH)
                          + vec3(0.12, 0.17, 0.26) * pow(moonAlign, 6.0) * (0.35 + 0.65 * edgeThin);
            vec3 sampleCol = mix(litNight, litDay, dayFade);
            float distHaze = 1.0 - exp(-dist * 0.000038);
            sampleCol = mix(sampleCol, horizonAir, distHaze * 0.88);
            float alpha = (1.0 - exp(-sigma * dt * 0.0036)) * horizonFade * rareMix;
            cloudAcc += T * alpha * sampleCol;
            T *= (1.0 - alpha);
          }
        }
        sky = sky * T + cloudAcc;
        cloudTransmittance *= T;
      }
    }

    // Add sun disc & corona modulated by cloud transmittance
    sky += sunDiscGlow * (0.12 + 0.88 * cloudTransmittance * cloudTransmittance);

    // Winter snowfall sky: crisp cool-pale misty overcast skylight + snowy ground bounce
    if (uSnow > 0.01) {
      float hy = clamp(y, 0.0, 1.0);
      vec3 snowDay = mix(vec3(0.76, 0.80, 0.86), vec3(0.56, 0.63, 0.72), pow(hy, 0.55));
      vec3 snowNight = mix(vec3(0.048, 0.064, 0.095), vec3(0.022, 0.032, 0.055), pow(hy, 0.55));
      vec3 snowSky = mix(snowDay, snowNight, smoothstep(0.15, 0.88, uNight));
      vec3 snowGroundCol = mix(vec3(0.70, 0.74, 0.80), vec3(0.055, 0.072, 0.102), smoothstep(0.15, 0.88, uNight));
      snowSky = mix(snowGroundCol, snowSky, smoothstep(-0.14, 0.04, y));
      sky = mix(sky, snowSky, uSnow * 0.78);
    }

    float maxVal = uIsProbe > 0.5 ? 9.0 : 28.0;
    gl_FragColor = vec4(min(max(sky, vec3(0.0)), vec3(maxVal)), 1.0);
  }
`;

export function createSkyUniforms(): SkyAtmosphereUniforms {
  const cloudNoise = getCloudNoiseTexture();
  return {
    uSunDir: { value: DAYTIME_PRESET.sunDir.clone() },
    uMoonDir: { value: new T.Vector3(-0.78, 0.38, 0.42).normalize() },
    uSunColor: { value: DAYTIME_PRESET.sunColor.clone() },
    uSkyTop: { value: DAYTIME_PRESET.skyTop.clone() },
    uSkyHorizon: { value: DAYTIME_PRESET.skyHorizon.clone() },
    uSkyGround: { value: new T.Color(0x78828e) },
    uDusk: { value: 0 },
    uNight: { value: 0 },
    uOvercast: { value: 0 },
    uStorm: { value: 0 },
    uSnow: { value: 0 },
    uSunVisible: { value: 1 },
    uTime: { value: 0 },
    uCloudDrift: { value: 0 },
    uCloudCover: { value: 0.12 },
    uRareSunset: { value: 0 },
    uRareMilkyWay: { value: 0 },
    uCreamy: { value: 0 },
    uLightning: { value: 0 },
    uLightningDir: { value: new T.Vector3(-0.55, 0.34, -0.76).normalize() },
    uCloudNoise: { value: cloudNoise },
    uPhotoSky: { value: null },
    uHasPhotoSky: { value: 0 },
    uIsProbe: { value: 0 },
    uFogDensity: { value: DAYTIME_PRESET.fogDensity },
    // Legacy aliases
    dusk: { value: 0 },
    uStarPhase: { value: 0 },
    panorama: { value: null },
  };
}

export function createSkyDomeMesh(sharedUniforms?: SkyAtmosphereUniforms): {
  mesh: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  uniforms: SkyAtmosphereUniforms;
} {
  const uniforms = sharedUniforms ?? createSkyUniforms();
  const mat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: uniforms as unknown as Record<string, T.IUniform>,
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(1, 48, 28), mat);
  mesh.name = 'dynamic-physical-sky';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return { mesh, uniforms };
}

/**
 * Complete dynamic sky + throttled Sky-PMREM reflection probe engine.
 * Feeds the live sky (everyday crisp sunlit photographic sky, overcast, storm, or rare
 * dramatic sunset / Milky Way) directly into `scene.environment` at <1.2ms per refresh.
 */
export function createDynamicSkySystem(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  existingSkyMesh?: T.Mesh<T.SphereGeometry, T.ShaderMaterial>,
  photoSkyTex?: T.Texture | null,
): DynamicSkySystem {
  let skyMesh: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  let uniforms: SkyAtmosphereUniforms;

  if (existingSkyMesh && existingSkyMesh.material.uniforms.uCloudNoise) {
    skyMesh = existingSkyMesh;
    uniforms = existingSkyMesh.material.uniforms as unknown as SkyAtmosphereUniforms;
  } else {
    const built = createSkyDomeMesh();
    skyMesh = built.mesh;
    uniforms = built.uniforms;
  }

  if (photoSkyTex) {
    uniforms.uPhotoSky.value = photoSkyTex;
    uniforms.uHasPhotoSky.value = 1;
    uniforms.panorama.value = photoSkyTex;
  }

  const pmrem = new T.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();

  const probeScene = new T.Scene();
  const probeUniforms: SkyAtmosphereUniforms = {
    ...uniforms,
    uIsProbe: { value: 1 },
  };
  const probeSkyGeo = new T.SphereGeometry(14, 24, 14);
  const probeSkyMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: probeUniforms as unknown as Record<string, T.IUniform>,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: SKY_FRAG,
  });
  const probeSkyMesh = new T.Mesh(probeSkyGeo, probeSkyMat);
  probeScene.add(probeSkyMesh);

  const probeGroundGeo = new T.CircleGeometry(13.5, 24);
  const probeGroundMat = new T.MeshBasicMaterial({
    color: 0x5c625e,
    side: T.DoubleSide,
  });
  const probeGround = new T.Mesh(probeGroundGeo, probeGroundMat);
  probeGround.rotation.x = -Math.PI * 0.5;
  probeGround.position.y = -3.2;
  probeScene.add(probeGround);

  let currentEnvRT: T.WebGLRenderTarget | null = null;
  const lastSunDir = new T.Vector3(0, 1, 0);
  let lastDusk = -1;
  let lastNight = -1;
  let lastOvercast = -1;
  let lastStorm = -1;
  let lastSnow = -1;
  let lastRare = -1;
  let lastLightning = -1;
  let lastProbeTime = -100;
  let lastWallMs = 0;

  let nextBoltTime = 5.5;
  let boltStartTime = -10;
  let boltDuration = 0.35;
  const boltRand = seededRandom(994127);

  function rebuildEnvironment(nowMs: number, elapsed: number) {
    const groundCol = probeGroundMat.color;
    groundCol.copy(uniforms.uSkyGround.value);
    const nightW = uniforms.uNight.value;
    const duskW = uniforms.uDusk.value;
    const stormW = uniforms.uStorm.value;
    const overcastW = uniforms.uOvercast.value;
    const snowW = uniforms.uSnow.value;
    groundCol.multiplyScalar(T.MathUtils.lerp(0.65, 0.14, nightW) * (1 - 0.28 * overcastW * (1 - snowW * 0.6)));
    if (snowW > 0.02) {
      groundCol.lerp(nightW > 0.5 ? new T.Color(0x182232) : new T.Color(0xc4cedc), snowW * 0.88);
    }
    if (duskW > 0.1) {
      groundCol.r += duskW * 0.08 * (1 - nightW) * (1 - overcastW * 0.7);
      groundCol.g += duskW * 0.04 * (1 - nightW) * (1 - overcastW * 0.7);
    }
    if (stormW > 0.2 && nightW > 0.5) {
      groundCol.r += 0.045 * stormW;
      groundCol.g += 0.025 * stormW;
      groundCol.b += 0.015 * stormW;
    }

    const nextRT = pmrem.fromScene(probeScene, 0.018, 0.1, 40);
    scene.environment = nextRT.texture;
    if (currentEnvRT) currentEnvRT.dispose();
    currentEnvRT = nextRT;

    lastSunDir.copy(uniforms.uSunDir.value);
    lastDusk = uniforms.uDusk.value;
    lastNight = uniforms.uNight.value;
    lastOvercast = uniforms.uOvercast.value;
    lastStorm = uniforms.uStorm.value;
    lastSnow = uniforms.uSnow.value;
    lastRare = uniforms.uRareSunset.value + uniforms.uRareMilkyWay.value + uniforms.uCreamy.value;
    lastLightning = uniforms.uLightning.value;
    lastProbeTime = elapsed;
    lastWallMs = nowMs;
  }

  return {
    skyMesh,
    uniforms,
    setPhotoSky(tex: T.Texture | null) {
      uniforms.uPhotoSky.value = tex;
      uniforms.uHasPhotoSky.value = tex ? 1 : 0;
      uniforms.panorama.value = tex;
    },
    update(input: SkyUpdateInput) {
      const {
        sunDir,
        sunColor,
        skyTop,
        skyHorizon,
        fillGround,
        duskWeight,
        nightWeight,
        overcastWeight,
        stormWeight,
        snowWeight = 0,
        cloudCover,
        sunVisible,
        fogDensity,
        rareSunset,
        rareMilkyWay,
        creamyWeight,
        lightningEnabled,
        minutes,
        elapsed,
        isFastForward = false,
        forceProbe = false,
        insideRoom = false,
      } = input;

      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uSunColor.value.copy(sunColor);
      uniforms.uSkyTop.value.copy(skyTop);
      uniforms.uSkyHorizon.value.copy(skyHorizon);
      uniforms.uSkyGround.value.copy(fillGround);
      uniforms.uDusk.value = duskWeight;
      uniforms.dusk.value = duskWeight;
      uniforms.uNight.value = nightWeight;
      uniforms.uOvercast.value = overcastWeight;
      uniforms.uStorm.value = stormWeight;
      uniforms.uSnow.value = snowWeight;
      uniforms.uSunVisible.value = sunVisible;
      uniforms.uFogDensity.value = fogDensity;
      uniforms.uTime.value = elapsed;
      uniforms.uStarPhase.value = elapsed;
      uniforms.uCloudCover.value = cloudCover;
      uniforms.uRareSunset.value = rareSunset;
      uniforms.uRareMilkyWay.value = rareMilkyWay;
      uniforms.uCreamy.value = creamyWeight;

      uniforms.uCloudDrift.value = elapsed * 0.85 + minutes * 0.14;

      const nightRad = ((minutes / 1440) * Math.PI * 2) + 0.55;
      uniforms.uMoonDir.value
        .set(
          -0.78 + 0.10 * Math.cos(nightRad),
          0.38 + 0.08 * Math.sin(nightRad),
          0.42 - 0.12 * Math.sin(nightRad),
        )
        .normalize();

      // Occasional distant intracloud sheet lightning ONLY during storm weather
      let boltVal = 0;
      if (lightningEnabled && stormWeight > 0.55 && !isFastForward) {
        if (elapsed >= nextBoltTime) {
          boltStartTime = elapsed;
          boltDuration = 0.28 + boltRand() * 0.22;
          nextBoltTime = elapsed + 7.5 + boltRand() * 11.5;
          const az = boltRand() * Math.PI * 2;
          uniforms.uLightningDir.value.set(Math.cos(az), 0.26 + boltRand() * 0.26, Math.sin(az)).normalize();
        }
        const ageBolt = elapsed - boltStartTime;
        if (ageBolt >= 0 && ageBolt < boltDuration) {
          const u = ageBolt / boltDuration;
          const p1 = Math.exp(-Math.pow((u - 0.14) / 0.10, 2));
          const p2 = 0.65 * Math.exp(-Math.pow((u - 0.48) / 0.16, 2));
          boltVal = Math.min(1, (p1 + p2) * stormWeight);
        }
      }
      uniforms.uLightning.value = boltVal;

      const nowMs = performance.now();
      const sunDelta = 1 - Math.min(1, Math.max(-1, lastSunDir.dot(uniforms.uSunDir.value)));
      const rareSig = rareSunset + rareMilkyWay + creamyWeight;
      const weightDelta =
        Math.abs(duskWeight - lastDusk) +
        Math.abs(nightWeight - lastNight) +
        Math.abs(overcastWeight - lastOvercast) +
        Math.abs(stormWeight - lastStorm) +
        Math.abs(snowWeight - lastSnow) +
        Math.abs(rareSig - lastRare);
      const boltDelta = Math.abs(boltVal - lastLightning);

      const needInitial = currentEnvRT === null;
      const shouldRefresh =
        needInitial ||
        forceProbe ||
        (isFastForward
          ? nowMs - lastWallMs >= 95
          : (nowMs - lastWallMs >= 140 &&
              (sunDelta > 0.0008 ||
                weightDelta > 0.035 ||
                boltDelta > 0.28 ||
                elapsed - lastProbeTime >= 1.8)));

      if (shouldRefresh) {
        rebuildEnvironment(nowMs, elapsed);
      }

      const dayEnv = T.MathUtils.lerp(
        T.MathUtils.lerp(0.96, 1.04, duskWeight),
        0.64 + snowWeight * 0.28,
        overcastWeight * 0.7,
      );
      const nightEnv = T.MathUtils.lerp(0.32, 0.22, stormWeight);
      const outdoorEnv = T.MathUtils.lerp(dayEnv, nightEnv, nightWeight);
      const indoorScale = insideRoom ? 0.62 : 1.0;
      scene.environmentIntensity = outdoorEnv * indoorScale;
    },
    dispose() {
      if (currentEnvRT) {
        currentEnvRT.dispose();
        currentEnvRT = null;
      }
      probeSkyGeo.dispose();
      probeSkyMat.dispose();
      probeGroundGeo.dispose();
      probeGroundMat.dispose();
      pmrem.dispose();
    },
  };
}
