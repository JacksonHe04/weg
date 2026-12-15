import type { SchoolHostHandle } from '../worlds/school'
import type { Moment, RarePhenomenonId, TimelineMode, WeatherId } from './world'
import { ChevronDown, ChevronUp, Copy, RotateCcw, SlidersHorizontal, X, renderIcon } from './icons'

export interface LocalDebugOptions {
  topbarMount: HTMLElement
  modalMount: HTMLElement
  getSchool: () => SchoolHostHandle | undefined
  getTimeline: () => TimelineMode
  getActiveMoment: () => Moment
  getMoments: () => readonly Moment[]
  showPresent: () => void
  showMoment: (moment: Moment) => void
  captureScreenshot: (opts?: { pure?: boolean }) => void
  notice: (message: string) => void
}

const WORLD_BOUNDS = {
  minX: -390,
  maxX: 210,
  minY: -8,
  maxY: 155,
  minZ: -310,
  maxZ: 210,
} as const

const WEATHER_OPTIONS: readonly { id: WeatherId; label: string }[] = [
  { id: 'sunny', label: '晴朗' },
  { id: 'partly-cloudy', label: '多云' },
  { id: 'overcast', label: '阴天' },
  { id: 'rain', label: '小雨' },
  { id: 'storm', label: '暴雨' },
  { id: 'snow', label: '大雪' },
]

const RARE_OPTIONS: readonly { id: RarePhenomenonId; label: string }[] = [
  { id: 'none', label: '常态天空' },
  { id: 'dramatic-sunset', label: '奶油晚霞' },
  { id: 'clear-milkyway', label: '璀璨银河' },
]

const TIME_SCALES: readonly { label: string; value: number | null }[] = [
  { label: '默认', value: null },
  { label: '暂停', value: 0 },
  { label: '1×', value: 1 },
  { label: '60×', value: 60 },
  { label: '300×', value: 300 },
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

export function isLocalDebugAllowed(): boolean {
  if (typeof window === 'undefined') return false
  return Boolean(import.meta.env.DEV || ['localhost', '127.0.0.1', '::1'].includes(window.location.hostname))
}

export function mountLocalDebug(opts: LocalDebugOptions): () => void {
  if (!isLocalDebugAllowed()) {
    return () => {}
  }

  const ac = new AbortController()
  const { signal } = ac

  const debugBtn = document.createElement('button')
  debugBtn.id = 'btn-debug'
  debugBtn.className = 'hud-icon-btn'
  debugBtn.type = 'button'
  debugBtn.title = '本地调试模式'
  debugBtn.setAttribute('aria-label', '本地调试模式')
  debugBtn.setAttribute('aria-pressed', 'false')
  renderIcon(debugBtn, SlidersHorizontal, 18, 1.85)
  opts.topbarMount.append(debugBtn)

  const panel = document.createElement('aside')
  panel.id = 'local-debug-panel'
  panel.className = 'local-debug-panel'
  panel.hidden = true
  panel.setAttribute('aria-label', '本地调试面板')

  panel.innerHTML = `
    <div class="ld-head">
      <div class="ld-title">
        <span class="ld-badge">LOCAL</span>
        <strong>WEG 调试台</strong>
      </div>
      <div class="ld-head-actions">
        <button type="button" class="ld-icon-btn" data-act="collapse" title="折叠/展开"></button>
        <button type="button" class="ld-icon-btn" data-act="close" title="关闭"></button>
      </div>
    </div>
    <div class="ld-body">
      <div class="ld-stats" data-el="stats">
        <span data-el="stat-perf">FPS -- · DC -- · TRI --</span>
        <span data-el="stat-zone">区域 --</span>
      </div>

      <section class="ld-sec">
        <div class="ld-sec-head">
          <span>三维瞬移 &amp; 机位</span>
          <div class="ld-inline-btns">
            <button type="button" class="ld-chip" data-act="sync-pose">同步</button>
            <button type="button" class="ld-chip ld-chip-accent" data-act="copy-pose"><span class="ld-chip-icon"></span>复制 JSON</button>
          </div>
        </div>
        <div class="ld-row">
          <select class="ld-select" data-el="landmark"></select>
          <button type="button" class="ld-btn" data-act="teleport">传送</button>
        </div>
        <div class="ld-grid-3">
          <label class="ld-field"><span>X</span><input type="number" step="0.5" min="${WORLD_BOUNDS.minX}" max="${WORLD_BOUNDS.maxX}" data-el="pose-x"></label>
          <label class="ld-field"><span>Y</span><input type="number" step="0.5" min="${WORLD_BOUNDS.minY}" max="${WORLD_BOUNDS.maxY}" data-el="pose-y"></label>
          <label class="ld-field"><span>Z</span><input type="number" step="0.5" min="${WORLD_BOUNDS.minZ}" max="${WORLD_BOUNDS.maxZ}" data-el="pose-z"></label>
          <label class="ld-field"><span>Yaw</span><input type="number" step="0.05" min="-3.1416" max="3.1416" data-el="pose-yaw"></label>
          <label class="ld-field"><span>Pitch</span><input type="number" step="0.05" min="-1.48" max="1.48" data-el="pose-pitch"></label>
          <label class="ld-field"><span>FOV</span><input type="number" step="1" min="25" max="115" data-el="pose-fov"></label>
        </div>
        <div class="ld-row ld-row-end">
          <button type="button" class="ld-btn" data-act="reset-fov" title="恢复自动 FOV"><span class="ld-btn-icon"></span>自动 FOV</button>
          <button type="button" class="ld-btn ld-btn-primary" data-act="apply-pose">瞬移到位</button>
        </div>
      </section>

      <section class="ld-sec">
        <div class="ld-sec-head"><span>移动 · 碰撞 · 视角</span></div>
        <div class="ld-toggle-grid">
          <button type="button" class="ld-toggle" data-act="noclip" aria-pressed="false">允许穿模</button>
          <button type="button" class="ld-toggle" data-act="fly" aria-pressed="false">飞行模式</button>
          <button type="button" class="ld-toggle" data-act="camera-mode" aria-pressed="false">第三视角</button>
          <button type="button" class="ld-toggle" data-act="hud-toggle" aria-pressed="false">隐藏全部 HUD</button>
        </div>
        <label class="ld-slider-row">
          <span>移动速度</span>
          <input type="range" min="0.25" max="6" step="0.25" value="1" data-el="speed">
          <output data-el="speed-val">1.00×</output>
        </label>
      </section>

      <section class="ld-sec">
        <div class="ld-sec-head"><span>天气 &amp; 天空</span></div>
        <div class="ld-pill-grid" data-el="weather-grid"></div>
        <div class="ld-pill-grid ld-pill-grid-3" data-el="rare-grid"></div>
      </section>

      <section class="ld-sec">
        <div class="ld-sec-head">
          <span>时间 &amp; 世界态</span>
          <output class="ld-clock-readout" data-el="time-readout">--:--</output>
        </div>
        <div class="ld-row">
          <input type="date" class="ld-input" data-el="date">
          <div class="ld-pill-row" data-el="scale-grid"></div>
        </div>
        <label class="ld-slider-row">
          <span>时段</span>
          <input type="range" min="0" max="1439" step="1" value="840" data-el="minutes">
          <output data-el="minutes-val">14:00</output>
        </label>
        <div class="ld-pill-row ld-moment-row" data-el="moment-grid"></div>
      </section>

      <section class="ld-sec">
        <div class="ld-sec-head"><span>角色 &amp; 截图调试</span></div>
        <div class="ld-row">
          <button type="button" class="ld-toggle" data-act="persona-present" aria-pressed="true">现世咕嘎</button>
          <button type="button" class="ld-toggle" data-act="persona-moment" aria-pressed="false">真人师生</button>
          <button type="button" class="ld-btn ld-btn-primary" data-act="pure-shot">纯净截图</button>
        </div>
      </section>
    </div>
  `

  document.body.append(panel)

  const q = <T extends HTMLElement = HTMLElement>(sel: string) => panel.querySelector<T>(sel)!
  const collapseBtn = q<HTMLButtonElement>('[data-act="collapse"]')
  const closeBtn = q<HTMLButtonElement>('[data-act="close"]')
  const copyIconSpan = q<HTMLElement>('[data-act="copy-pose"] .ld-chip-icon')
  const resetFovIconSpan = q<HTMLElement>('[data-act="reset-fov"] .ld-btn-icon')
  renderIcon(collapseBtn, ChevronUp, 15, 2)
  renderIcon(closeBtn, X, 15, 2)
  renderIcon(copyIconSpan, Copy, 12, 2)
  renderIcon(resetFovIconSpan, RotateCcw, 12, 2)

  const statPerf = q('[data-el="stat-perf"]')
  const statZone = q('[data-el="stat-zone"]')
  const landmarkSelect = q<HTMLSelectElement>('[data-el="landmark"]')
  const poseX = q<HTMLInputElement>('[data-el="pose-x"]')
  const poseY = q<HTMLInputElement>('[data-el="pose-y"]')
  const poseZ = q<HTMLInputElement>('[data-el="pose-z"]')
  const poseYaw = q<HTMLInputElement>('[data-el="pose-yaw"]')
  const posePitch = q<HTMLInputElement>('[data-el="pose-pitch"]')
  const poseFov = q<HTMLInputElement>('[data-el="pose-fov"]')
  const noclipBtn = q<HTMLButtonElement>('[data-act="noclip"]')
  const flyBtn = q<HTMLButtonElement>('[data-act="fly"]')
  const camModeBtn = q<HTMLButtonElement>('[data-act="camera-mode"]')
  const hudToggleBtn = q<HTMLButtonElement>('[data-act="hud-toggle"]')
  const speedInput = q<HTMLInputElement>('[data-el="speed"]')
  const speedVal = q<HTMLOutputElement>('[data-el="speed-val"]')
  const weatherGrid = q('[data-el="weather-grid"]')
  const rareGrid = q('[data-el="rare-grid"]')
  const dateInput = q<HTMLInputElement>('[data-el="date"]')
  const scaleGrid = q('[data-el="scale-grid"]')
  const minutesInput = q<HTMLInputElement>('[data-el="minutes"]')
  const minutesVal = q<HTMLOutputElement>('[data-el="minutes-val"]')
  const timeReadout = q<HTMLOutputElement>('[data-el="time-readout"]')
  const momentGrid = q('[data-el="moment-grid"]')
  const personaPresentBtn = q<HTMLButtonElement>('[data-act="persona-present"]')
  const personaMomentBtn = q<HTMLButtonElement>('[data-act="persona-moment"]')

  for (const w of WEATHER_OPTIONS) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'ld-pill'
    btn.dataset.weather = w.id
    btn.textContent = w.label
    btn.onclick = () => {
      const s = opts.getSchool()
      if (!s) return
      const curRare = s.getWeather()?.rare ?? 'none'
      s.setWeather(w.id, { rare: w.id === 'sunny' || w.id === 'partly-cloudy' ? curRare : 'none', immediate: true })
      refreshFromWorld(true)
      opts.notice(`调试天气 · ${w.label}`)
    }
    weatherGrid.append(btn)
  }

  for (const r of RARE_OPTIONS) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'ld-pill'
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
      opts.notice(`调试天空 · ${r.label}`)
    }
    rareGrid.append(btn)
  }

  for (const sc of TIME_SCALES) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'ld-pill'
    btn.dataset.scale = sc.value === null ? 'auto' : String(sc.value)
    btn.textContent = sc.label
    btn.onclick = () => {
      const s = opts.getSchool()
      if (!s) return
      s.setTimeScale(sc.value)
      refreshFromWorld(true)
      opts.notice(`调试时间流速 · ${sc.label}`)
    }
    scaleGrid.append(btn)
  }

  let landmarksPopulated = false
  let momentsPopulated = false
  let open = false
  let collapsed = false
  let syncTimer = 0

  function populateLandmarks() {
    if (landmarksPopulated) return
    const s = opts.getSchool()
    if (!s?.landmarks?.length) return
    landmarksPopulated = true
    landmarkSelect.replaceChildren(
      ...s.landmarks.map(lm => new Option(`${lm.shortName} · ${lm.id}`, lm.id)),
    )
  }

  function populateMoments() {
    if (momentsPopulated) return
    const list = opts.getMoments()
    if (!list.length) return
    momentsPopulated = true
    const buttons: HTMLButtonElement[] = []
    const presentBtn = document.createElement('button')
    presentBtn.type = 'button'
    presentBtn.className = 'ld-pill'
    presentBtn.dataset.timelineTarget = 'present'
    presentBtn.textContent = '现实世界'
    presentBtn.onclick = () => {
      opts.showPresent()
      setTimeout(() => refreshFromWorld(true), 80)
    }
    buttons.push(presentBtn)

    for (const m of list) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'ld-pill'
      btn.dataset.momentId = m.id
      btn.textContent = m.title.split(' · ')[0]
      btn.title = `${m.date ?? ''} ${m.title}`.trim()
      btn.onclick = () => {
        opts.showMoment(m)
        setTimeout(() => refreshFromWorld(true), 80)
      }
      buttons.push(btn)
    }
    momentGrid.replaceChildren(...buttons)
  }

  function syncPoseInputs() {
    const cam = opts.getSchool()?.getCameraState()
    if (!cam) return
    poseX.value = cam.worldPos.x.toFixed(2)
    poseY.value = cam.worldPos.y.toFixed(2)
    poseZ.value = cam.worldPos.z.toFixed(2)
    poseYaw.value = cam.yaw.toFixed(3)
    posePitch.value = cam.pitch.toFixed(3)
    poseFov.value = String(Math.round(cam.fov))
  }

  function isPoseInputFocused(): boolean {
    const activeEl = document.activeElement
    return Boolean(
      activeEl &&
        panel.contains(activeEl) &&
        (activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT'),
    )
  }

  function refreshFromWorld(forceInputs = false) {
    if (!open) return
    populateLandmarks()
    populateMoments()

    const s = opts.getSchool()
    if (!s) return
    const stats = s.getDebugStats()
    const cam = s.getCameraState()
    const weather = s.getWeather()
    const wt = s.getWorldTime()

    if (stats && cam) {
      const vehTag = stats.vehicle.mounted ? ` · 驾驶中:${stats.vehicle.label}` : ''
      statPerf.textContent = `FPS ${stats.fps} · DC ${stats.drawCalls} · TRI ${stats.triangles.toLocaleString()}`
      statZone.textContent = `${stats.zoneName} (${cam.planPos.e}, ${cam.planPos.v})${vehTag}`
      noclipBtn.setAttribute('aria-pressed', String(stats.noclip))
      personaPresentBtn.setAttribute('aria-pressed', String(stats.personaMode === 'present'))
      personaMomentBtn.setAttribute('aria-pressed', String(stats.personaMode === 'moment'))
      const scaleKey = stats.timeScale === null ? 'auto' : String(stats.timeScale)
      scaleGrid.querySelectorAll<HTMLButtonElement>('[data-scale]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.scale === scaleKey))
      })
      if (!isPoseInputFocused() || forceInputs) {
        speedInput.value = String(stats.speedMultiplier)
        speedVal.textContent = `${stats.speedMultiplier.toFixed(2)}×`
      }
    }

    if (cam) {
      flyBtn.setAttribute('aria-pressed', String(cam.fly))
      camModeBtn.setAttribute('aria-pressed', String(cam.cameraMode === 'third'))
      if (!isPoseInputFocused() || forceInputs) {
        syncPoseInputs()
      }
    }

    hudToggleBtn.setAttribute('aria-pressed', String(document.body.classList.contains('hud-hidden')))

    if (weather) {
      weatherGrid.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.weather === weather.id))
      })
      rareGrid.querySelectorAll<HTMLButtonElement>('[data-rare]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.rare === weather.rare))
      })
    }

    if (wt) {
      timeReadout.textContent = `${wt.date} ${wt.formatted} · ${wt.phase}`
      if (!isPoseInputFocused() || forceInputs) {
        const isoDate = wt.date.replaceAll('.', '-')
        if (dateInput.value !== isoDate) dateInput.value = isoDate
        const mins = Math.round(wt.minutes) % 1440
        minutesInput.value = String(mins)
        minutesVal.textContent = formatMinutes(mins)
      }
    }

    const tl = opts.getTimeline()
    const activeM = opts.getActiveMoment()
    momentGrid.querySelectorAll<HTMLButtonElement>('.ld-pill').forEach(btn => {
      if (btn.dataset.timelineTarget === 'present') {
        btn.setAttribute('aria-pressed', String(tl === 'present'))
      } else {
        btn.setAttribute('aria-pressed', String(tl === 'moment' && btn.dataset.momentId === activeM.id))
      }
    })
  }

  function setPanelOpen(next: boolean) {
    open = next
    panel.hidden = !open
    debugBtn.setAttribute('aria-pressed', String(open))
    clearInterval(syncTimer)
    if (open) {
      refreshFromWorld(true)
      syncTimer = window.setInterval(() => refreshFromWorld(false), 260)
    }
  }

  debugBtn.onclick = () => setPanelOpen(!open)
  closeBtn.onclick = () => setPanelOpen(false)
  collapseBtn.onclick = () => {
    collapsed = !collapsed
    panel.classList.toggle('collapsed', collapsed)
    renderIcon(collapseBtn, collapsed ? ChevronDown : ChevronUp, 15, 2)
  }

  q('[data-act="sync-pose"]').addEventListener('click', () => {
    syncPoseInputs()
    opts.notice('已同步当前机位')
  })

  q('[data-act="copy-pose"]').addEventListener('click', async () => {
    const s = opts.getSchool()
    const cam = s?.getCameraState()
    if (!s || !cam) return
    const wt = s.getWorldTime()
    const w = s.getWeather()
    const payload = {
      worldPos: cam.worldPos,
      planPos: cam.planPos,
      yaw: cam.yaw,
      pitch: cam.pitch,
      fov: cam.fov,
      cameraMode: cam.cameraMode ?? 'first',
      timeMinutes: wt ? +wt.minutes.toFixed(1) : undefined,
      weather: w?.id,
      rare: w?.rare,
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2))
      opts.notice('已复制当前机位 JSON')
    } catch {
      opts.notice('剪贴板受限，请在控制台查看')
    }
  })

  q('[data-act="teleport"]').addEventListener('click', () => {
    const s = opts.getSchool()
    if (!s || !landmarkSelect.value) return
    if (s.teleportTo(landmarkSelect.value)) {
      refreshFromWorld(true)
      opts.notice('已传送到地标')
    }
  })

  q('[data-act="apply-pose"]').addEventListener('click', () => {
    const s = opts.getSchool()
    if (!s) return
    const x = clamp(Number(poseX.value) || 0, WORLD_BOUNDS.minX, WORLD_BOUNDS.maxX)
    const y = clamp(Number(poseY.value) || 1.2, WORLD_BOUNDS.minY, WORLD_BOUNDS.maxY)
    const z = clamp(Number(poseZ.value) || 0, WORLD_BOUNDS.minZ, WORLD_BOUNDS.maxZ)
    const yaw = clamp(Number(poseYaw.value) || 0, -Math.PI, Math.PI)
    const pitch = clamp(Number(posePitch.value) || 0, -1.48, 1.48)
    const fovVal = Number(poseFov.value)
    const explicitFov = Number.isFinite(fovVal) ? clamp(fovVal, 25, 115) : null
    const shouldFly = y > 2.2 || s.getFlyMode() || s.isAllowNoclip()
    s.setPose(x, z, yaw, pitch, false, y, shouldFly, explicitFov)
    refreshFromWorld(true)
    opts.notice(`已瞬移至 (${x.toFixed(1)}, ${y.toFixed(1)}, ${z.toFixed(1)})`)
  })

  q('[data-act="reset-fov"]').addEventListener('click', () => {
    opts.getSchool()?.setFovOverride(null)
    refreshFromWorld(true)
    opts.notice('已恢复自动 FOV')
  })

  noclipBtn.onclick = () => {
    const s = opts.getSchool()
    if (!s) return
    const next = !s.isAllowNoclip()
    s.setAllowNoclip(next)
    if (next && !s.getFlyMode()) s.setFlyMode(true)
    refreshFromWorld(true)
    opts.notice(next ? '允许穿模（No-clip）已开启' : '已恢复 3D 物理碰撞')
  }

  flyBtn.onclick = () => {
    const s = opts.getSchool()
    if (!s) return
    s.setFlyMode(!s.getFlyMode())
    refreshFromWorld(true)
  }

  camModeBtn.onclick = () => {
    const s = opts.getSchool()
    if (!s) return
    s.toggleCameraMode()
    refreshFromWorld(true)
  }

  hudToggleBtn.onclick = () => {
    const nextHidden = !document.body.classList.contains('hud-hidden')
    document.body.classList.toggle('hud-hidden', nextHidden)
    hudToggleBtn.setAttribute('aria-pressed', String(nextHidden))
    if (nextHidden) {
      opts.notice('已隐藏全部 HUD · 按 H 恢复')
    }
  }

  speedInput.oninput = () => {
    const val = clamp(Number(speedInput.value) || 1, 0.25, 6)
    speedVal.textContent = `${val.toFixed(2)}×`
    opts.getSchool()?.setSpeedMultiplier(val)
  }

  dateInput.onchange = () => {
    const s = opts.getSchool()
    if (!s || !dateInput.value) return
    const parts = dateInput.value.split('-').map(Number)
    if (parts.length !== 3 || parts.some(n => !Number.isFinite(n))) return
    const mins = s.getWorldTime()?.minutes ?? 840
    const epochMs = Date.UTC(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0) + mins * 60_000
    s.setWorldEpochMs(epochMs)
    refreshFromWorld(true)
  }

  minutesInput.oninput = () => {
    const mins = clamp(Number(minutesInput.value) || 0, 0, 1439)
    minutesVal.textContent = formatMinutes(mins)
    opts.getSchool()?.setWorldTime(mins)
    const wt = opts.getSchool()?.getWorldTime()
    if (wt) timeReadout.textContent = `${wt.date} ${wt.formatted} · ${wt.phase}`
  }

  personaPresentBtn.onclick = () => {
    opts.getSchool()?.setPersonaMode('present')
    refreshFromWorld(true)
    opts.notice('已强制切换：全员咕嘎')
  }

  personaMomentBtn.onclick = () => {
    opts.getSchool()?.setPersonaMode('moment')
    refreshFromWorld(true)
    opts.notice('已强制切换：真人师生')
  }

  q('[data-act="pure-shot"]').addEventListener('click', () => {
    opts.captureScreenshot({ pure: true })
  })

  // Global KeyH restores/toggles HUD when local debug is active (useful after hiding all HUD for pure screenshots).
  window.addEventListener(
    'keydown',
    e => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.code !== 'KeyH') return
      const target = e.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]')) return
      if (!document.body.classList.contains('hud-hidden') && !open) return
      const nextHidden = !document.body.classList.contains('hud-hidden')
      document.body.classList.toggle('hud-hidden', nextHidden)
      hudToggleBtn.setAttribute('aria-pressed', String(nextHidden))
    },
    { signal },
  )

  return () => {
    clearInterval(syncTimer)
    ac.abort()
    debugBtn.remove()
    panel.remove()
  }
}
