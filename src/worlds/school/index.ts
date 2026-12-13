import type { Host, Moment, Stage } from '../../platform/world'

export interface School extends Stage {
  enter(moment: Moment, options?: { opening: boolean, painted(): void }): void
  playOpening(): void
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
  let drawn: Moment | undefined
  let opening = host.opening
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
          school?.playOpening()
          refocus()
        })
      },
    })
    if (state) school.restore(state)
    refocus()
  }
  frame.onload = () => {
    const { signal } = host
    const view = frame.contentWindow
    if (!view || signal.aborted) return
    const fail = () => host.fail('无法加载 602 教室，请检查 WebGL 支持后重试')
    try {
      host.bindInput(view)
      const connect = () => {
        if (signal.aborted) return
        school = view.school
        if (school) apply()
        else fail()
      }
      view.addEventListener('school-failed', fail, { signal })
      if (view.school || view.document.body.dataset.failed) connect()
      else view.addEventListener('school-ready', connect, { once: true, signal })
    } catch {
      fail()
    }
  }
  // Return WASD and E to the scene after using the platform HUD.
  window.addEventListener('click', event => {
    if ((event.target as Element).closest('nav, dialog')) refocus()
  }, { signal: host.signal })
  document.querySelector('dialog')?.addEventListener('close', refocus, { signal: host.signal })
  host.root.append(frame)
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
