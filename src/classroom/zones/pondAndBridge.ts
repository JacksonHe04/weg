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
import { mountBuildingInteriorVisuals } from '../buildingInteriors';
import type { CampusZoneContext } from '../campusLandmarks3d';
import { addBall, addBox, addCollider3D, addCylinder, addObstacle, addRod, makePaint, seededRandom } from '../parts';
import { plan } from '../plan';
import { bank, creek, edges, grade, jetty, locate, POND_WATER_Y, type SitePoint } from '../site';

// --- Procedural Canvas Textures (zero external binary assets, 100% audit-safe) ---

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  opts?: { repeat?: [number, number]; srgb?: boolean },
): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = opts?.srgb === false ? T.NoColorSpace : T.SRGBColorSpace;
  tex.anisotropy = 4;
  if (opts?.repeat) {
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
    tex.repeat.set(opts.repeat[0], opts.repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Injects world-space triplanar UV mapping onto a MeshStandardMaterial so `strip()` and scaled `addBox()`
 * meshes never stretch procedural concrete, brick, or foliage textures (#017/#040/#041/#042).
 */
function makeTriplanarMaterial(mat: T.MeshStandardMaterial, scale: number, finishTag: string): T.MeshStandardMaterial {
  mat.userData.finish = finishTag;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTriScale = { value: scale };
    shader.vertexShader =
      `varying vec3 vTriPos;\nvarying vec3 vTriNorm;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 triW = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           triW = instanceMatrix * triW;
         #endif
         vTriPos = (modelMatrix * triW).xyz;
         vTriNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      `varying vec3 vTriPos;\nvarying vec3 vTriNorm;\nuniform float uTriScale;\n` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
           vec3 tn = abs(normalize(vTriNorm));
           vec2 tuv = tn.y > 0.65 ? vTriPos.xz : (tn.x > 0.6 ? vTriPos.zy : vTriPos.xy);
           vec4 sampledDiffuseColor = texture2D(map, tuv * uTriScale);
           diffuseColor *= sampledDiffuseColor;
         #endif`,
      );
  };
  return mat;
}

/**
 * Heavily weathered, soot- and moss-stained concrete texture for the Z-walkway & bridge coping (#017/#040/#041).
 */
function makeDirtyConcreteTexture(seed = 17041): T.CanvasTexture {
  return makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rng = seededRandom(seed);
      ctx.fillStyle = '#c9c6be';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 950; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const r = 6 + rng() * 36;
        const g = ctx.createRadialGradient(x, y, 1, x, y, r);
        const dark = rng() < 0.68;
        const alpha = dark ? 0.1 + rng() * 0.22 : 0.06 + rng() * 0.12;
        g.addColorStop(0, dark ? `rgba(26,28,24,${alpha})` : `rgba(240,238,232,${alpha})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 6500; i++) {
        const v = rng() > 0.45 ? 58 + Math.floor(rng() * 54) : 186 + Math.floor(rng() * 44);
        ctx.fillStyle = `rgba(${v},${v},${v - 2},0.22)`;
        ctx.fillRect(rng() * w, rng() * h, 1.2, 1.2);
      }
      ctx.strokeStyle = 'rgba(34,32,28,0.34)';
      ctx.lineWidth = 2;
      for (const y of [128, 256, 384]) {
        ctx.beginPath();
        ctx.moveTo(0, y + (rng() - 0.5) * 3);
        ctx.lineTo(w, y + (rng() - 0.5) * 3);
        ctx.stroke();
      }
    },
    { repeat: [1, 1] },
  );
}

/**
 * Dark soot-stained concrete handrail top coping texture with bright weathered edges (#017).
 */
function makeSootCopingTexture(): T.CanvasTexture {
  return makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rng = seededRandom(17999);
      ctx.fillStyle = '#92938e';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1100; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const r = 8 + rng() * 38;
        const g = ctx.createRadialGradient(x, y, 1, x, y, r);
        const dark = rng() < 0.48;
        g.addColorStop(0, dark ? `rgba(52,54,49,${0.16 + rng() * 0.22})` : `rgba(226,225,218,${0.18 + rng() * 0.24})`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 7500; i++) {
        const v = rng() < 0.5 ? 58 + Math.floor(rng() * 44) : 184 + Math.floor(rng() * 48);
        ctx.fillStyle = `rgba(${v},${v},${v - 2},0.28)`;
        ctx.fillRect(rng() * w, rng() * h, 1.3, 1.3);
      }
    },
    { repeat: [1, 1] },
  );
}

/**
 * Mottled olive-green algae glaze texture for realistic murky campus pond water (#017/#020/#074).
 */
function makePondAlgaeGlazeTexture(): T.CanvasTexture {
  return makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rng = seededRandom(2017074);
      ctx.fillStyle = '#7c7e57';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 220; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const r = 36 + rng() * 88;
        const deep = rng() < 0.50;
        const c0 = deep ? `rgba(92,95,62,${0.04 + rng() * 0.04})` : `rgba(138,140,102,${0.04 + rng() * 0.04})`;
        for (const ox of [0, x < r ? w : x > w - r ? -w : 0]) {
          for (const oy of [0, y < r ? h : y > h - r ? -h : 0]) {
            if (ox !== 0 && oy !== 0 && ox === 0) continue;
            const cx = x + ox;
            const cy = y + oy;
            const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
            g.addColorStop(0, c0);
            g.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    },
    { repeat: [2, 2] },
  );
}

/**
 * Dense chiselled speckled granite auspicious-cloud carving texture for Zhuangyuan Bridge post capitals (#040/#041).
 */
function makeCloudPostTexture(): T.CanvasTexture {
  return makeCanvasTex(
    512,
    256,
    (ctx, w, h) => {
      const rng = seededRandom(4041);
      ctx.fillStyle = '#b4b5b0';
      ctx.fillRect(0, 0, w, h);
      // Fine salt-and-pepper granite mineral speckle
      for (let i = 0; i < 24000; i++) {
        const pick = rng();
        const v =
          pick < 0.34
            ? 44 + Math.floor(rng() * 42)
            : pick < 0.72
              ? 148 + Math.floor(rng() * 36)
              : 212 + Math.floor(rng() * 34);
        ctx.fillStyle = `rgba(${v},${v},${v - 1},0.42)`;
        const sz = 1 + rng() * 1.6;
        ctx.fillRect(rng() * w, rng() * h, sz, sz);
      }
      // Organic overlapping Chinese auspicious cloud reliefs (祥云朵瓣，非同心圆靶心)
      const cols = 6;
      const rows = 4;
      for (let r = 0; r < rows; r++) {
        for (let c = -1; c <= cols; c++) {
          const cx = ((c + (r % 2) * 0.5) * w) / cols + (rng() - 0.5) * 10;
          const cy = ((r + 0.52) * h) / rows + (rng() - 0.5) * 6;
          const drawCloudCluster = (ox: number, oy: number, strokeCol: string, lw: number) => {
            ctx.strokeStyle = strokeCol;
            ctx.lineWidth = lw;
            ctx.lineCap = 'round';
            // Flowing undulating scalloped cloud crest + trailing hook
            ctx.beginPath();
            ctx.moveTo(ox - 34, oy + 12);
            ctx.quadraticCurveTo(ox - 24, oy - 16, ox - 4, oy - 10);
            ctx.quadraticCurveTo(ox + 12, oy - 22, ox + 26, oy - 4);
            ctx.quadraticCurveTo(ox + 42, oy - 8, ox + 38, oy + 12);
            ctx.quadraticCurveTo(ox + 16, oy + 20, ox - 2, oy + 14);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(ox - 12, oy + 4, 11, Math.PI * 0.3, Math.PI * 1.45);
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(ox + 14, oy + 3, 9, Math.PI * 1.2, Math.PI * 2.35);
            ctx.stroke();
          };
          drawCloudCluster(cx + 1.5, cy + 1.5, 'rgba(46,48,44,0.62)', 3.6);
          drawCloudCluster(cx - 1.5, cy - 1.5, 'rgba(232,231,226,0.52)', 2.0);
        }
      }
      const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.18);
      topGrad.addColorStop(0, 'rgba(42,44,40,0.44)');
      topGrad.addColorStop(1, 'rgba(42,44,40,0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, w, h * 0.18);
    },
    { repeat: [2, 1] },
  );
}

/**
 * Slender drooping weeping-willow frond curtain texture (#020/#040/#042/#074).
 */
function makeWillowFrondTexture(): T.CanvasTexture {
  return makeCanvasTex(256, 512, (ctx, w, h) => {
    const rng = seededRandom(8840);
    ctx.clearRect(0, 0, w, h);
    const strands = 16;
    for (let s = 0; s < strands; s++) {
      const sx = ((s + 0.5) / strands) * w + (rng() - 0.5) * 8;
      const sway = (rng() - 0.5) * 18;
      const len = h * (0.68 + rng() * 0.28);
      ctx.strokeStyle = rng() > 0.4 ? 'rgba(92,116,48,0.85)' : 'rgba(72,94,38,0.85)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(sx, 6);
      ctx.quadraticCurveTo(sx + sway * 0.5, len * 0.5, sx + sway, len);
      ctx.stroke();
      const leaves = 26;
      for (let l = 1; l < leaves; l++) {
        const t = l / leaves;
        const lx = sx + sway * t * t;
        const ly = t * len;
        const side = l % 2 === 0 ? 1 : -1;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(side * (0.28 + rng() * 0.24));
        ctx.fillStyle = rng() > 0.35 ? 'rgba(116,144,58,0.92)' : 'rgba(84,110,44,0.92)';
        ctx.beginPath();
        ctx.ellipse(0, 8, 2.6, 10.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  });
}

/**
 * Leafy foliage texture for trimmed campus boxwood & maroon photinia hedges (#020/#042/#074).
 */
function makeShrubTexture(baseHex: string, leafHexA: string, leafHexB: string, seed: number): T.CanvasTexture {
  return makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      const rng = seededRandom(seed);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 1400; i++) {
        const x = rng() * w;
        const y = rng() * h;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rng() * Math.PI);
        ctx.fillStyle = rng() > 0.45 ? leafHexA : leafHexB;
        ctx.beginPath();
        ctx.ellipse(0, 0, 4 + rng() * 5, 2.2 + rng() * 3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    },
    { repeat: [2, 2] },
  );
}

/**
 * Traditional granite relief balustrade panel texture (#020).
 */
function makeBridgeReliefPanelTexture(): T.CanvasTexture {
  return makeCanvasTex(512, 256, (ctx, w, h) => {
    const rng = seededRandom(2020);
    ctx.fillStyle = '#aeb0a8';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2800; i++) {
      const v = rng() > 0.5 ? 65 + Math.floor(rng() * 55) : 185 + Math.floor(rng() * 50);
      ctx.fillStyle = `rgba(${v},${v},${v - 2},0.22)`;
      ctx.fillRect(rng() * w, rng() * h, 1.5, 1.5);
    }
    // Carved recessed border frame
    ctx.strokeStyle = 'rgba(52,53,48,0.62)';
    ctx.lineWidth = 10;
    ctx.strokeRect(20, 18, w - 40, h - 36);
    ctx.strokeStyle = 'rgba(224,222,216,0.5)';
    ctx.lineWidth = 4;
    ctx.strokeRect(30, 28, w - 60, h - 56);
    // Stylized pine / hill / cloud bas-relief inside frame
    ctx.fillStyle = 'rgba(92,94,88,0.34)';
    ctx.beginPath();
    ctx.moveTo(44, h - 42);
    ctx.quadraticCurveTo(w * 0.3, h * 0.48, w * 0.52, h * 0.58);
    ctx.quadraticCurveTo(w * 0.75, h * 0.36, w - 44, h - 42);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(58,60,55,0.48)';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (const cx of [w * 0.26, w * 0.5, w * 0.74]) {
      ctx.beginPath();
      ctx.arc(cx, h * 0.36, 20, Math.PI, 0);
      ctx.stroke();
    }
  });
}

/**
 * Curved ivory arch plaque texture for 「状元桥」 (#020).
 */
function makeBridgeNameTexture(): T.CanvasTexture {
  return makeCanvasTex(1024, 256, (ctx, w, h) => {
    const rng = seededRandom(7620);
    ctx.fillStyle = '#ddd7c5';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(60,56,48,0.08)' : 'rgba(255,252,244,0.1)';
      ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 3, 2);
    }
    // Voussoir joint lines across frieze
    ctx.strokeStyle = 'rgba(62,58,50,0.32)';
    ctx.lineWidth = 3;
    for (let i = 1; i < 9; i++) {
      const x = (i * w) / 9;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(72,64,52,0.5)';
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, w - 16, h - 16);
    // Bold traditional dark-gold calligraphy 「状  元  桥」
    ctx.fillStyle = '#241e16';
    ctx.font = 'bold 126px "Kaiti SC", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('状   元   桥', w * 0.5, h * 0.53);
    ctx.strokeStyle = 'rgba(176,142,66,0.45)';
    ctx.lineWidth = 2;
    ctx.strokeText('状   元   桥', w * 0.5, h * 0.53);
  });
}

/**
 * Natural mossy olive-grey weathered boulder with carved crimson-red 「涌泉池」 calligraphy (#042).
 * Uses elliptical alpha-feathered edges so it blends seamlessly onto the curved boulder mesh.
 */
function makeYongquanBoulderTexture(): T.CanvasTexture {
  return makeCanvasTex(768, 512, (ctx, w, h) => {
    const rng = seededRandom(4201);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#534f38');
    grad.addColorStop(0.45, '#7c7356');
    grad.addColorStop(1, '#6a6148');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 750; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 8 + rng() * 42;
      const rg = ctx.createRadialGradient(x, y, 1, x, y, r);
      const moss = y < h * 0.42 && rng() < 0.55;
      const lightLichen = rng() < 0.28;
      rg.addColorStop(
        0,
        moss
          ? 'rgba(62,76,36,0.25)'
          : lightLichen
            ? 'rgba(162,155,130,0.22)'
            : 'rgba(48,42,32,0.18)',
      );
      rg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (let i = 0; i < 5500; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(156,148,120,0.22)' : 'rgba(38,33,26,0.20)';
      ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 2.2, 1 + rng() * 2.2);
    }
    // Deeply engraved shadow groove + bright crimson-vermilion 「涌 泉 池」 calligraphy
    ctx.font = 'bold 148px "Kaiti SC", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(26,10,8,0.88)';
    ctx.fillText('涌 泉 池', w * 0.5 + 4, h * 0.54 + 5);
    ctx.fillStyle = '#c43228';
    ctx.fillText('涌 泉 池', w * 0.5, h * 0.54);
    ctx.strokeStyle = '#751814';
    ctx.lineWidth = 3;
    ctx.strokeText('涌 泉 池', w * 0.5, h * 0.54);

    // Soft elliptical edge feather so decal blends cleanly into stone belly without rectangular outline
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createRadialGradient(w * 0.5, h * 0.52, w * 0.22, w * 0.5, h * 0.52, w * 0.48);
    mask.addColorStop(0, 'rgba(255,255,255,1)');
    mask.addColorStop(0.7, 'rgba(255,255,255,0.94)');
    mask.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
  });
}

/**
 * True 45-degree herringbone dark charcoal concrete brick footpath texture (#042/#055).
 */
function makeHerringboneBrickTexture(): T.CanvasTexture {
  return makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rng = seededRandom(4255);
      ctx.fillStyle = '#2c2b29';
      ctx.fillRect(0, 0, w, h);
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.rotate(Math.PI * 0.25);
      const cell = 32;
      for (let gy = -14; gy < 14; gy++) {
        for (let gx = -14; gx < 14; gx++) {
          const horiz = (gx + gy) % 2 === 0;
          if (!horiz) continue;
          // Draw pair of interlocking 2:1 pavers
          for (const [ox, oy, pw, ph] of [
            [gx * cell, gy * cell, cell * 1.92, cell * 0.92],
            [gx * cell, (gy + 1) * cell, cell * 0.92, cell * 1.92],
          ] as const) {
            const v = 72 + Math.floor((rng() - 0.5) * 20);
            const warm = Math.floor(rng() * 8);
            ctx.fillStyle = `rgb(${v + warm},${v + 2},${v})`;
            ctx.fillRect(ox + 1.5, oy + 1.5, pw - 3, ph - 3);
          }
        }
      }
      ctx.restore();
      // Subtle moss & soil weathering in joints
      for (let i = 0; i < 480; i++) {
        ctx.fillStyle = rng() < 0.28 ? 'rgba(64,82,42,0.16)' : 'rgba(22,21,20,0.16)';
        ctx.beginPath();
        ctx.arc(rng() * w, rng() * h, 3 + rng() * 14, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { repeat: [1, 1] },
  );
}

/**
 * Alpha-tested natural broadleaf shrub spray texture for organic non-spherical campus bushes (#042/#040).
 */
function makeShrubLeafSprayTexture(): T.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = seededRandom(42991);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 120; i++) {
      const a = rng() * Math.PI * 2;
      const dist = Math.sqrt(rng()) * (w * 0.43);
      const x = w * 0.5 + Math.cos(a) * dist;
      const y = h * 0.5 + Math.sin(a) * dist;
      const rx = 10 + rng() * 11;
      const ry = 5.5 + rng() * 5.5;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(a + (rng() - 0.5) * 0.9);
      const shade = 0.65 + rng() * 0.5;
      ctx.fillStyle = `rgb(${Math.round(88 * shade)},${Math.round(126 * shade)},${Math.round(52 * shade)})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(42,64,24,0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.7, 0);
      ctx.lineTo(rx * 0.7, 0);
      ctx.stroke();
      ctx.restore();
    }
  });
}

/**
 * Porous weathered pale-grey Taihu limestone texture for Yongquan Pond rockery (#042).
 */
function makeTaihuRockTexture(): T.CanvasTexture {
  return makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      const rng = seededRandom(42888);
      ctx.fillStyle = '#92918a';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 520; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const r = 4 + rng() * 20;
        const dark = rng() < 0.52;
        ctx.fillStyle = dark ? `rgba(54,56,50,${0.18 + rng() * 0.24})` : `rgba(182,181,174,${0.16 + rng() * 0.22})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 2200; i++) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(44,46,40,0.22)' : 'rgba(202,200,192,0.18)';
        ctx.fillRect(rng() * w, rng() * h, 1.5, 1.5);
      }
    },
    { repeat: [1, 1] },
  );
}

/**
 * Yellow cloud-shaped pond safety sign ("水深危险 注意安全", #020 right bank).
 */
function makePondSafetySignTexture(): T.CanvasTexture {
  return makeCanvasTex(256, 192, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#e5bd3c';
    ctx.strokeStyle = '#9e7518';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(14, 18, w - 28, h - 36, 48);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#5c2112';
    ctx.font = 'bold 34px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('水深危险', w * 0.5, h * 0.39);
    ctx.fillText('注意安全', w * 0.5, h * 0.65);
  });
}

/**
 * Vertical golden dorm calligraphy texture ("松苑", #074 upper-right wall).
 */
function makeDormSignTexture(chars: [string, string]): T.CanvasTexture {
  return makeCanvasTex(192, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#9c782a';
    ctx.font = 'bold 118px "Xingkai SC", "STXingkai", "Kaiti SC", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(chars[0], w * 0.5, h * 0.32);
    ctx.fillText(chars[1], w * 0.5, h * 0.7);
  });
}

/**
 * Single gold/charcoal calligraphy character texture for curved Zhuangyuan Bridge voussoir stones (#020).
 */
function makeBridgeVoussoirCharTexture(ch: string): T.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#ddd7c5';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(62,58,50,0.35)';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#221c14';
    ctx.font = 'bold 148px "Xingkai SC", "STXingkai", "Kaiti SC", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ch, w * 0.5, h * 0.54);
  });
}

/**
 * Organic displaced boulder geometry with deterministic seeded noise.
 */
function createBoulderGeometry(rx: number, ry: number, rz: number, seed: number, detail = 2): T.BufferGeometry {
  const geo = new T.IcosahedronGeometry(1, detail);
  const pos = geo.attributes.position;
  const rng = seededRandom(seed);
  // Precompute harmonic noise offsets so vertices sharing a position stay watertight
  const phases = Array.from({ length: 6 }, () => rng() * Math.PI * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1 +
      0.16 * Math.sin(x * 3.1 + phases[0]) * Math.cos(z * 2.7 + phases[1]) +
      0.11 * Math.sin(y * 4.3 + phases[2]) +
      0.08 * Math.cos((x + z) * 5.2 + phases[3]);
    const flatBottom = y < -0.35 ? 0.55 : 1.0;
    pos.setXYZ(i, x * rx * n, y * ry * n * flatBottom, z * rz * n);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Procedural black swan or white goose (#009/#017/#020/#022/#041/#052).
 */
function addWaterfowl(
  parent: T.Group,
  x: number,
  y: number,
  z: number,
  rotY: number,
  isBlackSwan: boolean,
  mats: {
    feather: T.Material;
    wingTip: T.Material;
    beak: T.Material;
    beakTip: T.Material;
    foot: T.Material;
    ripple?: T.Material;
  },
  scale = 1,
): void {
  const bird = new T.Group();
  bird.position.set(x, y, z);
  bird.rotation.y = rotY;
  bird.scale.setScalar(scale);

  // Plump feathered torso
  const bodyGeo = new T.SphereGeometry(0.24, 14, 10);
  bodyGeo.scale(1.65, 0.78, 0.92);
  const body = new T.Mesh(bodyGeo, mats.feather);
  body.position.set(0, 0.12, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  bird.add(body);

  // Raised layered wings on flanks + crisp white primary feather accent on black swan (#020)
  for (const s of [-1, 1]) {
    const wing = new T.Mesh(new T.SphereGeometry(0.18, 10, 8), mats.feather);
    wing.scale.set(1.55, 0.62, 0.42);
    wing.position.set(-0.04, 0.19, s * 0.15);
    wing.rotation.set(s * 0.16, s * 0.08, 0.18);
    wing.castShadow = true;
    bird.add(wing);

    if (isBlackSwan) {
      const tip = new T.Mesh(new T.SphereGeometry(0.06, 8, 6), mats.wingTip);
      tip.scale.set(1.35, 0.26, 0.09);
      tip.position.set(-0.18, 0.21, s * 0.145);
      tip.rotation.set(s * 0.06, 0, 0.22);
      bird.add(tip);
    }
  }
  if (isBlackSwan) {
    // Scalloped raised back-feather ridges (#017)
    for (const bx of [-0.08, -0.18]) {
      const tuft = new T.Mesh(new T.SphereGeometry(0.11, 8, 6), mats.feather);
      tuft.scale.set(1.1, 0.48, 0.85);
      tuft.position.set(bx, 0.22, 0);
      bird.add(tuft);
    }
  }

  // Tail cone
  addCylinder(bird, mats.feather, -0.36, 0.17, 0, 0.015, 0.09, 0.18, 7, 0, 0, -1.15);

  // Graceful S-curved neck via CatmullRomCurve3 + TubeGeometry
  const neckPts = isBlackSwan
    ? [
        new T.Vector3(0.24, 0.16, 0),
        new T.Vector3(0.34, 0.34, 0),
        new T.Vector3(0.29, 0.56, 0),
        new T.Vector3(0.35, 0.72, 0),
        new T.Vector3(0.45, 0.73, 0),
      ]
    : [
        new T.Vector3(0.2, 0.18, 0),
        new T.Vector3(0.27, 0.34, 0),
        new T.Vector3(0.26, 0.52, 0),
        new T.Vector3(0.31, 0.62, 0),
      ];
  const neckGeo = new T.TubeGeometry(new T.CatmullRomCurve3(neckPts), 14, isBlackSwan ? 0.036 : 0.044, 8, false);
  const neck = new T.Mesh(neckGeo, mats.feather);
  neck.castShadow = true;
  bird.add(neck);

  // Head
  const headPos = neckPts[neckPts.length - 1];
  const head = new T.Mesh(new T.SphereGeometry(0.056, 10, 8), mats.feather);
  head.scale.set(1.25, 0.92, 0.88);
  head.position.copy(headPos);
  head.castShadow = true;
  bird.add(head);

  // Coral-red or orange-yellow beak + white band / black nail
  addCylinder(bird, mats.beak, headPos.x + 0.085, headPos.y - 0.014, 0, 0.014, 0.026, 0.095, 8, 0, 0, -Math.PI * 0.48);
  if (isBlackSwan) {
    addCylinder(bird, mats.wingTip, headPos.x + 0.115, headPos.y - 0.018, 0, 0.015, 0.018, 0.018, 8, 0, 0, -Math.PI * 0.48);
    addCylinder(bird, mats.beakTip, headPos.x + 0.132, headPos.y - 0.02, 0, 0.008, 0.014, 0.018, 8, 0, 0, -Math.PI * 0.48);
  } else {
    // White goose frontal knob + webbed legs on grass
    addBall(bird, mats.beak, headPos.x + 0.048, headPos.y + 0.022, 0, 0.02, 0.018, 0.018);
    for (const s of [-1, 1]) {
      addCylinder(bird, mats.foot, -0.02, 0.02, s * 0.08, 0.018, 0.018, 0.14, 6);
      addBox(bird, mats.foot, 0.02, -0.045, s * 0.08, 0.09, 0.015, 0.06);
    }
  }

  // Subtle concentric water ripple rings around floating black swans
  if (isBlackSwan && mats.ripple) {
    for (const r of [0.44, 0.64]) {
      const ring = new T.Mesh(new T.RingGeometry(r, r + 0.022, 24), mats.ripple);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.012;
      ring.userData.noBatch = true;
      bird.add(ring);
    }
  }

  parent.add(bird);
}

/**
 * Zone B: Campus pond shoreline, dirty weathered concrete Z-walkway (#017),
 * pond fountain rings, Yongquan Pond rockery & carved stone (#042), Zhuangyuan Bridge (#020/#040/#041),
 * Zhixiu Pavilion facing pond with back to Binggong (#045), black swans & white geese (#009/#022),
 * South Plaza, Admin/Binggong (#074/#045) & Student/Teacher Dorms E1-E5.
 */
export function buildPondAndBridgeZone(ctx: CampusZoneContext): void {
  const { group: g, tex, pal, nightWindowMat, rng, placeAtPlan, strip, patch, ribbon, makePlaqueTexture } = ctx;
  const {
    wallStucco: wall,
    wallWarmStone: warmStone,
    wallDampBase: dampBase,
    wallGateRed: gateRed,
    officeFloorTile,
    dormRoof,
    paving,
    rock,
    coping,
    slate,
    bronze,
    mullion,
    pale,
    glass,
    woodDeck,
    fenceIron,
  } = pal;

  // Zone-local weathered procedural textures & matte PBR materials
  const dirtyConcreteTex = makeDirtyConcreteTexture(17041);
  const dirtyConcreteMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({
      map: dirtyConcreteTex,
      bumpMap: dirtyConcreteTex,
      bumpScale: 0.016,
      roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
      roughness: 0.91,
      metalness: 0.02,
    }),
    1.05,
    'pond-dirty-concrete',
  );
  const sootCopingTex = makeSootCopingTexture();
  const sootCopingMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({
      color: 0xc2c3bd,
      map: sootCopingTex,
      bumpMap: sootCopingTex,
      bumpScale: 0.032,
      roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
      roughness: 0.94,
      metalness: 0.02,
    }),
    1.35,
    'pond-soot-coping',
  );
  const pondAlgaeTex = makePondAlgaeGlazeTexture();
  const pondAlgaeMat = new T.MeshBasicMaterial({
    map: pondAlgaeTex,
    color: 0xbcbe90,
    transparent: true,
    opacity: 0.76,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const cloudPostTex = makeCloudPostTexture();
  const cloudPostMat = new T.MeshStandardMaterial({
    map: cloudPostTex,
    bumpMap: cloudPostTex,
    bumpScale: 0.036,
    roughness: 0.89,
    metalness: 0.02,
  });
  const reliefPanelTex = makeBridgeReliefPanelTexture();
  const reliefPanelMat = new T.MeshStandardMaterial({
    map: reliefPanelTex,
    bumpMap: reliefPanelTex,
    bumpScale: 0.028,
    roughness: 0.89,
    metalness: 0.02,
  });
  const bridgeNameTex = makeBridgeNameTexture();
  const bridgeNameMat = new T.MeshStandardMaterial({
    map: bridgeNameTex,
    bumpMap: bridgeNameTex,
    bumpScale: 0.024,
    roughness: 0.83,
    metalness: 0.04,
  });
  const yongquanTex = makeYongquanBoulderTexture();
  const yongquanMat = new T.MeshStandardMaterial({
    map: yongquanTex,
    bumpMap: yongquanTex,
    bumpScale: 0.04,
    transparent: true,
    alphaTest: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    roughness: 0.94,
    metalness: 0.01,
  });
  const brickPathTex = makeHerringboneBrickTexture();
  const brickPathMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({
      map: brickPathTex,
      bumpMap: brickPathTex,
      bumpScale: 0.022,
      roughness: 0.92,
      metalness: 0.02,
    }),
    0.72,
    'pond-herringbone-brick',
  );
  const boulderRockMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({
      color: 0x696149,
      map: dirtyConcreteTex,
      bumpMap: dirtyConcreteTex,
      bumpScale: 0.03,
      roughness: 0.94,
      metalness: 0.01,
    }),
    0.55,
    'pond-boulder',
  );
  const taihuRockTex = makeTaihuRockTexture();
  const limestoneRockMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({
      color: 0x9b9a92,
      map: taihuRockTex,
      bumpMap: taihuRockTex,
      bumpScale: 0.045,
      roughness: 0.92,
      metalness: 0.02,
    }),
    0.65,
    'pond-limestone',
  );
  const shrubSprayTex = makeShrubLeafSprayTexture();
  const shrubSprayMat = new T.MeshStandardMaterial({
    map: shrubSprayTex,
    alphaTest: 0.42,
    roughness: 0.82,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  shrubSprayMat.userData.organic = true;
  shrubSprayMat.userData.finish = 'pond-hedge-g';
  const redBrickCurbMat = makePaint(0x7c4034, 0.92, 0.02, { finish: 'ground' });
  const canalBankGrassMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({
      color: 0x556a32,
      map: makeShrubTexture('#465b26', 'rgba(86,114,44,0.65)', 'rgba(54,74,28,0.65)', 5109),
      roughness: 0.94,
      metalness: 0.0,
    }),
    0.45,
    'ground',
  );
  const shrubGreenTex = makeShrubTexture('#2c4720', 'rgba(68,104,42,0.75)', 'rgba(32,56,22,0.75)', 5101);
  const shrubBrightTex = makeShrubTexture('#446427', 'rgba(104,138,52,0.78)', 'rgba(54,84,32,0.75)', 5102);
  const shrubMaroonTex = makeShrubTexture('#3b2022', 'rgba(84,36,42,0.78)', 'rgba(46,20,24,0.78)', 5103);
  const hedgeGreenMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({ map: shrubGreenTex, bumpMap: shrubGreenTex, bumpScale: 0.03, roughness: 0.92, metalness: 0 }),
    1.1,
    'pond-hedge-g',
  );
  const hedgeBrightMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({ map: shrubBrightTex, bumpMap: shrubBrightTex, bumpScale: 0.03, roughness: 0.91, metalness: 0 }),
    1.1,
    'pond-hedge-b',
  );
  const hedgeMaroonMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({ map: shrubMaroonTex, bumpMap: shrubMaroonTex, bumpScale: 0.03, roughness: 0.91, metalness: 0 }),
    1.1,
    'pond-hedge-m',
  );
  const willowBarkMat = makePaint(0x63594a, 0.95, 0.0, { finish: 'pond-bark' });
  const willowFrondTex = makeWillowFrondTexture();
  const willowLeafMat = new T.MeshStandardMaterial({
    map: willowFrondTex,
    alphaTest: 0.38,
    roughness: 0.78,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  willowLeafMat.userData.finish = 'pond-willow';

  // --- 1. Pond Shoreline Coping, Sedge, Creek Link & Herringbone Brick Path ---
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
    const midPlan = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
    const isBridgeMouth = Math.hypot(midPlan[0] - locate([278.19, 358.8])[0], midPlan[1] - locate([278.19, 358.8])[1]) < 7.5;
    if (!isBridgeMouth) {
      strip(slate, a, b, 0.33, grade - 0.32, 0.54, 0.07);
      strip(coping, a, b, 0.425, grade - 0.028, 0.131, 0.08);
    }
  }
  const sedge = new T.BufferGeometry();
  sedge.setAttribute('position', new T.Float32BufferAttribute(blades, 3));
  sedge.setAttribute('color', new T.Float32BufferAttribute(shade, 3));
  sedge.computeVertexNormals();
  g.add(new T.Mesh(sedge, makePaint(0x94a250, 0.91, 0, { side: T.DoubleSide })));

  // Yongquan Pond / Narrowed Canal concrete retaining walls + weathered stone cap coping (#040/#042)
  // Narrow the overly wide campusPlan pondCreek polygon with sloped grass banks + inner concrete canal curbs
  const innerWestPlan: readonly [number, number][] = [
    [274.8, 355.2],
    [271.5, 349.5],
    [268.6, 343.0],
    [266.8, 334.0],
    [266.0, 322.0],
    [265.4, 308.0],
    [264.2, 293.0],
    [262.0, 274.5],
  ];
  const innerEastPlan: readonly [number, number][] = [
    [280.4, 355.2],
    [279.6, 349.5],
    [280.5, 343.0],
    [280.6, 334.0],
    [278.4, 321.5],
    [275.4, 308.0],
    [272.2, 293.0],
    [269.0, 274.5],
  ];
  const innerWest = innerWestPlan.map(locate);
  const innerEast = innerEastPlan.map(locate);
  const outerWestPlan: readonly [number, number][] = [
    [273.5, 355.2],
    [268.5, 346.5],
    [264.0, 338.0],
    [262.0, 315.0],
    [263.5, 294.0],
    [257.45, 273.94],
  ];
  const outerEastPlan: readonly [number, number][] = [
    [282.5, 355.2],
    [283.2, 346.5],
    [283.5, 338.0],
    [281.5, 318.0],
    [275.5, 297.0],
    [270.21, 275.0],
  ];
  // Fill sloped grass embankments between campusPlan creek boundary and narrowed canal curbs
  patch(canalBankGrassMat, [...outerWestPlan.map(locate), ...[...innerWest].reverse()], grade - 0.08, 3.0);
  patch(canalBankGrassMat, [...innerEast, ...[...outerEastPlan.map(locate)].reverse()], grade - 0.08, 3.0);
  // Concrete canal retaining walls & weathered coping along narrowed inner canal edges
  for (const chain of [innerWest, innerEast]) {
    for (const [a, b] of edges(chain, false)) {
      strip(slate, a, b, 0.3, grade - 0.22, 0.48, 0.08);
      strip(dirtyConcreteMat, a, b, 0.36, grade - 0.03, 0.13, 0.08);
    }
  }
  // Distant low concrete footbridge spanning the far north end of the canal (#040 vanishing point)
  {
    const fbA = locate([261.2, 274.5]);
    const fbB = locate([269.6, 274.5]);
    strip(dirtyConcreteMat, fbA, fbB, 1.8, grade + 0.35, 0.42, 0.1);
    strip(sootCopingMat, fbA, fbB, 1.9, grade + 0.95, 0.18, 0.1);
    strip(dirtyConcreteMat, fbA, fbB, 1.6, grade + 0.68, 0.48, 0.1);
  }
  // Floating circular ecological planter rings receding down the canal (#040 center)
  {
    const planterRimMat = makePaint(0x3a372f, 0.92, 0.04, { finish: 'pond-hatch' });
    const planterLeafMat = makePaint(0x465827, 0.9, 0.0, { finish: 'pond-hedge-g' });
    const planterPts: readonly [number, number, number][] = [
      [275.6, 349.8, 0.44],
      [274.2, 346.8, 0.42],
      [275.4, 343.6, 0.4],
      [273.8, 339.8, 0.44],
      [274.8, 335.4, 0.4],
      [273.5, 330.6, 0.42],
      [272.8, 325.2, 0.4],
    ];
    const pRingGeo = new T.TorusGeometry(1, 0.12, 7, 18);
    pRingGeo.rotateX(Math.PI * 0.5);
    for (const [pe, pv, r] of planterPts) {
      const [px, pz] = locate([pe, pv]);
      const ring = new T.Mesh(pRingGeo, planterRimMat);
      ring.position.set(px, grade - 0.18, pz);
      ring.scale.set(r, 1, r);
      g.add(ring);
      addCylinder(g, planterLeafMat, px, grade - 0.14, pz, r * 0.72, r * 0.8, 0.14, 10);
    }
  }
  const creekWater = makePaint(0x2d421e, 0.28, 0.16);
  strip(creekWater, locate([278.0, 354.8]), locate([278.0, 359.0]), 7.2, grade - 0.21, 0.04, 0.5);
  // Dark matte arch-shadowed water surface tucked strictly under Zhuangyuan Bridge hiding stray inroad-pond-bridge slab/kerbs (#020)
  const archShadowWaterMat = makePaint(0x111a0e, 0.96, 0.0);
  strip(archShadowWaterMat, locate([275.2, 357.6]), locate([280.8, 356.3]), 5.0, grade + 0.038, 0.012, 0.4);

  // Subtle translucent olive-green algae glaze floating 4mm above Reflector lakeSurface (#017/#020/#074)
  patch(pondAlgaeMat, bank, grade - 0.206, 8.0);
  patch(pondAlgaeMat, creek, grade - 0.206, 8.0);

  // Herringbone dark-charcoal brick footpath along East bank of Yongquan Pond (#042/#055)
  const yongquanPathPts: SitePoint[] = [
    locate([286.8, 355.5]),
    locate([287.6, 346.8]),
    locate([287.8, 342.4]),
    locate([286.0, 329.0]),
    locate([280.2, 305.0]),
    locate([271.5, 275.0]),
  ];
  for (const [a, b] of edges(yongquanPathPts, false)) {
    patch(brickPathMat, ribbon(a, b, 2.5), grade + 0.015, 2.4);
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (const s of [-1, 1]) {
      strip(
        redBrickCurbMat,
        [a[0] + nx * s * 1.28, a[1] + nz * s * 1.28],
        [b[0] + nx * s * 1.28, b[1] + nz * s * 1.28],
        0.18,
        grade + 0.032,
        0.06,
        0.16,
      );
    }
  }

  // --- 2. Dirty Weathered Concrete Z-Walkway over Pond (#017/#041/#074, NO wood deck) ---
  const hatchMat = makePaint(0x5b4636, 0.85, 0.28, { finish: 'pond-hatch' });
  for (let segIdx = 0; segIdx < jetty.length; segIdx++) {
    const [a, b] = jetty[segIdx];
    const [ax, az] = a;
    const [bx, bz] = b;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    const yaw = Math.atan2(dx, dz);

    // Submerged damp concrete foundation skirt & periodic support piers
    strip(dampBase, a, b, 2.54, grade - 0.17, 0.34, 2.48);
    const piers = Math.max(2, Math.round(len / 2.6));
    for (let p = 0; p <= piers; p++) {
      const t = p / piers;
      const px = ax + dx * t;
      const pz = az + dz * t;
      for (const s of [-1, 1]) {
        addBox(g, dampBase, px + nx * s * 1.06, grade - 0.18, pz + nz * s * 1.06, 0.34, 0.42, 0.34, 0, yaw, 0);
      }
    }

    // Dirty weathered concrete walkway deck slab (#017)
    strip(dirtyConcreteMat, a, b, 2.34, grade + 0.008, 0.11, 2.32);

    // Continuous low bottom concrete curb + soot-stained top cap rail + closely-spaced vertical balusters (#017/#041)
    const balustradeCount = Math.max(4, Math.round(len / 0.54));
    for (const s of [-1, 1]) {
      const sideOff = s * 1.06;
      const sa: SitePoint = [ax + nx * sideOff, az + nz * sideOff];
      const sb: SitePoint = [bx + nx * sideOff, bz + nz * sideOff];
      // Lower curb sill (brighter weathered concrete curb visible at water edge #017)
      strip(dirtyConcreteMat, sa, sb, 0.22, grade + 0.08, 0.14, 0.24);
      // Continuous waist-high soot-stained concrete handrail coping (#017/#041)
      strip(sootCopingMat, sa, sb, 0.22, grade + 0.69, 0.09, 0.24);
      strip(dirtyConcreteMat, sa, sb, 0.24, grade + 0.64, 0.045, 0.26);

      // Closely-spaced vertical stone balusters allowing water reflection visibility underneath (#017)
      for (let k = 1; k < balustradeCount; k++) {
        const t = k / balustradeCount;
        const bxPos = ax + dx * t + nx * sideOff;
        const bzPos = az + dz * t + nz * sideOff;
        addBox(g, dirtyConcreteMat, bxPos, grade + 0.38, bzPos, 0.125, 0.48, 0.135, 0, yaw, 0);
      }

      // Corner / junction heavier concrete posts
      for (const [cx, cz] of [
        [ax + nx * sideOff, az + nz * sideOff],
        [bx + nx * sideOff, bz + nz * sideOff],
      ]) {
        addBox(g, dirtyConcreteMat, cx, grade + 0.38, cz, 0.22, 0.68, 0.22, 0, yaw, 0);
        addBox(g, sootCopingMat, cx, grade + 0.74, cz, 0.26, 0.08, 0.26, 0, yaw, 0);
      }

      // Low 3D balustrade rail collider along sides only (corner turns & walkway ends stay 100% passable!)
      const segDistToAdj = (pt: SitePoint, seg: readonly [SitePoint, SitePoint]) => {
        const vx = seg[1][0] - seg[0][0];
        const vz = seg[1][1] - seg[0][1];
        const l2 = vx * vx + vz * vz || 1;
        const t = Math.max(0, Math.min(1, ((pt[0] - seg[0][0]) * vx + (pt[1] - seg[0][1]) * vz) / l2));
        return Math.hypot(pt[0] - (seg[0][0] + vx * t), pt[1] - (seg[0][1] + vz * t));
      };
      const trimA = segIdx > 0 ? (segDistToAdj(sa, jetty[segIdx - 1]) < 0.55 ? 1.14 : -1.04) : 0.16;
      const trimB = segIdx < jetty.length - 1 ? (segDistToAdj(sb, jetty[segIdx + 1]) < 0.55 ? 1.14 : -1.04) : 0.16;
      const ux = dx / len;
      const uz = dz / len;
      const rAx = sa[0] + ux * trimA;
      const rAz = sa[1] + uz * trimA;
      const rBx = sb[0] - ux * trimB;
      const rBz = sb[1] - uz * trimB;
      const railLen = Math.hypot(rBx - rAx, rBz - rAz);
      if (railLen > 0.2) {
        addCollider3D({
          x: (rAx + rBx) * 0.5,
          z: (rAz + rBz) * 0.5,
          hw: 0.12,
          hd: railLen * 0.5,
          minY: grade + 0.02,
          maxY: grade + 0.88,
          rotY: yaw,
          kind: 'railing',
          tag: 'pond-jetty-rail',
        });
      }
    }

    // Rusted square utility drain hatches on concrete deck (#017 top-right corner turn)
    if (segIdx === 0) {
      const mx = ax + dx * 0.85;
      const mz = az + dz * 0.85;
      addBox(g, hatchMat, mx, grade + 0.068, mz, 0.72, 0.02, 0.72, 0, yaw, 0);
    } else if (segIdx === 3) {
      const mx = ax + dx * 0.55;
      const mz = az + dz * 0.55;
      addBox(g, hatchMat, mx, grade + 0.068, mz, 0.68, 0.02, 0.68, 0, yaw, 0);
    }
  }

  // Shore approach aprons linking Z-walkway ends smoothly to bank coping
  for (const pt of [
    [282.98, 382.45],
    [263.83, 400.53],
  ] as const) {
    const [wx, wz] = locate(pt);
    addBox(g, dirtyConcreteMat, wx, grade + 0.004, wz, 2.6, 0.1, 2.6);
  }

  // --- 3. Pond Circular Fountain Pipe Rings (圆形喷头, #017/#020/#040/#041/#074) ---
  {
    const ringGeo = new T.TorusGeometry(0.68, 0.036, 8, 28);
    ringGeo.rotateX(Math.PI * 0.5);
    const ringMat = makePaint(0x888b82, 0.74, 0.16, { finish: 'pond-fountain-ring' });
    const nozzleGeo = new T.CylinderGeometry(0.032, 0.042, 0.14, 7);
    const nozzleMat = makePaint(0x525550, 0.68, 0.25, { finish: 'pond-fountain-nozzle' });

    const ringCoords: readonly [number, number, number][] = [
      // West-center main pond cluster (#017 top-left, #041 left, #074 foreground)
      [246.0, 381.0, 1.0],
      [248.4, 378.5, 0.95],
      [251.2, 380.2, 1.05],
      [244.5, 384.2, 0.95],
      [248.0, 384.6, 1.0],
      [251.5, 383.8, 0.95],
      [254.4, 381.5, 1.0],
      [242.5, 379.5, 0.92],
      // North-center pond cluster (#017 top-right, #020 foreground/right, #041 center)
      [263.0, 371.0, 1.05],
      [266.2, 369.2, 0.98],
      [269.4, 371.2, 1.02],
      [264.8, 374.2, 0.95],
      [268.5, 374.6, 1.0],
      [272.2, 373.0, 1.05],
      [275.4, 370.5, 0.96],
      [278.4, 368.5, 1.0],
      // South-center pond foreground ring (#020 bottom left)
      [272.2, 371.2, 0.96],
      // North creek cluster (#040 center)
      [272.4, 344.2, 0.88],
      [274.6, 341.0, 0.9],
      [272.0, 336.5, 0.88],
      [274.8, 332.8, 0.92],
      [271.5, 328.4, 0.86],
      [274.2, 324.5, 0.9],
    ];
    const ringInst = new T.InstancedMesh(ringGeo, ringMat, ringCoords.length);
    const nozzleInst = new T.InstancedMesh(nozzleGeo, nozzleMat, ringCoords.length);
    const dummy = new T.Object3D();
    ringCoords.forEach(([pe, pv, sc], idx) => {
      const [wx, wz] = locate([pe, pv]);
      dummy.position.set(wx, grade - 0.188, wz);
      dummy.scale.set(sc, 1, sc);
      dummy.rotation.set(0, idx * 0.7, 0);
      dummy.updateMatrix();
      ringInst.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(wx, grade - 0.21, wz);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      nozzleInst.setMatrixAt(idx, dummy.matrix);
    });
    ringInst.instanceMatrix.needsUpdate = true;
    nozzleInst.instanceMatrix.needsUpdate = true;
    g.add(ringInst, nozzleInst);
  }

  // --- 4. Yongquan Pond Multi-Boulder Rockery & Carved Boulder Monument ("涌泉池", #042) ---
  {
    const [rx, rz] = locate(WATER_FEATURES.yongquanPond.rockery);
    // Submerged dark wet footing + multi-tier porous pale-grey Taihu limestone rockery island (#042)
    addBox(g, dampBase, rx, grade - 0.24, rz, 6.4, 0.36, 4.8, 0, 0.22, 0);
    const rockSpecs: readonly [number, number, number, number, number, number, number][] = [
      [-1.55, 0.32, 0.55, 1.05, 0.72, 0.92, 11],
      [0.05, 0.42, -0.35, 1.28, 0.86, 1.08, 22],
      [1.45, 0.34, 0.35, 1.02, 0.68, 0.88, 33],
      [-0.65, 0.88, 0.18, 0.92, 0.85, 0.82, 44],
      [0.68, 0.82, -0.12, 0.86, 0.78, 0.76, 55],
      [0.02, 1.38, 0.05, 0.76, 0.74, 0.64, 66],
      [-0.35, 1.72, 0.02, 0.52, 0.48, 0.46, 68],
      [-2.15, 0.14, -0.45, 0.82, 0.48, 0.72, 77],
      [2.15, 0.14, -0.35, 0.86, 0.44, 0.72, 88],
      [-0.95, 0.2, -1.15, 0.84, 0.54, 0.74, 99],
      [1.05, 0.22, 1.05, 0.82, 0.5, 0.74, 110],
      // Low satellite water-edge boulders extending toward right bank (#042)
      [2.85, 0.08, 0.6, 0.78, 0.42, 0.68, 121],
      [3.45, 0.06, 1.2, 0.65, 0.34, 0.58, 132],
    ];
    for (const [ox, oy, oz, sx, sy, sz, seed] of rockSpecs) {
      const m = new T.Mesh(createBoulderGeometry(sx, sy, sz, 4200 + seed, 2), limestoneRockMat);
      m.position.set(rx + ox, grade + oy - 0.12, rz + oz);
      m.rotation.set(seed * 0.11, seed * 0.47, seed * 0.07);
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }

    // Natural weathered mossy olive-grey river boulder monument ("涌泉池", #042)
    const st = WATER_FEATURES.yongquanPond.stoneTablet;
    const sg = placeAtPlan(st[0], st[1], -10, grade);
    const boulderGeo = createBoulderGeometry(0.72, 0.84, 1.46, 4299, 3);
    // Smoothly flatten +X belly where carved inscription sits so faceMesh matches curvature with zero shadow ridge
    const bPos = boulderGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const bx = bPos.getX(i);
      if (bx > 0.25) bPos.setX(i, 0.25 + (bx - 0.25) * 0.35);
    }
    boulderGeo.computeVertexNormals();
    const boulderMain = new T.Mesh(boulderGeo, boulderRockMat);
    boulderMain.position.set(-0.08, 0.52, 0);
    boulderMain.castShadow = true;
    boulderMain.receiveShadow = true;
    sg.add(boulderMain);
    // Curved south-facing carved calligraphy skin hugging the boulder smoothly
    const faceGeo = new T.PlaneGeometry(1.98, 0.96, 16, 6);
    const fPos = faceGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const fx = fPos.getX(i);
      const fy = fPos.getY(i);
      const curveZ = -0.055 * (fx * fx) - 0.09 * (fy * fy);
      fPos.setZ(i, curveZ);
    }
    faceGeo.computeVertexNormals();
    faceGeo.rotateY(Math.PI * 0.5);
    const faceMesh = new T.Mesh(faceGeo, yongquanMat);
    faceMesh.position.set(0.49, 0.54, 0);
    faceMesh.rotation.z = 0.16;
    faceMesh.castShadow = false;
    faceMesh.receiveShadow = true;
    sg.add(faceMesh);

    // Leaf-card shrub clusters around boulder & tall rounded east-bank bush screening dorms (#042)
    const sprayGeo = new T.PlaneGeometry(0.46, 0.46);
    const sprayMats: T.Matrix4[] = [];
    const sprayCols: T.Color[] = [];
    const sprayRng = seededRandom(42992);
    const sprayDummy = new T.Object3D();
    const pushLeafShrub = (parentX: number, parentY: number, parentZ: number, rx: number, ry: number, rz: number, cards: number, yellowTint = 0) => {
      const totalCards = Math.round(cards * 1.55);
      for (let i = 0; i < totalCards; i++) {
        const u = (i + 0.5) / totalCards;
        const phi = i * 2.3999632;
        const elev = (u - 0.42) * 1.85;
        const radScale = 0.25 + Math.sqrt(Math.max(0.06, 1 - elev * elev * 0.45)) * (0.68 + sprayRng() * 0.48);
        sprayDummy.position.set(
          parentX + Math.cos(phi) * rx * radScale,
          parentY + ry * 0.52 + elev * ry * 0.72,
          parentZ + Math.sin(phi) * rz * radScale,
        );
        sprayDummy.rotation.set((sprayRng() - 0.5) * 1.5, sprayRng() * Math.PI, sprayRng() * Math.PI * 2);
        const s = 0.78 + sprayRng() * 0.72;
        sprayDummy.scale.set(s, s, s);
        sprayDummy.updateMatrix();
        sprayMats.push(sprayDummy.matrix.clone());
        const br = 0.68 + u * 0.44 + sprayRng() * 0.24;
        sprayCols.push(new T.Color(br * (0.95 + yellowTint * 0.35), br * (1.02 + yellowTint * 0.18), br * (0.76 - yellowTint * 0.25)));
      }
    };
    const [stWx, stWz] = locate(st);
    // Natural grass/soil planting bed separating boulder from brick walkway (#042)
    addCylinder(g, canalBankGrassMat, stWx - 0.12, grade + 0.02, stWz, 1.15, 1.55, 0.06, 12);
    for (const [pe, pv, rxS, ryS, rzS, cards, yt] of [
      // Left-foreground yellow-green glossy shrub flanking boulder (#042 bottom-left)
      [283.4, 346.4, 0.85, 0.62, 0.85, 42, 0.85],
      [282.6, 345.2, 0.75, 0.56, 0.75, 36, 0.75],
      // Right-foreground dense green leafy hedge flanking boulder (#042 right-mid)
      [285.4, 342.4, 0.95, 0.72, 0.95, 48, 0.15],
      [285.6, 341.0, 0.95, 0.76, 0.95, 48, 0.12],
      [285.6, 339.4, 0.98, 0.82, 0.98, 52, 0.1],
      // Tall rounded green shrub mound & extra east-bank screen bushes (#042 right-center screening dorm E2/E3!)
      [285.6, 336.5, 2.25, 3.65, 2.35, 160, 0.08],
      [287.8, 338.2, 2.15, 3.45, 2.15, 140, 0.05],
      [289.2, 340.5, 1.95, 2.85, 1.95, 110, 0.05],
      [286.6, 334.2, 2.05, 3.55, 2.05, 125, 0.06],
      // Additional bank bushes along canal (#040/#042)
      [284.6, 348.2, 0.88, 0.68, 0.88, 38, 0.25],
      [284.4, 350.4, 0.92, 0.75, 0.92, 38, 0.15],
      // Left-bank low trimmed hedge along M1 East Wing (#040/#042 left bank)
      [265.2, 343.0, 0.85, 0.56, 1.15, 34, 0.05],
      [264.6, 339.5, 0.85, 0.56, 1.2, 34, 0.05],
      [264.2, 335.5, 0.85, 0.56, 1.2, 34, 0.05],
      [264.0, 331.5, 0.85, 0.56, 1.2, 34, 0.05],
      [263.8, 327.5, 0.85, 0.56, 1.2, 34, 0.05],
      [263.6, 323.5, 0.85, 0.56, 1.2, 34, 0.05],
      [263.5, 319.5, 0.85, 0.56, 1.2, 34, 0.05],
      // East & West bridge-corner lush green boxwood bank shrubs (#041 bottom-right foreground)
      [283.2, 357.6, 1.35, 1.18, 1.35, 58, 0.42],
      [284.6, 359.2, 1.42, 1.24, 1.42, 62, 0.40],
      [286.0, 360.8, 1.32, 1.15, 1.32, 56, 0.38],
      [282.4, 356.2, 1.15, 0.95, 1.15, 44, 0.44],
      [272.2, 360.4, 1.15, 0.88, 1.15, 48, 0.38],
      [273.6, 361.4, 1.18, 0.92, 1.18, 50, 0.36],
      [270.8, 359.6, 1.05, 0.82, 1.05, 42, 0.40],
    ] as const) {
      const [wx, wz] = locate([pe, pv]);
      pushLeafShrub(wx, grade, wz, rxS, ryS, rzS, cards, yt);
    }
    if (sprayMats.length > 0) {
      const shrubInst = new T.InstancedMesh(sprayGeo, shrubSprayMat, sprayMats.length);
      for (let i = 0; i < sprayMats.length; i++) {
        shrubInst.setMatrixAt(i, sprayMats[i]);
        shrubInst.setColorAt(i, sprayCols[i]);
      }
      shrubInst.instanceMatrix.needsUpdate = true;
      if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
      shrubInst.castShadow = true;
      shrubInst.receiveShadow = true;
      shrubInst.computeBoundingSphere();
      g.add(shrubInst);
    }
    addObstacle(locate(st)[0], locate(st)[1], 1.7, 2.4, 'yongquan-stone');
  }

  // --- 5. Zhuangyuan Arch Bridge 1:1 (状元桥, #020 / #040 / #041 / #076) ---
  {
    const br = WATER_FEATURES.archBridgeSpec;
    const bg = placeAtPlan(br.cx, br.cy, br.deg, grade);
    const halfL = br.length * 0.5;
    const halfW = br.width * 0.5;
    const archRise = 2.52;
    const archHeightAt = (u: number) => 0.14 + archRise * Math.sin(u * Math.PI);
    const archSpanHalf = 3.65;
    const soffitCrownY = 2.15;

    // 5a. Stepped weathered granite deck & arched bridge spandrels with semicircular cutout
    const deckSegs = 26;
    const deckSegLen = br.length / deckSegs;
    for (let i = 0; i < deckSegs; i++) {
      const u = (i + 0.5) / deckSegs;
      const zLocal = (u - 0.5) * br.length;
      const archY = archHeightAt(u);
      const slope = ((archRise * Math.PI) / br.length) * Math.cos(u * Math.PI);
      const tiltX = Math.atan(slope);
      addBox(bg, dirtyConcreteMat, 0, archY - 0.09, zLocal, br.width - 0.16, 0.18, deckSegLen + 0.08, -tiltX, 0, 0);
    }

    // Two solid stone spandrel walls with high semicircular arch cutout (ExtrudeGeometry)
    const spandrelShape = new T.Shape();
    spandrelShape.moveTo(-halfL, -0.36);
    spandrelShape.lineTo(-archSpanHalf, -0.36);
    for (let i = 0; i <= 28; i++) {
      const a = Math.PI * (1 - i / 28);
      const sz = Math.cos(a) * archSpanHalf;
      const sy = -0.2 + Math.sin(a) * (soffitCrownY + 0.2);
      spandrelShape.lineTo(sz, sy);
    }
    spandrelShape.lineTo(halfL, -0.36);
    for (let i = 20; i >= 0; i--) {
      const u = i / 20;
      const sz = (u - 0.5) * br.length;
      const sy = archHeightAt(u) + 0.12;
      spandrelShape.lineTo(sz, sy);
    }
    spandrelShape.closePath();

    const spandrelGeo = new T.ExtrudeGeometry(spandrelShape, { depth: 0.36, bevelEnabled: false });
    spandrelGeo.rotateY(Math.PI * 0.5); // shape X -> -Z, shape Y -> +Y, depth -> +X
    for (const side of [-1, 1]) {
      const sx = side === -1 ? -halfW + 0.02 : halfW - 0.38;
      const m = new T.Mesh(spandrelGeo, rock);
      m.position.set(sx, 0, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      bg.add(m);
    }

    // Dark recessed arch barrel-vault soffit underneath bridge (#020)
    const vaultShadowMat = makePaint(0x52524c, 0.94, 0.02, { finish: 'pond-bridge-vault' });
    const vaultSegs = 22;
    for (let i = 0; i < vaultSegs; i++) {
      const a0 = (i / vaultSegs) * Math.PI;
      const a1 = ((i + 1) / vaultSegs) * Math.PI;
      const am = (a0 + a1) * 0.5;
      const vz = -Math.cos(am) * (archSpanHalf - 0.04);
      const vy = -0.2 + Math.sin(am) * (soffitCrownY + 0.18);
      const chord = (Math.PI * archSpanHalf) / vaultSegs;
      const dAngle = -Math.atan2(Math.cos(am) * (soffitCrownY + 0.18), Math.sin(am) * (archSpanHalf - 0.04));
      addBox(bg, vaultShadowMat, 0, vy, vz, br.width - 0.62, 0.12, chord + 0.1, dAngle, 0, 0);
    }

    // 5b. Radial cream/ivory stone voussoir arch ring with curved 「状元桥」 calligraphy on crown stones (#020)
    const charZhuangMat = new T.MeshStandardMaterial({ map: makeBridgeVoussoirCharTexture('状'), roughness: 0.82, metalness: 0.04 });
    const charYuanMat = new T.MeshStandardMaterial({ map: makeBridgeVoussoirCharTexture('元'), roughness: 0.82, metalness: 0.04 });
    const charQiaoMat = new T.MeshStandardMaterial({ map: makeBridgeVoussoirCharTexture('桥'), roughness: 0.82, metalness: 0.04 });
    const voussoirs = 15;
    for (let i = 0; i < voussoirs; i++) {
      const u = (i + 0.5) / voussoirs;
      const ang = Math.PI * (1 - u);
      const vz = -Math.cos(ang) * (archSpanHalf + 0.14);
      const vy = -0.2 + Math.sin(ang) * (soffitCrownY + 0.36);
      const tilt = ang - Math.PI * 0.5;
      for (const side of [-1, 1]) {
        const vx = side * (halfW - 0.01);
        let stoneMat: T.Material = pale;
        if (i === 5 || i === 9) {
          stoneMat = side > 0 ? (i === 5 ? charZhuangMat : charQiaoMat) : (i === 5 ? charQiaoMat : charZhuangMat);
        } else if (i === 7) {
          stoneMat = charYuanMat;
        }
        addBox(bg, stoneMat, vx, vy, vz, 0.2, 0.46, 0.72, tilt, 0, 0);
      }
    }
    void bridgeNameMat;

    // 5c. 6 Granite Cloud-Carved Posts (望柱), 5 Carved Relief Panels (栏板) & Top Granite Handrail (#020/#040/#041)
    const postUs = [0.04, 0.22, 0.4, 0.6, 0.78, 0.96];
    for (const side of [-1, 1]) {
      const sx = side * (halfW - 0.16);
      for (let pi = 0; pi < postUs.length; pi++) {
        const u = postUs[pi];
        const pz = (u - 0.5) * br.length;
        const baseY = archHeightAt(u);
        // Tall square granite post shaft + stout auspicious-cloud carved cylindrical wangzhu (#040/#041)
        addBox(bg, rock, sx, baseY + 0.62, pz, 0.31, 1.22, 0.31);
        addBox(bg, coping, sx, baseY + 1.22, pz, 0.38, 0.1, 0.38);
        addCylinder(bg, coping, sx, baseY + 1.29, pz, 0.172, 0.178, 0.045, 20);
        // Iconic cylindrical auspicious-cloud carved post capital (#040/#041 close-up)
        addCylinder(bg, cloudPostMat, sx, baseY + 1.49, pz, 0.202, 0.202, 0.38, 24);
        addCylinder(bg, coping, sx, baseY + 1.70, pz, 0.165, 0.204, 0.055, 24);

        if (pi < postUs.length - 1) {
          const uNext = postUs[pi + 1];
          const uMid = (u + uNext) * 0.5;
          const mz = (uMid - 0.5) * br.length;
          const spanLen = (uNext - u) * br.length - 0.26;
          const my = archHeightAt(uMid);
          const slope = ((archRise * Math.PI) / br.length) * Math.cos(uMid * Math.PI);
          const tiltX = Math.atan(slope);

          // Lower curb stringcourse
          addBox(bg, coping, sx, my + 0.18, mz, 0.24, 0.18, spanLen + 0.08, -tiltX, 0, 0);
          // Carved granite relief balustrade panel (#020)
          addBox(bg, reliefPanelMat, sx, my + 0.64, mz, 0.16, 0.74, spanLen + 0.06, -tiltX, 0, 0);
          // Weathered granite broad top stone handrail (#040/#041)
          addBox(bg, dirtyConcreteMat, sx, my + 1.03, mz, 0.38, 0.125, spanLen + 0.1, -tiltX, 0, 0);
          addBox(bg, sootCopingMat, sx, my + 1.12, mz, 0.35, 0.105, spanLen + 0.1, -tiltX, 0, 0);
        }
      }

      // Prominent scrolled drum buttress medallions (抱鼓石) at both ends (#020)
      for (const end of [-1, 1]) {
        const ez = end * (halfL + 0.52);
        addBox(bg, coping, sx, 0.34, ez, 0.36, 0.68, 1.04);
        addCylinder(bg, cloudPostMat, sx, 0.56, ez + end * 0.1, 0.44, 0.44, 0.3, 20, 0, 0, Math.PI * 0.5);
      }

      // Side balustrade 3D colliders along Zhuangyuan Bridge (bridge ends & under-arch water stay open!)
      const brRot = bg.rotation.y;
      const brCos = Math.cos(brRot);
      const brSin = Math.sin(brRot);
      for (let pi = 0; pi < postUs.length - 1; pi++) {
        const uMid = (postUs[pi] + postUs[pi + 1]) * 0.5;
        const mz = (uMid - 0.5) * br.length;
        const spanLen = (postUs[pi + 1] - postUs[pi]) * br.length;
        const archMinY = grade + Math.min(archHeightAt(postUs[pi]), archHeightAt(postUs[pi + 1]));
        const archMaxY = grade + archHeightAt(uMid) + 1.25;
        addCollider3D({
          x: bg.position.x + sx * brCos + mz * brSin,
          z: bg.position.z - sx * brSin + mz * brCos,
          hw: 0.2,
          hd: spanLen * 0.5 + 0.14,
          minY: archMinY,
          maxY: archMaxY,
          rotY: brRot,
          kind: 'railing',
          tag: 'pond-bridge-rail',
        });
      }
    }

    // 5d. Abutment steps & aprons connecting bridge smoothly to shore paths
    for (const end of [-1, 1]) {
      addBox(bg, dampBase, 0, -0.06, end * (halfL + 0.35), br.width + 0.5, 0.72, 1.3);
      addBox(bg, dirtyConcreteMat, 0, 0.1, end * (halfL + 0.55), br.width + 0.15, 0.14, 0.9);
      addBox(bg, dirtyConcreteMat, 0, 0.02, end * (halfL + 1.05), br.width + 0.15, 0.08, 0.65);
    }

    // Small dark flat-bottomed maintenance boat floating in shadowed arch water (#020)
    addBox(bg, dampBase, -0.35, 0.06, 0.6, 1.45, 0.16, 3.2, 0, 0.18, 0);
    addBox(bg, slate, -0.35, 0.16, 0.6, 1.32, 0.1, 2.95, 0, 0.18, 0);

    // Yellow cloud-shaped safety sign ("水深危险 注意安全") + orange lifebuoy ring at bridge ends (#020)
    const signTex = makePondSafetySignTexture();
    const signMat = new T.MeshStandardMaterial({ map: signTex, roughness: 0.72, metalness: 0.04 });
    addCylinder(bg, mullion, 2.05, 0.56, -halfL - 1.35, 0.035, 0.04, 1.12, 8);
    addBox(bg, signMat, 2.05, 1.18, -halfL - 1.35, 0.05, 0.62, 0.84, 0, Math.PI * 0.5, 0);
    const buoyMat = makePaint(0xd94b2b, 0.68, 0.05, { finish: 'pond-lifebuoy' });
    const buoyGeo = new T.TorusGeometry(0.32, 0.09, 10, 20);
    const buoy = new T.Mesh(buoyGeo, buoyMat);
    buoy.position.set(2.15, 0.34, halfL + 1.25);
    buoy.rotation.set(0.55, 0.4, 0);
    bg.add(buoy);
  }

  // --- 6. Pond & Creek Weeping Willows + Organic Trimmed Shrubs/Hedges (#020/#040/#041/#042/#074) ---
  {
    const addWeepingWillow = (pe: number, pv: number, scale = 1, seed = 1, winterSparse = false) => {
      const [wx, wz] = locate([pe, pv]);
      const r = seededRandom(seed);
      const wg = new T.Group();
      wg.position.set(wx, grade, wz);

      // Leaning textured willow trunk & graceful arching limbs
      const leanX = (r() - 0.5) * 0.28;
      const leanZ = (r() - 0.5) * 0.28;
      const trunkH = 3.1 * scale;
      addCylinder(wg, willowBarkMat, leanX * 0.5, trunkH * 0.5, leanZ * 0.5, 0.15 * scale, 0.25 * scale, trunkH, 9, leanZ * 0.3, 0, -leanX * 0.3);

      const branchCount = 7;
      const frondGeo = new T.PlaneGeometry(0.88 * scale, 3.25 * scale);
      for (let b = 0; b < branchCount; b++) {
        const ang = (b / branchCount) * Math.PI * 2 + r() * 0.4;
        const bx = leanX + Math.cos(ang) * 1.18 * scale;
        const by = trunkH + (0.7 + r() * 0.55) * scale;
        const bz = leanZ + Math.sin(ang) * 1.18 * scale;
        addRod(wg, willowBarkMat, leanX, trunkH * 0.85, leanZ, bx, by, bz, 0.055 * scale, 6);

        if (!winterSparse) {
          // Softer willow foliage crown
          const crown = new T.Mesh(createBoulderGeometry(0.62 * scale, 0.48 * scale, 0.62 * scale, seed + b * 17, 2), hedgeBrightMat);
          crown.position.set(bx * 0.82, by + 0.24 * scale, bz * 0.82);
          crown.castShadow = true;
          wg.add(crown);
        }

        const frondLoops = winterSparse ? 3 : 5;
        for (let f = 0; f < frondLoops; f++) {
          const fa = ang + (f - (frondLoops - 1) * 0.5) * 0.4;
          const fr = (1.1 + (f % 3) * 0.48) * scale;
          const fx = leanX + Math.cos(fa) * fr;
          const fz = leanZ + Math.sin(fa) * fr;
          const fy = by - (winterSparse ? 0.55 + r() * 0.85 : 0.95 + r() * 0.72) * scale;
          const frond = new T.Mesh(frondGeo, willowLeafMat);
          frond.position.set(fx, fy, fz);
          frond.rotation.set((r() - 0.5) * 0.16, fa + (f % 2) * Math.PI * 0.5, (r() - 0.5) * 0.14);
          frond.castShadow = true;
          wg.add(frond);
        }
      }
      g.add(wg);
      addObstacle(wx, wz, 0.45, 0.45, 'willow-tree');
    };

    // Weeping willows around Zhuangyuan Bridge, Yongquan Creek & NW/NE pond edge
    addWeepingWillow(267.5, 353.8, 0.96, 401, true);
    addWeepingWillow(281.4, 349.0, 1.18, 402, true);
    addWeepingWillow(263.8, 354.8, 1.16, 408);
    addWeepingWillow(288.2, 385.5, 1.04, 409);
    addWeepingWillow(269.5, 338.0, 1.04, 403, true);
    addWeepingWillow(283.8, 333.5, 1.18, 404, true);
    addWeepingWillow(283.0, 314.0, 1.15, 405, true);
    addWeepingWillow(213.5, 371.5, 1.2, 406);
    addWeepingWillow(229.0, 360.5, 1.12, 407);

    // Tall leafless winter deciduous tree with tripod props behind Z-walkway corner (#041 upper-left center)
    {
      const [btx, btz] = locate([278.5, 404.5]);
      const bareRng = seededRandom(2026041);
      const bareBarkMat = makePaint(0x3f372e, 0.95, 0.0, { finish: 'pond-bark' });
      addCylinder(g, pal.wallStucco, btx, grade + 0.48, btz, 0.17, 0.22, 0.96, 9);
      addCylinder(g, bareBarkMat, btx, grade + 3.8, btz, 0.12, 0.17, 5.7, 9);
      for (const [ox, oz] of [
        [0.95, 0.4],
        [-0.75, 0.72],
        [0.15, -0.95],
      ] as const) {
        addRod(g, bareBarkMat, btx + ox, grade, btz + oz, btx + ox * 0.18, grade + 2.55, btz + oz * 0.18, 0.044, 6);
      }
      for (let b = 0; b < 7; b++) {
        const ang = (b / 7) * Math.PI * 2 + bareRng() * 0.25;
        const bx = btx + Math.cos(ang) * (1.25 + bareRng() * 0.5);
        const by = grade + 9.2 + bareRng() * 1.5;
        const bz = btz + Math.sin(ang) * (1.25 + bareRng() * 0.5);
        addRod(g, bareBarkMat, btx, grade + 6.3, btz, bx, by, bz, 0.052, 6);
        for (const s of [-0.42, 0.42]) {
          const sa = ang + s;
          addRod(
            g,
            bareBarkMat,
            bx * 0.65 + btx * 0.35,
            grade + 7.9,
            bz * 0.65 + btz * 0.35,
            bx + Math.cos(sa) * 0.92,
            by + 1.25 + bareRng() * 0.75,
            bz + Math.sin(sa) * 0.92,
            0.024,
            5,
          );
        }
      }
      addObstacle(btx, btz, 0.35, 0.35, 'pond-bare-tree');
    }

    // Slender galvanized bank utility pole behind bridge handrail (#041 right foreground)
    {
      const [px, pz] = locate([273.0, 359.5]);
      addRod(g, pal.mullion, px, grade + 0.1, pz, px - 0.55, grade + 4.4, pz + 0.35, 0.026, 6);
    }

    // Organic leaf-textured trimmed shrub mounds (NO boxy rectangles!)
    const addHedgeRun = (pts: readonly SitePoint[], h: number, w: number, mat: T.Material, seedBase = 5200) => {
      let idx = 0;
      for (const [a, b] of edges(pts, false)) {
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len = Math.hypot(dx, dz) || 1;
        const steps = Math.max(2, Math.ceil(len / 0.72));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const jit = ((idx * 37) % 11) / 55 - 0.1;
          const sx = w * (0.56 + ((idx % 3) - 1) * 0.07);
          const sy = h * (0.56 + ((idx % 2) - 0.5) * 0.08);
          const m = new T.Mesh(createBoulderGeometry(sx, sy, sx, seedBase + idx, 1), mat);
          m.position.set(a[0] + dx * t + jit, grade + sy * 0.72, a[1] + dz * t - jit);
          m.rotation.y = idx * 0.85;
          m.castShadow = true;
          m.receiveShadow = true;
          g.add(m);
          idx++;
        }
      }
    };

    // Bridge-side lush tall hedges (#020 left maroon/green, right green)
    addHedgeRun([locate([263.5, 359.5]), locate([270.0, 358.2]), locate([272.0, 357.5])], 1.48, 1.75, hedgeGreenMat, 5210);
    addHedgeRun([locate([255.0, 362.5]), locate([264.0, 360.8])], 1.25, 1.6, hedgeMaroonMat, 5240);
    addHedgeRun([locate([284.2, 357.2]), locate([289.8, 359.5]), locate([294.2, 365.5])], 1.12, 1.45, hedgeBrightMat, 5270);

    // Curved south-pond peninsula maroon photinia hedge (#074 right bank)
    addHedgeRun(
      [locate([239.0, 392.4]), locate([247.5, 392.6]), locate([256.2, 394.4]), locate([262.8, 399.8])],
      0.95,
      1.45,
      hedgeMaroonMat,
      5310,
    );
    // West/NW pond-side boxwood hedge (#074 foreground)
    addHedgeRun(
      [locate([211.2, 384.0]), locate([212.0, 372.5]), locate([222.0, 363.2]), locate([236.0, 363.5])],
      0.88,
      1.15,
      hedgeGreenMat,
      5350,
    );

    // Far-north Yongquan Creek hedges beyond #042/#040 foreground leaf clusters
    addHedgeRun(
      [locate([263.8, 315.0]), locate([261.8, 294.0])],
      0.84,
      1.15,
      hedgeGreenMat,
      5410,
    );
    addHedgeRun(
      [locate([282.5, 318.0]), locate([277.6, 298.0])],
      0.86,
      1.2,
      hedgeBrightMat,
      5490,
    );
  }

  // --- 7. Zhixiu Pavilion (执秀亭, front faces NW pond, back faces SE toward Binggong #041/#045) ---
  {
    const zp = WATER_FEATURES.zhixiuPavilion;
    const pg = placeAtPlan(zp.cx, zp.cy, zp.deg, grade);
    const r = zp.radius;
    // Octagonal stone plinth & stepped base + front steps toward pond (+X local)
    addCylinder(pg, dampBase, 0, 0.2, 0, r + 0.55, r + 0.7, 0.42, 8);
    addCylinder(pg, coping, 0, 0.48, 0, r + 0.22, r + 0.32, 0.16, 8);
    addBox(pg, coping, r + 0.55, 0.28, 0, 0.85, 0.22, 1.8);
    addBox(pg, coping, r + 0.95, 0.12, 0, 0.65, 0.16, 1.8);

    // 6 dark-red timber columns around perimeter (open front bay on +X toward NW pond)
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const cx = Math.cos(a) * (r - 0.35);
      const cz = Math.sin(a) * (r - 0.35);
      addCylinder(pg, rock, cx, 0.66, cz, 0.22, 0.24, 0.24, 8);
      addCylinder(pg, gateRed, cx, 2.28, cz, 0.13, 0.15, 3.08, 10);
    }
    // Perimeter benches & rear/side lattice backrests (美人靠) facing pond, open on +X bay
    for (let i = 1; i <= 4; i++) {
      const a0 = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const a1 = ((i + 1) / 6) * Math.PI * 2 + Math.PI / 6;
      const mx = (Math.cos(a0) + Math.cos(a1)) * 0.5 * (r - 0.42);
      const mz = (Math.sin(a0) + Math.sin(a1)) * 0.5 * (r - 0.42);
      const ang = -(a0 + a1) * 0.5;
      addBox(pg, woodDeck, mx, 0.96, mz, 0.44, 0.08, r * 0.88, 0, ang, 0);
      addBox(pg, gateRed, mx * 1.08, 1.32, mz * 1.08, 0.08, 0.48, r * 0.86, 0, ang, 0);
    }
    // Two-tier traditional upturned dark-slate eaves roof with swept ridge ribs & bronze finial (#041/#045)
    addCylinder(pg, gateRed, 0, 3.88, 0, r + 0.26, r + 0.26, 0.3, 6);
    addCylinder(pg, slate, 0, 4.38, 0, 1.45, r + 1.15, 0.92, 6);
    addCylinder(pg, slate, 0, 5.14, 0, 0.18, 1.72, 0.76, 6);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      const tipX = Math.cos(a) * (r + 1.28);
      const tipZ = Math.sin(a) * (r + 1.28);
      addRod(pg, slate, Math.cos(a) * 1.2, 4.78, Math.sin(a) * 1.2, tipX, 4.02, tipZ, 0.08, 6);
      addBox(pg, slate, tipX * 1.04, 4.14, tipZ * 1.04, 0.22, 0.16, 0.22, 0, -a, 0.38);
      addRod(pg, slate, 0, 5.48, 0, Math.cos(a) * 1.85, 4.86, Math.sin(a) * 1.85, 0.065, 6);
    }
    addCylinder(pg, bronze, 0, 5.68, 0, 0.06, 0.16, 0.42, 8);
    // Plaque ("执秀亭") on front lintel facing NW toward pond
    const pavilionPlaque = makePlaqueTexture('执秀亭', { bg: '#3e231c', fg: '#f4df9e', border: '#c59d4a', fontSize: 78 });
    const pMat = new T.MeshStandardMaterial({ map: pavilionPlaque, roughness: 0.72, metalness: 0.08 });
    addBox(pg, pMat, r - 0.14, 3.64, 0, 0.08, 0.54, 1.55);
    const [wx, wz] = locate([zp.cx, zp.cy]);
    addObstacle(wx, wz, r * 1.9, r * 1.9, 'zhixiu-pavilion');
  }

  // --- 8. Campus-Famous Black Swans on Pond (5) & White Geese on Lawn (3) (#009/#017/#020/#022/#041/#052) ---
  {
    const swanFeather = makePaint(0x231d19, 0.72, 0.04, { finish: 'pond-black-swan' });
    const gooseFeather = makePaint(0xebe9e2, 0.78, 0.02, { finish: 'pond-white-goose' });
    const whiteAccent = makePaint(0xf4f2ec, 0.75, 0.02, { finish: 'pond-swan-white' });
    const swanBeak = makePaint(0xd83b2d, 0.46, 0.04, { finish: 'pond-swan-beak' });
    const gooseBeak = makePaint(0xe28a24, 0.5, 0.04, { finish: 'pond-goose-beak' });
    const blackTip = makePaint(0x151515, 0.55, 0.04, { finish: 'pond-beak-tip' });
    const rippleMat = new T.MeshBasicMaterial({
      color: 0xc2d0c6,
      transparent: true,
      opacity: 0.0,
      side: T.DoubleSide,
      depthWrite: false,
    });

    const blackSwans: readonly [number, number, number, number][] = [
      [269.6, 387.1, -0.18, 1.05], // Back-right swan facing camera near Z-walkway (#017)
      [267.6, 388.3, 1.35, 1.02],  // Left swan facing East toward walkway (#017)
      [268.5, 390.1, 0.78, 1.04],  // Foreground swan near coping corner (#017)
      [269.6, 366.2, -1.7, 1.06],  // Swimming in north pond view (#020 left & #041 center)
      [246.5, 377.2, 0.85, 1.0],   // West-center pond (#074/#009)
    ];
    for (const [pe, pv, rotY, sc] of blackSwans) {
      const [wx, wz] = locate([pe, pv]);
      addWaterfowl(
        g,
        wx,
        grade - 0.22,
        wz,
        rotY,
        true,
        { feather: swanFeather, wingTip: whiteAccent, beak: swanBeak, beakTip: blackTip, foot: blackTip, ripple: rippleMat },
        sc,
      );
    }

    // 3 white geese standing on grassy pond-side bank near Zhixiu Pavilion (#022)
    const whiteGeese: readonly [number, number, number, number][] = [
      [285.8, 404.8, 2.1, 0.94],
      [287.6, 406.5, 2.75, 0.9],
      [284.4, 407.2, 1.5, 0.92],
    ];
    for (const [pe, pv, rotY, sc] of whiteGeese) {
      const [wx, wz] = locate([pe, pv]);
      addWaterfowl(
        g,
        wx,
        grade + 0.04,
        wz,
        rotY,
        false,
        { feather: gooseFeather, wingTip: whiteAccent, beak: gooseBeak, beakTip: blackTip, foot: gooseBeak },
        sc,
      );
    }
  }

  // --- 9. South Ceremonial Plaza, Granite Benches & Stone Screen Wall (石刻影壁) ---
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

  // --- 10. Student Dorms E1–E4 + Open Skywalk Corridors + Teacher Dorm E5 (#020/#040/#042) ---
  const acMat = makePaint(0xd2cfc7, 0.74, 0.16, { finish: 'pond-ac-unit' });
  const buildDormBlock = (b: PlanRectBuilding, isTeacher = false, dormIdx = -1) => {
    const dg = placeAtPlan(b.cx, b.cy, b.deg, grade);
    const floorH = 3.35;
    const bh = b.floors * floorH;
    // Hollow perimeter plinth & water-table strips split cleanly around 1F doorways & skywalk connectors
    const dcZ0 = b.w * 0.5 - 5.45;
    const dcZ1 = b.w * 0.5 - 1.75;
    const addSplitNSBand = (mat: T.Material, x: number, y: number, thickness: number, h: number, skipDC: boolean) => {
      const cuts: [number, number][] = [[-1.3, 1.3]];
      if (skipDC) cuts.push([dcZ0, dcZ1]);
      cuts.sort((a, c) => a[0] - c[0]);
      let cur = -(b.w * 0.5 + 0.17);
      const maxZ = b.w * 0.5 + 0.17;
      for (const [c0, c1] of cuts) {
        if (c0 > cur + 0.04) addBox(dg, mat, x, y, (cur + c0) * 0.5, thickness, h, c0 - cur);
        cur = Math.max(cur, c1);
      }
      if (maxZ > cur + 0.04) addBox(dg, mat, x, y, (cur + maxZ) * 0.5, thickness, h, maxZ - cur);
    };
    const skipNorthDC = !isTeacher && dormIdx > 0;
    const skipSouthDC = !isTeacher && dormIdx >= 0 && dormIdx < STUDENT_DORMS.length - 1;
    addSplitNSBand(dampBase, -(b.h * 0.5 + 0.02), 0.54, 0.3, 1.08, skipNorthDC);
    addSplitNSBand(dampBase, b.h * 0.5 + 0.02, 0.54, 0.3, 1.08, skipSouthDC);
    addSplitNSBand(rock, -(b.h * 0.5 + 0.04), 1.12, 0.34, 0.09, skipNorthDC);
    addSplitNSBand(rock, b.h * 0.5 + 0.04, 1.12, 0.34, 0.09, skipSouthDC);
    for (const sz of [-(b.w * 0.5 + 0.02), b.w * 0.5 + 0.02]) {
      addBox(dg, dampBase, 0, 0.54, sz, b.h + 0.34, 1.08, 0.3);
      addBox(dg, rock, 0, 1.12, sz, b.h + 0.42, 0.09, 0.34);
    }
    // Perimeter rooftop coping & dormRoof parapet wall rings (leaving rooftop deck open & walkable)
    for (const sx of [-(b.h * 0.5 + 0.16), b.h * 0.5 + 0.16]) {
      addBox(dg, coping, sx, bh + 0.08, 0, 0.58, 0.24, b.w + 0.58);
      addBox(dg, dormRoof, sx, bh + 0.62, 0, 0.52, 0.95, b.w + 0.9);
    }
    for (const sz of [-(b.w * 0.5 + 0.16), b.w * 0.5 + 0.16]) {
      addBox(dg, coping, 0, bh + 0.08, sz, b.h + 0.58, 0.24, 0.58);
      addBox(dg, dormRoof, 0, bh + 0.62, sz, b.h + 0.9, 0.95, 0.52);
    }

    const bays = isTeacher ? 9 : 11;
    const baySpan = (b.w - 4) / bays;
    for (let i = 0; i <= bays; i += 2) {
      const fz = -(b.w - 4) * 0.5 + i * baySpan;
      if (Math.abs(fz) > 1.5 && (!skipSouthDC || fz < dcZ0 || fz > dcZ1)) {
        addBox(dg, coping, b.h * 0.5 + 0.36, bh * 0.5, fz, 0.72, bh, 0.22);
      } else {
        addBox(dg, coping, b.h * 0.5 + 0.36, floorH + (bh - floorH) * 0.5, fz, 0.72, bh - floorH, 0.22);
      }
      if (Math.abs(fz) > 1.5 && (!skipNorthDC || fz < dcZ0 || fz > dcZ1)) {
        addBox(dg, coping, -(b.h * 0.5 + 0.14), bh * 0.5, fz, 0.28, bh, 0.28);
      } else {
        addBox(dg, coping, -(b.h * 0.5 + 0.14), floorH + (bh - floorH) * 0.5, fz, 0.28, bh - floorH, 0.28);
      }
    }
    for (let f = 0; f < b.floors; f++) {
      const y = f * floorH;
      // Open-rail South (+X) balconies (split cleanly around 1F doorways/skywalks on f=0)
      if (f === 0) {
        addSplitNSBand(coping, b.h * 0.5 + 0.35, y + 0.38, 0.72, 0.72, skipSouthDC);
        addSplitNSBand(coping, b.h * 0.5 + 0.35, y + 0.06, 0.78, 0.12, skipSouthDC);
        addSplitNSBand(fenceIron, b.h * 0.5 + 0.7, y + 0.95, 0.045, 0.045, skipSouthDC);
        addSplitNSBand(mullion, b.h * 0.5 + 0.7, y + 1.15, 0.055, 0.055, skipSouthDC);
      } else {
        addBox(dg, coping, b.h * 0.5 + 0.35, y + 0.38, 0, 0.72, 0.72, b.w - 1.0);
        addBox(dg, coping, b.h * 0.5 + 0.35, y + 0.06, 0, 0.78, 0.12, b.w - 0.8);
        addBox(dg, fenceIron, b.h * 0.5 + 0.7, y + 0.95, 0, 0.045, 0.045, b.w - 1.0);
        addBox(dg, mullion, b.h * 0.5 + 0.7, y + 1.15, 0, 0.055, 0.055, b.w - 1.0);
      }
      // North (-X) continuous floor slab drip sill (skip ground skywalk if any)
      addBox(dg, coping, -(b.h * 0.5 + 0.14), y + floorH - 0.14, 0, 0.28, 0.16, b.w + 0.22);

      for (let i = 0; i < bays; i++) {
        const bz = -(b.w - 4) * 0.5 + (i + 0.5) * baySpan;
        const lit = rng() < 0.38;
        const wMat = lit ? nightWindowMat : glass;
        const isSouthDoor =
          (f === 0 && (Math.abs(bz) < 1.35 || (skipSouthDC && bz > dcZ0 - 0.5 && bz < dcZ1 + 0.5))) ||
          (f >= 1 && (isTeacher ? Math.abs(bz) < 1.0 : Math.abs(Math.abs(bz) - 12) < 1.1 || (skipSouthDC && bz > dcZ0 - 0.5 && bz < dcZ1 + 0.5)));
        const isNorthDoor = f === 0 && (Math.abs(bz) < 1.35 || (skipNorthDC && bz > dcZ0 - 0.5 && bz < dcZ1 + 0.5)) || (f >= 1 && skipNorthDC && bz > dcZ0 - 0.5 && bz < dcZ1 + 0.5);
        // South balcony doors & windows + vertical mullion (skip interactive door bays)
        if (!isSouthDoor) {
          addBox(dg, wMat, b.h * 0.5 + 0.06, y + 1.92, bz, 0.1, 1.72, baySpan * 0.64);
          addBox(dg, mullion, b.h * 0.5 + 0.12, y + 1.92, bz, 0.05, 1.72, 0.06);
        }
        // North ribbon windows + projecting sill + AC condenser units
        if (!isNorthDoor) {
          addBox(dg, rng() < 0.28 ? nightWindowMat : glass, -(b.h * 0.5 + 0.06), y + 1.95, bz, 0.1, 1.56, baySpan * 0.62);
          addBox(dg, mullion, -(b.h * 0.5 + 0.12), y + 1.95, bz, 0.05, 1.56, 0.06);
          addBox(dg, pale, -(b.h * 0.5 + 0.15), y + 1.13, bz, 0.22, 0.1, baySpan * 0.68);
        }
        if (i % 2 === 0 && !isNorthDoor) {
          addBox(dg, acMat, -(b.h * 0.5 + 0.24), y + 1.38, bz + baySpan * 0.38, 0.34, 0.54, 0.78);
          addBox(dg, slate, -(b.h * 0.5 + 0.42), y + 1.38, bz + baySpan * 0.38, 0.03, 0.42, 0.42);
        }
      }

      // West (+Z, pond/creek-facing!) AND East (-Z) gable end dual-column stairwell windows + security grilles (#020/#040/#042)
      for (const endSign of [-1, 1]) {
        const ez = endSign * (b.w * 0.5 + 0.06);
        for (const wx of [-3.6, 3.6]) {
          addBox(dg, f % 2 === 0 ? nightWindowMat : glass, wx, y + 1.88, ez, 2.9, 1.62, 0.12);
          addBox(dg, mullion, wx, y + 1.88, ez + endSign * 0.05, 0.06, 1.62, 0.04);
          addBox(dg, mullion, wx, y + 1.88, ez + endSign * 0.05, 2.9, 0.05, 0.04);
          addBox(dg, pale, wx, y + 1.03, ez + endSign * 0.08, 3.1, 0.1, 0.2);
        }
        // AC condenser unit on gable face (#040)
        if (f > 0 && f < b.floors - 1) {
          addBox(dg, acMat, -1.0, y + 1.4, ez + endSign * 0.18, 0.78, 0.54, 0.34);
        }
      }
    }
    mountBuildingInteriorVisuals(b.id, g, tex, pal);
  };
  for (let i = 0; i < STUDENT_DORMS.length; i++) buildDormBlock(STUDENT_DORMS[i], false, i);
  buildDormBlock(TEACHER_DORM, true, -1);

  // Open covered skywalk bridges between E1–E4 (NO solid 24.5m blank walls!)
  for (const corr of DORM_CORRIDORS) {
    const cg = placeAtPlan(corr.cx, corr.cy, corr.deg, grade);
    const ch = corr.floors * 3.35;
    addBox(cg, dampBase, 0, 0.48, 0, corr.h + 0.18, 0.96, corr.w + 0.18);
    // Slim structural columns along both corridor sides
    for (let cx = -corr.h * 0.42; cx <= corr.h * 0.42 + 0.1; cx += corr.h * 0.21) {
      for (const s of [-1, 1]) {
        addBox(cg, coping, cx, ch * 0.5, s * (corr.w * 0.5 - 0.18), 0.32, ch, 0.32);
      }
    }
    for (let f = 1; f <= corr.floors; f++) {
      const fy = f * 3.35;
      addBox(cg, coping, 0, fy - 0.15, 0, corr.h, 0.3, corr.w);
      for (const s of [-1, 1]) {
        const gz = s * (corr.w * 0.5 - 0.16);
        addBox(cg, coping, 0, (f - 1) * 3.35 + 0.48, gz, corr.h - 0.4, 0.56, 0.14);
        addBox(cg, fenceIron, 0, (f - 1) * 3.35 + 0.98, gz, corr.h - 0.4, 0.05, 0.05);
        addBox(cg, mullion, 0, (f - 1) * 3.35 + 1.15, gz, corr.h - 0.4, 0.05, 0.05);
      }
    }
    addBox(cg, dormRoof, 0, ch + 0.18, 0, corr.h + 0.4, 0.32, corr.w + 0.4);
  }

  // --- 11. Admin Office (4-story Moon-Gate Arch Facade #074) & Binggong Building (#045) ---
  const buildPolyHall = (poly: PlanPoly, floors: number, bodyMat: T.Material, skipEdgeIdx = -1) => {
    const pts = poly.map(locate);
    const h = floors * 3.7;
    patch(coping, pts, h, 3);
    for (const [edgeIdx, [a, b]] of edges(pts).entries()) {
      if (edgeIdx === skipEdgeIdx) continue;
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
          const mid: SitePoint = [(p0[0] + p1[0]) * 0.5, (p0[1] + p1[1]) * 0.5];
          strip(rng() < 0.38 ? nightWindowMat : glass, p0, p1, 0.46, y, 1.8);
          strip(pale, p0, p1, 0.58, y - 0.94, 0.11, 0.1);
          strip(bronze, p0, p1, 0.49, y + 0.32, 0.05);
          addBox(g, mullion, mid[0], y, mid[1], 0.52, 1.8, 0.06);
        }
      }
    }
  };

  // Build 1:1 4-story central circular moon-gate arch building (#074) on ADMIN_OFFICE North facade
  {
    const nw = ADMIN_OFFICE.poly[0];
    const ne = ADMIN_OFFICE.poly[1];
    const cx = (nw[0] + ne[0]) * 0.5;
    const cy = nw[1] + 6.5;
    const width = ne[0] - nw[0]; // ~51.06m
    const ag = placeAtPlan(cx, cy, 0, grade);
    const floors = 4;
    const flH = 3.7;
    const bh = floors * flH; // 14.8m
    const depth = 13.0;

    // North facade wing walls + stepped rooftop trim (hollow inside so all floors & atrium are enterable)
    const archWingMat = makePaint(0xf1e3c2, 0.88, 0.02, { finish: 'pond-arch-wing' });
    const skyGlassMat = makePaint(0x6e828f, 0.24, 0.22, { finish: 'pond-sky-glass' });
    const louverRecessMat = makePaint(0xbdb197, 0.9, 0.02, { finish: 'pond-arch-louver' });
    const wingW = 17.0;
    for (const s of [-1, 1]) {
      const wz = s * (width * 0.5 - wingW * 0.5);
      // North (-X) exterior facade shell only (interior & remaining edges come from buildPolyHall + buildingInteriors)
      addBox(ag, archWingMat, -(depth * 0.5 - 0.16), bh * 0.5, wz, 0.32, bh, wingW);
      addBox(ag, dampBase, -(depth * 0.5 - 0.04), 0.54, wz, 0.32, 1.08, wingW + 0.32);
      addBox(ag, coping, -(depth * 0.5 - 0.04), bh + 0.14, wz, 0.48, 0.32, wingW + 0.48);
      // Perimeter rooftop tower cornice trim on North edge (leaves rooftop walkable & East stairhead unblocked)
      addBox(ag, archWingMat, -(depth * 0.34 - 0.2), bh + 1.25, wz * 0.86, 0.36, 2.2, 10.4);
      addBox(ag, coping, -(depth * 0.34 - 0.2), bh + 2.42, wz * 0.86, 0.5, 0.2, 10.7);
      if (s > 0) {
        // Right rooftop stairhead rectangular window (#074 top-right)
        addBox(ag, skyGlassMat, -(depth * 0.34 - 0.01), bh + 1.45, wz * 0.86 - 1.8, 0.1, 1.05, 1.6);
      }
      // Continuous strip windows + mullions across all 4 floors on North (-X) face (solid end bay on +Z / West = RIGHT!)
      for (let f = 0; f < floors; f++) {
        const wy = f * flH + 2.0;
        const winSpan = s > 0 ? wingW - 7.4 : wingW - 3.0;
        const wOffZ = s > 0 ? wz - 2.1 : wz;
        addBox(ag, f === 1 ? skyGlassMat : glass, -(depth * 0.5 + 0.06), wy, wOffZ, 0.12, 1.85, winSpan);
        addBox(ag, pale, -(depth * 0.5 + 0.16), wy - 0.98, wOffZ, 0.24, 0.12, winSpan + 0.4);
        addBox(ag, coping, -(depth * 0.5 + 0.14), f * flH + 3.45, wz, 0.22, 0.16, wingW + 0.2);
        for (let m = -3; m <= 3; m++) {
          addBox(ag, pale, -(depth * 0.5 + 0.12), wy, wOffZ + (m / 3) * (winSpan * 0.48), 0.08, 1.85, 0.08);
        }
      }
    }

    // Right (+Z, West end) solid end bay on North face: 3x3 square vent grid + 2 vertical louvers + golden 「松苑」 (#074 top-right)
    const solidZ = width * 0.5 - 3.3;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        addBox(ag, slate, -(depth * 0.5 + 0.06), bh - 1.8 - r * 0.85, solidZ + (c - 1) * 0.88, 0.08, 0.4, 0.4);
      }
    }
    for (const lvOff of [-0.55, 0.55]) {
      addBox(ag, louverRecessMat, -(depth * 0.5 + 0.04), 6.2, solidZ + lvOff, 0.08, 7.2, 0.68);
    }
    const songyuanMat = new T.MeshStandardMaterial({
      map: makeDormSignTexture(['松', '苑']),
      alphaTest: 0.25,
      transparent: false,
      roughness: 0.72,
      metalness: 0.16,
      side: T.DoubleSide,
    });
    const syMesh = new T.Mesh(new T.PlaneGeometry(1.15, 2.75), songyuanMat);
    syMesh.position.set(-(depth * 0.5 + 0.08), bh - 2.65, solidZ + 1.55);
    syMesh.rotation.y = -Math.PI * 0.5;
    ag.add(syMesh);

    // Central Moon-Gate Circular Arch Portal (spanning floors 1–3, with 4F strip above, #074)
    const archPortalMat = makePaint(0xd0c1a6, 0.88, 0.02, { finish: 'pond-arch-portal' });
    const archW = width - wingW * 2 + 0.4; // ~17.4m
    const archR = 6.2;
    const archCenterY = 5.65;
    const aBottom = Math.asin(-archCenterY / archR); // ~ -1.14 rad (-65 deg)
    const aStart = Math.PI - aBottom; // ~ 245 deg (x < 0, y = 0)
    const aEnd = aBottom; // ~ -65 deg (x > 0, y = 0)
    const wallShape = new T.Shape();
    wallShape.moveTo(-archW * 0.5, 0);
    wallShape.lineTo(Math.cos(aStart) * archR, 0);
    for (let i = 0; i <= 36; i++) {
      const a = aStart + (i / 36) * (aEnd - aStart);
      const sx = Math.cos(a) * archR;
      const sy = Math.max(0, archCenterY + Math.sin(a) * archR);
      wallShape.lineTo(sx, sy);
    }
    wallShape.lineTo(Math.cos(aEnd) * archR, 0);
    wallShape.lineTo(archW * 0.5, 0);
    wallShape.lineTo(archW * 0.5, bh);
    wallShape.lineTo(-archW * 0.5, bh);
    wallShape.closePath();

    const archWallGeo = new T.ExtrudeGeometry(wallShape, { depth: 1.6, bevelEnabled: false });
    archWallGeo.rotateY(Math.PI * 0.5); // shape X -> -Z, depth -> +X
    const archPortal = new T.Mesh(archWallGeo, archPortalMat);
    archPortal.position.set(-depth * 0.5 - 0.18, 0, 0);
    archPortal.castShadow = true;
    archPortal.receiveShadow = true;
    ag.add(archPortal);

    // Recessed sunlit glass curtain wall split cleanly around [E] double entrance door (|z|<1.32, y<2.62), 2F balcony bridge & canopy (#074)
    const cwSpanHalf = archR * 0.95; // ~5.9m half-width
    const wingGlassW = cwSpanHalf - 1.34;
    const lobbyDarkMat = makePaint(0x1f2428, 0.85, 0.05, { finish: 'pond-arch-lobby' });
    // Dark recessed 1F lobby panels flanking open [E] doorway
    addBox(ag, lobbyDarkMat, -1.8, 1.85, -(1.34 + wingGlassW * 0.5), 0.16, 3.4, wingGlassW);
    addBox(ag, lobbyDarkMat, -1.8, 1.85, 1.34 + wingGlassW * 0.5, 0.16, 3.4, wingGlassW);
    // Bright sky-reflecting 2F/3F upper curtain wall inside arch circle
    addBox(ag, skyGlassMat, -1.8, 7.0, 0, 0.14, 6.4, cwSpanHalf * 2);
    for (const wz of [-3.6, -1.34, 1.34, 3.6]) {
      addBox(ag, pale, -1.88, 5.2, wz, 0.08, 9.6, 0.1);
    }
    addBox(ag, archWingMat, -3.5, 3.7, 0, 4.4, 0.52, archR * 1.95);
    addBox(ag, fenceIron, -5.55, 4.28, 0, 0.06, 0.65, archR * 1.9);
    // Projecting slatted sunshade pergola canopy above arch at 4F sill (#074)
    addBox(ag, coping, -depth * 0.5 - 1.15, 11.4, 0, 2.4, 0.18, archW - 0.8);
    for (let kz = -7.5; kz <= 7.5; kz += 1.5) {
      addBox(ag, pale, -depth * 0.5 - 1.15, 11.45, kz, 2.45, 0.2, 0.12);
    }
    // 4F horizontal ribbon window above the arch canopy
    addBox(ag, skyGlassMat, -(depth * 0.5 + 0.24), 13.0, 0, 0.12, 1.75, archW - 1.2);
    for (let m = -4; m <= 4; m++) {
      addBox(ag, pale, -(depth * 0.5 + 0.3), 13.0, (m / 4) * (archW * 0.44), 0.06, 1.75, 0.08);
    }
    // 2x3 recessed square decorative louvers flanking upper arch spandrels
    for (const s of [-1, 1]) {
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          addBox(ag, slate, -(depth * 0.5 + 0.22), 9.6 - r * 0.8, s * (5.9 + c * 0.72), 0.08, 0.38, 0.38);
        }
      }
    }

    // Build remaining rear/side facades of ADMIN_OFFICE (skipping North edge 0 which has the moon-gate arch) & full BINGGONG_BLDG (#045)
    buildPolyHall(ADMIN_OFFICE.poly, ADMIN_OFFICE.floors, warmStone, 0);
  }
  buildPolyHall(BINGGONG_BLDG.poly, BINGGONG_BLDG.floors, wall);
  patch(officeFloorTile, ADMIN_OFFICE.poly.map(locate), grade + 0.04, 4.0);
  patch(officeFloorTile, BINGGONG_BLDG.poly.map(locate), grade + 0.04, 4.0);
  mountBuildingInteriorVisuals(ADMIN_OFFICE.id, g, tex, pal);
  mountBuildingInteriorVisuals(BINGGONG_BLDG.id, g, tex, pal);
}

// ============================================================================
// Live Pond Swim Ripples & Splash Particle System
// ============================================================================

interface SwimRippleSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  z: number;
  startR: number;
  endR: number;
}

interface SwimSplashSlot {
  active: boolean;
  age: number;
  maxAge: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
}

const RIPPLE_COUNT = 22;
const SPLASH_COUNT = 48;

interface SwimFxSystem {
  host: T.Object3D;
  rippleInst: T.InstancedMesh;
  splashInst: T.InstancedMesh;
  ripples: SwimRippleSlot[];
  splashes: SwimSplashSlot[];
  rippleCursor: number;
  splashCursor: number;
  rippleCooldown: number;
  splashCooldown: number;
  dummy: T.Object3D;
}

let swimFx: SwimFxSystem | null = null;

function ensureSwimFx(host: T.Object3D): SwimFxSystem {
  if (swimFx && swimFx.host === host) return swimFx;

  const rippleGeo = new T.RingGeometry(0.72, 1.0, 28);
  rippleGeo.rotateX(-Math.PI * 0.5);
  const rippleMat = new T.MeshBasicMaterial({
    color: 0xdff6ff,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const rippleInst = new T.InstancedMesh(rippleGeo, rippleMat, RIPPLE_COUNT);
  rippleInst.frustumCulled = false;
  rippleInst.renderOrder = 3;

  const splashGeo = new T.SphereGeometry(0.055, 7, 6);
  const splashMat = new T.MeshStandardMaterial({
    color: 0xe6f9ff,
    emissive: 0x3b8fa8,
    emissiveIntensity: 0.25,
    roughness: 0.16,
    metalness: 0.08,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const splashInst = new T.InstancedMesh(splashGeo, splashMat, SPLASH_COUNT);
  splashInst.frustumCulled = false;
  splashInst.renderOrder = 4;

  const dummy = new T.Object3D();
  dummy.position.set(0, -100, 0);
  dummy.scale.set(0.0001, 0.0001, 0.0001);
  dummy.updateMatrix();
  for (let i = 0; i < RIPPLE_COUNT; i++) rippleInst.setMatrixAt(i, dummy.matrix);
  for (let i = 0; i < SPLASH_COUNT; i++) splashInst.setMatrixAt(i, dummy.matrix);
  rippleInst.instanceMatrix.needsUpdate = true;
  splashInst.instanceMatrix.needsUpdate = true;
  host.add(rippleInst, splashInst);

  swimFx = {
    host,
    rippleInst,
    splashInst,
    ripples: Array.from({ length: RIPPLE_COUNT }, () => ({
      active: false,
      age: 0,
      maxAge: 1.35,
      x: 0,
      z: 0,
      startR: 0.3,
      endR: 1.8,
    })),
    splashes: Array.from({ length: SPLASH_COUNT }, () => ({
      active: false,
      age: 0,
      maxAge: 0.65,
      x: 0,
      y: -100,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 1,
    })),
    rippleCursor: 0,
    splashCursor: 0,
    rippleCooldown: 0,
    splashCooldown: 0,
    dummy,
  };
  return swimFx;
}

function spawnSwimRipple(fx: SwimFxSystem, x: number, z: number, startR: number, endR: number, maxAge: number): void {
  const slot = fx.ripples[fx.rippleCursor];
  fx.rippleCursor = (fx.rippleCursor + 1) % RIPPLE_COUNT;
  slot.active = true;
  slot.age = 0;
  slot.maxAge = maxAge;
  slot.x = x;
  slot.z = z;
  slot.startR = startR;
  slot.endR = endR;
}

function spawnSwimSplashBurst(fx: SwimFxSystem, x: number, z: number, count: number, impulse: number): void {
  for (let i = 0; i < count; i++) {
    const slot = fx.splashes[fx.splashCursor];
    fx.splashCursor = (fx.splashCursor + 1) % SPLASH_COUNT;
    const ang = Math.random() * Math.PI * 2;
    const hSpd = (0.45 + Math.random() * 1.45) * impulse;
    slot.active = true;
    slot.age = 0;
    slot.maxAge = 0.42 + Math.random() * 0.34;
    slot.x = x + Math.cos(ang) * (0.18 + Math.random() * 0.28);
    slot.y = POND_WATER_Y + 0.04;
    slot.z = z + Math.sin(ang) * (0.18 + Math.random() * 0.28);
    slot.vx = Math.cos(ang) * hSpd;
    slot.vy = (1.35 + Math.random() * 1.9) * impulse;
    slot.vz = Math.sin(ang) * hSpd;
    slot.scale = 0.65 + Math.random() * 0.95;
  }
}

export function updatePondSwimEffects(
  dt: number,
  host: T.Object3D | null,
  opts: {
    swimming: boolean;
    submerged: boolean;
    x: number;
    z: number;
    speed: number;
    splashImpulse?: number;
  },
): void {
  if (!host) return;
  const fx = ensureSwimFx(host);
  const safeDt = Math.min(Math.max(dt, 0), 0.06);

  if (opts.splashImpulse && opts.splashImpulse > 0) {
    spawnSwimRipple(fx, opts.x, opts.z, 0.35, 2.35, 1.55);
    spawnSwimSplashBurst(fx, opts.x, opts.z, 16, Math.min(1.8, opts.splashImpulse));
  }

  if (opts.swimming) {
    fx.rippleCooldown -= safeDt;
    if (fx.rippleCooldown <= 0) {
      const fast = opts.speed > 1.2;
      spawnSwimRipple(
        fx,
        opts.x + (Math.random() - 0.5) * 0.22,
        opts.z + (Math.random() - 0.5) * 0.22,
        fast ? 0.28 : 0.24,
        fast ? 1.95 : 1.35,
        fast ? 1.25 : 1.65,
      );
      fx.rippleCooldown = fast ? 0.16 : 0.42;
    }

    if (!opts.submerged && opts.speed > 0.8) {
      fx.splashCooldown -= safeDt;
      if (fx.splashCooldown <= 0) {
        spawnSwimSplashBurst(fx, opts.x, opts.z, 4, 0.72 + Math.min(0.65, opts.speed * 0.12));
        fx.splashCooldown = 0.14;
      }
    }
  }

  let anyRippleChanged = false;
  for (let i = 0; i < RIPPLE_COUNT; i++) {
    const r = fx.ripples[i];
    if (!r.active) continue;
    anyRippleChanged = true;
    r.age += safeDt;
    const t = r.age / r.maxAge;
    if (t >= 1) {
      r.active = false;
      fx.dummy.position.set(0, -100, 0);
      fx.dummy.scale.set(0.0001, 0.0001, 0.0001);
    } else {
      const ease = 1 - Math.pow(1 - t, 2.2);
      const rad = T.MathUtils.lerp(r.startR, r.endR, ease);
      const thick = (1 - t) * 0.9 + 0.06;
      fx.dummy.position.set(r.x, POND_WATER_Y + 0.022, r.z);
      fx.dummy.rotation.set(0, 0, 0);
      fx.dummy.scale.set(rad, 1, rad * (0.85 + 0.15 * thick));
    }
    fx.dummy.updateMatrix();
    fx.rippleInst.setMatrixAt(i, fx.dummy.matrix);
  }
  if (anyRippleChanged) fx.rippleInst.instanceMatrix.needsUpdate = true;

  let anySplashChanged = false;
  for (let i = 0; i < SPLASH_COUNT; i++) {
    const s = fx.splashes[i];
    if (!s.active) continue;
    anySplashChanged = true;
    s.age += safeDt;
    if (s.age >= s.maxAge || s.y < POND_WATER_Y - 0.12) {
      s.active = false;
      fx.dummy.position.set(0, -100, 0);
      fx.dummy.scale.set(0.0001, 0.0001, 0.0001);
    } else {
      s.vy -= 9.8 * safeDt;
      s.x += s.vx * safeDt;
      s.y += s.vy * safeDt;
      s.z += s.vz * safeDt;
      const shrink = 1 - s.age / s.maxAge;
      fx.dummy.position.set(s.x, s.y, s.z);
      fx.dummy.rotation.set(0, 0, 0);
      fx.dummy.scale.setScalar(Math.max(0.05, s.scale * shrink));
    }
    fx.dummy.updateMatrix();
    fx.splashInst.setMatrixAt(i, fx.dummy.matrix);
  }
  if (anySplashChanged) fx.splashInst.instanceMatrix.needsUpdate = true;
}
