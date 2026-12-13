import * as T from 'three';
import { CORRIDOR_WINDOW, DOOR_SPECS, ROOM, NORTH_WINDOWS } from './constants';
import { addBox, addObstacle as worldObstacle, addSlab, makePaint } from './parts';
import type { ClassroomTextures } from './textures';

export interface ArchitectureBuild {
  staticGroup: T.Group;
  corridorSash?: T.Group;
  materials: {
    floorMat: T.MeshStandardMaterial;
    plasterMat: T.MeshStandardMaterial;
    tileMat: T.MeshStandardMaterial;
    aluminumMat: T.MeshStandardMaterial;
    glassMat: T.MeshPhysicalMaterial;
    exteriorWallMat: T.MeshStandardMaterial;
  };
}

export function buildArchitecture(tex: ClassroomTextures, zOffset = 0, slidingWindow = false): ArchitectureBuild {
  function addObstacle(x: number, z: number, w: number, d: number, tag: string) {
    worldObstacle(x, z + zOffset, w, d, tag);
  }
  const g = new T.Group();
  g.name = 'architecture';
  g.position.z = zOffset;

  const { halfW, halfL, height, wallThick, wainscotH, beamBottom } = ROOM;

  // --- Shared PBR Materials ---
  const floorMat = new T.MeshStandardMaterial({
    color: 0xe6e1d5,
    map: tex.terrazzo.map,
    normalMap: tex.terrazzo.normalMap,
    normalScale: new T.Vector2(0.42, 0.42),
    roughnessMap: tex.terrazzo.roughnessMap,
    roughness: 0.62,
    metalness: 0.04,
  });
  floorMat.userData.finish = 'floor';

  const plasterMat = new T.MeshStandardMaterial({
    color: 0xf6f4ee,
    map: tex.plaster.map,
    normalMap: tex.plaster.normalMap,
    normalScale: new T.Vector2(0.28, 0.28),
    roughnessMap: tex.plaster.roughnessMap,
    roughness: 0.9,
    metalness: 0.0,
  });
  plasterMat.userData.finish = 'plaster';

  const ceilingMat = new T.MeshStandardMaterial({
    color: 0xf4f2ec,
    map: tex.plaster.map,
    normalMap: tex.plaster.normalMap,
    normalScale: new T.Vector2(0.22, 0.22),
    roughnessMap: tex.plaster.roughnessMap,
    roughness: 0.93,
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
    color: 0xece7dc,
    map: tex.exteriorPlaster.map,
    normalMap: tex.exteriorPlaster.normalMap,
    normalScale: new T.Vector2(0.55, 0.55),
    roughnessMap: tex.exteriorPlaster.roughnessMap,
    roughness: 0.92,
    metalness: 0.0,
  });
  exteriorWallMat.userData.finish = 'facade';

  const baseboardMat = makePaint(0x6d6961, 0.52, 0.06);
  const tileCapMat = makePaint(0xe8e4da, 0.25, 0.06);
  const sillMat = makePaint(0xd8d3c8, 0.36, 0.05);
  const aluminumMat = makePaint(0xdadbd7, 0.35, 0.47);
  const darkFrameMat = makePaint(0xdadede, 0.32, 0.37);
  const fixtureBodyMat = makePaint(0xe8e7e2, 0.42, 0.18);
  const tubeMat = makePaint(0xfffdfa, 0.28, 0, { emissiveIntensity: 6.4 });
  const glassMat = new T.MeshPhysicalMaterial({
    color: 0xdff0fa,
    roughness: 0.06,
    metalness: 0.08,
    transmission: 0.0,
    transparent: true,
    opacity: 0.092,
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

  // Ceiling slab sits at y = 3.60..3.72, flush beneath T1 2F terrazzo floor (y = 3.72..3.78)
  addBox(g, ceilingMat, 0, height + 0.06, 0, ROOM.width + wallThick * 2, 0.12, ROOM.length + wallThick * 2);

  // Structural concrete beams across X (classroom + corridor continuity)
  const beamH = height - beamBottom;
  const beamYs = height - beamH * 0.5;
  const beamZs = [-4.45, -1.5, 1.5, 4.45];
  for (const bz of beamZs) {
    addBox(g, ceilingMat, 0, beamYs, bz, ROOM.width, beamH, 0.28);
  }
  addBox(g, ceilingMat, -0.38, beamYs, 0, 0.255, beamH, ROOM.length);
  // Longitudinal perimeter beams along north & corridor walls
  addBox(g, ceilingMat, -halfW + 0.14, beamYs, 0, 0.28, beamH, ROOM.length);
  addBox(g, ceilingMat, halfW - 0.14, beamYs, 0, 0.28, beamH, ROOM.length);

  // Hanging twin-tube fluorescent fixtures (3 banks of white fluorescent lights)
  for (const fx of [-2.46, 0, 2.46]) {
    for (const fz of [-2.85, 0.1, 3.05]) {
      const fy = 3.41;
      // Two suspension rods
      addBox(g, aluminumMat, fx, (fy + height) * 0.5, fz - 0.42, 0.012, height - fy, 0.012);
      addBox(g, aluminumMat, fx, (fy + height) * 0.5, fz + 0.42, 0.012, height - fy, 0.012);
      // Fixture reflector trough
      addBox(g, fixtureBodyMat, fx, fy + 0.025, fz, 0.16, 0.045, 1.24);
      // Twin tubes
      addBox(g, tubeMat, fx - 0.04, fy - 0.01, fz, 0.045, 0.037, 1.18);
      addBox(g, tubeMat, fx + 0.04, fy - 0.01, fz, 0.045, 0.037, 1.18);
    }
  }

  // --- 2. Front Wall (z = -halfL) & Back Wall (z = +halfL) ---
  const buildSolidEndWall = (zFace: number, inwardSign: number) => {
    const zCenter = zFace - inwardSign * (wallThick * 0.5);
    // Upper plaster wall
    addBox(
      g,
      plasterMat,
      0,
      (wainscotH + height) * 0.5,
      zCenter,
      ROOM.width + wallThick * 2,
      height - wainscotH,
      wallThick,
    );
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

  // --- 3. North Window Wall (x = -halfW, Left side) ---
  const xWinCenter = -halfW - wallThick * 0.5;
  // Continuous lower wall under windows (0 to windowSill)
  addBox(g, plasterMat, xWinCenter, ROOM.windowSill * 0.5, 0, wallThick, ROOM.windowSill, ROOM.length + wallThick * 2);
  // White tile wainscot along north wall below window sill
  addBox(g, tileMat, -halfW + 0.008, ROOM.windowSill * 0.5, 0, 0.014, ROOM.windowSill, ROOM.length);
  addBox(g, baseboardMat, -halfW + 0.013, 0.055, 0, 0.018, 0.11, ROOM.length);
  // Continuous lintel above windows (windowTop to height)
  const lintelH = height - ROOM.windowTop;
  addBox(g, plasterMat, xWinCenter, ROOM.windowTop + lintelH * 0.5, 0, wallThick, lintelH, ROOM.length + wallThick * 2);

  // Vertical wall piers between & outside the 3 north window bays
  const winSpanH = ROOM.windowTop - ROOM.windowSill;
  const winSpanMidY = (ROOM.windowSill + ROOM.windowTop) * 0.5;
  const northPiers: [number, number][] = [
    [-halfL - wallThick, NORTH_WINDOWS[0].z0],
    [NORTH_WINDOWS[0].z1, NORTH_WINDOWS[1].z0],
    [NORTH_WINDOWS[1].z1, NORTH_WINDOWS[2].z0],
    [NORTH_WINDOWS[2].z1, halfL + wallThick],
  ];
  for (const [z0, z1] of northPiers) {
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

  NORTH_WINDOWS.forEach((bay, bayIdx) => {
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
      addBox(g, darkFrameMat, sx, lowerMidY, cz, 0.024, lowerH, 0.027);
      const pane = addBox(g, glassMat, sx, lowerMidY, cz, 0.006, lowerH - st * 2, sw - st * 2);
      pane.castShadow = false;
      pane.receiveShadow = false;
    };
    drawSash(fx + 0.015, leftCenterZ, halfPaneW);
    drawSash(fx - 0.015, bay.z1 - frameT - halfPaneW * 0.5 - sashOpenOffset, halfPaneW);

    const cloth = new T.MeshStandardMaterial({
      map: tex.banners[bayIdx],
      roughness: 0.91,
      emissiveMap: tex.banners[bayIdx],
      emissive: 0xffffff,
      emissiveIntensity: 0.23,
    });
    addBox(g, cloth, -halfW + 0.052, 2.89, zMid, 0.012, 0.42, bw + 0.21);
    if (bayIdx === 0) {
      const chart = new T.MeshStandardMaterial({ map: tex.notices[2], roughness: 0.8 });
      addBox(g, chart, -halfW + 0.03, 1.88, -1.285, 0.008, 0.98, 0.58);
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
    // Battery-backed green emergency exit sign above front door (glows softly during outage)
    if (door.id === 'front-door') {
      const exitSignMat = makePaint(0x28e072, 0.3, 0.1, {
        emissive: 0x22dc6e,
        emissiveIntensity: 1.45,
        finish: 'emergency',
      });
      addBox(g, aluminumMat, halfW - 0.028, transomTop + 0.15, dz, 0.042, 0.145, 0.36);
      addBox(g, exitSignMat, halfW - 0.052, transomTop + 0.15, dz, 0.008, 0.11, 0.31);
    }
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
  const glass = (group: T.Group, y0: number, y1: number, z0: number, z1: number, offset = 0) => {
    const pane = addBox(group, glassMat, xCorrCenter + offset, (y0 + y1) / 2, (z0 + z1) / 2, 0.008, y1 - y0, z1 - z0);
    pane.castShadow = pane.receiveShadow = false;
  };
  const sill = CORRIDOR_WINDOW.y0 + 0.025;
  const head = CORRIDOR_WINDOW.y1 - 0.025;
  const left = CORRIDOR_WINDOW.z0 + 0.025;
  const right = CORRIDOR_WINDOW.z1 - 0.025;
  const corridorSash = slidingWindow ? new T.Group() : undefined;
  if (corridorSash) {
    const transom = cwMidY + 0.25;
    const edge = cwMid + cwLen / 4;
    glass(g, transom, head, left, right);
    glass(g, sill, transom, left, cwMid);
    glass(g, sill, transom, edge, right);
    glass(corridorSash, sill, transom, cwMid, edge, 0.019);
    addBox(corridorSash, aluminumMat, xCorrCenter + 0.021, (sill + transom) / 2, cwMid + 0.024, 0.035, transom - sill, 0.025);
  } else {
    glass(g, sill, head, left, right);
  }

  // --- 6. Static Wall Colliders (exact doorway gaps preserved!) ---
  // Front wall
  addObstacle(0, -halfL - wallThick * 0.5, ROOM.width + wallThick * 2, wallThick, 'front-wall');
  // Back wall
  addObstacle(0, halfL + wallThick * 0.5, ROOM.width + wallThick * 2, wallThick, 'back-wall');
  // North window wall
  addObstacle(-halfW - wallThick * 0.5, 0, wallThick, ROOM.length + wallThick * 2, 'north-wall');
  // Corridor wall piers (leaving exact openings for front-door and back-door!)
  for (const [z0, z1] of corrPiers) {
    addObstacle(xCorrCenter, (z0 + z1) * 0.5, wallThick, z1 - z0, 'corridor-pier');
  }
  // Corridor high window wall section between doors
  addObstacle(xCorrCenter, cwMid, wallThick, cwLen, 'corridor-window-wall');
  return {
    staticGroup: g,
    corridorSash,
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
