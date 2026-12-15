import * as T from 'three';
import {
  CAMPUS_GATES,
  CAMPUS_PERIMETER,
  CAMPUS_PLAZAS,
  CAMPUS_SHEDS,
  SW_CORNER_BLDG,
} from '../campusPlan';
import type { CampusZoneContext } from '../campusLandmarks3d';
import { addBall, addBox, addCylinder, addObstacle } from '../parts';
import { edges, grade, locate } from '../site';

/**
 * Zone A: Campus perimeter walls, South/North/East gates, SW corner building (#142),
 * A1 east stone parking plaza (#140), and segmented west/perimeter bike sheds (#015).
 */
export function buildGatesAndPerimeterZone(ctx: CampusZoneContext): void {
  const { group: g, tex, pal, nightWindowMat, placeAtPlan, strip, patch, makePlaqueTexture } = ctx;
  const {
    wallStucco: wall,
    wallWarmStone: warmStone,
    wallGateRed: gateRed,
    wallDampBase: dampBase,
    dormRoof,
    canopyWhite,
    paving,
    rock,
    coping,
    slate,
    mullion,
    fenceIron,
    glass,
    lineWhite,
    lineYellow,
  } = pal;

  // --- 1. Campus Perimeter Wall with Weathered Concrete Plinth, Granite Coping & Iron Picket Fence ---
  const perimWorld = CAMPUS_PERIMETER.map(locate);
  const gateCenters = CAMPUS_GATES.map((gt) => ({ pos: locate(gt.pos), clear: Math.max(gt.w, gt.h) * 0.58 }));
  for (const [a, b] of edges(perimWorld)) {
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const nearGate = gateCenters.some((gc) => Math.hypot(mx - gc.pos[0], mz - gc.pos[1]) < gc.clear + 5);
    if (nearGate) continue;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    strip(dampBase, a, b, 0.42, grade + 0.42, 0.84, 0.2);
    strip(coping, a, b, 0.5, grade + 0.88, 0.11, 0.22);
    strip(fenceIron, a, b, 0.07, grade + 1.04, 0.06, 0.04);
    strip(fenceIron, a, b, 0.07, grade + 2.12, 0.07, 0.04);
    const pickets = Math.max(4, Math.floor(len / 0.85));
    for (let k = 1; k < pickets; k++) {
      const t = k / pickets;
      addBox(g, fenceIron, a[0] + dx * t, grade + 1.58, a[1] + dz * t, 0.036, 1.14, 0.036);
    }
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

  // --- 2. Campus Gates (南大门 #114, 北门 #019/#066, 东门 #054/#070) ---
  const southPlaqueTex = makePlaqueTexture('安徽省青阳中学');
  const southPlaqueMat = new T.MeshStandardMaterial({
    map: southPlaqueTex,
    bumpMap: southPlaqueTex,
    bumpScale: 0.02,
    roughnessMap: tex.beigeWall.roughnessMap,
    roughness: 0.76,
    metalness: 0.06,
  });
  const northPlaqueTex = makePlaqueTexture('安徽省青阳中学 · 北门', { fontSize: 56 });
  const northPlaqueMat = new T.MeshStandardMaterial({
    map: northPlaqueTex,
    roughnessMap: tex.beigeWall.roughnessMap,
    roughness: 0.78,
    metalness: 0.05,
  });

  for (const gate of CAMPUS_GATES) {
    const gg = placeAtPlan(gate.pos[0], gate.pos[1], gate.deg, grade);
    const isSouth = gate.id === 'gate-south';
    const isEast = gate.id === 'gate-east';
    const span = isEast ? gate.h : gate.w;
    const depth = isEast ? gate.w : gate.h;
    const rotGroup = new T.Group();
    if (isEast) rotGroup.rotation.y = Math.PI * 0.5;
    gg.add(rotGroup);

    if (isSouth) {
      // Calibrated 3-bay ceremonial archway macro structure (Phase 2A refines ornament)
      const mainH = 9.2;
      const sideH = 6.8;
      // 4 masonry piers: twin tall central vehicle-bay piers (±6.8m) + twin outer piers (±13.0m)
      for (const s of [-1, 1]) {
        const cz = s * 6.8;
        addBox(rotGroup, dampBase, 0, 0.6, cz, 3.2, 1.2, 2.8);
        addBox(rotGroup, warmStone, 0, mainH * 0.5, cz, 2.6, mainH - 0.6, 2.2);
        addBox(rotGroup, coping, 0, mainH * 0.52, cz, 2.8, 0.18, 2.4);
        addBox(rotGroup, gateRed, 0, mainH - 0.75, cz, 2.75, 1.1, 2.35);
        addBox(rotGroup, coping, 0, mainH + 0.1, cz, 3.1, 0.28, 2.7);
        addObstacle(gate.pos[0] + s * 6.8, gate.pos[1], 2.7, 2.3, 'south-gate-pier');

        // Outer side-bay piers
        const oz = s * 12.6;
        addBox(rotGroup, dampBase, 0, 0.5, oz, 2.6, 1.0, 2.2);
        addBox(rotGroup, warmStone, 0, sideH * 0.5, oz, 2.1, sideH - 0.5, 1.8);
        addBox(rotGroup, gateRed, 0, sideH - 0.55, oz, 2.25, 0.85, 1.95);

        // Guardhouses flanking outside outer piers
        const gz = s * 15.6;
        addBox(rotGroup, warmStone, 0, 1.75, gz, 4.6, 3.5, 3.8);
        addBox(rotGroup, dampBase, 0, 0.45, gz, 4.78, 0.9, 3.96);
        addBox(rotGroup, coping, 0, 3.62, gz, 5.1, 0.28, 4.25);
        addBox(rotGroup, slate, 0, 3.82, gz, 5.3, 0.12, 4.45);
        addBox(rotGroup, nightWindowMat, 2.32, 1.85, gz, 0.1, 1.5, 2.4);
        addBox(rotGroup, nightWindowMat, 0, 1.85, gz - s * 1.92, 2.4, 1.5, 0.1);
      }
      // Side bay lintel beams
      for (const s of [-1, 1]) {
        addBox(rotGroup, gateRed, 0, sideH - 0.2, s * 9.7, 2.2, 1.0, 5.8);
        addBox(rotGroup, coping, 0, sideH + 0.42, s * 9.7, 2.6, 0.26, 6.2);
        addBox(rotGroup, slate, 0, sideH + 0.62, s * 9.7, 2.8, 0.14, 6.4);
      }
      // Raised central paifang cornice + plaque frieze
      addBox(rotGroup, gateRed, 0, mainH - 0.25, 0, 2.9, 1.7, 15.6);
      addBox(rotGroup, coping, 0, mainH + 0.72, 0, 3.5, 0.34, 16.4);
      addBox(rotGroup, slate, 0, mainH + 1.0, 0, 3.9, 0.22, 16.8);
      // Central raised plaque tower
      addBox(rotGroup, gateRed, 0, mainH + 1.55, 0, 2.6, 1.1, 11.8);
      addBox(rotGroup, coping, 0, mainH + 2.2, 0, 3.1, 0.28, 12.6);
      addBox(rotGroup, slate, 0, mainH + 2.44, 0, 3.4, 0.2, 13.0);
      addBox(rotGroup, southPlaqueMat, 1.52, mainH - 0.2, 0, 0.12, 1.45, 11.4);
      addBox(rotGroup, southPlaqueMat, -1.52, mainH - 0.2, 0, 0.12, 1.45, 11.4);

      // Granite traffic-calming spheres + yellow stop line + crosswalk
      addBox(rotGroup, lineYellow, 4.6, 0.018, 0, 0.22, 0.01, 12.4);
      for (const sz of [-5.0, -3.4, 3.4, 5.0]) {
        addCylinder(rotGroup, dampBase, 5.4, 0.09, sz, 0.24, 0.28, 0.18, 10);
        addBall(rotGroup, rock, 5.4, 0.44, sz, 0.28, 0.28, 0.28);
      }
      for (let k = 0; k < 8; k++) {
        const sz = ((k + 0.5) / 8 - 0.5) * 11.6;
        addBox(rotGroup, lineWhite, 7.6, 0.016, sz, 2.6, 0.009, 0.46);
      }
    } else if (isEast) {
      // Compact East Gate (#054)
      const gateH = 4.6;
      const pierOff = span * 0.36;
      for (const s of [-1, 1]) {
        const pz = s * pierOff;
        addBox(rotGroup, dampBase, 0, 0.45, pz, depth * 0.65, 0.9, 1.4);
        addBox(rotGroup, warmStone, 0, gateH * 0.46, pz, depth * 0.55, gateH * 0.92, 1.2);
        addBox(rotGroup, gateRed, 0, gateH * 0.92, pz, depth * 0.6, 0.38, 1.3);
      }
      // Small guard booth on south side
      addBox(rotGroup, wall, 0, 1.45, -pierOff - 1.9, 3.2, 2.9, 2.5);
      addBox(rotGroup, dampBase, 0, 0.38, -pierOff - 1.9, 3.34, 0.76, 2.64);
      addBox(rotGroup, coping, 0, 2.98, -pierOff - 1.9, 3.55, 0.22, 2.85);
      addBox(rotGroup, nightWindowMat, 1.62, 1.6, -pierOff - 1.9, 0.1, 1.2, 1.6);
      // Modest overhead beam
      addBox(rotGroup, gateRed, 0, gateH, 0, depth * 0.72, 0.95, span + 1.2);
      addBox(rotGroup, coping, 0, gateH + 0.58, 0, depth * 0.82, 0.24, span + 1.6);
      addBox(rotGroup, slate, 0, gateH + 0.76, 0, depth * 0.88, 0.1, span + 1.8);
      for (let k = 0; k < 4; k++) {
        const sz = ((k + 0.5) / 4 - 0.5) * (span * 0.55);
        addBox(rotGroup, lineWhite, depth * 0.85, 0.016, sz, 2.0, 0.009, 0.4);
      }
    } else {
      // North Gate (#019 / #066 / #067)
      const gateH = 5.9;
      const pierOff = span * 0.38;
      for (const s of [-1, 1]) {
        const pz = s * pierOff;
        addBox(rotGroup, dampBase, 0, 0.5, pz, depth * 0.72, 1.0, 2.2);
        addBox(rotGroup, warmStone, 0, gateH * 0.46, pz, depth * 0.62, gateH * 0.92, 1.85);
        addBox(rotGroup, coping, 0, gateH * 0.5, pz, depth * 0.66, 0.14, 2.0);
        addBox(rotGroup, gateRed, 0, gateH * 0.94, pz, depth * 0.68, 0.44, 2.05);
      }
      // West guard booth inside north gate
      addBox(rotGroup, wall, 0, 1.55, pierOff + 2.2, 3.4, 3.1, 2.8);
      addBox(rotGroup, dampBase, 0, 0.4, pierOff + 2.2, 3.55, 0.8, 2.95);
      addBox(rotGroup, coping, 0, 3.18, pierOff + 2.2, 3.75, 0.22, 3.15);
      addBox(rotGroup, nightWindowMat, 1.72, 1.65, pierOff + 2.2, 0.1, 1.3, 1.9);
      // Overhead beam + plaque
      addBox(rotGroup, gateRed, 0, gateH, 0, depth * 0.86, 1.2, span + 1.8);
      addBox(rotGroup, coping, 0, gateH + 0.74, 0, depth * 0.96, 0.3, span + 2.3);
      addBox(rotGroup, slate, 0, gateH + 0.94, 0, depth * 1.02, 0.12, span + 2.6);
      addBox(rotGroup, northPlaqueMat, depth * 0.44, gateH, 0, 0.1, 1.0, 8.8);
      addBox(rotGroup, northPlaqueMat, -depth * 0.44, gateH, 0, 0.1, 1.0, 8.8);
      for (let k = 0; k < 6; k++) {
        const sz = ((k + 0.5) / 6 - 0.5) * (span * 0.58);
        addBox(rotGroup, lineWhite, depth * 0.95, 0.016, sz, 2.2, 0.009, 0.44);
      }
    }
  }

  // --- 3. A1 East Stone Plaza / Surface Parking Lot (#140) ---
  const a1Plaza = CAMPUS_PLAZAS.find((p) => p.id === 'plaza-a1-east');
  if (a1Plaza) {
    const worldPoly = a1Plaza.pts.map(locate);
    patch(paving, worldPoly, grade + 0.015, 2.8);
    for (const [a, b] of edges(worldPoly)) {
      strip(rock, a, b, 0.22, grade + 0.032, 0.1, 0.14);
    }
    // Stone grid joint bands & parking bay markings on the A1 east stone plaza
    for (const rowV of [446.5, 456.5, 466.5]) {
      strip(lineWhite, locate([172.0, rowV]), locate([192.5, rowV]), 0.1, grade + 0.022, 0.008);
    }
    for (let pe = 173.5; pe <= 191.5; pe += 3.0) {
      strip(lineWhite, locate([pe, 444.0]), locate([pe, 449.0]), 0.09, grade + 0.022, 0.008);
      strip(lineWhite, locate([pe, 464.0]), locate([pe, 469.0]), 0.09, grade + 0.022, 0.008);
    }
    // Granite curb bollards bordering east edge of A1 plaza
    for (let pv = 443; pv <= 470; pv += 4.5) {
      const [bx, bz] = locate([194.2, pv]);
      addCylinder(g, rock, bx, grade + 0.34, bz, 0.14, 0.16, 0.68, 8);
      addObstacle(bx, bz, 0.34, 0.34, 'a1-plaza-bollard');
    }
  }

  // --- 4. Southwest Corner Irregular Building (#142) ---
  {
    const sw = SW_CORNER_BLDG;
    const sg = placeAtPlan(sw.cx, sw.cy, sw.deg, grade);
    // Rear 4-story stepped mass (local +Z = West, -Z = East, +X = South, -X = North)
    const rearH = 15.2;
    addBox(sg, wall, 1.5, rearH * 0.5, 5.5, 25.0, rearH, 10.5);
    addBox(sg, dampBase, 1.5, 0.55, 5.5, 25.3, 1.1, 10.8);
    addBox(sg, coping, 1.5, rearH + 0.18, 5.5, 25.5, 0.36, 11.0);
    addBox(sg, slate, 1.5, rearH + 0.42, 5.5, 25.7, 0.12, 11.2);
    // Twin square corner towers on rear wing + diamond window accent (#142)
    addBox(sg, wall, -6.5, 9.0, 5.8, 7.2, 18.0, 7.6);
    addBox(sg, coping, -6.5, 18.18, 5.8, 7.5, 0.36, 7.9);
    addBox(sg, wall, 8.2, 8.2, 6.2, 6.8, 16.4, 7.2);
    addBox(sg, coping, 8.2, 16.58, 6.2, 7.1, 0.36, 7.5);
    // Diamond window on north tower east/north face
    addBox(sg, glass, -6.5, 15.6, 1.95, 1.5, 1.5, 0.16, 0, 0, Math.PI * 0.25);
    addBox(sg, slate, -6.5, 15.6, 1.9, 1.72, 1.72, 0.1, 0, 0, Math.PI * 0.25);
    // Vertical narrow brick/terracotta louver vents on tower side
    addBox(sg, gateRed, -10.14, 11.5, 5.8, 0.12, 4.6, 1.1);
    addBox(sg, gateRed, -10.14, 6.0, 5.8, 0.12, 3.4, 1.1);

    // Front 2-story colonnaded portico facing ENE (-Z local)
    const frontH = 7.6;
    addBox(sg, wall, -0.5, frontH * 0.5, -3.5, 22.5, frontH, 8.2);
    addBox(sg, dampBase, -0.5, 0.52, -3.5, 22.8, 1.04, 8.4);
    addBox(sg, coping, -0.5, frontH + 0.16, -3.5, 23.0, 0.32, 8.6);
    // Portico colonnade piers & upper cornice beam along east front (-Z = -8.4)
    addBox(sg, wall, -0.5, frontH - 0.45, -8.2, 22.5, 0.9, 1.4);
    addBox(sg, coping, -0.5, frontH + 0.12, -8.2, 23.0, 0.28, 1.7);
    for (const px of [-10.5, -5.2, 0, 5.2, 10.5]) {
      addBox(sg, wall, px, (frontH - 0.9) * 0.5, -8.3, 0.95, frontH - 0.9, 0.95);
      addBox(sg, dampBase, px, 0.45, -8.3, 1.08, 0.9, 1.08);
    }
    // Windows on rear & front wings
    for (let f = 0; f < 4; f++) {
      const wy = f * 3.6 + 2.0;
      addBox(sg, f < 2 ? nightWindowMat : glass, 1.5, wy, 0.2, 18.0, 1.75, 0.12);
    }
    for (let f = 0; f < 2; f++) {
      const wy = f * 3.5 + 1.9;
      addBox(sg, f === 0 ? nightWindowMat : glass, -0.5, wy, -7.62, 18.0, 1.8, 0.12);
    }
    // Curved white dome crown over central portico (#142)
    const domeGeo = new T.SphereGeometry(1, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.46);
    const dome = new T.Mesh(domeGeo, canopyWhite);
    dome.position.set(-0.5, frontH - 0.4, -3.8);
    dome.scale.set(7.4, 3.0, 5.4);
    dome.castShadow = true;
    dome.receiveShadow = true;
    sg.add(dome);
    // Distant telecom monopole silhouette behind SW corner building
    addCylinder(sg, mullion, -2.5, 12.0, 9.8, 0.16, 0.34, 24.0, 10);
    addBox(sg, mullion, -2.5, 22.2, 9.8, 1.8, 0.2, 1.8);
  }

  // --- 5. Campus Bike & Electric Scooter Sheds (Segmented West Teaching Sheds #015 + Perimeter Sheds) ---
  for (const shed of CAMPUS_SHEDS) {
    const sg = placeAtPlan(shed.cx, shed.cy, shed.deg, grade);
    const isWestRow = shed.id.startsWith('shed-west-');
    // Curved/arched steel canopy profile for modern campus scooter sheds (#015 & #044)
    const archSteps = isWestRow ? 5 : 3;
    const spanAcross = Math.min(shed.w, shed.h);
    const lenAlong = Math.max(shed.w, shed.h);
    const alongX = shed.h >= shed.w;
    for (let a = 0; a < archSteps; a++) {
      const u = (a + 0.5) / archSteps - 0.5;
      const offset = u * spanAcross;
      const archRise = Math.cos(u * Math.PI) * 0.42;
      const tilt = -Math.sin(u * Math.PI) * 0.22;
      if (alongX) {
        addBox(sg, dormRoof, 0, 2.55 + archRise, offset, lenAlong, 0.1, spanAcross / archSteps + 0.08, tilt, 0, 0);
      } else {
        addBox(sg, dormRoof, offset, 2.55 + archRise, 0, spanAcross / archSteps + 0.08, 0.1, lenAlong, 0, 0, -tilt);
      }
    }
    // Concrete curb under shed + steel support posts
    addBox(sg, dampBase, 0, 0.04, 0, shed.h + 0.2, 0.08, shed.w + 0.2);
    const posts = Math.max(2, Math.round(lenAlong / 6.5));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts - 0.5;
      const px = alongX ? t * (shed.h - 1.6) : 0;
      const pz = alongX ? 0 : t * (shed.w - 1.6);
      addBox(sg, dampBase, px, 0.16, pz, 0.28, 0.32, 0.28);
      addCylinder(sg, fenceIron, px, 1.35, pz, 0.065, 0.075, 2.6, 6);
    }
  }
}
