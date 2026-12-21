export const media = 'avif bmp gif heic heif ico jpeg jpg png psd svg tif tiff webp exr hdr ktx ktx2 dds bin raw gltf glb fbx obj blend usdz mp3 m4a ogg wav aac opus flac aif aiff mov mp4 mkv avi m4v webm woff woff2 ttf otf zip 7z tar gz pdf'.split(' ')
const extension = new RegExp('\\.(' + media.join('|') + ')$', 'i')
const restricted = /(^|\/)(\.?agents?|\.claude|\.codex|_satellites|agents\.md|claude\.md|\.env[^/]*|private|media|photos|videos|audio|textures|probes|public|local|[^/]*\.qoder\.site)(\/|$)/i
export function blocked(id) {
  const file = id.split(/[?#]/)[0].replaceAll('\\', '/')
  return restricted.test(file) || extension.test(file)
}
export const distributable = file => !blocked(file) && /^(?:(?:about\/|privacy\/|school\/|classroom\/)?index\.html|assets\/[\w.-]+\.(js|css))$/.test(file)
