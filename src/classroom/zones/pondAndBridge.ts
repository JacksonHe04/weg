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
import { annex, bank, creek, edges, grade, jetty, locate, m1EastWing, POND_WATER_Y, type SitePoint } from '../site';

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
 * High-frequency weathered concrete texture for the Z-walkway & bridge coping (#017/#040/#041).
 * Uses crisp sharp-edged mottling and dense fine aggregate speckle (no blurry radial airbrush blobs).
 */
function makeDirtyConcreteTexture(seed = 17041): T.CanvasTexture {
  return makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => {
      const rng = seededRandom(seed);
      ctx.fillStyle = '#c4c2ba';
      ctx.fillRect(0, 0, w, h);
      // Multi-scale crisp organic weathering blotches (sharp irregular dabs, not soft blur)
      for (let i = 0; i < 2400; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const rx = 2 + rng() * 14;
        const ry = 2 + rng() * 10;
        const dark = rng() < 0.62;
        const alpha = dark ? 0.05 + rng() * 0.14 : 0.04 + rng() * 0.10;
        ctx.fillStyle = dark ? `rgba(38,40,35,${alpha})` : `rgba(236,234,228,${alpha})`;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Dense high-frequency sand & aggregate mineral speckle
      for (let i = 0; i < 46000; i++) {
        const pick = rng();
        const v =
          pick < 0.42
            ? 38 + Math.floor(rng() * 48)
            : pick < 0.78
              ? 132 + Math.floor(rng() * 42)
              : 196 + Math.floor(rng() * 48);
        ctx.fillStyle = `rgba(${v},${v},${v - 2},${0.18 + rng() * 0.24})`;
        const sz = 0.8 + rng() * 1.5;
        ctx.fillRect(rng() * w, rng() * h, sz, sz);
      }
      // Fine hairline surface craze cracks & expansion slab joints
      ctx.strokeStyle = 'rgba(34,33,29,0.28)';
      ctx.lineWidth = 1.5;
      for (const y of [256, 512, 768]) {
        ctx.beginPath();
        ctx.moveTo(0, y + (rng() - 0.5) * 4);
        ctx.lineTo(w, y + (rng() - 0.5) * 4);
        ctx.stroke();
      }
    },
    { repeat: [1, 1] },
  );
}

/**
 * Crisp fine-grained soot- and lichen-stained concrete handrail top coping texture (#017).
 */
function makeSootCopingTexture(): T.CanvasTexture {
  return makeCanvasTex(
    1024,
    1024,
    (ctx, w, h) => {
      const rng = seededRandom(17999);
      ctx.fillStyle = '#9a9b95';
      ctx.fillRect(0, 0, w, h);
      // Irregular sharp-edged dark soot crusts & pale eroded concrete patches
      for (let i = 0; i < 3200; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const rx = 2 + rng() * 13;
        const ry = 1.5 + rng() * 9;
        const dark = rng() < 0.54;
        ctx.fillStyle = dark
          ? `rgba(34,36,32,${0.12 + rng() * 0.24})`
          : `rgba(228,227,221,${0.10 + rng() * 0.20})`;
        ctx.beginPath();
        ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      // Fine-grain pitted concrete salt-and-pepper noise
      for (let i = 0; i < 58000; i++) {
        const pick = rng();
        const v =
          pick < 0.48
            ? 28 + Math.floor(rng() * 46)
            : pick < 0.78
              ? 135 + Math.floor(rng() * 38)
              : 198 + Math.floor(rng() * 48);
        ctx.fillStyle = `rgba(${v},${v},${v - 2},${0.24 + rng() * 0.26})`;
        const sz = 0.8 + rng() * 1.4;
        ctx.fillRect(rng() * w, rng() * h, sz, sz);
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
 * Full-wrap natural mossy olive-grey river boulder texture with directly chiselled 「涌泉池」
 * crimson calligraphy (#042) — mapped directly onto the boulder mesh with zero floating plaque.
 */
function makeYongquanBoulderTexture(): T.CanvasTexture {
  return makeCanvasTex(1024, 1024, (ctx, w, h) => {
    const rng = seededRandom(4201);
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#363324');
    grad.addColorStop(0.24, '#5e563e');
    grad.addColorStop(0.52, '#83785a');
    grad.addColorStop(1, '#685e46');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Natural damp moss cap, ochre mineral veins & dark soil splatter
    for (let i = 0; i < 2400; i++) {
      const x = rng() * w;
      const y = rng() * h;
      const r = 4 + rng() * 34;
      const moss = y < h * 0.29 && rng() < 0.68;
      const lightLichen = y > h * 0.25 && rng() < 0.28;
      const warmClay = y > h * 0.5 && rng() < 0.24;
      ctx.fillStyle = moss
        ? `rgba(44,56,22,${0.12 + rng() * 0.18})`
        : lightLichen
          ? `rgba(164,154,126,${0.09 + rng() * 0.14})`
          : warmClay
            ? `rgba(128,105,68,${0.10 + rng() * 0.14})`
            : `rgba(38,33,24,${0.08 + rng() * 0.13})`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * (0.6 + rng() * 0.5), rng() * Math.PI, 0, Math.PI * 2);
      ctx.fill();
    }
    // Fine natural granite & sedimentary rock grit
    for (let i = 0; i < 26000; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(170,160,132,0.20)' : 'rgba(30,26,20,0.20)';
      ctx.fillRect(rng() * w, rng() * h, 1 + rng() * 2.0, 1 + rng() * 2.0);
    }
    // Deeply engraved crimson-vermilion 「涌 泉 池」 calligraphy integrated straight into rock surface
    ctx.font = 'bold 144px "Kaiti SC", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Dark recessed chisel shadow + subtle weathered stone bleed around strokes
    ctx.strokeStyle = 'rgba(24,10,8,0.78)';
    ctx.lineWidth = 7;
    ctx.strokeText('涌  泉  池', w * 0.5 + 3, h * 0.46 + 4);
    ctx.fillStyle = 'rgba(30,10,8,0.88)';
    ctx.fillText('涌  泉  池', w * 0.5 + 3, h * 0.46 + 4);
    ctx.fillStyle = '#c93328';
    ctx.fillText('涌  泉  池', w * 0.5, h * 0.46);
    ctx.strokeStyle = '#731612';
    ctx.lineWidth = 2.5;
    ctx.strokeText('涌  泉  池', w * 0.5, h * 0.46);
  });
}

/**
 * Rain-streaked, rising-damp weathered plaster texture for M1 East Wing / Admin walls (#040/#042).
 */
function makeDirtyPlasterTexture(seed = 4042): T.CanvasTexture {
  return makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rng = seededRandom(seed);
      ctx.fillStyle = '#cfcdc6';
      ctx.fillRect(0, 0, w, h);
      // Vertical rainwater soot drip streaks
      for (let i = 0; i < 260; i++) {
        const x = rng() * w;
        const y0 = rng() * h * 0.45;
        const len = 60 + rng() * 240;
        const wid = 2 + rng() * 10;
        const g = ctx.createLinearGradient(x, y0, x, y0 + len);
        g.addColorStop(0, `rgba(48,49,44,${0.12 + rng() * 0.16})`);
        g.addColorStop(1, 'rgba(48,49,44,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x, y0, wid, len);
      }
      // Subtle plaster mottling & grit
      for (let i = 0; i < 14000; i++) {
        const v = rng() < 0.5 ? 64 + Math.floor(rng() * 44) : 196 + Math.floor(rng() * 38);
        ctx.fillStyle = `rgba(${v},${v},${v - 2},0.14)`;
        ctx.fillRect(rng() * w, rng() * h, 1.3, 1.3);
      }
    },
    { repeat: [1, 1] },
  );
}

/**
 * Realistic segmented multi-pane aluminum-framed window texture with optional 1F security grille (#040/#042).
 */
function makeMultiPaneWindowTexture(withSecurityGrille: boolean): T.CanvasTexture {
  return makeCanvasTex(512, 256, (ctx, w, h) => {
    const rng = seededRandom(withSecurityGrille ? 4211 : 4222);
    // Soft dusty grey-blue sky reflection gradient across glass panes
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#5a6b77');
    g.addColorStop(0.55, '#465561');
    g.addColorStop(1, '#313b44');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // Subtle curtain/room depth shadows behind individual panes
    const cols = 4;
    const cw = w / cols;
    for (let c = 0; c < cols; c++) {
      if (rng() < 0.55) {
        ctx.fillStyle = `rgba(22,26,30,${0.18 + rng() * 0.22})`;
        ctx.fillRect(c * cw + 6, 8, cw - 12, h - 16);
      }
      if (rng() < 0.35) {
        ctx.fillStyle = 'rgba(182,188,186,0.16)';
        ctx.fillRect(c * cw + 12, 16, cw * 0.42, h - 28);
      }
    }
    // Weathered grey aluminum window frame & horizontal upper transom bar
    ctx.strokeStyle = '#9ca19d';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
    ctx.fillStyle = '#939894';
    ctx.fillRect(0, h * 0.24, w, 7);
    for (let c = 1; c < cols; c++) {
      ctx.fillRect(c * cw - 4, 0, 8, h);
    }
    if (withSecurityGrille) {
      // Dense 1F stainless-steel anti-theft grille mesh clearly visible in #040/#042
      ctx.fillStyle = 'rgba(204,207,204,0.72)';
      for (let gx = 16; gx < w - 12; gx += 20) {
        ctx.fillRect(gx, 6, 3, h - 12);
      }
      for (const gy of [h * 0.24, h * 0.52, h * 0.78]) {
        ctx.fillRect(6, gy, w - 12, 3);
      }
    }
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
function createBoulderGeometry(rx: number, ry: number, rz: number, seed: number, detail = 2, amp = 1.0): T.BufferGeometry {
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
      amp *
        (0.16 * Math.sin(x * 3.1 + phases[0]) * Math.cos(z * 2.7 + phases[1]) +
          0.11 * Math.sin(y * 4.3 + phases[2]) +
          0.08 * Math.cos((x + z) * 5.2 + phases[3]));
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
      bumpScale: 0.024,
      roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
      roughness: 0.92,
      metalness: 0.02,
    }),
    2.35,
    'pond-dirty-concrete',
  );
  const sootCopingTex = makeSootCopingTexture();
  const sootCopingMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({
      color: 0xbcbdb7,
      map: sootCopingTex,
      bumpMap: sootCopingTex,
      bumpScale: 0.038,
      roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
      roughness: 0.95,
      metalness: 0.02,
    }),
    2.65,
    'pond-soot-coping',
  );
  const dirtyPlasterTex = makeDirtyPlasterTexture(4042);
  const dirtyPlasterMat = makeTriplanarMaterial(
    new T.MeshStandardMaterial({
      map: dirtyPlasterTex,
      bumpMap: dirtyPlasterTex,
      bumpScale: 0.018,
      roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
      roughness: 0.93,
      metalness: 0.01,
    }),
    0.22,
    'pond-dirty-plaster',
  );
  const multiWinTex = makeMultiPaneWindowTexture(false);
  const multiWinMat = new T.MeshStandardMaterial({
    map: multiWinTex,
    roughness: 0.24,
    metalness: 0.28,
  });
  const grilleWinTex = makeMultiPaneWindowTexture(true);
  const grilleWinMat = new T.MeshStandardMaterial({
    map: grilleWinTex,
    roughness: 0.34,
    metalness: 0.32,
  });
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
    color: 0xb6b8b0,
    map: reliefPanelTex,
    bumpMap: reliefPanelTex,
    bumpScale: 0.032,
    roughness: 0.90,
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
  const yongquanBoulderMat = new T.MeshStandardMaterial({
    map: yongquanTex,
    bumpMap: yongquanTex,
    bumpScale: 0.042,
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
  const canalBankGrassMat = pal.lawn;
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
  // Concrete canal retaining walls & subtle weathered stone coping along narrowed inner canal edges
  for (const chain of [innerWest, innerEast]) {
    for (const [a, b] of edges(chain, false)) {
      strip(slate, a, b, 0.22, grade - 0.22, 0.48, 0.08);
      strip(dirtyConcreteMat, a, b, 0.24, grade - 0.04, 0.11, 0.08);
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

  // Single herringbone dark-charcoal brick footpath hugging the Dormitory East side (#040/#042)
  // so the canal bank between water and this dorm-side path stays pure natural green grass & shrubs.
  const yongquanPathPts: SitePoint[] = [
    locate([286.8, 355.5]),
    locate([287.6, 346.8]),
    locate([287.9, 342.4]),
    locate([289.2, 329.0]),
    locate([286.6, 305.0]),
    locate([278.5, 275.0]),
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
    // Both visual rails and 3D colliders use the exact corner miter (trimA/trimB) so inner rails stop cleanly
    // at inner corner posts and never cross the walkway deck (#041 / 03-pond-z-walkway.png).
    const segDistToAdj = (pt: SitePoint, seg: readonly [SitePoint, SitePoint]) => {
      const vx = seg[1][0] - seg[0][0];
      const vz = seg[1][1] - seg[0][1];
      const l2 = vx * vx + vz * vz || 1;
      const t = Math.max(0, Math.min(1, ((pt[0] - seg[0][0]) * vx + (pt[1] - seg[0][1]) * vz) / l2));
      return Math.hypot(pt[0] - (seg[0][0] + vx * t), pt[1] - (seg[0][1] + vz * t));
    };
    const ux = dx / len;
    const uz = dz / len;
    for (const s of [-1, 1]) {
      const sideOff = s * 1.06;
      const sa: SitePoint = [ax + nx * sideOff, az + nz * sideOff];
      const sb: SitePoint = [bx + nx * sideOff, bz + nz * sideOff];
      const trimA = segIdx > 0 ? (segDistToAdj(sa, jetty[segIdx - 1]) < 0.55 ? 1.06 : -1.06) : 0.0;
      const trimB = segIdx < jetty.length - 1 ? (segDistToAdj(sb, jetty[segIdx + 1]) < 0.55 ? 1.06 : -1.06) : 0.0;
      const rAx = sa[0] + ux * trimA;
      const rAz = sa[1] + uz * trimA;
      const rBx = sb[0] - ux * trimB;
      const rBz = sb[1] - uz * trimB;
      const rA: SitePoint = [rAx, rAz];
      const rB: SitePoint = [rBx, rBz];
      const railLen = Math.hypot(rBx - rAx, rBz - rAz);

      if (railLen > 0.15) {
        // Lower curb sill (brighter weathered concrete curb visible at water edge #017)
        strip(dirtyConcreteMat, rA, rB, 0.22, grade + 0.08, 0.14, 0.22);
        // Continuous waist-high soot-stained concrete handrail coping (#017/#041)
        strip(sootCopingMat, rA, rB, 0.22, grade + 0.69, 0.09, 0.22);
        strip(dirtyConcreteMat, rA, rB, 0.24, grade + 0.64, 0.045, 0.24);

        // Closely-spaced vertical stone balusters allowing water reflection visibility underneath (#017)
        const balustradeCount = Math.max(3, Math.round(railLen / 0.54));
        for (let k = 1; k < balustradeCount; k++) {
          const t = k / balustradeCount;
          const bxPos = rAx + (rBx - rAx) * t;
          const bzPos = rAz + (rBz - rAz) * t;
          addBox(g, dirtyConcreteMat, bxPos, grade + 0.38, bzPos, 0.125, 0.48, 0.135, 0, yaw, 0);
        }

        // Corner / junction heavier concrete posts cleanly seated at miter endpoints
        for (const [cx, cz] of [rA, rB]) {
          addBox(g, dirtyConcreteMat, cx, grade + 0.38, cz, 0.22, 0.68, 0.22, 0, yaw, 0);
          addBox(g, sootCopingMat, cx, grade + 0.74, cz, 0.26, 0.08, 0.26, 0, yaw, 0);
        }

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

  // Shore approach aprons linking Z-walkway ends smoothly to East and South bank coping (#041)
  for (const pt of [
    [293.6, 382.45],
    [263.83, 400.53],
  ] as const) {
    const [wx, wz] = locate(pt);
    addBox(g, dirtyConcreteMat, wx, grade + 0.004, wz, 2.7, 0.12, 2.7);
  }

  // --- 3. Pond Circular Fountain Pipe Rings (圆形喷头, #017/#020/#040/#041/#074) ---
  {
    const ringGeo = new T.TorusGeometry(0.68, 0.014, 8, 28);
    ringGeo.rotateX(Math.PI * 0.5);
    const ringMat = makePaint(0x474a42, 0.85, 0.14, { finish: 'pond-fountain-ring' });
    const nozzleGeo = new T.CylinderGeometry(0.026, 0.034, 0.11, 7);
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
      dummy.position.set(wx, POND_WATER_Y + 0.002, wz);
      dummy.scale.set(sc, 1, sc);
      dummy.rotation.set(0, idx * 0.7, 0);
      dummy.updateMatrix();
      ringInst.setMatrixAt(idx, dummy.matrix);
      dummy.position.set(wx, POND_WATER_Y - 0.015, wz);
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
    // Single seamless boulder mesh with front-projected UVs (no floating plaque slab!).
    const st = WATER_FEATURES.yongquanPond.stoneTablet;
    const sg = placeAtPlan(st[0], st[1], -10, grade);
    const bRx = 0.78;
    const bRy = 0.88;
    const bRz = 1.48;
    const boulderGeo = createBoulderGeometry(bRx, bRy, bRz, 4299, 4, 0.42);
    const bPos = boulderGeo.attributes.position;
    const bUv = boulderGeo.attributes.uv;
    for (let i = 0; i < bPos.count; i++) {
      const bx = bPos.getX(i);
      const by = bPos.getY(i);
      const bz = bPos.getZ(i);
      // Gently round-flatten +X south-facing inscription shoulder organically without hard facets
      if (bx > 0.24) {
        bPos.setX(i, 0.24 + (bx - 0.24) * 0.60);
      }
      // Map south-facing front hemisphere (+X) to full stone+calligraphy texture;
      // clamp rear/side faces into the mossy stone border (u < 0.14) so text never mirrors on back.
      const uRaw = 0.5 - bz / (bRz * 1.92);
      const vRaw = 0.5 + by / (bRy * 1.88);
      if (bx >= 0.04) {
        bUv.setXY(i, T.MathUtils.clamp(uRaw, 0.02, 0.98), T.MathUtils.clamp(vRaw, 0.02, 0.98));
      } else {
        bUv.setXY(i, T.MathUtils.clamp(0.06 + (uRaw - 0.5) * 0.08, 0.01, 0.14), T.MathUtils.clamp(vRaw, 0.02, 0.98));
      }
    }
    bUv.needsUpdate = true;
    boulderGeo.computeVertexNormals();
    const boulderMain = new T.Mesh(boulderGeo, yongquanBoulderMat);
    boulderMain.position.set(0.02, 0.54, 0);
    boulderMain.rotation.z = 0.07;
    boulderMain.castShadow = true;
    boulderMain.receiveShadow = true;
    sg.add(boulderMain);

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

  // --- 4B. M1 East Wing Weathered Plaster & Multi-Pane Gridded Windows Overlay (#040/#042) ---
  // Wraps the canal-facing edges (0, 1, 2) and South end wall (7) of m1EastWing with rain-streaked
  // dirty plaster, segmented multi-pane windows, 1F anti-theft grilles, PVC downspouts & AC units
  // without altering read-only libraryAndPergola.ts or blocking M1东翼东门 (edge 1, t=0.5).
  {
    const pvcPipeMat = makePaint(0xd5d4cd, 0.78, 0.04, { finish: 'pond-pvc' });
    const acBoxMat = makePaint(0xd4d0c6, 0.76, 0.14, { finish: 'pond-ac-unit' });
    for (const edgeIdx of [0, 1, 2, 7] as const) {
      const a = m1EastWing[edgeIdx];
      const b = m1EastWing[(edgeIdx + 1) % m1EastWing.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      // Outward normal for m1EastWing (check: [259.57,345.74]->[265.96,320.74] goes North-East; East outward is (+e, +v))
      // In world coords, m1EastWing is clockwise/CCW: compute outward away from polygon centroid [258, 312]
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;
      const [cWx, cWz] = locate([258.5, 312.0]);
      let nx = -dz / len;
      let nz = dx / len;
      if ((midX - cWx) * nx + (midZ - cWz) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      const off = (d: number, pt: SitePoint): SitePoint => [pt[0] + nx * d, pt[1] + nz * d];
      const wingH = 11.4;
      // Weathered rain-streaked plaster overlay just proud of libraryAndPergola.ts's 0.42m wall strip (half=0.21)
      strip(dirtyPlasterMat, off(0.18, a), off(0.18, b), 0.14, (wingH + grade) * 0.5, wingH - grade, 0.12);
      strip(dampBase, off(0.24, a), off(0.24, b), 0.16, grade + 0.54, 1.08, 0.12);
      strip(coping, off(0.41, a), off(0.41, b), 0.22, wingH - 0.16, 0.36, 0.12);
      // Vertical corner PVC downspout + pilaster strip
      addCylinder(g, pvcPipeMat, a[0] + nx * 0.34, (wingH + grade) * 0.5, a[1] + nz * 0.34, 0.055, 0.055, wingH - grade - 0.2, 8);
      if (edgeIdx === 7) continue; // South blank end wall has no windows (#042 center-left)

      const bays = Math.max(2, Math.floor(len / 5.2));
      for (let f = 0; f < 3; f++) {
        const wy = f * 3.55 + 1.85;
        strip(coping, off(0.25, a), off(0.25, b), 0.18, f * 3.55 + 3.35, 0.16, 0.1);
        for (let j = 0; j < bays; j++) {
          const t0 = (j + 0.07) / bays;
          const t1 = (j + 0.93) / bays;
          const tMid = (t0 + t1) * 0.5;
          // Preserve M1东翼东门 doorway on edgeIdx=1 (t=0.5, width 2.4m)
          if (edgeIdx === 1 && f === 0 && Math.abs(tMid - 0.5) < 0.11) continue;
          const p0: SitePoint = [a[0] + dx * t0, a[1] + dz * t0];
          const p1: SitePoint = [a[0] + dx * t1, a[1] + dz * t1];
          strip(f === 0 ? grilleWinMat : multiWinMat, off(0.24, p0), off(0.24, p1), 0.1, wy, 1.78);
          strip(pale, off(0.29, p0), off(0.29, p1), 0.14, wy - 0.93, 0.12, 0.06);
          // Intermediate vertical concrete pier between bays
          if (j > 0) {
            const pPier = off(0.26, [a[0] + dx * (j / bays), a[1] + dz * (j / bays)]);
            addBox(g, dirtyPlasterMat, pPier[0], wy, pPier[1], 0.22, 2.2, 0.22);
          }
        }
      }
      // Wall-mounted AC outdoor unit near south/corner bay on 1F (#040/#042)
      if (edgeIdx === 0 || edgeIdx === 1) {
        const acPt = off(0.42, [a[0] + dx * 0.16, a[1] + dz * 0.16]);
        addBox(g, acBoxMat, acPt[0], grade + 2.15, acPt[1], 0.36, 0.54, 0.78, 0, Math.atan2(dx, dz), 0);
      }
    }

    // Also upgrade M1 SE Annex canal-facing edges (0 = North, 1 = East) so #040 left foreground matches
    for (const edgeIdx of [0, 1] as const) {
      const a = annex[edgeIdx];
      const b = annex[(edgeIdx + 1) % annex.length];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;
      const [cWx, cWz] = locate([257.4, 349.5]);
      let nx = -dz / len;
      let nz = dx / len;
      if ((midX - cWx) * nx + (midZ - cWz) * nz < 0) {
        nx = -nx;
        nz = -nz;
      }
      const off = (d: number, pt: SitePoint): SitePoint => [pt[0] + nx * d, pt[1] + nz * d];
      const annexH = 12.16;
      strip(dirtyPlasterMat, off(0.16, a), off(0.16, b), 0.14, (annexH + grade) * 0.5, annexH - grade, 0.12);
      strip(dampBase, off(0.22, a), off(0.22, b), 0.16, grade + 0.54, 1.08, 0.12);
      strip(coping, off(0.42, a), off(0.42, b), 0.22, annexH - 0.18, 0.36, 0.12);
      addCylinder(g, pvcPipeMat, a[0] + nx * 0.34, (annexH + grade) * 0.5, a[1] + nz * 0.34, 0.055, 0.055, annexH - grade - 0.2, 8);
      const bays = Math.max(2, Math.floor(len / 4.2));
      for (let f = 0; f < 3; f++) {
        const wy = f * 3.58 + 1.81;
        strip(coping, off(0.24, a), off(0.24, b), 0.18, f * 3.58 + 3.26, 0.16, 0.1);
        for (let j = 0; j < bays; j++) {
          const t0 = (j + 0.075) / bays;
          const t1 = (j + 0.925) / bays;
          const p0: SitePoint = [a[0] + dx * t0, a[1] + dz * t0];
          const p1: SitePoint = [a[0] + dx * t1, a[1] + dz * t1];
          strip(f === 0 ? grilleWinMat : multiWinMat, off(0.24, p0), off(0.24, p1), 0.1, wy, 1.9);
          strip(pale, off(0.29, p0), off(0.29, p1), 0.14, wy - 0.98, 0.12, 0.06);
        }
      }
      if (edgeIdx === 1) {
        const acPt = off(0.40, [a[0] + dx * 0.22, a[1] + dz * 0.22]);
        addBox(g, acBoxMat, acPt[0], grade + 2.2, acPt[1], 0.36, 0.54, 0.78, 0, Math.atan2(dx, dz), 0);
      }
    }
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

    // Two solid thick granite spandrel walls with high semicircular arch cutout (ExtrudeGeometry)
    // Depth increased to 0.54m so the bridge flanks read as heavy 3D masonry, never flat cards (#020).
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

    const spandrelGeo = new T.ExtrudeGeometry(spandrelShape, { depth: 0.54, bevelEnabled: false });
    spandrelGeo.rotateY(Math.PI * 0.5); // shape X -> -Z, shape Y -> +Y, depth -> +X
    for (const side of [-1, 1]) {
      const sx = side === -1 ? -halfW - 0.06 : halfW - 0.48;
      const m = new T.Mesh(spandrelGeo, rock);
      m.position.set(sx, 0, 0);
      m.castShadow = true;
      m.receiveShadow = true;
      bg.add(m);
      // Curved granite spandrel cornice belt molding separating arch wall from balustrade (#020)
      for (let i = 0; i < 16; i++) {
        const u = (i + 0.5) / 16;
        const cz = (u - 0.5) * br.length;
        const cy = archHeightAt(u) + 0.08;
        const slope = ((archRise * Math.PI) / br.length) * Math.cos(u * Math.PI);
        addBox(bg, coping, side * (halfW - 0.06), cy, cz, 0.48, 0.16, br.length / 16 + 0.08, -Math.atan(slope), 0, 0);
      }
    }

    // Deep dark shadowed stone barrel-vault soffit spanning full arch depth underneath bridge (#020)
    const vaultShadowMat = makePaint(0x282924, 0.95, 0.02, { finish: 'pond-bridge-vault' });
    const vaultRibMat = makePaint(0x3a3b34, 0.92, 0.02, { finish: 'pond-bridge-vault-rib' });
    const vaultSegs = 24;
    for (let i = 0; i < vaultSegs; i++) {
      const a0 = (i / vaultSegs) * Math.PI;
      const a1 = ((i + 1) / vaultSegs) * Math.PI;
      const am = (a0 + a1) * 0.5;
      const vz = -Math.cos(am) * (archSpanHalf - 0.02);
      const vy = -0.2 + Math.sin(am) * (soffitCrownY + 0.18);
      const chord = (Math.PI * archSpanHalf) / vaultSegs;
      const dAngle = -Math.atan2(Math.cos(am) * (soffitCrownY + 0.18), Math.sin(am) * (archSpanHalf - 0.02));
      addBox(bg, i % 3 === 0 ? vaultRibMat : vaultShadowMat, 0, vy, vz, br.width - 0.18, 0.18, chord + 0.12, dAngle, 0, 0);
    }

    // 5b. Thick sculpted 3D cream stone voussoir arch blocks with recessed joints & 「状元桥」 crown (#020)
    const charZhuangMat = new T.MeshStandardMaterial({ map: makeBridgeVoussoirCharTexture('状'), roughness: 0.82, metalness: 0.04 });
    const charYuanMat = new T.MeshStandardMaterial({ map: makeBridgeVoussoirCharTexture('元'), roughness: 0.82, metalness: 0.04 });
    const charQiaoMat = new T.MeshStandardMaterial({ map: makeBridgeVoussoirCharTexture('桥'), roughness: 0.82, metalness: 0.04 });
    const voussoirs = 15;
    for (let i = 0; i < voussoirs; i++) {
      const u = (i + 0.5) / voussoirs;
      const ang = Math.PI * (1 - u);
      const vz = -Math.cos(ang) * (archSpanHalf + 0.16);
      const vy = -0.2 + Math.sin(ang) * (soffitCrownY + 0.36);
      const tilt = ang - Math.PI * 0.5;
      for (const side of [-1, 1]) {
        const vx = side * (halfW + 0.02);
        let stoneMat: T.Material = pale;
        if (i === 5 || i === 9) {
          stoneMat = side > 0 ? (i === 5 ? charZhuangMat : charQiaoMat) : (i === 5 ? charQiaoMat : charZhuangMat);
        } else if (i === 7) {
          stoneMat = charYuanMat;
        }
        addBox(bg, stoneMat, vx, vy, vz, 0.34, 0.48, 0.72, tilt, 0, 0);
      }
    }
    void bridgeNameMat;

    // 5c. 6 Thick Granite Cloud-Carved Posts (望柱), Recessed Relief Panels (栏板) & Broad Handrails (#020/#040/#041)
    const postUs = [0.04, 0.22, 0.4, 0.6, 0.78, 0.96];
    for (const side of [-1, 1]) {
      const sx = side * (halfW - 0.16);
      for (let pi = 0; pi < postUs.length; pi++) {
        const u = postUs[pi];
        const pz = (u - 0.5) * br.length;
        const baseY = archHeightAt(u);
        // Thick square granite post shaft + stepped collar + cloud-carved cylindrical wangzhu (#020/#040/#041)
        addBox(bg, rock, sx, baseY + 0.62, pz, 0.36, 1.24, 0.36);
        addBox(bg, coping, sx, baseY + 1.22, pz, 0.42, 0.11, 0.42);
        addCylinder(bg, coping, sx, baseY + 1.29, pz, 0.182, 0.188, 0.05, 20);
        addCylinder(bg, cloudPostMat, sx, baseY + 1.49, pz, 0.21, 0.21, 0.38, 24);
        addCylinder(bg, coping, sx, baseY + 1.70, pz, 0.172, 0.212, 0.058, 24);

        if (pi < postUs.length - 1) {
          const uNext = postUs[pi + 1];
          const uMid = (u + uNext) * 0.5;
          const mz = (uMid - 0.5) * br.length;
          const spanLen = (uNext - u) * br.length - 0.30;
          const my = archHeightAt(uMid);
          const slope = ((archRise * Math.PI) / br.length) * Math.cos(uMid * Math.PI);
          const tiltX = Math.atan(slope);

          // Lower curb stringcourse
          addBox(bg, coping, sx, my + 0.18, mz, 0.30, 0.20, spanLen + 0.08, -tiltX, 0, 0);
          // Deeply framed recessed granite relief balustrade panel (#020)
          addBox(bg, reliefPanelMat, sx, my + 0.64, mz, 0.18, 0.74, spanLen + 0.04, -tiltX, 0, 0);
          // Weathered granite broad top stone handrail (#020/#040/#041)
          addBox(bg, dirtyConcreteMat, sx, my + 1.03, mz, 0.40, 0.13, spanLen + 0.1, -tiltX, 0, 0);
          addBox(bg, sootCopingMat, sx, my + 1.12, mz, 0.37, 0.11, spanLen + 0.1, -tiltX, 0, 0);
        }
      }

      // Prominent sculpted 3D drum buttress piers & medallions (抱鼓石) at both ends (#020)
      for (const end of [-1, 1]) {
        const ez = end * (halfL + 0.54);
        addBox(bg, dampBase, sx, -0.08, ez, 0.56, 0.52, 1.24);
        addBox(bg, coping, sx, 0.38, ez, 0.42, 0.72, 1.08);
        addCylinder(bg, cloudPostMat, sx, 0.60, ez + end * 0.12, 0.46, 0.46, 0.38, 24, 0, 0, Math.PI * 0.5);
        addCylinder(bg, rock, sx, 0.60, ez + end * 0.12, 0.26, 0.26, 0.42, 16, 0, 0, Math.PI * 0.5);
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
    addCylinder(bg, mullion, 2.38, 0.68, -halfL - 1.15, 0.035, 0.04, 1.36, 8);
    addBox(bg, signMat, 2.38, 1.34, -halfL - 1.15, 0.05, 0.64, 0.86, 0, Math.PI * 0.5, 0);
    const buoyMat = makePaint(0xd94b2b, 0.68, 0.05, { finish: 'pond-lifebuoy' });
    const buoyGeo = new T.TorusGeometry(0.32, 0.09, 10, 20);
    const buoy = new T.Mesh(buoyGeo, buoyMat);
    buoy.position.set(2.35, 0.32, halfL + 1.15);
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
    addWeepingWillow(219.5, 366.5, 1.15, 410);
    addWeepingWillow(229.0, 360.5, 1.12, 407);

    // Tall leafless winter deciduous tree with tripod props & natural forked crown (#041 upper-left center)
    {
      const [btx, btz] = locate([278.5, 404.5]);
      const bareRng = seededRandom(2026041);
      const bareBarkMat = makePaint(0x4a4238, 0.95, 0.0, { finish: 'pond-bark' });
      addCylinder(g, pal.wallStucco, btx, grade + 0.48, btz, 0.16, 0.21, 0.96, 9);
      addCylinder(g, bareBarkMat, btx, grade + 3.6, btz, 0.11, 0.16, 5.3, 9);
      for (const [ox, oz] of [
        [0.95, 0.4],
        [-0.75, 0.72],
        [0.15, -0.95],
      ] as const) {
        addRod(g, bareBarkMat, btx + ox, grade, btz + oz, btx + ox * 0.18, grade + 2.55, btz + oz * 0.18, 0.042, 6);
      }
      for (let b = 0; b < 6; b++) {
        const ang = (b / 6) * Math.PI * 2 + bareRng() * 0.35;
        const spread = 0.95 + bareRng() * 0.55;
        const bx = btx + Math.cos(ang) * spread;
        const by = grade + 7.6 + bareRng() * 0.95;
        const bz = btz + Math.sin(ang) * spread;
        addRod(g, bareBarkMat, btx, grade + 5.8, btz, bx, by, bz, 0.046, 6);
        for (const s of [-0.52, 0.05, 0.55]) {
          const sa = ang + s + (bareRng() - 0.5) * 0.2;
          const sx = bx + Math.cos(sa) * (0.65 + bareRng() * 0.5);
          const sy = by + 0.9 + bareRng() * 0.7;
          const sz = bz + Math.sin(sa) * (0.65 + bareRng() * 0.5);
          addRod(g, bareBarkMat, bx, by, bz, sx, sy, sz, 0.022, 5);
          for (const t of [-0.45, 0.45]) {
            const ta = sa + t;
            addRod(g, bareBarkMat, sx, sy, sz, sx + Math.cos(ta) * 0.42, sy + 0.45 + bareRng() * 0.35, sz + Math.sin(ta) * 0.42, 0.011, 4);
          }
        }
      }
      addObstacle(btx, btz, 0.35, 0.35, 'pond-bare-tree');
    }

    // Slender galvanized bank utility pole behind bridge handrail (#041 right foreground)
    {
      const [px, pz] = locate([273.0, 359.5]);
      addRod(g, pal.mullion, px, grade + 0.1, pz, px - 0.55, grade + 4.4, pz + 0.35, 0.026, 6);
    }

    // Organic leaf-textured trimmed shrub mounds (smoother geometry + crisp foliage sprays #020/#074)
    const hedgeSprayGeo = new T.PlaneGeometry(0.42, 0.42);
    const hedgeSprayMats: T.Matrix4[] = [];
    const hedgeSprayCols: T.Color[] = [];
    const hedgeSprayRng = seededRandom(52991);
    const hedgeSprayDummy = new T.Object3D();
    const addHedgeRun = (
      pts: readonly SitePoint[],
      h: number,
      w: number,
      mat: T.Material,
      seedBase = 5200,
      tintHex?: [number, number, number],
    ) => {
      let idx = 0;
      for (const [a, b] of edges(pts, false)) {
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len = Math.hypot(dx, dz) || 1;
        const steps = Math.max(2, Math.ceil(len / 0.72));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const jit = ((idx * 37) % 11) / 55 - 0.1;
          const sx = w * (0.56 + ((idx % 3) - 1) * 0.06);
          const sy = h * (0.56 + ((idx % 2) - 0.5) * 0.06);
          const cx = a[0] + dx * t + jit;
          const cy = grade + sy * 0.68;
          const cz = a[1] + dz * t - jit;
          const m = new T.Mesh(createBoulderGeometry(sx, sy, sx, seedBase + idx, 2, 0.35), mat);
          m.position.set(cx, cy, cz);
          m.rotation.y = idx * 0.85;
          m.castShadow = true;
          m.receiveShadow = true;
          g.add(m);
          if (tintHex) {
            for (let k = 0; k < 14; k++) {
              const phi = k * 2.39996 + idx * 0.7;
              const u = (k + 0.5) / 14;
              const elev = (u - 0.4) * 1.65;
              const rS = Math.sqrt(Math.max(0.1, 1 - elev * elev * 0.45)) * (0.82 + hedgeSprayRng() * 0.32);
              hedgeSprayDummy.position.set(
                cx + Math.cos(phi) * sx * rS,
                cy + elev * sy * 0.75,
                cz + Math.sin(phi) * sx * rS,
              );
              hedgeSprayDummy.rotation.set((hedgeSprayRng() - 0.5) * 1.4, hedgeSprayRng() * Math.PI, hedgeSprayRng() * Math.PI * 2);
              const sc = 0.76 + hedgeSprayRng() * 0.55;
              hedgeSprayDummy.scale.set(sc, sc, sc);
              hedgeSprayDummy.updateMatrix();
              hedgeSprayMats.push(hedgeSprayDummy.matrix.clone());
              const br = 0.75 + u * 0.35 + hedgeSprayRng() * 0.2;
              hedgeSprayCols.push(new T.Color(tintHex[0] * br, tintHex[1] * br, tintHex[2] * br));
            }
          }
          idx++;
        }
      }
    };

    // Bridge-side red & green mixed trimmed hedges (#020: maroon photinia + deep green boxwood, keeping bridge drum & yellow cloud sign unobstructed!)
    addHedgeRun([locate([267.8, 358.8]), locate([271.2, 357.9])], 1.05, 1.35, hedgeGreenMat, 5210, [0.46, 0.72, 0.28]);
    addHedgeRun([locate([255.0, 362.5]), locate([263.0, 360.8]), locate([267.0, 359.5])], 1.15, 1.55, hedgeMaroonMat, 5240, [0.68, 0.24, 0.26]);
    addHedgeRun([locate([285.8, 356.8]), locate([288.6, 358.0])], 0.85, 1.15, hedgeBrightMat, 5270, [0.58, 0.82, 0.32]);
    addHedgeRun([locate([288.6, 358.2]), locate([291.4, 360.8])], 0.92, 1.25, hedgeMaroonMat, 5280, [0.66, 0.24, 0.26]);
    addHedgeRun([locate([291.6, 361.2]), locate([294.6, 365.5])], 1.0, 1.35, hedgeGreenMat, 5290, [0.46, 0.72, 0.28]);

    // Curved south-pond peninsula maroon photinia hedge (#074 right bank)
    addHedgeRun(
      [locate([239.0, 392.4]), locate([247.5, 392.6]), locate([256.2, 394.4]), locate([262.8, 399.8])],
      0.92,
      1.42,
      hedgeMaroonMat,
      5310,
      [0.64, 0.23, 0.25],
    );
    // West/NW pond-side boxwood hedge (#074 foreground)
    addHedgeRun(
      [locate([211.2, 384.0]), locate([212.0, 372.5]), locate([222.0, 363.2]), locate([236.0, 363.5])],
      0.72,
      1.05,
      hedgeGreenMat,
      5350,
      [0.44, 0.68, 0.26],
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
    if (hedgeSprayMats.length > 0) {
      const hInst = new T.InstancedMesh(hedgeSprayGeo, shrubSprayMat, hedgeSprayMats.length);
      for (let i = 0; i < hedgeSprayMats.length; i++) {
        hInst.setMatrixAt(i, hedgeSprayMats[i]);
        hInst.setColorAt(i, hedgeSprayCols[i]);
      }
      hInst.instanceMatrix.needsUpdate = true;
      if (hInst.instanceColor) hInst.instanceColor.needsUpdate = true;
      hInst.castShadow = true;
      hInst.receiveShadow = true;
      hInst.computeBoundingSphere();
      g.add(hInst);
    }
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
    const trimWestRoof = !isTeacher && (dormIdx === 2 || dormIdx === 3);
    for (const sx of [-(b.h * 0.5 + 0.16), b.h * 0.5 + 0.16]) {
      const lenW = trimWestRoof ? b.w + 0.58 - 3.6 : b.w + 0.58;
      const offZ = trimWestRoof ? -1.8 : 0;
      addBox(dg, coping, sx, bh + 0.08, offZ, 0.58, 0.24, lenW);
      addBox(dg, dormRoof, sx, bh + 0.62, offZ, 0.52, 0.95, lenW + 0.32);
    }
    for (const sz of [-(b.w * 0.5 + 0.16), b.w * 0.5 + 0.16]) {
      if (trimWestRoof && sz > 0) continue;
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
        // E1 & E2 West (+Z) face is covered by the 1:1 4-story Songyuan Moon-Gate Arch frontage (#074)
        if (endSign === 1 && (dormIdx === 2 || dormIdx === 3)) continue;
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
        if (corr.id === 'corr-e2-e1' && s === 1) continue;
        addBox(cg, coping, cx, ch * 0.5, s * (corr.w * 0.5 - 0.18), 0.32, ch, 0.32);
      }
    }
    for (let f = 1; f <= corr.floors; f++) {
      const fy = f * 3.35;
      addBox(cg, coping, 0, fy - 0.15, 0, corr.h, 0.3, corr.w);
      for (const s of [-1, 1]) {
        if (corr.id === 'corr-e2-e1' && s === 1) continue;
        const gz = s * (corr.w * 0.5 - 0.16);
        addBox(cg, coping, 0, (f - 1) * 3.35 + 0.48, gz, corr.h - 0.4, 0.56, 0.14);
        addBox(cg, fenceIron, 0, (f - 1) * 3.35 + 0.98, gz, corr.h - 0.4, 0.05, 0.05);
        addBox(cg, mullion, 0, (f - 1) * 3.35 + 1.15, gz, corr.h - 0.4, 0.05, 0.05);
      }
    }
    addBox(cg, dormRoof, 0, ch + 0.18, 0, corr.h + 0.4, 0.32, corr.w + 0.4);
  }

  // --- 10B. Songyuan Dormitory 1:1 4-Story Circular Moon-Gate Arch Frontispiece (松苑, E2–DC1–E1 West Face, #074) ---
  // Placed flush in front of DC1 West face (e ≈ 296.0) so DC1 skywalk slabs never protrude across the circular arch.
  {
    const width = 52.6;
    const sg = placeAtPlan(300.5, 369.8, -99.03, grade);
    const floors = 4;
    const flH = 4.92;
    const bh = floors * flH + 0.6; // ~20.28m, cleanly masking E1/E2/DC1 behind
    const depth = 9.4;

    const warmCreamTex = makeDirtyConcreteTexture(7401);
    const archWingMat = makeTriplanarMaterial(
      new T.MeshStandardMaterial({
        color: 0xeadcc0,
        map: warmCreamTex,
        bumpMap: warmCreamTex,
        bumpScale: 0.012,
        roughness: 0.88,
        metalness: 0.02,
      }),
      0.55,
      'pond-arch-wing',
    );
    const archPortalMat = makeTriplanarMaterial(
      new T.MeshStandardMaterial({
        color: 0xd8c9ae,
        map: warmCreamTex,
        bumpMap: warmCreamTex,
        bumpScale: 0.015,
        roughness: 0.89,
        metalness: 0.02,
      }),
      0.55,
      'pond-arch-portal',
    );
    const skyGlassMat = makePaint(0x6e828f, 0.24, 0.22, { finish: 'pond-sky-glass' });
    const louverRecessMat = makePaint(0xbdb197, 0.9, 0.02, { finish: 'pond-arch-louver' });
    const wingW = 17.4;

    for (const s of [-1, 1]) {
      const wz = s * (width * 0.5 - wingW * 0.5);
      // Main 4-story West facade wing + shallow side return wrapping back into E1/E2
      addBox(sg, archWingMat, -(depth * 0.5 - 0.3), bh * 0.5, wz, 0.6, bh, wingW);
      addBox(sg, archWingMat, -1.6, bh * 0.5, wz + s * (wingW * 0.5 - 0.3), 6.2, bh, 0.6);
      addBox(sg, dampBase, -(depth * 0.5 - 0.04), 0.54, wz, 0.64, 1.08, wingW + 0.32);
      addBox(sg, coping, -(depth * 0.5 - 0.04), bh + 0.14, wz, 0.78, 0.32, wingW + 0.48);
      // Stepped rooftop stairhead tower crowns matching #074 left & right silhouette
      addBox(sg, archWingMat, -(depth * 0.34 - 0.2), bh + 1.3, wz * 0.86, 4.2, 2.5, 10.8);
      addBox(sg, coping, -(depth * 0.34 - 0.2), bh + 2.62, wz * 0.86, 4.4, 0.22, 11.1);
      if (s > 0) {
        addBox(sg, skyGlassMat, -(depth * 0.34 + 1.92), bh + 1.5, wz * 0.86 - 1.8, 0.12, 1.15, 1.75);
      }
      // 4 floors of continuous segmented strip windows + mullions (right solid bay on +Z / South end!)
      for (let f = 0; f < floors; f++) {
        const wy = f * flH + 2.55;
        const winSpan = s > 0 ? wingW - 7.6 : wingW - 2.6;
        const wOffZ = s > 0 ? wz - 2.2 : wz;
        addBox(sg, f === 0 ? grilleWinMat : multiWinMat, -(depth * 0.5 + 0.06), wy, wOffZ, 0.14, 2.25, winSpan);
        addBox(sg, pale, -(depth * 0.5 + 0.16), wy - 1.18, wOffZ, 0.26, 0.14, winSpan + 0.4);
        addBox(sg, coping, -(depth * 0.5 + 0.14), f * flH + 4.55, wz, 0.26, 0.18, wingW + 0.2);
        for (let m = -3; m <= 3; m++) {
          addBox(sg, pale, -(depth * 0.5 + 0.13), wy, wOffZ + (m / 3) * (winSpan * 0.48), 0.1, 2.25, 0.1);
        }
      }
    }

    // Right (+Z, South/E1 end) solid end bay: 3x3 square vents + 2 vertical louvers + golden 「松苑」 (#074 upper-right)
    const solidZ = width * 0.5 - 3.3;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        addBox(sg, slate, -(depth * 0.5 + 0.08), bh - 2.1 - r * 0.95, solidZ + (c - 1) * 0.92, 0.1, 0.44, 0.44);
      }
    }
    for (const lvOff of [-0.58, 0.58]) {
      addBox(sg, louverRecessMat, -(depth * 0.5 + 0.06), 7.8, solidZ + lvOff, 0.1, 9.2, 0.72);
    }
    const songyuanMat = new T.MeshStandardMaterial({
      map: makeDormSignTexture(['松', '苑']),
      alphaTest: 0.25,
      transparent: false,
      roughness: 0.72,
      metalness: 0.16,
      side: T.DoubleSide,
    });
    const syMesh = new T.Mesh(new T.PlaneGeometry(1.3, 3.1), songyuanMat);
    syMesh.position.set(-(depth * 0.5 + 0.12), bh - 3.1, solidZ + 1.65);
    syMesh.rotation.y = -Math.PI * 0.5;
    sg.add(syMesh);

    // Central Moon-Gate Circular Arch Portal (spanning 1F–3F, 4F ribbon window above, #074)
    const archW = width - wingW * 2 + 0.4; // ~18.2m
    const archR = 7.65;
    const archCenterY = 7.05;
    const aBottom = Math.asin(-archCenterY / archR);
    const aStart = Math.PI - aBottom;
    const aEnd = aBottom;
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
    archWallGeo.rotateY(Math.PI * 0.5);
    const archPortal = new T.Mesh(archWallGeo, archPortalMat);
    archPortal.position.set(-(depth * 0.5 + 0.18), 0, 0);
    archPortal.castShadow = true;
    archPortal.receiveShadow = true;
    sg.add(archPortal);

    // Recessed sunlit curtain wall, dark 1F lobby & 2F balcony bridge inside Moon-Gate Arch (#074)
    const cwSpanHalf = archR * 0.94;
    const lobbyDarkMat = makePaint(0x1e2328, 0.85, 0.05, { finish: 'pond-arch-lobby' });
    addBox(sg, lobbyDarkMat, -0.4, 2.2, 0, 0.18, 4.2, cwSpanHalf * 1.9);
    addBox(sg, skyGlassMat, -0.4, 9.2, 0, 0.16, 9.2, cwSpanHalf * 2);
    for (const wz of [-4.4, -1.6, 1.6, 4.4]) {
      addBox(sg, pale, -0.5, 6.8, wz, 0.1, 13.0, 0.12);
    }
    // 2F horizontal bridge slab & parapet rail spanning across the arch opening (#074)
    addBox(sg, archWingMat, -2.0, 4.65, 0, 3.6, 0.62, archR * 1.92);
    addBox(sg, fenceIron, -3.75, 5.25, 0, 0.06, 0.7, archR * 1.88);
    // Projecting slatted sunshade pergola canopy above arch at 4F sill (#074)
    addBox(sg, coping, -(depth * 0.5 + 1.15), 14.9, 0, 2.4, 0.18, archW - 0.6);
    for (let kz = -8.0; kz <= 8.0; kz += 1.55) {
      addBox(sg, pale, -(depth * 0.5 + 1.15), 14.96, kz, 2.48, 0.22, 0.14);
    }
    // 4F horizontal ribbon window above the arch canopy
    addBox(sg, multiWinMat, -(depth * 0.5 + 0.24), 17.15, 0, 0.14, 2.1, archW - 1.0);
    for (let m = -4; m <= 4; m++) {
      addBox(sg, pale, -(depth * 0.5 + 0.32), 17.15, (m / 4) * (archW * 0.44), 0.08, 2.1, 0.1);
    }
    // 2x3 recessed square decorative louvers flanking upper arch spandrels
    for (const s of [-1, 1]) {
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          addBox(sg, slate, -(depth * 0.5 + 0.22), 13.0 - r * 0.85, s * (6.7 + c * 0.78), 0.1, 0.4, 0.4);
        }
      }
    }
  }

  // --- 11. Admin Office (4F Clean Administrative Building) & Binggong Building (5F Hall #045) ---
  // Restored to their true non-arch administrative/academic forms after moving Moon-Gate Arch to Songyuan Dorm (#074).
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
          strip(rng() < 0.38 ? nightWindowMat : multiWinMat, p0, p1, 0.46, y, 1.8);
          strip(pale, p0, p1, 0.58, y - 0.94, 0.11, 0.1);
          strip(bronze, p0, p1, 0.49, y + 0.32, 0.05);
          addBox(g, mullion, mid[0], y, mid[1], 0.52, 1.8, 0.06);
        }
      }
    }
  };

  buildPolyHall(ADMIN_OFFICE.poly, ADMIN_OFFICE.floors, warmStone);
  // Clean 1F entrance canopy & side glazing on ADMIN_OFFICE North doorway (preserves openPortal & admin-curtain-door)
  {
    const nw = ADMIN_OFFICE.poly[0];
    const ne = ADMIN_OFFICE.poly[1];
    const ag = placeAtPlan((nw[0] + ne[0]) * 0.5, nw[1] + 0.2, 0, grade);
    addBox(ag, coping, -1.65, 3.55, 0, 3.2, 0.28, 11.4);
    addBox(ag, slate, -1.65, 3.74, 0, 3.3, 0.08, 11.6);
    for (const s of [-1, 1]) {
      addBox(ag, dampBase, -2.9, 0.45, s * 4.8, 0.54, 0.9, 0.54);
      addCylinder(ag, coping, -2.9, 1.95, s * 4.8, 0.2, 0.22, 3.1, 10);
    }
  }
  buildPolyHall(BINGGONG_BLDG.poly, BINGGONG_BLDG.floors, dirtyPlasterMat);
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
  rippleAlphaAttr: T.InstancedBufferAttribute;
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

function makeSwimRippleTexture(): T.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const cx = w * 0.5;
    const cy = h * 0.5;
    // Two ultra-delicate translucent concentric wave crests feathered softly to zero alpha
    const grad = ctx.createRadialGradient(cx, cy, w * 0.24, cx, cy, w * 0.49);
    grad.addColorStop(0.0, 'rgba(232,248,255,0)');
    grad.addColorStop(0.28, 'rgba(232,248,255,0.16)');
    grad.addColorStop(0.35, 'rgba(232,248,255,0)');
    grad.addColorStop(0.66, 'rgba(236,250,255,0)');
    grad.addColorStop(0.80, 'rgba(240,252,255,0.5)');
    grad.addColorStop(0.87, 'rgba(240,252,255,0.18)');
    grad.addColorStop(0.96, 'rgba(240,252,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  });
}

function ensureSwimFx(host: T.Object3D): SwimFxSystem {
  if (swimFx && swimFx.host === host) return swimFx;

  const rippleGeo = new T.PlaneGeometry(2.0, 2.0);
  rippleGeo.rotateX(-Math.PI * 0.5);
  const rippleAlphaAttr = new T.InstancedBufferAttribute(new Float32Array(RIPPLE_COUNT), 1);
  rippleGeo.setAttribute('aRippleAlpha', rippleAlphaAttr);
  const rippleTex = makeSwimRippleTexture();
  const rippleMat = new T.MeshBasicMaterial({
    map: rippleTex,
    color: 0xeaf8ff,
    transparent: true,
    opacity: 0.23,
    depthWrite: false,
    side: T.DoubleSide,
  });
  rippleMat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `attribute float aRippleAlpha;\nvarying float vRippleAlpha;\n` +
      shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\nvRippleAlpha = aRippleAlpha;`);
    shader.fragmentShader =
      `varying float vRippleAlpha;\n` +
      shader.fragmentShader.replace('#include <dithering_fragment>', `gl_FragColor.a *= vRippleAlpha;\n#include <dithering_fragment>`);
  };
  const rippleInst = new T.InstancedMesh(rippleGeo, rippleMat, RIPPLE_COUNT);
  rippleInst.frustumCulled = false;
  rippleInst.renderOrder = 3;

  const splashGeo = new T.SphereGeometry(0.036, 7, 6);
  const splashMat = new T.MeshStandardMaterial({
    color: 0xe6f9ff,
    emissive: 0x3b8fa8,
    emissiveIntensity: 0.25,
    roughness: 0.16,
    metalness: 0.08,
    transparent: true,
    opacity: 0.56,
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
    rippleAlphaAttr,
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
      fx.rippleAlphaAttr.setX(i, 0);
    } else {
      const ease = 1 - Math.pow(1 - t, 2.2);
      const rad = T.MathUtils.lerp(r.startR, r.endR, ease);
      const fade = Math.pow(1 - t, 1.7) * (opts.submerged ? 0.32 : 1.0);
      fx.dummy.position.set(r.x, POND_WATER_Y + 0.012, r.z);
      fx.dummy.rotation.set(0, 0, 0);
      fx.dummy.scale.set(rad, 1, rad);
      fx.rippleAlphaAttr.setX(i, fade);
    }
    fx.dummy.updateMatrix();
    fx.rippleInst.setMatrixAt(i, fx.dummy.matrix);
  }
  if (anyRippleChanged) {
    fx.rippleInst.instanceMatrix.needsUpdate = true;
    fx.rippleAlphaAttr.needsUpdate = true;
  }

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
