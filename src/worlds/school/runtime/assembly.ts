import type * as T from 'three'
import { buildArchitecture } from '../buildings/architecture'
import { buildFurniture, type FurnitureBuild } from '../buildings/furniture'
import type { DoorController } from '../buildings/doors'
import { lakeSurface } from '../campus/campus'
import { buildExterior, type ExteriorBuild } from '../campus/exterior'
import { batchStaticGroup, resetObstacles } from '../campus/parts'
import { createOpticsPipeline, createSunlitDust } from '../environment/optics'
import { createDynamicSkySystem, type DynamicSkySystem } from '../environment/sky'
import type { ClassroomTextures } from '../environment/textures'
import { createSnowWeather, createStormWeather } from '../environment/weather'
import { createClassroomControls } from '../interactions/controls'
import type { VehicleSystem } from '../interactions/vehicles'
import type { ClassroomAudio } from '../sound/audio'

// Synchronous building blocks. Each entry still owns loading, progress and frame scheduling.
export function buildRoom(textures: ClassroomTextures, slidingWindow: boolean) {
  resetObstacles()
  const room = buildArchitecture(textures, 0, slidingWindow)
  const desks = buildFurniture(textures)
  return { room, desks }
}

export function buildCampus(renderer: T.WebGLRenderer, scene: T.Scene, textures: ClassroomTextures) {
  const campus = buildExterior(textures)
  const skySystem = createDynamicSkySystem(renderer, scene, campus.skyMesh, textures.sky[0])
  return { campus, skySystem }
}

export function buildLake(textures: ClassroomTextures, campus: ExteriorBuild, sky: DynamicSkySystem) {
  const rainUniform = { value: 0 }
  const lake = lakeSurface(textures, campus.foliageUniforms.time, sky.uniforms.uSunDir, rainUniform, sky.uniforms)
  return { lake, rainUniform }
}

export function batchStaticGeometry(source: T.Group) {
  const merged = batchStaticGroup(source)
  source.children.length = 0
  return merged
}

export function createPrecipitation(scene: T.Scene, camera: T.PerspectiveCamera) {
  const rain = createStormWeather(scene)
  const snow = createSnowWeather(scene)
  return {
    rain, snow,
    update(elapsed: number, rainStrength: number, snowStrength: number, lamps: readonly T.Vector3[]) {
      rain.update(elapsed, rainStrength, camera.position, lamps)
      snow.update(elapsed, snowStrength, camera.position, lamps)
    },
    dispose() {
      rain.dispose()
      snow.dispose()
    },
  }
}

export function createSchoolOptics(
  renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, sun: T.DirectionalLight, campus: ExteriorBuild,
) {
  const updateDust = createSunlitDust(scene, sun)
  const optics = createOpticsPipeline(renderer, scene, camera, sun, campus.grass.update)
  return { updateDust, optics }
}

export function bindSchoolControls(
  canvas: HTMLCanvasElement, camera: T.PerspectiveCamera, doors: DoorController[], desks: FurnitureBuild,
  audio: ClassroomAudio, vehicles: VehicleSystem, onStand?: () => void,
) {
  const controls = createClassroomControls(canvas, camera, doors, desks.seatInteractMeshes, audio, onStand)
  controls.setVehicleSystem(vehicles)
  return controls
}
