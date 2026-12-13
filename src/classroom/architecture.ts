import * as T from 'three';
import { CORRIDOR_WINDOW, DOOR_SPECS, ROOM, SOUTH_WINDOWS } from './constants';
import { addBox, addObstacle, addSlab, makePaint } from './parts';
import type { ClassroomTextures } from './textures';

export interface ArchitectureBuild {
  staticGroup: T.Group;
  curtainUniforms: { time: { value: number } };
  materials: {
    floorMat: T.MeshStandardMaterial;
    plasterMat: T.MeshStandardMaterial;
    tileMat: T.MeshStandardMaterial;
    aluminumMat: T.MeshStandardMaterial;
    glassMat: T.MeshPhysicalMaterial;
    exteriorWallMat: T.MeshStandardMaterial;
  };
}

export function buildArchitecture(tex: ClassroomTextures): ArchitectureBuild {
  const g = new T.Group();
  g.name = 'architecture';

  const { halfW, halfL, height, wallThick, wainscotH, beamBottom, corridorWidth, corridorHalfL, corridorRailingH } =
    ROOM;

  // --- Shared PBR Materials ---
  const floorMat = new T.MeshStandardMaterial({
    color: 0xe6e1d5,
    map: tex.terrazzo.map,
    normalMap: tex.terrazzo.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughnessMap: tex.terrazzo.roughnessMap,
    roughness: 0.62,
    metalness: 0.04,
  });
  floorMat.userData.finish = 'floor';

  const corridorFloorMat = new T.MeshStandardMaterial({
    color: 0xd9d4c8,
    map: tex.terrazzo.map,
    normalMap: tex.terrazzo.normalMap,
    normalScale: new T.Vector2(0.55, 0.55),
    roughnessMap: tex.terrazzo.roughnessMap,
    roughness: 0.74,
    metalness: 0.02,
  });
  corridorFloorMat.userData.finish = 'floor';

  const plasterMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.plaster.map,
    normalMap: tex.plaster.normalMap,
    normalScale: new T.Vector2(0.24, 0.24),
    roughnessMap: tex.plaster.roughnessMap,
    roughness: 0.88,
    metalness: 0.0,
  });
  plasterMat.userData.finish = 'plaster';

  const ceilingMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.plaster.map,
    normalMap: tex.plaster.normalMap,
    normalScale: new T.Vector2(0.18, 0.18),
    roughness: 0.92,
    metalness: 0.0,
  });
  ceilingMat.userData.finish = 'ceiling';

  const tileMat = new T.MeshStandardMaterial({
    color: 0xf7f5ef,
    map: tex.whiteTile.map,
    normalMap: tex.whiteTile.normalMap,
    normalScale: new T.Vector2(0.6, 0.6),
    roughnessMap: tex.whiteTile.roughnessMap,
    roughness: 0.92, // modulated by glossy roughnessMap (~0.17 on tile face, ~0.85 on grout)
    metalness: 0.04,
  });
  tileMat.userData.finish = 'tile';

  const exteriorWallMat = new T.MeshStandardMaterial({
    color: 0xeee8db,
    map: tex.exteriorPlaster.map,
    normalMap: tex.exteriorPlaster.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughnessMap: tex.exteriorPlaster.roughnessMap,
    roughness: 0.86,
    metalness: 0.0,
  });
  exteriorWallMat.userData.finish = 'plaster';

  const plinthMat = makePaint(0x52575e, 0.86, 0.04);
  const baseboardMat = makePaint(0x6d6961, 0.52, 0.06);
  const tileCapMat = makePaint(0xe8e4da, 0.25, 0.06);
  const sillMat = makePaint(0xd8d3c8, 0.36, 0.05);
  const aluminumMat = makePaint(0xa9afb5, 0.28, 0.82);
  const darkFrameMat = makePaint(0x585e64, 0.36, 0.72);
  const railSteelMat = makePaint(0xbcc3ca, 0.22, 0.86);
  const railBarMat = makePaint(0x70777e, 0.42, 0.62);
  const fixtureBodyMat = makePaint(0xe8e7e2, 0.42, 0.18);
  const tubeOffMat = makePaint(0xeef1f0, 0.25, 0.05);
  const closedDoorMat = new T.MeshStandardMaterial({
    color: 0x8e6745,
    map: tex.doorWood.map,
    normalMap: tex.doorWood.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughness: 0.56,
    metalness: 0.04,
  });

  const glassMat = new T.MeshPhysicalMaterial({
    color: 0xdff0fa,
    roughness: 0.06,
    metalness: 0.08,
    transmission: 0.0,
    transparent: true,
    opacity: 0.18,
    reflectivity: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    depthWrite: false,
    side: T.DoubleSide,
  });

  // --- 1. Classroom Floor & Ceiling ---
  // Floor top sits cleanly at y = 0
  const floorMesh = addBox(g, floorMat, 0, -0.06, 0, ROOM.width + wallThick * 2, 0.12, ROOM.length + wallThick * 2);
  floorMesh.castShadow = false;

  // Ceiling slab sits at y = 3.60 (with upper floor slab thickness so no sky leaks)
  addBox(g, ceilingMat, 0, height + 0.12, 0, ROOM.width + wallThick * 2, 0.24, ROOM.length + wallThick * 2);

  // Structural concrete beams across X (classroom + corridor continuity)
  const beamH = height - beamBottom;
  const beamYs = height - beamH * 0.5;
  const beamZs = [-4.45, -1.5, 1.5, 4.45];
  for (const bz of beamZs) {
    addBox(g, ceilingMat, 0, beamYs, bz, ROOM.width, beamH, 0.28);
  }
  // Longitudinal perimeter beams along south & corridor walls
  addBox(g, ceilingMat, -halfW + 0.14, beamYs, 0, 0.28, beamH, ROOM.length);
  addBox(g, ceilingMat, halfW - 0.14, beamYs, 0, 0.28, beamH, ROOM.length);

  // Hanging twin-tube fluorescent fixtures (2 columns x 3 rows, off in daytime)
  for (const fx of [-1.7, 1.7]) {
    for (const fz of [-2.85, 0.1, 3.05]) {
      const fy = 3.08;
      // Two suspension rods
      addBox(g, aluminumMat, fx, (fy + height) * 0.5, fz - 0.42, 0.012, height - fy, 0.012);
      addBox(g, aluminumMat, fx, (fy + height) * 0.5, fz + 0.42, 0.012, height - fy, 0.012);
      // Fixture reflector trough
      addBox(g, fixtureBodyMat, fx, fy + 0.025, fz, 0.16, 0.045, 1.24);
      // Twin tubes
      addBox(g, tubeOffMat, fx - 0.04, fy - 0.01, fz, 0.024, 0.024, 1.18);
      addBox(g, tubeOffMat, fx + 0.04, fy - 0.01, fz, 0.024, 0.024, 1.18);
    }
  }

  // --- 2. Front Wall (z = -halfL) & Back Wall (z = +halfL) ---
  const buildSolidEndWall = (zFace: number, inwardSign: number) => {
    const zCenter = zFace - inwardSign * (wallThick * 0.5);
    // Upper plaster wall
    addBox(g, plasterMat, 0, (wainscotH + height) * 0.5, zCenter, ROOM.width + wallThick * 2, height - wainscotH, wallThick);
    // Lower structural backing
    addBox(g, plasterMat, 0, wainscotH * 0.5, zCenter, ROOM.width + wallThick * 2, wainscotH, wallThick);
    // White ceramic tile wainscot facing interior
    const tileZ = zFace + inwardSign * 0.008;
    addBox(g, tileMat, 0, wainscotH * 0.5, tileZ, ROOM.width, wainscotH, 0.014);
    // Tile top trim cap & dark baseboard
    addBox(g, tileCapMat, 0, wainscotH + 0.016, tileZ + inwardSign * 0.004, ROOM.width, 0.032, 0.022);
    addBox(g, baseboardMat, 0, 0.055, tileZ + inwardSign * 0.005, ROOM.width, 0.11, 0.018);
  };
  buildSolidEndWall(-halfL, 1);
  buildSolidEndWall(halfL, -1);

  // --- 3. South Window Wall (x = -halfW, Left side) ---
  const xWinCenter = -halfW - wallThick * 0.5;
  // Continuous lower wall under windows (0 to windowSill)
  addBox(g, plasterMat, xWinCenter, ROOM.windowSill * 0.5, 0, wallThick, ROOM.windowSill, ROOM.length + wallThick * 2);
  // White tile wainscot along south wall below window sill
  addBox(g, tileMat, -halfW + 0.008, ROOM.windowSill * 0.5, 0, 0.014, ROOM.windowSill, ROOM.length);
  addBox(g, baseboardMat, -halfW + 0.013, 0.055, 0, 0.018, 0.11, ROOM.length);
  // Continuous lintel above windows (windowTop to height)
  const lintelH = height - ROOM.windowTop;
  addBox(g, plasterMat, xWinCenter, ROOM.windowTop + lintelH * 0.5, 0, wallThick, lintelH, ROOM.length + wallThick * 2);

  // Vertical wall piers between & outside the 3 south window bays
  const winSpanH = ROOM.windowTop - ROOM.windowSill;
  const winSpanMidY = (ROOM.windowSill + ROOM.windowTop) * 0.5;
  const southPiers: [number, number][] = [
    [-halfL - wallThick, SOUTH_WINDOWS[0].z0],
    [SOUTH_WINDOWS[0].z1, SOUTH_WINDOWS[1].z0],
    [SOUTH_WINDOWS[1].z1, SOUTH_WINDOWS[2].z0],
    [SOUTH_WINDOWS[2].z1, halfL + wallThick],
  ];
  for (const [z0, z1] of southPiers) {
    const len = z1 - z0;
    const zMid = (z0 + z1) * 0.5;
    addBox(g, plasterMat, xWinCenter, winSpanMidY, zMid, wallThick, winSpanH, len);
    // Tile wainscot on piers up to wainscotH
    if (wainscotH > ROOM.windowSill) {
      const extraH = wainscotH - ROOM.windowSill;
      const clampedZ0 = Math.max(-halfL, z0);
      const clampedZ1 = Math.min(halfL, z1);
      if (clampedZ1 > clampedZ0) {
        addBox(
          g,
          tileMat,
          -halfW + 0.008,
          ROOM.windowSill + extraH * 0.5,
          (clampedZ0 + clampedZ1) * 0.5,
          0.014,
          extraH,
          clampedZ1 - clampedZ0,
        );
        addBox(
          g,
          tileCapMat,
          -halfW + 0.012,
          wainscotH + 0.016,
          (clampedZ0 + clampedZ1) * 0.5,
          0.022,
          0.032,
          clampedZ1 - clampedZ0,
        );
      }
    }
  }

  // Curtain sway shader material (soft backlit translucent cream-blue cotton, zero shadow-acne!)
  const curtainUniforms = { time: { value: 0 } };
  const curtainMat = new T.MeshStandardMaterial({
    color: 0xebe8df,
    emissive: 0xfff3dc,
    emissiveIntensity: 0.16,
    roughness: 0.92,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  curtainMat.userData.finish = 'fabric';
  curtainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = curtainUniforms.time;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float hang = clamp(1.0 - uv.y, 0.0, 1.0);
         float fold = sin(uv.x * 16.0) * 0.016;
         float sway = sin(uTime * 1.35 + position.z * 1.4 + uv.x * 4.0) * 0.032 * hang * hang;
         transformed.z += fold + sway;`,
      );
  };

  // Detailed Aluminum Sliding Windows + Stone Sill + Curtains for each south bay
  SOUTH_WINDOWS.forEach((bay, bayIdx) => {
    const bw = bay.z1 - bay.z0;
    const zMid = (bay.z0 + bay.z1) * 0.5;
    // Beveled stone windowsill projecting slightly inward
    addSlab(g, sillMat, -halfW - 0.05, ROOM.windowSill - 0.018, zMid, wallThick + 0.14, 0.038, bw + 0.08, 0.008);
    // Exterior drip overhang hood above window
    addBox(g, exteriorWallMat, -halfW - wallThick - 0.14, ROOM.windowTop + 0.06, zMid, 0.3, 0.08, bw + 0.12);

    // Outer aluminum frame
    const fx = -halfW - wallThick * 0.52;
    const frameT = 0.048;
    const frameD = 0.07;
    addBox(g, aluminumMat, fx, ROOM.windowSill + frameT * 0.5, zMid, frameD, frameT, bw);
    addBox(g, aluminumMat, fx, ROOM.windowTop - frameT * 0.5, zMid, frameD, frameT, bw);
    addBox(g, aluminumMat, fx, winSpanMidY, bay.z0 + frameT * 0.5, frameD, winSpanH, frameT);
    addBox(g, aluminumMat, fx, winSpanMidY, bay.z1 - frameT * 0.5, frameD, winSpanH, frameT);

    // Horizontal transom bar at y = 2.42
    const transomY = 2.42;
    addBox(g, aluminumMat, fx, transomY, zMid, frameD, 0.044, bw - frameT * 2);

    // Upper transom vertical dividers (3 panes)
    const upperH = ROOM.windowTop - transomY - frameT;
    const upperMidY = (transomY + ROOM.windowTop - frameT * 0.5) * 0.5;
    for (let i = 1; i <= 2; i++) {
      const mz = bay.z0 + (bw * i) / 3;
      addBox(g, aluminumMat, fx, upperMidY, mz, 0.042, upperH, 0.034);
    }
    // Upper glass
    const upGlass = addBox(g, glassMat, fx, upperMidY, zMid, 0.008, upperH, bw - frameT * 2);
    upGlass.castShadow = false;
    upGlass.receiveShadow = false;

    // Lower sliding sashes (2 overlapping frames; middle bay slid partially open for breeze!)
    const lowerH = transomY - ROOM.windowSill - frameT;
    const lowerMidY = (ROOM.windowSill + frameT * 0.5 + transomY) * 0.5;
    const halfPaneW = (bw - frameT * 2) * 0.515;
    const sashOpenOffset = bayIdx === 1 ? 0.34 : 0.0;

    // Fixed/left sash
    const leftCenterZ = bay.z0 + frameT + halfPaneW * 0.5;
    const drawSash = (sx: number, cz: number, sw: number) => {
      const st = 0.032;
      addBox(g, darkFrameMat, sx, lowerMidY + lowerH * 0.5 - st * 0.5, cz, 0.028, st, sw);
      addBox(g, darkFrameMat, sx, lowerMidY - lowerH * 0.5 + st * 0.5, cz, 0.028, st, sw);
      addBox(g, darkFrameMat, sx, lowerMidY, cz - sw * 0.5 + st * 0.5, 0.028, lowerH, st);
      addBox(g, darkFrameMat, sx, lowerMidY, cz + sw * 0.5 - st * 0.5, 0.028, lowerH, st);
      // Center muntin bar for authentic classroom window shadow grid
      addBox(g, darkFrameMat, sx, lowerMidY + 0.08, cz, 0.022, 0.024, sw - st * 2);
      const pane = addBox(g, glassMat, sx, lowerMidY, cz, 0.006, lowerH - st * 2, sw - st * 2);
      pane.castShadow = false;
      pane.receiveShadow = false;
    };
    drawSash(fx + 0.015, leftCenterZ, halfPaneW);
    drawSash(fx - 0.015, bay.z1 - frameT - halfPaneW * 0.5 - sashOpenOffset, halfPaneW);

    // Curtain rod + gathered curtains on left & right sides of bay
    addBox(g, aluminumMat, -halfW + 0.095, ROOM.windowTop + 0.04, zMid, 0.018, 0.018, bw + 0.28);
    for (const side of [-1, 1]) {
      const cGeo = new T.PlaneGeometry(0.36, 2.06, 12, 14);
      const curtain = new T.Mesh(cGeo, curtainMat);
      curtain.rotation.y = Math.PI * 0.5;
      curtain.position.set(-halfW + 0.11, ROOM.windowTop - 1.01, side < 0 ? bay.z0 + 0.12 : bay.z1 - 0.12);
      curtain.castShadow = false;
      curtain.receiveShadow = false;
      curtain.userData.noBatch = true;
      g.add(curtain);
    }
  });

  // --- 4. Corridor Wall (x = +halfW, Right side) ---
  const xCorrCenter = halfW + wallThick * 0.5;
  const frontDoor = DOOR_SPECS[0];
  const backDoor = DOOR_SPECS[1];

  // Solid vertical segments along corridor wall:
  // [-4.60, -3.95], [-2.95, -2.45], [+2.45, +2.95], [+3.95, +4.60]
  const corrPiers: [number, number][] = [
    [-halfL - wallThick, frontDoor.z0],
    [frontDoor.z1, CORRIDOR_WINDOW.z0],
    [CORRIDOR_WINDOW.z1, backDoor.z0],
    [backDoor.z1, halfL + wallThick],
  ];
  for (const [z0, z1] of corrPiers) {
    const len = z1 - z0;
    const zMid = (z0 + z1) * 0.5;
    addBox(g, plasterMat, xCorrCenter, height * 0.5, zMid, wallThick, height, len);
    // Interior white ceramic wainscot
    const cz0 = Math.max(-halfL, z0);
    const cz1 = Math.min(halfL, z1);
    if (cz1 > cz0) {
      const clen = cz1 - cz0;
      const cmid = (cz0 + cz1) * 0.5;
      addBox(g, tileMat, halfW - 0.008, wainscotH * 0.5, cmid, 0.014, wainscotH, clen);
      addBox(g, tileCapMat, halfW - 0.012, wainscotH + 0.016, cmid, 0.022, 0.032, clen);
      addBox(g, baseboardMat, halfW - 0.013, 0.055, cmid, 0.018, 0.11, clen);
      // Exterior corridor white tile wainscot
      addBox(g, tileMat, halfW + wallThick + 0.008, wainscotH * 0.5, cmid, 0.014, wainscotH, clen);
      addBox(g, tileCapMat, halfW + wallThick + 0.012, wainscotH + 0.016, cmid, 0.022, 0.032, clen);
      addBox(g, baseboardMat, halfW + wallThick + 0.013, 0.055, cmid, 0.018, 0.11, clen);
    }
  }

  // Above front & back doors: glazed transom window + upper plaster lintel
  for (const door of DOOR_SPECS) {
    const dw = door.z1 - door.z0;
    const dz = (door.z0 + door.z1) * 0.5;
    const transomBot = ROOM.doorHeight + 0.06;
    const transomTop = CORRIDOR_WINDOW.y1;
    // Narrow transom mullion beam right above door frame
    addBox(g, plasterMat, xCorrCenter, ROOM.doorHeight + 0.03, dz, wallThick, 0.06, dw);
    // Upper plaster above transom to ceiling
    const topH = height - transomTop;
    addBox(g, plasterMat, xCorrCenter, transomTop + topH * 0.5, dz, wallThick, topH, dw);
    // Transom aluminum frame + glass
    const th = transomTop - transomBot;
    const ty = (transomBot + transomTop) * 0.5;
    addBox(g, aluminumMat, xCorrCenter, transomBot + 0.018, dz, 0.055, 0.036, dw);
    addBox(g, aluminumMat, xCorrCenter, transomTop - 0.018, dz, 0.055, 0.036, dw);
    addBox(g, aluminumMat, xCorrCenter, ty, dz, 0.04, th, 0.03);
    const tg = addBox(g, glassMat, xCorrCenter, ty, dz, 0.008, th - 0.04, dw - 0.04);
    tg.castShadow = false;
    tg.receiveShadow = false;
  }

  // Corridor High Window wall section (z ∈ [-2.45, +2.45])
  const cwLen = CORRIDOR_WINDOW.z1 - CORRIDOR_WINDOW.z0;
  const cwMid = (CORRIDOR_WINDOW.z0 + CORRIDOR_WINDOW.z1) * 0.5;
  // Lower wall below corridor window (y = 0 to 1.32)
  addBox(g, plasterMat, xCorrCenter, CORRIDOR_WINDOW.y0 * 0.5, cwMid, wallThick, CORRIDOR_WINDOW.y0, cwLen);
  // Tile wainscot on both sides under corridor window
  addBox(g, tileMat, halfW - 0.008, wainscotH * 0.5, cwMid, 0.014, wainscotH, cwLen);
  addBox(g, tileCapMat, halfW - 0.012, wainscotH + 0.016, cwMid, 0.022, 0.032, cwLen);
  addBox(g, baseboardMat, halfW - 0.013, 0.055, cwMid, 0.018, 0.11, cwLen);
  addBox(g, tileMat, halfW + wallThick + 0.008, wainscotH * 0.5, cwMid, 0.014, wainscotH, cwLen);
  addBox(g, tileCapMat, halfW + wallThick + 0.012, wainscotH + 0.016, cwMid, 0.022, 0.032, cwLen);
  addBox(g, baseboardMat, halfW + wallThick + 0.013, 0.055, cwMid, 0.018, 0.11, cwLen);
  // Sill & upper lintel
  addSlab(g, sillMat, xCorrCenter, CORRIDOR_WINDOW.y0 - 0.016, cwMid, wallThick + 0.06, 0.034, cwLen + 0.04, 0.006);
  const cwTopH = height - CORRIDOR_WINDOW.y1;
  addBox(g, plasterMat, xCorrCenter, CORRIDOR_WINDOW.y1 + cwTopH * 0.5, cwMid, wallThick, cwTopH, cwLen);

  // Corridor window mullions & glass (4 panes)
  const cwH = CORRIDOR_WINDOW.y1 - CORRIDOR_WINDOW.y0;
  const cwMidY = (CORRIDOR_WINDOW.y0 + CORRIDOR_WINDOW.y1) * 0.5;
  addBox(g, aluminumMat, xCorrCenter, CORRIDOR_WINDOW.y0 + 0.022, cwMid, 0.06, 0.044, cwLen);
  addBox(g, aluminumMat, xCorrCenter, CORRIDOR_WINDOW.y1 - 0.022, cwMid, 0.06, 0.044, cwLen);
  addBox(g, aluminumMat, xCorrCenter, cwMidY + 0.25, cwMid, 0.045, 0.034, cwLen);
  for (let i = 0; i <= 4; i++) {
    const mz = CORRIDOR_WINDOW.z0 + (cwLen * i) / 4;
    addBox(g, aluminumMat, xCorrCenter, cwMidY, mz, 0.052, cwH, 0.036);
  }
  const cwGlass = addBox(g, glassMat, xCorrCenter, cwMidY, cwMid, 0.008, cwH - 0.05, cwLen - 0.05);
  cwGlass.castShadow = false;
  cwGlass.receiveShadow = false;

  // Class 602 plaque on corridor wall right beside Front Door
  const plaqueMat = new T.MeshStandardMaterial({ map: tex.classPlaque, roughness: 0.34, metalness: 0.22 });
  const plaque = addBox(g, plaqueMat, halfW + wallThick + 0.014, 1.92, -2.68, 0.012, 0.14, 0.36);
  plaque.castShadow = false;

  // --- 5. Exterior Corridor (x ∈ [halfW + wallThick, halfW + wallThick + corridorWidth]) ---
  const corrInnerX = halfW + wallThick;
  const corrOuterX = corrInnerX + corridorWidth;
  const corrMidX = (corrInnerX + corrOuterX) * 0.5;
  const corrTotalL = corridorHalfL * 2;

  // Corridor floor (slight -1.5cm water-shed drop from classroom floor)
  const corrFloor = addBox(g, corridorFloorMat, corrMidX, -0.075, 0, corridorWidth + 0.2, 0.12, corrTotalL);
  corrFloor.castShadow = false;
  // Exterior grey stone plinth edge below corridor slab (Qingyang campus look)
  addBox(g, plinthMat, corrOuterX + 0.02, -0.45, 0, 0.24, 0.72, corrTotalL);

  // Corridor ceiling slab & edge fascia beam
  addBox(g, ceilingMat, corrMidX, height + 0.08, 0, corridorWidth + 0.35, 0.22, corrTotalL);
  addBox(g, exteriorWallMat, corrOuterX + 0.04, height - 0.14, 0, 0.26, 0.44, corrTotalL);

  // Adjacent classrooms wing walls along corridor (z < -4.6 and z > +4.6)
  for (const wing of [
    { z0: -corridorHalfL, z1: -halfL - wallThick },
    { z0: halfL + wallThick, z1: corridorHalfL },
  ]) {
    const wLen = wing.z1 - wing.z0;
    const wMid = (wing.z0 + wing.z1) * 0.5;
    // Solid neighbor classroom block behind corridor wall (prevents seeing void)
    addBox(g, exteriorWallMat, halfW - 1.8, height * 0.5, wMid, 3.84, height, wLen);
    // Corridor-facing tile wainscot on neighboring classroom walls
    addBox(g, tileMat, corrInnerX + 0.008, wainscotH * 0.5, wMid, 0.014, wainscotH, wLen);
    addBox(g, tileCapMat, corrInnerX + 0.012, wainscotH + 0.016, wMid, 0.022, 0.032, wLen);
    addBox(g, baseboardMat, corrInnerX + 0.013, 0.055, wMid, 0.018, 0.11, wLen);
    // Neighboring closed door + corridor window hints for architectural rhythm
    const nDoorZ = wing.z0 < 0 ? -6.2 : 6.2;
    addBox(g, darkFrameMat, corrInnerX + 0.02, ROOM.doorHeight * 0.5, nDoorZ, 0.05, ROOM.doorHeight, 1.04);
    addBox(g, closedDoorMat, corrInnerX + 0.03, ROOM.doorHeight * 0.5, nDoorZ, 0.04, ROOM.doorHeight - 0.06, 0.96);
    const nWinZ = wing.z0 < 0 ? -9.2 : 9.2;
    addBox(g, aluminumMat, corrInnerX + 0.025, 2.02, nWinZ, 0.05, 1.42, 3.64);
    addBox(g, makePaint(0x3a4a57, 0.14, 0.3), corrInnerX + 0.012, 2.02, nWinZ, 0.02, 1.34, 3.54);
    // Neighbor window sill & mullions matching Class 602
    addSlab(g, sillMat, corrInnerX + 0.03, 1.31, nWinZ, 0.08, 0.032, 3.68, 0.005);
    addBox(g, aluminumMat, corrInnerX + 0.032, 2.28, nWinZ, 0.03, 0.03, 3.56);
    for (const mz of [-0.9, 0, 0.9]) {
      addBox(g, aluminumMat, corrInnerX + 0.032, 2.02, nWinZ + mz, 0.03, 1.38, 0.03);
    }
  }

  // Corridor stairwell end-wall returns at z = ±corridorHalfL so the corridor never ends in void
  for (const ez of [-corridorHalfL, corridorHalfL]) {
    addBox(g, exteriorWallMat, corrMidX, height * 0.5, ez, corridorWidth + 0.3, height, 0.28);
    addBox(g, tileMat, corrMidX, wainscotH * 0.5, ez - Math.sign(ez) * 0.15, corridorWidth, wainscotH, 0.016);
    addBox(g, aluminumMat, corrMidX, 2.05, ez - Math.sign(ez) * 0.15, 1.25, 1.45, 0.04);
    addBox(g, makePaint(0x88a9c4, 0.12, 0.2), corrMidX, 2.05, ez - Math.sign(ez) * 0.14, 1.15, 1.35, 0.02);
  }

  // Corridor outer columns aligned with structural piers (z = -4.6 & +4.6) so
  // opening the front or back door yields a wide, unobstructed view of the Qingyang courtyard!
  const colZs = [-12, -8.3, -4.6, -0.6, 4.6, 8.3, 12];
  for (const cz of colZs) {
    // Column
    addBox(g, exteriorWallMat, corrOuterX, height * 0.5, cz, 0.34, height, 0.34);
    // Cross beam overhead
    addBox(g, ceilingMat, corrMidX, height - 0.18, cz, corridorWidth, 0.34, 0.26);
    // Corridor ceiling light fixture
    if (cz > -12 && cz < 12) {
      addBox(g, fixtureBodyMat, corrMidX, height - 0.05, cz + 2, 0.24, 0.06, 0.72);
    }
  }

  // Continuous corridor parapet curb + vertical balusters + stainless top handrail
  const curbH = 0.28;
  addBox(g, exteriorWallMat, corrOuterX, curbH * 0.5 - 0.015, 0, 0.18, curbH, corrTotalL);
  addSlab(g, sillMat, corrOuterX, curbH - 0.01, 0, 0.22, 0.035, corrTotalL, 0.006);
  // Top & bottom rail bars
  addBox(g, railSteelMat, corrOuterX, corridorRailingH, 0, 0.06, 0.045, corrTotalL);
  addBox(g, railBarMat, corrOuterX, corridorRailingH - 0.14, 0, 0.032, 0.026, corrTotalL);
  addBox(g, railBarMat, corrOuterX, curbH + 0.08, 0, 0.032, 0.026, corrTotalL);
  // Vertical railing pickets every 0.15m between columns
  for (let i = 0; i < colZs.length - 1; i++) {
    const zStart = colZs[i] + 0.22;
    const zEnd = colZs[i + 1] - 0.22;
    for (let pz = zStart; pz <= zEnd; pz += 0.16) {
      addBox(g, railBarMat, corrOuterX, (curbH + 0.08 + corridorRailingH - 0.14) * 0.5, pz, 0.018, corridorRailingH - curbH - 0.22, 0.018);
    }
  }

  // Upper stories (2F, 3F, 4F) above OUR teaching building so looking up from corridor feels real!
  for (let floor = 1; floor <= 3; floor++) {
    const fy = floor * 3.85;
    addBox(g, exteriorWallMat, -0.2, fy + 1.9, 0, ROOM.width + 0.6, 3.85, corrTotalL);
    // Corridor floor slab + railing on upper floors
    addBox(g, exteriorWallMat, corrMidX, fy + 0.1, 0, corridorWidth + 0.3, 0.22, corrTotalL);
    addBox(g, exteriorWallMat, corrOuterX, fy + 0.65, 0, 0.16, 1.05, corrTotalL);
    for (const cz of colZs) {
      addBox(g, exteriorWallMat, corrOuterX, fy + 1.9, cz, 0.34, 3.85, 0.34);
    }
  }
  // Roof parapet with dark blue-grey coping (matching Qingyang aerial 07!)
  addBox(g, makePaint(0x465260, 0.72, 0.12), 1.0, 4 * 3.85 + 0.35, 0, ROOM.width + corridorWidth + 0.8, 0.65, corrTotalL + 0.4);

  // --- 6. Static Wall Colliders (exact doorway gaps preserved!) ---
  // Front wall
  addObstacle(0, -halfL - wallThick * 0.5, ROOM.width + wallThick * 2, wallThick, 'front-wall');
  // Back wall
  addObstacle(0, halfL + wallThick * 0.5, ROOM.width + wallThick * 2, wallThick, 'back-wall');
  // South window wall
  addObstacle(-halfW - wallThick * 0.5, 0, wallThick, ROOM.length + wallThick * 2, 'south-wall');
  // Corridor wall piers (leaving exact openings for front-door and back-door!)
  for (const [z0, z1] of corrPiers) {
    addObstacle(xCorrCenter, (z0 + z1) * 0.5, wallThick, z1 - z0, 'corridor-pier');
  }
  // Corridor high window wall section between doors
  addObstacle(xCorrCenter, cwMid, wallThick, cwLen, 'corridor-window-wall');
  // Corridor outer railing & end stops
  addObstacle(corrOuterX + 0.06, 0, 0.26, corrTotalL, 'corridor-railing');
  addObstacle(corrMidX, -11.4, corridorWidth + 0.5, 0.4, 'corridor-end-front');
  addObstacle(corrMidX, 11.4, corridorWidth + 0.5, 0.4, 'corridor-end-back');
  // Adjacent wing inner wall along corridor
  addObstacle(corrInnerX - 0.12, -8.5, 0.24, 7.8, 'wing-front');
  addObstacle(corrInnerX - 0.12, 8.5, 0.24, 7.8, 'wing-back');

  return {
    staticGroup: g,
    curtainUniforms,
    materials: {
      floorMat,
      plasterMat,
      tileMat,
      aluminumMat,
      glassMat,
      exteriorWallMat,
    },
  };
}
