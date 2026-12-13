import type { Host, LoadProgress, Moment, MovementModes, Stage, TimelineMode } from '../../platform/world'
import { createCampusMapUI, type CampusMapController } from '../../classroom/campusMap'
import type { CameraStateSnapshot } from '../../classroom/controls'
import { CAMPUS_LANDMARKS } from '../../classroom/landmarks'
import type { WorldTimeSnapshot } from '../../classroom/worldTime'

export interface SchoolPose {
  e: number
  v: number
  heading: number
  ready: boolean
}

export interface School extends Stage {
  enter(
    moment: Moment,
    options?: { timeline?: TimelineMode; opening?: boolean; painted?: () => void },
  ): void
  playOpening(context?: AudioContext): void
  getWorldTime(): WorldTimeSnapshot
  setWorldTime(minutes: number): void
  cycleWorldTime(): WorldTimeSnapshot
  teleportTo(landmarkId: string): boolean
  getPlayerMapPose(): SchoolPose
  getCameraState(): CameraStateSnapshot
  setFlyMode(on: boolean): void
  getFlyMode(): boolean
  setBoostMode(on: boolean): void
  getBoostMode(): boolean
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
  cycleWorldTime(): WorldTimeSnapshot | undefined
  teleportTo(landmarkId: string): boolean
  getPlayerMapPose(): SchoolPose | undefined
  getCameraState(): CameraStateSnapshot | undefined
  setFlyMode(on: boolean): void
  getFlyMode(): boolean
  setBoostMode(on: boolean): void
  getBoostMode(): boolean
  getMovementModes(): MovementModes | undefined
  sitDown(): void
  standUp(): void
  toggleMute(): boolean
  getTimeline(): TimelineMode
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
  if (!preloaded) frame.src = '/school/'
  frame.removeAttribute('data-preload')
  let current: Moment | undefined
  let currentTimeline: TimelineMode = 'present'
  let school: School | undefined
  let initialPageEntry = host.opening || new URLSearchParams(location.search).get('opening') !== '0'
  let listening = false
  let hudRaf = 0
  let unsubSchoolModes: (() => void) | undefined
  const modeListeners = new Set<(state: MovementModes) => void>()

  const notifyModeListeners = (state: MovementModes) => {
    host.hud.setMovementModes?.(state)
    for (const cb of modeListeners) {
      try {
        cb(state)
      } catch {
        /* ignore subscriber error */
      }
    }
  }

  const refocus = () => {
    if (school && !host.root.inert && !document.querySelector('dialog[open]') && !mapUI.isModalOpen()) {
      frame.contentWindow?.focus()
    }
  }

  const mapUI: CampusMapController = createCampusMapUI({
    minimapMount: host.hud.minimapMount,
    modalMount: host.hud.modalMount,
    onTeleport(landmark) {
      if (!school) return
      if (school.teleportTo(landmark.id)) {
        host.notice('已前往 · ' + landmark.shortName)
        const pose = school.getPlayerMapPose()
        mapUI.updatePlayer(pose.e, pose.v, pose.heading)
      }
      refocus()
    },
    onToggleModal(open) {
      host.hud.setMapModalOpen(open)
      school?.setPaused(open)
      if (!open) refocus()
    },
  })
  host.hud.setHasMinimap(false)
  host.hud.setControlsReady?.(false)

  const handleCycleClock = () => {
    if (!school) return
    const snap = school.cycleWorldTime()
    host.hud.setClock(snap.formatted, snap.phase, handleCycleClock, {
      date: snap.date,
      shortDate: snap.shortDate,
      timeline: currentTimeline,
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
    })
    mapUI.updateClockText(time.formatted, time.phase)
    const pose = school.getPlayerMapPose()
    host.hud.setHasMinimap(pose.ready)
    host.hud.setControlsReady?.(pose.ready)
    mapUI.setVisible(pose.ready)
    mapUI.updatePlayer(pose.e, pose.v, pose.heading)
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
  const getMovementModes = (): MovementModes =>
    school?.getMovementModes() ?? { fly: false, boost: false, seated: true, muted: false }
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

  window.__school = {
    getWorldTime: () => school?.getWorldTime(),
    setWorldTime: minutes => school?.setWorldTime(minutes),
    cycleWorldTime: () => school?.cycleWorldTime(),
    teleportTo: id => (school ? school.teleportTo(id) : false),
    getPlayerMapPose: () => school?.getPlayerMapPose(),
    getCameraState: () => school?.getCameraState(),
    setFlyMode,
    getFlyMode,
    setBoostMode,
    getBoostMode,
    getMovementModes: () => school?.getMovementModes(),
    sitDown,
    standUp,
    toggleMute,
    getTimeline: () => currentTimeline,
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
      painted() {
        if (host.signal.aborted) return
        host.ready(() => {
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
    const fail = () => host.fail('无法加载 602 教室，请检查 WebGL 支持后重试')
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
    if ((event.target as Element).closest('nav, dialog, #hud-toolbar, #world-clock')) refocus()
  }, { signal: host.signal })
  document.querySelector('dialog')?.addEventListener('close', refocus, { signal: host.signal })
  if (preloaded) listen()
  else host.root.append(frame)

  return {
    enter(item, options) {
      const nextTimeline: TimelineMode = options?.timeline ?? 'present'
      if (current === item && currentTimeline === nextTimeline) return
      mapUI.closeModal()
      if (current) initialPageEntry = false
      current = item
      currentTimeline = nextTimeline
      apply()
    },
    setFlyMode,
    getFlyMode,
    setBoostMode,
    getBoostMode,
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
      modeListeners.clear()
      mapUI.dispose()
      host.hud.setHasMinimap(false)
      host.hud.setControlsReady?.(false)
      host.hud.clearClock()
      host.hud.setMapModalOpen(false)
      if (window.__school) window.__school = undefined
      frame.onload = null
      school?.dispose()
      frame.remove()
    },
  }
}
