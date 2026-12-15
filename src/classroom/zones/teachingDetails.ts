import { TEACHING_BLOCKS } from '../campusPlan';
import type { CampusZoneContext } from '../campusLandmarks3d';
import { addBox } from '../parts';
import { grade, locate } from '../site';

/**
 * Zone E: Lightweight exterior ground hook around T1-T5 teaching buildings
 * (west lawn greenbelt edging #015 & courtyard lawn strips; Phase 2E expands facade weathering,
 * tropical banana palms #098, corridor banners #011, and stair slogans #116 without touching campus.ts).
 */
export function buildTeachingDetailsZone(ctx: CampusZoneContext): void {
  const { group: g, pal, strip } = ctx;
  const { rock, wallDampBase: dampBase } = pal;

  // Low granite lawn edging bordering the west greenbelt between west scooter sheds and west perimeter wall (#015)
  strip(rock, locate([58.8, 256.0]), locate([58.2, 424.0]), 0.16, grade + 0.03, 0.09, 0.2);

  // Subtle exterior courtyard lawn stone curbs north/south of T1-T5 blocks (strictly clear of building doors & stairs)
  for (let i = 0; i < TEACHING_BLOCKS.length - 1; i++) {
    const northBlock = TEACHING_BLOCKS[i];
    const southBlock = TEACHING_BLOCKS[i + 1];
    const midV = (northBlock.cy + southBlock.cy) * 0.5;
    for (const seg of [
      [88.0, 128.0],
      [148.0, 178.0],
    ] as const) {
      const a = locate([seg[0], midV - 4.2]);
      const b = locate([seg[1], midV - 4.2]);
      const c = locate([seg[1], midV + 4.2]);
      const d = locate([seg[0], midV + 4.2]);
      strip(dampBase, a, b, 0.14, grade + 0.02, 0.06);
      strip(dampBase, c, d, 0.14, grade + 0.02, 0.06);
    }
    const [wx, wz] = locate([82.0, midV]);
    addBox(g, rock, wx, grade + 0.02, wz, 0.14, 0.06, 0.14);
  }
}
