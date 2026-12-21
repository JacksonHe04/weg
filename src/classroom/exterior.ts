import * as T from 'three';
import { grade, locate } from './site';
import { buildTeachingBuildings } from './teachingBuildings';
import { campus } from './campus';
import type { CampusNightLights } from './campusLandmarks3d';
import { CAMPUS_PLAN_TREES } from './campusPlan';
import { buildCampusGrassField } from '../worlds/school/environment/grassField';
import { addObstacle, addCylinder, addRod, seededRandom } from './parts';
import { createSkyDomeMesh } from '../worlds/school/environment/sky';
import type { ClassroomTextures } from '../worlds/school/environment/textures';
import { getCampusWeatheredPalette, refineCampusZoneMaterials } from '../worlds/school/environment/weathering';
import type { AtmosphereMomentsController } from './zones/atmosphereMoments';

export interface ExteriorBuild {
  staticGroup: T.Group;
  site: T.Group;
  skyMesh: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  foliageUniforms: { time: { value: number }; wind: { value: number } };
  nightLights: CampusNightLights;
  atmosphereMoments: AtmosphereMomentsController;
  grass: ReturnType<typeof buildCampusGrassField>;
}

function createSkyDome(tex: ClassroomTextures) {
  const { mesh, uniforms } = createSkyDomeMesh();
  uniforms.panorama.value = tex.sky[0];
  uniforms.uPhotoSky.value = tex.sky[0];
  uniforms.uHasPhotoSky.value = 1;
  return mesh;
}

export function buildExterior(tex: ClassroomTextures): ExteriorBuild {
  const g = new T.Group();
  g.name = 'exterior';
  const rng = seededRandom(201508);

  const { group: site, nightLights, atmosphereMoments } = campus(tex);
  g.add(buildTeachingBuildings(tex));
  const pal = getCampusWeatheredPalette(tex);
  const trunkMat = new T.MeshStandardMaterial({
    map: tex.soil,
    normalMap: tex.exteriorBaseConcrete.normalMap,
    normalScale: new T.Vector2(0.95, 0.95),
    roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
    color: 0x6f6457,
    roughness: 0.95,
    metalness: 0.0,
  });
  trunkMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTPatina = { value: tex.patinaNoise };
    shader.vertexShader =
      `varying vec3 vTWPos;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vTWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader =
      `varying vec3 vTWPos;\nuniform sampler2D uTPatina;\n` +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         {
           float hBark = vTWPos.y - (${grade.toFixed(3)});
           float brushN = texture2D(uTPatina, vec2(vTWPos.x + vTWPos.z, hBark * 1.4) * 1.6).r;
           float whitewash = (1.0 - smoothstep(1.02 + brushN * 0.18, 1.18 + brushN * 0.18, hBark)) * smoothstep(-0.05, 0.08, hBark);
           vec3 limeCol = vec3(0.76, 0.75, 0.71) * (0.86 + 0.24 * brushN);
           diffuseColor.rgb = mix(diffuseColor.rgb, limeCol, whitewash * 0.86);
         }`,
      );
  };
  const mulchMat = new T.MeshStandardMaterial({
    map: tex.soil,
    normalMap: tex.exteriorBaseConcrete.normalMap,
    normalScale: new T.Vector2(0.75, 0.75),
    roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
    color: 0x5c5140,
    roughness: 0.97,
    metalness: 0.0,
  });

  // Leaf cluster material with gentle wind sway (amplified during storm!) & alpha cutout
  const foliageUniforms = { time: { value: 0 }, wind: { value: 1 } };
  tex.leafCluster.anisotropy = 2;
  const leafMat = new T.MeshStandardMaterial({
    map: tex.leafCluster,
    alphaTest: 0.42,
    roughness: 0.72,
    metalness: 0.0,
    side: T.DoubleSide,
  });
  leafMat.userData.organic = true;
  leafMat.userData.finish = 'canopy';

  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = foliageUniforms.time;
    shader.uniforms.uWind = foliageUniforms.wind;
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWind;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 instOrigin = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           instOrigin = instanceMatrix * instOrigin;
         #endif
         vec4 wp = modelMatrix * instOrigin;
         float wScale = uWind;
         float sway = sin(uTime * (1.5 + 1.2 * (wScale - 1.0)) + wp.x * 0.7 + wp.z * 0.9) * 0.05 * wScale;
         float flutter = cos(uTime * (3.1 + 2.2 * (wScale - 1.0)) + wp.y * 2.2 + wp.z * 1.6) * 0.022 * wScale;
         transformed.x += sway;
         transformed.z += flutter;`,
      );
  };

  const groundY = grade;
  // Layered, wind-driven leaves on the courtyard trees.
  const cardGeo = new T.PlaneGeometry(1.54, 1.42);
  const shadowMatrices: T.Matrix4[] = [];
  const fillMatrices: T.Matrix4[] = [];
  const treePitMatrices: T.Matrix4[] = [];
  const treeMulchMatrices: T.Matrix4[] = [];
  const dummyObj = new T.Object3D();

  const addTree = (tx: number, tz: number, heightScale: number, castShadow = true) => {
    addObstacle(tx, tz, 0.28 * heightScale, 0.28 * heightScale, 'tree');
    // Record instanced stone tree-pit kerb + organic soil/leaf mulch bed around tree base
    const pitScale = T.MathUtils.clamp(0.85 + heightScale * 0.2, 0.9, 1.25);
    dummyObj.position.set(tx, groundY + 0.045, tz);
    dummyObj.rotation.set(0, ((tx * 0.37 + tz * 0.23) % 1) * Math.PI * 0.5, 0);
    dummyObj.scale.set(pitScale, 1, pitScale);
    dummyObj.updateMatrix();
    treePitMatrices.push(dummyObj.matrix.clone());
    dummyObj.position.set(tx, groundY + 0.015, tz);
    dummyObj.scale.set(pitScale * 1.15, 1, pitScale * 1.15);
    dummyObj.updateMatrix();
    treeMulchMatrices.push(dummyObj.matrix.clone());
    const tGroup = new T.Group();
    const close = castShadow || Math.hypot(tx, tz) < 14;
    const layers = close ? 35 : 23;
    tGroup.position.set(tx, groundY, tz);

    const trunkH = (2.38 + 0.31 * Math.sin(tx * 3 - tz * 7)) * heightScale;
    const trunk = addCylinder(tGroup, trunkMat, 0, trunkH * 0.5, 0, 0.08 * heightScale, 0.17 * heightScale, trunkH, 9);
    trunk.rotation.z = 0.052 * Math.sin(tx + tz);
    trunk.castShadow = true;
    const foot = Math.sin(trunk.rotation.z) * trunkH * 0.5;
    const collar = addCylinder(tGroup, trunkMat, foot, 0.063, 0, 0.136 * heightScale, 0.27 * heightScale, 0.234, 8);
    collar.rotation.y = tx + tz;
    for (let i = 0; i < 5; i++) {
      const a = i * 1.257 + tx;
      const run = (0.36 + 0.13 * Math.sin(a * 4 + tz)) * heightScale;
      addRod(
        tGroup,
        trunkMat,
        foot + 0.09 * Math.sin(a),
        0.14 * heightScale,
        0.09 * Math.cos(a),
        foot + run * Math.sin(a),
        -0.09,
        run * Math.cos(a),
        0.052 * heightScale,
        5,
      );
    }

    for (let b = 0; b < (close ? 7 : 4); b++) {
      const a = b * 2.4 + rng() * 0.4;
      const y = trunkH * (0.65 + 0.34 * rng());
      const x = Math.cos(a) * heightScale * 0.61;
      const z = Math.sin(a) * heightScale * 0.61;
      const top = y + (0.43 + rng() * 0.81) * heightScale;
      addRod(tGroup, trunkMat, 0, y, 0, x, top, z, 0.046 * heightScale, 7).castShadow = castShadow;
      if (close)
        for (const side of [-1, 1]) {
          addRod(
            tGroup,
            trunkMat,
            x,
            top,
            z,
            x * 1.64 + side * z * 0.53,
            top + 0.36 + rng() * 0.53,
            z * 1.64 - side * x * 0.53,
            0.019,
            6,
          ).castShadow = castShadow;
        }
    }
    const crownBaseY = groundY + trunkH + 0.87 * heightScale;
    // Break up each silhouette by varying the centre of the leaf sprays.
    const lobe = tz * 2.2;
    const bucket = castShadow ? shadowMatrices : fillMatrices;
    for (let i = 0; i < layers; i++) {
      const golden = i * 2.39996323;
      const u = (i + 0.5) / layers;
      const elev = (u - 0.45) * 1.9;
      const rad =
        (0.197 +
          0.55 * Math.sin(golden * 3 + lobe) +
          Math.sqrt(Math.max(0.08, 1 - elev * elev * 0.5)) * (0.85 + rng() * 0.52)) *
        heightScale;
      const s = (0.57 + rng() * 0.64) * heightScale * (close ? 1 : 1.32);
      dummyObj.position.set(
        tx + Math.cos(golden) * rad,
        crownBaseY + elev * 1.48 * heightScale,
        tz + Math.sin(golden) * rad,
      );
      dummyObj.rotation.set((rng() - 0.5) * 1.48, rng() * Math.PI, rng() * Math.PI * 2);
      dummyObj.scale.set(s, s, s);
      dummyObj.updateMatrix();
      bucket.push(dummyObj.matrix.clone());
    }

    (close ? g : site).add(tGroup);
  };

  // Keep shafts of afternoon light between the closest crowns.
  for (const [x, z, h] of [
    [-6.8, -7.4, 1.26],
    [-6.24, -3.53, 0.95],
    [-6.9, -0.039, 1.08],
    [-6.38, 7.21, 1.23],
  ]) {
    addTree(x, z, h, true);
  }
  for (let i = 0; i < 16; i++) {
    const z = -13.8 + i * 5.61;
    if (z > 22) addTree(-6.23, z, 1.03 + rng() * 0.48, false);
    if (z < -0.7 || z > 9.6) addTree(15.12, z, 0.84 + rng() * 0.46, false);
    if (z < 7 || z > 24) addTree(-19.84, z, 1 + rng() * 0.88, false);
  }
  for (let i = 0; i < 18; i++) {
    const y = 341 + 5.18 * i;
    if (Math.abs(y - 404) < 5 || Math.abs(y - 422) < 4) continue;
    for (const e of [185.66, 205.55]) {
      const [x, z] = locate([e, y]);
      // Leave a sightline from the northeast stair toward the rotunda.
      if (Math.abs(x + 9 - 0.82 * (z + 18)) > 5.9) addTree(x, z, 1.18 + rng() * 0.54, false);
    }
  }
  for (const p of [
    [218, 400],
    [226, 402],
    [234, 399],
    [254, 398],
    [271, 411],
    [272, 428],
    [283, 420],
    [284, 431],
    [291, 409],
    [219, 433],
    [218, 424],
    [216, 412],
    [215, 408],
    [213, 395],
    [209, 372],
    [240, 357],
    [226, 359],
    [219, 362],
    [131, 439],
    [173, 447],
    [167, 440],
    [170, 420],
    [182, 413],
  ] as const)
    addTree(...locate(p), 0.9 + rng() * 0.89, false);
  for (const pt of CAMPUS_PLAN_TREES) {
    // Add north, east, and gate trees from the official campus plan without crowding 602 or dorm walls
    const nearDormWall = pt[0] > 280 && pt[0] < 312 && pt[1] > 272 && pt[1] < 405;
    if (!nearDormWall && (pt[1] < 340 || pt[0] > 280 || pt[1] > 450)) {
      addTree(...locate(pt), 1.0 + rng() * 0.55, false);
    }
  }
  // Canopies are separate from trunk and bark meshes to animate in one pass per cell.
  const buildFoliageInstanced = (mats: T.Matrix4[], castShadow: boolean) => {
    const inst = new T.InstancedMesh(cardGeo, leafMat, mats.length);
    mats.forEach((m, idx) => inst.setMatrixAt(idx, m));
    mats.forEach((m, idx) => {
      const light = T.MathUtils.clamp(0.46 + (m.elements[13] - 1.9) * 0.22 + rng() * 0.46, 0.28, 1.38);
      const warm = rng() * 0.22;
      inst.setColorAt(idx, new T.Color(light * (0.94 + warm), light * 1.03, light * (0.76 - warm * 0.35)));
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.renderOrder = 2;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    (castShadow ? g : site).add(inst);
  };
  buildFoliageInstanced(shadowMatrices, true);
  // Spatial batches keep unseen crowns out of both the view and shadow pass (~10 cells instead of 40+).
  const cells = new Map<string, T.Matrix4[]>();
  for (const m of fillMatrices) {
    const k = Math.floor(m.elements[12] / 90) + '/' + Math.floor(m.elements[14] / 90);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(m);
  }
  for (const group of cells.values()) buildFoliageInstanced(group, false);

  // Two single-draw-call InstancedMeshes for all campus stone tree-pit kerbs & fallen-leaf/soil mulch beds
  if (treePitMatrices.length > 0) {
    // Low chamfered hollow-ring stone tree pit curb (4 side bars merged into 1 small BufferGeometry)
    const pitRing = new T.TorusGeometry(0.76, 0.095, 5, 8);
    pitRing.rotateX(Math.PI * 0.5);
    pitRing.scale(1, 0.72, 1);
    const pitInst = new T.InstancedMesh(pitRing, pal.rock, treePitMatrices.length);
    treePitMatrices.forEach((m, idx) => pitInst.setMatrixAt(idx, m));
    pitInst.instanceMatrix.needsUpdate = true;
    pitInst.castShadow = false;
    pitInst.receiveShadow = true;
    pitInst.computeBoundingSphere();
    site.add(pitInst);

    const mulchGeo = new T.CylinderGeometry(0.68, 0.88, 0.07, 10);
    const mulchInst = new T.InstancedMesh(mulchGeo, mulchMat, treeMulchMatrices.length);
    treeMulchMatrices.forEach((m, idx) => mulchInst.setMatrixAt(idx, m));
    mulchInst.instanceMatrix.needsUpdate = true;
    mulchInst.castShadow = false;
    mulchInst.receiveShadow = true;
    mulchInst.computeBoundingSphere();
    site.add(mulchInst);
  }

  // Upgrade zone/teaching-building materials & populate full-campus 3D volumetric grass field
  refineCampusZoneMaterials(g, site, tex);
  const grassBuild = buildCampusGrassField(site, g, tex, foliageUniforms);


  return {
    staticGroup: g,
    site,
    skyMesh: createSkyDome(tex),
    foliageUniforms,
    nightLights,
    atmosphereMoments,
    grass: grassBuild,
  };
}
