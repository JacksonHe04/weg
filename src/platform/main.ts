import css from './style.css?inline'
import mapCss from '../classroom/campusMap.css?inline'
import { worlds } from '../worlds'
import { find, first, inWorld, liked, toggle } from '../moments'
import {
  ArrowDownToLine,
  Bird,
  Camera,
  ChevronUp,
  CornerUpRight,
  Eye,
  ScanEye,
  Video,
  Volume2,
  VolumeX,
  Zap,
  renderIcon,
} from './icons'
import { navigation, type Move } from './input'
import { mountMobileControls, type MobileControlsController } from './mobileControls'
import { mountSettingsPanel, type SettingsPanelController } from './settings'
import { createTelemetry, type HeartbeatSample } from './telemetry'
import type {
  ClockMeta,
  HostHud,
  Moment,
  MovementModes,
  Stage,
  TimelineExitReason,
  TimelineMode,
  World,
} from './world'

const PRESENT_STORAGE_KEY = 'weg.school.present.v1'

const el = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const root = el('#stage')
const heart = el('#heart')
const minimapMount = el('#hud-minimap')
const modalMount = el('#hud-modal')
const hudToolbar = el('#hud-toolbar')
const returnPresentBtn = el<HTMLButtonElement>('#btn-return-present')
const returnPresentIcon = returnPresentBtn.querySelector<HTMLElement>('.hud-btn-icon')!
const elevationBtn = el<HTMLButtonElement>('#btn-elevation')
const flyBtn = el<HTMLButtonElement>('#btn-fly')
const boostBtn = el<HTMLButtonElement>('#btn-boost')
const cameraModeBtn = el<HTMLButtonElement>('#btn-camera-mode')
const screenshotBtn = el<HTMLButtonElement>('#btn-screenshot')
const muteBtn = el<HTMLButtonElement>('#btn-mute')
const settingsBtn = el<HTMLButtonElement>('#btn-settings')
const shutterFlash = el('#shutter-flash')
const worldClock = el<HTMLButtonElement>('#world-clock')
const clockDateFull = worldClock.querySelector<HTMLElement>('.weg-clock-date-full')!
const clockDateShort = worldClock.querySelector<HTMLElement>('.weg-clock-date-short')!
const clockDigits = worldClock.querySelector<HTMLElement>('.weg-clock-digits')!
const clockPhase = worldClock.querySelector<HTMLElement>('.weg-clock-phase')!
const toast = el<HTMLOutputElement>('output')
const loading = el('#loading')
const loadingLabel = el('#loading-label')
const loadingMoment = el('#loading-moment')
const sceneProgress = el<HTMLProgressElement>('#loading-scene')
const pictureProgress = el<HTMLProgressElement>('#loading-picture')
const loadingAudio = el<HTMLButtonElement>('#loading-audio')
const retry = el<HTMLButtonElement>('#retry')
const landmarkArrival = el('#landmark-arrival')
const landmarkArrivalEyebrow = landmarkArrival.querySelector<HTMLElement>('.landmark-arrival-eyebrow')!
const landmarkArrivalTitle = landmarkArrival.querySelector<HTMLElement>('.landmark-arrival-title')!
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const arrows = document.querySelectorAll<HTMLButtonElement>('nav [data-axis]')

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
let world: World = worlds[0]
let mountedOnce = false
let stage: Stage | undefined
let unsubModes: (() => void) | undefined
let unsubTimeline: (() => void) | undefined
let session: AbortController | undefined
let fade: Animation | undefined
let deadline = 0
let toastTimer = 0
let toastHideTimer = 0
let arrivalTimer = 0
let arrivalHideTimer = 0
let lastToastMessage = ''
let lastToastAt = 0
let pendingAudio: AudioContext | undefined
let mapModalOpen = false
let clockCycle: (() => void) | undefined
let customReturnPresent: (() => void) | undefined
let settingsPanel: SettingsPanelController | undefined
let mobileControls: MobileControlsController | undefined
let modes: MovementModes = { fly: false, boost: false, seated: true, muted: false, airborne: false, cameraMode: 'first' }

const telemetry = createTelemetry()
telemetry.bindWindowErrors(window, 'host')
telemetry.trackBoot({
  world: initialParams.get('world') || 'school',
  moment: initialParams.get('moment') || null,
})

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

renderIcon(returnPresentIcon, CornerUpRight, 14, 2)
renderIcon(elevationBtn, ScanEye, 18, 1.85)
renderIcon(flyBtn, Bird, 18, 1.85)
renderIcon(boostBtn, Zap, 18, 1.85)
renderIcon(cameraModeBtn, Eye, 18, 1.85)
renderIcon(screenshotBtn, Camera, 18, 1.85)
renderIcon(muteBtn, Volume2, 18, 1.85)

function hasSavedPresent(): boolean {
  try {
    return Boolean(localStorage.getItem(PRESENT_STORAGE_KEY))
  } catch {
    return false
  }
}

function formatTodayDate() {
  const now = new Date()
  return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`
}

function applyTimelineUI(nextTimeline: TimelineMode, fastForwarding = nextTimeline === 'returning') {
  document.body.dataset.timeline = nextTimeline
  worldClock.dataset.timeline = nextTimeline
  worldClock.dataset.fastForward = String(fastForwarding)
  returnPresentBtn.hidden = nextTimeline !== 'moment'
  worldClock.title = nextTimeline === 'returning'
    ? '时光流逝，正在回到现实世界'
    : nextTimeline === 'moment'
      ? '过去此刻的日期与时间（60× 流速）· 点击或按 T 切换时段'
      : '现实世界的实时日期与时间 · 点击或按 T 切换时段'
}

function isTouchHintMode(): boolean {
  return Boolean(mobileControls?.isTouchActive()) || window.matchMedia('(pointer: coarse)').matches
}

function applyMovementModes(next: MovementModes) {
  const prevMuted = modes.muted
  const prevAirborne = modes.airborne
  const prevSwimming = Boolean(modes.swimming)
  const prevCameraMode = modes.cameraMode ?? 'first'
  const airborne = Boolean(next.airborne ?? next.fly)
  const swimming = Boolean(next.swimming)
  const nextCameraMode = next.cameraMode ?? 'first'
  const touchHint = isTouchHintMode()
  modes = { ...next, airborne, swimming, cameraMode: nextCameraMode }

  elevationBtn.dataset.mode = airborne ? 'land' : 'overview'
  elevationBtn.title = airborne ? '回到地面（下落至脚下地面/楼层）' : '俯瞰校园视角（最高点朝向校园中心）'
  elevationBtn.setAttribute('aria-label', airborne ? '回到地面' : '俯瞰视角')
  elevationBtn.setAttribute('aria-pressed', String(airborne))
  if (prevAirborne !== airborne) {
    renderIcon(elevationBtn, airborne ? ArrowDownToLine : ScanEye, 18, 1.85)
  }

  flyBtn.setAttribute('aria-pressed', String(modes.fly))
  flyBtn.title = modes.fly
    ? (touchHint ? '关闭飞行模式' : '关闭飞行模式（V）')
    : (touchHint ? '飞行模式（右下角上升 / 下降）' : '飞行模式（V 切换 · Space 上升 · Shift+Space 下降）')
  flyBtn.setAttribute('aria-label', modes.fly ? '飞行模式已开启，点击关闭' : '开启飞行模式')

  boostBtn.setAttribute('aria-pressed', String(modes.boost))
  boostBtn.title = modes.boost ? '关闭加速模式' : '加速模式（高速移动）'
  boostBtn.setAttribute('aria-label', modes.boost ? '加速模式已开启，点击关闭' : '开启加速模式')

  const isThird = nextCameraMode === 'third'
  cameraModeBtn.setAttribute('aria-pressed', String(isThird))
  cameraModeBtn.title = isThird
    ? (touchHint ? '第三视角跟随中' : '第三视角跟随中（P 切回第一视角）')
    : (touchHint ? '第一视角，点击切换至第三视角' : '第一视角（P 切换至第三视角）')
  cameraModeBtn.setAttribute('aria-label', isThird ? '第三视角，点击切回第一视角' : '第一视角，点击切换至第三视角')
  if (prevCameraMode !== nextCameraMode) {
    renderIcon(cameraModeBtn, isThird ? Video : Eye, 18, 1.85)
  }

  muteBtn.setAttribute('aria-pressed', String(modes.muted))
  muteBtn.title = modes.muted ? (touchHint ? '取消静音' : '取消静音（M）') : (touchHint ? '静音' : '静音（M）')
  muteBtn.setAttribute('aria-label', modes.muted ? '已静音，点击开启声音' : '声音已开启，点击静音')
  if (prevMuted !== modes.muted) {
    renderIcon(muteBtn, modes.muted ? VolumeX : Volume2, 18, 1.85)
  }
  if (!prevSwimming && swimming && loading.hidden && timeline !== 'returning') {
    notice(touchHint ? '游泳模式（右下角上浮 / 下潜）' : '游泳模式（Space 上浮 · Shift 下潜）')
  }
  mobileControls?.syncModes(modes)
}

function handleTimelineChange(nextTimeline: TimelineMode, _reason?: TimelineExitReason) {
  if (nextTimeline === 'returning') {
    if (timeline === 'returning') return
    timeline = 'returning'
    applyTimelineUI('returning', true)
    updateArrows()
    return
  }
  if (nextTimeline === 'present') {
    const wasReturning = timeline === 'returning'
    const wasMoment = timeline === 'moment'
    timeline = 'present'
    history.replaceState(null, '', linkForCurrent())
    document.title = world.name + ' · 无限月读'
    applyTimelineUI('present', false)
    updateCaption()
    updateHeart()
    updateArrows()
    if ((wasReturning || wasMoment) && !reducedMotion.matches) {
      el('#caption').animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], {
        duration: 520,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      })
    }
    return
  }
  timeline = 'moment'
  applyTimelineUI('moment', false)
  updateCaption()
  updateHeart()
  updateArrows()
}

function requestReturnToPresent() {
  if (timeline === 'present' || timeline === 'returning') return
  if (customReturnPresent) {
    customReturnPresent()
    return
  }
  if (stage?.returnToPresent) {
    handleTimelineChange('returning', 'manual')
    stage.returnToPresent()
    return
  }
  showPresent(world)
}

worldClock.onclick = () => {
  if (timeline === 'returning') return
  clockCycle?.()
}

returnPresentBtn.onclick = () => requestReturnToPresent()

elevationBtn.onclick = () => {
  if (!stage) return
  if (modes.airborne) {
    stage.landToGround?.()
    notice('正在降落至地面')
  } else {
    stage.enterOverview?.()
    notice('俯瞰校园视角')
  }
  const updated = stage.getMovementModes?.()
  if (updated) applyMovementModes(updated)
}

function toggleFly() {
  if (!stage?.setFlyMode) return
  const next = !modes.fly
  stage.setFlyMode(next)
  const updated = stage.getMovementModes?.()
  applyMovementModes(updated ?? { ...modes, fly: next, airborne: next || modes.airborne })
  telemetry.trackAction('fly_toggle', { fly: next }, collectSample())
  notice(
    next
      ? (isTouchHintMode() ? '飞行模式（右下角上升 / 下降）' : '飞行模式（V 切换 · Space 上升 · Shift+Space 下降）')
      : '已关闭飞行模式',
  )
}

function toggleBoost() {
  if (!stage?.setBoostMode) return
  const next = !modes.boost
  stage.setBoostMode(next)
  const updated = stage.getMovementModes?.()
  applyMovementModes(updated ?? { ...modes, boost: next })
  telemetry.trackAction('boost_toggle', { boost: next }, collectSample())
  notice(next ? '加速模式已开启' : '已关闭加速模式')
}

function toggleCameraMode() {
  if (!stage?.toggleCameraMode) return
  const nextMode = stage.toggleCameraMode()
  const updated = stage.getMovementModes?.()
  applyMovementModes(updated ?? { ...modes, cameraMode: nextMode })
  telemetry.trackAction('camera_1p3p', { cameraMode: nextMode }, collectSample())
  const touchHint = isTouchHintMode()
  notice(
    nextMode === 'third'
      ? (touchHint ? '已切换至第三视角' : '已切换至第三视角（P 切回）')
      : (touchHint ? '已切换至第一视角' : '已切换至第一视角（P 切换）'),
  )
}

function toggleMute() {
  if (!stage?.toggleMute) return
  const muted = stage.toggleMute()
  const updated = stage.getMovementModes?.()
  applyMovementModes(updated ?? { ...modes, muted })
  telemetry.trackAction('mute_toggle', { muted }, collectSample())
}

flyBtn.onclick = toggleFly
boostBtn.onclick = toggleBoost
cameraModeBtn.onclick = toggleCameraMode

function triggerScreenshot() {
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
  const filename = `weg-qingyang-${stamp}.png`
  const link = document.createElement('a')
  link.href = dataUrl
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()

  if (!reducedMotion.matches) {
    shutterFlash.classList.remove('active')
    void shutterFlash.offsetWidth
    shutterFlash.classList.add('active')
  }
  screenshotBtn.classList.remove('flash')
  void screenshotBtn.offsetWidth
  screenshotBtn.classList.add('flash')
  telemetry.trackAction('screenshot', { filename }, collectSample())
  notice(`已保存截图 · ${filename}`)
}

screenshotBtn.onclick = () => triggerScreenshot()

muteBtn.onclick = toggleMute

const hud: HostHud = {
  minimapMount,
  modalMount,
  setClock(formatted, phase, onCycle, meta?: ClockMeta) {
    worldClock.hidden = false
    const effectiveTimeline = meta?.timeline ?? timeline
    const fastForwarding = Boolean(meta?.fastForwarding || effectiveTimeline === 'returning')
    const dateFull = meta?.date ?? (effectiveTimeline === 'moment' ? active.date ?? formatTodayDate() : formatTodayDate())
    const dateShort = meta?.shortDate ?? (dateFull.length === 10 ? dateFull.slice(2) : dateFull)
    if (clockDateFull.textContent !== dateFull) clockDateFull.textContent = dateFull
    if (clockDateShort.textContent !== dateShort) clockDateShort.textContent = dateShort
    if (clockDigits.textContent !== formatted) clockDigits.textContent = formatted
    if (clockPhase.textContent !== phase) clockPhase.textContent = phase
    if (worldClock.dataset.phase !== phase) worldClock.dataset.phase = phase
    if (worldClock.dataset.timeline !== effectiveTimeline || worldClock.dataset.fastForward !== String(fastForwarding)) {
      applyTimelineUI(effectiveTimeline, fastForwarding)
    }
    if (onCycle) clockCycle = onCycle
  },
  clearClock() {
    worldClock.hidden = true
    clockCycle = undefined
  },
  setHasMinimap(activeMap) {
    minimapMount.hidden = !activeMap
    document.body.classList.toggle('has-minimap', activeMap)
    hudToolbar.hidden = !activeMap
    settingsBtn.hidden = !activeMap
    if (!activeMap) settingsPanel?.close()
  },
  setControlsReady(ready) {
    hudToolbar.hidden = !ready
    settingsBtn.hidden = !ready
    if (!ready) settingsPanel?.close()
    mobileControls?.setSceneReady(ready && loading.hidden)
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
    mobileControls?.setSceneReady(loading.hidden)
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
    showLandmarkArrival(name, subtitle)
  },
}

function releaseLoadingAudio() {
  void pendingAudio?.close().catch(() => {})
  pendingAudio = undefined
}

function clearLandmarkArrival() {
  clearTimeout(arrivalTimer)
  clearTimeout(arrivalHideTimer)
  landmarkArrival.classList.remove('visible')
  landmarkArrival.hidden = true
  landmarkArrivalTitle.textContent = ''
  landmarkArrivalEyebrow.textContent = ''
}

function showLandmarkArrival(name: string, subtitle?: string) {
  if (hudHidden || !loading.hidden || mapModalOpen || timeline === 'returning') return
  clearTimeout(arrivalTimer)
  clearTimeout(arrivalHideTimer)
  landmarkArrivalEyebrow.textContent = subtitle ?? '青阳中学'
  landmarkArrivalTitle.textContent = name
  landmarkArrival.hidden = false
  // Trigger layout before class toggle for smooth fade/rise entrance
  void landmarkArrival.offsetWidth
  landmarkArrival.classList.add('visible')
  arrivalTimer = window.setTimeout(() => {
    landmarkArrival.classList.remove('visible')
    arrivalHideTimer = window.setTimeout(() => {
      if (!landmarkArrival.classList.contains('visible')) landmarkArrival.hidden = true
    }, 520)
  }, 2800)
}

loadingAudio.onclick = () => {
  if (pendingAudio) {
    releaseLoadingAudio()
    loadingAudio.setAttribute('aria-pressed', 'false')
    loadingAudio.textContent = '开启入场声音'
    return
  }
  try {
    pendingAudio = new AudioContext()
    void pendingAudio.resume().catch(() => {})
    loadingAudio.setAttribute('aria-pressed', 'true')
    loadingAudio.textContent = '入场声音已开启'
  } catch { loadingAudio.hidden = true }
}

const style = document.createElement('style')
style.textContent = mapCss + '\n' + css
document.head.append(style)

function notice(message: string) {
  const now = performance.now()
  if (message === lastToastMessage && toast.classList.contains('visible') && now - lastToastAt < 650) {
    clearTimeout(toastTimer)
    clearTimeout(toastHideTimer)
    toastTimer = window.setTimeout(hideToast, 2100)
    return
  }
  lastToastMessage = message
  lastToastAt = now
  clearTimeout(toastTimer)
  clearTimeout(toastHideTimer)
  toast.textContent = message
  toast.classList.add('visible')
  toastTimer = window.setTimeout(hideToast, 2100)
}

function hideToast() {
  toast.classList.remove('visible')
  toastHideTimer = window.setTimeout(() => {
    if (!toast.classList.contains('visible')) {
      toast.textContent = ''
      lastToastMessage = ''
    }
  }, 240)
}

// Chronological timeline rail for the current world:
// [oldest past moment (2022.05.28), ..., newest past moment (2022.06.05), present (rightmost)]
function pastRail(worldId: string): Moment[] {
  return [...inWorld(worldId)].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
}

type RailStop = { timeline: 'present' } | { timeline: 'moment'; moment: Moment }

function adjacentTimeline(step: number): RailStop | undefined {
  const rail = pastRail(world.id)
  if (timeline === 'present' || timeline === 'returning') {
    if (step < 0 && rail.length > 0) return { timeline: 'moment', moment: rail[rail.length - 1] }
    return undefined
  }
  const idx = rail.indexOf(active)
  if (idx < 0) return step > 0 ? { timeline: 'present' } : undefined
  const nextIdx = idx + step
  if (nextIdx === rail.length) return { timeline: 'present' }
  if (nextIdx >= 0 && nextIdx < rail.length) return { timeline: 'moment', moment: rail[nextIdx] }
  return undefined
}

const move: Move = (axis, step) => {
  if (axis === 'world') {
    notice('没有新的世界')
    return
  }
  const stop = adjacentTimeline(step)
  if (!stop) {
    notice(step > 0 ? '已在最新的现实世界' : '已是最早的此刻')
    return
  }
  if (stop.timeline === 'present') requestReturnToPresent()
  else showMoment(stop.moment)
}

const bind = navigation(move, el('nav'), () => mapModalOpen || Boolean(settingsPanel?.isOpen()), () => !loading.hidden)
bind(window)
for (const arrow of arrows) {
  const { axis, step } = arrow.dataset
  renderIcon(arrow, ChevronUp, 24, 1.7)
  arrow.onclick = () => move(axis as Parameters<Move>[0], Number(step))
}

function leave(preservePreload = false) {
  session?.abort()
  session = undefined
  clearTimeout(deadline)
  fade?.cancel()
  fade = undefined
  releaseLoadingAudio()
  unsubModes?.()
  unsubModes = undefined
  unsubTimeline?.()
  unsubTimeline = undefined
  clearLandmarkArrival()
  stage?.dispose()
  stage = undefined
  customReturnPresent = undefined
  hud.clearClock()
  hud.setHasMinimap(false)
  hud.setControlsReady?.(false)
  hud.setMapModalOpen(false)
  mobileControls?.setSceneReady(false)
  applyMovementModes({ fly: false, boost: false, seated: true, muted: false, airborne: false })
  minimapMount.replaceChildren()
  modalMount.replaceChildren()
  if (!preservePreload) root.replaceChildren()
}

async function start() {
  const target = world
  leave(!session && target.id === 'school' && !!root.querySelector('[data-preload]'))
  const { signal } = session = new AbortController()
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
  loading.dataset.state = 'loading'
  loading.dataset.picture = 'waiting'
  loadingLabel.textContent = target.id === 'school' ? '正在进入青阳中学' : '正在进入' + target.name
  sceneProgress.removeAttribute('value')
  pictureProgress.value = 0
  loadingAudio.hidden = !opening || !window.AudioContext
  loadingAudio.textContent = '开启入场声音'
  loadingAudio.setAttribute('aria-pressed', 'false')
  retry.hidden = true
  function fail(message: string) {
    if (signal.aborted) return
    telemetry.trackAssetsLoaded({
      durationMs: performance.now() - loadStartMs,
      outcome: message.includes('超时') ? 'timeout' : 'error',
      ...readAssetCounts(),
      message,
    })
    telemetry.trackError('scene_load_fail', message, { phase: loading.dataset.picture, stages })
    leave()
    loading.hidden = false
    loading.dataset.state = 'error'
    loadingLabel.textContent = message
    retry.hidden = false
  }
  deadline = window.setTimeout(() => fail('场景加载超时，请重试'), 30000)
  try {
    const adapter = await target.load()
    if (signal.aborted) return
    stage = adapter.mount({
      root, signal, notice, opening, fail, hud,
      takeOpeningAudio() {
        const context = pendingAudio
        pendingAudio = undefined
        return context
      },
      progress({ scene, picture }) {
        if (signal.aborted || loading.hidden) return
        sceneProgress.value = scene
        loading.dataset.picture = picture
        stages[picture] ??= Math.round(performance.now() - loadStartMs)
        if (picture === 'compiling' || picture === 'painting') {
          loadingLabel.textContent = picture === 'compiling' ? '正在准备光影' : '正在绘制第一帧'
          pictureProgress.removeAttribute('value')
        } else if (picture === 'drawing') {
          loadingLabel.textContent = '正在搭建校园'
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
      async ready(revealed) {
        if (signal.aborted || loading.dataset.state !== 'loading') return
        clearTimeout(deadline)
        if (!assetsRecorded) {
          assetsRecorded = true
          telemetry.trackAssetsLoaded({
            durationMs: performance.now() - loadStartMs,
            outcome: 'ok',
            ...readAssetCounts(),
          })
        }
        opening = false
        loading.dataset.state = 'revealing'
        sceneProgress.value = pictureProgress.value = 1
        if (!reducedMotion.matches) {
          fade = loading.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 380, fill: 'forwards' })
          try { await fade.finished } catch { return }
        }
        if (signal.aborted) return
        loading.hidden = true
        fade?.cancel()
        fade = undefined
        root.inert = false
        revealed?.()
        releaseLoadingAudio()
        mobileControls?.setSceneReady(true)
        if (!firstFrameRecorded) {
          firstFrameRecorded = true
          const iframeWin = root.querySelector('iframe')?.contentWindow as (Window & { __wegGpuRenderer?: string }) | null
          const sample = collectSample()
          telemetry.trackFirstFrame(performance.now() - loadStartMs, {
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
      bindInput: target => {
        bind(target, signal)
        target.addEventListener('weg:first-movement', () => {
          telemetry.trackAction('movement_input', undefined, collectSample())
        }, { signal, once: true })
        settingsPanel?.bindSceneWindow(target, signal)
        mobileControls?.bindSceneWindow(target, signal)
        telemetry.bindWindowErrors(target, 'school', signal)
      },
    })
    unsubModes = stage.onMovementModeChange?.(applyMovementModes)
    unsubTimeline = stage.onTimelineChange?.(handleTimelineChange)
    const initialModes = stage.getMovementModes?.()
    if (initialModes) applyMovementModes(initialModes)
    stage.enter(active, { timeline })
  } catch {
    fail('未能打开场景，请重试')
  }
}
retry.onclick = () => void start()

function linkForCurrent() {
  const base = timeline === 'moment'
    ? '/?world=' + active.world + '&moment=' + active.id
    : '/?world=' + world.id
  const extras: string[] = []
  if (hudHidden) extras.push('hud=0')
  if (openingSuppressed) extras.push('opening=0')
  if (initialParams.get('cdn') === '0') extras.push('cdn=0')
  const weather = initialParams.get('weather')
  if (weather) extras.push('weather=' + encodeURIComponent(weather))
  return extras.length ? base + '&' + extras.join('&') : base
}

function updateHeart() {
  heart.hidden = timeline !== 'moment'
  if (timeline === 'moment') {
    heart.setAttribute('aria-pressed', String(liked(active)))
  }
}

function updateArrows() {
  for (const arrow of arrows) {
    const { axis, step } = arrow.dataset
    if (axis === 'world') {
      arrow.setAttribute('aria-disabled', 'true')
      arrow.title = '没有新的世界'
      continue
    }
    const next = adjacentTimeline(Number(step))
    arrow.setAttribute('aria-disabled', String(!next))
    if (!next) {
      arrow.title = Number(step) > 0 ? '已在最新的现实世界' : '已是最早的此刻'
    } else if (next.timeline === 'present') {
      arrow.title = '回到现在 · ' + world.name
    } else {
      arrow.title = (next.moment.date ? next.moment.date + ' · ' : '') + next.moment.title
    }
  }
}

function updateCaption() {
  const rail = pastRail(world.id)
  if (timeline === 'present') {
    el('#meta').textContent = '现实世界'
    el('h1').textContent = world.name
  } else if (timeline === 'moment') {
    const idx = rail.indexOf(active)
    const spaceLabel = active.spaceBounds?.label && !active.title.includes(active.spaceBounds.label)
      ? active.spaceBounds.label
      : undefined
    const prefix = [active.date, spaceLabel].filter(Boolean).join(' · ')
    const counter = rail.length > 1 && idx >= 0 ? '　/　' + (idx + 1) + ' of ' + rail.length : ''
    el('#meta').textContent = (prefix || active.creator) + counter
    el('h1').textContent = active.title
  }
  const dots = rail.map(m => {
    const dot = document.createElement('i')
    if (timeline === 'moment' && m === active) dot.className = 'current'
    return dot
  })
  const liveDot = document.createElement('i')
  liveDot.className = timeline === 'present' ? 'live current' : 'live'
  dots.push(liveDot)
  el('#dots').replaceChildren(...dots)
}

function renderView(nextWorld: World, nextTimeline: TimelineMode, nextMoment: Moment, push: boolean) {
  const hadSession = mountedOnce
  const previousWorld = world
  const previousTimeline = timeline
  const previousActive = active
  const changed = !hadSession || previousWorld !== nextWorld || previousTimeline !== nextTimeline || previousActive !== nextMoment

  mountedOnce = true
  world = nextWorld
  timeline = nextTimeline
  active = nextMoment

  if (push) history.pushState(null, '', linkForCurrent())
  else history.replaceState(null, '', linkForCurrent())

  document.title = timeline === 'moment'
    ? active.title + ' · ' + world.name + ' · 无限月读'
    : world.name + ' · 无限月读'
  el('#world').textContent = world.name
  loadingMoment.hidden = false
  loadingMoment.textContent = timeline === 'moment'
    ? (active.date ? active.date + ' · ' : world.name + ' · ') + active.title
    : world.name + ' · 现实世界'

  applyTimelineUI(timeline)
  updateCaption()
  updateHeart()
  updateArrows()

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
      el('#caption').animate([{ opacity: 0, transform: 'translateX(15px)' }, {}], 400)
    }
  }

  if (!session || previousWorld !== world || (changed && loading.dataset.state === 'revealing' && !loading.hidden)) {
    void start()
  } else if (changed) {
    stage?.enter(active, { timeline })
  }
}

function showPresent(targetWorld: World, push = true) {
  const defaultMoment = inWorld(targetWorld.id)[0] ?? first
  renderView(targetWorld, 'present', defaultMoment, push)
}

function showMoment(item: Moment, push = true) {
  const targetWorld = worlds.find(w => w.id === item.world) ?? worlds[0]
  renderView(targetWorld, 'moment', item, push)
}

function route() {
  const params = new URLSearchParams(location.search)
  const id = params.get('moment')
  if (id) {
    const target = find(id)
    if (target) {
      showMoment(target, false)
      return
    }
    showPresent(worlds[0], false)
    notice('未找到该此刻，已回到现实世界')
    return
  }
  const requestedWorld = worlds.find(w => w.id === params.get('world')) ?? worlds[0]
  if (hasSavedPresent()) {
    showPresent(requestedWorld, false)
  } else {
    showMoment(inWorld(requestedWorld.id)[0] ?? first, false)
  }
}

window.addEventListener('popstate', route)
window.addEventListener('storage', updateHeart)
window.addEventListener('pagehide', () => {
  opening = false
  telemetry.flushPageHide(collectSample())
  leave()
})
window.addEventListener('pageshow', e => { if (e.persisted) void start() })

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
}, 15_000)

heart.onclick = () => {
  if (timeline !== 'moment') return
  try {
    toggle(active)
    updateHeart()
    telemetry.trackAction('moment_like', { momentId: active.id, liked: liked(active) }, collectSample())
    notice(liked(active) ? '已收藏到本机' : '已取消收藏')
  } catch { notice('浏览器未允许保存') }
}

mobileControls = mountMobileControls({
  getIframeWindow: () => root.querySelector('iframe')?.contentWindow,
  getMovementModes: () => modes,
  isBlocked: () => hudHidden || !loading.hidden || mapModalOpen || Boolean(settingsPanel?.isOpen()),
})

settingsPanel = mountSettingsPanel({
  settingsBtn,
  getSchool: () => window.__school,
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
    mobileControls?.setSceneReady(loading.hidden)
    if (!root.inert && !mapModalOpen) {
      root.querySelector('iframe')?.contentWindow?.focus()
    }
  },
  notice,
})

route()
document.body.dataset.mounted = ''
