import { useEffect, useState } from 'react'
import { Copy, RotateCcw } from 'lucide-react'
import type { LocalDebugSectionOptions } from './debugTypes'
import type { Moment, TimelineMode } from '../../platform/world'

type DebugWorld = NonNullable<ReturnType<LocalDebugSectionOptions['getSchool']>>

interface Props {
  opts: LocalDebugSectionOptions
  signal: AbortSignal
  revision: number
  stats: ReturnType<DebugWorld['getDebugStats']>
  camera: ReturnType<DebugWorld['getCameraState']>
  landmarks: DebugWorld['landmarks']
  date?: string
  timeline: TimelineMode
  activeId: string
  moments: readonly Moment[]
}

const fields = [
  ['x', 'X', -390, 210, 0.5],
  ['y', 'Y', -8, 155, 0.5],
  ['z', 'Z', -310, 210, 0.5],
  ['yaw', 'Yaw', -Math.PI, Math.PI, 0.05],
  ['pitch', 'Pitch', -1.48, 1.48, 0.05],
  ['fov', 'FOV', 25, 115, 1],
] as const

function getPose(camera: Props['camera']) {
  return {
    x: camera?.worldPos.x.toFixed(2) ?? '',
    y: camera?.worldPos.y.toFixed(2) ?? '',
    z: camera?.worldPos.z.toFixed(2) ?? '',
    yaw: camera?.yaw.toFixed(3) ?? '',
    pitch: camera?.pitch.toFixed(3) ?? '',
    fov: camera ? String(Math.round(camera.fov)) : '',
  }
}

function PoseControls({ opts, signal, camera, landmarks }: Props) {
  const [landmark, setLandmark] = useState('')
  const [draft, setDraft] = useState<ReturnType<typeof getPose>>()
  const pose = draft ?? getPose(camera)

  async function copy() {
    const world = opts.getSchool()
    const cam = world?.getCameraState()
    if (!world || !cam) return
    const wt = world.getWorldTime()
    const weather = world.getWeather()
    const payload = {
      worldPos: cam.worldPos, planPos: cam.planPos, yaw: cam.yaw, pitch: cam.pitch, fov: cam.fov,
      cameraMode: cam.cameraMode ?? 'first', timeMinutes: wt ? +wt.minutes.toFixed(1) : undefined,
      weather: weather?.id, rare: weather?.rare,
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2))
      if (!signal.aborted) opts.notice('已复制当前机位 JSON')
    } catch {
      if (!signal.aborted) opts.notice('剪贴板受限，无法复制当前机位')
    }
  }

  function apply() {
    const world = opts.getSchool()
    if (!world) return
    const [x, y, z, yaw, pitch, fov] = fields.map(([key, , min, max]) => {
      const fallback = key === 'y' ? 1.2 : 0
      const value = pose[key] === '' ? fallback : Number(pose[key])
      return Math.max(min, Math.min(max, value))
    })
    const fly = y > 2.2 || world.getFlyMode() || world.isAllowNoclip()
    world.setPose(x, z, yaw, pitch, false, y, fly, pose.fov ? fov : null)
    opts.onRefresh()
    opts.notice(`已瞬移至 (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`)
  }

  function teleport() {
    const id = landmark || landmarks[0]?.id
    if (id && opts.getSchool()?.teleportTo(id)) {
      opts.onRefresh()
      opts.notice('已传送到地标')
    }
  }

  return (
    <section className="sd-sec">
      <div className="sd-sec-head">
        <span>三维瞬移 &amp; 机位</span>
        <div className="sd-inline-btns">
          <button type="button" className="sd-chip" data-act="sync-pose" onClick={() => {
            setDraft(getPose(opts.getSchool()?.getCameraState()))
            opts.notice('已同步当前机位')
          }}>同步</button>
          <button type="button" className="sd-chip sd-chip-accent" data-act="copy-pose" onClick={copy}>
            <span className="sd-chip-icon"><Copy size={12} aria-hidden /></span>复制 JSON
          </button>
        </div>
      </div>
      <div className="sd-row">
        <select className="sd-select" data-el="landmark" aria-label="地标" value={landmark || landmarks[0]?.id || ''}
          onChange={event => setLandmark(event.currentTarget.value)}>
          {landmarks.map(item => <option key={item.id} value={item.id}>{item.shortName} · {item.id}</option>)}
        </select>
        <button type="button" className="sd-btn" data-act="teleport" onClick={teleport}>传送</button>
      </div>
      <div className="sd-grid-3">
        {fields.map(([key, label, min, max, step]) => (
          <label key={key} className="sd-field">
            <span>{label}</span>
            <input type="number" data-el={`pose-${key}`} min={min} max={max} step={step} value={pose[key]}
              onChange={event => setDraft({ ...pose, [key]: event.currentTarget.value })} />
          </label>
        ))}
      </div>
      <div className="sd-row sd-row-end">
        <button type="button" className="sd-btn" data-act="reset-fov" title="恢复自动 FOV" onClick={() => {
          opts.getSchool()?.setFovOverride(null)
          opts.onRefresh()
          opts.notice('已恢复自动 FOV')
        }}><span className="sd-btn-icon"><RotateCcw size={12} aria-hidden /></span>自动 FOV</button>
        <button type="button" className="sd-btn sd-btn-primary" data-act="apply-pose" onClick={apply}>瞬移到位</button>
      </div>
    </section>
  )
}

const scales = [null, 0, 1, 60, 300] as const

function DebugTime({ opts, date, timeline, activeId, moments, stats }: Props) {
  const [editing, setEditing] = useState<string>()
  function setDate(value: string) {
    setEditing(value)
    const world = opts.getSchool()
    if (!value || !world) return
    const [year, month, day] = value.split('-').map(Number)
    const minutes = world.getWorldTime()?.minutes ?? 840
    world.setWorldEpochMs(Date.UTC(year, month - 1, day) + minutes * 60_000)
  }
  return (
    <section className="sd-sec">
      <div className="sd-sec-head"><span>时间流速 · 日期 · 时刻切换</span></div>
      <div className="sd-row">
        <input type="date" className="sd-input" data-el="date" aria-label="日期" value={editing ?? date?.replaceAll('.', '-') ?? ''}
          onChange={event => setDate(event.currentTarget.value)} onBlur={() => setEditing(undefined)} />
        <div className="sd-pill-row" data-el="scale-grid">
          {scales.map(scale => (
            <button key={scale ?? 'auto'} type="button" className="sd-pill" data-scale={scale ?? 'auto'}
              aria-pressed={stats?.timeScale === scale} onClick={() => {
                const label = scale === null ? '默认' : scale ? scale + '×' : '暂停'
                opts.getSchool()?.setTimeScale(scale)
                opts.onRefresh()
                opts.notice('调试时间流速 · ' + label)
              }}>{scale === null ? '默认' : scale ? scale + '×' : '暂停'}</button>
          ))}
        </div>
      </div>
      <div className="sd-pill-row sd-moment-row" data-el="moment-grid">
        <button type="button" className="sd-pill" data-timeline-target="present" aria-pressed={timeline === 'present'}
          onClick={() => { opts.showPresent(); opts.onRefresh() }}>现实世界</button>
        {moments.map(item => (
          <button key={item.id} type="button" className="sd-pill" data-moment-id={item.id}
            aria-pressed={timeline === 'moment' && item.id === activeId} title={`${item.date ?? ''} ${item.title}`.trim()}
            onClick={() => { opts.showMoment(item); opts.onRefresh() }}>{item.title.split(' · ')[0]}</button>
        ))}
      </div>
    </section>
  )
}

function DebugMovement({ opts, stats }: Props) {
  const [hidden, setHidden] = useState(() => document.body.classList.contains('hud-hidden'))
  const [speed, setSpeed] = useState<number>()
  const value = speed ?? stats?.speedMultiplier ?? 1
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.repeat || event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.code !== 'KeyH') return
      if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]')) return
      if (!document.body.classList.contains('hud-hidden') && !opts.isPanelOpen()) return
      setHidden(document.body.classList.toggle('hud-hidden'))
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [opts])

  return (
    <section className="sd-sec">
      <div className="sd-sec-head"><span>碰撞 · 速度 · HUD 调试</span></div>
      <div className="sd-toggle-grid">
        <button type="button" className="sd-toggle" data-act="noclip" aria-pressed={stats?.noclip ?? false}
          onClick={() => {
            const world = opts.getSchool()
            if (!world) return
            const next = !world.isAllowNoclip()
            world.setAllowNoclip(next)
            if (next && !world.getFlyMode()) world.setFlyMode(true)
            opts.onRefresh()
            opts.notice(next ? '允许穿模（No-clip）已开启' : '已恢复 3D 物理碰撞')
          }}>允许穿模</button>
        <button type="button" className="sd-toggle" data-act="hud-toggle" aria-pressed={hidden}
          onClick={() => {
            const next = document.body.classList.toggle('hud-hidden')
            setHidden(next)
            if (next) opts.notice('已隐藏全部 HUD · 按 H 恢复')
          }}>隐藏全部 HUD (H)</button>
      </div>
      <label className="sd-slider-row">
        <span>移动速度</span>
        <input type="range" min="0.25" max="6" step="0.25" value={value} data-el="speed"
          onChange={event => {
            const next = event.currentTarget.valueAsNumber
            setSpeed(next)
            opts.getSchool()?.setSpeedMultiplier(next)
          }} onBlur={() => setSpeed(undefined)} />
        <output data-el="speed-val">{value.toFixed(2)}×</output>
      </label>
    </section>
  )
}

export function DebugSection(props: Props) {
  const { opts, stats, camera, revision } = props
  const vehicle = stats?.vehicle.mounted ? ' · 驾驶中:' + stats.vehicle.label : ''
  function persona(mode: 'present' | 'moment') {
    opts.getSchool()?.setPersonaMode(mode)
    opts.onRefresh()
    opts.notice(mode === 'present' ? '已强制切换：全员咕嘎' : '已强制切换：真人师生')
  }
  return (
    <div className="sd-local-root">
      <div className="sd-local-divider"><span className="sd-badge">LOCAL DEV</span><span>本地开发调试</span></div>
      <div className="sd-stats" data-el="stats">
        <span data-el="stat-perf">{stats ? `FPS ${stats.fps} · DC ${stats.drawCalls} · TRI ${stats.triangles.toLocaleString()}` : 'FPS -- · DC -- · TRI --'}</span>
        <span data-el="stat-zone">{stats && camera ? `${stats.zoneName} (${camera.planPos.e}, ${camera.planPos.v})${vehicle}` : '区域 --'}</span>
      </div>
      <PoseControls key={revision} {...props} />
      <DebugMovement {...props} />
      <DebugTime key={`time-${revision}`} {...props} />
      <section className="sd-sec">
        <div className="sd-sec-head"><span>角色 &amp; 截图调试</span></div>
        <div className="sd-row">
          <button type="button" className="sd-toggle" data-act="persona-present" aria-pressed={stats?.personaMode === 'present'}
            onClick={() => persona('present')}>现世咕嘎</button>
          <button type="button" className="sd-toggle" data-act="persona-moment" aria-pressed={stats?.personaMode === 'moment'}
            onClick={() => persona('moment')}>真人师生</button>
          <button type="button" className="sd-btn sd-btn-primary" data-act="pure-shot"
            onClick={() => opts.captureScreenshot({ pure: true })}>纯净截图</button>
        </div>
      </section>
    </div>
  )
}
