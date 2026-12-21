import { createChannel } from './snapshot'

export interface Arrival {
  name: string
  subtitle: string
}

export interface Message<T> {
  value: T
  visible: boolean
}

// Each notification owns one timer. Replacing it also cancels the previous fade.
export function createFeedback<T>(duration: number, fade: number) {
  const channel = createChannel<Message<T> | undefined>(undefined)
  let timer: number | undefined
  let frame: number | undefined

  function cancel() {
    window.clearTimeout(timer)
    if (frame !== undefined) window.cancelAnimationFrame(frame)
  }

  function show(value: T) {
    cancel()
    const previous = channel.read.getSnapshot()
    function reveal() {
      if (!previous?.visible || value !== previous.value) channel.publish({ value, visible: true })
      timer = window.setTimeout(() => {
        channel.publish({ value, visible: false })
        timer = window.setTimeout(channel.reset, fade)
      }, duration)
    }
    if (previous?.visible) reveal()
    else {
      channel.publish({ value, visible: false })
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(reveal)
      })
    }
  }

  return {
    read: channel.read,
    show,
    clear() {
      cancel()
      channel.reset()
    },
  }
}
