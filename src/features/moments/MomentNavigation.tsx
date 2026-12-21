import { ChevronUp } from 'lucide-react'
import type { Move } from '../../platform/input'

export interface MomentView {
  title: string
  meta: string
  dots: readonly string[]
  selected?: string
  liked: boolean
  previousWorld?: string
  nextWorld?: string
  previous?: string
  next?: string
}

export function MomentCaption({ title, meta, dots, selected }: MomentView) {
  return (
    <>
      <small id="meta">{meta}</small>
      <h1>{title}</h1>
      <div id="dots" aria-hidden>
        {dots.map(id => <i key={id} className={selected === id ? 'current' : undefined} />)}
        <i className={selected ? 'live' : 'live current'} />
      </div>
    </>
  )
}

interface NavigationProps {
  view: MomentView
  move: Move
  toggleLike(): void
}

function Arrow({ move, axis, step, title }: {
  move: Move
  axis: 'world' | 'moment'
  step: -1 | 1
  title?: string
}) {
  const label = (step < 0 ? '上个' : '下个') + (axis === 'world' ? '世界（' + (title ?? '没有新的世界') + '）' : '此刻')
  const unavailable = axis === 'world' ? '没有新的世界' : step < 0 ? '已是最早的此刻' : '已在最新的现实世界'
  return (
    <button type="button" data-axis={axis} data-step={step} title={title ?? unavailable}
      aria-disabled={!title} aria-label={label} onClick={() => move(axis, step)}>
      <ChevronUp size={24} strokeWidth={1.7} aria-hidden />
    </button>
  )
}

export function MomentNavigation({ view, move, toggleLike }: NavigationProps) {
  return (
    <>
      <Arrow move={move} axis="world" step={-1} title={view.previousWorld} />
      <Arrow move={move} axis="moment" step={-1} title={view.previous} />
      <button type="button" id="heart" hidden={!view.selected} aria-pressed={view.liked}
        title={view.liked ? '取消本机收藏' : '喜欢并收藏到本机'} aria-label="喜欢并收藏" onClick={toggleLike}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M12 21S2 15 2 8.5A5.5 5.5 0 0 1 12 5a5.5 5.5 0 0 1 10 3.5C22 15 12 21 12 21Z" />
        </svg>
      </button>
      <Arrow move={move} axis="moment" step={1} title={view.next} />
      <Arrow move={move} axis="world" step={1} title={view.nextWorld} />
    </>
  )
}
