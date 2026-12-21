import type { Moment, TimelineMode } from '../../platform/world.ts'
import type { MomentView } from '../../features/moments/index.ts'

type Stop = { timeline: 'present' } | { timeline: 'moment'; moment: Moment }

export function adjacent(
  rail: readonly Moment[],
  active: Moment,
  timeline: TimelineMode,
  step: number,
): Stop | undefined {
  // Present is the final stop, to the right of all dated moments.
  const index = timeline === 'moment' ? rail.findIndex(item => item.id === active.id) : rail.length
  if (index < 0) return step > 0 ? { timeline: 'present' } : undefined
  const next = index + step
  if (next === rail.length) return { timeline: 'present' }
  if (next >= 0 && next < rail.length) return { timeline: 'moment', moment: rail[next] }
}

function stopLabel(stop: Stop | undefined, worldName: string) {
  if (!stop) return
  if (stop.timeline === 'present') return '回到现在 · ' + worldName
  return [stop.moment.date, stop.moment.title].filter(Boolean).join(' · ')
}

export function momentView(
  worldName: string,
  rail: readonly Moment[],
  active: Moment,
  timeline: TimelineMode,
  liked: boolean,
): MomentView {
  const present = timeline === 'present'
  const position = rail.findIndex(item => item.id === active.id)
  const place = active.spaceBounds?.label
  const meta = [active.date, place && !active.title.includes(place) ? place : undefined].filter(Boolean).join(' · ')
  const count = rail.length > 1 && position >= 0 ? `\u3000/\u3000${position + 1} of ${rail.length}` : ''
  return {
    title: present ? worldName : active.title,
    meta: present ? '现实世界' : (meta || active.creator) + count,
    dots: rail.map(item => item.id),
    selected: present ? undefined : active.id,
    liked: !present && liked,
    previous: stopLabel(adjacent(rail, active, timeline, -1), worldName),
    next: stopLabel(adjacent(rail, active, timeline, 1), worldName),
  }
}
