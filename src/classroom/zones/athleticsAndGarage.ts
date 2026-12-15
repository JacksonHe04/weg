import * as T from 'three';
import { SPORTS_COMPLEX, UNDERGROUND_GARAGE } from '../campusPlan';
import type { CampusZoneContext } from '../campusLandmarks3d';
import { addBox, addCylinder, addObstacle, addRod, makePaint } from '../parts';
import { edges, grade, locate, siteLevel } from '../site';

/**
 * Zone D: Athletics track & football pitch, west grandstand + north concrete apron/columns (#109/#129),
 * athletics east/south gates (#077/#103), E-W north basketball (green) + ping-pong (red) (#103),
 * south basketball + 2 side-by-side badminton courts (#043), and SE 2:1 scooter shed + underground garage (#018/#027/#044/#085/#138).
 */
export function buildAthleticsAndGarageZone(ctx: CampusZoneContext): void {
  const { group: g, pal, placeAtPlan, strip, patch, buildRoundedRectOutline } = ctx;
  const {
    wallStucco: wall,
    wallWarmStone: warmStone,
    wallDampBase: dampBase,
    wallGateRed: gateRed,
    dormRoof,
    paving,
    asphalt,
    cement,
    trackRed,
    turfLight,
    turfDark,
    lineWhite,
    lineYellow,
    canopyWhite,
    courtTeal,
    courtApron,
    tableBlue,
    flagRed,
    rock,
    coping,
    slate,
    mullion,
    fenceIron,
    pale,
  } = pal;

  const buildBasketballCourt = (parent: T.Group, cx: number, cz: number, lengthX: number, widthZ: number) => {
    addBox(parent, courtTeal, cx, 0.014, cz, lengthX, 0.014, widthZ);
    // Outer boundary & center line
    addBox(parent, lineWhite, cx - lengthX * 0.5, 0.025, cz, 0.14, 0.01, widthZ);
    addBox(parent, lineWhite, cx + lengthX * 0.5, 0.025, cz, 0.14, 0.01, widthZ);
    addBox(parent, lineWhite, cx, 0.025, cz - widthZ * 0.5, lengthX, 0.01, 0.14);
    addBox(parent, lineWhite, cx, 0.025, cz + widthZ * 0.5, lengthX, 0.01, 0.14);
    addBox(parent, lineWhite, cx, 0.025, cz, 0.14, 0.01, widthZ);
    for (const end of [-1, 1]) {
      const kx = cx + end * (lengthX * 0.5 - 2.9);
      addBox(parent, lineWhite, cx + end * (lengthX * 0.5 - 5.8), 0.025, cz, 0.12, 0.01, 4.9);
      for (const ks of [-1, 1]) {
        addBox(parent, lineWhite, kx, 0.025, cz + ks * 2.45, 5.8, 0.01, 0.12);
      }
      const hx = cx + end * (lengthX * 0.5 + 0.75);
      addBox(parent, dampBase, hx, 0.16, cz, 0.42, 0.32, 0.42);
      addCylinder(parent, fenceIron, hx, 1.65, cz, 0.1, 0.12, 3.3, 8);
      addRod(parent, fenceIron, hx, 3.2, cz, hx - end * 1.4, 3.35, cz, 0.08, 6);
      addBox(parent, mullion, hx - end * 1.46, 3.35, cz, 0.05, 1.22, 1.84);
      addBox(parent, lineWhite, hx - end * 1.5, 3.35, cz, 0.06, 1.1, 1.72);
      addBox(parent, gateRed, hx - end * 1.85, 3.05, cz, 0.45, 0.06, 0.45);
    }
  };

  // --- 1. Athletics Field (400m EPDM Track + Dual-Tone Turf + West Grandstand + North Apron & Columns) ---
  {
    const tr = SPORTS_COMPLEX.track;
    const outerTrack = buildRoundedRectOutline(tr.cx, tr.cy, tr.outerW, tr.outerH, tr.outerW * 0.5, tr.deg);
    const innerTrack = buildRoundedRectOutline(
      tr.cx,
      tr.cy,
      tr.pitchW + 4.4,
      tr.pitchH + 22,
      (tr.pitchW + 4.4) * 0.5,
      tr.deg,
    );
    patch(trackRed, outerTrack, grade + 0.015, 6);
    patch(turfLight, innerTrack, grade + 0.025, 6);

    for (const [a, b] of edges(outerTrack)) strip(coping, a, b, 0.32, grade + 0.025, 0.06, 0.08);
    for (const [a, b] of edges(innerTrack)) strip(rock, a, b, 0.24, grade + 0.032, 0.055, 0.06);

    const fg = placeAtPlan(tr.cx, tr.cy, tr.deg, grade + 0.032);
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
    for (let l = 1; l <= 4; l++) {
      const laneW = tr.outerW - l * 2.5;
      const laneH = tr.outerH - l * 2.5;
      const pts = buildRoundedRectOutline(tr.cx, tr.cy, laneW, laneH, laneW * 0.5, tr.deg);
      for (const [a, b] of edges(pts)) strip(lineWhite, a, b, 0.14, grade + 0.022, 0.008);
    }

    // West Grandstand
    const st = SPORTS_COMPLEX.grandstand;
    const sg = placeAtPlan(st.cx, st.cy, st.deg, grade);
    addBox(sg, warmStone, 0, 1.5, 1.5, st.h, 3.0, st.w - 2);
    addBox(sg, dampBase, 0, 0.52, 1.5, st.h + 0.28, 1.04, st.w - 1.72);
    for (let t = 0; t < 7; t++) {
      const tierY = 0.65 + t * 0.65;
      const tierZ = -st.w * 0.5 + 1.2 + t * 1.35;
      addBox(sg, t % 2 === 0 ? coping : pale, 0, tierY, tierZ, st.h - 2, 0.55, 1.3);
      addBox(sg, slate, 0, tierY + 0.28, tierZ - 0.62, st.h - 2, 0.045, 0.09);
    }
    addBox(sg, dampBase, 0, 0.46, -st.w * 0.5 + 0.35, st.h, 0.92, 0.28);
    addBox(sg, mullion, 0, 1.08, -st.w * 0.5 + 0.35, st.h, 0.05, 0.06);
    addBox(sg, wall, 0, 3.6, st.w * 0.5 - 0.6, st.h, 7.2, 0.6);
    addBox(sg, dampBase, 0, 0.55, st.w * 0.5 - 0.6, st.h + 0.16, 1.1, 0.72);
    addBox(sg, coping, 0, 7.35, st.w * 0.5 - 0.6, st.h + 0.3, 0.32, 0.85);
    const bayLen = st.h / st.bays;
    for (let b = 0; b < st.bays; b++) {
      const bx = -st.h * 0.5 + (b + 0.5) * bayLen;
      addBox(sg, dampBase, bx, 0.45, st.w * 0.34, 0.72, 0.9, 0.72);
      addCylinder(sg, fenceIron, bx, 5.2, st.w * 0.34, 0.16, 0.22, 10.4, 8);
      addRod(sg, fenceIron, bx, 9.8, st.w * 0.34, bx, 7.2, -st.w * 0.52, 0.12, 6);
      addRod(sg, mullion, bx, 9.6, st.w * 0.34, bx, 6.2, st.w * 0.48, 0.06, 6);
      addBox(sg, canopyWhite, bx - bayLen * 0.24, 8.2, -0.6, bayLen * 0.5, 0.12, st.w * 0.96, 0.14, 0, 0.16);
      addBox(sg, canopyWhite, bx + bayLen * 0.24, 8.2, -0.6, bayLen * 0.5, 0.12, st.w * 0.96, 0.14, 0, -0.16);
      addBox(sg, mullion, bx, 8.64, -0.6, 0.14, 0.14, st.w * 0.98, 0.14, 0, 0);
    }

    // West Grandstand North Concrete Apron + Columns (#109 / #112 / #129; grass lies north of this apron)
    const na = SPORTS_COMPLEX.grandstandNorthApron;
    const nag = placeAtPlan(na.cx, na.cy, na.deg, grade);
    addBox(nag, cement, 0, 0.02, 0, na.h, 0.05, na.w);
    addBox(nag, rock, -na.h * 0.5, 0.05, 0, 0.24, 0.1, na.w);
    for (const px of [-4.2, 0.8, 5.2]) {
      for (const pz of [-na.w * 0.38, na.w * 0.28]) {
        addBox(nag, dampBase, px, 0.3, pz, 0.62, 0.6, 0.62);
        addBox(nag, wall, px, 2.0, pz, 0.48, 3.4, 0.48);
        addBox(nag, coping, px, 3.76, pz, 0.6, 0.16, 0.6);
      }
    }

    // Small practice football goal net on north edge of field (#129)
    const pg = SPORTS_COMPLEX.northPracticeGoal;
    const ngg = placeAtPlan(pg.cx, pg.cy, pg.deg, grade + 0.02);
    const smallW = 3.2;
    const smallH = 1.85;
    for (const s of [-1, 1]) {
      addCylinder(ngg, lineWhite, 0, smallH * 0.5, s * (smallW * 0.5), 0.04, 0.04, smallH, 8);
      addRod(ngg, lineWhite, 0, smallH, s * (smallW * 0.5), -1.1, 0.06, s * (smallW * 0.5), 0.03, 6);
    }
    addCylinder(ngg, lineWhite, 0, smallH, 0, 0.04, 0.04, smallW + 0.08, 8, Math.PI * 0.5, 0, 0);

    // East Flagpole & Ceremonial Dais
    const [fx, fz] = locate(SPORTS_COMPLEX.flagpole);
    addBox(g, dampBase, fx, grade + 0.2, fz, 6.2, 0.4, 6.2);
    addBox(g, coping, fx, grade + 0.52, fz, 5.4, 0.38, 5.4);
    addBox(g, rock, fx, grade + 0.82, fz, 3.2, 0.26, 3.2);
    addCylinder(g, slate, fx, grade + 1.05, fz, 0.26, 0.34, 0.28, 10);
    addCylinder(g, mullion, fx, grade + 8.4, fz, 0.06, 0.13, 15.2, 10);
    addBox(g, flagRed, fx, grade + 14.9, fz + 1.1, 0.05, 1.4, 2.2);
    addObstacle(fx, fz, 5.8, 5.8, 'flagpole-dais');
  }

  // --- 2. Athletics East Gate (操场东门), South Gate (操场南门 #077), and Enclosure Fence ---
  {
    const eg = SPORTS_COMPLEX.eastGate;
    const eastGateGroup = placeAtPlan(eg.cx, eg.cy, eg.deg, grade);
    for (const s of [-1, 1]) {
      addBox(eastGateGroup, dampBase, s * (eg.w * 0.5 + 0.35), 0.35, 0, 0.7, 0.7, 0.7);
      addBox(eastGateGroup, warmStone, s * (eg.w * 0.5 + 0.35), 1.6, 0, 0.56, 2.4, 0.56);
      addBox(eastGateGroup, coping, s * (eg.w * 0.5 + 0.35), 2.86, 0, 0.68, 0.14, 0.68);
    }
    addBox(eastGateGroup, gateRed, 0, 2.95, 0, eg.w + 1.4, 0.48, 0.52);
    // Paved east-west entry passage from East Gate toward track flagpole
    patch(paving, [locate([222.0, 146.8]), locate([176.5, 146.8]), locate([176.5, 153.2]), locate([222.0, 153.2])], grade + 0.016, 2.4);

    // Athletics South Gate (#077)
    const sgSpec = SPORTS_COMPLEX.southGate;
    const southGateGroup = placeAtPlan(sgSpec.cx, sgSpec.cy, sgSpec.deg, grade);
    for (const s of [-1, 1]) {
      addBox(southGateGroup, dampBase, 0, 0.35, s * (sgSpec.w * 0.5 + 0.35), 0.7, 0.7, 0.7);
      addBox(southGateGroup, warmStone, 0, 1.55, s * (sgSpec.w * 0.5 + 0.35), 0.56, 2.3, 0.56);
      addBox(southGateGroup, coping, 0, 2.78, s * (sgSpec.w * 0.5 + 0.35), 0.68, 0.14, 0.68);
    }
    addBox(southGateGroup, gateRed, 0, 2.88, 0, 0.52, 0.45, sgSpec.w + 1.4);

    // Perimeter fence segments framing courts & track (strictly NO fence between basketballNorth & tableTennis!)
    const fenceSegments: readonly [readonly [number, number], readonly [number, number]][] = [
      [[176.8, 59.5], [176.8, 145.5]],
      [[176.8, 154.5], [176.8, 212.0]],
      [[221.4, 59.5], [221.4, 146.5]],
      [[221.4, 153.5], [221.4, 192.0]],
      [[176.8, 59.5], [221.4, 59.5]],
      [[176.8, 145.5], [221.4, 145.5]],
      [[176.8, 154.5], [221.4, 154.5]],
    ];
    for (const [pa, pb] of fenceSegments) {
      const wa = locate(pa);
      const wb = locate(pb);
      strip(fenceIron, wa, wb, 0.06, grade + 0.08, 0.16);
      strip(fenceIron, wa, wb, 0.05, grade + 1.85, 0.06);
      strip(fenceIron, wa, wb, 0.05, grade + 3.6, 0.06);
      const dist = Math.hypot(wb[0] - wa[0], wb[1] - wa[1]);
      const posts = Math.max(2, Math.round(dist / 3.5));
      for (let i = 0; i <= posts; i++) {
        const t = i / posts;
        addCylinder(g, fenceIron, wa[0] + (wb[0] - wa[0]) * t, grade + 1.85, wa[1] + (wb[1] - wa[1]) * t, 0.045, 0.045, 3.7, 6);
      }
    }
  }

  // --- 3. North of East Gate: East-West Green Basketball & Red Table Tennis (NO railing between!) (#103) ---
  {
    const bbn = SPORTS_COMPLEX.basketballNorth;
    const bgN = placeAtPlan(bbn.cx, bbn.cy, bbn.deg, grade + 0.02);
    addBox(bgN, courtTeal, 0, 0, 0, bbn.h, 0.02, bbn.w);
    // 2 standard basketball courts stacked N-S inside green zone
    for (const row of [-1, 1]) {
      buildBasketballCourt(bgN, row * 20.5, 0, 32, 17);
    }

    const tt = SPORTS_COMPLEX.tableTennis;
    const tg = placeAtPlan(tt.cx, tt.cy, tt.deg, grade + 0.02);
    // Red terracotta ping-pong surface flush with green basketball zone on its west (-Z) edge
    addBox(tg, courtApron, 0, 0, 0, tt.h, 0.02, tt.w);
    // Concrete curb ONLY on North, South, East edges (NO barrier on West edge touching basketball!)
    addBox(tg, rock, -tt.h * 0.5, 0.04, 0, 0.24, 0.1, tt.w);
    addBox(tg, rock, tt.h * 0.5, 0.04, 0, 0.24, 0.1, tt.w);
    addBox(tg, rock, 0, 0.04, -tt.w * 0.5, tt.h, 0.1, 0.24);
    // 2 columns x 6 rows = 12 outdoor ping-pong tables spanning full 85m N-S length
    const rows = 6;
    const cols = 2;
    const cellX = (tt.h - 10) / rows;
    const cellZ = (tt.w - 5) / cols;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const tx = -(tt.h - 10) * 0.5 + cellX * (r + 0.5);
        const tz = -(tt.w - 5) * 0.5 + cellZ * (col + 0.5);
        addBox(tg, tableBlue, tx, 0.76, tz, 1.55, 0.06, 2.74);
        addBox(tg, lineWhite, tx, 0.793, tz, 1.56, 0.008, 0.03);
        addBox(tg, lineWhite, tx, 0.85, tz, 1.62, 0.14, 0.04);
        addBox(tg, rock, tx, 0.37, tz - 0.85, 1.1, 0.74, 0.12);
        addBox(tg, rock, tx, 0.37, tz + 0.85, 1.1, 0.74, 0.12);
      }
    }
  }

  // --- 4. South of East Gate: South Basketball Courts + 2 Side-by-Side Badminton Courts (#043) ---
  {
    const bbs = SPORTS_COMPLEX.basketballSouth;
    const bgS = placeAtPlan(bbs.cx, bbs.cy, bbs.deg, grade + 0.02);
    addBox(bgS, courtApron, 0, -0.005, 0, bbs.h, 0.015, bbs.w);
    addBox(bgS, courtTeal, 0, 0.005, 0, bbs.h - 2, 0.015, bbs.w - 2);
    for (const col of [-1, 1]) {
      buildBasketballCourt(bgS, 0, col * 10.5, 29, 16);
    }

    const bd = SPORTS_COMPLEX.badminton;
    const bdg = placeAtPlan(bd.cx, bd.cy, bd.deg, grade + 0.02);
    addBox(bdg, courtTeal, 0, 0, 0, bd.h, 0.02, bd.w);
    for (const s of [-1, 1]) {
      addBox(bdg, rock, s * (bd.h * 0.5), 0.04, 0, 0.22, 0.09, bd.w);
      addBox(bdg, rock, 0, 0.04, s * (bd.w * 0.5), bd.h, 0.09, 0.22);
    }
    const netMat = makePaint(0xe8ece8, 0.85, 0, { transparent: true, opacity: 0.6, side: T.DoubleSide });
    for (const col of [-1, 1]) {
      const cz = col * 4.8;
      const cw = 6.1;
      const cl = 13.4;
      addBox(bdg, lineWhite, -cl * 0.5, 0.018, cz, 0.08, 0.008, cw);
      addBox(bdg, lineWhite, cl * 0.5, 0.018, cz, 0.08, 0.008, cw);
      addBox(bdg, lineWhite, 0, 0.018, cz - cw * 0.5, cl, 0.008, 0.08);
      addBox(bdg, lineWhite, 0, 0.018, cz + cw * 0.5, cl, 0.008, 0.08);
      addBox(bdg, lineWhite, 0, 0.018, cz, 0.08, 0.008, cw);
      // Badminton net posts + net
      addCylinder(bdg, fenceIron, 0, 0.78, cz - cw * 0.5 - 0.15, 0.03, 0.03, 1.56, 6);
      addCylinder(bdg, fenceIron, 0, 0.78, cz + cw * 0.5 + 0.15, 0.03, 0.03, 1.56, 6);
      addBox(bdg, netMat, 0, 1.15, cz, 0.02, 0.72, cw);
      addBox(bdg, lineWhite, 0, 1.53, cz, 0.03, 0.05, cw);
    }
  }

  // --- 5. SE Corner 2:1 Scooter Shed + Car Ramp + Glass Stair House + Underground Garage Hall (#018/#027/#044/#085/#138) ---
  {
    // 5a. Ground 2:1 Scooter Shed (26m N-S x 13m E-W)
    const sh = UNDERGROUND_GARAGE.shed;
    const sg = placeAtPlan(sh.cx, sh.cy, sh.deg, grade);
    addBox(sg, cement, 0, 0.02, 0, sh.h, 0.04, sh.w);
    // Arched steel roof canopy
    const archSegs = 6;
    for (let a = 0; a < archSegs; a++) {
      const u = (a + 0.5) / archSegs - 0.5;
      const offsetZ = u * sh.w;
      const rise = Math.cos(u * Math.PI) * 0.62;
      const tilt = -Math.sin(u * Math.PI) * 0.24;
      addBox(sg, dormRoof, 0, 2.75 + rise, offsetZ, sh.h, 0.11, sh.w / archSegs + 0.12, tilt, 0, 0);
    }
    for (let r = 0; r <= 4; r++) {
      const px = (r / 4 - 0.5) * (sh.h - 2.4);
      for (const pz of [-sh.w * 0.42, 0, sh.w * 0.42]) {
        addBox(sg, dampBase, px, 0.16, pz, 0.28, 0.32, 0.28);
        addCylinder(sg, fenceIron, px, 1.4, pz, 0.07, 0.08, 2.8, 6);
        addObstacle(locate([sh.cx, sh.cy])[0], locate([sh.cx, sh.cy])[1], 0.1, 0.1, 'garage-shed-post');
      }
    }

    // 5b. Underground Garage Hall (floor at grade - 3.6m, clearH = 3.1m, solid roof slab at grade - 0.35m)
    const hall = UNDERGROUND_GARAGE.hall;
    const hg = placeAtPlan(hall.cx, hall.cy, hall.deg, grade);
    const fy = hall.floorYOffset;
    const ch = hall.clearH;
    const orangeBandMat = makePaint(0xd96b27, 0.72, 0.08);
    const garageLightMat = new T.MeshStandardMaterial({
      color: 0xf4f8ff,
      emissive: new T.Color(0xfff1d6),
      emissiveIntensity: 1.4,
      roughness: 0.3,
    });
    // Basement slab, ceiling slab (staying strictly below grade), and perimeter walls
    addBox(hg, cement, 0, fy - 0.1, 0, hall.h, 0.2, hall.w);
    addBox(hg, dampBase, 0, fy + ch + 0.15, 0, hall.h, 0.3, hall.w);
    addBox(hg, dampBase, -hall.h * 0.5, fy + ch * 0.5, 0, 0.35, ch, hall.w);
    addBox(hg, dampBase, hall.h * 0.5, fy + ch * 0.5, 0, 0.35, ch, hall.w);
    addBox(hg, dampBase, 0, fy + ch * 0.5, hall.w * 0.5, hall.h, ch, 0.35);
    addBox(hg, dampBase, 0, fy + ch * 0.5, -hall.w * 0.5, hall.h, ch, 0.35);
    // Iconic orange safety wall band around basement perimeter (#018)
    addBox(hg, orangeBandMat, -hall.h * 0.5 + 0.2, fy + 1.05, 0, 0.04, 0.38, hall.w - 0.6);
    addBox(hg, orangeBandMat, hall.h * 0.5 - 0.2, fy + 1.05, 0, 0.04, 0.38, hall.w - 0.6);
    addBox(hg, orangeBandMat, 0, fy + 1.05, hall.w * 0.5 - 0.2, hall.h - 0.6, 0.38, 0.04);
    addBox(hg, orangeBandMat, 0, fy + 1.05, -hall.w * 0.5 + 0.2, hall.h - 0.6, 0.38, 0.04);
    // Structural concrete column grid + yellow/black lower bands + parking bay lines + ceiling light strips
    for (const cx of [-10.0, 0, 10.0]) {
      for (const cz of [-8.0, 0, 8.0]) {
        addBox(hg, cement, cx, fy + ch * 0.5, cz, 0.65, ch, 0.65);
        addBox(hg, lineYellow, cx, fy + 0.55, cz, 0.68, 0.6, 0.68);
      }
      // Ceiling fluorescent light strips
      for (const lz of [-4.5, 4.5]) {
        addBox(hg, garageLightMat, cx, fy + ch - 0.06, lz, 3.2, 0.08, 0.28);
      }
    }
    for (let px = -12.0; px <= 12.0; px += 3.0) {
      addBox(hg, lineWhite, px, fy + 0.015, -10.5, 0.1, 0.01, 4.8);
      addBox(hg, lineWhite, px, fy + 0.015, 10.5, 0.1, 0.01, 4.8);
    }

    // 5c. Car Ramp Entrance on East-North Side of Shed (#044 / #085)
    const ramp = UNDERGROUND_GARAGE.carRamp;
    const rg = placeAtPlan(ramp.cx, ramp.cy, ramp.deg, grade);
    const rampSegs = 10;
    const segLen = ramp.h / rampSegs;
    const rampTilt = Math.atan(Math.abs(fy) / ramp.h);
    for (let i = 0; i < rampSegs; i++) {
      const u = (i + 0.5) / rampSegs;
      const rx = (u - 0.5) * ramp.h;
      const ry = fy * u;
      addBox(rg, asphalt, rx, ry - 0.06, 0, segLen + 0.12, 0.12, ramp.w, 0, 0, -rampTilt);
    }
    // Retaining walls flanking ramp + entry rain canopy + safety portal
    for (const s of [-1, 1]) {
      addBox(rg, dampBase, 0, fy * 0.5 + 0.25, s * (ramp.w * 0.5 + 0.2), ramp.h + 0.4, Math.abs(fy) + 0.8, 0.36);
      addBox(rg, coping, 0, 0.68, s * (ramp.w * 0.5 + 0.2), ramp.h + 0.4, 0.14, 0.44);
    }
    addBox(rg, dampBase, ramp.h * 0.5 + 0.2, fy * 0.5 + 0.2, 0, 0.36, Math.abs(fy) + 0.6, ramp.w + 0.8);
    // Entry portal canopy & yellow/black height clearance bar at north entrance
    addBox(rg, dormRoof, -ramp.h * 0.5 + 3.2, 2.7, 0, 6.8, 0.12, ramp.w + 0.9);
    addBox(rg, lineYellow, -ramp.h * 0.5 + 0.4, 2.2, 0, 0.18, 0.22, ramp.w + 0.3);
    for (const s of [-1, 1]) {
      addCylinder(rg, fenceIron, -ramp.h * 0.5 + 0.4, 1.35, s * (ramp.w * 0.5 + 0.2), 0.08, 0.08, 2.7, 8);
      addCylinder(rg, fenceIron, -ramp.h * 0.5 + 6.0, 1.35, s * (ramp.w * 0.5 + 0.2), 0.08, 0.08, 2.7, 8);
    }

    // 5d. Glass-House Switchback Pedestrian Stair Entrance South of Shed (#027 / #085 / #138)
    const st = UNDERGROUND_GARAGE.pedStairHouse;
    const stg = placeAtPlan(st.cx, st.cy, st.deg, grade);
    const glassWallMat = new T.MeshStandardMaterial({
      color: 0x89b3c4,
      roughness: 0.14,
      metalness: 0.28,
      transparent: true,
      opacity: 0.42,
      side: T.DoubleSide,
    });
    // Entry threshold steps on south side (+X local)
    addBox(stg, cement, st.h * 0.5 - 0.45, 0.16, 0, 0.9, 0.32, st.w - 0.8);
    // Glass enclosure walls (North, East, West; South open doorway) + steel mullions + pitched glass roof
    addBox(stg, dampBase, -st.h * 0.5, 0.32, 0, 0.24, 0.64, st.w);
    addBox(stg, glassWallMat, -st.h * 0.5, 1.85, 0, 0.06, 2.5, st.w - 0.2);
    for (const s of [-1, 1]) {
      addBox(stg, dampBase, 0, 0.32, s * (st.w * 0.5), st.h, 0.64, 0.24);
      addBox(stg, glassWallMat, 0, 1.85, s * (st.w * 0.5), st.h - 0.2, 2.5, 0.06);
    }
    // South portal frame & sloped glass roof
    for (const s of [-1, 1]) {
      addBox(stg, mullion, st.h * 0.5, 1.55, s * (st.w * 0.38), 0.18, 3.1, 0.18);
    }
    addBox(stg, mullion, st.h * 0.5, 3.12, 0, 0.22, 0.2, st.w + 0.2);
    addBox(stg, glassWallMat, 0, 3.25, 0, st.h + 0.4, 0.08, st.w + 0.4, 0, 0, 0.08);
    // Internal switchback stair flights descending into underground garage
    const stairSteps = 14;
    for (let i = 0; i < stairSteps; i++) {
      const u = (i + 0.5) / stairSteps;
      const sx = st.h * 0.3 - u * (st.h * 0.72);
      const sy = 0.32 + (fy - 0.32) * u;
      const sz = i < 7 ? -st.w * 0.22 : st.w * 0.22;
      addBox(stg, cement, sx, sy, sz, 0.38, 0.24, st.w * 0.38);
    }
    // Mid-landing turning shelf inside glass stair house
    addBox(stg, cement, -st.h * 0.36, fy * 0.48, 0, 1.4, 0.2, st.w * 0.85);
  }
}

export { siteLevel };
