export type HistoryChange = 'push' | 'replace' | 'restore'

// Carry only supported experience flags through navigation. Do not copy
// acquisition tags, identity hints or custom telemetry URLs into shared links.
const retained = {
  hud: ['0'], opening: ['0'], cdn: ['0'], touch: ['0', '1'], prod: ['1'],
  localDebug: ['0'], legacyHud: ['1'], telemetry: ['0', 'off'],
  weather: ['sunny', 'partly-cloudy', 'overcast', 'rain', 'storm', 'snow'],
}

export function momentUrl(initial: URLSearchParams, world: string, moment?: string) {
  const target = new URLSearchParams({ world })
  if (moment) target.set('moment', moment)
  for (const [name, allowed] of Object.entries(retained)) {
    const value = initial.get(name)
    if (value && allowed.includes(value)) target.set(name, value)
  }
  return '/?' + target.toString()
}

export function writeHistory(change: HistoryChange, url: string) {
  if (change === 'restore' || url === location.pathname + location.search + location.hash) return
  if (change === 'push') history.pushState(null, '', url)
  else history.replaceState(null, '', url)
}
