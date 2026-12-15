import * as T from 'three';
import { MAIN_COMPLEX, PERGOLA_SEGMENTS, type PlanPoint } from '../campusPlan';
import { mountBuildingInteriorVisuals } from '../buildingInteriors';
import type { CampusZoneContext } from '../campusLandmarks3d';
import { addBox, addCylinder, addObstacle, addRod, seededRandom } from '../parts';
import { edges, grade, libraryWing, locate, m1EastWing, oval, rotunda, type SitePoint } from '../site';

function makeTexturedMaterial(
  color: number,
  pbr: { map: T.Texture; normalMap?: T.Texture; roughnessMap?: T.Texture },
  roughness: number,
  metalness = 0.03,
  normalStrength = 0.55,
): T.MeshStandardMaterial {
  return new T.MeshStandardMaterial({
    color,
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new T.Vector2(normalStrength, normalStrength),
    roughnessMap: pbr.roughnessMap,
    roughness,
    metalness,
  });
}

function makeWeatheredConcreteTexture(): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = seededRandom(2026115);
  ctx.fillStyle = '#c8c6c0';
  ctx.fillRect(0, 0, 512, 512);
  // Subtle horizontal concrete formwork & blotch weathering
  for (let i = 0; i < 180; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const w = 18 + rng() * 70;
    const h = 14 + rng() * 55;
    ctx.fillStyle = rng() > 0.45 ? `rgba(115,112,106,${0.04 + rng() * 0.08})` : `rgba(225,223,218,${0.05 + rng() * 0.08})`;
    ctx.fillRect(x, y, w, h);
  }
  // Vertical rain-wash runoff streaks (#115)
  for (let i = 0; i < 95; i++) {
    const x = rng() * 512;
    const y0 = rng() * 220;
    const len = 80 + rng() * 290;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, `rgba(74,73,69,${0.12 + rng() * 0.14})`);
    g.addColorStop(1, 'rgba(74,73,69,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y0, 3 + rng() * 11, len);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.RepeatWrapping;
  tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function makeRunningBondTileTexture(
  seed: number,
  mortar: string,
  rows: number,
  cols: number,
  gap: number,
  baseRGB: readonly [number, number, number],
  jitter: number,
  warmRange: number,
  speckles: number,
  speckleAlpha: number,
): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const ctx = c.getContext('2d')!;
  const rng = seededRandom(seed);
  ctx.fillStyle = mortar;
  ctx.fillRect(0, 0, 512, 512);
  const rowH = 512 / rows;
  const colW = 512 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (colW * 0.5);
    for (let k = -1; k <= cols; k++) {
      const x = k * colW + offset + gap * 0.5;
      const y = r * rowH + gap * 0.5;
      const d = Math.round((rng() - 0.5) * jitter);
      const w = Math.round((rng() - 0.35) * warmRange);
      ctx.fillStyle = `rgb(${baseRGB[0] + d + w},${baseRGB[1] + d},${baseRGB[2] + d})`;
      ctx.fillRect(x, y, colW - gap, rowH - gap);
    }
  }
  for (let i = 0; i < speckles; i++) {
    const v = Math.round(108 + rng() * 110);
    ctx.fillStyle = `rgba(${v},${v - 2},${v - 4},${speckleAlpha})`;
    ctx.fillRect(rng() * 512, rng() * 512, 2, 2);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.anisotropy = 8;
  return tex;
}

function makeWeishiPlaqueTexture(): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 224;
  const ctx = c.getContext('2d')!;
  const rng = seededRandom(26026);
  ctx.fillStyle = '#24140d';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(92,46,24,0.18)' : 'rgba(14,7,4,0.22)';
    ctx.fillRect(0, rng() * c.height, c.width, 1 + rng() * 2.5);
  }
  ctx.strokeStyle = '#9b3e28';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, c.width - 14, c.height - 14);
  ctx.strokeStyle = '#d3a154';
  ctx.lineWidth = 4;
  ctx.strokeRect(18, 18, c.width - 36, c.height - 36);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 116px "Kaiti SC", "STKaiti", "Songti SC", serif';
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 4;
  ctx.shadowBlur = 5;
  ctx.fillStyle = '#f2cc6e';
  ctx.fillText('唯  是  廊', c.width * 0.5, c.height * 0.54);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeLibraryGoldTextTexture(): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 300;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 186px "Kaiti SC", "STKaiti", "Songti SC", serif';
  ctx.fillStyle = '#3b2a0d';
  ctx.fillText('圖  書  館', c.width * 0.5 + 8, c.height * 0.53 + 10);
  ctx.fillStyle = '#684c17';
  ctx.fillText('圖  書  館', c.width * 0.5 + 3, c.height * 0.53 + 4);
  const grad = ctx.createLinearGradient(0, 40, 0, 260);
  grad.addColorStop(0, '#f7db82');
  grad.addColorStop(0.5, '#d8a63c');
  grad.addColorStop(1, '#9d721f');
  ctx.fillStyle = grad;
  ctx.fillText('圖  書  館', c.width * 0.5, c.height * 0.53);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function makeQyzxSculptureTexture(): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#1b4988';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#f2f5fa';
  ctx.font = 'bold 116px "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('2024', 44, 134);
  ctx.fillText('I', 324, 134);
  ctx.fillStyle = '#e0363e';
  ctx.fillText('♥', 376, 134);
  ctx.fillStyle = '#f2f5fa';
  ctx.font = 'bold 96px "PingFang SC", sans-serif';
  ctx.fillText('QYZX', 474, 134);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/**
 * Reusable outward-bowed pergola backrest slat geometry (origin at bottom center, +Z outward).
 */
function buildCurvedSlatGeometry(): T.BufferGeometry {
  const pts: [number, number][] = [
    [0.0, 0.0],
    [0.14, 0.026],
    [0.28, 0.072],
    [0.42, 0.054],
    [0.56, 0.0],
  ];
  const hw = 0.018;
  const ht = 0.012;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < pts.length; i++) {
    const [y, z] = pts[i];
    const v = i / (pts.length - 1);
    positions.push(-hw, y, z - ht, hw, y, z - ht, hw, y, z + ht, -hw, y, z + ht);
    uvs.push(0, v, 0.5, v, 1, v, 0.5, v);
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    for (let f = 0; f < 4; f++) {
      const f2 = (f + 1) % 4;
      indices.push(a + f, a + f2, b + f2, a + f, b + f2, b + f);
    }
  }
  const geo = new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a traditional Moon Gate (月洞门) portal frame in local group coords
 * (X across corridor, Y up, Z along corridor). Ring ends land cleanly inside the
 * square paneled pedestals at x = ±1.00m, y = 0.54m.
 */
function buildMoonGate(
  parent: T.Group,
  woodMat: T.Material,
  stoneMat: T.Material,
  clearHalfW: number,
  eaveH: number,
  plaqueMat?: T.Material,
): void {
  // Angle where circle meets pedestal inner-top corner (x = ±0.98, y = 0.56)
  const ringCy = 1.3;
  const ringR = 1.24;
  const ringThick = 0.105;
  const ringDepth = 0.14;
  const arcSegs = 28;
  const endAngle = Math.asin((0.52 - ringCy) / ringR);
  const startA = endAngle;
  const endA = Math.PI - endAngle;

  // Carved granite drum plinths & square wooden paneled pedestals on left & right
  for (const s of [-1, 1]) {
    const px = s * (clearHalfW - 0.31); // ±1.23m, spanning 0.97m..1.49m so ring embeds cleanly
    addCylinder(parent, stoneMat, px, 0.08, 0, 0.21, 0.24, 0.18, 12);
    addBox(parent, woodMat, px, 0.36, 0, 0.52, 0.44, 0.18);
    addBox(parent, woodMat, px, 0.59, 0, 0.56, 0.06, 0.21);
    addBox(parent, woodMat, px, 0.36, 0, 0.36, 0.28, 0.21);
  }

  // Circular wooden Moon Gate arch ring + subtle decorative boss studs
  for (let i = 0; i < arcSegs; i++) {
    const a0 = startA + (i / arcSegs) * (endA - startA);
    const a1 = startA + ((i + 1) / arcSegs) * (endA - startA);
    const am = (a0 + a1) * 0.5;
    const segLen = ringR * (a1 - a0) + 0.025;
    const x = Math.cos(am) * ringR;
    const y = ringCy + Math.sin(am) * ringR;
    addBox(parent, woodMat, x, y, 0, segLen, ringThick, ringDepth, 0, 0, am - Math.PI * 0.5);
    if (i % 3 === 1) {
      addCylinder(parent, woodMat, x, y, 0, 0.03, 0.03, ringDepth + 0.03, 8, Math.PI * 0.5, 0, 0);
    }
  }

  // Upper lintel & spandrel radial truss struts (#026)
  addBox(parent, woodMat, 0, eaveH - 0.06, 0, clearHalfW * 2, 0.12, 0.16);
  for (const s of [-1, 1]) {
    const postX = s * clearHalfW;
    addBox(parent, woodMat, s * (clearHalfW - 0.34), eaveH - 0.36, 0, 0.66, 0.05, 0.08);
    for (const deg of [12, 28, 44, 60, 75]) {
      const rad = (deg * Math.PI) / 180;
      const sx = s * Math.cos(rad) * (ringR + 0.02);
      const sy = ringCy + Math.sin(rad) * (ringR + 0.02);
      const tx = Math.abs(sx) < clearHalfW - 0.22 ? sx : postX;
      const ty = eaveH - 0.08;
      if (ty > sy + 0.05) {
        addRod(parent, woodMat, sx, sy, 0, tx, ty, 0, 0.024, 6);
      }
    }
  }

  // Hanging 「唯是廊」 plaque under upper arch apex
  if (plaqueMat) {
    addBox(parent, woodMat, 0, ringCy + ringR - 0.24, 0, 1.18, 0.36, 0.05);
    addBox(parent, plaqueMat, 0, ringCy + ringR - 0.24, 0, 1.14, 0.33, 0.064);
    for (const s of [-0.42, 0.42]) {
      addBox(parent, woodMat, s, ringCy + ringR - 0.02, 0, 0.035, 0.14, 0.035);
    }
  }
}

/**
 * Zone C: M1 North Rotunda, Curved East Wing, Library M1 Exterior & Courtyard (#115/#053/#094),
 * and the 3-segment "唯是廊" broken-line pergola on the north lawn (#021/#025/#026/#048/#056/#094).
 */
export function buildLibraryAndPergolaZone(ctx: CampusZoneContext): void {
  const { group: g, tex, pal, nightWindowMat, nightLampMat, lampPositions, placeAtPlan, strip, patch, ribbon } = ctx;
  const {
    wallStucco: wall,
    wallWarmStone: warmStone,
    wallDampBase: dampBase,
    sidewalk,
    rock,
    coping,
    bronze,
    mullion,
    pale,
    glass,
  } = pal;

  // Warm reddish-chestnut stained pergola timber & olive-moss bench paint (#025/#026/#048)
  const pergolaWood = makeTexturedMaterial(0xb56b4a, tex.doorWood, 0.76, 0.04, 0.58);
  const benchGreen = makeTexturedMaterial(0x74883a, tex.deskWood, 0.62, 0.03, 0.42);
  // Crisp weathered grey-white concrete facade for Library courtyard & M1 curved shell (#115/#094)
  const courtyardConcrete = makeTexturedMaterial(
    0xd8d6d0,
    { map: makeWeatheredConcreteTexture(), normalMap: tex.exteriorPlaster.normalMap, roughnessMap: tex.exteriorPlaster.roughnessMap },
    0.88,
    0.02,
    0.48,
  );
  const pergolaFloorMat = makeTexturedMaterial(
    0xd0cec8,
    {
      map: makeRunningBondTileTexture(2026048, '#8e8d88', 4, 3, 5, [171, 170, 167], 18, 0, 6500, 0.24),
      normalMap: tex.worn.normalMap,
      roughnessMap: tex.worn.roughnessMap,
    },
    0.87,
    0.02,
    0.45,
  );
  const brickPlazaMat = makeTexturedMaterial(
    0xc9c0bc,
    {
      map: makeRunningBondTileTexture(2026094, '#847b78', 12, 6, 3, [164, 153, 150], 20, 10, 3600, 0.16),
      normalMap: tex.worn.normalMap,
      roughnessMap: tex.worn.roughnessMap,
    },
    0.89,
    0.02,
    0.48,
  );
  const whitewashMat = new T.MeshStandardMaterial({
    color: 0xe6e3da,
    map: tex.exteriorPlaster.map,
    normalMap: tex.exteriorPlaster.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughness: 0.92,
    metalness: 0.0,
  });
  const trunkMat = new T.MeshStandardMaterial({
    map: tex.soil,
    normalMap: tex.exteriorBaseConcrete.normalMap,
    normalScale: new T.Vector2(0.8, 0.8),
    roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
    color: 0x6b6052,
    roughness: 0.95,
    metalness: 0.0,
  });

  // --- 1. M1 Curved East Wing, North Rotunda & Library North Wing ---
  {
    const wingH = 11.4;
    patch(coping, m1EastWing, wingH, 3);
    for (const [i, [a, b]] of edges(m1EastWing).entries()) {
      strip(wall, a, b, 0.42, (wingH + grade) * 0.5, wingH - grade, 0.12);
      strip(dampBase, a, b, 0.54, grade + 0.54, 1.08, 0.14);
      strip(rock, a, b, 0.6, grade + 1.1, 0.09, 0.14);
      strip(coping, a, b, 0.88, wingH - 0.16, 0.36, 0.12);
      strip(bronze, a, b, 0.94, wingH + 0.04, 0.07, 0.12);
      if (i % 2 === 0) {
        addBox(g, pale, a[0], (wingH + grade) * 0.5, a[1], 0.48, wingH - grade, 0.48);
      }
      for (let f = 0; f < 3; f++) {
        const y = f * 3.55 + 1.85;
        strip(f % 2 === 0 ? nightWindowMat : glass, a, b, 0.48, y, 1.75, -0.6);
        strip(pale, a, b, 0.58, y - 0.92, 0.12, -0.4);
        strip(coping, a, b, 0.56, f * 3.55 + 3.35, 0.15, 0.1);
      }
    }

    // Library 3-story North Wing connecting M1 Rotunda and M1 Oval Hall
    const libH = 11.2;
    patch(coping, libraryWing, libH, 3);
    for (const [i, [a, b]] of edges(libraryWing).entries()) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      strip(wall, a, b, 0.4, (libH + grade) * 0.5, libH - grade, 0.12);
      strip(dampBase, a, b, 0.52, grade + 0.52, 1.04, 0.12);
      strip(rock, a, b, 0.58, grade + 1.08, 0.09, 0.12);
      strip(coping, a, b, 0.86, libH - 0.16, 0.34, 0.12);
      strip(bronze, a, b, 0.92, libH + 0.04, 0.07, 0.12);
      if (i !== 3) {
        addBox(g, pale, a[0], (libH + grade) * 0.5, a[1], 0.46, libH - grade, 0.46);
      }
      // West edge (i===3) gets our bespoke 1:1 Library entrance facade below
      if (i === 3) continue;
      const bays = Math.max(2, Math.floor(len / 4.5));
      for (let f = 0; f < 3; f++) {
        const y = f * 3.55 + 1.85;
        strip(coping, a, b, 0.54, f * 3.55 + 3.35, 0.15, 0.08);
        if (i === 1 && len < 22) {
          for (let j = 0; j < bays; j++) {
            const t0 = (j + 0.14) / bays;
            const t1 = (j + 0.86) / bays;
            const p0: SitePoint = [a[0] + (b[0] - a[0]) * t0, a[1] + (b[1] - a[1]) * t0];
            const p1: SitePoint = [a[0] + (b[0] - a[0]) * t1, a[1] + (b[1] - a[1]) * t1];
            strip(f % 2 === 0 ? nightWindowMat : glass, p0, p1, 0.45, y, 1.8);
            strip(pale, p0, p1, 0.54, y - 0.94, 0.1, 0.08);
          }
        } else {
          strip(f === 0 ? nightWindowMat : glass, a, b, 0.46, y, 1.78, -0.8);
          strip(pale, a, b, 0.54, y - 0.92, 0.11, -0.6);
        }
      }
    }

    // --- 1B. Bespoke Library West Entrance Facade (#115 / #053 / #094) ---
    // Note on placeAtPlan local frame: +X = South (+v), -X = North (-v), +Z = West (-e), -Z = East (+e)
    const libFacade = placeAtPlan(230.1, 307.6, -5.1, grade);
    const facH = libH - grade; // ~11.65m above grade
    const facW = 16.4; // spans North-South along X
    // Main recessed weathered concrete wall (+Z faces West toward forecourt), split around 1F central doorway (|x|<1.38, y<2.75)
    addBox(libFacade, courtyardConcrete, -4.81, facH * 0.5, 0.18, 6.78, facH, 0.42);
    addBox(libFacade, courtyardConcrete, 4.81, facH * 0.5, 0.18, 6.78, facH, 0.42);
    addBox(libFacade, courtyardConcrete, 0, 2.75 + (facH - 2.75) * 0.5, 0.18, 2.84, facH - 2.75, 0.42);
    addBox(libFacade, dampBase, -4.825, 0.54, 0.22, 6.85, 1.08, 0.48);
    addBox(libFacade, dampBase, 4.825, 0.54, 0.22, 6.85, 1.08, 0.48);
    addBox(libFacade, coping, 0, facH - 0.16, 0.26, facW + 0.2, 0.34, 0.68);
    addBox(libFacade, bronze, 0, facH + 0.04, 0.28, facW + 0.26, 0.08, 0.74);

    // Symmetrical slightly-projecting corner side wings (#053) + white vertical PVC downspouts (#115)
    for (const s of [-1, 1]) {
      const wx = s * 7.15;
      addBox(libFacade, courtyardConcrete, wx, facH * 0.5, 0.58, 2.2, facH, 0.72);
      addBox(libFacade, dampBase, wx, 0.56, 0.62, 2.28, 1.12, 0.78);
      addBox(libFacade, coping, wx, facH - 0.16, 0.64, 2.34, 0.36, 0.88);
      addBox(libFacade, bronze, wx, facH + 0.04, 0.66, 2.38, 0.07, 0.92);
      // White vertical PVC rainwater pipe tucked in inner corner (#115)
      addCylinder(libFacade, pale, s * 5.98, facH * 0.49, 0.44, 0.05, 0.05, facH - 0.3, 8);
      addBox(libFacade, bronze, s * 5.98, facH * 0.72, 0.42, 0.12, 0.06, 0.12);
      addBox(libFacade, bronze, s * 5.98, facH * 0.34, 0.42, 0.12, 0.06, 0.12);
    }

    // Center structural pier separating left & right 6-pane window banks (#115 / #053), kept above doorway lintel
    addBox(libFacade, courtyardConcrete, 0, 2.75 + (facH - 2.95) * 0.5, 0.34, 1.05, facH - 2.95, 0.22);

    // 2F & 3F twin multi-pane dark-framed window banks (#115 / #053)
    for (const floorY of [5.45, 9.0]) {
      addBox(libFacade, coping, 0, floorY - 1.55, 0.36, 12.2, 0.16, 0.28);
      for (const s of [-1, 1]) {
        const bayX = s * 3.18;
        const bayW = 5.05;
        const winH = 1.96;
        addBox(libFacade, glass, bayX, floorY, 0.36, bayW, winH, 0.1);
        // Dark grey-blue perimeter frame & 6-pane vertical + upper transom mullions (#115)
        addBox(libFacade, mullion, bayX, floorY + winH * 0.5, 0.42, bayW + 0.08, 0.08, 0.14);
        addBox(libFacade, pale, bayX, floorY - winH * 0.5 - 0.04, 0.45, bayW + 0.16, 0.11, 0.24);
        addBox(libFacade, mullion, bayX, floorY + 0.34, 0.42, bayW, 0.055, 0.12);
        for (let m = 0; m <= 6; m++) {
          const mx = bayX - bayW * 0.5 + (m / 6) * bayW;
          addBox(libFacade, mullion, mx, floorY, 0.42, 0.06, winH, 0.12);
        }
      }
    }

    // Golden 3D relief Chinese letters 「圖 書 館」 centered on spandrel (#115 / #053)
    const libSignMat = new T.MeshStandardMaterial({
      map: makeLibraryGoldTextTexture(),
      alphaTest: 0.42,
      roughness: 0.35,
      metalness: 0.58,
    });
    const signBox = addBox(libFacade, libSignMat, 0, 7.12, 0.46, 4.4, 1.3, 0.04);
    signBox.castShadow = true;

    // 1F Recessed Main Entrance + Granite Steps + Canopy + Calligraphy Glass Doors (#053 / #094)
    addBox(libFacade, rock, 0, 0.14, 1.05, 6.2, 0.28, 1.8);
    addBox(libFacade, coping, 0, 0.34, 0.75, 5.8, 0.16, 1.2);
    addBox(libFacade, bronze, 0, 3.48, 1.12, 6.4, 0.24, 1.95);
    addBox(libFacade, coping, 0, 3.66, 1.14, 6.5, 0.12, 2.02);
    for (const s of [-1, 1]) {
      addBox(libFacade, glass, s * 3.15, 1.56, 0.42, 2.6, 1.85, 0.1);
      addBox(libFacade, pale, s * 3.15, 0.62, 0.48, 2.75, 0.1, 0.22);
      // Entrance porch piers flanking the doorway
      addBox(libFacade, warmStone, s * 2.75, 1.82, 1.86, 0.42, 3.25, 0.42);
      addBox(libFacade, dampBase, s * 2.75, 0.44, 1.86, 0.5, 0.65, 0.5);
    }
    addBox(libFacade, mullion, 0, 2.98, 0.48, 5.2, 0.55, 0.1);

    // --- 1C. Projecting North Wing & Tall Glass Curtain-Wall Stair Tower (#115 left / #094 left) ---
    // Centered at [226.4, 295.0]: 7.6m N-S (X) by 7.4m E-W (Z); hollow walls + interiors mounted by buildingInteriors
    const nwGroup = placeAtPlan(226.4, 295.0, -3.5, grade);
    const nwH = 12.65;
    // Perimeter dampBase skirt (split cleanly on South facade around z=-1.4 glass vestibule door)
    addBox(nwGroup, dampBase, -3.72, 0.54, 0, 0.28, 1.08, 7.52);
    addBox(nwGroup, dampBase, 0, 0.54, -3.62, 7.72, 1.08, 0.28);
    addBox(nwGroup, dampBase, 0, 0.54, 3.62, 7.72, 1.08, 0.28);
    addBox(nwGroup, dampBase, 3.72, 0.54, -3.05, 0.28, 1.08, 1.42);
    addBox(nwGroup, dampBase, 3.72, 0.54, 1.68, 0.28, 1.08, 4.16);
    // Perimeter rooftop coping & bronze overhang bands (open rooftop deck inside)
    for (const sx of [-3.75, 3.75]) {
      addBox(nwGroup, coping, sx, nwH - 0.16, 0, 0.42, 0.34, 7.7);
      addBox(nwGroup, bronze, sx, nwH + 0.04, 0, 0.48, 0.07, 7.8);
    }
    for (const sz of [-3.65, 3.65]) {
      addBox(nwGroup, coping, 0, nwH - 0.16, sz, 7.9, 0.34, 0.42);
      addBox(nwGroup, bronze, 0, nwH + 0.04, sz, 8.0, 0.07, 0.48);
    }
    // Subtle recessed courtyard windows on east end of south wall + open 1F projecting glass vestibule (#094 left)
    for (const fy of [5.4, 9.0]) {
      addBox(nwGroup, glass, 3.84, fy, -1.6, 0.12, 1.65, 2.8);
      addBox(nwGroup, pale, 3.92, fy - 0.86, -1.6, 0.2, 0.1, 3.0);
    }
    // Hollow glass vestibule roof & flanking glass side walls (enterable into vestibule-s [E] glass door)
    addBox(nwGroup, glass, 4.65, 3.36, -1.4, 1.75, 0.08, 2.6);
    addBox(nwGroup, glass, 4.65, 1.7, -2.66, 1.75, 3.32, 0.08);
    addBox(nwGroup, glass, 4.65, 1.7, -0.14, 1.75, 3.32, 0.08);
    addBox(nwGroup, glass, 5.48, 2.94, -1.4, 0.08, 0.92, 2.52);
    addBox(nwGroup, mullion, 4.65, 3.48, -1.4, 1.88, 0.16, 2.74);
    for (const s of [-1, 1]) {
      addBox(nwGroup, mullion, 5.5, 1.75, -1.4 + s * 1.28, 0.1, 3.4, 0.1);
      addBox(nwGroup, mullion, 4.65, 1.75, -1.4 + s * 1.28, 1.75, 0.08, 0.08);
    }

    // Protruding Hollow Glass Curtain-Wall Stair Tower on SW corner (+X South, +Z West; #115 left!)
    const towerH = 14.55;
    const tx = 2.4;
    const tz = 3.2;
    addBox(nwGroup, glass, tx, towerH * 0.5, tz + 1.68, 3.4, towerH, 0.06);
    addBox(nwGroup, glass, tx, towerH * 0.5, tz - 1.68, 3.4, towerH, 0.06);
    addBox(nwGroup, glass, tx + 1.68, towerH * 0.5, tz, 0.06, towerH, 3.34);
    addBox(nwGroup, glass, tx - 1.68, towerH * 0.5, tz, 0.06, towerH, 3.34);
    addBox(nwGroup, coping, tx, towerH + 0.12, tz, 3.58, 0.26, 3.58);
    addBox(nwGroup, bronze, tx, towerH + 0.28, tz, 3.64, 0.06, 3.64);
    for (let fl = 0; fl < 7; fl++) {
      const sy = fl * 2.0 + 1.85;
      addBox(nwGroup, bronze, tx, sy, tz + 1.72, 3.52, 0.14, 0.1);
      addBox(nwGroup, bronze, tx, sy, tz - 1.72, 3.52, 0.14, 0.1);
      addBox(nwGroup, bronze, tx + 1.72, sy, tz, 0.1, 0.14, 3.44);
      addBox(nwGroup, bronze, tx - 1.72, sy, tz, 0.1, 0.14, 3.44);
    }
    for (const mx of [-1.68, -0.56, 0.56, 1.68]) {
      for (const mz of [-1.68, 1.68]) {
        addBox(nwGroup, bronze, tx + mx, towerH * 0.5, tz + mz, 0.08, towerH, 0.08);
      }
    }
    for (const mz of [-0.56, 0.56]) {
      for (const mx of [-1.68, 1.68]) {
        addBox(nwGroup, bronze, tx + mx, towerH * 0.5, tz + mz, 0.08, towerH, 0.08);
      }
    }

    // --- 1D. M1 Oval Hall North-Courtyard Solid Curved Shell + Slit Vents (#115 right / #094 right) ---
    const hallWorld = oval([
      MAIN_COMPLEX.m1Oval.cx,
      MAIN_COMPLEX.m1Oval.cy,
      MAIN_COMPLEX.m1Oval.deg,
      MAIN_COMPLEX.m1Oval.rx,
      MAIN_COMPLEX.m1Oval.ry,
    ]);
    const [hcx, hcz] = locate([MAIN_COMPLEX.m1Oval.cx, MAIN_COMPLEX.m1Oval.cy]);
    const hallH = 18.43;
    const shellPts: SitePoint[] = [];
    for (let idx = 28; idx <= 43; idx++) {
      const p = hallWorld[idx % hallWorld.length];
      const ox = p[0] - hcx;
      const oz = p[1] - hcz;
      const ol = Math.hypot(ox, oz) || 1;
      shellPts.push([p[0] + (ox / ol) * 0.3, p[1] + (oz / ol) * 0.3]);
    }
    for (let k = 0; k < shellPts.length - 1; k++) {
      const a = shellPts[k];
      const b = shellPts[k + 1];
      strip(courtyardConcrete, a, b, 0.24, (hallH + grade) * 0.5, hallH - grade, 0.14);
      strip(dampBase, a, b, 0.32, grade + 0.62, 1.24, 0.16);
      strip(rock, a, b, 0.36, grade + 1.28, 0.1, 0.16);
      strip(dampBase, a, b, 0.27, hallH - 2.0, 1.4, 0.14);
      strip(coping, a, b, 0.42, hallH - 0.2, 0.42, 0.14);
      if (k % 2 === 1 && k >= 2 && k <= 12) {
        const mx = (a[0] + b[0]) * 0.5;
        const mz = (a[1] + b[1]) * 0.5;
        const yawSeg = Math.atan2(b[0] - a[0], b[1] - a[1]);
        for (let fl = 0; fl < 5; fl++) {
          const sy = fl * 3.55 + 2.15;
          addBox(g, bronze, mx, sy, mz, 0.3, 0.34, 1.22, 0, yawSeg, 0);
          addBox(g, glass, mx, sy, mz, 0.32, 0.24, 1.12, 0, yawSeg, 0);
        }
      }
    }
    // 1F side door canopy, steps & stainless steel handrail on NW arc of M1 Oval (#094 right)
    const m1SideDoor = placeAtPlan(227.6, 321.2, -38, grade);
    addBox(m1SideDoor, rock, -0.85, 0.18, 0, 1.5, 0.36, 2.2);
    addBox(m1SideDoor, coping, -0.85, 2.7, 0, 1.4, 0.14, 2.1);
    for (const s of [-1, 1]) {
      addBox(m1SideDoor, mullion, -1.05, 0.82, s * 0.96, 1.45, 0.05, 0.05);
      addCylinder(m1SideDoor, mullion, -1.65, 0.44, s * 0.96, 0.024, 0.024, 0.82, 6);
    }

    // --- 1E. North Circular Courtyard Rotunda (upgraded 3-story bays, #013) ---
    const rotH = 11.2;
    const innerRotunda: SitePoint[] = Array.from({ length: 32 }, (_, i) => {
      const a = (i / 32) * Math.PI * 2;
      return locate([
        MAIN_COMPLEX.m1Rotunda.cx + Math.cos(a) * MAIN_COMPLEX.m1Rotunda.innerR,
        MAIN_COMPLEX.m1Rotunda.cy + Math.sin(a) * MAIN_COMPLEX.m1Rotunda.innerR,
      ]);
    });
    patch(coping, rotunda, rotH, 3, innerRotunda);
    for (const [i, [a, b]] of edges(rotunda).entries()) {
      strip(wall, a, b, 0.42, (rotH + grade) * 0.5, rotH - grade, 0.1);
      strip(dampBase, a, b, 0.52, grade + 0.52, 1.04, 0.1);
      strip(rock, a, b, 0.58, grade + 1.08, 0.09, 0.1);
      strip(coping, a, b, 0.82, rotH - 0.15, 0.34, 0.1);
      strip(bronze, a, b, 0.88, rotH + 0.04, 0.07, 0.1);
      if (i % 2 === 0) {
        addBox(g, pale, a[0], (rotH + grade) * 0.5, a[1], 0.44, rotH - grade, 0.44);
        for (let f = 0; f < 3; f++) {
          const wy = f * 3.55 + 1.85;
          const isPergolaSide = i >= 16 && i <= 32;
          strip(f === 0 && !isPergolaSide ? nightWindowMat : glass, a, b, 0.48, wy, 1.72, -0.2);
          strip(pale, a, b, 0.56, wy - 0.9, 0.11, -0.1);
        }
      }
      strip(coping, a, b, 0.52, 3.65, 0.14, 0.08);
      strip(coping, a, b, 0.52, 7.35, 0.14, 0.08);
    }
    for (const [i, [a, b]] of edges(innerRotunda).entries()) {
      strip(coping, a, b, 0.38, rotH - 0.15, 0.35, 0.08);
      strip(dampBase, a, b, 0.42, grade + 0.22, 0.44, 0.06);
      if (i % 2 === 0) {
        addCylinder(g, warmStone, a[0], (rotH + grade) * 0.5, a[1], 0.24, 0.28, rotH - grade, 10);
        addBox(g, dampBase, a[0], grade + 0.35, a[1], 0.64, 0.7, 0.64);
      }
    }

    // "2024 I ♥ QYZX" campus sculpture north of M1 Rotunda (#013), facing North (-X)
    const scGroup = placeAtPlan(234.5, 253.5, 2.0, grade);
    addBox(scGroup, dampBase, 0, 0.14, 0, 1.1, 0.28, 3.2);
    const qyzxMat = new T.MeshStandardMaterial({
      map: makeQyzxSculptureTexture(),
      roughness: 0.55,
      metalness: 0.12,
    });
    addBox(scGroup, qyzxMat, 0, 0.72, 0, 0.42, 0.88, 2.8);
    addObstacle(locate([234.5, 253.5])[0], locate([234.5, 253.5])[1], 1.1, 3.2, 'qyzx-sculpture');
  }

  // --- 2. Library Brick Forecourt & EW Approach Path (#053 / #094 / #048) ---
  {
    const forecourtPoly: PlanPoint[] = [
      [216.2, 304.2],
      [230.2, 300.2],
      [231.4, 317.8],
      [214.0, 317.2],
      [207.2, 314.8],
      [207.2, 308.6],
    ];
    const worldForecourt = forecourtPoly.map(locate);
    patch(brickPlazaMat, worldForecourt, grade + 0.02, 4.2);
    for (const [a, b] of edges(worldForecourt)) {
      strip(rock, a, b, 0.2, grade + 0.036, 0.09, 0.14);
    }
    const libWalkA = locate([196.0, 313.0]);
    const libWalkB = locate([216.0, 311.6]);
    patch(brickPlazaMat, ribbon(libWalkA, libWalkB, 3.8), grade + 0.019, 3.8);
    patch(sidewalk, ribbon(locate([207.5, 305.5]), locate([207.5, 313.0]), 3.8), grade + 0.022, 2.2);
  }

  // --- 3. Three-Segment "唯是廊" Pergola Corridor on North Lawn (#021/#025/#026/#048/#056/#094) ---
  {
    const curvedSlatGeo = buildCurvedSlatGeometry();
    const weishiPlaqueMat = new T.MeshStandardMaterial({
      map: makeWeishiPlaqueTexture(),
      roughness: 0.72,
      metalness: 0.06,
    });
    const vineLeafMat = new T.MeshStandardMaterial({
      map: tex.leafCluster,
      alphaTest: 0.46,
      roughness: 0.74,
      metalness: 0.0,
      side: T.DoubleSide,
    });
    vineLeafMat.userData.organic = true;
    vineLeafMat.userData.finish = 'canopy';

    const leafMatrices: T.Matrix4[] = [];
    const leafColors: T.Color[] = [];
    const dummy = new T.Object3D();
    const vineRng = seededRandom(2026135);

    const pushLeafCluster = (cx: number, cy: number, cz: number, count: number, sx: number, sy: number, sz: number, sMin: number, sMax: number) => {
      for (let i = 0; i < count; i++) {
        dummy.position.set(cx + (vineRng() - 0.5) * sx, cy + (vineRng() - 0.5) * sy, cz + (vineRng() - 0.5) * sz);
        dummy.rotation.set((vineRng() - 0.5) * 1.4, vineRng() * Math.PI * 2, (vineRng() - 0.5) * 1.2);
        const s = sMin + vineRng() * (sMax - sMin);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        leafMatrices.push(dummy.matrix.clone());
        const b = 0.65 + vineRng() * 0.45;
        leafColors.push(new T.Color(b * 0.94, b * 1.05, b * 0.7));
      }
    };

    for (let segIdx = 0; segIdx < PERGOLA_SEGMENTS.length; segIdx++) {
      const seg = PERGOLA_SEGMENTS[segIdx];
      const wa = locate(seg.a);
      const wb = locate(seg.b);
      const dx = wb[0] - wa[0];
      const dz = wb[1] - wa[1];
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len;
      const uz = dz / len;
      const nx = -uz;
      const nz = ux;
      const yaw = Math.atan2(dx, dz);

      const isMid = seg.id === 'pergola-mid';
      const deckY = isMid ? grade + 0.28 : grade + 0.04;
      const postHalfW = seg.width * 0.5 - 0.16; // ±1.54m
      const benchOff = seg.width * 0.5 - 0.44; // ±1.26m

      // Extend raised floor slab slightly under steps to prevent grass seam
      const floorA: SitePoint = isMid ? [wa[0] - ux * 0.14, wa[1] - uz * 0.14] : wa;
      const floorB: SitePoint = isMid ? [wb[0] + ux * 0.14, wb[1] + uz * 0.14] : wb;
      patch(pergolaFloorMat, ribbon(floorA, floorB, seg.width + 0.18), deckY, 2.2);

      if (isMid) {
        for (const s of [-1, 1]) {
          const sa: SitePoint = [wa[0] + nx * s * (seg.width * 0.5 + 0.04), wa[1] + nz * s * (seg.width * 0.5 + 0.04)];
          const sb: SitePoint = [wb[0] + nx * s * (seg.width * 0.5 + 0.04), wb[1] + nz * s * (seg.width * 0.5 + 0.04)];
          strip(rock, sa, sb, 0.18, grade + 0.14, 0.28, 0.18);
        }
        // Solid stone plinth end-risers + 2 granite steps at north entry & south exit of raised middle segment
        for (const endT of [0, 1]) {
          const dir = endT === 0 ? -1 : 1;
          const ex = wa[0] + dx * endT;
          const ez = wa[1] + dz * endT;
          // Solid granite riser sill directly beneath the raised slab edge (seals gap above st=0)
          addBox(g, rock, ex - ux * 0.08 * dir, grade + 0.14, ez - uz * 0.08 * dir, seg.width + 0.2, 0.28, 0.42, 0, yaw, 0);
          for (let st = 0; st < 2; st++) {
            const dist = (0.14 + (st + 0.5) * 0.36) * dir;
            const sx = ex + ux * dist;
            const sz = ez + uz * dist;
            const stepTop = deckY - (st + 1) * 0.11;
            const h = Math.max(0.06, stepTop - grade + 0.02);
            addBox(g, rock, sx, grade + h * 0.5 - 0.01, sz, seg.width + 0.18, h, 0.38, 0, yaw, 0);
          }
        }
      } else {
        for (const s of [-1, 1]) {
          const ka: SitePoint = [wa[0] + nx * s * (seg.width * 0.5 + 0.06), wa[1] + nz * s * (seg.width * 0.5 + 0.06)];
          const kb: SitePoint = [wb[0] + nx * s * (seg.width * 0.5 + 0.06), wb[1] + nz * s * (seg.width * 0.5 + 0.06)];
          strip(rock, ka, kb, 0.16, grade + 0.032, 0.08, 0.12);
        }
      }

      // Eaves beams, frieze rails & backrest handrails
      for (const s of [-1, 1]) {
        strip(
          pergolaWood,
          [wa[0] + nx * s * postHalfW, wa[1] + nz * s * postHalfW],
          [wb[0] + nx * s * postHalfW, wb[1] + nz * s * postHalfW],
          0.055,
          deckY + 0.47,
          0.045,
          -0.25,
        );
        strip(
          pergolaWood,
          [wa[0] + nx * s * postHalfW, wa[1] + nz * s * postHalfW],
          [wb[0] + nx * s * postHalfW, wb[1] + nz * s * postHalfW],
          0.09,
          deckY + 1.03,
          0.055,
          -0.2,
        );
        strip(
          pergolaWood,
          [wa[0] + nx * s * postHalfW, wa[1] + nz * s * postHalfW],
          [wb[0] + nx * s * postHalfW, wb[1] + nz * s * postHalfW],
          0.16,
          deckY + 2.68,
          0.16,
          0.25,
        );
        strip(
          pergolaWood,
          [wa[0] + nx * s * postHalfW, wa[1] + nz * s * postHalfW],
          [wb[0] + nx * s * postHalfW, wb[1] + nz * s * postHalfW],
          0.08,
          deckY + 2.2,
          0.075,
          0.15,
        );
      }

      const bays = Math.max(5, Math.round(len / 2.75));
      const bayLen = len / bays;
      for (let i = 0; i <= bays; i++) {
        const t = i / bays;
        const px = wa[0] + dx * t;
        const pz = wa[1] + dz * t;

        for (const s of [-1, 1]) {
          const ox = px + nx * s * postHalfW;
          const oz = pz + nz * s * postHalfW;
          addBox(g, rock, ox, deckY + 0.025, oz, 0.3, 0.06, 0.3, 0, yaw, 0);
          addCylinder(g, rock, ox, deckY + 0.14, oz, 0.13, 0.155, 0.2, 12);
          addBox(g, pergolaWood, ox, deckY + 1.48, oz, 0.17, 2.52, 0.17, 0, yaw, 0);
          addObstacle(ox, oz, 0.28, 0.28, 'pergola-post');

          const kbInnerX = ox - nx * s * 0.24;
          const kbInnerZ = oz - nz * s * 0.24;
          addRod(g, pergolaWood, ox, deckY + 2.2, oz, kbInnerX, deckY + 2.74, kbInnerZ, 0.034, 6);

          const lx = ox - nx * s * 0.13;
          const lz = oz - nz * s * 0.13;
          addCylinder(g, bronze, lx, deckY + 2.55, lz, 0.052, 0.058, 0.08, 10);
          addCylinder(g, nightLampMat, lx, deckY + 2.505, lz, 0.044, 0.044, 0.02, 10);
        }

        addBox(g, pergolaWood, px, deckY + 2.79, pz, seg.width + 0.82, 0.18, 0.11, 0, yaw, 0);

        if (i < bays) {
          const tNext = (i + 1) / bays;
          const ax = wa[0] + dx * t;
          const az = wa[1] + dz * t;
          const bx = wa[0] + dx * tNext;
          const bz = wa[1] + dz * tNext;

          // Skip bench planks directly through Moon Gate pedestal bays in pergola-mid
          const skipMoonGateBench = isMid && (i === 0 || i === 2);
          // Also leave one viewing balustrade bay on east side of pergola-sw for #094 SE overlook
          const isSwViewingBay = seg.id === 'pergola-sw' && i === 3;

          if (!skipMoonGateBench) {
            for (const s of [-1, 1]) {
              if (isSwViewingBay && s === -1) continue;
              const midBx = (ax + bx) * 0.5;
              const midBz = (az + bz) * 0.5;
              for (const plankShift of [-0.105, 0.105]) {
                const bo = s * benchOff + plankShift;
                addBox(g, benchGreen, midBx + nx * bo, deckY + 0.44, midBz + nz * bo, 0.19, 0.055, bayLen - 0.14, 0, yaw, 0);
              }
              addBox(g, pergolaWood, midBx + nx * s * benchOff, deckY + 0.14, midBz + nz * s * benchOff, 0.055, 0.055, bayLen - 0.2, 0, yaw, 0);
              for (const k of [0.25, 0.5, 0.75]) {
                const lx = ax + (bx - ax) * k;
                const lz = az + (bz - az) * k;
                addBox(g, pergolaWood, lx + nx * s * benchOff, deckY + 0.22, lz + nz * s * benchOff, 0.36, 0.42, 0.065, 0, yaw, 0);
              }
            }
          }

          for (let r = 1; r <= 5; r++) {
            const rt = r / 6;
            addBox(
              g,
              pergolaWood,
              ax + (bx - ax) * rt,
              deckY + 2.79,
              az + (bz - az) * rt,
              seg.width + 0.64,
              0.125,
              0.065,
              0,
              yaw,
              0,
            );
          }

          for (const s of [-1, 1]) {
            const p0x = ax + nx * s * postHalfW;
            const p0z = az + nz * s * postHalfW;
            const p1x = bx + nx * s * postHalfW;
            const p1z = bz + nz * s * postHalfW;

            addRod(g, pergolaWood, p0x, deckY + 2.16, p0z, p0x + ux * 0.52, deckY + 2.66, p0z + uz * 0.52, 0.032, 6);
            addRod(g, pergolaWood, p1x, deckY + 2.16, p1z, p1x - ux * 0.52, deckY + 2.66, p1z - uz * 0.52, 0.032, 6);

            const slatCount = Math.max(10, Math.round((bayLen - 0.24) / 0.16));
            const outwardYaw = Math.atan2(nx * s, nz * s);
            for (let k = 1; k < slatCount; k++) {
              const u = k / slatCount;
              const sx = p0x + (p1x - p0x) * u;
              const sz = p0z + (p1z - p0z) * u;
              const slat = new T.Mesh(curvedSlatGeo, pergolaWood);
              slat.position.set(sx, deckY + 0.47, sz);
              slat.rotation.y = outwardYaw;
              slat.castShadow = true;
              slat.receiveShadow = true;
              g.add(slat);
            }

            const latSteps = Math.max(8, Math.round(bayLen / 0.24));
            const friezeBot = deckY + 2.23;
            const friezeTop = deckY + 2.6;
            const stepD = (bayLen - 0.22) / latSteps;
            for (let k = 0; k < latSteps; k++) {
              const u0 = 0.11 + k * stepD;
              const u1 = u0 + 0.36;
              if (u1 <= bayLen - 0.08) {
                const f0x = p0x + ux * u0;
                const f0z = p0z + uz * u0;
                const f1x = p0x + ux * u1;
                const f1z = p0z + uz * u1;
                addRod(g, pergolaWood, f0x, friezeBot, f0z, f1x, friezeTop, f1z, 0.013, 4);
                addRod(g, pergolaWood, f0x, friezeTop, f0z, f1x, friezeBot, f1z, 0.013, 4);
              }
            }
          }

          // Climbing vines & hanging tendrils casting crisp dappled shadows (#026/#048/#094)
          const vineDensity = segIdx === 0 ? 14 : 26;
          const midX = (ax + bx) * 0.5;
          const midZ = (az + bz) * 0.5;
          pushLeafCluster(midX, deckY + 2.98, midZ, vineDensity, seg.width * 0.95, 0.36, bayLen * 0.95, 0.65, 1.15);
          // Hanging vine tendrils draping down just below rafters (#026/#094)
          if (segIdx > 0 && i % 2 === 0) {
            pushLeafCluster(midX, deckY + 2.48, midZ, 6, seg.width * 0.6, 0.35, bayLen * 0.5, 0.42, 0.72);
          }
          if (i % 2 === 0 && !(seg.id === 'pergola-sw' && i === 2)) {
            const sidePick = (i + segIdx) % 2 === 0 ? -1 : 1;
            const vx = ax + nx * sidePick * (postHalfW + 0.16);
            const vz = az + nz * sidePick * (postHalfW + 0.16);
            addRod(g, trunkMat, vx, grade, vz, vx - nx * sidePick * 0.06, deckY + 2.65, vz - nz * sidePick * 0.06, 0.032, 6);
            pushLeafCluster(vx, deckY + 1.85, vz, segIdx === 0 ? 9 : 14, 0.9, 1.5, 0.9, 0.58, 0.95);
          }
        }
      }

      for (const pOff of [-1.32, -0.66, 0, 0.66, 1.32]) {
        strip(
          pergolaWood,
          [wa[0] + nx * pOff, wa[1] + nz * pOff],
          [wb[0] + nx * pOff, wb[1] + nz * pOff],
          0.075,
          deckY + 2.89,
          0.075,
          0.35,
        );
      }

      if (isMid) {
        for (const [gt, hasPlaque] of [
          [0.05, true],
          [0.36, false],
        ] as const) {
          const gateGroup = new T.Group();
          gateGroup.position.set(wa[0] + dx * gt, deckY, wa[1] + dz * gt);
          gateGroup.rotation.y = yaw;
          buildMoonGate(gateGroup, pergolaWood, rock, postHalfW, 2.66, hasPlaque ? weishiPlaqueMat : undefined);
          g.add(gateGroup);
        }
      }
    }

    // 4 pergola night-lighting anchor points so main.ts streetLights illuminate pergola warmly (#021)
    for (const pt of [
      [215.7, 260.0],
      [215.3, 268.0],
      [216.6, 280.0],
      [213.0, 298.0],
    ] as const) {
      lampPositions.push(locate([pt[0], pt[1]]));
    }

    // Bollard lawn lamps east of pergola (#021 right / #094 center-right lawn)
    for (const pt of [
      [221.2, 270.0],
      [223.2, 286.0],
      [221.4, 307.6],
    ] as const) {
      const [bx, bz] = locate([pt[0], pt[1]]);
      addBox(g, bronze, bx, grade + 0.28, bz, 0.14, 0.56, 0.14);
      addBox(g, nightLampMat, bx, grade + 0.44, bz, 0.115, 0.16, 0.115);
      addBox(g, bronze, bx, grade + 0.56, bz, 0.16, 0.04, 0.16);
      lampPositions.push([bx, bz]);
    }

    // Hemispherical trimmed evergreen bushes on lawn near Library forecourt (#094 right-center)
    for (const [pe, pv, r] of [
      [224.2, 311.2, 0.96],
      [227.4, 316.2, 0.78],
    ] as const) {
      const [sx, sz] = locate([pe, pv]);
      pushLeafCluster(sx, grade + r * 0.44, sz, 56, r * 1.45, r * 0.85, r * 1.45, 0.52, 0.88);
    }

    // Whitewashed-base lawn trees framing pergola & Library lawn (#021/#025/#048/#094/#125)
    for (const [pe, pv, hs] of [
      [220.4, 286.5, 1.04],
      [220.8, 292.0, 1.02],
      [217.5, 299.2, 0.98],
      [222.8, 274.5, 1.05],
      [222.4, 265.0, 1.02],
      [211.8, 282.5, 1.0],
      [203.8, 292.0, 1.08],
    ] as const) {
      const [tx, tz] = locate([pe, pv]);
      addObstacle(tx, tz, 0.3, 0.3, 'pergola-lawn-tree');
      const th = 2.6 * hs;
      addCylinder(g, whitewashMat, tx, grade + 0.58, tz, 0.13 * hs, 0.155 * hs, 1.16, 9);
      addCylinder(g, trunkMat, tx, grade + 1.16 + (th - 1.16) * 0.5, tz, 0.08 * hs, 0.13 * hs, th - 1.16, 9);
      for (let b = 0; b < 5; b++) {
        const ang = b * 1.25 + pe * 0.3;
        const bx = tx + Math.cos(ang) * 0.85 * hs;
        const bz = tz + Math.sin(ang) * 0.85 * hs;
        addRod(g, trunkMat, tx, grade + th * 0.76, tz, bx, grade + th + 0.9 * hs, bz, 0.042 * hs, 6);
      }
      pushLeafCluster(tx, grade + th + 1.15 * hs, tz, 36, 2.7 * hs, 1.9 * hs, 2.7 * hs, 0.82, 1.38);
    }

    if (leafMatrices.length > 0) {
      const cardGeo = new T.PlaneGeometry(1.38, 1.28);
      const inst = new T.InstancedMesh(cardGeo, vineLeafMat, leafMatrices.length);
      for (let i = 0; i < leafMatrices.length; i++) {
        inst.setMatrixAt(i, leafMatrices[i]);
        inst.setColorAt(i, leafColors[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.castShadow = true;
      inst.receiveShadow = true;
      inst.renderOrder = 2;
      inst.computeBoundingSphere();
      g.add(inst);
    }
  }

  for (const bldgId of [
    'bldg-library-wing',
    'bldg-lib-nw',
    'bldg-m1-rotunda',
    'bldg-m1-east-wing',
    'bldg-m1-hall',
    'bldg-m1-annex',
  ]) {
    mountBuildingInteriorVisuals(bldgId, g, tex, pal);
  }
}
