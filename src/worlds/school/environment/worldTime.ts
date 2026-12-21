import * as T from 'three';
import { DAYTIME_PRESET, DUSK_PRESET } from '../../../classroom/constants';
import { getRealLocalEpochMs, makeCalendarEpochMs, normalizeMinutes } from '../../../engine/simulation/worldClock.ts';

export {
  WORLD_TIME_SCALE,
  MINUTES_PER_DAY,
  WorldClock,
  evaluateFastForwardClock,
  formatWorldDate,
  formatWorldTime,
  getRealLocalEpochMs,
  getTimePhase,
  makeCalendarEpochMs,
  normalizeMinutes,
  todayEpochMs,
  type FastForwardClockSample,
  type TimePhase,
  type WorldTimeSnapshot,
} from '../../../engine/simulation/worldClock.ts';

export interface WorldLightingState {
  minutes: number;
  sunDir: T.Vector3;
  sunColor: T.Color;
  sunIntensity: number;
  fillColor: T.Color;
  fillGround: T.Color;
  fillIntensity: number;
  skyTop: T.Color;
  skyHorizon: T.Color;
  fogColor: T.Color;
  fogDensity: number;
  duskWeight: number;
  nightWeight: number;
  sunVisible: number;
  exposure: number;
  shaftStrength: number;
  probeChoice: 'daylight' | 'dusk' | 'night';
  campusLights: number;
  stormWeight: number;
  indoorLight: number;
}

export const TIME_PRESET_MINUTES = [
  { label: '清晨', minutes: 6 * 60 + 30 },
  { label: '烈日', minutes: 14 * 60 + 0 },
  { label: '黄昏', minutes: 17 * 60 + 45 },
  { label: '夜晚', minutes: 21 * 60 + 15 },
] as const;

const LEGACY_PRESENT_CLOCK_ANCHOR_KEY = 'weg.school.presentClock.v1';
let legacyAnchorCleared = false;

/**
 * Present World strictly tracks real-world wall-clock time at 1:1 speed.
 * Clears any legacy 60x present-clock localStorage anchor once.
 */
export function getLivePresentEpochMs(): number {
  if (!legacyAnchorCleared) {
    legacyAnchorCleared = true;
    try {
      localStorage.removeItem(LEGACY_PRESENT_CLOCK_ANCHOR_KEY);
    } catch {
      /* ignore storage restrictions */
    }
  }
  return getRealLocalEpochMs();
}

export function initialMinutesForMoment(id: string, behavior: string): number {
  if (id === 'evening-wake' || id === 'next-question') return 17 * 60 + 45;
  if (id === 'noon-field') return 13 * 60 + 40;
  if (id === 'after-pe') return 14 * 60;
  if (id === 'lights-out') return 21 * 60 + 15;
  if (id === 'national-day') return 17 * 60 + 42;
  if (id === 'gaokao-eve') return 17 * 60 + 20;
  if (behavior === 'outage' || behavior === 'night') return 21 * 60 + 15;
  if (behavior === 'wake' || behavior === 'evening') return 17 * 60 + 45;
  return 14 * 60;
}

export function initialDateTimeForMoment(
  id: string,
  behavior: string,
  dateHint?: string,
): { year: number; month: number; day: number; minutes: number; epochMs: number } {
  const minutes = initialMinutesForMoment(id, behavior);
  let year = 2022;
  let month = 6;
  let day = 5;
  const parsedHint = dateHint ? /^(\d{4})[./-](\d{1,2})[./-](\d{1,2})$/.exec(dateHint.trim()) : null;
  if (parsedHint) {
    year = Number(parsedHint[1]);
    month = Number(parsedHint[2]);
    day = Number(parsedHint[3]);
  } else if (id === 'evening-wake' || id === 'next-question') {
    year = 2022;
    month = 6;
    day = 4;
  } else if (id === 'lights-out') {
    year = 2022;
    month = 5;
    day = 28;
  } else if (id === 'national-day') {
    year = 2022;
    month = 10;
    day = 1;
  } else if (id === 'gaokao-eve') {
    year = 2022;
    month = 6;
    day = 6;
  }
  return {
    year,
    month,
    day,
    minutes,
    epochMs: makeCalendarEpochMs(year, month, day, minutes),
  };
}

export function nextPresetMinutes(currentMinutes: number): number {
  const m = normalizeMinutes(currentMinutes);
  for (const preset of TIME_PRESET_MINUTES) {
    if (preset.minutes > m + 12) return preset.minutes;
  }
  return TIME_PRESET_MINUTES[0].minutes;
}

interface Keyframe {
  hour: number;
  sunDir: [number, number, number];
  sunColor: number;
  sunIntensity: number;
  fillColor: number;
  fillGround: number;
  fillIntensity: number;
  skyTop: number;
  skyHorizon: number;
  fogColor: number;
  fogDensity: number;
  duskWeight: number;
  nightWeight: number;
  sunVisible: number;
  exposure: number;
  shaftStrength: number;
  campusLights: number;
  stormWeight: number;
  indoorLight: number;
}

const DAY_DIR: [number, number, number] = [DAYTIME_PRESET.sunDir.x, DAYTIME_PRESET.sunDir.y, DAYTIME_PRESET.sunDir.z];
const DUSK_DIR: [number, number, number] = [DUSK_PRESET.sunDir.x, DUSK_PRESET.sunDir.y, DUSK_PRESET.sunDir.z];

// Smooth 24-hour clear-sky solar & diurnal lighting keyframes (completely decoupled from weather!).
// WeatherEngine independently controls clouds, overcast, rain, storm, wetness, and rare sky phenomena.
const KEYFRAMES: readonly Keyframe[] = [
  {
    hour: 0.0,
    sunDir: [-0.35, 0.78, 0.51],
    sunColor: 0x82a8dc,
    sunIntensity: 0.34,
    fillColor: 0x223d6b,
    fillGround: 0x0b1220,
    fillIntensity: 0.19,
    skyTop: 0x030816,
    skyHorizon: 0x0d1c34,
    fogColor: 0x091426,
    fogDensity: 0.0026,
    duskWeight: 0,
    nightWeight: 1,
    sunVisible: 0,
    exposure: 1.14,
    shaftStrength: 0,
    campusLights: 1,
    stormWeight: 0,
    indoorLight: 0.0,
  },
  {
    hour: 4.5,
    sunDir: [-0.28, 0.70, 0.65],
    sunColor: 0x769ad0,
    sunIntensity: 0.30,
    fillColor: 0x243f6a,
    fillGround: 0x0d1526,
    fillIntensity: 0.20,
    skyTop: 0x061026,
    skyHorizon: 0x1a2d4c,
    fogColor: 0x111f38,
    fogDensity: 0.0032,
    duskWeight: 0.12,
    nightWeight: 0.92,
    sunVisible: 0,
    exposure: 1.12,
    shaftStrength: 0,
    campusLights: 1,
    stormWeight: 0,
    indoorLight: 0.0,
  },
  {
    hour: 5.7,
    sunDir: [-0.34, 0.08, -0.93],
    sunColor: 0xffa670,
    sunIntensity: 3.2,
    fillColor: 0xa69ab0,
    fillGround: 0x3b404e,
    fillIntensity: 0.26,
    skyTop: 0x1c3d7a,
    skyHorizon: 0xe6a882,
    fogColor: 0xb0988e,
    fogDensity: 0.0034,
    duskWeight: 0.72,
    nightWeight: 0.25,
    sunVisible: 0.68,
    exposure: 1.07,
    shaftStrength: 1.35,
    campusLights: 0.45,
    stormWeight: 0,
    indoorLight: 0.22,
  },
  {
    hour: 6.35,
    sunDir: [-0.45, 0.19, -0.87],
    sunColor: 0xffcf94,
    sunIntensity: 7.4,
    fillColor: 0xdce6f2,
    fillGround: 0x6b7480,
    fillIntensity: 0.29,
    skyTop: 0x1a54ad,
    skyHorizon: 0xefd0a8,
    fogColor: 0xcfd2d4,
    fogDensity: 0.0026,
    duskWeight: 0.42,
    nightWeight: 0.02,
    sunVisible: 0.96,
    exposure: 1.09,
    shaftStrength: 1.85,
    campusLights: 0.10,
    stormWeight: 0,
    indoorLight: 0.16,
  },
  {
    hour: 7.6,
    sunDir: [-0.54, 0.46, -0.70],
    sunColor: 0xfff3de,
    sunIntensity: 9.4,
    fillColor: 0xe0eefc,
    fillGround: 0x7b8692,
    fillIntensity: 0.29,
    skyTop: 0x1458c2,
    skyHorizon: 0xa6d2f5,
    fogColor: 0xb6d6ee,
    fogDensity: 0.0021,
    duskWeight: 0.04,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.11,
    shaftStrength: 1.4,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.10,
  },
  {
    hour: 10.25,
    sunDir: [-0.58, 0.72, -0.32],
    sunColor: 0xfffaf0,
    sunIntensity: 10.8,
    fillColor: 0xe6f2ff,
    fillGround: 0x7e8894,
    fillIntensity: 0.29,
    skyTop: 0x1154c0,
    skyHorizon: 0xa4d1f5,
    fogColor: 0xb4d5ee,
    fogDensity: 0.0018,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.12,
    shaftStrength: 1.45,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.06,
  },
  {
    hour: 12.6,
    sunDir: [-0.72, 0.64, 0.18],
    sunColor: 0xfffcf5,
    sunIntensity: 12.6,
    fillColor: 0xe8f3ff,
    fillGround: 0x7a8490,
    fillIntensity: 0.30,
    skyTop: 0x0b4cc4,
    skyHorizon: 0x9cd1f8,
    fogColor: 0xb0d4f0,
    fogDensity: 0.0011,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.11,
    shaftStrength: 1.65,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.05,
  },
  {
    hour: 14.0,
    sunDir: [-0.86, 0.48, 0.27],
    sunColor: 0xfff9ee,
    sunIntensity: 13.4,
    fillColor: 0xe8f3ff,
    fillGround: 0x78828e,
    fillIntensity: 0.30,
    skyTop: 0x0b4ec6,
    skyHorizon: 0xa0d3f8,
    fogColor: 0xb2d5f0,
    fogDensity: 0.0011,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.11,
    shaftStrength: 1.95,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.05,
  },
  {
    hour: 16.0,
    sunDir: DAY_DIR,
    sunColor: 0xfff2dc,
    sunIntensity: 11.4,
    fillColor: 0xe4eef9,
    fillGround: 0x737c88,
    fillIntensity: 0.28,
    skyTop: 0x1552b8,
    skyHorizon: 0xb2d5f0,
    fogColor: 0xbcd4ea,
    fogDensity: 0.0015,
    duskWeight: 0.14,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.10,
    shaftStrength: 1.95,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.12,
  },
  {
    hour: 17.75,
    sunDir: DUSK_DIR,
    sunColor: 0xffa456,
    sunIntensity: 11.0,
    fillColor: 0xd0c2bc,
    fillGround: 0x544e56,
    fillIntensity: 0.25,
    skyTop: 0x163876,
    skyHorizon: 0xe69a5c,
    fogColor: 0xc29e86,
    fogDensity: 0.0020,
    duskWeight: 0.96,
    nightWeight: 0.03,
    sunVisible: 0.96,
    exposure: 1.07,
    shaftStrength: 3.1,
    campusLights: 0.52,
    stormWeight: 0,
    indoorLight: 0.24,
  },
  {
    hour: 18.58,
    sunDir: [-0.84, 0.03, 0.54],
    sunColor: 0xd49682,
    sunIntensity: 1.9,
    fillColor: 0x486096,
    fillGround: 0x20273c,
    fillIntensity: 0.24,
    skyTop: 0x0b1f54,
    skyHorizon: 0x627092,
    fogColor: 0x3b486b,
    fogDensity: 0.0032,
    duskWeight: 0.54,
    nightWeight: 0.44,
    sunVisible: 0.10,
    exposure: 1.09,
    shaftStrength: 0.20,
    campusLights: 0.86,
    stormWeight: 0,
    indoorLight: 0.22,
  },
  {
    hour: 19.55,
    sunDir: [-0.62, 0.36, 0.70],
    sunColor: 0x7689b8,
    sunIntensity: 0.50,
    fillColor: 0x283f6c,
    fillGround: 0x101829,
    fillIntensity: 0.20,
    skyTop: 0x061026,
    skyHorizon: 0x1a2844,
    fogColor: 0x121e34,
    fogDensity: 0.0030,
    duskWeight: 0.16,
    nightWeight: 0.88,
    sunVisible: 0,
    exposure: 1.11,
    shaftStrength: 0,
    campusLights: 0.98,
    stormWeight: 0,
    indoorLight: 0.18,
  },
  {
    hour: 21.25,
    sunDir: [-0.35, 0.80, 0.48],
    sunColor: 0x82a8dc,
    sunIntensity: 0.35,
    fillColor: 0x223d6b,
    fillGround: 0x0b1220,
    fillIntensity: 0.19,
    skyTop: 0x030816,
    skyHorizon: 0x0d1c34,
    fogColor: 0x091426,
    fogDensity: 0.0026,
    duskWeight: 0,
    nightWeight: 1,
    sunVisible: 0,
    exposure: 1.14,
    shaftStrength: 0,
    campusLights: 1,
    stormWeight: 0,
    indoorLight: 0.18,
  },
  {
    hour: 24.0,
    sunDir: [-0.35, 0.78, 0.51],
    sunColor: 0x82a8dc,
    sunIntensity: 0.34,
    fillColor: 0x223d6b,
    fillGround: 0x0b1220,
    fillIntensity: 0.19,
    skyTop: 0x030816,
    skyHorizon: 0x0d1c34,
    fogColor: 0x091426,
    fogDensity: 0.0026,
    duskWeight: 0,
    nightWeight: 1,
    sunVisible: 0,
    exposure: 1.14,
    shaftStrength: 0,
    campusLights: 1,
    stormWeight: 0,
    indoorLight: 0.0,
  },
];

const cA = new T.Color();
const cB = new T.Color();
const vA = new T.Vector3();
const vB = new T.Vector3();

function lerpHex(out: T.Color, a: number, b: number, t: number): T.Color {
  cA.setHex(a);
  cB.setHex(b);
  return out.copy(cA).lerp(cB, t);
}

export function createWorldLightingState(): WorldLightingState {
  return {
    minutes: 16 * 60 + 25,
    sunDir: DAYTIME_PRESET.sunDir.clone(),
    sunColor: DAYTIME_PRESET.sunColor.clone(),
    sunIntensity: DAYTIME_PRESET.sunIntensity,
    fillColor: new T.Color(0xfffbf3),
    fillGround: new T.Color(0xb3b6c2),
    fillIntensity: 0.45,
    skyTop: DAYTIME_PRESET.skyTop.clone(),
    skyHorizon: DAYTIME_PRESET.skyHorizon.clone(),
    fogColor: DAYTIME_PRESET.fogColor.clone(),
    fogDensity: DAYTIME_PRESET.fogDensity,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: DAYTIME_PRESET.exposure,
    shaftStrength: DAYTIME_PRESET.shaftStrength,
    probeChoice: 'daylight',
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.08,
  };
}

export function evaluateWorldLighting(minutes: number, out: WorldLightingState): WorldLightingState {
  const norm = normalizeMinutes(minutes);
  const hour = norm / 60;
  let i = 0;
  while (i < KEYFRAMES.length - 2 && KEYFRAMES[i + 1].hour < hour) i++;
  const a = KEYFRAMES[i];
  const b = KEYFRAMES[i + 1];
  const span = Math.max(0.0001, b.hour - a.hour);
  const rawT = T.MathUtils.clamp((hour - a.hour) / span, 0, 1);
  // Smoothstep eases transitions gently across dawn/dusk boundaries
  const t = rawT * rawT * (3 - 2 * rawT);

  out.minutes = norm;
  vA.set(a.sunDir[0], a.sunDir[1], a.sunDir[2]).normalize();
  vB.set(b.sunDir[0], b.sunDir[1], b.sunDir[2]).normalize();
  out.sunDir.copy(vA).lerp(vB, t).normalize();

  lerpHex(out.sunColor, a.sunColor, b.sunColor, t);
  out.sunIntensity = T.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
  lerpHex(out.fillColor, a.fillColor, b.fillColor, t);
  lerpHex(out.fillGround, a.fillGround, b.fillGround, t);
  out.fillIntensity = T.MathUtils.lerp(a.fillIntensity, b.fillIntensity, t);
  lerpHex(out.skyTop, a.skyTop, b.skyTop, t);
  lerpHex(out.skyHorizon, a.skyHorizon, b.skyHorizon, t);
  lerpHex(out.fogColor, a.fogColor, b.fogColor, t);
  out.fogDensity = T.MathUtils.lerp(a.fogDensity, b.fogDensity, t);
  out.duskWeight = T.MathUtils.lerp(a.duskWeight, b.duskWeight, t);
  out.nightWeight = T.MathUtils.lerp(a.nightWeight, b.nightWeight, t);
  out.sunVisible = T.MathUtils.lerp(a.sunVisible, b.sunVisible, t);
  out.exposure = T.MathUtils.lerp(a.exposure, b.exposure, t);
  out.shaftStrength = T.MathUtils.lerp(a.shaftStrength, b.shaftStrength, t);
  out.campusLights = T.MathUtils.lerp(a.campusLights, b.campusLights, t);
  out.stormWeight = T.MathUtils.lerp(a.stormWeight, b.stormWeight, t);
  out.indoorLight = T.MathUtils.lerp(a.indoorLight, b.indoorLight, t);

  if (out.nightWeight > 0.65) out.probeChoice = 'night';
  else if (out.duskWeight > 0.45) out.probeChoice = 'dusk';
  else out.probeChoice = 'daylight';

  return out;
}
