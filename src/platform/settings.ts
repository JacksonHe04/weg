import { combineSignals } from './signals'
import { APP_VERSION, renderChangelogHtml } from './changelog'
import type { WorldControls } from './world/capabilities'
import {
  ChevronRight,
  Cloud,
  CloudLightning,
  CloudRain,
  CloudSun,
  Haze,
  History,
  Moon,
  RefreshCw,
  Settings,
  Snowflake,
  Sparkles,
  Sun,
  SunMedium,
  Sunrise,
  Sunset,
  X,
  renderIcon,
} from './icons'
import type { IconNode } from 'lucide'
import { isLocalDebugAllowed, type LocalDebugSectionHandle, type LocalDebugSectionOptions } from './localDebug'
import type { Moment, RarePhenomenonId, TimelineMode, WeatherId } from './world'

export interface SettingsPanelOptions {
  settingsBtn: HTMLButtonElement
  getControls: () => WorldControls | undefined
  mountDebug(options: Omit<LocalDebugSectionOptions, 'getSchool'>): LocalDebugSectionHandle
  getTimeline: () => TimelineMode
  getActiveMoment: () => Moment
  getMoments: () => readonly Moment[]
  showPresent: () => void
  showMoment: (moment: Moment) => void
  captureScreenshot: (opts?: { pure?: boolean }) => void
  onClose?: () => void
  onOpen?: () => void
  onChangelogOpen?: () => void
  notice: (message: string) => void
}

export interface SettingsPanelController {
  isOpen: () => boolean
  close: () => void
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
  { id: 'afternoon', label: '午后', minutes: 14 * 60, icon: SunMedium, hint: '14:00' },
  { id: 'golden', label: '傍晚', minutes: 17 * 60 + 45, icon: Sunset, hint: '17:45' },
  { id: 'dusk', label: '黄昏', minutes: 18 * 60 + 35, icon: Haze, hint: '18:35' },
  { id: 'night', label: '夜晚', minutes: 21 * 60 + 15, icon: Moon, hint: '21:15' },
]

const SKY_OPTIONS: readonly { id: RarePhenomenonId; label: string; icon: IconNode }[] = [
  { id: 'none', label: '常态天空', icon: CloudSun },
  { id: 'dramatic-sunset', label: '奶油晚霞', icon: Sunset },
  { id: 'clear-milkyway', label: '璀璨银河', icon: Sparkles },
]

const WEATHER_OPTIONS: readonly { id: WeatherId; label: string; icon: IconNode }[] = [
  { id: 'sunny', label: '晴朗', icon: Sun },
  { id: 'partly-cloudy', label: '多云', icon: CloudSun },
  { id: 'overcast', label: '阴天', icon: Cloud },
  { id: 'rain', label: '小雨', icon: CloudRain },
  { id: 'storm', label: '暴雨', icon: CloudLightning },
  { id: 'snow', label: '大雪', icon: Snowflake },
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

function isLiveWorldTime(wt: { minutes: number; date: string }, timeScale: number | null, timeline: TimelineMode): boolean {
  if (timeline !== 'present' || timeScale !== null) return false
  const now = new Date()
  const today = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`
  if (wt.date !== today) return false
  const nowMinutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60
  const rawDiff = Math.abs(wt.minutes - nowMinutes)
  return Math.min(rawDiff, 1440 - rawDiff) < 1.5
}

function createOptionButton(opts: {
  icon: IconNode
  label: string
  tooltip?: string
  ariaLabel?: string
  suppressTitle?: boolean
  iconSize?: number
  showLabel?: boolean
  className: string
}): HTMLButtonElement {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = opts.className
  if (!opts.suppressTitle) {
    button.title = opts.tooltip ?? opts.label
  }
  button.setAttribute('aria-label', opts.ariaLabel ?? opts.tooltip ?? opts.label)
  button.setAttribute('aria-pressed', 'false')

  if (opts.showLabel) {
    const iconEl = document.createElement('span')
    iconEl.className = 'sd-pill-icon'
    renderIcon(iconEl, opts.icon, opts.iconSize ?? 13, 1.9)
    const textEl = document.createElement('span')
    textEl.textContent = opts.label
    button.append(iconEl, textEl)
  } else {
    renderIcon(button, opts.icon, opts.iconSize ?? 15, 1.9)
  }
  return button
}

export function mountSettingsPanel(opts: SettingsPanelOptions): SettingsPanelController {
  const ac = new AbortController()
  const { signal } = ac
  const localAllowed = isLocalDebugAllowed()

  const { settingsBtn } = opts
  renderIcon(settingsBtn, Settings, 18, 1.85)
  settingsBtn.title = localAllowed ? '设置（含本地开发调试）' : '设置 · 时间、天空与天气'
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
        <span class="sd-title-icon" role="img" aria-label="设置"></span>
        ${localAllowed ? '<span class="sd-badge">LOCAL</span>' : ''}
      </div>
      <div class="sd-head-actions">
        <button type="button" class="sd-icon-btn" data-act="close" title="关闭（Esc）" aria-label="关闭"></button>
      </div>
    </div>
    <div class="sd-body">
      <section class="sd-sec">
        <div class="sd-sec-head">
          <span>时间</span>
          <span class="sd-sec-meta sd-time-hint" data-el="time-hint" aria-live="polite"></span>
        </div>
        <div class="sd-icon-grid-6" data-el="time-preset-grid"></div>
        <div class="sd-time-slider-row">
          <input type="range" min="0" max="1439" step="1" value="840" data-el="minutes" aria-label="调整时刻">
          <output data-el="minutes-val">14:00</output>
          <button type="button" class="sd-live-btn" data-act="reset-time" data-live="false" title="恢复实时" aria-label="恢复实时"></button>
        </div>
      </section>

      <section class="sd-sec">
        <div class="sd-sec-head">
          <span>天空</span>
        </div>
        <div class="sd-pill-grid" data-el="sky-grid"></div>
      </section>

      <section class="sd-sec">
        <div class="sd-sec-head">
          <span>天气</span>
          <span class="sd-sec-meta" data-el="weather-label">晴朗</span>
        </div>
        <div class="sd-icon-grid-6" data-el="weather-grid"></div>
      </section>

      <div data-el="local-slot"></div>
    </div>
    <div class="sd-footer">
      <button type="button" class="sd-version-btn" data-act="open-changelog" title="查看版本与更新日志" aria-label="查看版本与更新日志">
        <span class="sd-version-left">
          <span class="sd-version-icon" aria-hidden="true"></span>
          <span class="sd-version-text">v${APP_VERSION} · 更新日志</span>
        </span>
        <span class="sd-version-arrow" aria-hidden="true"></span>
      </button>
    </div>
  `
  document.body.append(panel)

  const changelogModal = document.createElement('div')
  changelogModal.id = 'changelog-modal'
  changelogModal.className = 'weg-changelog-modal'
  changelogModal.hidden = true
  changelogModal.setAttribute('role', 'dialog')
  changelogModal.setAttribute('aria-modal', 'true')
  changelogModal.setAttribute('aria-label', '更新日志')
  changelogModal.innerHTML = `
    <div class="weg-changelog-dialog">
      <div class="weg-changelog-topbar">
        <div class="weg-changelog-heading">
          <span class="weg-changelog-heading-icon" aria-hidden="true"></span>
          <strong>更新日志</strong>
          <code class="weg-changelog-badge">v${APP_VERSION}</code>
        </div>
        <button type="button" class="sd-icon-btn" data-act="close-changelog" title="关闭（Esc）" aria-label="关闭更新日志"></button>
      </div>
      <div class="weg-changelog-scroll" data-el="changelog-body"></div>
    </div>
  `
  document.body.append(changelogModal)

  const q = <T extends HTMLElement = HTMLElement>(sel: string) => panel.querySelector<T>(sel)!
  const titleIcon = q<HTMLElement>('.sd-title-icon')
  const closeBtn = q<HTMLButtonElement>('[data-act="close"]')
  const openChangelogBtn = q<HTMLButtonElement>('[data-act="open-changelog"]')
  const versionIcon = q<HTMLElement>('.sd-version-icon')
  const versionArrow = q<HTMLElement>('.sd-version-arrow')
  const changelogCloseBtn = changelogModal.querySelector<HTMLButtonElement>('[data-act="close-changelog"]')!
  const changelogHeadingIcon = changelogModal.querySelector<HTMLElement>('.weg-changelog-heading-icon')!
  const changelogBody = changelogModal.querySelector<HTMLElement>('[data-el="changelog-body"]')!

  renderIcon(titleIcon, Settings, 15, 1.9)
  renderIcon(closeBtn, X, 15, 2)
  renderIcon(versionIcon, History, 13, 1.9)
  renderIcon(versionArrow, ChevronRight, 13, 2)
  renderIcon(changelogHeadingIcon, History, 16, 1.9)
  renderIcon(changelogCloseBtn, X, 15, 2)
  changelogBody.innerHTML = renderChangelogHtml(undefined, { showVersion: false })

  const timeHint = q<HTMLElement>('[data-el="time-hint"]')
  const timePresetGrid = q('[data-el="time-preset-grid"]')
  const minutesInput = q<HTMLInputElement>('[data-el="minutes"]')
  const minutesVal = q<HTMLOutputElement>('[data-el="minutes-val"]')
  const resetTimeBtn = q<HTMLButtonElement>('[data-act="reset-time"]')
  renderIcon(resetTimeBtn, RefreshCw, 14, 2)

  const skyGrid = q('[data-el="sky-grid"]')
  const weatherLabel = q('[data-el="weather-label"]')
  const weatherGrid = q('[data-el="weather-grid"]')

  const showTimeHint = (label: string) => {
    if (timeHint.textContent !== label) timeHint.textContent = label
  }
  const clearTimeHint = () => {
    if (timeHint.textContent !== '') timeHint.textContent = ''
  }

  timePresetGrid.addEventListener('pointerleave', clearTimeHint, { signal })
  timePresetGrid.addEventListener('mouseleave', clearTimeHint, { signal })

  for (const preset of TIME_PRESETS) {
    const button = createOptionButton({
      icon: preset.icon,
      label: preset.label,
      ariaLabel: `${preset.label} · ${preset.hint}`,
      suppressTitle: true,
      iconSize: 15,
      className: 'sd-icon-tile',
    })
    button.dataset.presetId = preset.id
    button.addEventListener('pointerenter', () => showTimeHint(preset.label), { signal })
    button.addEventListener('mouseenter', () => showTimeHint(preset.label), { signal })
    button.addEventListener('pointerleave', clearTimeHint, { signal })
    button.addEventListener('mouseleave', clearTimeHint, { signal })
    button.addEventListener('focus', () => {
      if (button.matches(':focus-visible')) showTimeHint(preset.label)
    }, { signal })
    button.addEventListener('blur', clearTimeHint, { signal })
    button.onclick = () => {
      clearTimeHint()
      const s = opts.getControls()?.time
      if (!s) return
      s.setWorldTime(preset.minutes)
      refreshFromWorld(true)
      opts.notice(`已切换时段 · ${preset.label}（${preset.hint}）`)
    }
    timePresetGrid.append(button)
  }

  for (const sky of SKY_OPTIONS) {
    const button = createOptionButton({
      icon: sky.icon,
      label: sky.label,
      iconSize: 13,
      showLabel: true,
      className: 'sd-pill sd-sky-pill',
    })
    button.dataset.rare = sky.id
    button.onclick = () => {
      const s = opts.getControls()?.weather
      if (!s) return
      const curId = s.getWeather()?.id ?? 'partly-cloudy'
      const compatibleWeather: WeatherId =
        sky.id !== 'none' && curId !== 'sunny' && curId !== 'partly-cloudy' ? 'partly-cloudy' : curId
      s.setWeather(compatibleWeather, { rare: sky.id, immediate: true })
      refreshFromWorld(true)
      opts.notice(`天空 · ${sky.label}`)
    }
    skyGrid.append(button)
  }

  for (const w of WEATHER_OPTIONS) {
    const button = createOptionButton({
      icon: w.icon,
      label: w.label,
      iconSize: 15,
      className: 'sd-icon-tile',
    })
    button.dataset.weather = w.id
    button.onclick = () => {
      const s = opts.getControls()?.weather
      if (!s) return
      const curRare = s.getWeather()?.rare ?? 'none'
      s.setWeather(w.id, { rare: w.id === 'sunny' || w.id === 'partly-cloudy' ? curRare : 'none', immediate: true })
      refreshFromWorld(true)
      opts.notice(`天气 · ${w.label}`)
    }
    weatherGrid.append(button)
  }

  let open = false
  let changelogOpen = false
  let syncTimer = 0
  let spinTimer = 0
  let localSection: LocalDebugSectionHandle | undefined

  const localSlot = q<HTMLElement>('[data-el="local-slot"]')
  if (localAllowed) {
    localSection = opts.mountDebug({
      container: localSlot,
      panel,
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

  function updateTimeUI(wt: { minutes: number; formatted: string; date: string; phase: string }, timeScale: number | null, forceInputs: boolean) {
    const presetId = closestTimePresetId(wt.minutes)
    timePresetGrid.querySelectorAll<HTMLButtonElement>('[data-preset-id]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.presetId === presetId))
    })
    if (!isSharedInputFocused() || forceInputs) {
      const mins = Math.round(wt.minutes) % 1440
      minutesInput.value = String(mins)
      minutesVal.textContent = formatMinutes(mins)
    }

    const timeline = opts.getTimeline()
    const live = isLiveWorldTime(wt, timeScale, timeline)
    resetTimeBtn.dataset.live = String(live)
    resetTimeBtn.setAttribute('aria-pressed', String(live))
    const label = timeline === 'moment'
      ? '恢复此刻初始时间'
      : live
        ? '正在跟随实时时间（点击立即校准）'
        : '恢复实时'
    resetTimeBtn.title = label
    resetTimeBtn.setAttribute('aria-label', label)
  }

  function refreshFromWorld(forceInputs = false) {
    if (!open) return
    const controls = opts.getControls()
    const wt = controls?.time?.getWorldTime()
    const weather = controls?.weather?.getWeather()
    const timeScale = controls?.time?.getTimeScale() ?? null
    timePresetGrid.closest('section')!.hidden = !controls?.time
    skyGrid.closest('section')!.hidden = !controls?.weather
    weatherGrid.closest('section')!.hidden = !controls?.weather

    if (wt) {
      updateTimeUI(wt, timeScale, forceInputs)
    }

    if (weather) {
      weatherLabel.textContent = weather.label
      weatherGrid.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.weather === weather.id))
      })
      skyGrid.querySelectorAll<HTMLButtonElement>('[data-rare]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.rare === weather.rare))
      })
    }

    localSection?.refresh(forceInputs || !localSection.isInputFocused())
  }

  function setChangelogOpen(next: boolean) {
    if (changelogOpen === next) return
    changelogOpen = next
    changelogModal.hidden = !changelogOpen
    if (changelogOpen) {
      opts.getControls()?.releasePointerLock?.()
      opts.onChangelogOpen?.()
    } else if (!open) {
      opts.onClose?.()
    }
  }

  function setPanelOpen(next: boolean) {
    if (open === next) return
    open = next
    clearTimeHint()
    panel.hidden = !open
    settingsBtn.setAttribute('aria-pressed', String(open))
    settingsBtn.setAttribute('aria-expanded', String(open))
    clearInterval(syncTimer)
    if (open) {
      opts.getControls()?.releasePointerLock?.()
      refreshFromWorld(true)
      syncTimer = window.setInterval(() => refreshFromWorld(false), 260)
      opts.onOpen?.()
    } else if (!changelogOpen) {
      opts.onClose?.()
    }
  }

  settingsBtn.onclick = () => setPanelOpen(!open)
  closeBtn.onclick = () => setPanelOpen(false)
  openChangelogBtn.onclick = () => {
    setPanelOpen(false)
    setChangelogOpen(true)
  }
  changelogCloseBtn.onclick = () => setChangelogOpen(false)
  changelogModal.addEventListener(
    'pointerdown',
    e => {
      if (e.target === changelogModal) setChangelogOpen(false)
    },
    { signal },
  )

  minutesInput.oninput = () => {
    const mins = clamp(Number(minutesInput.value) || 0, 0, 1439)
    minutesVal.textContent = formatMinutes(mins)
    const s = opts.getControls()?.time
    if (!s) return
    s.setWorldTime(mins)
    const wt = s.getWorldTime()
    if (wt) {
      updateTimeUI(wt, s.getTimeScale(), false)
    }
  }

  resetTimeBtn.onclick = () => {
    const s = opts.getControls()?.time
    if (!s) return
    const snap = s.resetWorldTime()
    refreshFromWorld(true)
    resetTimeBtn.classList.remove('is-spinning')
    void resetTimeBtn.offsetWidth
    resetTimeBtn.classList.add('is-spinning')
    clearTimeout(spinTimer)
    spinTimer = window.setTimeout(() => resetTimeBtn.classList.remove('is-spinning'), 480)
    if (snap) {
      const prefix = opts.getTimeline() === 'moment' ? '已恢复此刻时间' : '已恢复实时'
      opts.notice(`${prefix} · ${snap.formatted.slice(0, 5)}（${snap.phase}）`)
    }
  }

  window.addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape' && (changelogOpen || open)) {
        e.preventDefault()
        e.stopImmediatePropagation()
        if (changelogOpen) setChangelogOpen(false)
        else setPanelOpen(false)
      }
    },
    { capture: true, signal },
  )

  document.addEventListener(
    'pointerdown',
    e => {
      if (!open || changelogOpen) return
      const target = e.target as Node | null
      if (target && (panel.contains(target) || settingsBtn.contains(target) || changelogModal.contains(target))) return
      setPanelOpen(false)
    },
    { capture: true, signal },
  )

  return {
    isOpen: () => open || changelogOpen,
    close: () => {
      setChangelogOpen(false)
      setPanelOpen(false)
    },
    bindSceneWindow(target: Window, sceneSignal?: AbortSignal) {
      const bindSignal = sceneSignal ? combineSignals(signal, sceneSignal) : signal
      target.addEventListener(
        'keydown',
        e => {
          if (e.key === 'Escape' && (changelogOpen || open)) {
            e.preventDefault()
            e.stopImmediatePropagation()
            if (changelogOpen) setChangelogOpen(false)
            else setPanelOpen(false)
          }
        },
        { capture: true, signal: bindSignal },
      )
      target.addEventListener(
        'pointerdown',
        () => {
          if (changelogOpen) setChangelogOpen(false)
          if (open) setPanelOpen(false)
        },
        { capture: true, signal: bindSignal },
      )
    },
    destroy() {
      clearInterval(syncTimer)
      clearTimeout(spinTimer)
      ac.abort()
      localSection?.destroy()
      panel.remove()
      changelogModal.remove()
    },
  }
}
