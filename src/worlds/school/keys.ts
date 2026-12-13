import { worldKey, momentKey } from '../../platform/storage.ts'

export const textures = [
  ...[
    'terrazzo_tiles',
    'plywood',
    'wood_table_worn',
    'painted_plaster_wall',
    'beige_wall_001',
    'white_plaster_rough_02',
    'dirty_concrete',
    'concrete_floor_worn_001',
    'floor_tiles_08',
    'asphalt_02',
    'silver_iron_podium',
    'blue_metal_plate',
  ].flatMap(name => ['diff', 'nor', 'rough'].map(channel => name + '_' + channel)),
  'kloofendal_48d_partly_cloudy', 'qwantani_sunrise', 'weathering', 'soil',
].map(name => 'textures/' + name + '.webp')

export const characters = [
  'student_girl_ponytail_uniform',
  'student_girl_bob_glasses',
  'student_girl_long_dark',
  'student_boy_short_polo',
  'student_boy_crew_dark',
  'student_boy_medium_sage',
].map(name => 'characters/' + name + '.glb')

export const shared = (file: string) => worldKey('school', file)
export const daylight = shared('daylight-probes.bin')
export const dusk = shared('dusk-probes.bin')
// Only curated works may request an override. Local publications use procedural night lighting.
export const blackout = momentKey('lights-out', 'night-probes.bin')
