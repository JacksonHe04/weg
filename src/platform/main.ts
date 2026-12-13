import css from './style.css?inline'
import mapCss from '../classroom/campusMap.css?inline'
import { worlds } from '../worlds'
import { find, first, inWorld, isLocal, liked, publish, toggle } from '../moments'
import { navigation, type Move } from './input'
import type { HostHud, Moment, Stage, World } from './world'

const el = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const root = el('#stage')
const dialog = el<HTMLDialogElement>('dialog')
const heart = el('#heart')
const minimapMount = el('#hud-minimap')
const modalMount = el('#hud-modal')
const worldClock = el<HTMLButtonElement>('#world-clock')
const clockDigits = worldClock.querySelector<HTMLElement>('.weg-clock-digits')!
const clockPhase = worldClock.querySelector<HTMLElement>('.weg-clock-phase')!
const loading = el('#loading')
const loadingLabel = el('#loading-label')
const loadingMoment = el('#loading-moment')
const sceneProgress = el<HTMLProgressElement>('#loading-scene')
const pictureProgress = el<HTMLProgressElement>('#loading-picture')
const loadingAudio = el<HTMLButtonElement>('#loading-audio')
const retry = el<HTMLButtonElement>('#retry')
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const arrows = document.querySelectorAll<HTMLButtonElement>('nav [data-axis]')
const last = new Map<string, Moment>()
const initialRoute = new URLSearchParams(location.search)
let opening = !initialRoute.has('world') && !initialRoute.has('moment')
let active: Moment
let world: World
let stage: Stage | undefined
let session: AbortController | undefined
let fade: Animation | undefined
let deadline = 0
let timer = 0
let pendingAudio: AudioContext | undefined
let mapModalOpen = false
let clockCycle: (() => void) | undefined

worldClock.onclick = () => clockCycle?.()

const hud: HostHud = {
  minimapMount,
  modalMount,
  setClock(formatted, phase, onCycle) {
    worldClock.hidden = false
    if (clockDigits.textContent !== formatted) clockDigits.textContent = formatted
    if (clockPhase.textContent !== phase) clockPhase.textContent = phase
    if (worldClock.dataset.phase !== phase) worldClock.dataset.phase = phase
    if (onCycle) clockCycle = onCycle
  },
  clearClock() {
    worldClock.hidden = true
    clockCycle = undefined
  },
  setHasMinimap(active) {
    minimapMount.hidden = !active
    document.body.classList.toggle('has-minimap', active)
  },
  setMapModalOpen(open) {
    mapModalOpen = open
  },
}

function releaseLoadingAudio() {
  void pendingAudio?.close().catch(() => {})
  pendingAudio = undefined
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
style.textContent = css + '\n' + mapCss
document.head.append(style)

function notice(message: string) {
  const toast = el('output')
  toast.textContent = message
  clearTimeout(timer)
  timer = window.setTimeout(() => toast.textContent = '', 2300)
}

function adjacent(axis: string, step: number) {
  if (axis === 'world') {
    const next = worlds[worlds.indexOf(world) + step]
    return next && (last.get(next.id) ?? inWorld(next.id)[0])
  }
  const items = inWorld(world.id)
  return items[items.indexOf(active) + step]
}

const move: Move = (axis, step) => {
  const item = adjacent(axis, step)
  if (item) show(item)
  else notice('已是' + (step < 0 ? '第一个' : '最后一个') + (axis === 'world' ? '世界' : '此刻'))
}
const bind = navigation(move, el('nav'), () => dialog.open || mapModalOpen, () => !loading.hidden)
bind(window)
for (const arrow of arrows) {
  const { axis, step } = arrow.dataset
  arrow.innerHTML = '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>'
  arrow.onclick = () => move(axis as Parameters<Move>[0], Number(step))
}

function leave(preservePreload = false) {
  session?.abort()
  session = undefined
  clearTimeout(deadline)
  fade?.cancel()
  fade = undefined
  releaseLoadingAudio()
  stage?.dispose()
  stage = undefined
  hud.clearClock()
  hud.setHasMinimap(false)
  hud.setMapModalOpen(false)
  minimapMount.replaceChildren()
  modalMount.replaceChildren()
  if (!preservePreload) root.replaceChildren()
}
async function start() {
  const target = world
  leave(!session && target.id === 'school' && !!root.querySelector('[data-preload]'))
  const { signal } = session = new AbortController()
  root.inert = true
  loading.hidden = false
  loading.dataset.state = 'loading'
  loading.dataset.picture = 'waiting'
  loadingLabel.textContent = target.id === 'school' ? '正在进入 602 教室' : '正在进入' + target.name
  sceneProgress.removeAttribute('value')
  pictureProgress.value = 0
  loadingAudio.hidden = !opening || !window.AudioContext
  loadingAudio.textContent = '开启入场声音'
  loadingAudio.setAttribute('aria-pressed', 'false')
  retry.hidden = true
  function fail(message: string) {
    if (signal.aborted) return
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
        if (picture === 'drawing') pictureProgress.removeAttribute('value')
        else pictureProgress.value = picture === 'done' ? 1 : 0
      },
      async ready(revealed) {
        if (signal.aborted || loading.dataset.state !== 'loading') return
        clearTimeout(deadline)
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
      },
      bindInput: target => bind(target, signal),
    })
    stage.enter(active)
  } catch {
    fail('未能打开场景，请重试')
  }
}
retry.onclick = () => void start()

function link(item: Moment) {
  return '/?world=' + item.world + '&moment=' + item.id
}
function updateHeart() {
  heart.setAttribute('aria-pressed', String(liked(active)))
}
function show(item: Moment, push = true) {
  const previous = world
  const changed = active !== item
  active = item
  world = worlds.find(w => w.id === item.world)!
  last.set(world.id, item)
  if (push) history.pushState(null, '', link(item))
  else history.replaceState(null, '', link(item))
  el<HTMLAnchorElement>('#about').href = '/about/?moment=' + item.id
  document.title = item.title + ' · ' + world.name + ' · 无限月读'
  el('#world').textContent = world.name
  loadingMoment.hidden = false
  loadingMoment.textContent = world.name + ' · ' + (item === first ? '体育课后' : item.title)
  if (item !== first) loadingAudio.hidden = true
  const items = inWorld(item.world)
  el('#meta').textContent = (world.prototype ? '轻量原型 · ' : '') +
    (isLocal(item) ? '本机作品 · ' : '') + item.creator + '　/　' + (items.indexOf(item) + 1) + ' of ' + items.length
  el('h1').textContent = item.title
  el('#dots').replaceChildren(...items.map(m => {
    const dot = document.createElement('i')
    if (m === item) dot.className = 'current'
    return dot
  }))
  updateHeart()
  for (const arrow of arrows) {
    const { axis, step } = arrow.dataset
    const next = adjacent(axis!, Number(step))
    arrow.setAttribute('aria-disabled', String(!next))
    arrow.title = next ? axis === 'world' ? worlds.find(w => w.id === next.world)!.name : next.title : '已到边界'
  }
  if (previous) {
    if (previous !== world || active !== first) opening = false
    const vertical = previous !== world
    notice(vertical ? '世界 · ' + world.name : '此刻 · ' + item.title)
    if (!reducedMotion.matches) {
      el('#caption').animate([{ opacity: 0, transform: vertical ? 'translateY(15px)' : 'translateX(15px)' }, {}], 400)
    }
  }
  if (previous !== world || !session || changed && loading.dataset.state === 'revealing' && !loading.hidden) void start()
  else stage?.enter(item)
}

function route() {
  dialog.close()
  const params = new URLSearchParams(location.search)
  const id = params.get('moment')
  const target = id && find(id)
  show(target || inWorld(params.get('world') ?? '')[0] || first, false)
  if (id && !target) notice('未找到此刻，本机作品只在原浏览器可用')
}
window.addEventListener('popstate', route)
window.addEventListener('storage', updateHeart)
window.addEventListener('pagehide', () => { opening = false; leave() })
window.addEventListener('pageshow', e => { if (e.persisted) void start() })

heart.onclick = () => {
  try {
    toggle(active)
    updateHeart()
    notice(liked(active) ? '已收藏到本机' : '已取消收藏')
  } catch { notice('浏览器未允许保存') }
}

const form = el<HTMLFormElement>('form')
const select = (id: string) => el<HTMLSelectElement>('#' + id)
const target = select('target')
target.replaceChildren(...worlds.map(w => new Option(w.name, w.id)))
function options() {
  const spec = worlds.find(w => w.id === target.value)!
  for (const [id, fields] of [['entry', spec.entries], ['behavior', spec.behaviors]] as const) {
    select(id).replaceChildren(...Object.entries(fields).map(([value, name]) => new Option(name, value)))
  }
}
target.onchange = options
el('#menu').onclick = () => {
  form.hidden = true
  el('#library').hidden = false
  el('#share').textContent = isLocal(active) ? '复制本机链接' : '复制此刻链接'
  el('#list').replaceChildren(...worlds.flatMap(w => inWorld(w.id).map(m => {
    const button = document.createElement('button')
    button.textContent = (liked(m) ? '♥ ' : '') + w.name + ' · ' + m.title
    button.setAttribute('aria-current', String(active === m))
    button.onclick = () => { dialog.close(); if (active !== m) show(m) }
    return button
  })))
  dialog.showModal()
}
el('#close').onclick = () => dialog.close()
el('#share').onclick = async () => {
  const url = location.origin + link(active)
  try {
    await navigator.clipboard.writeText(url)
    dialog.close()
    notice(isLocal(active) ? '已复制，仅此浏览器可打开' : '已复制此刻链接')
  } catch { el('#share').textContent = url }
}
el('#add').onclick = () => {
  el('#library').hidden = true
  form.hidden = false
  form.reset()
  target.value = world.id
  options()
  el('#error').textContent = ''
  el('#title').focus()
}
form.onsubmit = e => {
  e.preventDefault()
  try {
    const item = publish({
      title: el<HTMLInputElement>('#title').value, creator: el<HTMLInputElement>('#author').value,
      world: target.value, entry: select('entry').value, behavior: select('behavior').value,
    })
    dialog.close()
    show(item)
    notice('已发布到本机 · ' + world.name)
  } catch { el('#error').textContent = '请填写有效内容，并允许浏览器保存' }
}

route()
document.body.dataset.mounted = ''
