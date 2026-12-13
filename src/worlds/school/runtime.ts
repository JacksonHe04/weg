import * as T from 'three'
import { buildArchitecture } from '../../classroom/architecture'
import { buildFurniture } from '../../classroom/furniture'
import { buildDoors } from '../../classroom/doors'
import { buildExterior } from '../../classroom/exterior'
import { lakeSurface } from '../../classroom/campus'
import { ClassroomAudio } from '../../classroom/audio'
import { createClassroomControls } from '../../classroom/controls'
import { batchStaticGroup, resetObstacles } from '../../classroom/parts'
import { createOpticsPipeline, createSunlitDust } from '../../classroom/optics'
import { CORRIDOR_WINDOW, DAYTIME_PRESET as day, PLAYER_SEAT as seat, REAR_VIEW as rear } from '../../classroom/constants'
import { injectClassroomRadiance, loadClassroomTextures, probes } from './assets'
import { blackout, daylight, textures } from './keys'
import type { School } from './index'
import { remoteEnabled } from '../../platform/storage'
import { first } from '../../moments'
import { frameOpening, openingDuration, openingSeatPitch, windowOpening } from './opening'
import type { LoadProgress } from '../../platform/world'

function reportProgress(scene: number, picture: LoadProgress['picture']) {
  window.schoolProgress = { scene, picture }
  window.dispatchEvent(new Event('school-progress'))
}

function fail() {
  document.body.dataset.failed = 'true'
  window.dispatchEvent(new Event('school-failed'))
}

class SchoolAudio extends ClassroomAudio {
  power = true
  override start(context?: AudioContext) { if (this.power) super.start(context) }
  override resume() { if (this.power) super.resume() }
}

const lifetime = new AbortController()
window.addEventListener('pagehide', () => {
  lifetime.abort()
  window.school?.dispose()
}, { once: true })

async function create(): Promise<School> {
  const { signal } = lifetime
  let assetsReady = 0
  const assetCount = textures.length + 1
  const assetReady = () => reportProgress(++assetsReady / assetCount, 'waiting')
  reportProgress(0, 'waiting')
  const [materials, sunField, moonField] = await Promise.all([
    loadClassroomTextures(signal, assetReady),
    probes(daylight, false, signal).then(field => { assetReady(); return field }),
    probes(undefined, true),
  ])
  reportProgress(1, 'drawing')
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
  signal.throwIfAborted()
  const canvas = document.querySelector('canvas')!
  const renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance' })
  const context = renderer.getContext()
  if (!(context instanceof WebGL2RenderingContext)) throw Error('WebGL 2 unavailable')
  const gl = context
  canvas.addEventListener('webglcontextlost', fail, { signal })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.type = T.PCFShadowMap
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(seat.fov, 1, .08, 380)
  const torch = new T.SpotLight(0xffdead, 0, 11, .51, .72)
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
  const fill = new T.HemisphereLight(0xfffbf3, 0xb3b6c2, .45)
  scene.add(camera, sun, sun.target, fill)

  resetObstacles()
  const room = buildArchitecture(materials, 0, true)
  const desks = buildFurniture(materials)
  const { doors, group } = buildDoors(materials)
  const campus = buildExterior(materials)
  const lake = lakeSurface(materials, campus.foliageUniforms.time,
    campus.skyMesh.material.uniforms.uSunDir as { value: T.Vector3 })
  const interior = batchStaticGroup(desks.staticGroup)
  scene.add(...[room.staticGroup, campus.staticGroup, campus.site].map(g => batchStaticGroup(g)),
    interior, desks.dynamicGroup, group, campus.skyMesh, lake)
  const sash = room.corridorSash!
  const sashTravel = (CORRIDOR_WINDOW.z1 - CORRIDOR_WINDOW.z0) / 4
  scene.add(sash)

  const lighting = injectClassroomRadiance(scene, sunField, materials.patinaNoise, materials.weathering, materials.sky[0])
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
  const emissive = new Map<T.MeshStandardMaterial, number>()
  scene.traverse(object => {
    if (!(object instanceof T.Mesh)) return
    for (const mat of [object.material].flat()) {
      if (mat instanceof T.MeshStandardMaterial && mat.emissiveIntensity && mat.emissive.getHex()) {
        emissive.set(mat, mat.emissiveIntensity)
        if (mat.map === materials.broadcast) displays.push(mat)
      }
    }
  })
  const dust = createSunlitDust(scene, sun)
  const optics = createOpticsPipeline(renderer, scene, camera, sun)
  const resize = () => {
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
  const lamp = document.querySelector<HTMLButtonElement>('#lamp')!
  const line = document.querySelector<HTMLElement>('#line')!
  const skip = document.querySelector<HTMLButtonElement>('#skip-opening')!
  const sound = document.querySelector<HTMLButtonElement>('#opening-audio')!
  const mute = document.querySelector<HTMLButtonElement>('#btn-mute')!
  const motion = matchMedia('(prefers-reduced-motion: reduce)')
  const placeAtDoor = () => controls.setPose(2.45, 3.45, -Math.PI / 2, -.22)
  const seatPlayer = () => controls.setPose(seat.seatEyeX, seat.seatEyeZ, seat.initialYaw, openingSeatPitch, true)
  document.getElementById('door')!.onclick = () => { hideHint(); placeAtDoor() }
  let current = first
  let age = 0, elapsed = 0, speed = 1, previous = 0, lastShadow = -1, wind = 0
  let waking = false, cut = false, savedLamp = false
  let special: T.Data3DTexture | undefined
  let pending: AbortController | undefined
  let opening: { time: number, playing: boolean } | undefined
  let painted: (() => void) | undefined
  let queuedPaint = 0
  let hasDrawn = false
  let started = false
  let firstFrame: WebGLSync | null = null

  function stopOpening() {
    if (!opening) return
    opening = undefined
    sash.position.z = 0
    skip.hidden = true
    sound.hidden = true
  }
  function takeOver(focus = false) {
    if (!opening) return
    stopOpening()
    seatPlayer()
    document.body.classList.add('ready')
    hint.classList.add('visible')
    if (focus) canvas.focus({ preventScroll: true })
  }
  skip.onclick = () => takeOver(true)
  const toggleOpeningSound = () => {
    if (audio.isPlaying) {
      const muted = audio.toggleMute()
      mute.textContent = muted ? '静音' : '声音'
      mute.setAttribute('aria-pressed', String(muted))
    } else audio.start()
  }
  sound.onclick = toggleOpeningSound
  canvas.addEventListener('pointerup', () => { if (opening?.playing) audio.start() }, { signal })
  motion.addEventListener('change', () => { if (motion.matches && opening?.playing) takeOver() }, { signal })
  document.addEventListener('visibilitychange', () => { if (document.hidden && opening?.playing) takeOver() }, { signal })
  window.addEventListener('keydown', event => {
    if (!opening?.playing || event.repeat || !['Escape', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyM'].includes(event.code)) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (event.code === 'KeyM') toggleOpeningSound()
    else takeOver(true)
  }, { capture: true, signal })

  function light(on: boolean) {
    savedLamp = on
    torch.intensity = cut && on ? 6 : 0
    lamp.textContent = torch.intensity ? '关手电' : '开手电'
  }
  lamp.onclick = () => light(!savedLamp)
  function interrupt() { waking = false }
  for (const event of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(event, interrupt, { signal })
  window.addEventListener('keydown', event => {
    if (!event.repeat && event.code === 'KeyL' && cut) lamp.click()
  }, { signal })

  function power(night: boolean, off: boolean) {
    cut = off
    campus.skyMesh.visible = !night
    scene.background = night ? new T.Color(0x142542) : null
    scene.fog = new T.FogExp2(night ? 0x132341 : day.fogColor, night ? .037 : day.fogDensity)
    sun.intensity = night ? .08 : day.sunIntensity
    sun.color.copy(night ? new T.Color(0x88bfff) : day.sunColor)
    fill.intensity = off ? .06 : night ? 1.3 : .45
    fill.color.setHex(off ? 0x688ecb : 0xfffbf3)
    for (const [material, intensity] of emissive) material.emissiveIntensity = off ? 0 : intensity
    for (const screen of displays) {
      screen.color.setHex(off ? 0 : 0xffffff)
      screen.map = screen.emissiveMap = current.behavior === 'wake' ? question : materials.broadcast
    }
    lighting.uProbeField.value = night ? (special ?? moonField) : sunField
    optics.light(night ? { ...day, shaftStrength: 0, exposure: off ? .46 : .92 } : day)
    audio.power = !off
    if (off) audio.pause()
    else if (document.hasFocus()) audio.resume()
    lamp.hidden = !off
    light(savedLamp)
    renderer.shadowMap.needsUpdate = true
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
      return
    }
    const step = (now - (previous || now)) / 1000
    const dt = Math.min(.06, step)
    previous = now
    age += dt
    elapsed += dt
    const wake = current.behavior === 'wake'
    if (current.behavior === 'outage' && !cut && age > 1.4) power(true, true)
    if (waking && age < 2.3) {
      const { x, z } = controls.getPosition()
      const pitch = T.MathUtils.lerp(-1.15, -.08, T.MathUtils.smootherstep(age, .28, 2.3))
      controls.setPose(x, z, controls.getAngles().yaw, pitch, controls.isSeated())
    }
    const words = wake && age > 1.2 && age < 6 ? '「 看下一题，先把辅助线画出来。 」' : ''
    if (line.textContent !== words) line.textContent = words
    speed = T.MathUtils.damp(speed, cut ? 0 : wake ? .65 : 1, cut ? .95 : 3, dt)
    if (speed < .008) speed = 0
    wind += dt * speed
    desks.paperUniforms.time.value = wind
    campus.foliageUniforms.time.value = elapsed
    desks.motions.forEach(update => update(elapsed))
    desks.fans.forEach((fan, i) => {
      fan.angle = (fan.angle + dt * fan.speed * speed) % (2 * Math.PI)
      fan.rotor.rotation.y = fan.angle
      lighting.uFanAngles.value.setComponent(i, fan.angle)
    })
    const seconds = elapsed + (current.behavior === 'outage' ? 74100 : wake ? 36900 : 56520)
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
      if (opening.time >= openingDuration) takeOver()
    }
    let open = 0
    for (const door of doors) {
      if (door.update(opening ? cameraStep : dt) > .02) renderer.shadowMap.needsUpdate = true
      open = Math.max(open, door.angle / door.maxAngle)
    }
    if (opening) frameOpening(camera, opening.time)
    else controls.update(dt, elapsed)
    const { x, z } = camera.position
    interior.visible = desks.dynamicGroup.visible = Math.abs(x) < 20 && Math.abs(z) < 15
    lake.visible = z < -20 || x < -9 || !!opening && x > 14
    if (elapsed - lastShadow > .22) {
      lastShadow = elapsed
      renderer.shadowMap.needsUpdate = true
    }
    audio.updateSpatial(x, z, desks.fans[0].angle, open)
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
      cancelAnimationFrame(queuedPaint)
      if (firstFrame) gl.deleteSync(firstFrame)
      firstFrame = null
      stopOpening()
      hideHint()
      current = item
      painted = options?.painted
      age = 0
      line.textContent = ''
      savedLamp = false
      waking = item.behavior === 'wake' && item.entry === 'desk'
      if (options?.opening) {
        seatPlayer()
        if (!motion.matches) {
          opening = { time: 0, playing: false }
          frameOpening(camera, 0)
        }
      } else if (item.entry === 'desk') controls.setPose(seat.seatEyeX, seat.seatEyeZ, seat.initialYaw, waking ? -1.15 : seat.initialPitch, true)
      else if (item.entry === 'door') placeAtDoor()
      else controls.setPose(rear.x, rear.z, rear.yaw, rear.pitch)
      document.body.classList.toggle('ready', !opening)
      power(item.behavior === 'outage', false)
      if (!started) {
        started = true
        resize()
        renderer.setAnimationLoop(now => {
          try { animate(now) } catch { fail() }
        })
      }
      pending?.abort()
      if (remoteEnabled() && item.id === 'lights-out' && !special) {
        const request = pending = new AbortController()
        void probes(blackout, true, request.signal).then(texture => {
          if (request.signal.aborted) return texture.dispose()
          lighting.uProbeField.value = special = texture
        })
      }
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
    snapshot() {
      const { x, z } = controls.getPosition()
      const { yaw, pitch } = controls.getAngles()
      const open = doors.filter(door => door.isOpen)
      return { pose: [x, z, yaw, pitch, controls.isSeated()], doors: open.map(door => door.id), lamp: savedLamp }
    },
    restore(state) {
      waking = false
      for (const door of doors) {
        door.isOpen = state.doors.includes(door.id)
        door.update(3)
      }
      controls.setPose(...state.pose)
      if (current.behavior === 'outage') power(true, true)
      light(state.lamp)
    },
    dispose() {
      if (!window.school) return
      window.school = undefined
      lifetime.abort()
      pending?.abort()
      cancelAnimationFrame(queuedPaint)
      if (firstFrame) gl.deleteSync(firstFrame)
      renderer.setAnimationLoop(null)
      audio.dispose()
      optics.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

if (window.parent === window) location.replace('/?world=school')
else create().then(stage => { window.school = stage }).catch(fail)
  .finally(() => window.dispatchEvent(new Event('school-ready')))
