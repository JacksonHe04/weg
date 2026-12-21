// Calendar epochs encode local clock fields on a UTC axis. Calendar math is
// independent of the host timezone after the local wall time has been sampled.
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

export function normalizeMinutes(minutes: number): number {
  const m = minutes % MINUTES_PER_DAY;
  return m < 0 ? m + MINUTES_PER_DAY : m;
}

export function formatWorldTime(minutes: number): string {
  const totalSeconds = Math.floor(normalizeMinutes(minutes) * 60 + 1e-4) % 86400;
  const hh = Math.floor(totalSeconds / 3600);
  const mm = Math.floor((totalSeconds % 3600) / 60);
  const ss = totalSeconds % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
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

export function todayEpochMs(minutesOfDay = 14 * 60, now = new Date()): number {
  return makeCalendarEpochMs(now.getFullYear(), now.getMonth() + 1, now.getDate(), minutesOfDay);
}

/**
 * Returns the real-world local system date & time encoded in WorldClock's calendar epoch (1:1 real time).
 * Matches the user's actual local wall-clock year, month, day, hour, minute, and second exactly.
 */
export function getRealLocalEpochMs(now = new Date()): number {
  const localMinutes =
    now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60 + now.getMilliseconds() / 60_000;
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0) + localMinutes * MS_PER_MINUTE;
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
  const u = Math.max(0, Math.min(1, progress));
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

  return { visualMinutes, displayEpochMs, snapshot: snapshotAt(displayEpochMs, visualMinutes) };
}

function snapshotAt(epochMs: number, minutes: number): WorldTimeSnapshot {
  const formatted = formatWorldTime(minutes);
  const { date, shortDate } = formatWorldDate(epochMs);
  return {
    minutes,
    formatted,
    date,
    shortDate,
    dateTime: `${date} ${formatted}`,
    epochMs,
    phase: getTimePhase(minutes),
  };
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
    return snapshotAt(this.epoch, this.minutes);
  }
}
