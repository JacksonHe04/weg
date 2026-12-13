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
  plaster: PBRSet;
  exteriorPlaster: PBRSet;
  whiteTile: PBRSet;
  blackboard: T.CanvasTexture;
  rearBlackboard: T.CanvasTexture;
  examPaper: T.CanvasTexture;
  clockFace: T.CanvasTexture;
  mottoPlaque: T.CanvasTexture;
  classPlaque: T.CanvasTexture;
  bookCovers: T.CanvasTexture[];
  leafCluster: T.CanvasTexture;
  lawnTex: T.CanvasTexture;
  pavingTex: T.CanvasTexture;
  patinaNoise: T.DataTexture;
}

const loader = new T.TextureLoader();

function configureTex(tex: T.Texture, repeatX: number, repeatY: number, isColor: boolean): T.Texture {
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 8;
  tex.colorSpace = isColor ? T.SRGBColorSpace : T.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

async function loadPBR(
  name: string,
  repeatX: number,
  repeatY: number,
  hasNormal = true,
  hasRough = true,
): Promise<PBRSet> {
  const base = `${import.meta.env.BASE_URL}classroom/textures/${name}`;
  const [map, normalMap, roughnessMap] = await Promise.all([
    loader.loadAsync(`${base}_diff.webp`),
    hasNormal ? loader.loadAsync(`${base}_nor.webp`) : Promise.resolve(undefined),
    hasRough ? loader.loadAsync(`${base}_rough.webp`) : Promise.resolve(undefined),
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
): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function createWhiteTileSet(): PBRSet {
  const w = 1024;
  const h = 1024;
  const cols = 4;
  const rows = 5;
  const rng = seededRandom(260602);

  // Diffuse
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const dctx = diffCanvas.getContext('2d')!;
  dctx.fillStyle = '#c5c2b9'; // subtle warm-grey mortar grout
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
  rctx.fillStyle = 'rgb(218,218,218)'; // matte mortar grout
  rctx.fillRect(0, 0, w, h);

  const tw = w / cols;
  const th = h / rows;
  const grout = 5;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * tw + grout * 0.5;
      const y = r * th + grout * 0.5;
      const bw = tw - grout;
      const bh = th - grout;
      const v = Math.round(237 + (rng() - 0.5) * 9);
      const warm = Math.round((rng() - 0.35) * 4);
      // Glazed white ceramic tile with faint top-bottom light sheen variation
      const grad = dctx.createLinearGradient(x, y, x + bw * 0.3, y + bh);
      grad.addColorStop(0, `rgb(${v + warm},${v},${v - 3})`);
      grad.addColorStop(1, `rgb(${v - 4 + warm},${v - 5},${v - 8})`);
      dctx.fillStyle = grad;
      dctx.fillRect(x, y, bw, bh);

      // Subtle porcelain sheen variation
      const rv = Math.round(38 + rng() * 18); // very glossy ceramic glaze (roughness ~0.16-0.22)
      rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rctx.fillRect(x, y, bw, bh);

      // Beveled edge normals around each tile
      nctx.fillStyle = 'rgb(128,128,255)';
      nctx.fillRect(x + 4, y + 4, bw - 8, bh - 8);
      // Top bevel (+Y normal -> green > 128)
      nctx.fillStyle = 'rgb(128,185,235)';
      nctx.fillRect(x, y, bw, 4);
      // Bottom bevel
      nctx.fillStyle = 'rgb(128,70,235)';
      nctx.fillRect(x, y + bh - 4, bw, 4);
      // Left bevel
      nctx.fillStyle = 'rgb(70,128,235)';
      nctx.fillRect(x, y, 4, bh);
      // Right bevel
      nctx.fillStyle = 'rgb(185,128,235)';
      nctx.fillRect(x + bw - 4, y, 4, bh);
    }
  }

  // Subtle scuffing on glaze
  for (let i = 0; i < 420; i++) {
    const sx = rng() * w;
    const sy = rng() * h;
    const sr = 8 + rng() * 28;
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
  return makeCanvasTex(2048, 768, (ctx, w, h) => {
    const rng = seededRandom(60201);
    // Rich dark Chinese chalkboard green
    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#1e382d');
    bg.addColorStop(0.5, '#193227');
    bg.addColorStop(1, '#1d372b');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Realistic chalk-dust clouds and horizontal eraser strokes
    for (let i = 0; i < 160; i++) {
      const cx = rng() * w;
      const cy = rng() * h;
      const rx = 50 + rng() * 190;
      const ry = 18 + rng() * 55;
      const alpha = 0.014 + rng() * 0.032;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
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
    const bot = ctx.createLinearGradient(0, h - 110, 0, h);
    bot.addColorStop(0, 'rgba(225,232,224,0)');
    bot.addColorStop(1, 'rgba(225,232,224,0.16)');
    ctx.fillStyle = bot;
    ctx.fillRect(0, h - 110, w, 110);

    // Subtle chalk handwriting helper
    const chalk = (text: string, x: number, y: number, size: number, color = 'rgba(239,243,238,0.82)') => {
      ctx.font = `${size}px "Kaiti SC", "STKaiti", "PingFang SC", serif`;
      ctx.fillStyle = color;
      ctx.fillText(text, x, y);
    };

    // Left panel: High school math (导数与函数单调性)
    chalk('§3.2  导数与函数极值', 72, 108, 42, 'rgba(248,244,218,0.9)');
    ctx.strokeStyle = 'rgba(245,235,190,0.45)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(68, 124);
    ctx.lineTo(495, 124);
    ctx.stroke();

    chalk('例1：已知 f(x) = x³ - 3x² + a', 76, 192, 34);
    chalk('解： f\'(x) = 3x² - 6x = 3x(x - 2)', 76, 256, 33);
    chalk('令 f\'(x) = 0，得 x₁ = 0，x₂ = 2', 76, 318, 32);
    chalk('当 x ∈ (-∞, 0) ∪ (2, +∞)，f\'(x) > 0  ↗', 76, 384, 30, 'rgba(232,240,234,0.78)');
    chalk('当 x ∈ (0, 2)，f\'(x) < 0  ↘', 76, 442, 30, 'rgba(232,240,234,0.78)');
    chalk('∴ 极大值 f(0) = a，极小值 f(2) = a - 4', 76, 512, 31, 'rgba(255,220,165,0.84)');

    // Coordinate sketch below
    ctx.strokeStyle = 'rgba(235,242,236,0.65)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(110, 648);
    ctx.lineTo(480, 648);
    ctx.moveTo(220, 705);
    ctx.lineTo(220, 558);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,228,150,0.8)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(140, 695);
    ctx.bezierCurveTo(185, 575, 245, 575, 290, 642);
    ctx.bezierCurveTo(335, 695, 385, 675, 445, 566);
    ctx.stroke();
    chalk('O', 196, 676, 24);
    chalk('2', 330, 676, 24);
    chalk('x', 488, 656, 24);
    chalk('y', 230, 568, 24);

    // Right panel: Homework + Duty roster + Countdown
    chalk('今日作业：', 1425, 112, 38, 'rgba(255,232,175,0.88)');
    chalk('1. 数学：五三 P.84 1~8', 1430, 178, 30);
    chalk('2. 物理：动量守恒卷（明天交）', 1430, 234, 30);
    chalk('3. 英语：完形填空两篇', 1430, 290, 30);

    // Vertical divider
    ctx.strokeStyle = 'rgba(230,238,230,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(1425, 340);
    ctx.lineTo(1960, 340);
    ctx.stroke();

    chalk('值日生：陈默  林知夏', 1430, 412, 30, 'rgba(220,238,228,0.78)');
    chalk('5月18日 · 星期四', 1430, 468, 28, 'rgba(220,238,228,0.7)');

    // Countdown box at bottom right
    ctx.strokeStyle = 'rgba(245,155,135,0.68)';
    ctx.lineWidth = 3;
    ctx.strokeRect(1445, 526, 480, 150);
    chalk('距 高 考', 1485, 594, 34, 'rgba(255,212,188,0.86)');
    chalk('20 天', 1685, 628, 72, 'rgba(255,172,140,0.92)');
  });
}

function createRearBlackboardTex(): T.CanvasTexture {
  return makeCanvasTex(1024, 512, (ctx, w, h) => {
    const rng = seededRandom(60209);
    ctx.fillStyle = '#1b352a';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(220,232,224,${0.015 + rng() * 0.025})`;
      ctx.fillRect(rng() * w, rng() * h, 40 + rng() * 140, 12 + rng() * 40);
    }
    // Decorative chalk border
    ctx.strokeStyle = 'rgba(250,224,155,0.52)';
    ctx.lineWidth = 5;
    ctx.strokeRect(24, 24, w - 48, h - 48);
    ctx.font = 'bold 58px "Kaiti SC", "STKaiti", "PingFang SC", serif';
    ctx.fillStyle = 'rgba(255,235,172,0.88)';
    ctx.textAlign = 'center';
    ctx.fillText('青 春 无 悔  ·  冲 刺 六 月', w * 0.5, 118);

    ctx.textAlign = 'left';
    ctx.font = '26px "Kaiti SC", "PingFang SC", serif';
    ctx.fillStyle = 'rgba(232,242,236,0.78)';
    const lines = [
      '少年应有鸿鹄志，当骑骏马踏平川。',
      '每一张写满演算的草稿纸，',
      '都在把未来的门轻轻推开。',
    ];
    lines.forEach((line, idx) => ctx.fillText(line, 86, 210 + idx * 54));

    ctx.fillStyle = 'rgba(170,225,245,0.74)';
    ctx.fillText('—— 高三（2）班 宣委组', 580, 420);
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
    ctx.fillText('2020届高三第二次模拟考试', 278, 86);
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
      '解：(1) f\'(x) = eˣ - a',
      '① 当 a ≤ 0 时，f\'(x) > 0 恒成立，',
      '   f(x) 在 R 上单调递增。',
      '② 当 a > 0 时，令 f\'(x) = 0 得 x = ln a',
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

function createMottoPlaqueTex(): T.CanvasTexture {
  return makeCanvasTex(1024, 240, (ctx, w, h) => {
    ctx.fillStyle = '#f5f1e6';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#a92a24';
    ctx.lineWidth = 14;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.strokeStyle = '#c84a3d';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, w - 48, h - 48);

    ctx.fillStyle = '#a82620';
    ctx.font = 'bold 88px "Kaiti SC", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('自 信   自 立   自 律   自 强', w * 0.5, h * 0.53);
  });
}

function createClassPlaqueTex(): T.CanvasTexture {
  return makeCanvasTex(512, 192, (ctx, w, h) => {
    ctx.fillStyle = '#1b4776';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d7c49e';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = '#f5f2ea';
    ctx.textAlign = 'center';
    ctx.font = 'bold 54px "PingFang SC", "Noto Sans SC", sans-serif';
    ctx.fillText('高三（2）班', w * 0.5, 92);
    ctx.font = '600 28px -apple-system, sans-serif';
    ctx.fillStyle = '#dfd0b0';
    ctx.fillText('ROOM 602 · 1F', w * 0.5, 148);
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
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = seededRandom(7731);
    ctx.clearRect(0, 0, w, h);
    // Fine twig lines
    ctx.strokeStyle = '#3f3626';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, h * 0.94);
    ctx.quadraticCurveTo(w * 0.48, h * 0.52, w * 0.52, h * 0.12);
    ctx.stroke();

    // Lush camphor/osmanthus leaf cluster
    for (let i = 0; i < 68; i++) {
      const angle = rng() * Math.PI * 2;
      const dist = Math.pow(rng(), 0.65) * w * 0.41;
      const lx = w * 0.5 + Math.cos(angle) * dist;
      const ly = h * 0.5 + Math.sin(angle) * dist;
      const rot = angle + (rng() - 0.5) * 1.1;
      const len = 26 + rng() * 34;
      const wid = len * (0.34 + rng() * 0.16);
      const bright = 0.6 + rng() * 0.45;
      const r = Math.round(52 * bright + rng() * 24);
      const g = Math.round(98 * bright + rng() * 36);
      const b = Math.round(36 * bright + rng() * 14);

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
      ctx.fill();
      ctx.strokeStyle = `rgba(180,210,120,0.22)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(-len * 0.4, 0);
      ctx.lineTo(len * 0.4, 0);
      ctx.stroke();
      ctx.restore();
    }
  });
}

function createLawnTex(): T.CanvasTexture {
  const tex = makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rng = seededRandom(55123);
      ctx.fillStyle = '#4e713c';
      ctx.fillRect(0, 0, w, h);
      // Organic dappled sunlit & shaded grass patches
      for (let i = 0; i < 220; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const r = 18 + rng() * 58;
        const bright = rng() > 0.45;
        ctx.fillStyle = bright
          ? `rgba(112, 146, 72, ${0.06 + rng() * 0.12})`
          : `rgba(38, 62, 30, ${0.06 + rng() * 0.12})`;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // Fine grass blade strokes
      for (let i = 0; i < 2800; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const len = 4 + rng() * 8;
        const ang = (rng() - 0.5) * 0.8;
        const g = Math.round(92 + rng() * 54);
        ctx.strokeStyle = `rgba(${Math.round(g * 0.68)},${g},${Math.round(g * 0.44)},0.45)`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + Math.sin(ang) * len, y - Math.cos(ang) * len);
        ctx.stroke();
      }
    },
    true,
  );
  tex.repeat.set(22, 22);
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
  tex.repeat.set(4, 24);
  return tex;
}

/**
 * Tileable multi-octave weathering/patina DataTexture used by world-space shaders
 * for subtle floor scuffs, desk edge wear, and wall micro-variation.
 */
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

export async function loadClassroomTextures(): Promise<ClassroomTextures> {
  const [terrazzo, deskWood, doorWood, plaster, exteriorPlaster] = await Promise.all([
    loadPBR('terrazzo_tiles', 6.5, 8.2),
    loadPBR('plywood', 1.2, 1.0),
    loadPBR('wood_table_worn', 1.0, 2.0),
    loadPBR('painted_plaster_wall', 4.0, 2.2),
    loadPBR('beige_wall_001', 6.0, 3.0),
  ]);

  return {
    terrazzo,
    deskWood,
    doorWood,
    plaster,
    exteriorPlaster,
    whiteTile: createWhiteTileSet(),
    blackboard: createBlackboardTex(),
    rearBlackboard: createRearBlackboardTex(),
    examPaper: createExamPaperTex(),
    clockFace: createClockFaceTex(),
    mottoPlaque: createMottoPlaqueTex(),
    classPlaque: createClassPlaqueTex(),
    bookCovers: createBookCovers(),
    leafCluster: createLeafClusterTex(),
    lawnTex: createLawnTex(),
    pavingTex: createPavingTex(),
    patinaNoise: createPatinaNoise(),
  };
}
