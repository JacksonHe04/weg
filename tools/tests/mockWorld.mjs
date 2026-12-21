// No import of the production world registry. Tests control loading and engine events explicitly.
export function mockWorld({ id = 'mock', pending, mute = true, legacy = false, failInMount = false } = {}) {
  let host, listener, timelineListener, disposed = 0, toggles = 0
  /** @type {import('../../src/platform/world.ts').MovementModes} */
  let movement = { fly: false, boost: false, seated: true, muted: false, airborne: false, cameraMode: 'first' }
  const entries = []
  const world = {
    id, name: id, entries: {}, behaviors: {},
    async load() {
      await pending
      return {
        mount(view) {
          host = view
          if (failInMount) host.fail('failed during mount')
          return {
            enter(moment, options) { entries.push([moment.id, options.timeline]) },
            dispose() { disposed++ },
            getMovementModes: () => movement,
            onMovementModeChange: legacy ? undefined : cb => {
              listener = cb
              return () => { listener = undefined }
            },
            onTimelineChange: legacy ? undefined : cb => {
              timelineListener = cb
              return () => { timelineListener = undefined }
            },
            toggleMute: !mute ? undefined : () => {
              toggles++
              return mock.move({ muted: !movement.muted }).muted
            },
          }
        },
      }
    },
  }
  const mock = {
    world, entries,
    get host() { return host },
    get disposed() { return disposed },
    get toggles() { return toggles },
    get listeners() { return [listener, timelineListener].filter(Boolean).length },
    get queuedMove() { return listener },
    ready() {
      host.hud.setControlsReady(true)
      host.ready()
    },
    move(change) {
      movement = { ...movement, ...change }
      // A world can support both protocols; a session must only consume one.
      host.hud.setMovementModes(movement)
      listener?.(movement)
      return movement
    },
    changeTimeline(next) {
      host.hud.setTimeline(next)
      timelineListener?.(next)
    },
  }
  return mock
}
