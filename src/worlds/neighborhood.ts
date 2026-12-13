import * as T from 'three'
import type { Host, Moment, Stage } from '../platform/world'
import { initialMinutesForMoment, nextPresetMinutes, WorldClock } from '../classroom/worldTime'

interface Visit { x: number, z: number, yaw: number, pitch: number, lit: boolean }
const memory = new Map<string, Visit>()

export function mount({ root, signal, ready, fail, hud }: Host): Stage {
  const renderer = new T.WebGLRenderer({ antialias: true })
  const canvas = renderer.domElement
  canvas.addEventListener('webglcontextlost', () => fail('场景画面中断，请重试'), { signal })
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(64, 1, .08, 160)
  const action = document.createElement('button')
  action.className = 'interact'
  const stick = document.createElement('div')
  stick.className = 'stick'
  root.append(canvas, action, stick)
  const cube = new T.BoxGeometry()
  const paints = new Map<number, T.MeshStandardMaterial>()
  function box(x: number, y: number, z: number, w: number, h: number, d: number, color: number, parent: T.Object3D = scene) {
    if (!paints.has(color)) paints.set(color, new T.MeshStandardMaterial({ color }))
    const mesh = new T.Mesh(cube, paints.get(color)!)
    mesh.position.set(x, y, z)
    mesh.scale.set(w, h, d)
    parent.add(mesh)
    return mesh
  }
  const train = new T.Group()
  const lamp = new T.PointLight(0xffb365, 12, 7)
  const sky = new T.HemisphereLight(0xffefdf, 0x8595bd, 1.6)
  const sun = new T.DirectionalLight(0xffcf95, 2.4)
  sun.position.set(-12, 9, -7)
  scene.add(train, lamp, sky, sun)
  const glow = 0xffcf72, snow = 0xe3efff, iron = 0x25344a
  const flakes = new T.Points(new T.BufferGeometry(), new T.PointsMaterial({ color: snow, size: .035 }))
  const field = Float32Array.from({ length: 3000 }, () => Math.random() * 24 - 12)
  flakes.geometry.setAttribute('position', new T.BufferAttribute(field, 3))
  scene.add(flakes)

  function city() {
    box(0, -.1, 1, 14, .2, 11, 0x775542)
    box(0, 3.6, 1, 14, .2, 11, 0xb9bac2)
    for (const side of [-1, 1]) box(side * 7, 1.8, 1, .2, 3.6, 11, 0x506073)
    box(0, 1.8, 6.4, 14, 3.6, .2, 0x334155)
    for (let i = -6; i <= 6; i += 2) box(i, 1.8, -4.4, .075, 3.6, .14, iron)
    box(0, .75, -4.4, 14, .055, .14, iron)
    box(0, -2.6, -11, 130, .4, 1.9, iron)
    for (let i = 0; i < 5; i++) {
      box(i * 7, -1.3, -11, 6.8, 2.2, 1.7, 0xd2d9dc, train)
      box(i * 7, -1.2, -10.1, 6.4, .65, .1, glow, train)
    }
    for (let i = -16; i <= 16; i++) {
      const h = 11 + 6 * Math.cos(i * 7.8)
      const z = -22 - 7 * Math.cos(i * 2)
      box(i * 4, h / 2 - 10, z, 3.7, h, 4, i % 2 ? 0x545877 : 0x333858)
      for (let j = 0; j < h; j += 1.3) box(i * 4, j - 9.85, z + 2, 3.2, .45, .06, (i + Math.floor(j)) % 3 ? 0x8790a4 : glow)
    }
    for (const x of [-4.5, -1.5, 1.5, 4.5]) {
      box(x, .74, -1, 2.85, .09, 1, 0xd7aa76)
      for (const dx of [-1.25, 1.25]) box(x + dx, .35, -1, .08, .7, .82, iron)
      box(x, 1, -1.17, .07, .45, .09, iron)
      box(x, 1.28, -1.17, 1.1, .61, .08, iron)
      box(x, 1.28, -1.12, 1.04, .55, .02, 0x536175)
      box(x, .81, -.72, .62, .04, .22, 0x424454)
    }
    lamp.position.set(.38, 1.29, -.65)
    box(.38, 1.01, -.75, .035, .5, .035, iron)
  }

  function harbor() {
    box(0, -.12, -2, 22, .24, 29, snow)
    box(0, -.36, -30, 130, .3, 30, 0x377088)
    for (let i = 0; i < 18; i++) box(0, -.04, -16 - .44 * i, 2, .12, .42, 0x765d4f)
    for (let i = -5; i <= 5; i++) {
      const peak = box(i * 13, -3, -52, 20, 16 + i % 3 * 5, 18, 0x7796af)
      peak.rotation.z = Math.PI / 4
    }
    for (const sign of [-1, 1]) for (let i = 0; i < 5; i++) {
      const x = sign * 5.1, z = 8 - i * 5
      box(x, 1.7, z, 5, 3.4, 4, [0xb34234, 0xe9ae56, 0x466f74][i % 3])
      const roof = box(x, 3.4, z, 5.4, 2.84, 2.84, snow)
      roof.rotation.x = Math.PI / 4
      for (const y of [1.25, 2.7]) for (const dz of [-1, 1]) {
        box(sign * 2.58, y, z + dz, .09, .73, .78, glow)
        box(sign * 2.51, y, z + dz, .06, .76, .04, iron)
      }
      box(sign * 2.57, 1, z, .1, 2, .69, 0x4a433b)
    }
    lamp.position.set(1.48, 2.18, -1)
    box(1.6, 1, -1, .07, 2, .07, iron)
    box(1.6, 2.45, -1, .54, .08, .54, iron)
  }

  let item: Moment, nordic: boolean, built = false
  let state: Visit
  const clock = new WorldClock(18 * 60 + 10)
  const cycleClock = () => clock.setMinutes(nextPresetMinutes(clock.minutes))
  function save() {
    if (!item) return
    memory.set(item.id, { ...state })
    try { sessionStorage.setItem('weg.walk.' + item.id, JSON.stringify(state)) } catch { /* In memory only */ }
  }
  function recall(id: string) {
    if (memory.has(id)) return memory.get(id)
    try {
      const data: Visit = JSON.parse(sessionStorage.getItem('weg.walk.' + id) || 'null')
      if (data && [data.x, data.z, data.yaw, data.pitch].every(Number.isFinite) && typeof data.lit === 'boolean') return data
    } catch { /* Optional */ }
  }
  const keys = new Set<string>()
  const joy = new T.Vector2()
  function toggle() { if (!action.hidden) state.lit = !state.lit }
  action.onclick = toggle
  window.addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || e.ctrlKey || e.metaKey || e.altKey) return
    keys.add(e.code)
    if (!e.repeat && e.code === 'KeyE') toggle()
  }, { signal })
  window.addEventListener('keyup', e => keys.delete(e.code), { signal })
  window.addEventListener('blur', () => keys.clear(), { signal })
  for (const area of [canvas, stick]) {
    let x = 0, y = 0
    area.onpointerdown = e => {
      area.setPointerCapture(e.pointerId)
      x = e.clientX
      y = e.clientY
    }
    area.onpointermove = e => {
      if (!area.hasPointerCapture(e.pointerId)) return
      const dx = e.clientX - x, dy = e.clientY - y
      if (area === stick) {
        joy.set(dx / 33, dy / 33).clampLength(0, 1)
        stick.style.setProperty('--x', joy.x * 28 + 'px')
        stick.style.setProperty('--y', joy.y * 28 + 'px')
      } else {
        state.yaw -= dx * .005
        state.pitch = T.MathUtils.clamp(state.pitch - dy * .005, -1.3, 1.3)
        x = e.clientX
        y = e.clientY
      }
    }
  }
  stick.onlostpointercapture = () => { joy.set(0, 0); stick.removeAttribute('style') }
  const resize = () => {
    camera.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6))
    renderer.setSize(innerWidth, innerHeight)
  }
  window.addEventListener('resize', resize, { signal })
  resize()
  const key = (name: string) => Number(keys.has('Key' + name))
  const change = new T.Vector2(), origin = new T.Vector2()
  let previous = 0
  let hasDrawn = false
  renderer.setAnimationLoop(time => {
    const dt = Math.min(.06, (time - previous) / 1000)
    previous = time
    clock.advance(dt)
    const snap = clock.snapshot()
    hud.setClock(snap.formatted, snap.phase, cycleClock)
    if (document.querySelector('dialog[open]')) keys.clear()
    change.set(key('D') - key('A'), key('S') - key('W')).add(joy)
      .clampLength(0, 1).rotateAround(origin, -state.yaw).multiplyScalar(dt * 3)
    const x = state.x + change.x, z = state.z + change.y
    if (nordic || Math.abs(z + 1) > .72 || Math.abs(x) > 6.15) {
      state.x = T.MathUtils.clamp(x, nordic ? -2.25 : -6.7, nordic ? 2.25 : 6.7)
      state.z = T.MathUtils.clamp(z, nordic ? -15.5 : -4.1, nordic ? 10 : 6.1)
    }
    camera.position.set(state.x, 1.55, state.z)
    camera.rotation.set(state.pitch, state.yaw, 0, 'YXZ')
    train.position.x = 36 - (time / 130 % 110)
    if (flakes.visible) {
      const positions = flakes.geometry.attributes.position
      for (let i = 0; i < positions.count; i++) positions.setY(i, positions.getY(i) < 0 ? 10 : positions.getY(i) - dt)
      positions.needsUpdate = true
      flakes.position.z = state.z
      flakes.position.x = Math.sin(time / 1500)
    }
    action.hidden = camera.position.distanceTo(lamp.position) >= 3
    const text = 'E　' + (state.lit ? '关' : '开') + (nordic ? '路灯' : '台灯')
    if (action.textContent !== text) action.textContent = text
    lamp.intensity = state.lit ? 9 : 0
    paints.get(0xf2edce)!.emissiveIntensity = state.lit ? 2.8 : 0
    renderer.render(scene, camera)
    if (!hasDrawn) {
      hasDrawn = true
      requestAnimationFrame(() => ready())
    }
  })
  return {
    enter(moment) {
      save()
      item = moment
      nordic = item.world === 'nordic'
      if (!built) {
        if (nordic) harbor()
        else city()
        const bulb = box(lamp.position.x, lamp.position.y, lamp.position.z, .32, .29, .32, 0xf2edce)
        bulb.material.emissive.setHex(glow)
        paints.get(glow)!.emissive.setHex(0xc87427)
        built = true
      }
      state = recall(item.id) ?? {
        x: item.entry === 'window' ? 1 : 0,
        z: item.entry === 'pier' ? -12 : item.entry === 'window' ? -3 : .93,
        yaw: 0, pitch: -.12, lit: true,
      }
      const night = item.behavior === 'night'
      clock.setMinutes(initialMinutesForMoment(item.id, item.behavior))
      const snap = clock.snapshot()
      hud.setClock(snap.formatted, snap.phase, cycleClock)
      flakes.visible = item.behavior === 'snow'
      sun.intensity = night ? .15 : flakes.visible ? .7 : 2.4
      sky.intensity = night ? .4 : 1.6
      scene.background = new T.Color(nordic ? flakes.visible ? 0x839cb6 : 0x8cc8ef : night ? 0x131831 : 0xffaa83)
      scene.fog = new T.FogExp2(scene.background, flakes.visible ? .05 : .018)
    },
    dispose() {
      save()
      renderer.setAnimationLoop(null)
      cube.dispose()
      paints.forEach(m => m.dispose())
      flakes.geometry.dispose()
      flakes.material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
