import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { PROBE_GRID } from '../../classroom/constants'
import { loadClassroomTextures as build } from '../../classroom/textures'
import { resource, type ResourceKey } from '../../platform/storage'
import { textures, characters, shared, dusk, daylight } from './keys'
export { injectClassroomRadiance } from '../../classroom/radiance'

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

async function decode(data: Blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(data, { imageOrientation: 'flipY', premultiplyAlpha: 'none' })
      if (bitmap.width > 4096 || bitmap.height > 4096) {
        bitmap.close()
        return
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

export async function loadClassroomTextures(signal?: AbortSignal, settled?: () => void) {
  let distributed = 0
  const allowed = new Set<string>(textures)
  const result = await build(async url => {
    const file = url.slice((import.meta.env.BASE_URL + 'classroom/').length)
    if (!allowed.has(file)) throw Error('Unexpected school texture')
    const data = await resource(shared(file), signal)
    signal?.throwIfAborted()
    const texture = data && await decode(data)
    if (texture) distributed++
    signal?.throwIfAborted()
    settled?.()
    return texture ?? paint(file)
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
): Promise<Map<string, T.Group>> {
  const result = new Map<string, T.Group>()
  const gltfLoader = new GLTFLoader()
  await Promise.all(
    characters.map(async file => {
      const id = file.slice('characters/'.length, -'.glb'.length)
      try {
        const blob = await resource(shared(file), signal)
        signal?.throwIfAborted()
        if (blob) {
          const buf = await blob.arrayBuffer()
          signal?.throwIfAborted()
          const parsed = await gltfLoader.parseAsync(buf, '')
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
