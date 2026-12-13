import * as T from 'three'
import { PROBE_GRID } from '../../classroom/constants'
import { loadClassroomTextures as build } from '../../classroom/textures'
import { resource, type ResourceKey } from '../../platform/storage'
import { textures, shared, dusk, daylight } from './keys'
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
    : /asphalt|soil/.test(file) ? '#656569'
    : /weathering/.test(file) ? '#878787' : '#dcdad3'
  ctx.fillRect(0, 0, 64, 64)
  if (file.endsWith('_diff.webp')) {
    ctx.fillStyle = '#452b1922'
    for (let n = 0; n < 180; n++) ctx.fillRect(n * 23 % 64, n * n % 63, file.includes('wood') ? 22 : 1, 1)
  }
  return canvas.toDataURL()
}

export async function loadClassroomTextures(signal?: AbortSignal) {
  const urls = new Map<string, string>()
  const owned: string[] = []
  try {
    await Promise.all(textures.map(async file => {
      const data = await resource(shared(file), signal)
      let source: string | undefined
      if (data) {
        const image = new Image()
        image.src = URL.createObjectURL(data)
        owned.push(image.src)
        try {
          await image.decode()
          if (image.width <= 4096 && image.height <= 4096) source = image.src
        } catch { /* Damaged texture */ }
      }
      urls.set('/classroom/' + file, source ?? paint(file))
    }))
    signal?.throwIfAborted()
    document.body.dataset.loadedTextures = String([...urls.values()].filter(url => url.startsWith('blob:')).length)
    // TextureLoader belongs to the isolated school document, including the legacy entry.
    T.DefaultLoadingManager.setURLModifier(url => urls.get(url) ?? url)
    return await build()
  } finally {
    T.DefaultLoadingManager.setURLModifier(url => url)
    owned.forEach(url => URL.revokeObjectURL(url))
  }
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
