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

export interface Host {
  root: HTMLElement
  signal: AbortSignal
  bindInput(target: Window): void
  ready(): void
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
