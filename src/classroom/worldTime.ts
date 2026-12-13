import * as T from 'three';
import { DAYTIME_PRESET, DUSK_PRESET } from './constants';

/**
 * 60x accelerated 24-hour world clock (1 real second = 1 virtual minute).
 * Drives sun/moon trajectory, sky gradient, twilight/night stars, fog,
 * shadows, indoor/campus night illumination, and ambient soundscape.
 */
export const WORLD_TIME_SCALE = 60; // 60 virtual seconds per 1 real second
export const MINUTES_PER_DAY = 1440;

export type TimePhase = '深夜' | '拂晓' | '清晨' | '上午' | '正午' | '午后' | '黄昏' | '夜晚';

export interface WorldTimeSnapshot {
  minutes: number;
  formatted: string;
  phase: TimePhase;
}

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
}

export const TIME_PRESET_MINUTES = [
  { label: '清晨', minutes: 6 * 60 + 30 },
  { label: '烈日', minutes: 14 * 60 + 0 },
  { label: '黄昏', minutes: 17 * 60 + 45 },
  { label: '夜晚', minutes: 21 * 60 + 15 },
] as const;

export function normalizeMinutes(minutes: number): number {
  const m = minutes % MINUTES_PER_DAY;
  return m < 0 ? m + MINUTES_PER_DAY : m;
}

export function formatWorldTime(minutes: number): string {
  const total = Math.floor(normalizeMinutes(minutes));
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function getTimePhase(minutes: number): TimePhase {
  const h = normalizeMinutes(minutes) / 60;
  if (h < 5.0) return '深夜';
  if (h < 6.3) return '拂晓';
  if (h < 8.5) return '清晨';
  if (h < 11.5) return '上午';
  if (h < 14.0) return '正午';
  if (h < 17.4) return '午后';
  if (h < 19.3) return '黄昏';
  return '夜晚';
}

export function initialMinutesForMoment(id: string, behavior: string): number {
  if (id === 'after-pe') return 14 * 60;
  if (id === 'next-question') return 17 * 60 + 45;
  if (id === 'lights-out') return 21 * 60 + 15;
  if (behavior === 'outage' || behavior === 'night') return 21 * 60 + 15;
  if (behavior === 'wake' || behavior === 'evening') return 17 * 60 + 45;
  return 14 * 60;
}

export function nextPresetMinutes(currentMinutes: number): number {
  const m = normalizeMinutes(currentMinutes);
  for (const preset of TIME_PRESET_MINUTES) {
    if (preset.minutes > m + 12) return preset.minutes;
  }
  return TIME_PRESET_MINUTES[0].minutes;
}

export class WorldClock {
  private mins: number;
  private paused = false;

  constructor(initialMinutes = 16 * 60 + 25) {
    this.mins = normalizeMinutes(initialMinutes);
  }

  advance(realDtSeconds: number): number {
    if (!this.paused && Number.isFinite(realDtSeconds) && realDtSeconds > 0) {
      // Clamp dt to avoid sudden jumps after background tab suspension.
      const clamped = Math.min(realDtSeconds, 0.25);
      // 60x speed => 1 real second = 1 virtual minute.
      this.mins = normalizeMinutes(this.mins + clamped * (WORLD_TIME_SCALE / 60));
    }
    return this.mins;
  }

  get minutes(): number {
    return this.mins;
  }

  setMinutes(minutes: number): void {
    if (Number.isFinite(minutes)) {
      this.mins = normalizeMinutes(minutes);
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  snapshot(): WorldTimeSnapshot {
    return {
      minutes: this.mins,
      formatted: formatWorldTime(this.mins),
      phase: getTimePhase(this.mins),
    };
  }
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
}

const DAY_DIR: [number, number, number] = [DAYTIME_PRESET.sunDir.x, DAYTIME_PRESET.sunDir.y, DAYTIME_PRESET.sunDir.z];
const DUSK_DIR: [number, number, number] = [DUSK_PRESET.sunDir.x, DUSK_PRESET.sunDir.y, DUSK_PRESET.sunDir.z];

// Smooth 24-hour art-directed keyframes anchored to 602's calibrated afternoon (16:25) and dusk (18:15).
const KEYFRAMES: readonly Keyframe[] = [
  {
    hour: 0.0,
    sunDir: [0.42, 0.68, -0.58],
    sunColor: 0x7ca6e8,
    sunIntensity: 0.36,
    fillColor: 0x2a4572,
    fillGround: 0x111a2b,
    fillIntensity: 0.55,
    skyTop: 0x050b18,
    skyHorizon: 0x112039,
    fogColor: 0x0c172b,
    fogDensity: 0.0048,
    duskWeight: 0,
    nightWeight: 1,
    sunVisible: 0,
    exposure: 0.94,
    shaftStrength: 0,
    campusLights: 1,
  },
  {
    hour: 4.8,
    sunDir: [0.22, 0.55, -0.8],
    sunColor: 0x7ba5e2,
    sunIntensity: 0.34,
    fillColor: 0x2c4775,
    fillGround: 0x131e30,
    fillIntensity: 0.54,
    skyTop: 0x081226,
    skyHorizon: 0x1a2c4a,
    fogColor: 0x111f38,
    fogDensity: 0.0049,
    duskWeight: 0.1,
    nightWeight: 0.96,
    sunVisible: 0,
    exposure: 0.95,
    shaftStrength: 0,
    campusLights: 1,
  },
  {
    hour: 5.8,
    sunDir: [-0.36, 0.14, -0.92],
    sunColor: 0xff8d58,
    sunIntensity: 3.1,
    fillColor: 0xc29e96,
    fillGround: 0x454957,
    fillIntensity: 0.44,
    skyTop: 0x1d3560,
    skyHorizon: 0xe6845d,
    fogColor: 0x9b7970,
    fogDensity: 0.0052,
    duskWeight: 0.85,
    nightWeight: 0.28,
    sunVisible: 0.75,
    exposure: 1.04,
    shaftStrength: 1.4,
    campusLights: 0.55,
  },
  {
    hour: 7.2,
    sunDir: [-0.45, 0.42, -0.78],
    sunColor: 0xffe4be,
    sunIntensity: 6.2,
    fillColor: 0xf4f8ff,
    fillGround: 0x99a3ad,
    fillIntensity: 0.46,
    skyTop: 0x3b76c2,
    skyHorizon: 0xd9e8f5,
    fogColor: 0xc9dbe8,
    fogDensity: 0.0044,
    duskWeight: 0.15,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.1,
    shaftStrength: 1.15,
    campusLights: 0,
  },
  {
    hour: 10.25,
    sunDir: [-0.48, 0.78, -0.4],
    sunColor: 0xfff5e3,
    sunIntensity: 7.6,
    fillColor: 0xf9fcff,
    fillGround: 0xb1b8c2,
    fillIntensity: 0.48,
    skyTop: 0x3674c4,
    skyHorizon: 0xdcebf7,
    fogColor: 0xd2e3f0,
    fogDensity: 0.0038,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.12,
    shaftStrength: 1.1,
    campusLights: 0,
  },
  {
    hour: 12.6,
    sunDir: [-0.62, 0.72, 0.16],
    sunColor: 0xfff7e8,
    sunIntensity: 8.6,
    fillColor: 0xffffff,
    fillGround: 0xbac0c8,
    fillIntensity: 0.52,
    skyTop: 0x2a69c4,
    skyHorizon: 0xe3f0fa,
    fogColor: 0xd8e8f4,
    fogDensity: 0.0036,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.15,
    shaftStrength: 1.45,
    campusLights: 0,
  },
  {
    hour: 14.0,
    sunDir: DAY_DIR,
    sunColor: 0xfff2d6,
    sunIntensity: 8.5,
    fillColor: 0xfffcf5,
    fillGround: 0xb8bcc6,
    fillIntensity: 0.48,
    skyTop: 0x265eb6,
    skyHorizon: 0xebf4fc,
    fogColor: 0xdbe7f2,
    fogDensity: 0.0039,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.16,
    shaftStrength: 1.95,
    campusLights: 0,
  },
  {
    hour: 16.0,
    sunDir: DAY_DIR,
    sunColor: DAYTIME_PRESET.sunColor.getHex(),
    sunIntensity: DAYTIME_PRESET.sunIntensity,
    fillColor: 0xfffbf3,
    fillGround: 0xb3b6c2,
    fillIntensity: 0.45,
    skyTop: DAYTIME_PRESET.skyTop.getHex(),
    skyHorizon: DAYTIME_PRESET.skyHorizon.getHex(),
    fogColor: DAYTIME_PRESET.fogColor.getHex(),
    fogDensity: DAYTIME_PRESET.fogDensity,
    duskWeight: 0.12,
    nightWeight: 0,
    sunVisible: 1,
    exposure: DAYTIME_PRESET.exposure,
    shaftStrength: DAYTIME_PRESET.shaftStrength,
    campusLights: 0,
  },
  {
    hour: 17.75,
    sunDir: DUSK_DIR,
    sunColor: DUSK_PRESET.sunColor.getHex(),
    sunIntensity: DUSK_PRESET.sunIntensity,
    fillColor: 0xffd7b0,
    fillGround: 0x766059,
    fillIntensity: 0.36,
    skyTop: DUSK_PRESET.skyTop.getHex(),
    skyHorizon: DUSK_PRESET.skyHorizon.getHex(),
    fogColor: DUSK_PRESET.fogColor.getHex(),
    fogDensity: DUSK_PRESET.fogDensity,
    duskWeight: 1,
    nightWeight: 0.04,
    sunVisible: 0.96,
    exposure: DUSK_PRESET.exposure,
    shaftStrength: DUSK_PRESET.shaftStrength,
    campusLights: 0.62,
  },
  {
    hour: 19.35,
    sunDir: [-0.82, 0.14, 0.55],
    sunColor: 0x9b70a8,
    sunIntensity: 0.95,
    fillColor: 0x455a8a,
    fillGround: 0x202739,
    fillIntensity: 0.48,
    skyTop: 0x0b1730,
    skyHorizon: 0x3b3556,
    fogColor: 0x1b233d,
    fogDensity: 0.0052,
    duskWeight: 0.55,
    nightWeight: 0.78,
    sunVisible: 0.08,
    exposure: 0.96,
    shaftStrength: 0.12,
    campusLights: 0.95,
  },
  {
    hour: 20.5,
    sunDir: [0.42, 0.68, -0.58],
    sunColor: 0x7ca6e8,
    sunIntensity: 0.38,
    fillColor: 0x2b4675,
    fillGround: 0x121c2e,
    fillIntensity: 0.56,
    skyTop: 0x060d1d,
    skyHorizon: 0x132440,
    fogColor: 0x0e1a30,
    fogDensity: 0.0049,
    duskWeight: 0,
    nightWeight: 1,
    sunVisible: 0,
    exposure: 0.94,
    shaftStrength: 0,
    campusLights: 1,
  },
  {
    hour: 24.0,
    sunDir: [0.42, 0.68, -0.58],
    sunColor: 0x7ca6e8,
    sunIntensity: 0.36,
    fillColor: 0x2a4572,
    fillGround: 0x111a2b,
    fillIntensity: 0.55,
    skyTop: 0x050b18,
    skyHorizon: 0x112039,
    fogColor: 0x0c172b,
    fogDensity: 0.0048,
    duskWeight: 0,
    nightWeight: 1,
    sunVisible: 0,
    exposure: 0.94,
    shaftStrength: 0,
    campusLights: 1,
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

  if (out.nightWeight > 0.65) out.probeChoice = 'night';
  else if (out.duskWeight > 0.45) out.probeChoice = 'dusk';
  else out.probeChoice = 'daylight';

  return out;
}
