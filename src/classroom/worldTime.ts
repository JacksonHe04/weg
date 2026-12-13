import * as T from 'three';
import { DAYTIME_PRESET, DUSK_PRESET } from './constants';

/**
 * 60x accelerated 24-hour world clock (1 real second = 1 virtual minute).
 * Drives sun/moon trajectory, sky gradient, twilight/night stars, fog,
 * shadows, indoor/campus night illumination, and ambient soundscape.
 */
export const WORLD_TIME_SCALE = 60; // 60 virtual seconds per 1 real second
export const MINUTES_PER_DAY = 1440;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = MINUTES_PER_DAY * MS_PER_MINUTE;

export type TimePhase = '深夜' | '拂晓' | '清晨' | '上午' | '正午' | '午后' | '黄昏' | '夜晚';

export interface WorldTimeSnapshot {
  minutes: number;
  formatted: string;
  date: string;
  shortDate: string;
  dateTime: string;
  epochMs: number;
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
  stormWeight: number;
  indoorLight: number;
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

export function makeCalendarEpochMs(year: number, month: number, day: number, minutesOfDay = 0): number {
  return Date.UTC(year, month - 1, day, 0, 0, 0, 0) + normalizeMinutes(minutesOfDay) * MS_PER_MINUTE;
}

export function todayEpochMs(minutesOfDay = 14 * 60): number {
  const now = new Date();
  return makeCalendarEpochMs(now.getFullYear(), now.getMonth() + 1, now.getDate(), minutesOfDay);
}

const PRESENT_CLOCK_ANCHOR_KEY = 'weg.school.presentClock.v1';

interface PresentClockAnchor {
  anchorRealMs: number;
  anchorWorldMs: number;
}

function loadPresentClockAnchor(): PresentClockAnchor | null {
  try {
    const raw = localStorage.getItem(PRESENT_CLOCK_ANCHOR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PresentClockAnchor>;
    if (
      parsed &&
      typeof parsed.anchorRealMs === 'number' &&
      Number.isFinite(parsed.anchorRealMs) &&
      typeof parsed.anchorWorldMs === 'number' &&
      Number.isFinite(parsed.anchorWorldMs)
    ) {
      return { anchorRealMs: parsed.anchorRealMs, anchorWorldMs: parsed.anchorWorldMs };
    }
  } catch {
    /* ignore storage restrictions */
  }
  return null;
}

export function reanchorPresentClock(worldEpochMs: number): void {
  if (!Number.isFinite(worldEpochMs)) return;
  try {
    const anchor: PresentClockAnchor = {
      anchorRealMs: Date.now(),
      anchorWorldMs: worldEpochMs,
    };
    localStorage.setItem(PRESENT_CLOCK_ANCHOR_KEY, JSON.stringify(anchor));
  } catch {
    /* ignore storage restrictions */
  }
}

/**
 * Returns the always-advancing, always-latest Present World virtual timestamp.
 * Advances at WORLD_TIME_SCALE (60x) relative to real wall-clock elapsed time since anchor,
 * so even while exploring past moments or across browser sessions the present world never stalls.
 */
export function getLivePresentEpochMs(): number {
  const nowReal = Date.now();
  const minPresentFloor = todayEpochMs(0);
  const anchor = loadPresentClockAnchor();
  if (!anchor) {
    const initial = todayEpochMs(14 * 60);
    reanchorPresentClock(initial);
    return initial;
  }
  const elapsedReal = Math.max(0, nowReal - anchor.anchorRealMs);
  const live = anchor.anchorWorldMs + elapsedReal * WORLD_TIME_SCALE;
  if (live < minPresentFloor) {
    const refreshed = todayEpochMs(14 * 60);
    reanchorPresentClock(refreshed);
    return refreshed;
  }
  return live;
}

export function formatWorldDate(epochMs: number): { date: string; shortDate: string } {
  const d = new Date(epochMs);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  const yy = String(y).slice(-2);
  return {
    date: `${y}.${m}.${day}`,
    shortDate: `${yy}.${m}.${day}`,
  };
}

export function initialMinutesForMoment(id: string, behavior: string): number {
  if (id === 'evening-wake' || id === 'next-question') return 17 * 60 + 45;
  if (id === 'noon-field') return 13 * 60 + 40;
  if (id === 'after-pe') return 14 * 60;
  if (id === 'lights-out') return 21 * 60 + 15;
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
  }
  return {
    year,
    month,
    day,
    minutes,
    epochMs: makeCalendarEpochMs(year, month, day, minutes),
  };
}

export interface FastForwardClockSample {
  visualMinutes: number;
  displayEpochMs: number;
  snapshot: WorldTimeSnapshot;
}

/**
 * Computes smoothly eased time fast-forward from a past Moment to the latest Present World:
 * drives `cycles` (default 5) clearly visible day-night sky cycles while smoothly sweeping
 * the calendar date across years into the exact live present timestamp.
 */
export function evaluateFastForwardClock(
  fromEpochMs: number,
  targetEpochMs: number,
  fromMinutes: number,
  targetMinutes: number,
  progress: number,
  cycles = 5,
): FastForwardClockSample {
  const u = T.MathUtils.clamp(progress, 0, 1);
  const eased = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  const startM = normalizeMinutes(fromMinutes);
  const endM = normalizeMinutes(targetMinutes);
  const deltaMin = (endM - startM + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const totalSolarMinutes = Math.max(1, cycles) * MINUTES_PER_DAY + deltaMin;
  const visualMinutes = u >= 0.999 ? endM : normalizeMinutes(startM + totalSolarMinutes * eased);

  let displayEpochMs: number;
  if (u >= 0.999) {
    displayEpochMs = targetEpochMs;
  } else {
    const rawEpoch = fromEpochMs + (targetEpochMs - fromEpochMs) * eased;
    const dayStart = Math.floor(rawEpoch / MS_PER_DAY) * MS_PER_DAY;
    displayEpochMs = dayStart + visualMinutes * MS_PER_MINUTE;
  }

  const formatted = formatWorldTime(visualMinutes);
  const { date, shortDate } = formatWorldDate(displayEpochMs);
  return {
    visualMinutes,
    displayEpochMs,
    snapshot: {
      minutes: visualMinutes,
      formatted,
      date,
      shortDate,
      dateTime: `${date} ${formatted}`,
      epochMs: displayEpochMs,
      phase: getTimePhase(visualMinutes),
    },
  };
}

export function nextPresetMinutes(currentMinutes: number): number {
  const m = normalizeMinutes(currentMinutes);
  for (const preset of TIME_PRESET_MINUTES) {
    if (preset.minutes > m + 12) return preset.minutes;
  }
  return TIME_PRESET_MINUTES[0].minutes;
}

export class WorldClock {
  private epoch: number;
  private paused = false;

  constructor(initialMinutes = 16 * 60 + 25, initialEpochMs?: number) {
    if (typeof initialEpochMs === 'number' && Number.isFinite(initialEpochMs)) {
      this.epoch = initialEpochMs;
    } else {
      this.epoch = todayEpochMs(initialMinutes);
    }
  }

  advance(realDtSeconds: number): number {
    if (!this.paused && Number.isFinite(realDtSeconds) && realDtSeconds > 0) {
      // Clamp dt to avoid sudden jumps after background tab suspension.
      const clamped = Math.min(realDtSeconds, 0.25);
      // 60x speed => 1 real second = 1 virtual minute (crosses midnight seamlessly into next calendar day).
      this.epoch += clamped * WORLD_TIME_SCALE * 1000;
    }
    return this.minutes;
  }

  get minutes(): number {
    const dayOffset = ((this.epoch % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY;
    return dayOffset / MS_PER_MINUTE;
  }

  get epochMs(): number {
    return this.epoch;
  }

  setMinutes(minutes: number): void {
    if (Number.isFinite(minutes)) {
      const dayStart = Math.floor(this.epoch / MS_PER_DAY) * MS_PER_DAY;
      this.epoch = dayStart + normalizeMinutes(minutes) * MS_PER_MINUTE;
    }
  }

  setEpochMs(epochMs: number): void {
    if (Number.isFinite(epochMs)) {
      this.epoch = epochMs;
    }
  }

  setDateTime(year: number, month: number, day: number, minutesOfDay: number): void {
    this.epoch = makeCalendarEpochMs(year, month, day, minutesOfDay);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  snapshot(): WorldTimeSnapshot {
    const mins = this.minutes;
    const formatted = formatWorldTime(mins);
    const { date, shortDate } = formatWorldDate(this.epoch);
    return {
      minutes: mins,
      formatted,
      date,
      shortDate,
      dateTime: `${date} ${formatted}`,
      epochMs: this.epoch,
      phase: getTimePhase(mins),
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
  stormWeight: number;
  indoorLight: number;
}

const DAY_DIR: [number, number, number] = [DAYTIME_PRESET.sunDir.x, DAYTIME_PRESET.sunDir.y, DAYTIME_PRESET.sunDir.z];
const DUSK_DIR: [number, number, number] = [DUSK_PRESET.sunDir.x, DUSK_PRESET.sunDir.y, DUSK_PRESET.sunDir.z];

// Smooth 24-hour art-directed keyframes: Koenji high-contrast blazing noon, layered golden dusk,
// and Fruit Blade rainy power-outage night with scattered sodium streetlamps.
const KEYFRAMES: readonly Keyframe[] = [
  {
    hour: 0.0,
    sunDir: [-0.35, 0.82, 0.45],
    sunColor: 0x5c84c4,
    sunIntensity: 0.28,
    fillColor: 0x1d345a,
    fillGround: 0x090f1d,
    fillIntensity: 0.16,
    skyTop: 0x040814,
    skyHorizon: 0x0f1d33,
    fogColor: 0x0a1426,
    fogDensity: 0.0105,
    duskWeight: 0,
    nightWeight: 1,
    sunVisible: 0,
    exposure: 1.14,
    shaftStrength: 0,
    campusLights: 1,
    stormWeight: 0.92,
    indoorLight: 0.0,
  },
  {
    hour: 4.8,
    sunDir: [-0.28, 0.72, 0.55],
    sunColor: 0x628bc7,
    sunIntensity: 0.28,
    fillColor: 0x203860,
    fillGround: 0x0b1222,
    fillIntensity: 0.18,
    skyTop: 0x060d1f,
    skyHorizon: 0x14243e,
    fogColor: 0x0e192f,
    fogDensity: 0.0082,
    duskWeight: 0.1,
    nightWeight: 0.95,
    sunVisible: 0,
    exposure: 1.12,
    shaftStrength: 0,
    campusLights: 1,
    stormWeight: 0.55,
    indoorLight: 0.0,
  },
  {
    hour: 5.8,
    sunDir: [-0.36, 0.14, -0.92],
    sunColor: 0xff8d58,
    sunIntensity: 3.4,
    fillColor: 0xb08f8a,
    fillGround: 0x3a3e4d,
    fillIntensity: 0.26,
    skyTop: 0x1d3560,
    skyHorizon: 0xe6845d,
    fogColor: 0x9b7970,
    fogDensity: 0.0052,
    duskWeight: 0.82,
    nightWeight: 0.25,
    sunVisible: 0.78,
    exposure: 1.05,
    shaftStrength: 1.5,
    campusLights: 0.45,
    stormWeight: 0,
    indoorLight: 0.25,
  },
  {
    hour: 7.2,
    sunDir: [-0.52, 0.44, -0.72],
    sunColor: 0xffe6c2,
    sunIntensity: 7.2,
    fillColor: 0xdce8f7,
    fillGround: 0x76818e,
    fillIntensity: 0.26,
    skyTop: 0x306cb8,
    skyHorizon: 0xd9e8f5,
    fogColor: 0xc9dbe8,
    fogDensity: 0.0044,
    duskWeight: 0.12,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.09,
    shaftStrength: 1.25,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.14,
  },
  {
    hour: 10.25,
    sunDir: [-0.58, 0.72, -0.32],
    sunColor: 0xfff5e3,
    sunIntensity: 8.8,
    fillColor: 0xe4effc,
    fillGround: 0x7a838f,
    fillIntensity: 0.24,
    skyTop: 0x2a66ba,
    skyHorizon: 0xdcebf7,
    fogColor: 0xd2e3f0,
    fogDensity: 0.0038,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.1,
    shaftStrength: 1.35,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.08,
  },
  {
    hour: 12.6,
    sunDir: [-0.72, 0.64, 0.18],
    sunColor: 0xfff7e6,
    sunIntensity: 9.8,
    fillColor: 0xe8f1fc,
    fillGround: 0x737c88,
    fillIntensity: 0.22,
    skyTop: 0x225fb8,
    skyHorizon: 0xe4f1fb,
    fogColor: 0xd8e8f4,
    fogDensity: 0.0036,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.12,
    shaftStrength: 1.75,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.06,
  },
  {
    hour: 14.0,
    sunDir: [-0.86, 0.48, 0.27],
    sunColor: 0xfff3d6,
    sunIntensity: 11.2,
    fillColor: 0xe6effa,
    fillGround: 0x6f7784,
    fillIntensity: 0.24,
    skyTop: 0x2057b0,
    skyHorizon: 0xebf4fc,
    fogColor: 0xdbe7f2,
    fogDensity: 0.0038,
    duskWeight: 0,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.13,
    shaftStrength: 2.25,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.06,
  },
  {
    hour: 16.0,
    sunDir: DAY_DIR,
    sunColor: DAYTIME_PRESET.sunColor.getHex(),
    sunIntensity: 9.2,
    fillColor: 0xe8edf5,
    fillGround: 0x6d7280,
    fillIntensity: 0.23,
    skyTop: DAYTIME_PRESET.skyTop.getHex(),
    skyHorizon: DAYTIME_PRESET.skyHorizon.getHex(),
    fogColor: DAYTIME_PRESET.fogColor.getHex(),
    fogDensity: DAYTIME_PRESET.fogDensity,
    duskWeight: 0.16,
    nightWeight: 0,
    sunVisible: 1,
    exposure: 1.11,
    shaftStrength: 2.15,
    campusLights: 0,
    stormWeight: 0,
    indoorLight: 0.14,
  },
  {
    hour: 17.75,
    sunDir: DUSK_DIR,
    sunColor: 0xff7c2a,
    sunIntensity: 11.4,
    fillColor: 0xd9a888,
    fillGround: 0x453a46,
    fillIntensity: 0.22,
    skyTop: DUSK_PRESET.skyTop.getHex(),
    skyHorizon: DUSK_PRESET.skyHorizon.getHex(),
    fogColor: DUSK_PRESET.fogColor.getHex(),
    fogDensity: 0.0056,
    duskWeight: 1,
    nightWeight: 0.05,
    sunVisible: 0.96,
    exposure: 1.05,
    shaftStrength: 3.65,
    campusLights: 0.58,
    stormWeight: 0,
    indoorLight: 0.26,
  },
  {
    hour: 19.35,
    sunDir: [-0.82, 0.14, 0.55],
    sunColor: 0x8968a2,
    sunIntensity: 0.72,
    fillColor: 0x324878,
    fillGround: 0x141b2c,
    fillIntensity: 0.22,
    skyTop: 0x091329,
    skyHorizon: 0x2f2c4c,
    fogColor: 0x161f36,
    fogDensity: 0.0072,
    duskWeight: 0.45,
    nightWeight: 0.82,
    sunVisible: 0.05,
    exposure: 1.06,
    shaftStrength: 0.06,
    campusLights: 0.95,
    stormWeight: 0.48,
    indoorLight: 0.08,
  },
  {
    hour: 20.5,
    sunDir: [-0.35, 0.82, 0.45],
    sunColor: 0x5c84c4,
    sunIntensity: 0.3,
    fillColor: 0x1d345c,
    fillGround: 0x090f1d,
    fillIntensity: 0.15,
    skyTop: 0x040915,
    skyHorizon: 0x0f1e35,
    fogColor: 0x0b162a,
    fogDensity: 0.0108,
    duskWeight: 0,
    nightWeight: 1,
    sunVisible: 0,
    exposure: 1.15,
    shaftStrength: 0,
    campusLights: 1,
    stormWeight: 1.0,
    indoorLight: 0.0,
  },
  {
    hour: 24.0,
    sunDir: [-0.35, 0.82, 0.45],
    sunColor: 0x5c84c4,
    sunIntensity: 0.28,
    fillColor: 0x1d345a,
    fillGround: 0x090f1d,
    fillIntensity: 0.16,
    skyTop: 0x040814,
    skyHorizon: 0x0f1d33,
    fogColor: 0x0a1426,
    fogDensity: 0.0105,
    duskWeight: 0,
    nightWeight: 1,
    sunVisible: 0,
    exposure: 1.14,
    shaftStrength: 0,
    campusLights: 1,
    stormWeight: 0.92,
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
