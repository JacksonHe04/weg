import * as T from 'three';
import { MAIN_COMPLEX, PERGOLA_SEGMENTS, type PlanPoint } from '../campusPlan';
import { mountBuildingInteriorVisuals } from '../buildingInteriors';
import type { CampusZoneContext } from '../../worlds/school/campus/zoneContext';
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
  // Broad organic mottled weathering patches (no thin plank-like vertical lines)
  for (let i = 0; i < 160; i++) {
    const x = rng() * 512;
    const y = rng() * 512;
    const rw = 28 + rng() * 88;
    const rh = 24 + rng() * 78;
    ctx.fillStyle = rng() > 0.48 ? `rgba(105,103,98,${0.03 + rng() * 0.05})` : `rgba(222,220,214,${0.03 + rng() * 0.05})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rw, rh, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  // Soft upper coping rain-wash band & broad runoff washes (#115)
  const topGrime = ctx.createLinearGradient(0, 0, 0, 145);
  topGrime.addColorStop(0, 'rgba(72,71,67,0.22)');
  topGrime.addColorStop(1, 'rgba(72,71,67,0)');
  ctx.fillStyle = topGrime;
  ctx.fillRect(0, 0, 512, 145);
  for (let i = 0; i < 42; i++) {
    const x = rng() * 512;
    const y0 = rng() * 140;
    const len = 110 + rng() * 240;
    const w = 14 + rng() * 34;
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len);
    g.addColorStop(0, `rgba(68,67,63,${0.05 + rng() * 0.07})`);
    g.addColorStop(1, 'rgba(68,67,63,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y0, w, len);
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
  tex.wrapS = T.ClampToEdgeWrapping;
  tex.wrapT = T.ClampToEdgeWrapping;
  tex.anisotropy = 8;
  return tex;
}

function makeLibraryGoldTextTexture(): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1360;
  c.height = 400;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, c.width, c.height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 276px "Kaiti SC", "STKaiti", "Songti SC", serif';
  ctx.fillStyle = '#4a330c';
  ctx.fillText('圖  書  館', c.width * 0.5 + 5, c.height * 0.52 + 6);
  const grad = ctx.createLinearGradient(0, 42, 0, 355);
  grad.addColorStop(0, '#fae292');
  grad.addColorStop(0.5, '#dfa93c');
  grad.addColorStop(1, '#9e6f1c');
  ctx.fillStyle = grad;
  ctx.fillText('圖  書  館', c.width * 0.5, c.height * 0.52);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.wrapS = T.ClampToEdgeWrapping;
  tex.wrapT = T.ClampToEdgeWrapping;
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
  // Scale circular arch to fill portal width & height cleanly up to the upper lintel (#026)
  const ringCy = 1.36;
  const ringR = clearHalfW * 0.94;
  const ringThick = 0.105;
  const ringDepth = 0.14;
  const arcSegs = 28;
  const pedTopY = 0.56;
  const endAngle = Math.asin(Math.max(-0.92, Math.min(0, (pedTopY - 0.04 - ringCy) / ringR)));
  const startA = endAngle;
  const endA = Math.PI - endAngle;

  // Carved granite drum plinths & square wooden paneled pedestals aligned to ring landing points
  for (const s of [-1, 1]) {
    const px = s * (clearHalfW - 0.27);
    addCylinder(parent, stoneMat, px, 0.08, 0, 0.17, 0.20, 0.16, 12);
    addBox(parent, woodMat, px, 0.35, 0, 0.42, 0.42, 0.16);
    addBox(parent, woodMat, px, pedTopY, 0, 0.46, 0.05, 0.19);
    addBox(parent, woodMat, px, 0.35, 0, 0.28, 0.25, 0.19);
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
      addCylinder(parent, woodMat, x, y, 0, 0.026, 0.026, ringDepth + 0.03, 8, Math.PI * 0.5, 0, 0);
    }
  }

  // Upper lintel & spandrel radial truss struts (#026)
  addBox(parent, woodMat, 0, eaveH - 0.06, 0, clearHalfW * 2, 0.12, 0.15);
  for (const s of [-1, 1]) {
    const postX = s * clearHalfW;
    addBox(parent, woodMat, s * (clearHalfW - 0.22), eaveH - 0.30, 0, 0.42, 0.05, 0.08);
    for (const deg of [16, 34, 52, 70]) {
      const rad = (deg * Math.PI) / 180;
      const sx = s * Math.cos(rad) * (ringR + 0.02);
      const sy = ringCy + Math.sin(rad) * (ringR + 0.02);
      const tx = Math.abs(sx) < clearHalfW - 0.14 ? sx : postX;
      const ty = eaveH - 0.08;
      if (ty > sy + 0.05) {
        addRod(parent, woodMat, sx, sy, 0, tx, ty, 0, 0.022, 6);
      }
    }
  }

  // Hanging 「唯是廊」 plaque under upper arch apex
  if (plaqueMat) {
    addBox(parent, woodMat, 0, ringCy + ringR - 0.22, 0, 1.04, 0.32, 0.05);
    addBox(parent, plaqueMat, 0, ringCy + ringR - 0.22, 0, 1.00, 0.29, 0.062);
    for (const s of [-0.36, 0.36]) {
      addBox(parent, woodMat, s, ringCy + ringR - 0.03, 0, 0.03, 0.12, 0.03);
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

  // Warm chestnut-mahogany pergola timber & olive-moss bench paint (#025/#026/#048/#094)
  const pergolaWood = makeTexturedMaterial(0xbf6e46, tex.doorWood, 0.72, 0.03, 0.46);
  const benchGreen = makeTexturedMaterial(0x889948, tex.deskWood, 0.76, 0.02, 0.42);
  pergolaWood.userData.finish = 'pergola-wood';
  benchGreen.userData.finish = 'pergola-bench';
  // Crisp weathered grey-white concrete facade for Library courtyard & M1 curved shell (#115/#094)
  const courtyardConcrete = makeTexturedMaterial(
    0xdad7cf,
    { map: makeWeatheredConcreteTexture(), normalMap: tex.exteriorPlaster.normalMap, roughnessMap: tex.exteriorPlaster.roughnessMap },
    0.88,
    0.02,
    0.18,
  );
  // Sky-reflective grey-blue glazing for Library 2F/3F windows & stair curtain wall (#115)
  const libraryGlass = new T.MeshStandardMaterial({
    color: 0x5c7288,
    emissive: new T.Color(0x1f2e3e),
    emissiveIntensity: 0.22,
    roughness: 0.10,
    metalness: 0.45,
  });
  // Matte warm-neutral natural dark-grey speckled granite slabs for pergola floor (cancels sky-blue cast)
  const pergolaFloorMat = makeTexturedMaterial(
    0xc4bdb0,
    {
      map: makeRunningBondTileTexture(2026048, '#524f49', 6, 4, 4, [132, 128, 120], 18, 4, 16000, 0.28),
      normalMap: tex.worn.normalMap,
      roughnessMap: tex.worn.roughnessMap,
    },
    0.97,
    0.0,
    0.58,
  );
  pergolaFloorMat.userData.finish = 'pergola-floor';

  // Night-only analytical golden downlight pools for pergola-north (#021; uses radiance.ts uNight & vWorldPos, strictly 0 in daytime)
  const pergolaNorthLamps: T.Vector4[] = Array.from({ length: 16 }, () => new T.Vector4(0, -100, 0, 1));
  const installPergolaNightShader = (mat: T.MeshStandardMaterial, role: 'wood' | 'bench' | 'floor') => {
    const prev = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      if (prev) prev(shader, renderer);
      shader.uniforms.uPergolaLamps = { value: pergolaNorthLamps };
      const roleBlock =
        role === 'floor'
          ? `
            float ambKeep = 0.012;
            diffuseColor.rgb *= mix(1.0, ambKeep, uNight * nMask);
            float tileLuma = clamp(dot(baseCol, vec3(0.3, 0.58, 0.12)) * 2.0, 0.16, 0.94);
            vec3 pgPool = vec3(0.0);
            vec3 pgV = normalize(cameraPosition - vWorldPos);
            for (int k = 0; k < 16; k++) {
              vec4 lp = uPergolaLamps[k];
              vec3 ld = vWorldPos - lp.xyz;
              float dd = -ld.y;
              if (dd > 0.25) {
                float h2 = ld.x * ld.x + ld.z * ld.z;
                float cone = exp(-h2 * 1.45);
                float wash = exp(-h2 * 0.40) * 0.22;
                vec3 Ldir = normalize(-ld);
                vec3 Hvec = normalize(Ldir + pgV);
                float spec = pow(max(Hvec.y, 0.0), 22.0) * exp(-h2 * 0.70) * 0.26;
                vec3 gold = mix(vec3(1.52, 0.54, 0.001), vec3(2.26, 1.22, 0.004), smoothstep(0.30, 0.88, cone));
                pgPool += lp.w * tileLuma * gold * (cone * 1.12 + wash + spec);
              }
            }
            totalEmissiveRadiance += pgPool * uNight * nMask;`
          : role === 'bench'
            ? `
            float ambKeep = 0.010;
            diffuseColor.rgb *= mix(1.0, ambKeep, uNight * nMask);
            float woodGrain = clamp(dot(baseCol, vec3(0.35, 0.55, 0.10)) * 3.0, 0.24, 1.05);
            vec3 pgPool = vec3(0.0);
            for (int k = 0; k < 16; k++) {
              vec4 lp = uPergolaLamps[k];
              vec3 ld = vWorldPos - lp.xyz;
              float dd = -ld.y;
              if (dd > 0.32) {
                float h2 = ld.x * ld.x + ld.z * ld.z;
                float cone = exp(-h2 * 2.25);
                float wash = exp(-h2 * 0.45) * 0.08;
                vec3 gold = mix(vec3(1.38, 0.42, 0.001), vec3(2.05, 0.94, 0.004), smoothstep(0.35, 0.92, cone));
                pgPool += lp.w * woodGrain * gold * (cone * 1.08 + wash);
              }
            }
            totalEmissiveRadiance += pgPool * uNight * nMask;`
            : `
            float roofFade = smoothstep(${(grade + 1.05).toFixed(2)}, ${(grade + 1.75).toFixed(2)}, vWorldPos.y);
            vec3 woodNightTint = mix(vec3(0.010, 0.0025, 0.0012), vec3(0.005, 0.0012, 0.0008), roofFade);
            diffuseColor.rgb *= mix(vec3(1.0), woodNightTint, uNight * nMask);
            float woodTex = clamp(dot(baseCol, vec3(0.5, 0.35, 0.15)) * 2.6, 0.22, 0.94);
            vec3 pgPool = vec3(0.0);
            for (int k = 0; k < 16; k++) {
              vec4 lp = uPergolaLamps[k];
              vec3 ld = vWorldPos - lp.xyz;
              float dd = -ld.y;
              float h2 = ld.x * ld.x + ld.z * ld.z;
              if (dd > 1.15 && roofFade < 0.55) {
                float cone = exp(-h2 * 2.25);
                float notPost = smoothstep(0.04, 0.18, h2);
                pgPool += lp.w * woodTex * vec3(1.42, 0.38, 0.001) * cone * notPost * 0.78 * (1.0 - roofFade);
              } else if (dd <= 0.15) {
                float bounce = exp(-h2 * 0.42);
                pgPool += lp.w * woodTex * vec3(0.44, 0.08, 0.002) * bounce * (0.09 + 0.08 * (1.0 - roofFade));
              }
              if (abs(ld.y) < 0.16 && h2 < 0.09) {
                float halo = exp(-dot(ld, ld) * 34.0);
                pgPool += lp.w * vec3(1.15, 0.50, 0.01) * halo * 0.18;
              }
            }
            totalEmissiveRadiance += pgPool * uNight * nMask;`;
      shader.fragmentShader =
        `uniform vec4 uPergolaLamps[16];\n` +
        shader.fragmentShader
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
           if (uNight > 0.005) {
             float nMask = 1.0 - smoothstep(-132.5, -129.0, vWorldPos.x);
             if (nMask > 0.005) {
               vec3 baseCol = diffuseColor.rgb;
               ${roleBlock}
             }
           }`,
          )
          .replace(
            '#include <lights_fragment_end>',
            `#include <lights_fragment_end>
           if (uNight > 0.005) {
             float nMaskSpec = 1.0 - smoothstep(-132.5, -129.0, vWorldPos.x);
             reflectedLight.indirectSpecular *= mix(1.0, ${role === 'floor' ? '0.28' : '0.03'}, uNight * nMaskSpec);
             reflectedLight.directSpecular *= mix(1.0, ${role === 'floor' ? '0.65' : '0.08'}, uNight * nMaskSpec);
           }`,
          );
    };
  };
  installPergolaNightShader(pergolaWood, 'wood');
  installPergolaNightShader(benchGreen, 'bench');
  installPergolaNightShader(pergolaFloorMat, 'floor');
  const brickPlazaMat = makeTexturedMaterial(
    0xb6aaa4,
    {
      map: makeRunningBondTileTexture(2026094, '#6f6663', 12, 6, 3, [148, 136, 133], 20, 10, 4200, 0.18),
      normalMap: tex.worn.normalMap,
      roughnessMap: tex.worn.roughnessMap,
    },
    0.90,
    0.01,
    0.50,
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
        addBox(libFacade, libraryGlass, bayX, floorY, 0.36, bayW, winH, 0.1);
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

    // Golden 3D relief Chinese letters 「圖 書 館」 tightly centered on spandrel (#115 / #053)
    const libSignMat = new T.MeshStandardMaterial({
      map: makeLibraryGoldTextTexture(),
      transparent: true,
      alphaTest: 0.14,
      roughness: 0.35,
      metalness: 0.58,
    });
    const signBox = addBox(libFacade, libSignMat, 0, 7.22, 0.47, 5.28, 1.46, 0.04);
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
    // Solid weathered concrete upper courtyard wall on south face of nwGroup (#115 left clean edge)
    addBox(nwGroup, courtyardConcrete, 3.74, 8.6, -1.6, 0.34, 8.1, 3.8);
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

    // Protruding Stair Tower on SW corner (+X South, +Z West; #115 left!)
    // Solid concrete courtyard return on outer -X half, with narrow 50%-width 2-column glass stairwell bay on +X (library-facing) half (#115!)
    const towerH = 17.65;
    const glassTowerH = 18.25;
    const tx = 2.4;
    const tz = 3.2;
    // Solid concrete core & -X outer pier (narrowing glass width to 50% while keeping glass visible from the South forecourt!)
    addBox(nwGroup, courtyardConcrete, tx + 1.66, towerH * 0.5, tz - 0.52, 0.40, towerH, 2.95);
    addBox(nwGroup, courtyardConcrete, tx, towerH * 0.5, tz - 1.68, 3.36, towerH, 0.24);
    addBox(nwGroup, courtyardConcrete, tx - 1.56, towerH * 0.5, tz - 0.14, 0.34, towerH, 3.92);
    addBox(nwGroup, courtyardConcrete, tx - 0.86, towerH * 0.5, tz + 1.62, 1.76, towerH, 0.34);
    addBox(nwGroup, coping, tx + 0.08, towerH + 0.12, tz - 0.14, 3.74, 0.26, 4.02);
    addBox(nwGroup, bronze, tx + 0.08, towerH + 0.28, tz - 0.14, 3.80, 0.06, 4.08);
    // Narrow projecting 2-column glass curtain-wall bay (~50% of tower width, on visible +X South-West half)
    const gx = tx + 0.86;
    const gw = 1.76;
    addBox(nwGroup, libraryGlass, gx, glassTowerH * 0.5, tz + 1.84, gw, glassTowerH, 0.08);
    addBox(nwGroup, libraryGlass, gx + gw * 0.5, glassTowerH * 0.5, tz + 1.48, 0.08, glassTowerH, 0.78);
    addBox(nwGroup, libraryGlass, gx - gw * 0.5, glassTowerH * 0.5, tz + 1.66, 0.08, glassTowerH, 0.42);
    addBox(nwGroup, coping, gx, glassTowerH + 0.12, tz + 1.52, gw + 0.20, 0.24, 0.76);
    addBox(nwGroup, bronze, gx, glassTowerH + 0.27, tz + 1.52, gw + 0.26, 0.06, 0.82);
    for (let fl = 0; fl < 10; fl++) {
      const sy = fl * 1.78 + 1.52;
      addBox(nwGroup, bronze, gx, sy, tz + 1.89, gw + 0.14, 0.11, 0.09);
      addBox(nwGroup, bronze, gx + gw * 0.5 + 0.02, sy, tz + 1.48, 0.09, 0.11, 0.82);
      addBox(nwGroup, bronze, gx - gw * 0.5 - 0.02, sy, tz + 1.66, 0.09, 0.11, 0.44);
    }
    for (const mx of [-gw * 0.5, 0, gw * 0.5]) {
      addBox(nwGroup, bronze, gx + mx, glassTowerH * 0.5, tz + 1.88, 0.08, glassTowerH, 0.08);
    }
    for (const mx of [-gw * 0.5, gw * 0.5]) {
      addBox(nwGroup, bronze, gx + mx, glassTowerH * 0.5, tz + 1.12, 0.08, glassTowerH, 0.08);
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
    const fineLeafMatrices: T.Matrix4[] = [];
    const fineLeafColors: T.Color[] = [];
    const dummy = new T.Object3D();
    const vineRng = seededRandom(2026135);

    const pushLeafCluster = (
      cx: number,
      cy: number,
      cz: number,
      count: number,
      sx: number,
      sy: number,
      sz: number,
      sMin: number,
      sMax: number,
      greenBoost = 0,
    ) => {
      for (let i = 0; i < count; i++) {
        dummy.position.set(cx + (vineRng() - 0.5) * sx, cy + (vineRng() - 0.5) * sy, cz + (vineRng() - 0.5) * sz);
        dummy.rotation.set((vineRng() - 0.5) * 1.4, vineRng() * Math.PI * 2, (vineRng() - 0.5) * 1.2);
        const s = sMin + vineRng() * (sMax - sMin);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        leafMatrices.push(dummy.matrix.clone());
        const b = 0.65 + vineRng() * 0.45 + greenBoost;
        leafColors.push(new T.Color(b * 0.94, b * 1.08, b * 0.68));
      }
    };

    const pushFineVineCluster = (
      cx: number,
      cy: number,
      cz: number,
      count: number,
      sx: number,
      sy: number,
      sz: number,
      sMin: number,
      sMax: number,
    ) => {
      for (let i = 0; i < count; i++) {
        dummy.position.set(cx + (vineRng() - 0.5) * sx, cy + (vineRng() - 0.5) * sy, cz + (vineRng() - 0.5) * sz);
        dummy.rotation.set((vineRng() - 0.5) * 1.6, vineRng() * Math.PI * 2, (vineRng() - 0.5) * 1.5);
        const s = sMin + vineRng() * (sMax - sMin);
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        fineLeafMatrices.push(dummy.matrix.clone());
        const b = 0.78 + vineRng() * 0.42;
        fineLeafColors.push(new T.Color(b * 0.96, b * 1.15, b * 0.62));
      }
    };

    let northLampIdx = 0;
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
      const corrW = Math.min(seg.width, 2.48); // Narrow realistic pergola width (~2.48m vs overly wide 3.4m)
      const deckY = isMid ? grade + 0.28 : grade + 0.04;
      const postHalfW = corrW * 0.5 - 0.14; // ±1.10m
      const benchOff = corrW * 0.5 - 0.40; // ±0.84m

      // Extend raised floor slab slightly under steps to prevent grass seam
      const floorA: SitePoint = isMid ? [wa[0] - ux * 0.14, wa[1] - uz * 0.14] : wa;
      const floorB: SitePoint = isMid ? [wb[0] + ux * 0.14, wb[1] + uz * 0.14] : wb;
      patch(pergolaFloorMat, ribbon(floorA, floorB, corrW + 0.16), deckY, 2.4);

      if (isMid) {
        for (const s of [-1, 1]) {
          const sa: SitePoint = [wa[0] + nx * s * (corrW * 0.5 + 0.04), wa[1] + nz * s * (corrW * 0.5 + 0.04)];
          const sb: SitePoint = [wb[0] + nx * s * (corrW * 0.5 + 0.04), wb[1] + nz * s * (corrW * 0.5 + 0.04)];
          strip(rock, sa, sb, 0.16, grade + 0.14, 0.28, 0.18);
        }
        // Solid stone plinth end-risers + 2 granite steps at north entry & south exit of raised middle segment
        for (const endT of [0, 1]) {
          const dir = endT === 0 ? -1 : 1;
          const ex = wa[0] + dx * endT;
          const ez = wa[1] + dz * endT;
          // Solid granite riser sill directly beneath the raised slab edge (seals gap above st=0)
          addBox(g, rock, ex - ux * 0.08 * dir, grade + 0.14, ez - uz * 0.08 * dir, corrW + 0.18, 0.28, 0.42, 0, yaw, 0);
          for (let st = 0; st < 2; st++) {
            const dist = (0.14 + (st + 0.5) * 0.36) * dir;
            const sx = ex + ux * dist;
            const sz = ez + uz * dist;
            const stepTop = deckY - (st + 1) * 0.11;
            const h = Math.max(0.06, stepTop - grade + 0.02);
            addBox(g, rock, sx, grade + h * 0.5 - 0.01, sz, corrW + 0.16, h, 0.38, 0, yaw, 0);
          }
        }
      } else {
        for (const s of [-1, 1]) {
          const ka: SitePoint = [wa[0] + nx * s * (corrW * 0.5 + 0.05), wa[1] + nz * s * (corrW * 0.5 + 0.05)];
          const kb: SitePoint = [wb[0] + nx * s * (corrW * 0.5 + 0.05), wb[1] + nz * s * (corrW * 0.5 + 0.05)];
          strip(rock, ka, kb, 0.14, grade + 0.032, 0.08, 0.12);
        }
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
          addCylinder(g, nightLampMat, lx, deckY + 2.505, lz, 0.048, 0.048, 0.025, 10);
          if (seg.id === 'pergola-north' && northLampIdx < 14) {
            const w = i === 0 ? 0.0 : i === 1 ? 1.15 : i === 2 ? 0.90 : i === 3 ? 1.25 : i === 4 ? 0.85 : i === 5 ? 1.15 : 0.95;
            pergolaNorthLamps[northLampIdx++].set(lx, deckY + 2.505, lz, w);
          }
        }

        addBox(g, pergolaWood, px, deckY + 2.79, pz, corrW + 0.64, 0.17, 0.10, 0, yaw, 0);

        if (i < bays) {
          const tNext = (i + 1) / bays;
          const ax = wa[0] + dx * t;
          const az = wa[1] + dz * t;
          const bx = wa[0] + dx * tNext;
          const bz = wa[1] + dz * tNext;

          // Skip bench planks directly through Moon Gate pedestal bays in pergola-mid
          const skipMoonGateBench = isMid && (i === 0 || i === 2);
          // Viewing bay on SE side of pergola-sw for #094 SE overlook (i===3 low rail, i===4 open to lawn)
          const isSwViewingBay = seg.id === 'pergola-sw' && i === 3;
          const isSwOpenBay = seg.id === 'pergola-sw' && i === 4;
          // Open sides (no curved backrest slats) in foreground approach to 「唯是廊」 (#026) and south section of pergola-mid (#048)
          const skipBackrest =
            (seg.id === 'pergola-north' && i === bays - 1) ||
            (isMid && i >= 3);

          if (!skipMoonGateBench) {
            for (const s of [-1, 1]) {
              if ((isSwViewingBay || isSwOpenBay) && s === -1) continue;
              const midBx = (ax + bx) * 0.5;
              const midBz = (az + bz) * 0.5;
              for (const plankShift of [-0.095, 0.095]) {
                const bo = s * benchOff + plankShift;
                addBox(g, benchGreen, midBx + nx * bo, deckY + 0.44, midBz + nz * bo, 0.18, 0.052, bayLen - 0.14, 0, yaw, 0);
              }
              addBox(g, pergolaWood, midBx + nx * s * benchOff, deckY + 0.14, midBz + nz * s * benchOff, 0.052, 0.052, bayLen - 0.2, 0, yaw, 0);
              for (const k of [0.25, 0.5, 0.75]) {
                const lx = ax + (bx - ax) * k;
                const lz = az + (bz - az) * k;
                addBox(g, pergolaWood, lx + nx * s * benchOff, deckY + 0.22, lz + nz * s * benchOff, 0.34, 0.42, 0.06, 0, yaw, 0);
              }
            }
          }

          for (let r = 1; r <= 7; r++) {
            const rt = r / 8;
            addBox(
              g,
              pergolaWood,
              ax + (bx - ax) * rt,
              deckY + 2.79,
              az + (bz - az) * rt,
              corrW + 0.52,
              0.12,
              0.06,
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

            if (isSwViewingBay && s === -1) {
              // Low straight balustrade rail for #094 SE overlook (matches bottom-left low railing in 094.jpg)
              strip(pergolaWood, [p0x, p0z], [p1x, p1z], 0.068, deckY + 0.76, 0.055, -0.14);
              strip(pergolaWood, [p0x, p0z], [p1x, p1z], 0.05, deckY + 0.14, 0.04, -0.14);
              for (let k = 1; k < 8; k++) {
                const u = k / 8;
                addBox(g, pergolaWood, p0x + (p1x - p0x) * u, deckY + 0.45, p0z + (p1z - p0z) * u, 0.036, 0.60, 0.036, 0, yaw, 0);
              }
            } else if (isSwOpenBay && s === -1) {
              // Open step-out bay on SE side of pergola-sw so #094 bottom-right opens to lawn
            } else if (!skipBackrest) {
              strip(pergolaWood, [p0x, p0z], [p1x, p1z], 0.055, deckY + 0.47, 0.045, -0.16);
              strip(pergolaWood, [p0x, p0z], [p1x, p1z], 0.09, deckY + 1.03, 0.055, -0.14);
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
            }

            if (!(isSwViewingBay && s === -1)) {
              strip(pergolaWood, [p0x, p0z], [p1x, p1z], 0.16, deckY + 2.68, 0.16, 0.12);
              strip(pergolaWood, [p0x, p0z], [p1x, p1z], 0.08, deckY + 2.2, 0.075, 0.12);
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
          }

          // Overhead green wisteria vines + fine trailing leaf tendrils for crisp dappled shadows (#026/#048)
          const vineDensity = isMid ? 28 : segIdx === 0 ? 14 : 14;
          const fineDensity = isMid ? 48 : 28;
          const midX = (ax + bx) * 0.5;
          const midZ = (az + bz) * 0.5;
          pushLeafCluster(midX, deckY + 2.98, midZ, vineDensity, corrW * 1.02, 0.24, bayLen * 0.96, 0.48, 0.84, 0.08);
          pushFineVineCluster(midX, deckY + 2.86, midZ, fineDensity, corrW * 0.98, 0.42, bayLen * 0.96, 0.48, 0.92);
          if (seg.id === 'pergola-north' && i === bays - 1) {
            // Subtle sunlit hanging vine shoot on upper-right & lush right-side foliage (#026)
            pushFineVineCluster(midX - nx * 0.45, deckY + 2.55, midZ - nz * 0.45, 14, 0.95, 0.45, 1.1, 0.36, 0.64);
            pushFineVineCluster(midX - nx * 1.18, deckY + 1.55, midZ - nz * 1.18, 34, 0.65, 1.75, 1.6, 0.44, 0.78);
          }
          if (i % 2 === 0 && !(seg.id === 'pergola-sw' && i === 2)) {
            const sidePick = (i + segIdx) % 2 === 0 ? -1 : 1;
            const vx = ax + nx * sidePick * (postHalfW + 0.10);
            const vz = az + nz * sidePick * (postHalfW + 0.10);
            addRod(g, trunkMat, vx, grade, vz, vx - nx * sidePick * 0.05, deckY + 2.62, vz - nz * sidePick * 0.05, 0.022, 5);
            addRod(g, trunkMat, vx + ux * 0.12, grade + 0.2, vz + uz * 0.12, vx - ux * 0.18, deckY + 2.35, vz - uz * 0.18, 0.015, 5);
          }
        }
      }

      for (const pOff of [-0.94, -0.47, 0, 0.47, 0.94]) {
        strip(
          pergolaWood,
          [wa[0] + nx * pOff, wa[1] + nz * pOff],
          [wb[0] + nx * pOff, wb[1] + nz * pOff],
          0.068,
          deckY + 2.89,
          0.07,
          0.35,
        );
      }

      if (isMid) {
        const [stepFx, stepFz] = locate([215.0, 272.5]);
        pergolaNorthLamps[14].set(stepFx - 0.85, deckY + 2.45, stepFz, 1.15);
        pergolaNorthLamps[15].set(stepFx + 0.85, deckY + 2.45, stepFz, 1.15);
        for (const [gt, hasPlaque] of [
          [0.05, true],
          [0.36, false],
          [0.95, false],
        ] as const) {
          const gateGroup = new T.Group();
          gateGroup.position.set(wa[0] + dx * gt, deckY, wa[1] + dz * gt);
          gateGroup.rotation.y = yaw;
          buildMoonGate(gateGroup, pergolaWood, rock, postHalfW, 2.66, hasPlaque ? weishiPlaqueMat : undefined);
          g.add(gateGroup);
        }
      }
    }

    // Pergola & right-lawn night-lighting anchor points (kept away from pergola-north roof & right lawn grass)
    for (const pt of [
      [216.6, 280.0],
      [213.0, 298.0],
    ] as const) {
      lampPositions.push(locate([pt[0], pt[1]]));
    }

    // Bollard lawn lamps east & west of pergola (#021 right-grass bright bollard + #094 lawn)
    for (const pt of [
      [207.3, 264.8],
      [221.2, 270.0],
      [223.2, 286.0],
      [218.6, 311.6],
    ] as const) {
      const [bx, bz] = locate([pt[0], pt[1]]);
      const isRightBollard = pt[0] < 210.5;
      addBox(g, bronze, bx, grade + 0.28, bz, 0.14, 0.56, 0.14);
      if (isRightBollard) {
        const bollardHeadMat = new T.MeshBasicMaterial({ color: 0xfff8dc });
        const headMesh = new T.Mesh(new T.BoxGeometry(0.16, 0.24, 0.16), bollardHeadMat);
        headMesh.position.set(bx, grade + 0.44, bz);
        headMesh.onBeforeRender = () => {
          const nw = T.MathUtils.clamp(nightLampMat.emissiveIntensity / 5.2, 0, 1);
          bollardHeadMat.color.setRGB(0.65 + 2.8 * nw, 0.62 + 2.6 * nw, 0.54 + 2.1 * nw);
        };
        g.add(headMesh);

        // Soft radial gradient grass glow pool under the #021 right-lawn bollard
        const c = document.createElement('canvas');
        c.width = c.height = 128;
        const gctx = c.getContext('2d')!;
        const rg = gctx.createRadialGradient(64, 64, 4, 64, 64, 62);
        rg.addColorStop(0, 'rgba(232,248,128,0.96)');
        rg.addColorStop(0.36, 'rgba(132,168,54,0.62)');
        rg.addColorStop(1, 'rgba(24,38,10,0)');
        gctx.fillStyle = rg;
        gctx.fillRect(0, 0, 128, 128);
        const poolTex = new T.CanvasTexture(c);
        poolTex.colorSpace = T.SRGBColorSpace;
        const bollardPoolMat = new T.MeshBasicMaterial({
          map: poolTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const poolGeo = new T.CircleGeometry(3.4, 28);
        poolGeo.rotateX(-Math.PI * 0.5);
        const poolMesh = new T.Mesh(poolGeo, bollardPoolMat);
        poolMesh.position.set(bx, grade + 0.025, bz);
        poolMesh.onBeforeRender = () => {
          bollardPoolMat.opacity = T.MathUtils.clamp(nightLampMat.emissiveIntensity / 5.2, 0, 1) * 0.94;
        };
        g.add(poolMesh);

        // Soft night-only warm roadside curb light wash visible across the right lawn in #021
        const rc = document.createElement('canvas');
        rc.width = rc.height = 128;
        const rctx = rc.getContext('2d')!;
        const rrg = rctx.createRadialGradient(64, 64, 4, 64, 64, 62);
        rrg.addColorStop(0, 'rgba(255,204,88,0.88)');
        rrg.addColorStop(0.45, 'rgba(204,132,36,0.48)');
        rrg.addColorStop(1, 'rgba(40,26,8,0)');
        rctx.fillStyle = rrg;
        rctx.fillRect(0, 0, 128, 128);
        const roadTex = new T.CanvasTexture(rc);
        roadTex.colorSpace = T.SRGBColorSpace;
        const roadGlowMat = new T.MeshBasicMaterial({
          map: roadTex,
          transparent: true,
          opacity: 0,
          depthWrite: false,
        });
        const [rx, rz] = locate([201.8, 269.6]);
        const roadGlowGeo = new T.PlaneGeometry(5.6, 2.2);
        roadGlowGeo.rotateX(-Math.PI * 0.5);
        const roadGlowMesh = new T.Mesh(roadGlowGeo, roadGlowMat);
        roadGlowMesh.position.set(rx, grade + 0.03, rz);
        roadGlowMesh.rotation.y = Math.PI * 0.5;
        roadGlowMesh.onBeforeRender = () => {
          roadGlowMat.opacity = T.MathUtils.clamp(nightLampMat.emissiveIntensity / 5.2, 0, 1) * 0.78;
        };
        g.add(roadGlowMesh);
      } else {
        addBox(g, nightLampMat, bx, grade + 0.44, bz, 0.135, 0.20, 0.135);
        lampPositions.push([bx, bz]);
      }
      addBox(g, bronze, bx, grade + 0.56, bz, 0.16, 0.04, 0.16);
    }

    // Hemispherical trimmed evergreen & dark winter shrubs near Library forecourt & pergola courtyard (#025/#094)
    const darkShrubMat = new T.MeshStandardMaterial({
      map: tex.leafCluster,
      alphaTest: 0.46,
      color: 0x3b3f36,
      roughness: 0.84,
      metalness: 0.0,
      side: T.DoubleSide,
    });
    const brightBushMat = new T.MeshStandardMaterial({
      map: tex.leafCluster,
      alphaTest: 0.46,
      color: 0xb6ee54,
      emissive: new T.Color(0x3a6412),
      emissiveIntensity: 0.85,
      roughness: 0.68,
      metalness: 0.0,
      side: T.DoubleSide,
    });
    brightBushMat.userData.organic = true;
    brightBushMat.userData.finish = 'canopy';
    {
      const bushDummy = new T.Object3D();
      const bushGeo = new T.PlaneGeometry(0.95, 0.88);
      const bushInst = new T.InstancedMesh(bushGeo, brightBushMat, 133);
      const br = seededRandom(20260941);
      let bi = 0;
      for (const [pe, pv, r, cnt] of [
        [220.6, 313.6, 1.48, 95],
        [227.6, 316.2, 0.92, 38],
      ] as const) {
        const [sx, sz] = locate([pe, pv]);
        for (let k = 0; k < cnt; k++) {
          const theta = br() * Math.PI * 2;
          const phi = br() * Math.PI * 0.48;
          const rad = r * (0.45 + 0.55 * Math.cbrt(br()));
          bushDummy.position.set(
            sx + Math.cos(theta) * Math.sin(phi) * rad,
            grade + Math.cos(phi) * rad * 0.72 + 0.12,
            sz + Math.sin(theta) * Math.sin(phi) * rad,
          );
          bushDummy.rotation.set((br() - 0.5) * 1.4, br() * Math.PI * 2, (br() - 0.5) * 1.2);
          const sc = 0.65 + br() * 0.48;
          bushDummy.scale.set(sc, sc, sc);
          bushDummy.updateMatrix();
          bushInst.setMatrixAt(bi++, bushDummy.matrix);
        }
      }
      bushInst.instanceMatrix.needsUpdate = true;
      bushInst.castShadow = true;
      bushInst.receiveShadow = true;
      g.add(bushInst);
    }
    // Low dark winter shrub + slender whitewashed winter tree inside pergola bend (#025)
    {
      const [sx, sz] = locate([213.4, 287.2]);
      const card = new T.PlaneGeometry(0.65, 0.62);
      const bushDummy = new T.Object3D();
      const bushInst = new T.InstancedMesh(card, darkShrubMat, 28);
      const brng = seededRandom(2026025);
      for (let i = 0; i < 28; i++) {
        bushDummy.position.set(sx + (brng() - 0.5) * 0.9, grade + 0.25 + brng() * 0.45, sz + (brng() - 0.5) * 0.9);
        bushDummy.rotation.set((brng() - 0.5) * 1.4, brng() * Math.PI * 2, (brng() - 0.5) * 1.2);
        const sc = 0.65 + brng() * 0.45;
        bushDummy.scale.set(sc, sc, sc);
        bushDummy.updateMatrix();
        bushInst.setMatrixAt(i, bushDummy.matrix);
      }
      bushInst.instanceMatrix.needsUpdate = true;
      bushInst.castShadow = true;
      bushInst.receiveShadow = true;
      g.add(bushInst);

      // Natural whitewashed winter tree with sparse dark-olive winter twig canopy behind the shrub (#025 courtyard)
      const [wtx, wtz] = locate([214.0, 286.4]);
      addCylinder(g, whitewashMat, wtx, grade + 0.62, wtz, 0.10, 0.125, 1.24, 9);
      addCylinder(g, trunkMat, wtx, grade + 2.05, wtz, 0.065, 0.095, 1.65, 9);
      const bRng = seededRandom(20260252);
      for (let b = 0; b < 5; b++) {
        const ang = b * 1.25 + bRng() * 0.3;
        const m1x = wtx + Math.cos(ang) * 0.55;
        const m1y = grade + 3.25 + (b % 2) * 0.30;
        const m1z = wtz + Math.sin(ang) * 0.55;
        addRod(g, trunkMat, wtx, grade + 2.65, wtz, m1x, m1y, m1z, 0.026, 5);
        for (const sub of [-0.45, 0.45]) {
          const sa = ang + sub;
          addRod(g, trunkMat, m1x, m1y, m1z, m1x + Math.cos(sa) * 0.55, m1y + 0.65 + bRng() * 0.3, m1z + Math.sin(sa) * 0.55, 0.012, 4);
        }
      }
      pushLeafCluster(wtx, grade + 4.1, wtz, 18, 2.2, 1.6, 2.2, 0.55, 0.95);

      // Delicate climbing winter vine stems strictly hugging outer NW posts of pergola-sw (#025)
      const swSeg = PERGOLA_SEGMENTS.find((s) => s.id === 'pergola-sw');
      if (swSeg) {
        const wa = locate(swSeg.a);
        const wb = locate(swSeg.b);
        const dx = wb[0] - wa[0];
        const dz = wb[1] - wa[1];
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        const postHalf = 2.48 * 0.5 - 0.14;
        for (const tPost of [4 / 7, 5 / 7]) {
          const px = wa[0] + dx * tPost + nx * (postHalf + 0.08);
          const pz = wa[1] + dz * tPost + nz * (postHalf + 0.08);
          addRod(g, trunkMat, px, grade + 0.1, pz, px + nx * 0.03, grade + 2.45, pz + nz * 0.03, 0.014, 5);
          for (let k = 0; k < 5; k++) {
            const by = grade + 0.55 + k * 0.42;
            addRod(g, trunkMat, px, by, pz, px + nx * 0.16 + (k % 2 === 0 ? 0.12 : -0.12), by + 0.38, pz + nz * 0.16, 0.009, 4);
          }
        }
      }
    }

    // Dense green foliage enclosure flanking pergola-north & pergola-mid East side (screens bright M1 wall in #026/#048)
    // Kept strictly outside corridor width (e >= post + 1.1m) so zero leaves intrude onto benches/walkway
    for (const [pe, pv, r, h, yBase] of [
      [216.8, 269.6, 1.30, 3.6, 0.0],
      [217.5, 271.2, 1.35, 3.8, 0.0],
      [218.4, 274.0, 1.45, 4.4, 0.0],
      [219.2, 277.4, 1.50, 4.6, 0.0],
      [217.8, 279.0, 1.35, 3.8, 0.0],
      [219.8, 281.5, 1.45, 4.0, 0.0],
      [220.6, 284.8, 1.50, 4.4, 0.0],
      [219.4, 286.6, 1.35, 4.0, 0.0],
      [223.0, 298.5, 1.85, 4.8, 0.0],
      [221.2, 298.8, 1.55, 5.5, 0.2],
      [221.0, 295.0, 1.45, 3.2, 2.2],
      [219.2, 273.2, 1.65, 3.0, 2.4],
      [220.6, 276.6, 1.80, 3.2, 2.4],
      [221.8, 280.8, 1.85, 3.4, 2.4],
      [222.4, 285.0, 1.85, 3.4, 2.4],
      [212.8, 271.2, 0.85, 2.8, 0.2],
      [213.4, 271.5, 0.95, 2.4, 0.2],
      [213.1, 272.2, 0.95, 2.6, 1.6],
      [213.0, 274.2, 0.90, 2.8, 0.2],
      [213.4, 277.4, 0.90, 2.8, 0.2],
      [205.5, 307.2, 1.65, 4.2, 0.0],
      [209.5, 307.5, 1.65, 4.2, 0.0],
      [213.5, 308.0, 1.65, 4.0, 0.0],
    ] as const) {
      const [sx, sz] = locate([pe, pv]);
      pushLeafCluster(sx, grade + yBase + h * 0.46, sz, 60, r * 1.35, h * 0.85, r * 1.45, 0.55, 0.95, 0.16);
      pushFineVineCluster(sx, grade + yBase + h * 0.54, sz, 38, r * 1.25, h * 0.88, r * 1.35, 0.55, 0.95);
    }

    // Photinia reddish-purple ornamental shrub on far-right lawn south of pergola-sw (#048 right)
    {
      const [px, pz] = locate([210.8, 297.6]);
      const photiniaMat = new T.MeshStandardMaterial({
        map: tex.leafCluster,
        alphaTest: 0.46,
        color: 0xa4384e,
        emissive: new T.Color(0x280c12),
        emissiveIntensity: 0.35,
        roughness: 0.72,
        metalness: 0.0,
        side: T.DoubleSide,
      });
      const card = new T.PlaneGeometry(0.72, 0.68);
      const pDummy = new T.Object3D();
      const pInst = new T.InstancedMesh(card, photiniaMat, 48);
      const pRng = seededRandom(20260482);
      for (let i = 0; i < 48; i++) {
        pDummy.position.set(px + (pRng() - 0.5) * 1.4, grade + 0.18 + pRng() * 0.72, pz + (pRng() - 0.5) * 1.4);
        pDummy.rotation.set((pRng() - 0.5) * 1.4, pRng() * Math.PI * 2, (pRng() - 0.5) * 1.2);
        const sc = 0.65 + pRng() * 0.5;
        pDummy.scale.set(sc, sc, sc);
        pDummy.updateMatrix();
        pInst.setMatrixAt(i, pDummy.matrix);
      }
      pInst.instanceMatrix.needsUpdate = true;
      pInst.castShadow = true;
      pInst.receiveShadow = true;
      g.add(pInst);
    }

    // Slender climbing green sapling hugging the left post of #094 SE overlook bay + upper-left & right pergola vine framing (#094)
    {
      const [vx, vz] = locate([215.1, 297.8]);
      addCylinder(g, trunkMat, vx, grade + 1.35, vz, 0.032, 0.045, 2.7, 8);
      addRod(g, trunkMat, vx, grade + 2.1, vz, vx + 0.65, grade + 3.4, vz + 0.45, 0.018, 5);
      addRod(g, trunkMat, vx, grade + 2.3, vz, vx - 0.45, grade + 3.6, vz - 0.45, 0.016, 5);
      pushLeafCluster(vx + 0.4, grade + 3.15, vz + 0.4, 34, 2.6, 1.4, 2.6, 0.52, 0.88, 0.14);
      pushFineVineCluster(vx + 0.5, grade + 3.00, vz + 0.5, 76, 2.8, 1.5, 2.8, 0.52, 0.92);
      const [rx, rz] = locate([212.4, 300.6]);
      pushLeafCluster(rx, grade + 1.75, rz, 28, 1.4, 2.3, 1.4, 0.52, 0.88, 0.10);
      pushFineVineCluster(rx, grade + 1.65, rz, 68, 1.5, 2.4, 1.5, 0.52, 0.92);
      // Tall green tree crown behind right side of M1 Oval (#094 top-right, cleanly outside m1Oval shell)
      const [m1tx, m1tz] = locate([232.0, 348.0]);
      pushLeafCluster(m1tx, grade + 14.5, m1tz, 64, 7.5, 6.5, 7.5, 1.1, 1.6, 0.16);
    }

    // Whitewashed-base lawn trees framing pergola & Library lawn (#021/#025/#048/#094/#125)
    // Note: [217.5, 299.2] moved to [213.2, 308.0] (south of #094 central sightline) so Library forecourt axis stays unobstructed
    for (const [pe, pv, hs] of [
      [220.4, 286.5, 1.04],
      [220.8, 292.0, 1.02],
      [213.2, 308.0, 0.96],
      [222.8, 274.5, 1.05],
      [222.4, 265.0, 1.02],
      [211.8, 282.5, 1.0],
      [203.8, 292.0, 1.08],
      [202.5, 294.8, 1.28],
      [202.0, 298.5, 1.30],
      [204.2, 299.5, 1.05],
      [205.5, 303.8, 1.02],
      [203.0, 304.0, 1.48],
      [200.0, 308.0, 1.48],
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

    // Night-only foliage screening around pergola-north (placed after R1B/R2C clusters so vineRng stays identical!)
    for (const [pe, pv, r, h, yBase] of [
      [217.2, 258.5, 1.35, 3.8, 0.0],
      [217.4, 261.2, 1.45, 4.0, 0.0],
      [217.5, 264.0, 1.45, 4.2, 0.0],
      [217.4, 266.8, 1.40, 3.9, 0.0],
      [213.3, 259.6, 0.92, 1.4, 1.85],
      [213.4, 262.4, 0.85, 1.3, 1.85],
      [211.8, 260.4, 1.15, 1.1, 2.05],
      [211.6, 263.2, 1.25, 1.2, 1.80],
    ] as const) {
      const [sx, sz] = locate([pe, pv]);
      pushLeafCluster(sx, grade + yBase + h * 0.48, sz, 48, r * 1.25, h * 0.85, r * 1.25, 0.46, 0.82, 0.05);
      pushFineVineCluster(sx, grade + yBase + h * 0.52, sz, 32, r * 1.15, h * 0.82, r * 1.15, 0.46, 0.84);
    }
    for (const [pe, pv, hs] of [
      [205.5, 262.0, 1.38],
      [208.2, 266.8, 1.42],
      [203.0, 267.5, 1.55],
      [206.5, 272.0, 1.45],
      [211.2, 269.2, 1.12],
      [220.4, 259.5, 1.35],
    ] as const) {
      const [tx, tz] = locate([pe, pv]);
      addObstacle(tx, tz, 0.3, 0.3, 'pergola-lawn-tree');
      const th = 2.7 * hs;
      addCylinder(g, trunkMat, tx, grade + th * 0.5, tz, 0.08 * hs, 0.145 * hs, th, 9);
      for (let b = 0; b < 5; b++) {
        const ang = b * 1.25 + pe * 0.3;
        addRod(g, trunkMat, tx, grade + th * 0.76, tz, tx + Math.cos(ang) * 0.85 * hs, grade + th + 0.9 * hs, tz + Math.sin(ang) * 0.85 * hs, 0.042 * hs, 6);
      }
      pushLeafCluster(tx, grade + th + 1.1 * hs, tz, 52, 3.2 * hs, 2.3 * hs, 3.2 * hs, 0.85, 1.45);
    }

    // Night-illuminated foreground-right overhanging leaves (#021 upper-right warm-green branch)
    {
      const nLeafMat = new T.MeshStandardMaterial({
        map: tex.leafCluster,
        alphaTest: 0.45,
        color: 0x456628,
        emissive: new T.Color(0x9cb836),
        emissiveIntensity: 0,
        roughness: 0.82,
        metalness: 0.0,
        side: T.DoubleSide,
      });
      nLeafMat.userData.organic = true;
      nLeafMat.userData.finish = 'canopy';
      const [lx, lz] = locate([211.4, 265.2]);
      const leafRng = seededRandom(20260219);
      const nGeo = new T.PlaneGeometry(0.46, 0.34);
      const nInst = new T.InstancedMesh(nGeo, nLeafMat, 40);
      const nd = new T.Object3D();
      for (let i = 0; i < 40; i++) {
        nd.position.set(
          lx + (leafRng() - 0.5) * 1.55,
          grade + 1.08 + leafRng() * 0.82,
          lz + (leafRng() - 0.5) * 1.65,
        );
        nd.rotation.set((leafRng() - 0.5) * 1.3, leafRng() * Math.PI * 2, (leafRng() - 0.5) * 1.1);
        const s = 0.72 + leafRng() * 0.65;
        nd.scale.set(s, s, s);
        nd.updateMatrix();
        nInst.setMatrixAt(i, nd.matrix);
      }
      nInst.instanceMatrix.needsUpdate = true;
      nInst.onBeforeRender = () => {
        nLeafMat.emissiveIntensity = T.MathUtils.clamp(nightLampMat.emissiveIntensity / 5.2, 0, 1) * 1.05;
      };
      g.add(nInst);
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

    if (fineLeafMatrices.length > 0) {
      const fineGeo = new T.PlaneGeometry(0.62, 0.56);
      const fineInst = new T.InstancedMesh(fineGeo, vineLeafMat, fineLeafMatrices.length);
      for (let i = 0; i < fineLeafMatrices.length; i++) {
        fineInst.setMatrixAt(i, fineLeafMatrices[i]);
        fineInst.setColorAt(i, fineLeafColors[i]);
      }
      fineInst.instanceMatrix.needsUpdate = true;
      if (fineInst.instanceColor) fineInst.instanceColor.needsUpdate = true;
      fineInst.castShadow = true;
      fineInst.receiveShadow = true;
      fineInst.renderOrder = 2;
      fineInst.computeBoundingSphere();
      g.add(fineInst);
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
