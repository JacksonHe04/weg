import { useState } from 'react'
import { Haze, Moon, RefreshCw, Sun, SunMedium, Sunrise, Sunset } from 'lucide-react'
import { formatMinutes, timePresets, type PickerProps } from './model'

const icons = { dawn: Sunrise, noon: Sun, afternoon: SunMedium, golden: Sunset, dusk: Haze, night: Moon }

export function TimePicker({ display, getControls, refresh, notice }: PickerProps) {
  const [hint, setHint] = useState('')
  const [draft, setDraft] = useState<number>()
  const [spin, setSpin] = useState(0)
  const { live, timeline } = display
  const minutes = draft ?? display.minutes
  if (minutes === undefined) return null
  const label = timeline === 'moment' ? '恢复此刻初始时间' : live ? '正在跟随实时时间（点击立即校准）' : '恢复实时'

  function changeTime(value: number) {
    const time = getControls()?.time
    if (!time) return
    time.setWorldTime(value)
    refresh()
  }

  function reset() {
    const snap = getControls()?.time?.resetWorldTime()
    setDraft(undefined)
    refresh()
    setSpin(n => n + 1)
    if (snap) {
      const prefix = timeline === 'moment' ? '已恢复此刻时间' : '已恢复实时'
      notice(`${prefix} · ${snap.formatted.slice(0, 5)}（${snap.phase}）`)
    }
  }

  return (
    <section className="sd-sec">
      <div className="sd-sec-head">
        <span>时间</span>
        <span className="sd-sec-meta sd-time-hint" data-el="time-hint" aria-live="polite">{hint}</span>
      </div>
      <div className="sd-icon-grid-6" data-el="time-preset-grid">
        {timePresets.map(preset => {
          const Icon = icons[preset.id]
          const text = formatMinutes(preset.minutes)
          return (
            <button key={preset.id} type="button" className="sd-icon-tile" data-preset-id={preset.id}
              aria-label={`${preset.label} · ${text}`} aria-pressed={display.preset === preset.id}
              onPointerEnter={() => setHint(preset.label)} onPointerLeave={() => setHint('')}
              onFocus={event => { if (event.currentTarget.matches(':focus-visible')) setHint(preset.label) }}
              onBlur={() => setHint('')}
              onClick={() => {
                setHint('')
                setDraft(undefined)
                changeTime(preset.minutes)
                notice(`已切换时段 · ${preset.label}（${text}）`)
              }}>
              <Icon size={15} strokeWidth={1.9} aria-hidden />
            </button>
          )
        })}
      </div>
      <div className="sd-time-slider-row">
        <input type="range" min="0" max="1439" step="1" value={minutes} data-el="minutes" aria-label="调整时刻"
          aria-valuetext={formatMinutes(minutes)}
          onChange={event => {
            const value = event.currentTarget.valueAsNumber
            setDraft(value)
            changeTime(value)
          }}
          onPointerUp={() => setDraft(undefined)} onPointerCancel={() => setDraft(undefined)}
          onKeyUp={() => setDraft(undefined)} onBlur={() => setDraft(undefined)} />
        <output data-el="minutes-val">{formatMinutes(minutes)}</output>
        <button type="button" className={`sd-live-btn${spin ? ' is-spinning' : ''}`} data-act="reset-time"
          data-live={live} title={label} aria-label={label} aria-pressed={live} onClick={reset}
          onAnimationEnd={() => setSpin(0)}>
          <RefreshCw key={spin} size={14} aria-hidden />
        </button>
      </div>
    </section>
  )
}
