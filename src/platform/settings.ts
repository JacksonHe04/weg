import type { SchoolHostHandle } from '../worlds/school'
import {
  Bird,
  Camera,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Eye,
  Moon,
  Pause,
  Pin,
  Play,
  RotateCcw,
  Settings,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  Video,
  Volume2,
  VolumeX,
  X,
  Zap,
  renderIcon,
} from './icons'
import type { IconNode } from 'lucide'
import { isLocalDebugAllowed, mountLocalDebugSection, type LocalDebugSectionHandle } from './localDebug'
import type { Moment, MovementModes, RarePhenomenonId, TimelineMode, WeatherId } from './world'

export interface SettingsPanelOptions {
  settingsBtn: HTMLButtonElement
  getSchool: () => SchoolHostHandle | undefined
  getTimeline: () => TimelineMode
  getActiveMoment: () => Moment
  getMoments: () => readonly Moment[]
  showPresent: () => void
  showMoment: (moment: Moment) => void
  captureScreenshot: (opts?: { pure?: boolean }) => void
  onToggleFly: () => void
  onToggleBoost: () => void
  onToggleCameraMode: () => void
  onToggleMute: () => void
  onClose?: () => void
  notice: (message: string) => void
}

export interface SettingsPanelController {
  isOpen: () => boolean
  close: () => void
  syncMovementModes: (modes: MovementModes) => void
  bindSceneWindow: (target: Window, signal?: AbortSignal) => void
  destroy: () => void
}

interface TimePreset {
  id: string
  label: string
  minutes: number
  icon: IconNode
  hint: string
}

const TIME_PRESETS: readonly TimePreset[] = [
  { id: 'dawn', label: '清晨', minutes: 6 * 60 + 30, icon: Sunrise, hint: '06:30' },
  { id: 'noon', label: '正午', minutes: 12 * 60 + 30, icon: Sun, hint: '12:30' },
  { id: 'afternoon', label: '午后', minutes: 14 * 60, icon: Sun, hint: '14:00' },
  { id: 'golden', label: '傍晚', minutes: 17 * 60 + 45, icon: Sunset, hint: '17:45 黄金时刻' },
  { id: 'dusk', label: '黄昏', minutes: 18 * 60 + 35, icon: Sunset, hint: '18:35 暮色' },
  { id: 'night', label: '夜晚', minutes: 21 * 60 + 15, icon: Moon, hint: '21:15' },
]

const WEATHER_OPTIONS: readonly { id: WeatherId; label: string; icon: IconNode }[] = [
  { id: 'sunny', label: '晴朗', icon: Sun },
  { id: 'partly-cloudy', label: '多云', icon: CloudSun },
  { id: 'overcast', label: '阴天', icon: Cloud },
  { id: 'rain', label: '小雨', icon: CloudRain },
  { id: 'storm', label: '暴雨', icon: CloudLightning },
  { id: 'snow', label: '大雪', icon: Snowflake },
]

const RARE_OPTIONS: readonly { id: RarePhenomenonId; label: string }[] = [
  { id: 'none', label: '常态天空' },
  { id: 'dramatic-sunset', label: '奶油晚霞' },
  { id: 'clear-milkyway', label: '璀璨银河' },
]

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v))
}

function formatMinutes(minutes: number): string {
  const norm = ((Math.round(minutes) % 1440) + 1440) % 1440
  const h = Math.floor(norm / 60)
  const m = norm % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

function closestTimePresetId(minutes: number): string | null {
  const norm = ((minutes % 1440) + 1440) % 1440
  let bestId: string | null = null
  let bestDiff = Infinity
  for (const preset of TIME_PRESETS) {
    const raw = Math.abs(norm - preset.minutes)
    const diff = Math.min(raw, 1440 - raw)
    if (diff < bestDiff) {
      bestDiff = diff
      bestId = preset.id
    }
  }
  return bestDiff <= 20 ? bestId : null
}

function createIconPill(icon: IconNode, label: string, iconSize = 13): { button: HTMLButtonElement; iconEl: HTMLElement; textEl: HTMLElement } {
  const button = document.createElement('button')
  button.type = 'button'
  const iconEl = document.createElement('span')
  iconEl.className = 'sd-pill-icon'
  renderIcon(iconEl, icon, iconSize, 1.9)
  const textEl = document.createElement('span')
  textEl.textContent = label
  button.append(iconEl, textEl)
  return { button, iconEl, textEl }
}

export function mountSettingsPanel(opts: SettingsPanelOptions): SettingsPanelController {
  const ac = new AbortController()
  const { signal } = ac
  const localAllowed = isLocalDebugAllowed()

  const { settingsBtn } = opts
  renderIcon(settingsBtn, Settings, 18, 1.85)
  settingsBtn.title = localAllowed ? '设置（含本地开发调试）' : '设置 · 天气与天空调节'
  settingsBtn.setAttribute('aria-label', '设置')
  settingsBtn.setAttribute('aria-pressed', 'false')
  settingsBtn.setAttribute('aria-expanded', 'false')
  if (localAllowed) {
    settingsBtn.dataset.local = 'true'
  } else {
    delete settingsBtn.dataset.local
  }

  const panel = document.createElement('aside')
  panel.id = 'settings-panel'
  panel.className = 'settings-panel'
  panel.hidden = true
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-modal', 'false')
  panel.setAttribute('aria-label', '场景设置')
  if (localAllowed) panel.dataset.local = 'true'

  panel.innerHTML = `
    <div class="sd-head">
      <div class="sd-title">
        <span class="sd-title-icon" aria-hidden="true"></span>
        <strong>设置</strong>
        ${localAllowed ? '<span class="sd-badge">LOCAL</span>' : ''}
      </div>
      <div class="sd-head-actions">
        <button type="button" class="sd-icon-btn" data-act="pin" title="固定面板（点击画面不收起）" aria-pressed="false"></button>
        <button type="button" class="sd-icon-btn" data-act="collapse" title="折叠/展开"></button>
        <button type="button" class="sd-icon-btn" data-act="close" title="关闭（Esc）"></button>
      </div>
    </div>
    <div class="sd-body">
      <section class="sd-sec">
        <div class="sd-sec-head">
          <span>天空与时间</span>
          <output class="sd-clock-readout" data-el="time-readout">--:-- · --</output>
        </div>
        <div class="sd-pill-grid" data-el="time-preset-grid"></div>
        <label class="sd-slider-row">
          <span>时刻</span>
          <input type="range" min="0" max="1439" step="1" value="840" data-el="minutes" aria-label="调整时刻">
          <output data-el="minutes-val">14:00</output>
        </label>
        <div class="sd-inline-actions">
          <button type="button" class="sd-toggle sd-flex-1" data-act="freeze-time" aria-pressed="false">
            <span class="sd-pill-icon"></span>
            <span data-el="freeze-label">冻结时间</span>
          </button>
          <button type="button" class="sd-btn" data-act="reset-time" title="恢复当前自然时间">
            <span class="sd-btn-icon"></span>
            <span data-el="reset-time-label">恢复实时</span>
          </button>
        </div>
        <div class="sd-pill-grid sd-pill-grid-3" data-el="rare-grid"></div>
      </section>

      <section class="sd-sec">
        <div class="sd-sec-head">
          <span>天气</span>
          <span class="sd-sec-meta" data-el="weather-label">晴朗</span>
        </div>
        <div class="sd-pill-grid" data-el="weather-grid"></div>
      </section>

      <section class="sd-sec">
        <div class="sd-sec-head"><span>视角与体验</span></div>
        <div class="sd-toggle-grid">
          <button type="button" class="sd-toggle" data-act="camera-mode" aria-pressed="false">
            <span class="sd-pill-icon"></span>
            <span data-el="camera-mode-label">第一视角</span>
          </button>
          <button type="button" class="sd-toggle" data-act="fly" aria-pressed="false">
            <span class="sd-pill-icon"></span>
            <span>飞行模式</span>
          </button>
          <button type="button" class="sd-toggle" data-act="boost" aria-pressed="false">
            <span class="sd-pill-icon"></span>
            <span>加速移动</span>
          </button>
          <button type="button" class="sd-toggle" data-act="mute" aria-pressed="false">
            <span class="sd-pill-icon"></span>
            <span data-el="mute-label">声音开启</span>
          </button>
        </div>
        <div class="sd-row">
          <button type="button" class="sd-btn sd-btn-primary sd-flex-1" data-act="screenshot">
            <span class="sd-btn-icon"></span>
            <span>拍照截图</span>
          </button>
        </div>
        <p class="sd-hint">WASD 移动 · Space 跳跃/上升 · E 交互 · Esc 释放鼠标</p>
      </section>

      <div data-el="local-slot"></div>
    </div>
  `
  document.body.append(panel)

  const q = <T extends HTMLElement = HTMLElement>(sel: string) => panel.querySelector<T>(sel)!
  const titleIcon = q<HTMLElement>('.sd-title-icon')
  const pinBtn = q<HTMLButtonElement>('[data-act="pin"]')
  const collapseBtn = q<HTMLButtonElement>('[data-act="collapse"]')
  const closeBtn = q<HTMLButtonElement>('[data-act="close"]')
  renderIcon(titleIcon, Settings, 14, 2)
  renderIcon(pinBtn, Pin, 14, 2)
  renderIcon(collapseBtn, ChevronUp, 15, 2)
  renderIcon(closeBtn, X, 15, 2)

  const timeReadout = q<HTMLOutputElement>('[data-el="time-readout"]')
  const timePresetGrid = q('[data-el="time-preset-grid"]')
  const minutesInput = q<HTMLInputElement>('[data-el="minutes"]')
  const minutesVal = q<HTMLOutputElement>('[data-el="minutes-val"]')
  const freezeBtn = q<HTMLButtonElement>('[data-act="freeze-time"]')
  const freezeIcon = freezeBtn.querySelector<HTMLElement>('.sd-pill-icon')!
  const freezeLabel = q('[data-el="freeze-label"]')
  const resetTimeBtn = q<HTMLButtonElement>('[data-act="reset-time"]')
  const resetTimeIcon = resetTimeBtn.querySelector<HTMLElement>('.sd-btn-icon')!
  const resetTimeLabel = q('[data-el="reset-time-label"]')
  renderIcon(freezeIcon, Pause, 13, 2)
  renderIcon(resetTimeIcon, RotateCcw, 13, 2)

  const rareGrid = q('[data-el="rare-grid"]')
  const weatherLabel = q('[data-el="weather-label"]')
  const weatherGrid = q('[data-el="weather-grid"]')

  const cameraModeBtn = q<HTMLButtonElement>('[data-act="camera-mode"]')
  const cameraModeIcon = cameraModeBtn.querySelector<HTMLElement>('.sd-pill-icon')!
  const cameraModeLabel = q('[data-el="camera-mode-label"]')
  const flyBtn = q<HTMLButtonElement>('[data-act="fly"]')
  const boostBtn = q<HTMLButtonElement>('[data-act="boost"]')
  const muteBtn = q<HTMLButtonElement>('[data-act="mute"]')
  const muteIcon = muteBtn.querySelector<HTMLElement>('.sd-pill-icon')!
  const muteLabel = q('[data-el="mute-label"]')
  const screenshotBtn = q<HTMLButtonElement>('[data-act="screenshot"]')
  const screenshotIcon = screenshotBtn.querySelector<HTMLElement>('.sd-btn-icon')!

  renderIcon(cameraModeIcon, Eye, 13, 2)
  renderIcon(flyBtn.querySelector<HTMLElement>('.sd-pill-icon')!, Bird, 13, 2)
  renderIcon(boostBtn.querySelector<HTMLElement>('.sd-pill-icon')!, Zap, 13, 2)
  renderIcon(muteIcon, Volume2, 13, 2)
  renderIcon(screenshotIcon, Camera, 13, 2)

  for (const preset of TIME_PRESETS) {
    const { button } = createIconPill(preset.icon, preset.label, 12)
    button.className = 'sd-pill sd-pill-icon-btn'
    button.dataset.presetId = preset.id
    button.title = `${preset.label} · ${preset.hint}`
    button.onclick = () => {
      const s = opts.getSchool()
      if (!s) return
      s.setWorldTime(preset.minutes)
      refreshFromWorld(true)
      opts.notice(`已切换时段 · ${preset.label}（${preset.hint}）`)
    }
    timePresetGrid.append(button)
  }

  for (const r of RARE_OPTIONS) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'sd-pill'
    btn.dataset.rare = r.id
    btn.textContent = r.label
    btn.onclick = () => {
      const s = opts.getSchool()
      if (!s) return
      const curId = s.getWeather()?.id ?? 'partly-cloudy'
      const compatibleWeather: WeatherId =
        r.id !== 'none' && curId !== 'sunny' && curId !== 'partly-cloudy' ? 'partly-cloudy' : curId
      s.setWeather(compatibleWeather, { rare: r.id, immediate: true })
      refreshFromWorld(true)
      opts.notice(`天空氛围 · ${r.label}`)
    }
    rareGrid.append(btn)
  }

  for (const w of WEATHER_OPTIONS) {
    const { button } = createIconPill(w.icon, w.label, 12)
    button.className = 'sd-pill sd-pill-icon-btn'
    button.dataset.weather = w.id
    button.onclick = () => {
      const s = opts.getSchool()
      if (!s) return
      const curRare = s.getWeather()?.rare ?? 'none'
      s.setWeather(w.id, { rare: w.id === 'sunny' || w.id === 'partly-cloudy' ? curRare : 'none', immediate: true })
      refreshFromWorld(true)
      opts.notice(`天气 · ${w.label}`)
    }
    weatherGrid.append(button)
  }

  let open = false
  let collapsed = false
  let pinned = false
  let syncTimer = 0
  let localSection: LocalDebugSectionHandle | undefined

  const localSlot = q<HTMLElement>('[data-el="local-slot"]')
  if (localAllowed) {
    localSection = mountLocalDebugSection({
      container: localSlot,
      panel,
      getSchool: opts.getSchool,
      getTimeline: opts.getTimeline,
      getActiveMoment: opts.getActiveMoment,
      getMoments: opts.getMoments,
      showPresent: opts.showPresent,
      showMoment: opts.showMoment,
      captureScreenshot: opts.captureScreenshot,
      notice: opts.notice,
      onRefresh: () => refreshFromWorld(true),
      isPanelOpen: () => open,
    })
  } else {
    localSlot.remove()
  }

  function isSharedInputFocused(): boolean {
    const activeEl = document.activeElement
    return Boolean(
      activeEl &&
        panel.contains(activeEl) &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT'),
    )
  }

  function syncMovementModes(modes: MovementModes) {
    const isThird = (modes.cameraMode ?? 'first') === 'third'
    if (cameraModeBtn.getAttribute('aria-pressed') !== String(isThird)) {
      cameraModeBtn.setAttribute('aria-pressed', String(isThird))
      cameraModeLabel.textContent = isThird ? '第三视角' : '第一视角'
      renderIcon(cameraModeIcon, isThird ? Video : Eye, 13, 2)
    }
    flyBtn.setAttribute('aria-pressed', String(Boolean(modes.fly)))
    boostBtn.setAttribute('aria-pressed', String(Boolean(modes.boost)))
    const isMuted = Boolean(modes.muted)
    if (muteBtn.getAttribute('aria-pressed') !== String(isMuted)) {
      muteBtn.setAttribute('aria-pressed', String(isMuted))
      muteLabel.textContent = isMuted ? '已静音' : '声音开启'
      renderIcon(muteIcon, isMuted ? VolumeX : Volume2, 13, 2)
    }
  }

  function refreshFromWorld(forceInputs = false) {
    if (!open) return
    const s = opts.getSchool()
    if (!s) return

    const wt = s.getWorldTime()
    const weather = s.getWeather()
    const timeScale = s.getTimeScale()
    const modes = s.getMovementModes()

    if (modes) {
      syncMovementModes(modes)
    }

    if (wt) {
      timeReadout.textContent = `${wt.formatted.slice(0, 5)} · ${wt.phase}`
      const presetId = closestTimePresetId(wt.minutes)
      timePresetGrid.querySelectorAll<HTMLButtonElement>('[data-preset-id]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.presetId === presetId))
      })
      if (!isSharedInputFocused() || forceInputs) {
        const mins = Math.round(wt.minutes) % 1440
        minutesInput.value = String(mins)
        minutesVal.textContent = formatMinutes(mins)
      }
    }

    const frozen = timeScale === 0
    if (freezeBtn.getAttribute('aria-pressed') !== String(frozen)) {
      freezeBtn.setAttribute('aria-pressed', String(frozen))
      freezeLabel.textContent = frozen ? '已冻结 · 点击恢复' : '冻结时间'
      renderIcon(freezeIcon, frozen ? Play : Pause, 13, 2)
    }
    resetTimeLabel.textContent = opts.getTimeline() === 'moment' ? '恢复此刻' : '恢复实时'

    if (weather) {
      weatherLabel.textContent = weather.label
      weatherGrid.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.weather === weather.id))
      })
      rareGrid.querySelectorAll<HTMLButtonElement>('[data-rare]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.rare === weather.rare))
      })
    }

    localSection?.refresh(forceInputs || !localSection.isInputFocused())
  }

  function setPanelOpen(next: boolean) {
    if (open === next) return
    open = next
    panel.hidden = !open
    settingsBtn.setAttribute('aria-pressed', String(open))
    settingsBtn.setAttribute('aria-expanded', String(open))
    clearInterval(syncTimer)
    if (open) {
      opts.getSchool()?.releasePointerLock()
      refreshFromWorld(true)
      syncTimer = window.setInterval(() => refreshFromWorld(false), 260)
    } else {
      opts.onClose?.()
    }
  }

  settingsBtn.onclick = () => setPanelOpen(!open)
  closeBtn.onclick = () => setPanelOpen(false)
  pinBtn.onclick = () => {
    pinned = !pinned
    pinBtn.setAttribute('aria-pressed', String(pinned))
    pinBtn.title = pinned ? '已固定面板（点击可取消固定）' : '固定面板（点击画面不收起）'
  }
  collapseBtn.onclick = () => {
    collapsed = !collapsed
    panel.classList.toggle('collapsed', collapsed)
    renderIcon(collapseBtn, collapsed ? ChevronDown : ChevronUp, 15, 2)
  }

  minutesInput.oninput = () => {
    const mins = clamp(Number(minutesInput.value) || 0, 0, 1439)
    minutesVal.textContent = formatMinutes(mins)
    opts.getSchool()?.setWorldTime(mins)
    const wt = opts.getSchool()?.getWorldTime()
    if (wt) {
      timeReadout.textContent = `${wt.formatted.slice(0, 5)} · ${wt.phase}`
      const presetId = closestTimePresetId(wt.minutes)
      timePresetGrid.querySelectorAll<HTMLButtonElement>('[data-preset-id]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.presetId === presetId))
      })
    }
  }

  freezeBtn.onclick = () => {
    const s = opts.getSchool()
    if (!s) return
    const nextFrozen = s.getTimeScale() !== 0
    s.setTimeScale(nextFrozen ? 0 : null)
    refreshFromWorld(true)
    opts.notice(nextFrozen ? '已冻结时间流动，方便取景拍照' : '已恢复时间流动')
  }

  resetTimeBtn.onclick = () => {
    const s = opts.getSchool()
    if (!s) return
    const snap = s.resetWorldTime()
    refreshFromWorld(true)
    if (snap) {
      opts.notice(`已恢复时间 · ${snap.formatted.slice(0, 5)}（${snap.phase}）`)
    }
  }

  cameraModeBtn.onclick = () => {
    opts.onToggleCameraMode()
    refreshFromWorld(true)
  }

  flyBtn.onclick = () => {
    opts.onToggleFly()
    refreshFromWorld(true)
  }

  boostBtn.onclick = () => {
    opts.onToggleBoost()
    refreshFromWorld(true)
  }

  muteBtn.onclick = () => {
    opts.onToggleMute()
    refreshFromWorld(true)
  }

  screenshotBtn.onclick = () => {
    opts.captureScreenshot()
  }

  window.addEventListener(
    'keydown',
    e => {
      if (open && e.key === 'Escape') {
        e.preventDefault()
        e.stopImmediatePropagation()
        setPanelOpen(false)
      }
    },
    { capture: true, signal },
  )

  document.addEventListener(
    'pointerdown',
    e => {
      if (!open || pinned) return
      const target = e.target as Node | null
      if (target && (panel.contains(target) || settingsBtn.contains(target))) return
      setPanelOpen(false)
    },
    { capture: true, signal },
  )

  return {
    isOpen: () => open,
    close: () => setPanelOpen(false),
    syncMovementModes,
    bindSceneWindow(target: Window, sceneSignal?: AbortSignal) {
      const bindSignal = sceneSignal ? AbortSignal.any([signal, sceneSignal]) : signal
      target.addEventListener(
        'keydown',
        e => {
          if (open && e.key === 'Escape') {
            e.preventDefault()
            e.stopImmediatePropagation()
            setPanelOpen(false)
          }
        },
        { capture: true, signal: bindSignal },
      )
      target.addEventListener(
        'pointerdown',
        () => {
          if (open && !pinned) setPanelOpen(false)
        },
        { capture: true, signal: bindSignal },
      )
    },
    destroy() {
      clearInterval(syncTimer)
      ac.abort()
      localSection?.destroy()
      panel.remove()
    },
  }
}
