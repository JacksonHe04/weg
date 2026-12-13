import * as T from 'three';
import { CEILING_FANS, DESK_LAYOUT, PROBE_GRID } from './constants';

export interface RadianceUniforms {
  uProbeField: { value: T.Data3DTexture };
  uGridMin: { value: T.Vector3 };
  uGridSize: { value: T.Vector3 };
  uGridSpacing: { value: T.Vector3 };
  uPatina: { value: T.Texture };
  uFanAngles: { value: T.Vector4 };
}

export async function loadOfflineProbes(): Promise<T.Data3DTexture> {
  const { cells } = PROBE_GRID;
  const expected = cells.x * cells.y * cells.z * 24;
  const url = `${import.meta.env.BASE_URL}classroom/daylight-probes.bin`;
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`Failed to load offline irradiance probes (${resp.status}): ${url}`);
  }
  const data = new Uint16Array(await resp.arrayBuffer());
  if (data.length !== expected) {
    throw new Error(`Probe buffer mismatch: got ${data.length}, expected ${expected}`);
  }
  const tex = new T.Data3DTexture(data, cells.x * 6, cells.y, cells.z);
  tex.format = T.RGBAFormat;
  tex.type = T.HalfFloatType;
  tex.minFilter = T.LinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

const PROBE_FIELD_GLSL = /* glsl */ `
  varying vec3 vWorldPos;
  uniform highp sampler3D uProbeField;
  uniform vec3 uGridMin;
  uniform vec3 uGridSize;
  uniform vec3 uGridSpacing;
  uniform sampler2D uPatina;
  uniform vec4 uFanAngles;

  vec3 sampleProbeLobe(vec3 uv, float face) {
    uv.x = (face + uv.x) / 6.0;
    return texture(uProbeField, uv).rgb;
  }

  vec3 sampleIrradiance(vec3 pos, vec3 n) {
    vec3 q = (pos + 0.14 * n - uGridMin) / uGridSpacing;
    vec3 uv = (clamp(q, vec3(0.0), uGridSize - 1.0) + 0.5) / uGridSize;
    vec3 lx = sampleProbeLobe(uv, n.x >= 0.0 ? 0.0 : 1.0);
    vec3 ly = sampleProbeLobe(uv, n.y >= 0.0 ? 2.0 : 3.0);
    vec3 lz = sampleProbeLobe(uv, n.z >= 0.0 ? 4.0 : 5.0);
    return lx * n.x * n.x + ly * n.y * n.y + lz * n.z * n.z;
  }

  float fanCeilingMod(vec3 p, vec2 fanXZ, float angle) {
    vec2 d = p.xz - fanXZ;
    float r = length(d);
    if (r > 1.15 || r < 0.08) return 1.0;
    float theta = atan(d.y, d.x) + angle;
    float blades = pow(max(0.0, cos(theta * 3.0)), 6.0);
    float radial = smoothstep(0.08, 0.22, r) * (1.0 - smoothstep(0.62, 1.12, r));
    return 1.0 - 0.14 * blades * radial;
  }

  vec3 classroomIndirectLight(vec3 p, vec3 n) {
    vec3 gridMax = uGridMin + (uGridSize - 1.0) * uGridSpacing;
    float outX = max(smoothstep(0.0, 0.75, uGridMin.x - p.x), smoothstep(0.0, 0.85, p.x - gridMax.x));
    float outY = max(smoothstep(0.0, 0.55, uGridMin.y - p.y), smoothstep(0.0, 0.65, p.y - gridMax.y));
    float outZ = max(smoothstep(0.0, 0.85, uGridMin.z - p.z), smoothstep(0.0, 0.85, p.z - gridMax.z));
    float outdoors = clamp(outX + outY + outZ, 0.0, 1.0);

    vec3 indoor = sampleIrradiance(p, n);
    // Nearest fluorescent bank lights the upper plaster and the desks below.
    vec2 d = p.xz - clamp(round((p.xz-vec2(0.0,.1))/vec2(2.46,2.95)), -1.0,1.0)
      * vec2(2.46,2.95) - vec2(0.0,.1);
    d.y = max(0.0, abs(d.y)-0.49);
    float falloff = dot(d,d) + pow(abs(3.41-p.y), 2.0);
    indoor += vec3(.26,.26,.27) * (.52+.48*n.y) / (.52+falloff);
    indoor += vec3(.115,.11,.105) * smoothstep(2.9,3.58,p.y) / (.37+dot(d,d));

    // Subtle upward-bounce shadow modulation on the white ceiling above the 4 spinning fans
    if (n.y < -0.5 && p.y > 3.1 && outdoors < 0.5) {
      float fm = 1.0;
      fm *= fanCeilingMod(p, vec2(${CEILING_FANS[0].x.toFixed(2)}, ${CEILING_FANS[0].z.toFixed(2)}), uFanAngles.x);
      fm *= fanCeilingMod(p, vec2(${CEILING_FANS[1].x.toFixed(2)}, ${CEILING_FANS[1].z.toFixed(2)}), uFanAngles.y);
      fm *= fanCeilingMod(p, vec2(${CEILING_FANS[2].x.toFixed(2)}, ${CEILING_FANS[2].z.toFixed(2)}), uFanAngles.z);
      fm *= fanCeilingMod(p, vec2(${CEILING_FANS[3].x.toFixed(2)}, ${CEILING_FANS[3].z.toFixed(2)}), uFanAngles.w);
      indoor *= fm;
    }

    // Physical outdoor hemisphere fallback beyond probe bounds (trees, opposite teaching building)
    vec3 exterior = mix(vec3(0.42, 0.44, 0.38), vec3(0.78, 0.94, 1.18), n.y * 0.5 + 0.5);
    return 3.14159265 * mix(indoor, exterior, outdoors);
  }
`;

const FLOOR_PATINA_GLSL = /* glsl */ `
  vec2 fst = vWorldPos.xz;
  // Soft contact from the rows, including chair shadows hidden from screen AO.
  vec2 pitch = vec2(${DESK_LAYOUT.pairCentersX[1]-DESK_LAYOUT.pairCentersX[0]},
                    ${DESK_LAYOUT.rowCentersZ[1]-DESK_LAYOUT.rowCentersZ[0]});
  vec2 offset = fst - vec2(${DESK_LAYOUT.pairCentersX[0]},${DESK_LAYOUT.rowCentersZ[0]}+.18);
  vec2 row = clamp(round(offset/pitch),vec2(0.),vec2(3.,6.));
  vec2 delta = abs(offset-row*pitch);
  vec2 under = max(delta-vec2(.24,.17),vec2(0.));
  float seatAO = exp(-dot(under,under)*8.);
  diffuseColor.rgb *= 1.0-.66*seatAO;
  vec2 foot = vec2(abs(abs(delta.x-.29)-.17),abs(delta.y-.21));
  diffuseColor.rgb *= 1.0-.53*exp(-dot(foot,foot)*104.);
  diffuseColor.rgb *= .93;
  // Classic Chinese terrazzo brass divider grid (1.20m squares)
  vec2 grid = fst / 1.20;
  vec2 gdist = 0.5 - abs(fract(grid) - 0.5);
  vec2 gw = min(fwidth(grid), vec2(0.18));
  vec2 strip = 1.0 - smoothstep(vec2(0.002) - gw * 0.5, vec2(0.005) + gw * 0.5, gdist);
  float brass = max(strip.x, strip.y);
  float wear = texture2D(uPatina, fst * 0.24).r;
  float fine = texture2D(uPatina, fst * 1.15).g;
  // Subtle wear path down the main aisles & slight dust near room walls
  float edgeDust = smoothstep(2.9, 3.6, abs(fst.x)) + smoothstep(3.9, 4.6, abs(fst.y));
  diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(.30,.57,.13))),diffuseColor.rgb,.17) * 1.85;
  diffuseColor.rgb *= (0.91 + 0.14 * wear + 0.04 * (fine - 0.5));
  diffuseColor.rgb *= 1.0 - clamp(edgeDust, 0.0, 1.0) * 0.12;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.54, 0.45, 0.26), brass * 0.26);
  roughnessFactor = clamp(roughnessFactor + (0.5 - wear) * 0.18 - brass * 0.26, 0.24, 0.92);
  metalnessFactor = mix(metalnessFactor, 0.65, brass);
`;

const POLYMER_PATINA_GLSL = /* glsl */ `
  vec2 wst = vWorldPos.xz;
  float wPatina = texture2D(uPatina, wst * 1.45).r;
  float wFine = texture2D(uPatina, wst * 4.6).g;
  // Slight edge darkening & glossy elbow-rubbed sheen variation along desktops
  float edgeWear = smoothstep(0.68, 0.76, vWorldPos.y);
  diffuseColor.rgb *= (0.92 + 0.13 * wPatina + 0.04 * (wFine - 0.5));
  float scuff = smoothstep(.56,.88,wFine);
  diffuseColor.rgb += scuff * .029;
  if (vWorldPos.y < .56) diffuseColor.rgb *= .63;
  roughnessFactor = clamp(roughnessFactor - 0.11 * wPatina * edgeWear + 0.08 * (1.0 - wPatina), 0.22, 0.82);
`;

const PLASTER_PATINA_GLSL = /* glsl */ `
  vec3 absNW = abs(transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix));
  vec2 pst = absNW.y > 0.65 ? vWorldPos.xz : vec2(absNW.x > 0.65 ? vWorldPos.z : vWorldPos.x, vWorldPos.y);
  float pMacro = texture2D(uPatina, pst * 0.22).r;
  float pMicro = texture2D(uPatina, pst * 1.35).g;
  float cornerShadow = smoothstep(3.15, 3.6, vWorldPos.y) * 0.06;
  diffuseColor.rgb = min(vec3(0.95), mix(diffuseColor.rgb,vec3(.69),.62) * 1.06 * (0.94 + 0.11 * pMacro + 0.03 * (pMicro - 0.5)) * (1.0 - cornerShadow));
  roughnessFactor = clamp(roughnessFactor + 0.05 * (0.5 - pMacro), 0.74, 0.98);
`;

const TILE_PATINA_GLSL = /* glsl */ `
  vec3 absNT = abs(transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix));
  vec2 tst = vec2(absNT.x > 0.65 ? vWorldPos.z : vWorldPos.x, vWorldPos.y);
  float tWear = texture2D(uPatina, tst * 0.65).r;
  // Subtle lower baseboard scuffing near floor
  float kickScuff = 1.0 - smoothstep(0.08, 0.36, vWorldPos.y);
  diffuseColor.rgb *= (0.97 + 0.05 * tWear) * (1.0 - kickScuff * 0.08);
  roughnessFactor = clamp(roughnessFactor + kickScuff * 0.12, 0.12, 0.94);
`;

export function injectClassroomRadiance(
  root: T.Object3D,
  probeField: T.Data3DTexture,
  patinaNoise: T.Texture,
): RadianceUniforms {
  const uniforms: RadianceUniforms = {
    uProbeField: { value: probeField },
    uGridMin: { value: PROBE_GRID.origin.clone() },
    uGridSize: { value: PROBE_GRID.cells.clone() },
    uGridSpacing: { value: PROBE_GRID.spacing.clone() },
    uPatina: { value: patinaNoise },
    uFanAngles: { value: new T.Vector4(0, 0, 0, 0) },
  };

  const seen = new Set<T.Material>();

  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof T.MeshStandardMaterial) || seen.has(mat)) continue;
      seen.add(mat);

      const finish = (mat.userData.finish as string | undefined) ?? '';
      const prevCompile = mat.onBeforeCompile;
      const cacheTag = `classroom-gi-${finish}-${mat.transparent ? 1 : 0}-${mat.userData.organic ? 1 : 0}`;
      mat.customProgramCacheKey = () => cacheTag;

      mat.onBeforeCompile = (shader, renderer) => {
        if (prevCompile) prevCompile(shader, renderer);
        Object.assign(shader.uniforms, uniforms);

        // Pass world position to fragment shader
        shader.vertexShader =
          `varying vec3 vWorldPos;\n` +
          shader.vertexShader.replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
             vec4 surface = vec4(transformed, 1.0);
             #ifdef USE_INSTANCING
               surface = instanceMatrix * surface;
             #endif
             vWorldPos = (modelMatrix * surface).xyz;`,
          );

        // Batched untextured paint carries per-vertex roughness/metalness in UV
        if (finish === 'paint') {
          shader.vertexShader =
            `varying vec2 vPaintBRDF;\n` +
            shader.vertexShader.replace(
              '#include <uv_vertex>',
              `#include <uv_vertex>
               vPaintBRDF = uv;`,
            );
          shader.fragmentShader =
            `varying vec2 vPaintBRDF;\n` +
            shader.fragmentShader
              .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vPaintBRDF.x, 0.08, 0.98);')
              .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = clamp(vPaintBRDF.y, 0.0, 0.95);');
        }

        let patinaCode = '';
        if (finish === 'floor') patinaCode = FLOOR_PATINA_GLSL;
        else if (finish === 'polymer') patinaCode = POLYMER_PATINA_GLSL;
        else if (finish === 'plaster' || finish === 'ceiling') patinaCode = PLASTER_PATINA_GLSL;
        else if (finish === 'tile') patinaCode = TILE_PATINA_GLSL;

        if (finish === 'facade') patinaCode = `
          float y = mod(vWorldPos.y+.78,3.85);
          float recess = smoothstep(19.48,20.84,vWorldPos.x);
          float shade = smoothstep(.22,3.78,y);
          diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.74),.56)
            * (1.0-recess*(.51+shade*.35)) * (.91+.1*texture2D(uPatina,vWorldPos.zy*.4).r);`;
        if (finish === 'canopy') patinaCode = `
          float crown = smoothstep(.36,4.1,vWorldPos.y);
          diffuseColor.rgb *= mix(vec3(.43,.48,.51),vec3(1.04,1.04,.85),crown);
          roughnessFactor = .92;`;
        if (finish === 'ground') patinaCode = `
          float shade = smoothstep(4.2,10.6,vWorldPos.x)*(1.-smoothstep(15.,20.,vWorldPos.x));
          float mottling = texture2D(uPatina,vWorldPos.xz*.18).r;
          diffuseColor.rgb *= mix(.51, .64+.53*mottling,shade);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb,vec3(.29,.61,.1))),.33);`;
        shader.fragmentShader =
          PROBE_FIELD_GLSL +
          '\n' +
          shader.fragmentShader
            .replace(
              '#include <normal_fragment_maps>',
              `#include <normal_fragment_maps>
               ${patinaCode}`,
            )
            .replace(
              '#include <lights_fragment_maps>',
              `#include <lights_fragment_maps>
               vec3 giWorldN = normalize(transformNormalByInverseViewMatrix(geometryNormal, viewMatrix));
               iblIrradiance = classroomIndirectLight(vWorldPos, giWorldN);`,
            );
      };
      mat.needsUpdate = true;
    }
  });

  return uniforms;
}
