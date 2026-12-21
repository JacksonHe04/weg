import * as T from 'three';
import { seededRandom } from './parts';

export interface PBRSet {
  map: T.Texture;
  normalMap?: T.Texture;
  roughnessMap?: T.Texture;
}

export interface ClassroomTextures {
  terrazzo: PBRSet;
  deskWood: PBRSet;
  doorWood: PBRSet;
  worn: PBRSet;
  asphalt: PBRSet;
  sky: T.Texture[];
  weathering: T.Texture;
  soil: T.Texture;
  plaster: PBRSet;
  exteriorPlaster: PBRSet;
  exteriorBaseConcrete: PBRSet;
  beigeWall: PBRSet;
  officeTile: PBRSet;
  lecternMetal: PBRSet;
  paintedMetal: PBRSet;
  whiteTile: PBRSet;
  rubberTrack: PBRSet;
  turf: PBRSet;
  court: PBRSet;
  lawn: PBRSet;
  fineConcrete: PBRSet;
  weatheredHerringbone: PBRSet;
  terrazzoAggregate: PBRSet;
  blackboard: T.CanvasTexture;
  rearBlackboard: T.CanvasTexture;
  examPaper: T.CanvasTexture;
  clockFace: T.CanvasTexture;
  plaques: T.Texture[];
  notices: T.Texture[];
  banners: T.Texture[];
  broadcast: T.Texture;
  roomPlates: T.Texture[];
  bookCovers: T.CanvasTexture[];
  leafCluster: T.CanvasTexture;
  lawnTex: T.CanvasTexture;
  pavingTex: T.CanvasTexture;
  patinaNoise: T.DataTexture;
  campusSigns: T.Texture[];
  wingSigns: T.Texture[];
}

const loader = new T.TextureLoader();
type LoadTexture = (url: string) => Promise<T.Texture>;

const isConstrainedTexDevice =
  typeof navigator !== 'undefined' &&
  (/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) ||
    (navigator.maxTouchPoints > 1 && typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 900) ||
    ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4);

const PROC_TEX_SCALE = isConstrainedTexDevice ? 0.5 : 1;
const DEFAULT_ANISOTROPY = isConstrainedTexDevice ? 4 : 8;
const yieldTexFrame = () => {
  if (typeof document !== 'undefined' && document.hidden) return Promise.resolve();
  if (typeof MessageChannel !== 'undefined') {
    return new Promise<void>((resolve) => {
      const ch = new MessageChannel();
      ch.port1.onmessage = () => resolve();
      ch.port2.postMessage(null);
    });
  }
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
};

const defaultQueue: Array<() => void> = [];
let defaultInFlight = 0;
function loadWithBoundedConcurrency(url: string): Promise<T.Texture> {
  return new Promise((resolve, reject) => {
    const start = () => {
      defaultInFlight++;
      loader.loadAsync(url).then(resolve, reject).finally(() => {
        defaultInFlight--;
        const next = defaultQueue.shift();
        if (next) next();
      });
    };
    if (defaultInFlight < 6) start();
    else defaultQueue.push(start);
  });
}

function configureTex(tex: T.Texture, repeatX: number, repeatY: number, isColor: boolean): T.Texture {
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = DEFAULT_ANISOTROPY;
  tex.colorSpace = isColor ? T.SRGBColorSpace : T.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

async function loadPBR(
  load: LoadTexture,
  name: string,
  repeatX: number,
  repeatY: number,
  hasNormal = true,
  hasRough = true,
): Promise<PBRSet> {
  const base = `${import.meta.env.BASE_URL}classroom/textures/${name}`;
  const [map, normalMap, roughnessMap] = await Promise.all([
    load(`${base}_diff.webp`),
    hasNormal ? load(`${base}_nor.webp`) : Promise.resolve(undefined),
    hasRough ? load(`${base}_rough.webp`) : Promise.resolve(undefined),
  ]);
  configureTex(map, repeatX, repeatY, true);
  if (normalMap) configureTex(normalMap, repeatX, repeatY, false);
  if (roughnessMap) configureTex(roughnessMap, repeatX, repeatY, false);
  return { map, normalMap, roughnessMap };
}

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat = false,
  scaleOverride?: number,
): T.CanvasTexture {
  const c = document.createElement('canvas');
  const scale = scaleOverride ?? (Math.max(w, h) >= 384 ? PROC_TEX_SCALE : 1);
  const pw = Math.max(64, Math.round(w * scale));
  const ph = Math.max(64, Math.round(h * scale));
  c.width = pw;
  c.height = ph;
  const ctx = c.getContext('2d')!;
  if (pw !== w || ph !== h) ctx.scale(pw / w, ph / h);
  draw(ctx, w, h);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = DEFAULT_ANISOTROPY;
  if (repeat) {
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function createWhiteTileSet(): PBRSet {
  const s = PROC_TEX_SCALE;
  const w = Math.round(512 * s);
  const h = Math.round(512 * s);
  const cols = 4;
  const rows = 5;
  const rng = seededRandom(260602);

  // Diffuse
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const dctx = diffCanvas.getContext('2d')!;
  dctx.fillStyle = '#7e7a70'; // crisp weathered grey-brown mortar grout (#011)
  dctx.fillRect(0, 0, w, h);

  // Normal
  const norCanvas = document.createElement('canvas');
  norCanvas.width = w;
  norCanvas.height = h;
  const nctx = norCanvas.getContext('2d')!;
  nctx.fillStyle = 'rgb(128,128,255)';
  nctx.fillRect(0, 0, w, h);

  // Roughness
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = 'rgb(228,228,228)'; // matte mortar grout
  rctx.fillRect(0, 0, w, h);

  const tw = w / cols;
  const th = h / rows;
  const grout = Math.max(2, Math.round(3 * s));
  const bevel = Math.max(1, Math.round(2 * s));

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * tw + grout * 0.5;
      const y = r * th + grout * 0.5;
      const bw = tw - grout;
      const bh = th - grout;
      const v = Math.round(218 + (rng() - 0.5) * 14);
      const warm = Math.round((rng() - 0.35) * 6);
      // Glazed white ceramic tile with subtle age & top-bottom sheen variation
      const grad = dctx.createLinearGradient(x, y, x + bw * 0.3, y + bh);
      grad.addColorStop(0, `rgb(${v + warm},${v},${v - 4})`);
      grad.addColorStop(1, `rgb(${v - 7 + warm},${v - 8},${v - 12})`);
      dctx.fillStyle = grad;
      dctx.fillRect(x, y, bw, bh);

      // Subtle porcelain sheen variation
      const rv = Math.round(42 + rng() * 24); // glossy ceramic glaze with realistic scuff variance
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, bw, bh);

      // Beveled edge normals around each tile
      nctx.fillStyle = 'rgb(128,128,255)';
      nctx.fillRect(x + bevel, y + bevel, bw - bevel * 2, bh - bevel * 2);
      // Top bevel (+Y normal -> green > 128)
      nctx.fillStyle = 'rgb(128,185,235)';
      nctx.fillRect(x, y, bw, bevel);
      // Bottom bevel
      nctx.fillStyle = 'rgb(128,70,235)';
      nctx.fillRect(x, y + bh - bevel, bw, bevel);
      // Left bevel
      nctx.fillStyle = 'rgb(70,128,235)';
      nctx.fillRect(x, y, bevel, bh);
      // Right bevel
      nctx.fillStyle = 'rgb(185,128,235)';
      nctx.fillRect(x + bw - bevel, y, bevel, bh);
    }
  }

  // Subtle scuffing on glaze
  const scuffCount = s < 1 ? 100 : 180;
  for (let i = 0; i < scuffCount; i++) {
    const sx = rng() * w;
    const sy = rng() * h;
    const sr = (4 + rng() * 14) * s;
    rctx.fillStyle = `rgba(110,110,110,${0.06 + rng() * 0.08})`;
    rctx.beginPath();
    rctx.arc(sx, sy, sr, 0, Math.PI * 2);
    rctx.fill();
  }

  const map = configureTex(new T.CanvasTexture(diffCanvas), 6, 1.25, true);
  const normalMap = configureTex(new T.CanvasTexture(norCanvas), 6, 1.25, false);
  const roughnessMap = configureTex(new T.CanvasTexture(roughCanvas), 6, 1.25, false);
  return { map, normalMap, roughnessMap };
}

function createBlackboardTex(): T.CanvasTexture {
  return makeCanvasTex(1024, 384, (ctx, w, h) => {
    const rng = seededRandom(60201);
    // Rich dark Chinese chalkboard green
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#1e382d');
    bg.addColorStop(0.5, '#193227');
    bg.addColorStop(1, '#1d372b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Realistic chalk-dust clouds and horizontal eraser strokes
    for (let i = 0; i < 80; i++) {
      const cx = rng() * w;
      const cy = rng() * h;
      const rx = 28 + rng() * 95;
      const ry = 10 + rng() * 28;
      const alpha = 0.016 + rng() * 0.032;
      const g = ctx.createRadialGradient(cx, cy, 2, cx, cy, rx);
      g.addColorStop(0, `rgba(226,234,225,${alpha})`);
      g.addColorStop(1, 'rgba(226,234,225,0)');
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Chalk dust accumulation along bottom edge near tray
    const bot = ctx.createLinearGradient(0, h - 55, 0, h);
    bot.addColorStop(0, 'rgba(225,232,224,0)');
    bot.addColorStop(1, 'rgba(225,232,224,0.16)');
    ctx.fillStyle = bot;
    ctx.fillRect(0, h - 55, w, 55);
  });
}

function createRearBlackboardTex(): T.CanvasTexture {
  return makeCanvasTex(1536, 512, (c, w, h) => {
    c.fillStyle = '#223a36';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#9cbab2';
    c.lineWidth = 3;
    c.strokeRect(24, 24, w - 48, h - 48);
    c.font = '56px "Kaiti SC", serif';
    c.fillStyle = '#ffe5a8';
    c.fillText('六月 · 考前备忘', 72, 104);
    c.font = '36px "Kaiti SC", serif';
    c.fillStyle = '#d2dfda';
    ['准考证、身份证', '黑色签字笔、2B 铅笔、橡皮', '直尺、圆规、三角板'].forEach((line, i) =>
      c.fillText(line, 88, 210 + 85 * i),
    );
    c.strokeStyle = '#ccd9c4';
    for (let i = 0; i < 7; i++) {
      c.beginPath();
      for (let x = 740; x < 1490; x += 4)
        c.lineTo(x, 380 - i * 29 + Math.sin(x * 0.014 + i) * 39 + Math.sin(x * 0.033 + i) * 11);
      c.stroke();
    }
  });
}

function createExamPaperTex(): T.CanvasTexture {
  return makeCanvasTex(1024, 1024, (ctx, w, h) => {
    // Slightly warm off-white newsprint exam paper
    ctx.fillStyle = '#f3efe4';
    ctx.fillRect(0, 0, w, h);

    // Subtle paper grain & center fold crease
    const fold = ctx.createLinearGradient(w * 0.46, 0, w * 0.54, 0);
    fold.addColorStop(0, 'rgba(60,52,40,0)');
    fold.addColorStop(0.5, 'rgba(60,52,40,0.14)');
    fold.addColorStop(1, 'rgba(60,52,40,0)');
    ctx.fillStyle = fold;
    ctx.fillRect(w * 0.45, 0, w * 0.1, h);

    // Left seal dashed line (密封线)
    ctx.strokeStyle = 'rgba(40,42,46,0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(68, 40);
    ctx.lineTo(68, h - 40);
    ctx.stroke();
    ctx.setLineDash([]);

    // Header on left page
    ctx.fillStyle = '#24262a';
    ctx.font = 'bold 24px "Songti SC", "STSong", serif';
    ctx.textAlign = 'center';
    ctx.fillText('高三数学考前练习卷', 278, 86);
    ctx.font = 'bold 30px "Songti SC", "STSong", serif';
    ctx.fillText('数 学（理 科）', 278, 128);

    // Horizontal header rule
    ctx.strokeStyle = '#33363b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(96, 150);
    ctx.lineTo(466, 150);
    ctx.stroke();

    // Printed exam questions (left column)
    ctx.textAlign = 'left';
    ctx.font = '18px "Songti SC", "PingFang SC", serif';
    ctx.fillStyle = '#2b2d31';
    const leftQ = [
      '一、选择题：本大题共12小题，每小题5分。',
      '1. 已知集合 A = {x | x² - 2x - 3 ≤ 0}，',
      '   B = {x | log₂x < 1}，则 A ∩ B = (   )',
      '   A. (0, 2)    B. [-1, 2)    C. (0, 3]    D. [-1, 3]',
      '',
      '2. 若复数 z 满足 (1 + i)z = 2 - i，则 |z| = (   )',
      '   A. √5/2      B. √10/2     C. √5        D. 5/2',
      '',
      '3. 已知等差数列 {aₙ} 前 n 项和为 Sₙ，',
      '   若 a₃ + a₇ = 16，则 S₉ = (   )',
      '   A. 64        B. 72        C. 80        D. 144',
    ];
    leftQ.forEach((line, i) => ctx.fillText(line, 98, 196 + i * 32));

    // Student blue-ink handwritten answers & scratch work!
    ctx.fillStyle = 'rgba(26, 72, 168, 0.85)';
    ctx.font = 'italic 22px "Kaiti SC", "STKaiti", cursive';
    ctx.fillText('A', 418, 260);
    ctx.fillText('B', 428, 388);
    ctx.fillText('B', 356, 516);
    ctx.fillText('A = [-1, 3],  B = (0, 2)', 116, 610);
    ctx.fillText('z = (2-i)(1-i)/2 = (1 - 3i)/2', 116, 650);
    ctx.fillText('|z| = √(1+9)/2 = √10 / 2', 116, 690);
    ctx.fillText('S₉ = 9(a₁+a₉)/2 = 9×8 = 72', 116, 738);

    // Red pen teacher/self-check marks
    ctx.strokeStyle = 'rgba(205, 42, 42, 0.84)';
    ctx.lineWidth = 4;
    const drawCheck = (x: number, y: number) => {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + 11, y + 12);
      ctx.lineTo(x + 30, y - 14);
      ctx.stroke();
    };
    drawCheck(438, 250);
    drawCheck(442, 378);
    drawCheck(388, 506);

    // Right page: big geometry / calculus problem + diagram
    ctx.fillStyle = '#2b2d31';
    ctx.font = '18px "Songti SC", "PingFang SC", serif';
    const rightQ = [
      '三、解答题：解答应写出文字说明、证明过程。',
      '17.（本小题满分12分）',
      '   已知函数 f(x) = eˣ - ax - 1 (a ∈ R)。',
      '   (1) 讨论 f(x) 的单调性；',
      '   (2) 若 x ≥ 0 时，f(x) ≥ 0 恒成立，',
      '       求实数 a 的取值范围。',
    ];
    rightQ.forEach((line, i) => ctx.fillText(line, 558, 118 + i * 32));

    // Handwritten solution lines on right page
    ctx.fillStyle = 'rgba(26, 72, 168, 0.84)';
    ctx.font = 'italic 21px "Kaiti SC", "STKaiti", cursive';
    const sol = [
      "解：(1) f'(x) = eˣ - a",
      "① 当 a ≤ 0 时，f'(x) > 0 恒成立，",
      '   f(x) 在 R 上单调递增。',
      "② 当 a > 0 时，令 f'(x) = 0 得 x = ln a",
      '   x ∈ (-∞, ln a) 时单调递减，',
      '   x ∈ (ln a, +∞) 时单调递增。',
      '(2) 由 (1) 知只需 a ≤ 1 即可。',
    ];
    sol.forEach((line, i) => ctx.fillText(line, 566, 352 + i * 40));

    // Coordinate graph sketch at bottom right
    ctx.strokeStyle = 'rgba(26, 72, 168, 0.72)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(600, 815);
    ctx.lineTo(915, 815);
    ctx.moveTo(695, 895);
    ctx.lineTo(695, 690);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(615, 745);
    ctx.quadraticCurveTo(735, 865, 885, 700);
    ctx.stroke();
  });
}

function createClockFaceTex(): T.CanvasTexture {
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    const cx = w * 0.5;
    const cy = h * 0.5;
    const r = w * 0.46;

    ctx.fillStyle = '#f4f1e8';
    ctx.fillRect(0, 0, w, h);

    // Subtle inner radial shading
    const g = ctx.createRadialGradient(cx, cy, r * 0.65, cx, cy, r);
    g.addColorStop(0, '#f8f5ec');
    g.addColorStop(1, '#e1ddd0');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // Minute ticks
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2 - Math.PI * 0.5;
      const major = i % 5 === 0;
      const r0 = major ? r * 0.83 : r * 0.88;
      const r1 = r * 0.94;
      ctx.strokeStyle = major ? '#222428' : '#6a6d73';
      ctx.lineWidth = major ? 5 : 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      ctx.stroke();
    }

    // Hour numerals
    ctx.fillStyle = '#1f2125';
    ctx.font = 'bold 42px -apple-system, Helvetica, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let n = 1; n <= 12; n++) {
      const a = (n / 12) * Math.PI * 2 - Math.PI * 0.5;
      ctx.fillText(String(n), cx + Math.cos(a) * r * 0.7, cy + Math.sin(a) * r * 0.7);
    }

    ctx.font = '600 18px sans-serif';
    ctx.fillStyle = '#73767d';
    ctx.fillText('POLARIS', cx, cy - 58);
  });
}

function createMottoPlaqueTex(text: string): T.CanvasTexture {
  const scale = isConstrainedTexDevice ? 0.35 : 0.5;
  return makeCanvasTex(
    512 * text.length,
    512,
    (c, w, h) => {
      c.fillStyle = '#fffdf8';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = c.fillStyle = '#a41128';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 21;
      c.font = 'bold 380px "Kaiti SC","STKaiti","Songti SC",serif';
      [...text].forEach((ch, i) => {
        c.strokeRect(i * 512 + 14, 14, 484, 484);
        c.fillText(ch, i * 512 + 256, 264);
      });
    },
    false,
    scale,
  );
}

function createNotice(title: string, warm: boolean) {
  return makeCanvasTex(512, 768, (c, w, h) => {
    const rng = seededRandom(title.charCodeAt(0));
    c.fillStyle = warm ? '#f9ce69' : '#f8f8ef';
    c.fillRect(0, 0, w, h);
    c.fillStyle = warm ? '#ae2027' : '#434958';
    c.textAlign = 'center';
    c.font = 'bold 52px serif';
    c.fillText(title, w / 2, 85);
    for (let y = 122; y < 710; y += 95) {
      for (let x = 18; x < 480; x += 159) {
        c.fillStyle = warm ? '#ae2920' : '#abb7c6';
        c.fillRect(x, y, 145, 28);
        c.fillStyle = '#65615a';
        for (let j = 0; j < 5; j++) c.fillRect(x + 4, y + 36 + j * 9, 84 + 52 * rng(), 3);
      }
    }
  });
}

function createBroadcast() {
  return makeCanvasTex(1024, 576, (c, w, h) => {
    const backdrop = c.createLinearGradient(0, 0, w, h);
    backdrop.addColorStop(0, '#a51e34');
    backdrop.addColorStop(0.54, '#cf4242');
    backdrop.addColorStop(0.55, '#8c5846');
    backdrop.addColorStop(1, '#dfac78');
    c.fillStyle = backdrop;
    c.fillRect(0, 0, w, h);
    for (let x = 660; x < 1024; x += 74) {
      c.fillStyle = '#ffffff28';
      c.fillRect(x, 0, 4, h);
    }
    // Original auditorium pictogram, with no photographic input.
    const oval = (x: number, y: number, a: number, b: number, color: string) => {
      c.fillStyle = color;
      c.beginPath();
      c.ellipse(x, y, a, b, 0, 0, Math.PI * 2);
      c.fill();
    };
    // A generic figure in a flight suit, drawn for the TV panel.
    const shape = (fill: string, path: string) => {
      c.fillStyle = fill;
      c.fill(new Path2D(path));
    };
    shape('#28252c', 'M439 209 Q418 120 478 99 Q574 69 578 202 L553 242 L463 242Z');
    shape('#ecba99', 'M453 164 Q489 148 510 122 Q521 149 562 163 L555 219 L528 250 L485 250 L455 211Z');
    shape('#14326d', 'M330 464 L366 330 Q378 301 467 273 L544 273 Q625 298 644 324 L682 457Z');
    shape('#1e529c', 'M403 439 L387 319 L452 288 L504 339 L561 284 L624 317 L612 436Z');
    shape('#cb9174', 'M483 240 L483 275 L506 307 L535 270 L534 236Z');
    shape('#f4f2e5', 'M463 270 L506 298 L549 266 L530 299 L504 331Z');
    shape('#6495bb', 'M444 285 L467 266 L506 317 L545 265 L578 284 L514 337 L514 442 L498 442 L498 335Z');
    for (const side of [-1, 1]) {
      oval(506 + side * 24, 180, 10, 3, '#422e29');
      oval(506 + side * 24, 169, 14, 2, '#51362d');
      oval(506 + side * 112, 337, 12, 10, '#23252d');
      c.fillStyle = '#c5c5ce';
      c.fillRect(504 + side * 112, 344, 5, 99);
    }
    oval(506, 218, 13, 3, '#af5b54');
    oval(460, 376, 22, 22, '#f6ede0');
    oval(460, 376, 17, 17, '#2358b5');
    c.fillStyle = '#bf1e28';
    c.fillRect(537, 342, 49, 31);
    c.fillStyle = '#ffe583';
    c.fillRect(543, 347, 7, 7);
    c.fillStyle = '#fff';
    c.font = 'italic 900 38px sans-serif';
    c.fillText('CCTV-13', 48, 70);
    c.font = 'bold 22px sans-serif';
    c.fillText('新  闻', 87, 99);
    c.fillStyle = '#133978';
    c.fillRect(45, 457, 936, 76);
    c.fillStyle = '#b21c2d';
    c.fillRect(45, 528, 936, 7);
    c.fillStyle = '#fff';
    c.fillRect(160, 443, 821, 80);
    c.font = 'bold 27px sans-serif';
    c.fillText('新闻', 72, 503);
    c.fillStyle = '#1c2537';
    c.font = 'bold 44px "PingFang SC",sans-serif';
    c.fillText('航天员刘洋十年之后再次出征太空', 192, 499, 758);
  });
}

function createBanner(text: string) {
  return makeCanvasTex(1536, 224, (c, w, h) => {
    c.fillStyle = '#be1426';
    c.fillRect(0, 0, w, h);
    c.font = 'bold 142px "PingFang SC",sans-serif';
    c.fillStyle = '#ffcc51';
    c.textAlign = 'center';
    c.fillText(text, w / 2, 165, w - 80);
  });
}

function createClassPlaqueTex(label: string): T.CanvasTexture {
  return makeCanvasTex(512, 192, (ctx, w, h) => {
    ctx.fillStyle = '#104699';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e6edf8';
    ctx.lineWidth = 4;
    ctx.strokeRect(9, 9, w - 18, h - 18);
    ctx.fillStyle = '#fafbfa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = /^\d+$/.test(label) ? '700 136px Arial,sans-serif' : '600 84px "PingFang SC",sans-serif';
    ctx.fillText(label, w / 2, h * 0.53, w - 72);
    for (const x of [25, w - 25]) {
      ctx.fillStyle = '#c9d0d9';
      ctx.beginPath();
      ctx.arc(x, h / 2, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function createBookCovers(): T.CanvasTexture[] {
  const specs = [
    { bg: '#2c5b8c', band: '#d9e6f4', title: '数 学', sub: '普通高中教科书 · 必修', fg: '#ffffff' },
    { bg: '#326d54', band: '#dcece4', title: '物 理', sub: '普通高中教科书 · 选修', fg: '#ffffff' },
    { bg: '#9e3832', band: '#f5ded8', title: '语 文', sub: '普通高中教科书', fg: '#fff8f2' },
    { bg: '#5a4388', band: '#ebe2f7', title: '五年高考', sub: '三年模拟 · 理科数学', fg: '#ffffff' },
  ];
  return specs.map((s) =>
    makeCanvasTex(256, 360, (ctx, w, h) => {
      ctx.fillStyle = s.bg;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = s.band;
      ctx.fillRect(0, h * 0.62, w, h * 0.24);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(0, 0, 18, h);
      ctx.fillStyle = s.fg;
      ctx.textAlign = 'center';
      ctx.font = 'bold 46px "PingFang SC", "Songti SC", serif';
      ctx.fillText(s.title, w * 0.53, 132);
      ctx.fillStyle = '#252930';
      ctx.font = '600 18px "PingFang SC", sans-serif';
      ctx.fillText(s.sub, w * 0.52, h * 0.75);
    }),
  );
}

function createLeafClusterTex(): T.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = seededRandom(7731);
    ctx.clearRect(0, 0, w, h);
    // Fine branching twigs
    ctx.strokeStyle = '#3b3324';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.94);
    ctx.quadraticCurveTo(w * 0.47, h * 0.54, w * 0.52, h * 0.14);
    ctx.stroke();

    // Airy organic camphor/magnolia leaf sprays with realistic sky gaps
    for (let i = 0; i < 460; i++) {
      const lobe = Math.floor(rng() * 5);
      const lobeA = (lobe / 5) * Math.PI * 2 + 0.3;
      const lobeDist = w * (0.12 + rng() * 0.14);
      const cx = w * 0.5 + Math.cos(lobeA) * lobeDist;
      const cy = h * 0.5 + Math.sin(lobeA) * lobeDist;
      const angle = rng() * Math.PI * 2;
      const dist = Math.pow(rng(), 0.65) * w * 0.25;
      const lx = cx + Math.cos(angle) * dist;
      const ly = cy + Math.sin(angle) * dist;
      if (Math.hypot(lx - w * 0.5, ly - h * 0.5) > w * 0.46) continue;
      const rot = angle * 0.42 + (rng() - 0.5) * 2.5;
      const len = 7 + rng() * 13;
      const wid = len * (0.33 + rng() * 0.14);
      const bright = 0.48 + rng() * 0.68 + 0.28 * (1 - ly / h);
      const warmTint = rng() > 0.72 ? 1.16 : 0.96;
      const r = Math.min(235, Math.round(70 * bright * warmTint + rng() * 20));
      const g = Math.min(242, Math.round(92 * bright + rng() * 32));
      const b = Math.min(180, Math.round(33 * bright + rng() * 14));

      if (i % 14 === 0) {
        ctx.strokeStyle = '#564730';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h * 0.54);
        ctx.lineTo(lx, ly);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
      ctx.fill();
      ctx.restore();
    }
  });
}

function createLawnTex(): T.CanvasTexture {
  const tex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      const rng = seededRandom(55123);
      ctx.fillStyle = '#4c662e';
      ctx.fillRect(0, 0, w, h);
      // Organic dappled sunlit olive, moss, dry straw & shaded earth patches
      for (let i = 0; i < 140; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const r = 6 + rng() * 22;
        const pick = rng();
        ctx.fillStyle =
          pick > 0.66
            ? `rgba(116, 138, 62, ${0.09 + rng() * 0.14})`
            : pick > 0.34
              ? `rgba(54, 76, 34, ${0.08 + rng() * 0.13})`
              : pick > 0.14
                ? `rgba(104, 98, 52, ${0.08 + rng() * 0.12})`
                : `rgba(74, 64, 42, ${0.07 + rng() * 0.10})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Fine soil humus & moss micro-granules
      for (let i = 0; i < 800; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const sz = 1 + rng() * 1.4;
        ctx.fillStyle =
          rng() > 0.45
            ? `rgba(68, 58, 38, ${0.14 + rng() * 0.16})`
            : `rgba(92, 118, 48, ${0.16 + rng() * 0.16})`;
        ctx.fillRect(x, y, sz, sz);
      }
      // Dense layered fine grass blades, tender sprouts & dry straw strokes
      for (let i = 0; i < 2000; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const len = 2.5 + rng() * 5;
        const ang = (rng() - 0.5) * 1.05;
        const g = Math.round(86 + rng() * 58);
        const pick = rng();
        const straw = pick > 0.80 ? 1.18 : pick > 0.45 ? 0.82 : 0.68;
        const bFactor = pick > 0.80 ? 0.44 : 0.38;
        ctx.strokeStyle = `rgba(${Math.round(g * straw)},${g},${Math.round(g * bFactor)},${0.38 + rng() * 0.24})`;
        ctx.lineWidth = 0.85 + rng() * 0.45;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.sin(ang) * len, y - Math.cos(ang) * len);
        ctx.stroke();
      }
    },
    true,
  );
  tex.repeat.set(1, 1);
  return tex;
}

function createPavingTex(): T.CanvasTexture {
  const tex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rng = seededRandom(66234);
      ctx.fillStyle = '#bab5a8';
      ctx.fillRect(0, 0, w, h);
      const cols = 4;
      const rows = 4;
      const tw = w / cols;
      const th = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v = Math.round(195 + (rng() - 0.5) * 18);
          ctx.fillStyle = `rgb(${v + 2},${v},${v - 5})`;
          ctx.fillRect(c * tw + 2, r * th + 2, tw - 4, th - 4);
        }
      }
      // Subtle aggregate speckles
      for (let i = 0; i < 1600; i++) {
        const v = Math.round(145 + rng() * 75);
        ctx.fillStyle = `rgba(${v},${v},${v - 4},0.22)`;
        ctx.fillRect(rng() * w, rng() * h, 2, 2);
      }
    },
    true,
  );
  tex.repeat.set(1, 1);
  return tex;
}

/**
 * Tileable multi-octave weathering/patina DataTexture used by world-space shaders
 * for subtle floor scuffs, desk edge wear, and wall micro-variation.
 */
function makeNormalFromHeight(height: Float32Array, size: number, strength: number): T.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const at = (x: number, y: number) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const o = (y * size + x) * 4;
      data[o] = Math.max(0, Math.min(255, Math.round((nx * inv * 0.5 + 0.5) * 255)));
      data[o + 1] = Math.max(0, Math.min(255, Math.round((ny * inv * 0.5 + 0.5) * 255)));
      data[o + 2] = Math.max(0, Math.min(255, Math.round((nz * inv * 0.5 + 0.5) * 255)));
      data[o + 3] = 255;
    }
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = DEFAULT_ANISOTROPY;
  tex.colorSpace = T.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makeRoughDataTex(values: Float32Array, size: number): T.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const v = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    data[i * 4] = v;
    data[i * 4 + 1] = v;
    data[i * 4 + 2] = v;
    data[i * 4 + 3] = 255;
  }
  const tex = new T.DataTexture(data, size, size, T.RGBAFormat);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = DEFAULT_ANISOTROPY;
  tex.colorSpace = T.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRubberTrackPBR(): PBRSet {
  const n = 256;
  const rng = seededRandom(40019);
  const diff = document.createElement('canvas');
  diff.width = diff.height = n;
  const ctx = diff.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  const h = new Float32Array(n * n);
  const r = new Float32Array(n * n);

  for (let i = 0; i < n * n; i++) {
    const g1 = rng();
    const g2 = rng();
    const granule = (g1 + g2) * 0.5;
    const fleck = rng() > 0.92 ? -0.18 : rng() > 0.88 ? 0.1 : 0;
    const base = 0.84 + (granule - 0.5) * 0.24 + fleck;
    img.data[i * 4] = Math.max(0, Math.min(255, Math.round(166 * base)));
    img.data[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(78 * base)));
    img.data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(58 * base)));
    img.data[i * 4 + 3] = 255;
    h[i] = granule * 0.8 + (rng() - 0.5) * 0.35;
    r[i] = 0.86 + granule * 0.11;
  }
  ctx.putImageData(img, 0, 0);
  // Subtle weathered dust & rubber scuffing
  for (let i = 0; i < 45; i++) {
    const x = rng() * n;
    const y = rng() * n;
    const rad = 10 + rng() * 34;
    ctx.fillStyle = rng() > 0.5 ? `rgba(92,48,38,${0.06 + rng() * 0.08})` : `rgba(195,148,125,${0.05 + rng() * 0.06})`;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = configureTex(new T.CanvasTexture(diff), 1, 1, true);
  return {
    map,
    normalMap: makeNormalFromHeight(h, n, 0.72),
    roughnessMap: makeRoughDataTex(r, n),
  };
}

function createTurfPBR(): PBRSet {
  const n = 256;
  const rng = seededRandom(51029);
  const diff = document.createElement('canvas');
  diff.width = diff.height = n;
  const ctx = diff.getContext('2d')!;
  ctx.fillStyle = '#4c7940';
  ctx.fillRect(0, 0, n, n);
  const h = new Float32Array(n * n);
  const r = new Float32Array(n * n);

  for (let i = 0; i < n * n; i++) {
    const blade = rng();
    h[i] = blade * 0.75 + rng() * 0.25;
    r[i] = 0.89 + blade * 0.09;
  }
  // Organic grass mottling + fine blades
  for (let i = 0; i < 160; i++) {
    ctx.fillStyle = rng() > 0.45 ? `rgba(104,142,68,${0.07 + rng() * 0.1})` : `rgba(42,72,34,${0.08 + rng() * 0.11})`;
    ctx.beginPath();
    ctx.arc(rng() * n, rng() * n, 8 + rng() * 26, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 1200; i++) {
    const x = rng() * n;
    const y = rng() * n;
    const len = 3 + rng() * 6;
    const ang = (rng() - 0.5) * 0.9;
    const g = Math.round(92 + rng() * 58);
    ctx.strokeStyle = `rgba(${Math.round(g * 0.66)},${g},${Math.round(g * 0.46)},0.48)`;
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.sin(ang) * len, y - Math.cos(ang) * len);
    ctx.stroke();
  }
  const map = configureTex(new T.CanvasTexture(diff), 1, 1, true);
  return {
    map,
    normalMap: makeNormalFromHeight(h, n, 0.58),
    roughnessMap: makeRoughDataTex(r, n),
  };
}

function createCourtPBR(): PBRSet {
  const n = 256;
  const rng = seededRandom(62041);
  const diff = document.createElement('canvas');
  diff.width = diff.height = n;
  const ctx = diff.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  const h = new Float32Array(n * n);
  const r = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const grit = (rng() + rng()) * 0.5;
    const v = Math.max(0, Math.min(255, Math.round(224 + (grit - 0.5) * 26)));
    img.data[i * 4] = v;
    img.data[i * 4 + 1] = v;
    img.data[i * 4 + 2] = Math.max(0, v - 3);
    img.data[i * 4 + 3] = 255;
    h[i] = grit;
    r[i] = 0.85 + grit * 0.12;
  }
  ctx.putImageData(img, 0, 0);
  // Subtle shoe scuffs and dust blotches
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = rng() > 0.5 ? `rgba(120,115,105,${0.04 + rng() * 0.06})` : `rgba(242,238,228,${0.03 + rng() * 0.05})`;
    ctx.beginPath();
    ctx.arc(rng() * n, rng() * n, 6 + rng() * 28, 0, Math.PI * 2);
    ctx.fill();
  }
  const map = configureTex(new T.CanvasTexture(diff), 1, 1, true);
  return {
    map,
    normalMap: makeNormalFromHeight(h, n, 0.48),
    roughnessMap: makeRoughDataTex(r, n),
  };
}

function createLawnPBR(lawnTex: T.CanvasTexture): PBRSet {
  const n = 128;
  const rng = seededRandom(55129);
  const h = new Float32Array(n * n);
  const r = new Float32Array(n * n);
  // Purely isotropic multi-octave noise (zero periodic grid striping!)
  for (let oct = 0; oct < 4; oct++) {
    const k = 8 << oct;
    const step = n / k;
    const grid = Float32Array.from({ length: k * k }, () => rng() - 0.5);
    const weight = 0.42 * Math.pow(0.58, oct);
    for (let y = 0; y < n; y++) {
      const y0 = Math.floor(y / step);
      const y1 = (y0 + 1) % k;
      const fy = y / step - y0;
      const sv = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < n; x++) {
        const x0 = Math.floor(x / step);
        const x1 = (x0 + 1) % k;
        const fx = x / step - x0;
        const su = fx * fx * (3 - 2 * fx);
        const a = grid[y0 * k + x0] * (1 - su) + grid[y0 * k + x1] * su;
        const b = grid[y1 * k + x0] * (1 - su) + grid[y1 * k + x1] * su;
        h[y * n + x] += weight * (a * (1 - sv) + b * sv);
      }
    }
  }
  for (let i = 0; i < n * n; i++) {
    const blade = rng();
    h[i] = 0.5 + h[i] * 0.75 + (blade - 0.5) * 0.35;
    r[i] = 0.91 + blade * 0.08;
  }
  return {
    map: lawnTex,
    normalMap: makeNormalFromHeight(h, n, 0.55),
    roughnessMap: makeRoughDataTex(r, n),
  };
}

/**
 * High-frequency pitted concrete & fine soot/algae stipple PBR set (#017 walkway & #041 bridge coping).
 * Built strictly via ImageData pixel synthesis (zero blurry radial gradient blotches).
 */
function createFineConcretePBR(): PBRSet {
  const n = Math.max(128, Math.round(256 * PROC_TEX_SCALE));
  const rng = seededRandom(17078);
  const diff = document.createElement('canvas');
  diff.width = diff.height = n;
  const ctx = diff.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  const buf = img.data;
  const h = new Float32Array(n * n);
  const r = new Float32Array(n * n);

  // Tileable multi-octave noise for fine mineral grain & weathering blotches
  const macro = new Float32Array(n * n);
  const fine = new Float32Array(n * n);
  for (let oct = 0; oct < 5; oct++) {
    const k = 4 << oct;
    const step = n / k;
    const grid = Float32Array.from({ length: k * k }, () => rng() - 0.5);
    const w = 0.52 * Math.pow(0.56, oct);
    const target = oct < 2 ? macro : fine;
    for (let y = 0; y < n; y++) {
      const y0 = Math.floor(y / step);
      const y1 = (y0 + 1) % k;
      const fy = y / step - y0;
      const sv = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < n; x++) {
        const x0 = Math.floor(x / step);
        const x1 = (x0 + 1) % k;
        const fx = x / step - x0;
        const su = fx * fx * (3 - 2 * fx);
        const a = grid[y0 * k + x0] * (1 - su) + grid[y0 * k + x1] * su;
        const b = grid[y1 * k + x0] * (1 - su) + grid[y1 * k + x1] * su;
        target[y * n + x] += w * (a * (1 - sv) + b * sv);
      }
    }
  }

  for (let i = 0; i < n * n; i++) {
    const m = macro[i];
    const f = fine[i];
    const grit = (rng() + rng()) * 0.5 - 0.5;
    // Crisp high-frequency black soot/lichen pitting concentrated along weathered patches (#017)
    const sootChance = 0.54 + m * 1.45 + f * 1.35;
    const isSootPit = sootChance > 0.66 && rng() < (sootChance - 0.58) * 1.65;
    const isLightFleck = rng() > 0.84;
    let lum = 194 + m * 44 + f * 48 + grit * 44;
    if (isSootPit) lum = 32 + rng() * 44;
    else if (isLightFleck) lum = Math.min(238, lum + 24);
    const v = Math.max(20, Math.min(240, Math.round(lum)));
    const warm = Math.round(m * 6 - (isSootPit ? 2 : 0));
    buf[i * 4] = Math.max(0, Math.min(255, v + warm));
    buf[i * 4 + 1] = v;
    buf[i * 4 + 2] = Math.max(0, Math.min(255, v - 3));
    buf[i * 4 + 3] = 255;
    h[i] = 0.5 + f * 0.55 + grit * 0.42 - (isSootPit ? 0.36 : 0);
    r[i] = Math.max(0.76, Math.min(0.99, 0.88 - f * 0.14 + (isSootPit ? 0.09 : 0)));
  }
  ctx.putImageData(img, 0, 0);

  const map = configureTex(new T.CanvasTexture(diff), 1, 1, true);
  return {
    map,
    normalMap: makeNormalFromHeight(h, n, 0.92),
    roughnessMap: makeRoughDataTex(r, n),
  };
}

/**
 * Per-brick weathered 45-degree herringbone concrete pavers with distinct color variation & dirt joints (#078, #042).
 * Built via fast ImageData pixel loop + normal/roughness maps.
 */
function createWeatheredHerringbonePBR(): PBRSet {
  const n = Math.max(128, Math.round(256 * PROC_TEX_SCALE));
  const rng = seededRandom(78042);
  const diff = document.createElement('canvas');
  diff.width = diff.height = n;
  const ctx = diff.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  const buf = img.data;
  const h = new Float32Array(n * n);
  const r = new Float32Array(n * n);

  // Tileable 45-deg herringbone in integer grid units (repeats cleanly every N pixels!)
  // Period of herringbone cell in rotated coords: 4 bricks per repeat in integer lattice
  const cells = 12; // even multiple so 45deg lattice wraps seamlessly across texture edges
  const brickPalette: readonly [number, number, number][] = [
    [164, 158, 146], // warm weathered buff
    [142, 138, 132], // neutral aged grey
    [154, 140, 118], // old ochre-tan concrete brick
    [122, 126, 124], // cool slate grey
    [176, 170, 156], // sun-bleached pale buff
    [108, 106, 98],  // dark damp/sooty brick
    [148, 134, 114], // dusty warm clay-grey
    [134, 136, 126], // olive-tinted weathered stone
  ];

  // Pre-generate deterministic brick hash table (32x32 wrapped)
  const bTable = 32;
  const brickColors = new Array<[number, number, number]>(bTable * bTable);
  const brickWear = new Float32Array(bTable * bTable);
  for (let i = 0; i < bTable * bTable; i++) {
    const base = brickPalette[Math.floor(rng() * brickPalette.length)];
    const jitter = (rng() - 0.5) * 24;
    const warmShift = (rng() - 0.45) * 14;
    brickColors[i] = [
      Math.max(55, Math.min(210, base[0] + jitter + warmShift)),
      Math.max(55, Math.min(206, base[1] + jitter + warmShift * 0.5)),
      Math.max(50, Math.min(198, base[2] + jitter - warmShift * 0.4)),
    ];
    brickWear[i] = rng();
  }

  for (let py = 0; py < n; py++) {
    const v = py / n;
    for (let px = 0; px < n; px++) {
      const u = px / n;
      // Rotate by 45 degrees in integer wrap-friendly space: (u+v)*cells, (u-v)*cells
      const rx = (u + v) * cells;
      const ry = (u - v + 2.0) * cells;
      const ix = Math.floor(rx);
      const iy = Math.floor(ry);
      const fx = rx - ix;
      const fy = ry - iy;

      // Standard herringbone tiling: 2x1 brick cells split on parity of (ix + iy)
      // Each L-unit cell of 2x2 sub-squares contains 1 horizontal & 1 vertical 2:1 brick:
      // Determine brick ID (bx, by) in canonical herringbone pattern
      let bx = ix;
      let by = iy;
      let lx = fx;
      let ly = fy;
      const par = (((ix + iy) % 2) + 2) % 2;
      if (par === 0) {
        // Vertical 1x2 brick starts at (ix, iy) or continues from (ix, iy-1)
        const step = (((ix - iy) % 4) + 4) % 4;
        if (step === 0) {
          // Horizontal left half -> brick anchored at (ix, iy)
          lx = fx * 0.5;
        } else {
          // Vertical bottom half -> brick anchored at (ix, iy-1)
          by = iy - 1;
          ly = (fy + 1.0) * 0.5;
        }
      } else {
        const step = (((ix - iy) % 4) + 4) % 4;
        if (step === 1) {
          // Horizontal right half -> brick anchored at (ix-1, iy)
          bx = ix - 1;
          lx = (fx + 1.0) * 0.5;
        } else {
          // Vertical top half -> brick anchored at (ix, iy)
          ly = fy * 0.5;
        }
      }

      // Edge distance to mortar gap inside the brick (lx, ly in 0..1 along brick axes)
      const edgeX = Math.min(lx, 1 - lx);
      const edgeY = Math.min(ly, 1 - ly);
      // Since brick is 2:1, scale shorter axis vs longer axis so mortar width is uniform!
      const isHoriz = (((bx + by) % 2) + 2) % 2 === 0;
      const distShort = isHoriz ? edgeY : edgeX;
      const distLong = (isHoriz ? edgeX : edgeY) * 2.0;
      const edgeDist = Math.min(distShort, distLong);

      const bid = (((by % bTable) + bTable) % bTable) * bTable + (((bx % bTable) + bTable) % bTable);
      const bCol = brickColors[bid];
      const bW = brickWear[bid];
      const grit = (rng() + rng()) * 0.5 - 0.5;
      const idx = (py * n + px) * 4;

      if (edgeDist < 0.065) {
        // Dark dirt-packed weathered mortar joint
        const dirt = 74 + grit * 26;
        buf[idx] = Math.round(dirt + 4);
        buf[idx + 1] = Math.round(dirt + 2);
        buf[idx + 2] = Math.round(dirt - 4);
        buf[idx + 3] = 255;
        h[py * n + px] = 0.12 + grit * 0.08;
        r[py * n + px] = 0.96;
      } else {
        const bevel = Math.min(1, (edgeDist - 0.065) / 0.075);
        const spot = Math.sin(rx * 5.2 + bW * 6.28) * Math.cos(ry * 5.2 - bW * 3.14) * 9;
        const chip = edgeDist < 0.11 && bW > 0.72 && rng() > 0.65 ? -26 : 0;
        const delta = grit * 26 + spot + chip - (1 - bevel) * 18;
        buf[idx] = Math.max(30, Math.min(230, Math.round(bCol[0] + delta)));
        buf[idx + 1] = Math.max(30, Math.min(226, Math.round(bCol[1] + delta)));
        buf[idx + 2] = Math.max(26, Math.min(220, Math.round(bCol[2] + delta)));
        buf[idx + 3] = 255;
        h[py * n + px] = 0.55 + bevel * 0.30 + grit * 0.22 + (chip < 0 ? -0.22 : 0);
        r[py * n + px] = Math.max(0.80, Math.min(0.98, 0.87 + (1 - bW) * 0.08 - grit * 0.06));
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = configureTex(new T.CanvasTexture(diff), 1, 1, true);
  return {
    map,
    normalMap: makeNormalFromHeight(h, n, 1.05),
    roughnessMap: makeRoughDataTex(r, n),
  };
}

/**
 * Dense fine-aggregate mineral terrazzo PBR set (#011 corridor floor).
 */
function createTerrazzoAggregatePBR(): PBRSet {
  const n = Math.max(128, Math.round(256 * PROC_TEX_SCALE));
  const rng = seededRandom(11064);
  const diff = document.createElement('canvas');
  diff.width = diff.height = n;
  const ctx = diff.getContext('2d')!;
  const img = ctx.createImageData(n, n);
  const buf = img.data;
  const h = new Float32Array(n * n);
  const r = new Float32Array(n * n);

  // Neutral medium-grey cement matrix
  for (let i = 0; i < n * n; i++) {
    const grain = (rng() - 0.5) * 20;
    const base = 122 + grain;
    buf[i * 4] = Math.round(base + 4);
    buf[i * 4 + 1] = Math.round(base + 1);
    buf[i * 4 + 2] = Math.round(base - 6);
    buf[i * 4 + 3] = 255;
    h[i] = 0.48 + (rng() - 0.5) * 0.16;
    r[i] = 0.28 + (rng() - 0.5) * 0.08;
  }

  // Stamp dense crisp mineral terrazzo chips directly into pixel buffer (#011)
  const chipPalette: readonly [number, number, number, number][] = [
    [36, 35, 33, 0.16],    // dark basalt chip
    [60, 58, 54, 0.18],    // charcoal slate
    [186, 182, 172, 0.14], // pale quartz
    [216, 210, 198, 0.12], // white marble fleck
    [148, 134, 112, 0.22], // warm ochre stone
    [94, 92, 86, 0.20],    // medium granite
  ];
  const chipCount = Math.round(11000 * (n / 512) * (n / 512));
  for (let c = 0; c < chipCount; c++) {
    const cx = Math.floor(rng() * n);
    const cy = Math.floor(rng() * n);
    const rx = 3 + Math.floor(rng() * 5.5);
    const ry = 3 + Math.floor(rng() * 5.5);
    const col = chipPalette[Math.floor(rng() * chipPalette.length)];
    for (let dy = 0; dy < ry; dy++) {
      const py = (cy + dy) % n;
      for (let dx = 0; dx < rx; dx++) {
        if (rx > 2 && ry > 2 && (dx === 0 || dx === rx - 1) && (dy === 0 || dy === ry - 1) && rng() > 0.35) continue;
        const px = (cx + dx) % n;
        const idx = (py * n + px) * 4;
        buf[idx] = col[0];
        buf[idx + 1] = col[1];
        buf[idx + 2] = col[2];
        h[py * n + px] = 0.56;
        r[py * n + px] = col[3];
      }
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = configureTex(new T.CanvasTexture(diff), 1, 1, true);
  return {
    map,
    normalMap: makeNormalFromHeight(h, n, 0.22),
    roughnessMap: makeRoughDataTex(r, n),
  };
}

function createPatinaNoise(): T.DataTexture {
  const n = 256;
  const rng = seededRandom(88123);
  const sum = new Float32Array(n * n);
  for (let oct = 0; oct < 5; oct++) {
    const k = 4 << oct;
    const step = n / k;
    const grid = Float32Array.from({ length: k * k }, () => rng() - 0.5);
    const weight = 0.55 * Math.pow(0.56, oct);
    for (let y = 0; y < n; y++) {
      const y0 = Math.floor(y / step);
      const y1 = (y0 + 1) % k;
      const fy = y / step - y0;
      const sv = fy * fy * (3 - 2 * fy);
      for (let x = 0; x < n; x++) {
        const x0 = Math.floor(x / step);
        const x1 = (x0 + 1) % k;
        const fx = x / step - x0;
        const su = fx * fx * (3 - 2 * fx);
        const a = grid[y0 * k + x0] * (1 - su) + grid[y0 * k + x1] * su;
        const b = grid[y1 * k + x0] * (1 - su) + grid[y1 * k + x1] * su;
        sum[y * n + x] += weight * (a * (1 - sv) + b * sv);
      }
    }
  }
  const data = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const v = Math.max(0, Math.min(255, Math.round((0.5 + sum[i]) * 255)));
    data[i * 4] = v;
    data[i * 4 + 1] = Math.round(rng() * 255);
    data[i * 4 + 2] = Math.max(0, Math.min(255, Math.round((0.5 - sum[i] * 0.7) * 255)));
    data[i * 4 + 3] = 255;
  }
  const tex = new T.DataTexture(data, n, n, T.RGBAFormat);
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

async function buildProceduralTextures() {
  const lawnTex = createLawnTex();
  const whiteTile = createWhiteTileSet();
  const rubberTrack = createRubberTrackPBR();
  const turf = createTurfPBR();
  await yieldTexFrame();
  const court = createCourtPBR();
  const lawn = createLawnPBR(lawnTex);
  const fineConcrete = createFineConcretePBR();
  await yieldTexFrame();
  const weatheredHerringbone = createWeatheredHerringbonePBR();
  const terrazzoAggregate = createTerrazzoAggregatePBR();
  const blackboard = createBlackboardTex();
  const rearBlackboard = createRearBlackboardTex();
  const examPaper = createExamPaperTex();
  const clockFace = createClockFaceTex();
  await yieldTexFrame();
  const campusSigns = ['格物楼', '艺术楼', '安徽省青阳中学'].map((name, i) =>
    makeCanvasTex(
      i === 2 ? 2048 : 1024,
      384,
      (c, w, h) => {
        const random = seededRandom(307 + i);
        const relief = i === 2;
        c.fillStyle = relief ? '#777672' : '#414953';
        c.fillRect(0, 0, w, h);
        // Direct pixel buffer speckle replaces 44k fillRect draw calls per sign (<2ms vs ~400ms).
        const pw = c.canvas.width;
        const ph = c.canvas.height;
        const img = c.getImageData(0, 0, pw, ph);
        const buf = img.data;
        const dots = Math.round(16000 * (pw / w) * (ph / h));
        for (let k = 0; k < dots; k++) {
          const px = Math.floor(random() * pw);
          const py = Math.floor(random() * ph);
          const idx = (py * pw + px) * 4;
          if (random() > 0.5) {
            buf[idx] = Math.min(255, Math.round(buf[idx] * 0.8 + 224 * 0.2));
            buf[idx + 1] = Math.min(255, Math.round(buf[idx + 1] * 0.8 + 213 * 0.2));
            buf[idx + 2] = Math.min(255, Math.round(buf[idx + 2] * 0.8 + 176 * 0.2));
          } else {
            buf[idx] = Math.round(buf[idx] * 0.85 + 38 * 0.15);
            buf[idx + 1] = Math.round(buf[idx + 1] * 0.85 + 37 * 0.15);
            buf[idx + 2] = Math.round(buf[idx + 2] * 0.85 + 35 * 0.15);
          }
        }
        c.putImageData(img, 0, 0);
        if (relief) {
          for (let line = 0; line < 74; line++) {
            c.strokeStyle = line % 2 ? '#aca69e' : '#494740';
            c.beginPath();
            for (let u = 0; u <= w; u += 4) {
              const v =
                385 -
                line * 2.4 -
                72 * Math.cos(0.011 * u + line * 0.008) -
                13 * Math.sin(0.057 * u + line * 0.06) -
                13 * random();
              c.lineTo(u, v + 167 * Math.sin((u / w) * Math.PI));
            }
            c.stroke();
          }
        }
        c.font = 'bold 233px "Kaiti SC","Songti SC",serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.shadowBlur = 4;
        c.shadowOffsetY = 6;
        c.shadowColor = '#191c1f';
        c.fillStyle = relief ? '#e8d0a2' : '#eee7d5';
        c.fillText(name, w / 2, h * 0.52, w * 0.85);
      },
      false,
      isConstrainedTexDevice ? 0.35 : 0.6,
    ),
  );
  await yieldTexFrame();
  const plaques = ['欲戴王冠', '必承其重', ...'层楼终究误少年，自由早晚乱余生。'.replace(/[，。]/g, '')].map(
    createMottoPlaqueTex,
  );
  const notices = [createNotice('通知栏', false), createNotice('高考加油', true), createNotice('考场安排', false)];
  const banners = ['真抓实干  奋力突破', '直面问题  精学细研', '静心备考  全力以赴'].map(createBanner);
  const broadcast = createBroadcast();
  const roomPlates = ['602', '601', '603', '604', '605'].map(createClassPlaqueTex);
  const wingSigns = ['教师办公室', '卫生间'].map(createClassPlaqueTex);
  const bookCovers = createBookCovers();
  await yieldTexFrame();
  const leafCluster = createLeafClusterTex();
  const pavingTex = createPavingTex();
  const patinaNoise = createPatinaNoise();
  return {
    whiteTile,
    rubberTrack,
    turf,
    court,
    lawn,
    fineConcrete,
    weatheredHerringbone,
    terrazzoAggregate,
    blackboard,
    rearBlackboard,
    examPaper,
    clockFace,
    campusSigns,
    plaques,
    notices,
    banners,
    broadcast,
    roomPlates,
    wingSigns,
    bookCovers,
    leafCluster,
    lawnTex,
    pavingTex,
    patinaNoise,
  };
}

export async function loadClassroomTextures(load: LoadTexture = loadWithBoundedConcurrency): Promise<ClassroomTextures> {
  const surface = async (name: string) =>
    configureTex(await load(`${import.meta.env.BASE_URL}classroom/textures/${name}.webp`), 1, 1, true);
  const [
    [
      terrazzo,
      deskWood,
      doorWood,
      plaster,
      exteriorPlaster,
      exteriorBaseConcrete,
      beigeWall,
      officeTile,
      lecternMetal,
      paintedMetal,
      worn,
      asphalt,
      sky,
      weathering,
      soil,
    ],
    procedural,
  ] = await Promise.all([
    Promise.all([
      loadPBR(load, 'terrazzo_tiles', 6.5, 8.2),
      loadPBR(load, 'plywood', 1.2, 1.0),
      loadPBR(load, 'wood_table_worn', 1.5, 1.5),
      loadPBR(load, 'painted_plaster_wall', 4.0, 2.2),
      loadPBR(load, 'white_plaster_rough_02', 5.0, 2.5),
      loadPBR(load, 'dirty_concrete', 4.0, 2.0),
      loadPBR(load, 'beige_wall_001', 4.0, 2.2),
      loadPBR(load, 'floor_tiles_08', 6.0, 6.0),
      loadPBR(load, 'silver_iron_podium', 2.2, 1.1),
      loadPBR(load, 'blue_metal_plate', 2.0, 1.2),
      loadPBR(load, 'concrete_floor_worn_001', 1, 1),
      loadPBR(load, 'asphalt_02', 1, 1),
      Promise.all(['kloofendal_48d_partly_cloudy', 'qwantani_sunrise'].map(surface)),
      surface('weathering'),
      surface('soil'),
    ]),
    buildProceduralTextures(),
  ]);

  return {
    terrazzo,
    deskWood,
    doorWood,
    plaster,
    exteriorPlaster,
    exteriorBaseConcrete,
    beigeWall,
    officeTile,
    lecternMetal,
    paintedMetal,
    worn,
    asphalt,
    sky,
    weathering,
    soil,
    ...procedural,
  };
}
