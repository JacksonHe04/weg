import * as T from 'three';
import { DAYTIME_PRESET } from './constants';
import { grade, locate } from './site';
import { teachingBlock, skywalk } from './teaching';
import { campus } from './campus';
import type { CampusNightLights } from './campusLandmarks3d';
import { CAMPUS_PLAN_TREES } from './campusPlan';
import { addObstacle, addCylinder, addRod, seededRandom } from './parts';
import type { ClassroomTextures } from './textures';

export interface ExteriorBuild {
  staticGroup: T.Group;
  site: T.Group;
  skyMesh: T.Mesh<T.SphereGeometry, T.ShaderMaterial>;
  foliageUniforms: { time: { value: number }; wind: { value: number } };
  nightLights: CampusNightLights;
}

/**
 * Physical 24-hour sky dome shader: dawn, bright day, golden dusk, and deep starry night.
 */
function createSkyDome(tex: ClassroomTextures) {
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: DAYTIME_PRESET.sunDir.clone() },
      panorama: { value: tex.sky[0] },
      dusk: { value: 0 },
      uNight: { value: 0 },
      uStorm: { value: 0 },
      uSunVisible: { value: 1 },
      uStarPhase: { value: 0 },
      uSkyTop: { value: DAYTIME_PRESET.skyTop.clone() },
      uSkyHorizon: { value: DAYTIME_PRESET.skyHorizon.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0);
        gl_Position = p.xyww;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform vec3 uSunDir;
      uniform vec3 uSkyTop;
      uniform vec3 uSkyHorizon;

      uniform sampler2D panorama;
      uniform float dusk;
      uniform float uNight;
      uniform float uStorm;
      uniform float uSunVisible;
      uniform float uStarPhase;

      float starHash(vec3 p) {
        p = fract(p * vec3(443.897, 441.423, 437.195));
        p += dot(p, p.yzx + 19.19);
        return fract((p.x + p.y) * p.z);
      }

      void main() {
        vec3 ray = normalize(vDir);
        float h = clamp(ray.y, 0.0, 1.0);
        vec3 sky = mix(uSkyHorizon, uSkyTop, pow(h, 0.55));
        // Below horizon ground bounce haze (darkens cleanly at night)
        vec3 groundBounce = mix(vec3(0.46, 0.51, 0.48), vec3(0.035, 0.058, 0.105), uNight);
        sky = mix(groundBounce, sky, smoothstep(-0.08, 0.03, ray.y));

        float yaw=atan(ray.z,ray.x)-atan(uSunDir.z,uSunDir.x);
        vec2 uv=vec2(.5+yaw*.15915494,.5+asin(h)*.31830989);
        vec3 hdr=texture2D(panorama,uv).rgb;
        vec3 warmth=mix(vec3(1.,.906,.735),vec3(1.,.46,.135),dusk);
        float panoBlend = .76 * (1.0 - smoothstep(0.15, 0.85, uNight));
        sky=mix(sky,hdr*mix(1.37,1.67,dusk),panoBlend);

        // Solar disc & atmospheric glow during daylight / dawn / dusk
        float d=distance(ray,uSunDir);
        if (uSunVisible > 0.01) {
          sky+=warmth*uSunVisible*(.025+dusk*.052)/(.009+d*d);
          sky+=warmth*uSunVisible*23.*(1.-smoothstep(.012,.022+dusk*.013,d));
        }

        // Moon glow & procedural starfield at night (dimmed under heavy storm cloud deck)
        float clearNight = uNight * (1.0 - 0.78 * uStorm);
        if (clearNight > 0.04) {
          float moonDisc = 1.0 - smoothstep(0.014, 0.024, d);
          float moonHalo = 0.014 / (0.015 + d * d);
          sky += clearNight * vec3(0.72, 0.84, 1.0) * (moonHalo * 0.42 + moonDisc * 2.1);

          if (ray.y > 0.02) {
            vec3 cell = floor(ray * 190.0);
            float seed = starHash(cell);
            if (seed > 0.992) {
              vec3 center = normalize(cell + 0.5);
              float distStar = length(ray - center) * 190.0;
              float twinkle = 0.65 + 0.35 * sin(uStarPhase * 2.2 + seed * 120.0);
              float star = smoothstep(0.32, 0.04, distStar) * twinkle * smoothstep(0.02, 0.25, ray.y);
              sky += clearNight * star * mix(vec3(0.82, 0.9, 1.0), vec3(1.0, 0.94, 0.84), fract(seed * 73.1)) * 1.35;
            }
          }
        }
        if (uStorm > 0.02) {
          vec3 stormClouds = mix(vec3(0.045, 0.078, 0.135), vec3(0.018, 0.032, 0.062), pow(h, 0.65));
          sky = mix(sky, stormClouds, 0.72 * uStorm);
        }
        gl_FragColor = vec4(min(sky, vec3(24.0)), 1.0);
      }
    `,
  });

  const mesh = new T.Mesh(new T.SphereGeometry(1, 36, 20), skyMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return mesh;
}

export function buildExterior(tex: ClassroomTextures): ExteriorBuild {
  const g = new T.Group();
  g.name = 'exterior';
  const rng = seededRandom(201508);

  const { group: site, nightLights } = campus(tex);
  g.add(teachingBlock(tex));
  skywalk(site, tex);
  const trunkMat = new T.MeshStandardMaterial({ map: tex.soil, color: 0x72685c, roughness: 0.91 });

  // Leaf cluster material with gentle wind sway (amplified during storm!) & alpha cutout
  const foliageUniforms = { time: { value: 0 }, wind: { value: 1 } };
  tex.leafCluster.anisotropy = 1;
  const leafMat = new T.MeshStandardMaterial({
    map: tex.leafCluster,
    alphaTest: 0.46,
    roughness: 0.74,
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
  const dummyObj = new T.Object3D();

  const addTree = (tx: number, tz: number, heightScale: number, castShadow = true) => {
    addObstacle(tx, tz, 0.28 * heightScale, 0.28 * heightScale, 'tree');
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
      const light = T.MathUtils.clamp(0.48 + (m.elements[13] - 1.9) * 0.21 + rng() * 0.46, 0.26, 1.39);
      inst.setColorAt(idx, new T.Color(light, light, 0.88 * light));
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = true;
    inst.renderOrder = 2;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    (castShadow ? g : site).add(inst);
  };
  buildFoliageInstanced(shadowMatrices, true);
  // Spatial batches keep unseen crowns out of both the view and shadow pass.
  const cells = new Map<string, T.Matrix4[]>();
  for (const m of fillMatrices) {
    const k = Math.floor(m.elements[12] / 29) + '/' + Math.floor(m.elements[14] / 29);
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k)!.push(m);
  }
  for (const group of cells.values()) buildFoliageInstanced(group, false);

  return { staticGroup: g, site, skyMesh: createSkyDome(tex), foliageUniforms, nightLights };
}
