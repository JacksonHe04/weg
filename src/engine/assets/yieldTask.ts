// Allow input and rendering between bursts of decoding and procedural work.
// Do not rely on a hidden document receiving animation frames.
export function yieldTask(): Promise<void> {
  if (typeof document !== 'undefined' && document.hidden) return Promise.resolve()
  if (typeof MessageChannel === 'undefined') return new Promise(resolve => setTimeout(resolve, 0))

  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel()
    port1.onmessage = () => {
      port1.onmessage = null
      port1.close()
      port2.close()
      resolve()
    }
    port2.postMessage(null)
  })
}
