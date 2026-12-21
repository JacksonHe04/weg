import { useSyncExternalStore } from 'react'
import type { Snapshot } from '../../platform/session/snapshot'
import type { ClockMeta, TimelineMode } from '../../platform/world'

export interface WorldClockProps {
  clock: Snapshot<Readonly<ClockMeta & { formatted: string; phase: string }> | undefined>
  timeline: Snapshot<TimelineMode>
  fallbackDate(): string
  cycle(): void
}

const labels = {
  returning: '时光流逝，正在回到现实世界',
  moment: '过去此刻的日期与时间（60× 流速）· 点击或按 T 切换时段',
  present: '现实世界的实时日期与时间 · 点击或按 T 切换时段',
}

export function WorldClock({ clock, timeline, fallbackDate, cycle }: WorldClockProps) {
  const time = useSyncExternalStore(clock.subscribe, clock.getSnapshot)
  const mode = useSyncExternalStore(timeline.subscribe, timeline.getSnapshot)
  if (!time) return null
  const date = time.date ?? fallbackDate()
  const shortDate = time.shortDate ?? (date.length === 10 ? date.slice(2) : date)
  return (
    <button
      id="world-clock"
      className="weg-clock"
      type="button"
      data-timeline={mode}
      data-phase={time.phase}
      data-fast-forward={mode === 'returning' || !!time.fastForwarding}
      title={labels[mode]}
      aria-label={`${date} ${time.formatted} ${time.phase} · ${labels[mode]}`}
      onClick={cycle}
    >
      <span className="weg-clock-dot" aria-hidden />
      <span className="weg-clock-date">
        <span className="weg-clock-date-full">{date}</span>
        <span className="weg-clock-date-short">{shortDate}</span>
      </span>
      <span className="weg-clock-digits">{time.formatted}</span>
      <span className="weg-clock-phase">{time.phase}</span>
    </button>
  )
}
