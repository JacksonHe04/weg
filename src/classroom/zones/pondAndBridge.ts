import * as T from 'three';
import {
  ADMIN_OFFICE,
  BINGGONG_BLDG,
  DORM_CORRIDORS,
  STUDENT_DORMS,
  TEACHER_DORM,
  WATER_FEATURES,
  type PlanPoly,
  type PlanRectBuilding,
} from '../campusPlan';
import type { CampusZoneContext } from '../campusLandmarks3d';
import { addBox, addCylinder, addObstacle, makePaint, seededRandom } from '../parts';
import { plan } from '../plan';
import { bank, creek, edges, grade, jetty, locate, type SitePoint } from '../site';

/**
 * Zone B: Campus pond shoreline, dirty weathered concrete Z-walkway (#017),
 * Yongquan Pond + rockery + carved stone (#042), Zhuangyuan Bridge (#020/#040),
 * Zhixiu Pavilion facing pond with back to Binggong (#045), South Plaza, Admin/Binggong & Dorms E1-E5.
 */
export function buildPondAndBridgeZone(ctx: CampusZoneContext): void {
  const { group: g, tex, pal, nightWindowMat, rng, placeAtPlan, strip, patch, ribbon, makePlaqueTexture } = ctx;
  const {
    wallStucco: wall,
    wallWarmStone: warmStone,
    wallDorm: dormFacade,
    wallDampBase: dampBase,
    wallGateRed: gateRed,
    officeFloorTile,
    dormRoof,
    paving,
    rock,
    cement,
    cementEdge,
    coping,
    slate,
    bronze,
    mullion,
    pale,
    glass,
    woodDeck,
  } = pal;

  // --- 1. Pond Shoreline Coping, Sedge & Creek / Yongquan Basin ---
  const shoreSeed = seededRandom(56374);
  const blades: number[] = [];
  const shade: number[] = [];
  for (const [a, b] of edges(bank)) {
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length;
    const nz = dx / length;
    if (shoreSeed() < 0.61 && a[1] > -110) {
      for (let j = 0; j < 72; j++) {
        const d = 0.24 + shoreSeed() * 0.67;
        const t = shoreSeed();
        const x = a[0] + t * dx + nx * d;
        const z = a[1] + t * dz + nz * d;
        const h = 0.09 + shoreSeed() * 0.308;
        const lean = 0.158 * shoreSeed() - 0.079;
        const w = 0.008 + shoreSeed() * 0.019;
        const y = grade - 0.045;
        blades.push(x - w, y, z + w, x + w, y, z - w, x + lean, y + h, z + lean * 1.76);
        const v = 0.24 + shoreSeed() * 0.5;
        shade.push(0.2, 0.26, 0.2, 0.18, 0.22, 0.14, v * 1.47, v * 1.5, v * 0.72);
        if (j % 24 === 0) addCylinder(g, rock, x, y + 0.034, z, 0.085, 0.16, 0.143, 7, 0.12, lean * 20, 0.27);
      }
    }
    strip(slate, a, b, 0.33, grade - 0.32, 0.54, 0.07);
    strip(coping, a, b, 0.425, grade - 0.028, 0.131, 0.08);
  }
  const sedge = new T.BufferGeometry();
  sedge.setAttribute('position', new T.Float32BufferAttribute(blades, 3));
  sedge.setAttribute('color', new T.Float32BufferAttribute(shade, 3));
  sedge.computeVertexNormals();
  g.add(new T.Mesh(sedge, makePaint(0x94a250, 0.91, 0, { side: T.DoubleSide })));

  // Yongquan Pond / Creek coping + under-bridge channel link
  for (const [a, b] of edges(creek)) {
    strip(slate, a, b, 0.32, grade - 0.28, 0.52, 0.08);
    strip(coping, a, b, 0.4, grade - 0.02, 0.16, 0.08);
  }
  // Under-bridge dark basin water connector between main pond & Yongquan Pond
  const creekWater = makePaint(0x285552, 0.16, 0.25);
  strip(creekWater, locate([278.0, 354.8]), locate([278.0, 359.0]), 7.2, grade - 0.21, 0.04, 0.5);

  // --- 2. Dirty Weathered Concrete Z-Walkway over Pond (#017, NO wood deck) ---
  for (const [a, b] of jetty) {
    // Concrete piers / damp base footings rising out of the pond
    strip(dampBase, a, b, 2.52, grade - 0.17, 0.3, 2.48);
    // Dirty weathered concrete walkway deck
    strip(cement, a, b, 2.32, grade + 0.008, 0.1, 2.3);
    // Raised weathered concrete edge curbs
    for (const [p, q] of edges(ribbon(a, b, 2.36)).filter((_, i) => i % 2 === 0)) {
      strip(cementEdge, p, q, 0.15, grade + 0.078, 0.14);
    }
    // Concrete corner bollards & weathered submerged pier pilings
    const [ax, az] = a;
    const [bx, bz] = b;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (const s of [-1, 1]) {
      addBox(g, dampBase, ax + nx * s * 1.12, grade + 0.24, az + nz * s * 1.12, 0.14, 0.42, 0.14);
      addBox(g, dampBase, bx + nx * s * 1.12, grade + 0.24, bz + nz * s * 1.12, 0.14, 0.42, 0.14);
    }
  }

  // --- 3. Yongquan Pond Rockery & Carved Stone Tablet ("涌泉池", #042) ---
  {
    const [rx, rz] = locate(WATER_FEATURES.yongquanPond.rockery);
    // Multi-boulder rockery island inside Yongquan Pond
    addBox(g, dampBase, rx, grade - 0.15, rz, 4.2, 0.45, 3.6, 0, 0.3, 0);
    addCylinder(g, slate, rx - 0.6, grade + 0.38, rz + 0.3, 0.9, 1.35, 1.15, 7, 0.08, 0.4, 0.12);
    addCylinder(g, rock, rx + 0.7, grade + 0.52, rz - 0.4, 0.65, 1.1, 1.45, 6, -0.1, 1.1, 0.08);
    addCylinder(g, slate, rx + 0.1, grade + 0.95, rz + 0.1, 0.45, 0.85, 0.95, 7, 0.05, -0.5, -0.1);

    // Carved boulder monument on SE bank of Yongquan Pond ("涌泉池", #042)
    const tabletTex = makePlaqueTexture('涌泉池', { bg: '#4d463c', fg: '#b83228', border: '#5c5347', fontSize: 84 });
    const tabletMat = new T.MeshStandardMaterial({
      map: tabletTex,
      bumpMap: tabletTex,
      bumpScale: 0.03,
      roughness: 0.88,
      metalness: 0.02,
    });
    const st = WATER_FEATURES.yongquanPond.stoneTablet;
    const sg = placeAtPlan(st[0], st[1], WATER_FEATURES.yongquanPond.stoneDeg, grade);
    addBox(sg, dampBase, 0, 0.14, 0, 1.35, 0.28, 2.35);
    addCylinder(sg, slate, 0, 0.78, 0, 0.48, 0.68, 1.28, 7, 0, 0, 0.08);
    // Engraved south-facing front panel (+X local faces south toward Zhuangyuan Bridge)
    addBox(sg, tabletMat, 0.42, 0.78, 0, 0.08, 0.72, 1.45, 0, 0, -0.16);
    addObstacle(locate(st)[0], locate(st)[1], 1.6, 2.2, 'yongquan-stone');
  }

  // --- 4. Zhuangyuan Arch Bridge (状元桥, #020 / #040 / #041) ---
  {
    const br = WATER_FEATURES.archBridgeSpec;
    const bg = placeAtPlan(br.cx, br.cy, br.deg, grade);
    const segs = 11;
    const segLen = br.length / segs;
    for (let i = 0; i < segs; i++) {
      const u = (i + 0.5) / segs;
      const zLocal = (u - 0.5) * br.length;
      const archY = 0.1 + 0.85 * Math.sin(u * Math.PI);
      const slope = ((0.85 * Math.PI) / br.length) * Math.cos(u * Math.PI);
      const tiltX = Math.atan(slope);
      addBox(bg, rock, 0, archY - 0.16, zLocal, br.width, 0.32, segLen + 0.08, -tiltX, 0, 0);
      addBox(bg, dampBase, 0, archY - 0.34, zLocal, br.width + 0.14, 0.14, segLen + 0.04, -tiltX, 0, 0);
      for (const side of [-1, 1]) {
        const sx = side * (br.width * 0.5 - 0.15);
        addBox(bg, rock, sx, archY + 0.1, zLocal, 0.28, 0.2, segLen + 0.04, -tiltX, 0, 0);
        addBox(bg, coping, sx, archY + 0.84, zLocal, 0.22, 0.14, segLen + 0.05, -tiltX, 0, 0);
        addBox(bg, pale, sx, archY + 0.48, zLocal, 0.14, 0.56, segLen * 0.72, -tiltX, 0, 0);
        if (i % 2 === 0) {
          addBox(bg, rock, sx, archY + 0.52, zLocal, 0.3, 1.06, 0.3);
          addBox(bg, coping, sx, archY + 1.09, zLocal, 0.36, 0.1, 0.36);
        }
      }
    }
    for (const end of [-1, 1]) {
      addBox(bg, dampBase, 0, -0.08, end * (br.length * 0.49), br.width + 0.55, 0.72, 1.45);
      addBox(bg, coping, 0, 0.12, end * (br.length * 0.54), br.width + 0.2, 0.12, 0.7);
    }
  }

  // --- 5. Zhixiu Pavilion (执秀亭, SE pond bank; front faces NW pond, back faces SE toward Binggong #045) ---
  {
    const zp = WATER_FEATURES.zhixiuPavilion;
    const pg = placeAtPlan(zp.cx, zp.cy, zp.deg, grade);
    const r = zp.radius;
    // Octagonal stone plinth & stepped base
    addCylinder(pg, dampBase, 0, 0.2, 0, r + 0.55, r + 0.7, 0.42, 8);
    addCylinder(pg, coping, 0, 0.48, 0, r + 0.2, r + 0.3, 0.16, 8);
    // 6 dark-red timber columns around perimeter (open front on +X/+Z toward NW pond; rear screen/bench toward SE Binggong)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const cx = Math.cos(a) * (r - 0.35);
      const cz = Math.sin(a) * (r - 0.35);
      addCylinder(pg, rock, cx, 0.66, cz, 0.22, 0.24, 0.24, 8);
      addCylinder(pg, gateRed, cx, 2.25, cz, 0.13, 0.15, 3.05, 10);
    }
    // Perimeter stone/wood benches on the rear/side bays (facing NW pond)
    for (let i = 1; i <= 4; i++) {
      const a0 = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const a1 = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6;
      const mx = (Math.cos(a0) + Math.cos(a1)) * 0.5 * (r - 0.42);
      const mz = (Math.sin(a0) + Math.sin(a1)) * 0.5 * (r - 0.42);
      addBox(pg, woodDeck, mx, 0.96, mz, 0.44, 0.08, r * 0.88, 0, -(a0 + a1) * 0.5, 0);
    }
    // Two-tier traditional upturned dark-slate eaves roof + finial
    addCylinder(pg, gateRed, 0, 3.85, 0, r + 0.25, r + 0.25, 0.28, 6);
    addCylinder(pg, slate, 0, 4.35, 0, 1.4, r + 1.05, 0.95, 6);
    addCylinder(pg, slate, 0, 5.1, 0, 0.18, 1.65, 0.72, 6);
    addCylinder(pg, bronze, 0, 5.62, 0, 0.06, 0.16, 0.38, 8);
    // Plaque ("执秀亭") on front lintel facing NW toward pond
    const pavilionPlaque = makePlaqueTexture('执秀亭', { bg: '#3e231c', fg: '#f4df9e', border: '#c59d4a', fontSize: 78 });
    const pMat = new T.MeshStandardMaterial({ map: pavilionPlaque, roughness: 0.72, metalness: 0.08 });
    addBox(pg, pMat, r - 0.15, 3.62, 0, 0.08, 0.54, 1.55);
    const [wx, wz] = locate([zp.cx, zp.cy]);
    addObstacle(wx, wz, r * 1.9, r * 1.9, 'zhixiu-pavilion');
  }

  // --- 6. South Ceremonial Plaza, Granite Benches & Stone Screen Wall (石刻影壁) ---
  const plaza = plan.plaza.map(locate);
  for (const e of [223.37, 266.51]) {
    for (const s of [408, 420, 433]) {
      const [x, z] = locate([e, s]);
      for (const d of [-0.58, 0.58]) {
        addBox(g, dampBase, x + d, grade + 0.04, z, 0.2, 0.08, 0.58);
        addBox(g, rock, x + d, grade + 0.23, z, 0.14, 0.4, 0.52);
      }
      for (let i = -2; i <= 2; i++) addBox(g, woodDeck, x, grade + 0.459, z + i * 0.098, 1.73, 0.063, 0.087);
      addObstacle(x, z, 1.73, 0.53, 'granite-bench');
    }
  }
  patch(paving, plaza, grade + 0.021, 3.64);
  const mapLine = (a: SitePoint, b: SitePoint, w: number) => strip(slate, locate(a), locate(b), w, grade + 0.024, 0.012);
  for (const e of [220.65, 229.89, 245.21, 260.55, 269.71]) mapLine([e, 402.75], [e, 439.61], 0.14);
  for (const s of [403.2, 412.53, 426.4, 439.17]) {
    for (const d of [0, 0.48]) mapLine([220.62, s + d], [269.72, s + d], 0.22);
  }
  const [mx, mz] = locate([245.21, 414.89]);
  const screen = new T.Group();
  screen.position.set(mx, grade + 0.03, mz);
  screen.rotation.y = Math.PI + (plan.t1[2] * Math.PI) / 180;
  addBox(screen, dampBase, 0, 0.157, 0, 2.6, 0.31, 22);
  addBox(screen, slate, 0, 0.514, 0, 1.43, 0.476, 21.12);
  addBox(screen, rock, 0, 1.898, 0, 0.91, 2.56, 20.56);
  addBox(screen, slate, 0, 3.18, 0, 1.29, 0.237, 21.17);
  addBox(screen, pale, 0, 3.349, 0, 1.48, 0.129, 21.45);
  for (let k = -5; k <= 5; k++) addBox(screen, slate, 0, 1.92, k * 2.03, 1.026, 2.34, 0.066);
  addBox(
    screen,
    new T.MeshStandardMaterial({
      map: tex.campusSigns[2],
      bumpMap: tex.campusSigns[2],
      bumpScale: 0.055,
      roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
      roughness: 0.84,
      metalness: 0.02,
    }),
    -0.545,
    1.928,
    0,
    0.12,
    2.21,
    13.42,
  );
  for (const s of [-1, 1]) {
    addBox(screen, pale, 0, 1.983, s * 10.283, 1.24, 3.317, 0.61);
    addBox(screen, dampBase, 0, 0.42, s * 10.283, 1.38, 0.84, 0.74);
    addBox(screen, slate, 0, 3.598, s * 10.283, 1.443, 0.22, 0.82);
  }
  g.add(screen);

  // --- 7. Student Dorms E1–E4 + Dorm Corridors + Teacher Dorm E5 ---
  const buildDormBlock = (b: PlanRectBuilding, isTeacher = false) => {
    const dg = placeAtPlan(b.cx, b.cy, b.deg, grade);
    const floorH = 3.35;
    const bh = b.floors * floorH;
    addBox(dg, dormFacade, 0, bh * 0.5, 0, b.h, bh, b.w);
    addBox(dg, dampBase, 0, 0.54, 0, b.h + 0.34, 1.08, b.w + 0.34);
    addBox(dg, rock, 0, 1.12, 0, b.h + 0.42, 0.09, b.w + 0.42);
    addBox(dg, coping, 0, bh + 0.08, 0, b.h + 0.58, 0.24, b.w + 0.58);
    addBox(dg, dormRoof, 0, bh + 0.62, 0, b.h + 0.9, 0.95, b.w + 0.9);
    const bays = isTeacher ? 9 : 11;
    const baySpan = (b.w - 4) / bays;
    for (let i = 0; i <= bays; i += 2) {
      const fz = -(b.w - 4) * 0.5 + i * baySpan;
      addBox(dg, coping, b.h * 0.5 + 0.36, bh * 0.5, fz, 0.72, bh, 0.22);
      addBox(dg, coping, -(b.h * 0.5 + 0.14), bh * 0.5, fz, 0.28, bh, 0.28);
    }
    for (let f = 0; f < b.floors; f++) {
      const y = f * floorH;
      addBox(dg, coping, b.h * 0.5 + 0.35, y + 0.92, 0, 0.72, 0.96, b.w - 1.0);
      addBox(dg, slate, b.h * 0.5 + 0.72, y + 1.42, 0, 0.08, 0.07, b.w - 1.0);
      addBox(dg, mullion, b.h * 0.5 + 0.7, y + 1.62, 0, 0.045, 0.045, b.w - 1.0);
      addBox(dg, coping, -(b.h * 0.5 + 0.12), y + floorH - 0.14, 0, 0.28, 0.16, b.w + 0.2);
      for (let i = 0; i < bays; i++) {
        const bz = -(b.w - 4) * 0.5 + (i + 0.5) * baySpan;
        const lit = rng() < 0.45;
        const wMat = lit ? nightWindowMat : glass;
        addBox(dg, wMat, b.h * 0.5 + 0.06, y + 1.95, bz, 0.1, 1.65, baySpan * 0.62);
        addBox(dg, rng() < 0.3 ? nightWindowMat : glass, -(b.h * 0.5 + 0.06), y + 1.95, bz, 0.1, 1.55, baySpan * 0.52);
        addBox(dg, pale, -(b.h * 0.5 + 0.14), y + 1.14, bz, 0.2, 0.1, baySpan * 0.58);
      }
      addBox(dg, f % 2 === 0 ? nightWindowMat : glass, 0, y + 1.85, b.w * 0.5 + 0.06, 2.4, 1.7, 0.12);
      addBox(dg, pale, 0, y + 0.96, b.w * 0.5 + 0.14, 2.6, 0.1, 0.22);
    }
  };
  for (const dorm of STUDENT_DORMS) buildDormBlock(dorm, false);
  buildDormBlock(TEACHER_DORM, true);

  for (const corr of DORM_CORRIDORS) {
    const cg = placeAtPlan(corr.cx, corr.cy, corr.deg, grade);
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

  // --- 8. Admin Office (办公楼) & Binggong Building (秉公楼) ---
  const buildPolyHall = (poly: PlanPoly, floors: number, bodyMat: T.Material) => {
    const pts = poly.map(locate);
    const h = floors * 3.7;
    patch(coping, pts, h, 3);
    for (const [a, b] of edges(pts)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      strip(bodyMat, a, b, 0.4, (h + grade) * 0.5, h - grade, 0.12);
      strip(dampBase, a, b, 0.54, grade + 0.54, 1.08, 0.14);
      strip(rock, a, b, 0.6, grade + 1.1, 0.09, 0.14);
      strip(coping, a, b, 0.92, h - 0.18, 0.38, 0.12);
      strip(slate, a, b, 0.98, h + 0.04, 0.08, 0.14);
      addBox(g, pale, a[0], (h + grade) * 0.5, a[1], 0.52, h - grade, 0.52);
      const count = Math.max(1, Math.floor(len / 4.8));
      for (let f = 0; f < floors; f++) {
        const y = f * 3.7 + 1.9;
        strip(coping, a, b, 0.56, f * 3.7 + 3.45, 0.16, 0.08);
        for (let j = 0; j < count; j++) {
          const t0 = (j + 0.14) / count;
          const t1 = (j + 0.86) / count;
          const p0: SitePoint = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
          const p1: SitePoint = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
          strip(rng() < 0.38 ? nightWindowMat : glass, p0, p1, 0.46, y, 1.8);
          strip(pale, p0, p1, 0.58, y - 0.94, 0.11, 0.1);
          strip(bronze, p0, p1, 0.49, y + 0.32, 0.05);
        }
      }
    }
  };
  buildPolyHall(ADMIN_OFFICE.poly, ADMIN_OFFICE.floors, warmStone);
  buildPolyHall(BINGGONG_BLDG.poly, BINGGONG_BLDG.floors, wall);
  patch(officeFloorTile, ADMIN_OFFICE.poly.map(locate), grade + 0.04, 4.0);
  patch(officeFloorTile, BINGGONG_BLDG.poly.map(locate), grade + 0.04, 4.0);
}
