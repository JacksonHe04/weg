import * as T from 'three';
import { addBox, addCylinder, addObstacle, seededRandom } from './parts';
import { mountBuildingInteriorVisuals } from './buildingInteriors';
import {
  CAMPUS_PLAZAS,
  CANTEEN_BLDG,
  INTERNAL_ROADS,
  N1_BLDG,
  OUTER_ROADS,
  type PlanPoint,
  type PlanPoly,
} from './campusPlan';
import { edges, grade, locate, type Outline, type SitePoint } from './site';
import { plan } from './plan';
import type { ClassroomTextures } from './textures';
import type { CampusWeatheredPalette } from './weathering';
import { buildGatesAndPerimeterZone } from './zones/gatesAndPerimeter';
import { buildPondAndBridgeZone } from './zones/pondAndBridge';
import { buildLibraryAndPergolaZone } from './zones/libraryAndPergola';
import { buildAthleticsAndGarageZone } from './zones/athleticsAndGarage';
import { buildTeachingDetailsZone } from './zones/teachingDetails';

export interface CampusNightLights {
  windows: T.MeshStandardMaterial;
  lamps: T.MeshStandardMaterial;
  lampPositions: SitePoint[];
  setNightWeight: (night: number) => void;
}

export interface CampusZoneContext {
  group: T.Group;
  tex: ClassroomTextures;
  pal: CampusWeatheredPalette;
  nightWindowMat: T.MeshStandardMaterial;
  nightLampMat: T.MeshStandardMaterial;
  lampPositions: SitePoint[];
  rng: () => number;
  placeAtPlan: (e: number, v: number, deg?: number, y?: number) => T.Group;
  strip: (mat: T.Material, a: SitePoint, b: SitePoint, width: number, y: number, h: number, extend?: number) => T.Mesh;
  patch: (mat: T.Material, outline: Outline, y: number, scale: number, holes?: Outline | Outline[]) => T.Mesh;
  ribbon: (a: SitePoint, b: SitePoint, width: number) => SitePoint[];
  buildRoundedRectOutline: (cx: number, cy: number, w: number, h: number, radius: number, deg: number) => SitePoint[];
  makePlaqueTexture: (
    title: string,
    opts?: { bg?: string; fg?: string; border?: string; fontSize?: number },
  ) => T.CanvasTexture;
}

const groundShape = (p: Outline) => new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z)));

function stripInto(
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

function patchInto(g: T.Group, mat: T.Material, outline: Outline, y: number, scale: number, holes?: Outline | Outline[]) {
  const shape = groundShape(outline);
  if (holes) {
    const holeList = Array.isArray(holes[0]?.[0]) ? (holes as Outline[]) : [holes as Outline];
    for (const h of holeList) shape.holes.push(groundShape(h));
  }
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

function ribbonPts(a: SitePoint, b: SitePoint, width: number): SitePoint[] {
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
function placeAtPlanInto(g: T.Group, e: number, v: number, deg = 0, y = grade): T.Group {
  const [x, z] = locate([e, v]);
  const group = new T.Group();
  group.position.set(x, y, z);
  group.rotation.y = ((plan.t1[2] - deg) * Math.PI) / 180;
  g.add(group);
  return group;
}

function makePlaqueTexture(
  title: string,
  opts?: { bg?: string; fg?: string; border?: string; fontSize?: number },
): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const rng = seededRandom(8842);
  ctx.fillStyle = opts?.bg ?? '#7e2c22';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (let i = 0; i < 4800; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(240,218,175,0.06)' : 'rgba(28,14,10,0.08)';
    ctx.fillRect(rng() * canvas.width, rng() * canvas.height, 2 + rng() * 3, 2 + rng() * 2);
  }
  ctx.strokeStyle = opts?.border ?? '#d7b56e';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.fillStyle = opts?.fg ?? '#f5e8c8';
  ctx.font = `bold ${opts?.fontSize ?? 74}px "Songti SC", "STSong", serif`;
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
    wallCanteenBand: canteenStripe,
    wallDampBase: dampBase,
    lineWhite,
    lineYellow,
    solarBlue,
    asphalt,
    paving,
    sidewalk,
    rock,
    coping,
    slate,
    bronze,
    mullion,
    pale,
    glass,
  } = pal;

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
  const lampPositions: SitePoint[] = [];

  const ctx: CampusZoneContext = {
    group: g,
    tex,
    pal,
    nightWindowMat,
    nightLampMat,
    lampPositions,
    rng,
    placeAtPlan: (e, v, deg = 0, y = grade) => placeAtPlanInto(g, e, v, deg, y),
    strip: (mat, a, b, width, y, h, extend = 0) => stripInto(g, mat, a, b, width, y, h, extend),
    patch: (mat, outline, y, scale, holes) => patchInto(g, mat, outline, y, scale, holes),
    ribbon: ribbonPts,
    buildRoundedRectOutline,
    makePlaqueTexture,
  };

  // --- 1. Outer & Internal Road Network + Shared Plazas ---
  const buildRoadWithDetails = (
    pts: PlanPoly,
    width: number,
    y: number,
    opts: { median?: boolean; sidewalks?: boolean; kerbs?: boolean; laneDash?: boolean; surface?: T.Material },
  ) => {
    const worldPts = pts.map(locate);
    const roadMat = opts.surface ?? asphalt;
    for (const [a, b] of edges(worldPts, false)) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const nx = -dz / len;
      const nz = dx / len;
      ctx.patch(roadMat, ribbonPts(a, b, width), y, roadMat === asphalt ? 4 : 2.6);

      if (opts.kerbs) {
        for (const s of [-1, 1]) {
          const ka: SitePoint = [a[0] + nx * s * (width * 0.5 + 0.12), a[1] + nz * s * (width * 0.5 + 0.12)];
          const kb: SitePoint = [b[0] + nx * s * (width * 0.5 + 0.12), b[1] + nz * s * (width * 0.5 + 0.12)];
          ctx.strip(rock, ka, kb, 0.24, y + 0.045, 0.13, 0.2);
          if (opts.sidewalks) {
            const swW = width >= 20 ? 3.2 : 1.8;
            const off = width * 0.5 + 0.24 + swW * 0.5;
            const sa: SitePoint = [a[0] + nx * s * off, a[1] + nz * s * off];
            const sb: SitePoint = [b[0] + nx * s * off, b[1] + nz * s * off];
            ctx.patch(sidewalk, ribbonPts(sa, sb, swW), y + 0.052, 2.4);
            const oa: SitePoint = [a[0] + nx * s * (off + swW * 0.5), a[1] + nz * s * (off + swW * 0.5)];
            const ob: SitePoint = [b[0] + nx * s * (off + swW * 0.5), b[1] + nz * s * (off + swW * 0.5)];
            ctx.strip(coping, oa, ob, 0.16, y + 0.04, 0.1, 0.15);
          }
        }
      }

      const markY = y + 0.011;
      if (opts.median) {
        for (const s of [-0.24, 0.24]) {
          ctx.strip(lineYellow, [a[0] + nx * s, a[1] + nz * s], [b[0] + nx * s, b[1] + nz * s], 0.16, markY, 0.008);
        }
        for (const s of [-1, 1]) {
          const edgeOff = width * 0.44 * s;
          ctx.strip(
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
            ctx.strip(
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
          ctx.strip(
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
    const isFootpath =
      road.id === 'inroad-pergola-lib' || road.id === 'inroad-pond-bridge' || road.id === 'inroad-canteen-pond';
    buildRoadWithDetails(road.pts, road.width, grade + (isFootpath ? 0.012 : 0.004), {
      kerbs: true,
      sidewalks: road.id === 'inroad-south-entry' || road.id === 'inroad-north-ns',
      laneDash: road.id === 'inroad-south-entry' || road.id === 'inroad-north-ns',
      surface: isFootpath ? paving : asphalt,
    });
  }
  for (const pz of CAMPUS_PLAZAS) {
    if (pz.id === 'plaza-south-axis' || pz.id === 'plaza-a1-east') continue;
    const worldPoly = pz.pts.map(locate);
    ctx.patch(paving, worldPoly, grade + 0.012, 3.6);
    for (const [a, b] of edges(worldPoly)) {
      ctx.strip(rock, a, b, 0.2, grade + 0.028, 0.09, 0.14);
    }
    if (pz.id === 'plaza-gate-west-lot' || pz.id === 'plaza-gate-east-lot') {
      const eMin = Math.min(...pz.pts.map((p) => p[0]));
      const eMax = Math.max(...pz.pts.map((p) => p[0]));
      const vMin = Math.min(...pz.pts.map((p) => p[1]));
      const vMax = Math.max(...pz.pts.map((p) => p[1]));
      for (const rowV of [vMin + 5.5, vMax - 5.5]) {
        ctx.strip(lineWhite, locate([eMin + 3, rowV]), locate([eMax - 3, rowV]), 0.12, grade + 0.02, 0.008);
        for (let e = eMin + 4; e <= eMax - 4; e += 3.2) {
          ctx.strip(lineWhite, locate([e, rowV - 2.6]), locate([e, rowV + 2.6]), 0.1, grade + 0.02, 0.008);
        }
      }
    }
  }

  // --- 2. Canteen (食堂) & N1 (Solar Roof) ---
  {
    const c = CANTEEN_BLDG;
    const cg = ctx.placeAtPlan(c.cx, c.cy, c.deg, grade);
    const ch = 12.6;
    const addPerimeterTrim = (
      target: T.Group,
      mat: T.Material,
      y: number,
      h: number,
      hx: number,
      hz: number,
      band = 0.44,
      cuts?: { north?: [number, number]; south?: [number, number]; east?: [number, number]; west?: [number, number] },
    ) => {
      const emitSegs = (min: number, max: number, cut: [number, number] | undefined, cb: (a: number, b: number) => void) => {
        if (!cut) {
          cb(min, max);
          return;
        }
        if (cut[0] > min + 0.04) cb(min, cut[0]);
        if (max > cut[1] + 0.04) cb(cut[1], max);
      };
      emitSegs(-hz, hz, cuts?.north, (a, b) => addBox(target, mat, -hx, y, (a + b) * 0.5, band, h, b - a));
      emitSegs(-hz, hz, cuts?.south, (a, b) => addBox(target, mat, hx, y, (a + b) * 0.5, band, h, b - a));
      emitSegs(-hx, hx, cuts?.east, (a, b) => addBox(target, mat, (a + b) * 0.5, y, -hz, b - a, h, band));
      emitSegs(-hx, hx, cuts?.west, (a, b) => addBox(target, mat, (a + b) * 0.5, y, hz, b - a, h, band));
    };

    // Perimeter plinth, rooftop coping & frieze trims (interior walls/slabs/stairs/penthouse mounted by buildingInteriors)
    const cCuts = { south: [-1.7, 1.7] as [number, number], north: [-1.3, 1.3] as [number, number], west: [6.7, 9.3] as [number, number] };
    addPerimeterTrim(cg, dampBase, 0.58, 1.16, c.h * 0.5 + 0.04, c.w * 0.5 + 0.04, 0.34, cCuts);
    addPerimeterTrim(cg, rock, 1.2, 0.1, c.h * 0.5 + 0.08, c.w * 0.5 + 0.08, 0.38, cCuts);
    addPerimeterTrim(cg, coping, ch + 0.25, 0.5, c.h * 0.5 + 0.16, c.w * 0.5 + 0.16, 0.48);
    addPerimeterTrim(cg, slate, ch + 0.55, 0.1, c.h * 0.5 + 0.2, c.w * 0.5 + 0.2, 0.52);
    addPerimeterTrim(cg, canteenStripe, ch - 0.8, 0.95, c.h * 0.5 + 0.05, c.w * 0.5 + 0.05, 0.32);
    for (let i = -3; i <= 3; i++) {
      const pz = (i / 3) * (c.w * 0.44);
      for (const side of [-1, 1]) {
        if (Math.abs(pz) < 1.8) {
          addBox(cg, coping, side * (c.h * 0.5 + 0.16), 3.65 + (ch - 3.65) * 0.5, pz, 0.34, ch - 3.65, 0.56);
        } else {
          addBox(cg, coping, side * (c.h * 0.5 + 0.16), ch * 0.5, pz, 0.34, ch, 0.56);
        }
      }
    }
    for (let i = -3; i <= 3; i++) {
      const px = (i / 3) * (c.h * 0.44);
      for (const side of [-1, 1]) {
        addBox(cg, coping, px, ch * 0.5, side * (c.w * 0.5 + 0.16), 0.56, ch, 0.34);
      }
    }
    addBox(cg, canteenStripe, c.h * 0.5 + 2.2, 4.4, 0, 4.6, 0.45, 22);
    addBox(cg, coping, c.h * 0.5 + 2.2, 4.7, 0, 4.8, 0.16, 22.4);
    for (const s of [-9, -3, 3, 9]) {
      addBox(cg, dampBase, c.h * 0.5 + 3.8, 0.38, s, 0.68, 0.76, 0.68);
      addCylinder(cg, coping, c.h * 0.5 + 3.8, 2.2, s, 0.22, 0.26, 4.4, 8);
    }
    for (let f = 0; f < 3; f++) {
      const wy = f * 3.8 + 2.1;
      addPerimeterTrim(cg, coping, f * 3.8 + 3.65, 0.18, c.h * 0.5 + 0.08, c.w * 0.5 + 0.08, 0.36);
      for (const side of [-1, 1]) {
        const winSpanZ = c.w - 6;
        const winSpanX = c.h - 8;
        if (f === 0) {
          // Split 1F windows & sills cleanly around South (0), North (0), and West (8) doors
          const dCut = side === 1 ? [-1.8, 1.8] : [-1.4, 1.4];
          addBox(cg, nightWindowMat, side * (c.h * 0.5 + 0.08), wy, (-winSpanZ * 0.5 + dCut[0]) * 0.5, 0.12, 2.1, dCut[0] + winSpanZ * 0.5);
          addBox(cg, nightWindowMat, side * (c.h * 0.5 + 0.08), wy, (dCut[1] + winSpanZ * 0.5) * 0.5, 0.12, 2.1, winSpanZ * 0.5 - dCut[1]);
          addBox(cg, pale, side * (c.h * 0.5 + 0.18), wy - 1.1, (-winSpanZ * 0.5 - 0.2 + dCut[0]) * 0.5, 0.24, 0.12, dCut[0] + winSpanZ * 0.5 + 0.2);
          addBox(cg, pale, side * (c.h * 0.5 + 0.18), wy - 1.1, (dCut[1] + winSpanZ * 0.5 + 0.2) * 0.5, 0.24, 0.12, winSpanZ * 0.5 + 0.2 - dCut[1]);
          if (side === 1) {
            // West side 1F window skips [6.6, 9.4]
            const wx0 = -winSpanX * 0.5;
            const wx1 = Math.min(winSpanX * 0.5, 6.6);
            if (wx1 > wx0 + 0.2) {
              addBox(cg, nightWindowMat, (wx0 + wx1) * 0.5, wy, side * (c.w * 0.5 + 0.08), wx1 - wx0, 2.1, 0.12);
              addBox(cg, pale, (wx0 + wx1) * 0.5, wy - 1.1, side * (c.w * 0.5 + 0.18), wx1 - wx0 + 0.3, 0.12, 0.24);
            }
          } else {
            addBox(cg, nightWindowMat, 0, wy, side * (c.w * 0.5 + 0.08), winSpanX, 2.1, 0.12);
            addBox(cg, pale, 0, wy - 1.1, side * (c.w * 0.5 + 0.18), winSpanX + 0.4, 0.12, 0.24);
          }
        } else {
          addBox(cg, f < 2 ? nightWindowMat : glass, side * (c.h * 0.5 + 0.08), wy, 0, 0.12, 2.1, winSpanZ);
          addBox(cg, pale, side * (c.h * 0.5 + 0.18), wy - 1.1, 0, 0.24, 0.12, winSpanZ + 0.4);
          addBox(cg, glass, 0, wy, side * (c.w * 0.5 + 0.08), winSpanX, 2.1, 0.12);
          addBox(cg, pale, 0, wy - 1.1, side * (c.w * 0.5 + 0.18), winSpanX + 0.4, 0.12, 0.24);
        }
      }
    }
    mountBuildingInteriorVisuals(CANTEEN_BLDG.id, g, tex, pal);

    const n1 = N1_BLDG;
    const ng = ctx.placeAtPlan(n1.cx, n1.cy, n1.deg, grade);
    const nh = 8.4;
    const n1Cuts = { south: [-1.35, 1.35] as [number, number], east: [-1.1, 1.1] as [number, number] };
    addPerimeterTrim(ng, dampBase, 0.54, 1.08, n1.h * 0.5 + 0.04, n1.w * 0.5 + 0.04, 0.3, n1Cuts);
    addPerimeterTrim(ng, coping, nh * 0.5, 0.18, n1.h * 0.5 + 0.04, n1.w * 0.5 + 0.04, 0.28);
    addPerimeterTrim(ng, coping, nh + 0.2, 0.4, n1.h * 0.5 + 0.12, n1.w * 0.5 + 0.12, 0.42);
    addPerimeterTrim(ng, slate, nh + 0.45, 0.1, n1.h * 0.5 + 0.16, n1.w * 0.5 + 0.16, 0.48);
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
    mountBuildingInteriorVisuals(N1_BLDG.id, g, tex, pal);
  }

  // --- 3. Mount Phase 2 Parallel Zone Builders ---
  buildGatesAndPerimeterZone(ctx);
  buildPondAndBridgeZone(ctx);
  buildLibraryAndPergolaZone(ctx);
  buildAthleticsAndGarageZone(ctx);
  buildTeachingDetailsZone(ctx);

  // --- 4. Campus Streetlights ---
  const lampSpots: PlanPoint[] = [
    [188.6, 332], [202.7, 332], [188.6, 296], [202.7, 296], [188.6, 262], [202.7, 262],
    [223.0, 224], [223.0, 184], [223.0, 144], [223.0, 104], [223.0, 72],
    [258.0, 240], [296.0, 238], [334.0, 246],
    [130.0, 248], [166.0, 246],
    [222.5, 434], [267.5, 434], [222.5, 408], [267.5, 408], [245.2, 397.5],
    [220.0, 460], [236.0, 460], [220.0, 488], [236.0, 488],
    [292.0, 434], [330.0, 434], [282.0, 398],
  ];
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
