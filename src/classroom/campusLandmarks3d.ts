import * as T from 'three';
import { addBall, addBox, addCylinder, addObstacle, addRod, makePaint, seededRandom } from './parts';
import {
  ADMIN_OFFICE,
  BINGGONG_BLDG,
  CAMPUS_GATES,
  CAMPUS_PERIMETER,
  CAMPUS_PLAZAS,
  CAMPUS_SHEDS,
  CANTEEN_BLDG,
  DORM_CORRIDORS,
  INTERNAL_ROADS,
  MAIN_COMPLEX,
  N1_BLDG,
  OUTER_ROADS,
  SPORTS_COMPLEX,
  STUDENT_DORMS,
  TEACHER_DORM,
  WATER_FEATURES,
  type PlanPoint,
  type PlanPoly,
  type PlanRectBuilding,
} from './campusPlan';
import { creek, edges, grade, locate, m1EastWing, rotunda, type Outline, type SitePoint } from './site';
import { plan } from './plan';
import type { ClassroomTextures } from './textures';
import type { CampusWeatheredPalette } from './weathering';

export interface CampusNightLights {
  windows: T.MeshStandardMaterial;
  lamps: T.MeshStandardMaterial;
  lampPositions: SitePoint[];
  setNightWeight: (night: number) => void;
}

const planRotationRad = (plan.t1[2] * Math.PI) / 180;
const groundShape = (p: Outline) => new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z)));

function strip(
  g: T.Group,
  mat: T.Material,
  a: SitePoint,
  b: SitePoint,
  width: number,
  y: number,
  h: number,
  extend = 0,
) {
  const [x, z] = a;
  const dx = b[0] - x;
  const dz = b[1] - z;
  return addBox(g, mat, x + dx * 0.5, y, z + dz * 0.5, width, h, Math.hypot(dx, dz) + extend, 0, Math.atan2(dx, dz));
}

function patch(g: T.Group, mat: T.Material, outline: Outline, y: number, scale: number, hole?: Outline) {
  const shape = groundShape(outline);
  if (hole) shape.holes.push(groundShape(hole));
  const geo = new T.ShapeGeometry(shape);
  const { uv } = geo.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / scale, uv.getY(i) / scale);
  const m = new T.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  m.castShadow = false;
  g.add(m);
  return m;
}

function ribbon(a: SitePoint, b: SitePoint, width: number): SitePoint[] {
  const len = Math.hypot(b[1] - a[1], b[0] - a[0]) || 1;
  const k = (width * 0.5) / len;
  const shift = ([x, z]: SitePoint, s: number): SitePoint => [x + (b[1] - a[1]) * k * s, z - (b[0] - a[0]) * k * s];
  return [shift(a, -1), shift(b, -1), shift(b, 1), shift(a, 1)];
}

/**
 * Helper to place a local group at plan coordinate [e, v] with plan angle (degrees, clockwise in SVG).
 * In local group space:
 *   +X_local = plan South (+v)
 *   +Z_local = plan West (-e)
 *   -Z_local = plan East (+e)
 *   +Y_local = Up
 */
function placeAtPlan(g: T.Group, e: number, v: number, deg = 0, y = grade): T.Group {
  const [x, z] = locate([e, v]);
  const group = new T.Group();
  group.position.set(x, y, z);
  group.rotation.y = ((plan.t1[2] - deg) * Math.PI) / 180;
  g.add(group);
  return group;
}

function makeGatePlaqueTexture(title: string): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const rng = seededRandom(8842);
  ctx.fillStyle = '#7e2c22';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // Subtle weathered stone/enamel grain
  for (let i = 0; i < 4800; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(240,218,175,0.06)' : 'rgba(28,14,10,0.08)';
    ctx.fillRect(rng() * canvas.width, rng() * canvas.height, 2 + rng() * 3, 2 + rng() * 2);
  }
  ctx.strokeStyle = '#d7b56e';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.fillStyle = '#f5e8c8';
  ctx.font = 'bold 74px "Songti SC", "STSong", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, canvas.width * 0.5, canvas.height * 0.53);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function buildRoundedRectOutline(cx: number, cy: number, w: number, h: number, radius: number, deg: number): SitePoint[] {
  const r = Math.min(radius, w * 0.5, h * 0.5);
  const hw = w * 0.5 - r;
  const hh = h * 0.5 - r;
  const rad = (deg * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const pts: SitePoint[] = [];
  const corners: readonly [number, number, number][] = [
    [hw, -hh, -Math.PI * 0.5],
    [hw, hh, 0],
    [-hw, hh, Math.PI * 0.5],
    [-hw, -hh, Math.PI],
  ];
  const segs = 12;
  for (const [ccx, ccy, startAng] of corners) {
    for (let i = 0; i <= segs; i++) {
      const a = startAng + (i / segs) * (Math.PI * 0.5);
      const lx = ccx + Math.cos(a) * r;
      const ly = ccy + Math.sin(a) * r;
      pts.push(locate([cx + lx * ca - ly * sa, cy + lx * sa + ly * ca]));
    }
  }
  return pts;
}

export function buildFullCampusLandmarks(
  g: T.Group,
  tex: ClassroomTextures,
  pal: CampusWeatheredPalette,
): CampusNightLights {
  const {
    wallStucco: wall,
    wallWarmStone: warmStone,
    wallDorm: dormFacade,
    wallCanteen: canteenWall,
    wallCanteenBand: canteenStripe,
    wallGateRed: gateRed,
    wallDampBase: dampBase,
    officeFloorTile,
    dormRoof,
    trackRed,
    turfLight,
    turfDark,
    lineWhite,
    lineYellow,
    canopyWhite,
    courtTeal,
    courtApron,
    tableBlue,
    solarBlue,
    flagRed,
    asphalt,
    paving,
    sidewalk,
    rock,
    coping,
    slate,
    bronze,
    mullion,
    fenceIron,
    pale,
    glass,
  } = pal;

  const creekWater = makePaint(0x285552, 0.16, 0.25);

  // Night-reactive emissive materials (keep custom finish tag so batchStaticGroup preserves their references!)
  const nightWindowMat = new T.MeshStandardMaterial({
    color: 0x354d5f,
    roughness: 0.22,
    metalness: 0.35,
    emissive: new T.Color(0xffc873),
    emissiveIntensity: 0.001,
  });
  nightWindowMat.userData.finish = 'campusWindow';

  const nightLampMat = new T.MeshStandardMaterial({
    color: 0xffe4b2,
    roughness: 0.3,
    metalness: 0.05,
    emissive: new T.Color(0xffb84d),
    emissiveIntensity: 0.001,
  });
  nightLampMat.userData.finish = 'campusLamp';

  const rng = seededRandom(20261213);

  // --- 1. Outer 4 Roads (with sidewalks, kerbs & weathered lane markings) + Internal Roads + Plazas ---
  const buildRoadWithDetails = (
    pts: PlanPoly,
    width: number,
    y: number,
    opts: { median?: boolean; sidewalks?: boolean; kerbs?: boolean; laneDash?: boolean },
  ) => {
    const worldPts = pts.map(locate);
    for (const [a, b] of edges(worldPts, false)) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const nx = -dz / len;
      const nz = dx / len;
      const roadPoly = ribbon(a, b, width);
      patch(g, asphalt, roadPoly, y, 4);

      if (opts.kerbs) {
        for (const s of [-1, 1]) {
          const ka: SitePoint = [a[0] + nx * s * (width * 0.5 + 0.12), a[1] + nz * s * (width * 0.5 + 0.12)];
          const kb: SitePoint = [b[0] + nx * s * (width * 0.5 + 0.12), b[1] + nz * s * (width * 0.5 + 0.12)];
          strip(g, rock, ka, kb, 0.24, y + 0.045, 0.13, 0.2);
          if (opts.sidewalks) {
            const swW = width >= 20 ? 3.2 : 1.8;
            const off = width * 0.5 + 0.24 + swW * 0.5;
            const sa: SitePoint = [a[0] + nx * s * off, a[1] + nz * s * off];
            const sb: SitePoint = [b[0] + nx * s * off, b[1] + nz * s * off];
            patch(g, sidewalk, ribbon(sa, sb, swW), y + 0.052, 2.4);
            // Outer sidewalk back-curb
            const oa: SitePoint = [a[0] + nx * s * (off + swW * 0.5), a[1] + nz * s * (off + swW * 0.5)];
            const ob: SitePoint = [b[0] + nx * s * (off + swW * 0.5), b[1] + nz * s * (off + swW * 0.5)];
            strip(g, coping, oa, ob, 0.16, y + 0.04, 0.1, 0.15);
          }
        }
      }

      // Weathered road edge stripes + double-yellow median or dashed white lane lines
      const markY = y + 0.011;
      if (opts.median) {
        for (const s of [-0.24, 0.24]) {
          strip(
            g,
            lineYellow,
            [a[0] + nx * s, a[1] + nz * s],
            [b[0] + nx * s, b[1] + nz * s],
            0.16,
            markY,
            0.008,
          );
        }
        // Dashed lane dividers in each direction + solid white shoulder lines
        for (const s of [-1, 1]) {
          const edgeOff = width * 0.44 * s;
          strip(
            g,
            lineWhite,
            [a[0] + nx * edgeOff, a[1] + nz * edgeOff],
            [b[0] + nx * edgeOff, b[1] + nz * edgeOff],
            0.15,
            markY,
            0.008,
          );
          const laneOff = width * 0.22 * s;
          const dashes = Math.floor(len / 9.0);
          for (let d = 0; d < dashes; d++) {
            const t0 = (d * 9.0 + 1.5) / len;
            const t1 = Math.min(1, (d * 9.0 + 5.2) / len);
            if (t1 <= t0) continue;
            strip(
              g,
              lineWhite,
              [a[0] + dx * t0 + nx * laneOff, a[1] + dz * t0 + nz * laneOff],
              [a[0] + dx * t1 + nx * laneOff, a[1] + dz * t1 + nz * laneOff],
              0.15,
              markY,
              0.008,
            );
          }
        }
      } else if (opts.laneDash) {
        const dashes = Math.floor(len / 8.0);
        for (let d = 0; d < dashes; d++) {
          const t0 = (d * 8.0 + 1.2) / len;
          const t1 = Math.min(1, (d * 8.0 + 4.4) / len);
          if (t1 <= t0) continue;
          strip(
            g,
            lineYellow,
            [a[0] + dx * t0, a[1] + dz * t0],
            [a[0] + dx * t1, a[1] + dz * t1],
            0.14,
            markY,
            0.008,
          );
        }
      }
    }
  };

  for (const road of OUTER_ROADS) {
    buildRoadWithDetails(road.pts, road.width, grade - 0.008, {
      median: Boolean(road.median),
      sidewalks: true,
      kerbs: true,
      laneDash: !road.median,
    });
  }
  for (const road of INTERNAL_ROADS) {
    if (road.id === 'inroad-central-ns') continue;
    buildRoadWithDetails(road.pts, road.width, grade + 0.004, {
      kerbs: true,
      sidewalks: road.id === 'inroad-south-entry' || road.id === 'inroad-north-ns',
      laneDash: road.id === 'inroad-south-entry' || road.id === 'inroad-north-ns',
    });
  }
  for (const pz of CAMPUS_PLAZAS) {
    if (pz.id === 'plaza-south-axis') continue;
    const worldPoly = pz.pts.map(locate);
    patch(g, paving, worldPoly, grade + 0.012, 3.6);
    for (const [a, b] of edges(worldPoly)) {
      strip(g, rock, a, b, 0.2, grade + 0.028, 0.09, 0.14);
    }
    // Weathered parking bay stripes on the two south-gate parking lots
    if (pz.id === 'plaza-gate-west-lot' || pz.id === 'plaza-gate-east-lot') {
      const eMin = Math.min(...pz.pts.map((p) => p[0]));
      const eMax = Math.max(...pz.pts.map((p) => p[0]));
      const vMin = Math.min(...pz.pts.map((p) => p[1]));
      const vMax = Math.max(...pz.pts.map((p) => p[1]));
      for (const rowV of [vMin + 5.5, vMax - 5.5]) {
        strip(g, lineWhite, locate([eMin + 4, rowV]), locate([eMax - 4, rowV]), 0.12, grade + 0.02, 0.008);
        for (let e = eMin + 5; e <= eMax - 5; e += 3.2) {
          strip(g, lineWhite, locate([e, rowV - 2.6]), locate([e, rowV + 2.6]), 0.1, grade + 0.02, 0.008);
        }
      }
    }
  }

  // --- 2. Campus Perimeter Wall with Weathered Concrete Plinth, Granite Coping & Iron Picket Fence ---
  const perimWorld = CAMPUS_PERIMETER.map(locate);
  const gateCenters = CAMPUS_GATES.map((gt) => ({ pos: locate(gt.pos), clear: Math.max(gt.w, gt.h) * 0.56 }));
  for (const [a, b] of edges(perimWorld)) {
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const nearGate = gateCenters.some((gc) => Math.hypot(mx - gc.pos[0], mz - gc.pos[1]) < gc.clear + 6);
    if (nearGate) continue;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    // Damp weathered concrete base wall + granite sill cap
    strip(g, dampBase, a, b, 0.42, grade + 0.42, 0.84, 0.2);
    strip(g, coping, a, b, 0.5, grade + 0.88, 0.11, 0.22);
    // Open iron railing (top & bottom horizontal rails + vertical iron pickets) instead of a flat solid slate slab
    strip(g, fenceIron, a, b, 0.07, grade + 1.04, 0.06, 0.04);
    strip(g, fenceIron, a, b, 0.07, grade + 2.12, 0.07, 0.04);
    const pickets = Math.max(4, Math.floor(len / 0.85));
    for (let k = 1; k < pickets; k++) {
      const t = k / pickets;
      addBox(g, fenceIron, a[0] + dx * t, grade + 1.58, a[1] + dz * t, 0.036, 1.14, 0.036);
    }
    // Weathered masonry piers with stone plinths and stepped caps every ~8m
    const posts = Math.max(2, Math.floor(len / 8));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const px = a[0] + dx * t;
      const pz = a[1] + dz * t;
      addBox(g, dampBase, px, grade + 0.42, pz, 0.58, 0.84, 0.58);
      addBox(g, warmStone, px, grade + 1.5, pz, 0.48, 1.48, 0.48);
      addBox(g, coping, px, grade + 2.3, pz, 0.62, 0.14, 0.62);
      addBox(g, slate, px, grade + 2.41, pz, 0.44, 0.09, 0.44);
    }
  }

  // --- 3. Pond Northern Creek + Weathered Stone Arch Bridge ---
  patch(g, creekWater, creek, grade - 0.19, 4);
  for (const [a, b] of edges(creek)) {
    strip(g, slate, a, b, 0.3, grade - 0.28, 0.48, 0.07);
    strip(g, coping, a, b, 0.38, grade - 0.02, 0.16, 0.08);
  }
  {
    const br = WATER_FEATURES.archBridgeSpec;
    const bg = placeAtPlan(g, br.cx, br.cy, br.deg, grade);
    const segs = 11;
    const segLen = br.length / segs;
    for (let i = 0; i < segs; i++) {
      const u = (i + 0.5) / segs;
      const zLocal = (u - 0.5) * br.length;
      const archY = 0.1 + 0.85 * Math.sin(u * Math.PI);
      const slope = ((0.85 * Math.PI) / br.length) * Math.cos(u * Math.PI);
      const tiltX = Math.atan(slope);
      // Chiseled stone deck & arch voussoir side fascia
      addBox(bg, rock, 0, archY - 0.16, zLocal, br.width, 0.32, segLen + 0.08, -tiltX, 0, 0);
      addBox(bg, dampBase, 0, archY - 0.34, zLocal, br.width + 0.14, 0.14, segLen + 0.04, -tiltX, 0, 0);
      for (const side of [-1, 1]) {
        const sx = side * (br.width * 0.5 - 0.15);
        // Low stone curb + carved stone balustrade rail + capped stone posts
        addBox(bg, rock, sx, archY + 0.1, zLocal, 0.28, 0.2, segLen + 0.04, -tiltX, 0, 0);
        addBox(bg, coping, sx, archY + 0.84, zLocal, 0.22, 0.14, segLen + 0.05, -tiltX, 0, 0);
        addBox(bg, pale, sx, archY + 0.48, zLocal, 0.14, 0.56, segLen * 0.72, -tiltX, 0, 0);
        if (i % 2 === 0) {
          addBox(bg, rock, sx, archY + 0.52, zLocal, 0.3, 1.06, 0.3);
          addBox(bg, coping, sx, archY + 1.09, zLocal, 0.36, 0.1, 0.36);
        }
      }
    }
    // Damp waterline stone bridge abutments & stepped approaches
    for (const end of [-1, 1]) {
      addBox(bg, dampBase, 0, -0.08, end * (br.length * 0.49), br.width + 0.55, 0.72, 1.45);
      addBox(bg, coping, 0, 0.12, end * (br.length * 0.54), br.width + 0.2, 0.12, 0.7);
    }
  }

  // --- 4. M1 Completion: North Rotunda Courtyard & Curved East Wing ---
  {
    const wingH = 11.4;
    patch(g, coping, m1EastWing, wingH, 3);
    for (const [i, [a, b]] of edges(m1EastWing).entries()) {
      strip(g, wall, a, b, 0.42, (wingH + grade) * 0.5, wingH - grade, 0.12);
      strip(g, dampBase, a, b, 0.54, grade + 0.54, 1.08, 0.14);
      strip(g, rock, a, b, 0.6, grade + 1.1, 0.09, 0.14);
      strip(g, coping, a, b, 0.88, wingH - 0.16, 0.36, 0.12);
      strip(g, bronze, a, b, 0.94, wingH + 0.04, 0.07, 0.12);
      if (i % 2 === 0) {
        addBox(g, pale, a[0], (wingH + grade) * 0.5, a[1], 0.48, wingH - grade, 0.48);
      }
      for (let f = 0; f < 3; f++) {
        const y = f * 3.55 + 1.85;
        strip(g, f % 2 === 0 ? nightWindowMat : glass, a, b, 0.48, y, 1.75, -0.6);
        strip(g, pale, a, b, 0.58, y - 0.92, 0.12, -0.4);
        strip(g, coping, a, b, 0.56, f * 3.55 + 3.35, 0.15, 0.1);
      }
    }
    // North Circular Courtyard Rotunda (ring colonnade with open lawn center)
    const rotH = 11.2;
    const innerRotunda: SitePoint[] = Array.from({ length: 32 }, (_, i) => {
      const a = (i / 32) * Math.PI * 2;
      return locate([
        MAIN_COMPLEX.m1Rotunda.cx + Math.cos(a) * MAIN_COMPLEX.m1Rotunda.innerR,
        MAIN_COMPLEX.m1Rotunda.cy + Math.sin(a) * MAIN_COMPLEX.m1Rotunda.innerR,
      ]);
    });
    patch(g, coping, rotunda, rotH, 3, innerRotunda);
    for (const [i, [a, b]] of edges(rotunda).entries()) {
      strip(g, wall, a, b, 0.42, (rotH + grade) * 0.5, rotH - grade, 0.1);
      strip(g, dampBase, a, b, 0.52, grade + 0.52, 1.04, 0.1);
      strip(g, coping, a, b, 0.82, rotH - 0.15, 0.34, 0.1);
      strip(g, bronze, a, b, 0.88, rotH + 0.04, 0.07, 0.1);
      if (i % 2 === 0) {
        strip(g, nightWindowMat, a, b, 0.48, 5.4, 1.7, -0.2);
        strip(g, pale, a, b, 0.56, 4.48, 0.11, -0.1);
        addBox(g, pale, a[0], (rotH + grade) * 0.5, a[1], 0.44, rotH - grade, 0.44);
      }
      strip(g, coping, a, b, 0.52, 3.65, 0.14, 0.08);
      strip(g, coping, a, b, 0.52, 7.35, 0.14, 0.08);
    }
    for (const [i, [a, b]] of edges(innerRotunda).entries()) {
      strip(g, coping, a, b, 0.38, rotH - 0.15, 0.35, 0.08);
      strip(g, dampBase, a, b, 0.42, grade + 0.22, 0.44, 0.06);
      if (i % 2 === 0) {
        addCylinder(g, warmStone, a[0], (rotH + grade) * 0.5, a[1], 0.24, 0.28, rotH - grade, 10);
        addBox(g, dampBase, a[0], grade + 0.35, a[1], 0.64, 0.7, 0.64);
      }
    }
  }

  // --- 5. Athletics Field (400m EPDM Track + Dual-Tone Turf + 10-Bay West Grandstand + Flagpole) ---
  {
    const tr = SPORTS_COMPLEX.track;
    const outerTrack = buildRoundedRectOutline(tr.cx, tr.cy, tr.outerW, tr.outerH, tr.outerW * 0.5, tr.deg);
    const innerTrack = buildRoundedRectOutline(tr.cx, tr.cy, tr.pitchW + 4.4, tr.pitchH + 22, (tr.pitchW + 4.4) * 0.5, tr.deg);
    patch(g, trackRed, outerTrack, grade + 0.015, 6);
    patch(g, turfLight, innerTrack, grade + 0.025, 6);

    // Concrete drainage gutter curbs edging outer & inner track rims
    for (const [a, b] of edges(outerTrack)) {
      strip(g, coping, a, b, 0.32, grade + 0.025, 0.06, 0.08);
    }
    for (const [a, b] of edges(innerTrack)) {
      strip(g, rock, a, b, 0.24, grade + 0.032, 0.055, 0.06);
    }

    // Local football pitch markings, mowed stripes & goals
    const fg = placeAtPlan(g, tr.cx, tr.cy, tr.deg, grade + 0.032);
    const stripes = 12;
    const stripeLen = tr.pitchH / stripes;
    for (let i = 0; i < stripes; i++) {
      if (i % 2 === 0) continue;
      const sx = -tr.pitchH * 0.5 + (i + 0.5) * stripeLen;
      addBox(fg, turfDark, sx, 0.001, 0, stripeLen, 0.008, tr.pitchW);
    }
    const lw = 0.24;
    addBox(fg, lineWhite, -tr.pitchH * 0.5, 0.008, 0, lw, 0.01, tr.pitchW);
    addBox(fg, lineWhite, tr.pitchH * 0.5, 0.008, 0, lw, 0.01, tr.pitchW);
    addBox(fg, lineWhite, 0, 0.008, -tr.pitchW * 0.5, tr.pitchH, 0.01, lw);
    addBox(fg, lineWhite, 0, 0.008, tr.pitchW * 0.5, tr.pitchH, 0.01, lw);
    addBox(fg, lineWhite, 0, 0.008, 0, lw, 0.01, tr.pitchW);
    const ringSegs = 24;
    for (let i = 0; i < ringSegs; i++) {
      const a0 = (i / ringSegs) * Math.PI * 2;
      const a1 = ((i + 1) / ringSegs) * Math.PI * 2;
      const r = 9.15;
      addRod(fg, lineWhite, Math.cos(a0) * r, 0.01, Math.sin(a0) * r, Math.cos(a1) * r, 0.01, Math.sin(a1) * r, 0.11, 5);
    }
    for (const end of [-1, 1]) {
      const gx = end * (tr.pitchH * 0.5);
      const px = end * (tr.pitchH * 0.5 - 16.5);
      addBox(fg, lineWhite, px, 0.008, 0, lw, 0.01, 40.3);
      for (const s of [-1, 1]) {
        addBox(fg, lineWhite, end * (tr.pitchH * 0.5 - 8.25), 0.008, s * 20.15, 16.5, 0.01, lw);
      }
      // 6-yard goal area box
      addBox(fg, lineWhite, end * (tr.pitchH * 0.5 - 5.5), 0.008, 0, lw, 0.01, 18.3);
      for (const s of [-1, 1]) {
        addBox(fg, lineWhite, end * (tr.pitchH * 0.5 - 2.75), 0.008, s * 9.15, 5.5, 0.01, lw);
      }
      const gw = 7.32;
      const gh = 2.44;
      for (const s of [-1, 1]) {
        addCylinder(fg, lineWhite, gx, gh * 0.5, s * (gw * 0.5), 0.07, 0.07, gh, 8);
        addRod(fg, lineWhite, gx, gh, s * (gw * 0.5), gx + end * 1.8, 0.1, s * (gw * 0.5), 0.05, 6);
        addRod(fg, lineWhite, gx, 0.08, s * (gw * 0.5), gx + end * 1.8, 0.08, s * (gw * 0.5), 0.04, 6);
      }
      addCylinder(fg, lineWhite, gx, gh, 0, 0.07, 0.07, gw + 0.14, 8, Math.PI * 0.5, 0, 0);
      addCylinder(fg, lineWhite, gx + end * 1.8, 0.08, 0, 0.04, 0.04, gw, 6, Math.PI * 0.5, 0, 0);
    }

    // Track lane white lines (4 concentric ovals)
    for (let l = 1; l <= 4; l++) {
      const laneW = tr.outerW - l * 2.5;
      const laneH = tr.outerH - l * 2.5;
      const pts = buildRoundedRectOutline(tr.cx, tr.cy, laneW, laneH, laneW * 0.5, tr.deg);
      for (const [a, b] of edges(pts)) {
        strip(g, lineWhite, a, b, 0.14, grade + 0.022, 0.008);
      }
    }

    // West Grandstand with 10-bay weathered tensioned-membrane canopy & stepped weathered concrete tiers
    const st = SPORTS_COMPLEX.grandstand;
    const sg = placeAtPlan(g, st.cx, st.cy, st.deg, grade);
    addBox(sg, warmStone, 0, 1.5, 1.5, st.h, 3.0, st.w - 2);
    addBox(sg, dampBase, 0, 0.52, 1.5, st.h + 0.28, 1.04, st.w - 1.72);
    for (let t = 0; t < 7; t++) {
      const tierY = 0.65 + t * 0.65;
      const tierZ = -st.w * 0.5 + 1.2 + t * 1.35;
      addBox(sg, t % 2 === 0 ? coping : pale, 0, tierY, tierZ, st.h - 2, 0.55, 1.3);
      // Darker weathered concrete nosing edge along each concrete seating tier
      addBox(sg, slate, 0, tierY + 0.28, tierZ - 0.62, st.h - 2, 0.045, 0.09);
    }
    // Front low parapet wall & steel railing along grandstand front
    addBox(sg, dampBase, 0, 0.46, -st.w * 0.5 + 0.35, st.h, 0.92, 0.28);
    addBox(sg, mullion, 0, 1.08, -st.w * 0.5 + 0.35, st.h, 0.05, 0.06);
    // Back wall of grandstand + parapet coping + pilasters
    addBox(sg, wall, 0, 3.6, st.w * 0.5 - 0.6, st.h, 7.2, 0.6);
    addBox(sg, dampBase, 0, 0.55, st.w * 0.5 - 0.6, st.h + 0.16, 1.1, 0.72);
    addBox(sg, coping, 0, 7.35, st.w * 0.5 - 0.6, st.h + 0.3, 0.32, 0.85);
    const bayLen = st.h / st.bays;
    for (let b = 0; b < st.bays; b++) {
      const bx = -st.h * 0.5 + (b + 0.5) * bayLen;
      // Concrete mast pedestal + oxidized steel mast + cantilevered boom + tieback
      addBox(sg, dampBase, bx, 0.45, st.w * 0.34, 0.72, 0.9, 0.72);
      addCylinder(sg, fenceIron, bx, 5.2, st.w * 0.34, 0.16, 0.22, 10.4, 8);
      addRod(sg, fenceIron, bx, 9.8, st.w * 0.34, bx, 7.2, -st.w * 0.52, 0.12, 6);
      addRod(sg, mullion, bx, 9.6, st.w * 0.34, bx, 6.2, st.w * 0.48, 0.06, 6);
      // Weathered matte PTFE membrane sail halves + dark ridge seam rib
      addBox(sg, canopyWhite, bx - bayLen * 0.24, 8.2, -0.6, bayLen * 0.5, 0.12, st.w * 0.96, 0.14, 0, 0.16);
      addBox(sg, canopyWhite, bx + bayLen * 0.24, 8.2, -0.6, bayLen * 0.5, 0.12, st.w * 0.96, 0.14, 0, -0.16);
      addBox(sg, mullion, bx, 8.64, -0.6, 0.14, 0.14, st.w * 0.98, 0.14, 0, 0);
    }

    // East Flagpole & Ceremonial Dais (stepped weathered stone plinth)
    const [fx, fz] = locate(SPORTS_COMPLEX.flagpole);
    addBox(g, dampBase, fx, grade + 0.2, fz, 6.2, 0.4, 6.2);
    addBox(g, coping, fx, grade + 0.52, fz, 5.4, 0.38, 5.4);
    addBox(g, rock, fx, grade + 0.82, fz, 3.2, 0.26, 3.2);
    addCylinder(g, slate, fx, grade + 1.05, fz, 0.26, 0.34, 0.28, 10);
    addCylinder(g, mullion, fx, grade + 8.4, fz, 0.06, 0.13, 15.2, 10);
    addBox(g, flagRed, fx, grade + 14.9, fz + 1.1, 0.05, 1.4, 2.2);
    addObstacle(fx, fz, 5.8, 5.8, 'flagpole-dais');
  }

  // --- 6. North Basketball Courts (2x2) & South Table Tennis Area (2x4) ---
  {
    const bb = SPORTS_COMPLEX.basketball;
    const bg = placeAtPlan(g, bb.cx, bb.cy, bb.deg, grade + 0.02);
    addBox(bg, courtApron, 0, 0, 0, bb.h, 0.02, bb.w);
    // Concrete perimeter curb around basketball court complex
    for (const s of [-1, 1]) {
      addBox(bg, rock, s * (bb.h * 0.5 + 0.14), 0.04, 0, 0.26, 0.1, bb.w + 0.5);
      addBox(bg, rock, 0, 0.04, s * (bb.w * 0.5 + 0.14), bb.h + 0.5, 0.1, 0.26);
    }
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        const cx = -bb.h * 0.25 + row * (bb.h * 0.5);
        const cz = -bb.w * 0.25 + col * (bb.w * 0.5);
        const ch = 35;
        const cw = 17;
        addBox(bg, courtTeal, cx, 0.014, cz, ch, 0.014, cw);
        // Faded weathered court outline, center line & free-throw key boxes
        addBox(bg, lineWhite, cx - ch * 0.5, 0.024, cz, 0.14, 0.01, cw);
        addBox(bg, lineWhite, cx + ch * 0.5, 0.024, cz, 0.14, 0.01, cw);
        addBox(bg, lineWhite, cx, 0.024, cz - cw * 0.5, ch, 0.01, 0.14);
        addBox(bg, lineWhite, cx, 0.024, cz + cw * 0.5, ch, 0.01, 0.14);
        addBox(bg, lineWhite, cx, 0.024, cz, 0.14, 0.01, cw);
        for (const end of [-1, 1]) {
          // Key / painted lane box lines
          const kx = cx + end * (ch * 0.5 - 2.9);
          addBox(bg, lineWhite, cx + end * (ch * 0.5 - 5.8), 0.024, cz, 0.12, 0.01, 4.9);
          for (const ks of [-1, 1]) {
            addBox(bg, lineWhite, kx, 0.024, cz + ks * 2.45, 5.8, 0.01, 0.12);
          }
          // Weathered steel basketball stanchions + framed backboards
          const hx = cx + end * (ch * 0.5 + 0.8);
          addBox(bg, dampBase, hx, 0.16, cz, 0.42, 0.32, 0.42);
          addCylinder(bg, fenceIron, hx, 1.65, cz, 0.1, 0.12, 3.3, 8);
          addRod(bg, fenceIron, hx, 3.2, cz, hx - end * 1.4, 3.35, cz, 0.08, 6);
          addBox(bg, mullion, hx - end * 1.46, 3.35, cz, 0.05, 1.24, 1.88);
          addBox(bg, lineWhite, hx - end * 1.5, 3.35, cz, 0.06, 1.12, 1.76);
          addBox(bg, gateRed, hx - end * 1.85, 3.05, cz, 0.45, 0.06, 0.45);
        }
      }
    }
    // Weathered fence posts & top rail around basketball courts
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addBox(bg, dampBase, sx * (bb.h * 0.49), 0.15, sz * (bb.w * 0.49), 0.28, 0.3, 0.28);
        addCylinder(bg, fenceIron, sx * (bb.h * 0.49), 2.1, sz * (bb.w * 0.49), 0.07, 0.07, 4.2, 6);
      }
      addBox(bg, fenceIron, sx * (bb.h * 0.49), 4.15, 0, 0.06, 0.06, bb.w * 0.98);
    }

    const tt = SPORTS_COMPLEX.tableTennis;
    const tg = placeAtPlan(g, tt.cx, tt.cy, tt.deg, grade + 0.02);
    addBox(tg, courtApron, 0, 0, 0, tt.h, 0.02, tt.w);
    addBox(tg, courtTeal, 0, 0.012, 0, tt.h - 4.5, 0.012, tt.w - 4.5);
    for (const s of [-1, 1]) {
      addBox(tg, rock, s * (tt.h * 0.5 + 0.12), 0.04, 0, 0.24, 0.1, tt.w + 0.44);
      addBox(tg, rock, 0, 0.04, s * (tt.w * 0.5 + 0.12), tt.h + 0.44, 0.1, 0.24);
    }
    const cellX = (tt.h - 8) / 4;
    const cellZ = (tt.w - 8) / 2;
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 2; col++) {
        const tx = -(tt.h - 8) * 0.5 + cellX * (r + 0.5);
        const tz = -(tt.w - 8) * 0.5 + cellZ * (col + 0.5);
        addBox(tg, tableBlue, tx, 0.76, tz, 1.55, 0.06, 2.74);
        addBox(tg, lineWhite, tx, 0.793, tz, 1.56, 0.008, 0.03);
        addBox(tg, lineWhite, tx, 0.85, tz, 1.62, 0.14, 0.04);
        addBox(tg, rock, tx, 0.37, tz - 0.85, 1.1, 0.74, 0.12);
        addBox(tg, rock, tx, 0.37, tz + 0.85, 1.1, 0.74, 0.12);
      }
    }
  }

  // --- 7. Campus Gates (南大门, 北门, 东门) with Weathered Stone Plinths, Bollard Spheres & Crosswalks ---
  {
    const southPlaqueTex = makeGatePlaqueTexture('安徽省青阳中学');
    const southPlaqueMat = new T.MeshStandardMaterial({
      map: southPlaqueTex,
      bumpMap: southPlaqueTex,
      bumpScale: 0.02,
      roughnessMap: tex.beigeWall.roughnessMap,
      roughness: 0.76,
      metalness: 0.06,
    });
    for (const gate of CAMPUS_GATES) {
      const gg = placeAtPlan(g, gate.pos[0], gate.pos[1], gate.deg, grade);
      const isSouth = gate.id === 'gate-south';
      const isEast = gate.id === 'gate-east';
      const span = isEast ? gate.h : gate.w;
      const depth = isEast ? gate.w : gate.h;
      const gateH = isSouth ? 7.6 : 5.8;
      const rotGroup = new T.Group();
      if (isEast) rotGroup.rotation.y = Math.PI * 0.5;
      gg.add(rotGroup);

      // Weathered stone piers with damp granite plinths, recessed stone collars & stepped caps
      const pierOffset = span * 0.39;
      for (const s of [-1, 1]) {
        const pz = s * pierOffset;
        addBox(rotGroup, dampBase, 0, 0.55, pz, depth * 0.72, 1.1, span * 0.19);
        addBox(rotGroup, rock, 0, 1.15, pz, depth * 0.76, 0.12, span * 0.2);
        addBox(rotGroup, warmStone, 0, gateH * 0.46, pz, depth * 0.62, gateH * 0.92, span * 0.16);
        // Horizontal stone banding along piers
        addBox(rotGroup, coping, 0, gateH * 0.48, pz, depth * 0.66, 0.14, span * 0.175);
        addBox(rotGroup, gateRed, 0, gateH * 0.94, pz, depth * 0.68, 0.42, span * 0.18);
        if (isSouth) {
          // Guard booth flanking pier with damp plinth, sill & coping
          const gz = s * (pierOffset + 2.4);
          addBox(rotGroup, wall, 0, 1.6, gz, 3.6, 3.2, 3.2);
          addBox(rotGroup, dampBase, 0, 0.42, gz, 3.74, 0.84, 3.34);
          addBox(rotGroup, coping, 0, 3.28, gz, 3.9, 0.24, 3.5);
          addBox(rotGroup, nightWindowMat, 1.82, 1.75, gz, 0.1, 1.4, 2.2);
          addBox(rotGroup, pale, 1.88, 1.0, gz, 0.2, 0.1, 2.36);
        }
      }
      // Overhead ceremonial cantilevered gate beam & stepped weathered cornice roof
      addBox(rotGroup, gateRed, 0, gateH, 0, depth * 0.95, 1.35, span + 2.2);
      addBox(rotGroup, slate, 0, gateH - 0.72, 0, depth * 0.86, 0.12, span + 1.8);
      addBox(rotGroup, coping, 0, gateH + 0.85, 0, depth * 1.05, 0.36, span + 2.8);
      addBox(rotGroup, rock, 0, gateH + 1.08, 0, depth * 1.12, 0.12, span + 3.1);

      // Weathered crosswalk zebra stripes across gate threshold
      const stripeCount = isSouth ? 7 : 5;
      for (let k = 0; k < stripeCount; k++) {
        const sz = ((k + 0.5) / stripeCount - 0.5) * (span * 0.56);
        addBox(rotGroup, lineWhite, depth * 0.95, 0.016, sz, 2.4, 0.009, 0.45);
      }

      if (isSouth) {
        // Prominent plaque facing south (+X) and north (-X)
        addBox(rotGroup, southPlaqueMat, depth * 0.49, gateH + 0.05, 0, 0.12, 1.32, 11.4);
        addBox(rotGroup, southPlaqueMat, -depth * 0.49, gateH + 0.05, 0, 0.12, 1.32, 11.4);
        // Iconic granite traffic-calming stone spheres (挡车石球) + weathered yellow stop line
        addBox(rotGroup, lineYellow, depth * 0.55, 0.018, 0, 0.22, 0.01, span * 0.62);
        for (const sz of [-7.6, -5.8, 5.8, 7.6]) {
          addCylinder(rotGroup, dampBase, depth * 0.68, 0.09, sz, 0.24, 0.28, 0.18, 10);
          addBall(rotGroup, rock, depth * 0.68, 0.44, sz, 0.28, 0.28, 0.28);
        }
      }
    }
  }

  // --- 8. Canteen (食堂) & N1 (Solar Roof) ---
  {
    const c = CANTEEN_BLDG;
    const cg = placeAtPlan(g, c.cx, c.cy, c.deg, grade);
    const ch = 12.6;
    addBox(cg, canteenWall, 0, ch * 0.5, 0, c.h, ch, c.w);
    addBox(cg, dampBase, 0, 0.58, 0, c.h + 0.42, 1.16, c.w + 0.42);
    addBox(cg, rock, 0, 1.2, 0, c.h + 0.52, 0.1, c.w + 0.52);
    addBox(cg, coping, 0, ch + 0.25, 0, c.h + 0.8, 0.5, c.w + 0.8);
    addBox(cg, slate, 0, ch + 0.55, 0, c.h + 0.92, 0.1, c.w + 0.92);
    addBox(cg, canteenStripe, 0, ch - 0.8, 0, c.h + 0.4, 0.95, c.w + 0.4);
    // Rooftop mechanical stairwell penthouse for realistic silhouette
    addBox(cg, wall, -8, ch + 1.6, 6, 9.5, 2.8, 7.2);
    addBox(cg, coping, -8, ch + 3.05, 6, 10.1, 0.26, 7.8);
    // Vertical structural pilasters breaking up the 58m × 53m canteen facades
    for (let i = -3; i <= 3; i++) {
      const pz = (i / 3) * (c.w * 0.44);
      for (const side of [-1, 1]) {
        addBox(cg, coping, side * (c.h * 0.5 + 0.16), ch * 0.5, pz, 0.34, ch, 0.56);
      }
    }
    for (let i = -3; i <= 3; i++) {
      const px = (i / 3) * (c.h * 0.44);
      for (const side of [-1, 1]) {
        addBox(cg, coping, px, ch * 0.5, side * (c.w * 0.5 + 0.16), 0.56, ch, 0.34);
      }
    }
    // South entrance canopy (+X) with stone pedestals & generous dining windows with sills & cornice bands
    addBox(cg, canteenStripe, c.h * 0.5 + 2.2, 4.4, 0, 4.6, 0.45, 22);
    addBox(cg, coping, c.h * 0.5 + 2.2, 4.7, 0, 4.8, 0.16, 22.4);
    for (const s of [-9, -3, 3, 9]) {
      addBox(cg, dampBase, c.h * 0.5 + 3.8, 0.38, s, 0.68, 0.76, 0.68);
      addCylinder(cg, coping, c.h * 0.5 + 3.8, 2.2, s, 0.22, 0.26, 4.4, 8);
    }
    for (let f = 0; f < 3; f++) {
      const wy = f * 3.8 + 2.1;
      addBox(cg, coping, 0, f * 3.8 + 3.65, 0, c.h + 0.36, 0.18, c.w + 0.36);
      for (const side of [-1, 1]) {
        addBox(cg, f < 2 ? nightWindowMat : glass, side * (c.h * 0.5 + 0.08), wy, 0, 0.12, 2.1, c.w - 6);
        addBox(cg, pale, side * (c.h * 0.5 + 0.18), wy - 1.1, 0, 0.24, 0.12, c.w - 5.6);
        addBox(cg, f === 0 ? nightWindowMat : glass, 0, wy, side * (c.w * 0.5 + 0.08), c.h - 8, 2.1, 0.12);
        addBox(cg, pale, 0, wy - 1.1, side * (c.w * 0.5 + 0.18), c.h - 7.6, 0.12, 0.24);
      }
    }

    // N1 Building with damp concrete base, pilasters, window sills & framed roof solar array
    const n1 = N1_BLDG;
    const ng = placeAtPlan(g, n1.cx, n1.cy, n1.deg, grade);
    const nh = 8.4;
    addBox(ng, dormFacade, 0, nh * 0.5, 0, n1.h, nh, n1.w);
    addBox(ng, dampBase, 0, 0.54, 0, n1.h + 0.34, 1.08, n1.w + 0.34);
    addBox(ng, coping, 0, nh * 0.5, 0, n1.h + 0.28, 0.18, n1.w + 0.28);
    addBox(ng, coping, 0, nh + 0.2, 0, n1.h + 0.5, 0.4, n1.w + 0.5);
    addBox(ng, slate, 0, nh + 0.45, 0, n1.h + 0.62, 0.1, n1.w + 0.62);
    for (const side of [-1, 1]) {
      addBox(ng, glass, side * (n1.h * 0.5 + 0.08), 4.2, 0, 0.12, 1.9, n1.w - 5);
      addBox(ng, pale, side * (n1.h * 0.5 + 0.16), 3.2, 0, 0.22, 0.11, n1.w - 4.6);
    }
    for (let r = 0; r < 5; r++) {
      const rx = -n1.h * 0.38 + r * ((n1.h * 0.76) / 4);
      for (let col = 0; col < 10; col++) {
        const rz = -n1.w * 0.43 + col * ((n1.w * 0.86) / 9);
        addBox(ng, mullion, rx, nh + 0.68, rz, 2.58, 0.06, 3.78, 0, 0, 0.26);
        addBox(ng, solarBlue, rx, nh + 0.73, rz, 2.46, 0.07, 3.66, 0, 0, 0.26);
      }
    }
  }

  // --- 9. Student Dorms E1–E4 + Dorm Corridors + Teacher Dorm E5 ---
  const buildDormBlock = (b: PlanRectBuilding, isTeacher = false) => {
    const dg = placeAtPlan(g, b.cx, b.cy, b.deg, grade);
    const floorH = 3.35;
    const bh = b.floors * floorH;
    addBox(dg, dormFacade, 0, bh * 0.5, 0, b.h, bh, b.w);
    addBox(dg, dampBase, 0, 0.54, 0, b.h + 0.34, 1.08, b.w + 0.34);
    addBox(dg, rock, 0, 1.12, 0, b.h + 0.42, 0.09, b.w + 0.42);
    // Weathered ribbed steel roof + cornice eaves trim
    addBox(dg, coping, 0, bh + 0.08, 0, b.h + 0.58, 0.24, b.w + 0.58);
    addBox(dg, dormRoof, 0, bh + 0.62, 0, b.h + 0.9, 0.95, b.w + 0.9);
    // Vertical bay partition fins & exterior rainwater downspouts on both faces
    const bays = isTeacher ? 9 : 11;
    const baySpan = (b.w - 4) / bays;
    for (let i = 0; i <= bays; i += 2) {
      const fz = -(b.w - 4) * 0.5 + i * baySpan;
      addBox(dg, coping, b.h * 0.5 + 0.36, bh * 0.5, fz, 0.72, bh, 0.22);
      addBox(dg, coping, -(b.h * 0.5 + 0.14), bh * 0.5, fz, 0.28, bh, 0.28);
    }
    for (let f = 0; f < b.floors; f++) {
      const y = f * floorH;
      // Balcony slab + concrete parapet + top metal handrail
      addBox(dg, coping, b.h * 0.5 + 0.35, y + 0.92, 0, 0.72, 0.96, b.w - 1.0);
      addBox(dg, slate, b.h * 0.5 + 0.72, y + 1.42, 0, 0.08, 0.07, b.w - 1.0);
      addBox(dg, mullion, b.h * 0.5 + 0.7, y + 1.62, 0, 0.045, 0.045, b.w - 1.0);
      // North side horizontal drip slab band
      addBox(dg, coping, -(b.h * 0.5 + 0.12), y + floorH - 0.14, 0, 0.28, 0.16, b.w + 0.2);
      for (let i = 0; i < bays; i++) {
        const bz = -(b.w - 4) * 0.5 + (i + 0.5) * baySpan;
        const lit = rng() < 0.45;
        const wMat = lit ? nightWindowMat : glass;
        addBox(dg, wMat, b.h * 0.5 + 0.06, y + 1.95, bz, 0.1, 1.65, baySpan * 0.62);
        addBox(dg, rng() < 0.3 ? nightWindowMat : glass, -(b.h * 0.5 + 0.06), y + 1.95, bz, 0.1, 1.55, baySpan * 0.52);
        addBox(dg, pale, -(b.h * 0.5 + 0.14), y + 1.14, bz, 0.2, 0.1, baySpan * 0.58);
      }
      // Warm stairwell window on west gable facing the pond & plaza
      addBox(dg, f % 2 === 0 ? nightWindowMat : glass, 0, y + 1.85, b.w * 0.5 + 0.06, 2.4, 1.7, 0.12);
      addBox(dg, pale, 0, y + 0.96, b.w * 0.5 + 0.14, 2.6, 0.1, 0.22);
    }
  };

  for (const dorm of STUDENT_DORMS) buildDormBlock(dorm, false);
  buildDormBlock(TEACHER_DORM, true);

  for (const corr of DORM_CORRIDORS) {
    const cg = placeAtPlan(g, corr.cx, corr.cy, corr.deg, grade);
    const ch = corr.floors * 3.35;
    addBox(cg, dampBase, 0, 0.48, 0, corr.h + 0.18, 0.96, corr.w + 0.18);
    for (let f = 1; f <= corr.floors; f++) {
      addBox(cg, coping, 0, f * 3.35 - 0.15, 0, corr.h, 0.3, corr.w);
      for (const s of [-1, 1]) {
        addBox(cg, mullion, 0, (f - 1) * 3.35 + 1.08, s * (corr.w * 0.5 - 0.18), corr.h, 0.05, 0.05);
      }
    }
    for (const s of [-1, 1]) {
      addBox(cg, pale, 0, ch * 0.5, s * (corr.w * 0.5 - 0.2), corr.h, ch, 0.35);
    }
  }

  // --- 10. Admin Office (办公楼) & Binggong Building (秉公楼) ---
  const buildPolyHall = (poly: PlanPoly, floors: number, bodyMat: T.Material) => {
    const pts = poly.map(locate);
    const h = floors * 3.7;
    patch(g, coping, pts, h, 3);
    for (const [a, b] of edges(pts)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      strip(g, bodyMat, a, b, 0.4, (h + grade) * 0.5, h - grade, 0.12);
      strip(g, dampBase, a, b, 0.54, grade + 0.54, 1.08, 0.14);
      strip(g, rock, a, b, 0.6, grade + 1.1, 0.09, 0.14);
      strip(g, coping, a, b, 0.92, h - 0.18, 0.38, 0.12);
      strip(g, slate, a, b, 0.98, h + 0.04, 0.08, 0.14);
      // Corner pilaster column
      addBox(g, pale, a[0], (h + grade) * 0.5, a[1], 0.52, h - grade, 0.52);
      const count = Math.max(1, Math.floor(len / 4.8));
      for (let f = 0; f < floors; f++) {
        const y = f * 3.7 + 1.9;
        strip(g, coping, a, b, 0.56, f * 3.7 + 3.45, 0.16, 0.08);
        for (let j = 0; j < count; j++) {
          const t0 = (j + 0.14) / count;
          const t1 = (j + 0.86) / count;
          const p0: SitePoint = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
          const p1: SitePoint = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
          strip(g, rng() < 0.38 ? nightWindowMat : glass, p0, p1, 0.46, y, 1.8);
          strip(g, pale, p0, p1, 0.58, y - 0.94, 0.11, 0.1);
          strip(g, bronze, p0, p1, 0.49, y + 0.32, 0.05);
        }
      }
    }
  };
  buildPolyHall(ADMIN_OFFICE.poly, ADMIN_OFFICE.floors, warmStone);
  buildPolyHall(BINGGONG_BLDG.poly, BINGGONG_BLDG.floors, wall);
  patch(g, officeFloorTile, ADMIN_OFFICE.poly.map(locate), grade + 0.04, 4.0);
  patch(g, officeFloorTile, BINGGONG_BLDG.poly.map(locate), grade + 0.04, 4.0);

  // --- 11. Campus Bike Sheds (weathered steel roofs + concrete post footings) ---
  for (const shed of CAMPUS_SHEDS) {
    const sg = placeAtPlan(g, shed.cx, shed.cy, shed.deg, grade);
    addBox(sg, dormRoof, 0, 2.55, 0, shed.h, 0.16, shed.w);
    addBox(sg, mullion, 0, 2.44, 0, shed.h + 0.08, 0.08, shed.w + 0.08);
    const posts = Math.max(2, Math.round(Math.max(shed.w, shed.h) / 14));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts - 0.5;
      const px = shed.h > shed.w ? t * (shed.h - 2) : 0;
      const pz = shed.w >= shed.h ? t * (shed.w - 2) : 0;
      addBox(sg, dampBase, px, 0.16, pz, 0.28, 0.32, 0.28);
      addCylinder(sg, fenceIron, px, 1.25, pz, 0.07, 0.08, 2.5, 6);
    }
  }

  // --- 12. Campus Streetlights ---
  const lampSpots: PlanPoint[] = [
    [188.6, 332], [202.7, 332], [188.6, 296], [202.7, 296], [188.6, 262], [202.7, 262],
    [223.0, 224], [223.0, 184], [223.0, 144], [223.0, 104], [223.0, 72],
    [258.0, 240], [296.0, 238], [334.0, 246],
    [130.0, 248], [166.0, 246],
    [222.5, 434], [267.5, 434], [222.5, 408], [267.5, 408], [245.2, 397.5],
    [220.0, 460], [236.0, 460], [220.0, 488], [236.0, 488],
    [292.0, 434], [330.0, 434], [282.0, 398],
  ];
  const lampPositions: SitePoint[] = [];
  for (const pt of lampSpots) {
    const [lx, lz] = locate(pt);
    lampPositions.push([lx, lz]);
    addCylinder(g, bronze, lx, grade + 2.8, lz, 0.054, 0.095, 5.6, 8);
    addCylinder(g, slate, lx, grade + 0.3, lz, 0.13, 0.15, 0.6, 8);
    addBox(g, nightLampMat, lx, grade + 5.72, lz, 0.38, 0.24, 0.68);
    addObstacle(lx, lz, 0.28, 0.28, 'campus-lamp');
  }
  const courtyardWorldLamps: SitePoint[] = [
    [-8.6, -4.4],
    [-8.9, 5.2],
    [-16.4, -14.8],
    [13.4, -2.5],
    [13.4, 14.5],
  ];
  for (const [lx, lz] of courtyardWorldLamps) {
    lampPositions.push([lx, lz]);
    addCylinder(g, bronze, lx, grade + 2.6, lz, 0.05, 0.088, 5.2, 8);
    addCylinder(g, slate, lx, grade + 0.28, lz, 0.12, 0.14, 0.56, 8);
    addBox(g, nightLampMat, lx, grade + 5.3, lz, 0.36, 0.24, 0.62);
    addObstacle(lx, lz, 0.26, 0.26, 'courtyard-lamp');
  }
  for (const e of [188.6, 202.74]) {
    for (let s = 353; s < 435; s += 16) {
      lampPositions.push(locate([e, s]));
    }
  }

  void planRotationRad;

  return {
    windows: nightWindowMat,
    lamps: nightLampMat,
    lampPositions,
    setNightWeight(night: number) {
      const clamped = T.MathUtils.clamp(night, 0, 1);
      nightWindowMat.emissiveIntensity = clamped * 1.95;
      nightLampMat.emissiveIntensity = clamped * 5.2;
    },
  };
}
