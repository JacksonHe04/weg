import * as T from 'three';
import { addBox, addCylinder, addRod, seededRandom } from '../parts';
import { bay, grade, locate, northern, parapet, planLookYaw, wall, wingWest } from '../site';
import { plan } from '../plan';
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
  const h = variant === 'hero' ? 1024 : 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, w, h);
  if (variant === 'hero') {
    grad.addColorStop(0, '#9a1a1e');
    grad.addColorStop(0.5, '#be242a');
    grad.addColorStop(1, '#841418');
  } else {
    grad.addColorStop(0, '#a6181c');
    grad.addColorStop(1, '#7a1014');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  if (variant === 'hero') {
    // Dramatic golden sunburst rays radiating from lower-center (#106)
    const sunX = w * 0.49;
    const sunY = h * 0.80;
    ctx.save();
    for (let i = 0; i < 36; i++) {
      const a0 = -Math.PI + (i / 36) * Math.PI * 1.15;
      const a1 = a0 + 0.032;
      const r = w * 1.15;
      const rayG = ctx.createRadialGradient(sunX, sunY, 10, sunX, sunY, r * 0.85);
      rayG.addColorStop(0, 'rgba(255, 240, 175, 0.34)');
      rayG.addColorStop(0.45, 'rgba(248, 196, 86, 0.14)');
      rayG.addColorStop(1, 'rgba(180, 40, 20, 0)');
      ctx.fillStyle = rayG;
      ctx.beginPath();
      ctx.moveTo(sunX, sunY);
      ctx.lineTo(sunX + Math.cos(a0) * r, sunY + Math.sin(a0) * r);
      ctx.lineTo(sunX + Math.cos(a1) * r, sunY + Math.sin(a1) * r);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Sweeping golden ribbons across lower third
    for (const [yCtrl, yEnd, alpha] of [
      [0.72, 0.60, 0.36],
      [0.78, 0.68, 0.26],
      [0.83, 0.78, 0.22],
    ]) {
      ctx.strokeStyle = `rgba(255, 218, 120, ${alpha})`;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.90);
      ctx.quadraticCurveTo(w * 0.48, h * yCtrl, w, h * yEnd);
      ctx.stroke();
    }
    const coreG = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 180);
    coreG.addColorStop(0, 'rgba(255, 250, 210, 0.85)');
    coreG.addColorStop(0.35, 'rgba(255, 205, 95, 0.35)');
    coreG.addColorStop(1, 'rgba(200, 50, 20, 0)');
    ctx.fillStyle = coreG;
    ctx.fillRect(0, h * 0.55, w, h * 0.45);

    // Top white cursive slogan
    ctx.fillStyle = '#fff9eb';
    ctx.shadowColor = 'rgba(40, 0, 0, 0.45)';
    ctx.shadowBlur = 8;
    ctx.font = 'bold 72px "Kaiti SC", "STKaiti", "PingFang SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('不负青春  得偿所愿', w * 0.50, h * 0.21);

    // Countdown row with hand-taped jagged white paper "1" (#106 iconic detail!)
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('距离高考只有', w * 0.54, h * 0.345);

    ctx.save();
    ctx.translate(w * 0.635, h * 0.345);
    ctx.rotate(-0.025);
    ctx.fillStyle = '#f5f6f8';
    ctx.shadowColor = 'rgba(0,0,0,0.42)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.moveTo(-64, -56);
    ctx.lineTo(-10, -52);
    ctx.lineTo(15, -60);
    ctx.lineTo(66, -54);
    ctx.lineTo(58, -12);
    ctx.lineTo(68, 18);
    ctx.lineTo(60, 56);
    ctx.lineTo(8, 52);
    ctx.lineTo(-28, 58);
    ctx.lineTo(-68, 50);
    ctx.lineTo(-58, 6);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#b91b22';
    ctx.font = '900 98px "Songti SC", Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('1', 0, 3);
    ctx.restore();

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 56px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('天', w * 0.715, h * 0.345);

    // Main centerpiece: 背水一 [战] 无不胜 / 到 / 底
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 72px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('背水一', w * 0.365, h * 0.525);
    ctx.textAlign = 'left';
    ctx.fillText('无不胜', w * 0.635, h * 0.525);

    const goldG = ctx.createLinearGradient(0, h * 0.41, 0, h * 0.63);
    goldG.addColorStop(0, '#fff2b2');
    goldG.addColorStop(0.5, '#f0be4a');
    goldG.addColorStop(1, '#c98822');
    ctx.fillStyle = goldG;
    ctx.shadowColor = 'rgba(45, 0, 0, 0.55)';
    ctx.shadowBlur = 14;
    ctx.font = '900 220px "Kaiti SC", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.fillText('战', w * 0.50, h * 0.525);

    ctx.fillStyle = '#fff1be';
    ctx.font = 'bold 72px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText('到', w * 0.50, h * 0.69);
    ctx.fillText('底', w * 0.50, h * 0.80);

    // Bottom-right scalloped gold seal badge ("高考加油 / 为梦想而战")
    const bx = w * 0.77;
    const by = h * 0.79;
    ctx.save();
    ctx.translate(bx, by);
    // Ribbon tails
    ctx.fillStyle = '#c88d28';
    ctx.fillRect(-46, 54, 34, 46);
    ctx.fillRect(12, 54, 34, 46);
    // Scalloped circle
    ctx.fillStyle = '#e2ad3c';
    ctx.beginPath();
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const r = i % 2 === 0 ? 92 : 82;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#5c2c0e';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 72, 0, Math.PI * 2);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#3f1907';
    ctx.font = 'bold 24px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('★ ★ ★', 0, -42);
    ctx.font = 'bold 30px "PingFang SC", sans-serif';
    ctx.fillText('高考加油', 0, -6);
    ctx.font = 'bold 26px "PingFang SC", sans-serif';
    ctx.fillText('为梦想而战', 0, 30);
    ctx.restore();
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
  tex.anisotropy = 8;
  return tex;
}

function makeGaokaoBluePillarTexture(charText: string): T.CanvasTexture {
  const w = 320;
  const h = 640;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Bright sky-blue upper gradient + deep ocean-wave lower half (#106)
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, '#88b8e2');
  grad.addColorStop(0.45, '#5e96ca');
  grad.addColorStop(0.65, '#25528c');
  grad.addColorStop(1, '#102d5c');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Crashing ocean wave crests & white spray foam across bottom half
  ctx.fillStyle = 'rgba(235, 246, 255, 0.45)';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.66);
  ctx.quadraticCurveTo(w * 0.32, h * 0.52, w * 0.72, h * 0.64);
  ctx.quadraticCurveTo(w * 0.88, h * 0.70, w, h * 0.62);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#1b4780';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.74);
  ctx.quadraticCurveTo(w * 0.42, h * 0.60, w, h * 0.76);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  const rng = seededRandom(charText.charCodeAt(0) * 131);
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rng() * 0.45})`;
    ctx.beginPath();
    ctx.arc(rng() * w, h * (0.56 + rng() * 0.34), 2 + rng() * 6, 0, Math.PI * 2);
    ctx.fill();
  }

  // Big bold RED brush character with crisp WHITE outline (#106)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '900 186px "Kaiti SC", "STKaiti", "PingFang SC", serif';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 18;
  ctx.strokeText(charText, w * 0.5, h * 0.48);
  ctx.fillStyle = '#c81c1e';
  ctx.fillText(charText, w * 0.5, h * 0.48);

  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeBrickPlazaTexture(): T.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = s;
  c.height = s;
  const ctx = c.getContext('2d')!;
  const rng = seededRandom(2026106);
  ctx.fillStyle = '#8b8783';
  ctx.fillRect(0, 0, s, s);
  const rows = 16;
  const cols = 8;
  const rh = s / rows;
  const cw = s / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + off + 1.5;
      const y = r * rh + 1.5;
      const v = Math.round((rng() - 0.5) * 18);
      const warm = Math.round(rng() * 10);
      ctx.fillStyle = `rgb(${176 + v + warm},${171 + v},${167 + v})`;
      ctx.fillRect(x, y, cw - 3, rh - 3);
    }
  }
  for (let i = 0; i < 4200; i++) {
    const g = Math.round(115 + rng() * 105);
    ctx.fillStyle = `rgba(${g},${g - 2},${g - 3},0.14)`;
    ctx.fillRect(rng() * s, rng() * s, 2, 2);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(9, 5);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Seasonal & Moment-exclusive 3D props cleanly decoupled from Present World geometry:
 * 1. National Day Overhead Five-Star Red Flags (#075 North Gate & #103 Sports East)
 * 2. June 6 Gaokao Eve Countdown & Encouragement Display Boards (#106 Arts Plaza)
 * 3. Thick Winter Snow Drift Mounds (#121 courtyard & 4F open terraces; visible ONLY under snow)
 */
export function createAtmosphereMoments(tex: ClassroomTextures): AtmosphereMomentsController {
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
  // 2. T1 South Shaded Brick Plaza & June 6 Gaokao Eve Boards (#106)
  // -------------------------------------------------------------------------
  const t1PlazaTex = makeBrickPlazaTexture();
  disposableTexs.push(t1PlazaTex);
  const t1PlazaMat = new T.MeshStandardMaterial({
    map: t1PlazaTex,
    normalMap: tex.worn.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughness: 0.92,
    metalness: 0.01,
  });
  t1PlazaMat.userData.finish = 'ground';
  const t1KerbMat = new T.MeshStandardMaterial({
    color: 0x9b9995,
    roughness: 0.9,
    metalness: 0.02,
  });
  t1KerbMat.userData.finish = 'ground';
  const t1TrunkMat = new T.MeshStandardMaterial({
    map: tex.soil,
    normalMap: tex.exteriorBaseConcrete.normalMap,
    normalScale: new T.Vector2(0.75, 0.75),
    color: 0x5c5347,
    roughness: 0.94,
    metalness: 0.0,
  });
  const t1LeafMat = new T.MeshStandardMaterial({
    map: tex.leafCluster,
    alphaTest: 0.44,
    roughness: 0.72,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  t1LeafMat.userData.organic = true;
  t1LeafMat.userData.finish = 'canopy';
  disposableMats.push(t1PlazaMat, t1KerbMat, t1TrunkMat, t1LeafMat);

  // Permanent T1 South Brick Plaza (east bay south of T1, clear of A1 oval porch & lawn mounds)
  const t1PlazaGroup = new T.Group();
  t1PlazaGroup.name = 't1-south-brick-plaza';
  const [px, pz] = locate([163.0, 424.0]);
  t1PlazaGroup.position.set(px, grade, pz);
  t1PlazaGroup.rotation.y = (plan.t1[2] * Math.PI) / 180;
  // Slightly raised interlocking brick court & granite edge kerbs (avoiding lawn mounds)
  const plazaSlab = addBox(t1PlazaGroup, t1PlazaMat, 0, 0.026, 0, 12.8, 0.04, 24.0);
  plazaSlab.castShadow = false;
  plazaSlab.receiveShadow = true;
  for (const [kx, kz, kw, kd] of [
    [-6.45, 0, 0.22, 24.2],
    [6.45, 0, 0.22, 24.2],
    [0, -12.05, 13.1, 0.22],
    [0, 12.05, 13.1, 0.22],
  ]) {
    addBox(t1PlazaGroup, t1KerbMat, kx, 0.04, kz, kw, 0.08, kd);
  }
  root.add(t1PlazaGroup);

  // Dense camphor/magnolia shade trees framing T1 south brick plaza & behind-board greenbelt (#106)
  const t1TreeGeo = new T.PlaneGeometry(1.52, 1.42);
  disposableGeos.push(t1TreeGeo);
  const t1TreeMats: T.Matrix4[] = [];
  const t1TreeCols: T.Color[] = [];
  const t1TreeRng = seededRandom(20260606);
  const addT1ShadeTree = (pe: number, pv: number, sc: number, crownSpread = 1.0, lowCrown = false) => {
    const [tx, tz] = locate([pe, pv]);
    const th = (lowCrown ? 2.15 : 2.85) * sc;
    addCylinder(root, t1TrunkMat, tx, grade + th * 0.5, tz, 0.11 * sc, 0.17 * sc, th, 8);
    for (let b = 0; b < 5; b++) {
      const a = b * 1.26 + pe * 0.25;
      addRod(
        root,
        t1TrunkMat,
        tx,
        grade + th * 0.72,
        tz,
        tx + Math.cos(a) * 1.25 * sc * crownSpread,
        grade + th + 1.15 * sc,
        tz + Math.sin(a) * 1.25 * sc * crownSpread,
        0.042 * sc,
        6,
      );
    }
    const cards = lowCrown ? 54 : 44;
    const cy = grade + th + (lowCrown ? 1.35 : 1.55) * sc;
    for (let i = 0; i < cards; i++) {
      const golden = i * 2.3999632;
      const u = (i + 0.5) / cards;
      const elev = (u - 0.44) * 1.85;
      const rad = (0.3 + Math.sqrt(Math.max(0.08, 1 - elev * elev * 0.48)) * (1.15 + t1TreeRng() * 0.55)) * sc * crownSpread;
      const s = (0.80 + t1TreeRng() * 0.64) * sc;
      dummy.position.set(tx + Math.cos(golden) * rad, cy + elev * 1.45 * sc, tz + Math.sin(golden) * rad);
      dummy.rotation.set((t1TreeRng() - 0.5) * 1.35, t1TreeRng() * Math.PI, t1TreeRng() * Math.PI * 2);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      t1TreeMats.push(dummy.matrix.clone());
      const br = 0.36 + u * 0.34 + t1TreeRng() * 0.18;
      t1TreeCols.push(new T.Color(br * 0.84, br * 0.98, br * 0.60));
    }
  };
  for (const [pe, pv, sc, sp, low] of [
    [158.5, 432.4, 1.18, 0.95, true],
    [164.0, 433.2, 1.24, 0.96, true],
    [169.0, 432.8, 1.20, 0.95, true],
    [173.6, 430.6, 1.14, 0.92, false],
    [154.0, 431.8, 1.12, 0.90, true],
    [173.5, 425.0, 1.06, 0.90, false],
  ] as const) {
    addT1ShadeTree(pe, pv, sc, sp, low);
  }
  if (t1TreeMats.length > 0) {
    const t1FoliageInst = new T.InstancedMesh(t1TreeGeo, t1LeafMat, t1TreeMats.length);
    for (let i = 0; i < t1TreeMats.length; i++) {
      t1FoliageInst.setMatrixAt(i, t1TreeMats[i]);
      t1FoliageInst.setColorAt(i, t1TreeCols[i]);
    }
    t1FoliageInst.instanceMatrix.needsUpdate = true;
    if (t1FoliageInst.instanceColor) t1FoliageInst.instanceColor.needsUpdate = true;
    t1FoliageInst.castShadow = true;
    t1FoliageInst.receiveShadow = true;
    t1FoliageInst.computeBoundingSphere();
    root.add(t1FoliageInst);
  }

  const gaokaoBoardsGroup = new T.Group();
  gaokaoBoardsGroup.name = 'gaokao-eve-boards';
  gaokaoBoardsGroup.visible = false;

  const heroRedTex = makeGaokaoRedBoardTexture('hero');
  const sideRedTex = makeGaokaoRedBoardTexture('side');
  disposableTexs.push(heroRedTex, sideRedTex);

  const frameMat = new T.MeshStandardMaterial({
    color: 0x5c514a,
    roughness: 0.56,
    metalness: 0.48,
  });
  frameMat.userData.finish = 'moment-prop';
  const heroBoardMat = new T.MeshStandardMaterial({
    map: heroRedTex,
    roughness: 0.78,
    metalness: 0.02,
  });
  heroBoardMat.userData.finish = 'moment-prop';
  const sideBoardMat = new T.MeshStandardMaterial({
    map: sideRedTex,
    roughness: 0.84,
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

  // Place June 6 countdown boards on T1 South Shaded Brick Plaza [165.2, 428.4], angled gently so right edge is closer & left cards recede (#106)
  // Viewer at [162.8, 423.8] looks South-Southeast (SSE), clear of A1 oval portal, with dense trees & grass strip behind
  const plazaAnchor = new T.Group();
  const [bx, bz] = locate([165.2, 428.4]);
  plazaAnchor.position.set(bx, grade, bz);
  plazaAnchor.rotation.y = planLookYaw([165.2, 428.4], [162.8, 423.8]) + Math.PI - 0.22;

  // Green lawn border strip immediately behind the boards so the gap between hero & right board shows grass (#106)
  const grassStripMat = new T.MeshStandardMaterial({ color: 0x3b4e2b, roughness: 0.94, metalness: 0.0 });
  grassStripMat.userData.finish = 'ground';
  disposableMats.push(grassStripMat);
  addBox(plazaAnchor, grassStripMat, 0, 0.048, -1.65, 14.5, 0.03, 3.1);

  const addBoardStand = (
    localX: number,
    localZ: number,
    width: number,
    height: number,
    yBottom: number,
    mat: T.Material,
    yaw = 0,
    withRightTrussWing = false,
  ) => {
    const holder = new T.Group();
    holder.position.set(localX, 0, localZ);
    holder.rotation.y = yaw;
    const postH = yBottom + height + 0.06;
    for (const sx of [-width * 0.45, width * 0.45]) {
      addBox(holder, frameMat, sx, postH * 0.5, -0.05, 0.05, postH, 0.05);
      addBox(holder, frameMat, sx, 0.035, -0.52, 0.07, 0.07, 1.0);
      addRod(holder, frameMat, sx, 0.05, -0.96, sx, postH * 0.62, -0.05, 0.024, 6);
    }
    if (withRightTrussWing) {
      // Exposed steel truss A-frame visible in the grass gap just right of hero board (#106!)
      const rx = width * 0.5 + 0.58;
      addRod(holder, frameMat, width * 0.48, 0.04, -0.05, rx, 0.04, -0.65, 0.022, 6);
      addRod(holder, frameMat, width * 0.48, 1.48, -0.05, rx, 1.42, -0.65, 0.022, 6);
      addRod(holder, frameMat, rx, 0.04, -0.65, rx, 1.48, -0.65, 0.024, 6);
      addRod(holder, frameMat, width * 0.48, 0.04, -0.05, rx, 1.42, -0.65, 0.018, 6);
    }
    addBox(holder, boardBackMat, 0, yBottom + height * 0.5, -0.015, width + 0.04, height + 0.04, 0.04);
    addBox(holder, mat, 0, yBottom + height * 0.5, 0.02, width, height, 0.02);
    plazaAnchor.add(holder);
  };

  // Giant square-portrait hero red countdown board (#106)
  addBoardStand(0, 0, 3.92, 3.82, 0.06, heroBoardMat, 0, true);

  // Right flanking blue wave card 「走」 with visible grass/truss gap (#106 right edge)
  const zouTex = makeGaokaoBluePillarTexture('走');
  disposableTexs.push(zouTex);
  const zouMat = new T.MeshStandardMaterial({ map: zouTex, roughness: 0.82, metalness: 0.02 });
  zouMat.userData.finish = 'moment-prop';
  disposableMats.push(zouMat);
  addBoardStand(3.96, 0.28, 1.08, 1.88, 0.06, zouMat, -0.05);

  // Flanking ocean-blue pillar cut-out cards reading 放 肆 拼 搏 on viewer's left (-X local, #106 iconic layout)
  const blueChars = ['放', '肆', '拼', '搏'] as const;
  for (let i = 0; i < blueChars.length; i++) {
    const charTex = makeGaokaoBluePillarTexture(blueChars[i]);
    disposableTexs.push(charTex);
    const charMat = new T.MeshStandardMaterial({
      map: charTex,
      roughness: 0.82,
      metalness: 0.02,
    });
    charMat.userData.finish = 'moment-prop';
    disposableMats.push(charMat);
    const px = -5.68 + i * 1.09;
    const pz = 0.24 - i * 0.05;
    addBoardStand(px, pz, 0.94, 2.08, 0.06, charMat, 0.04);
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
