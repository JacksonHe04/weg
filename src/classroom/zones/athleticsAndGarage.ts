import * as T from 'three';
import { CAMPUS_PERIMETER, SPORTS_COMPLEX, UNDERGROUND_GARAGE } from '../campusPlan';
import type { CampusZoneContext } from '../../worlds/school/campus/zoneContext';
import { mountExtraCampusInteriorVisuals } from '../buildingInteriors';
import { addBox, addCollider3D, addCylinder, addObstacle, addRod, makePaint, seededRandom } from '../parts';
import { edges, grade, locate, siteLevel } from '../site';
import { plan } from '../plan';

function makeCanvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeat = false,
): T.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  draw(ctx, w, h);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = T.RepeatWrapping;
    tex.wrapT = T.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

function createChainLinkTexture(alphaColor = '#66717b'): T.CanvasTexture {
  return makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = alphaColor;
      ctx.lineWidth = 1.1;
      const step = 42.66;
      for (let x = -h; x < w + h; x += step) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + h, h);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(x + h, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(225,232,238,0.28)';
      ctx.lineWidth = 0.9;
      for (let x = -h; x < w + h; x += step) {
        ctx.beginPath();
        ctx.moveTo(x - 1, 0);
        ctx.lineTo(x + h - 1, h);
        ctx.stroke();
      }
    },
    true,
  );
}

function createFootballNetTexture(): T.CanvasTexture {
  return makeCanvasTex(
    128,
    128,
    (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(246,248,250,0.92)';
      ctx.lineWidth = 2.3;
      const step = 21.33;
      for (let i = 0; i <= w + 1; i += step) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, h);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(w, i);
        ctx.stroke();
      }
    },
    true,
  );
}

function createGrandstandTileTexture(): T.CanvasTexture {
  return makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rng = seededRandom(109112);
      ctx.fillStyle = '#5a6067';
      ctx.fillRect(0, 0, w, h);
      const cols = 4;
      const rows = 4;
      const cw = w / cols;
      const ch = h / rows;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const shade = 96 + Math.round((rng() - 0.5) * 14);
          ctx.fillStyle = `rgb(${shade - 2},${shade + 1},${shade + 5})`;
          ctx.fillRect(c * cw + 3, r * ch + 3, cw - 6, ch - 6);
        }
      }
      // Mineral blotches & subtle vertical rain-wash streaks
      for (let i = 0; i < 1800; i++) {
        ctx.fillStyle = rng() > 0.52 ? 'rgba(195,202,210,0.06)' : 'rgba(16,20,24,0.11)';
        ctx.fillRect(rng() * w, rng() * h, 3 + rng() * 6, 3 + rng() * 5);
      }
      for (let s = 0; s < 36; s++) {
        const sx = rng() * w;
        const sy = rng() * h * 0.65;
        const sh = 40 + rng() * 140;
        ctx.fillStyle = 'rgba(18,22,26,0.10)';
        ctx.fillRect(sx, sy, 3 + rng() * 8, sh);
      }
      // Subtle chipped light-grey plaster repair patch (#109 right wall detail)
      ctx.fillStyle = 'rgba(180,178,170,0.34)';
      ctx.beginPath();
      ctx.ellipse(w * 0.64, h * 0.36, 10, 6, -0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#171b20';
      ctx.lineWidth = 7;
      for (let c = 0; c <= cols; c++) {
        ctx.beginPath();
        ctx.moveTo(c * cw, 0);
        ctx.lineTo(c * cw, h);
        ctx.stroke();
      }
      for (let r = 0; r <= rows; r++) {
        ctx.beginPath();
        ctx.moveTo(0, r * ch);
        ctx.lineTo(w, r * ch);
        ctx.stroke();
      }
    },
    true,
  );
}

function createWeatheredApronTexture(): T.CanvasTexture {
  return makeCanvasTex(
    512,
    512,
    (ctx, w, h) => {
      const rng = seededRandom(10988);
      ctx.fillStyle = '#3b3e42';
      ctx.fillRect(0, 0, w, h);
      // Irregular pale-grey weathered/efflorescent concrete patches (#109 foreground apron)
      for (let i = 0; i < 48; i++) {
        const cx = rng() * w;
        const cy = rng() * h;
        const rx = 16 + rng() * 62;
        const ry = 12 + rng() * 40;
        const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, Math.max(rx, ry));
        const pale = rng() > 0.42;
        grad.addColorStop(0, pale ? 'rgba(108,111,115,0.44)' : 'rgba(32,34,37,0.48)');
        grad.addColorStop(1, 'rgba(59,62,66,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(cx, cy, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
      for (let i = 0; i < 2400; i++) {
        ctx.fillStyle = rng() > 0.5 ? 'rgba(165,168,172,0.065)' : 'rgba(18,20,22,0.105)';
        ctx.fillRect(rng() * w, rng() * h, 2.5 + rng() * 4.5, 2.5 + rng() * 4.5);
      }
    },
    true,
  );
}

function createManholeTexture(): T.CanvasTexture {
  return makeCanvasTex(256, 256, (ctx, w, h) => {
    const rng = seededRandom(10977);
    ctx.fillStyle = '#3c4044';
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(130,134,138,0.12)' : 'rgba(20,22,24,0.16)';
      ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 3, 2 + rng() * 3);
    }
    const cx = w * 0.5;
    const cy = h * 0.5;
    for (const r of [112, 92, 66, 38]) {
      ctx.strokeStyle = '#26282b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(92,96,100,0.45)';
    ctx.lineWidth = 3;
    for (let a = 0; a < 12; a++) {
      const ang = (a / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * 42, cy + Math.sin(ang) * 42);
      ctx.lineTo(cx + Math.cos(ang) * 88, cy + Math.sin(ang) * 88);
      ctx.stroke();
    }
  });
}

function createDreamSignTexture(): T.CanvasTexture {
  return makeCanvasTex(512, 512, (ctx, w, h) => {
    const rng = seededRandom(4343);
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#5a2928');
    grad.addColorStop(0.5, '#6d3432');
    grad.addColorStop(1, '#582726');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Subtle vertical composite panel seams
    ctx.strokeStyle = 'rgba(24,10,10,0.24)';
    ctx.lineWidth = 3;
    for (let x = 128; x < w; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let i = 0; i < 2000; i++) {
      ctx.fillStyle = rng() > 0.5 ? 'rgba(255,244,230,0.03)' : 'rgba(20,8,8,0.03)';
      ctx.fillRect(rng() * w, rng() * h, 2 + rng() * 3, 2 + rng() * 3);
    }
    ctx.strokeStyle = '#3c1816';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.48)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetX = 5;
    ctx.shadowOffsetY = 7;
    ctx.fillStyle = '#e5e1d9';
    ctx.font = 'bold 310px "Kaiti SC", "STKaiti", "Songti SC", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('梦', w * 0.5, h * 0.54);
    ctx.restore();
  });
}

function createValuesBulletinTexture(): T.CanvasTexture {
  return makeCanvasTex(512, 384, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#c8d7de');
    g.addColorStop(0.5, '#dcd6c4');
    g.addColorStop(1, '#bccfd9');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#a89660';
    ctx.fillRect(16, 16, w - 32, 58);
    ctx.fillStyle = '#f2ead2';
    ctx.font = 'bold 28px "Songti SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('社会主义核心价值观', w * 0.5, 45);
    ctx.fillStyle = '#736843';
    ctx.font = 'bold 26px "Kaiti SC", serif';
    const rows = ['富强  民主  文明  和谐', '自由  平等  公正  法治', '爱国  敬业  诚信  友善'];
    rows.forEach((line, i) => {
      ctx.fillText(line, w * 0.5, 138 + i * 74);
    });
    ctx.strokeStyle = '#adb4b8';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
  });
}

function createHydrantTexture(): T.CanvasTexture {
  return makeCanvasTex(256, 512, (ctx, w, h) => {
    ctx.fillStyle = '#bd2b24';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#e5e2dc';
    ctx.lineWidth = 12;
    ctx.strokeRect(6, 6, w - 12, h - 12);
    // Upper recessed glass window showing coiled red fire hose reel
    ctx.fillStyle = '#2b2020';
    ctx.fillRect(26, 28, w - 52, 260);
    ctx.fillStyle = '#c83e2b';
    ctx.beginPath();
    ctx.arc(w * 0.5, 128, 66, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#8b2317';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(w * 0.5, 128, 42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#d4c8b4';
    ctx.fillRect(w * 0.5 - 20, 215, 40, 56);
    // Lower red panel with yellow/white signage
    ctx.fillStyle = '#cc2c22';
    ctx.fillRect(22, 308, w - 44, 178);
    ctx.fillStyle = '#f8e68c';
    ctx.font = 'bold 40px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('消 火 栓', w * 0.5, 362);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 20px "PingFang SC", sans-serif';
    ctx.fillText('使用方法', w * 0.5, 402);
    ctx.fillRect(36, 420, w - 72, 46);
    ctx.fillStyle = '#b4251e';
    ctx.font = '15px "PingFang SC", sans-serif';
    ctx.fillText('1.打开箱门  2.接水带', w * 0.5, 449);
  });
}

function addMeshPanel(
  parent: T.Object3D,
  mat: T.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  rotY: number,
  repeatU: number,
  repeatV: number,
): T.Mesh {
  const geo = new T.PlaneGeometry(w, h);
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * repeatU, uv.getY(i) * repeatV);
  }
  const m = new T.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.y = rotY;
  m.castShadow = false;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * Zone D: Athletics track & football pitch, west grandstand + north concrete apron/columns (#109/#129),
 * athletics east/south gates (#077/#103), E-W north basketball (green/blue) + ping-pong (red) (#103/#043),
 * south basketball + 2 side-by-side badminton courts (#043), north perimeter wall (#129),
 * and SE 2:1 scooter shed + car ramp + glass switchback stair house + underground garage (#018/#027/#044/#085/#138).
 */
export function buildAthleticsAndGarageZone(ctx: CampusZoneContext): void {
  const { group: g, tex, pal, placeAtPlan, strip, patch, buildRoundedRectOutline, makePlaqueTexture } = ctx;
  const {
    wallStucco: wall,
    wallWarmStone: warmStone,
    wallDampBase: dampBase,
    wallGateRed: gateRed,
    paving,
    asphalt,
    cement,
    trackRed,
    turfLight,
    lineWhite,
    lineYellow,
    canopyWhite,
    courtApron,
    tableBlue,
    flagRed,
    rock,
    coping,
    slate,
    mullion,
    fenceIron,
    pale,
  } = pal;

  // Shared Zone D procedural materials (batched efficiently by material UUID)
  const chainLinkTex = createChainLinkTexture('#64707a');
  const chainLinkMat = new T.MeshStandardMaterial({
    map: chainLinkTex,
    transparent: true,
    opacity: 0.68,
    alphaTest: 0.24,
    roughness: 0.62,
    metalness: 0.32,
    side: T.DoubleSide,
  });
  const eastChainLinkTex = createChainLinkTexture('#282d34');
  const eastChainLinkMat = new T.MeshStandardMaterial({
    map: eastChainLinkTex,
    transparent: true,
    opacity: 0.86,
    alphaTest: 0.2,
    roughness: 0.72,
    metalness: 0.2,
    side: T.DoubleSide,
  });
  const northWallWhite = makePaint(0xefede6, 0.88, 0.0);
  const northWallPier = makePaint(0xe4e1d9, 0.88, 0.0);
  const photiniaGreen = makePaint(0x2d4628, 0.92, 0.0);
  const photiniaRedTip = makePaint(0x5b302b, 0.9, 0.0);
  const footballNetTex = createFootballNetTexture();
  const footballNetMat = new T.MeshStandardMaterial({
    map: footballNetTex,
    alphaTest: 0.38,
    roughness: 0.85,
    metalness: 0.0,
    side: T.DoubleSide,
  });

  const courtSageGreen = makePaint(0x64b392, 0.89, 0.0, { finish: 'sport-acrylic' });
  const courtBlueBorder = makePaint(0x6daae0, 0.89, 0.0, { finish: 'sport-acrylic' });
  const northCourtApronMat = makePaint(0xb27a6d, 0.92, 0.0, { finish: 'sport-acrylic' });
  const hoopGreenMat = makePaint(0x2e8050, 0.62, 0.14);
  const autumnGrassTex = makeCanvasTex(
    256,
    256,
    (ctx, w, h) => {
      const rng = seededRandom(4399);
      ctx.fillStyle = '#6b7036';
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 2200; i++) {
        const x = rng() * w;
        const y = rng() * h;
        const shade = rng();
        ctx.fillStyle =
          shade < 0.35
            ? 'rgba(72,78,34,0.48)'
            : shade < 0.72
              ? 'rgba(134,132,68,0.44)'
              : 'rgba(176,162,96,0.36)';
        ctx.fillRect(x, y, 2 + rng() * 3.5, 2 + rng() * 2.5);
      }
      for (let i = 0; i < 1100; i++) {
        const x = rng() * w;
        const y = rng() * h;
        ctx.strokeStyle = rng() > 0.45 ? 'rgba(62,68,28,0.45)' : 'rgba(178,166,98,0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x + (rng() - 0.5) * 4, y - 3 - rng() * 5);
        ctx.stroke();
      }
    },
    true,
  );
  const fenceLawnMat = new T.MeshStandardMaterial({
    map: autumnGrassTex,
    normalMap: tex.turf.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughness: 0.97,
    metalness: 0.0,
  });
  const rimOrangeMat = makePaint(0xd85522, 0.54, 0.25);
  const backboardGlassMat = new T.MeshStandardMaterial({
    color: 0xd9eef7,
    roughness: 0.15,
    metalness: 0.18,
    transparent: true,
    opacity: 0.46,
    side: T.DoubleSide,
  });
  const floodlightPoleMat = makePaint(0xdce0e2, 0.56, 0.25);
  const floodlightHeadMat = new T.MeshStandardMaterial({
    color: 0x2a2f35,
    emissive: new T.Color(0xfff5e0),
    emissiveIntensity: 0.22,
    roughness: 0.45,
    metalness: 0.35,
  });
  const stainlessMat = makePaint(0xc8cdd1, 0.32, 0.72);
  const whitewashMat = makePaint(0xe8e5dd, 0.92, 0.0);
  const trunkMat = makePaint(0x675b4e, 0.94, 0.0);
  const hedgeMat = makePaint(0x2d4a2b, 0.94, 0.0);
  const leafCardMat = new T.MeshStandardMaterial({
    map: tex.leafCluster,
    alphaTest: 0.45,
    roughness: 0.78,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  const turfDarkMat = new T.MeshStandardMaterial({
    color: 0x4b7c44,
    map: tex.turf.map,
    normalMap: tex.turf.normalMap,
    normalScale: new T.Vector2(0.55, 0.55),
    roughnessMap: tex.turf.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
  });
  const turfStripeMat = new T.MeshStandardMaterial({
    color: 0x6ba05c,
    map: tex.turf.map,
    normalMap: tex.turf.normalMap,
    normalScale: new T.Vector2(0.55, 0.55),
    roughnessMap: tex.turf.roughnessMap,
    roughness: 0.96,
    metalness: 0.0,
  });
  const tentRedMat = makePaint(0xb92c27, 0.78, 0.04, { side: T.DoubleSide });
  const mottoBoardMat = new T.MeshStandardMaterial({
    map: makePlaqueTexture('团结拼搏  奋勇争先', { bg: '#722823', fg: '#f4e8cd', border: '#c9a66b', fontSize: 64 }),
    roughness: 0.76,
    metalness: 0.04,
  });
  const mottoBoardMat2 = new T.MeshStandardMaterial({
    map: makePlaqueTexture('强身健体  逐梦青春', { bg: '#722823', fg: '#f4e8cd', border: '#c9a66b', fontSize: 64 }),
    roughness: 0.76,
    metalness: 0.04,
  });
  const dreamSignMat = new T.MeshStandardMaterial({
    map: createDreamSignTexture(),
    roughness: 0.72,
    metalness: 0.06,
  });
  const valuesBulletinMat = new T.MeshStandardMaterial({
    map: createValuesBulletinTexture(),
    roughness: 0.38,
    metalness: 0.08,
  });
  const grandstandTileMat = new T.MeshStandardMaterial({
    map: createGrandstandTileTexture(),
    normalMap: tex.exteriorBaseConcrete.normalMap,
    normalScale: new T.Vector2(0.32, 0.32),
    roughness: 0.9,
    metalness: 0.03,
  });
  const northApronConcreteMat = new T.MeshStandardMaterial({
    map: createWeatheredApronTexture(),
    normalMap: tex.worn.normalMap,
    normalScale: new T.Vector2(0.42, 0.42),
    roughness: 0.94,
    metalness: 0.01,
  });
  const manholeIronMat = new T.MeshStandardMaterial({
    map: createManholeTexture(),
    roughness: 0.84,
    metalness: 0.24,
  });
  const darkHedgeMat = makePaint(0x141e11, 0.96, 0.0);
  const silTwigMat = makePaint(0x120f0d, 0.96, 0.0);
  const silLeafMat = new T.MeshStandardMaterial({
    map: tex.leafCluster,
    color: 0x11170e,
    alphaTest: 0.44,
    roughness: 0.96,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  const seatYellowMat = makePaint(0xd5a432, 0.74, 0.04);
  const seatBlueMat = makePaint(0x2d68a2, 0.74, 0.04);

  const silTwigMatrices: T.Matrix4[] = [];
  const silLeafMatrices: T.Matrix4[] = [];
  const silDummy = new T.Object3D();
  const silUp = new T.Vector3(0, 1, 0);
  const silA = new T.Vector3();
  const silB = new T.Vector3();
  const silDir = new T.Vector3();
  const silMid = new T.Vector3();
  const silQuat = new T.Quaternion();
  const silScale = new T.Vector3();

  const pushSilTwig = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, rad: number) => {
    silA.set(ax, ay, az);
    silB.set(bx, by, bz);
    silDir.subVectors(silB, silA);
    const len = silDir.length();
    if (len < 0.02) return;
    silMid.addVectors(silA, silB).multiplyScalar(0.5);
    silQuat.setFromUnitVectors(silUp, silDir.normalize());
    silScale.set(rad, len, rad);
    silTwigMatrices.push(new T.Matrix4().compose(silMid, silQuat, silScale));
  };

  const addSilhouetteTree = (e: number, v: number, scale = 1.0, seed = 1030) => {
    const [wx, wz] = locate([e, v]);
    const rng = seededRandom(seed);
    const trunkH = (2.25 + rng() * 0.45) * scale;
    pushSilTwig(wx, grade, wz, wx, grade + trunkH, wz, 0.12 * scale);
    const addTwig = (x: number, y: number, z: number, dx: number, dy: number, dz: number, len: number, rad: number, depth: number) => {
      const nx = x + dx * len;
      const ny = y + dy * len;
      const nz = z + dz * len;
      pushSilTwig(x, y, z, nx, ny, nz, rad);
      if (depth <= 0) {
        for (let k = 0; k < 4; k++) {
          silDummy.position.set(
            nx + (rng() - 0.5) * 0.52 * scale,
            ny + (rng() - 0.5) * 0.42 * scale,
            nz + (rng() - 0.5) * 0.52 * scale,
          );
          silDummy.rotation.set((rng() - 0.5) * 1.3, rng() * Math.PI, rng() * Math.PI * 2);
          silDummy.scale.set(1.05 * scale, 0.92 * scale, 1);
          silDummy.updateMatrix();
          silLeafMatrices.push(silDummy.matrix.clone());
        }
        return;
      }
      const nChild = depth === 2 ? 3 : 2;
      for (let c = 0; c < nChild; c++) {
        const yaw = (c - (nChild - 1) * 0.5) * 0.78 + (rng() - 0.5) * 0.45;
        const cosY = Math.cos(yaw);
        const sinY = Math.sin(yaw);
        const rx = dx * cosY - dz * sinY;
        const rz = dx * sinY + dz * cosY;
        const nLen = Math.hypot(rx, dy + 0.32, rz) || 1;
        addTwig(nx, ny, nz, rx / nLen, (dy + 0.32) / nLen, rz / nLen, len * (0.68 + rng() * 0.14), rad * 0.62, depth - 1);
      }
    };
    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + rng() * 0.45;
      const spread = 0.68 + rng() * 0.28;
      const dy = 0.58 + rng() * 0.25;
      const nLen = Math.hypot(Math.cos(ang) * spread, dy, Math.sin(ang) * spread);
      addTwig(
        wx,
        grade + trunkH * 0.85,
        wz,
        (Math.cos(ang) * spread) / nLen,
        dy / nLen,
        (Math.sin(ang) * spread) / nLen,
        1.18 * scale,
        0.042 * scale,
        2,
      );
    }
  };

  const addZoneTree = (e: number, v: number, scale = 1.0, whitewashed = false, seed = 101) => {
    const [wx, wz] = locate([e, v]);
    const rng = seededRandom(seed);
    const trunkH = (2.6 + rng() * 0.7) * scale;
    if (whitewashed) {
      addCylinder(g, whitewashMat, wx, grade + 0.62, wz, 0.16 * scale, 0.2 * scale, 1.24, 9);
      addCylinder(g, trunkMat, wx, grade + 1.24 + (trunkH - 1.24) * 0.5, wz, 0.1 * scale, 0.16 * scale, trunkH - 1.24, 9);
    } else {
      addCylinder(g, trunkMat, wx, grade + trunkH * 0.5, wz, 0.1 * scale, 0.18 * scale, trunkH, 9);
    }
    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + rng() * 0.4;
      const bx = wx + Math.cos(ang) * 0.85 * scale;
      const bz = wz + Math.sin(ang) * 0.85 * scale;
      addRod(g, trunkMat, wx, grade + trunkH * 0.78, wz, bx, grade + trunkH + 0.75 * scale, bz, 0.05 * scale, 6);
    }
    const crownY = grade + trunkH + 1.15 * scale;
    for (let i = 0; i < 16; i++) {
      const golden = i * 2.39996323;
      const u = (i + 0.5) / 16;
      const elev = (u - 0.45) * 1.8;
      const rad = (0.4 + Math.sqrt(Math.max(0.1, 1 - elev * elev * 0.5)) * (1.05 + rng() * 0.45)) * scale;
      const card = new T.Mesh(new T.PlaneGeometry(1.7 * scale, 1.55 * scale), leafCardMat);
      card.position.set(wx + Math.cos(golden) * rad, crownY + elev * 1.25 * scale, wz + Math.sin(golden) * rad);
      card.rotation.set((rng() - 0.5) * 1.2, rng() * Math.PI, rng() * Math.PI * 2);
      card.castShadow = true;
      card.receiveShadow = true;
      g.add(card);
    }
  };

  const addHighMastFloodlight = (e: number, v: number, aimE: number, aimV: number, height = 20.5) => {
    const [wx, wz] = locate([e, v]);
    const [ax, az] = locate([aimE, aimV]);
    const yaw = Math.atan2(ax - wx, az - wz);
    const poleGroup = new T.Group();
    poleGroup.position.set(wx, grade, wz);
    poleGroup.rotation.y = yaw;
    addBox(poleGroup, dampBase, 0, 0.36, 0, 0.76, 0.72, 0.76);
    addCylinder(poleGroup, floodlightPoleMat, 0, height * 0.5 + 0.35, 0, 0.095, 0.24, height, 10);
    // Top service crossbar + 3x3 LED floodlight bank tilted down toward field
    addBox(poleGroup, mullion, 0, height + 0.4, 0.18, 2.35, 0.14, 0.22);
    addBox(poleGroup, mullion, 0, height + 1.1, 0.24, 2.25, 1.25, 0.16, 0.22, 0, 0);
    for (let r = -1; r <= 1; r++) {
      for (let c = -1; c <= 1; c++) {
        addBox(poleGroup, floodlightHeadMat, c * 0.68, height + 1.1 + r * 0.38, 0.34, 0.5, 0.28, 0.12, 0.22, 0, 0);
      }
    }
    addObstacle(wx, wz, 0.78, 0.78, 'stadium-floodlight');
    g.add(poleGroup);
  };

  const addCourtFloodlightPole = (e: number, v: number, aimE: number, aimV: number, height = 8.4) => {
    const [wx, wz] = locate([e, v]);
    const [ax, az] = locate([aimE, aimV]);
    const yaw = Math.atan2(ax - wx, az - wz);
    const pg = new T.Group();
    pg.position.set(wx, grade, wz);
    pg.rotation.y = yaw;
    addCylinder(pg, floodlightPoleMat, 0, height * 0.5, 0, 0.06, 0.11, height, 8);
    addBox(pg, mullion, 0, height, 0.18, 1.15, 0.09, 0.12);
    for (const sx of [-0.36, 0.36]) {
      addBox(pg, floodlightHeadMat, sx, height + 0.12, 0.3, 0.42, 0.26, 0.14, 0.28, 0, 0);
    }
    g.add(pg);
  };

  const addSmallFootballGoal = (e: number, v: number, deg: number, gw = 4.0, gh = 1.95, gd = 1.35) => {
    const gg = placeAtPlan(e, v, deg, grade + 0.025);
    // Front posts + crossbar + rear ground bar + angled side supports
    for (const s of [-1, 1]) {
      addCylinder(gg, lineWhite, 0, gh * 0.5, s * (gw * 0.5), 0.042, 0.042, gh, 8);
      addRod(gg, lineWhite, 0, gh, s * (gw * 0.5), -gd * 0.65, gh * 0.88, s * (gw * 0.5), 0.032, 6);
      addRod(gg, lineWhite, -gd * 0.65, gh * 0.88, s * (gw * 0.5), -gd, 0.04, s * (gw * 0.5), 0.032, 6);
      addRod(gg, lineWhite, 0, 0.04, s * (gw * 0.5), -gd, 0.04, s * (gw * 0.5), 0.032, 6);
    }
    addCylinder(gg, lineWhite, 0, gh, 0, 0.042, 0.042, gw + 0.08, 8, Math.PI * 0.5, 0, 0);
    addCylinder(gg, lineWhite, -gd * 0.65, gh * 0.88, 0, 0.03, 0.03, gw + 0.06, 6, Math.PI * 0.5, 0, 0);
    addCylinder(gg, lineWhite, -gd, 0.04, 0, 0.032, 0.032, gw + 0.06, 6, Math.PI * 0.5, 0, 0);
    // Visible white mesh netting (rear, top, and both sides)
    addMeshPanel(gg, footballNetMat, -gd * 0.84, gh * 0.45, 0, gw, gh * 0.94, Math.PI * 0.5, 10, 5);
    const topGeo = new T.PlaneGeometry(gd * 0.72, gw);
    const tuv = topGeo.attributes.uv;
    for (let i = 0; i < tuv.count; i++) tuv.setXY(i, tuv.getX(i) * 3, tuv.getY(i) * 10);
    const topNet = new T.Mesh(topGeo, footballNetMat);
    topNet.position.set(-gd * 0.34, gh * 0.94, 0);
    topNet.rotation.x = Math.PI * 0.5;
    topNet.rotation.y = 0.14;
    gg.add(topNet);
    for (const s of [-1, 1]) {
      addMeshPanel(gg, footballNetMat, -gd * 0.48, gh * 0.47, s * (gw * 0.5), gd * 0.94, gh * 0.9, 0, 4, 5);
    }
  };

  const buildBasketballCourt = (
    parent: T.Group,
    cx: number,
    cz: number,
    lengthX: number,
    widthZ: number,
    outerWidthZ = widthZ,
  ) => {
    // Blue outer border apron + sage-green inner playing rectangle (#043)
    addBox(parent, courtBlueBorder, cx, 0.014, cz, lengthX, 0.014, outerWidthZ);
    addBox(parent, courtSageGreen, cx, 0.02, cz, lengthX - 1.2, 0.012, widthZ - 1.2);
    // Outer boundary & center line
    addBox(parent, lineWhite, cx - lengthX * 0.5 + 0.6, 0.029, cz, 0.1, 0.008, widthZ - 1.2);
    addBox(parent, lineWhite, cx + lengthX * 0.5 - 0.6, 0.029, cz, 0.1, 0.008, widthZ - 1.2);
    addBox(parent, lineWhite, cx, 0.029, cz - widthZ * 0.5 + 0.6, lengthX - 1.2, 0.008, 0.1);
    addBox(parent, lineWhite, cx, 0.029, cz + widthZ * 0.5 - 0.6, lengthX - 1.2, 0.008, 0.1);
    addBox(parent, lineWhite, cx, 0.029, cz, 0.1, 0.008, widthZ - 1.2);
    // Center jump circle
    const cSegs = 20;
    for (let i = 0; i < cSegs; i++) {
      const a0 = (i / cSegs) * Math.PI * 2;
      const a1 = ((i + 1) / cSegs) * Math.PI * 2;
      const r = 1.8;
      addRod(parent, lineWhite, cx + Math.cos(a0) * r, 0.03, cz + Math.sin(a0) * r, cx + Math.cos(a1) * r, 0.03, cz + Math.sin(a1) * r, 0.045, 4);
    }
    for (const end of [-1, 1]) {
      const baseX = cx + end * (lengthX * 0.5 - 0.6);
      const kx = baseX - end * 2.9;
      addBox(parent, lineWhite, baseX - end * 5.8, 0.029, cz, 0.1, 0.008, 4.9);
      for (const ks of [-1, 1]) {
        addBox(parent, lineWhite, kx, 0.029, cz + ks * 2.45, 5.8, 0.008, 0.1);
      }
      // 3-point arc
      const arcCenterX = baseX - end * 1.575;
      const arcR = 6.25;
      const arcSegs = 14;
      for (let i = 0; i < arcSegs; i++) {
        const t0 = -Math.PI * 0.42 + (i / arcSegs) * Math.PI * 0.84;
        const t1 = -Math.PI * 0.42 + ((i + 1) / arcSegs) * Math.PI * 0.84;
        const p0x = arcCenterX - end * Math.cos(t0) * arcR;
        const p0z = cz + Math.sin(t0) * arcR;
        const p1x = arcCenterX - end * Math.cos(t1) * arcR;
        const p1z = cz + Math.sin(t1) * arcR;
        addRod(parent, lineWhite, p0x, 0.03, p0z, p1x, 0.03, p1z, 0.042, 4);
      }
      // Green padded basketball stanchion with counterweight base box & glass backboard (#043)
      const hx = baseX + end * 1.25;
      addBox(parent, hoopGreenMat, hx + end * 0.2, 0.25, cz, 1.35, 0.46, 1.05);
      addBox(parent, hoopGreenMat, hx, 1.55, cz, 0.22, 2.75, 0.22);
      addRod(parent, hoopGreenMat, hx, 2.85, cz, hx - end * 1.55, 3.28, cz, 0.09, 6);
      addRod(parent, hoopGreenMat, hx, 2.15, cz, hx - end * 1.1, 3.05, cz, 0.045, 6);
      // Tempered glass backboard + white frame + shooter's box + orange rim + net
      const bx = hx - end * 1.62;
      addBox(parent, backboardGlassMat, bx, 3.35, cz, 0.04, 1.08, 1.82);
      addBox(parent, lineWhite, bx, 3.89, cz, 0.055, 0.055, 1.84);
      addBox(parent, lineWhite, bx, 2.81, cz, 0.055, 0.055, 1.84);
      for (const bs of [-1, 1]) {
        addBox(parent, lineWhite, bx, 3.35, cz + bs * 0.91, 0.055, 1.1, 0.055);
      }
      addBox(parent, lineWhite, bx - end * 0.02, 3.19, cz, 0.045, 0.04, 0.59);
      addBox(parent, lineWhite, bx - end * 0.02, 3.64, cz, 0.045, 0.04, 0.59);
      addBox(parent, rimOrangeMat, bx - end * 0.26, 3.05, cz, 0.46, 0.04, 0.46);
      addCylinder(parent, lineWhite, bx - end * 0.26, 2.84, cz, 0.22, 0.14, 0.4, 8);
    }
  };

  // --- 1. Athletics Field (400m EPDM Track + Dual-Tone Turf + West Grandstand + North Apron + Floodlights) ---
  {
    const tr = SPORTS_COMPLEX.track;
    const outerTrack = buildRoundedRectOutline(tr.cx, tr.cy, tr.outerW, tr.outerH, tr.outerW * 0.5, tr.deg);
    const innerTrack = buildRoundedRectOutline(
      tr.cx,
      tr.cy,
      tr.pitchW + 4.4,
      tr.pitchH + 22,
      (tr.pitchW + 4.4) * 0.5,
      tr.deg,
    );
    patch(trackRed, outerTrack, grade + 0.015, 6);
    patch(turfLight, innerTrack, grade + 0.025, 6);

    for (const [a, b] of edges(outerTrack)) strip(coping, a, b, 0.32, grade + 0.025, 0.06, 0.08);
    for (const [a, b] of edges(innerTrack)) strip(rock, a, b, 0.24, grade + 0.032, 0.055, 0.06);

    const fg = placeAtPlan(tr.cx, tr.cy, tr.deg, grade + 0.032);
    const stripes = 24;
    const stripeLen = (tr.pitchH + 22) / stripes;
    for (let i = 0; i < stripes; i++) {
      const sx = -(tr.pitchH + 22) * 0.5 + (i + 0.5) * stripeLen;
      addBox(fg, i % 2 === 0 ? turfDarkMat : turfStripeMat, sx, 0.008, 0, stripeLen, 0.012, tr.pitchW + 4.0);
    }
    const lw = 0.22;
    addBox(fg, lineWhite, -tr.pitchH * 0.5, 0.01, 0, lw, 0.01, tr.pitchW);
    addBox(fg, lineWhite, tr.pitchH * 0.5, 0.01, 0, lw, 0.01, tr.pitchW);
    addBox(fg, lineWhite, 0, 0.01, -tr.pitchW * 0.5, tr.pitchH, 0.01, lw);
    addBox(fg, lineWhite, 0, 0.01, tr.pitchW * 0.5, tr.pitchH, 0.01, lw);
    addBox(fg, lineWhite, 0, 0.01, 0, lw, 0.01, tr.pitchW);
    const ringSegs = 24;
    for (let i = 0; i < ringSegs; i++) {
      const a0 = (i / ringSegs) * Math.PI * 2;
      const a1 = ((i + 1) / ringSegs) * Math.PI * 2;
      const r = 9.15;
      addRod(fg, lineWhite, Math.cos(a0) * r, 0.012, Math.sin(a0) * r, Math.cos(a1) * r, 0.012, Math.sin(a1) * r, 0.11, 5);
    }
    for (const end of [-1, 1]) {
      const gx = end * (tr.pitchH * 0.5);
      const px = end * (tr.pitchH * 0.5 - 16.5);
      addBox(fg, lineWhite, px, 0.01, 0, lw, 0.01, 40.3);
      for (const s of [-1, 1]) {
        addBox(fg, lineWhite, end * (tr.pitchH * 0.5 - 8.25), 0.01, s * 20.15, 16.5, 0.01, lw);
      }
      addBox(fg, lineWhite, end * (tr.pitchH * 0.5 - 5.5), 0.01, 0, lw, 0.01, 18.3);
      for (const s of [-1, 1]) {
        addBox(fg, lineWhite, end * (tr.pitchH * 0.5 - 2.75), 0.01, s * 9.15, 5.5, 0.01, lw);
      }
      const gw = 7.32;
      const gh = 2.44;
      for (const s of [-1, 1]) {
        addCylinder(fg, lineWhite, gx, gh * 0.5, s * (gw * 0.5), 0.07, 0.07, gh, 8);
        addRod(fg, lineWhite, gx, gh, s * (gw * 0.5), gx + end * 1.8, 0.1, s * (gw * 0.5), 0.05, 6);
        addRod(fg, lineWhite, gx, 0.08, s * (gw * 0.5), gx + end * 1.8, 0.08, s * (gw * 0.5), 0.04, 6);
      }
      addCylinder(fg, lineWhite, gx, gh, 0, 0.07, 0.07, gw + 0.14, 8, Math.PI * 0.5, 0, 0);
      addCylinder(fg, lineWhite, gx + end * 1.8, 0.08, 0, 0.04, 0.04, gw, 6, Math.PI * 0.5, 0, 0);
      addMeshPanel(fg, footballNetMat, gx + end * 1.65, gh * 0.5, 0, gw, gh, Math.PI * 0.5, 14, 5);
    }
    for (let l = 1; l <= 4; l++) {
      const laneW = tr.outerW - l * 2.5;
      const laneH = tr.outerH - l * 2.5;
      const pts = buildRoundedRectOutline(tr.cx, tr.cy, laneW, laneH, laneW * 0.5, tr.deg);
      for (const [a, b] of edges(pts)) strip(lineWhite, a, b, 0.14, grade + 0.022, 0.008);
    }

    // West Grandstand with sloped grey-tiled North/South end walls, 3-rail stainless handrail & west-side N-S interior corridor (#109 / #112)
    const st = SPORTS_COMPLEX.grandstand;
    const sg = placeAtPlan(st.cx, st.cy, st.deg, grade);
    const doorZ0 = 3.6;
    const doorZ1 = 6.0;
    const doorCenterZ = (doorZ0 + doorZ1) * 0.5;
    const doorH = 2.38;
    const corrEastZ = 2.5;
    const corrWestWallInnerZ = st.w * 0.5 - 0.9; // 7.1 (rear wall inner face)
    const corrCenterZ = (corrEastZ + corrWestWallInnerZ) * 0.5; // 4.8
    const corrWidthZ = corrWestWallInnerZ - corrEastZ; // 4.6
    const corrClearH = 3.05;

    // East tier substructure (z in [-5.5, +2.5]) supporting all 7 seating tiers; west half is hollowed out for the N-S corridor!
    addBox(sg, warmStone, 0, 1.5, -1.5, st.h - 1.0, 3.0, 8.0);
    addBox(sg, dampBase, 0, 0.52, -1.5, st.h - 0.85, 1.04, 8.15);

    // Interior N-S Corridor spanning entire grandstand length (#109: open doors at both ends can look straight through to opposite side)
    const gsCorrWallMat = makePaint(0xe3e0d7, 0.88, 0.02, { emissive: 0xd0cdc3, emissiveIntensity: 0.36 });
    const gsCorrCeilingMat = makePaint(0xdcd9d0, 0.9, 0.02, { emissive: 0xc9c6bc, emissiveIntensity: 0.32 });
    const gsCorrLightMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new T.Color(0xfff1d6),
      emissiveIntensity: 1.55,
      roughness: 0.28,
    });
    // Corridor floor slab + entry threshold pads at both ends
    addBox(sg, northApronConcreteMat, 0, 0.04, corrCenterZ, st.h + 0.6, 0.08, corrWidthZ);
    // Corridor ceiling slab (supporting upper deck behind tier 6, stays cleanly below cheek wall top 3.73..3.95m)
    addBox(sg, cement, 0, corrClearH + 0.16, corrCenterZ, st.h - 0.4, 0.32, corrWidthZ + 0.25);
    addBox(sg, gsCorrCeilingMat, 0, corrClearH - 0.01, corrCenterZ, st.h - 0.9, 0.04, corrWidthZ - 0.1);
    // East partition wall separating corridor from seating substructure + interior west plaster cladding + damp baseboard skirt
    addBox(sg, gsCorrWallMat, 0, corrClearH * 0.5, corrEastZ, st.h - 0.9, corrClearH, 0.24);
    addBox(sg, dampBase, 0, 0.2, corrEastZ + 0.13, st.h - 0.9, 0.26, 0.04);
    // Interior west plaster cladding + damp baseboard skirt (offset inward from rear wall 7.10 to eliminate z-fighting)
    addBox(sg, gsCorrWallMat, 0, corrClearH * 0.5, corrWestWallInnerZ - 0.05, st.h - 0.9, corrClearH, 0.06);
    addBox(sg, dampBase, 0, 0.2, corrWestWallInnerZ - 0.09, st.h - 0.9, 0.26, 0.04);
    for (let t = 0; t < 7; t++) {
      const tierY = 0.65 + t * 0.65;
      const tierZ = -st.w * 0.5 + 1.2 + t * 1.35;
      addBox(sg, t % 2 === 0 ? coping : pale, 0, tierY, tierZ, st.h - 1.2, 0.55, 1.3);
      addBox(sg, slate, 0, tierY + 0.28, tierZ - 0.62, st.h - 1.2, 0.045, 0.09);
      if (t >= 1 && t <= 5) {
        const seatMat = t % 2 === 1 ? seatYellowMat : seatBlueMat;
        addBox(sg, seatMat, 0, tierY + 0.34, tierZ + 0.1, st.h - 6.0, 0.08, 0.52);
      }
    }
    // Front low parapet + handrail
    addBox(sg, dampBase, 0, 0.46, -st.w * 0.5 + 0.35, st.h - 0.8, 0.92, 0.28);
    addBox(sg, stainlessMat, 0, 1.08, -st.w * 0.5 + 0.35, st.h - 0.8, 0.05, 0.06);
    // Rear solid wall
    addBox(sg, wall, 0, 3.6, st.w * 0.5 - 0.6, st.h - 0.8, 7.2, 0.6);
    addBox(sg, dampBase, 0, 0.55, st.w * 0.5 - 0.6, st.h - 0.7, 1.1, 0.72);
    addBox(sg, coping, 0, 7.35, st.w * 0.5 - 0.6, st.h - 0.5, 0.32, 0.85);

    // Sloped grey-tiled North & South end cheek walls with west-side doorway openings + 3-bar stainless handrail (#109)
    const wallFrontZ = -st.w * 0.5 + 0.35; // -7.65
    const wallBackZ = st.w * 0.5 - 0.6;    // +7.4
    const wallFrontH = 1.92;
    const wallKneeZ = -1.8;
    const wallKneeH = 3.55;
    const wallTopH = 3.95;
    for (const end of [-1, 1]) {
      const ex = end * (st.h * 0.5 - 0.25);
      // Build watertight sloped side wall via stepped/chamfered prism geometry with west-side doorway hole
      // Note: extrudeGeo.rotateY(+PI/2) maps shape.x -> -localZ, so pass -z to align with local Z!
      const shape = new T.Shape();
      shape.moveTo(-wallFrontZ, 0);
      shape.lineTo(-wallBackZ, 0);
      shape.lineTo(-wallBackZ, wallTopH);
      shape.lineTo(-wallKneeZ, wallKneeH);
      shape.lineTo(-wallFrontZ, wallFrontH);
      shape.closePath();
      const doorHole = new T.Path();
      doorHole.moveTo(-doorZ0, 0);
      doorHole.lineTo(-doorZ0, doorH);
      doorHole.lineTo(-doorZ1, doorH);
      doorHole.lineTo(-doorZ1, 0);
      doorHole.closePath();
      shape.holes.push(doorHole);
      const extrudeGeo = new T.ExtrudeGeometry(shape, { depth: 0.48, bevelEnabled: false });
      extrudeGeo.rotateY(Math.PI * 0.5);
      // Scale UVs so tile grid matches real grandstand north cheek wall (~3.5 cols x 4 rows, #109)
      const uv = extrudeGeo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.195, uv.getY(i) * 0.315);
      const cheekMesh = new T.Mesh(extrudeGeo, grandstandTileMat);
      cheekMesh.position.set(ex - 0.24, 0, 0);
      cheekMesh.castShadow = true;
      cheekMesh.receiveShadow = true;
      sg.add(cheekMesh);

      // Doorway steel jambs & header casing at west-side cheek wall opening
      addBox(sg, mullion, ex, doorH * 0.5, doorZ0 + 0.04, 0.56, doorH, 0.08);
      addBox(sg, mullion, ex, doorH * 0.5, doorZ1 - 0.04, 0.56, doorH, 0.08);
      addBox(sg, mullion, ex, doorH - 0.04, doorCenterZ, 0.56, 0.09, doorZ1 - doorZ0);

      // Weathered concrete bottom skirt strip along cheek wall (split around doorway!) (#109)
      const skirtEastLen = doorZ0 - (wallFrontZ - 0.1);
      addBox(sg, dampBase, ex, 0.14, (wallFrontZ - 0.1 + doorZ0) * 0.5, 0.56, 0.28, skirtEastLen);
      const skirtWestLen = wallBackZ + 0.1 - doorZ1;
      addBox(sg, dampBase, ex, 0.14, (doorZ1 + wallBackZ + 0.1) * 0.5, 0.56, 0.28, skirtWestLen);

      // Sloped concrete coping & 3-rail stainless tubular handrail atop the north/south end walls (#109)
      const railSegs: readonly [number, number, number, number][] = [
        [wallFrontZ, wallFrontH, wallKneeZ, wallKneeH],
        [wallKneeZ, wallKneeH, wallBackZ, wallTopH],
      ];
      for (const [z0, y0, z1, y1] of railSegs) {
        const len = Math.hypot(z1 - z0, y1 - y0);
        const tilt = Math.atan2(y1 - y0, z1 - z0);
        addBox(sg, coping, ex, (y0 + y1) * 0.5, (z0 + z1) * 0.5, 0.56, 0.14, len + 0.15, -tilt, 0, 0);
        // 3 horizontal stainless tubes
        for (const hOff of [0.34, 0.68, 1.02]) {
          addRod(sg, stainlessMat, ex, y0 + hOff, z0, ex, y1 + hOff, z1, 0.032, 8);
        }
        // Vertical stanchion posts
        const posts = 3;
        for (let p = 0; p <= posts; p++) {
          const t = p / posts;
          const pz = z0 + (z1 - z0) * t;
          const py = y0 + (y1 - y0) * t;
          addCylinder(sg, stainlessMat, ex, py + 0.52, pz, 0.032, 0.032, 1.04, 8);
        }
      }
    }

    const bayLen = st.h / st.bays;
    const canopyColZ = st.w * 0.5 - 0.6; // Align canopy columns with rear wall so interior corridor stays unobstructed
    for (let b = 0; b < st.bays; b++) {
      const bx = -st.h * 0.5 + (b + 0.5) * bayLen;
      addCylinder(sg, fenceIron, bx, 5.2, canopyColZ, 0.16, 0.22, 10.4, 8);
      // Interior corridor structural pilasters & overhead LED ceiling light battens (#109)
      addBox(sg, gsCorrWallMat, bx, corrClearH * 0.5, corrEastZ + 0.16, 0.36, corrClearH, 0.22);
      addBox(sg, dampBase, bx, 0.2, corrEastZ + 0.28, 0.38, 0.26, 0.04);
      addBox(sg, gsCorrWallMat, bx, corrClearH * 0.5, corrWestWallInnerZ - 0.15, 0.36, corrClearH, 0.22);
      addBox(sg, dampBase, bx, 0.2, corrWestWallInnerZ - 0.27, 0.38, 0.26, 0.04);
      addBox(sg, gsCorrLightMat, bx, corrClearH - 0.04, corrCenterZ, 1.8, 0.05, 0.18);
      // Set back roof canopy from north end cheek wall (b=0) so #109 sky above 3-rail handrail stays open
      if (b > 0) {
        addRod(sg, fenceIron, bx, 9.8, canopyColZ, bx, 7.2, -st.w * 0.52, 0.12, 6);
        addRod(sg, mullion, bx, 9.6, canopyColZ, bx, 6.2, st.w * 0.48, 0.06, 6);
        addBox(sg, canopyWhite, bx - bayLen * 0.24, 8.2, -0.6, bayLen * 0.5, 0.12, st.w * 0.96, 0.14, 0, 0.16);
        addBox(sg, mullion, bx, 8.64, -0.6, 0.14, 0.14, st.w * 0.98, 0.14, 0, 0);
      }
      addBox(sg, canopyWhite, bx + bayLen * 0.24, 8.2, -0.6, bayLen * 0.5, 0.12, st.w * 0.96, 0.14, 0, -0.16);
    }

    // Small folded red banner cloth peeking behind north cheek wall front corner (#109)
    addBox(sg, tentRedMat, -st.h * 0.5 + 0.55, 2.02, wallFrontZ + 0.22, 0.38, 0.26, 0.52, 0.15, 0.2, 0);

    // West Grandstand North Concrete Apron + Manhole Covers (#109 — weathered apron extending to track edge, manholes in grass)
    const na = SPORTS_COMPLEX.grandstandNorthApron;
    const nag = placeAtPlan(na.cx + 2.3, 89.4, na.deg, grade);
    addBox(nag, northApronConcreteMat, 0, 0.025, 0, 4.2, 0.05, na.w + 0.5);
    addBox(nag, rock, -2.1, 0.055, 0, 0.24, 0.11, na.w + 0.5);
    // Two dark weathered cast-iron manhole covers in the grass just north of the concrete apron curb (#109)
    for (const [me, mv] of [
      [62.2, 86.2],
      [67.5, 85.8],
    ] as const) {
      const [mx, mz] = locate([me, mv]);
      addCylinder(g, dampBase, mx, grade + 0.016, mz, 0.42, 0.44, 0.036, 16);
      addCylinder(g, manholeIronMat, mx, grade + 0.025, mz, 0.37, 0.37, 0.032, 16);
    }

    // 2 Small Practice Football Goals with white mesh nets (#129)
    addSmallFootballGoal(142.8, 70.2, -1.5, 4.2, 2.05, 1.38);
    addSmallFootballGoal(148.8, 94.8, 52.0, 4.2, 2.05, 1.38);

    // 5 High-Mast Stadium Floodlight Poles around the 400m track (#109 / #129 / #103)
    addHighMastFloodlight(115.5, 57.5, 121.8, 151.6, 20.5);
    addHighMastFloodlight(142.0, 66.0, 121.8, 151.6, 20.5);
    addHighMastFloodlight(76.0, 74.0, 121.8, 151.6, 20.5);
    addHighMastFloodlight(76.0, 230.0, 121.8, 151.6, 20.5);
    addHighMastFloodlight(166.0, 230.0, 121.8, 151.6, 20.5);

    // Red Pop-up Activity Tents along north & east track aprons (#109 / #129)
    const addRedActivityTent = (te: number, tv: number, scale = 1.0) => {
      const tg = placeAtPlan(te, tv, -1.5, grade);
      if (scale !== 1.0) tg.scale.setScalar(scale);
      for (const sx of [-1.45, 1.45]) {
        for (const sz of [-1.45, 1.45]) {
          addCylinder(tg, stainlessMat, sx, 1.12, sz, 0.025, 0.025, 2.24, 6);
        }
      }
      addBox(tg, tentRedMat, 0, 2.25, 0, 3.16, 0.2, 3.16);
      for (const s of [-1, 1]) {
        addBox(tg, tentRedMat, s * 1.56, 2.05, 0, 0.03, 0.34, 3.14);
        addBox(tg, tentRedMat, 0, 2.05, s * 1.56, 3.14, 0.34, 0.03);
      }
      addCylinder(tg, tentRedMat, 0, 2.72, 0, 0.06, 2.24, 0.78, 4, 0, Math.PI * 0.25, 0);
    };
    for (const [te, tv, sc] of [
      [131.5, 63.0, 1.0],
      [92.5, 63.0, 1.0],
      [171.5, 84.0, 0.95],
      [169.8, 101.2, 1.55],
    ] as const) {
      addRedActivityTent(te, tv, sc);
    }

    // East Flagpole & Ceremonial Dais (#006 / #103)
    const [fx, fz] = locate(SPORTS_COMPLEX.flagpole);
    addBox(g, dampBase, fx, grade + 0.2, fz, 6.2, 0.4, 6.2);
    addBox(g, coping, fx, grade + 0.52, fz, 5.4, 0.38, 5.4);
    addBox(g, rock, fx, grade + 0.82, fz, 3.2, 0.26, 3.2);
    addCylinder(g, slate, fx, grade + 1.05, fz, 0.26, 0.34, 0.28, 10);
    addCylinder(g, mullion, fx, grade + 8.4, fz, 0.06, 0.13, 15.2, 10);
    addBox(g, flagRed, fx, grade + 14.9, fz + 1.1, 0.05, 1.4, 2.2);
    addObstacle(fx, fz, 5.8, 5.8, 'flagpole-dais');
  }

  // --- 1b. North Campus Perimeter Wall (#129/#109: White Stucco Wall + Piers + Top Grille + Trees/Hedges) ---
  {
    const northPerim = [CAMPUS_PERIMETER[0], CAMPUS_PERIMETER[1], CAMPUS_PERIMETER[2]].map(locate);
    for (const [a, b] of edges(northPerim, false)) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      // Solid white stucco masonry wall bay (overlaps lower pickets to match #129 solid white wall + top rail)
      strip(dampBase, a, b, 0.44, grade + 0.22, 0.44, 0.2);
      strip(northWallWhite, a, b, 0.34, grade + 1.18, 1.56, 0.18);
      strip(coping, a, b, 0.46, grade + 2.02, 0.12, 0.2);
      strip(fenceIron, a, b, 0.06, grade + 2.42, 0.06, 0.04);
      const piers = Math.max(2, Math.floor(len / 6.5));
      for (let i = 0; i <= piers; i++) {
        const t = i / piers;
        const px = a[0] + dx * t;
        const pz = a[1] + dz * t;
        addBox(g, dampBase, px, grade + 0.25, pz, 0.62, 0.5, 0.62);
        addBox(g, northWallPier, px, grade + 1.46, pz, 0.54, 2.06, 0.54);
        addBox(g, coping, px, grade + 2.54, pz, 0.66, 0.14, 0.66);
        addBox(g, slate, px, grade + 2.66, pz, 0.46, 0.1, 0.46);
      }
    }
    // Dense green hedge + mature trees inside north perimeter wall (#129)
    strip(hedgeMat, locate([62, 56.2]), locate([198, 50.8]), 1.45, grade + 0.6, 1.2, 0.3);
    for (let e = 64; e <= 206; e += 11.5) {
      const vOff = e < 200 ? 55.2 - (e - 58.5) * 0.042 : 52.0;
      addZoneTree(e, vOff + 1.8, 1.1 + ((e * 17) % 5) * 0.1, false, Math.round(e * 31));
    }
  }

  // --- 1c. Off-Campus North High-Rise Residential Skyline across Hanlin Rd (#129/#043) ---
  {
    const resFacadeTex = makeCanvasTex(
      512,
      512,
      (ctx, w, h) => {
        const rng = seededRandom(129043);
        ctx.fillStyle = '#f5f3ee';
        ctx.fillRect(0, 0, w, h);
        for (let i = 0; i < 3200; i++) {
          ctx.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(60,68,78,0.04)';
          ctx.fillRect(rng() * w, rng() * h, 3, 2);
        }
        const floors = 8;
        const bays = 4;
        const fh = h / floors;
        const bw = w / bays;
        for (let f = 0; f < floors; f++) {
          const y0 = f * fh;
          ctx.fillStyle = '#e4e1d9';
          ctx.fillRect(0, y0, w, 7);
          ctx.fillStyle = '#b4b1aa';
          ctx.fillRect(0, y0 + 7, w, 2);
          for (let b = 0; b < bays; b++) {
            const x0 = b * bw;
            ctx.fillStyle = '#253342';
            ctx.fillRect(x0 + 20, y0 + 11, bw - 40, fh - 15);
            ctx.fillStyle = '#58748f';
            ctx.fillRect(x0 + 24, y0 + 14, bw - 48, (fh - 19) * 0.52);
            ctx.fillStyle = '#dcdfe3';
            ctx.fillRect(x0 + bw * 0.5 - 2, y0 + 11, 4, fh - 15);
            ctx.fillStyle = '#eceef0';
            ctx.fillRect(x0 + 20, y0 + fh * 0.62, bw - 40, 4);
          }
        }
      },
      true,
    );
    const towerBodyMat = new T.MeshStandardMaterial({
      map: resFacadeTex,
      roughness: 0.84,
      metalness: 0.04,
    });
    const crownTrimMat = makePaint(0xe8e5dd, 0.86, 0.04);
    const villaRoofMat = makePaint(0x3e444c, 0.88, 0.06);

    const addTowerBox = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rotY: number) => {
      const geo = new T.BoxGeometry(sx, sy, sz);
      const uv = geo.attributes.uv;
      const nrm = geo.attributes.normal;
      for (let i = 0; i < uv.count; i++) {
        const nx = Math.abs(nrm.getX(i));
        const ny = Math.abs(nrm.getY(i));
        const uScale = nx > 0.5 ? sz / 14.0 : sx / 14.0;
        const vScale = ny > 0.5 ? sx / 14.0 : sy / 22.0;
        uv.setXY(i, uv.getX(i) * uScale, uv.getY(i) * vScale);
      }
      const mesh = new T.Mesh(geo, towerBodyMat);
      mesh.position.set(cx, cy, cz);
      mesh.rotation.y = rotY;
      mesh.receiveShadow = true;
      g.add(mesh);
    };

    const trimMats: T.Matrix4[] = [];
    const roofMats: T.Matrix4[] = [];
    const unitBox = new T.BoxGeometry(1, 1, 1);
    const dummy = new T.Object3D();
    const pushBox = (arr: T.Matrix4[], cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rotY = 0) => {
      dummy.position.set(cx, cy, cz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      arr.push(dummy.matrix.clone());
    };

    // 3 Distinct Modern High-Rise Apartment Tower Clusters north of Hanlin Rd with crisp sky gaps (#129!)
    const towerSpecs: readonly { e: number; v: number; w: number; d: number; h: number; deg: number }[] = [
      // Cluster 1 (left)
      { e: 55, v: -19, w: 18, d: 12, h: 22.0, deg: -2.0 },
      { e: 75, v: -18, w: 18, d: 12, h: 23.0, deg: -2.0 },
      { e: 95, v: -16, w: 18, d: 12, h: 24.5, deg: -2.0 },
      // Cluster 2 (center-left tallest towers + prominent stepped crowns)
      { e: 122, v: -15, w: 20, d: 13, h: 27.0, deg: -2.0 },
      { e: 143, v: -16, w: 19, d: 13, h: 25.0, deg: -2.0 },
      // Cluster 3 (center-right & behind north basketball courts for #043!)
      { e: 170, v: -18, w: 18, d: 12, h: 24.0, deg: -2.0 },
      { e: 189, v: -16, w: 18, d: 12, h: 28.0, deg: -2.0 },
      { e: 207, v: -10, w: 19, d: 12, h: 35.0, deg: -2.0 },
      { e: 226, v: -10, w: 19, d: 12, h: 36.5, deg: -2.0 },
      { e: 245, v: -11, w: 18, d: 12, h: 34.0, deg: -2.0 },
    ];
    for (const tw of towerSpecs) {
      const [wx, wz] = locate([tw.e, tw.v]);
      const ry = ((plan.t1[2] - tw.deg) * Math.PI) / 180;
      const cosR = Math.cos(ry);
      const sinR = Math.sin(ry);
      addTowerBox(wx, grade + tw.h * 0.5, wz, tw.d, tw.h, tw.w, ry);
      for (const zOff of [-tw.w * 0.28, tw.w * 0.28]) {
        const px = wx + sinR * zOff + cosR * (tw.d * 0.5 + 0.8);
        const pz = wz + cosR * zOff - sinR * (tw.d * 0.5 + 0.8);
        addTowerBox(px, grade + tw.h * 0.5, pz, 2.0, tw.h - 0.5, tw.w * 0.26, ry);
      }
      pushBox(trimMats, wx, grade + tw.h + 0.45, wz, tw.d + 0.4, 0.9, tw.w + 0.4, ry);
      for (const pOff of [-tw.w * 0.24, tw.w * 0.24]) {
        const px = wx + sinR * pOff;
        const pz = wz + cosR * pOff;
        pushBox(trimMats, px, grade + tw.h + 1.6, pz, tw.d * 0.5, 2.0, tw.w * 0.22, ry);
        pushBox(roofMats, px, grade + tw.h + 2.75, pz, tw.d * 0.54, 0.3, tw.w * 0.26, ry);
      }
    }

    // Lower 3-4 story pitched-roof residential blocks further east behind courts/trees (#129 far right!)
    for (let ve = 208; ve <= 270; ve += 18) {
      const [vx, vz] = locate([ve, 2]);
      const ry = ((plan.t1[2] - -2.0) * Math.PI) / 180;
      addTowerBox(vx, grade + 5.6, vz, 11.0, 11.2, 14.5, ry);
      pushBox(roofMats, vx, grade + 12.0, vz, 11.8, 1.8, 15.2, ry);
    }

    const addSkylineInst = (mat: T.Material, matrices: T.Matrix4[]) => {
      if (matrices.length === 0) return;
      const im = new T.InstancedMesh(unitBox, mat, matrices.length);
      for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
      im.instanceMatrix.needsUpdate = true;
      im.castShadow = false;
      im.receiveShadow = true;
      im.computeBoundingSphere();
      g.add(im);
    };
    addSkylineInst(crownTrimMat, trimMats);
    addSkylineInst(villaRoofMat, roofMats);
  }

  // --- 2. Athletics East Gate (操场东门 #103), South Gate (操场南门 #077), Chain-Link Fence & Signboards (#043) ---
  {
    const eg = SPORTS_COMPLEX.eastGate;
    const eastGateGroup = placeAtPlan(eg.cx, eg.cy, eg.deg, grade);
    for (const s of [-1, 1]) {
      addBox(eastGateGroup, dampBase, s * (eg.w * 0.5 + 0.35), 0.35, 0, 0.72, 0.7, 0.72);
      addBox(eastGateGroup, warmStone, s * (eg.w * 0.5 + 0.35), 1.65, 0, 0.58, 2.4, 0.58);
      addBox(eastGateGroup, coping, s * (eg.w * 0.5 + 0.35), 2.92, 0, 0.7, 0.14, 0.7);
      // Open iron picket gate leaves swung inward
      const leafZ = 1.45;
      addBox(eastGateGroup, fenceIron, s * (eg.w * 0.5 - 0.12), 2.24, leafZ, 0.06, 0.06, 2.7);
      addBox(eastGateGroup, fenceIron, s * (eg.w * 0.5 - 0.12), 0.24, leafZ, 0.06, 0.06, 2.7);
      for (const lz of [-1.25, -0.62, 0, 0.62, 1.25]) {
        addBox(eastGateGroup, fenceIron, s * (eg.w * 0.5 - 0.12), 1.24, leafZ + lz, 0.04, 2.0, 0.04);
      }
    }
    addBox(eastGateGroup, gateRed, 0, 3.05, 0, eg.w + 1.4, 0.54, 0.56);
    addBox(eastGateGroup, coping, 0, 3.36, 0, eg.w + 1.6, 0.12, 0.68);
    {
      const eRot = eastGateGroup.rotation.y;
      const eCos = Math.cos(eRot);
      const eSin = Math.sin(eRot);
      const ex = eastGateGroup.position.x;
      const ez = eastGateGroup.position.z;
      for (const s of [-1, 1]) {
        const lx = s * (eg.w * 0.5 + 0.35);
        addCollider3D({
          x: ex + lx * eCos,
          z: ez - lx * eSin,
          hw: 0.38,
          hd: 0.38,
          minY: grade - 0.5,
          maxY: grade + 3.45,
          rotY: eRot,
          kind: 'wall',
          tag: 'athletics-east-gate-pier',
        });
      }
      addCollider3D({
        x: ex,
        z: ez,
        hw: (eg.w + 1.6) * 0.5,
        hd: 0.34,
        minY: grade + 2.75,
        maxY: grade + 3.45,
        rotY: eRot,
        kind: 'roof',
        tag: 'athletics-east-gate-header',
      });
    }
    // Paved east-west entry passage from East Gate (aligned with Canteen south edge v~162) + mowed grass lawn strip (#043!)
    patch(paving, [locate([222.2, 159.8]), locate([176.5, 159.8]), locate([176.5, 164.2]), locate([222.2, 164.2])], grade + 0.016, 2.4);
    patch(fenceLawnMat, [locate([221.0, 145.1]), locate([176.8, 145.1]), locate([176.8, 159.8]), locate([221.0, 159.8])], grade + 0.02, 0.5);

    // Athletics South Gate (#077)
    const sgSpec = SPORTS_COMPLEX.southGate;
    const southGateGroup = placeAtPlan(sgSpec.cx, sgSpec.cy, sgSpec.deg, grade);
    const southArchMat = new T.MeshStandardMaterial({
      map: makePlaqueTexture('青阳中学田径场', { bg: '#8a2b24', fg: '#f6e8c8', border: '#d9b56c', fontSize: 64 }),
      roughness: 0.72,
      metalness: 0.06,
    });
    for (const s of [-1, 1]) {
      addBox(southGateGroup, dampBase, 0, 0.4, s * (sgSpec.w * 0.5 + 0.45), 0.85, 0.8, 0.85);
      addBox(southGateGroup, warmStone, 0, 1.85, s * (sgSpec.w * 0.5 + 0.45), 0.68, 2.6, 0.68);
      addBox(southGateGroup, gateRed, 0, 3.25, s * (sgSpec.w * 0.5 + 0.45), 0.74, 0.42, 0.74);
      addBox(southGateGroup, coping, 0, 3.55, s * (sgSpec.w * 0.5 + 0.45), 0.86, 0.16, 0.86);
    }
    addBox(southGateGroup, gateRed, 0, 3.55, 0, 0.66, 0.78, sgSpec.w + 1.6);
    addBox(southGateGroup, coping, 0, 4.02, 0, 0.82, 0.18, sgSpec.w + 1.9);
    addBox(southGateGroup, southArchMat, 0.36, 3.55, 0, 0.06, 0.66, sgSpec.w * 0.82);
    addBox(southGateGroup, southArchMat, -0.36, 3.55, 0, 0.06, 0.66, sgSpec.w * 0.82);
    // Red ceremonial runner strip through South Gate (#077)
    addBox(southGateGroup, gateRed, 0, 0.015, 0, 7.5, 0.014, 3.2);
    {
      const sRot = southGateGroup.rotation.y;
      const sCos = Math.cos(sRot);
      const sSin = Math.sin(sRot);
      const sx = southGateGroup.position.x;
      const sz = southGateGroup.position.z;
      for (const s of [-1, 1]) {
        const lz = s * (sgSpec.w * 0.5 + 0.45);
        addCollider3D({
          x: sx + lz * sSin,
          z: sz + lz * sCos,
          hw: 0.44,
          hd: 0.44,
          minY: grade - 0.5,
          maxY: grade + 4.12,
          rotY: sRot,
          kind: 'wall',
          tag: 'athletics-south-gate-pier',
        });
      }
      addCollider3D({
        x: sx,
        z: sz,
        hw: 0.42,
        hd: (sgSpec.w + 1.9) * 0.5,
        minY: grade + 3.12,
        maxY: grade + 4.15,
        rotY: sRot,
        kind: 'roof',
        tag: 'athletics-south-gate-header',
      });
    }

    // Perimeter chain-link fence segments framing courts & track (strictly NO fence between basketballNorth & tableTennis!)
    const fenceSegments: readonly [readonly [number, number], readonly [number, number]][] = [
      [[176.8, 59.5], [176.8, 158.5]],
      [[176.8, 165.5], [176.8, 232.0]],
      [[221.4, 59.5], [221.4, 158.5]],
      [[221.4, 165.5], [221.4, 202.0]],
      [[176.8, 59.5], [221.4, 59.5]],
      [[176.8, 145.5], [221.4, 145.5]],
      [[176.8, 158.5], [221.4, 158.5]],
      [[176.8, 165.5], [221.4, 165.5]],
      [[144.0, 242.4], [170.5, 241.3]], // South fence bordering T5 north road west of aligned glass stair house (#027/#138)
      [[178.3, 241.2], [180.7, 241.2]], // Link between glass stair house and shifted south gate
      [[188.3, 241.2], [201.5, 241.2]], // South fence east of south gate
    ];
    for (const [pa, pb] of fenceSegments) {
      const wa = locate(pa);
      const wb = locate(pb);
      const dx = wb[0] - wa[0];
      const dz = wb[1] - wa[1];
      const dist = Math.hypot(dx, dz);
      const rotY = Math.atan2(dx, dz) + Math.PI * 0.5;
      strip(dampBase, wa, wb, 0.16, grade + 0.08, 0.16);
      strip(fenceIron, wa, wb, 0.055, grade + 1.88, 0.06);
      strip(fenceIron, wa, wb, 0.065, grade + 3.65, 0.07);
      // Actual diamond chain-link wire mesh panel (crisper backlit mesh along east fence e=221.4 for #103)
      const isEastFence = Math.abs(pa[0] - 221.4) < 0.2 && Math.abs(pb[0] - 221.4) < 0.2;
      addMeshPanel(
        g,
        isEastFence ? eastChainLinkMat : chainLinkMat,
        (wa[0] + wb[0]) * 0.5,
        grade + 1.9,
        (wa[1] + wb[1]) * 0.5,
        dist,
        3.44,
        rotY,
        dist * 1.85,
        6.2,
      );
      const posts = Math.max(2, Math.round(dist / 3.5));
      for (let i = 0; i <= posts; i++) {
        const t = i / posts;
        addCylinder(g, fenceIron, wa[0] + dx * t, grade + 1.88, wa[1] + dz * t, 0.045, 0.045, 3.74, 6);
      }
      // Solid 3D chain-link fence collider blocking both walking & flying across the wire mesh
      addCollider3D({
        x: (wa[0] + wb[0]) * 0.5,
        z: (wa[1] + wb[1]) * 0.5,
        hw: 0.18,
        hd: dist * 0.5 + 0.14,
        minY: grade - 0.8,
        maxY: grade + 3.95,
        rotY: Math.atan2(dx, dz),
        kind: 'wall',
        tag: 'athletics-chainlink-fence',
      });
    }

    // Diagonal brace strut on south fence of basketballNorth attached to post k=3 (e=187.09, #043 left)
    {
      const [bx0, bz0] = locate([186.1, 146.5]);
      const [bx1, bz1] = locate([187.09, 145.5]);
      addRod(g, fenceIron, bx0, grade + 0.04, bz0, bx1, grade + 1.88, bz1, 0.034, 6);
    }

    // Iconic maroon-red 「梦」 signboard mounted cleanly centered on fence post k=4 (e=190.52, #043)
    {
      const [dx, dz] = locate([190.52, 145.65]);
      const sgSign = new T.Group();
      sgSign.position.set(dx, grade + 1.96, dz);
      sgSign.rotation.y = ((plan.t1[2] - -1.5) * Math.PI) / 180;
      addBox(sgSign, mullion, 0, 0, 0, 0.06, 1.72, 1.72);
      addBox(sgSign, dreamSignMat, 0.04, 0, 0, 0.03, 1.66, 1.66);
      g.add(sgSign);
    }

    // Campus values glass bulletin box tucked cleanly in bottom-right corner of #043
    {
      const [vx, vz] = locate([193.6, 146.8]);
      const vg = new T.Group();
      vg.position.set(vx, grade, vz);
      vg.rotation.y = ((plan.t1[2] - -1.5) * Math.PI) / 180;
      addBox(vg, stainlessMat, 0, 0.72, 0, 0.14, 1.44, 1.12);
      addBox(vg, coping, 0, 1.47, 0, 0.2, 0.07, 1.22);
      addBox(vg, valuesBulletinMat, 0.08, 0.88, 0, 0.03, 0.98, 1.0);
      g.add(vg);
    }

    // Red motto boards along south fence west of aligned glass stair house facing T5 north road (#027 / #138)
    for (let idx = 0; idx < 4; idx++) {
      const me = 148.5 + idx * 6.3;
      const mv = 242.3 - idx * 0.26;
      const [mx, mz] = locate([me, mv]);
      const mg = new T.Group();
      mg.position.set(mx, grade + 1.85, mz);
      mg.rotation.y = ((plan.t1[2] - -1.5) * Math.PI) / 180;
      addBox(mg, idx % 2 === 0 ? mottoBoardMat : mottoBoardMat2, 0.04, 0, 0, 0.06, 1.28, 2.6);
      g.add(mg);
    }

    // Foreground & east-fence trees, rounded shrubs & festive red flag strings (#103 / #043 / #027)
    addZoneTree(187.9, 147.7, 1.52, true, 4301); // Tall whitewashed trunk tree (#043 left foreground edge!)
    // Rich dense overhanging leaf canopy across top-left of #043 (x=0..48%, y=0..40%) without edge-on streaks
    {
      const [cx, cz] = locate([188.9, 147.1]);
      for (let i = 0; i < 16; i++) {
        const ang = (i / 16) * Math.PI * 2;
        const rad = 0.55 + (i % 3) * 0.72;
        const lx = cx + Math.cos(ang) * rad;
        const lz = cz + Math.sin(ang) * rad;
        const ly = grade + 2.95 + (i % 4) * 0.48;
        const card = new T.Mesh(new T.PlaneGeometry(2.05, 1.75), leafCardMat);
        card.position.set(lx, ly, lz);
        card.rotation.set(0.18, ang * 0.5, (i % 2 === 0 ? 1 : -1) * 0.14);
        card.castShadow = true;
        g.add(card);
      }
    }
    addZoneTree(195.6, 147.5, 1.38, false, 4302); // Right overhead canopy fringe (#043 top-right)
    // Low green utility cabinet pad tucked right inside south fence (#043 bottom-right)
    {
      const pad = placeAtPlan(193.9, 144.3, -1.5, grade + 0.02);
      addBox(pad, rock, 0, 0.04, 0, 1.2, 0.08, 2.2);
      addBox(pad, hoopGreenMat, 0, 0.24, 0.35, 0.56, 0.34, 0.68);
    }
    addZoneTree(168.5, 237.6, 1.5, false, 2701); // Camphor tree behind/west of aligned glass stair house (#027)
    addZoneTree(159.5, 238.2, 1.54, false, 2702); // Tall tree along south fence (#027)
    addZoneTree(150.5, 238.8, 1.46, false, 2703); // West fence canopy tree (#027)

    // T5 North Road (#027): muted weathered yellow centerline dashes + white road shoulder lines + Photinia hedge
    const roadDashYellow = makePaint(0xb69c58, 0.92, 0.0);
    const roadEdgePale = makePaint(0xc4c2bb, 0.92, 0.0);
    for (let re = 110; re <= 225; re += 5.4) {
      const vMid = 250.15 - (re - 110) * 0.042;
      strip(roadDashYellow, locate([re, vMid]), locate([re + 2.4, vMid - 0.1]), 0.1, grade + 0.017, 0.008);
    }
    strip(roadEdgePale, locate([108, 247.5]), locate([226, 242.6]), 0.09, grade + 0.017, 0.008);
    strip(roadEdgePale, locate([108, 253.4]), locate([226, 248.5]), 0.09, grade + 0.017, 0.008);
    // Photinia (红叶石楠) hedge bordering T5 north facade (#027 left)
    strip(photiniaGreen, locate([94, 251.9]), locate([172.5, 251.9]), 0.86, grade + 0.42, 0.82, 0.25);
    strip(photiniaRedTip, locate([94, 251.9]), locate([172.5, 251.9]), 0.68, grade + 0.86, 0.16, 0.25);
    // Continuous dark silhouetted hedge along east fence base (#103 bottom 15% silhouette)
    strip(darkHedgeMat, locate([220.9, 86.0]), locate([220.9, 112.0]), 0.92, grade + 0.65, 1.3, 0.1);
    for (let sv = 76; sv <= 142; sv += sv >= 86 && sv <= 112 ? 0.95 : 2.6) {
      const in103Base = sv >= 86 && sv <= 112;
      const [sx, sz] = locate([in103Base ? 221.3 : 220.6, sv]);
      for (const [ox, oy, oz, rad] of [
        [0, in103Base ? 0.98 : 0.42, 0, in103Base ? 0.95 : 0.55],
        [0.25, in103Base ? 1.34 : 0.32, 0.22, in103Base ? 0.82 : 0.42],
        [-0.24, in103Base ? 0.68 : 0.34, -0.2, in103Base ? 0.82 : 0.45],
      ] as const) {
        if (in103Base) {
          silDummy.position.set(sx + ox, grade + oy, sz + oz);
          silDummy.rotation.set(0.2, sv * 0.7 + ox, 0.15);
          silDummy.scale.set(rad * 2.0, rad * 1.85, 1);
          silDummy.updateMatrix();
          silLeafMatrices.push(silDummy.matrix.clone());
        } else {
          const card = new T.Mesh(new T.PlaneGeometry(rad * 2.0, rad * 1.85), leafCardMat);
          card.position.set(sx + ox, grade + oy, sz + oz);
          card.rotation.set(0.2, sv * 0.7 + ox, 0.15);
          card.castShadow = true;
          card.receiveShadow = true;
          g.add(card);
        }
      }
    }
    for (const [te, tv, sc] of [
      [223.8, 81.0, 1.28],
      [223.8, 116.5, 1.44],
      [223.8, 127.0, 1.46],
      [223.8, 136.5, 1.42],
      [216.5, 62.0, 1.38],
      [223.8, 155.5, 1.2],
      [223.8, 180.0, 1.22],
    ] as const) {
      addZoneTree(te, tv, sc, false, Math.round(te * 10 + tv));
    }
    // Delicate backlit silhouette trees flanking the #103 sunset V-gap (canopy lifted above fence y=3.65m)
    addSilhouetteTree(224.8, 92.0, 1.62, 1031);
    addSilhouetteTree(223.4, 93.6, 1.54, 1033);
    addSilhouetteTree(224.8, 103.4, 1.66, 1032);
    addSilhouetteTree(223.4, 101.2, 1.56, 1034);
    // Upper canopy dark silhouette clusters framing the narrow sunset V-gap (x=38..56%, above y=3.65m)
    const silRng = seededRandom(10399);
    for (const [ce, cv, rSpan] of [
      [224.8, 102.0, 2.3],
      [223.4, 100.0, 2.1],
      [224.8, 92.4, 2.2],
      [223.4, 94.6, 2.1],
    ] as const) {
      const [cx, cz] = locate([ce, cv]);
      for (let k = 0; k < 38; k++) {
        const ang = k * 2.3999632;
        const rad = Math.sqrt((k + 0.5) / 38) * rSpan;
        silDummy.position.set(
          cx + Math.cos(ang) * rad * 0.85,
          grade + 3.65 + silRng() * 3.15,
          cz + Math.sin(ang) * rad,
        );
        silDummy.rotation.set((silRng() - 0.5) * 1.2, silRng() * Math.PI, silRng() * Math.PI * 2);
        const sc = 0.90 + silRng() * 0.60;
        silDummy.scale.set(sc * 1.08, sc, 1);
        silDummy.updateMatrix();
        silLeafMatrices.push(silDummy.matrix.clone());
      }
    }
    // Low dark silhouette shrub screens hiding whitewashed outer tree bases at v=94 and v=102 (#103)
    for (const tv of [94.0, 102.0]) {
      const [tx, tz] = locate([222.3, tv]);
      pushSilTwig(tx, grade, tz, tx, grade + 1.56, tz, 0.26);
    }
    if (silTwigMatrices.length > 0) {
      const twigInst = new T.InstancedMesh(new T.CylinderGeometry(1, 1, 1, 6), silTwigMat, silTwigMatrices.length);
      silTwigMatrices.forEach((m, i) => twigInst.setMatrixAt(i, m));
      twigInst.instanceMatrix.needsUpdate = true;
      twigInst.castShadow = true;
      twigInst.receiveShadow = true;
      twigInst.computeBoundingSphere();
      g.add(twigInst);
    }
    if (silLeafMatrices.length > 0) {
      const sLeafInst = new T.InstancedMesh(new T.PlaneGeometry(1, 1), silLeafMat, silLeafMatrices.length);
      silLeafMatrices.forEach((m, i) => sLeafInst.setMatrixAt(i, m));
      sLeafInst.instanceMatrix.needsUpdate = true;
      sLeafInst.castShadow = true;
      sLeafInst.receiveShadow = true;
      sLeafInst.computeBoundingSphere();
      g.add(sLeafInst);
    }
  }

  // --- 3. North of East Gate: East-West Green/Blue Basketball & Red Table Tennis (NO railing between!) (#103/#043) ---
  {
    const bbn = SPORTS_COMPLEX.basketballNorth;
    const bgN = placeAtPlan(bbn.cx, bbn.cy, bbn.deg, grade + 0.02);
    addBox(bgN, northCourtApronMat, 0, -0.002, 0, bbn.h, 0.02, bbn.w);
    // 2 standard basketball courts stacked N-S inside bright sky-blue/mint-green silicon PU zone (#043!)
    for (const row of [-1, 1]) {
      buildBasketballCourt(bgN, row * 20.5, 0, 34, 17, 23.2);
    }

    const tt = SPORTS_COMPLEX.tableTennis;
    const tg = placeAtPlan(tt.cx, tt.cy, tt.deg, grade + 0.02);
    // Red terracotta ping-pong surface flush with basketball zone on its west (+Z local) edge (NO barrier!)
    addBox(tg, northCourtApronMat, 0, 0, 0, tt.h, 0.024, tt.w);
    // Concrete curb ONLY on North, South, East edges
    addBox(tg, rock, -tt.h * 0.5, 0.04, 0, 0.24, 0.1, tt.w);
    addBox(tg, rock, tt.h * 0.5, 0.04, 0, 0.24, 0.1, tt.w);
    addBox(tg, rock, 0, 0.04, -tt.w * 0.5, tt.h, 0.1, 0.24);
    // Two green planter/utility boxes on south apron of table tennis platform (#043 right)
    for (const bz of [-1.8, -5.2]) {
      addBox(tg, hoopGreenMat, tt.h * 0.5 - 1.9, 0.34, bz, 1.3, 0.56, 0.9);
      addBox(tg, rock, tt.h * 0.5 - 1.9, 0.06, bz, 1.5, 0.12, 1.1);
    }
    // 2 columns x 6 rows = 12 outdoor ping-pong tables spanning full 85m N-S length
    const rows = 6;
    const cols = 2;
    const cellX = (tt.h - 10) / rows;
    const cellZ = (tt.w - 5) / cols;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const tx = -(tt.h - 10) * 0.5 + cellX * (r + 0.5);
        const tz = -(tt.w - 5) * 0.5 + cellZ * (col + 0.5);
        addBox(tg, tableBlue, tx, 0.76, tz, 1.55, 0.06, 2.74);
        addBox(tg, lineWhite, tx, 0.793, tz, 1.56, 0.008, 0.03);
        addBox(tg, lineWhite, tx, 0.793, tz - 1.35, 1.55, 0.006, 0.03);
        addBox(tg, lineWhite, tx, 0.793, tz + 1.35, 1.55, 0.006, 0.03);
        addBox(tg, lineWhite, tx, 0.85, tz, 1.62, 0.14, 0.04);
        addBox(tg, rock, tx, 0.37, tz - 0.85, 1.1, 0.74, 0.12);
        addBox(tg, rock, tx, 0.37, tz + 0.85, 1.1, 0.74, 0.12);
      }
    }

    // Court floodlight poles along East & West court margins (#043 / #103)
    addCourtFloodlightPole(201.4, 72.0, 189.2, 82.0);
    addCourtFloodlightPole(201.4, 102.5, 189.2, 102.5);
    addCourtFloodlightPole(201.4, 134.0, 189.2, 124.0);
    addCourtFloodlightPole(221.0, 82.0, 211.0, 82.0);
    addCourtFloodlightPole(221.0, 122.0, 211.0, 122.0);
    addCourtFloodlightPole(177.2, 82.0, 189.2, 82.0);
    addCourtFloodlightPole(177.2, 122.0, 189.2, 122.0);
  }

  // --- 4. South of East Gate: South Basketball Courts + 2 Side-by-Side Badminton Courts (#043) ---
  {
    const bbs = SPORTS_COMPLEX.basketballSouth;
    const bgS = placeAtPlan(bbs.cx, bbs.cy, bbs.deg, grade + 0.02);
    addBox(bgS, courtApron, 0, -0.005, 0, bbs.h, 0.015, bbs.w);
    for (const col of [-1, 1]) {
      buildBasketballCourt(bgS, 0, col * 10.5, 28, 16);
    }

    const bd = SPORTS_COMPLEX.badminton;
    const bdg = placeAtPlan(bd.cx, bd.cy, bd.deg, grade + 0.02);
    addBox(bdg, courtBlueBorder, 0, 0, 0, bd.h, 0.02, bd.w);
    for (const s of [-1, 1]) {
      addBox(bdg, rock, s * (bd.h * 0.5), 0.04, 0, 0.22, 0.09, bd.w);
      addBox(bdg, rock, 0, 0.04, s * (bd.w * 0.5), bd.h, 0.09, 0.22);
    }
    for (const col of [-1, 1]) {
      const cz = col * 4.8;
      const cw = 6.1;
      const cl = 13.4;
      addBox(bdg, courtSageGreen, 0, 0.013, cz, cl, 0.01, cw);
      addBox(bdg, lineWhite, -cl * 0.5, 0.02, cz, 0.06, 0.008, cw);
      addBox(bdg, lineWhite, cl * 0.5, 0.02, cz, 0.06, 0.008, cw);
      addBox(bdg, lineWhite, 0, 0.02, cz - cw * 0.5, cl, 0.008, 0.06);
      addBox(bdg, lineWhite, 0, 0.02, cz + cw * 0.5, cl, 0.008, 0.06);
      addBox(bdg, lineWhite, 0, 0.02, cz, 0.06, 0.008, cw);
      // Service lines
      addBox(bdg, lineWhite, -1.98, 0.02, cz, 0.05, 0.008, cw);
      addBox(bdg, lineWhite, 1.98, 0.02, cz, 0.05, 0.008, cw);
      // Badminton net posts + weighted green base blocks + mesh net
      for (const s of [-1, 1]) {
        addBox(bdg, hoopGreenMat, 0, 0.11, cz + s * (cw * 0.5 + 0.16), 0.34, 0.22, 0.34);
        addCylinder(bdg, fenceIron, 0, 0.78, cz + s * (cw * 0.5 + 0.16), 0.03, 0.03, 1.56, 6);
      }
      addMeshPanel(bdg, footballNetMat, 0, 1.15, cz, cw, 0.72, Math.PI * 0.5, 22, 3);
      addBox(bdg, lineWhite, 0, 1.53, cz, 0.03, 0.05, cw);
    }
  }

  // --- 5. SE Corner 2:1 Scooter Shed + Car Ramp + Glass Stair House + Underground Garage Hall (#018/#027/#044/#085/#138) ---
  {
    const scooterBodyMat = makePaint(0xd4d8de, 0.34, 0.36);
    const scooterGunmetalMat = makePaint(0x525860, 0.32, 0.44);
    const scooterDarkMat = makePaint(0x22262b, 0.72, 0.16);
    const scooterSeatMat = makePaint(0x24211e, 0.78, 0.04);
    const scooterBrakeDiscMat = makePaint(0xb6bcc2, 0.25, 0.85);
    const scooterTailRedMat = makePaint(0xb8221e, 0.38, 0.18);
    const scooterPlateBlueMat = makePaint(0x275b96, 0.45, 0.12);
    const addElectricScooter = (parent: T.Object3D, x: number, y: number, z: number, rotY = 0, bodyColor?: T.Material, scale = 1.0) => {
      const sc = new T.Group();
      sc.position.set(x, y, z);
      sc.rotation.y = rotY;
      if (scale !== 1.0) sc.scale.setScalar(scale);
      const bMat = bodyColor ?? scooterBodyMat;
      // Front & rear tires + alloy wheel hubs + front brake disc
      for (const wz of [0.58, -0.56]) {
        addCylinder(sc, scooterDarkMat, 0, 0.21, wz, 0.21, 0.21, 0.105, 14, 0, 0, Math.PI * 0.5);
        addCylinder(sc, scooterBrakeDiscMat, 0, 0.21, wz, 0.12, 0.12, 0.112, 10, 0, 0, Math.PI * 0.5);
      }
      addCylinder(sc, scooterBrakeDiscMat, 0.06, 0.21, 0.58, 0.095, 0.095, 0.015, 10, 0, 0, Math.PI * 0.5);
      // Front fork legs & curved front fender mudguard
      for (const fs of [-0.075, 0.075]) {
        addRod(sc, scooterDarkMat, fs, 0.21, 0.58, fs, 0.66, 0.42, 0.022, 6);
      }
      addBox(sc, bMat, 0, 0.38, 0.6, 0.14, 0.07, 0.26, 0.42, 0, 0);
      // Lower floorboard deck & angled lower belly skirt
      addBox(sc, scooterDarkMat, 0, 0.23, 0.02, 0.36, 0.06, 0.82);
      addBox(sc, bMat, 0, 0.18, 0.0, 0.34, 0.07, 0.78);
      // Streamlined sloped front apron & inner leg shield
      addBox(sc, bMat, 0, 0.61, 0.46, 0.34, 0.54, 0.16, -0.34, 0, 0);
      addBox(sc, scooterDarkMat, 0, 0.58, 0.34, 0.30, 0.48, 0.10, -0.26, 0, 0);
      // Recessed front LED light bar & taller commuter upright smoked windscreen
      addBox(sc, floodlightHeadMat, 0, 0.75, 0.52, 0.24, 0.06, 0.04, -0.34, 0, 0);
      addBox(sc, scooterDarkMat, 0, 1.06, 0.41, 0.32, 0.34, 0.025, -0.30, 0, 0);
      // Tapered steering head, wide handlebars, rubber grips & instrument dash
      addCylinder(sc, scooterDarkMat, 0, 0.88, 0.37, 0.032, 0.038, 0.22, 8, -0.24, 0, 0);
      addCylinder(sc, scooterDarkMat, 0, 0.96, 0.34, 0.02, 0.02, 0.66, 8, Math.PI * 0.5, 0, Math.PI * 0.5);
      addBox(sc, scooterDarkMat, 0, 0.98, 0.35, 0.15, 0.05, 0.08, -0.3, 0, 0);
      // Tall chrome-stem rearview mirrors + oval mirror heads
      for (const ms of [-1, 1]) {
        addRod(sc, stainlessMat, ms * 0.22, 0.97, 0.34, ms * 0.29, 1.24, 0.31, 0.009, 6);
        addBox(sc, scooterDarkMat, ms * 0.31, 1.26, 0.30, 0.125, 0.085, 0.028, 0, ms * 0.25, 0);
        addBox(sc, stainlessMat, ms * 0.31, 1.26, 0.315, 0.11, 0.068, 0.008, 0, ms * 0.25, 0);
      }
      // Step-through sleek tapered rear body cowl, contoured saddle, rear grab rail, taillight & EV plate
      addBox(sc, bMat, 0, 0.48, -0.36, 0.30, 0.22, 0.56, 0.08, 0, 0);
      addBox(sc, scooterDarkMat, 0, 0.34, -0.28, 0.24, 0.14, 0.44);
      addBox(sc, scooterSeatMat, 0, 0.66, -0.28, 0.28, 0.11, 0.58, 0.12, 0, 0);
      addBox(sc, scooterDarkMat, 0, 0.68, -0.60, 0.24, 0.04, 0.10);
      addBox(sc, scooterTailRedMat, 0, 0.52, -0.65, 0.16, 0.065, 0.04);
      addBox(sc, scooterDarkMat, 0, 0.36, -0.66, 0.13, 0.18, 0.04, 0.25, 0, 0);
      addBox(sc, scooterPlateBlueMat, 0, 0.34, -0.69, 0.12, 0.075, 0.015, 0.25, 0, 0);
      // Center kickstand
      addRod(sc, scooterDarkMat, -0.1, 0.16, -0.1, -0.14, 0.01, -0.16, 0.014, 6);
      parent.add(sc);
    };

    // 5a. Ground 2:1 Scooter Shed (26m N-S x 13m E-W, #044 / #085)
    const sh = UNDERGROUND_GARAGE.shed;
    const sg = placeAtPlan(sh.cx, sh.cy, sh.deg, grade);
    addBox(sg, cement, 0, 0.025, 0, sh.h, 0.05, sh.w);
    // Arched white/translucent steel roof canopy + arched truss purlins (#044)
    const archSegs = 6;
    for (let a = 0; a < archSegs; a++) {
      const u = (a + 0.5) / archSegs - 0.5;
      const offsetZ = u * sh.w;
      const rise = Math.cos(u * Math.PI) * 0.72;
      const tilt = -Math.sin(u * Math.PI) * 0.26;
      addBox(sg, canopyWhite, 0, 2.85 + rise, offsetZ, sh.h, 0.09, sh.w / archSegs + 0.14, tilt, 0, 0);
      addBox(sg, mullion, 0, 2.78 + rise, offsetZ, sh.h, 0.06, 0.08, tilt, 0, 0);
    }
    for (let r = 0; r <= 4; r++) {
      const px = (r / 4 - 0.5) * (sh.h - 2.4);
      for (const pz of [-sh.w * 0.42, 0, sh.w * 0.42]) {
        addBox(sg, dampBase, px, 0.16, pz, 0.28, 0.32, 0.28);
        addCylinder(sg, fenceIron, px, 1.45, pz, 0.07, 0.08, 2.9, 6);
        const [wx, wz] = locate([sh.cx + px, sh.cy - pz]);
        addCollider3D({
          x: wx,
          z: wz,
          hw: 0.18,
          hd: 0.18,
          minY: grade - 0.1,
          maxY: grade + 3.2,
          rotY: sg.rotation.y,
          kind: 'prop',
          tag: 'garage-shed-post',
        });
      }
      addRod(sg, mullion, px, 2.85, -sh.w * 0.48, px, 3.55, 0, 0.06, 6);
      addRod(sg, mullion, px, 3.55, 0, px, 2.85, sh.w * 0.48, 0.06, 6);
    }
    // Parked electric scooters under ground shed (#044)
    const blueScooterMat = makePaint(0x4b7496, 0.46, 0.22);
    for (let row = -3; row <= 3; row++) {
      for (const col of [-2.8, 2.8]) {
        addElectricScooter(sg, row * 3.1, 0.05, col, col > 0 ? Math.PI * 0.5 : -Math.PI * 0.5, row % 2 === 0 ? scooterBodyMat : blueScooterMat);
      }
    }

    // 5b. Underground Garage Hall (floor at grade - 3.6m, clearH = 3.1m) (#018 / #085)
    const hall = UNDERGROUND_GARAGE.hall;
    const hg = placeAtPlan(hall.cx, hall.cy, hall.deg, grade);
    const fy = hall.floorYOffset;
    const ch = hall.clearH;
    // Self-illuminated matte interior finishes so underground garage is cleanly lit without dropped PointLights
    const garageWallWhite = makePaint(0xe8e6df, 0.82, 0.02, { emissive: 0xdedbd2, emissiveIntensity: 0.5 });
    const garageCeilingWhite = makePaint(0xe6e4dc, 0.84, 0.02, { emissive: 0xdcd9cf, emissiveIntensity: 0.5 });
    const garageSkirtMat = makePaint(0x4f5458, 0.84, 0.04, { emissive: 0x3c4044, emissiveIntensity: 0.24 });
    const orangeBandMat = makePaint(0xcf5d2d, 0.68, 0.06, { emissive: 0xb84c22, emissiveIntensity: 0.42 });
    const garageFloorMat = makePaint(0xa3a098, 0.74, 0.04, { emissive: 0x7d7b74, emissiveIntensity: 0.34 });
    const garageLineMat = makePaint(0xf0ede6, 0.76, 0.02, { emissive: 0xdedbd3, emissiveIntensity: 0.34 });
    const firePipeRedMat = makePaint(0xa2231c, 0.48, 0.26, { emissive: 0x6a1510, emissiveIntensity: 0.26 });
    const traySilverMat = makePaint(0x9ea4aa, 0.62, 0.22, { emissive: 0x6d7276, emissiveIntensity: 0.32 });
    const hydrantMat = new T.MeshStandardMaterial({
      map: createHydrantTexture(),
      emissive: new T.Color(0x5a241f),
      emissiveIntensity: 0.26,
      roughness: 0.55,
      metalness: 0.12,
    });
    const garageLightMat = new T.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new T.Color(0xfff4de),
      emissiveIntensity: 1.85,
      roughness: 0.25,
    });

    // Basement concrete slab
    addBox(hg, garageFloorMat, 0, fy - 0.1, 0, hall.h, 0.2, hall.w);
    // Basement ceiling slab split cleanly around carRamp NE opening (X[-17.5..+4.5], Z[-14.5..-10.0]) with zero sky gaps!
    addBox(hg, garageCeilingWhite, 0, fy + ch + 0.15, 2.25, hall.h, 0.3, hall.w - 4.5); // Full west ceiling X[-17.5..+17.5], Z[-10.0..+14.5]
    addBox(hg, garageCeilingWhite, 11.0, fy + ch + 0.15, -12.25, 13.0, 0.3, 4.5); // SE corner ceiling south of carRamp
    // Perimeter walls (with NE portal opening to carRamp and South opening to pedStairHouse)
    // North wall (-X)
    addBox(hg, garageWallWhite, -hall.h * 0.5, fy + ch * 0.5, 2.25, 0.35, ch, hall.w - 4.5);
    addBox(hg, garageSkirtMat, -hall.h * 0.5 + 0.18, fy + 0.12, 2.25, 0.04, 0.24, hall.w - 4.8);
    addBox(hg, orangeBandMat, -hall.h * 0.5 + 0.19, fy + 1.36, 2.25, 0.04, 0.62, hall.w - 4.8);
    // West wall (+Z): split around subterranean pedTunnel portal at X_local [+10.6, +14.8] (#027/#085)
    addBox(hg, garageWallWhite, -3.45, fy + ch * 0.5, hall.w * 0.5, 28.1, ch, 0.35);
    addBox(hg, garageSkirtMat, -3.45, fy + 0.12, hall.w * 0.5 - 0.18, 27.8, 0.24, 0.04);
    addBox(hg, orangeBandMat, -3.45, fy + 1.36, hall.w * 0.5 - 0.19, 27.8, 0.62, 0.04);
    addBox(hg, garageWallWhite, 16.15, fy + ch * 0.5, hall.w * 0.5, 2.7, ch, 0.35);
    addBox(hg, garageSkirtMat, 16.15, fy + 0.12, hall.w * 0.5 - 0.18, 2.5, 0.24, 0.04);
    addBox(hg, orangeBandMat, 16.15, fy + 1.36, hall.w * 0.5 - 0.19, 2.5, 0.62, 0.04);
    // Wall-engaged structural pilaster on West wall aligned with cx=-10 ceiling beam (#085 right!)
    addBox(hg, garageWallWhite, -10.0, fy + ch * 0.5, hall.w * 0.5 - 0.28, 0.72, ch, 0.42);
    addBox(hg, garageSkirtMat, -10.0, fy + 0.12, hall.w * 0.5 - 0.28, 0.75, 0.24, 0.45);
    addBox(hg, orangeBandMat, -10.0, fy + 1.36, hall.w * 0.5 - 0.28, 0.75, 0.62, 0.45);
    // East wall (-Z): only south segment (X > +5.5) so carRamp portal [-2..+5.5] stays open!
    addBox(hg, garageWallWhite, 11.5, fy + ch * 0.5, -hall.w * 0.5, 12.0, ch, 0.35);
    addBox(hg, garageSkirtMat, 11.5, fy + 0.12, -hall.w * 0.5 + 0.18, 11.8, 0.24, 0.04);
    addBox(hg, orangeBandMat, 11.5, fy + 1.36, -hall.w * 0.5 + 0.19, 11.8, 0.62, 0.04);
    // South wall (+X): closed full width (pedStairHouse connects via West subterranean tunnel!)
    addBox(hg, garageWallWhite, hall.h * 0.5, fy + ch * 0.5, 0, 0.35, ch, hall.w);
    addBox(hg, garageSkirtMat, hall.h * 0.5 - 0.18, fy + 0.12, 0, 0.04, 0.24, hall.w - 0.6);
    addBox(hg, orangeBandMat, hall.h * 0.5 - 0.19, fy + 1.40, 0, 0.04, 0.72, hall.w - 0.6);
    // Closer SW fire-zone partition wall at X_local = +16.1 extending to Z=-1.6, corner column at Z=+5.8 (#085!)
    addBox(hg, garageWallWhite, 16.1, fy + ch * 0.5, 3.2, 0.28, ch, 9.6);
    addBox(hg, garageSkirtMat, 15.94, fy + 0.12, 3.2, 0.04, 0.24, 9.6);
    addBox(hg, orangeBandMat, 15.93, fy + 1.54, 3.2, 0.04, 0.80, 9.6);
    addBox(hg, garageWallWhite, 16.8, fy + ch * 0.5, -1.6, 1.4, ch, 0.28);
    addBox(hg, orangeBandMat, 16.8, fy + 1.54, -1.75, 1.4, 0.80, 0.04);
    addBox(hg, garageWallWhite, 16.8, fy + ch * 0.5, 8.0, 1.4, ch, 0.28);
    // Clean SW corner wall & right-corner pilaster at Z=+6.45 (matching corner position in #085 at yaw=-2.30!)
    addBox(hg, garageWallWhite, 15.85, fy + ch * 0.5, 6.45, 0.72, ch, 0.52);
    addBox(hg, garageSkirtMat, 15.85, fy + 0.12, 6.45, 0.76, 0.24, 0.56);
    addBox(hg, orangeBandMat, 15.85, fy + 1.54, 6.45, 0.76, 0.80, 0.56);

    // East-bound subterranean connecting passage from aligned pedStairHouse (e=171..192) into garage hall (#027/#085)
    const tun = UNDERGROUND_GARAGE.pedTunnel;
    const tg = placeAtPlan(tun.cx, tun.cy, tun.deg, grade);
    addBox(tg, garageFloorMat, 0, fy - 0.1, 0, tun.h + 0.3, 0.2, tun.w);
    addBox(tg, garageCeilingWhite, 0, fy + ch + 0.14, 0, tun.h + 0.5, 0.26, tun.w);
    // North tunnel wall (full width) + South tunnel wall (runs east of pedStairHouse east edge)
    addBox(tg, garageWallWhite, -tun.h * 0.5, fy + ch * 0.5, 0, 0.32, ch, tun.w);
    addBox(tg, garageSkirtMat, -tun.h * 0.5 + 0.17, fy + 0.12, 0, 0.04, 0.24, tun.w);
    addBox(tg, orangeBandMat, -tun.h * 0.5 + 0.18, fy + 1.36, 0, 0.04, 0.62, tun.w);
    const tunSouthLen = tun.w - 7.0;
    const tunSouthCenterZ = -tun.w * 0.5 + tunSouthLen * 0.5;
    addBox(tg, garageWallWhite, tun.h * 0.5, fy + ch * 0.5, tunSouthCenterZ, 0.32, ch, tunSouthLen);
    addBox(tg, garageSkirtMat, tun.h * 0.5 - 0.17, fy + 0.12, tunSouthCenterZ, 0.04, 0.24, tunSouthLen);
    addBox(tg, orangeBandMat, tun.h * 0.5 - 0.18, fy + 1.36, tunSouthCenterZ, 0.04, 0.62, tunSouthLen);
    // West tunnel end wall flush with pedStairHouse west edge
    addBox(tg, garageWallWhite, 0, fy + ch * 0.5, tun.w * 0.5, tun.h + 0.4, ch, 0.32);
    addBox(tg, garageSkirtMat, 0, fy + 0.12, tun.w * 0.5 - 0.17, tun.h + 0.2, 0.24, 0.04);
    addBox(tg, orangeBandMat, 0, fy + 1.36, tun.w * 0.5 - 0.18, tun.h + 0.2, 0.62, 0.04);
    // Overhead LED lights & red fire sprinkler main down the connecting tunnel
    for (const tz of [-7.5, -2.5, 2.5, 7.5]) {
      addBox(tg, garageLightMat, 0, fy + ch - 0.04, tz, 0.18, 0.07, 2.2);
    }
    addCylinder(tg, firePipeRedMat, -tun.h * 0.5 + 0.55, fy + ch - 0.38, 0, 0.036, 0.036, tun.w - 0.8, 8, Math.PI * 0.5, 0, 0);

    // Concrete structural column grid + continuous wide orange band + downstand ceiling beams (#085 / #018)
    for (const cx of [-10.0, 0, 10.0]) {
      const beamSpan = cx < 4.5 ? hall.w - 4.75 : hall.w - 0.5;
      const beamCenterZ = cx < 4.5 ? 2.125 : 0;
      addBox(hg, garageCeilingWhite, cx, fy + ch - 0.22, beamCenterZ, 0.45, 0.44, beamSpan);
      for (const cz of [-8.0, 0, 8.0]) {
        addBox(hg, garageWallWhite, cx, fy + ch * 0.5, cz, 0.68, ch, 0.68);
        addBox(hg, garageSkirtMat, cx, fy + 0.12, cz, 0.71, 0.24, 0.71);
        addBox(hg, orangeBandMat, cx, fy + 1.36, cz, 0.71, 0.62, 0.71);
      }
      // Ceiling LED batten light fixtures
      for (const lz of [-4.2, 4.2, 12.0]) {
        addBox(hg, garageLightMat, cx - 3.6, fy + ch - 0.05, lz, 2.2, 0.07, 0.18);
      }
    }
    for (const cz of [-8.0, 0, 8.0]) {
      addBox(hg, garageCeilingWhite, 0, fy + ch - 0.22, cz, hall.h - 0.6, 0.44, 0.45);
    }
    // SW bay transverse downstand beam at corner Z_local=+6.45 & ceiling utility beam + bright fluorescent light tubes (#085!)
    addBox(hg, garageCeilingWhite, 13.8, fy + ch - 0.22, 6.45, 4.8, 0.44, 0.45);
    addBox(hg, garageCeilingWhite, 13.8, fy + ch - 0.22, 2.8, 0.42, 0.44, 8.8);
    addBox(hg, garageLightMat, 14.5, fy + ch - 0.06, 1.8, 0.18, 0.07, 2.2);
    addBox(hg, garageLightMat, 14.5, fy + ch - 0.06, 4.8, 0.18, 0.07, 2.2);

    // Fire Hydrant Cabinets + Red Sprinkler Pipe Network + Galvanized HVAC Duct/Cable Trays + Dome CCTV (#085 / #018)
    for (const hz of [-4.0, 5.5]) {
      // Recessed fire hydrant boxes on North wall
      addBox(hg, hydrantMat, -hall.h * 0.5 + 0.24, fy + 0.92, hz, 0.16, 1.48, 0.78);
      addCylinder(hg, firePipeRedMat, -hall.h * 0.5 + 0.26, fy + 2.25, hz + 0.44, 0.04, 0.04, 1.5, 8);
    }
    for (const hx of [-14.4, -6.0, 4.0]) {
      // Recessed fire hydrant boxes on West wall
      addBox(hg, hydrantMat, hx, fy + 0.92, hall.w * 0.5 - 0.24, 0.78, 1.48, 0.16);
      addCylinder(hg, firePipeRedMat, hx - 0.36, fy + 2.15, hall.w * 0.5 - 0.28, 0.036, 0.036, 1.68, 8);
    }
    // SW bay hero Fire Hydrant Cabinet (LEFT at Z=1.05) + vertical riser + overhead red sprinkler network + HVAC duct + dome CCTV (#085!)
    addBox(hg, hydrantMat, 15.86, fy + 0.98, 1.05, 0.15, 1.54, 0.80);
    addCylinder(hg, firePipeRedMat, 15.84, fy + 2.18, 0.75, 0.036, 0.036, 1.68, 8);
    addCylinder(hg, firePipeRedMat, 15.32, fy + ch - 0.56, 2.8, 0.042, 0.042, 8.6, 8, Math.PI * 0.5, 0, 0);
    addCylinder(hg, firePipeRedMat, 15.58, fy + ch - 0.56, 0.75, 0.034, 0.034, 0.56, 8, 0, 0, Math.PI * 0.5);
    for (const hz of [0.2, 1.8, 3.4, 5.0, 6.2]) {
      addCylinder(hg, firePipeRedMat, 15.32, fy + ch - 0.28, hz, 0.016, 0.016, 0.56, 6);
      addBox(hg, firePipeRedMat, 15.32, fy + ch - 0.02, hz, 0.08, 0.03, 0.08);
    }
    addBox(hg, traySilverMat, 13.9, fy + ch - 0.24, 2.6, 0.88, 0.34, 7.8);
    addCylinder(hg, traySilverMat, 14.95, fy + ch - 0.32, 2.8, 0.016, 0.016, 8.0, 6, Math.PI * 0.5, 0, 0);
    addRod(hg, traySilverMat, 14.95, fy + ch - 0.32, 2.4, 15.15, fy + ch - 0.62, 2.4, 0.014, 6);
    addBox(hg, garageWallWhite, 15.18, fy + ch - 0.64, 2.4, 0.14, 0.12, 0.14);
    addBox(hg, scooterDarkMat, 15.18, fy + ch - 0.71, 2.4, 0.09, 0.07, 0.09);
    // Overhead red fire sprinkler pipe lines + vertical hanger struts + galvanized cable trays (stop at Z=-10.0 to keep carRamp open!) (#085)
    for (const px of [-12.0, -4.0, 4.0]) {
      addCylinder(hg, firePipeRedMat, px, fy + ch - 0.52, 2.0, 0.042, 0.042, hall.w - 5.0, 8, Math.PI * 0.5, 0, 0);
      addBox(hg, traySilverMat, px + 1.2, fy + ch - 0.46, 2.0, 0.38, 0.08, hall.w - 5.0);
      for (const hz of [-8.0, 0, 8.0]) {
        addCylinder(hg, firePipeRedMat, px, fy + ch - 0.26, hz, 0.018, 0.018, 0.52, 6);
      }
    }
    // West-bay overhead red sprinkler main + ceiling hanger brackets + galvanized HVAC duct + dome CCTV (#085!)
    addCylinder(hg, firePipeRedMat, -12.8, fy + ch - 0.54, hall.w * 0.5 - 0.78, 0.038, 0.038, 10.5, 8, 0, 0, Math.PI * 0.5);
    addCylinder(hg, firePipeRedMat, -14.76, fy + ch - 0.54, hall.w * 0.5 - 0.54, 0.032, 0.032, 0.56, 8, Math.PI * 0.5, 0, 0);
    for (const hx of [-15.8, -13.6, -11.4, -9.2]) {
      addCylinder(hg, firePipeRedMat, hx, fy + ch - 0.27, hall.w * 0.5 - 0.78, 0.016, 0.016, 0.54, 6);
      addBox(hg, firePipeRedMat, hx, fy + ch - 0.02, hall.w * 0.5 - 0.78, 0.08, 0.03, 0.08);
    }
    // Large galvanized ceiling HVAC duct & thin silver conduits across West bay (#085 top-left)
    addBox(hg, traySilverMat, -13.0, fy + ch - 0.24, hall.w * 0.5 - 2.6, 11.0, 0.36, 0.95);
    addCylinder(hg, traySilverMat, -13.1, fy + ch - 0.32, hall.w * 0.5 - 1.15, 0.014, 0.014, 9.5, 6, 0, 0, Math.PI * 0.5);
    addRod(hg, traySilverMat, -13.2, fy + ch - 0.32, hall.w * 0.5 - 1.15, -13.2, fy + ch - 0.62, hall.w * 0.5 - 0.95, 0.014, 6);
    // Dome CCTV camera mounted beside West-bay fire pipe (#085)
    addBox(hg, garageWallWhite, -13.2, fy + ch - 0.64, hall.w * 0.5 - 0.92, 0.14, 0.12, 0.14);
    addBox(hg, scooterDarkMat, -13.2, fy + ch - 0.71, hall.w * 0.5 - 0.92, 0.09, 0.07, 0.09);

    // Parking bay lines, floor directional arrows & parked electric scooters inside garage (#085 / #018)
    for (let px = -15.5; px <= 12.0; px += 2.8) {
      addBox(hg, garageLineMat, px, fy + 0.015, -10.5, 0.09, 0.01, 4.4);
      addBox(hg, garageLineMat, px, fy + 0.015, 11.8, 0.08, 0.01, 4.6);
    }
    for (const pz of [1.4, 4.4, 7.4]) {
      addBox(hg, garageLineMat, 14.8, fy + 0.015, pz, 4.6, 0.01, 0.08);
    }
    addBox(hg, garageLineMat, 15.2, fy + 0.016, 3.6, 0.12, 0.01, 0.7);
    addBox(hg, garageLineMat, 15.2, fy + 0.016, 3.95, 0.24, 0.01, 0.24, 0, Math.PI * 0.25, 0);
    addBox(hg, garageLineMat, -13.8, fy + 0.016, 10.6, 0.7, 0.01, 0.12);
    addBox(hg, garageLineMat, -13.45, fy + 0.016, 10.6, 0.24, 0.01, 0.24, 0, Math.PI * 0.25, 0);
    addBox(hg, garageLineMat, -5.0, fy + 0.016, -4.0, 1.4, 0.01, 0.14);
    addBox(hg, garageLineMat, -4.35, fy + 0.016, -4.0, 0.35, 0.01, 0.35, 0, Math.PI * 0.25, 0);
    // Parked realistic electric scooters inside underground garage (#085 SW bay hero trio scaled 1.12x to foreground e-bikes!)
    for (const [sx, sz, srot, mat, scScale] of [
      [14.25, 1.95, 2.02, scooterGunmetalMat, 1.14],
      [13.95, 3.30, 2.16, scooterBodyMat, 1.12],
      [14.85, 4.85, 1.88, scooterBodyMat, 1.06],
      [-12.85, 12.55, -0.68, scooterBodyMat, 1.0],
      [-11.15, 10.75, -0.82, scooterGunmetalMat, 1.0],
      [-14.2, -2.6, Math.PI * 0.25, scooterBodyMat, 1.0],
      [-14.0, 1.8, Math.PI * 0.3, scooterGunmetalMat, 1.0],
      [-5.2, 2.2, Math.PI * 0.18, scooterBodyMat, 1.0],
      [-2.2, -1.8, Math.PI * 0.22, scooterGunmetalMat, 1.0],
      [-8.5, 11.2, 0, scooterBodyMat, 1.0],
      [-5.5, 11.4, 0.08, scooterGunmetalMat, 1.0],
      [-2.5, 11.1, -0.06, scooterBodyMat, 1.0],
      [1.5, 11.3, 0.04, scooterGunmetalMat, 1.0],
      [4.5, 11.2, -0.05, scooterBodyMat, 1.0],
      [-8.2, -11.2, Math.PI, scooterBodyMat, 1.0],
      [-5.2, -11.3, Math.PI - 0.06, scooterGunmetalMat, 1.0],
      [1.8, -11.1, Math.PI + 0.05, scooterBodyMat, 1.0],
      [4.8, -11.2, Math.PI, scooterGunmetalMat, 1.0],
    ] as const) {
      addElectricScooter(hg, sx, fy, sz, srot, mat, scScale);
    }

    // 5c. Car Ramp Entrance on East-North Side of Shed (#044 / #085)
    const ramp = UNDERGROUND_GARAGE.carRamp;
    const rg = placeAtPlan(ramp.cx, ramp.cy, ramp.deg, grade);
    const rampSegs = 12;
    const segLen = ramp.h / rampSegs;
    const rampSlopeLen = ramp.h * 0.88;
    const rampTilt = Math.atan(Math.abs(fy) / rampSlopeLen);
    for (let i = 0; i < rampSegs; i++) {
      const u = (i + 0.5) / rampSegs;
      const rx = (u - 0.5) * ramp.h;
      const t0 = Math.min(1, u / 0.88);
      const ry = fy * t0;
      const tilt = u <= 0.88 ? -rampTilt : 0;
      addBox(rg, asphalt, rx, ry - 0.06, 0, segLen + 0.14, 0.12, ramp.w, 0, 0, tilt);
      // Yellow/white curb safety stripe along ramp edges
      for (const s of [-1, 1]) {
        addBox(rg, lineYellow, rx, ry + 0.01, s * (ramp.w * 0.44), segLen + 0.06, 0.015, 0.14, 0, 0, tilt);
      }
    }
    // East retaining wall (full length) + West retaining wall (stops at u=0.80 so bottom 4.4m portal opens flush into garage hall!)
    addBox(rg, dampBase, 0, fy * 0.5 + 0.25, -(ramp.w * 0.5 + 0.2), ramp.h + 0.4, Math.abs(fy) + 0.8, 0.36);
    addBox(rg, coping, 0, 0.68, -(ramp.w * 0.5 + 0.2), ramp.h + 0.4, 0.14, 0.44);
    const westWallLen = ramp.h * 0.8;
    addBox(rg, dampBase, -ramp.h * 0.5 + westWallLen * 0.5, fy * 0.5 + 0.25, ramp.w * 0.5 + 0.2, westWallLen, Math.abs(fy) + 0.8, 0.36);
    addBox(rg, coping, -ramp.h * 0.5 + westWallLen * 0.5, 0.68, ramp.w * 0.5 + 0.2, westWallLen, 0.14, 0.44);
    // South retaining end wall
    addBox(rg, dampBase, ramp.h * 0.5 + 0.2, fy * 0.5 + 0.2, 0, 0.36, Math.abs(fy) + 0.6, ramp.w + 0.8);
    // Entry portal canopy & yellow/black height clearance bar at north entrance (#044)
    addBox(rg, canopyWhite, -ramp.h * 0.5 + 3.4, 2.78, 0, 7.2, 0.11, ramp.w + 1.0);
    addBox(rg, mullion, -ramp.h * 0.5 + 0.35, 2.32, 0, 0.2, 0.24, ramp.w + 0.4);
    addBox(rg, lineYellow, -ramp.h * 0.5 + 0.35, 2.32, 0, 0.22, 0.18, ramp.w * 0.8);
    for (const s of [-1, 1]) {
      addCylinder(rg, fenceIron, -ramp.h * 0.5 + 0.4, 1.4, s * (ramp.w * 0.5 + 0.2), 0.085, 0.085, 2.8, 8);
      addCylinder(rg, fenceIron, -ramp.h * 0.5 + 6.4, 1.4, s * (ramp.w * 0.5 + 0.2), 0.085, 0.085, 2.8, 8);
    }

    // 5d. Glass-House Switchback Pedestrian Stair Entrance Aligned with T5 NE Corner (#027 / #085 / #138)
    const st = UNDERGROUND_GARAGE.pedStairHouse;
    const stg = placeAtPlan(st.cx, st.cy, st.deg, grade);
    const glassWallMat = new T.MeshStandardMaterial({
      color: 0x263136,
      roughness: 0.14,
      metalness: 0.45,
      transparent: true,
      opacity: 0.66,
      side: T.DoubleSide,
    });
    // 3 crisp exterior concrete entrance steps on South side (+X local) (#027 / #138)
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const stepH = (sIdx + 1) * 0.12;
      const stepX = st.h * 0.5 + 1.0 - sIdx * 0.38;
      addBox(stg, cement, stepX, stepH * 0.5, 0, 0.42, stepH, st.w - 0.5);
      addBox(stg, coping, stepX, stepH + 0.015, 0, 0.44, 0.03, st.w - 0.48);
    }
    // Underground concrete shaft floor & perimeter retaining walls (North opens into pedTunnel!)
    addBox(stg, garageFloorMat, 0, fy - 0.1, 0, st.h + 0.2, 0.2, st.w + 0.2);
    addBox(stg, garageWallWhite, st.h * 0.5, fy * 0.5, 0, 0.28, Math.abs(fy) + 0.4, st.w + 0.2);
    addBox(stg, orangeBandMat, st.h * 0.5 - 0.15, fy + 1.36, 0, 0.04, 0.62, st.w - 0.2);
    for (const s of [-1, 1]) {
      addBox(stg, garageWallWhite, 0, fy * 0.5, s * (st.w * 0.5), st.h + 0.2, Math.abs(fy) + 0.4, 0.28);
      addBox(stg, orangeBandMat, 0, fy + 1.36, s * (st.w * 0.5 - 0.15), st.h - 0.2, 0.62, 0.04);
    }
    // Dwarf concrete plinth + tinted glass enclosure walls (North, East, West; South doorway)
    addBox(stg, dampBase, -st.h * 0.5, 0.26, 0, 0.26, 0.52, st.w);
    addBox(stg, glassWallMat, -st.h * 0.5, 1.65, 0, 0.05, 2.28, st.w - 0.24);
    for (const s of [-1, 1]) {
      addBox(stg, dampBase, 0, 0.26, s * (st.w * 0.5), st.h, 0.52, 0.26);
      addBox(stg, glassWallMat, 0, 1.65, s * (st.w * 0.5), st.h - 0.24, 2.28, 0.05);
      // Side steel mullions & horizontal window transoms
      for (const mx of [-st.h * 0.5, -st.h * 0.16, st.h * 0.16, st.h * 0.5]) {
        addBox(stg, mullion, mx, 1.5, s * (st.w * 0.5), 0.12, 2.95, 0.12);
      }
      addBox(stg, mullion, 0, 1.68, s * (st.w * 0.5), st.h + 0.08, 0.08, 0.09);
    }
    // South portal door frame & dark overhanging roof canopy (#027)
    for (const s of [-1, 1]) {
      addBox(stg, mullion, st.h * 0.5, 1.5, s * (st.w * 0.28), 0.12, 2.95, 0.12);
      addBox(stg, glassWallMat, st.h * 0.5, 1.65, s * (st.w * 0.39), 0.05, 2.28, st.w * 0.2);
    }
    addBox(stg, mullion, st.h * 0.5, 2.86, 0, 0.18, 0.16, st.w + 0.18);
    addBox(stg, slate, 0, 3.04, 0, st.h + 1.05, 0.22, st.w + 1.05, 0, 0, 0.04);
    addBox(stg, coping, 0, 3.16, 0, st.h + 1.15, 0.08, st.w + 1.15, 0, 0, 0.04);

    // Internal E-W switchback stair flights matching ownerNote #027 & site.ts sampleGarageEntryY:
    // Enter South door -> vestibule (+0.36m) -> go East down flight 1 (-lz: +1.35 -> -1.85) -> East mid-landing (-1.62m)
    // -> go West down flight 2 (+lz: -1.85 -> +1.35) -> West bottom landing (-3.60m) -> turn East into pedTunnel!
    const midY = fy * 0.45; // -1.62m
    // South entry vestibule slab (lx +1.75..+3.25)
    addBox(stg, cement, 2.5, 0.27, 0, 1.5, 0.18, st.w - 0.3);
    // Flight 1 (lx -0.15..+1.75, lz +1.35 -> -1.85): 10 steps descending East
    for (let i = 0; i < 10; i++) {
      const u = (i + 0.5) / 10;
      const stepZ = 1.35 - u * 3.2;
      const stepY = 0.36 + (midY - 0.36) * u;
      addBox(stg, cement, 0.8, stepY - 0.09, stepZ, 1.88, 0.18, 0.36);
    }
    // East mid-landing (lz -3.35..-1.85, lx -2.25..+1.75)
    addBox(stg, cement, -0.25, midY - 0.1, -2.6, 4.0, 0.2, 1.5);
    // Flight 2 (lx -2.25..-0.15, lz -1.85 -> +1.35): 10 steps descending West
    for (let i = 0; i < 10; i++) {
      const u = (i + 0.5) / 10;
      const stepZ = -1.85 + u * 3.2;
      const stepY = midY + (fy - midY) * u;
      addBox(stg, cement, -1.2, stepY - 0.09, stepZ, 2.08, 0.18, 0.36);
    }
    // West bottom landing & north passage floor (lz +1.35..+3.35, lx -3.25..-0.15)
    addBox(stg, cement, -1.7, fy - 0.08, 2.35, 3.1, 0.16, 2.0);
    // Stainless handrails dividing switchback lanes
    addRod(stg, stainlessMat, 1.75, 1.24, -1.85, 1.75, 1.24, 1.35, 0.025, 6);
    addRod(stg, stainlessMat, -0.15, 1.24, 1.35, -0.15, midY + 0.88, -1.85, 0.025, 6);
    addRod(stg, stainlessMat, -2.25, midY + 0.88, -1.85, -2.25, fy + 0.88, 1.35, 0.025, 6);
    addBox(stg, garageLightMat, 0, 2.86, 0, 0.22, 0.06, 2.2);

    // Tall white CCTV security pole right west of aligned glass stair house (#027 / #077)
    {
      const [cx, cz] = locate([170.1, 240.8]);
      addCylinder(g, floodlightPoleMat, cx, grade + 2.4, cz, 0.06, 0.085, 4.8, 8);
      addBox(g, floodlightPoleMat, cx, grade + 1.9, cz, 0.32, 0.44, 0.24);
      addRod(g, floodlightPoleMat, cx, grade + 4.75, cz, cx + 0.35, grade + 4.88, cz, 0.03, 6);
      addBox(g, whitewashMat, cx + 0.38, grade + 4.75, cz, 0.22, 0.22, 0.22);
    }
  }

  mountExtraCampusInteriorVisuals(g, tex, pal);
}

export { siteLevel };
