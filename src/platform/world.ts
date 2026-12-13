export interface Moment {
  id: string
  world: string
  title: string
  creator: string
  entry: string
  behavior: string
}

export interface Stage {
  enter(moment: Moment): void
  dispose(): void
}

export interface LoadProgress {
  scene: number
  picture: 'waiting' | 'drawing' | 'done'
}

export interface HostHud {
  minimapMount: HTMLElement
  modalMount: HTMLElement
  setClock(formatted: string, phase: string, onCycle?: () => void): void
  clearClock(): void
  setHasMinimap(active: boolean): void
  setMapModalOpen(open: boolean): void
}

export interface Host {
  root: HTMLElement
  signal: AbortSignal
  opening: boolean
  hud: HostHud
  takeOpeningAudio(): AudioContext | undefined
  progress(progress: LoadProgress): void
  bindInput(target: Window): void
  ready(revealed?: () => void): void
  fail(message: string): void
  notice(message: string): void
}

export interface World {
  id: string
  name: string
  prototype?: boolean
  entries: Record<string, string>
  behaviors: Record<string, string>
  load(): Promise<{ mount(host: Host): Stage }>
}
