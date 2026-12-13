import type { Host, Moment, Stage } from '../../platform/world'

export interface School extends Stage {
  snapshot(): { pose: [number, number, number, number, boolean], doors: string[], lamp: boolean }
  restore(state: ReturnType<School['snapshot']>): void
}
declare global {
  interface Window { school?: School }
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
  const frame = document.createElement('iframe')
  frame.title = '青阳中学 · 602'
  frame.src = '/school/'
  let current: Moment
  let school: School | undefined
  function save() {
    if (!school || !current) return
    const state = school.snapshot()
    memory.set(current.id, state)
    try { sessionStorage.setItem('weg.school.' + current.id, JSON.stringify(state)) } catch { /* In memory only */ }
  }
  function apply() {
    if (!school) return
    school.enter(current)
    const state = recall(current.id)
    if (state) school.restore(state)
    if (!document.querySelector('dialog[open]')) frame.contentWindow?.focus()
  }
  frame.onload = () => {
    const view = frame.contentWindow!
    host.bindInput(view)
    const connect = () => {
      if (host.signal.aborted) return
      school = view.school
      host.ready()
      if (school) apply()
      else host.notice('教室加载失败，请检查 WebGL 支持')
    }
    if (view.school || view.document.body.dataset.failed) connect()
    else view.addEventListener('school-ready', connect, { once: true, signal: host.signal })
  }
  const refocus = () => {
    if (!document.querySelector('dialog[open]')) frame.contentWindow?.focus()
  }
  // Return WASD and E to the scene after using the platform HUD.
  window.addEventListener('click', event => {
    if ((event.target as Element).closest('nav, dialog')) refocus()
  }, { signal: host.signal })
  document.querySelector('dialog')?.addEventListener('close', refocus, { signal: host.signal })
  host.root.append(frame)
  return {
    enter(item) {
      save()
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
