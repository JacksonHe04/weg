import { MAIN_COMPLEX, PERGOLA_SEGMENTS } from '../campusPlan';
import type { CampusZoneContext } from '../campusLandmarks3d';
import { addBox, addCylinder, addObstacle } from '../parts';
import { edges, grade, libraryWing, locate, m1EastWing, rotunda, type SitePoint } from '../site';

/**
 * Zone C: M1 North Rotunda, Curved East Wing, Library North Connector Wing (#021/#042),
 * and the 3-segment broken-line pergola corridor on the north lawn (#048/#056/#094).
 */
export function buildLibraryAndPergolaZone(ctx: CampusZoneContext): void {
  const { group: g, pal, nightWindowMat, strip, patch, ribbon } = ctx;
  const {
    wallStucco: wall,
    wallWarmStone: warmStone,
    wallDampBase: dampBase,
    paving,
    sidewalk,
    rock,
    coping,
    bronze,
    pale,
    glass,
    woodDeck,
  } = pal;

  // --- 1. M1 Curved East Wing & Library North Wing Connector ---
  {
    const wingH = 11.4;
    patch(coping, m1EastWing, wingH, 3);
    for (const [i, [a, b]] of edges(m1EastWing).entries()) {
      strip(wall, a, b, 0.42, (wingH + grade) * 0.5, wingH - grade, 0.12);
      strip(dampBase, a, b, 0.54, grade + 0.54, 1.08, 0.14);
      strip(rock, a, b, 0.6, grade + 1.1, 0.09, 0.14);
      strip(coping, a, b, 0.88, wingH - 0.16, 0.36, 0.12);
      strip(bronze, a, b, 0.94, wingH + 0.04, 0.07, 0.12);
      if (i % 2 === 0) {
        addBox(g, pale, a[0], (wingH + grade) * 0.5, a[1], 0.48, wingH - grade, 0.48);
      }
      for (let f = 0; f < 3; f++) {
        const y = f * 3.55 + 1.85;
        strip(f % 2 === 0 ? nightWindowMat : glass, a, b, 0.48, y, 1.75, -0.6);
        strip(pale, a, b, 0.58, y - 0.92, 0.12, -0.4);
        strip(coping, a, b, 0.56, f * 3.55 + 3.35, 0.15, 0.1);
      }
    }

    // Library 3-story North Wing connecting M1 Rotunda and M1 Oval Hall (visible west of 涌泉池 in #042)
    const libH = 11.2;
    patch(coping, libraryWing, libH, 3);
    for (const [i, [a, b]] of edges(libraryWing).entries()) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      strip(wall, a, b, 0.4, (libH + grade) * 0.5, libH - grade, 0.12);
      strip(dampBase, a, b, 0.52, grade + 0.52, 1.04, 0.12);
      strip(rock, a, b, 0.58, grade + 1.08, 0.09, 0.12);
      strip(coping, a, b, 0.86, libH - 0.16, 0.34, 0.12);
      strip(bronze, a, b, 0.92, libH + 0.04, 0.07, 0.12);
      addBox(g, pale, a[0], (libH + grade) * 0.5, a[1], 0.46, libH - grade, 0.46);
      const bays = Math.max(2, Math.floor(len / 4.5));
      for (let f = 0; f < 3; f++) {
        const y = f * 3.55 + 1.85;
        strip(coping, a, b, 0.54, f * 3.55 + 3.35, 0.15, 0.08);
        // Leave solid blank east-north end wall return like #042 on short corner segments if needed
        if (i === 1 && len < 22) {
          for (let j = 0; j < bays; j++) {
            const t0 = (j + 0.14) / bays;
            const t1 = (j + 0.86) / bays;
            const p0: SitePoint = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
            const p1: SitePoint = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
            strip(f % 2 === 0 ? nightWindowMat : glass, p0, p1, 0.45, y, 1.8);
            strip(pale, p0, p1, 0.54, y - 0.94, 0.1, 0.08);
          }
        } else {
          strip(f === 0 ? nightWindowMat : glass, a, b, 0.46, y, 1.78, -0.8);
          strip(pale, a, b, 0.54, y - 0.92, 0.11, -0.6);
        }
      }
    }

    // North Circular Courtyard Rotunda
    const rotH = 11.2;
    const innerRotunda: SitePoint[] = Array.from({ length: 32 }, (_, i) => {
      const a = (i / 32) * Math.PI * 2;
      return locate([
        MAIN_COMPLEX.m1Rotunda.cx + Math.cos(a) * MAIN_COMPLEX.m1Rotunda.innerR,
        MAIN_COMPLEX.m1Rotunda.cy + Math.sin(a) * MAIN_COMPLEX.m1Rotunda.innerR,
      ]);
    });
    patch(coping, rotunda, rotH, 3, innerRotunda);
    for (const [i, [a, b]] of edges(rotunda).entries()) {
      strip(wall, a, b, 0.42, (rotH + grade) * 0.5, rotH - grade, 0.1);
      strip(dampBase, a, b, 0.52, grade + 0.52, 1.04, 0.1);
      strip(coping, a, b, 0.82, rotH - 0.15, 0.34, 0.1);
      strip(bronze, a, b, 0.88, rotH + 0.04, 0.07, 0.1);
      if (i % 2 === 0) {
        strip(nightWindowMat, a, b, 0.48, 5.4, 1.7, -0.2);
        strip(pale, a, b, 0.56, 4.48, 0.11, -0.1);
        addBox(g, pale, a[0], (rotH + grade) * 0.5, a[1], 0.44, rotH - grade, 0.44);
      }
      strip(coping, a, b, 0.52, 3.65, 0.14, 0.08);
      strip(coping, a, b, 0.52, 7.35, 0.14, 0.08);
    }
    for (const [i, [a, b]] of edges(innerRotunda).entries()) {
      strip(coping, a, b, 0.38, rotH - 0.15, 0.35, 0.08);
      strip(dampBase, a, b, 0.42, grade + 0.22, 0.44, 0.06);
      if (i % 2 === 0) {
        addCylinder(g, warmStone, a[0], (rotH + grade) * 0.5, a[1], 0.24, 0.28, rotH - grade, 10);
        addBox(g, dampBase, a[0], grade + 0.35, a[1], 0.64, 0.7, 0.64);
      }
    }
  }

  // --- 2. Three-Segment Pergola Corridor on Library North Lawn (#021 / #025 / #048 / #056 / #094) ---
  {
    const timberMat = woodDeck;
    for (const seg of PERGOLA_SEGMENTS) {
      const wa = locate(seg.a);
      const wb = locate(seg.b);
      const dx = wb[0] - wa[0];
      const dz = wb[1] - wa[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const yaw = Math.atan2(dx, dz);

      // Stone-paved walkway slab & granite curb edging
      patch(sidewalk, ribbon(wa, wb, seg.width), grade + 0.022, 2.2);
      for (const s of [-1, 1]) {
        const ka: SitePoint = [wa[0] + nx * s * (seg.width * 0.5 + 0.08), wa[1] + nz * s * (seg.width * 0.5 + 0.08)];
        const kb: SitePoint = [wb[0] + nx * s * (seg.width * 0.5 + 0.08), wb[1] + nz * s * (seg.width * 0.5 + 0.08)];
        strip(rock, ka, kb, 0.18, grade + 0.036, 0.08, 0.14);

        // Continuous bench planks along both sides (#048)
        const ba: SitePoint = [wa[0] + nx * s * (seg.width * 0.5 - 0.34), wa[1] + nz * s * (seg.width * 0.5 - 0.34)];
        const bb: SitePoint = [wb[0] + nx * s * (seg.width * 0.5 - 0.34), wb[1] + nz * s * (seg.width * 0.5 - 0.34)];
        strip(timberMat, ba, bb, 0.44, grade + 0.46, 0.07, -0.4);

        // Longitudinal top eaves beams & lower lattice frieze rail
        const ea: SitePoint = [wa[0] + nx * s * (seg.width * 0.5 - 0.2), wa[1] + nz * s * (seg.width * 0.5 - 0.2)];
        const eb: SitePoint = [wb[0] + nx * s * (seg.width * 0.5 - 0.2), wb[1] + nz * s * (seg.width * 0.5 - 0.2)];
        strip(timberMat, ea, eb, 0.14, grade + 2.66, 0.16, 0.16);
        strip(bronze, ea, eb, 0.08, grade + 2.28, 0.08, 0.1);
      }

      // Vertical timber posts on stone footings + bench legs + cross-rafters every ~2.8m
      const bays = Math.max(3, Math.round(len / 2.8));
      for (let i = 0; i <= bays; i++) {
        const t = i / bays;
        const px = wa[0] + dx * t;
        const pz = wa[1] + dz * t;
        for (const s of [-1, 1]) {
          const ox = px + nx * s * (seg.width * 0.5 - 0.2);
          const oz = pz + nz * s * (seg.width * 0.5 - 0.2);
          addBox(g, rock, ox, grade + 0.12, oz, 0.24, 0.24, 0.24, 0, yaw, 0);
          addBox(g, timberMat, ox, grade + 1.44, oz, 0.14, 2.46, 0.14, 0, yaw, 0);
          // Bench support leg
          addBox(g, bronze, px + nx * s * (seg.width * 0.5 - 0.34), grade + 0.23, pz + nz * s * (seg.width * 0.5 - 0.34), 0.34, 0.42, 0.08, 0, yaw, 0);
          addObstacle(ox, oz, 0.26, 0.26, 'pergola-post');
        }
        // Overhead transverse pergola beam
        addBox(g, timberMat, px, grade + 2.82, pz, seg.width + 0.5, 0.16, 0.12, 0, yaw, 0);
      }

      // Secondary intermediate rafters + longitudinal top purlins
      const subRafters = bays * 3;
      for (let r = 1; r < subRafters; r++) {
        if (r % 3 === 0) continue;
        const t = r / subRafters;
        addBox(g, timberMat, wa[0] + dx * t, grade + 2.82, wa[1] + dz * t, seg.width + 0.3, 0.11, 0.07, 0, yaw, 0);
      }
      for (const pOff of [-0.95, 0, 0.95]) {
        strip(
          timberMat,
          [wa[0] + nx * pOff, wa[1] + nz * pOff],
          [wb[0] + nx * pOff, wb[1] + nz * pOff],
          0.08,
          grade + 2.91,
          0.08,
          0.12,
        );
      }
    }

    // Small paved junction node connecting Segment 3 exit to the EW Library path
    patch(paving, ribbon(locate([207.5, 305.5]), locate([207.5, 313.0]), 3.6), grade + 0.018, 2.4);
  }
}
