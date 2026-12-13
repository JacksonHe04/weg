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
  uStorm: { value: number };
  uSunVisible: { value: number };
  uTime: { value: number };
  uCloudDrift: { value: number };
  uCloudCover: { value: number };
  uLightning: { value: number };
  uLightningDir: { value: T.Vector3 };
  uCloudNoise: { value: T.DataTexture };
  uIsProbe: { value: number };
  uFogDensity: { value: number };
  // Legacy compatibility keys (preserved so callers referencing older uniform names never break)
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
  stormWeight: number;
  sunVisible: number;
  fogDensity: number;
  minutes: number;
  elapsed: number;
  isFastForward?: boolean;
  forceProbe?: boolean;
  insideRoom?: boolean;
}

export interface DynamicSkySystem {
  skyMesh: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  uniforms: SkyAtmosphereUniforms;
  update: (input: SkyUpdateInput) => void;
  dispose: () => void;
}

/**
 * Reusable GLSL atmospheric evaluation snippet shared across radiance.ts (aerial perspective,
 * glass pane reflection, wet-ground sky reflection) so every surface reflects the exact same sky.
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
    float storm,
    float sunVis,
    float lightning
  ) {
    float y = ray.y;
    float h = clamp(y, 0.0, 1.0);
    // Physical Rayleigh optical-depth gradient: rich cobalt zenith fading cleanly to airy horizon
    float rayleighCurve = pow(h, mix(0.36, 0.48, dusk));
    vec3 zenithCol = skyTop;
    vec3 horizCol = skyHorizon;

    // Subtle sunlit atmospheric warmth & anti-solar twilight Belt of Venus
    float sunCos = dot(ray, sunDir);
    float sunAlign = max(sunCos, 0.0);
    float horizBand = exp(-max(y, 0.0) * mix(6.8, 4.4, dusk));
    float dayStrength = (1.0 - smoothstep(0.32, 0.88, night)) * (1.0 - 0.72 * storm);

    vec3 sky = mix(horizCol, zenithCol, rayleighCurve);

    // Azimuthal Rayleigh-Mie scattering around the sun near the horizon (tight at noon so blue zenith stays deep!)
    vec3 warmGlowCol = mix(vec3(1.0, 0.94, 0.84), vec3(1.0, 0.46, 0.16), clamp(dusk * 1.15, 0.0, 1.0));
    float broadMie = pow(sunAlign, 4.2) * horizBand * mix(0.11, 0.58, dusk) * dayStrength;
    float tightMie = pow(sunAlign, 22.0) * (0.09 + 0.36 * dusk) * dayStrength * max(sunVis, 0.12);
    sky += warmGlowCol * (broadMie + tightMie);

    // Anti-solar cool rose-violet twilight Belt of Venus confined tightly near the horizon
    float antiSun = pow(max(-sunCos, 0.0), 2.2) * exp(-max(y, 0.0) * 10.5);
    sky = mix(sky, sky * vec3(0.84, 0.82, 1.08) + vec3(0.08, 0.045, 0.11) * dusk, antiSun * dusk * (1.0 - night * 0.65) * 0.48);

    // Storm darkening + faint intracloud lightning lift
    if (storm > 0.01) {
      vec3 stormBase = mix(vec3(0.055, 0.085, 0.140), vec3(0.020, 0.036, 0.068), pow(h, 0.60));
      stormBase = mix(vec3(0.26, 0.31, 0.38), stormBase, smoothstep(0.1, 0.85, night));
      sky = mix(sky, stormBase, storm * 0.78);
      sky += vec3(0.30, 0.44, 0.72) * lightning * storm * (0.35 + 0.65 * pow(h, 0.4));
    }

    // Lower hemisphere campus ground bounce
    vec3 ground = mix(skyGround * 0.92, vec3(0.022, 0.038, 0.068), night);
    sky = mix(ground, sky, smoothstep(-0.14, 0.035, y));
    return sky;
  }
`;

// ---------------------------------------------------------------------------
// 256x256 Seamless Tileable 4-Channel Procedural Cloud Noise (0 external files)
// R: 4-octave smooth Perlin/value FBM (broad cloud decks)
// G: Inverted Worley cellular FBM (billowy cumulus domes, inspired by PKU & cloud-lab)
// B: High-frequency wispy detail FBM (edge erosion)
// A: Anisotropic wind-stretched cirrus wisps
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
  const fbmFine = makePeriodicFBM(12, 12, 3, rand);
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
  uniform float uStorm;
  uniform float uSunVisible;
  uniform float uTime;
  uniform float uCloudDrift;
  uniform float uCloudCover;
  uniform float uLightning;
  uniform vec3 uLightningDir;
  uniform sampler2D uCloudNoise;
  uniform float uIsProbe;

  const float PI = 3.14159265359;
  const float RP = 520000.0; // Curved planetary cloud shell radius (520 km)

  ${SHARED_ATMOS_GLSL}

  // Normalized dual-lobe Henyey-Greenstein phase function (average = 1.0; silver lining + back scatter)
  float hgPhase(float mu, float g) {
    float g2 = g * g;
    float d = max(1.0 + g2 - 2.0 * g * mu, 0.004);
    return (1.0 - g2) / (d * sqrt(d));
  }

  // Curved planetary shell intersection distance for a ray from origin with elevation y > 0
  float shellDist(float y, float heightM) {
    float h = max(y, 0.0);
    return sqrt(RP * RP * h * h + 2.0 * RP * heightM + heightM * heightM) - RP * h;
  }

  // 3D hash for crisp, alias-free multi-magnitude starfield (adapted from scene-cv)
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

  vec3 starLayer(vec3 sd, float scale, float density, float gain, float phase) {
    vec3 p = sd * scale;
    vec3 cell = floor(p);
    vec3 f = fract(p);
    vec3 h = hash33(cell);
    if (h.x > density) return vec3(0.0);
    vec3 c = 0.5 + (h - 0.5) * 0.72;
    float d = length(f - c);
    float px = max(0.036, length(fwidth(p)) * 0.52);
    float b = exp(-(d * d) / (px * px)) * pow(h.y, 6.4) * gain;
    b *= 0.74 + 0.26 * sin(phase * (1.4 + h.z * 3.8) + h.z * 57.0);
    vec3 tint = mix(vec3(0.74, 0.85, 1.0), vec3(1.0, 0.89, 0.72), h.z);
    return tint * b;
  }

  // Evaluate cumulus density & height profile at cloud-plane coordinate p (metres)
  float sampleCumulus(vec2 p, float cover, float detailWeight, float lod, out float dome) {
    // Broad cohesive cumulus banks (~18.5 km scale) with Worley billow domes and clean clear-sky gaps
    vec2 uvA = p / 18500.0;
    vec2 uvB = vec2(uvA.x * 0.47 - uvA.y * 0.31, uvA.x * 0.31 + uvA.y * 0.47) + vec2(0.37, 0.61);
    vec4 nA = textureLod(uCloudNoise, uvA, lod);
    vec4 nB = textureLod(uCloudNoise, uvB, lod);
    float broad = nA.r * 0.58 + nB.r * 0.42;
    float billow = nA.g * 0.66 + nB.g * 0.34;
    float shape = broad * 0.68 + billow * 0.32;
    // Soft wispy erosion along cumulus edges (fade out smoothly at horizon so distant banks never look speckled)
    vec4 fine = textureLod(uCloudNoise, p / 4600.0 + vec2(0.19, 0.43), max(lod - 0.3, 0.0));
    float eroded = shape - (1.0 - fine.b) * 0.16 * detailWeight;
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

    // 1. Physical Rayleigh + Mie atmosphere base (exact same model used by aerial fog & reflections)
    vec3 sky = evalWegSkyColor(
      ray, uSunDir, uSunColor, uSkyTop, uSkyHorizon, uSkyGround,
      uDusk, uNight, uStorm, uSunVisible, uLightning
    );
    vec3 horizonAir = evalWegSkyColor(
      normalize(vec3(ray.x, 0.045, ray.z)), uSunDir, uSunColor, uSkyTop, uSkyHorizon, uSkyGround,
      uDusk, uNight, uStorm, uSunVisible, uLightning
    );

    // 2. Night sky: tilted Milky Way dust band, 3-tier pinpoint stars & lunar glow (hidden under heavy storm clouds)
    float nightSkyVis = smoothstep(0.42, 0.90, uNight) * (1.0 - 0.92 * uStorm);
    if (nightSkyVis > 0.005 && y > -0.02) {
      float celAngle = uCloudDrift * 0.03;
      float ca = cos(celAngle), sa = sin(celAngle);
      vec3 sd = vec3(ray.x * ca - ray.z * sa, ray.y, ray.x * sa + ray.z * ca);
      float ext = smoothstep(0.02, 0.28, y);

      // Tilted Milky Way band with subtle dark dust rift
      vec3 nmw = normalize(vec3(0.66, 0.44, -0.60));
      float lat = dot(sd, nmw);
      float band = exp(-(lat * lat) / 0.048);
      vec3 milky = vec3(0.0);
      if (band > 0.005 && uIsProbe < 0.5) {
        float neb = noise3Simple(sd * 4.8) * 0.62 + noise3Simple(sd * 10.5 + 4.1) * 0.38;
        float rift = smoothstep(0.42, 0.72, noise3Simple(sd * 13.5 + 7.3)) * exp(-(lat * lat) / 0.008);
        float mw = band * (0.36 + 0.94 * neb) * (1.0 - 0.72 * rift);
        milky = mix(vec3(0.44, 0.58, 0.94), vec3(0.96, 0.84, 0.70), smoothstep(0.36, 0.76, neb)) * mw * 0.095;
      }

      vec3 stars = vec3(0.0);
      if (uIsProbe < 0.5) {
        stars += starLayer(sd, 96.0, 0.055, 3.0, uTime);
        stars += starLayer(sd, 195.0, 0.11 + 0.24 * band, 1.55, uTime);
        stars += starLayer(sd, 360.0, 0.22 * band, 0.95, uTime);
      }

      // Moon disc + soft atmospheric halo
      float mCos = clamp(dot(ray, uMoonDir), -1.0, 1.0);
      float mAng = acos(mCos);
      float mDisc = 1.0 - smoothstep(0.011, 0.016, mAng);
      float mHalo = exp(-mAng * 12.0) * 0.22 + exp(-mAng * 3.6) * 0.055;
      vec3 moonCol = vec3(0.94, 0.96, 1.0) * mDisc * (uIsProbe > 0.5 ? 1.8 : 3.4)
                   + vec3(0.54, 0.70, 0.98) * mHalo;

      sky += nightSkyVis * (milky * ext + stars * ext + moonCol * smoothstep(-0.01, 0.05, y));
    }

    // 3. Solar disc & crisp optical corona (computed before clouds so clouds naturally occlude it)
    vec3 sunDiscGlow = vec3(0.0);
    if (uSunVisible > 0.01 && y > -0.04) {
      float ang = acos(clamp(mu, -1.0, 1.0));
      float discRadius = mix(0.0145, 0.022, uDusk);
      float disc = 1.0 - smoothstep(discRadius * 0.72, discRadius * 1.18, ang);
      float corona = 0.018 / (0.0045 + ang * ang) * mix(0.62, 1.18, uDusk);
      vec3 solarTint = mix(vec3(1.0, 0.94, 0.82), vec3(1.0, 0.48, 0.14), uDusk);
      float discGain = uIsProbe > 0.5 ? 5.5 : 22.0;
      sunDiscGlow = solarTint * uSunVisible * (1.0 - 0.82 * uStorm)
                  * (corona + disc * discGain) * smoothstep(-0.025, 0.035, y);
    }

    // 4. Layered volumetric-feel clouds (High Cirrus + 5-slice Lit Cumulus/Storm Deck)
    float cloudTransmittance = 1.0;
    if (y > 0.002) {
      vec2 windDir = vec2(1.0, 0.34);
      float dayFade = 1.0 - smoothstep(0.25, 0.90, uNight);

      // 4a. High-altitude wind-streaked cirrus layer (~7.4 km curved shell)
      float distHigh = shellDist(y, 7400.0);
      vec2 pHigh = ray.xz * distHigh + windDir * (uCloudDrift * 32.0);
      float highLod = clamp(log2(max(distHigh / 6000.0, 1.0)), 0.0, 4.0);
      vec4 cWarp = textureLod(uCloudNoise, pHigh / 42000.0, highLod);
      float cirrusN = textureLod(uCloudNoise, pHigh / 19000.0 + (cWarp.rg - 0.5) * 0.16, highLod).a;
      float cirrusMask = smoothstep(0.49, 0.80, cirrusN)
                       * smoothstep(0.015, 0.16, y)
                       * (1.0 - 0.65 * uStorm)
                       * exp(-distHigh * 0.000014);
      if (cirrusMask > 0.003) {
        float cForward = 0.55 + 1.15 * pow(sunAlign, 8.0);
        vec3 cirrusDay = mix(uSkyTop * 0.55 + uSkyHorizon * 0.55, uSunColor * 1.18, 0.58) * cForward;
        vec3 cirrusDusk = mix(vec3(0.85, 0.42, 0.45), vec3(1.0, 0.68, 0.36), 0.35 + 0.65 * pow(sunAlign, 2.0));
        vec3 cirrusLit = mix(cirrusDay, cirrusDusk, uDusk * 0.85);
        vec3 cirrusNight = uSkyTop * 1.45 + vec3(0.05, 0.075, 0.12) * pow(max(dot(ray, uMoonDir), 0.0), 6.0);
        cirrusLit = mix(cirrusLit, cirrusNight, uNight);
        sky = mix(sky, cirrusLit, cirrusMask * 0.46);
      }

      // 4b. Sculpted 3D-lit cumulus / stratocumulus / storm deck (5-step curved-shell slice)
      float baseH = mix(1580.0, 920.0, uStorm);
      float thickH = mix(1180.0, 1750.0, uStorm);
      float cover = clamp(mix(uCloudCover, 0.89, uStorm), 0.12, 0.94);

      float t0 = shellDist(y, baseH);
      float t1 = shellDist(y, baseH + thickH);
      int steps = uIsProbe > 0.5 ? 3 : 5;
      float fSteps = float(steps);
      float dt = (t1 - t0) / fSteps;

      // Normalized dual-lobe HG scattering phase for sunlit silver lining & soft back-scatter
      float phase = 0.42 + 0.34 * min(hgPhase(mu, 0.65), 6.5) + 0.14 * hgPhase(mu, -0.24);
      float silverLining = pow(sunAlign, 11.0) * mix(0.65, 1.45, uDusk) * uSunVisible * (1.0 - 0.78 * uStorm);

      // Horizontal sun step for directional self-shadowing across cloud domes
      vec2 sunStepXZ = normalize(uSunDir.xz + vec2(0.0001)) * mix(460.0, 680.0, uDusk);
      float sunElev = clamp(uSunDir.y, 0.06, 1.0);
      float horizonFade = smoothstep(0.004, 0.065, y);

      vec3 cloudAcc = vec3(0.0);
      float T = 1.0;

      // Palette for ambient cloud fill (sky top + ground bounce + night/storm)
      vec3 ambTop = mix(uSkyTop * 0.55 + vec3(0.34, 0.40, 0.48), vec3(0.20, 0.18, 0.30), uDusk * 0.68);
      vec3 ambBase = mix(uSkyHorizon * 0.36 + uSkyTop * 0.26 + uSkyGround * 0.16, vec3(0.22, 0.15, 0.24), uDusk * 0.78);
      vec3 directLit = mix(uSunColor * 1.62, vec3(1.0, 0.54, 0.22) * 1.72, uDusk) * max(uSunVisible, 0.08);

      // Storm & night cloud colors
      vec3 stormTop = mix(vec3(0.20, 0.24, 0.32), vec3(0.036, 0.062, 0.108), uNight);
      vec3 stormBottom = mix(vec3(0.09, 0.11, 0.16), vec3(0.015, 0.026, 0.048), uNight);
      vec3 nightTop = uSkyTop * 1.45 + vec3(0.024, 0.038, 0.068);
      vec3 nightBottom = uSkyHorizon * 0.58 + vec3(0.018, 0.020, 0.034);

      // Localized storm intracloud lightning glow
      float boltCos = max(dot(ray, uLightningDir), 0.0);
      float boltMask = pow(boltCos, 9.0) * uLightning * uStorm;

      for (int i = 0; i < 5; i++) {
        if (i >= steps || T < 0.03) break;
        float relH = (float(i) + 0.5) / fSteps;
        float dist = t0 + (t1 - t0) * relH;
        if (dist > 54000.0) break;

        vec2 p = ray.xz * dist + windDir * (uCloudDrift * mix(16.0, 38.0, uStorm));
        float lod = clamp(log2(max(dist / 2400.0, 1.0)), 0.0, 4.5);
        float dome;
        float dens = sampleCumulus(p, cover, 1.0 - 0.5 * uIsProbe, lod, dome);

        // Vertical cumulus sculpting: flat condensation base, rounded towering dome tops
        float heightProfile = smoothstep(0.0, 0.18, relH) * (1.0 - smoothstep(0.32 + 0.58 * dome, 1.0, relH));
        float sigma = dens * heightProfile * mix(0.95, 1.35, uStorm);

        if (sigma > 0.008) {
          // 1-tap directional sun occlusion sample (gives crisp sunlit edges & volumetric relief)
          float domeSun;
          float sunOcc = sampleCumulus(p + sunStepXZ * (0.45 + 0.55 * relH), cover, 0.5, lod + 0.6, domeSun);
          float tau = sunOcc * mix(2.2, 3.6, uStorm) * (1.15 - 0.72 * relH) / max(sunElev + 0.25, 0.32);

          // Multi-scattering 3-octave approximation (inspired by cloud-lab)
          float ms = 0.55 * exp(-tau) + 0.32 * exp(-0.28 * tau) + 0.13 * exp(-0.07 * tau);
          float edgeThin = 1.0 - smoothstep(0.15, 0.82, sigma);

          // Daylight & Golden-Hour cloud color
          vec3 ambient = mix(ambBase, ambTop, 0.22 + 0.78 * relH);
          // At golden hour/dawn, low sun illuminates the undersides of clouds in fiery gold-orange!
          float underlit = uDusk * (1.0 - relH) * (0.28 + 0.72 * pow(sunAlign, 1.8)) * uSunVisible;
          vec3 litDay = ambient * (0.68 + 0.32 * ms)
                      + directLit * (ms * phase * 0.85 + silverLining * (0.35 + 0.65 * edgeThin)) * (1.0 - 0.75 * uStorm)
                      + vec3(1.0, 0.42, 0.16) * underlit * (0.45 + 0.55 * ms);

          // Clear night cloud (moonlit rim + faint campus/town horizon uplight)
          float moonAlign = max(dot(ray, uMoonDir), 0.0);
          vec3 litNight = mix(nightBottom, nightTop, relH)
                        + vec3(0.12, 0.17, 0.26) * pow(moonAlign, 6.0) * (0.35 + 0.65 * edgeThin) * (1.0 - 0.8 * uStorm);

          // Combine day -> night -> storm
          vec3 sampleCol = mix(litNight, litDay, dayFade);
          vec3 stormCol = mix(stormBottom, stormTop, 0.2 + 0.8 * relH * (0.5 + 0.5 * dome));
          // Intracloud sheet lightning illuminates translucent folds from within
          stormCol += vec3(0.62, 0.78, 1.0) * boltMask * (0.45 + 1.35 * (1.0 - relH * 0.5) * (0.4 + 0.6 * edgeThin));
          sampleCol = mix(sampleCol, stormCol, uStorm * 0.90);

          // Distance aerial perspective sinks distant cloud banks seamlessly into horizon sky
          float distHaze = 1.0 - exp(-dist * mix(0.000038, 0.000062, uStorm));
          sampleCol = mix(sampleCol, horizonAir, distHaze * 0.88);

          float alpha = 1.0 - exp(-sigma * dt * 0.0036);
          alpha *= horizonFade;
          cloudAcc += T * alpha * sampleCol;
          T *= (1.0 - alpha);
        }
      }

      cloudTransmittance = T;
      sky = sky * T + cloudAcc;
    }

    // Add sun disc & corona modulated by cloud transmittance (so thick clouds block the blazing disc naturally!)
    sky += sunDiscGlow * (0.12 + 0.88 * cloudTransmittance * cloudTransmittance);

    // Clamp HDR ceiling gracefully (probe slightly softer to keep PBR specular clean)
    float maxVal = uIsProbe > 0.5 ? 9.0 : 28.0;
    gl_FragColor = vec4(min(max(sky, vec3(0.0)), vec3(maxVal)), 1.0);
  }
`;

export function createSkyUniforms(): SkyAtmosphereUniforms {
  const cloudNoise = getCloudNoiseTexture();
  return {
    uSunDir: { value: DAYTIME_PRESET.sunDir.clone() },
    uMoonDir: { value: new T.Vector3(-0.38, 0.58, 0.72).normalize() },
    uSunColor: { value: DAYTIME_PRESET.sunColor.clone() },
    uSkyTop: { value: DAYTIME_PRESET.skyTop.clone() },
    uSkyHorizon: { value: DAYTIME_PRESET.skyHorizon.clone() },
    uSkyGround: { value: new T.Color(0x6f7784) },
    uDusk: { value: 0 },
    uNight: { value: 0 },
    uStorm: { value: 0 },
    uSunVisible: { value: 1 },
    uTime: { value: 0 },
    uCloudDrift: { value: 0 },
    uCloudCover: { value: 0.44 },
    uLightning: { value: 0 },
    uLightningDir: { value: new T.Vector3(-0.55, 0.34, -0.76).normalize() },
    uCloudNoise: { value: cloudNoise },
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
 * Feeds the live procedural sky (Rayleigh/Mie + sunlit clouds + dusk glow + storm/stars)
 * directly into `scene.environment` at <1.2ms per refresh so glass, metal podiums,
 * railings, water, and rain-soaked plazas always reflect the true overhead sky.
 */
export function createDynamicSkySystem(
  renderer: T.WebGLRenderer,
  scene: T.Scene,
  existingSkyMesh?: T.Mesh<T.SphereGeometry, T.ShaderMaterial>,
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

  // Dedicated lightweight probe scene for real-time PMREM generation (2 tiny meshes, <1.2ms)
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

  // Campus ground-bounce hemisphere disc inside the probe so lower-hemisphere PBR reflections stay natural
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
  let lastStorm = -1;
  let lastLightning = -1;
  let lastProbeTime = -100;
  let lastWallMs = 0;

  // Deterministic subtle intracloud storm sheet lightning state
  let nextBoltTime = 5.5;
  let boltStartTime = -10;
  let boltDuration = 0.35;
  const boltRand = seededRandom(994127);

  function rebuildEnvironment(nowMs: number, elapsed: number) {
    // Sync ground bounce bowl to current sky/sun warmth
    const groundCol = probeGroundMat.color;
    groundCol.copy(uniforms.uSkyGround.value);
    const nightW = uniforms.uNight.value;
    const duskW = uniforms.uDusk.value;
    const stormW = uniforms.uStorm.value;
    groundCol.multiplyScalar(T.MathUtils.lerp(0.62, 0.14, nightW));
    if (duskW > 0.1) {
      groundCol.r += duskW * 0.10 * (1 - nightW);
      groundCol.g += duskW * 0.05 * (1 - nightW);
    }
    if (stormW > 0.2 && nightW > 0.5) {
      // Faint warm campus streetlamp bounce from below during stormy night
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
    lastStorm = uniforms.uStorm.value;
    lastLightning = uniforms.uLightning.value;
    lastProbeTime = elapsed;
    lastWallMs = nowMs;
  }

  return {
    skyMesh,
    uniforms,
    update(input: SkyUpdateInput) {
      const {
        sunDir,
        sunColor,
        skyTop,
        skyHorizon,
        fillGround,
        duskWeight,
        nightWeight,
        stormWeight,
        sunVisible,
        fogDensity,
        minutes,
        elapsed,
        isFastForward = false,
        forceProbe = false,
        insideRoom = false,
      } = input;

      // 1. Update shared sky & atmospheric uniforms
      uniforms.uSunDir.value.copy(sunDir).normalize();
      uniforms.uSunColor.value.copy(sunColor);
      uniforms.uSkyTop.value.copy(skyTop);
      uniforms.uSkyHorizon.value.copy(skyHorizon);
      uniforms.uSkyGround.value.copy(fillGround);
      uniforms.uDusk.value = duskWeight;
      uniforms.dusk.value = duskWeight;
      uniforms.uNight.value = nightWeight;
      uniforms.uStorm.value = stormWeight;
      uniforms.uSunVisible.value = sunVisible;
      uniforms.uFogDensity.value = fogDensity;
      uniforms.uTime.value = elapsed;
      uniforms.uStarPhase.value = elapsed;

      // Cloud drift couples both real elapsed time & virtual clock progression (dramatic timelapse during 3.2s fast-forward!)
      uniforms.uCloudDrift.value = elapsed * 0.85 + minutes * 0.14;

      // Natural diurnal cloud cover variation: sculpted scattered cumulus at noon (0.38), dramatic sunset banks (0.48), clear starry night (0.18)
      const baseCover = T.MathUtils.lerp(
        T.MathUtils.lerp(0.38, 0.48, duskWeight),
        0.18,
        nightWeight * (1 - stormWeight),
      );
      uniforms.uCloudCover.value = baseCover;

      // Smooth nocturnal lunar trajectory (prominent ~30 deg elevation in west-northwest clear sky around 23:00!)
      const nightRad = ((minutes / 1440) * Math.PI * 2) + 0.55;
      uniforms.uMoonDir.value
        .set(
          -0.78 + 0.10 * Math.cos(nightRad),
          0.38 + 0.08 * Math.sin(nightRad),
          0.42 - 0.12 * Math.sin(nightRad),
        )
        .normalize();

      // Occasional distant intracloud sheet lightning during storm (non-strobing, atmospheric)
      let boltVal = 0;
      if (stormWeight > 0.45 && !isFastForward) {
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
          // Double-pulse natural sheet lightning envelope
          const p1 = Math.exp(-Math.pow((u - 0.14) / 0.10, 2));
          const p2 = 0.65 * Math.exp(-Math.pow((u - 0.48) / 0.16, 2));
          boltVal = Math.min(1, (p1 + p2) * stormWeight);
        }
      }
      uniforms.uLightning.value = boltVal;

      // 2. Throttled real-time Sky-PMREM refresh (zero stutter during 60x clock & 3.2s fast-forward)
      const nowMs = performance.now();
      const sunDelta = 1 - Math.min(1, Math.max(-1, lastSunDir.dot(uniforms.uSunDir.value)));
      const weightDelta =
        Math.abs(duskWeight - lastDusk) +
        Math.abs(nightWeight - lastNight) +
        Math.abs(stormWeight - lastStorm);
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

      // 3. Modulate scene.environmentIntensity smoothly for indoor vs outdoor & day vs night
      const outdoorEnv = T.MathUtils.lerp(
        T.MathUtils.lerp(0.92, 1.08, duskWeight),
        T.MathUtils.lerp(0.36, 0.24, stormWeight),
        nightWeight,
      );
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
