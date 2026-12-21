import * as T from 'three';
import { addBox, addCylinder, addRod, batchStaticGroup, seededRandom } from '../parts';
import { bay, grade, locate, northern, parapet, planLookYaw, wall, wingWest } from '../site';
import { plan } from '../plan';
import type { ClassroomTextures } from '../../environment/textures';
import { createStoryArcController, type StoryArcController } from '../../../../classroom/storyArc';
import type { CampusGateSystem } from './gatesAndPerimeter';

export interface AtmosphereMomentsController {
  group: T.Group;
  setActiveMoment: (momentId: string | null) => void;
  setSnowStrength: (snowStrength: number) => void;
  update: (elapsed: number) => void;
  dispose: () => void;
  storyArc: StoryArcController;
  gateSystem: CampusGateSystem | null;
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
  ctx.fillStyle = '#4e4a47';
  ctx.fillRect(0, 0, s, s);
  const rows = 20;
  const cols = 10;
  const rh = s / rows;
  const cw = s / cols;
  for (let r = 0; r < rows; r++) {
    const off = (r % 2) * (cw * 0.5);
    for (let k = -1; k <= cols; k++) {
      const x = k * cw + off + 1.5;
      const y = r * rh + 1.5;
      const v = Math.round((rng() - 0.5) * 18);
      const warm = Math.round(rng() * 10);
      ctx.fillStyle = `rgb(${116 + v + warm},${108 + v},${102 + v})`;
      ctx.fillRect(x, y, cw - 3, rh - 3);
    }
  }
  for (let i = 0; i < 4200; i++) {
    const g = Math.round(76 + rng() * 75);
    ctx.fillStyle = `rgba(${g},${g - 2},${g - 3},0.16)`;
    ctx.fillRect(rng() * s, rng() * s, 2, 2);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(11, 6);
  tex.anisotropy = 8;
  return tex;
}

/**
 * Seasonal & Moment-exclusive 3D props cleanly decoupled from Present World geometry:
 * 1. National Day Overhead Five-Star Red Flags (#075 North Gate & #103 Sports East)
 * 2. June 6 Gaokao Eve Countdown & Encouragement Display Boards (#106 Arts Plaza)
 * 3. Thick Winter Snow Drift Mounds (#121 courtyard & 4F open terraces; visible ONLY under snow)
 */
function makeDirtyWinterSnowTexture(): T.CanvasTexture {
  const s = 512;
  const canvas = document.createElement('canvas');
  canvas.width = s;
  canvas.height = s;
  const ctx = canvas.getContext('2d')!;
  const rng = seededRandom(20261221);
  // Crisp off-white granular winter snow base speckled with dark soil/grass stipple (#121)
  ctx.fillStyle = '#dde1e5';
  ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < 360; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const r = 6 + rng() * 24;
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    const kind = rng();
    if (kind < 0.28) {
      g.addColorStop(0, `rgba(96,90,78,${0.14 + rng() * 0.16})`);
    } else if (kind < 0.56) {
      g.addColorStop(0, `rgba(174,178,182,${0.18 + rng() * 0.16})`);
    } else {
      g.addColorStop(0, `rgba(244,246,248,${0.26 + rng() * 0.22})`);
    }
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // High-frequency dark earth, dry grass stems & slush specks poking through real winter snow (#121)
  for (let i = 0; i < 3200; i++) {
    const x = rng() * s;
    const y = rng() * s;
    const dark = rng() < 0.26;
    ctx.fillStyle = dark
      ? rng() < 0.55
        ? `rgba(42,38,32,${0.48 + rng() * 0.36})`
        : `rgba(74,68,54,${0.34 + rng() * 0.34})`
      : `rgba(242,245,248,${0.28 + rng() * 0.34})`;
    ctx.fillRect(x, y, 1.5 + rng() * 2.2, 1.5 + rng() * 2.2);
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(1, 1);
  tex.anisotropy = 4;
  return tex;
}

export function createAtmosphereMoments(
  tex: ClassroomTextures,
  gateSystem: CampusGateSystem | null = null,
): AtmosphereMomentsController {
  const root = new T.Group();
  root.name = 'atmosphere-moments';

  const disposableGeos: T.BufferGeometry[] = [];
  const disposableMats: T.Material[] = [];
  const disposableTexs: T.Texture[] = [];

  // -------------------------------------------------------------------------
  // 1. National Day Overhead Five-Star Red Flag Canopy (#075 & #103)
  // -------------------------------------------------------------------------
  const nationalDayFlagsGroup = new T.Group();
  nationalDayFlagsGroup.name = 'national-day-flags';
  nationalDayFlagsGroup.visible = false;

  const flagTex = makeFlagTexture();
  disposableTexs.push(flagTex);

  const flagUniforms = { uTime: { value: 0 } };
  const flagMat = new T.MeshStandardMaterial({
    map: flagTex,
    roughness: 0.54,
    metalness: 0.02,
    emissive: new T.Color(0xff4c36),
    emissiveMap: flagTex,
    emissiveIntensity: 0.66,
    side: T.DoubleSide,
  });
  flagMat.userData.finish = 'moment-prop';
  flagMat.customProgramCacheKey = () => 'moment-national-flag-v2';
  flagMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = flagUniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float drop = clamp(-transformed.y / 0.50, 0.0, 1.0);
         vec3 instPos = vec3(0.0);
         #ifdef USE_INSTANCING
           instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
         float phase = instPos.x * 1.15 + instPos.z * 0.92;
         float curl = sin(phase * 1.9 + transformed.x * 4.5) * 0.048 * drop
                    + cos(phase * 2.7 - transformed.y * 3.8) * 0.026 * drop;
         float ripple = sin(uTime * 3.1 + phase + transformed.x * 3.8) * 0.045 * drop
                      + cos(uTime * 5.2 + phase * 1.4 - transformed.y * 4.5) * 0.02 * drop;
         transformed.z += curl + ripple;
         transformed.x += sin(uTime * 1.8 + phase) * 0.024 * drop;`,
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

  const flagW = 0.54;
  const flagH = 0.37;
  const flagGeo = new T.PlaneGeometry(flagW, flagH, 6, 4);
  flagGeo.translate(0, -flagH * 0.5, 0);
  disposableGeos.push(flagGeo);

  const flagMatrices: T.Matrix4[] = [];
  const dummy = new T.Object3D();
  const flagRng = seededRandom(19491002);

  const addFlagRopeSpan = (
    p0: readonly [number, number],
    p1: readonly [number, number],
    y: number,
    count: number,
    sag = 0.26,
    addPoles = true,
    flutter = false,
    targetMatrices: T.Matrix4[] = flagMatrices,
    yawBias = 0,
  ) => {
    const [x0, z0] = locate(p0);
    const [x1, z1] = locate(p1);
    const dx = x1 - x0;
    const dz = z1 - z0;
    const spanLen = Math.hypot(dx, dz) || 1;
    const yaw = Math.atan2(dx, dz) + Math.PI * 0.5;
    const midX = (x0 + x1) * 0.5;
    const midZ = (z0 + z1) * 0.5;
    addRod(nationalDayFlagsGroup, ropeMat, x0, y, z0, midX, y - sag, midZ, 0.004, 5);
    addRod(nationalDayFlagsGroup, ropeMat, midX, y - sag, midZ, x1, y, z1, 0.004, 5);
    if (addPoles) {
      for (const [px, pz] of [
        [x0, z0],
        [x1, z1],
      ]) {
        addCylinder(nationalDayFlagsGroup, ropeMat, px, (grade + y) * 0.5, pz, 0.024, 0.032, y - grade, 6);
      }
    }

    const usable = spanLen > 2 ? count : 1;
    for (let i = 0; i < usable; i++) {
      const t = (i + 0.5) / usable;
      const fx = x0 + dx * t;
      const fz = z0 + dz * t;
      const dropY = y - 4 * sag * t * (1 - t);
      dummy.position.set(fx, dropY, fz);
      if (flutter) {
        dummy.rotation.set(
          0.18 + flagRng() * 0.55,
          yaw + yawBias + (flagRng() - 0.5) * 0.85,
          (flagRng() - 0.5) * 0.32,
        );
      } else {
        dummy.rotation.set(0, yaw + yawBias, 0);
      }
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      targetMatrices.push(dummy.matrix.clone());
    }
  };

  // North Gate Main Avenue (#075): airy sunlit overhead five-star red flag canopy spanning v = 56 .. 236
  for (let i = 0; i < 120; i++) {
    const vPos = 56 + i * 1.5;
    const tier = i % 3;
    const lift = vPos >= 94 && vPos <= 103 ? 2.3 : 0;
    const baseY = (tier === 0 ? 2.7 : tier === 1 ? 3.2 : 3.72) + lift;
    addFlagRopeSpan([221.3, vPos], [234.1, vPos], grade + baseY, 12, 0.25, i % 10 === 0, true);
  }
  // Extra mid-distance canopy rows (v = 68..232), lifted clear of #103 eye-level lens zone
  for (let vPos = 68; vPos <= 232; vPos += 2.15) {
    if (vPos >= 94 && vPos <= 103) continue;
    addFlagRopeSpan([222.0, vPos], [233.4, vPos], grade + 2.5, 11, 0.21, false, true);
  }
  // Longitudinal flanking rows along North Avenue sidewalks (#075)
  for (const sideE of [221.7, 233.7]) {
    addFlagRopeSpan([sideE, 58], [sideE, 93], grade + 3.3, 12, 0.12, false, true);
    addFlagRopeSpan([sideE, 104], [sideE, 236], grade + 3.3, 46, 0.14, false, true);
  }

  // Moment-only overarching green avenue tree canopies framing flanks & upper arch (#075)
  const ndTrunkMat = new T.MeshStandardMaterial({
    map: tex.soil,
    color: 0x4f4538,
    roughness: 0.94,
    metalness: 0.0,
  });
  ndTrunkMat.userData.finish = 'moment-prop';
  const ndLeafMat = new T.MeshStandardMaterial({
    map: tex.leafCluster,
    alphaTest: 0.42,
    roughness: 0.72,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  ndLeafMat.userData.finish = 'moment-prop';
  const ndLeafGeo = new T.PlaneGeometry(1.78, 1.68);
  disposableGeos.push(ndLeafGeo);
  disposableMats.push(ndTrunkMat, ndLeafMat);

  const ndLeafMats: T.Matrix4[] = [];
  const ndLeafCols: T.Color[] = [];
  const ndRng = seededRandom(19491003);
  const addNorthMomentTree = (pe: number, pv: number, leanInward: number, scale: number) => {
    const [tx, tz] = locate([pe, pv]);
    const [lx, lz] = locate([pe + leanInward, pv]);
    const trunkH = 3.6 * scale;
    addCylinder(nationalDayFlagsGroup, ndTrunkMat, tx, grade + trunkH * 0.5, tz, 0.11 * scale, 0.16 * scale, trunkH, 7);
    const cy = grade + 6.15 * scale;
    for (let k = 0; k < 56; k++) {
      const u = (k + 0.5) / 56;
      const phi = k * 2.3999632;
      const elev = (u - 0.42) * 1.95;
      const rad = (0.35 + Math.sqrt(Math.max(0.08, 1 - elev * elev * 0.45)) * (1.65 + ndRng() * 0.85)) * scale;
      dummy.position.set(lx + Math.cos(phi) * rad, cy + elev * 1.75 * scale, lz + Math.sin(phi) * rad);
      dummy.rotation.set((ndRng() - 0.5) * 1.4, ndRng() * Math.PI, ndRng() * Math.PI * 2);
      const s = (0.95 + ndRng() * 0.75) * scale;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      ndLeafMats.push(dummy.matrix.clone());
      const br = 0.42 + u * 0.38 + ndRng() * 0.18;
      ndLeafCols.push(new T.Color(br * 0.72, br * 0.96, br * 0.44));
    }
  };
  for (let pv = 58; pv <= 236; pv += 4.4) {
    if ((pv < 157.5 || pv > 166.5) && (pv < 87.5 || pv > 106.5)) {
      addNorthMomentTree(220.6, pv, 2.2, 1.25);
    }
    addNorthMomentTree(234.8, pv + 2.0, -2.35, 1.28);
  }
  if (ndLeafMats.length > 0) {
    const ndFoliageInst = new T.InstancedMesh(ndLeafGeo, ndLeafMat, ndLeafMats.length);
    for (let i = 0; i < ndLeafMats.length; i++) {
      ndFoliageInst.setMatrixAt(i, ndLeafMats[i]);
      ndFoliageInst.setColorAt(i, ndLeafCols[i]);
    }
    ndFoliageInst.instanceMatrix.needsUpdate = true;
    if (ndFoliageInst.instanceColor) ndFoliageInst.instanceColor.needsUpdate = true;
    ndFoliageInst.castShadow = true;
    ndFoliageInst.receiveShadow = true;
    ndFoliageInst.computeBoundingSphere();
    nationalDayFlagsGroup.add(ndFoliageInst);
  }

  // Moment-only foreground student crowd silhouettes packed shoulder-to-shoulder at bottom of #075
  {
    const headGeo = new T.SphereGeometry(0.125, 12, 10);
    const torsoGeo = new T.SphereGeometry(0.26, 12, 10);
    const hairMat = new T.MeshStandardMaterial({ color: 0x0c0b0b, roughness: 1.0, metalness: 0.0 });
    const shirtMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 1.0, metalness: 0.0 });
    hairMat.userData.finish = 'moment-prop';
    shirtMat.userData.finish = 'moment-prop';
    disposableGeos.push(headGeo, torsoGeo);
    disposableMats.push(hairMat, shirtMat);

    const crowdSpecs: [number, number, number][] = [];
    // Subtle low-profile foreground student silhouettes 7-10m ahead of #075 south camera (v = 208..211)
    for (let row = 0; row < 2; row++) {
      const pvBase = 208.5 + row * 1.4;
      const cols = 16;
      for (let i = 0; i < cols; i++) {
        const pe = 223.0 + (i / (cols - 1)) * 9.4 + (row % 2) * 0.25 + (ndRng() - 0.5) * 0.25;
        const pv = pvBase + (ndRng() - 0.5) * 0.3;
        const hScale = 0.58 + ndRng() * 0.1;
        crowdSpecs.push([pe, pv, hScale]);
      }
    }
    // Small distant pedestrians near North Gate (v = 65..88)
    for (let i = 0; i < 12; i++) {
      const pe = 224.2 + ndRng() * 7.0;
      const pv = 66.0 + ndRng() * 20.0;
      const hScale = 0.68 + ndRng() * 0.1;
      crowdSpecs.push([pe, pv, hScale]);
    }
    const headInst = new T.InstancedMesh(headGeo, hairMat, crowdSpecs.length);
    const torsoInst = new T.InstancedMesh(torsoGeo, shirtMat, crowdSpecs.length);
    const shirtPalette = [
      new T.Color(0x14171c),
      new T.Color(0x1a1e24),
      new T.Color(0x21252c),
      new T.Color(0x171b23),
      new T.Color(0x26292f),
      new T.Color(0x191d22),
      new T.Color(0x241c1e),
    ];
    crowdSpecs.forEach(([pe, pv, sc], idx) => {
      const [wx, wz] = locate([pe, pv]);
      dummy.position.set(wx, grade + 1.04 * sc, wz);
      dummy.rotation.set(0, (ndRng() - 0.5) * 0.5, 0);
      dummy.scale.set(sc * 0.92, sc * 0.96, sc * 0.92);
      dummy.updateMatrix();
      headInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(wx, grade + 0.72 * sc, wz);
      dummy.scale.set(sc * 1.45, sc * 1.15, sc * 0.72);
      dummy.updateMatrix();
      torsoInst.setMatrixAt(idx, dummy.matrix);
      torsoInst.setColorAt(idx, shirtPalette[idx % shirtPalette.length]);
    });
    headInst.instanceMatrix.needsUpdate = true;
    torsoInst.instanceMatrix.needsUpdate = true;
    if (torsoInst.instanceColor) torsoInst.instanceColor.needsUpdate = true;
    headInst.castShadow = true;
    torsoInst.castShadow = true;
    nationalDayFlagsGroup.add(headInst, torsoInst);
  }

  // Athletics East Side / Sports Fence Line (#103 dusk silhouette view looking West over fence & sunset mountains)
  const sportsFlagMat = new T.MeshStandardMaterial({
    map: flagTex,
    color: 0xd82820,
    roughness: 0.62,
    metalness: 0.02,
    emissive: new T.Color(0xc82a1b),
    emissiveMap: flagTex,
    emissiveIntensity: 0.44,
    side: T.DoubleSide,
  });
  sportsFlagMat.userData.finish = 'moment-prop';
  sportsFlagMat.customProgramCacheKey = () => 'moment-sports-flag-v1';
  sportsFlagMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = flagUniforms.uTime;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float drop = clamp(-transformed.y / 0.34, 0.0, 1.0);
         vec3 instPos = vec3(0.0);
         #ifdef USE_INSTANCING
           instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
         #endif
         float phase = instPos.x * 1.45 + instPos.z * 1.15;
         float fold = sin(phase * 2.3 + transformed.x * 8.5) * 0.042 * drop
                    + cos(phase * 3.1 - transformed.y * 6.0) * 0.024 * drop;
         float breeze = sin(uTime * 2.6 + phase + transformed.x * 5.0) * 0.036 * drop;
         transformed.z += fold + breeze;
         transformed.x += sin(phase + transformed.y * 4.5) * 0.022 * drop;`,
      );
  };
  disposableMats.push(sportsFlagMat);

  const sportsFlagGeo = new T.PlaneGeometry(0.48, 0.31, 10, 6);
  sportsFlagGeo.translate(0, -0.155, 0);
  disposableGeos.push(sportsFlagGeo);

  const sportsFlagMatrices: T.Matrix4[] = [];
  // Cross-diagonal & foreground-flanking bunting garlands spanning trees, upper sky & upper fence (#103)
  const sportsStrings: readonly [readonly [number, number], readonly [number, number], number, number, number, number][] = [
    [[226.4, 103.5], [222.0, 96.5], 3.95, 11, 0.22, 0.42],
    [[226.4, 92.5], [222.0, 99.5], 3.95, 11, 0.22, -0.42],
    [[226.2, 102.2], [221.0, 93.5], 4.65, 12, 0.24, 0.35],
    [[226.2, 93.8], [221.0, 102.5], 4.65, 12, 0.24, -0.35],
    [[225.2, 103.0], [213.0, 95.8], 5.65, 16, 0.28, 0.45],
    [[225.2, 93.2], [213.0, 100.6], 5.55, 16, 0.28, -0.45],
    [[224.8, 101.8], [212.5, 97.2], 4.95, 15, 0.26, 0.50],
    [[224.8, 94.4], [212.5, 99.0], 4.85, 15, 0.26, -0.50],
    [[224.2, 100.8], [212.0, 98.0], 4.35, 14, 0.24, 0.55],
    [[224.2, 95.4], [212.0, 98.2], 4.25, 14, 0.24, -0.55],
    [[223.4, 99.4], [214.0, 97.2], 6.05, 14, 0.24, 0.48],
    [[223.4, 96.8], [214.0, 99.0], 5.95, 14, 0.24, -0.48],
    [[222.8, 88.0], [222.8, 108.0], 4.85, 22, 0.18, 0.35],
    [[220.4, 88.0], [220.4, 108.0], 4.45, 22, 0.16, -0.35],
    [[217.8, 89.0], [217.8, 107.0], 4.05, 20, 0.14, 0.32],
    [[215.2, 90.0], [215.2, 106.0], 3.75, 18, 0.12, -0.32],
  ];
  for (const [p0, p1, hAbove, count, sag, yawBias] of sportsStrings) {
    addFlagRopeSpan(p0, p1, grade + hAbove, count, sag, false, true, sportsFlagMatrices, yawBias);
  }

  if (flagMatrices.length > 0) {
    const instFlags = new T.InstancedMesh(flagGeo, flagMat, flagMatrices.length);
    flagMatrices.forEach((m, idx) => instFlags.setMatrixAt(idx, m));
    instFlags.instanceMatrix.needsUpdate = true;
    instFlags.castShadow = true;
    instFlags.receiveShadow = true;
    nationalDayFlagsGroup.add(instFlags);
  }
  if (sportsFlagMatrices.length > 0) {
    const sportsFlagsInst = new T.InstancedMesh(sportsFlagGeo, sportsFlagMat, sportsFlagMatrices.length);
    sportsFlagMatrices.forEach((m, idx) => sportsFlagsInst.setMatrixAt(idx, m));
    sportsFlagsInst.instanceMatrix.needsUpdate = true;
    sportsFlagsInst.castShadow = true;
    sportsFlagsInst.receiveShadow = true;
    nationalDayFlagsGroup.add(sportsFlagsInst);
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

  // Permanent T1 North Brick Plaza + 6 shade tree trunks batched into 3 draw calls (was 41).
  const t1StaticRaw = new T.Group();
  const t1PlazaGroup = new T.Group();
  t1PlazaGroup.name = 't1-north-brick-plaza';
  const [px, pz] = locate([163.2, 395.2]);
  t1PlazaGroup.position.set(px, grade, pz);
  t1PlazaGroup.rotation.y = (plan.t1[2] * Math.PI) / 180;
  // Slightly raised interlocking brick court & granite edge kerbs (8.4m N-S x 15.6m E-W)
  const plazaSlab = addBox(t1PlazaGroup, t1PlazaMat, 0, 0.034, 0, 8.4, 0.04, 15.6);
  plazaSlab.castShadow = false;
  plazaSlab.receiveShadow = true;
  for (const [kx, kz, kw, kd] of [
    [-4.28, 0, 0.22, 15.8],
    [4.28, 0, 0.22, 15.8],
    [0, -7.88, 8.78, 0.22],
    [0, 7.88, 8.78, 0.22],
  ]) {
    addBox(t1PlazaGroup, t1KerbMat, kx, 0.046, kz, kw, 0.08, kd);
  }
  t1StaticRaw.add(t1PlazaGroup);

  // Dense camphor/magnolia shade trees framing T1 south brick plaza & behind-board greenbelt (#106)
  const t1TreeGeo = new T.PlaneGeometry(1.52, 1.42);
  disposableGeos.push(t1TreeGeo);
  const t1TreeMats: T.Matrix4[] = [];
  const t1TreeCols: T.Color[] = [];
  const t1TreeRng = seededRandom(20260606);
  const addT1ShadeTree = (pe: number, pv: number, sc: number, crownSpread = 1.0, lowCrown = false) => {
    const [tx, tz] = locate([pe, pv]);
    const th = (lowCrown ? 2.15 : 2.85) * sc;
    addCylinder(t1StaticRaw, t1TrunkMat, tx, grade + th * 0.5, tz, 0.11 * sc, 0.17 * sc, th, 8);
    for (let b = 0; b < 5; b++) {
      const a = b * 1.26 + pe * 0.25;
      addRod(
        t1StaticRaw,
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
    [156.2, 401.6, 1.14, 0.86, true],
    [159.8, 401.8, 1.18, 0.88, true],
    [163.8, 402.0, 1.20, 0.88, true],
    [167.8, 401.6, 1.16, 0.88, true],
    [171.5, 400.6, 1.14, 0.88, false],
    [171.8, 396.8, 1.08, 0.86, false],
  ] as const) {
    addT1ShadeTree(pe, pv, sc, sp, low);
  }
  root.add(batchStaticGroup(t1StaticRaw));
  t1StaticRaw.clear();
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

  // Place June 6 countdown boards on T1 North Shaded Brick Plaza [163.4, 398.4], facing North toward viewer [164.6, 393.5] with T1 north facade directly behind (#106)
  // Viewer looks South-Southwest toward T1 north facade; right edge (`走`) closer & left cards (`放肆拼搏`) recede
  const plazaAnchor = new T.Group();
  const [bx, bz] = locate([163.4, 398.4]);
  plazaAnchor.position.set(bx, grade, bz);
  plazaAnchor.rotation.y = planLookYaw([163.4, 398.4], [164.6, 393.5]) + Math.PI - 0.20;

  // Green lawn border strip immediately behind the boards so the gap between hero & right board shows grass (#106)
  const grassStripMat = new T.MeshStandardMaterial({ color: 0x3b4e2b, roughness: 0.94, metalness: 0.0 });
  grassStripMat.userData.finish = 'ground';
  disposableMats.push(grassStripMat);
  addBox(plazaAnchor, grassStripMat, 0, 0.056, -1.65, 14.5, 0.03, 3.1);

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
  // 3. Mottled Winter Snow Blanket, Courtyard Paths & Bare Winter Trees (#121)
  // -------------------------------------------------------------------------
  const snowDriftsGroup = new T.Group();
  snowDriftsGroup.name = 'winter-snow-drifts';
  snowDriftsGroup.visible = false;

  const dirtySnowTex = makeDirtyWinterSnowTexture();
  disposableTexs.push(dirtySnowTex);

  const dirtySnowMat = new T.MeshStandardMaterial({
    map: dirtySnowTex,
    bumpMap: dirtySnowTex,
    bumpScale: 0.02,
    color: 0xffffff,
    emissive: new T.Color(0x34383e),
    emissiveIntensity: 0.24,
    roughness: 0.9,
    metalness: 0.0,
  });
  dirtySnowMat.userData.finish = 'moment-prop';
  dirtySnowMat.customProgramCacheKey = () => 'moment-dirty-snow-triplanar-v1';
  dirtySnowMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTriScale = { value: 0.16 };
    shader.vertexShader =
      `varying vec3 vSnowPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 sw = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           sw = instanceMatrix * sw;
         #endif
         vSnowPos = (modelMatrix * sw).xyz;`,
      );
    shader.fragmentShader =
      `varying vec3 vSnowPos;\nuniform float uTriScale;\n` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
           vec4 sSample = texture2D(map, vSnowPos.xz * uTriScale);
           diffuseColor *= sSample;
         #endif`,
      );
  };
  const wetApronMat = new T.MeshStandardMaterial({
    color: 0x2d2a26,
    roughness: 0.94,
    metalness: 0.01,
  });
  wetApronMat.userData.finish = 'moment-prop';
  const bareBarkMat = new T.MeshStandardMaterial({
    color: 0x4e4337,
    roughness: 0.95,
    metalness: 0.0,
  });
  bareBarkMat.userData.finish = 'moment-prop';
  const twigFrostMat = new T.MeshStandardMaterial({
    color: 0xcfd4d9,
    roughness: 0.88,
    metalness: 0.0,
  });
  twigFrostMat.userData.finish = 'moment-prop';
  disposableMats.push(dirtySnowMat, wetApronMat, bareBarkMat, twigFrostMat);

  // Smooth cosine-bell snowbank geometry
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
  const courtyardPatchGeo = new T.BoxGeometry(1, 0.04, 1);
  const twigGeo = new T.CylinderGeometry(0.45, 1.0, 1.0, 5);
  disposableGeos.push(bellGeo, courtyardPatchGeo, twigGeo);

  const driftMatrices: T.Matrix4[] = [];
  const driftRng = seededRandom(20261216);
  const pushDrift = (wx: number, wy: number, wz: number, rx: number, ry: number, rz: number, rot = 0) => {
    dummy.position.set(wx, wy, wz);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(rx, ry, rz);
    dummy.updateMatrix();
    driftMatrices.push(dummy.matrix.clone());
  };

  // Courtyard thick snow mounds between T1..T5 + mottled dirty courtyard blankets + 4F open terraces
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

    // Mottled dirty winter courtyard overlay + dark wet concrete apron along each building's north plinth (#121)
    if (bi < tBlocks.length - 1) {
      const southX = blk.x - wall;
      const northX = tBlocks[bi + 1].x + parapet;
      const spanX = southX - northX;
      const midX = (southX + northX) * 0.5;
      const zMin = blk.z0 + 18;
      const zMax = blk.tw + 38;
      const zMid = (zMin + zMax) * 0.5;
      const snowCarpet = new T.Mesh(courtyardPatchGeo, dirtySnowMat);
      snowCarpet.position.set(midX - 0.4, grade + 0.024, zMid);
      snowCarpet.scale.set(Math.max(4, spanX - 2.2), 1, zMax - zMin);
      snowCarpet.receiveShadow = true;
      snowDriftsGroup.add(snowCarpet);

      // Narrow wet concrete walkway strictly along building north plinth (z <= blk.tw) (#121 courtyard apron)
      const apronZ0 = blk.z0 + 18;
      const apronZ1 = blk.tw;
      const apron = new T.Mesh(courtyardPatchGeo, wetApronMat);
      apron.position.set(southX - 0.85, grade + 0.036, (apronZ0 + apronZ1) * 0.5);
      apron.scale.set(1.65, 1, apronZ1 - apronZ0);
      apron.receiveShadow = true;
      snowDriftsGroup.add(apron);

      // Sloped dirty snowbanks along courtyard margins
      for (let m = 0; m < 12; m++) {
        const dz = blk.z0 + 4 + (m / 11) * (blk.tw - blk.z0 - 8);
        if (Math.abs(dz - (northern[0].opening ?? -999)) < 5) continue;
        pushDrift(
          midX + (driftRng() - 0.5) * 9.5,
          grade - 0.01,
          dz + (driftRng() - 0.5) * 2.5,
          2.0 + driftRng() * 2.2,
          0.16 + driftRng() * 0.16,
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
    [215, 378, 3.6, 0.3],
    [298, 366, 3.5, 0.28],
    [214, 286, 3.2, 0.26],
    [222, 102, 2.8, 0.24],
    [234, 108, 2.8, 0.24],
    [164, 434, 3.0, 0.25],
    [104, 438, 3.8, 0.3],
  ];
  for (const [pe, pv, r, h] of planDriftZones) {
    const [wx, wz] = locate([pe, pv]);
    pushDrift(wx, grade - 0.02, wz, r, h, r * 0.82, driftRng() * Math.PI);
    pushDrift(
      wx + (driftRng() - 0.5) * 3.5,
      grade - 0.02,
      wz + (driftRng() - 0.5) * 3.5,
      r * 0.72,
      h * 0.85,
      r * 0.75,
      driftRng() * Math.PI,
    );
  }

  if (driftMatrices.length > 0) {
    const instDrifts = new T.InstancedMesh(bellGeo, dirtySnowMat, driftMatrices.length);
    driftMatrices.forEach((m, idx) => instDrifts.setMatrixAt(idx, m));
    instDrifts.instanceMatrix.needsUpdate = true;
    instDrifts.castShadow = false;
    instDrifts.receiveShadow = true;
    snowDriftsGroup.add(instDrifts);
  }

  // Fine dark-brown bare winter deciduous trees & saplings across T1..T4 west courtyards (#121)
  {
    const branchMats: T.Matrix4[] = [];
    const frostMats: T.Matrix4[] = [];
    const upVec = new T.Vector3(0, 1, 0);
    const tmpA = new T.Vector3();
    const tmpB = new T.Vector3();
    const tmpDir = new T.Vector3();
    const tmpMid = new T.Vector3();
    const tmpQuat = new T.Quaternion();
    const tmpScale = new T.Vector3();

    const pushSeg = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, rad: number, addFrost = false) => {
      tmpA.set(ax, ay, az);
      tmpB.set(bx, by, bz);
      tmpDir.subVectors(tmpB, tmpA);
      const len = tmpDir.length();
      if (len < 0.02) return;
      tmpMid.addVectors(tmpA, tmpB).multiplyScalar(0.5);
      tmpQuat.setFromUnitVectors(upVec, tmpDir.normalize());
      tmpScale.set(rad, len, rad);
      const mat = new T.Matrix4().compose(tmpMid, tmpQuat, tmpScale);
      branchMats.push(mat);
      if (addFrost) {
        tmpMid.y += rad * 0.65;
        tmpScale.set(rad * 0.55, len * 0.94, rad * 0.55);
        frostMats.push(new T.Matrix4().compose(tmpMid, tmpQuat, tmpScale));
      }
    };

    const winterRng = seededRandom(20261222);
    const spawnTwigBranch = (
      x: number,
      y: number,
      z: number,
      dx: number,
      dy: number,
      dz: number,
      len: number,
      rad: number,
      depth: number,
    ) => {
      const nx = x + dx * len;
      const ny = y + dy * len;
      const nz = z + dz * len;
      pushSeg(x, y, z, nx, ny, nz, rad, depth >= 1 && dy < 0.72);
      if (depth <= 0) return;
      const children = depth === 3 ? 4 : depth === 2 ? 3 : 2;
      for (let c = 0; c < children; c++) {
        const yawOff = ((c - (children - 1) * 0.5) * 0.85) + (winterRng() - 0.5) * 0.45;
        const cosY = Math.cos(yawOff);
        const sinY = Math.sin(yawOff);
        const rx = dx * cosY - dz * sinY;
        const rz = dx * sinY + dz * cosY;
        const lift = 0.25 + winterRng() * 0.38;
        const vLen = Math.hypot(rx, dy + lift, rz) || 1;
        spawnTwigBranch(
          nx,
          ny,
          nz,
          rx / vLen + (winterRng() - 0.5) * 0.18,
          (dy + lift) / vLen,
          rz / vLen + (winterRng() - 0.5) * 0.18,
          len * (0.66 + winterRng() * 0.12),
          rad * 0.58,
          depth - 1,
        );
      }
    };

    const addBareWinterTree = (pe: number, pv: number, scale: number) => {
      const [wx, wz] = locate([pe, pv]);
      const trunkH = 3.45 * scale;
      const tx1 = wx + (winterRng() - 0.5) * 0.24;
      const tz1 = wz + (winterRng() - 0.5) * 0.24;
      pushSeg(wx, grade, wz, tx1, grade + trunkH, tz1, 0.11 * scale, false);
      const limbs = 6;
      for (let b = 0; b < limbs; b++) {
        const a = (b / limbs) * Math.PI * 2 + winterRng() * 0.6;
        const spread = 0.72 + winterRng() * 0.35;
        const dy = 0.58 + winterRng() * 0.28;
        const vLen = Math.hypot(Math.cos(a) * spread, dy, Math.sin(a) * spread);
        spawnTwigBranch(
          tx1,
          grade + trunkH * 0.88,
          tz1,
          (Math.cos(a) * spread) / vLen,
          dy / vLen,
          (Math.sin(a) * spread) / vLen,
          1.38 * scale,
          0.042 * scale,
          3,
        );
      }
    };

    // Medium bare winter tree in front of West Stairwell & courtyard saplings (#121)
    for (const [pe, pv, sc] of [
      [101.2, 319.8, 1.32],
      [88.5, 314.5, 0.56],
      [94.0, 312.8, 0.48],
      [99.5, 311.0, 0.46],
      [99.2, 358.8, 1.66],
      [87.4, 354.5, 0.48],
      [92.0, 353.0, 0.44],
      [97.8, 351.8, 0.42],
    ] as const) {
      addBareWinterTree(pe, pv, sc);
    }

    if (branchMats.length > 0) {
      const twigInst = new T.InstancedMesh(twigGeo, bareBarkMat, branchMats.length);
      branchMats.forEach((m, i) => twigInst.setMatrixAt(i, m));
      twigInst.instanceMatrix.needsUpdate = true;
      twigInst.castShadow = true;
      twigInst.receiveShadow = true;
      twigInst.computeBoundingSphere();
      snowDriftsGroup.add(twigInst);
    }
    if (frostMats.length > 0) {
      const frostInst = new T.InstancedMesh(twigGeo, twigFrostMat, frostMats.length);
      frostMats.forEach((m, i) => frostInst.setMatrixAt(i, m));
      frostInst.instanceMatrix.needsUpdate = true;
      frostInst.computeBoundingSphere();
      snowDriftsGroup.add(frostInst);
    }
  }
  root.add(snowDriftsGroup);

  if (gateSystem) {
    root.add(gateSystem.dynamicGroup);
  }
  const storyArc = createStoryArcController(gateSystem);
  root.add(storyArc.group);
  let lastElapsed = 0;

  return {
    group: root,
    storyArc,
    gateSystem,
    setActiveMoment(momentId: string | null) {
      nationalDayFlagsGroup.visible = momentId === 'national-day';
      gaokaoBoardsGroup.visible = momentId === 'gaokao-eve';
      storyArc.setActiveMoment(momentId);
    },
    setSnowStrength(snowStrength: number) {
      snowDriftsGroup.visible = snowStrength > 0.35;
    },
    update(elapsed: number) {
      const dt = Math.max(0.001, Math.min(0.1, elapsed - lastElapsed));
      lastElapsed = elapsed;
      if (nationalDayFlagsGroup.visible) {
        flagUniforms.uTime.value = elapsed;
      }
      storyArc.update(elapsed, dt);
    },
    dispose() {
      storyArc.dispose();
      for (const g of disposableGeos) g.dispose();
      for (const m of disposableMats) m.dispose();
      for (const t of disposableTexs) t.dispose();
      root.removeFromParent();
    },
  };
}
