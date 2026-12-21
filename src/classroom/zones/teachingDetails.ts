import * as T from 'three';
import { TEACHING_BLOCKS } from '../campusPlan';
import type { CampusZoneContext } from '../../worlds/school/campus/zoneContext';
import { addBox, addCylinder, addRod, makePaint, seededRandom } from '../parts';
import { grade, locate } from '../site';
import { wall } from '../site';

/**
 * Create a 512x512 alpha-cutout tropical banana leaf blade CanvasTexture (#098):
 * warm sunlit chartreuse/olive-emerald blade gradient, pale central midrib, crisp pinnate veins,
 * and natural wind-torn margin splits so blades read as warm backlit foliage rather than cyan plastic.
 */
function createBananaLeafTex(): T.CanvasTexture {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rng = seededRandom(98098);
  ctx.clearRect(0, 0, w, h);

  // Build organic banana-blade silhouette with natural wind tears
  const leftMargin: [number, number][] = [];
  const rightMargin: [number, number][] = [];
  const rows = 80;
  const tearRows = [22, 37, 51, 64];
  for (let i = 0; i <= rows; i++) {
    const t = i / rows; // 0 = base near petiole, 1 = tip
    const y = h - t * (h - 14) - 6;
    // Narrower tapered tropical paddle profile
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI) * (0.36 + 0.05 * Math.sin(t * 9));
    let tearL = 0;
    let tearR = 0;
    for (const tr of tearRows) {
      const distL = Math.abs(i - tr);
      const distR = Math.abs(i - (tr + 5));
      if (distL < 1.3) tearL = Math.max(tearL, (1.3 - distL) * (0.14 + (tr % 3) * 0.04));
      if (distR < 1.3) tearR = Math.max(tearR, (1.3 - distR) * (0.12 + ((tr + 1) % 3) * 0.04));
    }
    const halfW = w * (0.04 + env);
    leftMargin.push([w * 0.5 - halfW * (1 - tearL), y]);
    rightMargin.push([w * 0.5 + halfW * (1 - tearR), y]);
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h - 4);
  for (const [x, y] of leftMargin) ctx.lineTo(x, y);
  for (let i = rightMargin.length - 1; i >= 0; i--) ctx.lineTo(rightMargin[i][0], rightMargin[i][1]);
  ctx.closePath();
  ctx.clip();

  // Warm sunlit olive-green -> chartreuse-yellow-green blade body (prevents cool cyan sky cast)
  const grad = ctx.createLinearGradient(0, h, w * 0.85, 0);
  grad.addColorStop(0, '#385d1a');
  grad.addColorStop(0.42, '#4d7f22');
  grad.addColorStop(0.80, '#6aa02b');
  grad.addColorStop(1, '#82b638');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle waxy leaf blade mottling
  for (let i = 0; i < 140; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const rw = 24 + rng() * 64;
    const rh = 6 + rng() * 16;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(156, 198, 68, 0.12)' : 'rgba(28, 52, 12, 0.14)';
    ctx.beginPath();
    ctx.ellipse(px, py, rw, rh, (rng() - 0.5) * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Parallel pinnate lateral veins curving gently from midrib to edge
  for (let i = 4; i < rows - 2; i += 2) {
    const t = i / rows;
    const y0 = h - t * (h - 14) - 6;
    const hw = leftMargin[i][0];
    const rw = rightMargin[i][0];
    ctx.strokeStyle = 'rgba(192, 222, 108, 0.24)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(w * 0.5, y0 + 10);
    ctx.quadraticCurveTo(w * 0.34, y0, hw - 4, y0 - 12);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(w * 0.5, y0 + 10);
    ctx.quadraticCurveTo(w * 0.66, y0, rw + 4, y0 - 12);
    ctx.stroke();
  }

  // Prominent pale yellow-green central midrib tapering toward tip
  const ribGrad = ctx.createLinearGradient(0, h, 0, 0);
  ribGrad.addColorStop(0, '#9fc252');
  ribGrad.addColorStop(1, '#bdd96a');
  ctx.fillStyle = ribGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.5 - 9, h);
  ctx.lineTo(w * 0.5 - 2, 10);
  ctx.lineTo(w * 0.5 + 2, 10);
  ctx.lineTo(w * 0.5 + 9, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Light warm-grey 45-degree herringbone concrete brick courtyard material (#078).
 */
function createLightHerringboneBrickMat(): T.MeshStandardMaterial {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rng = seededRandom(7878);

  // Subtle grey-sand mortar base (low contrast so herringbone texture avoids noisy false edges)
  ctx.fillStyle = '#969187';
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  ctx.rotate(Math.PI * 0.25);
  const cell = 32;
  for (let gy = -14; gy < 14; gy++) {
    for (let gx = -14; gx < 14; gx++) {
      if ((gx + gy) % 2 !== 0) continue;
      for (const [ox, oy, pw, ph] of [
        [gx * cell, gy * cell, cell * 1.92, cell * 0.92],
        [gx * cell, (gy + 1) * cell, cell * 0.92, cell * 1.92],
      ] as const) {
        const v = 186 + Math.floor((rng() - 0.5) * 20);
        const warm = Math.floor((rng() - 0.15) * 14);
        ctx.fillStyle = `rgb(${v + warm},${v + Math.floor(warm * 0.55)},${v - Math.floor(warm * 0.35)})`;
        ctx.fillRect(ox + 1.6, oy + 1.6, pw - 3.2, ph - 3.2);
      }
    }
  }
  ctx.restore();

  // Subtle joint dust and weathered variation
  for (let i = 0; i < 360; i++) {
    ctx.fillStyle = rng() < 0.32 ? 'rgba(92,98,74,0.08)' : 'rgba(62,59,54,0.07)';
    ctx.beginPath();
    ctx.arc(rng() * size, rng() * size, 3 + rng() * 14, 0, Math.PI * 2);
    ctx.fill();
  }

  const map = new T.CanvasTexture(c);
  map.wrapS = T.RepeatWrapping;
  map.wrapT = T.RepeatWrapping;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  map.needsUpdate = true;

  const mat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map,
    bumpMap: map,
    bumpScale: 0.004,
    roughness: 0.92,
    metalness: 0.0,
  });
  mat.userData.finish = 'courtyard-herringbone';
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      `varying vec3 vHBPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vHBPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader =
      `varying vec3 vHBPos;\n` +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `vec4 sampledDiffuseColor = texture2D(map, vHBPos.xz * 1.05);
         diffuseColor *= sampledDiffuseColor;`,
      );
  };
  return mat;
}

/**
 * Curved 3D arched banana leaf blade geometry (stalk along +Z, tip curving outward & drooping down).
 * Uses V-trough cross-section so each blade catches angled sunlight naturally (#098).
 */
function createCurvedBananaBladeGeo(): T.BufferGeometry {
  const segL = 7;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segL; i++) {
    const t = i / segL; // 0 = stem petiole, 1 = leaf tip
    // Graceful upward arch then outward droop
    const z = t * 2.25 - t * t * 0.18;
    const y = Math.sin(t * Math.PI * 0.78) * 0.62 - Math.pow(t, 2.2) * 0.56;
    const pitch = Math.cos(t * Math.PI * 0.78) * 0.45 - t * 0.75;
    const nxUp = Math.cos(pitch * 0.5);
    const nzUp = -Math.sin(pitch * 0.5);
    const halfW = 0.25;
    const vFold = 0.036 * Math.sin(t * Math.PI);

    const rowVerts: readonly [number, number, number, number, number, number, number][] = [
      [-halfW, y + vFold, z, 0, t, -0.18, nxUp],
      [0, y, z, 0.5, t, 0, nxUp],
      [halfW, y + vFold, z, 1, t, 0.18, nxUp],
    ];
    for (const [vx, vy, vz, u, v, nx, ny] of rowVerts) {
      positions.push(vx, vy, vz);
      const inv = 1 / Math.hypot(nx, ny, nzUp);
      normals.push(nx * inv, ny * inv, nzUp * inv);
      uvs.push(u, v);
    }
    if (i < segL) {
      const a = i * 3;
      const b = a + 3;
      indices.push(a, a + 1, b + 1, a, b + 1, b);
      indices.push(a + 1, a + 2, b + 2, a + 1, b + 2, b + 1);
    }
  }

  const geo = new T.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Zone E: Teaching buildings T1–T5 courtyard & west-side landscape hook:
 * - Courtyard L-shaped concrete pedestrian paths & stone curbs (#113/#078)
 * - Tropical banana palm groves between T1–T5 west lawns & north walls (#098/#003)
 * - Whitewashed-trunk courtyard shade trees & tripod-staked young saplings (#078/#113/#098)
 * - Parked campus scooters along northeast courtyard paving (#078)
 */
export function buildTeachingDetailsZone(ctx: CampusZoneContext): void {
  const { group: g, pal, tex, strip, patch, ribbon, rng } = ctx;
  const { rock, wallDampBase: dampBase, sidewalk, cement, paving, lawn, mullion, bronze, slate } = pal;
  const herringboneBrick = createLightHerringboneBrickMat();
  const courtyardCurb = makePaint(0xaba599, 0.88, 0.02);

  // 1. Low granite lawn edging bordering west greenbelt between west scooter sheds & perimeter wall (#015)
  strip(rock, locate([58.8, 256.0]), locate([58.2, 424.0]), 0.16, grade + 0.03, 0.09, 0.2);

  // 2. Courtyard walkways, concrete aprons & crisp lawn curbs between T1–T5 (#113/#078)
  for (let i = 0; i < TEACHING_BLOCKS.length - 1; i++) {
    const northBlock = TEACHING_BLOCKS[i];
    const southBlock = TEACHING_BLOCKS[i + 1];
    const midV = (northBlock.cy + southBlock.cy) * 0.5;
    const midE = (northBlock.cx + southBlock.cx) * 0.5;

    // Courtyard E–W concrete footpath branching west from breezeway into the grass lawn (#113)
    const mainPath = ribbon(locate([144.0, midV + 0.2]), locate([170.5, midV + 0.2]), 1.35);
    patch(sidewalk, mainPath, grade + 0.014, 2.2);
    const jogPath = ribbon(locate([106.0, midV - 1.2]), locate([130.5, midV - 1.2]), 1.22);
    patch(sidewalk, jogPath, grade + 0.014, 2.2);
    const westJogPath = ribbon(locate([84.5, midV - 1.2]), locate([106.5, midV - 1.2]), 1.25);
    patch(cement, westJogPath, grade + 0.024, 2.2);
    const crossPath = ribbon(locate([118.0, midV - 8.2]), locate([118.0, midV + 8.4]), 1.15);
    patch(sidewalk, crossPath, grade + 0.014, 2.2);
    const westCrossPath = ribbon(locate([96.5, midV - 8.2]), locate([96.5, midV + 8.4]), 1.2);
    patch(cement, westCrossPath, grade + 0.024, 2.2);

    // Subtle stone lawn curbs framing the rectangular grass bays (#113/#078 — skip east segment on T2 so #078 herringbone plaza stays unbroken!)
    const curbSegs = southBlock.code === 'T2' ? ([[88.0, 128.0]] as const) : ([[88.0, 128.0], [146.0, 173.5]] as const);
    for (const seg of curbSegs) {
      const a = locate([seg[0], midV - 4.4]);
      const b = locate([seg[1], midV - 4.4]);
      const c = locate([seg[1], midV + 4.4]);
      const d = locate([seg[0], midV + 4.4]);
      strip(rock, a, b, 0.16, grade + 0.025, 0.08);
      strip(rock, c, d, 0.16, grade + 0.025, 0.08);
    }

    // Northeast stairwell approach & courtyard brick/stone paving apron (#078)
    if (southBlock.code === 'T2') {
      // Wide foreground grey-white herringbone brick plaza up to north grass curb (v <= 360.8)
      const plazaPoly = [
        locate([138.0, 344.5]),
        locate([187.5, 344.5]),
        locate([187.5, 360.8]),
        locate([138.0, 360.8]),
      ];
      patch(herringboneBrick, plazaPoly, grade + 0.018, 2.2);
      // Narrow brick walkway straight into T2 NE stairwell entrance (separating north & east grass lawns!)
      const stairWalk = [
        locate([166.8, 360.6]),
        locate([171.6, 360.6]),
        locate([171.6, 365.2]),
        locate([166.8, 365.2]),
      ];
      patch(herringboneBrick, stairWalk, grade + 0.019, 2.2);
      // Distinct green grass lawn along T2 north 1F wall (v = 360.8..367.8) + curved east-side lawn (#078!)
      const northLawn = [
        locate([138.0, 360.8]),
        locate([166.8, 360.8]),
        locate([166.8, 367.8]),
        locate([138.0, 367.8]),
      ];
      patch(lawn, northLawn, grade + 0.015, 2.6);
      const eastLawnCurve: readonly [number, number][] = [
        [181.5, 355.0],
        [176.8, 357.0],
        [173.4, 359.0],
        [171.6, 361.0],
        [171.6, 376.5],
        [186.5, 376.5],
        [186.5, 355.0],
      ];
      patch(lawn, eastLawnCurve.map(locate), grade + 0.021, 2.6);
      // Flush light granite stone lawn curbs separating herringbone plaza from north & east grass lawns
      const flushCurbN = strip(courtyardCurb, locate([138.0, 360.8]), locate([166.8, 360.8]), 0.13, grade + 0.016, 0.022);
      flushCurbN.castShadow = false;
      const flushCurbW = strip(courtyardCurb, locate([166.8, 360.8]), locate([166.8, 365.0]), 0.13, grade + 0.016, 0.022);
      flushCurbW.castShadow = false;
      const curbPts = eastLawnCurve.slice(0, 4).map(locate);
      for (let ci = 0; ci < curbPts.length - 1; ci++) {
        strip(courtyardCurb, curbPts[ci], curbPts[ci + 1], 0.16, grade + 0.032, 0.075);
      }
      const flushCurbE = strip(courtyardCurb, locate([171.6, 361.0]), locate([171.6, 365.2]), 0.13, grade + 0.016, 0.022);
      flushCurbE.castShadow = false;
    } else {
      const eastApron = ribbon(locate([156.5, southBlock.cy - 10.6]), locate([179.5, southBlock.cy - 10.6]), 6.8);
      patch(paving, eastApron, grade + 0.012, 2.4);
      const stairLink = ribbon(locate([158.0, southBlock.cy - 6.8]), locate([164.0, southBlock.cy - 11.4]), 4.4);
      patch(paving, stairLink, grade + 0.015, 2.2);
      strip(rock, locate([154.0, southBlock.cy - 7.3]), locate([177.5, southBlock.cy - 7.3]), 0.16, grade + 0.028, 0.08);
    }

    // Corner bollard / garden curb marker at west lawn
    const [wx, wz] = locate([82.0, midV]);
    addBox(g, dampBase, wx, grade + 0.02, wz, 0.14, 0.06, 0.14);
    void midE;
  }

  // 3. Tropical Banana Palm Groves between T1–T5 West Courtyard & Wall Edges (#098, #003!)
  const bananaMat = new T.MeshStandardMaterial({
    map: createBananaLeafTex(),
    alphaTest: 0.44,
    roughness: 0.84,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  bananaMat.userData.organic = true;
  bananaMat.userData.finish = 'banana-foliage';
  bananaMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
       float sunLeafGate = uSunVisible * (1.0 - 0.85 * uOvercast) * (1.0 - uNight);
       reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.32, 0.38, 0.14) * sunLeafGate;`,
    );
  };

  const stemMat = makePaint(0x4f6c31, 0.86, 0.0);
  const sheathMat = makePaint(0x5b4a33, 0.9, 0.0);
  const bladeGeo = createCurvedBananaBladeGeo();
  const bladeMatrices: T.Matrix4[] = [];
  const bladeColors: T.Color[] = [];
  const dummy = new T.Object3D();

  const addBananaClump = (pe: number, pv: number, baseScale: number, seed: number) => {
    const [cx, cz] = locate([pe, pv]);
    const r = seededRandom(seed);
    const stalks = 3 + Math.floor(r() * 2);
    for (let s = 0; s < stalks; s++) {
      const ang = (s / stalks) * Math.PI * 2 + r() * 0.9;
      const dist = s === 0 ? 0.08 : 0.35 + r() * 0.42;
      const sx = cx + Math.cos(ang) * dist;
      const sz = cz + Math.sin(ang) * dist;
      const stalkH = (1.15 + r() * 1.45) * baseScale;
      const stalkR = (0.068 + r() * 0.028) * baseScale;
      const tiltX = (r() - 0.5) * 0.14;
      const tiltZ = (r() - 0.5) * 0.14;

      addCylinder(g, stemMat, sx, grade + stalkH * 0.5, sz, stalkR * 0.72, stalkR * 1.25, stalkH, 7, tiltX, 0, tiltZ);
      addCylinder(g, sheathMat, sx, grade + stalkH * 0.18, sz, stalkR * 1.28, stalkR * 1.42, stalkH * 0.36, 7, tiltX, 0, tiltZ);

      const leafCount = 7 + Math.floor(r() * 4);
      for (let li = 0; li < leafCount; li++) {
        const azimuth = (li / leafCount) * Math.PI * 2 + r() * 0.55;
        const crownY = grade + stalkH * (0.76 + (li % 3) * 0.09);
        const pitch = -0.35 + (li % 4) * 0.16 + (r() - 0.5) * 0.18;
        const lScale = (0.85 + r() * 0.55) * baseScale;
        const roll = (r() - 0.5) * 0.32;

        dummy.position.set(sx + Math.sin(azimuth) * 0.08, crownY, sz + Math.cos(azimuth) * 0.08);
        dummy.rotation.order = 'YXZ';
        dummy.rotation.set(pitch, azimuth, roll);
        dummy.scale.set(lScale * (0.9 + r() * 0.25), lScale, lScale * (0.92 + r() * 0.28));
        dummy.updateMatrix();
        bladeMatrices.push(dummy.matrix.clone());

        const tone = 0.78 + r() * 0.46;
        bladeColors.push(new T.Color(tone * 0.98, tone * 1.06, tone * 0.68));
      }
    }
  };

  // West greenbelt & courtyard banana groves along every T1–T5 courtyard (plus wall-hugging clusters for #098/#003!)
  const bananaSpots: readonly [number, number, number, number][] = [
    // T1–T2 courtyard north-wall edge of T1 (#098 foreground, clear 2m gap from wall!)
    [108.5, 403.0, 1.72, 9851],
    [113.8, 402.8, 1.66, 9852],
    [119.5, 403.0, 1.58, 9853],
    [103.5, 402.2, 1.55, 9854],
    // Outside T2 south corridor (v > 379.06! Never clips inside classroom!) for #003 doorway greenery!
    [115.5, 381.4, 1.62, 9855],
    [119.2, 381.8, 1.72, 9856],
    [122.8, 382.2, 1.68, 9857],
    [125.5, 381.8, 1.76, 9858],
    [128.2, 383.0, 1.72, 9859],
    // T1–T2 courtyard (v ~ 379..401): close to T2 north facade & T1 south edge (#098 & #003!)
    [102.5, 381.4, 1.28, 9801],
    [107.2, 382.2, 1.42, 9802],
    [113.5, 382.6, 1.22, 9803],
    [97.0, 384.5, 1.32, 9804],
    [91.5, 389.0, 1.36, 9805],
    [83.5, 392.0, 1.24, 9806],
    [110.0, 396.5, 1.26, 9807],
    [116.5, 397.8, 1.28, 9808],
    [122.0, 397.5, 1.18, 9809],
    // T2–T3 courtyard (bottom-left foreground banana grove >=3m north of T2 wall v=368.16 so ZERO blades pierce classroom glass #003/#098!)
    [118.4, 364.8, 1.46, 9862],
    [116.5, 364.6, 1.54, 9811],
    [114.2, 364.4, 1.48, 9812],
    [120.2, 365.1, 1.34, 9813],
    [111.8, 364.8, 1.38, 9814],
    [108.5, 344.2, 1.18, 9816],
    [116.5, 344.8, 1.16, 9817],
    // T3–T4 courtyard (v ~ 305..327)
    [103.5, 307.2, 1.26, 9821],
    [109.5, 308.0, 1.36, 9822],
    [95.0, 313.5, 1.24, 9823],
    [86.0, 317.5, 1.30, 9824],
    [112.0, 323.0, 1.18, 9825],
    // T4–T5 courtyard (v ~ 268..290)
    [104.0, 270.0, 1.26, 9831],
    [110.5, 271.2, 1.32, 9832],
    [92.0, 277.0, 1.24, 9833],
    [84.5, 281.5, 1.22, 9834],
    // Outer west fence-lawn accent banana palms flanking T1 & T4/T5 west wing (leave T2–T3 sightline clear for #113!)
    [73.5, 404.0, 1.28, 9841],
    [74.5, 294.0, 1.28, 9843],
  ];
  for (const [pe, pv, sc, sd] of bananaSpots) {
    addBananaClump(pe, pv, sc, sd);
  }

  if (bladeMatrices.length > 0) {
    const bananaInst = new T.InstancedMesh(bladeGeo, bananaMat, bladeMatrices.length);
    for (let i = 0; i < bladeMatrices.length; i++) {
      bananaInst.setMatrixAt(i, bladeMatrices[i]);
      bananaInst.setColorAt(i, bladeColors[i]);
    }
    bananaInst.instanceMatrix.needsUpdate = true;
    if (bananaInst.instanceColor) bananaInst.instanceColor.needsUpdate = true;
    bananaInst.castShadow = true;
    bananaInst.receiveShadow = true;
    bananaInst.computeBoundingSphere();
    g.add(bananaInst);
  }

  // 4. Whitewashed-Trunk Courtyard Shade Trees & Tripod-Staked Young Saplings (#078, #113, #098!)
  const courtyardTrunkMat = new T.MeshStandardMaterial({
    map: tex.soil,
    normalMap: tex.exteriorBaseConcrete.normalMap,
    normalScale: new T.Vector2(0.8, 0.8),
    color: 0x675b4d,
    roughness: 0.94,
    metalness: 0.0,
  });
  const whitewashBarkMat = makePaint(0xe2e0d7, 0.92, 0.0);
  const stakeWoodMat = makePaint(0x6e563f, 0.88, 0.0);
  const treeLeafMat = new T.MeshStandardMaterial({
    map: tex.leafCluster,
    alphaTest: 0.44,
    roughness: 0.84,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  treeLeafMat.userData.organic = true;
  treeLeafMat.userData.finish = 'courtyard-canopy';
  treeLeafMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
       float sunCanopyGate = uSunVisible * (1.0 - 0.85 * uOvercast) * (1.0 - uNight);
       reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.20, 0.24, 0.08) * sunCanopyGate;`,
    );
  };

  const treeCardGeo = new T.PlaneGeometry(1.32, 1.24);
  const treeCardMatrices: T.Matrix4[] = [];
  const treeCardColors: T.Color[] = [];

  const addWhitewashedCourtyardTree = (pe: number, pv: number, scale: number, seed: number, staked = false) => {
    const [tx, tz] = locate([pe, pv]);
    const r = seededRandom(seed);
    const totalH = (staked ? 1.85 : 3.25) * scale;
    const whiteH = Math.min(1.18, totalH * 0.48);
    const rBase = (staked ? 0.055 : 0.145) * scale;
    const rTop = (staked ? 0.036 : 0.085) * scale;

    // Whitewashed lower trunk (classic Qingyang anti-pest lime coat in #078 & #113!)
    addCylinder(g, whitewashBarkMat, tx, grade + whiteH * 0.5, tz, rBase * 0.9, rBase, whiteH, 8);
    const upperH = Math.max(0.5, totalH - whiteH);
    addCylinder(g, courtyardTrunkMat, tx, grade + whiteH + upperH * 0.5, tz, rTop, rBase * 0.88, upperH, 8);

    // Optional wooden 3-leg tree stakes for young courtyard saplings (#113 left!)
    if (staked) {
      const collarY = grade + 1.25 * scale;
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + r() * 0.4;
        addRod(
          g,
          stakeWoodMat,
          tx + Math.cos(a) * 0.62,
          grade - 0.02,
          tz + Math.sin(a) * 0.62,
          tx + Math.cos(a) * 0.07,
          collarY,
          tz + Math.sin(a) * 0.07,
          0.024,
          5,
        );
      }
    }

    // Primary crown limbs & finer upper boughs (#098/#078)
    const limbCount = staked ? 3 : 8;
    for (let b = 0; b < limbCount; b++) {
      const a = b * 2.15 + r() * 0.5;
      const by = grade + totalH * (0.68 + r() * 0.28);
      const reach = (staked ? 0.68 : 1.75) * scale;
      const topY = by + (staked ? 0.65 : 1.45) * scale;
      addRod(
        g,
        courtyardTrunkMat,
        tx,
        by,
        tz,
        tx + Math.cos(a) * reach,
        topY,
        tz + Math.sin(a) * reach,
        (staked ? 0.018 : 0.044) * scale,
        6,
      );
      if (!staked && b % 2 === 0) {
        const subA = a + 0.55;
        addRod(
          g,
          courtyardTrunkMat,
          tx + Math.cos(a) * reach * 0.55,
          by + 0.55 * scale,
          tz + Math.sin(a) * reach * 0.55,
          tx + Math.cos(subA) * reach * 1.15,
          topY + 0.65 * scale,
          tz + Math.sin(subA) * reach * 1.15,
          0.022 * scale,
          5,
        );
      }
    }

    // Dense multi-layered lacy canopy cards for rich natural crown volume & fine dappled shadow casting (#098/#078/#113)
    const layers = staked ? 18 : 96;
    const crownCenterY = grade + totalH + (staked ? 0.65 : 1.55) * scale;
    for (let i = 0; i < layers; i++) {
      const golden = i * 2.39996323;
      const u = (i + 0.5) / layers;
      const elev = (u - 0.44) * 2.02;
      const rad =
        (staked ? 0.35 + Math.sqrt(Math.max(0.1, 1 - elev * elev * 0.5)) * 0.65 : 0.25 + Math.sqrt(Math.max(0.08, 1 - elev * elev * 0.45)) * (1.42 + r() * 0.98)) *
        scale;
      const s = (staked ? 0.44 + r() * 0.34 : 0.56 + r() * 0.58) * scale;
      dummy.position.set(
        tx + Math.cos(golden) * rad,
        crownCenterY + elev * (staked ? 0.68 : 1.72) * scale,
        tz + Math.sin(golden) * rad,
      );
      dummy.rotation.set((r() - 0.5) * 1.45, r() * Math.PI, r() * Math.PI * 2);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      treeCardMatrices.push(dummy.matrix.clone());

      const br = 0.36 + u * 0.44 + r() * 0.18;
      treeCardColors.push(new T.Color(br * 0.94, br * 1.04, br * 0.62));
    }
  };

  const addLowLushShrub = (pe: number, pv: number, scale: number, seed: number) => {
    const [sx, sz] = locate([pe, pv]);
    const r = seededRandom(seed);
    for (let b = 0; b < 4; b++) {
      const a = b * 1.57 + r() * 0.5;
      addRod(g, courtyardTrunkMat, sx, grade, sz, sx + Math.cos(a) * 0.85 * scale, grade + 1.8 * scale, sz + Math.sin(a) * 0.85 * scale, 0.03 * scale, 5);
    }
    for (let i = 0; i < 36; i++) {
      const golden = i * 2.39996323;
      const u = (i + 0.5) / 36;
      const rad = (0.35 + Math.sqrt(u) * 1.35) * scale;
      const s = (0.72 + r() * 0.62) * scale;
      dummy.position.set(sx + Math.cos(golden) * rad, grade + (0.65 + u * 2.45) * scale, sz + Math.sin(golden) * rad);
      dummy.rotation.set((r() - 0.5) * 1.4, r() * Math.PI, r() * Math.PI * 2);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      treeCardMatrices.push(dummy.matrix.clone());
      const br = 0.52 + u * 0.44 + r() * 0.2;
      treeCardColors.push(new T.Color(br * 0.96, br * 1.08, br * 0.60));
    }
  };

  for (const [pe, pv, sc, sd] of [
    [113.5, 360.5, 1.18, 7838],
    [110.5, 359.5, 1.24, 7839],
    [115.8, 361.5, 1.12, 7840],
    [147.8, 362.6, 1.05, 7841],
    [154.0, 362.9, 1.10, 7842],
    [160.2, 363.0, 1.02, 7843],
    [176.5, 361.5, 1.22, 7844],
  ] as const) {
    addLowLushShrub(pe, pv, sc, sd);
  }

  // Place #098 large sunlit shade trees close to west-north facades (casting dappled shadow streaks!)
  // plus #078 NE magnolia/camphor line & #113 courtyard staked saplings!
  const courtyardTrees: readonly [number, number, number, number, boolean][] = [
    // #098 West courtyard tall lush shade trees (dense dappled shadow curtain across T2 north facade!)
    [109.5, 362.4, 1.48, 7800, false],
    [113.5, 363.6, 1.42, 7845, false],
    [117.2, 364.1, 1.38, 7849, false],
    [112.2, 359.2, 1.40, 7804, false],
    [116.2, 358.0, 1.36, 7837, false],
    [104.8, 363.2, 1.50, 7850, false],
    [100.2, 362.8, 1.48, 7851, false],
    [95.4, 362.4, 1.46, 7852, false],
    [106.8, 359.6, 1.52, 7801, false],
    [112.5, 355.8, 1.48, 7802, false],
    [117.0, 356.2, 1.48, 7805, false],
    [100.5, 396.8, 1.52, 7846, false],
    [110.5, 397.4, 1.44, 7847, false],
    [94.5, 388.5, 1.50, 7848, false],
    [84.5, 346.5, 1.44, 7806, false],
    [77.5, 345.0, 1.55, 7807, false],
    [77.5, 352.0, 1.50, 7808, false],
    [77.5, 359.5, 1.52, 7809, false],
    [100.5, 315.5, 1.42, 7803, false],
    // #078 North courtyard whitewashed-trunk magnolia trees + left lawn foreground tree!
    [176.2, 358.8, 1.48, 7835, false],
    [147.0, 362.5, 1.44, 7811, false],
    [153.5, 362.8, 1.50, 7812, false],
    [160.0, 363.0, 1.40, 7813, false],
    [147.0, 325.2, 1.18, 7814, false],
    [154.0, 325.5, 1.22, 7815, false],
    [161.0, 326.0, 1.14, 7816, false],
    [147.5, 288.0, 1.18, 7817, false],
    [155.0, 288.4, 1.16, 7818, false],
    // #113 Young tripod-staked saplings & taller courtyard trees in T1–T2, T2–T3, T3–T4 lawns
    [125.5, 391.5, 0.95, 7821, true],
    [114.5, 389.0, 1.0, 7822, true],
    [129.0, 386.5, 1.28, 7823, false],
    [144.0, 391.5, 0.96, 7827, true],
    [152.5, 390.0, 1.22, 7828, false],
    [125.0, 354.5, 0.95, 7824, true],
    [114.0, 352.0, 1.02, 7825, true],
    [95.2, 353.8, 1.24, 7831, true],
    [91.2, 356.2, 1.22, 7832, true],
    [144.5, 355.0, 0.95, 7829, true],
    [153.0, 354.0, 1.24, 7830, false],
    [124.5, 317.2, 0.96, 7826, true],
  ];
  for (const [pe, pv, sc, sd, stk] of courtyardTrees) {
    addWhitewashedCourtyardTree(pe, pv, sc, sd, stk);
  }

  if (treeCardMatrices.length > 0) {
    const foliageInst = new T.InstancedMesh(treeCardGeo, treeLeafMat, treeCardMatrices.length);
    for (let i = 0; i < treeCardMatrices.length; i++) {
      foliageInst.setMatrixAt(i, treeCardMatrices[i]);
      foliageInst.setColorAt(i, treeCardColors[i]);
    }
    foliageInst.instanceMatrix.needsUpdate = true;
    if (foliageInst.instanceColor) foliageInst.instanceColor.needsUpdate = true;
    foliageInst.castShadow = true;
    foliageInst.receiveShadow = true;
    foliageInst.computeBoundingSphere();
    g.add(foliageInst);
  }

  // 5. Parked Campus Electric Scooters along NE Courtyard Edge (#078 bottom right!)
  const scWhite = makePaint(0xebedf0, 0.32, 0.14);
  const scDark = makePaint(0x282b30, 0.62, 0.25);
  const addScooter = (pe: number, pv: number, yawDeg: number, bodyMat: T.Material) => {
    const [sx, sz] = locate([pe, pv]);
    const sg = new T.Group();
    sg.position.set(sx, grade, sz);
    sg.rotation.y = (yawDeg * Math.PI) / 180;
    // Two wheels
    addCylinder(sg, scDark, 0, 0.2, 0.56, 0.2, 0.2, 0.1, 12, 0, 0, Math.PI * 0.5);
    addCylinder(sg, scDark, 0, 0.2, -0.56, 0.2, 0.2, 0.1, 12, 0, 0, Math.PI * 0.5);
    // Floor deck + rear seat cowl + black cushion
    addBox(sg, bodyMat, 0, 0.26, 0.04, 0.34, 0.1, 0.72);
    addBox(sg, bodyMat, 0, 0.5, -0.44, 0.32, 0.34, 0.56);
    addBox(sg, scDark, 0, 0.7, -0.42, 0.28, 0.11, 0.54);
    // Front shield + steering column + handlebars
    addBox(sg, bodyMat, 0, 0.6, 0.44, 0.32, 0.56, 0.24, -0.18, 0, 0);
    addBox(sg, mullion, 0, 0.98, 0.4, 0.58, 0.045, 0.045);
    addBox(sg, slate, 0, 0.85, 0.54, 0.16, 0.12, 0.06);
    g.add(sg);
  };

  for (const [pe, pv, ang, colorIdx] of [
    [142.8, 359.4, 145, 1],
    [145.2, 359.2, 140, 0],
    [147.6, 359.0, 138, 1],
    [160.2, 323.5, 120, 1],
    [162.0, 323.2, 115, 0],
  ] as const) {
    addScooter(pe, pv, ang, colorIdx === 0 ? scWhite : scDark);
  }
  void wall;
  void bronze;
  void rng;
}
