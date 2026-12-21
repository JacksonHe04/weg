import * as T from 'three'

export async function decodeTexture(data: Blob, maxEdge: number) {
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
