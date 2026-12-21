import * as T from 'three';
import {
  CAMPUS_GATES,
  CAMPUS_PERIMETER,
  CAMPUS_PLAZAS,
  CAMPUS_SHEDS,
  SW_CORNER_BLDG,
} from '../campusPlan';
import type { CampusZoneContext } from '../../worlds/school/campus/zoneContext';
import { mountBuildingInteriorVisuals } from '../buildingInteriors';
import { addBall, addBox, addCollider3D, addCylinder, addObstacle, addRod, batchStaticGroup, makePaint, seededRandom } from '../parts';
import { edges, grade, locate, unlocate, type SitePoint } from '../site';

export interface CampusElectricGateState {
  id: 'gate-south' | 'gate-north' | 'gate-east';
  name: string;
  worldX: number;
  worldZ: number;
  isOpen: boolean;
  openAmount: number;
  toggle: () => boolean;
  setOpen: (open: boolean) => void;
}

export interface CampusGateSystem {
  dynamicGroup: T.Group;
  gates: readonly CampusElectricGateState[];
  update: (dt: number) => boolean;
  findNearbyGate: (worldX: number, worldY: number, worldZ: number, maxDist?: number) => CampusElectricGateState | null;
  isOutsideCampusThreshold: (worldX: number, worldZ: number) => boolean;
}

let lastBuiltGateSystem: CampusGateSystem | null = null;

export function takeLastBuiltGateSystem(): CampusGateSystem | null {
  const sys = lastBuiltGateSystem;
  lastBuiltGateSystem = null;
  return sys;
}

/**
 * Zone A: Campus perimeter walls, South/North/East gates (#114/#019/#054/#070),
 * SW corner building (#142), A1 east stone parking plaza (#140),
 * tensile membrane carports (#140/#054/#139), and scooter sheds (#015/#019).
 */
export function buildGatesAndPerimeterZone(ctx: CampusZoneContext): void {
  lastBuiltGateSystem = null;
  const { group: g, tex, pal, nightWindowMat, placeAtPlan, strip, patch, ribbon, makePlaqueTexture } = ctx;
  const {
    wallWarmStone: warmStone,
    wallGateRed: gateRed,
    wallDampBase: dampBase,
    rock,
    coping,
    slate,
    bronze,
    mullion,
    trim,
    fenceIron,
    glass,
    lineWhite,
    lineYellow,
  } = pal;

  // --- Shared Procedural Canvas Textures & Matte Materials ---
  const makeStonePlazaMat = (): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const c2d = c.getContext('2d')!;
    const rng = seededRandom(1402026);
    c2d.fillStyle = '#808896';
    c2d.fillRect(0, 0, 512, 512);
    const rows = 16;
    const cols = 8;
    const rh = 512 / rows;
    const cw = 512 / cols;
    for (let r = 0; r < rows; r++) {
      const xShift = (r % 2) * (cw * 0.5);
      for (let col = -1; col <= cols; col++) {
        const shade = 166 + Math.floor((rng() - 0.5) * 20);
        const blueBias = 10 + Math.floor(rng() * 10);
        c2d.fillStyle = `rgb(${shade - 4},${shade},${Math.min(220, shade + blueBias)})`;
        c2d.fillRect(col * cw + xShift + 1.6, r * rh + 1.6, cw - 3.2, rh - 3.2);
      }
    }
    for (let i = 0; i < 3200; i++) {
      c2d.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(24,30,42,0.06)';
      c2d.fillRect(rng() * 512, rng() * 512, 2 + rng() * 3, 2 + rng() * 3);
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = T.RepeatWrapping;
    map.wrapT = T.RepeatWrapping;
    map.anisotropy = 8;
    const mat = new T.MeshStandardMaterial({
      map,
      normalMap: tex.exteriorBaseConcrete.normalMap,
      normalScale: new T.Vector2(0.42, 0.42),
      roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
      roughness: 0.82,
      metalness: 0.03,
    });
    return mat;
  };

  const makeRedBrickSidewalkMat = (): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const c2d = c.getContext('2d')!;
    const rng = seededRandom(542026);
    c2d.fillStyle = '#4f4946';
    c2d.fillRect(0, 0, 512, 512);
    const bw = 32;
    const bh = 16;
    for (let r = 0; r < 512 / bh; r++) {
      const off = (r % 2) * (bw * 0.5);
      for (let col = -1; col < 512 / bw + 1; col++) {
        const isRedBand = r % 10 === 0;
        const v = 104 + Math.floor((rng() - 0.5) * 20);
        c2d.fillStyle = isRedBand
          ? `rgb(${v + 24},${v - 14},${v - 16})`
          : `rgb(${v + 6},${v + 1},${v})`;
        c2d.fillRect(col * bw + off + 1.4, r * bh + 1.4, bw - 2.8, bh - 2.8);
      }
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = T.RepeatWrapping;
    map.wrapT = T.RepeatWrapping;
    map.anisotropy = 8;
    const mat = new T.MeshStandardMaterial({
      map,
      normalMap: tex.exteriorBaseConcrete.normalMap,
      normalScale: new T.Vector2(0.5, 0.5),
      roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
      roughness: 0.86,
      metalness: 0.02,
    });
    return mat;
  };

  const makeCalligraphyOverlayMat = (text: string, fontSize = 110): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 224;
    const c2d = c.getContext('2d')!;
    c2d.clearRect(0, 0, c.width, c.height);
    c2d.fillStyle = '#191b1d';
    c2d.font = `bold ${fontSize}px "Xingkai SC", "STXingkai", "Kaiti SC", "STKaiti", "Songti SC", serif`;
    c2d.textAlign = 'center';
    c2d.textBaseline = 'middle';
    c2d.fillText(text, c.width * 0.5, c.height * 0.54);
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 8;
    return new T.MeshStandardMaterial({
      map,
      alphaTest: 0.35,
      transparent: false,
      roughness: 0.78,
      metalness: 0.08,
      side: T.DoubleSide,
    });
  };

  const makeBannerMat = (text: string, redBg = true): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const c2d = c.getContext('2d')!;
    c2d.fillStyle = redBg ? '#a62620' : '#c6831e';
    c2d.fillRect(0, 0, 256, 512);
    c2d.strokeStyle = '#f2d27a';
    c2d.lineWidth = 8;
    c2d.strokeRect(10, 10, 236, 492);
    c2d.fillStyle = '#fbe9b2';
    c2d.font = 'bold 42px "Songti SC", "STSong", serif';
    c2d.textAlign = 'center';
    c2d.textBaseline = 'middle';
    text.split('').forEach((ch, idx) => {
      c2d.fillText(ch, 128, 100 + idx * 82);
    });
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    return new T.MeshStandardMaterial({
      map,
      roughness: 0.82,
      metalness: 0.02,
      side: T.DoubleSide,
    });
  };

  const makeNoticeBoardMat = (): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const c2d = c.getContext('2d')!;
    c2d.fillStyle = '#d8e3ec';
    c2d.fillRect(0, 0, 512, 256);
    c2d.fillStyle = '#1f4e79';
    c2d.fillRect(0, 0, 512, 46);
    c2d.fillStyle = '#ffffff';
    c2d.font = 'bold 24px sans-serif';
    c2d.textAlign = 'center';
    c2d.fillText('安徽省青阳中学 · 校务公开栏', 256, 31);
    c2d.fillStyle = '#b4c6d6';
    for (let i = 0; i < 3; i++) {
      c2d.fillRect(24 + i * 160, 64, 144, 168);
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    return new T.MeshStandardMaterial({
      map,
      roughness: 0.35,
      metalness: 0.08,
      emissive: new T.Color(0xc8dcf0),
      emissiveIntensity: 0.14,
    });
  };

  const stonePlazaMat = makeStonePlazaMat();
  const redBrickSidewalkMat = makeRedBrickSidewalkMat();
  const southCalligraphyMat = makeCalligraphyOverlayMat('安 徽 省 青 阳 中 学', 108);
  const swCharMat = makeCalligraphyOverlayMat('秉', 110);
  const bannerRedMat = makeBannerMat('百年青中', true);
  const bannerGoldMat = makeBannerMat('风华正茂', false);
  const noticeBoardMat = makeNoticeBoardMat();
  const guardSignTex = makePlaqueTexture('校园警务室', { bg: '#1c4f82', fg: '#f4f8fc', border: '#e5eef6', fontSize: 64 });
  const guardSignMat = new T.MeshStandardMaterial({ map: guardSignTex, roughness: 0.45, metalness: 0.1 });
  const plaqueBlueTex = makePlaqueTexture('安徽省示范高中', { bg: '#1e4268', fg: '#eef4fa', border: '#c4d2e0', fontSize: 54 });
  const plaqueBlueMat = new T.MeshStandardMaterial({ map: plaqueBlueTex, roughness: 0.55, metalness: 0.1 });

  // Pure white architectural LED strip & cool-blue-tinted night stucco (neutralizes #ffb454 orange streetlamps!) (#114)
  const whiteLedMat = makePaint(0xffffff, 0.16, 0.02, { emissive: 0xf4f9ff, emissiveIntensity: 2.9 });
  const southGateWallMat = makePaint(0xd2e0f6, 0.78, 0.02, { emissive: 0x9ab4da, emissiveIntensity: 0.2 });
  const southApronMat = makePaint(0x202530, 0.34, 0.16, { emissive: 0x0c121c, emissiveIntensity: 0.14 });
  const southSphereMat = makePaint(0xc8d6ec, 0.38, 0.08, { emissive: 0x344256, emissiveIntensity: 0.24 });
  const southLawnMat = makePaint(0x476b2d, 0.88, 0.0, { emissive: 0x16240c, emissiveIntensity: 0.28 });
  const gateRedLedMat = makePaint(0xff2b26, 0.25, 0.05, { emissive: 0xff2222, emissiveIntensity: 2.8 });
  const whiteTrunkMat = makePaint(0xd8d8d3, 0.92, 0.0);
  const trunkMat = makePaint(0x52463a, 0.95, 0.0);
  const hedgeMat = makePaint(0x314a27, 0.94, 0.0);
  // Crisp PTFE tensile membrane textures with subtle architectural bay seams (#140 / #139 / #054)
  const makePtfeCanopyMat = (baseHex: string, seamHex: string, seed: number): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const c2d = c.getContext('2d')!;
    const rng = seededRandom(seed);
    c2d.fillStyle = baseHex;
    c2d.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      c2d.fillStyle = rng() > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(40,42,48,0.04)';
      c2d.fillRect(rng() * 256, rng() * 256, 2 + rng() * 4, 2 + rng() * 4);
    }
    const grad = c2d.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, 'rgba(38,42,48,0.16)');
    grad.addColorStop(0.16, 'rgba(255,255,255,0.04)');
    grad.addColorStop(0.84, 'rgba(255,255,255,0.04)');
    grad.addColorStop(1, 'rgba(38,42,48,0.20)');
    c2d.fillStyle = grad;
    c2d.fillRect(0, 0, 256, 256);
    c2d.fillStyle = seamHex;
    c2d.fillRect(0, 0, 6, 256);
    c2d.fillRect(250, 0, 6, 256);
    c2d.fillRect(126, 0, 3, 256);
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = T.RepeatWrapping;
    map.wrapT = T.ClampToEdgeWrapping;
    map.anisotropy = 8;
    return new T.MeshStandardMaterial({
      map,
      roughness: 0.72,
      metalness: 0.04,
      side: T.DoubleSide,
    });
  };
  const canopyCleanWhite = makePtfeCanopyMat('#eef2f7', 'rgba(130,140,155,0.42)', 1409);
  const carportTanMat = makePtfeCanopyMat('#b8ab94', 'rgba(54,48,40,0.52)', 1399);
  const carportRibSteelMat = makePaint(0x6e757e, 0.45, 0.55);
  const mastWhiteMat = makePaint(0xeef1f5, 0.48, 0.22);
  // Warm clean pale-ivory concrete stucco with subtle architectural joint lines for SE corner (#142)
  const makeSwStuccoMat = (): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const c2d = c.getContext('2d')!;
    const rng = seededRandom(1422026);
    c2d.fillStyle = '#ddd1ba';
    c2d.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1600; i++) {
      c2d.fillStyle = rng() > 0.5 ? 'rgba(255,250,240,0.06)' : 'rgba(90,78,60,0.05)';
      c2d.fillRect(rng() * 256, rng() * 256, 2 + rng() * 4, 2 + rng() * 4);
    }
    c2d.strokeStyle = 'rgba(110,96,76,0.22)';
    c2d.lineWidth = 2;
    for (let y = 64; y < 256; y += 64) {
      c2d.beginPath();
      c2d.moveTo(0, y);
      c2d.lineTo(256, y);
      c2d.stroke();
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = T.RepeatWrapping;
    map.wrapT = T.RepeatWrapping;
    return new T.MeshStandardMaterial({
      map,
      roughness: 0.88,
      metalness: 0.02,
    });
  };
  const swStuccoMat = makeSwStuccoMat();
  const swDomeMat = makePaint(0xece4d6, 0.78, 0.03);
  const swBrickRedMat = makePaint(0xb65238, 0.84, 0.02);
  const swDarkGlassMat = makePaint(0x202a36, 0.18, 0.65);
  const telecomSilverMat = makePaint(0xe6e9ee, 0.42, 0.38);
  // Organic fine-twigged deciduous leaf spray texture (no flat star cutouts or spoke fans!) (#019 / #054 / #139)
  const makeNaturalLeafSprayTex = (): T.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const c2d = c.getContext('2d')!;
    const rng = seededRandom(192028);
    c2d.clearRect(0, 0, 256, 256);
    c2d.strokeStyle = 'rgba(62,44,28,0.48)';
    c2d.lineCap = 'round';
    const twigTips: [number, number][] = [];
    for (let b = 0; b < 5; b++) {
      const a0 = -Math.PI * 0.5 + (b - 2) * 0.38 + (rng() - 0.5) * 0.16;
      const len1 = 36 + rng() * 24;
      const mx = 128 + Math.cos(a0) * len1;
      const my = 164 + Math.sin(a0) * len1;
      c2d.lineWidth = 1.6;
      c2d.beginPath();
      c2d.moveTo(128, 198);
      c2d.quadraticCurveTo(128 + (rng() - 0.5) * 14, 180, mx, my);
      c2d.stroke();
      for (const sgn of [-0.5, 0.0, 0.5]) {
        const a1 = a0 + sgn + (rng() - 0.5) * 0.25;
        const len2 = 22 + rng() * 22;
        const tx = mx + Math.cos(a1) * len2;
        const ty = my + Math.sin(a1) * len2;
        c2d.lineWidth = 0.9;
        c2d.beginPath();
        c2d.moveTo(mx, my);
        c2d.lineTo(tx, ty);
        c2d.stroke();
        twigTips.push([tx, ty], [(mx + tx) * 0.5, (my + ty) * 0.5]);
      }
    }
    const palette = ['#e69a28', '#d4681c', '#b54212', '#eab33e', '#9c320e', '#c97c22', '#7d280b'];
    for (const [bx, by] of twigTips) {
      const clusterCount = 24 + Math.floor(rng() * 16);
      for (let i = 0; i < clusterCount; i++) {
        const ang = rng() * Math.PI * 2;
        const rad = Math.pow(rng(), 0.72) * 32;
        const lx = bx + Math.cos(ang) * rad;
        const ly = by + Math.sin(ang) * rad;
        if (lx < 6 || lx > 250 || ly < 6 || ly > 250) continue;
        const rx = 2.6 + rng() * 3.2;
        const ry = 1.5 + rng() * 2.1;
        c2d.save();
        c2d.translate(lx, ly);
        c2d.rotate(rng() * Math.PI);
        c2d.fillStyle = palette[Math.floor(rng() * palette.length)];
        c2d.beginPath();
        c2d.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        c2d.fill();
        c2d.restore();
      }
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    return map;
  };
  const autumnLeafMat = new T.MeshStandardMaterial({
    map: makeNaturalLeafSprayTex(),
    alphaTest: 0.36,
    roughness: 0.86,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  // Weathered architectural stone/concrete for Canteen exposed vertical columns & sky-reflecting glass (#019)
  const makeCanteenStoneMat = (): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const c2d = c.getContext('2d')!;
    const rng = seededRandom(19019);
    c2d.fillStyle = '#e8decb';
    c2d.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 2400; i++) {
      c2d.fillStyle = rng() > 0.5 ? 'rgba(255,252,244,0.06)' : 'rgba(68,58,44,0.05)';
      c2d.fillRect(rng() * 256, rng() * 512, 2 + rng() * 3, 3 + rng() * 8);
    }
    for (let s = 0; s < 32; s++) {
      const sx = rng() * 256;
      c2d.fillStyle = `rgba(60,52,42,${0.035 + rng() * 0.045})`;
      c2d.fillRect(sx, 0, 2 + rng() * 5, 160 + rng() * 240);
    }
    const grad = c2d.createLinearGradient(0, 0, 0, 512);
    grad.addColorStop(0, 'rgba(42,38,32,0.12)');
    grad.addColorStop(0.14, 'rgba(0,0,0,0)');
    grad.addColorStop(0.88, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(42,38,32,0.18)');
    c2d.fillStyle = grad;
    c2d.fillRect(0, 0, 256, 512);
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = T.RepeatWrapping;
    map.wrapT = T.ClampToEdgeWrapping;
    return new T.MeshStandardMaterial({
      map,
      normalMap: tex.exteriorBaseConcrete.normalMap,
      normalScale: new T.Vector2(0.32, 0.32),
      roughness: 0.82,
      metalness: 0.02,
    });
  };
  const canteenStoneMat = makeCanteenStoneMat();
  const canteenSunCreamMat = canteenStoneMat;
  const canteenDayGlassMat = makePaint(0x6e8296, 0.18, 0.52, { emissive: 0x222c36, emissiveIntensity: 0.14 });
  const canteenMullionMat = makePaint(0x282f38, 0.52, 0.45);
  const canteenRecessMat = makePaint(0x26292e, 0.88, 0.06);
  // Coarse weathered asphalt road overlay (#139 / #054 / #019)
  const makeCoarseAsphaltMat = (): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const c2d = c.getContext('2d')!;
    const rng = seededRandom(1392026);
    c2d.fillStyle = '#535860';
    c2d.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3600; i++) {
      const v = 64 + Math.floor(rng() * 54);
      c2d.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
      c2d.fillRect(rng() * 256, rng() * 256, 1.2 + rng() * 1.6, 1.2 + rng() * 1.6);
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = T.RepeatWrapping;
    map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    return new T.MeshStandardMaterial({
      map,
      normalMap: tex.exteriorBaseConcrete.normalMap,
      normalScale: new T.Vector2(0.45, 0.45),
      roughness: 0.9,
      metalness: 0.02,
    });
  };
  const coarseAsphaltMat = makeCoarseAsphaltMat();
  // Natural grass slope texture with fallen dry leaves (#054)
  const makeGrassLitterMat = (): T.MeshStandardMaterial => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const c2d = c.getContext('2d')!;
    const rng = seededRandom(540026);
    c2d.fillStyle = '#5b7828';
    c2d.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const gVal = 96 + Math.floor(rng() * 44);
      c2d.fillStyle = `rgb(${Math.floor(gVal * 0.78)},${gVal},${Math.floor(gVal * 0.34)})`;
      c2d.fillRect(rng() * 256, rng() * 256, 1.8 + rng() * 2.5, 1.8 + rng() * 3.0);
    }
    for (let i = 0; i < 220; i++) {
      c2d.fillStyle = rng() > 0.35 ? 'rgba(92,66,32,0.52)' : 'rgba(138,104,42,0.48)';
      c2d.fillRect(rng() * 256, rng() * 256, 1.8 + rng() * 3, 1.4 + rng() * 2.2);
    }
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    map.wrapS = T.RepeatWrapping;
    map.wrapT = T.RepeatWrapping;
    map.anisotropy = 4;
    return new T.MeshStandardMaterial({
      map,
      roughness: 0.94,
      metalness: 0.0,
    });
  };
  const grassLitterMat = makeGrassLitterMat();
  const darkShedRoofMat = makePaint(0x52555a, 0.76, 0.18, { side: T.DoubleSide });
  const flagColors = [
    makePaint(0xd9342a, 0.85, 0.0, { side: T.DoubleSide }),
    makePaint(0xebaf24, 0.85, 0.0, { side: T.DoubleSide }),
    makePaint(0x2e6eb8, 0.85, 0.0, { side: T.DoubleSide }),
    makePaint(0x369154, 0.85, 0.0, { side: T.DoubleSide }),
  ];

  const addWorldObstacle = (e: number, v: number, w: number, d: number, tag: string) => {
    const [wx, wz] = locate([e, v]);
    addObstacle(wx, wz, w, d, tag);
  };

  // Helper: Ground rail guide for interactive [E] retractable gates
  const addGateTrack = (parent: T.Group, x: number, zCenter: number, spanZ: number) => {
    addBox(parent, fenceIron, x, 0.025, zCenter, 0.14, 0.05, spanZ);
  };

  // --- 1. Campus Perimeter Wall with Weathered Concrete Plinth, Granite Coping & Iron Picket Fence ---
  const perimWorld = CAMPUS_PERIMETER.map(locate);
  const gateCenters = CAMPUS_GATES.map((gt) => ({ pos: locate(gt.pos), clear: Math.max(gt.w, gt.h) * 0.58 }));
  for (const [a, b] of edges(perimWorld)) {
    const mx = (a[0] + b[0]) * 0.5;
    const mz = (a[1] + b[1]) * 0.5;
    const nearGate = gateCenters.some((gc) => Math.hypot(mx - gc.pos[0], mz - gc.pos[1]) < gc.clear + 5);
    if (nearGate) continue;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    strip(dampBase, a, b, 0.42, grade + 0.42, 0.84, 0.2);
    strip(coping, a, b, 0.5, grade + 0.88, 0.11, 0.22);
    strip(fenceIron, a, b, 0.07, grade + 1.04, 0.06, 0.04);
    strip(fenceIron, a, b, 0.07, grade + 2.12, 0.07, 0.04);
    const pickets = Math.max(4, Math.floor(len / 0.85));
    for (let k = 1; k < pickets; k++) {
      const t = k / pickets;
      addBox(g, fenceIron, a[0] + dx * t, grade + 1.58, a[1] + dz * t, 0.036, 1.14, 0.036);
    }
    const posts = Math.max(2, Math.floor(len / 8));
    for (let i = 0; i <= posts; i++) {
      const t = i / posts;
      const px = a[0] + dx * t;
      const pz = a[1] + dz * t;
      addBox(g, dampBase, px, grade + 0.42, pz, 0.58, 0.84, 0.58);
      addBox(g, warmStone, px, grade + 1.5, pz, 0.48, 1.48, 0.48);
      addBox(g, coping, px, grade + 2.3, pz, 0.62, 0.14, 0.62);
      addBox(g, slate, px, grade + 2.41, pz, 0.44, 0.09, 0.44);
    }
  }

  // --- 2. Campus Gates + Interactive Electric Retractable Gates ---
  const northPlaqueTex = makePlaqueTexture('安徽省青阳中学 · 北门', { fontSize: 56 });
  const northPlaqueMat = new T.MeshStandardMaterial({
    map: northPlaqueTex,
    roughnessMap: tex.beigeWall.roughnessMap,
    roughness: 0.78,
    metalness: 0.05,
  });

  const dynamicGatesGroup = new T.Group();
  dynamicGatesGroup.name = 'campus-electric-gates';
  const gateSteelMat = makePaint(0xd0d6de, 0.34, 0.72);
  const gateBaseMat = makePaint(0x20252c, 0.62, 0.25);

  interface GateAnimLeaf {
    group: T.Group;
    anchorZ: number;
    fullSpan: number;
    sideSign: -1 | 1; // +1 means leaf extends toward +Z from anchorZ, -1 means toward -Z
  }

  interface InternalGateState extends CampusElectricGateState {
    targetOpen: boolean;
    leaves: GateAnimLeaf[];
    statusLedMat: T.MeshStandardMaterial;
  }

  const gateStates: InternalGateState[] = [];

  const buildScissorLeaf = (
    parent: T.Group,
    localX: number,
    anchorZ: number,
    fullSpan: number,
    sideSign: -1 | 1,
    statusMat: T.MeshStandardMaterial,
  ): GateAnimLeaf => {
    const rawLeaf = new T.Group();
    const dir = sideSign;
    const h = 1.42;

    // Lower motorized trolley base + guide wheels
    addBox(rawLeaf, gateBaseMat, 0, 0.14, dir * fullSpan * 0.5, 0.36, 0.18, fullSpan);
    const wheelCount = Math.max(3, Math.round(fullSpan / 1.4));
    for (let i = 0; i <= wheelCount; i++) {
      const wz = dir * (0.2 + (i / wheelCount) * (fullSpan - 0.4));
      addCylinder(rawLeaf, gateBaseMat, 0, 0.06, wz, 0.06, 0.06, 0.38, 8, 0, 0, Math.PI * 0.5);
    }

    // Telescoping vertical pickets & X scissor cross-bars
    const bays = Math.max(4, Math.round(fullSpan / 0.85));
    for (let i = 0; i <= bays; i++) {
      const pz = dir * ((i / bays) * fullSpan);
      const isHead = i === bays;
      addBox(rawLeaf, gateSteelMat, 0, h * 0.5 + 0.12, pz, isHead ? 0.26 : 0.14, h, isHead ? 0.22 : 0.055);
      if (i < bays) {
        const midZ = dir * (((i + 0.5) / bays) * fullSpan);
        const segLen = fullSpan / bays;
        const diagLen = Math.hypot(segLen, h * 0.72);
        const tilt = Math.atan2(segLen, h * 0.72) * dir;
        addBox(rawLeaf, gateSteelMat, 0.04, h * 0.54, midZ, 0.032, diagLen, 0.04, tilt, 0, 0);
        addBox(rawLeaf, gateSteelMat, -0.04, h * 0.54, midZ, 0.032, diagLen, 0.04, -tilt, 0, 0);
      }
    }
    // Top stainless rail + leading gate-head LED indicator strip
    addBox(rawLeaf, gateSteelMat, 0, h + 0.12, dir * fullSpan * 0.5, 0.22, 0.075, fullSpan);
    addBox(rawLeaf, statusMat, 0, h - 0.06, dir * (fullSpan - 0.06), 0.28, 0.1, 0.14);

    // Collapse ~25 individual gate bars into 2 draw calls (batched steel + emissive status LED).
    const leafRoot = batchStaticGroup(rawLeaf);
    leafRoot.position.set(localX, 0, anchorZ);
    parent.add(leafRoot);
    return { group: leafRoot, anchorZ, fullSpan, sideSign };
  };

  for (const gate of CAMPUS_GATES) {
    const gg = placeAtPlan(gate.pos[0], gate.pos[1], gate.deg, grade);
    const isSouth = gate.id === 'gate-south';
    const isEast = gate.id === 'gate-east';
    const span = isEast ? gate.h : gate.w;
    const depth = isEast ? gate.w : gate.h;
    const rotGroup = new T.Group();
    if (isEast) rotGroup.rotation.y = Math.PI * 0.5;
    gg.add(rotGroup);

    const dynGateGroup = new T.Group();
    dynGateGroup.position.copy(gg.position);
    dynGateGroup.rotation.y = gg.rotation.y + (isEast ? Math.PI * 0.5 : 0);
    dynamicGatesGroup.add(dynGateGroup);

    const statusLedMat = new T.MeshStandardMaterial({
      color: 0xff5a3c,
      roughness: 0.25,
      metalness: 0.05,
      emissive: new T.Color(0xff3824),
      emissiveIntensity: 2.2,
    });
    const leaves: GateAnimLeaf[] = [];
    const gateRotY = dynGateGroup.rotation.y;
    const gateCos = Math.cos(gateRotY);
    const gateSin = Math.sin(gateRotY);

    const registerGateCollider = (localX: number, halfSpanZ: number, tag: string) => {
      const wx = dynGateGroup.position.x + gateCos * localX;
      const wz = dynGateGroup.position.z - gateSin * localX;
      const stateRef: { current?: InternalGateState } = {};
      addCollider3D({
        x: wx,
        z: wz,
        hw: 0.34,
        hd: halfSpanZ,
        minY: grade - 0.5,
        maxY: grade + 3.4,
        rotY: gateRotY,
        kind: 'door',
        tag,
        isOpen: () => Boolean(stateRef.current && stateRef.current.openAmount >= 0.68),
      });
      return stateRef;
    };

    if (isSouth) {
      // === South Gate 1:1 (#114) ===
      const headerTop = 9.4;
      const portalH = 6.55;
      const portalHalfW = 7.45;
      const pierOuterZ = 13.6;
      const wallD = 3.5;

      for (const s of [-1, 1]) {
        const pierMidZ = s * (portalHalfW + (pierOuterZ - portalHalfW) * 0.5);
        const pierW = pierOuterZ - portalHalfW;
        addBox(rotGroup, slate, 0, 0.38, pierMidZ, wallD + 0.22, 0.76, pierW + 0.18);
        addBox(rotGroup, southGateWallMat, 0, headerTop * 0.5, pierMidZ, wallD, headerTop, pierW);

        // Stepped Hui-style horse-head shoulders outside ±13.6m
        addBox(rotGroup, slate, 0, 0.38, s * 14.4, wallD + 0.16, 0.76, 1.65);
        addBox(rotGroup, southGateWallMat, 0, 4.2, s * 14.4, wallD - 0.12, 8.4, 1.6);
        addBox(rotGroup, slate, 0, 8.48, s * 14.4, wallD + 0.2, 0.16, 1.78);

        addBox(rotGroup, slate, 0, 0.38, s * 15.95, wallD + 0.12, 0.76, 1.55);
        addBox(rotGroup, southGateWallMat, 0, 3.7, s * 15.95, wallD - 0.24, 7.4, 1.5);
        addBox(rotGroup, slate, 0, 7.48, s * 15.95, wallD + 0.14, 0.16, 1.68);

        // Twin tall narrow Hui decorative lattice windows per pier (#114)
        for (const wzOffset of [1.85, 4.25]) {
          const wz = s * (portalHalfW + wzOffset);
          const winW = 1.32;
          const winH = 5.2;
          const winCy = 0.76 + winH * 0.5;
          addBox(rotGroup, glass, 0, winCy, wz, wallD + 0.04, winH, winW);
          addBox(rotGroup, slate, 0, winCy, wz, wallD - 0.3, winH - 0.1, winW - 0.12);
          for (const fx of [wallD * 0.5 + 0.03, -wallD * 0.5 - 0.03]) {
            addBox(rotGroup, bronze, fx, 0.76 + 0.06, wz, 0.08, 0.1, winW);
            addBox(rotGroup, bronze, fx, 0.76 + winH - 0.06, wz, 0.08, 0.1, winW);
            addBox(rotGroup, bronze, fx, winCy, wz - winW * 0.48, 0.08, winH, 0.08);
            addBox(rotGroup, bronze, fx, winCy, wz + winW * 0.48, 0.08, winH, 0.08);
            for (const bz of [-0.32, 0, 0.32]) {
              addBox(rotGroup, bronze, fx, winCy + 0.55, wz + bz, 0.06, winH - 1.5, 0.05);
            }
            for (const hy of [1.15, 1.58, 2.02, 2.42]) {
              addBox(rotGroup, bronze, fx, hy, wz, 0.07, 0.06, winW - 0.1);
            }
            addBox(rotGroup, bronze, fx, 1.8, wz, 0.07, 1.3, 0.06);
            addBox(rotGroup, bronze, fx, 1.8, wz - 0.34, 0.07, 0.85, 0.055);
            addBox(rotGroup, bronze, fx, 1.8, wz + 0.34, 0.07, 0.85, 0.055);

            // Crisp pure white LED contour rectangle around each tall window (#114)
            const ledX = fx + (fx > 0 ? 0.045 : -0.045);
            addBox(rotGroup, whiteLedMat, ledX, 0.76, wz, 0.065, 0.08, winW + 0.14);
            addBox(rotGroup, whiteLedMat, ledX, 0.76 + winH + 0.03, wz, 0.065, 0.08, winW + 0.14);
            addBox(rotGroup, whiteLedMat, ledX, winCy, wz - winW * 0.52, 0.065, winH + 0.1, 0.08);
            addBox(rotGroup, whiteLedMat, ledX, winCy, wz + winW * 0.52, 0.065, winH + 0.1, 0.08);
          }
        }
      }

      // Main continuous header frieze over central portal
      const headerH = headerTop - portalH;
      addBox(rotGroup, southGateWallMat, 0, portalH + headerH * 0.5, 0, wallD, headerH, portalHalfW * 2 + 0.4);
      addBox(rotGroup, slate, 0, headerTop + 0.1, 0, wallD + 0.34, 0.2, pierOuterZ * 2 + 0.25);

      // Coffered soffit ceiling beams
      for (const bx of [-0.95, 0.95]) {
        addBox(rotGroup, southGateWallMat, bx, portalH - 0.16, 0, 0.34, 0.32, portalHalfW * 2);
      }
      for (const bz of [-4.6, 0, 4.6]) {
        addBox(rotGroup, southGateWallMat, 0, portalH - 0.16, bz, wallD, 0.32, 0.34);
      }

      // 4 Tall Cylindrical Columns inside Portal Opening (#114)
      for (const cz of [-5.1, 5.1]) {
        for (const cx of [-1.05, 1.05]) {
          addCylinder(rotGroup, slate, cx, 0.32, cz, 0.46, 0.5, 0.64, 16);
          addCylinder(rotGroup, southGateWallMat, cx, portalH * 0.5 + 0.1, cz, 0.38, 0.41, portalH - 0.5, 18);
          addCylinder(rotGroup, southGateWallMat, cx, portalH - 0.18, cz, 0.46, 0.41, 0.22, 16);
        }
      }

      // Interior guardroom windows on east (-Z) inner jamb wall (#114)
      addBox(rotGroup, nightWindowMat, 0.2, 4.35, -portalHalfW + 0.04, 2.2, 1.5, 0.08);
      addBox(rotGroup, mullion, 0.2, 4.35, -portalHalfW + 0.06, 0.08, 1.5, 0.1);
      addBox(rotGroup, nightWindowMat, 0.2, 1.8, -portalHalfW + 0.04, 2.2, 1.4, 0.08);

      // Direct alpha-tested wall calligraphy "安徽省青阳中学" centered on front & back frieze (#114)
      const signGeo = new T.PlaneGeometry(11.6, 2.2);
      const frontSign = new T.Mesh(signGeo, southCalligraphyMat);
      frontSign.position.set(wallD * 0.5 + 0.04, portalH + headerH * 0.52, 0);
      frontSign.rotation.y = Math.PI * 0.5;
      rotGroup.add(frontSign);
      const backSign = new T.Mesh(signGeo, southCalligraphyMat);
      backSign.position.set(-wallD * 0.5 - 0.04, portalH + headerH * 0.52, 0);
      backSign.rotation.y = -Math.PI * 0.5;
      rotGroup.add(backSign);

      // School plaques on inner portal jambs
      addBox(rotGroup, plaqueBlueMat, wallD * 0.5 + 0.04, 1.75, portalHalfW + 0.46, 0.06, 0.85, 0.62);
      addBox(rotGroup, coping, wallD * 0.5 + 0.04, 1.75, -portalHalfW - 0.46, 0.06, 0.85, 0.62);

      // Crisp pure white LED contour light strips (#114)
      for (const lx of [wallD * 0.5 + 0.085, -wallD * 0.5 - 0.085]) {
        addBox(rotGroup, whiteLedMat, lx, headerTop + 0.04, 0, 0.075, 0.085, pierOuterZ * 2 + 0.12);
        for (const s of [-1, 1]) {
          addBox(rotGroup, whiteLedMat, lx, 8.9, s * pierOuterZ, 0.075, 1.06, 0.085);
          addBox(rotGroup, whiteLedMat, lx, 8.42, s * 14.4, 0.075, 0.085, 1.68);
          addBox(rotGroup, whiteLedMat, lx, 7.9, s * 15.2, 0.075, 1.06, 0.085);
          addBox(rotGroup, whiteLedMat, lx, 7.42, s * 15.95, 0.075, 0.085, 1.58);
          addBox(rotGroup, whiteLedMat, lx, 4.1, s * 16.7, 0.075, 6.72, 0.085);
          addBox(rotGroup, whiteLedMat, lx, portalH * 0.5, s * portalHalfW, 0.075, portalH, 0.085);
        }
        addBox(rotGroup, whiteLedMat, lx, portalH + 0.02, 0, 0.075, 0.085, portalHalfW * 2 + 0.1);
      }

      // 14 Colorful pennant flags along top cornice (#114 / #140)
      for (let f = 0; f < 14; f++) {
        const fz = -12.4 + (f / 13) * 24.8;
        const fc = flagColors[f % flagColors.length];
        addCylinder(rotGroup, trim, 0, headerTop + 0.82, fz, 0.022, 0.028, 1.48, 6);
        addBox(rotGroup, fc, 0.34, headerTop + 1.25, fz, 0.68, 0.52, 0.025, 0, 0.22, -0.14);
      }

      // Left lower tiled wing wall + campus notice showcase + lawn verge (#114)
      addBox(rotGroup, slate, 0, 0.36, 22.0, 0.8, 0.72, 10.6);
      addBox(rotGroup, southGateWallMat, 0, 2.35, 22.0, 0.65, 3.4, 10.6);
      addBox(rotGroup, whiteLedMat, 0.36, 4.08, 22.0, 0.075, 0.08, 10.6);
      addBox(rotGroup, southLawnMat, 6.2, 0.09, 22.0, 11.8, 0.06, 11.2);
      addBox(rotGroup, slate, 2.6, 1.35, 21.8, 0.32, 2.4, 4.6);
      addBox(rotGroup, noticeBoardMat, 2.78, 1.48, 21.8, 0.04, 1.55, 4.2);
      addBox(rotGroup, trim, 2.78, 2.45, 21.8, 0.55, 0.12, 4.75);
      addBox(rotGroup, coping, 2.8, 0.68, 17.9, 0.08, 1.25, 0.85, 0, 0.25, -0.14);
      addBox(rotGroup, noticeBoardMat, 2.84, 0.72, 17.9, 0.04, 0.95, 0.72, 0, 0.25, -0.14);

      // Guide track + 3 glowing red gate-head lights inside portal (#114)
      addGateTrack(rotGroup, 0.35, 0, portalHalfW * 2 - 0.5);
      for (const gz of [-6.9, -1.6, 6.9]) {
        addBox(rotGroup, slate, 0.45, 0.78, gz, 0.22, 1.26, 0.36);
        addBox(rotGroup, gateRedLedMat, 0.57, 1.15, gz, 0.05, 0.18, 0.24);
      }
      // Symmetrical telescoping electric scissor gate leaves on South Gate (#114)
      leaves.push(buildScissorLeaf(dynGateGroup, 0.35, -6.75, 6.71, 1, statusLedMat));
      leaves.push(buildScissorLeaf(dynGateGroup, 0.35, 6.75, 6.71, -1, statusLedMat));
      const colRef = registerGateCollider(0.35, portalHalfW - 0.15, 'gate-south-retractable');

      const st: InternalGateState = {
        id: 'gate-south',
        name: '南大门',
        worldX: dynGateGroup.position.x + gateCos * 0.35,
        worldZ: dynGateGroup.position.z - gateSin * 0.35,
        isOpen: false,
        openAmount: 0,
        targetOpen: false,
        leaves,
        statusLedMat,
        toggle() {
          this.setOpen(!this.targetOpen);
          return this.targetOpen;
        },
        setOpen(open: boolean) {
          this.targetOpen = Boolean(open);
          this.isOpen = this.targetOpen;
        },
      };
      colRef.current = st;
      gateStates.push(st);

      // Continuous raised dark semi-gloss asphalt forecourt overriding road curbs across full 28m gate apron (#114)
      addBox(rotGroup, southApronMat, 7.6, 0.105, 0, 15.0, 0.03, 30.0);
      addBox(rotGroup, lineYellow, 1.8, 0.123, 0, 0.16, 0.008, 23.0);
      addBox(rotGroup, lineYellow, 11.4, 0.123, 0, 0.16, 0.008, 23.0);
      for (const gz of [-11.5, 11.5]) {
        addBox(rotGroup, lineYellow, 6.6, 0.123, gz, 9.6, 0.008, 0.16);
      }
      for (let d = -10.8; d <= 10.8; d += 3.0) {
        addBox(rotGroup, lineYellow, 6.6, 0.123, d, 12.2, 0.008, 0.13, 0, 0.72, 0);
        addBox(rotGroup, lineYellow, 6.6, 0.123, d, 12.2, 0.008, 0.13, 0, -0.72, 0);
      }
      addBox(rotGroup, lineWhite, 6.6, 0.125, 0, 3.0, 0.008, 0.26);
      addBox(rotGroup, lineWhite, 5.2, 0.125, -0.42, 0.95, 0.008, 0.22, 0, 0.6, 0);
      addBox(rotGroup, lineWhite, 5.2, 0.125, 0.42, 0.95, 0.008, 0.22, 0, -0.6, 0);

      // 6 Large Light-Grey Granite Stone Spheres on Circular Stepped Bases (#114)
      for (let i = 0; i < 6; i++) {
        const sz = -10.0 + i * 4.0;
        addCylinder(rotGroup, southSphereMat, 12.3, 0.17, sz, 0.48, 0.52, 0.14, 16);
        addCylinder(rotGroup, slate, 12.3, 0.28, sz, 0.4, 0.44, 0.1, 16);
        addBall(rotGroup, southSphereMat, 12.3, 0.7, sz, 0.42, 0.42, 0.42);
        addWorldObstacle(gate.pos[0] - sz, gate.pos[1] + 12.3, 0.98, 0.98, 'south-gate-sphere');
      }
    } else if (isEast) {
      // === Compact East Gate (#054 / #070 / #100) ===
      const pierH = 3.85;
      const pierOff = span * 0.44;
      const eastStoneMat = makePaint(0xd8d6ce, 0.84, 0.03, { finish: 'east-gate-stone' });
      for (const s of [-1, 1]) {
        const pz = s * pierOff;
        addBox(rotGroup, slate, 0, 0.36, pz, 1.22, 0.72, 1.22);
        addBox(rotGroup, eastStoneMat, 0, pierH * 0.5 + 0.1, pz, 1.04, pierH - 0.2, 1.04);
        addBox(rotGroup, eastStoneMat, 0, pierH + 0.1, pz, 1.24, 0.2, 1.24);
        addBox(rotGroup, slate, 0, pierH + 0.24, pz, 0.96, 0.08, 0.96);
      }
      const gz = -pierOff - 2.15;
      // Perimeter plinth & roof cornice trims around hollow enterable guardroom-east
      for (const sx of [-1.42, 1.42]) {
        addBox(rotGroup, eastStoneMat, sx, 3.02, gz, 0.42, 0.24, 2.95);
        addBox(rotGroup, slate, sx, 3.2, gz, 0.48, 0.1, 3.1);
      }
      for (const sz of [gz - 1.35, gz + 1.35]) {
        addBox(rotGroup, eastStoneMat, 0, 3.02, sz, 3.5, 0.24, 0.42);
        addBox(rotGroup, slate, 0, 3.2, sz, 3.65, 0.1, 0.48);
      }
      addBox(rotGroup, nightWindowMat, 1.52, 1.7, gz, 0.08, 1.15, 1.65);
      addBox(rotGroup, nightWindowMat, 0, 1.7, gz + 1.27, 1.85, 1.15, 0.08);
      addBox(rotGroup, guardSignMat, 1.55, 2.58, gz, 0.06, 0.42, 1.75);
      addBox(rotGroup, dampBase, 0, 0.42, pierOff + 2.4, 0.42, 0.84, 3.8);
      addBox(rotGroup, eastStoneMat, 0, 0.88, pierOff + 2.4, 0.5, 0.11, 3.8);
      addBox(rotGroup, fenceIron, 0, 1.55, pierOff + 2.4, 0.05, 1.2, 3.8);
      addGateTrack(rotGroup, 0, -span * 0.12, span * 0.58);

      const eastHalf = pierOff - 0.55;
      leaves.push(buildScissorLeaf(dynGateGroup, 0, -eastHalf, eastHalf * 2, 1, statusLedMat));
      const colRef = registerGateCollider(0, eastHalf, 'gate-east-retractable');
      const st: InternalGateState = {
        id: 'gate-east',
        name: '东门',
        worldX: dynGateGroup.position.x,
        worldZ: dynGateGroup.position.z,
        isOpen: false,
        openAmount: 0,
        targetOpen: false,
        leaves,
        statusLedMat,
        toggle() {
          this.setOpen(!this.targetOpen);
          return this.targetOpen;
        },
        setOpen(open: boolean) {
          this.targetOpen = Boolean(open);
          this.isOpen = this.targetOpen;
        },
      };
      colRef.current = st;
      gateStates.push(st);
    } else {
      // === North Gate (#019 / #066 / #067) ===
      const gateH = 5.9;
      const pierOff = span * 0.42;
      for (const s of [-1, 1]) {
        const pz = s * pierOff;
        addBox(rotGroup, slate, 0, 0.46, pz, depth * 0.72, 0.92, 2.2);
        addBox(rotGroup, warmStone, 0, gateH * 0.48, pz, depth * 0.62, gateH * 0.9, 1.85);
        addBox(rotGroup, coping, 0, gateH * 0.52, pz, depth * 0.68, 0.14, 2.02);
        addBox(rotGroup, gateRed, 0, gateH * 0.94, pz, depth * 0.68, 0.44, 2.05);
      }
      const ngz = pierOff + 2.2;
      for (const sx of [-1.68, 1.68]) {
        addBox(rotGroup, coping, sx, 3.18, ngz, 0.42, 0.22, 3.15);
      }
      for (const sz of [ngz - 1.46, ngz + 1.46]) {
        addBox(rotGroup, coping, 0, 3.18, sz, 3.75, 0.22, 0.42);
      }
      for (const s of [-1, 1]) {
        addBox(rotGroup, nightWindowMat, 1.72, 1.65, ngz + s * 0.95, 0.1, 1.3, 0.65);
      }
      addBox(rotGroup, guardSignMat, 1.76, 2.68, ngz, 0.06, 0.42, 1.85);
      addBox(rotGroup, gateRed, 0, gateH, 0, depth * 0.84, 1.18, span + 1.8);
      addBox(rotGroup, coping, 0, gateH + 0.72, 0, depth * 0.94, 0.28, span + 2.3);
      addBox(rotGroup, slate, 0, gateH + 0.92, 0, depth * 1.0, 0.12, span + 2.6);
      addBox(rotGroup, northPlaqueMat, depth * 0.44, gateH, 0, 0.1, 0.98, 8.8);
      addBox(rotGroup, northPlaqueMat, -depth * 0.44, gateH, 0, 0.1, 0.98, 8.8);
      addGateTrack(rotGroup, 0, -pierOff + 2.8, 4.4);
      addGateTrack(rotGroup, 0, pierOff - 2.8, 4.4);
      for (let k = 0; k < 6; k++) {
        const sz = ((k + 0.5) / 6 - 0.5) * (span * 0.58);
        addBox(rotGroup, lineWhite, depth * 0.95, 0.016, sz, 2.2, 0.009, 0.44);
      }
      // Symmetrical telescoping electric scissor gate leaves on North Gate (#019)
      const northHalf = pierOff - 0.95;
      leaves.push(buildScissorLeaf(dynGateGroup, 0, -northHalf, northHalf - 0.04, 1, statusLedMat));
      leaves.push(buildScissorLeaf(dynGateGroup, 0, northHalf, northHalf - 0.04, -1, statusLedMat));
      const colRef = registerGateCollider(0, northHalf, 'gate-north-retractable');
      const st: InternalGateState = {
        id: 'gate-north',
        name: '北门',
        worldX: dynGateGroup.position.x,
        worldZ: dynGateGroup.position.z,
        isOpen: false,
        openAmount: 0,
        targetOpen: false,
        leaves,
        statusLedMat,
        toggle() {
          this.setOpen(!this.targetOpen);
          return this.targetOpen;
        },
        setOpen(open: boolean) {
          this.targetOpen = Boolean(open);
          this.isOpen = this.targetOpen;
        },
      };
      colRef.current = st;
      gateStates.push(st);

      // Off-campus sunlit residential backdrop across Hanlin Rd (#019)
      const bg = placeAtPlan(224.0, 6.0, 0, grade);
      addBox(bg, canteenSunCreamMat, 0, 12.0, 0, 14.0, 24.0, 32.0);
      addBox(bg, coping, 0, 24.2, 0, 14.5, 0.4, 32.5);
      for (let f = 0; f < 6; f++) {
        addBox(bg, f % 2 === 0 ? canteenDayGlassMat : glass, 7.06, 2.6 + f * 3.6, 0, 0.1, 1.7, 26.0);
      }
    }
  }

  lastBuiltGateSystem = {
    dynamicGroup: dynamicGatesGroup,
    gates: gateStates,
    update(dt: number): boolean {
      let moving = false;
      const rate = dt / 2.2;
      for (const gState of gateStates) {
        const target = gState.targetOpen ? 1 : 0;
        if (Math.abs(gState.openAmount - target) > 0.001) {
          moving = true;
          if (gState.openAmount < target) {
            gState.openAmount = Math.min(target, gState.openAmount + rate);
          } else {
            gState.openAmount = Math.max(target, gState.openAmount - rate);
          }
          const u = gState.openAmount;
          const eased = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
          const zScale = Math.max(0.11, 1 - eased * 0.89);
          for (const leaf of gState.leaves) {
            leaf.group.scale.z = zScale;
          }
          gState.statusLedMat.color.setHex(u > 0.65 ? 0x8ae6b2 : 0xff5a3c);
          gState.statusLedMat.emissive.setHex(u > 0.65 ? 0x4cd98d : 0xff3824);
        }
      }
      return moving;
    },
    findNearbyGate(worldX: number, worldY: number, worldZ: number, maxDist = 7.5): CampusElectricGateState | null {
      if (worldY > grade + 3.2) return null;
      let best: CampusElectricGateState | null = null;
      let bestDist = Infinity;
      for (const gState of gateStates) {
        const d = Math.hypot(worldX - gState.worldX, worldZ - gState.worldZ);
        if (d <= maxDist && d < bestDist) {
          bestDist = d;
          best = gState;
        }
      }
      return best;
    },
    isOutsideCampusThreshold(worldX: number, worldZ: number): boolean {
      const [pe, pv] = unlocate(worldX, worldZ);
      const anyOpen = gateStates.some((gState) => gState.openAmount >= 0.68);
      if (!anyOpen) return false;
      const outSouth = pv >= 486.2 && Math.abs(pe - 228.2) <= 34;
      const outNorth = pv <= 50.2 && Math.abs(pe - 227.7) <= 30;
      const outEast = pe >= 358.2 && Math.abs(pv - 254.8) <= 24;
      return outSouth || outNorth || outEast;
    },
  };

  // Helper: Smooth parametric multi-bay arched tensile membrane roof + curved steel arch ribs (#140 / #139 / #054)
  const addSculptedTensileRoof = (
    parent: T.Group,
    lenAlong: number,
    spanAcross: number,
    bays: number,
    roofMat: T.Material,
    ribMat: T.Material,
    alongX: boolean,
    opts: {
      eaveLowY: number;
      eaveHighY: number;
      archLift: number;
      scallopDip: number;
      edgePull: number;
      ribRadius?: number;
    },
  ) => {
    const uSegs = 14;
    const segsPerBay = 8;
    const vSegs = bays * segsPerBay;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const evalPoint = (u: number, v: number): [number, number, number] => {
      const bayPos = (v * bays) % 1;
      const bayWave = Math.sin(bayPos * Math.PI);
      const pull = 1 - opts.edgePull * bayWave * (2 * Math.abs(u));
      const across = u * spanAcross * pull;
      const along = (v - 0.5) * lenAlong;
      const baseY = opts.eaveLowY + (0.5 - u) * (opts.eaveHighY - opts.eaveLowY);
      const y = baseY + opts.archLift * (1 - 4 * u * u) - opts.scallopDip * bayWave;
      return alongX ? [along, y, across] : [across, y, along];
    };

    for (let iv = 0; iv <= vSegs; iv++) {
      const v = iv / vSegs;
      for (let iu = 0; iu <= uSegs; iu++) {
        const u = iu / uSegs - 0.5;
        const [px, py, pz] = evalPoint(u, v);
        positions.push(px, py, pz);
        uvs.push(v * bays, iu / uSegs);
      }
    }
    const stride = uSegs + 1;
    for (let iv = 0; iv < vSegs; iv++) {
      for (let iu = 0; iu < uSegs; iu++) {
        const a = iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const mesh = new T.Mesh(geo, roofMat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);

    const ribRadius = opts.ribRadius ?? 0.055;
    for (let b = 0; b <= bays; b++) {
      const v = b / bays;
      const ribPts: T.Vector3[] = [];
      for (let iu = 0; iu <= 8; iu++) {
        const u = (iu / 8 - 0.5) * 0.96;
        const [rx, ry, rz] = evalPoint(u, v);
        ribPts.push(new T.Vector3(rx, ry - 0.055, rz));
      }
      const ribGeo = new T.TubeGeometry(new T.CatmullRomCurve3(ribPts), 12, ribRadius, 6, false);
      const ribMesh = new T.Mesh(ribGeo, ribMat);
      ribMesh.castShadow = true;
      parent.add(ribMesh);
    }
  };

  // Helper: Multi-bay sculpted arched white tensile membrane carport with masts & V-stay cables (#140 / #139)
  const addTensileCarport = (
    parent: T.Group,
    lenAlong: number,
    spanAcross: number,
    bays: number,
    roofMat: T.Material,
    postMat: T.Material,
    alongX: boolean,
    mastSide: -1 | 1,
    roofBaseY = 2.74,
  ) => {
    addSculptedTensileRoof(parent, lenAlong, spanAcross, bays, roofMat, postMat, alongX, {
      eaveLowY: roofBaseY,
      eaveHighY: roofBaseY,
      archLift: 0.92,
      scallopDip: 0.08,
      edgePull: 0.045,
      ribRadius: 0.052,
    });
    const bayLen = lenAlong / bays;
    const mastEdge = mastSide * (spanAcross * 0.44);
    for (let i = 0; i <= bays; i++) {
      const posAlong = -lenAlong * 0.5 + i * bayLen;
      const px = alongX ? posAlong : mastEdge;
      const pz = alongX ? mastEdge : posAlong;
      addBox(parent, dampBase, px, 0.16, pz, 0.32, 0.32, 0.32);
      addCylinder(parent, postMat, px, 2.65, pz, 0.075, 0.105, 5.3, 8);
      const topY = 5.22;
      const ribY = roofBaseY + 0.06;
      if (alongX) {
        addRod(parent, postMat, px, topY, pz, px, ribY, -spanAcross * 0.46, 0.032, 6);
        addRod(parent, postMat, px, topY, pz, px, ribY, spanAcross * 0.46, 0.032, 6);
      } else {
        addRod(parent, postMat, px, topY, pz, -spanAcross * 0.46, ribY, pz, 0.032, 6);
        addRod(parent, postMat, px, topY, pz, spanAcross * 0.46, ribY, pz, 0.032, 6);
      }
    }
  };

  // --- 3. A1 East Stone Plaza / Surface Parking Lot (#140) + Road Chevron ---
  const a1Plaza = CAMPUS_PLAZAS.find((p) => p.id === 'plaza-a1-east');
  if (a1Plaza) {
    const worldPoly = a1Plaza.pts.map(locate);
    patch(stonePlazaMat, worldPoly, grade + 0.02, 3.4);
    for (const [a, b] of edges(worldPoly)) {
      strip(rock, a, b, 0.24, grade + 0.038, 0.11, 0.14);
    }
    // Extend cohesive light-grey stone pavers over adjacent plaza-gate-west-lot (#140)
    const gateWestLot = CAMPUS_PLAZAS.find((p) => p.id === 'plaza-gate-west-lot');
    if (gateWestLot) {
      const lotPoly = gateWestLot.pts.map(locate);
      patch(stonePlazaMat, lotPoly, grade + 0.019, 3.4);
      for (const [a, b] of edges(lotPoly)) {
        strip(rock, a, b, 0.22, grade + 0.036, 0.1, 0.14);
      }
      // Crisp white parking stalls across west lot
      strip(lineWhite, locate([198.0, 449.5]), locate([214.5, 449.5]), 0.11, grade + 0.027, 0.008);
      strip(lineWhite, locate([198.0, 455.0]), locate([214.5, 455.0]), 0.11, grade + 0.027, 0.008);
      strip(lineWhite, locate([198.0, 466.5]), locate([214.5, 466.5]), 0.11, grade + 0.027, 0.008);
      for (let pe = 198.2; pe <= 214.2; pe += 2.65) {
        strip(lineWhite, locate([pe, 449.5]), locate([pe, 455.0]), 0.09, grade + 0.027, 0.008);
        strip(lineWhite, locate([pe, 466.5]), locate([pe, 471.8]), 0.09, grade + 0.027, 0.008);
      }
    }
    // Full crisp white parking bay grid across plaza-a1-east (#140)
    strip(lineWhite, locate([171.5, 464.2]), locate([193.2, 464.2]), 0.11, grade + 0.028, 0.008);
    strip(lineWhite, locate([171.5, 469.6]), locate([193.2, 469.6]), 0.11, grade + 0.028, 0.008);
    for (let pe = 172.0; pe <= 192.6; pe += 2.6) {
      strip(lineWhite, locate([pe, 464.2]), locate([pe, 469.6]), 0.09, grade + 0.028, 0.008);
    }
    strip(lineWhite, locate([172.0, 444.5]), locate([193.0, 444.5]), 0.11, grade + 0.028, 0.008);
    strip(lineWhite, locate([172.0, 449.8]), locate([193.0, 449.8]), 0.11, grade + 0.028, 0.008);
    for (let pe = 172.5; pe <= 192.5; pe += 2.6) {
      strip(lineWhite, locate([pe, 444.5]), locate([pe, 449.8]), 0.09, grade + 0.028, 0.008);
    }
    // Low landscaped hedge planter bordering road north edge of A1 plaza (#140 — no extra north carport!)
    const hedgeBand = placeAtPlan(180.5, 441.5, -2.0, grade);
    addBox(hedgeBand, rock, 0, 0.14, 0, 1.35, 0.28, 27.2);
    addBox(hedgeBand, hedgeMat, 0, 0.62, 0, 1.05, 0.86, 26.8);

    // Crisp triangular yellow chevron gore on the T-junction east of A1 plaza (#140)
    const cg = placeAtPlan(195.8, 439.8, 0, grade + 0.02);
    addBox(cg, lineYellow, -1.6, 0, -1.3, 4.4, 0.008, 0.14, 0, 0.36, 0);
    addBox(cg, lineYellow, -1.6, 0, 1.3, 4.4, 0.008, 0.14, 0, -0.36, 0);
    for (let k = 0; k < 4; k++) {
      const xk = -3.0 + k * 0.85;
      const spanZ = 2.8 - k * 0.62;
      addBox(cg, lineYellow, xk, 0, 0, 0.12, 0.008, spanZ);
    }
    for (let pv = 443; pv <= 470; pv += 4.5) {
      const [bx, bz] = locate([194.2, pv]);
      addCylinder(g, rock, bx, grade + 0.34, bz, 0.14, 0.16, 0.68, 8);
      addObstacle(bx, bz, 0.34, 0.34, 'a1-plaza-bollard');
    }
  }

  // --- 4. Southeast Corner Binggong Building (#142, moved from SW to SE corner) ---
  {
    const sw = SW_CORNER_BLDG;
    const sg = placeAtPlan(sw.cx, sw.cy, sw.deg, grade);
    const swRot = sg.rotation.y;
    const swCos = Math.cos(swRot);
    const swSin = Math.sin(swRot);
    const addSwTowerCollider = (lx: number, lz: number, w: number, d: number, minY: number, maxY: number, tag: string) => {
      const wx = sg.position.x + swCos * lx + swSin * lz;
      const wz = sg.position.z - swSin * lx + swCos * lz;
      addCollider3D({ x: wx, z: wz, hw: w * 0.5, hd: d * 0.5, minY: grade + minY, maxY: grade + maxY, rotY: swRot, kind: 'roof', tag });
    };

    const rearH = 15.0;
    const frontH = 8.15;
    // Perimeter slate coping around 4F rooftop deck (open walkable deck inside!)
    for (const sx of [0.8 - 11.8, 0.8 + 11.8]) {
      addBox(sg, slate, sx, rearH + 0.18, 5.2, 0.48, 0.36, 10.1);
    }
    for (const sz of [5.2 - 4.85, 5.2 + 4.85]) {
      addBox(sg, slate, 0.8, rearH + 0.18, sz, 24.0, 0.36, 0.48);
    }
    // Clean pale-ivory exterior stucco cladding over rear 4F walls (keeping interiors & doors clear)
    addBox(sg, swStuccoMat, 0.8, rearH * 0.5 + 0.5, 0.34, 23.6, rearH - 1.0, 0.12);
    addBox(sg, swStuccoMat, -11.02, rearH * 0.5 + 0.5, 5.2, 0.12, rearH - 1.0, 9.7);
    addBox(sg, swStuccoMat, 12.62, rearH * 0.5 + 0.5, 5.2, 0.12, rearH - 1.0, 9.7);
    addBox(sg, dampBase, 0.8, 0.55, 9.95, 23.8, 1.1, 0.3);
    for (const sx of [-10.95, 12.55]) {
      addBox(sg, dampBase, sx, 0.55, 5.2, 0.3, 1.1, 9.9);
    }

    // North-East primary tall square tower with crisp 45° DIAMOND WINDOW & stepped silhouette (#142)
    addBox(sg, swStuccoMat, -5.8, (frontH + rearH) * 0.5, -0.85, 7.2, rearH - frontH, 2.5);
    addBox(sg, swStuccoMat, -5.8, (rearH + 18.6) * 0.5, 1.35, 7.2, 18.6 - rearH, 6.9);
    addBox(sg, slate, -5.8, 18.78, 1.35, 7.55, 0.36, 7.25);
    addSwTowerCollider(-5.8, -0.85, 7.2, 2.5, frontH, rearH, 'sw-ne-tower-front');
    addSwTowerCollider(-5.8, 1.35, 7.2, 6.9, rearH, 18.95, 'sw-ne-tower-crown');
    for (const py of [8.6, 11.8, 14.8]) {
      addBox(sg, coping, -5.8, py, -0.85, 7.28, 0.1, 2.58);
    }
    // Iconic 45° rotated Diamond Window on east (-Z) upper NE tower face (#142)
    addBox(sg, swDarkGlassMat, -5.8, 16.45, -2.14, 1.65, 1.65, 0.16, 0, 0, Math.PI * 0.25);
    addBox(sg, slate, -5.8, 16.45, -2.09, 1.94, 1.94, 0.1, 0, 0, Math.PI * 0.25);
    // Two stacked vertical brick-red vent panels on North (-X) flank of tall NE tower (#142)
    addBox(sg, swBrickRedMat, -9.44, 14.4, 0.6, 0.1, 3.4, 1.05);
    addBox(sg, swBrickRedMat, -9.44, 9.8, 0.6, 0.1, 2.8, 1.05);
    for (const wy of [12.4, 15.6]) {
      addBox(sg, swDarkGlassMat, -2.16, wy, -0.45, 0.12, 1.5, 1.35);
      addBox(sg, mullion, -2.14, wy, -0.45, 0.14, 0.08, 1.38);
    }

    // Center-South twin tower rising behind dome (17.2m) + connecting 3F/4F glazed gallery (#142)
    addBox(sg, swStuccoMat, 1.4, (rearH + 17.2) * 0.5, 4.6, 6.2, 17.2 - rearH, 6.8);
    addBox(sg, slate, 1.4, 17.38, 4.6, 6.5, 0.36, 7.1);
    addSwTowerCollider(1.4, 4.6, 6.2, 6.8, rearH, 17.55, 'sw-sr-tower-crown');
    addBox(sg, swDarkGlassMat, 1.4, 15.9, 1.14, 1.3, 1.55, 0.12);
    addBox(sg, mullion, 1.4, 15.9, 1.12, 1.36, 0.08, 0.14);

    // North-West stepped side tower (right side of #142 composition)
    addBox(sg, swStuccoMat, -11.9, 7.8, 5.2, 1.85, 15.6, 6.4);
    addBox(sg, swStuccoMat, -10.5, (rearH + 15.6) * 0.5, 5.2, 4.7, 15.6 - rearH, 6.4);
    addBox(sg, slate, -10.5, 15.76, 5.2, 4.95, 0.32, 6.65);
    addSwTowerCollider(-11.9, 5.2, 1.85, 6.4, 0, 15.9, 'sw-nw-tower-ext');
    addSwTowerCollider(-10.5, 5.2, 4.7, 6.4, rearH, 15.9, 'sw-nw-tower-crown');
    addBox(sg, swBrickRedMat, -10.5, 11.4, 1.94, 1.05, 4.4, 0.12);
    addBox(sg, swBrickRedMat, -10.5, 6.2, 1.94, 1.05, 3.2, 0.12);
    addBox(sg, swBrickRedMat, -12.86, 11.4, 5.2, 0.12, 4.4, 1.05);
    addBox(sg, swBrickRedMat, -12.86, 6.2, 5.2, 0.12, 3.2, 1.05);

    // Front 2-story portico perimeter slate coping, stucco cladding & split dampBase skirt around East [E] entry (x in [-4.2, -1.4])
    for (const sx of [-0.4 - 11.45, -0.4 + 11.45]) {
      addBox(sg, swStuccoMat, sx, frontH * 0.5 + 0.5, -3.4, 0.14, frontH - 1.0, 7.4);
      addBox(sg, slate, sx, frontH + 0.16, -3.4, 0.45, 0.32, 7.6);
      addBox(sg, dampBase, sx, 0.52, -3.4, 0.3, 1.04, 7.4);
    }
    // Front portico cladding split cleanly around East [E] doorway (x in [-4.4, -1.2])
    addBox(sg, swStuccoMat, -8.1, frontH * 0.5 + 0.5, -7.06, 7.4, frontH - 1.0, 0.12);
    addBox(sg, swStuccoMat, 4.9, frontH * 0.5 + 0.5, -7.06, 12.2, frontH - 1.0, 0.12);
    addBox(sg, swStuccoMat, -2.8, (3.1 + frontH) * 0.5, -7.06, 3.4, frontH - 3.1, 0.12);
    addBox(sg, slate, -0.4, frontH + 0.16, -7.05, 23.3, 0.32, 0.45);
    addBox(sg, slate, -0.4, frontH + 0.16, 0.25, 23.3, 0.32, 0.45);
    addBox(sg, dampBase, -8.07, 0.52, -7.02, 7.75, 1.04, 0.28);
    addBox(sg, dampBase, 4.88, 0.52, -7.02, 12.55, 1.04, 0.28);
    // Projecting South (+X) solid ivory wing beyond front-portico envelope + solid wing collider
    addBox(sg, swStuccoMat, 8.8, frontH * 0.5, -7.8, 6.4, frontH, 1.6);
    addBox(sg, swStuccoMat, 11.5, frontH * 0.5, -5.8, 1.0, frontH, 5.6);
    addBox(sg, slate, 8.8, frontH + 0.16, -5.8, 6.65, 0.32, 5.85);
    addSwTowerCollider(8.8, -7.8, 6.4, 1.6, 0, frontH + 0.32, 'sw-south-wing-front');
    addSwTowerCollider(11.5, -5.8, 1.0, 5.6, 0, frontH + 0.32, 'sw-south-wing-side');
    addBox(sg, swDarkGlassMat, 5.56, 4.1, -6.2, 0.14, 5.5, 2.2);
    // Deep cantilevered upper portico fascia beam, slate parapet & 4 slender columns (#142)
    addBox(sg, swStuccoMat, -0.8, frontH - 0.52, -8.55, 24.8, 1.04, 1.45);
    addBox(sg, slate, -0.8, frontH + 0.14, -8.55, 25.2, 0.28, 1.7);
    for (const px of [-12.4, -6.0, 0.6, 5.4]) {
      addBox(sg, swStuccoMat, px, (frontH - 1.0) * 0.5, -8.6, 0.88, frontH - 1.0, 0.88);
      addBox(sg, dampBase, px, 0.45, -8.6, 1.02, 0.9, 1.02);
    }
    const fasciaSign = new T.Mesh(new T.PlaneGeometry(1.6, 1.2), swCharMat);
    fasciaSign.position.set(8.6, frontH - 2.1, -8.68);
    fasciaSign.rotation.y = Math.PI;
    sg.add(fasciaSign);

    // 3F/4F ribbon windows flush on rear main wall + 1F/2F dark glazed entrance curtain
    for (const wy of [9.8, 12.8]) {
      addBox(sg, swDarkGlassMat, -0.2, wy, 0.25, 6.6, 1.7, 0.14);
      for (const mx of [-2.4, -0.2, 2.0]) {
        addBox(sg, mullion, mx, wy, 0.21, 0.08, 1.7, 0.16);
      }
      addBox(sg, mullion, -0.2, wy, 0.21, 6.6, 0.08, 0.16);
    }
    addBox(sg, swDarkGlassMat, -6.72, 1.9, -7.12, 5.15, 1.9, 0.14);
    addBox(sg, swDarkGlassMat, 1.52, 1.9, -7.12, 5.95, 1.9, 0.14);
    addBox(sg, swDarkGlassMat, -2.4, 5.4, -7.12, 13.8, 1.95, 0.14);
    for (const m of [-8.4, -6.4, -4.4, -1.4, 1.6, 3.6]) {
      addBox(sg, mullion, m, 1.9, -7.2, 0.08, 1.9, 0.12);
    }
    for (let m = -8.4; m <= 3.6; m += 2.0) {
      addBox(sg, mullion, m, 5.4, -7.2, 0.08, 1.95, 0.12);
    }
    addBox(sg, rock, -1.8, 0.18, -9.4, 12.2, 0.36, 2.2);
    addBox(sg, rock, -1.8, 0.08, -10.7, 12.8, 0.16, 1.4);

    // Rooftop mechanical penthouse mounted cleanly over South wing (leaving terrace-door walkable)
    addBox(sg, swStuccoMat, 9.5, frontH + 1.25, -5.6, 4.1, 2.5, 3.9);
    addBox(sg, slate, 9.5, frontH + 2.58, -5.6, 4.35, 0.22, 4.15);
    addBox(sg, swBrickRedMat, 9.5, frontH + 1.25, -7.6, 1.5, 1.8, 0.1);
    addSwTowerCollider(9.5, -5.6, 4.1, 3.9, frontH, frontH + 2.68, 'sw-mech-penthouse');

    // Iconic wide shallow smooth off-white dome crowning the portico (#142)
    const domeGeo = new T.SphereGeometry(1, 32, 18, 0, Math.PI * 2, 0, Math.PI * 0.46);
    const dome = new T.Mesh(domeGeo, swDomeMat);
    dome.position.set(-0.6, frontH - 0.18, -3.7);
    dome.scale.set(7.6, 3.05, 5.55);
    dome.castShadow = true;
    dome.receiveShadow = true;
    sg.add(dome);
    const ringGeo = new T.TorusGeometry(1, 0.034, 8, 36);
    const ring = new T.Mesh(ringGeo, coping);
    ring.rotation.x = Math.PI * 0.5;
    ring.position.set(-0.6, frontH + 0.1, -3.7);
    ring.scale.set(7.55, 5.5, 1);
    sg.add(ring);

    // Tall Multi-Tier Telecom Monopole Tower rising high behind left shoulder of dome (#142)
    addCylinder(sg, telecomSilverMat, 6.4, 15.6, 2.2, 0.18, 0.42, 31.2, 12);
    for (const ay of [22.2, 24.8, 27.4]) {
      addCylinder(sg, mullion, 6.4, ay, 2.2, 0.68, 0.68, 0.14, 10);
      addCylinder(sg, telecomSilverMat, 6.4, ay + 0.65, 2.2, 0.72, 0.72, 0.06, 10);
      for (let p = 0; p < 6; p++) {
        const ang = (p / 6) * Math.PI * 2 + 0.3;
        addBox(sg, swDomeMat, 6.4 + Math.cos(ang) * 0.76, ay + 0.1, 2.2 + Math.sin(ang) * 0.76, 0.24, 1.45, 0.4, 0, -ang, 0);
      }
      for (let d = 0; d < 2; d++) {
        const dang = d * 2.1 - 0.5;
        addCylinder(sg, telecomSilverMat, 6.4 + Math.cos(dang) * 0.88, ay - 0.35, 2.2 + Math.sin(dang) * 0.88, 0.34, 0.34, 0.22, 10, Math.PI * 0.5, 0, dang);
      }
    }
    addBox(sg, telecomSilverMat, 6.4, 29.8, 2.2, 2.8, 0.14, 0.14);
    addBox(sg, telecomSilverMat, 6.4, 29.8, 2.2, 0.14, 0.14, 2.8);
    addCylinder(sg, telecomSilverMat, 6.4, 31.4, 2.2, 0.02, 0.06, 3.2, 6);
  }

  // --- 5. Campus Tensile Carports & Scooter Sheds (#140 / #139 / #054 / #019) ---
  // (All parked sedans & scooters are spawned via authentic GLBs in vehicles.ts)
  for (const shed of CAMPUS_SHEDS) {
    const sg = placeAtPlan(shed.cx, shed.cy, shed.deg, grade);
    const isWestRow = shed.id.startsWith('shed-west-');
    const isCanteenShed = shed.id === 'shed-canteen-w';
    const isTensileCarport = !isWestRow && !isCanteenShed;
    const spanAcross = Math.min(shed.w, shed.h);
    const lenAlong = Math.max(shed.w, shed.h);
    const alongX = shed.h >= shed.w;

    addBox(sg, dampBase, 0, 0.04, 0, shed.h + 0.24, 0.08, shed.w + 0.24);

    if (isTensileCarport && shed.id !== 'shed-e5-s') {
      const bays = Math.max(3, Math.round(lenAlong / 5.2));
      addTensileCarport(sg, lenAlong, spanAcross, bays, canopyCleanWhite, mastWhiteMat, alongX, 1, 2.74);
    } else if (shed.id === 'shed-e5-s') {
      // Sculpted continuous multi-bay arched tensile membrane carport with steel arch ribs (#054 / #139)
      addSculptedTensileRoof(sg, lenAlong, spanAcross + 0.9, 7, carportTanMat, carportRibSteelMat, false, {
        eaveLowY: 2.15,
        eaveHighY: 2.68,
        archLift: 1.02,
        scallopDip: 0.11,
        edgePull: 0.06,
        ribRadius: 0.075,
      });
      const mastEdge = -(spanAcross * 0.42);
      for (let b = 0; b <= 7; b++) {
        const posZ = -lenAlong * 0.5 + (b / 7) * lenAlong;
        addBox(sg, dampBase, mastEdge, 0.16, posZ, 0.3, 0.32, 0.3);
        addCylinder(sg, fenceIron, mastEdge, 2.55, posZ, 0.075, 0.1, 5.1, 8);
        addRod(sg, fenceIron, mastEdge, 4.95, posZ, spanAcross * 0.44, 2.38, posZ, 0.032, 6);
        addRod(sg, fenceIron, mastEdge, 2.68, posZ, -0.2, 3.25, posZ, 0.048, 6);
      }
    } else {
      const effSpan = isCanteenShed ? spanAcross * 0.86 : spanAcross;
      const archSteps = isWestRow ? 5 : 4;
      const roofMat = darkShedRoofMat;
      const postMat = fenceIron;

      for (let a = 0; a < archSteps; a++) {
        const u = (a + 0.5) / archSteps - 0.5;
        const offset = u * effSpan;
        const archRise = Math.cos(u * Math.PI) * (isCanteenShed ? 0.16 : 0.44);
        const tilt = -Math.sin(u * Math.PI) * (isCanteenShed ? 0.08 : 0.22);
        const roofY = isCanteenShed ? 2.08 : 2.35;
        if (alongX) {
          addBox(sg, roofMat, 0, roofY + archRise, offset, lenAlong, 0.08, effSpan / archSteps + 0.1, tilt, 0, 0);
        } else {
          addBox(sg, roofMat, offset, roofY + archRise, 0, effSpan / archSteps + 0.1, 0.08, lenAlong, 0, 0, -tilt);
        }
      }
      if (isCanteenShed) {
        addBox(sg, trim, 0, 2.06, effSpan * 0.49, lenAlong, 0.06, 0.06);
      }

      const posts = Math.max(2, Math.round(lenAlong / 6.2));
      for (let i = 0; i <= posts; i++) {
        const t = i / posts - 0.5;
        const posAlong = t * (lenAlong - 1.4);
        const px = alongX ? posAlong : 0;
        const pz = alongX ? 0 : posAlong;
        addBox(sg, dampBase, px, 0.16, pz, 0.28, 0.32, 0.28);
        addCylinder(sg, postMat, px, 1.25, pz, 0.065, 0.075, 2.42, 6);
      }
    }

    if (shed.id === 'shed-e5-s') {
      addBox(sg, hedgeMat, -spanAcross * 0.58, 0.58, 0, 1.05, 1.15, lenAlong);
    } else if (shed.id === 'shed-gate-w1') {
      addBox(sg, hedgeMat, spanAcross * 0.58, 0.46, 0, 0.85, 0.9, lenAlong);
    }
  }

  // --- 5B. Canteen Symmetrical Exposed Vertical Piers + Recessed Curtain Wall (#019) & West Bike Shelter ---
  {
    // NOTE: Canteen west wall (v=104..162) stays completely clear of scooter sheds;
    // the real scooter shed is shed-canteen-w (v=167..213) on the west side of Canteen South Plaza!
    // Canteen WEST facade (v=104..162, skipping door at v=139..143 -> local X [+6, +10]) (#019 right)
    const cg = placeAtPlan(235.05, 133.0, -2.0, grade);
    for (const [z0, z1] of [
      [-27.5, 5.5],
      [10.5, 27.5],
    ] as const) {
      addBox(cg, canteenDayGlassMat, (z0 + z1) * 0.5, 6.4, 0.16, z1 - z0, 10.6, 0.08);
    }
    for (const fy of [3.75, 7.6]) {
      addBox(cg, canteenRecessMat, -11.0, fy, 0.2, 33.0, 0.28, 0.1);
      addBox(cg, canteenRecessMat, 19.0, fy, 0.2, 17.0, 0.28, 0.1);
    }
    for (let mx = -26.0; mx <= 26.0; mx += 2.6) {
      if (mx >= 5.6 && mx <= 10.4) continue;
      addBox(cg, canteenMullionMat, mx, 6.4, 0.22, 0.08, 10.6, 0.09);
    }
    // Symmetrical full-height EXPOSED vertical structural piers proud of the glass wall (NO horizontal cross-grid!)
    for (const vx of [-27.0, -16.2, -5.4, 5.4, 16.2, 27.0]) {
      addBox(cg, dampBase, vx, 0.44, 0.72, 1.12, 0.88, 1.24);
      addBox(cg, canteenStoneMat, vx, 6.3, 0.72, 0.96, 12.6, 1.06);
    }
    addBox(cg, canteenStoneMat, 0, 12.42, 0.68, 55.6, 0.78, 1.24);
    addBox(cg, slate, 0, 12.88, 0.68, 55.9, 0.14, 1.36);

    // Canteen SOUTH facade (v=162.12, aligned with Sports East Gate, skipping south door [-1.8, +1.8]) (#019)
    const cs = placeAtPlan(261.7, 162.12, -2.0, grade);
    addBox(cs, canteenDayGlassMat, 0.16, 6.4, -13.6, 0.08, 10.6, 22.8);
    addBox(cs, canteenDayGlassMat, 0.16, 6.4, 13.6, 0.08, 10.6, 22.8);
    addBox(cs, canteenDayGlassMat, 0.16, 8.2, 0, 0.08, 7.2, 4.4);
    for (const fy of [3.75, 7.6]) {
      addBox(cs, canteenRecessMat, 0.2, fy, -13.6, 0.1, 0.28, 22.8);
      addBox(cs, canteenRecessMat, 0.2, fy, 13.6, 0.1, 0.28, 22.8);
    }
    for (let mz = -25.0; mz <= 25.0; mz += 2.5) {
      if (Math.abs(mz) < 2.2) continue;
      addBox(cs, canteenMullionMat, 0.22, 6.4, mz, 0.09, 10.6, 0.08);
    }
    for (const sz of [-25.0, -15.0, -5.0, 5.0, 15.0, 25.0]) {
      addBox(cs, dampBase, 0.72, 0.44, sz, 1.24, 0.88, 1.12);
      addBox(cs, canteenStoneMat, 0.72, 6.3, sz, 1.06, 12.6, 0.96);
    }
    addBox(cs, canteenStoneMat, 0.68, 12.42, 0, 1.24, 0.78, 51.8);
    addBox(cs, slate, 0.68, 12.88, 0, 1.36, 0.14, 52.1);

    // West-side white-post shaded bike shelter (clear of moved eastGate v=158.5..165.5, scooters from vehicles.ts) (#019 left)
    for (const [segV0, segV1] of [
      [112.0, 144.0],
      [166.5, 202.0],
    ] as const) {
      const midV = (segV0 + segV1) * 0.5;
      const segLen = segV1 - segV0;
      const wg = placeAtPlan(220.6, midV, -1.5, grade);
      addBox(wg, darkShedRoofMat, 0, 2.58, 0, segLen, 0.09, 2.7, -0.08, 0, 0);
      addBox(wg, hedgeMat, 0, 0.24, 1.25, segLen, 0.48, 0.48);
      const nPosts = Math.max(3, Math.round(segLen / 5.5));
      for (let p = 0; p <= nPosts; p++) {
        const px = -segLen * 0.46 + (p / nPosts) * (segLen * 0.92);
        addCylinder(wg, mastWhiteMat, px, 1.3, -1.15, 0.095, 0.105, 2.6, 8);
        addRod(wg, mastWhiteMat, px, 1.45, -1.15, px, 2.52, 0.4, 0.045, 6);
      }
    }
    // Low curb shrubs behind west roadside trees (skipping eastGate v=158.5..165.5)
    for (const [hv0, hv1] of [
      [66.0, 112.0],
      [166.5, 202.0],
    ] as const) {
      const hg = placeAtPlan(221.1, (hv0 + hv1) * 0.5, -1.5, grade);
      addBox(hg, hedgeMat, 0, 0.26, 0, hv1 - hv0, 0.52, 0.55);
    }
  }

  // --- 6. Exact Road-Aligned Details for North Gate (#019) & East Gate Approach (#054 / #139) ---
  // Helper to offset a point perpendicular to road segment A -> B in plan coordinates
  const addMidRoadStrip = (
    pA: readonly [number, number],
    pB: readonly [number, number],
    offset: number,
    width: number,
    y: number,
    mat: T.Material,
    dashed = false,
  ) => {
    const de = pB[0] - pA[0];
    const dv = pB[1] - pA[1];
    const len = Math.hypot(de, dv) || 1;
    // Right-hand normal (+v side when going West -> East)
    const ne = -dv / len;
    const nv = de / len;
    const aPlan: readonly [number, number] = [pA[0] + ne * offset, pA[1] + nv * offset];
    const bPlan: readonly [number, number] = [pB[0] + ne * offset, pB[1] + nv * offset];
    const wa = locate(aPlan);
    const wb = locate(bPlan);
    if (!dashed) {
      strip(mat, wa, wb, width, y, 0.008);
      return;
    }
    const wdx = wb[0] - wa[0];
    const wdz = wb[1] - wa[1];
    const wlen = Math.hypot(wdx, wdz) || 1;
    const dashes = Math.floor(wlen / 7.5);
    for (let d = 0; d < dashes; d++) {
      const t0 = (d * 7.5 + 1.0) / wlen;
      const t1 = Math.min(1, (d * 7.5 + 4.2) / wlen);
      if (t1 <= t0) continue;
      strip(mat, [wa[0] + wdx * t0, wa[1] + wdz * t0], [wa[0] + wdx * t1, wa[1] + wdz * t1], width, y, 0.008);
    }
  };

  const midSegments: readonly [readonly [number, number], readonly [number, number]][] = [
    [[232.0, 245.0], [311.17, 242.02]],
    [[311.17, 242.02], [350.0, 253.1]],
  ];
  for (const [sa, sb] of midSegments) {
    // Crisp world-tiled coarse-aggregate asphalt surface + yellow dashed centerline + white edge line (#139 / #054)
    patch(coarseAsphaltMat, ribbon(locate(sa), locate(sb), 8.2), grade + 0.011, 4.5);
    addMidRoadStrip(sa, sb, 0, 0.14, grade + 0.017, lineYellow, true);
    addMidRoadStrip(sa, sb, -3.9, 0.16, grade + 0.017, lineWhite, false);
  }
  patch(coarseAsphaltMat, ribbon(locate([227.66, 244.0]), locate([227.66, 63.0]), 8.2), grade + 0.009, 4.5);

  // Wide continuous grassy slope south of east road + foreground transverse brick walkway ONLY (#054)
  {
    const sa: readonly [number, number] = [264.0, 240.8];
    const sb: readonly [number, number] = [350.0, 253.0];
    const de = sb[0] - sa[0];
    const dv = sb[1] - sa[1];
    const len = Math.hypot(de, dv) || 1;
    const ne = -dv / len;
    const nv = de / len;
    const pt = (t: number, off: number): SitePoint => locate([sa[0] + de * t + ne * off, sa[1] + dv * t + nv * off]);

    // Continuous green grassy slope from road curb (off=4.1) across full lawn south to off=19.5 (NO road slicing middle!)
    const p00 = pt(0, 4.1);
    const p10 = pt(1, 4.1);
    const p11 = pt(1, 19.5);
    const p01 = pt(0, 19.5);
    const slopeGeo = new T.BufferGeometry();
    slopeGeo.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        [
          p00[0], grade + 0.04, p00[1],
          p10[0], grade + 0.04, p10[1],
          p11[0], grade + 0.58, p11[1],
          p01[0], grade + 0.58, p01[1],
        ],
        3,
      ),
    );
    slopeGeo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 34, 0, 34, 7.2, 0, 7.2], 2));
    slopeGeo.setIndex([0, 1, 2, 0, 2, 3]);
    slopeGeo.computeVertexNormals();
    const slopeMesh = new T.Mesh(slopeGeo, grassLitterMat);
    slopeMesh.receiveShadow = true;
    g.add(slopeMesh);

    // Foreground transverse herringbone brick walkway along WEST edge (e=273..279, horizontal across bottom of #054!)
    patch(
      redBrickSidewalkMat,
      [locate([273.5, 246.5]), locate([278.5, 246.8]), locate([279.6, 266.0]), locate([274.6, 265.8])],
      grade + 0.42,
      2.2,
    );
  }
  // North parking apron brick curb under E5 carport
  patch(
    redBrickSidewalkMat,
    [locate([276.0, 236.5]), locate([324.0, 238.5]), locate([324.0, 240.3]), locate([276.0, 238.3])],
    grade + 0.025,
    2.6,
  );

  // --- Realistic Alpha-Tested Leaf-Card Roadside Trees with White-Washed Trunks (#019 / #054 / #139 / #142) ---
  const leafCards: T.Matrix4[] = [];
  const leafColors: T.Color[] = [];
  const autumnLeafCards: T.Matrix4[] = [];
  const autumnLeafColors: T.Color[] = [];
  const treeRng = seededRandom(20260215);
  const dummyLeaf = new T.Object3D();

  const addRoadTree = (
    te: number,
    tv: number,
    scale: number,
    autumnMix = 0,
    opts?: {
      branches?: boolean;
      autumnTone?: 'red' | 'gold' | 'green';
      leanOut?: number;
      sparseTop?: boolean;
      lowCanopy?: boolean;
      bareWinter?: boolean;
      highTrunk?: boolean;
    },
  ) => {
    const [tx, tz] = locate([te, tv]);
    // Chalk-white lower trunk + upper dark bark + stone pit ring
    addCylinder(g, rock, tx, grade + 0.05, tz, 0.56, 0.6, 0.1, 10);
    const trunkScale = Math.min(scale, 1.15);
    addCylinder(g, whiteTrunkMat, tx, grade + 0.62, tz, 0.095 * trunkScale, 0.125 * trunkScale, 1.24, 8);
    const upperH = (opts?.highTrunk ? 2.95 : opts?.lowCanopy ? 1.75 : 2.45) * scale;
    addCylinder(g, trunkMat, tx, grade + 1.24 + upperH * 0.5, tz, 0.062 * trunkScale, 0.095 * trunkScale, upperH, 8);

    // Organic 3-level deciduous branching skeleton (#019)
    if (opts?.branches) {
      const forkY = grade + 1.24 + upperH * 0.68;
      const limbCount = opts?.bareWinter ? 7 : 6;
      for (let b = 0; b < limbCount; b++) {
        const ang = (b / limbCount) * Math.PI * 2 + treeRng() * 0.5;
        const midX = tx + Math.cos(ang) * (0.58 + treeRng() * 0.36) * scale;
        const midZ = tz + Math.sin(ang) * (0.58 + treeRng() * 0.36) * scale + (opts?.leanOut ?? 0) * 0.25;
        const midY = forkY + (0.95 + treeRng() * 0.5) * scale;
        addRod(g, trunkMat, tx, forkY, tz, midX, midY, midZ, 0.022 * trunkScale, 5);
        for (const sgn of [-0.46, 0.44]) {
          const tipX = midX + Math.cos(ang + sgn) * (0.52 + treeRng() * 0.36) * scale;
          const tipZ = midZ + Math.sin(ang + sgn) * (0.52 + treeRng() * 0.36) * scale + (opts?.leanOut ?? 0) * 0.2;
          const tipY = midY + (0.62 + treeRng() * 0.42) * scale;
          addRod(g, trunkMat, midX, midY, midZ, tipX, tipY, tipZ, 0.011 * trunkScale, 4);
          for (const sub of [-0.48, 0.48]) {
            const twX = tipX + Math.cos(ang + sgn + sub) * (opts?.bareWinter ? 0.42 : 0.3) * scale;
            const twZ = tipZ + Math.sin(ang + sgn + sub) * (opts?.bareWinter ? 0.42 : 0.3) * scale;
            addRod(g, trunkMat, tipX, tipY, tipZ, twX, tipY + (0.38 + treeRng() * 0.22) * scale, twZ, 0.0045 * trunkScale, 3);
          }
        }
      }
    }

    const crownBaseY = grade + 1.24 + upperH + (opts?.sparseTop ? 0.45 : opts?.lowCanopy ? 0.35 : 1.05) * scale;
    const isAutumn = opts?.autumnTone === 'red' || opts?.autumnTone === 'gold';
    const cardsPerTree = opts?.bareWinter ? 24 : opts?.sparseTop ? 10 : isAutumn ? 60 : scale >= 1.8 ? 84 : 52;
    const leanZ = opts?.leanOut ?? 0;
    for (let k = 0; k < cardsPerTree; k++) {
      const u = (k + 0.5) / cardsPerTree;
      const golden = k * 2.3999632;
      const elev = (u - 0.5) * (isAutumn ? 1.85 : 2.25);
      const rad = (opts?.bareWinter ? 0.25 + treeRng() * 0.65 : 0.3 + Math.sqrt(Math.max(0.08, 1 - elev * elev * 0.42)) * (0.95 + treeRng() * 0.52)) * scale;
      const s = (opts?.bareWinter ? 0.54 + treeRng() * 0.28 : isAutumn ? 0.88 + treeRng() * 0.42 : 0.94 + treeRng() * 0.7) * Math.min(scale, 2.05);
      dummyLeaf.position.set(
        tx + Math.cos(golden) * rad,
        crownBaseY + elev * (isAutumn ? 1.4 : 1.75) * scale,
        tz + Math.sin(golden) * rad + leanZ * (0.4 + u * 0.6),
      );
      dummyLeaf.rotation.set((treeRng() - 0.5) * 1.4, treeRng() * Math.PI, treeRng() * Math.PI * 2);
      dummyLeaf.scale.set(s, s, s);
      dummyLeaf.updateMatrix();
      const shade = (0.68 + 0.32 * u) * (0.82 + treeRng() * 0.32);
      if (opts?.autumnTone === 'red') {
        autumnLeafCards.push(dummyLeaf.matrix.clone());
        autumnLeafColors.push(new T.Color(shade * 1.08, shade * 0.68, shade * 0.46));
      } else if (opts?.autumnTone === 'gold') {
        autumnLeafCards.push(dummyLeaf.matrix.clone());
        autumnLeafColors.push(new T.Color(shade * 1.14, shade * 1.0, shade * 0.68));
      } else {
        const gShade = 0.74 + treeRng() * 0.46;
        leafCards.push(dummyLeaf.matrix.clone());
        leafColors.push(
          new T.Color(
            gShade * (1.02 + autumnMix * 0.36),
            gShade * (1.1 - autumnMix * 0.18),
            gShade * (0.72 - autumnMix * 0.42),
          ),
        );
      }
    }
  };

  // North road dense autumn avenue trees every ~7-8m extending south to v=230 (#019 — fiery red left + sparse winter branches right!)
  for (const tv of [230, 222, 214, 206, 198, 190, 182, 174, 166, 158, 150, 142, 134, 126, 118, 110, 102, 94, 86, 78, 70]) {
    const isNear = tv >= 134;
    const isRightForeground = tv >= 170;
    if (tv !== 166 && tv !== 158) {
      addRoadTree(222.0, tv, isNear ? 1.28 : 1.4, 0.85, {
        branches: true,
        autumnTone: tv >= 122 ? 'red' : 'gold',
        leanOut: 0.7,
        lowCanopy: true,
      });
    } else {
      addRoadTree(222.0, tv === 166 ? 167.2 : 156.8, 1.25, 0.85, {
        branches: true,
        autumnTone: 'red',
        leanOut: 0.7,
        lowCanopy: true,
      });
    }
    addRoadTree(232.3, tv - 1.5, isRightForeground ? 1.38 : 1.38, 0.72, {
      branches: true,
      autumnTone: tv >= 170 ? 'red' : 'gold',
      leanOut: -0.7,
      bareWinter: isRightForeground,
    });
  }
  // Low autumn-toned foliage screen behind left curb trees blocking pink sports track without green top blobs (#019 left)
  for (const tv of [200, 186, 174, 138, 126, 114, 102, 90, 78]) {
    addRoadTree(219.2, tv, 0.78, 0.85, { autumnTone: 'red', lowCanopy: true });
  }

  // Dense lush green camphor trees framing A1 East Stone Plaza & West Parking Lot (#140 — keep sightline clear!)
  for (const [te, tv, sc] of [
    [161.5, 443.5, 2.55],
    [162.5, 452.5, 2.65],
    [164.0, 461.5, 2.15],
    [162.5, 434.0, 1.75],
    [195.2, 460.0, 1.45],
    [194.8, 471.5, 1.7],
    [168.0, 474.0, 1.85],
    [179.0, 474.5, 1.8],
    [190.0, 475.5, 1.8],
    [203.0, 474.5, 1.65],
    [214.0, 473.5, 1.7],
    [214.5, 456.0, 1.5],
    [214.5, 444.5, 1.4],
  ] as const) {
    addRoadTree(te, tv, sc, 0.0, { autumnTone: 'green' });
  }
  // East gate road south lawn & dense multi-tier green wall hiding E5 completely (#054 / #139)
  const eastRoadTrees: readonly [number, number, number, boolean?, boolean?][] = [
    [284.0, 250.2, 1.32, false, true],
    [297.0, 250.0, 1.42, false, true],
    [309.5, 251.2, 1.35, false, true],
    [319.5, 253.0, 1.28, false, true],
    [335.5, 254.6, 1.22, false, true],
    [344.0, 256.4, 1.18, false, true],
    [275.0, 238.5, 1.15],
    // Multi-tier dense green tree wall strictly north of shed-e5-s (v <= 230.5 so cars stay bright and E5 stays hidden!)
    [279.0, 229.8, 1.55, true],
    [287.0, 230.0, 1.6, true],
    [295.0, 230.2, 1.6, true],
    [303.0, 230.2, 1.65, true],
    [311.0, 230.4, 1.65, true],
    [319.0, 230.5, 1.7, true],
    [327.0, 230.5, 1.65, true],
    [279.0, 228.2, 2.3, true],
    [287.0, 228.5, 2.4, true],
    [295.0, 228.8, 2.4, true],
    [303.0, 229.0, 2.4, true],
    [311.0, 229.2, 2.5, true],
    [319.0, 229.4, 2.5, true],
    [327.0, 229.6, 2.4, true],
    [279.0, 226.8, 3.5],
    [287.0, 227.0, 3.7],
    [295.0, 227.2, 3.8],
    [303.0, 227.4, 3.8],
    [311.0, 227.6, 3.9],
    [319.0, 227.8, 4.3],
    [327.0, 228.2, 4.3],
    [335.0, 229.8, 3.8],
    [324.5, 230.8, 2.2],
    [331.5, 233.0, 1.9],
    [339.5, 245.5, 1.1],
    // Lush south tree screen strictly BEHIND brick sidewalk (v>=258.5) + mid-height understory hiding E4 (#054 / #139)
    [296.0, 258.8, 2.85],
    [305.0, 259.2, 3.05],
    [314.0, 259.8, 3.15],
    [323.0, 260.4, 3.15],
    [332.0, 261.2, 2.95],
    [340.0, 262.0, 2.65],
    [347.5, 263.0, 2.45],
    [300.0, 260.2, 1.35, true],
    [310.0, 260.8, 1.4, true],
    [320.0, 261.4, 1.4, true],
    [330.0, 262.2, 1.4, true],
    [339.0, 262.8, 1.35, true],
    [346.5, 263.6, 1.3, true],
    // SE corner forecourt young camphor trees (#142 — moved from SW to SE flanking portico steps!)
    [358.8, 456.2, 0.58],
    [362.8, 454.8, 0.56],
    [378.2, 455.2, 0.6],
    [382.2, 456.6, 0.56],
  ];
  for (const [te, tv, sc, lowCanopy, highTrunk] of eastRoadTrees) {
    addRoadTree(te, tv, sc, 0.05, {
      ...(lowCanopy ? { lowCanopy: true } : {}),
      ...(highTrunk ? { highTrunk: true, branches: true } : {}),
    });
  }

  // Ornamental shrubs as dense low leaf-card clusters (#054)
  for (const [be, bv] of [
    [296.0, 258.8],
    [298.5, 259.6],
    [314.0, 254.6],
    [322.0, 255.8],
    [328.0, 259.5],
    [335.0, 260.2],
    [342.0, 261.0],
    [348.0, 261.8],
    [335.0, 257.6],
    [341.0, 258.4],
  ] as const) {
    const [bx, bz] = locate([be, bv]);
    for (let k = 0; k < 22; k++) {
      const ang = k * 2.399;
      const r = 0.25 + (k / 22) * 0.78;
      dummyLeaf.position.set(bx + Math.cos(ang) * r, grade + 0.42 + (treeRng() - 0.3) * 0.38, bz + Math.sin(ang) * r);
      dummyLeaf.rotation.set((treeRng() - 0.5) * 1.3, treeRng() * Math.PI, treeRng() * Math.PI * 2);
      const s = 0.55 + treeRng() * 0.35;
      dummyLeaf.scale.set(s, s, s);
      dummyLeaf.updateMatrix();
      leafCards.push(dummyLeaf.matrix.clone());
      leafColors.push(new T.Color(0.38, 0.44, 0.28));
    }
  }

  if (autumnLeafCards.length > 0) {
    const cardGeo = new T.PlaneGeometry(1.04, 1.04);
    const aInst = new T.InstancedMesh(cardGeo, autumnLeafMat, autumnLeafCards.length);
    for (let i = 0; i < autumnLeafCards.length; i++) {
      aInst.setMatrixAt(i, autumnLeafCards[i]);
      aInst.setColorAt(i, autumnLeafColors[i]);
    }
    aInst.instanceMatrix.needsUpdate = true;
    if (aInst.instanceColor) aInst.instanceColor.needsUpdate = true;
    aInst.castShadow = true;
    aInst.receiveShadow = true;
    aInst.computeBoundingSphere();
    g.add(aInst);
  }
  if (leafCards.length > 0) {
    const cardGeo = new T.PlaneGeometry(1.22, 1.22);
    const leafMat = new T.MeshStandardMaterial({
      map: tex.leafCluster,
      alphaTest: 0.35,
      roughness: 0.92,
      metalness: 0.0,
      side: T.DoubleSide,
    });
    const inst = new T.InstancedMesh(cardGeo, leafMat, leafCards.length);
    for (let i = 0; i < leafCards.length; i++) {
      inst.setMatrixAt(i, leafCards[i]);
      inst.setColorAt(i, leafColors[i]);
    }
    inst.instanceMatrix.needsUpdate = true;
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    g.add(inst);
  }

  // Dual Vertical Campus Banners on North Road (#019) & East Road (#054/#139) Streetlights
  const bannerPoles: readonly [number, number, number, boolean][] = [
    [223.1, 208.0, Math.PI * 0.5, true],
    [223.1, 192.0, Math.PI * 0.5, true],
    [223.1, 176.0, Math.PI * 0.5, true],
    [223.1, 155.0, Math.PI * 0.5, true],
    [223.1, 140.0, Math.PI * 0.5, true],
    [223.1, 124.0, Math.PI * 0.5, true],
    [223.1, 108.0, Math.PI * 0.5, true],
    [223.1, 92.0, Math.PI * 0.5, true],
    [223.1, 76.0, Math.PI * 0.5, true],
    [288.0, 246.6, Math.PI * 0.5, false],
    [309.0, 249.4, Math.PI * 0.5, false],
  ];
  for (const [pe, pv, rot, allRed] of bannerPoles) {
    const [lx, lz] = locate([pe, pv]);
    const bg = new T.Group();
    bg.position.set(lx, grade, lz);
    bg.rotation.y = rot;
    addCylinder(bg, pal.frameBlue, 0, 1.05, 0, 0.1, 0.115, 2.1, 8);
    addCylinder(bg, bronze, 0, 3.85, 0, 0.054, 0.085, 3.5, 8);
    addBox(bg, trim, 0, 5.58, 0.25, 0.16, 0.12, 0.65);
    addBox(bg, trim, 0, 3.65, 0, 1.18, 0.045, 0.045);
    addBox(bg, trim, 0, 2.45, 0, 1.18, 0.045, 0.045);
    addBox(bg, bannerRedMat, -0.34, 3.05, 0, 0.42, 1.16, 0.02);
    addBox(bg, allRed ? bannerRedMat : bannerGoldMat, 0.34, 3.05, 0, 0.42, 1.16, 0.02);
    g.add(bg);
  }

  for (const bldgId of [
    'bldg-sw-front-portico',
    'bldg-sw-rear-main',
    'guardroom-east',
    'guardroom-north',
    'bldg-a1-oval',
    'bldg-a1-wing',
  ]) {
    mountBuildingInteriorVisuals(bldgId, g, tex, pal);
  }
}
