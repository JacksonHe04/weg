import type {
  CameraMode,
  Host,
  LoadProgress,
  Moment,
  MovementModes,
  Stage,
  TimelineExitReason,
  TimelineMode,
} from '../../platform/world'
import type { WorldPersonaMode } from './characters/characterRoster'
import { schoolMap } from './campus/map'
import type { CameraStateSnapshot } from './interactions/controls'
import { CAMPUS_LANDMARKS } from './campus/landmarks'
import type { WorldTimeSnapshot } from './environment/worldTime'
import type { WeatherId, WeatherSetOptions, WeatherSnapshot } from './environment/weather'

export interface SchoolDebugStats {
  fps: number
  drawCalls: number
  triangles: number
  geometries: number
  textures: number
  personaMode: WorldPersonaMode
  timeScale: number | null
  noclip: boolean
  speedMultiplier: number
  zoneName: string
  vehicle: { mounted: boolean; kind?: string; label?: string; speed?: number }
}

export interface SchoolPose {
  e: number
  v: number
  heading: number
  ready: boolean
}

export interface MomentProgressSnapshot {
  timeline: TimelineMode
  momentId: string
  elapsedMinutes: number
  timeWindowMinutes: number | null
  insideSpace: boolean
  fastForwarding: boolean
  fastForwardProgress: number
}

export interface School extends Stage {
  enter(
    moment: Moment,
    options?: { timeline?: TimelineMode; opening?: boolean; holdFrame?: boolean; painted?: () => void },
  ): void
  releaseFrame(): void
  playOpening(context?: AudioContext): void
  returnToPresent(): void
  onTimelineChange(cb: (timeline: TimelineMode, reason?: TimelineExitReason) => void): () => void
  onLandmarkArrival(cb: (name: string, subtitle?: string) => void): () => void
  getMomentProgress(): MomentProgressSnapshot
  getWorldTime(): WorldTimeSnapshot
  setWorldTime(minutes: number): void
  cycleWorldTime(): WorldTimeSnapshot
  getWeather(): WeatherSnapshot
  setWeather(id: WeatherId, options?: WeatherSetOptions): WeatherSnapshot
  teleportTo(landmarkId: string): boolean
  getPlayerMapPose(): SchoolPose
  getCameraState(): CameraStateSnapshot
  setFlyMode(on: boolean): void
  getFlyMode(): boolean
  setBoostMode(on: boolean): void
  getBoostMode(): boolean
  getCameraMode(): CameraMode
  setCameraMode(mode: CameraMode): void
  toggleCameraMode(): CameraMode
  captureScreenshot(): string | null
  setPose(
    x: number,
    z: number,
    yaw: number,
    pitch: number,
    seated?: boolean,
    explicitEyeY?: number,
    explicitFly?: boolean,
    explicitFov?: number | null,
  ): void
  setFovOverride(fov: number | null): void
  setAllowNoclip(enabled: boolean): void
  isAllowNoclip(): boolean
  setSpeedMultiplier(multiplier: number): void
  getSpeedMultiplier(): number
  setWorldEpochMs(epochMs: number): void
  setTimeScale(scale: number | null): void
  getTimeScale(): number | null
  resetWorldTime(): WorldTimeSnapshot
  setPersonaMode(mode: WorldPersonaMode): void
  getPersonaMode(): WorldPersonaMode
  getDebugStats(): SchoolDebugStats
  getVehicles(): readonly { id: string; kind: string; label: string; x: number; y: number; z: number }[]
  landToGround(): void
  enterOverview(): void
  getMovementModes(): MovementModes
  onMovementModeChange(cb: (state: MovementModes) => void): () => void
  sitDown(): void
  standUp(): void
  toggleMute(): boolean
  setPaused(paused: boolean): void
}

export interface SchoolHostHandle {
  getWorldTime(): WorldTimeSnapshot | undefined
  setWorldTime(minutes: number): void
  setWorldEpochMs(epochMs: number): void
  setTimeScale(scale: number | null): void
  getTimeScale(): number | null
  resetWorldTime(): WorldTimeSnapshot | undefined
  releasePointerLock(): void
  cycleWorldTime(): WorldTimeSnapshot | undefined
  getWeather(): WeatherSnapshot | undefined
  setWeather(id: WeatherId, options?: WeatherSetOptions): WeatherSnapshot | undefined
  teleportTo(landmarkId: string): boolean
  getPlayerMapPose(): SchoolPose | undefined
  getCameraState(): CameraStateSnapshot | undefined
  setPose(
    x: number,
    z: number,
    yaw: number,
    pitch: number,
    seated?: boolean,
    explicitEyeY?: number,
    explicitFly?: boolean,
    explicitFov?: number | null,
  ): void
  setFovOverride(fov: number | null): void
  setFlyMode(on: boolean): void
  getFlyMode(): boolean
  setBoostMode(on: boolean): void
  getBoostMode(): boolean
  getCameraMode(): CameraMode
  setCameraMode(mode: CameraMode): void
  toggleCameraMode(): CameraMode
  captureScreenshot(): string | null
  setAllowNoclip(enabled: boolean): void
  isAllowNoclip(): boolean
  setSpeedMultiplier(multiplier: number): void
  getSpeedMultiplier(): number
  setPersonaMode(mode: WorldPersonaMode): void
  getPersonaMode(): WorldPersonaMode | undefined
  getDebugStats(): SchoolDebugStats | undefined
  getVehicles(): readonly { id: string; kind: string; label: string; x: number; y: number; z: number }[]
  landToGround(): void
  enterOverview(): void
  getMovementModes(): MovementModes | undefined
  sitDown(): void
  standUp(): void
  toggleMute(): boolean
  getTimeline(): TimelineMode
  returnToPresent(): void
  getMomentProgress(): MomentProgressSnapshot | undefined
  openMap(): void
  closeMap(): void
  isMapOpen(): boolean
  landmarks: typeof CAMPUS_LANDMARKS
}

declare global {
  interface Window {
    school?: School
    schoolProgress?: LoadProgress
    __school?: SchoolHostHandle
  }
}

export function mount(host: Host): Stage {
  const preloaded = host.root.querySelector<HTMLIFrameElement>('iframe[data-preload]')
  const frame = preloaded ?? document.createElement('iframe')
  frame.title = '青阳中学 · 602'
  if (document.documentElement.dataset.qq || document.documentElement.dataset.serial) frame.dataset.compact = 'true'
  if (!preloaded) frame.src = '/school/'
  frame.removeAttribute('data-preload')
  let current: Moment | undefined
  let currentTimeline: TimelineMode = 'present'
  let school: School | undefined
  let initialPageEntry = host.opening || new URLSearchParams(location.search).get('opening') !== '0'
  let listening = false
  let hudRaf = 0
  let unsubSchoolModes: (() => void) | undefined
  let unsubSchoolTimeline: (() => void) | undefined
  let unsubSchoolArrival: (() => void) | undefined
  const modeListeners = new Set<(state: MovementModes) => void>()
  const timelineListeners = new Set<(timeline: TimelineMode, reason?: TimelineExitReason) => void>()

  const notifyModeListeners = (state: MovementModes) => {
    for (const cb of modeListeners) {
      try {
        cb(state)
      } catch {
        /* ignore subscriber error */
      }
    }
  }

  const notifyTimelineListeners = (next: TimelineMode, reason?: TimelineExitReason) => {
    currentTimeline = next
    for (const cb of timelineListeners) {
      try {
        cb(next, reason)
      } catch {
        /* ignore subscriber error */
      }
    }
  }

  const refocus = () => {
    const settingsPanel = document.getElementById('settings-panel')
    if (
      school &&
      !host.root.inert &&
      !mapUI.isModalOpen() &&
      !(settingsPanel && !settingsPanel.hidden)
    ) {
      frame.contentWindow?.focus()
    }
  }

  const mapUI = host.hud.mountMap({
    model: schoolMap,
    onTeleport(landmark) {
      if (!school) return
      if (school.teleportTo(landmark.id)) {
        host.notice('已前往 · ' + landmark.shortName)
        const pose = school.getPlayerMapPose()
        mapUI.updatePlayer(pose.e, pose.v, pose.heading)
      }
    },
    onToggleModal(open) {
      host.hud.setMapModalOpen(open)
      school?.setPaused(open)
      if (!open && !host.signal.aborted) refocus()
    },
  })
  mapUI.setVisible(false)
  host.hud.setHasMinimap(false)
  host.hud.setControlsReady?.(false)

  const handleCycleClock = () => {
    if (!school || currentTimeline === 'returning') return
    const snap = school.cycleWorldTime()
    host.hud.setClock(snap.formatted, snap.phase, handleCycleClock, {
      date: snap.date,
      shortDate: snap.shortDate,
      timeline: currentTimeline,
      fastForwarding: false,
    })
    mapUI.updateClockText(snap.formatted, snap.phase)
    host.notice(`校园时间 · ${snap.date} ${snap.formatted}（${snap.phase}）`)
    refocus()
  }

  const syncHud = () => {
    hudRaf = requestAnimationFrame(syncHud)
    if (!school) return
    const time = school.getWorldTime()
    host.hud.setClock(time.formatted, time.phase, handleCycleClock, {
      date: time.date,
      shortDate: time.shortDate,
      timeline: currentTimeline,
      fastForwarding: currentTimeline === 'returning',
    })
    mapUI.updateClockText(time.formatted, time.phase)
    const pose = school.getPlayerMapPose()
    host.hud.setHasMinimap(pose.ready)
    host.hud.setControlsReady?.(pose.ready)
    mapUI.setVisible(pose.ready)
    mapUI.updatePlayer(pose.e, pose.v, pose.heading)
  }

  const returnToPresent = () => {
    school?.returnToPresent()
    refocus()
  }
  const setFlyMode = (on: boolean) => {
    school?.setFlyMode(on)
    refocus()
  }
  const getFlyMode = () => school?.getFlyMode() ?? false
  const setBoostMode = (on: boolean) => {
    school?.setBoostMode(on)
    refocus()
  }
  const getBoostMode = () => school?.getBoostMode() ?? false
  const landToGround = () => {
    school?.landToGround()
    refocus()
  }
  const enterOverview = () => {
    school?.enterOverview()
    refocus()
  }
  const getMovementModes = (): MovementModes =>
    school?.getMovementModes() ?? { fly: false, boost: false, seated: true, muted: false, airborne: false }
  const getCameraMode = (): CameraMode => school?.getCameraMode() ?? 'first'
  const setCameraMode = (mode: CameraMode) => {
    school?.setCameraMode(mode)
    refocus()
  }
  const toggleCameraMode = (): CameraMode => {
    const next = school?.toggleCameraMode() ?? 'first'
    refocus()
    return next
  }
  const captureScreenshot = (): string | null => school?.captureScreenshot() ?? null
  const sitDown = () => {
    school?.sitDown()
    refocus()
  }
  const standUp = () => {
    school?.standUp()
    refocus()
  }
  const toggleMute = () => {
    const muted = school ? school.toggleMute() : false
    refocus()
    return muted
  }

  const controls: SchoolHostHandle = window.__school = {
    getWorldTime: () => school?.getWorldTime(),
    setWorldTime: minutes => school?.setWorldTime(minutes),
    setWorldEpochMs: epochMs => school?.setWorldEpochMs(epochMs),
    setTimeScale: scale => school?.setTimeScale(scale),
    getTimeScale: () => school?.getTimeScale() ?? null,
    resetWorldTime: () => school?.resetWorldTime(),
    releasePointerLock: () => {
      try {
        if (document.pointerLockElement) document.exitPointerLock?.()
        if (frame.contentDocument?.pointerLockElement) frame.contentDocument.exitPointerLock?.()
      } catch {
        /* ignore pointer lock exit restrictions */
      }
    },
    cycleWorldTime: () => school?.cycleWorldTime(),
    getWeather: () => school?.getWeather(),
    setWeather: (id, options) => school?.setWeather(id, options),
    teleportTo: id => !host.signal.aborted && !!school?.teleportTo(id),
    getPlayerMapPose: () => school?.getPlayerMapPose(),
    getCameraState: () => school?.getCameraState(),
    setPose: (x, z, yaw, pitch, seated, explicitEyeY, explicitFly, explicitFov) =>
      school?.setPose(x, z, yaw, pitch, seated, explicitEyeY, explicitFly, explicitFov),
    setFovOverride: fov => school?.setFovOverride(fov),
    setFlyMode,
    getFlyMode,
    setBoostMode,
    getBoostMode,
    getCameraMode,
    setCameraMode,
    toggleCameraMode,
    captureScreenshot,
    setAllowNoclip: enabled => school?.setAllowNoclip(enabled),
    isAllowNoclip: () => school?.isAllowNoclip() ?? false,
    setSpeedMultiplier: mult => school?.setSpeedMultiplier(mult),
    getSpeedMultiplier: () => school?.getSpeedMultiplier() ?? 1,
    setPersonaMode: mode => school?.setPersonaMode(mode),
    getPersonaMode: () => school?.getPersonaMode(),
    getDebugStats: () => school?.getDebugStats(),
    getVehicles: () => school?.getVehicles() ?? [],
    landToGround,
    enterOverview,
    getMovementModes: () => school?.getMovementModes(),
    sitDown,
    standUp,
    toggleMute,
    getTimeline: () => currentTimeline,
    returnToPresent,
    getMomentProgress: () => school?.getMomentProgress(),
    openMap: () => mapUI.openModal(),
    closeMap: () => mapUI.closeModal(),
    isMapOpen: () => mapUI.isModalOpen(),
    landmarks: CAMPUS_LANDMARKS,
  }

  function apply() {
    if (!school || !current) return
    const item = current
    const timeline = currentTimeline
    const disableOpening = new URLSearchParams(location.search).get('opening') === '0'
    const introduce = initialPageEntry && !disableOpening
    initialPageEntry = false
    school.enter(item, {
      timeline,
      opening: introduce,
      holdFrame: !!document.documentElement.dataset.welcome,
      painted() {
        if (host.signal.aborted) return
        host.ready(() => {
          school?.releaseFrame()
          if (introduce) school?.playOpening(host.takeOpeningAudio())
          refocus()
        })
      },
    })
    notifyModeListeners(getMovementModes())
    refocus()
  }

  function listen() {
    const { signal } = host
    const view = frame.contentWindow
    if (!view || signal.aborted || listening) return
    const fail = () => {
      const code = frame.contentDocument?.body?.dataset.failureCode
      const message = code === 'webgl2' ? '此浏览器无法启动 WebGL 2，请换用系统浏览器'
        : code === 'context_lost' ? '图形资源已释放，请关闭其他页面后重试'
        : code === 'module' ? '校园程序下载失败，请检查网络后重试'
        : '校园场景加载失败，请重试'
      host.fail(message)
    }
    try {
      if (!view.document.body || view.location.pathname !== '/school/') return
      listening = true
      host.bindInput(view)
      const progress = () => { if (view.schoolProgress) host.progress(view.schoolProgress) }
      const connect = () => {
        if (signal.aborted || school) return
        school = view.school
        if (school) {
          unsubSchoolModes?.()
          unsubSchoolModes = school.onMovementModeChange(notifyModeListeners)
          unsubSchoolTimeline?.()
          unsubSchoolTimeline = school.onTimelineChange(notifyTimelineListeners)
          unsubSchoolArrival?.()
          unsubSchoolArrival = school.onLandmarkArrival((name, subtitle) => {
            host.hud.showLandmarkArrival?.(name, subtitle)
          })
          notifyModeListeners(school.getMovementModes())
          if (!hudRaf) hudRaf = requestAnimationFrame(syncHud)
          if (current) apply()
        } else fail()
      }
      view.addEventListener('school-failed', fail, { signal })
      view.addEventListener('school-progress', progress, { signal })
      progress()
      if (view.school || view.document.body.dataset.failed) connect()
      else view.addEventListener('school-ready', connect, { once: true, signal })
    } catch {
      fail()
    }
  }
  frame.onload = listen
  // Return WASD and E to the scene after using the platform HUD.
  window.addEventListener('click', event => {
    if ((event.target as Element).closest('nav, #hud-toolbar, #world-clock')) refocus()
  }, { signal: host.signal })
  if (preloaded) listen()
  else host.root.append(frame)

  return {
    time: controls,
    weather: controls,
    map: {
      model: schoolMap,
      openMap: controls.openMap,
      closeMap: controls.closeMap,
      isMapOpen: controls.isMapOpen,
      teleportTo: controls.teleportTo,
    },
    releasePointerLock: controls.releasePointerLock,
    enter(item, options) {
      const nextTimeline: TimelineMode = options?.timeline ?? 'present'
      if (current === item && currentTimeline === nextTimeline && nextTimeline !== 'returning') return
      mapUI.closeModal()
      if (current) initialPageEntry = false
      current = item
      currentTimeline = nextTimeline
      apply()
    },
    returnToPresent,
    onTimelineChange(cb) {
      timelineListeners.add(cb)
      return () => {
        timelineListeners.delete(cb)
      }
    },
    setFlyMode,
    getFlyMode,
    setBoostMode,
    getBoostMode,
    getCameraMode,
    setCameraMode,
    toggleCameraMode,
    captureScreenshot,
    landToGround,
    enterOverview,
    getMovementModes,
    onMovementModeChange(cb) {
      modeListeners.add(cb)
      return () => {
        modeListeners.delete(cb)
      }
    },
    sitDown,
    standUp,
    toggleMute,
    dispose() {
      cancelAnimationFrame(hudRaf)
      hudRaf = 0
      unsubSchoolModes?.()
      unsubSchoolModes = undefined
      unsubSchoolTimeline?.()
      unsubSchoolTimeline = undefined
      unsubSchoolArrival?.()
      unsubSchoolArrival = undefined
      modeListeners.clear()
      timelineListeners.clear()
      host.hud.setHasMinimap(false)
      host.hud.setControlsReady?.(false)
      host.hud.clearClock()
      host.hud.setMapModalOpen(false)
      if (window.__school === controls) window.__school = undefined
      frame.onload = null
      // A retained host callback must not keep the old renderer reachable.
      const previous = school
      school = undefined
      current = undefined
      try { previous?.dispose() } finally { frame.remove() }
    },
  }
}
