import './style.css'
import { worlds } from '../worlds'
import { find, first, inWorld, isLocal, liked, publish, toggle } from '../moments'
import { navigation, type Move } from './input'
import type { Moment, Stage, World } from './world'

const el = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
const root = el('#stage')
const dialog = el<HTMLDialogElement>('dialog')
const heart = el('#heart')
const arrows = document.querySelectorAll<HTMLButtonElement>('nav [data-axis]')
const last = new Map<string, Moment>()
let active: Moment
let world: World
let stage: Stage | undefined
let session: AbortController | undefined
let timer = 0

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
const bind = navigation(move, el('nav'), () => dialog.open, () => !stage)
bind(window)
for (const arrow of arrows) {
  const { axis, step } = arrow.dataset
  arrow.innerHTML = '<svg viewBox="0 0 24 24"><path d="m6 15 6-6 6 6"/></svg>'
  arrow.onclick = () => move(axis as Parameters<Move>[0], Number(step))
}

function leave() {
  session?.abort()
  stage?.dispose()
  stage = undefined
  root.replaceChildren()
}
async function start() {
  leave()
  const { signal } = session = new AbortController()
  el('#loading').textContent = '正在走近 · ' + world.name
  try {
    const adapter = await world.load()
    if (signal.aborted) return
    stage = adapter.mount({
      root, signal, notice,
      ready: () => { if (!signal.aborted) el('#loading').textContent = '' },
      bindInput: target => bind(target, signal),
    })
    stage.enter(active)
  } catch {
    if (!signal.aborted) el('#loading').textContent = '未能打开场景，可上下切换或刷新重试'
  }
}

function link(item: Moment) {
  return '/?world=' + item.world + '&moment=' + item.id
}
function updateHeart() {
  heart.setAttribute('aria-pressed', String(liked(active)))
}
function show(item: Moment, push = true) {
  const previous = world
  active = item
  world = worlds.find(w => w.id === item.world)!
  last.set(world.id, item)
  if (push) history.pushState(null, '', link(item))
  else history.replaceState(null, '', link(item))
  el<HTMLAnchorElement>('#about').href = '/about/?moment=' + item.id
  document.title = item.title + ' · ' + world.name + ' · 无限月读'
  el('#world').textContent = world.name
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
    const vertical = previous !== world
    notice(vertical ? '世界 · ' + world.name : '此刻 · ' + item.title)
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      el('#caption').animate([{ opacity: 0, transform: vertical ? 'translateY(15px)' : 'translateX(15px)' }, {}], 400)
    }
  }
  if (previous !== world || !stage && !root.childElementCount) void start()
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
window.addEventListener('pagehide', leave)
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
