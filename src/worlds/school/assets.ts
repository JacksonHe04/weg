import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { PROBE_GRID } from '../../classroom/constants'
import { loadClassroomTextures as build } from '../../classroom/textures'
import { resource, type ResourceKey } from '../../platform/storage'
import { textures, characters, shared, dusk, daylight } from './keys'
export { injectClassroomRadiance } from '../../classroom/radiance'

const isMobileLike =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 900))
const lowMemDevice =
  typeof navigator !== 'undefined' &&
  (isMobileLike || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4)

const yieldFrame = () => {
  if (typeof document !== 'undefined' && document.hidden) return Promise.resolve()
  if (typeof MessageChannel !== 'undefined') {
    return new Promise<void>(resolve => {
      const ch = new MessageChannel()
      ch.port1.onmessage = () => resolve()
      ch.port2.postMessage(null)
    })
  }
  return new Promise<void>(resolve => setTimeout(resolve, 0))
}

function paint(file: string) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')!
  const sky = ctx.createLinearGradient(0, 0, 0, 64)
  sky.addColorStop(0, '#6294c6')
  sky.addColorStop(.5, file.includes('sunrise') ? '#fbb48f' : '#d3e7f5')
  sky.addColorStop(1, '#405349')
  ctx.fillStyle = file.endsWith('_nor.webp') ? '#8080ff'
    : file.endsWith('_rough.webp') ? '#bcbcbc'
    : /cloudy|sunrise/.test(file) ? sky
    : /wood/.test(file) ? '#b98855'
    : /silver_iron/.test(file) ? '#cfd5dc'
    : /blue_metal/.test(file) ? '#5a7896'
    : /dirty_concrete/.test(file) ? '#a6a298'
    : /asphalt|soil/.test(file) ? '#656569'
    : /weathering/.test(file) ? '#878787' : '#dcdad3'
  ctx.fillRect(0, 0, 64, 64)
  if (file.endsWith('_diff.webp')) {
    ctx.fillStyle = '#452b1922'
    for (let n = 0; n < 180; n++) ctx.fillRect(n * 23 % 64, n * n % 63, file.includes('wood') ? 22 : 1, 1)
  }
  return new T.CanvasTexture(canvas)
}

async function decode(data: Blob, maxEdge: number) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(data, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })
      if (bitmap.width > 4096 || bitmap.height > 4096) {
        bitmap.close()
        return
      }
      const longest = Math.max(bitmap.width, bitmap.height)
      if (longest > maxEdge) {
        const scale = maxEdge / longest
        const targetW = Math.max(16, Math.round(bitmap.width * scale))
        const targetH = Math.max(16, Math.round(bitmap.height * scale))
        try {
          const resized = await createImageBitmap(bitmap, {
            resizeWidth: targetW,
            resizeHeight: targetH,
            resizeQuality: 'medium',
          })
          bitmap.close()
          const texture = new T.Texture(resized)
          texture.flipY = false
          return texture
        } catch {
          // Fall back to original bitmap if browser resize fails.
        }
      }
      const texture = new T.Texture(bitmap)
      texture.flipY = false
      return texture
    } catch { /* Retry through the HTML image decoder. */ }
  }
  const image = new Image()
  const url = URL.createObjectURL(data)
  try {
    image.src = url
    await image.decode()
    if (image.width <= 4096 && image.height <= 4096) return new T.Texture(image)
  } catch { /* Use the procedural surface if both decoders fail. */ }
  finally { URL.revokeObjectURL(url) }
}

export interface StartupAssets {
  network: AbortSignal
  classroom: boolean
  afterPaint: Array<() => Promise<void>>
}

// Keep the material and sampler bindings stable while late textures arrive.
// The first frame uses neutral normals/roughness and the existing offline palette.
export async function loadClassroomTextures(signal?: AbortSignal, settled?: () => void, startup?: StartupAssets) {
  let distributed = 0
  const allowed = new Set<string>(textures)
  const result = await build(async url => {
    const file = url.slice((import.meta.env.BASE_URL + 'classroom/').length)
    if (!allowed.has(file)) throw Error('Unexpected school texture')
    const isSky = file.includes('cloudy') || file.includes('sunrise')
    const maxEdge = isSky ? (lowMemDevice ? 1024 : 2048) : (lowMemDevice ? 512 : 1024)
    const read = async (request?: AbortSignal) => {
      const data = await resource(shared(file), request)
      signal?.throwIfAborted()
      const texture = data && await decode(data, maxEdge)
      signal?.throwIfAborted()
      if (texture) document.body.dataset.loadedTextures = String(++distributed)
      return texture
    }
    // Keep the sky, patina and the surfaces nearest the destination in the first batch.
    const focus = startup?.classroom
      ? /\/(plywood|painted_plaster_wall|wood_table_worn|blue_metal_plate|silver_iron_podium)_diff\.webp$/
      : /\/(white_plaster_rough_02|dirty_concrete)_diff\.webp$/
    const detail = !isSky && !file.endsWith('/weathering.webp') && !focus.test(file)
    const texture = startup && detail ? undefined : await read(startup?.network ?? signal)
    settled?.()
    if (texture) return texture
    const placeholder: T.Texture = paint(file)
    if (startup && (detail || startup.network.aborted)) {
      startup.afterPaint.push(async () => {
        const late = await read(signal)
        if (!late) return
        // Reallocate the GPU texture when dimensions change, retaining UV and color settings.
        placeholder.dispose()
        placeholder.source = late.source
        placeholder.flipY = late.flipY
        placeholder.needsUpdate = true
      })
    }
    return placeholder
  })
  document.body.dataset.loadedTextures = String(distributed)
  return result
}

export async function probes(key?: ResourceKey, night = false, signal?: AbortSignal) {
  const { x, y, z } = PROBE_GRID.cells
  const bytes = x * y * z * 24 * 2
  const data = key && await resource(key, signal)
  const field = data?.size === bytes ? new Uint16Array(await data.arrayBuffer()) : undefined
  const valid = field && !field.some(n => (n & 0x7c00) === 0x7c00)
  const rgb = (night ? [.004, .012, .038] : [.27, .26, .25]).map(n => T.DataUtils.toHalfFloat(n))
  const values = valid ? field : Uint16Array.from({ length: bytes / 2 }, (_, i) => rgb[i % 4] ?? 0)
  const texture = new T.Data3DTexture(values, x * 6, y, z)
  texture.type = T.HalfFloatType
  texture.minFilter = texture.magFilter = T.LinearFilter
  texture.needsUpdate = true
  texture.name = valid ? 'distributed' : 'procedural'
  if (key) document.body.dataset[key === daylight ? 'daylight' : key === dusk ? 'dusk' : 'night'] = texture.name
  return texture
}

export const loadOfflineProbes = (time = 'daylight') => probes(time === 'dusk' ? dusk : daylight)

export async function loadCharacterPrototypes(
  signal?: AbortSignal,
  settled?: () => void,
  network = signal,
  files = characters,
  result = new Map<string, T.Group>(),
): Promise<Map<string, T.Group>> {
  const gltfLoader = new GLTFLoader()
  let activeParses = 0
  const parseWaiters: Array<() => void> = []
  let lastYieldAt = performance.now()

  const runParse = async <R>(fn: () => Promise<R>): Promise<R> => {
    while (activeParses >= 3) {
      await new Promise<void>(resolve => parseWaiters.push(resolve))
    }
    activeParses++
    try {
      const res = await fn()
      if (performance.now() - lastYieldAt > 28) {
        lastYieldAt = performance.now()
        await yieldFrame()
      }
      return res
    } finally {
      activeParses--
      const next = parseWaiters.shift()
      if (next) next()
    }
  }

  await Promise.all(
    files.map(async file => {
      const id = file.slice('characters/'.length, -'.glb'.length)
      try {
        const blob = await resource(shared(file), network)
        signal?.throwIfAborted()
        if (blob) {
          const buf = await blob.arrayBuffer()
          signal?.throwIfAborted()
          const parsed = await runParse(() => {
            signal?.throwIfAborted()
            return gltfLoader.parseAsync(buf, '')
          })
          result.set(id, parsed.scene)
        }
      } catch (err) {
        if (signal?.aborted) throw err
        // Missing or offline character asset gracefully falls back.
      } finally {
        settled?.()
      }
    }),
  )
  document.body.dataset.loadedCharacters = String(result.size)
  return result
}
