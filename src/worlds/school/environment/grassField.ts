import * as T from 'three';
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
  PERGOLA_SEGMENTS,
  SPORTS_COMPLEX,
  STUDENT_DORMS,
  SW_CORNER_BLDG,
  TEACHER_DORM,
  TEACHING_BLOCKS,
  TEACHING_CORRIDORS,
  UNDERGROUND_GARAGE,
  WATER_FEATURES,
  type PlanPoly,
} from '../../../classroom/campusPlan';
import { seededRandom } from '../../../classroom/parts';
import { plan } from '../../../classroom/plan';
import { bank, grade, locate, OUTER_ROAD_BOUNDARY_PLAN, unlocate, type Outline } from '../../../classroom/site';
import type { ClassroomTextures } from './textures';

export interface GrassFieldBuild {
  group: T.Group;
  update: (position: T.Vector3) => void;
}

const isConstrainedGrassDevice =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 900) ||
    ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4);

function pointInPoly(px: number, pz: number, poly: Outline | PlanPoly): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function distToPolyline(px: number, py: number, pts: PlanPoly): number {
  let minSq = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0];
    const ay = pts[i][1];
    const bx = pts[i + 1][0];
    const by = pts[i + 1][1];
    const dx = bx - ax;
    const dy = by - ay;
    const l2 = dx * dx + dy * dy;
    const t = l2 > 1e-8 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
    const qx = ax + dx * t - px;
    const qy = ay + dy * t - py;
    const d2 = qx * qx + qy * qy;
    if (d2 < minSq) minSq = d2;
  }
  return Math.sqrt(minSq);
}

function toLocalRect(pe: number, pv: number, cx: number, cy: number, deg: number): [number, number] {
  const de = pe - cx;
  const dv = pv - cy;
  const rad = (deg * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  return [de * ca + dv * sa, -de * sa + dv * ca];
}

function inRotatedRect(pe: number, pv: number, cx: number, cy: number, w: number, h: number, deg: number, pad = 0): boolean {
  const [lx, ly] = toLocalRect(pe, pv, cx, cy, deg);
  return Math.abs(lx) <= w * 0.5 + pad && Math.abs(ly) <= h * 0.5 + pad;
}

function inOval(pe: number, pv: number, cx: number, cy: number, rx: number, ry: number, deg: number, pad = 0): boolean {
  const [lx, ly] = toLocalRect(pe, pv, cx, cy, deg);
  const ax = lx / (rx + pad);
  const ay = ly / (ry + pad);
  return ax * ax + ay * ay <= 1;
}

function inAthleticsTrack(pe: number, pv: number, pad = 0.4): boolean {
  const tr = SPORTS_COMPLEX.track;
  const [lx, ly] = toLocalRect(pe, pv, tr.cx, tr.cy, tr.deg);
  const halfW = tr.outerW * 0.5 + pad;
  const straightHalf = Math.max(0, tr.outerH * 0.5 - tr.outerW * 0.5);
  const dy = Math.max(0, Math.abs(ly) - straightHalf);
  return lx * lx + dy * dy <= halfW * halfW;
}

function createGrassClumpGeometry(): T.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // 7 fuller 2-segment gracefully arching blades spread across a natural tuft footprint (28 tris/clump)
  const specs: readonly { yaw: number; ox: number; oz: number; h: number; w: number; lean: number }[] = [
    { yaw: 0.18, ox: 0.00, oz: 0.00, h: 0.160, w: 0.044, lean: 0.088 },
    { yaw: 1.05, ox: 0.078, oz: 0.038, h: 0.122, w: 0.050, lean: 0.108 },
    { yaw: 1.94, ox: 0.038, oz: -0.082, h: 0.140, w: 0.046, lean: 0.098 },
    { yaw: 2.86, ox: -0.080, oz: 0.042, h: 0.128, w: 0.048, lean: 0.114 },
    { yaw: 3.74, ox: -0.045, oz: -0.078, h: 0.102, w: 0.052, lean: 0.120 },
    { yaw: 4.66, ox: 0.090, oz: -0.032, h: 0.150, w: 0.044, lean: 0.100 },
    { yaw: 5.56, ox: -0.020, oz: 0.092, h: 0.168, w: 0.042, lean: 0.094 },
  ];

  const segs = 2;
  for (const sp of specs) {
    const baseIdx = positions.length / 3;
    const ca = Math.cos(sp.yaw);
    const sa = Math.sin(sp.yaw);
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const halfW = sp.w * Math.pow(1 - t * 0.90, 0.72);
      const y = sp.h * (t - 0.18 * t * t);
      const bend = sp.lean * t * t;
      // Soft upward-biased normals so blades catch sky & ambient light evenly from any angle
      const nx = sa * 0.22;
      const ny = 0.94;
      const nz = ca * 0.22;
      const nInv = 1 / Math.hypot(nx, ny, nz);

      for (const side of [-1, 1]) {
        const lx = side * halfW;
        const lz = bend;
        const vx = sp.ox + lx * ca - lz * sa;
        const vz = sp.oz + lx * sa + lz * ca;
        positions.push(vx, y, vz);
        normals.push(nx * nInv, ny * nInv, nz * nInv);
        uvs.push(side < 0 ? 0 : 1, t);
      }
      if (s < segs) {
        const r0 = baseIdx + s * 2;
        const r1 = r0 + 2;
        indices.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
      }
    }
  }

  const geo = new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  return geo;
}

function classifyMaterialKind(mat: T.Material, tex: ClassroomTextures): 'skip' | 'lawn' | 'hard' {
  const finish = (mat.userData.finish as string | undefined) ?? '';
  if (finish === 'meadow') return 'lawn';
  if (
    finish === 'canopy' ||
    finish === 'courtyard-canopy' ||
    finish === 'teaching-canopy-dirty' ||
    finish === 'pond-willow' ||
    finish === 'banana-foliage' ||
    finish === 'pond-hedge-g' ||
    finish === 'pond-hedge-b' ||
    finish === 'pond-hedge-m' ||
    finish === 'pond-bark' ||
    finish === 'hills' ||
    finish === 'grass-tuft'
  ) {
    return 'skip';
  }
  if (mat instanceof T.MeshBasicMaterial && mat.transparent) return 'skip';
  if (mat instanceof T.ShaderMaterial) return 'skip';
  if (mat instanceof T.MeshStandardMaterial) {
    if (mat.transparent && mat.opacity < 0.9) return 'skip';
    const hex = mat.color.getHex();
    // Tree trunks & root mulch
    if (hex === 0x6f6457 || hex === 0x5c5140 || hex === 0x6b6052 || hex === 0x3f372e) return 'skip';
    // canalBankGrassMat & grassStripMat
    if (hex === 0x556a32 || hex === 0x3b4e2b) return 'lawn';
    // fenceLawnMat & meadow patches sharing turf normalMap without a hardscape finish
    if (finish === '' && mat.normalMap === tex.turf.normalMap) return 'lawn';
    if (finish === '' && mat.map && mat.normalMap && mat.roughness > 0.93) {
      const img = mat.map.image as { width?: number; height?: number } | undefined;
      if (img && img.width === 256 && img.height === 256) return 'lawn';
    }
  }
  return 'hard';
}

/**
 * Builds campus-wide 3D instanced grass tufts across all non-hardscaped lawns, courtyards,
 * pond banks, and road verges, accurately respecting mounds, slopes, and every road/plaza/building.
 */
export function buildCampusGrassField(
  site: T.Group,
  teachingGroup: T.Group,
  tex: ClassroomTextures,
  foliageUniforms: { time: { value: number }; wind: { value: number } },
): GrassFieldBuild {
  const minE = 34;
  const maxE = 406;
  const minV = 34;
  const maxV = 508;
  const res = 0.75; // 0.75m grid resolution (2.25x faster boot rasterization, identical lawn boundaries)
  const gw = Math.ceil((maxE - minE) / res);
  const gh = Math.ceil((maxV - minV) / res);

  const analExcl = new Uint8Array(gw * gh);
  const lawnY = new Float32Array(gw * gh);
  const hardY = new Float32Array(gw * gh);
  lawnY.fill(grade - 0.036);
  hardY.fill(-999);

  // 1. Pre-mark analytical exclusions in plan space
  const excludeRect = (cx: number, cy: number, w: number, h: number, deg: number, pad = 0.25) => {
    const r = Math.hypot(w * 0.5 + pad, h * 0.5 + pad);
    const x0 = Math.max(0, Math.floor((cx - r - minE) / res));
    const x1 = Math.min(gw - 1, Math.ceil((cx + r - minE) / res));
    const y0 = Math.max(0, Math.floor((cy - r - minV) / res));
    const y1 = Math.min(gh - 1, Math.ceil((cy + r - minV) / res));
    for (let gy = y0; gy <= y1; gy++) {
      const pv = minV + (gy + 0.5) * res;
      for (let gx = x0; gx <= x1; gx++) {
        const pe = minE + (gx + 0.5) * res;
        if (inRotatedRect(pe, pv, cx, cy, w, h, deg, pad)) {
          analExcl[gy * gw + gx] = 1;
        }
      }
    }
  };

  const excludePoly = (poly: PlanPoly, pad = 0.25) => {
    let pMinE = Infinity, pMaxE = -Infinity, pMinV = Infinity, pMaxV = -Infinity;
    const edges = [...poly, poly[0]];
    for (const [e, v] of poly) {
      if (e < pMinE) pMinE = e;
      if (e > pMaxE) pMaxE = e;
      if (v < pMinV) pMinV = v;
      if (v > pMaxV) pMaxV = v;
    }
    const x0 = Math.max(0, Math.floor((pMinE - pad - minE) / res));
    const x1 = Math.min(gw - 1, Math.ceil((pMaxE + pad - minE) / res));
    const y0 = Math.max(0, Math.floor((pMinV - pad - minV) / res));
    const y1 = Math.min(gh - 1, Math.ceil((pMaxV + pad - minV) / res));
    for (let gy = y0; gy <= y1; gy++) {
      const pv = minV + (gy + 0.5) * res;
      for (let gx = x0; gx <= x1; gx++) {
        const pe = minE + (gx + 0.5) * res;
        if (pointInPoly(pe, pv, poly) || (pad > 0 && distToPolyline(pe, pv, edges) <= pad)) {
          analExcl[gy * gw + gx] = 1;
        }
      }
    }
  };

  const excludeRoad = (pts: PlanPoly, width: number, pad = 0.28) => {
    let pMinE = Infinity, pMaxE = -Infinity, pMinV = Infinity, pMaxV = -Infinity;
    for (const [e, v] of pts) {
      if (e < pMinE) pMinE = e;
      if (e > pMaxE) pMaxE = e;
      if (v < pMinV) pMinV = v;
      if (v > pMaxV) pMaxV = v;
    }
    const hw = width * 0.5 + pad;
    const x0 = Math.max(0, Math.floor((pMinE - hw - minE) / res));
    const x1 = Math.min(gw - 1, Math.ceil((pMaxE + hw - minE) / res));
    const y0 = Math.max(0, Math.floor((pMinV - hw - minV) / res));
    const y1 = Math.min(gh - 1, Math.ceil((pMaxV + hw - minV) / res));
    for (let gy = y0; gy <= y1; gy++) {
      const pv = minV + (gy + 0.5) * res;
      for (let gx = x0; gx <= x1; gx++) {
        const pe = minE + (gx + 0.5) * res;
        if (distToPolyline(pe, pv, pts) <= hw) analExcl[gy * gw + gx] = 1;
      }
    }
  };

  for (const r of OUTER_ROADS) excludeRoad(r.pts, r.width, 0.55);
  for (const r of INTERNAL_ROADS) excludeRoad(r.pts, r.width, 0.35);
  excludeRoad(plan.avenue, 16.5, 0.25); // avenue + flanking sidewalks
  excludeRoad(plan.south, 9.0, 0.25);
  for (const pl of CAMPUS_PLAZAS) excludePoly(pl.pts, 0.25);
  for (const b of TEACHING_BLOCKS) excludeRect(b.cx, b.cy, b.w, b.h, b.deg, 0.35);
  for (const c of TEACHING_CORRIDORS) excludeRect(c.cx, c.cy, c.w, c.h, c.deg, 0.25);
  for (const d of STUDENT_DORMS) excludeRect(d.cx, d.cy, d.w, d.h, d.deg, 0.35);
  for (const dc of DORM_CORRIDORS) excludeRect(dc.cx, dc.cy, dc.w, dc.h, dc.deg, 0.25);
  excludeRect(TEACHER_DORM.cx, TEACHER_DORM.cy, TEACHER_DORM.w, TEACHER_DORM.h, TEACHER_DORM.deg, 0.35);
  excludeRect(CANTEEN_BLDG.cx, CANTEEN_BLDG.cy, CANTEEN_BLDG.w, CANTEEN_BLDG.h, CANTEEN_BLDG.deg, 0.35);
  excludeRect(N1_BLDG.cx, N1_BLDG.cy, N1_BLDG.w, N1_BLDG.h, N1_BLDG.deg, 0.35);
  excludePoly(ADMIN_OFFICE.poly, 0.35);
  excludePoly(BINGGONG_BLDG.poly, 0.35);
  excludePoly(SW_CORNER_BLDG.poly, 0.35);
  excludePoly(MAIN_COMPLEX.libraryWing, 0.35);
  excludePoly(MAIN_COMPLEX.m1SeAnnex, 0.35);
  excludePoly(MAIN_COMPLEX.m1EastWing, 0.35);
  excludePoly(MAIN_COMPLEX.a1Wing, 0.35);
  for (const sh of CAMPUS_SHEDS) excludeRect(sh.cx, sh.cy, sh.w, sh.h, sh.deg, 0.3);
  for (const gt of CAMPUS_GATES) excludeRect(gt.pos[0], gt.pos[1], gt.w, gt.h, gt.deg, 0.45);
  for (const pg of PERGOLA_SEGMENTS) excludeRoad([pg.a, pg.b], pg.width + 1.2, 0.2);
  excludeRect(UNDERGROUND_GARAGE.shed.cx, UNDERGROUND_GARAGE.shed.cy, UNDERGROUND_GARAGE.shed.w, UNDERGROUND_GARAGE.shed.h, UNDERGROUND_GARAGE.shed.deg, 0.35);
  excludePoly(UNDERGROUND_GARAGE.carRamp.poly, 0.35);
  excludePoly(UNDERGROUND_GARAGE.pedStairHouse.poly, 0.35);
  excludePoly(SPORTS_COMPLEX.grandstand.poly, 0.4);
  excludePoly(SPORTS_COMPLEX.grandstandNorthApron.poly, 0.4);
  excludeRect(SPORTS_COMPLEX.basketballNorth.cx, SPORTS_COMPLEX.basketballNorth.cy, SPORTS_COMPLEX.basketballNorth.w, SPORTS_COMPLEX.basketballNorth.h, SPORTS_COMPLEX.basketballNorth.deg, 0.45);
  excludeRect(SPORTS_COMPLEX.tableTennis.cx, SPORTS_COMPLEX.tableTennis.cy, SPORTS_COMPLEX.tableTennis.w, SPORTS_COMPLEX.tableTennis.h, SPORTS_COMPLEX.tableTennis.deg, 0.45);
  excludeRect(SPORTS_COMPLEX.basketballSouth.cx, SPORTS_COMPLEX.basketballSouth.cy, SPORTS_COMPLEX.basketballSouth.w, SPORTS_COMPLEX.basketballSouth.h, SPORTS_COMPLEX.basketballSouth.deg, 0.45);
  excludeRect(SPORTS_COMPLEX.badminton.cx, SPORTS_COMPLEX.badminton.cy, SPORTS_COMPLEX.badminton.w, SPORTS_COMPLEX.badminton.h, SPORTS_COMPLEX.badminton.deg, 0.45);
  excludePoly(WATER_FEATURES.archBridge, 0.4);
  excludePoly(WATER_FEATURES.stoneScreen, 0.4);
  // T1 south brick plaza (#106)
  excludeRect(163.0, 424.0, 13.1, 24.2, plan.t1[2], 0.25);

  // Track, oval buildings, pond & creek
  const bankPlan = bank.map(([x, z]) => unlocate(x, z));
  excludePoly(bankPlan, 0.42);
  // Creek is narrowed in pondAndBridge.ts by canalBankGrassMat, so exclude only the inner water channel:
  const innerCanalWater: PlanPoly = [
    [274.8, 355.2], [271.5, 349.5], [268.6, 343.0], [266.8, 334.0],
    [266.0, 322.0], [265.4, 308.0], [264.2, 293.0], [262.0, 274.5],
    [269.0, 274.5], [272.2, 293.0], [275.4, 308.0], [278.4, 321.5],
    [280.6, 334.0], [280.5, 343.0], [279.6, 349.5], [280.4, 355.2],
  ];
  excludePoly(innerCanalWater, 0.28);

  // Track & ovals
  for (let gy = 0; gy < gh; gy++) {
    const pv = minV + (gy + 0.5) * res;
    for (let gx = 0; gx < gw; gx++) {
      const idx = gy * gw + gx;
      if (analExcl[idx]) continue;
      const pe = minE + (gx + 0.5) * res;
      if (!pointInPoly(pe, pv, OUTER_ROAD_BOUNDARY_PLAN)) {
        analExcl[idx] = 1;
        continue;
      }
      if (
        inAthleticsTrack(pe, pv, 0.45) ||
        inOval(pe, pv, MAIN_COMPLEX.m1Oval.cx, MAIN_COMPLEX.m1Oval.cy, MAIN_COMPLEX.m1Oval.rx, MAIN_COMPLEX.m1Oval.ry, MAIN_COMPLEX.m1Oval.deg, 0.35) ||
        inOval(pe, pv, MAIN_COMPLEX.m1Rotunda.cx, MAIN_COMPLEX.m1Rotunda.cy, MAIN_COMPLEX.m1Rotunda.rx, MAIN_COMPLEX.m1Rotunda.ry, MAIN_COMPLEX.m1Rotunda.deg, 0.35) ||
        inOval(pe, pv, MAIN_COMPLEX.a1Oval.cx, MAIN_COMPLEX.a1Oval.cy, MAIN_COMPLEX.a1Oval.rx, MAIN_COMPLEX.a1Oval.ry, MAIN_COMPLEX.a1Oval.deg, 0.35) ||
        Math.hypot(pe - WATER_FEATURES.zhixiuPavilion.cx, pv - WATER_FEATURES.zhixiuPavilion.cy) <= WATER_FEATURES.zhixiuPavilion.radius + 0.45
      ) {
        analExcl[idx] = 1;
      }
    }
  }

  // 2. Rasterize site & teachingGroup meshes near ground to catch every local brick plaza, path, curb & mound!
  site.updateMatrixWorld(true);
  teachingGroup.updateMatrixWorld(true);
  const bbox = new T.Box3();
  const vA = new T.Vector3();
  const vB = new T.Vector3();
  const vC = new T.Vector3();

  const rasterizeGroup = (root: T.Object3D) => {
    root.traverse((obj) => {
      if (!(obj instanceof T.Mesh) || obj instanceof T.InstancedMesh) return;
      const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
      if (!mat) return;
      const kind = classifyMaterialKind(mat, tex);
      if (kind === 'skip') return;

      const geo = obj.geometry as T.BufferGeometry;
      const posAttr = geo.attributes.position;
      if (!posAttr) return;

      // Fast 8-corner world AABB instead of Box3.setFromObject (avoids full per-vertex double scan!)
      if (!geo.boundingBox) geo.computeBoundingBox();
      bbox.copy(geo.boundingBox!).applyMatrix4(obj.matrixWorld);
      if (bbox.max.y < grade - 0.55 || bbox.min.y > grade + 1.55) return;
      const spanX = bbox.max.x - bbox.min.x;
      const spanZ = bbox.max.z - bbox.min.z;
      // Skip the giant campus-wide base ground plane (it sits at grade - 0.036 everywhere)
      if (kind === 'lawn' && spanX > 220 && spanZ > 220) return;

      const idxAttr = geo.index;
      const triCount = idxAttr ? idxAttr.count / 3 : posAttr.count / 3;
      const targetBuf = kind === 'lawn' ? lawnY : hardY;

      for (let t = 0; t < triCount; t++) {
        const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
        const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;
        vA.fromBufferAttribute(posAttr, i0).applyMatrix4(obj.matrixWorld);
        vB.fromBufferAttribute(posAttr, i1).applyMatrix4(obj.matrixWorld);
        vC.fromBufferAttribute(posAttr, i2).applyMatrix4(obj.matrixWorld);

        const triMinY = Math.min(vA.y, vB.y, vC.y);
        const triMaxY = Math.max(vA.y, vB.y, vC.y);
        if (triMaxY < grade - 0.55 || triMinY > grade + 1.55) continue;

        const [ae, av] = unlocate(vA.x, vA.z);
        const [be, bv] = unlocate(vB.x, vB.z);
        const [ce, cv] = unlocate(vC.x, vC.z);

        const x0 = Math.max(0, Math.floor((Math.min(ae, be, ce) - minE) / res));
        const x1 = Math.min(gw - 1, Math.ceil((Math.max(ae, be, ce) - minE) / res));
        const y0 = Math.max(0, Math.floor((Math.min(av, bv, cv) - minV) / res));
        const y1 = Math.min(gh - 1, Math.ceil((Math.max(av, bv, cv) - minV) / res));

        const denom = (bv - cv) * (ae - ce) + (ce - be) * (av - cv);
        if (Math.abs(denom) < 1e-6) continue;

        for (let gy = y0; gy <= y1; gy++) {
          const pv = minV + (gy + 0.5) * res;
          for (let gx = x0; gx <= x1; gx++) {
            const pe = minE + (gx + 0.5) * res;
            const w1 = ((bv - cv) * (pe - ce) + (ce - be) * (pv - cv)) / denom;
            const w2 = ((cv - av) * (pe - ce) + (ae - ce) * (pv - cv)) / denom;
            const w3 = 1 - w1 - w2;
            if (w1 >= -0.02 && w2 >= -0.02 && w3 >= -0.02) {
              const yVal = w1 * vA.y + w2 * vB.y + w3 * vC.y;
              const cell = gy * gw + gx;
              if (yVal > targetBuf[cell]) targetBuf[cell] = yVal;
            }
          }
        }
      }
    });
  };
  rasterizeGroup(site);
  rasterizeGroup(teachingGroup);

  // Pool local tiles instead of creating every tuft on campus at boot.
  // The shader already collapses blades outside this radius to zero area.
  const fadeEnd = 46;
  const tileSize = 12;
  const dummy = new T.Object3D();
  const tint = new T.Color();
  const innerStep = isConstrainedGrassDevice ? 0.48 : 0.33;
  const outerStep = isConstrainedGrassDevice ? 1.2 : 0.92;
  const widthScale = isConstrainedGrassDevice ? 1.32 : 1.16;

  // Deterministic macro patch noise for natural Anhui warm olive / tender moss / straw lawn variation
  const patchVal = (wx: number, wz: number) =>
    Math.sin(wx * 0.17 + Math.cos(wz * 0.13) * 1.4) * 0.5 +
    Math.cos(wz * 0.23 - Math.sin(wx * 0.19) * 1.2) * 0.5;
  const mossVal = (wx: number, wz: number) =>
    Math.sin(wx * 0.31 - wz * 0.27) * 0.5 + Math.cos(wx * 0.11 + wz * 0.29) * 0.5;

  const sampleCells = (mesh: T.InstancedMesh, tx: number, tz: number, step: number, insideCampusOnly: boolean) => {
    // Keep the sample lattice continuous and the jitter stable across tile recycling.
    const rand = seededRandom(20261216 ^ Math.imul(tx, 73856093) ^ Math.imul(tz, 19349663) ^ Number(insideCampusOnly));
    const startX = Math.ceil(tx * tileSize / step);
    const startZ = Math.ceil(tz * tileSize / step);
    const endX = Math.ceil((tx + 1) * tileSize / step);
    const endZ = Math.ceil((tz + 1) * tileSize / step);
    for (let iz = startZ; iz < endZ; iz++) {
      const pv = minV + 1 + iz * step;
      if (pv >= maxV - 1) break;
      for (let ix = startX; ix < endX; ix++) {
        const pe = minE + 1 + ix * step;
        if (pe >= maxE - 1) break;
        const jPe = pe + (rand() - 0.5) * step * 0.88;
        const jPv = pv + (rand() - 0.5) * step * 0.88;
        const inCampus = pointInPoly(jPe, jPv, CAMPUS_PERIMETER);
        if (insideCampusOnly !== inCampus) continue;

        const gx = Math.floor((jPe - minE) / res);
        const gy = Math.floor((jPv - minV) / res);
        if (gx < 0 || gx >= gw || gy < 0 || gy >= gh) continue;
        const cell = gy * gw + gx;
        if (analExcl[cell]) continue;

        const ly = lawnY[cell];
        const hy = hardY[cell];
        // Skip if a hardscape/building mesh sits above the lawn surface here
        if (hy > -90 && hy >= ly - 0.001) continue;

        // Soften edge density immediately against curbs/fences instead of leaving a bare moat
        let nearHard = false;
        for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
          const nx = gx + ox;
          const ny = gy + oy;
          if (nx < 0 || nx >= gw || ny < 0 || ny >= gh) continue;
          const nc = ny * gw + nx;
          if (analExcl[nc] || (hardY[nc] > -90 && hardY[nc] >= lawnY[nc] - 0.001)) {
            nearHard = true;
            break;
          }
        }
        if (nearHard && rand() < 0.24) continue;

        const [wx, wz] = locate([jPe, jPv]);
        const edgeHeight = nearHard ? 0.78 : 1.0;
        const clumpScale = (insideCampusOnly ? 1.08 + rand() * 0.56 : 1.24 + rand() * 0.56) * widthScale;
        const heightScale = (insideCampusOnly ? 0.68 + rand() * 0.66 : 0.86 + rand() * 0.64) * edgeHeight;
        dummy.position.set(wx, ly - 0.012, wz);
        dummy.rotation.set((rand() - 0.5) * 0.16, rand() * Math.PI * 2, (rand() - 0.5) * 0.16);
        dummy.scale.set(clumpScale, heightScale, clumpScale);
        dummy.updateMatrix();

        // Warm green / olive / light moss linear palette tuned to blend smoothly with ground lawn
        const macro = patchVal(wx, wz);
        const moss = T.MathUtils.clamp(0.5 + mossVal(wx, wz) * 0.45 + (rand() - 0.5) * 0.25, 0.0, 1.0);
        const dryMix = T.MathUtils.clamp(0.26 + macro * 0.34 + (rand() - 0.5) * 0.24, 0.0, 0.86);
        const shade = 0.88 + rand() * 0.26;
        const baseR = T.MathUtils.lerp(0.28, 0.38, moss);
        const baseG = T.MathUtils.lerp(0.43, 0.52, moss);
        const baseB = T.MathUtils.lerp(0.12, 0.17, moss);
        const r = T.MathUtils.lerp(baseR, 0.46, dryMix) * shade;
        const g = T.MathUtils.lerp(baseG, 0.47, dryMix) * shade;
        const b = T.MathUtils.lerp(baseB, 0.19, dryMix) * shade;

        mesh.setMatrixAt(mesh.count, dummy.matrix);
        mesh.setColorAt(mesh.count, tint.setRGB(r, g, b));
        mesh.count++;
      }
    }
  };

  // 4. Shared grass material with wind sway, softened root transition, tip sunlight & distance fade
  const clumpGeo = createGrassClumpGeometry();
  const grassMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  grassMat.userData.finish = 'grass-tuft';
  grassMat.userData.organic = true;
  grassMat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassTime = foliageUniforms.time;
    shader.uniforms.uGrassWind = foliageUniforms.wind;
    shader.uniforms.uGrassNoise = { value: tex.patinaNoise };
    shader.vertexShader =
      `uniform float uGrassTime;\nuniform float uGrassWind;\nvarying float vGrassH;\nvarying vec3 vGrassWP;\n` +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vGrassH = uv.y;
           vec4 instAnchor = vec4(0.0, 0.0, 0.0, 1.0);
           #ifdef USE_INSTANCING
             instAnchor = instanceMatrix * instAnchor;
           #endif
           vec4 gAnchorW = modelMatrix * instAnchor;
           vGrassWP = gAnchorW.xyz;
           float camDist = length(cameraPosition - gAnchorW.xyz);
           float distFade = 1.0 - smoothstep(26.0, ${fadeEnd.toFixed(1)}, camDist);
           transformed *= distFade;
           float windAmp = (0.040 + 0.024 * uGrassWind) * uv.y * uv.y * distFade;
           float gust = sin(uGrassTime * (1.8 + 0.8 * uGrassWind) + gAnchorW.x * 0.42 + gAnchorW.z * 0.36);
           float flutter = cos(uGrassTime * 3.9 + gAnchorW.x * 1.4 - gAnchorW.z * 1.1) * 0.35;
           transformed.x += (gust + flutter) * windAmp;
           transformed.z += (gust * 0.65 - flutter * 0.5) * windAmp;`,
        );
    shader.fragmentShader =
      `uniform sampler2D uGrassNoise;\nvarying float vGrassH;\nvarying vec3 vGrassWP;\n` +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         {
           float bladeVar = texture2D(uGrassNoise, vGrassWP.xz * 0.14).r;
           float tipLift = smoothstep(0.0, 0.90, vGrassH);
           vec3 rootCol = diffuseColor.rgb * vec3(0.84, 0.88, 0.74);
           vec3 tipCol = diffuseColor.rgb * mix(vec3(1.02, 1.10, 0.84), vec3(1.15, 1.08, 0.74), bladeVar);
           diffuseColor.rgb = mix(rootCol, tipCol, tipLift);
           roughnessFactor = clamp(0.90 - tipLift * 0.16, 0.70, 0.96);
         }`,
      );
  };

  const group = new T.Group();
  group.name = 'campus-grass-field';
  const capacity = Math.ceil(tileSize / innerStep) ** 2 + Math.ceil(tileSize / outerStep) ** 2;
  function makeTile() {
    const mesh = new T.InstancedMesh(clumpGeo, grassMat, capacity);
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.visible = false;
    mesh.count = 0;
    group.add(mesh);
    return mesh;
  }

  // One mesh registers the shared material with the scene's GI shader pass.
  const spare: T.InstancedMesh[] = [makeTile()];
  const active = new Map<number, T.InstancedMesh>();
  const columns = Math.ceil((maxE - minE) / tileSize);
  const rows = Math.ceil((maxV - minV) / tileSize);
  const tiles = Array.from({ length: columns * rows }, (_, id) => {
    const tx = id % columns;
    const tz = Math.floor(id / columns);
    const [x, z] = locate([minE + 1 + (tx + 0.5) * tileSize, minV + 1 + (tz + 0.5) * tileSize]);
    return { id, tx, tz, center: new T.Vector3(x, grade, z), distanceSq: 0 };
  });
  const pending: typeof tiles = [];
  // Allow for jitter at tile edges and the full range of lawn elevations.
  const radiusSq = (fadeEnd + tileSize * Math.SQRT1_2 + 2) ** 2;
  const indoorRadiusSq = (26 + tileSize * Math.SQRT1_2) ** 2;
  const last = new T.Vector3(Infinity, Infinity, Infinity);
  function update(position: T.Vector3) {
    // Vertex shader collapses all grass blades to 0 area past fadeEnd (46m); skip tiles at high altitude!
    if (position.y > grade + fadeEnd + 2) {
      group.visible = false;
      return;
    }
    group.visible = true;
    const inside602 = Math.abs(position.x) < 4.5 && Math.abs(position.z) < 5.5 && position.y < 3.8;
    const activeRadiusSq = inside602 ? indoorRadiusSq : radiusSq;
    if (last.distanceToSquared(position) > 0.25) {
      last.copy(position);
      pending.length = 0;
      for (const tile of tiles) {
        tile.distanceSq = tile.center.distanceToSquared(position);
        const mesh = active.get(tile.id);
        if (tile.distanceSq <= activeRadiusSq) {
          if (!mesh) pending.push(tile);
        } else if (mesh) {
          active.delete(tile.id);
          mesh.visible = false;
          spare.push(mesh);
        }
      }
      pending.sort((a, b) => b.distanceSq - a.distanceSq);
    }

    // Fill nearest ground first. A teleport must not build an entire lawn in one frame.
    const deadline = performance.now() + 2;
    while (pending.length) {
      const { id, tx, tz } = pending.pop()!;
      const mesh = spare.pop() ?? makeTile();
      mesh.count = 0;
      sampleCells(mesh, tx, tz, innerStep, true);
      sampleCells(mesh, tx, tz, outerStep, false);
      mesh.visible = mesh.count > 0;
      if (mesh.visible) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
        mesh.computeBoundingSphere();
        mesh.boundingSphere!.radius += 0.5; // vertex wind displacement
      }
      active.set(id, mesh);
      if (performance.now() >= deadline) break;
    }
  }
  return { group, update };
}
