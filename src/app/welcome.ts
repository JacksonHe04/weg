import { thumbHashToRGBA } from 'thumbhash'
import type { TelemetryController } from '../platform/telemetry'
import { readEntryProfile } from '../platform/entry/profile'
import { loadEntry } from './boot/loadEntry'
import type { EntryLoader } from '../worlds'
import './welcome.css'

// Sampled from the game's own 17:45 opening frame. The live scene replaces it
// under the blur after the first GPU fence, without a separate image request.
function paintPlaceholder() {
  const rgba = thumbHashToRGBA([220,56,18,20,130,136,120,119,143,135,136,136,119,118,135,122,112,183,4])
  const image = document.createElement('canvas')
  image.className = 'campus-placeholder'
  image.width = rgba.w
  image.height = rgba.h
  image.setAttribute('aria-hidden', 'true')
  image.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(rgba.rgba), rgba.w, rgba.h), 0, 0)
  return image
}

export function prepareWelcome(loading: HTMLElement, telemetry: TelemetryController, loadPreview?: EntryLoader) {
  const documentRoot = document.documentElement
  const placeholder = loadPreview ? paintPlaceholder() : undefined
  const panel = document.createElement('div')
  panel.id = 'welcome-panel'
  if (placeholder) loading.append(placeholder, panel)
  let widget: ReturnType<Awaited<ReturnType<EntryLoader>>['mountEntry']> | undefined
  let selectedAvatar = ''
  let shownAt = 0
  let submittedAt = 0
  let released = false
  let resume!: () => void
  const submitted = new Promise<void>(resolve => { resume = resolve })
  const params = new URLSearchParams(location.search)
  const preview = params.get('entry') === '1'
  const skip = !preview && (params.get('hud') === '0' || params.get('opening') === '0')
  const ready = (async () => {
    if (!loadPreview || skip || (!preview && readEntryProfile())) return
    documentRoot.dataset.welcome = 'loading'
    try {
      const { mountEntry } = await loadEntry(loadPreview)
      shownAt = performance.now()
      widget = mountEntry(panel, profile => {
        if (submittedAt) return
        selectedAvatar = profile.avatar
        submittedAt = performance.now()
        documentRoot.dataset.welcome = 'submitted'
        // Never put a typed name in the general analytics payload.
        telemetry.trackEntry('entry_submit', {
          durationMs: Math.round(submittedAt - shownAt),
          source: profile.source, avatar: profile.avatar,
          entryYear: profile.entryYear, graduationYear: profile.graduationYear,
        })
        if (preview) {
          const url = new URL(location.href)
          url.searchParams.delete('entry')
          try { history.replaceState(history.state, '', url) } catch { /* URL rewriting is optional. */ }
        }
        panel.inert = true
        resume()
      })
      documentRoot.dataset.welcome = 'editing'
      telemetry.trackEntry('entry_view')
    } catch (error) {
      // An unavailable optional preview must not leave the campus inaccessible.
      delete documentRoot.dataset.welcome
      panel.replaceChildren()
      telemetry.trackError('entry_init', error)
    }
  })()

  function reset() {
    delete loading.dataset.painted
  }

  return {
    reset,
    finish() { delete documentRoot.dataset.welcome },
    get busy() { return !!documentRoot.dataset.welcome },
    async reveal(signal: AbortSignal, sceneMs: number) {
      if (released) return
      await ready
      if (signal.aborted) return
      if (widget) {
        loading.dataset.painted = 'true'
        widget.setReady()
        telemetry.trackEntry('scene_ready', {durationMs: Math.round(sceneMs)})
        await submitted
        if (signal.aborted) return
        const frame = document.querySelector<HTMLIFrameElement>('#stage iframe')
        frame?.contentWindow?.dispatchEvent(new CustomEvent('weg:avatar-changed', {detail: selectedAvatar}))
        const handoff = performance.now()
        documentRoot.dataset.welcome = 'revealing'
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
          await new Promise(resolve => window.setTimeout(resolve, 360))
        }
        if (signal.aborted) return
        telemetry.trackEntry('entry_reveal', { durationMs: Math.round(handoff - submittedAt) })
        widget.destroy()
        widget = undefined
      }
      panel.remove()
      placeholder?.remove()
      released = true
    },
  }
}
