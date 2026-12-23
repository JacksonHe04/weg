import type { ClockMeta, Host, HostHud, LoadProgress, Moment, MovementModes, Stage, TimelineMode, World } from '../world.ts'
import { getCapabilities } from '../world/capabilities.ts'
import { createChannel, sameFields, select } from './snapshot.ts'

export const initialMovement: Readonly<MovementModes> = Object.freeze({
  fly: false, boost: false, seated: true, muted: false, airborne: false, cameraMode: 'first',
})

interface ClockDisplay extends ClockMeta {
  formatted: string
  phase: string
}

interface Presentation extends Omit<Host, 'signal' | 'bindInput' | 'ready'> {
  bindInput(target: Window, signal: AbortSignal): void
  ready(revealed: (() => void) | undefined, signal: AbortSignal): void | Promise<void>
}

interface Session {
  controller: AbortController
  view: Presentation
  moment: Moment
  timeline: TimelineMode
  stage?: Stage
  stopMovement?: () => void
  stopTimeline?: () => void
}

/** One active world per host. The platform, not the UI tree, owns its lifetime. */
export function createWorldSession(timeoutMs = 30_000) {
  let active: Session | undefined
  const movement = createChannel(initialMovement)
  const timeline = createChannel<TimelineMode>('present')
  const clock = createChannel<Readonly<ClockDisplay> | undefined>(undefined)
  const progress = createChannel<Readonly<LoadProgress> | undefined>(undefined)
  const minimap = createChannel(false)
  const controlsReady = createChannel(false)
  const capabilities = createChannel(Object.freeze(getCapabilities(undefined, false, false)))

  function updateCapabilities() {
    const next = getCapabilities(active?.stage, controlsReady.read.getSnapshot(), minimap.read.getSnapshot())
    if (!sameFields(capabilities.read.getSnapshot(), next)) capabilities.publish(Object.freeze(next))
  }

  function confirmMovement(current: Session, state: MovementModes) {
    if (current !== active || sameFields(movement.read.getSnapshot(), state)) return
    const next = Object.freeze({ ...state })
    movement.publish(next)
    current.view.hud.setMovementModes?.(next)
  }

  function refreshMovement() {
    const current = active
    const state = current?.stage?.getMovementModes?.()
    if (current && state) confirmMovement(current, state)
  }

  const mute = {
    ...select(movement.read, state => state.muted),
    toggle() {
      const current = active
      const stage = current?.stage
      if (!current || !stage?.toggleMute || capabilities.read.getSnapshot().mute !== 'ready') return
      try {
        const muted = stage.toggleMute()
        if (current !== active) return
        confirmMovement(current, stage.getMovementModes?.() ?? { ...movement.read.getSnapshot(), muted })
        return mute.getSnapshot()
      } catch {
        if (current === active) current.view.notice('声音切换失败，请重试')
      }
    },
  }

  function leave() {
    const current = active
    if (!current) return
    active = undefined
    const { stage, stopMovement, stopTimeline } = current
    current.stage = undefined
    current.stopMovement = undefined
    current.stopTimeline = undefined
    current.controller.abort()
    stopMovement?.()
    stopTimeline?.()
    stage?.dispose()
    movement.reset()
    timeline.reset()
    clock.reset()
    progress.reset()
    minimap.reset()
    controlsReady.reset()
    capabilities.reset()
  }

  function enter(moment: Moment, mode: TimelineMode) {
    if (!active) return
    // A new selection while the adapter loads replaces the pending destination.
    active.moment = moment
    active.timeline = mode
    timeline.publish(mode)
    active.stage?.enter(moment, { timeline: mode })
  }

  async function start(world: World, moment: Moment, mode: TimelineMode, view: Presentation) {
    leave()
    const controller = new AbortController()
    const { signal } = controller
    const current: Session = { controller, view, moment, timeline: mode }
    active = current
    timeline.publish(mode)
    const deadline = setTimeout(() => fail('场景加载超时，请重试'), timeoutMs)
    signal.addEventListener('abort', () => clearTimeout(deadline), { once: true })
    let ready = false
    let announcedControls = false
    let cycle: (() => void) | undefined
    let pendingMovement: MovementModes | undefined
    let pendingTimeline: Parameters<NonNullable<HostHud['setTimeline']>> | undefined

    function fail(message: string) {
      if (signal.aborted) return
      try {
        // Allow the presentation to read timing and asset data before teardown.
        view.fail(message)
      } finally {
        if (active === current) leave()
      }
    }

    function confirmTimeline(next: TimelineMode, onReturn?: () => void) {
      if (signal.aborted) return
      current.timeline = next
      if (timeline.publish(next) || onReturn) view.hud.setTimeline?.(next, onReturn)
    }

    const hud: HostHud = {
      mountMap(options) {
        if (signal.aborted) throw new Error('Cannot mount a map after leaving its world')
        const map = view.hud.mountMap(options)
        signal.addEventListener('abort', () => {
          // Aborting suppresses adapter callbacks, so reset a visible panel here.
          if (map.isModalOpen()) view.hud.setMapModalOpen(false)
          map.dispose()
        }, { once: true })
        return map
      },
      setMovementModes(state) {
        if (signal.aborted || current.stage?.onMovementModeChange) return
        if (!current.stage) pendingMovement = state
        else confirmMovement(current, state)
      },
      setTimeline(next, onReturn) {
        if (signal.aborted || current.stage?.onTimelineChange) return
        if (!current.stage) pendingTimeline = [next, onReturn]
        else confirmTimeline(next, onReturn)
      },
      setClock(formatted, phase, onCycle, meta) {
        if (signal.aborted) return
        // The map still moves each frame. Don't allocate or update the clock until a visible field changes.
        const last = clock.read.getSnapshot()
        const sameDisplay = last && last.formatted === formatted && last.phase === phase &&
          last.date === meta?.date && last.shortDate === meta?.shortDate &&
          last.timeline === meta?.timeline && last.fastForwarding === meta?.fastForwarding
        if (sameDisplay && cycle === onCycle) return
        cycle = onCycle
        if (!sameDisplay) clock.publish(Object.freeze({ formatted, phase, ...meta }))
        view.hud.setClock(formatted, phase, onCycle, meta)
      },
      clearClock() {
        if (signal.aborted) return
        cycle = undefined
        if (clock.reset()) view.hud.clearClock()
      },
      setHasMinimap(visible) {
        if (signal.aborted || !minimap.publish(visible)) return
        updateCapabilities()
        view.hud.setHasMinimap(visible)
      },
      setControlsReady(enabled) {
        if (signal.aborted) return
        announcedControls = true
        if (!controlsReady.publish(enabled)) return
        updateCapabilities()
        view.hud.setControlsReady?.(enabled)
      },
      setMapModalOpen(open) {
        if (!signal.aborted) view.hud.setMapModalOpen(open)
      },
      showLandmarkArrival(name, subtitle) {
        if (!signal.aborted) view.hud.showLandmarkArrival?.(name, subtitle)
      },
    }

    let loaded = false
    try {
      const loadAdapter = async () => {
        let lastError: unknown
        for (let attempt = 0; attempt < 3; attempt++) {
          if (signal.aborted) throw lastError ?? new DOMException('Aborted', 'AbortError')
          try {
            return await world.load()
          } catch (error) {
            lastError = error
            if (attempt === 2 || signal.aborted) throw error
            await new Promise<void>(resolve => {
              const timer = setTimeout(resolve, 450 * (attempt + 1))
              signal.addEventListener('abort', () => {
                clearTimeout(timer)
                resolve()
              }, { once: true })
            })
          }
        }
        throw lastError
      }
      const adapter = await loadAdapter()
      loaded = true
      if (signal.aborted) return
      const stage = adapter.mount({
        root: view.root, opening: view.opening, hud, signal, fail,
        notice(message) { if (!signal.aborted) view.notice(message) },
        takeOpeningAudio() { return signal.aborted ? undefined : view.takeOpeningAudio() },
        bindInput(target) { if (!signal.aborted) view.bindInput(target, signal) },
        progress(next) {
          if (signal.aborted || ready || sameFields(progress.read.getSnapshot(), next)) return
          const snapshot = Object.freeze({ ...next })
          progress.publish(snapshot)
          view.progress(snapshot)
        },
        ready(revealed) {
          if (signal.aborted || ready) return
          ready = true
          clearTimeout(deadline)
          // Older adapters have no explicit controls-ready signal.
          if (!announcedControls) hud.setControlsReady?.(true)
          // A pending form is allowed to outlive the scene timeout. A rejected
          // handoff, however, must restore the native retry control.
          const failed = () => fail('无法显示场景，请重试')
          try {
            void Promise.resolve(view.ready(revealed, signal)).catch(failed)
          } catch {
            failed()
          }
        },
      })
      // A preloaded iframe can fail synchronously inside mount().
      if (signal.aborted) {
        stage.dispose()
        return
      }
      current.stage = stage
      updateCapabilities()
      if (stage.onMovementModeChange) current.stopMovement = stage.onMovementModeChange(state => confirmMovement(current, state))
      else if (pendingMovement) confirmMovement(current, pendingMovement)
      if (stage.onTimelineChange) current.stopTimeline = stage.onTimelineChange(next => confirmTimeline(next))
      else if (pendingTimeline) confirmTimeline(...pendingTimeline)
      refreshMovement()
      stage.enter(current.moment, { timeline: current.timeline })
    } catch {
      fail(loaded ? '未能打开场景，请重试' : '校园程序下载失败，请刷新重试')
    }
  }

  return {
    start, enter, leave, refreshMovement,
    get active() { return !!active },
    get stage() { return active?.stage },
    mute,
    movement: movement.read,
    timeline: timeline.read,
    capabilities: capabilities.read,
    controlsReady: controlsReady.read,
    clock: clock.read,
    minimap: minimap.read,
    progress: progress.read,
  }
}
