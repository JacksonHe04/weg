import * as T from 'three';
import { addBox, addCylinder, addRod, seededRandom } from '../parts';
import { bay, grade, locate, northern, parapet, planLookYaw, wall, wingWest } from '../site';
import type { ClassroomTextures } from '../textures';

export interface AtmosphereMomentsController {
  group: T.Group;
  setActiveMoment: (momentId: string | null) => void;
  setSnowStrength: (snowStrength: number) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
}

function makeFlagTexture(): T.CanvasTexture {
  const w = 384;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#de1b18';
  ctx.fillRect(0, 0, w, h);

  // Subtle fabric weave texture
  const rng = seededRandom(19491001);
  for (let i = 0; i < 2400; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,215,175,0.045)' : 'rgba(90,6,4,0.055)';
    ctx.fillRect(rng() * w, rng() * h, 2, 2);
  }

  const drawStar = (cx: number, cy: number, outerR: number, rotRad: number) => {
    const innerR = outerR * 0.382;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotRad);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI * 0.5 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = '#ffde00';
    ctx.fill();
    ctx.restore();
  };

  // Standard 30x20 grid proportional layout
  const u = w / 30;
  const v = h / 20;
  const bigX = 5 * u;
  const bigY = 5 * v;
  drawStar(bigX, bigY, 3 * u, 0);

  const smalls: readonly [number, number][] = [
    [10 * u, 2 * v],
    [12 * u, 4 * v],
    [12 * u, 7 * v],
    [10 * u, 9 * v],
  ];
  for (const [sx, sy] of smalls) {
    const rot = Math.atan2(bigY - sy, bigX - sx) + Math.PI * 0.5;
    drawStar(sx, sy, u, rot);
  }

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function makeGaokaoRedBoardTexture(variant: 'hero' | 'side'): T.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (variant === 'hero') {
    grad.addColorStop(0, '#a6141a');
    grad.addColorStop(0.55, '#b81920');
    grad.addColorStop(1, '#8c0f15');
  } else {
    grad.addColorStop(0, '#b51a1d');
    grad.addColorStop(1, '#921118');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle celebratory geometric stripes
  ctx.fillStyle = 'rgba(255, 226, 130, 0.14)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.78);
  ctx.quadraticCurveTo(w * 0.45, h * 0.62, w, h * 0.85);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 232, 165, 0.72)';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, w - 28, h - 28);

  if (variant === 'hero') {
    // Festive hero Gaokao Eve countdown banner ("不负青春 得偿所愿 / 距离高考只有 1 天")
    ctx.fillStyle = '#fff5cf';
    ctx.font = 'bold 64px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('不负青春　得偿所愿', w * 0.5, 118);

    // Sub-ribbon
    ctx.fillStyle = '#fde078';
    ctx.fillRect(w * 0.16, 174, w * 0.68, 5);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('距离高考只有', w * 0.56, 304);

    // Big bold "1" badge
    ctx.save();
    ctx.fillStyle = '#fff3b8';
    ctx.shadowColor = 'rgba(80, 0, 0, 0.45)';
    ctx.shadowBlur = 12;
    ctx.font = '900 164px "Songti SC", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('1', w * 0.65, 294);
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 54px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('天', w * 0.72, 304);

    ctx.fillStyle = 'rgba(255, 238, 194, 0.94)';
    ctx.font = 'bold 34px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('安徽省青阳中学 · 2022 届高三冲刺', w * 0.5, 424);
  } else {
    ctx.fillStyle = '#ffefba';
    ctx.font = 'bold 84px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('背水一战　无往不胜', w * 0.5, 176);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText('六月芳华　梦想启航', w * 0.5, 326);
  }

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

function makeGaokaoBluePillarTexture(charText: string): T.CanvasTexture {
  const w = 256;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#3692cc');
  grad.addColorStop(0.5, '#1e66ad');
  grad.addColorStop(1, '#144482');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Cloud / wave motif
  ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.88, w * 0.65, Math.PI, 0);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
  ctx.lineWidth = 6;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(12, 42, 88, 0.38)';
  ctx.shadowBlur = 10;
  ctx.font = '900 132px "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(charText, w * 0.5, h * 0.44);

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fff5c8';
  ctx.font = 'bold 26px "PingFang SC", sans-serif';
  ctx.fillText('冲刺', w * 0.5, h * 0.76);

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/**
 * Seasonal & Moment-exclusive 3D props cleanly decoupled from Present World geometry:
 * 1. National Day Overhead Five-Star Red Flags (#075 North Gate & #103 Sports East)
 * 2. June 6 Gaokao Eve Countdown & Encouragement Display Boards (#106 Arts Plaza)
 * 3. Thick Winter Snow Drift Mounds (#121 courtyard & 4F open terraces; visible ONLY under snow)
 */
export function createAtmosphereMoments(_tex: ClassroomTextures): AtmosphereMomentsController {
  const root = new T.Group();
  root.name = 'atmosphere-moments';

  const disposableGeos: T.BufferGeometry[] = [];
  const disposableMats: T.Material[] = [];
  const disposableTexs: T.Texture[] = [];

  // -------------------------------------------------------------------------
  // 1. National Day Overhead Five-Star Red Flag Array (#075 & #103)
  // -------------------------------------------------------------------------
  const nationalDayFlagsGroup = new T.Group();
  nationalDayFlagsGroup.name = 'national-day-flags';
  nationalDayFlagsGroup.visible = false;

  const flagTex = makeFlagTexture();
  disposableTexs.push(flagTex);

  const flagUniforms = { uTime: { value: 0 } };
  const flagMat = new T.MeshStandardMaterial({
    map: flagTex,
    roughness: 0.72,
    metalness: 0.02,
    emissive: new T.Color(0xffffff),
    emissiveMap: flagTex,
    emissiveIntensity: 0.28,
    side: T.DoubleSide,
  });
  flagMat.userData.finish = 'moment-prop';
  flagMat.customProgramCacheKey = () => 'moment-national-flag-v1';
  flagMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = flagUniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float drop = clamp(-transformed.y / 0.64, 0.0, 1.0);
         vec3 instPos = vec3(0.0);
         #ifdef USE_INSTANCING
           instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
         float phase = instPos.x * 0.65 + instPos.z * 0.85;
         float ripple = sin(uTime * 3.1 + phase + transformed.x * 3.8) * 0.055 * drop
                      + cos(uTime * 5.2 + phase * 1.4 - transformed.y * 4.5) * 0.022 * drop;
         transformed.z += ripple;
         transformed.x += sin(uTime * 1.8 + phase) * 0.028 * drop;`,
      );
  };
  disposableMats.push(flagMat);

  const ropeMat = new T.MeshStandardMaterial({
    color: 0x26292e,
    roughness: 0.74,
    metalness: 0.25,
  });
  ropeMat.userData.finish = 'moment-prop';
  disposableMats.push(ropeMat);

  const flagW = 1.08;
  const flagH = 0.72;
  const flagGeo = new T.PlaneGeometry(flagW, flagH, 6, 4);
  flagGeo.translate(0, -flagH * 0.5, 0);
  disposableGeos.push(flagGeo);

  const flagMatrices: T.Matrix4[] = [];
  const dummy = new T.Object3D();

  const addFlagRopeSpan = (
    p0: readonly [number, number],
    p1: readonly [number, number],
    y: number,
    count: number,
    sag = 0.22,
  ) => {
    const [x0, z0] = locate(p0);
    const [x1, z1] = locate(p1);
    const dx = x1 - x0;
    const dz = z1 - z0;
    const spanLen = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx, dz) + Math.PI * 0.5;
    // Slight catenary split into 2 segments for overhead cable
    const midX = (x0 + x1) * 0.5;
    const midZ = (z0 + z1) * 0.5;
    addRod(nationalDayFlagsGroup, ropeMat, x0, y, z0, midX, y - sag, midZ, 0.014, 5);
    addRod(nationalDayFlagsGroup, ropeMat, midX, y - sag, midZ, x1, y, z1, 0.014, 5);
    // Support posts where rope meets flanking roadside edges
    for (const [px, pz] of [
      [x0, z0],
      [x1, z1],
    ]) {
      addCylinder(nationalDayFlagsGroup, ropeMat, px, (grade + y) * 0.5, pz, 0.028, 0.036, y - grade, 6);
    }

    const usable = spanLen > 2 ? count : 1;
    for (let i = 0; i < usable; i++) {
      const t = (i + 0.5) / usable;
      const fx = x0 + dx * t;
      const fz = z0 + dz * t;
      const dropY = y - 4 * sag * t * (1 - t);
      dummy.position.set(fx, dropY, fz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flagMatrices.push(dummy.matrix.clone());
    }
  };

  // North Gate Main Avenue (#075): dense multi-row overhead red flags spanning road v = 62 .. 170
  const northAvenueVs = [62, 68, 74, 80, 86, 92, 98, 104, 110, 116, 122, 128, 134, 140, 146, 152, 158, 164, 170];
  for (let i = 0; i < northAvenueVs.length; i++) {
    const vPos = northAvenueVs[i];
    const hY = grade + 4.10 + (i % 2) * 0.22;
    addFlagRopeSpan([221.3, vPos], [234.1, vPos], hY, 9, 0.22);
  }
  // Longitudinal flanking rows along North Avenue sidewalks (#075 tree-canopy framing)
  for (const sideE of [221.6, 233.8]) {
    addFlagRopeSpan([sideE, 62], [sideE, 154], grade + 4.05, 24, 0.14);
  }

  // Athletics East Side / Sports Fence Line (#103 dusk view looking East over athletics fence & N1/trees)
  const sportsEastVs = [80, 95, 110, 125, 140];
  for (const vPos of sportsEastVs) {
    addFlagRopeSpan([208.5, vPos], [221.3, vPos], grade + 5.05, 5, 0.2);
  }
  addFlagRopeSpan([221.3, 76], [221.3, 146], grade + 4.88, 14, 0.12);

  if (flagMatrices.length > 0) {
    const instFlags = new T.InstancedMesh(flagGeo, flagMat, flagMatrices.length);
    flagMatrices.forEach((m, idx) => instFlags.setMatrixAt(idx, m));
    instFlags.instanceMatrix.needsUpdate = true;
    instFlags.castShadow = true;
    instFlags.receiveShadow = true;
    nationalDayFlagsGroup.add(instFlags);
  }
  root.add(nationalDayFlagsGroup);

  // -------------------------------------------------------------------------
  // 2. June 6 Gaokao Eve Countdown & Encouragement Boards (#106 Arts Plaza)
  // -------------------------------------------------------------------------
  const gaokaoBoardsGroup = new T.Group();
  gaokaoBoardsGroup.name = 'gaokao-eve-boards';
  gaokaoBoardsGroup.visible = false;

  const heroRedTex = makeGaokaoRedBoardTexture('hero');
  const sideRedTex = makeGaokaoRedBoardTexture('side');
  disposableTexs.push(heroRedTex, sideRedTex);

  const frameMat = new T.MeshStandardMaterial({
    color: 0xc2c6cc,
    roughness: 0.45,
    metalness: 0.58,
  });
  frameMat.userData.finish = 'moment-prop';
  const heroBoardMat = new T.MeshStandardMaterial({
    map: heroRedTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  heroBoardMat.userData.finish = 'moment-prop';
  const sideBoardMat = new T.MeshStandardMaterial({
    map: sideRedTex,
    roughness: 0.86,
    metalness: 0.02,
  });
  sideBoardMat.userData.finish = 'moment-prop';
  const boardBackMat = new T.MeshStandardMaterial({
    color: 0x3b4048,
    roughness: 0.78,
    metalness: 0.22,
  });
  boardBackMat.userData.finish = 'moment-prop';
  disposableMats.push(frameMat, heroBoardMat, sideBoardMat, boardBackMat);

  // Place boards on plaza-a1-east ([163.5..194.5, 441..473]), with front (+Z local) facing NNW toward [174.5, 441.5]
  // Note: planLookYaw(cam, target) aims -Z local toward target, so adding Math.PI aims +Z graphic front toward cam!
  const plazaAnchor = new T.Group();
  const [bx, bz] = locate([181.5, 456.8]);
  plazaAnchor.position.set(bx, grade, bz);
  plazaAnchor.rotation.y = planLookYaw([181.5, 456.8], [174.5, 441.5]) + Math.PI;

  const addBoardStand = (
    localX: number,
    localZ: number,
    width: number,
    height: number,
    yBottom: number,
    mat: T.Material,
    yaw = 0,
  ) => {
    const holder = new T.Group();
    holder.position.set(localX, 0, localZ);
    holder.rotation.y = yaw;
    // Steel posts & rear weighted A-frame stabilizers
    const postH = yBottom + height + 0.08;
    for (const sx of [-width * 0.44, width * 0.44]) {
      addBox(holder, frameMat, sx, postH * 0.5, -0.05, 0.06, postH, 0.06);
      // Rear foot brace
      addBox(holder, frameMat, sx, 0.04, -0.45, 0.08, 0.08, 0.9);
      addRod(holder, frameMat, sx, 0.05, -0.82, sx, postH * 0.65, -0.05, 0.025, 6);
    }
    // Backing board + front graphic panel
    addBox(holder, boardBackMat, 0, yBottom + height * 0.5, -0.015, width + 0.06, height + 0.06, 0.05);
    addBox(holder, mat, 0, yBottom + height * 0.5, 0.02, width, height, 0.02);
    plazaAnchor.add(holder);
  };

  // Hero central red countdown board (facing +Z local = NNW toward plaza camera)
  addBoardStand(0, 0, 4.4, 3.1, 0.28, heroBoardMat, 0);
  // Secondary flanking red encouragement wing angled slightly inward on viewer's right (+X local)
  addBoardStand(4.15, 0.65, 2.8, 2.25, 0.28, sideBoardMat, -0.22);

  // Flanking ocean-blue pillar cut-out cards reading 放 肆 拼 搏 on viewer's left (-X local, #106 iconic layout)
  const blueChars = ['放', '肆', '拼', '搏'] as const;
  for (let i = 0; i < blueChars.length; i++) {
    const charTex = makeGaokaoBluePillarTexture(blueChars[i]);
    disposableTexs.push(charTex);
    const charMat = new T.MeshStandardMaterial({
      map: charTex,
      roughness: 0.84,
      metalness: 0.02,
    });
    charMat.userData.finish = 'moment-prop';
    disposableMats.push(charMat);
    const px = -6.05 + i * 1.05;
    const pz = 0.85 - i * 0.22;
    addBoardStand(px, pz, 0.88, 2.25, 0.14 + (i % 2) * 0.06, charMat, 0.14);
  }

  gaokaoBoardsGroup.add(plazaAnchor);
  root.add(gaokaoBoardsGroup);

  // -------------------------------------------------------------------------
  // 3. Sculpted Winter Snow Drifts & Terrace Heaps (#121 extra thick snow)
  // -------------------------------------------------------------------------
  const snowDriftsGroup = new T.Group();
  snowDriftsGroup.name = 'winter-snow-drifts';
  snowDriftsGroup.visible = false;

  const driftMat = new T.MeshStandardMaterial({
    color: 0xeef3fa,
    roughness: 0.88,
    metalness: 0.0,
  });
  driftMat.userData.finish = 'ground';
  disposableMats.push(driftMat);

  // Smooth cosine-bell snowbank geometry whose outer-rim normal tapers cleanly to (0, 1, 0)
  // so mounds blend seamlessly into the snow-covered ground without a dark oval crease.
  const bellGeo = new T.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const bellPos = bellGeo.attributes.position;
  for (let i = 0; i < bellPos.count; i++) {
    const px = bellPos.getX(i);
    const pz = bellPos.getZ(i);
    const r = Math.min(1, Math.hypot(px, pz));
    const bellY = 0.5 + 0.5 * Math.cos(r * Math.PI);
    bellPos.setY(i, bellY);
  }
  bellPos.needsUpdate = true;
  bellGeo.computeVertexNormals();
  disposableGeos.push(bellGeo);

  const driftMatrices: T.Matrix4[] = [];
  const driftRng = seededRandom(20261216);
  const pushDrift = (wx: number, wy: number, wz: number, rx: number, ry: number, rz: number, rot = 0) => {
    dummy.position.set(wx, wy, wz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(rx, ry, rz);
    dummy.updateMatrix();
    driftMatrices.push(dummy.matrix.clone());
  };

  // Courtyard thick snow mounds between T1..T5 + 4F open terraces
  const tBlocks = [
    { x: 0, z0: -38, z1: wingWest - bay, tw: wingWest },
    ...northern.map((b) => ({ x: b.x, z0: b.z - 38, z1: b.z + 45 - bay, tw: b.z + 45 })),
  ];
  for (let bi = 0; bi < tBlocks.length; bi++) {
    const blk = tBlocks[bi];
    // 4F open outdoor terrace snow drifts atop W4 wing! (#121 key requirement)
    const terraceX = blk.x + (parapet - wall) * 0.5;
    const terraceZ = (blk.z1 + blk.tw) * 0.5;
    for (let k = 0; k < 5; k++) {
      const dx = (driftRng() - 0.5) * (wall + parapet - 1.4);
      const dz = (driftRng() - 0.5) * (bay - 1.6);
      pushDrift(
        terraceX + dx,
        11.33,
        terraceZ + dz,
        1.1 + driftRng() * 1.1,
        0.16 + driftRng() * 0.14,
        1.2 + driftRng() * 1.1,
        driftRng() * Math.PI,
      );
    }

    // Thick courtyard drifts along building north plinths & tree lawn beds
    if (bi < tBlocks.length - 1) {
      const midX = (blk.x + tBlocks[bi + 1].x) * 0.5;
      for (let m = 0; m < 12; m++) {
        const dz = blk.z0 + 4 + (m / 11) * (blk.tw - blk.z0 - 8);
        if (Math.abs(dz - (northern[0].opening ?? -999)) < 5) continue;
        pushDrift(
          midX + (driftRng() - 0.5) * 9.5,
          grade - 0.02,
          dz + (driftRng() - 0.5) * 2.5,
          2.0 + driftRng() * 2.2,
          0.18 + driftRng() * 0.18,
          1.8 + driftRng() * 2.0,
          driftRng() * Math.PI,
        );
      }
    }
  }

  // Pond banks, South Plaza & North Gate verge thick drifted snowbanks
  const planDriftZones: readonly [number, number, number, number][] = [
    [221, 412, 3.2, 0.28],
    [268, 415, 3.4, 0.26],
    [215, 378, 3.6, 0.30],
    [298, 366, 3.5, 0.28],
    [214, 286, 3.2, 0.26],
    [222, 102, 2.8, 0.24],
    [234, 108, 2.8, 0.24],
    [164, 434, 3.0, 0.25],
    [104, 438, 3.8, 0.30],
  ];
  for (const [pe, pv, r, h] of planDriftZones) {
    const [wx, wz] = locate([pe, pv]);
    pushDrift(wx, grade - 0.02, wz, r, h, r * 0.82, driftRng() * Math.PI);
    pushDrift(wx + (driftRng() - 0.5) * 3.5, grade - 0.02, wz + (driftRng() - 0.5) * 3.5, r * 0.72, h * 0.85, r * 0.75, driftRng() * Math.PI);
  }

  if (driftMatrices.length > 0) {
    const instDrifts = new T.InstancedMesh(bellGeo, driftMat, driftMatrices.length);
    driftMatrices.forEach((m, idx) => instDrifts.setMatrixAt(idx, m));
    instDrifts.instanceMatrix.needsUpdate = true;
    instDrifts.castShadow = false;
    instDrifts.receiveShadow = true;
    snowDriftsGroup.add(instDrifts);
  }
  root.add(snowDriftsGroup);

  return {
    group: root,
    setActiveMoment(momentId: string | null) {
      nationalDayFlagsGroup.visible = momentId === 'national-day';
      gaokaoBoardsGroup.visible = momentId === 'gaokao-eve';
    },
    setSnowStrength(snowStrength: number) {
      snowDriftsGroup.visible = snowStrength > 0.35;
    },
    update(elapsed: number) {
      if (nationalDayFlagsGroup.visible) {
        flagUniforms.uTime.value = elapsed;
      }
    },
    dispose() {
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTexs) t.dispose();
      root.removeFromParent();
    },
  };
}
