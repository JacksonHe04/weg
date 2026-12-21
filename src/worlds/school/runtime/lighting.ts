import * as T from 'three'
import type { CampusNightLights } from '../campus/campusLandmarks3d'
import type { OpticsPipeline } from '../environment/optics'
import type { RadianceUniforms } from '../environment/radiance'
import type { DynamicSkySystem, SkyUpdateInput } from '../environment/sky'
import type { WorldLightingState } from '../environment/worldTime'

// Match the four lamp slots in the radiance and precipitation shaders.
export function createStreetLights(grade: number) {
  const slots = 4
  const streetLights = Array.from({ length: slots }, () => new T.PointLight(0xffb454, 0, 38, 1.45))
  const nearestLampPositions = Array.from({ length: slots }, () => new T.Vector3(0, -100, 0))
  const bestIdx = new Array<number>(slots)
  const bestD = new Array<number>(slots)

  function updateStreetLights(
    positions: CampusNightLights['lampPositions'],
    lighting: Pick<RadianceUniforms, 'uLampPos' | 'uLampStrength'>,
    { x: px, z: pz }: T.Vector3,
    strength: number,
  ) {
    bestIdx.fill(-1)
    bestD.fill(Infinity)
    for (let i = 0; i < positions.length; i++) {
      const [lx, lz] = positions[i]
      const d = (lx - px) * (lx - px) + (lz - pz) * (lz - pz)
      for (let slot = 0; slot < slots; slot++) {
        if (d < bestD[slot]) {
          for (let j = slots - 1; j > slot; j--) {
            bestD[j] = bestD[j - 1]
            bestIdx[j] = bestIdx[j - 1]
          }
          bestD[slot] = d
          bestIdx[slot] = i
          break
        }
      }
    }
    const inside602 = Math.abs(px) < 4.1 && Math.abs(pz) < 5.0
    const pointScale = inside602 ? 0.08 : 1.0
    for (let k = 0; k < slots; k++) {
      const idx = bestIdx[k]
      if (idx < 0 || strength <= 0.02) {
        streetLights[k].intensity = 0
        nearestLampPositions[k].set(0, -100, 0)
        lighting.uLampPos.value[k].set(0, -100, 0)
        continue
      }
      const [lx, lz] = positions[idx]
      const ly = grade + 5.35
      streetLights[k].position.set(lx, ly, lz)
      streetLights[k].intensity = strength * pointScale * (k < 2 ? 26.0 : 18.0)
      nearestLampPositions[k].set(lx, ly, lz)
      lighting.uLampPos.value[k].set(lx, ly, lz)
    }
    lighting.uLampStrength.value = strength
  }

  return { streetLights, nearestLampPositions, updateStreetLights }
}

export function collectRoomLights(scene: T.Scene, nightLights: CampusNightLights, broadcast?: T.Texture) {
  const displays: T.MeshStandardMaterial[] = []
  const indoorEmissive = new Map<T.MeshStandardMaterial, number>()
  const emergencyLights: T.MeshStandardMaterial[] = []
  scene.traverse(object => {
    if (!(object instanceof T.Mesh)) return
    for (const mat of [object.material].flat()) {
      if (mat instanceof T.MeshStandardMaterial && mat.emissiveIntensity && mat.emissive.getHex()) {
        if (mat === nightLights.windows || mat === nightLights.lamps) continue
        if (mat.userData.finish === 'emergency') {
          emergencyLights.push(mat)
          continue
        }
        indoorEmissive.set(mat, mat.emissiveIntensity)
        if (broadcast && mat.map === broadcast) displays.push(mat)
      }
    }
  })
  return { displays, indoorEmissive, emergencyLights }
}

interface LightingTargets {
  lightState: WorldLightingState
  skySystem: DynamicSkySystem
  sun: T.DirectionalLight
  fill: T.HemisphereLight
  fog: T.FogExp2
  optics: OpticsPipeline
  indoorDistance: number
  outdoorDistance: number
}

type SkyFrame = Required<Pick<SkyUpdateInput,
  'nightWeight' | 'overcastWeight' | 'stormWeight' | 'snowWeight' | 'fogDensity' | 'insideRoom'>>

// Each entry supplies its own effective weather (including any loss of power),
// distance profile and scheduling. Reuse the frame already sent to the sky.
export function createLightingPass(targets: LightingTargets) {
  const { lightState, skySystem, sun, fill, fog, optics, indoorDistance, outdoorDistance } = targets
  const tmpTintColor = new T.Color()

  function tint(frame: SkyFrame, sunAtten: number, cut = false) {
    const { nightWeight: nightNow, overcastWeight: overcastNow, stormWeight: stormNow,
      snowWeight: snowNow, fogDensity: fogDensityNow } = frame
    fog.color.copy(lightState.fogColor)
    if (overcastNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x0b1120 : 0xa5b1bd)
      fog.color.lerp(tmpTintColor, overcastNow * 0.72)
    }
    if (stormNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x091122 : 0x5c6876)
      fog.color.lerp(tmpTintColor, stormNow * 0.65)
    }
    if (snowNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x101828 : 0xd0d8e2)
      fog.color.lerp(tmpTintColor, snowNow * 0.78)
    }
    fog.density = fogDensityNow

    const lightningLift = skySystem.uniforms.uLightning.value * stormNow
    sun.color.copy(lightState.sunColor)
    if (overcastNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x708cb8 : 0xdbe3ec)
      sun.color.lerp(tmpTintColor, overcastNow * 0.45)
    }
    sun.intensity = lightState.sunIntensity * sunAtten + lightningLift * 1.15
    sun.position.copy(lightState.sunDir).multiplyScalar(frame.insideRoom ? indoorDistance : outdoorDistance).add(sun.target.position)

    fill.color.copy(lightState.fillColor)
    fill.groundColor.copy(lightState.fillGround)
    if (overcastNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x263550 : 0xb4c0cd)
      fill.color.lerp(tmpTintColor, overcastNow * 0.65)
    }
    if (snowNow > 0.01) {
      tmpTintColor.setHex(nightNow > 0.5 ? 0x263650 : 0xd6dfe8)
      fill.color.lerp(tmpTintColor, snowNow * 0.75)
      tmpTintColor.setHex(nightNow > 0.5 ? 0x162234 : 0xbac4d2)
      fill.groundColor.lerp(tmpTintColor, snowNow * 0.85)
    }
    const overcastFillLift = overcastNow * (1 - nightNow) * (1 - stormNow * 0.7) * 0.24
    const snowFillLift = snowNow * (1 - nightNow) * 0.26
    fill.intensity = (cut ? 0.14 : lightState.fillIntensity + overcastFillLift + snowFillLift) + lightningLift * 0.22
  }

  function expose(frame: SkyFrame, sunAtten: number, cut = false) {
    const { nightWeight: nightNow, overcastWeight: overcastNow, stormWeight: stormNow, snowWeight: snowNow } = frame
    const weatherExposureScale = T.MathUtils.lerp(
      T.MathUtils.lerp(1.0, 1.1, overcastNow * (1 - nightNow) * (1 - stormNow * 0.65)),
      0.98,
      snowNow * (1 - nightNow),
    )
    const exposure = cut ? 1.1 : lightState.exposure * weatherExposureScale
    optics.light({
      sunDir: lightState.sunDir,
      exposure,
      shaftStrength: cut || overcastNow > 0.35 || stormNow > 0.25 || snowNow > 0.2 ? 0 : lightState.shaftStrength * sunAtten,
      duskWeight: lightState.duskWeight,
      nightWeight: nightNow,
      overcastWeight: overcastNow,
      stormWeight: stormNow,
    })
  }

  return { tint, expose }
}
