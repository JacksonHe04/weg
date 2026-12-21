import {
  createMobileControls,
  type MobileControlsController,
  type MobileControlsOptions,
} from '../../platform/mobileControls'

export type { MobileControlsController } from '../../platform/mobileControls'

export function mountMobileControls(opts: MobileControlsOptions): MobileControlsController {
  const input = createMobileControls(opts)
  let destroyed = false
  let unmount: (() => void) | undefined
  function load() {
    if (!input.isTouchActive()) return
    unsubscribe()
    void import('./MobileControls').then(({ mount }) => {
      if (!destroyed) unmount = mount(input)
    }).catch(error => {
      // The scene keeps its native touch pad until a view actually connects.
      if (!destroyed) console.error('Unable to mount touch controls', error)
    })
  }
  const unsubscribe = input.state.subscribe(load)
  load()
  return {
    ...input,
    destroy() {
      if (destroyed) return
      destroyed = true
      unsubscribe()
      unmount?.()
      input.destroy()
    },
  }
}
