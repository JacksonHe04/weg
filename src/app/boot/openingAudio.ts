// Only the loading button may unlock a context. Once transferred, the school owns it.
export function bindOpeningAudio(button: HTMLButtonElement) {
  let pending: AudioContext | undefined

  function resetButton() {
    button.setAttribute('aria-pressed', 'false')
    button.textContent = '开启入场声音'
  }

  function release() {
    void pending?.close().catch(() => {})
    pending = undefined
  }

  button.onclick = () => {
    if (pending) {
      release()
      resetButton()
      return
    }
    try {
      pending = new AudioContext()
      void pending.resume().catch(() => {})
      button.setAttribute('aria-pressed', 'true')
      button.textContent = '入场声音已开启'
    } catch { button.hidden = true }
  }

  return {
    prepare(opening: boolean) {
      button.hidden = !opening || !window.AudioContext
      resetButton()
    },
    take() {
      const context = pending
      pending = undefined
      return context
    },
    release,
  }
}
