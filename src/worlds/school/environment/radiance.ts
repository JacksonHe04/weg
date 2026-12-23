import * as T from 'three';
import { bay, flightRun, grade, landingX, links, northern, parapet, stairCentre, stairFront, stairWidth, wall, wingEast, wingWest } from '../campus/site';
import { CEILING_FANS, DAYTIME_PRESET, DESK_LAYOUT, PROBE_GRID } from '../campus/constants';
import { SHARED_ATMOS_GLSL, type SkyAtmosphereUniforms } from './sky';

export interface RadianceUniforms {
  uProbeField: { value: T.Data3DTexture };
  uGridMin: { value: T.Vector3 };
  uGridSize: { value: T.Vector3 };
  uGridSpacing: { value: T.Vector3 };
  uPatina: { value: T.Texture };
  uFanAngles: { value: T.Vector4 };
  uDusk: { value: number };
  uNight: { value: number };
  uIndoorLight: { value: number };
  uWetness: { value: number };
  uRain: { value: number };
  uTime: { value: number };
  uLampStrength: { value: number };
  uLampPos: { value: [T.Vector3, T.Vector3, T.Vector3, T.Vector3] };
  uSky: { value: T.Texture };
  uWear: { value: T.Texture };
  uSunDir: { value: T.Vector3 };
  uSunColor: { value: T.Color };
  uSkyTop: { value: T.Color };
  uSkyHorizon: { value: T.Color };
  uSkyGround: { value: T.Color };
  uOvercast: { value: number };
  uStorm: { value: number };
  uSnow: { value: number };
  uSunVisible: { value: number };
  uLightning: { value: number };
  uRareSunset: { value: number };
}

function buildProceduralProbeFallback(moment: string, cells: { x: number; y: number; z: number }): T.Data3DTexture {
  const bytes = cells.x * cells.y * cells.z * 24;
  const rgb = (moment === 'night' ? [0.004, 0.012, 0.038] : [0.27, 0.26, 0.25]).map((n) =>
    T.DataUtils.toHalfFloat(n),
  );
  const data = Uint16Array.from({ length: bytes }, (_, i) => rgb[i % 4] ?? 0);
  const tex = new T.Data3DTexture(data, cells.x * 6, cells.y, cells.z);
  tex.format = T.RGBAFormat;
  tex.type = T.HalfFloatType;
  tex.minFilter = T.LinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

export async function loadOfflineProbes(moment = 'daylight'): Promise<T.Data3DTexture> {
  const { cells } = PROBE_GRID;
  const expected = cells.x * cells.y * cells.z * 24;
  const envBase = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ASSET_BASE_URL?.trim().replace(/\/+$/, '');
  const localUrl = `${import.meta.env.BASE_URL}classroom/${moment}-probes.bin`;
  const urls = envBase ? [`${envBase}/worlds/school/${moment}-probes.bin`, localUrl] : [localUrl];

  for (const url of urls) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const resp = await fetch(url, { signal: AbortSignal.timeout(8_000) });
        if (!resp.ok) continue;
        const data = new Uint16Array(await resp.arrayBuffer());
        if (data.length !== expected) continue;
        const tex = new T.Data3DTexture(data, cells.x * 6, cells.y, cells.z);
        tex.format = T.RGBAFormat;
        tex.type = T.HalfFloatType;
        tex.minFilter = T.LinearFilter;
        tex.magFilter = T.LinearFilter;
        tex.needsUpdate = true;
        return tex;
      } catch {
        if (attempt === 0) await new Promise((r) => setTimeout(r, 250));
      }
    }
  }
  return buildProceduralProbeFallback(moment, cells);
}

const PROBE_FIELD_GLSL = /* glsl */ `
  varying vec3 vWorldPos;
  uniform highp sampler3D uProbeField;
  uniform vec3 uGridMin;
  uniform vec3 uGridSize;
  uniform vec3 uGridSpacing;
  uniform sampler2D uPatina;
  uniform sampler2D uWear;
  uniform float uDusk;
  uniform float uNight;
  uniform float uIndoorLight;
  uniform float uWetness;
  uniform float uRain;
  uniform float uTime;
  uniform float uLampStrength;
  uniform vec3 uLampPos[4];
  uniform sampler2D uSky;
  uniform vec4 uFanAngles;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSkyTop;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyGround;
  uniform float uOvercast;
  uniform float uStorm;
  uniform float uSnow;
  uniform float uSunVisible;
  uniform float uLightning;
  uniform float uRareSunset;

  ${SHARED_ATMOS_GLSL}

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

    vec3 indoor = sampleIrradiance(p, n) * mix(vec3(.92,.95,.98),vec3(.78,.58,.44),uDusk) * (1.0 - 0.94 * uNight);
    // Nearest fluorescent bank lights the upper plaster and the desks below (modulated by power & time of day).
    vec2 d = p.xz - clamp(round((p.xz-vec2(0.0,.1))/vec2(2.46,2.95)), -1.0,1.0)
      * vec2(2.46,2.95) - vec2(0.0,.1);
    d.y = max(0.0, abs(d.y)-0.49);
    float falloff = dot(d,d) + pow(abs(3.41-p.y), 2.0);
    vec3 tubeTint = mix(vec3(.24,.245,.26), vec3(.22,.19,.15), uNight);
    indoor += uIndoorLight * tubeTint * (.52+.48*n.y) / (.52+falloff);
    indoor += uIndoorLight * vec3(.105,.10,.095) * smoothstep(2.9,3.58,p.y) / (.37+dot(d,d));
    // Cool storm skylight + faint warm distant streetlamp leak near north windows during night outage
    float winProximity = 1.0 - smoothstep(-3.6, 1.8, p.x);
    indoor += uNight * vec3(.011,.021,.045) * (0.3 + 0.7 * (n.y * 0.5 + 0.5)) * (0.35 + 0.95 * winProximity);
    indoor += uNight * uLampStrength * vec3(.038,.019,.006) * winProximity * (0.55 - 0.45 * n.x);

    // Subtle upward-bounce shadow modulation on the white ceiling above the 4 spinning fans
    if (n.y < -0.5 && p.y > 3.1 && outdoors < 0.5) {
      float fm = 1.0;
      fm *= fanCeilingMod(p, vec2(${CEILING_FANS[0].x.toFixed(2)}, ${CEILING_FANS[0].z.toFixed(2)}), uFanAngles.x);
      fm *= fanCeilingMod(p, vec2(${CEILING_FANS[1].x.toFixed(2)}, ${CEILING_FANS[1].z.toFixed(2)}), uFanAngles.y);
      fm *= fanCeilingMod(p, vec2(${CEILING_FANS[2].x.toFixed(2)}, ${CEILING_FANS[2].z.toFixed(2)}), uFanAngles.z);
      fm *= fanCeilingMod(p, vec2(${CEILING_FANS[3].x.toFixed(2)}, ${CEILING_FANS[3].z.toFixed(2)}), uFanAngles.w);
      indoor *= fm;
    }

    // Physical outdoor hemisphere synced live with sky scattering & decoupled weather
    float hemiUp = n.y * 0.5 + 0.5;
    vec3 liveSkyBounce = mix(uSkyHorizon, uSkyTop, 0.42) * mix(1.06, 0.90, uDusk);
    vec3 ovSkyBounce = mix(vec3(0.46, 0.50, 0.56), vec3(0.26, 0.29, 0.34), uDusk * 0.5);
    liveSkyBounce = mix(liveSkyBounce, ovSkyBounce, uOvercast * 0.72);
    vec3 snowSkyBounce = mix(vec3(0.70, 0.74, 0.80), vec3(0.06, 0.08, 0.12), uNight);
    liveSkyBounce = mix(liveSkyBounce, snowSkyBounce, uSnow * 0.75);
    vec3 liveGroundBounce = mix(uSkyGround * 0.72, vec3(0.015, 0.025, 0.048), uNight);
    liveGroundBounce = mix(liveGroundBounce, mix(vec3(0.68, 0.72, 0.78), vec3(0.04, 0.055, 0.085), uNight), uSnow * 0.85);
    vec3 dayExterior = mix(liveGroundBounce, liveSkyBounce * mix(1.12, 0.62, uStorm), hemiUp);
    vec3 nightExterior = mix(vec3(0.012, 0.022, 0.044), uSkyTop * 1.45 + vec3(0.024, 0.048, 0.095), hemiUp);
    vec3 exterior = mix(dayExterior, nightExterior, uNight);
    exterior += vec3(0.14, 0.20, 0.34) * uLightning * uStorm * (0.35 + 0.65 * hemiUp);
    // The daylight field ends at 602. In the recessed stairwell the sky
    // is visible through two low openings, with a much darker wedge under
    // the west flight. Use the same coordinates as the tread geometry.
    float west = p.z - (${stairCentre.toFixed(3)});
    if (abs(west) < ${(stairWidth * 0.5).toFixed(3)} && p.y < 3.65 &&
        p.x > ${(stairFront - 0.35).toFixed(3)} && p.x < ${wall.toFixed(3)}) {
      float north = 1.0-smoothstep(${(stairFront - 0.35).toFixed(3)},.43,p.x);
      float south = smoothstep(-.33,${wall.toFixed(3)},p.x);
      float side = ${(stairWidth / 2).toFixed(3)}-abs(west);
      float along = clamp((${landingX.toFixed(3)}-p.x)/${flightRun.toFixed(3)},0.,1.);
      float under = smoothstep(-.38,.41,west)*(1.-smoothstep(-.15,.14,p.y-2.06*along));
      float light = .13+.85*north*(.83-.17*n.x)+south*(.28+.09*n.x);
      light *= 1.-.60*under;
      light *= .52+.48*smoothstep(.0,.49,side+abs(n.z)*.41);
      light *= .54+.46*smoothstep(.0,.57,p.y-(${grade.toFixed(3)})+max(n.y,0.)*.58);
      exterior *= mix(vec3(.91,.93,.97),vec3(1.,.83,.68),south*uDusk)*light;
    }
    float arcade=step(3.79,p.x)*step(p.x,10.82)*step(abs(p.z+32.),45.)*step(p.y,18.9);
    exterior*=mix(vec3(.65,.68,.71),vec3(.41,.39,.42),uDusk)*(1.-.62*arcade);
    float nearWindow=1.-smoothstep(-3.55,1.33,p.x);
    indoor+=vec3(.081,.086,.089)*nearWindow*(.66-.34*n.x)*(1.0 - 0.85 * uNight);
    indoor*=1.-.21*uDusk;
    indoor+=uDusk*vec3(.055,.027,.009)*(.75-.25*n.x)*(1.0 - 0.8 * uNight);
    return 3.14159265 * mix(indoor, exterior, outdoors);
  }
`;

const GROUND_WET_HELPERS_GLSL = /* glsl */ `
  float rainRipple(vec2 p, float t) {
    vec2 id = floor(p);
    vec2 f = fract(p);
    vec3 h = fract(vec3(id.x * 0.1031, id.y * 0.1030, (id.x + id.y) * 0.0973));
    h += dot(h, h.yzx + 33.33);
    h = fract((h.xxy + h.yzz) * h.zyx);
    vec2 d = f - mix(vec2(0.24), vec2(0.76), h.xy);
    float r = length(d);
    float age = fract(t + h.z);
    float dr = r - age * 0.34;
    float w = smoothstep(-0.12, -0.05, dr) * (1.0 - smoothstep(-0.015, 0.02, dr)) * (1.0 - age) * smoothstep(0.0, 0.18, age);
    return cos(dr * 95.0) * w;
  }

  float wetGGX(vec3 N, vec3 V, vec3 L, float a) {
    vec3 H = normalize(L + V);
    float nl = max(dot(N, L), 0.0);
    float nv = max(dot(N, V), 0.004);
    float nh = clamp(dot(N, H), 0.0, 1.0);
    float a2 = a * a;
    float denom = nh * nh * (a2 - 1.0) + 1.0;
    float D = a2 / max(0.00001, denom * denom);
    float G = 0.5 / (nl * mix(nv, 1.0, a) + nv * mix(nl, 1.0, a) + 0.0002);
    float vh = clamp(dot(V, H), 0.0, 1.0);
    float F = 0.025 + 0.975 * pow(1.0 - vh, 5.0);
    return D * G * nl * F;
  }
`;

const FLOOR_PATINA_GLSL = /* glsl */ `
  vec2 fst = vWorldPos.xz;
  // Soft contact from the rows, including chair shadows hidden from screen AO.
  vec2 pitch = vec2(${DESK_LAYOUT.pairCentersX[1] - DESK_LAYOUT.pairCentersX[0]},
                    ${DESK_LAYOUT.rowCentersZ[1] - DESK_LAYOUT.rowCentersZ[0]});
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
  vec3 wear=texture2D(uWear,pst*.245+vec2(.32,.16)).rgb;
  float chips=texture2D(uWear,pst*vec2(.81,.38)).r;
  float edge=max(smoothstep(3.20,3.62,abs(vWorldPos.x)),smoothstep(4.21,4.62,abs(vWorldPos.z)));
  float top=smoothstep(2.96,3.59,vWorldPos.y);
  float drains=texture2D(uPatina,pst*vec2(1.22,.087)).r;
  float dirt=.37*edge*top+.28*(1.-smoothstep(1.22,1.68,vWorldPos.y))+.31*max(0.,drains-.49);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.67,.608,.547),.33);
  diffuseColor.rgb*=.75+.36*pMacro+.11*(pMicro-.5)+.18*chips;
  diffuseColor.rgb=mix(diffuseColor.rgb,wear*vec3(1.24,1.11,1.01),.07+dirt*.47);
  diffuseColor.rgb*=1.-.46*dirt;
  roughnessFactor = clamp(roughnessFactor + 0.05 * (0.5 - pMacro), 0.74, 0.98);
`;

const TILE_PATINA_GLSL = /* glsl */ `
  vec3 absNT = abs(transformNormalByInverseViewMatrix(nonPerturbedNormal, viewMatrix));
  vec2 tst = vec2(absNT.x > 0.65 ? vWorldPos.z : vWorldPos.x, vWorldPos.y);
  float tWear = texture2D(uPatina, tst * 0.65).r;
  // Subtle lower baseboard scuffing near floor
  float kickScuff = 1.0 - smoothstep(0.08, 0.36, vWorldPos.y);
  float grime = texture2D(uWear,tst*.711).r;
  diffuseColor.rgb *= (.88+.12*tWear+grime*.23)*(1.-kickScuff*.37);
  diffuseColor.rgb*=mix(vec3(.94,.839,.715),vec3(1.),smoothstep(.05,.35+kickScuff*.23,grime));
  roughnessFactor = clamp(roughnessFactor + kickScuff * 0.12, 0.12, 0.94);
`;

type SnowSurfaceMode = 'none' | 'ground' | 'arch' | 'foliage';

function resolveSnowMode(finish: string): SnowSurfaceMode {
  switch (finish) {
    case 'pane':
    case 'campusWindow':
    case 'campusLamp':
    case 'emergency':
    case 'wood':
    case 'polymer':
    case 'plaster':
    case 'ceiling':
    case 'tile':
    case 'floor':
    case 'moment-prop':
    case 'character':
      return 'none';
    case 'canopy':
    case 'courtyard-canopy':
    case 'teaching-canopy-dirty':
    case 'pond-willow':
    case 'banana-foliage':
    case 'pond-hedge-g':
    case 'pond-hedge-b':
    case 'pond-hedge-m':
    case 'grass-tuft':
      return 'foliage';
    case 'ground':
    case 'meadow':
    case 'weathered-sport':
    case 'hills':
    case 'pond-dirty-concrete':
    case 'pond-soot-coping':
    case 'pond-boulder':
    case 'pond-limestone':
    case '':
      return 'ground';
    default:
      return 'arch';
  }
}

let cachedSnowHelpersGLSL: string | null = null;
function getSnowMaskHelpersGLSL(): string {
  if (cachedSnowHelpersGLSL === null) cachedSnowHelpersGLSL = buildSnowMaskHelpersGLSL();
  return cachedSnowHelpersGLSL;
}

function buildSnowMaskHelpersGLSL(): string {
  const blocks = [
    {
      x: 0,
      z0: wingEast - 0.08,
      z1Low: wingWest + 0.08,
      z1High: wingWest - bay + 0.08,
      tz0: wingWest - bay - 0.1,
      tz1: wingWest + 0.1,
    },
    ...northern.map((b) => ({
      x: b.x,
      z0: b.z - 45.08,
      z1Low: b.z + 45.08,
      z1High: b.z + 45.0 - bay + 0.08,
      tz0: b.z + 45.0 - bay - 0.1,
      tz1: b.z + 45.0 + 0.1,
    })),
  ];

  const terraceChecks = blocks.map(
    (b) =>
      `snowBox(p, vec3(${(b.x - wall - 0.15).toFixed(2)}, 10.7, ${b.tz0.toFixed(2)}), vec3(${(b.x + parapet + 0.15).toFixed(2)}, 12.2, ${b.tz1.toFixed(2)}))`,
  );
  const interiorLow = blocks.map(
    (b) =>
      `snowBox(p, vec3(${(b.x - wall + 0.04).toFixed(2)}, ${(grade - 0.5).toFixed(2)}, ${b.z0.toFixed(2)}), vec3(${(b.x + parapet - 0.04).toFixed(2)}, 11.18, ${b.z1Low.toFixed(2)}))`,
  );
  const interiorHigh = blocks.map(
    (b) =>
      `snowBox(p, vec3(${(b.x - wall + 0.04).toFixed(2)}, 11.18, ${b.z0.toFixed(2)}), vec3(${(b.x + parapet - 0.04).toFixed(2)}, 18.68, ${b.z1High.toFixed(2)}))`,
  );
  const linkChecks = links.map(
    (l) =>
      `snowBox(p, vec3(${(l.x1 - 0.25).toFixed(2)}, ${(grade - 0.5).toFixed(2)}, ${(l.z0 + 0.12).toFixed(2)}), vec3(${(l.x0 + 2.4).toFixed(2)}, 18.55, ${(l.z1 - 0.12).toFixed(2)}))`,
  );

  return `
    float snowBox(vec3 p, vec3 lo, vec3 hi) {
      vec3 s = step(lo, p) * step(p, hi);
      return s.x * s.y * s.z;
    }
    float snowTerrace4F(vec3 p) {
      float m = 0.0;
      ${terraceChecks.map((c) => `m = max(m, ${c});`).join('\n      ')}
      return m;
    }
    float snowOutdoorMask(vec3 p) {
      if (p.y < ${(grade - 0.44).toFixed(2)}) return 0.0;
      if (snowTerrace4F(p) > 0.5) return 1.0;
      float sheltered = 0.0;
      ${interiorLow.map((c) => `sheltered = max(sheltered, ${c});`).join('\n      ')}
      ${interiorHigh.map((c) => `sheltered = max(sheltered, ${c});`).join('\n      ')}
      ${linkChecks.map((c) => `sheltered = max(sheltered, ${c});`).join('\n      ')}
      return 1.0 - sheltered;
    }
  `;
}

function buildSnowInjectionGLSL(mode: SnowSurfaceMode): string {
  if (mode === 'none') return '';
  if (mode === 'ground') {
    return /* glsl */ `
    if (uSnow > 0.005) {
      vec3 swn = normalize(transformNormalByInverseViewMatrix(normal, viewMatrix));
      float outMask = snowOutdoorMask(vWorldPos);
      if (outMask > 0.01 && swn.y > 0.08) {
        float driftMacro = texture2D(uPatina, vWorldPos.xz * 0.042 + vec2(0.19, 0.53)).r;
        float driftMed = texture2D(uPatina, vWorldPos.xz * 0.18).g;
        float powder = pow(clamp(texture2D(uWear, vWorldPos.xz * 0.95).r, 0.001, 1.0), 0.5);
        float slopeHold = smoothstep(0.08, 0.52, swn.y);
        // Thick fluffy winter snow blanket (#121 - explicitly deeper than reference)
        float treadVar = smoothstep(0.42, 0.78, driftMacro * 0.65 + driftMed * 0.35);
        float snowCov = clamp(uSnow * outMask * slopeHold * (0.96 + 0.04 * driftMed), 0.0, 1.0);
        vec3 snowLit = vec3(0.965, 0.98, 1.0);
        vec3 snowTrough = vec3(0.84, 0.89, 0.96);
        vec3 snowCol = mix(snowTrough, snowLit, clamp(0.48 + 0.36 * driftMacro + 0.22 * (powder - 0.5), 0.0, 1.0));
        // Subtle windswept pillowy undulation across drifts
        snowCol = mix(snowCol * 0.93, snowCol, smoothstep(0.10, 0.84, treadVar));
        diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowCov);
        roughnessFactor = mix(roughnessFactor, 0.84 + 0.10 * powder, snowCov);
        metalnessFactor *= (1.0 - snowCov);
      }
    }`;
  }
  if (mode === 'foliage') {
    return /* glsl */ `
    if (uSnow > 0.005) {
      vec3 swn = normalize(transformNormalByInverseViewMatrix(normal, viewMatrix));
      float nSnow = texture2D(uPatina, vWorldPos.xz * 0.35 + vWorldPos.y * 0.18).r;
      float crownBias = smoothstep(-0.35, 0.45, swn.y) * 0.65 + smoothstep(0.6, 4.4, vWorldPos.y) * 0.35;
      float frostMask = clamp(uSnow * smoothstep(0.14, 0.66, crownBias + nSnow * 0.42) * 0.95, 0.0, 0.95);
      vec3 coldPine = diffuseColor.rgb * vec3(0.48, 0.56, 0.60);
      vec3 snowCap = mix(vec3(0.86, 0.90, 0.96), vec3(0.975, 0.988, 1.0), nSnow);
      diffuseColor.rgb = mix(coldPine, snowCap, frostMask);
      roughnessFactor = mix(roughnessFactor, 0.86, frostMask);
    }`;
  }
  // mode === 'arch' (roofs, copings, parapets, sills, AC cages, bridges, fences, pillars)
  return /* glsl */ `
    if (uSnow > 0.005) {
      vec3 swn = normalize(transformNormalByInverseViewMatrix(normal, viewMatrix));
      float outMask = snowOutdoorMask(vWorldPos);
      if (outMask > 0.01) {
        float drift = texture2D(uPatina, vWorldPos.xz * 0.22 + vWorldPos.y * 0.05).r;
        float edgeDust = smoothstep(0.14, 0.50, swn.y);
        float snowCov = clamp(uSnow * outMask * edgeDust * (0.95 + 0.05 * drift), 0.0, 0.99);
        vec3 snowCol = mix(vec3(0.88, 0.92, 0.97), vec3(0.975, 0.985, 1.0), drift);
        diffuseColor.rgb = mix(diffuseColor.rgb, snowCol, snowCov);
        // Slight wintry frost cool-down on wet/windward vertical walls
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.94, 0.96, 1.0), uSnow * 0.25 * (1.0 - edgeDust));
        roughnessFactor = mix(roughnessFactor, 0.84, snowCov);
        metalnessFactor *= (1.0 - snowCov);
      }
    }`;
}

export function injectClassroomRadiance(
  root: T.Object3D,
  probeField: T.Data3DTexture,
  patinaNoise: T.Texture,
  wear: T.Texture,
  sky: T.Texture,
  skyAtmosphere?: SkyAtmosphereUniforms,
): RadianceUniforms {
  const uniforms: RadianceUniforms = {
    uProbeField: { value: probeField },
    uGridMin: { value: PROBE_GRID.origin.clone() },
    uGridSize: { value: PROBE_GRID.cells.clone() },
    uGridSpacing: { value: PROBE_GRID.spacing.clone() },
    uPatina: { value: patinaNoise },
    uWear: { value: wear },
    uDusk: skyAtmosphere ? skyAtmosphere.uDusk : { value: 0 },
    uNight: skyAtmosphere ? skyAtmosphere.uNight : { value: 0 },
    uIndoorLight: { value: 0.12 },
    uWetness: { value: 0 },
    uRain: { value: 0 },
    uTime: { value: 0 },
    uLampStrength: { value: 0 },
    uLampPos: {
      value: [
        new T.Vector3(0, -100, 0),
        new T.Vector3(0, -100, 0),
        new T.Vector3(0, -100, 0),
        new T.Vector3(0, -100, 0),
      ],
    },
    uSky: { value: sky },
    uFanAngles: { value: new T.Vector4(0, 0, 0, 0) },
    uSunDir: skyAtmosphere ? skyAtmosphere.uSunDir : { value: DAYTIME_PRESET.sunDir.clone() },
    uSunColor: skyAtmosphere ? skyAtmosphere.uSunColor : { value: DAYTIME_PRESET.sunColor.clone() },
    uSkyTop: skyAtmosphere ? skyAtmosphere.uSkyTop : { value: DAYTIME_PRESET.skyTop.clone() },
    uSkyHorizon: skyAtmosphere ? skyAtmosphere.uSkyHorizon : { value: DAYTIME_PRESET.skyHorizon.clone() },
    uSkyGround: skyAtmosphere ? skyAtmosphere.uSkyGround : { value: new T.Color(0x6f7784) },
    uOvercast: skyAtmosphere ? skyAtmosphere.uOvercast : { value: 0 },
    uStorm: skyAtmosphere ? skyAtmosphere.uStorm : { value: 0 },
    uSnow: skyAtmosphere ? skyAtmosphere.uSnow : { value: 0 },
    uSunVisible: skyAtmosphere ? skyAtmosphere.uSunVisible : { value: 1 },
    uLightning: skyAtmosphere ? skyAtmosphere.uLightning : { value: 0 },
    uRareSunset: skyAtmosphere ? skyAtmosphere.uRareSunset : { value: 0 },
  };

  applyRadiance(root, uniforms);
  return uniforms;
}

const bindings = new WeakMap<T.Material, RadianceUniforms>();
const defaultMatCompile = T.Material.prototype.onBeforeCompile;
const defaultCacheKey = T.Material.prototype.customProgramCacheKey;
const compileSourceHashCache = new Map<string, string>();
function hashCompileSource(fn: Function): string {
  const src = fn.toString();
  let tag = compileSourceHashCache.get(src);
  if (tag) return tag;
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  tag = (h >>> 0).toString(36);
  compileSourceHashCache.set(src, tag);
  return tag;
}
const RADIANCE_PATINA_FINISHES = new Set([
  'floor',
  'polymer',
  'plaster',
  'ceiling',
  'tile',
  'pane',
  'facade',
  'wood',
  'metal',
  'paint',
  'hills',
  'meadow',
  'canopy',
  'ground',
]);

export function applyRadiance(root: T.Object3D, uniforms: RadianceUniforms) {

  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const mat of mats) {
      if (!(mat instanceof T.MeshStandardMaterial) || bindings.get(mat) === uniforms) continue;
      bindings.set(mat, uniforms);

      const finish = (mat.userData.finish as string | undefined) ?? '';
      const prevCompile = mat.onBeforeCompile;
      const hasPrevCompile = prevCompile !== defaultMatCompile;
      const hasCustomKey = mat.customProgramCacheKey !== defaultCacheKey;
      const snowMode = resolveSnowMode(finish);
      const patinaTag = RADIANCE_PATINA_FINISHES.has(finish) ? finish : '';
      // Preserve explicit custom program keys and distinguish custom onBeforeCompile hooks,
      // while letting standard materials with the same patina/snow branch share one program key.
      let cacheTag: string;
      if (hasCustomKey) {
        cacheTag = `classroom-gi-k-${mat.customProgramCacheKey()}-${patinaTag}-${snowMode}`;
      } else if (hasPrevCompile) {
        cacheTag = finish
          ? `classroom-gi-c-${finish}-${snowMode}`
          : `classroom-gi-fn-${hashCompileSource(prevCompile)}-${snowMode}`;
      } else {
        cacheTag = `classroom-gi-${patinaTag}-${snowMode}`;
      }
      mat.customProgramCacheKey = () => cacheTag;

      mat.onBeforeCompile = (shader, renderer) => {
        if (hasPrevCompile) prevCompile(shader, renderer);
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

        if (finish === 'pane')
          patinaCode = `
          vec3 paneN=normalize(transformNormalByInverseViewMatrix(nonPerturbedNormal,viewMatrix));
          vec3 V=normalize(cameraPosition-vWorldPos);
          vec3 R=reflect(-V,paneN);
          float fresnel=0.06+0.92*pow(1.0-max(0.0,dot(paneN,V)),4.2);
          vec3 reflected=evalWegSkyColor(
            R, uSunDir, uSunColor, uSkyTop, uSkyHorizon, uSkyGround,
            uDusk, uNight, uOvercast, uStorm, uSunVisible, uLightning, uRareSunset
          );
          float sunGlint=pow(max(dot(R,uSunDir),0.0),64.0)*uSunVisible*(1.0-0.85*uOvercast)*(1.0-0.82*uStorm);
          reflected+=uSunColor*sunGlint*mix(1.3,2.6,uDusk);
          float veil=smoothstep(-0.18,0.38,R.y);
          float dust=texture2D(uWear,vec2(vWorldPos.x+vWorldPos.z,vWorldPos.y)*0.29).r;
          diffuseColor.rgb*=0.30+0.42*dust;
          totalEmissiveRadiance+=reflected*(0.06+0.68*veil*fresnel)*(0.86+0.28*dust);`;
        if (finish === 'facade')
          patinaCode = `
          vec3 wn=abs(transformNormalByInverseViewMatrix(nonPerturbedNormal,viewMatrix));
          vec2 uvWall=wn.y>.65?vWorldPos.xz:vec2(wn.x>.6?vWorldPos.z:vWorldPos.x,vWorldPos.y);
          #ifdef USE_MAP
            diffuseColor.rgb = texture2D(map, uvWall * 0.24).rgb * diffuse;
          #endif
          float y=mod(vWorldPos.y+.02,3.78);
          float streak=texture2D(uPatina,uvWall*vec2(.39,.041)).r;
          float stain=texture2D(uWear,uvWall*.22).r;
          float nearSlab=smoothstep(2.61,3.79,y);
          float risingDamp = 1.0 - smoothstep(-0.45, 0.95, vWorldPos.y);
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.675,.665,.61),.24);
          diffuseColor.rgb*=.78+.22*streak+.28*stain;
          diffuseColor.rgb*=1.-nearSlab*.24-risingDamp*.34;`;
        if (finish === 'wood')
          patinaCode = `
          diffuseColor.rgb=pow(max(diffuseColor.rgb,vec3(.001)),vec3(.69)) * vec3(1.23,1.07,.95);
          roughnessFactor=clamp(roughnessFactor+.16,.27,.77);`;
        if (finish === 'metal')
          patinaCode = `
          vec2 muv = vec2(vWorldPos.x + vWorldPos.z * 0.72, vWorldPos.y) * 2.8;
          float mWear = texture2D(uPatina, muv).r;
          float mScuff = texture2D(uWear, muv * 0.55).r;
          diffuseColor.rgb *= 0.88 + 0.18 * mWear + 0.09 * mScuff;
          roughnessFactor = clamp(roughnessFactor + (0.5 - mWear) * 0.16, 0.42, 0.84);`;
        if (finish === 'paint')
          patinaCode = `
          if(abs(vWorldPos.z-(${stairCentre.toFixed(3)}))<${(stairWidth / 2).toFixed(3)} &&
             vWorldPos.x>${stairFront.toFixed(3)} && vWorldPos.x<${wall.toFixed(3)} && vPaintBRDF.x>.72) {
            vec2 stairUV=vec2(vWorldPos.x+vWorldPos.y*.68,vWorldPos.z);
            vec2 grit=texture2D(uPatina,stairUV*1.19).rg;
            float stain=texture2D(uWear,stairUV*.34).r;
            diffuseColor.rgb*=.59+.24*grit.r+.12*grit.g+.27*stain;
          } else if(vPaintBRDF.x>.785&&vPaintBRDF.y<.02){
            vec2 weaveUV=vec2(vWorldPos.x+vWorldPos.z*.65,vWorldPos.y);
            vec2 fibre=texture2D(uPatina,weaveUV*5.).rg;
            diffuseColor.rgb*=.833+.29*fibre.x+.082*fibre.y;
            roughnessFactor=clamp(roughnessFactor+fibre.g*.082,.53,.97);
          }`;
        if (finish === 'hills')
          patinaCode = `
          vec2 slope=vWorldPos.xz+vWorldPos.yy*.54;
          float crown=texture2D(uPatina,slope*.085).x;
          float gully=texture2D(uWear,slope*.012).r;
          diffuseColor.rgb*=.42+.6*crown+.82*gully;
          diffuseColor.rgb+=vec3(.028,.038,.048)*(1.0-0.88*uNight)*smoothstep(120.,210.,length(vWorldPos.xz-vec2(0.,-33.)));`;
        if (finish === 'meadow')
          patinaCode = `
          vec3 earth=texture2D(uWear,vWorldPos.xz*.123).rgb;
          vec2 patchiness=texture2D(uPatina,vWorldPos.xz*.037).rg;
          diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.68,.61,.46),earth*vec3(.617,.664,.35),.21+.5*patchiness.x);
          float tuft=texture2D(uWear,vWorldPos.xz*.54).r;
          diffuseColor.rgb*= (.68+.42*patchiness.y)*(.49+1.65*tuft);`;
        if (finish === 'canopy')
          patinaCode = `
          float crown = smoothstep(.36,4.1,vWorldPos.y);
          diffuseColor.rgb *= mix(vec3(.43,.48,.51),vec3(1.04,1.04,.85),crown);
          roughnessFactor = .92;`;
        if (finish === 'ground')
          patinaCode = `
          #ifdef USE_MAP
            diffuseColor.rgb = texture2D(map, vWorldPos.xz * 0.24).rgb * diffuse;
          #endif
          float grain = texture2D(uPatina, vWorldPos.xz * 0.11).r;
          float macroPuddle = texture2D(uPatina, vWorldPos.xz * 0.048 + vec2(0.17, 0.63)).r;
          vec3 stain = texture2D(uWear, vWorldPos.xz * 0.14).rgb;
          diffuseColor.rgb *= 0.74 + 0.36 * grain + 0.32 * stain;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), 0.18);
          float puddle = smoothstep(0.36, 0.66, 0.60 * macroPuddle + 0.40 * grain) * uWetness;
          float damp = uWetness;
          // Deep Fruit Blade rain-soaked concrete & asphalt darkening
          diffuseColor.rgb *= 1.0 - 0.56 * damp - 0.26 * puddle;
          roughnessFactor = mix(mix(roughnessFactor, 0.34, smoothstep(0.55, 0.89, grain)), mix(0.22, 0.045, puddle), damp);
          if (uWetness > 0.04) {
            vec3 Vw = normalize(cameraPosition - vWorldPos);
            float rip = uRain > 0.05 ? (rainRipple(vWorldPos.xz * 1.9, uTime * 2.1) + rainRipple(vWorldPos.xz * 3.2 + 7.4, uTime * 2.7)) * 0.026 * puddle * uRain : 0.0;
            vec3 Nw = normalize(vec3((grain - 0.5) * 0.07 * (1.0 - puddle) + rip, 1.0, (stain.r - 0.5) * 0.07 * (1.0 - puddle) - rip));
            float wetRough = mix(0.22, 0.048, puddle);
            // Fruit Blade-grade elongated sodium streetlight mirror reflections dancing on rain-slicked concrete & puddles
            if (uLampStrength > 0.02) {
              vec3 wetSpec = vec3(0.0);
              vec3 along = normalize(vec3(Vw.x, 0.0, Vw.z) + vec3(0.0001, 0.0, 0.0));
              vec3 across = vec3(-along.z, 0.0, along.x);
              for (int li = 0; li < 4; li++) {
                vec3 toL = uLampPos[li] - vWorldPos;
                float d2 = dot(toL, toL);
                if (d2 > 2600.0) continue;
                vec3 Lw = toL * inversesqrt(d2 + 0.01);
                float cone = smoothstep(-0.08, 0.42, Lw.y);
                float hi = wetGGX(Nw, Vw, Lw, wetRough);
                vec3 Hw = normalize(Lw + Vw);
                float tail = 0.78 * exp(-pow(dot(Hw - Nw, across) / mix(0.095, 0.045, puddle), 2.0) - pow(dot(Hw - Nw, along) / mix(0.42, 0.28, puddle), 2.0));
                float atten = 54.0 / (d2 + 2.8);
                wetSpec += vec3(1.0, 0.48, 0.13) * cone * atten * (min(hi, 65.0) * 1.6 + tail * 2.4) * mix(0.38, 1.0, puddle);
              }
              totalEmissiveRadiance += wetSpec * uLampStrength * damp;
            }
            // Live overhead sky reflection on standing puddles & rain-slicked plazas (mirrors sunset, blue hour, storm clouds & lightning!)
            vec3 Rw = reflect(-Vw, Nw);
            vec3 wetSkyRefl = evalWegSkyColor(
              vec3(Rw.x, max(Rw.y, 0.04), Rw.z),
              uSunDir, uSunColor, uSkyTop, uSkyHorizon, uSkyGround,
              uDusk, uNight, uOvercast, uStorm, uSunVisible, uLightning, uRareSunset
            );
            float skyFres = 0.06 + 0.94 * pow(1.0 - max(dot(Nw, Vw), 0.0), 3.8);
            totalEmissiveRadiance += wetSkyRefl * skyFres * mix(0.18, 0.96, puddle) * damp;
          }`;
        const snowMode = resolveSnowMode(finish);
        const snowCode = buildSnowInjectionGLSL(snowMode);
        const needSnowMask = snowMode === 'ground' || snowMode === 'arch';
        const needGroundWet = finish === 'ground';
        shader.fragmentShader =
          PROBE_FIELD_GLSL +
          '\n' +
          (needGroundWet ? GROUND_WET_HELPERS_GLSL + '\n' : '') +
          (needSnowMask ? getSnowMaskHelpersGLSL() + '\n' : '') +
          shader.fragmentShader
            .replace(
              '#include <normal_fragment_maps>',
              `#include <normal_fragment_maps>
               ${patinaCode}`,
            )
            .replace(
              '#include <lights_physical_fragment>',
              `${snowCode}
               #include <lights_physical_fragment>`,
            )
            .replace(
              '#include <lights_fragment_maps>',
              `#include <lights_fragment_maps>
               vec3 giWorldN = normalize(transformNormalByInverseViewMatrix(geometryNormal, viewMatrix));
               iblIrradiance = classroomIndirectLight(vWorldPos, giWorldN);`,
            )
            .replace(
              '#include <fog_fragment>',
              `#ifdef USE_FOG
                 #ifdef FOG_EXP2
                   vec3 apVec = vWorldPos - cameraPosition;
                   float apDist = length(apVec);
                   vec3 apDir = apVec / max(apDist, 0.001);
                   float apAvgY = max(0.0, (cameraPosition.y + vWorldPos.y) * 0.5 + 4.0);
                   float apScale = exp(-apAvgY * 0.0068);
                   float apOd = fogDensity * apDist * (0.72 + 0.28 * apScale);
                   float apFactor = clamp(1.0 - exp(-apOd * apOd), 0.0, 0.96);
                   float apOutMask = smoothstep(8.0, 28.0, apDist);
                   vec3 apHorizDir = normalize(vec3(apDir.x, max(apDir.y, 0.0) * 0.42 + 0.045, apDir.z));
                   vec3 apSky = evalWegSkyColor(
                     apHorizDir, uSunDir, uSunColor, uSkyTop, uSkyHorizon, uSkyGround,
                     uDusk, uNight, uOvercast, uStorm, uSunVisible, uLightning, uRareSunset
                   );
                   float apSun = max(dot(apDir, uSunDir), 0.0);
                   vec3 apGlowTint = mix(
                     vec3(1.0, 0.96, 0.88),
                     mix(vec3(1.0, 0.72, 0.44), vec3(1.0, 0.44, 0.16), uRareSunset),
                     uDusk
                   );
                   apSky += apGlowTint
                          * (0.11 * pow(apSun, 6.0) + 0.24 * pow(apSun, 30.0))
                          * uSunVisible * (1.0 - 0.85 * uOvercast) * (1.0 - 0.80 * uStorm);
                   vec3 apFogCol = mix(fogColor, apSky, apOutMask * 0.90);
                   gl_FragColor.rgb = mix(gl_FragColor.rgb, apFogCol, apFactor);
                 #else
                   #include <fog_fragment>
                 #endif
               #endif`,
            );
      };
      mat.needsUpdate = true;
    }
  });
}
