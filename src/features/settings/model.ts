import type { RarePhenomenonId, TimelineMode, WeatherId } from '../../platform/world'
import type { WorldControls } from '../../platform/world/capabilities'

export const timePresets = [
  { id: 'dawn', label: '清晨', minutes: 390 },
  { id: 'noon', label: '正午', minutes: 750 },
  { id: 'afternoon', label: '午后', minutes: 840 },
  { id: 'golden', label: '傍晚', minutes: 1065 },
  { id: 'dusk', label: '黄昏', minutes: 1115 },
  { id: 'night', label: '夜晚', minutes: 1275 },
] as const

export function normalizeMinutes(value: number) {
  return ((Math.round(value) % 1440) + 1440) % 1440
}

export function formatMinutes(value: number) {
  const minutes = normalizeMinutes(value)
  return [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':')
}

function distance(a: number, b: number) {
  const gap = Math.abs(a - b) % 1440
  return Math.min(gap, 1440 - gap)
}

export function closestPreset(minutes: number) {
  // The 20-minute selection windows do not overlap.
  return timePresets.find(preset => distance(preset.minutes, minutes) <= 20)?.id
}

export function isLiveTime(
  time: { minutes: number; date: string },
  scale: number | null,
  timeline: TimelineMode,
  now = new Date(),
) {
  if (timeline !== 'present' || scale !== null) return false
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('.')
  const local = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60
  return time.date === today && distance(time.minutes, local) < 1.5
}

export function withSky(id: WeatherId, rare: RarePhenomenonId) {
  if (rare !== 'none' && id !== 'sunny' && id !== 'partly-cloudy') return 'partly-cloudy'
  return id
}

export function withWeather(id: WeatherId, rare: RarePhenomenonId) {
  return id === 'sunny' || id === 'partly-cloudy' ? rare : 'none'
}

// Only fields shown in the panel belong in this snapshot. Simulation ticks and
// fractional clock values should not make every option render again.
export function readSettings(controls: WorldControls | undefined, timeline: TimelineMode) {
  const time = controls?.time?.getWorldTime()
  const weather = controls?.weather?.getWeather()
  return {
    timeline,
    minutes: time && normalizeMinutes(time.minutes),
    preset: time && closestPreset(time.minutes),
    live: !!time && isLiveTime(time, controls?.time?.getTimeScale() ?? null, timeline),
    weatherId: weather?.id,
    weatherLabel: weather?.label,
    rare: weather?.rare,
  }
}

export interface PickerProps {
  display: ReturnType<typeof readSettings>
  getControls(): WorldControls | undefined
  refresh(): void
  notice(message: string): void
}
