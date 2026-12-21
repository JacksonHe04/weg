import {
  createMobileControls,
  type MobileControlsController,
  type MobileControlsOptions,
} from '../../platform/mobileControls'

export type { MobileControlsController } from '../../platform/mobileControls'

export function mountMobileControls(opts: MobileControlsOptions): MobileControlsController {
  const input = createMobileControls(opts)
  return {
    ...input,
    bindSceneWindow(target, sceneSignal) {
      const signal = input.bindSceneWindow(target, sceneSignal)
      if (!signal) return

      // Keep all fingers in one document. Some browsers route an entire
      // gesture to the frame where the first contact started.
      let unmount: (() => void) | undefined
      const load = () => {
        if (!input.isTouchActive()) return
        unsubscribe()
        void import('./MobileControls').then(({ mount }) => {
          if (!signal.aborted) unmount = mount(input, target.document)
        }).catch(error => {
          // The scene keeps its native touch pad until a view actually connects.
          if (!signal.aborted) console.error('Unable to mount touch controls', error)
        })
      }
      const unsubscribe = input.state.subscribe(load)
      signal.addEventListener('abort', () => {
        unsubscribe()
        unmount?.()
      }, { once: true })
      load()
    },
  }
}
