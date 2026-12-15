import * as T from 'three';
import { TEACHING_BLOCKS } from '../campusPlan';
import type { CampusZoneContext } from '../campusLandmarks3d';
import { addBox, addCylinder, addRod, makePaint, seededRandom } from '../parts';
import { grade, locate } from '../site';
import { wall } from '../site';

/**
 * Create a 512x512 alpha-cutout tropical banana leaf blade CanvasTexture (#098):
 * rich emerald/sunlit olive blade gradient, pale central midrib, crisp pinnate veins,
 * and natural wind-torn margin splits so multi-segment curved blades read unmistakably as 芭蕉叶.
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
    // Broad paddle profile tapering cleanly at base and rounded-pointed tip
    const env = Math.sin(Math.pow(t, 0.72) * Math.PI) * (0.44 + 0.06 * Math.sin(t * 9));
    let tearL = 0;
    let tearR = 0;
    for (const tr of tearRows) {
      const distL = Math.abs(i - tr);
      const distR = Math.abs(i - (tr + 5));
      if (distL < 1.3) tearL = Math.max(tearL, (1.3 - distL) * (0.14 + (tr % 3) * 0.04));
      if (distR < 1.3) tearR = Math.max(tearR, (1.3 - distR) * (0.12 + ((tr + 1) % 3) * 0.04));
    }
    const halfW = w * (0.045 + env);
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

  // Deep tropical green -> sunlit chartreuse-green blade body
  const grad = ctx.createLinearGradient(0, h, w * 0.85, 0);
  grad.addColorStop(0, '#2a561e');
  grad.addColorStop(0.45, '#3d7426');
  grad.addColorStop(0.82, '#58932f');
  grad.addColorStop(1, '#6ba638');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle waxy leaf blade mottling
  for (let i = 0; i < 140; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const rw = 24 + rng() * 64;
    const rh = 6 + rng() * 16;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(138, 186, 70, 0.10)' : 'rgba(22, 48, 16, 0.14)';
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
    ctx.strokeStyle = 'rgba(176, 212, 108, 0.24)';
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
  ribGrad.addColorStop(0, '#8db452');
  ribGrad.addColorStop(1, '#a9cb68');
  ctx.fillStyle = ribGrad;
  ctx.beginPath();
  ctx.moveTo(w * 0.5 - 10, h);
  ctx.lineTo(w * 0.5 - 2, 10);
  ctx.lineTo(w * 0.5 + 2, 10);
  ctx.lineTo(w * 0.5 + 10, h);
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
    const halfW = 0.34;
    const vFold = 0.045 * Math.sin(t * Math.PI);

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
  const { rock, wallDampBase: dampBase, sidewalk, cement, paving, mullion, bronze, slate } = pal;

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

    // Subtle stone lawn curbs framing the rectangular grass bays (#113/#078)
    for (const seg of [
      [88.0, 128.0],
      [146.0, 173.5],
    ] as const) {
      const a = locate([seg[0], midV - 4.4]);
      const b = locate([seg[1], midV - 4.4]);
      const c = locate([seg[1], midV + 4.4]);
      const d = locate([seg[0], midV + 4.4]);
      strip(rock, a, b, 0.16, grade + 0.025, 0.08);
      strip(rock, c, d, 0.16, grade + 0.025, 0.08);
    }

    // Northeast stairwell approach & courtyard brick/stone paving apron (#078)
    const eastApron = ribbon(locate([156.5, southBlock.cy - 10.6]), locate([179.5, southBlock.cy - 10.6]), 6.8);
    patch(paving, eastApron, grade + 0.012, 2.4);
    const stairLink = ribbon(locate([158.0, southBlock.cy - 6.8]), locate([164.0, southBlock.cy - 11.4]), 4.4);
    patch(paving, stairLink, grade + 0.015, 2.2);
    strip(rock, locate([154.0, southBlock.cy - 7.3]), locate([177.5, southBlock.cy - 7.3]), 0.16, grade + 0.028, 0.08);

    // Corner bollard / garden curb marker at west lawn
    const [wx, wz] = locate([82.0, midV]);
    addBox(g, dampBase, wx, grade + 0.02, wz, 0.14, 0.06, 0.14);
    void midE;
  }

  // 3. Tropical Banana Palm Groves between T1–T5 West Courtyard & Wall Edges (#098, #003!)
  const bananaMat = new T.MeshStandardMaterial({
    map: createBananaLeafTex(),
    alphaTest: 0.44,
    roughness: 0.56,
    metalness: 0.02,
    side: T.DoubleSide,
  });
  bananaMat.userData.organic = true;
  bananaMat.userData.finish = 'banana-foliage';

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

        const tone = 0.72 + r() * 0.52;
        bladeColors.push(new T.Color(tone * 0.94, tone * 1.04, tone * 0.82));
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
    // T2–T3 courtyard (keep west lawn e=82..106 clear of banana palms for #113; tuck clumps east/wallside for #098!)
    [114.5, 364.8, 1.62, 9862],
    [110.5, 344.2, 1.34, 9811],
    [116.5, 345.0, 1.42, 9812],
    [113.0, 345.2, 1.22, 9813],
    [108.5, 359.5, 1.20, 9816],
    [118.0, 360.5, 1.14, 9817],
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
    alphaTest: 0.45,
    roughness: 0.74,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  treeLeafMat.userData.organic = true;
  treeLeafMat.userData.finish = 'courtyard-canopy';

  const treeCardGeo = new T.PlaneGeometry(1.52, 1.42);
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

    // Primary crown limbs
    const limbCount = staked ? 3 : 6;
    for (let b = 0; b < limbCount; b++) {
      const a = b * 2.15 + r() * 0.5;
      const by = grade + totalH * (0.72 + r() * 0.25);
      const reach = (staked ? 0.68 : 1.55) * scale;
      const topY = by + (staked ? 0.65 : 1.25) * scale;
      addRod(
        g,
        courtyardTrunkMat,
        tx,
        by,
        tz,
        tx + Math.cos(a) * reach,
        topY,
        tz + Math.sin(a) * reach,
        (staked ? 0.018 : 0.045) * scale,
        6,
      );
    }

    // Layered leafy canopy cards for dappled shadow casting (#098/#078/#113)
    const layers = staked ? 16 : 34;
    const crownCenterY = grade + totalH + (staked ? 0.65 : 1.45) * scale;
    for (let i = 0; i < layers; i++) {
      const golden = i * 2.39996323;
      const u = (i + 0.5) / layers;
      const elev = (u - 0.45) * 1.75;
      const rad =
        (staked ? 0.35 + Math.sqrt(Math.max(0.1, 1 - elev * elev * 0.5)) * 0.65 : 0.3 + Math.sqrt(Math.max(0.08, 1 - elev * elev * 0.5)) * (1.2 + r() * 0.65)) *
        scale;
      const s = (staked ? 0.44 + r() * 0.34 : 0.72 + r() * 0.68) * scale;
      dummy.position.set(
        tx + Math.cos(golden) * rad,
        crownCenterY + elev * (staked ? 0.68 : 1.55) * scale,
        tz + Math.sin(golden) * rad,
      );
      dummy.rotation.set((r() - 0.5) * 1.35, r() * Math.PI, r() * Math.PI * 2);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      treeCardMatrices.push(dummy.matrix.clone());

      const br = 0.42 + u * 0.36 + r() * 0.20;
      treeCardColors.push(new T.Color(br * 0.88, br * 0.98, br * 0.72));
    }
  };

  // Place #098 large sunlit shade trees close to west-north facades (casting dappled shadow streaks!)
  // plus #078 NE magnolia/camphor line & #113 courtyard staked saplings!
  const courtyardTrees: readonly [number, number, number, number, boolean][] = [
    // #098 West courtyard tall shade trees casting angled afternoon shadows across T1/T2/T3 north facade (set north of v=398 so sightline along T1 north wall stays clear!)
    [100.5, 396.8, 1.52, 7800, false],
    [110.5, 397.4, 1.44, 7804, false],
    [94.5, 388.5, 1.50, 7801, false],
    [112.0, 353.5, 1.46, 7802, false],
    [84.5, 346.5, 1.44, 7806, false],
    [77.5, 345.0, 1.55, 7807, false],
    [77.5, 352.0, 1.50, 7808, false],
    [77.5, 359.5, 1.52, 7809, false],
    [114.5, 362.5, 1.44, 7805, false],
    [100.5, 315.5, 1.42, 7803, false],
    // #078 North courtyard whitewashed-trunk magnolia trees (visible in front of north windows!)
    [146.5, 362.5, 1.08, 7811, false],
    [153.5, 362.8, 1.12, 7812, false],
    [160.5, 363.2, 1.04, 7813, false],
    [147.0, 325.2, 1.08, 7814, false],
    [154.0, 325.5, 1.1, 7815, false],
    [161.0, 326.0, 1.04, 7816, false],
    [147.5, 288.0, 1.08, 7817, false],
    [155.0, 288.4, 1.06, 7818, false],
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
  const scBlue = makePaint(0x2c5686, 0.36, 0.18);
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
    [146.5, 360.8, 122, 0],
    [148.2, 360.6, 118, 1],
    [159.8, 360.8, 125, 0],
    [161.4, 360.5, 118, 1],
    [163.0, 360.3, 122, 0],
    [160.2, 323.5, 120, 1],
    [162.0, 323.2, 115, 0],
  ] as const) {
    addScooter(pe, pv, ang, colorIdx === 0 ? scWhite : scBlue);
  }
  void wall;
  void bronze;
  void rng;
}
