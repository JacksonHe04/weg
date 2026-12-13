import * as T from 'three';
import { DAYTIME_PRESET, ROOM } from './constants';
import { addBox, addCylinder, addRod, makePaint, seededRandom } from './parts';
import type { ClassroomTextures } from './textures';

export interface ExteriorBuild {
  staticGroup: T.Group;
  skyMesh: T.Mesh;
  foliageUniforms: { time: { value: number } };
}

/**
 * Physical daytime sky dome shader (warm afternoon Qingyang sky with subtle clouds and solar glow).
 */
function createSkyDome(): T.Mesh {
  const skyMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: DAYTIME_PRESET.sunDir.clone() },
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

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float vnoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }
      float fbm(vec2 p) {
        float s = 0.0;
        float a = 0.5;
        for (int i = 0; i < 4; i++) {
          s += a * vnoise(p);
          p = p * 2.03 + vec2(11.3, 7.1);
          a *= 0.5;
        }
        return s;
      }

      void main() {
        vec3 ray = normalize(vDir);
        float h = clamp(ray.y, 0.0, 1.0);
        vec3 sky = mix(uSkyHorizon, uSkyTop, pow(h, 0.55));
        // Below horizon ground bounce haze
        sky = mix(vec3(0.46, 0.51, 0.48), sky, smoothstep(-0.08, 0.03, ray.y));

        // Soft afternoon clouds
        if (ray.y > 0.02) {
          vec2 cloudUV = ray.xz / (ray.y + 0.16) * 0.72 + vec2(1.8, -0.9);
          float c = smoothstep(0.47, 0.80, fbm(cloudUV));
          float horizonFade = smoothstep(0.02, 0.22, ray.y);
          vec3 cloudCol = mix(vec3(0.95, 0.96, 0.98), vec3(1.18, 1.12, 1.02), max(0.0, dot(ray, uSunDir)));
          sky = mix(sky, cloudCol, c * horizonFade * 0.55);
        }

        // Warm afternoon sun halo & bright solar disk (HDR > 1 for natural bloom)
        float mu = max(0.0, dot(ray, uSunDir));
        float dist = distance(ray, uSunDir);
        sky += vec3(1.0, 0.86, 0.62) * (0.045 / (0.028 + dist * dist) * 0.35 + pow(mu, 18.0) * 0.45);
        sky += vec3(1.0, 0.95, 0.84) * 18.0 * (1.0 - smoothstep(0.014, 0.024, dist));

        gl_FragColor = vec4(min(sky, vec3(24.0)), 1.0);
      }
    `,
  });

  const mesh = new T.Mesh(new T.SphereGeometry(1, 36, 20), skyMat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1000;
  return mesh;
}

/**
 * Builds the Qingyang High School exterior campus visible through both the south classroom windows
 * and the north exterior corridor:
 * - Parallel 4-story cream-white teaching building with dark grey 1F plinth & open corridors
 * - Elevated covered connecting corridor (连廊) bridging across the courtyard
 * - Lush sunlit courtyard camphor/osmanthus trees with layered leaf clusters and wind sway
 * - Courtyard lawn, paved walkways, hedges, and distant south mountain ridge (笔架山)
 */
export function buildExterior(tex: ClassroomTextures): ExteriorBuild {
  const g = new T.Group();
  g.name = 'exterior';
  const rng = seededRandom(201508);

  const facadeMat = new T.MeshStandardMaterial({
    color: 0xf0eadf,
    map: tex.exteriorPlaster.map,
    normalMap: tex.exteriorPlaster.normalMap,
    normalScale: new T.Vector2(0.35, 0.35),
    roughness: 0.85,
    metalness: 0.0,
  });
  facadeMat.userData.finish = 'facade';
  const plinthMat = makePaint(0x4f555d, 0.86, 0.04);
  const roofMat = makePaint(0x465260, 0.72, 0.12);
  const winRecessMat = makePaint(0x293440, 0.44, 0.12);
  const winLitCurtainMat = makePaint(0xb6c2c7, 0.72, 0.04);
  const mullionMat = makePaint(0xc4cbd2, 0.32, 0.68);
  const lawnMat = new T.MeshStandardMaterial({
    color: 0xffffff,
    map: tex.lawnTex,
    roughness: 0.94,
    metalness: 0.0,
  });
  const walkwayMat = new T.MeshStandardMaterial({
    color: 0xe6e1d6,
    map: tex.pavingTex,
    roughness: 0.84,
    metalness: 0.02,
  });
  const curbMat = makePaint(0xaea99d, 0.82, 0.02);
  const hedgeMat = makePaint(0x304321, 0.92, 0.0);
  const trunkMat = makePaint(0x5a4a3a, 0.92, 0.0);

  // Leaf cluster material with gentle wind sway & alpha cutout (instanced across all trees = 1 draw call!)
  const foliageUniforms = { time: { value: 0 } };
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
  lawnMat.userData.finish = walkwayMat.userData.finish = 'ground';
  leafMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = foliageUniforms.time;
    shader.vertexShader =
      `uniform float uTime;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 instOrigin = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           instOrigin = instanceMatrix * instOrigin;
         #endif
         vec4 wp = modelMatrix * instOrigin;
         float sway = sin(uTime * 1.5 + wp.x * 0.7 + wp.z * 0.9) * 0.05;
         float flutter = cos(uTime * 3.1 + wp.y * 2.2 + wp.z * 1.6) * 0.022;
         transformed.x += sway;
         transformed.z += flutter;`,
      );
  };

  // --- 1. Campus Ground, Lawns & Walkways ---
  const groundY = -0.78;
  // Base lawn across campus
  const ground = addBox(g, lawnMat, 6, groundY - 0.1, 0, 140, 0.2, 140);
  ground.castShadow = false;

  // Paved walkways along south facade & north courtyard
  const southWalk = addBox(g, walkwayMat, -7.2, groundY + 0.02, 0, 4.2, 0.04, 48);
  southWalk.castShadow = false;
  const northWalk = addBox(g, walkwayMat, 12.6, groundY + 0.02, 0, 3.2, 0.04, 46);
  northWalk.castShadow = false;
  // Cross path connecting to covered bridge
  const crossWalk = addBox(g, walkwayMat, 12.5, groundY + 0.025, -4.0, 14.0, 0.04, 2.4);
  crossWalk.castShadow = false;

  // Low manicured hedges bordering courtyard lawns
  addBox(g, hedgeMat, -9.5, groundY + 0.42, 0, 0.75, 0.84, 34);
  addBox(g, hedgeMat, 9.2, groundY + 0.36, 4.2, 0.7, 0.72, 11.5);
  addBox(g, curbMat, 9.6, groundY + 0.08, 4.2, 0.14, 0.16, 12.0);
  addBox(g, hedgeMat, 15.8, groundY + 0.36, 4.2, 0.7, 0.72, 11.5);

  // --- 2. Helper: Lush Multi-Layered Sunlit Courtyard Trees (Instanced Foliage = 2 draw calls!) ---
  const cardGeo = new T.PlaneGeometry(1.54, 1.42);
  const shadowMatrices: T.Matrix4[] = [];
  const fillMatrices: T.Matrix4[] = [];
  const dummyObj = new T.Object3D();

  const addTree = (tx: number, tz: number, heightScale: number, castShadow = true) => {
    const tGroup = new T.Group();
    tGroup.position.set(tx, groundY, tz);

    const trunkH = 2.35 * heightScale;
    const trunk = addCylinder(tGroup, trunkMat, 0, trunkH * 0.5, 0, 0.08 * heightScale, 0.17 * heightScale, trunkH, 9);
    trunk.castShadow = castShadow;

    for (let b=0; b<7; b++) {
      const a = b*2.4 + rng()*.4;
      const y = trunkH*(.65+.34*rng());
      const x = Math.cos(a)*heightScale*.61;
      const z = Math.sin(a)*heightScale*.61;
      const top = y + (.43+rng()*.81)*heightScale;
      addRod(tGroup,trunkMat,0,y,0,x,top,z,.046*heightScale,7).castShadow = castShadow;
      for(const side of [-1,1]) {
        addRod(tGroup,trunkMat,x,top,z,x*1.64+side*z*.53,top+.36+rng()*.53,
          z*1.64-side*x*.53,.019,6).castShadow = castShadow;
      }
    }
    const crownBaseY = groundY + trunkH + .87 * heightScale;
    // Break up each silhouette by varying the centre of the leaf sprays.
    const lobe = tz*2.2;
    const bucket = castShadow ? shadowMatrices : fillMatrices;
    for (let i = 0; i < 48; i++) {
      const golden = i * 2.39996323;
      const u = (i + 0.5) / 48;
      const elev = (u - 0.45) * 1.9;
      const rad = (.15 + .32*Math.sin(golden*3.+lobe) + Math.sqrt(Math.max(0.08, 1 - elev * elev * 0.5)) * (0.85 + rng() * 0.52)) * heightScale;
      const s = (0.57 + rng() * 0.56) * heightScale;
      dummyObj.position.set(tx + Math.cos(golden) * rad, crownBaseY + elev * 1.48 * heightScale, tz + Math.sin(golden) * rad);
      dummyObj.rotation.set((rng() - 0.5) * 1.48, rng() * Math.PI, rng() * Math.PI*2);
      dummyObj.scale.set(s, s, s);
      dummyObj.updateMatrix();
      bucket.push(dummyObj.matrix.clone());
    }

    g.add(tGroup);
  };

  // South courtyard trees directly framing all 3 classroom windows (casting organic dappled shadows & filling the window view!)
  addTree(-7.4, -10.4, 1.2, false);
  addTree(-6.6, -7.5, .94, true);
  addTree(-6.2, -4.6, 1.08, true);
  addTree(-6.6, -1.5, 1.12, true);
  addTree(-6.9, 1.8, 1.08, true);
  addTree(-6.4, 5.1, 1.05, true);
  addTree(-8.4, 8.7, 1.24, false);
  addTree(-11.7, -8.3, 1.06, false);
  addTree(-11.2, -3.2, 1.25, false);
  addTree(-11.6, 0.4, 1.28, false);
  addTree(-11.4, 4.2, 1.2, false);

  // North courtyard trees outside the corridor (seen through open doorway & corridor railing!)
  addTree(10.8, -1.8, 1.05, false);
  addTree(11.6, 3.8, 1.18, false);
  addTree(14.8, 0.9, 1.14, false);
  addTree(10.5, 8.6, 1.1, false);
  addTree(14.6, -6.8, 1.12, false);

  // Build 2 instanced meshes for all leaf sprays (shadow-casting south trees + non-shadow courtyard trees)
  const buildFoliageInstanced = (mats: T.Matrix4[], castShadow: boolean) => {
    const inst = new T.InstancedMesh(cardGeo, leafMat, mats.length);
    mats.forEach((m, idx) => inst.setMatrixAt(idx, m));
    mats.forEach((m,idx) => {
      const light = T.MathUtils.clamp(.48 + (m.elements[13]-1.9)*.21 + rng()*.46,.26,1.39);
      inst.setColorAt(idx,new T.Color(light,light,.88*light));
    });
    inst.instanceMatrix.needsUpdate = true;
    inst.castShadow = castShadow;
    inst.renderOrder = 2;
    inst.receiveShadow = true;
    inst.computeBoundingSphere();
    g.add(inst);
  };
  buildFoliageInstanced(shadowMatrices, true);
  buildFoliageInstanced(fillMatrices, false);

  // --- 3. Parallel 4-Story Qingyang White Teaching Building (North across courtyard, x = +20.2) ---
  const oppX = 20.8;
  const oppW = 8.4;
  const oppL = 34.0;
  const oppFloors = 4;
  const floorH = 3.85;
  const oppH = oppFloors * floorH;

  // Main teaching block massing
  addBox(g, facadeMat, oppX + oppW * 0.5, groundY + oppH * 0.5, 0, oppW, oppH, oppL);
  // Dark grey brick/stone plinth on 1F (matching 05-bingyi-building-corridors-courtyard.jpg)
  addBox(g, plinthMat, oppX - 0.04, groundY + 0.68, 0, 0.14, 1.36, oppL + 0.1);
  // Roof parapet & dark blue-grey roof coping (matching 07 aerial!)
  addBox(g, roofMat, oppX + oppW * 0.5, groundY + oppH + 0.35, 0, oppW + 0.4, 0.7, oppL + 0.4);

  // South-facing facade rhythm: 4 tiers of open corridors, white columns, railings, and multi-pane classroom windows
  for (let f = 0; f < oppFloors; f++) {
    const fy = groundY + f * floorH;
    // Corridor slab lip
    addBox(g, facadeMat, oppX - 0.75, fy + 0.12, 0, 1.6, 0.24, oppL);
    // Corridor solid parapet strip + top/mid rail bars
    addBox(g, facadeMat, oppX - 1.48, fy + 0.48, 0, 0.16, 0.58, oppL);
    addBox(g, mullionMat, oppX - 1.48, fy + 1.1, 0, 0.05, 0.05, oppL);
    addBox(g, mullionMat, oppX - 1.48, fy + 0.88, 0, 0.03, 0.03, oppL);

    for(let k=-16;k<=16;k+=2) {
      addBox(g,mullionMat,oppX-1.48,fy+.935,k,.048,.39,.048);
    }
    addBox(g,plinthMat,oppX-1.54,fy+.125,0,.055,.075,oppL);
    for(let k=-14;k<=14;k+=4) {
      addBox(g,winRecessMat,oppX-.035,fy+1.19,k,.08,2.18,.82);
      addBox(g,roofMat,oppX-.094,fy+1.02,k,.053,1.93,.77);
      addBox(g,winLitCurtainMat,oppX-.127,fy+1.66,k,.014,.45,.54);
    }
    // Recessed classroom windows with multi-pane aluminum grid & subtle curtain accents
    for (let wz = -12; wz <= 12; wz += 4) {
      addBox(g, winRecessMat, oppX - 0.02, fy + 2.05, wz, 0.08, 1.85, 3.1);
      // Subtle pulled-back pale curtain strip inside opposite classroom window
      if ((f + Math.abs(wz)) % 3 !== 0) {
        addBox(g, winLitCurtainMat, oppX - 0.068, fy + 2.0, wz - 1.28, 0.04, 1.72, 0.38);
      }
      addBox(g, mullionMat, oppX - 0.06, fy + 2.05, wz - 0.75, 0.04, 1.85, 0.045);
      addBox(g, mullionMat, oppX - 0.06, fy + 2.05, wz + 0.75, 0.04, 1.85, 0.045);
      addBox(g, mullionMat, oppX - 0.06, fy + 2.05, wz, 0.04, 1.85, 0.045);
      addBox(g, mullionMat, oppX - 0.06, fy + 2.42, wz, 0.04, 0.045, 3.1);
    }
  }
  // Vertical exterior columns along opposite building corridor
  for (let cz = -16; cz <= 16; cz += 4) {
    addBox(g, facadeMat, oppX - 1.44, groundY + oppH * 0.5, cz, 0.34, oppH, 0.34);
  }
  // Soffit shadow lines, downpipes and downstand beams between bays.
  for(let z=-14; z<=14; z+=8) {
    addRod(g,mullionMat,oppX-.24,groundY,z+.62,oppX-.24,groundY+oppH,z+.62,.062);
    for(let i=1; i<=oppFloors; i++) {
      const y = groundY+i*floorH;
      addBox(g,facadeMat,oppX-.77,y-.12,z,1.6,.32,.22);
      addBox(g,plinthMat,oppX-.23,y-.29,z+.62,.16,.055,.16);
    }
  }
  addBox(g,facadeMat,oppX-.83,groundY+oppH,0,1.91,.32,oppL+.42);
  addBox(g,roofMat,oppX-1.81,groundY+oppH+.17,0,.12,.12,oppL+.5);
  // End stairwell tower accent (classic Qingyang architectural silhouette from 03 & 05!)
  addBox(g, facadeMat, oppX - 0.6, groundY + (oppH + 1.8) * 0.5, -16.8, 3.6, oppH + 1.8, 4.2);
  addBox(g, plinthMat, oppX - 0.6, groundY + 0.68, -16.8, 3.7, 1.36, 4.3);
  for (let f = 0; f < oppFloors; f++) {
    addBox(g, winRecessMat, oppX - 2.42, groundY + f * floorH + 2.1, -16.8, 0.08, 1.6, 1.3);
  }

  // --- 4. Elevated Covered Connecting Corridor (连廊) Bridging Across Courtyard at z = -10.8 ---
  const bridgeZ = -10.8;
  const bridgeX0 = ROOM.halfW + ROOM.wallThick + ROOM.corridorWidth; // 6.29
  const bridgeX1 = oppX - 1.45; // 19.35
  const bridgeLen = bridgeX1 - bridgeX0;
  const bridgeMidX = (bridgeX0 + bridgeX1) * 0.5;
  const bridgeW = 2.6;

  // Ground-level open arcade columns supporting the 2F & 3F covered connecting walkways!
  for (const bx of [bridgeX0 + 3.2, bridgeMidX, bridgeX1 - 3.2]) {
    addBox(g, facadeMat, bx, groundY + 5.6, bridgeZ - bridgeW * 0.5 + 0.16, 0.36, 11.2, 0.36);
    addBox(g, facadeMat, bx, groundY + 5.6, bridgeZ + bridgeW * 0.5 - 0.16, 0.36, 11.2, 0.36);
  }
  // 2F & 3F elevated walkway slabs, railings & canopy roof
  for (let bf = 1; bf <= 2; bf++) {
    const bfy = groundY + bf * floorH;
    addBox(g, facadeMat, bridgeMidX, bfy + 0.12, bridgeZ, bridgeLen, 0.24, bridgeW);
    addBox(g, facadeMat, bridgeMidX, bfy + 0.68, bridgeZ + bridgeW * 0.5 - 0.08, bridgeLen, 0.9, 0.14);
    addBox(g, facadeMat, bridgeMidX, bfy + 0.68, bridgeZ - bridgeW * 0.5 + 0.08, bridgeLen, 0.9, 0.14);
  }
  // Top roof over connecting corridor
  addBox(g, facadeMat, bridgeMidX, groundY + 3 * floorH + 0.18, bridgeZ, bridgeLen + 0.4, 0.32, bridgeW + 0.5);
  addBox(g, roofMat, bridgeMidX, groundY + 3 * floorH + 0.42, bridgeZ, bridgeLen + 0.5, 0.2, bridgeW + 0.6);

  // --- 5. Distant South Campus White Curved Pavilion & Soft Green Mountain Silhouette ---
  // Seen softly through the south windows beyond the trees (recalls Qingyang 03/04/07!)
  const southBldgX = -26.5;
  addBox(g, facadeMat, southBldgX, groundY + 4.8, -5.5, 6.5, 9.6, 18.0);
  addBox(g, roofMat, southBldgX, groundY + 9.8, -5.5, 6.8, 0.45, 18.3);
  for (let f = 0; f < 3; f++) {
    for (let wz = -11; wz <= 1; wz += 3.2) {
      addBox(g, winRecessMat, southBldgX + 3.28, groundY + 1.8 + f * 3.1, wz, 0.08, 1.45, 2.2);
    }
  }

  // Soft distant hill silhouette (笔架山 direction) far to the south
  const hillMat = makePaint(0x6d8491, 0.98, 0.0);
  const hill = new T.Mesh(new T.SphereGeometry(1,32,14), hillMat);
  hill.position.set(-68, groundY + 6.5, 16);
  hill.scale.set(21, 7.5, 53);
  hill.castShadow = false;
  hill.receiveShadow = false;
  g.add(hill);

  return {
    staticGroup: g,
    skyMesh: createSkyDome(),
    foliageUniforms,
  };
}
