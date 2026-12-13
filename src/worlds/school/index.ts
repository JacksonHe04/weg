import type { Host, LoadProgress, Moment, Stage } from '../../platform/world'

export interface School extends Stage {
  enter(moment: Moment, options?: { opening: boolean, painted(): void }): void
  playOpening(context?: AudioContext): void
  snapshot(): { pose: [number, number, number, number, boolean], doors: string[], lamp: boolean }
  restore(state: ReturnType<School['snapshot']>): void
}
declare global {
  interface Window { school?: School, schoolProgress?: LoadProgress }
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
  function save() {
    if (!school || drawn !== current) return
    const state = school.snapshot()
    memory.set(current.id, state)
    try { sessionStorage.setItem('weg.school.' + current.id, JSON.stringify(state)) } catch { /* In memory only */ }
  }
  const refocus = () => {
    if (school && !host.root.inert && !document.querySelector('dialog[open]')) frame.contentWindow?.focus()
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
        if (school) { if (current) apply() }
        else fail()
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
      save()
      if (current) opening = false
      current = item
      apply()
    },
    dispose() {
      save()
      frame.onload = null
      school?.dispose()
      frame.remove()
    },
  }
}
