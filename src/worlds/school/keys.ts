import { worldKey, momentKey } from '../../platform/storage.ts'

export const textures = [
  ...['terrazzo_tiles', 'plywood', 'wood_table_worn', 'painted_plaster_wall',
    'beige_wall_001', 'concrete_floor_worn_001', 'asphalt_02']
    .flatMap(name => ['diff', 'nor', 'rough'].map(channel => name + '_' + channel)),
  'kloofendal_48d_partly_cloudy', 'qwantani_sunrise', 'weathering', 'soil',
].map(name => 'textures/' + name + '.webp')

export const shared = (file: string) => worldKey('school', file)
export const daylight = shared('daylight-probes.bin')
export const dusk = shared('dusk-probes.bin')
// Only curated works may request an override. Local publications use procedural night lighting.
export const blackout = momentKey('lights-out', 'night-probes.bin')
