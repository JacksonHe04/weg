import * as T from 'three';
import type { RarePhenomenonId, WeatherId } from '../../../platform/world';
import { seededRandom } from '../../../classroom/parts';
import { bay, grade, northern, parapet, wall, wingEast, wingWest } from '../../../classroom/site';

export type { WeatherId, RarePhenomenonId };

export interface WeatherSetOptions {
  rare?: RarePhenomenonId;
  immediate?: boolean;
}

export interface WeatherSnapshot {
  id: WeatherId;
  label: string;
  rare: RarePhenomenonId;
  cloudCover: number;
  overcast: number;
  rainStrength: number;
  stormWeight: number;
  snowStrength: number;
  wetness: number;
  sunAttenuation: number;
  fogBoost: number;
  windScale: number;
  lightningEnabled: boolean;
  rareSunset: number;
  rareMilkyWay: number;
  creamyWeight: number;
}

interface WeatherPreset {
  label: string;
  cloudCover: number;
  overcast: number;
  rainStrength: number;
  stormWeight: number;
  snowStrength: number;
  wetness: number;
  sunAttenuation: number;
  fogBoost: number;
  windScale: number;
  lightningEnabled: boolean;
}

const WEATHER_PRESETS: Record<WeatherId, WeatherPreset> = {
  sunny: {
    label: '晴朗',
    cloudCover: 0.11,
    overcast: 0.0,
    rainStrength: 0.0,
    stormWeight: 0.0,
    snowStrength: 0.0,
    wetness: 0.0,
    sunAttenuation: 1.0,
    fogBoost: 0.0,
    windScale: 1.0,
    lightningEnabled: false,
  },
  'partly-cloudy': {
    label: '晴间多云',
    cloudCover: 0.34,
    overcast: 0.08,
    rainStrength: 0.0,
    stormWeight: 0.0,
    snowStrength: 0.0,
    wetness: 0.0,
    sunAttenuation: 0.90,
    fogBoost: 0.0003,
    windScale: 1.15,
    lightningEnabled: false,
  },
  overcast: {
    label: '阴天',
    cloudCover: 0.84,
    overcast: 0.92,
    rainStrength: 0.0,
    stormWeight: 0.0,
    snowStrength: 0.0,
    wetness: 0.0,
    sunAttenuation: 0.24,
    fogBoost: 0.0022,
    windScale: 1.25,
    lightningEnabled: false,
  },
  rain: {
    label: '小雨',
    cloudCover: 0.88,
    overcast: 0.86,
    rainStrength: 0.36,
    stormWeight: 0.28,
    snowStrength: 0.0,
    wetness: 0.62,
    sunAttenuation: 0.16,
    fogBoost: 0.0042,
    windScale: 1.75,
    lightningEnabled: false,
  },
  storm: {
    label: '暴雨',
    cloudCover: 0.96,
    overcast: 1.0,
    rainStrength: 1.0,
    stormWeight: 1.0,
    snowStrength: 0.0,
    wetness: 0.95,
    sunAttenuation: 0.08,
    fogBoost: 0.0076,
    windScale: 3.3,
    lightningEnabled: true,
  },
  snow: {
    label: '大雪',
    cloudCover: 0.94,
    overcast: 0.88,
    rainStrength: 0.0,
    stormWeight: 0.0,
    snowStrength: 1.0,
    wetness: 0.02,
    sunAttenuation: 0.18,
    fogBoost: 0.0046,
    windScale: 1.35,
    lightningEnabled: false,
  },
};

const WEATHER_ORDER: readonly WeatherId[] = ['sunny', 'partly-cloudy', 'overcast', 'rain', 'storm'];

// Natural present-world probability distribution: strongly skewed toward bright, dry, pleasant weather
// (even at night — never hardcoding rain at night!).
const PRESENT_WEIGHTS: readonly [WeatherId, number][] = [
  ['sunny', 0.45],
  ['partly-cloudy', 0.30],
  ['overcast', 0.12],
  ['rain', 0.08],
  ['storm', 0.05],
];

function rollNaturalWeather(rand: () => number): { id: WeatherId; rare: RarePhenomenonId } {
  const r = rand();
  let acc = 0;
  let id: WeatherId = 'sunny';
  for (const [candidate, weight] of PRESENT_WEIGHTS) {
    acc += weight;
    if (r <= acc) {
      id = candidate;
      break;
    }
  }
  const rare = rollRarePhenomenon(id, rand);
  return { id, rare };
}

function rollRarePhenomenon(id: WeatherId, rand: () => number): RarePhenomenonId {
  // Rare phenomena (burning creamy sunset / vivid Milky Way) can only emerge on dry clear/partly-cloudy skies (~6% chance)
  if (id !== 'sunny' && id !== 'partly-cloudy') return 'none';
  const p = rand();
  if (p < 0.032) return 'dramatic-sunset';
  if (p < 0.064) return 'clear-milkyway';
  return 'none';
}

function stepMarkovWeather(current: WeatherId, rand: () => number): WeatherId {
  const idx = WEATHER_ORDER.indexOf(current);
  const roll = rand();
  // Gently drift toward sunny/partly-cloudy more often than deep storm
  if (roll < 0.48 && idx > 0) return WEATHER_ORDER[idx - 1];
  if (roll > 0.72 && idx < WEATHER_ORDER.length - 1) return WEATHER_ORDER[idx + 1];
  return current;
}

/**
 * Decoupled Time × Weather × Sky state machine.
 * Present World rolls a realistic natural weather distribution (45% sunny, 30% partly-cloudy,
 * 12% overcast, 8% rain, 5% storm) and evolves gently every 15–30 real minutes;
 * Moments explicitly specify their weather (e.g. noon-field -> sunny, lights-out -> storm).
 */
export class WeatherEngine {
  private presentId: WeatherId;
  private presentRare: RarePhenomenonId;
  private activeId: WeatherId;
  private activeRare: RarePhenomenonId;
  private mode: 'present' | 'moment' = 'present';
  private nextShiftAt: number;
  private readonly rand: () => number;

  private cur: WeatherSnapshot;

  constructor(seed?: number) {
    // Seed from current real 20-minute window so refreshes feel consistent yet naturally varied across sessions
    const bucket = seed ?? ((Math.floor(Date.now() / (20 * 60_000)) * 2654435761) >>> 0);
    this.rand = seededRandom(bucket || 20261214);
    const initial = rollNaturalWeather(this.rand);
    this.presentId = initial.id;
    this.presentRare = initial.rare;
    this.activeId = initial.id;
    this.activeRare = initial.rare;
    this.nextShiftAt = 900 + this.rand() * 900; // 15–30 real minutes
    this.cur = this.buildTargetSnapshot(this.activeId, this.activeRare);
  }

  private buildTargetSnapshot(id: WeatherId, rare: RarePhenomenonId): WeatherSnapshot {
    const p = WEATHER_PRESETS[id];
    const allowRare = id === 'sunny' || id === 'partly-cloudy';
    const effRare: RarePhenomenonId = allowRare ? rare : 'none';
    const rareSunset = effRare === 'dramatic-sunset' ? 1 : 0;
    const rareMilkyWay = effRare === 'clear-milkyway' ? 1 : 0;
    const creamyWeight = effRare !== 'none' ? 1 : 0;
    return {
      id,
      label: p.label,
      rare: effRare,
      cloudCover: p.cloudCover,
      overcast: p.overcast,
      rainStrength: p.rainStrength,
      stormWeight: p.stormWeight,
      snowStrength: p.snowStrength,
      wetness: p.wetness,
      sunAttenuation: p.sunAttenuation,
      fogBoost: p.fogBoost,
      windScale: p.windScale,
      lightningEnabled: p.lightningEnabled,
      rareSunset,
      rareMilkyWay,
      creamyWeight,
    };
  }

  setMode(mode: 'present' | 'moment', weatherId?: WeatherId, rare: RarePhenomenonId = 'none', immediate = true): void {
    this.mode = mode;
    if (mode === 'present') {
      if (weatherId) {
        this.presentId = weatherId;
        this.presentRare = rare;
      }
      this.activeId = this.presentId;
      this.activeRare = this.presentRare;
    } else {
      this.activeId = weatherId ?? 'partly-cloudy';
      this.activeRare = rare;
    }
    if (immediate) {
      this.cur = this.buildTargetSnapshot(this.activeId, this.activeRare);
    }
  }

  setWeather(id: WeatherId, options?: WeatherSetOptions): WeatherSnapshot {
    if (!Object.hasOwn(WEATHER_PRESETS, id)) return this.snapshot();
    const rare = options?.rare ?? 'none';
    this.activeId = id;
    this.activeRare = id === 'sunny' || id === 'partly-cloudy' ? rare : 'none';
    if (this.mode === 'present') {
      this.presentId = this.activeId;
      this.presentRare = this.activeRare;
    }
    if (options?.immediate !== false) {
      this.cur = this.buildTargetSnapshot(this.activeId, this.activeRare);
    }
    return this.snapshot();
  }

  update(dt: number, elapsed: number): WeatherSnapshot {
    if (this.mode === 'present' && elapsed >= this.nextShiftAt) {
      this.presentId = stepMarkovWeather(this.presentId, this.rand);
      this.presentRare = rollRarePhenomenon(this.presentId, this.rand);
      this.activeId = this.presentId;
      this.activeRare = this.presentRare;
      this.nextShiftAt = elapsed + 900 + this.rand() * 900;
    }

    const target = this.buildTargetSnapshot(this.activeId, this.activeRare);
    const k = Math.min(1, Math.max(0, dt) * 1.45);
    this.cur.id = target.id;
    this.cur.label = target.label;
    this.cur.rare = target.rare;
    this.cur.lightningEnabled = target.lightningEnabled;
    this.cur.cloudCover = T.MathUtils.lerp(this.cur.cloudCover, target.cloudCover, k);
    this.cur.overcast = T.MathUtils.lerp(this.cur.overcast, target.overcast, k);
    this.cur.rainStrength = T.MathUtils.lerp(this.cur.rainStrength, target.rainStrength, k);
    this.cur.stormWeight = T.MathUtils.lerp(this.cur.stormWeight, target.stormWeight, k);
    this.cur.snowStrength = T.MathUtils.lerp(this.cur.snowStrength, target.snowStrength, k);
    this.cur.wetness = T.MathUtils.lerp(this.cur.wetness, target.wetness, k);
    this.cur.sunAttenuation = T.MathUtils.lerp(this.cur.sunAttenuation, target.sunAttenuation, k);
    this.cur.fogBoost = T.MathUtils.lerp(this.cur.fogBoost, target.fogBoost, k);
    this.cur.windScale = T.MathUtils.lerp(this.cur.windScale, target.windScale, k);
    this.cur.rareSunset = T.MathUtils.lerp(this.cur.rareSunset, target.rareSunset, k);
    this.cur.rareMilkyWay = T.MathUtils.lerp(this.cur.rareMilkyWay, target.rareMilkyWay, k);
    this.cur.creamyWeight = T.MathUtils.lerp(this.cur.creamyWeight, target.creamyWeight, k);
    return this.cur;
  }

  snapshot(): WeatherSnapshot {
    return { ...this.cur };
  }
}

export interface StormWeatherSystem {
  group: T.Group;
  update: (
    time: number,
    rainStrength: number,
    cameraPos: T.Vector3,
    nearestLamps: readonly T.Vector3[],
  ) => void;
  dispose: () => void;
}

function buildShelterGLSL(): string {
  // Exclude rain inside T1 (602 + corridor + 601 + west wing) and T2-T5 northern blocks
  const checks: string[] = [
    `inBox(p, vec3(${(-wall - 0.15).toFixed(2)}, ${(grade - 0.5).toFixed(2)}, ${(wingEast - 0.2).toFixed(2)}), vec3(${(parapet + 0.15).toFixed(2)}, 19.6, ${(wingWest + 0.2).toFixed(2)}))`,
  ];
  for (const b of northern) {
    checks.push(
      `inBox(p, vec3(${(b.x - 7.35).toFixed(2)}, ${(grade - 0.5).toFixed(2)}, ${(b.z - 45.2).toFixed(2)}), vec3(${(b.x + 7.35).toFixed(2)}, 19.6, ${(b.z + 45.2).toFixed(2)}))`,
    );
  }
  return `
    float inBox(vec3 p, vec3 lo, vec3 hi) {
      vec3 s = step(lo, p) * step(p, hi);
      return s.x * s.y * s.z;
    }
    float isSheltered(vec3 p) {
      float m = 0.0;
      ${checks.map((c) => `m = max(m, ${c});`).join('\n      ')}
      return m;
    }
  `;
}

const RAIN_VERT = /* glsl */ `
  attribute vec4 aSeed;
  varying vec2 vUv;
  varying vec3 vCol;
  uniform float uTime;
  uniform float uRain;
  uniform vec3 uCamPos;
  uniform vec3 uLamp0;
  uniform vec3 uLamp1;
  uniform vec3 uLamp2;
  uniform vec3 uLamp3;
  uniform float uLampStrength;

  ${buildShelterGLSL()}

  vec3 sodiumBackscatter(vec3 c, vec3 viewDir, vec3 lp) {
    vec3 f = c - lp;
    float d2 = dot(f, f);
    if (d2 > 420.0) return vec3(0.0);
    float downCone = smoothstep(-0.22, 0.38, -f.y * inversesqrt(d2 + 0.04));
    float back = max(0.0, dot(normalize(-f), viewDir));
    return vec3(1.0, 0.56, 0.2) * downCone * (1.2 + 3.4 * back * back) * 24.0 / (0.65 + d2);
  }

  void main() {
    vUv = uv * 2.0 - 1.0;
    float speed = mix(12.5, 18.5, aSeed.w);
    float gust = 3.2 + 0.95 * sin(uTime * 1.4 + aSeed.z * 11.0) + 0.65 * sin(uTime * 0.63);
    vec3 vel = vec3(gust, -speed, -2.1 + 0.55 * cos(uTime * 0.9 + aSeed.x * 9.0));

    float heightSpan = 15.5;
    float fall = uTime * speed + aSeed.y * heightSpan;
    vec3 c;
    c.y = ${grade.toFixed(2)} + heightSpan - mod(fall, heightSpan);
    vec2 box = vec2(30.0, 30.0);
    vec2 drift = vec2(vel.x * uTime * 0.42, vel.z * uTime * 0.42);
    c.xz = uCamPos.xz + mod(vec2(aSeed.x, aSeed.z) * box + drift - uCamPos.xz, box) - 0.5 * box;

    float sheltered = isSheltered(c);
    vec3 rel = c - uCamPos;
    float d = length(rel);
    vec3 viewDir = rel / max(d, 0.001);

    float streakTime = mix(0.024, 0.04, aSeed.w);
    vec3 streakVec = vel * streakTime;
    vec3 side = normalize(cross(streakVec, rel));
    float thickness = max(d * 0.00115, mix(0.002, 0.0044, aSeed.w));

    vec3 worldPos = c + streakVec * (vUv.y * 0.5) + side * (vUv.x * thickness);

    float distFade = smoothstep(0.9, 2.6, d) * (1.0 - smoothstep(13.0, 18.5, d));
    float groundFade = smoothstep(${grade.toFixed(2)}, ${(grade + 0.35).toFixed(2)}, c.y);
    float fade = (1.0 - sheltered) * distFade * groundFade * uRain;

    vec3 col = vec3(0.42, 0.58, 0.84) * (0.24 + 0.38 * aSeed.w);
    if (uLampStrength > 0.02) {
      vec3 lampGlow =
        sodiumBackscatter(c, viewDir, uLamp0) +
        sodiumBackscatter(c, viewDir, uLamp1) +
        sodiumBackscatter(c, viewDir, uLamp2) +
        sodiumBackscatter(c, viewDir, uLamp3);
      col += lampGlow * uLampStrength;
    }

    vCol = col * fade * (0.34 + 0.44 * aSeed.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const RAIN_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vCol;
  void main() {
    float core = exp(-5.4 * vUv.x * vUv.x) * (0.55 + 0.45 * cos(3.14159 * vUv.y)) * (1.0 - smoothstep(0.84, 1.0, abs(vUv.y)));
    vec3 c = vCol * core;
    if (max(c.r, max(c.g, c.b)) < 0.002) discard;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const SPLASH_VERT = /* glsl */ `
  attribute vec4 aSeed;
  varying vec2 vUv;
  varying vec3 vCol;
  uniform float uTime;
  uniform float uRain;
  uniform vec3 uCamPos;
  uniform vec3 uLamp0;
  uniform vec3 uLamp1;
  uniform float uLampStrength;

  ${buildShelterGLSL()}

  void main() {
    vUv = uv * 2.0 - 1.0;
    vec2 box = vec2(26.0, 26.0);
    vec3 c;
    c.xz = uCamPos.xz + mod(vec2(aSeed.x, aSeed.z) * box - uCamPos.xz, box) - 0.5 * box;
    c.y = ${(grade + 0.025).toFixed(3)};

    float phase = fract(uTime * mix(2.1, 3.6, aSeed.y) + aSeed.w * 7.3);
    float age = phase * 0.24;
    float rise = max(0.0, age * (1.55 - 6.2 * age));
    c.y += rise;

    float sheltered = isSheltered(c);
    vec3 rel = c - uCamPos;
    float d = length(rel);
    vec3 right = normalize(cross(rel, vec3(0.0, 1.0, 0.0)));
    float rad = mix(0.011, 0.024, phase) * (0.7 + 0.5 * aSeed.w);
    vec3 worldPos = c + right * vUv.x * rad + vec3(0.0, vUv.y * rad * 0.75, 0.0);

    float fade = (1.0 - sheltered) * uRain * (1.0 - smoothstep(0.0, 0.85, phase)) * smoothstep(0.7, 2.4, d) * (1.0 - smoothstep(8.5, 13.0, d));
    vec3 col = vec3(0.28, 0.44, 0.66) * 0.34;
    if (uLampStrength > 0.02) {
      vec3 f0 = c - uLamp0;
      vec3 f1 = c - uLamp1;
      col += vec3(1.0, 0.5, 0.16) * uLampStrength * (7.5 / (1.2 + dot(f0, f0)) + 7.5 / (1.2 + dot(f1, f1)));
    }
    vCol = col * fade * 0.56;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const SPLASH_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vCol;
  void main() {
    float r = length(vUv);
    float ring = smoothstep(1.0, 0.35, r) * (0.45 + 0.55 * smoothstep(0.15, 0.6, r));
    vec3 c = vCol * ring;
    if (max(c.r, max(c.g, c.b)) < 0.002) discard;
    gl_FragColor = vec4(c, 1.0);
  }
`;

function makeInstancedQuad(count: number, seedBase: number): T.InstancedBufferGeometry {
  const rng = seededRandom(seedBase);
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(12), 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng();
  geo.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = count;
  return geo;
}

/**
 * Fruit Blade-inspired GPU instanced storm rain + splashes (2 draw calls total).
 * Wraps smoothly around the player across the entire Qingyang campus while staying
 * strictly outside 602 and teaching block roofs.
 */
export function createStormWeather(scene: T.Scene): StormWeatherSystem {
  const group = new T.Group();
  group.name = 'storm-weather';
  group.visible = false;

  const uniforms = {
    uTime: { value: 0 },
    uRain: { value: 0 },
    uCamPos: { value: new T.Vector3() },
    uLamp0: { value: new T.Vector3(0, -100, 0) },
    uLamp1: { value: new T.Vector3(0, -100, 0) },
    uLamp2: { value: new T.Vector3(0, -100, 0) },
    uLamp3: { value: new T.Vector3(0, -100, 0) },
    uLampStrength: { value: 0 },
  };

  const rainGeo = makeInstancedQuad(18000, 20260901);
  const rainMat = new T.ShaderMaterial({
    vertexShader: RAIN_VERT,
    fragmentShader: RAIN_FRAG,
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const rainMesh = new T.Mesh(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.renderOrder = 18;

  const splashGeo = makeInstancedQuad(2200, 20260902);
  const splashMat = new T.ShaderMaterial({
    vertexShader: SPLASH_VERT,
    fragmentShader: SPLASH_FRAG,
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const splashMesh = new T.Mesh(splashGeo, splashMat);
  splashMesh.frustumCulled = false;
  splashMesh.renderOrder = 19;

  group.add(rainMesh, splashMesh);
  scene.add(group);

  return {
    group,
    update(time, rainStrength, cameraPos, nearestLamps) {
      const active = rainStrength > 0.02;
      group.visible = active;
      if (!active) return;

      // Scale active raindrop & splash instance counts smoothly so light drizzle feels gentle while storm pours!
      rainGeo.instanceCount = Math.max(2400, Math.round(18000 * Math.min(1, 0.22 + 0.78 * rainStrength)));
      splashGeo.instanceCount = Math.max(400, Math.round(2200 * Math.min(1, 0.25 + 0.75 * rainStrength)));

      uniforms.uTime.value = time;
      uniforms.uRain.value = rainStrength;
      uniforms.uCamPos.value.copy(cameraPos);
      uniforms.uLampStrength.value = nearestLamps.length > 0 ? rainStrength : 0;
      const targets = [uniforms.uLamp0, uniforms.uLamp1, uniforms.uLamp2, uniforms.uLamp3];
      for (let i = 0; i < 4; i++) {
        if (i < nearestLamps.length) targets[i].value.copy(nearestLamps[i]);
        else targets[i].value.set(0, -200, 0);
      }
    },
    dispose() {
      rainGeo.dispose();
      rainMat.dispose();
      splashGeo.dispose();
      splashMat.dispose();
      group.removeFromParent();
    },
  };
}

export interface SnowWeatherSystem {
  group: T.Group;
  update: (
    time: number,
    snowStrength: number,
    cameraPos: T.Vector3,
    nearestLamps: readonly T.Vector3[],
  ) => void;
  dispose: () => void;
}

function buildSnowShelterGLSL(): string {
  // Exclude falling snow inside enclosed T1–T5 floors/corridors while allowing open 4F west-wing terraces
  // (y >= 11.20 on W4 bay) and exterior rooftops (y >= 18.70) to receive full snowfall.
  const blockDefs = [
    { x: 0, z0: wingEast - 0.15, z1Low: wingWest + 0.15, z1High: wingWest - bay + 0.15 },
    ...northern.map((b) => ({
      x: b.x,
      z0: b.z - 45.15,
      z1Low: b.z + 45.15,
      z1High: b.z + 45.0 - bay + 0.15,
    })),
  ];
  const lowChecks = blockDefs.map(
    (b) =>
      `inSnowBox(p, vec3(${(b.x - wall - 0.15).toFixed(2)}, ${(grade - 0.5).toFixed(2)}, ${b.z0.toFixed(2)}), vec3(${(b.x + parapet + 0.15).toFixed(2)}, 11.22, ${b.z1Low.toFixed(2)}))`,
  );
  const highChecks = blockDefs.map(
    (b) =>
      `inSnowBox(p, vec3(${(b.x - wall - 0.15).toFixed(2)}, 11.22, ${b.z0.toFixed(2)}), vec3(${(b.x + parapet + 0.15).toFixed(2)}, 18.85, ${b.z1High.toFixed(2)}))`,
  );
  return `
    float inSnowBox(vec3 p, vec3 lo, vec3 hi) {
      vec3 s = step(lo, p) * step(p, hi);
      return s.x * s.y * s.z;
    }
    float isSnowSheltered(vec3 p) {
      float m = step(p.y, ${(grade - 0.42).toFixed(2)});
      ${lowChecks.map((c) => `m = max(m, ${c});`).join('\n      ')}
      ${highChecks.map((c) => `m = max(m, ${c});`).join('\n      ')}
      return m;
    }
  `;
}

const SNOW_VERT = /* glsl */ `
  attribute vec4 aSeed;
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vCol;
  uniform float uTime;
  uniform float uSnow;
  uniform vec3 uCamPos;
  uniform vec3 uLamp0;
  uniform vec3 uLamp1;
  uniform vec3 uLamp2;
  uniform vec3 uLamp3;
  uniform float uLampStrength;

  ${buildSnowShelterGLSL()}

  vec3 snowLampGlow(vec3 c, vec3 lp) {
    vec3 f = c - lp;
    float d2 = dot(f, f);
    if (d2 > 360.0) return vec3(0.0);
    return vec3(1.0, 0.72, 0.38) * 16.0 / (0.85 + d2);
  }

  void main() {
    vUv = uv * 2.0 - 1.0;
    float speed = mix(1.35, 2.85, aSeed.w);
    float windX = 0.85 + 0.48 * sin(uTime * 0.42 + aSeed.z * 8.0);
    float windZ = -0.35 + 0.36 * cos(uTime * 0.37 + aSeed.x * 9.0);
    float swayX = sin(uTime * mix(1.1, 2.2, aSeed.y) + aSeed.z * 23.0) * 0.46;
    float swayZ = cos(uTime * mix(0.9, 1.9, aSeed.z) + aSeed.x * 19.0) * 0.42;

    float heightSpan = 16.5;
    float fall = uTime * speed + aSeed.y * heightSpan;
    vec3 c;
    c.y = ${grade.toFixed(2)} + heightSpan - mod(fall, heightSpan);
    vec2 box = vec2(32.0, 32.0);
    vec2 drift = vec2(windX * uTime * 0.52 + swayX, windZ * uTime * 0.52 + swayZ);
    c.xz = uCamPos.xz + mod(vec2(aSeed.x, aSeed.z) * box + drift - uCamPos.xz, box) - 0.5 * box;

    float sheltered = isSnowSheltered(c);
    vec3 rel = c - uCamPos;
    float d = length(rel);
    vec3 fwd = rel / max(d, 0.001);
    vec3 upHint = abs(fwd.y) > 0.96 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
    vec3 right = normalize(cross(upHint, fwd));
    vec3 up = cross(fwd, right);

    float rad = mix(0.008, 0.020, aSeed.w) * (1.0 + 0.015 * d);
    vec3 worldPos = c + right * (vUv.x * rad) + up * (vUv.y * rad);

    float distFade = smoothstep(0.65, 2.0, d) * (1.0 - smoothstep(14.5, 20.5, d));
    float groundFade = smoothstep(${grade.toFixed(2)}, ${(grade + 0.32).toFixed(2)}, c.y);
    vAlpha = (1.0 - sheltered) * distFade * groundFade * uSnow * mix(0.32, 0.58, aSeed.w);

    vec3 col = vec3(0.95, 0.97, 1.0);
    if (uLampStrength > 0.02) {
      vec3 gCol =
        snowLampGlow(c, uLamp0) +
        snowLampGlow(c, uLamp1) +
        snowLampGlow(c, uLamp2) +
        snowLampGlow(c, uLamp3);
      col += gCol * uLampStrength * 0.45;
    }
    vCol = col;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const SNOW_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying float vAlpha;
  varying vec3 vCol;
  void main() {
    float r2 = dot(vUv, vUv);
    if (r2 > 1.0) discard;
    float flake = exp(-4.6 * r2) * smoothstep(1.0, 0.08, sqrt(r2));
    float a = vAlpha * flake;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vCol, a);
  }
`;

/**
 * Dense GPU instanced snowfall particles matching #121 thick winter campus weather (1 draw call).
 */
export function createSnowWeather(scene: T.Scene): SnowWeatherSystem {
  const group = new T.Group();
  group.name = 'snow-weather';
  group.visible = false;

  const uniforms = {
    uTime: { value: 0 },
    uSnow: { value: 0 },
    uCamPos: { value: new T.Vector3() },
    uLamp0: { value: new T.Vector3(0, -100, 0) },
    uLamp1: { value: new T.Vector3(0, -100, 0) },
    uLamp2: { value: new T.Vector3(0, -100, 0) },
    uLamp3: { value: new T.Vector3(0, -100, 0) },
    uLampStrength: { value: 0 },
  };

  const snowGeo = makeInstancedQuad(16000, 20261215);
  const snowMat = new T.ShaderMaterial({
    vertexShader: SNOW_VERT,
    fragmentShader: SNOW_FRAG,
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.NormalBlending,
  });
  const snowMesh = new T.Mesh(snowGeo, snowMat);
  snowMesh.frustumCulled = false;
  snowMesh.renderOrder = 20;

  group.add(snowMesh);
  scene.add(group);

  return {
    group,
    update(time, snowStrength, cameraPos, nearestLamps) {
      const active = snowStrength > 0.02;
      group.visible = active;
      if (!active) return;

      snowGeo.instanceCount = Math.max(2500, Math.round(16000 * Math.min(1, snowStrength)));
      uniforms.uTime.value = time;
      uniforms.uSnow.value = snowStrength;
      uniforms.uCamPos.value.copy(cameraPos);
      uniforms.uLampStrength.value = nearestLamps.length > 0 ? snowStrength : 0;
      const targets = [uniforms.uLamp0, uniforms.uLamp1, uniforms.uLamp2, uniforms.uLamp3];
      for (let i = 0; i < 4; i++) {
        if (i < nearestLamps.length) targets[i].value.copy(nearestLamps[i]);
        else targets[i].value.set(0, -200, 0);
      }
    },
    dispose() {
      snowGeo.dispose();
      snowMat.dispose();
      group.removeFromParent();
    },
  };
}
