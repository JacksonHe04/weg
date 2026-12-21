import * as T from 'three'
import { applyRadiance } from '../../classroom/radiance'
import { buildArchitecture } from '../../classroom/architecture'
import { buildClassroomPeople } from '../../classroom/classmates'
import { buildCampusCrowd } from '../../classroom/crowd'
import { buildFurniture } from '../../classroom/furniture'
import { buildDoors } from '../../classroom/doors'
import { buildExterior } from '../../classroom/exterior'
import { lakeSurface } from '../../classroom/campus'
import { createDynamicSkySystem } from '../../classroom/sky'
import { createSnowWeather, createStormWeather, WeatherEngine, type WeatherSetOptions } from '../../classroom/weather'
import { ClassroomAudio } from '../../classroom/audio'
import { createClassroomControls } from '../../classroom/controls'
import { batchStaticGroup, resetObstacles } from '../../classroom/parts'
import { createOpticsPipeline, createSunlitDust } from '../../classroom/optics'
import { CORRIDOR_WINDOW, DAYTIME_PRESET as day, PLAYER_SEAT as seat, REAR_VIEW as rear } from '../../classroom/constants'
import {
  createLandmarkArrivalTracker,
  LANDMARK_BY_ID,
  nearestLandmark,
  resolveLandmarkSpawn,
  worldToPlan,
  worldYawToPlanHeading,
} from '../../classroom/landmarks'
import type { WorldPersonaMode } from '../../classroom/characterRoster'
import { getDefaultPlayerAvatar } from '../../classroom/playerAvatar'
import { createVehicleSystem, loadVehiclePrototypes } from '../../classroom/vehicles'
import { clampToOuterRoadBoundary, grade, locate, planLookYaw, siteLevel } from '../../classroom/site'
import {
  createWorldLightingState,
  evaluateFastForwardClock,
  evaluateWorldLighting,
  getLivePresentEpochMs,
  initialDateTimeForMoment,
  nextPresetMinutes,
  WORLD_TIME_SCALE,
  WorldClock,
} from '../../classroom/worldTime'
import { type StartupAssets, injectClassroomRadiance, loadCharacterPrototypes, loadClassroomTextures, probes } from './assets'
import { blackout, characters, daylight, dusk as duskKey, textures } from './keys'
import type { MomentProgressSnapshot, School } from './index'
import { combineSignals, timeoutSignal } from '../../platform/signals'
import { remoteEnabled } from '../../platform/storage'
import { first } from '../../moments'
import {
  createOpeningTrajectory,
  defaultOpeningTarget,
  frameOpening,
  openingSeatPitch,
  windowOpening,
  type OpeningTarget,
  type OpeningTrajectory,
} from './opening'
import type { LoadProgress, MomentSpaceBounds, TimelineExitReason, TimelineMode, WeatherId } from '../../platform/world'

const PRESENT_STORAGE_KEY = 'weg.school.present.v1'

interface PresentSavedState {
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  seated: boolean
  fly: boolean
  boost: boolean
  doors: string[]
  lamp: boolean
  epochMs: number
}

function loadPresentState(): PresentSavedState | null {
  try {
    const raw = localStorage.getItem(PRESENT_STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw) as Partial<PresentSavedState>
    if (
      !data ||
      !Number.isFinite(data.x) ||
      !Number.isFinite(data.y) ||
      !Number.isFinite(data.z) ||
      !Number.isFinite(data.yaw) ||
      !Number.isFinite(data.pitch) ||
      typeof data.seated !== 'boolean'
    ) {
      return null
    }
    const p = { x: data.x!, y: data.z! }
    clampToOuterRoadBoundary(p, seat.radius)
    const clampedY = T.MathUtils.clamp(data.y!, grade + 0.5, 118)
    const clampedPitch = T.MathUtils.clamp(data.pitch!, -1.48, 1.48)
    return {
      x: p.x,
      y: clampedY,
      z: p.y,
      yaw: data.yaw!,
      pitch: clampedPitch,
      seated: data.seated,
      fly: Boolean(data.fly) && !data.seated,
      boost: Boolean(data.boost),
      doors: Array.isArray(data.doors) ? data.doors.filter((d): d is string => typeof d === 'string') : [],
      lamp: Boolean(data.lamp),
      epochMs: typeof data.epochMs === 'number' && Number.isFinite(data.epochMs) ? data.epochMs : getLivePresentEpochMs(),
    }
  } catch {
    return null
  }
}

function isInsideSpaceBounds(pos: T.Vector3, bounds?: MomentSpaceBounds): boolean {
  if (!bounds) return true
  const { min, max } = bounds
  return (
    pos.x >= min[0] &&
    pos.x <= max[0] &&
    pos.y >= min[1] &&
    pos.y <= max[1] &&
    pos.z >= min[2] &&
    pos.z <= max[2]
  )
}

function reportProgress(scene: number, picture: LoadProgress['picture']) {
  window.schoolProgress = { scene, picture }
  window.dispatchEvent(new Event('school-progress'))
}

function fail() {
  document.body.dataset.failed = 'true'
  window.dispatchEvent(new Event('school-failed'))
}

class SchoolAudio extends ClassroomAudio {
  setPower(on: boolean) {
    this.setFanPower(on)
  }
}

const lifetime = new AbortController()
window.addEventListener('pagehide', () => {
  lifetime.abort()
  window.school?.dispose()
}, { once: true })

async function create(): Promise<School> {
  const { signal } = lifetime
  async function nextFrame() {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    signal.throwIfAborted()
  }
  const canvas = document.querySelector('canvas')!
  const renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
  // Skip synchronous gl.getProgramInfoLog / getShaderInfoLog pipeline stalls in production builds.
  renderer.debug.checkShaderErrors = Boolean(import.meta.env.DEV)
  const context = renderer.getContext()
  if (!(context instanceof WebGL2RenderingContext)) throw Error('WebGL 2 unavailable')
  const gl = context
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info')
    const gpuName = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : ''
    if (gpuName) {
      ;(window as Window & { __wegGpuRenderer?: string }).__wegGpuRenderer = gpuName
    }
  } catch {
    /* ignore WebGL debug info restrictions */
  }
  canvas.addEventListener('webglcontextlost', () => {
    try {
      const Ev = (window.parent as Window & { CustomEvent?: typeof CustomEvent }).CustomEvent || CustomEvent
      window.parent.dispatchEvent(new Ev('weg:school-error', { detail: { kind: 'webglcontextlost', message: 'WebGL context lost' } }))
    } catch {
      /* ignore */
    }
    fail()
  }, { signal })
  // Reserve time inside the host deadline for building the scene and the GPU fence.
  // Network expiry should select fallbacks, whereas page disposal must cancel the boot.
  // The preloaded frame starts before the platform adapter mounts. This hint only
  // orders downloads. enter() remains authoritative for the actual timeline.
  const params = new URLSearchParams(window.parent.location.search)
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const flyIn = params.get('opening') !== '0' && !motion.matches
  const moment = params.get('moment')
  const past = Boolean(moment) || !loadPresentState()
  const classroom = past && !['noon-field', 'national-day', 'gaokao-eve'].includes(moment ?? '')
  const primary = characters.filter(file => past
    ? file.endsWith('/teacher_male_senior.glb') || (classroom ? file.startsWith('characters/student_') : file.includes('/walk_'))
    : file.endsWith('/fatguga.glb') || file.includes('/accessories/'))
  const startup: StartupAssets = {
    classroom,
    network: combineSignals(signal, timeoutSignal(flyIn ? 4_000 : 6_000)),
    afterPaint: [],
  }
  let assetsReady = 0
  const assetCount = textures.length + (flyIn ? 0 : primary.length) + 1 // suit mask loads separately, vehicles count as one group
  const assetReady = () => reportProgress(++assetsReady / assetCount, 'waiting')
  reportProgress(0, 'waiting')
  const environment = Promise.all([
    loadClassroomTextures(signal, assetReady, startup),
    probes(daylight, false, startup.network).then(field => { assetReady(); return field }),
    probes(undefined, true),
  ])
  // During the aerial approach, stream the cast in parallel. Slow models must
  // neither delay the first view nor get cancelled and re-downloaded on landing.
  const vehicles = loadVehiclePrototypes(signal, startup.network).then(models => { assetReady(); return models })
  let available: Map<string, T.Group> | undefined
  const cast = loadCharacterPrototypes(signal, flyIn ? undefined : assetReady, flyIn ? signal : startup.network, primary)
    .then(models => (available = models))
  // If navigation cancels the environment first, these promises still have handlers.
  void Promise.allSettled([cast, vehicles])
  const [materials, sunField, moonField] = await environment
  performance.mark('school-materials')
  signal.throwIfAborted()
  let duskField: T.Data3DTexture | undefined
  void probes(duskKey, false, signal).then(field => {
    if (!signal.aborted) duskField = field
  }).catch(() => {})

  await nextFrame()
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(seat.fov, 1, .08, 760)
  const torch = new T.SpotLight(0xffdead, 0, 14, .54, .72)
  torch.target.position.z = -1
  camera.add(torch, torch.target)
  const sun = new T.DirectionalLight(day.sunColor, day.sunIntensity)
  sun.position.copy(day.sunDir).multiplyScalar(29)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 60 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = .008
  sun.shadow.bias = -.000065
  const fill = new T.HemisphereLight(0xe6effa, 0x6f7784, .22)
  // Four dynamic warm sodium streetlamp pools track nearest lampposts at dusk & stormy night (stay lit during classroom outage!)
  const streetLights = [
    new T.PointLight(0xffb454, 0, 38, 1.45),
    new T.PointLight(0xffb454, 0, 38, 1.45),
    new T.PointLight(0xffb454, 0, 38, 1.45),
    new T.PointLight(0xffb454, 0, 38, 1.45),
  ]
  const nearestLampPositions = [
    new T.Vector3(0, -100, 0),
    new T.Vector3(0, -100, 0),
    new T.Vector3(0, -100, 0),
    new T.Vector3(0, -100, 0),
  ]
  const roomNightFill = new T.PointLight(0xfff1d6, 0, 12, 1.6)
  roomNightFill.position.set(0, 3.15, 0)
  scene.add(camera, sun, sun.target, fill, roomNightFill, ...streetLights)

  resetObstacles()
  const room = buildArchitecture(materials, 0, true)
  const desks = buildFurniture(materials)
  const { doors, group } = buildDoors(materials)
  await nextFrame()
  performance.mark('school-room')
  const campus = buildExterior(materials)
  const skySystem = createDynamicSkySystem(renderer, scene, campus.skyMesh, materials.sky[0])
  performance.mark('school-exterior')
  const vehiclePrototypes = await vehicles
  const initialCast = flyIn ? available : await cast
  const characterPrototypes = initialCast ?? new Map<string, T.Group>()
  document.body.dataset.loadedCharacters = String(characterPrototypes.size)
  document.body.dataset.deferredCharacters = String(characters.length - characterPrototypes.size)
  performance.mark('school-models')
  signal.throwIfAborted()
  document.body.dataset.networkExpired = String(startup.network.aborted)
  document.body.dataset.deferredTextures = String(startup.afterPaint.length)
  reportProgress(1, 'drawing')
  const initialPersona: WorldPersonaMode = past ? 'moment' : 'present'
  const people = buildClassroomPeople(desks.seatAnchors, characterPrototypes, initialPersona)
  desks.dynamicGroup.add(people.group)
  const campusCrowd = buildCampusCrowd(characterPrototypes, initialPersona)
  const vehicleSystem = createVehicleSystem({ prototypes: vehiclePrototypes })
  const rainUniform = { value: 0 }
  const lake = lakeSurface(
    materials,
    campus.foliageUniforms.time,
    skySystem.uniforms.uSunDir,
    rainUniform,
    skySystem.uniforms,
  )
  await nextFrame()
  const interior = batchStaticGroup(desks.staticGroup)
  desks.staticGroup.children.length = 0
  const batchedStatic = [room.staticGroup, campus.staticGroup, campus.site].map(g => {
    const merged = batchStaticGroup(g)
    g.children.length = 0
    return merged
  })
  scene.add(...batchedStatic,
    interior, desks.dynamicGroup, campusCrowd.group, vehicleSystem.group, campus.grass.group, campus.atmosphereMoments.group, group, campus.skyMesh, lake)
  const sash = room.corridorSash!
  const sashTravel = (CORRIDOR_WINDOW.z1 - CORRIDOR_WINDOW.z0) / 4
  scene.add(sash)

  const lighting = injectClassroomRadiance(
    scene,
    sunField,
    materials.patinaNoise,
    materials.weathering,
    materials.sky[0],
    skySystem.uniforms,
  )
  const playerGroup = getDefaultPlayerAvatar()?.group
  if (playerGroup) {
    const lightAvatar = () => {
      applyRadiance(playerGroup, lighting)
      renderer.shadowMap.needsUpdate = true
    }
    playerGroup.addEventListener('childadded', lightAvatar)
    signal.addEventListener('abort', () => playerGroup.removeEventListener('childadded', lightAvatar), { once: true })
  }
  // Keep the first cast live while the remaining models arrive. Do not reset
  // pedestrians, seats, player pose or lighting when switching timelines.
  async function attachCast() {
    await nextFrame()
    people.refreshModels()
    applyRadiance(people.group, lighting)
    await nextFrame()
    campusCrowd.refreshModels()
    applyRadiance(campusCrowd.group, lighting)
    renderer.shadowMap.needsUpdate = true
  }
  startup.afterPaint.unshift(async () => {
    if (!initialCast) {
      for (const [id, model] of await cast) characterPrototypes.set(id, model)
      if (characterPrototypes.size) await attachCast()
    }
    const remaining = characters.filter(file => !characterPrototypes.has(file.slice('characters/'.length, -'.glb'.length)))
    const count = characterPrototypes.size
    await loadCharacterPrototypes(signal, undefined, signal, remaining, characterPrototypes)
    if (signal.aborted) return
    if (characterPrototypes.size !== count) await attachCast()
    document.body.dataset.castReady = 'true'
  })
  const stormWeather = createStormWeather(scene)
  const snowWeather = createSnowWeather(scene)
  const lesson = document.createElement('canvas')
  lesson.width = 768
  lesson.height = 432
  const board = lesson.getContext('2d')!
  board.fillStyle = '#203f36'
  board.fillRect(0, 0, 768, 432)
  board.fillStyle = '#fffbe8'
  board.font = '42px serif'
  board.fillText('第 12 题　圆与切线', 50, 78)
  board.beginPath()
  board.arc(384, 245, 132, 0, Math.PI * 2)
  board.moveTo(384, 245)
  board.lineTo(516, 245)
  board.lineTo(516, 96)
  board.lineTo(516, 395)
  board.strokeStyle = '#fffbe8'
  board.lineWidth = 4
  board.stroke()
  const question = new T.CanvasTexture(lesson)
  question.colorSpace = T.SRGBColorSpace
  const displays: T.MeshStandardMaterial[] = []
  const indoorEmissive = new Map<T.MeshStandardMaterial, number>()
  const emergencyLights: T.MeshStandardMaterial[] = []
  scene.traverse(object => {
    if (!(object instanceof T.Mesh)) return
    for (const mat of [object.material].flat()) {
      if (mat instanceof T.MeshStandardMaterial && mat.emissiveIntensity && mat.emissive.getHex()) {
        if (mat === campus.nightLights.windows || mat === campus.nightLights.lamps) continue
        if (mat.userData.finish === 'emergency') {
          emergencyLights.push(mat)
          continue
        }
        indoorEmissive.set(mat, mat.emissiveIntensity)
        if (mat.map === materials.broadcast) displays.push(mat)
      }
    }
  })
  const dust = createSunlitDust(scene, sun)
  const optics = createOpticsPipeline(renderer, scene, camera, sun, campus.grass.update)
  if (typeof lake.userData.configureReflection === 'function') {
    lake.userData.configureReflection({
      hideDuringReflection: [
        campus.grass.group,
        vehicleSystem.visualsGroup,
        campusCrowd.group,
        campus.atmosphereMoments.group,
        interior,
        desks.dynamicGroup,
        group,
        stormWeather.group,
        snowWeather.group,
      ],
      getQualityTier: () => optics.getQualityTierName(),
    })
  }
  let holdFrame = false
  let redraw = true
  const resize = () => {
    redraw = true
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    optics.resize(innerWidth, innerHeight)
  }
  resize()
  window.addEventListener('resize', resize, { signal })
  const audio = new SchoolAudio()
  const hint = document.querySelector<HTMLElement>('#move-hint')!
  const hideHint = () => hint.classList.remove('visible')
  const controls = createClassroomControls(canvas, camera, doors, desks.seatInteractMeshes, audio, hideHint)
  controls.setVehicleSystem(vehicleSystem)
  if (!document.getElementById('weg-mobile-host-css')) {
    const hostStyle = document.createElement('style')
    hostStyle.id = 'weg-mobile-host-css'
    hostStyle.textContent =
      'body[data-weg-mobile-host="1"] #touch-pad, body[data-weg-mobile-host="1"] #action-prompt { display: none !important; }\n' +
      'body[data-weg-mobile-host="1"] .keys-hint { display: none !important; }\n' +
      'body[data-weg-mobile-host="1"] .touch-hint { display: inline !important; }'
    document.head.append(hostStyle)
  }

  const promptBtnEl = document.getElementById('action-prompt') as HTMLButtonElement | null
  const promptKeyEl = document.getElementById('action-key')
  const promptLabelEl = document.getElementById('action-label')
  let lastTargetSig = ''
  const emitParentEvent = (name: string, detail: Record<string, unknown>) => {
    try {
      const Ev = (window.parent as Window & { CustomEvent?: typeof CustomEvent }).CustomEvent || CustomEvent
      window.parent.dispatchEvent(new Ev(name, { detail }))
    } catch {
      /* ignore cross-window dispatch error */
    }
  }
  const publishInteractionTarget = () => {
    if (!promptBtnEl || !promptKeyEl || !promptLabelEl) return
    const hasTarget = !promptBtnEl.hidden
    const rawKey = (promptKeyEl.textContent || '').trim()
    const key = rawKey === 'F' ? 'F' : rawKey === 'E' ? 'E' : null
    const label = hasTarget ? (promptLabelEl.textContent || '').trim() : ''
    const sig = `${hasTarget ? 1 : 0}|${key ?? ''}|${label}`
    if (sig === lastTargetSig) return
    lastTargetSig = sig
    emitParentEvent('weg:interaction-target', { hasTarget, key, label })
  }
  if (promptBtnEl && promptKeyEl && promptLabelEl) {
    const observer = new MutationObserver(publishInteractionTarget)
    observer.observe(promptBtnEl, { attributes: true, attributeFilter: ['hidden'] })
    observer.observe(promptKeyEl, { childList: true, characterData: true, subtree: true })
    observer.observe(promptLabelEl, { childList: true, characterData: true, subtree: true })
    signal.addEventListener('abort', () => observer.disconnect(), { once: true })
    publishInteractionTarget()
    promptBtnEl.addEventListener(
      'click',
      () => {
        const key = (promptKeyEl.textContent || '').trim()
        const label = (promptLabelEl.textContent || '').trim()
        const action = key === 'F' ? 'vehicle_toggle' : 'interact_e'
        emitParentEvent('weg:school-action', { action, label })
        if (label.includes('彩蛋')) emitParentEvent('weg:school-action', { action: 'easter_egg', label })
        if (label.includes('电动门')) emitParentEvent('weg:school-action', { action: 'electric_gate', label })
      },
      { capture: true, signal },
    )
  }
  window.addEventListener(
    'keydown',
    ev => {
      if (ev.repeat || ev.metaKey || ev.ctrlKey || ev.altKey || !document.body.classList.contains('ready')) return
      const label = promptBtnEl && !promptBtnEl.hidden ? (promptLabelEl?.textContent || '').trim() : ''
      if (ev.code === 'Space') {
        emitParentEvent('weg:school-action', { action: controls.getFlyMode() ? 'fly_vertical' : 'jump' })
      } else if (ev.code === 'KeyE') {
        emitParentEvent('weg:school-action', { action: 'interact_e', label })
        if (label.includes('彩蛋')) emitParentEvent('weg:school-action', { action: 'easter_egg', label })
        if (label.includes('电动门')) emitParentEvent('weg:school-action', { action: 'electric_gate', label })
      } else if (ev.code === 'KeyF') {
        emitParentEvent('weg:school-action', { action: 'vehicle_toggle', label })
      } else if (ev.code === 'KeyV') {
        emitParentEvent('weg:school-action', { action: 'fly_toggle', fly: !controls.getFlyMode() })
      } else if (ev.code === 'KeyP') {
        emitParentEvent('weg:school-action', { action: 'camera_1p3p' })
      } else if (ev.code === 'KeyM') {
        emitParentEvent('weg:school-action', { action: 'mute_toggle' })
      }
    },
    { capture: true, signal },
  )
  const lamp = document.querySelector<HTMLButtonElement>('#lamp')!
  const line = document.querySelector<HTMLElement>('#line')!
  const skip = document.querySelector<HTMLButtonElement>('#skip-opening')!
  const sound = document.querySelector<HTMLButtonElement>('#opening-audio')!
  document.getElementById('door')?.remove()

  const worldClock = new WorldClock(14 * 60, getLivePresentEpochMs())
  const lightState = createWorldLightingState()
  const weatherEngine = new WeatherEngine()
  let weatherState = weatherEngine.snapshot()
  const tmpTintColor = new T.Color()
  const fog = new T.FogExp2(day.fogColor, day.fogDensity)
  scene.fog = fog

  let current = first
  let currentTimeline: TimelineMode = 'present'
  let personaMode: WorldPersonaMode = 'present'
  let presentManualOffsetMs = 0
  let timeScaleOverride: number | null = null
  let hasEntered = false
  let age = 0, elapsed = 0, speed = 1, previous = 0, lastShadow = -1, wind = 0
  let fpsAvg = 0
  let frameCount = 0
  let frameWindow = 0
  let momentElapsedMinutes = 0
  let waking = false, cut = false, savedLamp = false, outdoor = false

  function applyPersonaMode(mode: WorldPersonaMode) {
    personaMode = mode
    people.setWorldPersonaMode(mode)
    campusCrowd.setWorldPersonaMode(mode)
    applyRadiance(people.group, lighting)
    applyRadiance(campusCrowd.group, lighting)
  }
  let special: T.Data3DTexture | undefined
  let pending: AbortController | undefined
  let opening: { time: number; playing: boolean; trajectory: OpeningTrajectory } | undefined
  let fastForward:
    | {
        fromEpochMs: number
        fromMinutes: number
        elapsed: number
        duration: number
        cycles: number
        reason: TimelineExitReason
      }
    | undefined
  const timelineListeners = new Set<(timeline: TimelineMode, reason?: TimelineExitReason) => void>()
  const arrivalListeners = new Set<(name: string, subtitle?: string) => void>()
  const arrivalTracker = createLandmarkArrivalTracker({ dwellMs: 450, exitMargin: 4.5, cooldownMs: 90_000 })
  let painted: (() => void) | undefined
  let queuedPaint = 0
  let hasDrawn = false
  let started = false
  let firstFrame: WebGLSync | null = null
  let lastSavedAt = 0
  let lastSavedSig = ''

  function emitTimelineChange(next: TimelineMode, reason?: TimelineExitReason) {
    for (const cb of timelineListeners) {
      try {
        cb(next, reason)
      } catch {
        /* ignore subscriber error */
      }
    }
  }

  function startFastForward(reason: TimelineExitReason) {
    if (fastForward || currentTimeline === 'present') return
    if (opening) {
      const t = opening.trajectory.target
      stopOpening()
      applyTargetPose(t)
      document.body.classList.add('ready')
    }
    hideHint()
    waking = false
    line.textContent = ''
    if (cut) power(false)
    fastForward = {
      fromEpochMs: worldClock.epochMs,
      fromMinutes: worldClock.minutes,
      elapsed: 0,
      duration: 3.2,
      cycles: 5,
      reason,
    }
    currentTimeline = 'returning'
    emitTimelineChange('returning', reason)
  }

  function savePresentState(force = false) {
    if (currentTimeline !== 'present' || !hasEntered || opening) return
    const now = performance.now()
    if (!force && now - lastSavedAt < 500) return
    const pos = controls.getPosition()
    const { yaw, pitch } = controls.getAngles()
    const modes = controls.getMovementModes()
    const openDoors = doors.filter(d => d.isOpen).map(d => d.id)
    const epochMs = worldClock.epochMs
    const sig = `${pos.x.toFixed(2)},${pos.y.toFixed(2)},${pos.z.toFixed(2)},${yaw.toFixed(2)},${pitch.toFixed(2)},${modes.seated ? 1 : 0},${modes.fly ? 1 : 0},${modes.boost ? 1 : 0},${openDoors.join('|')},${savedLamp ? 1 : 0},${Math.floor(epochMs / 60000)}`
    if (!force && sig === lastSavedSig) return
    lastSavedAt = now
    lastSavedSig = sig
    const payload: PresentSavedState = {
      x: +pos.x.toFixed(4),
      y: +pos.y.toFixed(4),
      z: +pos.z.toFixed(4),
      yaw: +yaw.toFixed(4),
      pitch: +pitch.toFixed(4),
      seated: modes.seated,
      fly: modes.fly,
      boost: modes.boost,
      doors: openDoors,
      lamp: savedLamp,
      epochMs,
    }
    try {
      localStorage.setItem(PRESENT_STORAGE_KEY, JSON.stringify(payload))
    } catch {
      /* Storage may be restricted in private browsing */
    }
  }

  function frameShadow(x: number, z: number, y = 1.5) {
    const highAerial = y > 16
    const range = highAerial ? 92 : outdoor ? 42 : 10
    Object.assign(sun.shadow.camera, {
      left: -range, right: range, top: range, bottom: -range,
      near: 1, far: highAerial ? 260 : outdoor ? 195 : 60,
    })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.normalBias = highAerial ? .075 : outdoor ? .042 : .008
    sun.shadow.bias = highAerial ? -.00035 : outdoor ? -.00024 : -.000065
    sun.target.position.set(outdoor ? x : 0, 1, outdoor ? z : 0)
    sun.position.copy(lightState.sunDir).multiplyScalar(highAerial ? 128 : outdoor ? 92 : 29).add(sun.target.position)
    renderer.shadowMap.needsUpdate = true
  }

  function updateStreetLightPools(px: number, pz: number, strength: number) {
    const positions = campus.nightLights.lampPositions
    const bestIdx = [-1, -1, -1, -1]
    const bestD = [Infinity, Infinity, Infinity, Infinity]
    for (let i = 0; i < positions.length; i++) {
      const [lx, lz] = positions[i]
      const d = (lx - px) * (lx - px) + (lz - pz) * (lz - pz)
      for (let slot = 0; slot < 4; slot++) {
        if (d < bestD[slot]) {
          for (let j = 3; j > slot; j--) {
            bestD[j] = bestD[j - 1]
            bestIdx[j] = bestIdx[j - 1]
          }
          bestD[slot] = d
          bestIdx[slot] = i
          break
        }
      }
    }
    const inside602 = Math.abs(px) < 4.1 && Math.abs(pz) < 5.0
    const pointScale = inside602 ? 0.08 : 1.0
    for (let k = 0; k < 4; k++) {
      const idx = bestIdx[k]
      if (idx < 0 || strength <= 0.02) {
        streetLights[k].intensity = 0
        nearestLampPositions[k].set(0, -100, 0)
        lighting.uLampPos.value[k].set(0, -100, 0)
        continue
      }
      const [lx, lz] = positions[idx]
      const ly = grade + 5.35
      streetLights[k].position.set(lx, ly, lz)
      streetLights[k].intensity = strength * pointScale * (k < 2 ? 26.0 : 18.0)
      nearestLampPositions[k].set(lx, ly, lz)
      lighting.uLampPos.value[k].set(lx, ly, lz)
    }
    lighting.uLampStrength.value = strength
  }

  function applyWorldLighting(forceShadow = false) {
    evaluateWorldLighting(worldClock.minutes, lightState)
    const stormNow = Math.max(weatherState.stormWeight, cut ? 1.0 : 0)
    const rainNow = Math.max(weatherState.rainStrength, cut ? 1.0 : 0)
    const snowNow = cut ? 0 : weatherState.snowStrength
    const overcastNow = Math.max(weatherState.overcast, cut ? 1.0 : 0)
    const wetnessNow = Math.max(weatherState.wetness, cut ? 0.95 : 0)
    const nightNow = Math.max(lightState.nightWeight, cut ? 0.96 : 0)
    const sunAtten = cut ? 0.08 : weatherState.sunAttenuation
    const fogDensityNow = Math.max(0.0014, lightState.fogDensity + weatherState.fogBoost)

    skySystem.update({
      sunDir: lightState.sunDir,
      sunColor: lightState.sunColor,
      skyTop: lightState.skyTop,
      skyHorizon: lightState.skyHorizon,
      fillGround: lightState.fillGround,
      duskWeight: lightState.duskWeight,
      nightWeight: nightNow,
      overcastWeight: overcastNow,
      stormWeight: stormNow,
      snowWeight: snowNow,
      cloudCover: cut ? 0.96 : weatherState.cloudCover,
      sunVisible: lightState.sunVisible * sunAtten,
      fogDensity: fogDensityNow,
      rareSunset: weatherState.rareSunset,
      rareMilkyWay: weatherState.rareMilkyWay,
      creamyWeight: weatherState.creamyWeight,
      lightningEnabled: weatherState.lightningEnabled || cut,
      minutes: worldClock.minutes,
      elapsed,
      isFastForward: Boolean(fastForward),
      forceProbe: forceShadow,
      insideRoom: !outdoor,
    })

    const useDuskSky = lightState.duskWeight > 0.42
    lighting.uSky.value = materials.sky[useDuskSky ? 1 : 0]

    fog.color.copy(lightState.fogColor)
    if (overcastNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x0b1120 : 0xa5b1bd)
      fog.color.lerp(tmpTintColor, overcastNow * 0.72)
    }
    if (stormNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x091122 : 0x5c6876)
      fog.color.lerp(tmpTintColor, stormNow * 0.65)
    }
    if (snowNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x101828 : 0xd0d8e2)
      fog.color.lerp(tmpTintColor, snowNow * 0.78)
    }
    fog.density = fogDensityNow

    const lightningLift = skySystem.uniforms.uLightning.value * stormNow
    sun.color.copy(lightState.sunColor)
    if (overcastNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x708cb8 : 0xdbe3ec)
      sun.color.lerp(tmpTintColor, overcastNow * 0.45)
    }
    sun.intensity = lightState.sunIntensity * sunAtten + lightningLift * 1.15
    sun.position.copy(lightState.sunDir).multiplyScalar(outdoor ? 92 : 29).add(sun.target.position)

    fill.color.copy(lightState.fillColor)
    fill.groundColor.copy(lightState.fillGround)
    if (overcastNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x263550 : 0xb4c0cd)
      fill.color.lerp(tmpTintColor, overcastNow * 0.65)
    }
    if (snowNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x263650 : 0xd6dfe8)
      fill.color.lerp(tmpTintColor, snowNow * 0.75)
      tmpTintColor.setHex(nightNow > 0.5 ? 0x162234 : 0xbac4d2)
      fill.groundColor.lerp(tmpTintColor, snowNow * 0.85)
    }
    const overcastFillLift = overcastNow * (1 - nightNow) * (1 - stormNow * 0.7) * 0.24
    const snowFillLift = snowNow * (1 - nightNow) * 0.26
    fill.intensity = (cut ? 0.14 : lightState.fillIntensity + overcastFillLift + snowFillLift) + lightningLift * 0.22

    // Indoor classroom lights: off during outage, very subtle in blazing noon sun so sunlight owns the room!
    const indoorLit = cut ? 0 : lightState.indoorLight
    lighting.uIndoorLight.value = indoorLit
    // Strictly driven by decoupled weather: clear dry nights have zero wetness & zero rain!
    lighting.uWetness.value = wetnessNow
    lighting.uRain.value = rainNow
    lighting.uSnow.value = snowNow
    lighting.uTime.value = elapsed
    rainUniform.value = rainNow
    campus.atmosphereMoments.setSnowStrength(snowNow)
    campus.foliageUniforms.wind.value = cut ? 3.3 : weatherState.windScale

    for (const [material, base] of indoorEmissive) {
      const isDisplay = displays.includes(material)
      const scale = cut ? 0 : isDisplay ? (nightNow > 0.7 ? 0 : 1) : Math.max(0.08, indoorLit)
      material.emissiveIntensity = base * scale
    }
    for (const em of emergencyLights) {
      em.emissiveIntensity = cut || nightNow > 0.65 ? 2.1 : 0.25
    }
    roomNightFill.intensity = !cut && lightState.nightWeight > 0.3 && indoorLit > 0.1 ? lightState.nightWeight * 2.2 : 0

    if (lightState.probeChoice === 'night' || cut) {
      lighting.uProbeField.value = special ?? moonField
    } else if (lightState.probeChoice === 'dusk' && duskField) {
      lighting.uProbeField.value = duskField
    } else {
      lighting.uProbeField.value = sunField
    }

    // Independent campus streetlight circuit stays warmly lit at dusk & night even during classroom power outage!
    const nightOut = Math.max(lightState.campusLights, cut ? 1 : 0)
    campus.nightLights.setNightWeight(nightOut)
    updateStreetLightPools(camera.position.x, camera.position.z, nightOut)

    if (cut) scene.environmentIntensity *= 0.68

    const weatherExposureScale = T.MathUtils.lerp(
      T.MathUtils.lerp(1.0, 1.1, overcastNow * (1 - nightNow) * (1 - stormNow * 0.65)),
      0.98,
      snowNow * (1 - nightNow),
    )
    const exposure = cut ? 1.1 : lightState.exposure * weatherExposureScale
    optics.light({
      sunDir: lightState.sunDir,
      exposure,
      shaftStrength: cut || overcastNow > 0.35 || stormNow > 0.25 || snowNow > 0.2 ? 0 : lightState.shaftStrength * sunAtten,
      duskWeight: lightState.duskWeight,
      nightWeight: nightNow,
      overcastWeight: overcastNow,
      stormWeight: stormNow,
    })

    if (forceShadow) renderer.shadowMap.needsUpdate = true
  }

  function applyTargetPose(target: OpeningTarget) {
    controls.setPose(target.x, target.z, target.yaw, target.pitch, Boolean(target.seated), target.y, Boolean(target.fly))
  }

  function stopOpening() {
    if (!opening) return
    opening = undefined
    sash.position.z = 0
    skip.hidden = true
    sound.hidden = true
    getDefaultPlayerAvatar()?.setVisible(true)
  }
  function takeOver(focus = false) {
    if (!opening) return
    const target = opening.trajectory.target
    stopOpening()
    applyTargetPose(target)
    document.body.classList.add('ready')
    hint.classList.add('visible')
    if (focus) canvas.focus({ preventScroll: true })
  }
  skip.onclick = () => takeOver(true)
  const toggleOpeningSound = () => {
    if (audio.isPlaying) {
      controls.toggleMute()
    } else {
      audio.start()
    }
  }
  sound.onclick = toggleOpeningSound
  canvas.addEventListener('pointerup', () => { if (opening?.playing) audio.start() }, { signal })
  motion.addEventListener('change', () => { if (motion.matches && opening?.playing) takeOver() }, { signal })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (opening?.playing) takeOver()
      savePresentState(true)
    }
  }, { signal })
  window.addEventListener('pagehide', () => savePresentState(true), { signal })
  window.addEventListener('keydown', event => {
    if (!opening?.playing || event.repeat || !['Escape', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyM'].includes(event.code)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.code === 'KeyM') toggleOpeningSound()
    else takeOver(true)
  }, { capture: true, signal })

  function light(on: boolean) {
    savedLamp = on
    torch.intensity = cut && on ? 6.5 : 0
    lamp.textContent = torch.intensity ? '关手电' : '开手电'
  }
  lamp.onclick = () => light(!savedLamp)
  function interrupt() { waking = false }
  for (const event of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(event, interrupt, { signal })
  window.addEventListener('keydown', event => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
    if (event.code === 'KeyL' && cut) lamp.click()
    if (event.code === 'KeyT' && document.body.classList.contains('ready') && !fastForward) {
      worldClock.setMinutes(nextPresetMinutes(worldClock.minutes))
      if (currentTimeline === 'present') {
        presentManualOffsetMs = worldClock.epochMs - getLivePresentEpochMs()
      }
      applyWorldLighting(true)
    }
  }, { signal })

  function power(off: boolean) {
    cut = off
    for (const screen of displays) {
      screen.color.setHex(off ? 0 : 0xffffff)
      screen.map = screen.emissiveMap = current.behavior === 'wake' ? question : materials.broadcast
    }
    // Silence ceiling fans on power cut while keeping outdoor rainstorm & thunder audio running!
    audio.setPower(!off)
    lamp.hidden = !off
    light(savedLamp)
    applyWorldLighting(true)
  }

  function animate(now: number) {
    if (firstFrame) {
      const status = gl.clientWaitSync(firstFrame, 0, 0)
      if (status === gl.TIMEOUT_EXPIRED) return
      gl.deleteSync(firstFrame)
      firstFrame = null
      if (status === gl.WAIT_FAILED || gl.isContextLost()) return fail()
      hasDrawn = true
      reportProgress(1, 'done')
      queuePaint()
      // Do not compete with the cover handoff. The shared queue still limits concurrency.
      requestAnimationFrame(() => {
        if (!signal.aborted) void Promise.allSettled(startup.afterPaint.splice(0).map(load => load()))
      })
      return
    }
    // Only the preview needs continuous rendering while the entry form is open.
    if (holdFrame && hasDrawn && !redraw && !painted) { previous = 0; return }
    redraw = false
    const step = holdFrame ? 0 : (now - (previous || now)) / 1000
    const dt = Math.min(.06, Math.max(0, step))
    previous = now
    if (step > 0 && step < 1) {
      frameWindow += step
      frameCount++
      if (frameWindow >= 0.8) {
        fpsAvg = frameCount / frameWindow
        frameCount = 0
        frameWindow = 0
      }
    }
    age += dt
    elapsed += dt

    if (fastForward) {
      fastForward.elapsed += dt
      const progress = Math.min(1, fastForward.elapsed / fastForward.duration)
      const liveTargetEpochMs = getLivePresentEpochMs()
      const targetMinutes = (((liveTargetEpochMs % 86_400_000) + 86_400_000) % 86_400_000) / 60_000
      const sample = evaluateFastForwardClock(
        fastForward.fromEpochMs,
        liveTargetEpochMs,
        fastForward.fromMinutes,
        targetMinutes,
        progress,
        fastForward.cycles,
      )
      worldClock.setEpochMs(sample.displayEpochMs)
      if (progress >= 1) {
        const finishedReason = fastForward.reason
        fastForward = undefined
        currentTimeline = 'present'
        presentManualOffsetMs = 0
        timeScaleOverride = null
        worldClock.setEpochMs(getLivePresentEpochMs())
        weatherEngine.setMode('present', undefined, 'none', false)
        weatherState = weatherEngine.update(0, elapsed)
        campus.atmosphereMoments.setActiveMoment(null)
        applyPersonaMode('present')
        applyWorldLighting(true)
        savePresentState(true)
        emitTimelineChange('present', finishedReason)
      }
    } else if (timeScaleOverride !== null) {
      if (timeScaleOverride !== 0) {
        worldClock.setEpochMs(worldClock.epochMs + dt * timeScaleOverride * 1000)
      }
    } else if (currentTimeline === 'present') {
      // Present World strictly advances 1:1 with real system time
      worldClock.setEpochMs(getLivePresentEpochMs() + presentManualOffsetMs)
    } else {
      // Inside a past Moment, time advances at 60x (1 real second = 1 virtual minute)
      worldClock.advance(dt)
    }

    const isPastMoment = currentTimeline === 'moment'
    const wake = isPastMoment && current.behavior === 'wake'
    if (isPastMoment && current.behavior === 'outage' && !cut && !opening && age > 1.4) power(true)
    if (waking && !opening && age < 2.3) {
      const { x, z } = controls.getPosition()
      const pitch = T.MathUtils.lerp(-1.15, -.08, T.MathUtils.smootherstep(age, .28, 2.3))
      controls.setPose(x, z, controls.getAngles().yaw, pitch, controls.isSeated())
    }
    const words = wake && !opening && age > 1.2 && age < 6 ? '「 看下一题，先把辅助线画出来。 」' : ''
    if (line.textContent !== words) line.textContent = words
    speed = T.MathUtils.damp(speed, cut ? 0 : wake ? .65 : 1, cut ? .95 : 3, dt)
    if (speed < .008) speed = 0
    wind += dt * speed
    desks.paperUniforms.time.value = wind
    campus.foliageUniforms.time.value = elapsed
    desks.motions.forEach(update => update(elapsed))
    people.update(elapsed, lightState.nightWeight, cut)
    desks.fans.forEach((fan, i) => {
      fan.angle = (fan.angle + dt * fan.speed * speed) % (2 * Math.PI)
      fan.rotor.rotation.y = fan.angle
      lighting.uFanAngles.value.setComponent(i, fan.angle)
    })
    // Sync physical 602 classroom wall clock directly with the 60x 24h world clock!
    const seconds = worldClock.minutes * 60
    const { hour, minute, second } = desks.clockHands
    for (const [hand, period] of [[hour, 43200], [minute, 3600], [second, 60]] as const) {
      hand.rotation.z = -2 * Math.PI * seconds / period
    }
    const cameraStep = Math.min(.25, step)
    if (opening?.playing) {
      opening.time += cameraStep
      sash.position.z = sashTravel * windowOpening(opening.time)
      const soundLabel = audio.isPlaying && !audio.isMuted ? '静音' : '开启声音'
      if (sound.textContent !== soundLabel) sound.textContent = soundLabel
      if (opening.time >= opening.trajectory.duration) takeOver()
    }
    let open = 0
    for (const door of doors) {
      if (door.update(opening ? cameraStep : dt) > .02) renderer.shadowMap.needsUpdate = true
      open = Math.max(open, door.angle / door.maxAngle)
    }
    if (opening) frameOpening(camera, opening.time, opening.trajectory)
    else {
      controls.setNightWeight(Math.max(lightState.nightWeight, cut ? 0.96 : 0))
      controls.update(dt, elapsed)
      const playerPosNow = controls.getPosition()
      if (!fastForward && document.body.classList.contains('ready')) {
        const arrival = arrivalTracker.update(playerPosNow.x, playerPosNow.y, playerPosNow.z, now)
        if (arrival) {
          for (const cb of arrivalListeners) {
            try {
              cb(arrival.zone.name, arrival.zone.subtitle)
            } catch {
              /* ignore arrival listener error */
            }
          }
        }
      }
      if (currentTimeline === 'moment' && !fastForward && document.body.classList.contains('ready')) {
        momentElapsedMinutes += dt * (WORLD_TIME_SCALE / 60)
        if (current.spaceBounds && !isInsideSpaceBounds(playerPosNow, current.spaceBounds)) {
          startFastForward('space')
        } else if (
          typeof current.timeWindowMinutes === 'number' &&
          current.timeWindowMinutes > 0 &&
          momentElapsedMinutes >= current.timeWindowMinutes
        ) {
          startFastForward('time')
        }
      } else {
        savePresentState(false)
      }
    }

    const { x, y, z } = camera.position
    const outside = Math.abs(x) > 8.5 || Math.abs(z) > 9.5 || y > 4.2
    if (outdoor !== outside || (outside && Math.hypot(x - sun.target.position.x, z - sun.target.position.z) > 10)) {
      outdoor = outside
      frameShadow(x, z, y)
    }
    weatherState = weatherEngine.update(dt, elapsed)
    applyWorldLighting(Boolean(fastForward))
    const rainStrength = Math.max(weatherState.rainStrength, cut ? 1.0 : 0)
    const snowStrength = cut ? 0 : weatherState.snowStrength
    stormWeather.update(elapsed, rainStrength, camera.position, nearestLampPositions)
    snowWeather.update(elapsed, snowStrength, camera.position, nearestLampPositions)
    campus.atmosphereMoments.update(elapsed)
    campusCrowd.update(
      dt,
      elapsed,
      Math.max(lightState.nightWeight, cut ? 0.96 : 0),
      rainStrength,
      camera.position,
      opening ? null : controls.getPosition(),
    )

    interior.visible = desks.dynamicGroup.visible = Math.abs(x) < 26 && Math.abs(z) < 20 && y < 18
    vehicleSystem.visualsGroup.visible = outdoor || !!opening
    lake.visible = Math.hypot(x + 34, z + 100) < 240 && (outdoor || !!opening)
    const tierName = optics.getQualityTierName()
    const shadowInterval = outdoor
      ? (tierName === 'low' ? 1.5 : tierName === 'balanced' ? 1.0 : 0.55)
      : (speed > 0.01 ? (tierName === 'low' ? 0.65 : tierName === 'balanced' ? 0.45 : 0.28) : 999)
    if (fastForward || elapsed - lastShadow > shadowInterval) {
      lastShadow = elapsed
      renderer.shadowMap.needsUpdate = true
    }
    audio.updateSpatial(x, z, desks.fans[0].angle, open, lightState.nightWeight, rainStrength)
    dust(elapsed)
    optics.render(elapsed)
    if (!hasDrawn) {
      if (gl.isContextLost() || !optics.getSceneRenderInfo().calls) return fail()
      firstFrame = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      if (!firstFrame) return fail()
      gl.flush()
    } else queuePaint()
  }
  function queuePaint() {
    if (painted) {
      const report = painted
      painted = undefined
      // Let the completed film pass reach the compositor before releasing the cover.
      queuedPaint = requestAnimationFrame(report)
    }
  }

  return {
    enter(item, options) {
      if (currentTimeline === 'present' && hasEntered && !opening) {
        savePresentState(true)
      }
      cancelAnimationFrame(queuedPaint)
      if (firstFrame) gl.deleteSync(firstFrame)
      firstFrame = null
      fastForward = undefined
      momentElapsedMinutes = 0
      stopOpening()
      hideHint()
      current = item
      currentTimeline = options?.timeline ?? 'present'
      timeScaleOverride = null
      applyPersonaMode(currentTimeline === 'moment' ? 'moment' : 'present')
      hasEntered = true
      holdFrame = !!options?.holdFrame
      painted = options?.painted
      age = 0
      line.textContent = ''

      let target: OpeningTarget
      if (currentTimeline === 'present') {
        const saved = loadPresentState()
        for (const door of doors) {
          door.isOpen = saved ? saved.doors.includes(door.id) : false
          door.update(3)
        }
        savedLamp = saved?.lamp ?? false
        waking = false
        presentManualOffsetMs = 0
        worldClock.setEpochMs(getLivePresentEpochMs())
        let urlWeather: WeatherId | undefined
        try {
          const wParam = new URLSearchParams(window.parent.location.search).get('weather') as WeatherId | null
          if (wParam && ['sunny', 'partly-cloudy', 'overcast', 'rain', 'storm', 'snow'].includes(wParam)) {
            urlWeather = wParam
          }
        } catch {
          /* ignore cross-frame search read */
        }
        weatherEngine.setMode('present', urlWeather, 'none', true)
        weatherState = weatherEngine.snapshot()
        campus.atmosphereMoments.setActiveMoment(null)
        controls.setBoostMode(saved?.boost ?? false)
        if (saved) {
          target = {
            x: saved.x,
            y: saved.y,
            z: saved.z,
            yaw: saved.yaw,
            pitch: saved.pitch,
            fov: saved.seated ? seat.fov : saved.fly || siteLevel(saved.x, saved.z) < -0.1 ? 68 : rear.fov,
            seated: saved.seated,
            fly: saved.fly,
          }
        } else {
          target = defaultOpeningTarget()
        }
      } else {
        // Past Moment: completely immutable preset — never mutates present save or carries over previous changes!
        for (const door of doors) {
          door.isOpen = false
          door.update(3)
        }
        savedLamp = false
        controls.setFlyMode(false)
        controls.setBoostMode(false)
        const willOpen = Boolean(options?.opening && !motion.matches)
        waking = item.behavior === 'wake' && item.entry === 'desk' && !willOpen
        const dtPreset = initialDateTimeForMoment(item.id, item.behavior, item.date)
        worldClock.setEpochMs(dtPreset.epochMs)
        const momentWeather: WeatherId = item.weather ?? (item.behavior === 'outage' ? 'storm' : 'partly-cloudy')
        weatherEngine.setMode('moment', momentWeather, item.rarePhenomenon ?? 'none', true)
        weatherState = weatherEngine.snapshot()
        campus.atmosphereMoments.setActiveMoment(item.id)
        const landmarkSpawn = item.spawnLandmarkId ? LANDMARK_BY_ID.get(item.spawnLandmarkId) : undefined
        if (item.id === 'national-day') {
          const [nx, nz] = locate([227.7, 108.0])
          target = {
            x: nx,
            y: seat.standEyeY + siteLevel(nx, nz),
            z: nz,
            yaw: planLookYaw([227.7, 108.0], [227.7, 56.0]),
            pitch: 0.08,
            fov: 68,
            seated: false,
            fly: false,
          }
        } else if (item.id === 'gaokao-eve') {
          const [gx, gz] = locate([164.6, 393.5])
          target = {
            x: gx,
            y: seat.standEyeY + siteLevel(gx, gz),
            z: gz,
            yaw: planLookYaw([164.6, 393.5], [163.4, 398.4]),
            pitch: 0.13,
            fov: 68,
            seated: false,
            fly: false,
          }
        } else if (landmarkSpawn) {
          const sp = resolveLandmarkSpawn(landmarkSpawn)
          target = {
            x: sp.x,
            y: seat.standEyeY + siteLevel(sp.x, sp.z),
            z: sp.z,
            yaw: sp.yaw,
            pitch: sp.pitch,
            fov: 68,
            seated: sp.seated,
            fly: false,
          }
        } else if (item.entry === 'desk') {
          target = {
            x: seat.seatEyeX,
            y: seat.seatEyeY,
            z: seat.seatEyeZ,
            yaw: seat.initialYaw,
            pitch: waking ? -1.15 : openingSeatPitch,
            fov: seat.fov,
            seated: true,
            fly: false,
          }
        } else if (item.entry === 'door') {
          target = {
            x: 2.45,
            y: seat.standEyeY,
            z: 3.45,
            yaw: -Math.PI / 2,
            pitch: -0.22,
            fov: rear.fov,
            seated: false,
            fly: false,
          }
        } else {
          target = {
            x: rear.x,
            y: seat.standEyeY,
            z: rear.z,
            yaw: rear.yaw,
            pitch: rear.pitch,
            fov: rear.fov,
            seated: false,
            fly: false,
          }
        }
      }

      applyTargetPose(target)
      arrivalTracker.seedInside(target.x, target.y, target.z, performance.now())
      if (options?.opening && !motion.matches) {
        const trajectory = createOpeningTrajectory(target)
        opening = { time: 0, playing: false, trajectory }
        getDefaultPlayerAvatar()?.setVisible(false)
        frameOpening(camera, 0, trajectory)
      } else {
        getDefaultPlayerAvatar()?.setVisible(true)
      }
      document.body.classList.toggle('ready', !opening)
      outdoor = Math.abs(camera.position.x) > 8.5 || Math.abs(camera.position.z) > 9.5 || camera.position.y > 4.2
      frameShadow(camera.position.x, camera.position.z, camera.position.y)
      power(false)
      if (currentTimeline === 'present') light(savedLamp)
      if (!started) {
        started = true
        resize()
        reportProgress(1, 'compiling')
        void optics.prepare().then(() => {
          if (signal.aborted) return
          reportProgress(1, 'painting')
          renderer.setAnimationLoop(now => {
            try { animate(now) } catch { fail() }
          })
        }).catch(() => { if (!signal.aborted) fail() })
      }
      pending?.abort()
      if (currentTimeline === 'moment' && remoteEnabled() && item.id === 'lights-out' && !special) {
        const request = pending = new AbortController()
        void probes(blackout, true, request.signal).then(texture => {
          if (request.signal.aborted) return texture.dispose()
          special = texture
          applyWorldLighting(false)
        })
      }
    },
    releaseFrame() {
      holdFrame = false
      previous = 0
    },
    playOpening(context) {
      audio.start(context)
      if (!opening) { hint.classList.add('visible'); return }
      if (motion.matches || document.hidden) return takeOver()
      skip.hidden = false
      sound.hidden = !window.AudioContext
      opening.playing = true
      previous = 0
    },
    returnToPresent() {
      startFastForward('manual')
    },
    onTimelineChange(cb) {
      timelineListeners.add(cb)
      return () => {
        timelineListeners.delete(cb)
      }
    },
    onLandmarkArrival(cb) {
      arrivalListeners.add(cb)
      return () => {
        arrivalListeners.delete(cb)
      }
    },
    getMomentProgress(): MomentProgressSnapshot {
      const p = opening ? camera.position : controls.getPosition()
      return {
        timeline: currentTimeline,
        momentId: current.id,
        elapsedMinutes: +momentElapsedMinutes.toFixed(2),
        timeWindowMinutes: typeof current.timeWindowMinutes === 'number' ? current.timeWindowMinutes : null,
        insideSpace: isInsideSpaceBounds(p, current.spaceBounds),
        fastForwarding: Boolean(fastForward),
        fastForwardProgress: fastForward ? +Math.min(1, fastForward.elapsed / fastForward.duration).toFixed(3) : 0,
      }
    },
    getWorldTime() {
      return worldClock.snapshot()
    },
    setWorldTime(minutes: number) {
      if (fastForward) return
      worldClock.setMinutes(minutes)
      if (currentTimeline === 'present') {
        presentManualOffsetMs = worldClock.epochMs - getLivePresentEpochMs()
      }
      applyWorldLighting(true)
      savePresentState(true)
    },
    setWorldEpochMs(epochMs: number) {
      if (fastForward || !Number.isFinite(epochMs)) return
      worldClock.setEpochMs(epochMs)
      if (currentTimeline === 'present') {
        presentManualOffsetMs = worldClock.epochMs - getLivePresentEpochMs()
      }
      applyWorldLighting(true)
      savePresentState(true)
    },
    setTimeScale(scale: number | null) {
      const next = typeof scale === 'number' && Number.isFinite(scale) ? Math.max(0, scale) : null
      if (next === null && timeScaleOverride !== null && currentTimeline === 'present') {
        presentManualOffsetMs = worldClock.epochMs - getLivePresentEpochMs()
      }
      timeScaleOverride = next
    },
    getTimeScale() {
      return timeScaleOverride
    },
    resetWorldTime() {
      if (fastForward) return worldClock.snapshot()
      timeScaleOverride = null
      if (currentTimeline === 'present') {
        presentManualOffsetMs = 0
        worldClock.setEpochMs(getLivePresentEpochMs())
      } else {
        const dtPreset = initialDateTimeForMoment(current.id, current.behavior, current.date)
        worldClock.setEpochMs(dtPreset.epochMs)
      }
      applyWorldLighting(true)
      savePresentState(true)
      return worldClock.snapshot()
    },
    cycleWorldTime() {
      if (fastForward) return worldClock.snapshot()
      worldClock.setMinutes(nextPresetMinutes(worldClock.minutes))
      if (currentTimeline === 'present') {
        presentManualOffsetMs = worldClock.epochMs - getLivePresentEpochMs()
      }
      applyWorldLighting(true)
      savePresentState(true)
      return worldClock.snapshot()
    },
    getWeather() {
      return weatherEngine.snapshot()
    },
    setWeather(id: WeatherId, options?: WeatherSetOptions) {
      weatherState = weatherEngine.setWeather(id, options)
      applyWorldLighting(true)
      const rainNow = Math.max(weatherState.rainStrength, cut ? 1.0 : 0)
      const snowNow = cut ? 0 : weatherState.snowStrength
      stormWeather.update(elapsed, rainNow, camera.position, nearestLampPositions)
      snowWeather.update(elapsed, snowNow, camera.position, nearestLampPositions)
      return weatherEngine.snapshot()
    },
    teleportTo(landmarkId: string) {
      const lm = LANDMARK_BY_ID.get(landmarkId)
      if (!lm) return false
      if (opening) {
        stopOpening()
        document.body.classList.add('ready')
      }
      hideHint()
      waking = false
      const target = resolveLandmarkSpawn(lm)
      controls.setPose(target.x, target.z, target.yaw, target.pitch, target.seated, undefined, false)
      const p = controls.getPosition()
      arrivalTracker.seedInside(p.x, p.y, p.z, performance.now())
      outdoor = Math.abs(p.x) > 8.5 || Math.abs(p.z) > 9.5 || p.y > 4.2
      frameShadow(p.x, p.z, p.y)
      applyWorldLighting(true)
      savePresentState(true)
      return true
    },
    getPlayerMapPose() {
      const p = opening ? camera.position : controls.getPosition()
      const [e, v] = worldToPlan(p.x, p.z)
      const yaw = opening ? camera.rotation.y : controls.getAngles().yaw
      return {
        e,
        v,
        heading: worldYawToPlanHeading(yaw),
        ready: document.body.classList.contains('ready'),
      }
    },
    getCameraState() {
      if (opening) {
        const [e, v] = worldToPlan(camera.position.x, camera.position.z)
        const modes = controls.getMovementModes()
        return {
          worldPos: {
            x: +camera.position.x.toFixed(3),
            y: +camera.position.y.toFixed(3),
            z: +camera.position.z.toFixed(3),
          },
          planPos: { e: +e.toFixed(2), v: +v.toFixed(2) },
          yaw: +camera.rotation.y.toFixed(4),
          pitch: +camera.rotation.x.toFixed(4),
          fov: +camera.fov.toFixed(2),
          fly: modes.fly,
          boost: modes.boost,
          seated: modes.seated,
          airborne: true,
          grounded: false,
          verticalVel: 0,
        }
      }
      return controls.getCameraState()
    },
    setFlyMode(on: boolean) {
      if (opening) takeOver(true)
      controls.setFlyMode(on)
      savePresentState(true)
    },
    getFlyMode() {
      return controls.getFlyMode()
    },
    setBoostMode(on: boolean) {
      controls.setBoostMode(on)
      savePresentState(true)
    },
    getBoostMode() {
      return controls.getBoostMode()
    },
    getCameraMode() {
      return controls.getCameraMode()
    },
    setCameraMode(mode) {
      controls.setCameraMode(mode)
    },
    toggleCameraMode() {
      return controls.toggleCameraMode()
    },
    captureScreenshot() {
      optics.render(elapsed)
      return canvas.toDataURL('image/png')
    },
    setPose(x, z, yaw, pitch, seated = false, explicitEyeY, explicitFly, explicitFov) {
      if (opening) {
        stopOpening()
        document.body.classList.add('ready')
      }
      hideHint()
      waking = false
      controls.setPose(x, z, yaw, pitch, seated, explicitEyeY, explicitFly, explicitFov)
      const p = controls.getPosition()
      arrivalTracker.seedInside(p.x, p.y, p.z, performance.now())
      outdoor = Math.abs(p.x) > 8.5 || Math.abs(p.z) > 9.5 || p.y > 4.2
      frameShadow(p.x, p.z, p.y)
      applyWorldLighting(true)
      savePresentState(true)
    },
    setFovOverride(fov) {
      controls.setFovOverride(fov)
    },
    setAllowNoclip(enabled) {
      controls.setAllowNoclip(enabled)
    },
    isAllowNoclip() {
      return controls.isAllowNoclip()
    },
    setSpeedMultiplier(multiplier) {
      controls.setSpeedMultiplier(multiplier)
    },
    getSpeedMultiplier() {
      return controls.getSpeedMultiplier()
    },
    setPersonaMode(mode) {
      applyPersonaMode(mode)
    },
    getPersonaMode() {
      return personaMode
    },
    getDebugStats() {
      const p = opening ? camera.position : controls.getPosition()
      const [e, v] = worldToPlan(p.x, p.z)
      const info = optics.getSceneRenderInfo()
      return {
        fps: Math.round(fpsAvg * 10) / 10,
        drawCalls: info.calls,
        triangles: info.triangles,
        personaMode,
        timeScale: timeScaleOverride,
        noclip: controls.isAllowNoclip(),
        speedMultiplier: controls.getSpeedMultiplier(),
        zoneName: nearestLandmark(e, v).name,
        vehicle: controls.getVehicleState(),
      }
    },
    getVehicles() {
      return vehicleSystem.vehicles.map(v => ({
        id: v.id,
        kind: v.kind,
        label: v.spec.label,
        x: +v.x.toFixed(2),
        y: +v.y.toFixed(2),
        z: +v.z.toFixed(2),
      }))
    },
    landToGround() {
      if (opening) takeOver(true)
      controls.landToGround()
      savePresentState(true)
    },
    enterOverview() {
      if (opening) takeOver(true)
      controls.enterOverview()
      savePresentState(true)
    },
    getMovementModes() {
      return controls.getMovementModes()
    },
    onMovementModeChange(cb) {
      return controls.onMovementModeChange(cb)
    },
    sitDown() {
      if (opening) takeOver(true)
      controls.sitDown()
      savePresentState(true)
    },
    standUp() {
      if (opening) takeOver(true)
      controls.standUp()
      savePresentState(true)
    },
    toggleMute() {
      return controls.toggleMute()
    },
    setPaused(paused: boolean) {
      controls.setPaused(paused)
    },
    dispose() {
      if (!window.school) return
      savePresentState(true)
      window.school = undefined
      lifetime.abort()
      pending?.abort()
      cancelAnimationFrame(queuedPaint)
      if (firstFrame) gl.deleteSync(firstFrame)
      renderer.setAnimationLoop(null)
      audio.dispose()
      skySystem.dispose()
      stormWeather.dispose()
      snowWeather.dispose()
      campus.atmosphereMoments.dispose()
      optics.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

if (window.parent === window) location.replace('/?world=school')
else create().then(stage => { window.school = stage }).catch(fail)
  .finally(() => window.dispatchEvent(new Event('school-ready')))
