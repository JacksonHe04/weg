import * as T from 'three';
import { addBox, addCylinder, addObstacle, addRod, makePaint, seededRandom } from './parts';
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
import { baseConcreteMaterial, facadeMaterial } from './teaching';
import type { ClassroomTextures } from './textures';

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
  ctx.fillStyle = '#8b2f24';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#e7c67f';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, canvas.width - 20, canvas.height - 20);
  ctx.fillStyle = '#fff5dc';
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
  mats: {
    asphalt: T.Material;
    paving: T.Material;
    rock: T.Material;
    coping: T.Material;
    slate: T.Material;
    bronze: T.Material;
    pale: T.Material;
    glass: T.Material;
  },
): CampusNightLights {
  const wall = facadeMaterial(tex);
  const dampBase = baseConcreteMaterial(tex);
  const warmStone = new T.MeshStandardMaterial({
    color: 0xe2dcd0,
    map: tex.exteriorPlaster.map,
    normalMap: tex.exteriorPlaster.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughnessMap: tex.exteriorPlaster.roughnessMap,
    roughness: 0.88,
  });
  warmStone.userData.finish = 'facade';
  const dormFacade = new T.MeshStandardMaterial({
    color: 0xe3e1db,
    map: tex.exteriorPlaster.map,
    normalMap: tex.exteriorPlaster.normalMap,
    normalScale: new T.Vector2(0.42, 0.42),
    roughnessMap: tex.exteriorPlaster.roughnessMap,
    roughness: 0.9,
  });
  dormFacade.userData.finish = 'facade';
  const officeFloorTile = new T.MeshStandardMaterial({
    color: 0xe8e3d9,
    map: tex.officeTile.map,
    normalMap: tex.officeTile.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughnessMap: tex.officeTile.roughnessMap,
    roughness: 0.58,
    metalness: 0.03,
  });
  const dormRoof = makePaint(0x526578, 0.55, 0.22);
  const canteenWall = makePaint(0xd2dbe3, 0.68, 0.12);
  const canteenStripe = makePaint(0x3f6e94, 0.48, 0.18);
  const gateRed = makePaint(0xa3392a, 0.58, 0.08);
  const trackRed = makePaint(0xb6543f, 0.86, 0.02);
  const turfLight = makePaint(0x548b47, 0.92, 0.0);
  const turfDark = makePaint(0x47793d, 0.92, 0.0);
  const whiteLine = makePaint(0xf3f1e9, 0.72, 0.02);
  const canopyWhite = makePaint(0xf4f3ee, 0.56, 0.06, { side: T.DoubleSide });
  const courtTeal = makePaint(0x3f8468, 0.84, 0.02);
  const courtApron = makePaint(0xc26e53, 0.86, 0.02);
  const tableBlue = makePaint(0x275f8c, 0.45, 0.12);
  const solarBlue = makePaint(0x1f3a59, 0.28, 0.48);
  const flagRed = makePaint(0xcc2c24, 0.7, 0.02, { side: T.DoubleSide });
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

  // --- 1. Additional internal & outer roads + plazas ---
  const roadStrip = (pts: PlanPoly, width: number, y: number, mat: T.Material) => {
    const worldPts = pts.map(locate);
    for (const [a, b] of edges(worldPts, false)) {
      patch(g, mat, ribbon(a, b, width), y, 4);
    }
  };

  for (const road of OUTER_ROADS) {
    roadStrip(road.pts, road.width, grade - 0.008, mats.asphalt);
  }
  for (const road of INTERNAL_ROADS) {
    // Central avenue & south road already exist partially; lay all 6 cleanly so north/east/south-entry are complete
    if (road.id === 'inroad-central-ns') continue;
    roadStrip(road.pts, road.width, grade + 0.004, mats.asphalt);
  }
  for (const pz of CAMPUS_PLAZAS) {
    if (pz.id === 'plaza-south-axis') continue;
    patch(g, mats.paving, pz.pts.map(locate), grade + 0.012, 3.6);
  }

  // --- 2. Campus perimeter wall with gate gaps ---
  const perimWorld = CAMPUS_PERIMETER.map(locate);
  const gateCenters = CAMPUS_GATES.map((gt) => ({ pos: locate(gt.pos), clear: Math.max(gt.w, gt.h) * 0.56 }));
  for (const [a, b] of edges(perimWorld)) {
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const nearGate = gateCenters.some((gc) => Math.hypot(mx - gc.pos[0], mz - gc.pos[1]) < gc.clear + 6);
    if (nearGate) continue;
    strip(g, mats.coping, a, b, 0.36, grade + 0.45, 0.9, 0.2);
    strip(g, mats.slate, a, b, 0.14, grade + 1.55, 1.35, 0.05);
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const posts = Math.max(2, Math.floor(len / 8));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const px = a[0] + (b[0] - a[0]) * t;
      const pz = a[1] + (b[1] - a[1]) * t;
      addBox(g, mats.coping, px, grade + 1.15, pz, 0.46, 2.3, 0.46);
    }
  }

  // --- 3. Pond northern creek + Stone Arch Bridge ---
  patch(g, creekWater, creek, grade - 0.19, 4);
  for (const [a, b] of edges(creek)) {
    strip(g, mats.coping, a, b, 0.34, grade - 0.03, 0.16, 0.08);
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
      const slope = (0.85 * Math.PI / br.length) * Math.cos(u * Math.PI);
      const tiltX = Math.atan(slope);
      addBox(bg, mats.rock, 0, archY - 0.16, zLocal, br.width, 0.32, segLen + 0.08, -tiltX, 0, 0);
      for (const side of [-1, 1]) {
        addBox(bg, mats.coping, side * (br.width * 0.5 - 0.14), archY + 0.45, zLocal, 0.22, 0.88, segLen * 0.92, -tiltX, 0, 0);
        if (i % 2 === 0) {
          addBox(bg, mats.pale, side * (br.width * 0.5 - 0.14), archY + 0.52, zLocal, 0.28, 1.05, 0.28);
        }
      }
    }
    // Bridge abutments
    for (const end of [-1, 1]) {
      addBox(bg, mats.slate, 0, -0.05, end * (br.length * 0.48), br.width + 0.4, 0.65, 1.2);
    }
  }

  // --- 4. M1 Completion: North Rotunda Courtyard & Curved East Wing ---
  {
    // Curved East Wing (3 storeys)
    const wingH = 11.4;
    patch(g, mats.coping, m1EastWing, wingH, 3);
    for (const [a, b] of edges(m1EastWing)) {
      strip(g, wall, a, b, 0.42, (wingH + grade) * 0.5, wingH - grade, 0.12);
      strip(g, mats.coping, a, b, 0.86, wingH - 0.16, 0.36, 0.12);
      for (let f = 0; f < 3; f++) {
        const y = f * 3.55 + 1.85;
        strip(g, f % 2 === 0 ? nightWindowMat : mats.glass, a, b, 0.48, y, 1.75, -0.6);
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
    patch(g, mats.coping, rotunda, rotH, 3, innerRotunda);
    for (const [i, [a, b]] of edges(rotunda).entries()) {
      strip(g, wall, a, b, 0.42, (rotH + grade) * 0.5, rotH - grade, 0.1);
      strip(g, mats.coping, a, b, 0.8, rotH - 0.15, 0.34, 0.1);
      if (i % 2 === 0) {
        strip(g, nightWindowMat, a, b, 0.48, 5.4, 1.7, -0.2);
      }
    }
    for (const [a, b] of edges(innerRotunda)) {
      strip(g, mats.coping, a, b, 0.35, rotH - 0.15, 0.35, 0.08);
    }
  }

  // --- 5. Athletics Field (400m Track + Football Pitch + 10-Bay West Grandstand + Flagpole) ---
  {
    const tr = SPORTS_COMPLEX.track;
    const outerTrack = buildRoundedRectOutline(tr.cx, tr.cy, tr.outerW, tr.outerH, tr.outerW * 0.5, tr.deg);
    const innerTrack = buildRoundedRectOutline(tr.cx, tr.cy, tr.pitchW + 4.4, tr.pitchH + 22, (tr.pitchW + 4.4) * 0.5, tr.deg);
    patch(g, trackRed, outerTrack, grade + 0.015, 6);
    patch(g, turfLight, innerTrack, grade + 0.025, 6);

    // Local football pitch markings, stripes & goals
    const fg = placeAtPlan(g, tr.cx, tr.cy, tr.deg, grade + 0.032);
    // Alternating grass stripes along the pitch length (local X = N-S, local Z = W-E)
    const stripes = 12;
    const stripeLen = tr.pitchH / stripes;
    for (let i = 0; i < stripes; i++) {
      if (i % 2 === 0) continue;
      const sx = -tr.pitchH * 0.5 + (i + 0.5) * stripeLen;
      addBox(fg, turfDark, sx, 0.001, 0, stripeLen, 0.008, tr.pitchW);
    }
    // White pitch boundary, halfway line, penalty areas
    const lw = 0.24;
    addBox(fg, whiteLine, -tr.pitchH * 0.5, 0.008, 0, lw, 0.01, tr.pitchW);
    addBox(fg, whiteLine, tr.pitchH * 0.5, 0.008, 0, lw, 0.01, tr.pitchW);
    addBox(fg, whiteLine, 0, 0.008, -tr.pitchW * 0.5, tr.pitchH, 0.01, lw);
    addBox(fg, whiteLine, 0, 0.008, tr.pitchW * 0.5, tr.pitchH, 0.01, lw);
    addBox(fg, whiteLine, 0, 0.008, 0, lw, 0.01, tr.pitchW);
    // Center circle ring
    const ringSegs = 24;
    for (let i = 0; i < ringSegs; i++) {
      const a0 = (i / ringSegs) * Math.PI * 2;
      const a1 = ((i + 1) / ringSegs) * Math.PI * 2;
      const r = 9.15;
      addRod(fg, whiteLine, Math.cos(a0) * r, 0.01, Math.sin(a0) * r, Math.cos(a1) * r, 0.01, Math.sin(a1) * r, 0.11, 5);
    }
    // Penalty boxes & Football goals at north (-X) and south (+X) ends
    for (const end of [-1, 1]) {
      const gx = end * (tr.pitchH * 0.5);
      const px = end * (tr.pitchH * 0.5 - 16.5);
      addBox(fg, whiteLine, px, 0.008, 0, lw, 0.01, 40.3);
      for (const s of [-1, 1]) {
        addBox(fg, whiteLine, end * (tr.pitchH * 0.5 - 8.25), 0.008, s * 20.15, 16.5, 0.01, lw);
      }
      // Goal frame (7.32m wide, 2.44m high)
      const gw = 7.32;
      const gh = 2.44;
      for (const s of [-1, 1]) {
        addCylinder(fg, whiteLine, gx, gh * 0.5, s * (gw * 0.5), 0.07, 0.07, gh, 8);
        addRod(fg, whiteLine, gx, gh, s * (gw * 0.5), gx + end * 1.8, 0.1, s * (gw * 0.5), 0.05, 6);
      }
      addCylinder(fg, whiteLine, gx, gh, 0, 0.07, 0.07, gw + 0.14, 8, Math.PI * 0.5, 0, 0);
    }

    // Track lane white lines (4 concentric ellipses/ovals)
    for (let l = 1; l <= 4; l++) {
      const laneW = tr.outerW - l * 2.5;
      const laneH = tr.outerH - l * 2.5;
      const pts = buildRoundedRectOutline(tr.cx, tr.cy, laneW, laneH, laneW * 0.5, tr.deg);
      for (const [a, b] of edges(pts)) {
        strip(g, whiteLine, a, b, 0.14, grade + 0.022, 0.008);
      }
    }

    // West Grandstand with 10-bay white tensioned-membrane canopy
    const st = SPORTS_COMPLEX.grandstand;
    const sg = placeAtPlan(g, st.cx, st.cy, st.deg, grade);
    // Base podium & 8 stepped concrete tiers facing East (-Z in local space)
    addBox(sg, warmStone, 0, 1.5, 1.5, st.h, 3.0, st.w - 2);
    for (let t = 0; t < 7; t++) {
      const tierY = 0.65 + t * 0.65;
      const tierZ = -st.w * 0.5 + 1.2 + t * 1.35;
      addBox(sg, t % 2 === 0 ? mats.coping : mats.pale, 0, tierY, tierZ, st.h - 2, 0.55, 1.3);
    }
    // Back wall of grandstand
    addBox(sg, wall, 0, 3.6, st.w * 0.5 - 0.6, st.h, 7.2, 0.6);
    // 10-bay tensioned white membrane canopy sails + steel masts
    const bayLen = st.h / st.bays;
    for (let b = 0; b < st.bays; b++) {
      const bx = -st.h * 0.5 + (b + 0.5) * bayLen;
      // Rear mast + forward cantilevered boom
      addCylinder(sg, mats.slate, bx, 5.2, st.w * 0.34, 0.16, 0.22, 10.4, 8);
      addRod(sg, mats.slate, bx, 9.8, st.w * 0.34, bx, 7.2, -st.w * 0.52, 0.12, 6);
      // Two pitched membrane halves forming a sculptural peaked white sail
      addBox(sg, canopyWhite, bx - bayLen * 0.24, 8.2, -0.6, bayLen * 0.5, 0.12, st.w * 0.96, 0.14, 0, 0.16);
      addBox(sg, canopyWhite, bx + bayLen * 0.24, 8.2, -0.6, bayLen * 0.5, 0.12, st.w * 0.96, 0.14, 0, -0.16);
    }

    // East Flagpole & Ceremonial Dais
    const [fx, fz] = locate(SPORTS_COMPLEX.flagpole);
    addBox(g, mats.coping, fx, grade + 0.35, fz, 5.6, 0.7, 5.6);
    addBox(g, mats.pale, fx, grade + 0.78, fz, 3.2, 0.25, 3.2);
    addCylinder(g, mats.pale, fx, grade + 8.4, fz, 0.06, 0.13, 15.2, 10);
    addBox(g, flagRed, fx, grade + 14.9, fz + 1.1, 0.05, 1.4, 2.2);
    addObstacle(fx, fz, 5.8, 5.8, 'flagpole-dais');
  }

  // --- 6. North Basketball Courts (2x2) & South Table Tennis Area (2x4) ---
  {
    const bb = SPORTS_COMPLEX.basketball;
    const bg = placeAtPlan(g, bb.cx, bb.cy, bb.deg, grade + 0.02);
    addBox(bg, courtApron, 0, 0, 0, bb.h, 0.02, bb.w);
    for (let row = 0; row < 2; row++) {
      for (let col = 0; col < 2; col++) {
        const cx = -bb.h * 0.25 + row * (bb.h * 0.5);
        const cz = -bb.w * 0.25 + col * (bb.w * 0.5);
        const ch = 35;
        const cw = 17;
        addBox(bg, courtTeal, cx, 0.014, cz, ch, 0.014, cw);
        // Court outline & center line
        addBox(bg, whiteLine, cx - ch * 0.5, 0.024, cz, 0.14, 0.01, cw);
        addBox(bg, whiteLine, cx + ch * 0.5, 0.024, cz, 0.14, 0.01, cw);
        addBox(bg, whiteLine, cx, 0.024, cz - cw * 0.5, ch, 0.01, 0.14);
        addBox(bg, whiteLine, cx, 0.024, cz + cw * 0.5, ch, 0.01, 0.14);
        addBox(bg, whiteLine, cx, 0.024, cz, 0.14, 0.01, cw);
        // Hoops at both ends of each court
        for (const end of [-1, 1]) {
          const hx = cx + end * (ch * 0.5 + 0.8);
          addCylinder(bg, mats.slate, hx, 1.65, cz, 0.1, 0.12, 3.3, 8);
          addRod(bg, mats.slate, hx, 3.2, cz, hx - end * 1.4, 3.35, cz, 0.08, 6);
          addBox(bg, whiteLine, hx - end * 1.5, 3.35, cz, 0.08, 1.15, 1.8);
          addBox(bg, gateRed, hx - end * 1.85, 3.05, cz, 0.45, 0.06, 0.45);
        }
      }
    }
    // Corner fence posts around basketball courts
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addCylinder(bg, mats.slate, sx * (bb.h * 0.49), 2.1, sz * (bb.w * 0.49), 0.07, 0.07, 4.2, 6);
      }
    }

    const tt = SPORTS_COMPLEX.tableTennis;
    const tg = placeAtPlan(g, tt.cx, tt.cy, tt.deg, grade + 0.02);
    addBox(tg, courtApron, 0, 0, 0, tt.h, 0.02, tt.w);
    addBox(tg, courtTeal, 0, 0.012, 0, tt.h - 4.5, 0.012, tt.w - 4.5);
    const cellX = (tt.h - 8) / 4;
    const cellZ = (tt.w - 8) / 2;
    for (let r = 0; r < 4; r++) {
      for (let col = 0; col < 2; col++) {
        const tx = -(tt.h - 8) * 0.5 + cellX * (r + 0.5);
        const tz = -(tt.w - 8) * 0.5 + cellZ * (col + 0.5);
        addBox(tg, tableBlue, tx, 0.76, tz, 1.55, 0.06, 2.74);
        addBox(tg, whiteLine, tx, 0.85, tz, 1.62, 0.14, 0.04);
        addBox(tg, mats.slate, tx, 0.37, tz - 0.85, 1.1, 0.74, 0.08);
        addBox(tg, mats.slate, tx, 0.37, tz + 0.85, 1.1, 0.74, 0.08);
      }
    }
  }

  // --- 7. Campus Gates (南大门, 北门, 东门) ---
  {
    const southPlaqueMat = new T.MeshStandardMaterial({
      map: makeGatePlaqueTexture('安徽省青阳中学'),
      roughness: 0.48,
      metalness: 0.1,
    });
    for (const gate of CAMPUS_GATES) {
      const gg = placeAtPlan(g, gate.pos[0], gate.pos[1], gate.deg, grade);
      const isSouth = gate.id === 'gate-south';
      const isEast = gate.id === 'gate-east';
      // In local frame: X = N-S (gate.h), Z = E-W (gate.w). For East gate, road passes along Z so span is along X!
      const span = isEast ? gate.h : gate.w;
      const depth = isEast ? gate.w : gate.h;
      const gateH = isSouth ? 7.6 : 5.8;
      const rotGroup = new T.Group();
      if (isEast) rotGroup.rotation.y = Math.PI * 0.5;
      gg.add(rotGroup);

      // Flanking stone piers & guardhouses (leaving wide central roadway open!)
      const pierOffset = span * 0.39;
      for (const s of [-1, 1]) {
        addBox(rotGroup, warmStone, 0, gateH * 0.46, s * pierOffset, depth * 0.62, gateH * 0.92, span * 0.16);
        addBox(rotGroup, gateRed, 0, gateH * 0.94, s * pierOffset, depth * 0.68, 0.42, span * 0.18);
        if (isSouth) {
          // Guard booth flanking pier
          addBox(rotGroup, wall, 0, 1.6, s * (pierOffset + 2.4), 3.6, 3.2, 3.2);
          addBox(rotGroup, nightWindowMat, 1.82, 1.75, s * (pierOffset + 2.4), 0.1, 1.4, 2.2);
        }
      }
      // Overhead ceremonial cantilevered gate beam & roof
      addBox(rotGroup, gateRed, 0, gateH, 0, depth * 0.95, 1.35, span + 2.2);
      addBox(rotGroup, mats.coping, 0, gateH + 0.85, 0, depth * 1.05, 0.36, span + 2.8);
      if (isSouth) {
        // Prominent plaque facing south (+X) and north (-X)
        addBox(rotGroup, southPlaqueMat, depth * 0.49, gateH + 0.05, 0, 0.12, 1.32, 11.4);
        addBox(rotGroup, southPlaqueMat, -depth * 0.49, gateH + 0.05, 0, 0.12, 1.32, 11.4);
      }
    }
  }

  // --- 8. Canteen (食堂) & N1 (Solar Roof) ---
  {
    const c = CANTEEN_BLDG;
    const cg = placeAtPlan(g, c.cx, c.cy, c.deg, grade);
    const ch = 12.6;
    // Main wide-span hall (local X = h = 58m N-S, local Z = w = 53m E-W)
    addBox(cg, canteenWall, 0, ch * 0.5, 0, c.h, ch, c.w);
    addBox(cg, mats.coping, 0, ch + 0.25, 0, c.h + 0.8, 0.5, c.w + 0.8);
    addBox(cg, canteenStripe, 0, ch - 0.8, 0, c.h + 0.4, 0.95, c.w + 0.4);
    addBox(cg, mats.slate, 0, 0.55, 0, c.h + 0.4, 1.1, c.w + 0.4);
    // South entrance canopy (+X) & generous dining windows
    addBox(cg, canteenStripe, c.h * 0.5 + 2.2, 4.4, 0, 4.6, 0.45, 22);
    for (const s of [-9, -3, 3, 9]) {
      addCylinder(cg, mats.coping, c.h * 0.5 + 3.8, 2.2, s, 0.22, 0.26, 4.4, 8);
    }
    for (let f = 0; f < 3; f++) {
      const wy = f * 3.8 + 2.1;
      for (const side of [-1, 1]) {
        addBox(cg, f < 2 ? nightWindowMat : mats.glass, side * (c.h * 0.5 + 0.08), wy, 0, 0.12, 2.1, c.w - 6);
        addBox(cg, f === 0 ? nightWindowMat : mats.glass, 0, wy, side * (c.w * 0.5 + 0.08), c.h - 8, 2.1, 0.12);
      }
    }

    // N1 Building with angled roof solar array
    const n1 = N1_BLDG;
    const ng = placeAtPlan(g, n1.cx, n1.cy, n1.deg, grade);
    const nh = 8.4;
    addBox(ng, dormFacade, 0, nh * 0.5, 0, n1.h, nh, n1.w);
    addBox(ng, mats.coping, 0, nh + 0.2, 0, n1.h + 0.5, 0.4, n1.w + 0.5);
    for (const side of [-1, 1]) {
      addBox(ng, mats.glass, side * (n1.h * 0.5 + 0.08), 4.2, 0, 0.12, 1.9, n1.w - 5);
    }
    // Roof solar panels (5 rows x 10 cols)
    for (let r = 0; r < 5; r++) {
      const rx = -n1.h * 0.38 + r * ((n1.h * 0.76) / 4);
      for (let col = 0; col < 10; col++) {
        const rz = -n1.w * 0.43 + col * ((n1.w * 0.86) / 9);
        addBox(ng, solarBlue, rx, nh + 0.72, rz, 2.5, 0.09, 3.7, 0, 0, 0.26);
      }
    }
  }

  // --- 9. Student Dorms E1–E4 + Dorm Corridors + Teacher Dorm E5 ---
  const buildDormBlock = (b: PlanRectBuilding, isTeacher = false) => {
    const dg = placeAtPlan(g, b.cx, b.cy, b.deg, grade);
    const floorH = 3.35;
    const bh = b.floors * floorH;
    addBox(dg, dormFacade, 0, bh * 0.5, 0, b.h, bh, b.w);
    addBox(dg, dampBase, 0, 0.52, 0, b.h + 0.3, 1.04, b.w + 0.3);
    addBox(dg, dormRoof, 0, bh + 0.55, 0, b.h + 0.8, 1.1, b.w + 0.8);
    // Horizontal balcony bands & alternating warm night-lit dorm windows
    for (let f = 0; f < b.floors; f++) {
      const y = f * floorH;
      addBox(dg, mats.coping, b.h * 0.5 + 0.35, y + 0.95, 0, 0.7, 1.05, b.w - 1.2);
      const bays = isTeacher ? 9 : 11;
      const baySpan = (b.w - 4) / bays;
      for (let i = 0; i < bays; i++) {
        const bz = -(b.w - 4) * 0.5 + (i + 0.5) * baySpan;
        const lit = rng() < 0.45;
        const wMat = lit ? nightWindowMat : mats.glass;
        addBox(dg, wMat, b.h * 0.5 + 0.06, y + 1.95, bz, 0.1, 1.65, baySpan * 0.62);
        addBox(dg, rng() < 0.3 ? nightWindowMat : mats.glass, -(b.h * 0.5 + 0.06), y + 1.95, bz, 0.1, 1.55, baySpan * 0.52);
      }
      // Warm stairwell window on west gable facing the pond & plaza
      addBox(dg, f % 2 === 0 ? nightWindowMat : mats.glass, 0, y + 1.85, b.w * 0.5 + 0.06, 2.4, 1.7, 0.12);
    }
  };

  for (const dorm of STUDENT_DORMS) buildDormBlock(dorm, false);
  buildDormBlock(TEACHER_DORM, true);

  for (const corr of DORM_CORRIDORS) {
    const cg = placeAtPlan(g, corr.cx, corr.cy, corr.deg, grade);
    const ch = corr.floors * 3.35;
    for (let f = 1; f <= corr.floors; f++) {
      addBox(cg, mats.coping, 0, f * 3.35 - 0.15, 0, corr.h, 0.3, corr.w);
    }
    for (const s of [-1, 1]) {
      addBox(cg, mats.pale, 0, ch * 0.5, s * (corr.w * 0.5 - 0.2), corr.h, ch, 0.35);
    }
  }

  // --- 10. Admin Office (办公楼) & Binggong Building (秉公楼) ---
  const buildPolyHall = (poly: PlanPoly, floors: number, bodyMat: T.Material) => {
    const pts = poly.map(locate);
    const h = floors * 3.7;
    patch(g, mats.coping, pts, h, 3);
    for (const [a, b] of edges(pts)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      strip(g, bodyMat, a, b, 0.4, (h + grade) * 0.5, h - grade, 0.12);
      strip(g, dampBase, a, b, 0.52, grade + 0.52, 1.04, 0.12);
      strip(g, mats.coping, a, b, 0.9, h - 0.18, 0.38, 0.12);
      const count = Math.max(1, Math.floor(len / 4.8));
      for (let f = 0; f < floors; f++) {
        const y = f * 3.7 + 1.9;
        strip(g, mats.coping, a, b, 0.54, f * 3.7 + 3.45, 0.16, 0.08);
        for (let j = 0; j < count; j++) {
          const t0 = (j + 0.14) / count;
          const t1 = (j + 0.86) / count;
          const p0: SitePoint = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
          const p1: SitePoint = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
          strip(g, rng() < 0.38 ? nightWindowMat : mats.glass, p0, p1, 0.46, y, 1.8);
        }
      }
    }
  };
  buildPolyHall(ADMIN_OFFICE.poly, ADMIN_OFFICE.floors, warmStone);
  buildPolyHall(BINGGONG_BLDG.poly, BINGGONG_BLDG.floors, wall);
  // Square floor tile entry porches on Admin Office & Binggong Building
  patch(g, officeFloorTile, ADMIN_OFFICE.poly.map(locate), grade + 0.04, 4.0);
  patch(g, officeFloorTile, BINGGONG_BLDG.poly.map(locate), grade + 0.04, 4.0);

  // --- 11. Campus Bike Sheds (lightweight open canopies) ---
  for (const shed of CAMPUS_SHEDS) {
    const sg = placeAtPlan(g, shed.cx, shed.cy, shed.deg, grade);
    addBox(sg, mats.pale, 0, 2.55, 0, shed.h, 0.14, shed.w);
    const posts = Math.max(2, Math.round(Math.max(shed.w, shed.h) / 14));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts - 0.5;
      const px = shed.h > shed.w ? t * (shed.h - 2) : 0;
      const pz = shed.w >= shed.h ? t * (shed.w - 2) : 0;
      addCylinder(sg, mats.slate, px, 1.25, pz, 0.07, 0.08, 2.5, 6);
    }
  }

  // --- 12. Campus Streetlights (night glowing lamp heads across north/east/south/plaza roads) ---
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
    addCylinder(g, mats.bronze, lx, grade + 2.8, lz, 0.054, 0.095, 5.6, 8);
    addCylinder(g, mats.slate, lx, grade + 0.3, lz, 0.13, 0.15, 0.6, 8);
    addBox(g, nightLampMat, lx, grade + 5.72, lz, 0.38, 0.24, 0.68);
    addObstacle(lx, lz, 0.28, 0.28, 'campus-lamp');
  }
  // Scattered courtyard streetlights outside 602 north windows & T1-T2 lawn (stay lit on independent grid during outage!)
  const courtyardWorldLamps: SitePoint[] = [
    [-8.6, -4.4],
    [-8.9, 5.2],
    [-16.4, -14.8],
    [13.4, -2.5],
    [13.4, 14.5],
  ];
  for (const [lx, lz] of courtyardWorldLamps) {
    lampPositions.push([lx, lz]);
    addCylinder(g, mats.bronze, lx, grade + 2.6, lz, 0.05, 0.088, 5.2, 8);
    addCylinder(g, mats.slate, lx, grade + 0.28, lz, 0.12, 0.14, 0.56, 8);
    addBox(g, nightLampMat, lx, grade + 5.3, lz, 0.36, 0.24, 0.62);
    addObstacle(lx, lz, 0.26, 0.26, 'courtyard-lamp');
  }
  // Include the central avenue streetlights so dynamic night pools cover them too
  for (const e of [188.6, 202.74]) {
    for (let s = 353; s < 435; s += 16) {
      lampPositions.push(locate([e, s]));
    }
  }

  // Keep reference to planRotationRad to satisfy strict TS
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
