import { Box3, Group, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// Guest appearances are separate from the campus CC0 manifest. Derivative
// model credits, changes and license are published alongside the demo files.
export const avatarCredits = 'https://avatars-weg.inon.space/credits.txt'
const models = {
  frog: ['frog-e31d7042d73d.glb','e31d7042d73d72b6122fe1420b7b64709f683da6fb9a173ce8a73c74a4136728'],
  dafeiyu: ['dafeiyu-573ba43243fb.glb','573ba43243fb5ea95c40f0703d42ab7c9e955d6d80904e6ada685e893914b979'],
} as const
type Guest = keyof typeof models
const files = new Map<Guest, Promise<ArrayBuffer>>()

async function download(id: Guest) {
  const [name, checksum] = models[id]
  const response = await fetch(new URL(name, avatarCredits), {
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(30_000),
  })
  if (!response.ok) throw Error('Avatar asset unavailable')
  const bytes = await response.arrayBuffer()
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  if (Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') !== checksum) {
    throw Error('Avatar asset integrity mismatch')
  }
  return bytes
}

/** Each consumer owns its skeleton, textures and geometry. Only source bytes are shared. */
export async function loadGuestAvatar(id: Guest): Promise<Group> {
  if (!files.has(id)) files.set(id, download(id).catch(error => {
    files.delete(id)
    throw error
  }))
  const { scene, animations } = await new GLTFLoader().parseAsync(await files.get(id)!, '')
  const bounds = new Box3().setFromObject(scene, true)
  const center = bounds.getCenter(new Vector3())
  const height = bounds.max.y - bounds.min.y
  if (!(height > 0 && Number.isFinite(height))) throw Error('Invalid avatar bounds')
  const group = new Group()
  group.name = id
  group.animations = animations
  scene.position.sub(new Vector3(center.x, bounds.min.y, center.z))
  group.add(scene)
  group.scale.setScalar(1 / height)
  return group
}
