// The direct /classroom/ page uses the same view without mounting the platform.
import { createMapView, type MapMounts } from '../platform/world/mapView.ts'
import type { MapOptions } from '../platform/world/map.ts'
import { schoolMap } from '../worlds/school/campus/map.ts'

export function createCampusMapUI(options: MapMounts & Omit<MapOptions, 'model'>) {
  return createMapView(options, { model: schoolMap, ...options })
}
