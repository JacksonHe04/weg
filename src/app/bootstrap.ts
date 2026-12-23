import { prepareWelcome } from './welcome'
import { bindOpeningAudio } from './boot/openingAudio'
import css from './styles/index.css?inline'
import { createMapHost, mapCss } from '../features/minimap'
import clockCss from '../shared/ui/worldClock.css?inline'
import { worlds, type RegisteredWorld } from '../worlds'
import { adjacent, momentView } from './navigation/moments'
import { momentUrl, writeHistory, type HistoryChange } from './navigation/history'
import { createMomentCatalog } from '../platform/moments/catalog'
import { navigation, type Move } from '../platform/input'
import { mountMobileControls, type MobileControlsController } from '../features/controls'
import type { SettingsPanelController } from '../features/settings'
import { createTelemetry, type HeartbeatSample } from '../platform/telemetry'
import { createChannel, select } from '../platform/session/snapshot'
import { createFeedback, type Arrival } from '../platform/session/feedback'
import { createWorldSession, initialMovement } from '../platform/session/worldSession'
import type {
  HostHud,
  Moment,
  MovementModes,
  TimelineExitReason,
  TimelineMode,
} from '../platform/world'

const { find, first, inWorld, liked, toggle } = createMomentCatalog(worlds)

const el = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const root = el('#stage')
const pad = el('nav')
const caption = el('#caption')
const mapHost = createMapHost()
const hudToolbar = el('#hud-toolbar')
const hudRetry = el<HTMLButtonElement>('#hud-retry')
const settingsBtn = el<HTMLButtonElement>('#btn-settings')
const loading = el('#loading')
const loadingLabel = el('#loading-label')
const loadingMoment = el('#loading-moment')
const sceneProgress = el<HTMLProgressElement>('#loading-scene')
const pictureProgress = el<HTMLProgressElement>('#loading-picture')
const openingAudio = bindOpeningAudio(el<HTMLButtonElement>('#loading-audio'))
const retry = el<HTMLButtonElement>('#retry')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const selection = createChannel<ReturnType<typeof momentView> | undefined>(undefined)
const arrival = createFeedback<Arrival>(2800, 520)
const toast = createFeedback<string>(2100, 240)
const notice = toast.show
const shutter = createChannel(0)
let manualReturn = false

const initialParams = new URLSearchParams(location.search)
const hudHidden = initialParams.get('hud') === '0'
const openingSuppressed = initialParams.get('opening') === '0'
if (hudHidden) document.body.classList.add('hud-hidden')
if (openingSuppressed) document.body.dataset.opening = '0'

// Always play the overview opening camera on initial page load / reload;
// only skip it if explicitly disabled with ?opening=0 or during in-session switches.
let opening = !openingSuppressed
let timeline: TimelineMode = 'present'
let active: Moment = first
let world: RegisteredWorld = worlds[0]
let mountedOnce = false
const serial = document.documentElement.hasAttribute('data-serial') || document.documentElement.hasAttribute('data-qq')
const sessions = createWorldSession(serial ? 55_000 : undefined)
let fade: Animation | undefined
let mapModalOpen = false
let clockCycle: (() => void) | undefined
let customReturnPresent: (() => void) | undefined
let settingsPanel: SettingsPanelController | undefined
let settingsPending = false
let sceneInput: { target: Window; signal: AbortSignal } | undefined
let mobileControls: MobileControlsController | undefined
let modes: MovementModes = initialMovement

const initialWorldId = find(initialParams.get('moment') ?? '')?.world ?? initialParams.get('world')
const initialWorld = worlds.find(item => item.id === initialWorldId) ?? worlds[0]
const telemetry = createTelemetry()
telemetry.bindWindowErrors(window, 'host')
telemetry.trackBoot({
  world: initialWorld.id,
  moment: initialParams.get('moment') || null,
})

const welcome = prepareWelcome(loading, telemetry, initialWorld.loadEntry)

function collectSample(): HeartbeatSample {
  const s = window.__school
  const stats = s?.getDebugStats?.()
  const cam = s?.getCameraState?.()
  const m = modes as MovementModes & { swimming?: boolean }
  return {
    zoneName: stats?.zoneName,
    x: cam?.worldPos.x,
    y: cam?.worldPos.y,
    z: cam?.worldPos.z,
    fps: stats?.fps,
    drawCalls: stats?.drawCalls,
    fly: m.fly,
    swimming: Boolean(m.swimming),
    driving: Boolean(m.driving),
    boost: m.boost,
    seated: m.seated,
    cameraMode: m.cameraMode,
    timeline,
    momentId: timeline === 'moment' ? active.id : undefined,
  }
}

function hasSavedPresent(): boolean {
  try {
    const key = worlds[0].presentStorageKey
    return Boolean(key && localStorage.getItem(key))
  } catch {
    return false
  }
}

function formatTodayDate() {
  const now = new Date()
  return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`
}

function isTouchHintMode(): boolean {
  return Boolean(mobileControls?.isTouchActive()) || window.matchMedia('(pointer: coarse)').matches
}

function applyMovementModes(next: MovementModes) {
  const prevSwimming = Boolean(modes.swimming)
  const swimming = Boolean(next.swimming)
  modes = next
  if (!prevSwimming && swimming && loading.hidden && timeline !== 'returning') {
    notice(isTouchHintMode() ? '游泳模式（右下角上浮 / 下潜）' : '游泳模式（Space 上浮 · Shift 下潜）')
  }
  mobileControls?.syncModes(modes)
}

function handleTimelineChange(nextTimeline: TimelineMode, _reason?: TimelineExitReason) {
  if (nextTimeline === 'returning') {
    if (timeline === 'returning') return
    mobileControls?.releaseInput()
    timeline = 'returning'
    document.body.dataset.timeline = timeline
    updateNavigation()
    return
  }
  if (nextTimeline === 'present') {
    const wasReturning = timeline === 'returning'
    const wasMoment = timeline === 'moment'
    timeline = 'present'
    writeHistory(manualReturn ? 'push' : 'replace', momentUrl(initialParams, world.id))
    manualReturn = false
    document.title = world.name + ' · 无限月读'
    document.body.dataset.timeline = timeline
    updateNavigation()
    if ((wasReturning || wasMoment) && !reducedMotion.matches) {
      caption.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], {
        duration: 520,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      })
    }
    return
  }
  timeline = 'moment'
  document.body.dataset.timeline = timeline
  updateNavigation()
}

function requestReturnToPresent() {
  const stage = sessions.stage
  if (timeline === 'present' || timeline === 'returning') return
  manualReturn = true
  if (customReturnPresent) {
    customReturnPresent()
    return
  }
  if (stage?.returnToPresent) {
    if (!stage.onTimelineChange) handleTimelineChange('returning', 'manual')
    stage.returnToPresent()
    return
  }
  showPresent(world)
}

function cycleClock() {
  if (timeline !== 'returning') clockCycle?.()
}

function toggleElevation() {
  const stage = sessions.stage
  if (modes.airborne ?? modes.fly) {
    if (!stage?.landToGround) return
    stage.landToGround()
    notice('正在降落至地面')
  } else {
    if (!stage?.enterOverview) return
    stage.enterOverview()
    notice(world.id === 'school' ? '俯瞰校园视角' : '俯瞰视角')
  }
  sessions.refreshMovement()
}

function toggleFly() {
  const stage = sessions.stage
  if (!stage?.setFlyMode) return
  const next = !modes.fly
  stage.setFlyMode(next)
  sessions.refreshMovement()
  telemetry.trackAction('fly_toggle', { fly: next }, collectSample())
  notice(
    next
      ? (isTouchHintMode() ? '飞行模式（右下角上升 / 下降）' : '飞行模式（V 切换 · Space 上升 · Shift+Space 下降）')
      : '已关闭飞行模式',
  )
}

function toggleBoost() {
  const stage = sessions.stage
  if (!stage?.setBoostMode) return
  const next = !modes.boost
  stage.setBoostMode(next)
  sessions.refreshMovement()
  telemetry.trackAction('boost_toggle', { boost: next }, collectSample())
  notice(next ? '加速模式已开启' : '已关闭加速模式')
}

function toggleCameraMode() {
  const stage = sessions.stage
  if (!stage?.toggleCameraMode) return
  const nextMode = stage.toggleCameraMode()
  sessions.refreshMovement()
  telemetry.trackAction('camera_1p3p', { cameraMode: nextMode }, collectSample())
  const touchHint = isTouchHintMode()
  notice(
    nextMode === 'third'
      ? (touchHint ? '已切换至第三视角' : '已切换至第三视角（P 切回）')
      : (touchHint ? '已切换至第一视角' : '已切换至第一视角（P 切换）'),
  )
}

function toggleMute() {
  const muted = sessions.mute.toggle()
  if (muted === undefined) return
  telemetry.trackAction('mute_toggle', { muted }, collectSample())
}

function triggerScreenshot() {
  const stage = sessions.stage
  const dataUrl =
    stage?.captureScreenshot?.() ??
    root.querySelector('iframe')?.contentDocument?.querySelector('canvas')?.toDataURL('image/png') ??
    null
  if (!dataUrl) {
    notice('画面尚未就绪，暂无法截图')
    return
  }
  const now = new Date()
  const stamp =
    `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-` +
    `${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}`
  const filename = `weg-${world.id === 'school' ? 'qingyang' : world.id}-${stamp}.png`
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()

  shutter.publish(shutter.read.getSnapshot() + 1)
  telemetry.trackAction('screenshot', { filename }, collectSample())
  notice(`已保存截图 · ${filename}`)
}

const muteControl = {
  muted: sessions.mute,
  availability: select(sessions.capabilities, value => value.mute),
  isTouch: isTouchHintMode,
  toggle: toggleMute,
}
function syncTouchReadiness() {
  mobileControls?.setSceneReady(!!sceneInput && sessions.capabilities.getSnapshot().movement === 'ready' && Boolean(loading.hidden))
}

const hud: HostHud = {
  mountMap: mapHost.mountMap,
  setClock(_formatted, _phase, onCycle) {
    clockCycle = onCycle
  },
  clearClock() {
    clockCycle = undefined
  },
  setHasMinimap(activeMap) {
    document.body.classList.toggle('has-minimap', activeMap)
  },
  setControlsReady(ready) {
    hudToolbar.hidden = !ready
    settingsBtn.hidden = !ready || !settingsPanel
    if (!ready) settingsPanel?.close()
    syncTouchReadiness()
  },
  setMovementModes(state) {
    applyMovementModes(state)
  },
  setTimeline(nextTimeline, onReturnPresent) {
    customReturnPresent = onReturnPresent
    handleTimelineChange(nextTimeline)
  },
  setMapModalOpen(open) {
    mapModalOpen = open
    syncTouchReadiness()
  },
  showLandmarkArrival(name, subtitle) {
    const sample = collectSample()
    telemetry.trackZoneEnter({
      zoneName: name,
      subtitle,
      x: sample.x,
      y: sample.y,
      z: sample.z,
    })
    if (!hudHidden && loading.hidden && !mapModalOpen && timeline !== 'returning') {
      arrival.show({ name, subtitle: subtitle ?? world.name })
    }
  },
}

const style = document.createElement('style')
style.textContent = clockCss + '\n' + mapCss + '\n' + css
document.head.append(style)

function pastRail(worldId: string): Moment[] {
  return [...inWorld(worldId)].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
}

function neighboringWorld(step: number) {
  return worlds[worlds.indexOf(world) + step]
}

const move: Move = (axis, step) => {
  if (axis === 'world') {
    const next = neighboringWorld(step)
    if (next) showPresent(next)
    else notice('没有新的世界')
    return
  }
  const stop = adjacent(pastRail(world.id), active, timeline, step)
  if (!stop) {
    notice(step > 0 ? '已在最新的现实世界' : '已是最早的此刻')
    return
  }
  if (stop.timeline === 'present') requestReturnToPresent()
  else showMoment(stop.moment)
}

const bind = navigation(
  move, pad, () => welcome.busy || mapModalOpen || Boolean(settingsPanel?.isOpen()), () => !loading.hidden,
  () => sessions.capabilities.getSnapshot().mute === 'ready', toggleMute,
)
bind(window)

// Bind input before requesting the UI chunk. Keep the retry button independent
// of React, the stage loading overlay and the settings panel.
hudRetry.onclick = () => location.reload()
function showHudRetry() {
  hudRetry.hidden = false
}
async function prepareHud() {
  const { mountHud } = await import('./main')
  mountHud(hudToolbar, {
    toolbar: {
      timeline: sessions.timeline,
      capabilities: sessions.capabilities,
      airborne: select(sessions.movement, value => value.airborne ?? value.fly),
      flying: select(sessions.movement, value => value.fly),
      boost: select(sessions.movement, value => value.boost),
      thirdPerson: select(sessions.movement, value => value.cameraMode === 'third'),
      screenshot: select(sessions.capabilities, value => value.screenshot),
      shutter: shutter.read,
      effects: el('#hud-feedback'),
      mute: muteControl,
      reducedMotion: () => reducedMotion.matches,
      isTouch: isTouchHintMode,
      returnToPresent: requestReturnToPresent,
      toggleElevation, toggleFly, toggleBoost, toggleCameraMode, triggerScreenshot,
    },
    map: { host: mapHost, visible: sessions.minimap },
    clockSlot: el('#hud-clock'),
    clock: {
      clock: sessions.clock,
      timeline: sessions.timeline,
      fallbackDate: () => timeline === 'moment' && active.date ? active.date : formatTodayDate(),
      cycle: cycleClock,
    },
    navigation: { pad, caption, selection: selection.read, move, toggleLike },
    notifications: { toast: toast.read, arrival: arrival.read },
    onError: showHudRetry,
  })
}
void prepareHud().catch(showHudRetry)

function leave(preservePreload = false) {
  sessions.leave()
  fade?.cancel()
  fade = undefined
  openingAudio.release()
  arrival.clear()
  customReturnPresent = undefined
  hud.clearClock()
  hud.setHasMinimap(false)
  hud.setControlsReady?.(false)
  hud.setMapModalOpen(false)
  mobileControls?.setSceneReady(false)
  applyMovementModes(initialMovement)
  if (!preservePreload) root.replaceChildren()
}

let pendingStart = 0
async function start() {
  const ticket = ++pendingStart
  const target = world
  leave(!sessions.active && target.id === 'school' && !!root.querySelector('[data-preload]'))
  if (welcome.beforeScene) {
    loading.dataset.state = 'loading'
    await welcome.beforeScene
    if (ticket !== pendingStart) return
  }
  const loadStartMs = performance.now()
  let assetsRecorded = false
  let firstFrameRecorded = false
  const stages: Record<string, number> = {}
  const readAssetCounts = () => {
    const body = root.querySelector('iframe')?.contentDocument?.body
    const tex = Number(body?.dataset.loadedTextures)
    const chars = Number(body?.dataset.loadedCharacters)
    return {
      loadedTextures: Number.isFinite(tex) ? tex : undefined,
      loadedCharacters: Number.isFinite(chars) ? chars : undefined,
      networkExpired: body?.dataset.networkExpired === 'true',
      deferredTextures: Number(body?.dataset.deferredTextures) || 0,
      deferredCharacters: Number(body?.dataset.deferredCharacters) || 0,
    }
  }
  root.inert = true
  loading.hidden = false
  welcome.reset()
  loading.dataset.state = 'loading'
  loading.dataset.picture = 'waiting'
  loadingLabel.textContent = target.id === 'school' ? '正在进入青阳中学' : '正在进入' + target.name
  sceneProgress.removeAttribute('value')
  pictureProgress.value = 0
  openingAudio.prepare(opening)
  retry.hidden = true
  function fail(message: string) {
    telemetry.trackAssetsLoaded({
      durationMs: performance.now() - loadStartMs,
      outcome: message.includes('超时') ? 'timeout' : 'error',
      ...readAssetCounts(),
      message,
    })
    const detail = root.querySelector('iframe')?.contentDocument?.body?.dataset
    const cause = detail?.failureCode
    telemetry.trackError('scene_load_fail', cause ? cause + ' · ' + message : message, {
      phase: loading.dataset.picture, stages, cause, step: detail?.bootStep, serial,
    })
    leave()
    loading.hidden = false
    loading.dataset.state = 'error'
    loadingLabel.textContent = message
    retry.onclick = message.includes('刷新重试')
      ? () => {
        if (document.documentElement.dataset.jsCdn === '1') {
          try { sessionStorage.setItem('weg.js.origin', '1') } catch { /* optional */ }
        }
        location.reload()
      }
      : resumeWorld
    retry.hidden = false
  }
  return sessions.start(target, active, timeline, {
    root, notice, opening, fail, hud,
    takeOpeningAudio: openingAudio.take,
    progress({ scene, picture }) {
      if (loading.hidden) return
      sceneProgress.value = scene
      loading.dataset.picture = picture
      stages[picture] ??= Math.round(performance.now() - loadStartMs)
      if (picture === 'compiling' || picture === 'painting') {
        loadingLabel.textContent = picture === 'compiling' ? '正在准备光影' : '正在绘制第一帧'
        pictureProgress.removeAttribute('value')
      } else if (picture === 'drawing') {
        loadingLabel.textContent = target.id === 'school' ? '正在搭建校园' : '正在搭建场景'
        pictureProgress.removeAttribute('value')
        if (!assetsRecorded) {
          assetsRecorded = true
          telemetry.trackAssetsLoaded({
            durationMs: performance.now() - loadStartMs,
            outcome: 'ok',
            ...readAssetCounts(),
          })
        }
      } else {
        pictureProgress.value = picture === 'done' ? 1 : 0
      }
    },
    async ready(revealed, signal) {
      if (signal.aborted || loading.dataset.state !== 'loading') return
      if (!assetsRecorded) {
        assetsRecorded = true
        telemetry.trackAssetsLoaded({
          durationMs: performance.now() - loadStartMs,
          outcome: 'ok',
          ...readAssetCounts(),
        })
      }
      const sceneMs = performance.now() - loadStartMs
      await welcome.reveal(signal, sceneMs)
      if (signal.aborted || loading.dataset.state !== 'loading') return
      opening = false
      loading.dataset.state = 'revealing'
      sceneProgress.value = pictureProgress.value = 1
      if (!reducedMotion.matches) {
        fade = loading.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: 'forwards' })
        try { await fade.finished } catch { return }
      }
      if (signal.aborted) return
      loading.hidden = true
      // Start fetching the panel only after the first visible frame. The session,
      // not the panel chunk, controls when the scene becomes interactive.
      if (!settingsPanel && !settingsPending && !hudHidden) {
        settingsPending = true
        requestAnimationFrame(() => requestAnimationFrame(() => {
          void prepareSettings()
            .catch(() => notice('设置加载失败，请刷新后重试'))
            .finally(() => { settingsPending = false })
        }))
      }
      welcome.finish()
      fade?.cancel()
      fade = undefined
      root.inert = false
      revealed?.()
      openingAudio.release()
      syncTouchReadiness()
      if (!firstFrameRecorded) {
        firstFrameRecorded = true
        const iframeWin = root.querySelector('iframe')?.contentWindow as (Window & { __wegGpuRenderer?: string }) | null
        const sample = collectSample()
        telemetry.trackFirstFrame(sceneMs, {
          gpuRenderer: iframeWin?.__wegGpuRenderer,
          stages,
          timeline,
          momentId: timeline === 'moment' ? active.id : undefined,
        })
        if (sample.zoneName) {
          telemetry.trackZoneEnter({
            zoneName: sample.zoneName,
            subtitle: timeline === 'moment' ? active.title : world.name,
            x: sample.x,
            y: sample.y,
            z: sample.z,
          })
        }
      }
    },
    bindInput(target, signal) {
      bind(target, signal)
      target.addEventListener('weg:first-movement', () => {
        telemetry.trackAction('movement_input', undefined, collectSample())
      }, { signal, once: true })
      sceneInput = { target, signal }
      signal.addEventListener('abort', () => {
        if (sceneInput?.signal === signal) sceneInput = undefined
      }, { once: true })
      settingsPanel?.bindSceneWindow(target, signal)
      mobileControls?.bindSceneWindow(target, signal)
      telemetry.bindWindowErrors(target, 'school', signal)
    },
  })
}
// A transition only exists while its original renderer is alive. Rebuilding
// it from a transient state would leave the new scene without a completion event.
function resumeWorld() {
  if (timeline === 'returning') showPresent(world, 'replace')
  else void start()
}
retry.onclick = resumeWorld

function updateNavigation() {
  selection.publish({
    ...momentView(world.name, pastRail(world.id), active, timeline, timeline !== 'present' && liked(active)),
    previousWorld: neighboringWorld(-1)?.name,
    nextWorld: neighboringWorld(1)?.name,
  })
}

function renderView(nextWorld: RegisteredWorld, nextTimeline: TimelineMode, nextMoment: Moment, change: HistoryChange) {
  const hadSession = mountedOnce
  const previousWorld = world
  const previousTimeline = timeline
  const previousActive = active
  const changed = !hadSession || previousWorld !== nextWorld || previousTimeline !== nextTimeline || previousActive !== nextMoment

  mountedOnce = true
  world = nextWorld
  timeline = nextTimeline
  active = nextMoment

  manualReturn = false
  writeHistory(change, momentUrl(initialParams, world.id, timeline === 'moment' ? active.id : undefined))

  document.title = timeline === 'moment'
    ? active.title + ' · ' + world.name + ' · 无限月读'
    : world.name + ' · 无限月读'
  el('#world').textContent = world.name
  loadingMoment.hidden = false
  loadingMoment.textContent = timeline === 'moment'
    ? (active.date ? active.date + ' · ' : world.name + ' · ') + active.title
    : world.name + ' · 现实世界'

  document.body.dataset.timeline = timeline
  updateNavigation()

  if (hadSession && changed) {
    opening = false
    telemetry.trackAction(
      'moment_switch',
      {
        timeline,
        momentId: timeline === 'moment' ? active.id : undefined,
        title: timeline === 'moment' ? active.title : world.name,
      },
      collectSample(),
    )
    if (timeline === 'present') {
      notice('已回到现在 · ' + world.name)
    } else if (timeline === 'moment') {
      notice((active.date ? active.date + ' · ' : '过去此刻 · ') + active.title)
    }
    if (!reducedMotion.matches) {
      caption.animate([{ opacity: 0, transform: 'translateX(15px)' }, {}], 400)
    }
  }

  if (!sessions.active || previousWorld !== world || (changed && loading.dataset.state === 'revealing' && !loading.hidden)) {
    void start()
  } else if (changed) {
    // Reusing the same iframe still resets the scene's pose and held keys.
    mobileControls?.releaseInput()
    sessions.enter(active, timeline)
  }
}

function showPresent(targetWorld: RegisteredWorld, change: HistoryChange = 'push') {
  renderView(targetWorld, 'present', targetWorld.present, change)
}

function showMoment(item: Moment, change: HistoryChange = 'push') {
  const targetWorld = worlds.find(w => w.id === item.world) ?? worlds[0]
  renderView(targetWorld, 'moment', item, change)
}

function route(event?: PopStateEvent) {
  const change = event ? 'restore' : 'replace'
  const params = new URLSearchParams(location.search)
  const id = params.get('moment')
  if (id) {
    const target = find(id)
    if (target) {
      showMoment(target, change)
      return
    }
    showPresent(worlds[0], 'replace')
    notice('未找到该此刻，已回到现实世界')
    return
  }
  // An explicit world URL always identifies the present, even before the first save.
  const requestedWorld = worlds.find(w => w.id === params.get('world'))
  if (requestedWorld || hasSavedPresent()) showPresent(requestedWorld ?? worlds[0], change)
  else showMoment(first, change)
}

window.addEventListener('popstate', route)
window.addEventListener('storage', updateNavigation)
window.addEventListener('pagehide', () => {
  ++pendingStart
  opening = false
  telemetry.flushPageHide(collectSample())
  leave()
})
window.addEventListener('pageshow', e => { if (e.persisted) resumeWorld() })

window.addEventListener('weg:school-action', ev => {
  const detail = (ev as CustomEvent<{ action?: string; label?: string; fly?: boolean }>).detail
  if (!detail?.action) return
  telemetry.trackAction(
    detail.action,
    { label: detail.label || undefined, fly: detail.fly },
    collectSample(),
  )
})

window.addEventListener('weg:school-error', ev => {
  const detail = (ev as CustomEvent<{ kind?: string; message?: string }>).detail
  telemetry.trackError(detail?.kind || 'school_error', detail?.message || 'Unknown school error')
})

window.setInterval(() => {
  if (!loading.hidden) return
  telemetry.trackHeartbeat(collectSample())
}, 60_000)

function toggleLike() {
  if (timeline !== 'moment') return
  try {
    toggle(active)
    const saved = liked(active)
    updateNavigation()
    telemetry.trackAction('moment_like', { momentId: active.id, liked: saved }, collectSample())
    notice(saved ? '已收藏到本机' : '已取消收藏')
  } catch { notice('浏览器未允许保存') }
}

mobileControls = mountMobileControls({
  getIframeWindow: () => root.querySelector('iframe')?.contentWindow,
  getMovementModes: () => modes,
  isBlocked: () => hudHidden || !loading.hidden || mapModalOpen || Boolean(settingsPanel?.isOpen()),
})

async function prepareSettings() {
  const { mountSettingsPanel, mountLocalDebugSection } = await import('../features/settings')
  settingsPanel = mountSettingsPanel({
    settingsBtn,
    canSelectAvatar: () => !!world.loadEntry,
    subscribeClock: sessions.clock.subscribe,
    getControls: () => sessions.stage,
    mountDebug: options => mountLocalDebugSection({ ...options, getSchool: () => window.__school }),
    getTimeline: () => timeline,
    getActiveMoment: () => active,
    getMoments: () => pastRail(world.id),
    showPresent: () => showPresent(world),
    showMoment: m => showMoment(m),
    captureScreenshot: triggerScreenshot,
    onOpen: () => {
      mobileControls?.setSceneReady(false)
      telemetry.trackAction('settings_open', undefined, collectSample())
    },
    onChangelogOpen: () => {
      mobileControls?.setSceneReady(false)
      telemetry.trackAction('changelog_open', undefined, collectSample())
    },
    onClose: () => {
      syncTouchReadiness()
      if (!root.inert && !mapModalOpen) {
        root.querySelector('iframe')?.contentWindow?.focus()
      }
    },
    notice,
  })
  if (sceneInput) settingsPanel.bindSceneWindow(sceneInput.target, sceneInput.signal)
  settingsBtn.hidden = !sessions.controlsReady.getSnapshot()
}

route()
document.body.dataset.mounted = ''
