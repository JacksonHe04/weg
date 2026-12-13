import type { Host, LoadProgress, Moment, Stage } from '../../platform/world'
import { createCampusMapUI, type CampusMapController } from '../../classroom/campusMap'
import { CAMPUS_LANDMARKS } from '../../classroom/landmarks'
import type { WorldTimeSnapshot } from '../../classroom/worldTime'

export interface SchoolPose {
  e: number
  v: number
  heading: number
  ready: boolean
}

export interface School extends Stage {
  enter(moment: Moment, options?: { opening: boolean, painted(): void }): void
  playOpening(context?: AudioContext): void
  snapshot(): { pose: [number, number, number, number, boolean], doors: string[], lamp: boolean, time?: number }
  restore(state: ReturnType<School['snapshot']>): void
  getWorldTime(): WorldTimeSnapshot
  setWorldTime(minutes: number): void
  cycleWorldTime(): WorldTimeSnapshot
  teleportTo(landmarkId: string): boolean
  getPlayerMapPose(): SchoolPose
  setPaused(paused: boolean): void
}

export interface SchoolHostHandle {
  getWorldTime(): WorldTimeSnapshot | undefined
  setWorldTime(minutes: number): void
  cycleWorldTime(): WorldTimeSnapshot | undefined
  teleportTo(landmarkId: string): boolean
  getPlayerMapPose(): SchoolPose | undefined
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

type Snapshot = ReturnType<School['snapshot']>
const memory = new Map<string, Snapshot>()
function recall(id: string) {
  if (memory.has(id)) return memory.get(id)
  try {
    const data: Snapshot = JSON.parse(sessionStorage.getItem('weg.school.' + id) || 'null')
    if (Array.isArray(data?.pose) && data.pose.length === 5 && data.pose.slice(0, 4).every(Number.isFinite)
        && typeof data.pose[4] === 'boolean' && Array.isArray(data.doors) && typeof data.lamp === 'boolean') return data
  } catch { /* Optional tab-local resume */ }
}

export function mount(host: Host): Stage {
  const preloaded = host.root.querySelector<HTMLIFrameElement>('iframe[data-preload]')
  const frame = preloaded ?? document.createElement('iframe')
  frame.title = '青阳中学 · 602'
  if (!preloaded) frame.src = '/school/'
  frame.removeAttribute('data-preload')
  let current: Moment
  let school: School | undefined
  let drawn: Moment | undefined
  let opening = host.opening
  let listening = false
  let hudRaf = 0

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

  const handleCycleClock = () => {
    if (!school) return
    const snap = school.cycleWorldTime()
    host.hud.setClock(snap.formatted, snap.phase, handleCycleClock)
    mapUI.updateClockText(snap.formatted, snap.phase)
    host.notice(`校园时间 · ${snap.formatted}（${snap.phase}）`)
    refocus()
  }

  const syncHud = () => {
    hudRaf = requestAnimationFrame(syncHud)
    if (!school) return
    const time = school.getWorldTime()
    host.hud.setClock(time.formatted, time.phase, handleCycleClock)
    mapUI.updateClockText(time.formatted, time.phase)
    const pose = school.getPlayerMapPose()
    host.hud.setHasMinimap(pose.ready)
    mapUI.setVisible(pose.ready)
    mapUI.updatePlayer(pose.e, pose.v, pose.heading)
  }

  window.__school = {
    getWorldTime: () => school?.getWorldTime(),
    setWorldTime: minutes => school?.setWorldTime(minutes),
    cycleWorldTime: () => school?.cycleWorldTime(),
    teleportTo: id => (school ? school.teleportTo(id) : false),
    getPlayerMapPose: () => school?.getPlayerMapPose(),
    openMap: () => mapUI.openModal(),
    closeMap: () => mapUI.closeModal(),
    isMapOpen: () => mapUI.isModalOpen(),
    landmarks: CAMPUS_LANDMARKS,
  }

  function save() {
    if (!school || drawn !== current) return
    const state = school.snapshot()
    memory.set(current.id, state)
    try { sessionStorage.setItem('weg.school.' + current.id, JSON.stringify(state)) } catch { /* In memory only */ }
  }
  function apply() {
    if (!school) return
    const item = current
    const state = recall(item.id)
    const introduce = opening && item.id === 'after-pe' && !state
    opening = false
    drawn = undefined
    school.enter(item, {
      opening: introduce,
      painted() {
        if (host.signal.aborted) return
        drawn = item
        host.ready(() => {
          if (introduce) school?.playOpening(host.takeOpeningAudio())
          refocus()
        })
      },
    })
    if (state) school.restore(state)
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
    if ((event.target as Element).closest('nav, dialog')) refocus()
  }, { signal: host.signal })
  document.querySelector('dialog')?.addEventListener('close', refocus, { signal: host.signal })
  if (preloaded) listen()
  else host.root.append(frame)
  return {
    enter(item) {
      if (current === item) return
      mapUI.closeModal()
      save()
      if (current) opening = false
      current = item
      apply()
    },
    dispose() {
      cancelAnimationFrame(hudRaf)
      hudRaf = 0
      mapUI.dispose()
      host.hud.setHasMinimap(false)
      host.hud.clearClock()
      host.hud.setMapModalOpen(false)
      if (window.__school) window.__school = undefined
      save()
      frame.onload = null
      school?.dispose()
      frame.remove()
    },
  }
}
