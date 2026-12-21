import * as T from 'three';
import { grade } from '../../../classroom/site';
import type { ClassroomTextures, PBRSet } from './textures';

/**
 * Unified campus-wide weathering & anti-smoothness material engine (inspired by norio/tokyo-platform patina.ts).
 *
 * Design invariants:
 * - Every shader variant carries a unique `userData.finish` so `radiance.ts` program cache keys never collide.
 * - Uses independent `vWPos` / `vWNorm` varyings and `uW*` uniforms; preserves all Three.js `#include` hooks
 *   so `injectClassroomRadiance` layers offline GI, live sky bounce, rain wetness, and aerial perspective seamlessly.
 * - Enforces matte physical roughness floors across all non-glass / non-water / non-puddle exterior surfaces
 *   and injects world-space triplanar macro variation + rising damp + cornice rain streaks + Mikkelsen micro-bump.
 */

const VERT_WORLD_INJECT = /* glsl */ `
#include <worldpos_vertex>
vec4 wSurf = vec4(transformed, 1.0);
vec3 wObjN = objectNormal;
#ifdef USE_INSTANCING
  wSurf = instanceMatrix * wSurf;
  wObjN = mat3(instanceMatrix) * wObjN;
#endif
vWPos = (modelMatrix * wSurf).xyz;
vWNorm = normalize(mat3(modelMatrix) * wObjN);
`;

const WEATHER_COMMON_GLSL = /* glsl */ `
varying vec3 vWPos;
varying vec3 vWNorm;
uniform sampler2D uWPatina;
uniform sampler2D uWWear;
uniform sampler2D uWSoil;
uniform vec4 uWParams;
uniform vec4 uWExtra;

vec2 wTriplanarUV(vec3 p, vec3 n) {
  vec3 an = abs(n);
  if (an.y > 0.65) return p.xz;
  return an.x > 0.6 ? vec2(p.z, p.y) : vec2(p.x, p.y);
}

vec3 wPerturbNormal(vec3 N, vec3 viewPos, float h, float scale) {
  vec3 dPosX = dFdx(viewPos);
  vec3 dPosY = dFdy(viewPos);
  vec3 r1 = cross(dPosY, N);
  vec3 r2 = cross(N, dPosX);
  float det = dot(dPosX, r1);
  if (abs(det) < 1e-7) return N;
  float dBx = dFdx(h);
  float dBy = dFdy(h);
  vec3 surfGrad = sign(det) * (dBx * r1 + dBy * r2);
  return normalize(abs(det) * N - scale * surfGrad);
}
`;

// Mode 1: Architectural walls (plaster, stucco, warm stone, brick-red gate, canteen wall, damp plinth)
// uWParams: (uvScale, dampStrength, streakStrength, macroStrength)
// uWExtra:  (storeyH, minRough, maxRough, bumpScale)
const WALL_WEATHER_GLSL = /* glsl */ `
{
  vec3 wn = normalize(vWNorm);
  vec2 wuv = wTriplanarUV(vWPos, wn);
  float uvScale = uWParams.x;
  #ifdef USE_MAP
    vec3 triBase = texture2D(map, wuv * uvScale).rgb * diffuse;
    // Blend with rotated low-frequency sample to kill tiling across 50-90m facades
    vec2 rotUV = vec2(wuv.x * 0.866 - wuv.y * 0.5, wuv.x * 0.5 + wuv.y * 0.866) * (uvScale * 0.43);
    vec3 triAlt = texture2D(map, rotUV + vec2(0.37, 0.71)).rgb * diffuse;
    float tileBreak = texture2D(uWPatina, wuv * 0.045).r;
    diffuseColor.rgb = mix(triBase, triAlt, 0.34 * tileBreak);
  #endif

  float macro = texture2D(uWPatina, wuv * 0.055 + vec2(0.13, 0.29)).r;
  float mid = texture2D(uWPatina, wuv * 0.23).g;
  // Gamma-lift linear sRGB weathering map into balanced perceptual 0..1 range so walls stay warm & luminous
  vec3 wearLin = texture2D(uWWear, wuv * 0.19 + vec2(0.41, 0.17)).rgb;
  float wearV = pow(clamp(wearLin.r, 0.001, 1.0), 0.45);
  float fineGrit = pow(clamp(texture2D(uWWear, wuv * 0.88).r, 0.001, 1.0), 0.45);
  float microGrit = texture2D(uWPatina, wuv * 4.4).g * 0.55 + pow(clamp(texture2D(uWWear, wuv * 3.1).r, 0.001, 1.0), 0.45) * 0.45;

  // Height above campus grade: organic rising damp & splash-back grime (0 .. 1.38m)
  float hAbove = vWPos.y - (${grade.toFixed(3)});
  float dampEdge = 1.24 + (macro - 0.5) * 0.46 + (wearV - 0.5) * 0.22;
  float risingDamp = (1.0 - smoothstep(0.0, dampEdge, hAbove)) * uWParams.y;
  float footMoss = (1.0 - smoothstep(-0.04, 0.34 + 0.14 * macro, hAbove)) * uWParams.y;

  // Periodic floor-slab / eaves / parapet underside rain-wash streaks
  float storeyH = max(uWExtra.x, 1.5);
  float localY = mod(max(hAbove, 0.0) + 0.05, storeyH);
  float underEave = smoothstep(storeyH * 0.58, storeyH, localY);
  float streakRaw = texture2D(uWPatina, vec2(wuv.x * 0.48, wuv.y * 0.055)).r;
  float fineStreak = pow(clamp(texture2D(uWWear, vec2(wuv.x * 1.45, wuv.y * 0.085)).r, 0.001, 1.0), 0.45);
  float rainStreak = (underEave * 0.78 + 0.22) * smoothstep(0.42, 0.85, streakRaw * 0.62 + fineStreak * 0.38) * uWParams.z;

  // Subtle upward-facing dust/weathering on sills, ledges & roof parapets
  float upFace = smoothstep(0.55, 0.92, wn.y);

  // Albedo modulation: fine-grained aged plaster/concrete with rain streaks & rising damp (#042, #115)
  float macroMod = 0.93 + (macro - 0.5) * 0.20 * uWParams.w + (wearV - 0.5) * 0.18 * uWParams.w + (microGrit - 0.5) * 0.14;
  diffuseColor.rgb *= macroMod;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.54, 0.52, 0.48) * (0.70 + 0.44 * wearV), 0.14 * uWParams.w + rainStreak * 0.32);
  diffuseColor.rgb *= 1.0 - rainStreak * 0.28 - risingDamp * 0.34;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.28, 0.28, 0.23), footMoss * 0.32);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.88 + vec3(0.03, 0.028, 0.024), upFace * 0.34);

  // Enforce rough matte plaster/stone finish (zero plastic highlight)
  float rVar = (0.5 - macro) * 0.08 + (microGrit - 0.5) * 0.09 + risingDamp * 0.06;
  roughnessFactor = clamp(max(roughnessFactor, uWExtra.y) + rVar, uWExtra.y, uWExtra.z);
  metalnessFactor = min(metalnessFactor, 0.05);

  // Fine plaster/masonry micro-relief (attenuated at distance to avoid shimmer)
  float camD = length(vViewPosition);
  float bumpFade = 1.0 - smoothstep(18.0, 95.0, camD);
  float bumpH = microGrit * 0.52 + fineGrit * 0.32 + wearV * 0.16;
  normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.w * 1.25 * bumpFade);
}
`;

// Mode 2: Concrete, stone coping, kerbs, steps, bridge masonry, plinths, grandstand tiers
// uWParams: (uvScale, dampStrength, jointScale, wearStrength)
// uWExtra:  (minRough, maxRough, bumpScale, grimeBias)
const CONCRETE_WEATHER_GLSL = /* glsl */ `
{
  vec3 wn = normalize(vWNorm);
  vec2 wuv = wTriplanarUV(vWPos, wn);
  float uvScale = uWParams.x;
  #ifdef USE_MAP
    vec3 c1 = texture2D(map, wuv * uvScale).rgb * diffuse;
    vec3 c2 = texture2D(map, (wuv.yx + vec2(3.1, 1.7)) * (uvScale * 0.52)).rgb * diffuse;
    float mixN = texture2D(uWPatina, wuv * 0.08).r;
    diffuseColor.rgb = mix(c1, c2, 0.35 * mixN);
  #endif

  float macro = texture2D(uWPatina, wuv * 0.09).r;
  float wearV = pow(clamp(texture2D(uWWear, wuv * 0.26).r, 0.001, 1.0), 0.45);
  float grit = pow(clamp(texture2D(uWWear, wuv * 1.15).r, 0.001, 1.0), 0.45);
  float gritHi = texture2D(uWPatina, wuv * 5.8).g * 0.58 + pow(clamp(texture2D(uWWear, wuv * 3.6).r, 0.001, 1.0), 0.45) * 0.42;

  // Subtle organic formwork / stone block joints broken up by patina (never harsh CG grid!)
  float jointScale = uWParams.z;
  float jointMask = 0.0;
  if (jointScale > 0.01) {
    vec2 jg = abs(fract(wuv * jointScale) - 0.5);
    float jx = smoothstep(0.484, 0.498, jg.x);
    float jy = smoothstep(0.484, 0.498, jg.y);
    jointMask = max(jx, jy) * (0.45 + 0.55 * macro);
  }

  float hAbove = vWPos.y - (${grade.toFixed(3)});
  float damp = (1.0 - smoothstep(-0.08, 0.92 + 0.28 * macro, hAbove)) * uWParams.y;
  float streak = smoothstep(0.50, 0.88, texture2D(uWPatina, vec2(wuv.x * 0.65, wuv.y * 0.08)).r) * (1.0 - abs(wn.y));
  float upDust = smoothstep(0.55, 0.9, wn.y);

  diffuseColor.rgb *= 0.90 + 0.18 * macro + 0.14 * (wearV - 0.5) * uWParams.w + 0.16 * (gritHi - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.53, 0.49) * (0.72 + 0.45 * wearV), 0.14 * uWParams.w + uWExtra.w * 0.10);
  diffuseColor.rgb *= 1.0 - damp * 0.30 - streak * 0.16 - jointMask * 0.12;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.90 + vec3(0.025, 0.023, 0.020), upDust * 0.28);

  roughnessFactor = clamp(max(roughnessFactor, uWExtra.x) + (gritHi - 0.5) * 0.12 + jointMask * 0.06, uWExtra.x, uWExtra.y);
  metalnessFactor = min(metalnessFactor, 0.06);

  float camD = length(vViewPosition);
  float bumpFade = 1.0 - smoothstep(16.0, 80.0, camD);
  float bumpH = gritHi * 0.54 + grit * 0.26 + wearV * 0.20 - jointMask * 0.24;
  normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z * 1.25 * bumpFade);
}
`;

// Mode 3: Ground (asphalt outer/internal roads, concrete plazas/sidewalks, skywalks)
// Keeps `finish = 'ground'` so `radiance.ts` rain puddles & streetlamp mirror reflections stay 100% intact!
// uWParams: (kind: 0=asphalt, 1=plaza/sidewalk, 2=skywalk; jointFreq; crackStrength; macroDirt)
// uWExtra:  (dryMinRough, dryMaxRough, bumpScale, tintWarmth)
const GROUND_WEATHER_GLSL = /* glsl */ `
{
  vec2 gp = vWPos.xz;
  float kind = uWParams.x;
  float macroA = texture2D(uWPatina, gp * 0.028 + vec2(0.11, 0.37)).r;
  float macroB = texture2D(uWPatina, gp * 0.073 + vec2(0.62, 0.19)).g;
  vec3 wearG = pow(clamp(texture2D(uWWear, gp * 0.18).rgb, vec3(0.001), vec3(1.0)), vec3(0.45));
  float fineAgg = pow(clamp(texture2D(uWWear, gp * 1.12).r, 0.001, 1.0), 0.45);
  vec3 dirtSoil = texture2D(uWSoil, gp * 0.11).rgb;

  // Detect standing rain puddles from radiance.ts (roughnessFactor drops below ~0.26 in puddles)
  float wetPuddle = 1.0 - smoothstep(0.08, 0.29, roughnessFactor);

  float seam = 0.0;
  float crack = 0.0;
  if (kind < 0.5) {
    // Asphalt roads: fine crushed-gravel aggregate speckle, neutral sun-bleached tone & tire wear (#139)
    float aggHi = texture2D(uWPatina, gp * 7.6).g;
    float aggMid = pow(clamp(texture2D(uWWear, gp * 2.5).r, 0.001, 1.0), 0.45);
    float cr1 = abs(texture2D(uWPatina, gp * 0.16 + vec2(macroA * 0.35)).r - 0.5);
    float cr2 = abs(texture2D(uWWear, gp * 0.31 - vec2(macroB * 0.22)).r - 0.48);
    crack = (1.0 - smoothstep(0.004, 0.018, cr1)) * smoothstep(0.42, 0.78, macroB) * uWParams.z;
    crack = max(crack, (1.0 - smoothstep(0.005, 0.016, cr2)) * 0.55 * uWParams.z);
    // Strip cool indigo cast and lift dry sunlit asphalt to authentic neutral grey-charcoal aggregate
    float lumA = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lumA * 1.02, lumA * 1.00, lumA * 0.96), 0.62);
    diffuseColor.rgb *= 1.18 + 0.22 * macroA + 0.18 * (aggHi - 0.5) + 0.14 * (aggMid - 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, dirtSoil * 0.66, smoothstep(0.56, 0.88, macroB) * 0.22 * uWParams.w);
    diffuseColor.rgb *= 1.0 - crack * 0.45;
    fineAgg = fineAgg * 0.45 + aggHi * 0.35 + aggMid * 0.20;
  } else {
    // Concrete plazas, sidewalks & skywalks: weathered expansion joints + subtle dust/soil in seams
    float jf = max(uWParams.y, 0.25);
    vec2 tile = abs(fract(gp * jf) - 0.5);
    seam = max(smoothstep(0.488, 0.498, tile.x), smoothstep(0.488, 0.498, tile.y)) * (0.55 + 0.45 * macroB);
    // Per-slab tonal shift so adjacent concrete blocks are never identical
    vec2 cellId = floor(gp * jf);
    float cellHash = fract(sin(dot(cellId, vec2(127.1, 311.7))) * 43758.5453);
    diffuseColor.rgb *= 0.92 + 0.12 * cellHash + 0.14 * (macroA - 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, dirtSoil * 0.78, (seam * 0.32 + smoothstep(0.55, 0.88, wearG.r) * 0.18) * uWParams.w);
    diffuseColor.rgb *= 1.0 - seam * 0.13;
  }

  // Lift dry roughness so asphalt/concrete NEVER dips to plastic 0.34, while keeping wet puddles glossy!
  float dryRough = clamp(uWExtra.x + (fineAgg - 0.5) * 0.14 + (1.0 - macroA) * 0.08 + seam * 0.06, uWExtra.x, uWExtra.y);
  roughnessFactor = mix(dryRough, roughnessFactor, wetPuddle);

  // Aggregate & joint micro-bump (suppressed inside standing puddles & attenuated at distance)
  float camD = length(vViewPosition);
  float bumpFade = 1.0 - smoothstep(14.0, 68.0, camD);
  float bumpH = fineAgg * 0.55 + wearG.r * 0.30 - seam * 0.26 - crack * 0.42;
  normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z * bumpFade * (1.0 - wetPuddle * 0.88));
}
`;

// Mode 4: Sports grounds & weathered paint markings (track, football turf, basketball/table-tennis courts, chalk/road lines)
// uWParams: (kind: 0=EPDM track, 1=football turf, 2=acrylic court, 3=weathered paint line; uvScale; wearAmt; scuffAmt)
// uWExtra:  (minRough, maxRough, bumpScale, extra)
const SPORT_WEATHER_GLSL = /* glsl */ `
{
  vec2 sp = vWPos.xz;
  float kind = uWParams.x;
  float uvScale = uWParams.y;
  #ifdef USE_MAP
    vec3 baseS = texture2D(map, sp * uvScale).rgb * diffuse;
    vec3 altS = texture2D(map, (sp.yx + vec2(4.7, 2.3)) * (uvScale * 0.58)).rgb * diffuse;
    float brk = texture2D(uWPatina, sp * 0.06).r;
    diffuseColor.rgb = mix(baseS, altS, 0.32 * brk);
  #endif

  float macro = texture2D(uWPatina, sp * 0.042 + vec2(0.21, 0.53)).r;
  float med = texture2D(uWPatina, sp * 0.19).g;
  vec3 wearS = pow(clamp(texture2D(uWWear, sp * 0.24).rgb, vec3(0.001), vec3(1.0)), vec3(0.45));
  float fine = pow(clamp(texture2D(uWWear, sp * 1.45).r, 0.001, 1.0), 0.45);
  vec3 soilS = texture2D(uWSoil, sp * 0.16).rgb;

  float camD = length(vViewPosition);
  float bumpFade = 1.0 - smoothstep(10.0, 48.0, camD);

  if (kind < 0.5) {
    // EPDM rubber athletics track: fine rubber crumb micro-grain + lane sun-fade + foot-scuff darkening
    float rubberNoise = texture2D(uWPatina, sp * 3.8).g;
    diffuseColor.rgb *= 0.90 + 0.16 * macro + 0.09 * (rubberNoise - 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.25, 0.20), smoothstep(0.48, 0.86, wearS.r) * 0.20 * uWParams.z);
    diffuseColor.rgb = mix(diffuseColor.rgb, soilS * 0.70, smoothstep(0.70, 0.95, med) * 0.10 * uWParams.w);
    float bumpH = rubberNoise * 0.65 + fine * 0.35;
    normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z * bumpFade);
  } else if (kind < 1.5) {
    // Football turf: velvety grass micro-tufts + organic soil/worn patches (penalty boxes & center play wear)
    float blade = texture2D(uWPatina, sp * 3.2).g;
    float wornPatch = smoothstep(0.58, 0.90, macro * 0.6 + wearS.r * 0.4) * uWParams.z;
    diffuseColor.rgb *= 0.88 + 0.20 * macro + 0.10 * (blade - 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, soilS * vec3(0.78, 0.74, 0.50), wornPatch * 0.30);
    float bumpH = blade * 0.65 + fine * 0.35;
    normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z * bumpFade);
  } else if (kind < 2.5) {
    // Outdoor basketball / table-tennis acrylic courts: crisp fine silica-sand grit, light scuffing & flat slab seams
    float grit = texture2D(uWPatina, sp * 4.2).g;
    vec2 jt = abs(fract(sp * 0.14) - 0.5);
    float seam = max(smoothstep(0.492, 0.499, jt.x), smoothstep(0.492, 0.499, jt.y));
    diffuseColor.rgb *= 0.90 + 0.16 * macro + 0.07 * (grit - 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.68, 0.66, 0.62), smoothstep(0.52, 0.88, wearS.r) * 0.16 * uWParams.z);
    diffuseColor.rgb *= 1.0 - seam * 0.12;
    float bumpH = grit * 0.65 + fine * 0.35 - seam * 0.18;
    normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z * bumpFade);
  } else {
    // Weathered chalk / road / court paint lines: slightly chipped, dusty, non-plastic matte
    float chip = smoothstep(0.56, 0.90, wearS.r * 0.6 + fine * 0.4) * uWParams.z;
    diffuseColor.rgb *= 0.88 + 0.14 * macro;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.56, 0.55, 0.52), chip * 0.34);
    float bumpH = fine * 0.65 + wearS.r * 0.35;
    normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z * bumpFade);
  }

  roughnessFactor = clamp(max(roughnessFactor, uWExtra.x) + (fine - 0.5) * 0.09, uWExtra.x, uWExtra.y);
  metalnessFactor = min(metalnessFactor, 0.04);
}
`;

// Mode 5: Roofs, PTFE tensioned canopies & weathered timber boardwalk/benches
// uWParams: (kind: 0=ribbed steel roof, 1=PTFE canopy, 2=timber planks; freq; wearAmt; dustAmt)
// uWExtra:  (minRough, maxRough, bumpScale, extra)
const ROOF_WEATHER_GLSL = /* glsl */ `
{
  vec3 wn = normalize(vWNorm);
  vec2 ruv = wTriplanarUV(vWPos, wn);
  float kind = uWParams.x;
  float macro = texture2D(uWPatina, ruv * 0.075).r;
  vec3 wearR = pow(clamp(texture2D(uWWear, ruv * 0.22).rgb, vec3(0.001), vec3(1.0)), vec3(0.45));
  float fine = pow(clamp(texture2D(uWWear, ruv * 1.1).r, 0.001, 1.0), 0.45);

  if (kind < 0.5) {
    // Standing-seam / corrugated blue-grey painted steel roofs (T1-T5 & E1-E5)
    float rib = sin(ruv.x * uWParams.y * 6.2831853);
    float ribSharp = smoothstep(0.65, 0.98, rib);
    float rust = smoothstep(0.58, 0.92, macro * 0.55 + wearR.r * 0.45) * uWParams.z;
    diffuseColor.rgb *= 0.84 + 0.18 * macro + 0.08 * rib;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.46, 0.39, 0.34), rust * 0.34);
    diffuseColor.rgb = mix(diffuseColor.rgb, wearR * vec3(0.75, 0.78, 0.80), uWParams.w * 0.18);
    float bumpH = rib * 0.38 + ribSharp * 0.25 + wearR.r * 0.22 + fine * 0.15;
    normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z);
  } else if (kind < 1.5) {
    // Grandstand tensioned PTFE fabric membrane: fine weave + dusty rain-stained valleys
    float weave = texture2D(uWPatina, ruv * 3.6).g;
    float rainDust = smoothstep(0.36, 0.82, macro * 0.6 + wearR.r * 0.4) * uWParams.w;
    diffuseColor.rgb *= 0.86 + 0.14 * macro;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.69, 0.67, 0.62), rainDust * 0.38);
    float bumpH = weave * 0.45 + fine * 0.35 + macro * 0.20;
    normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z);
  } else {
    // Weathered outdoor timber boardwalk planks & bench slats
    #ifdef USE_MAP
      diffuseColor.rgb = texture2D(map, ruv * 0.62).rgb * diffuse;
    #endif
    float plankCoord = fract(ruv.y * uWParams.y);
    float plankGap = smoothstep(0.44, 0.495, abs(plankCoord - 0.5));
    float plankId = floor(ruv.y * uWParams.y);
    float plankTint = fract(sin(plankId * 91.73) * 43758.5453);
    diffuseColor.rgb *= 0.78 + 0.24 * plankTint + 0.14 * (macro - 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.40, 0.36), smoothstep(0.42, 0.85, wearR.r) * 0.34 * uWParams.z);
    diffuseColor.rgb *= 1.0 - plankGap * 0.52;
    float bumpH = wearR.r * 0.45 + fine * 0.30 - plankGap * 0.65;
    normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z);
  }

  roughnessFactor = clamp(max(roughnessFactor, uWExtra.x) + (fine - 0.5) * 0.10, uWExtra.x, uWExtra.y);
  metalnessFactor = min(metalnessFactor, kind < 0.5 ? 0.24 : 0.04);
}
`;

// Mode 6: Weathered exterior metals (lampposts, mullions, handrails, fence bars, stanchions, trims)
// uWParams: (uvScale, oxidationAmt, dustAmt, dampAmt)
// uWExtra:  (minRough, maxRough, bumpScale, maxMetal)
const METAL_WEATHER_GLSL = /* glsl */ `
{
  vec3 wn = normalize(vWNorm);
  vec2 muv = wTriplanarUV(vWPos, wn);
  float macro = texture2D(uWPatina, muv * uWParams.x).r;
  float scuff = pow(clamp(texture2D(uWWear, muv * (uWParams.x * 0.65)).r, 0.001, 1.0), 0.45);
  float hAbove = vWPos.y - (${grade.toFixed(3)});
  float footGrime = (1.0 - smoothstep(0.0, 0.85, hAbove)) * uWParams.w;

  diffuseColor.rgb *= 0.84 + 0.22 * macro + 0.12 * (scuff - 0.5);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.34, 0.30), (uWParams.y * scuff + footGrime) * 0.34);
  diffuseColor.rgb *= 1.0 - footGrime * 0.22;

  roughnessFactor = clamp(max(roughnessFactor, uWExtra.x) + (0.5 - macro) * 0.14 + footGrime * 0.14, uWExtra.x, uWExtra.y);
  metalnessFactor = clamp(metalnessFactor * (1.0 - footGrime * 0.45), 0.05, uWExtra.w);

  float bumpH = macro * 0.55 + scuff * 0.45;
  normal = wPerturbNormal(normal, -vViewPosition, bumpH, uWExtra.z);
}
`;

// Mode 7: Campus & outer-verge meadows (runs on top of radiance.ts 'meadow' to add micro-bump, soil edges & strict matte floor)
const MEADOW_WEATHER_GLSL = /* glsl */ `
{
  vec2 mp = vWPos.xz;
  float mMacro = texture2D(uWPatina, mp * 0.025 + vec2(0.31, 0.47)).r;
  float mClump = texture2D(uWPatina, mp * 0.24).g;
  vec3 mSoil = texture2D(uWSoil, mp * 0.14).rgb;
  float mBlade = pow(clamp(texture2D(uWWear, mp * 1.15).r, 0.001, 1.0), 0.45);

  // Bare soil / fallen-leaf litter patches breaking up large green planes
  float bareDirt = smoothstep(0.60, 0.90, mMacro * 0.62 + mBlade * 0.38);
  diffuseColor.rgb = mix(diffuseColor.rgb, mSoil * vec3(0.72, 0.64, 0.46), bareDirt * 0.34);
  diffuseColor.rgb *= 0.90 + 0.18 * mClump;

  roughnessFactor = clamp(0.92 + (mBlade - 0.5) * 0.07, 0.91, 0.99);
  metalnessFactor = 0.0;

  float camD = length(vViewPosition);
  float bumpFade = 1.0 - smoothstep(10.0, 42.0, camD);
  float bumpH = mBlade * 0.65 + mClump * 0.35;
  normal = wPerturbNormal(normal, -vViewPosition, bumpH, 0.007 * bumpFade);
}
`;

function injectWeatheringShader(
  mat: T.MeshStandardMaterial,
  tex: ClassroomTextures,
  finishTag: string,
  fragSnippet: string,
  params: [number, number, number, number],
  extra: [number, number, number, number],
): T.MeshStandardMaterial {
  mat.userData.finish = finishTag;
  const uWParams = { value: new T.Vector4(...params) };
  const uWExtra = { value: new T.Vector4(...extra) };
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uWPatina = { value: tex.patinaNoise };
    shader.uniforms.uWWear = { value: tex.weathering };
    shader.uniforms.uWSoil = { value: tex.soil };
    shader.uniforms.uWParams = uWParams;
    shader.uniforms.uWExtra = uWExtra;

    shader.vertexShader =
      `varying vec3 vWPos;\nvarying vec3 vWNorm;\n` +
      shader.vertexShader.replace('#include <worldpos_vertex>', VERT_WORLD_INJECT);

    shader.fragmentShader =
      WEATHER_COMMON_GLSL +
      '\n' +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>\n${fragSnippet}`,
      );
  };
  return mat;
}

export interface WeatheredWallOptions {
  color: T.ColorRepresentation;
  pbr?: PBRSet;
  uvScale?: number;
  dampStrength?: number;
  streakStrength?: number;
  macroStrength?: number;
  storeyH?: number;
  minRough?: number;
  maxRough?: number;
  bumpScale?: number;
  normalScale?: number;
}

export function createWeatheredWallMaterial(
  tex: ClassroomTextures,
  opts: WeatheredWallOptions,
): T.MeshStandardMaterial {
  const pbr = opts.pbr ?? tex.exteriorPlaster;
  const ns = opts.normalScale ?? 0.56;
  const mat = new T.MeshStandardMaterial({
    color: opts.color,
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new T.Vector2(ns, ns),
    roughnessMap: pbr.roughnessMap,
    roughness: Math.max(opts.minRough ?? 0.88, 0.84),
    metalness: 0.0,
  });
  return injectWeatheringShader(
    mat,
    tex,
    'weathered-wall',
    WALL_WEATHER_GLSL,
    [
      opts.uvScale ?? 0.24,
      opts.dampStrength ?? 0.92,
      opts.streakStrength ?? 0.72,
      opts.macroStrength ?? 0.95,
    ],
    [
      opts.storeyH ?? 3.78,
      opts.minRough ?? 0.85,
      opts.maxRough ?? 0.98,
      opts.bumpScale ?? 0.022,
    ],
  );
}

export interface WeatheredConcreteOptions {
  color: T.ColorRepresentation;
  pbr?: PBRSet;
  uvScale?: number;
  dampStrength?: number;
  jointScale?: number;
  wearStrength?: number;
  minRough?: number;
  maxRough?: number;
  bumpScale?: number;
  grimeBias?: number;
  normalScale?: number;
}

export function createWeatheredConcreteMaterial(
  tex: ClassroomTextures,
  opts: WeatheredConcreteOptions,
): T.MeshStandardMaterial {
  const pbr = opts.pbr ?? tex.exteriorBaseConcrete;
  const ns = opts.normalScale ?? 0.58;
  const mat = new T.MeshStandardMaterial({
    color: opts.color,
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new T.Vector2(ns, ns),
    roughnessMap: pbr.roughnessMap,
    roughness: Math.max(opts.minRough ?? 0.88, 0.82),
    metalness: 0.02,
  });
  return injectWeatheringShader(
    mat,
    tex,
    'weathered-concrete',
    CONCRETE_WEATHER_GLSL,
    [
      opts.uvScale ?? 0.32,
      opts.dampStrength ?? 0.85,
      opts.jointScale ?? 0.45,
      opts.wearStrength ?? 0.95,
    ],
    [
      opts.minRough ?? 0.83,
      opts.maxRough ?? 0.97,
      opts.bumpScale ?? 0.026,
      opts.grimeBias ?? 0.35,
    ],
  );
}

export function createWeatheredGroundMaterial(
  tex: ClassroomTextures,
  kind: 'asphalt' | 'plaza' | 'sidewalk' | 'skywalk',
): T.MeshStandardMaterial {
  const isAsphalt = kind === 'asphalt';
  const pbr = isAsphalt ? tex.asphalt : tex.worn;
  const color =
    kind === 'asphalt'
      ? 0xdad8d2
      : kind === 'sidewalk'
        ? 0xd4cfc4
        : kind === 'skywalk'
          ? 0xd8d5cd
          : 0xd9d5cc;
  const mat = new T.MeshStandardMaterial({
    color,
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new T.Vector2(isAsphalt ? 0.56 : 0.60, isAsphalt ? 0.56 : 0.60),
    roughnessMap: pbr.roughnessMap,
    roughness: isAsphalt ? 0.86 : 0.88,
    metalness: 0.02,
  });
  const modeNum = isAsphalt ? 0 : kind === 'skywalk' ? 2 : 1;
  const jointFreq = kind === 'sidewalk' ? 0.85 : kind === 'skywalk' ? 0.42 : 0.46;
  return injectWeatheringShader(
    mat,
    tex,
    'ground',
    GROUND_WEATHER_GLSL,
    [modeNum, jointFreq, isAsphalt ? 0.92 : 0.5, isAsphalt ? 0.95 : 0.88],
    [isAsphalt ? 0.82 : 0.84, 0.96, isAsphalt ? 0.011 : 0.009, 0.0],
  );
}

export function createWeatheredSportMaterial(
  tex: ClassroomTextures,
  kind: 'track' | 'turf-light' | 'turf-dark' | 'court-teal' | 'court-apron' | 'table-blue' | 'line-white' | 'line-yellow',
): T.MeshStandardMaterial {
  const pbr =
    kind === 'track'
      ? tex.rubberTrack
      : kind === 'turf-light' || kind === 'turf-dark'
        ? tex.turf
        : tex.court;
  const colorMap: Record<typeof kind, number> = {
    track: 0xd06852,
    'turf-light': 0xd8e8cc,
    'turf-dark': 0xb7cda8,
    'court-teal': 0x458068,
    'court-apron': 0xb8684e,
    'table-blue': 0x2f5e84,
    'line-white': 0xe5e2d8,
    'line-yellow': 0xd5ad48,
  };
  const modeNum =
    kind === 'track'
      ? 0
      : kind === 'turf-light' || kind === 'turf-dark'
        ? 1
        : kind === 'line-white' || kind === 'line-yellow'
          ? 3
          : 2;
  const minRough = kind === 'table-blue' ? 0.72 : kind === 'turf-light' || kind === 'turf-dark' ? 0.90 : 0.85;
  const uvScale = kind === 'track' ? 0.65 : kind === 'turf-light' || kind === 'turf-dark' ? 0.35 : 0.52;
  const bumpScale = kind === 'line-white' || kind === 'line-yellow' ? 0.004 : kind === 'table-blue' ? 0.004 : 0.006;
  const mat = new T.MeshStandardMaterial({
    color: colorMap[kind],
    map: modeNum === 3 ? undefined : pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new T.Vector2(modeNum === 3 ? 0.22 : 0.36, modeNum === 3 ? 0.22 : 0.36),
    roughnessMap: pbr.roughnessMap,
    roughness: Math.max(minRough, 0.82),
    metalness: 0.01,
  });
  return injectWeatheringShader(
    mat,
    tex,
    'weathered-sport',
    SPORT_WEATHER_GLSL,
    [modeNum, uvScale, 0.92, 0.85],
    [minRough, 0.98, bumpScale, 0.0],
  );
}

export function createWeatheredRoofMaterial(
  tex: ClassroomTextures,
  kind: 'steel-roof' | 'canopy' | 'wood-deck',
  colorOverride?: T.ColorRepresentation,
): T.MeshStandardMaterial {
  if (kind === 'wood-deck') {
    const mat = new T.MeshStandardMaterial({
      color: colorOverride ?? 0x9b7e62,
      map: tex.doorWood.map,
      normalMap: tex.doorWood.normalMap,
      normalScale: new T.Vector2(0.65, 0.65),
      roughnessMap: tex.doorWood.roughnessMap,
      roughness: 0.86,
      metalness: 0.02,
    });
    return injectWeatheringShader(
      mat,
      tex,
      'weathered-roof',
      ROOF_WEATHER_GLSL,
      [2, 4.2, 0.9, 0.65],
      [0.80, 0.95, 0.032, 0.0],
    );
  }
  if (kind === 'canopy') {
    const mat = new T.MeshStandardMaterial({
      color: colorOverride ?? 0xe8e5dc,
      map: tex.exteriorPlaster.map,
      normalMap: tex.exteriorPlaster.normalMap,
      normalScale: new T.Vector2(0.28, 0.28),
      roughnessMap: tex.exteriorPlaster.roughnessMap,
      roughness: 0.86,
      metalness: 0.02,
      side: T.DoubleSide,
    });
    return injectWeatheringShader(
      mat,
      tex,
      'weathered-roof',
      ROOF_WEATHER_GLSL,
      [1, 1.0, 0.72, 0.88],
      [0.80, 0.95, 0.022, 0.0],
    );
  }
  // Ribbed painted steel roof (T1-T5 & E1-E5)
  const mat = new T.MeshStandardMaterial({
    color: colorOverride ?? 0x526578,
    map: tex.paintedMetal.map,
    normalMap: tex.paintedMetal.normalMap,
    normalScale: new T.Vector2(0.42, 0.42),
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.78,
    metalness: 0.18,
  });
  return injectWeatheringShader(
    mat,
    tex,
    'weathered-roof',
    ROOF_WEATHER_GLSL,
    [0, 2.2, 0.85, 0.78],
    [0.72, 0.92, 0.014, 0.0],
  );
}

export function createWeatheredMetalMaterial(
  tex: ClassroomTextures,
  color: T.ColorRepresentation,
  opts?: {
    roughness?: number;
    metalness?: number;
    useBluePlate?: boolean;
    bumpScale?: number;
    uvScale?: number;
  },
): T.MeshStandardMaterial {
  const pbr = opts?.useBluePlate ? tex.paintedMetal : tex.lecternMetal;
  const r = Math.max(opts?.roughness ?? 0.62, 0.48);
  const m = Math.min(opts?.metalness ?? 0.34, 0.55);
  const mat = new T.MeshStandardMaterial({
    color,
    normalMap: pbr.normalMap,
    normalScale: new T.Vector2(0.36, 0.36),
    roughnessMap: pbr.roughnessMap,
    roughness: r,
    metalness: m,
  });
  return injectWeatheringShader(
    mat,
    tex,
    'weathered-metal',
    METAL_WEATHER_GLSL,
    [opts?.uvScale ?? 0.85, 0.75, 0.65, 0.82],
    [Math.max(r - 0.08, 0.46), Math.min(r + 0.24, 0.88), opts?.bumpScale ?? 0.015, Math.max(m, 0.18)],
  );
}

export function createWeatheredLawnMaterial(tex: ClassroomTextures): T.MeshStandardMaterial {
  const mat = new T.MeshStandardMaterial({
    map: tex.lawn.map,
    normalMap: tex.lawn.normalMap,
    normalScale: new T.Vector2(0.32, 0.32),
    roughnessMap: tex.lawn.roughnessMap,
    roughness: 0.95,
    metalness: 0.0,
  });
  return injectWeatheringShader(
    mat,
    tex,
    'meadow',
    MEADOW_WEATHER_GLSL,
    [1, 1, 1, 1],
    [0.91, 0.99, 0.007, 0],
  );
}

export interface CampusWeatheredPalette {
  // Architectural walls
  wallStucco: T.MeshStandardMaterial;
  wallWarmStone: T.MeshStandardMaterial;
  wallDorm: T.MeshStandardMaterial;
  wallCanteen: T.MeshStandardMaterial;
  wallCanteenBand: T.MeshStandardMaterial;
  wallGateRed: T.MeshStandardMaterial;
  wallDampBase: T.MeshStandardMaterial;
  // Concrete, coping, stone, masonry
  coping: T.MeshStandardMaterial;
  slate: T.MeshStandardMaterial;
  pale: T.MeshStandardMaterial;
  rock: T.MeshStandardMaterial;
  cement: T.MeshStandardMaterial;
  cementEdge: T.MeshStandardMaterial;
  stone: T.MeshStandardMaterial;
  // Grounds & roads
  asphalt: T.MeshStandardMaterial;
  paving: T.MeshStandardMaterial;
  sidewalk: T.MeshStandardMaterial;
  skywalkFloor: T.MeshStandardMaterial;
  gravel: T.MeshStandardMaterial;
  lawn: T.MeshStandardMaterial;
  // Sports & markings
  trackRed: T.MeshStandardMaterial;
  turfLight: T.MeshStandardMaterial;
  turfDark: T.MeshStandardMaterial;
  courtTeal: T.MeshStandardMaterial;
  courtApron: T.MeshStandardMaterial;
  tableBlue: T.MeshStandardMaterial;
  lineWhite: T.MeshStandardMaterial;
  lineYellow: T.MeshStandardMaterial;
  // Roofs, canopies & wood
  steelRoof: T.MeshStandardMaterial;
  dormRoof: T.MeshStandardMaterial;
  canopyWhite: T.MeshStandardMaterial;
  woodDeck: T.MeshStandardMaterial;
  // Metals & trims
  bronze: T.MeshStandardMaterial;
  mullion: T.MeshStandardMaterial;
  trim: T.MeshStandardMaterial;
  frameBlue: T.MeshStandardMaterial;
  fenceIron: T.MeshStandardMaterial;
  // Fabric / special
  flagRed: T.MeshStandardMaterial;
  solarBlue: T.MeshStandardMaterial;
  glass: T.MeshStandardMaterial;
  officeFloorTile: T.MeshStandardMaterial;
}

const paletteCache = new WeakMap<ClassroomTextures, CampusWeatheredPalette>();

/**
 * Returns a cached, globally shared palette of weathered PBR materials for a given texture set.
 * Sharing these instances across campus.ts, campusLandmarks3d.ts, teachingBuildings.ts, architecture.ts
 * and exterior.ts keeps draw calls minimal while eliminating smooth plastic blocks campus-wide.
 */
export function getCampusWeatheredPalette(tex: ClassroomTextures): CampusWeatheredPalette {
  const existing = paletteCache.get(tex);
  if (existing) return existing;

  const wallStucco = createWeatheredWallMaterial(tex, {
    color: 0xd8d3c8,
    pbr: tex.exteriorPlaster,
    uvScale: 0.24,
    dampStrength: 0.98,
    streakStrength: 0.96,
    macroStrength: 0.95,
    storeyH: 3.78,
    minRough: 0.87,
    maxRough: 0.98,
    bumpScale: 0.012,
  });

  const wallWarmStone = createWeatheredWallMaterial(tex, {
    color: 0xd6cebf,
    pbr: tex.beigeWall,
    uvScale: 0.28,
    dampStrength: 0.94,
    streakStrength: 0.86,
    macroStrength: 0.94,
    storeyH: 3.7,
    minRough: 0.87,
    maxRough: 0.98,
    bumpScale: 0.013,
    normalScale: 0.58,
  });

  const wallDorm = createWeatheredWallMaterial(tex, {
    color: 0xd6d2c8,
    pbr: tex.exteriorPlaster,
    uvScale: 0.25,
    dampStrength: 0.98,
    streakStrength: 0.92,
    macroStrength: 0.94,
    storeyH: 3.35,
    minRough: 0.87,
    maxRough: 0.98,
    bumpScale: 0.012,
  });

  const wallCanteen = createWeatheredWallMaterial(tex, {
    color: 0xd4dce2,
    pbr: tex.exteriorPlaster,
    uvScale: 0.24,
    dampStrength: 0.92,
    streakStrength: 0.8,
    macroStrength: 0.9,
    storeyH: 3.8,
    minRough: 0.85,
    maxRough: 0.98,
    bumpScale: 0.009,
  });

  const wallCanteenBand = createWeatheredWallMaterial(tex, {
    color: 0x527794,
    pbr: tex.beigeWall,
    uvScale: 0.3,
    dampStrength: 0.72,
    streakStrength: 0.78,
    macroStrength: 0.85,
    storeyH: 3.8,
    minRough: 0.80,
    maxRough: 0.95,
    bumpScale: 0.009,
  });

  const wallGateRed = createWeatheredWallMaterial(tex, {
    color: 0xa44233,
    pbr: tex.beigeWall,
    uvScale: 0.34,
    dampStrength: 0.9,
    streakStrength: 0.74,
    macroStrength: 0.9,
    storeyH: 3.6,
    minRough: 0.84,
    maxRough: 0.96,
    bumpScale: 0.011,
    normalScale: 0.58,
  });

  const wallDampBase = createWeatheredConcreteMaterial(tex, {
    color: 0xc5c0b6,
    pbr: tex.exteriorBaseConcrete,
    uvScale: 0.34,
    dampStrength: 1.1,
    jointScale: 0.38,
    wearStrength: 1.0,
    minRough: 0.86,
    maxRough: 0.98,
    bumpScale: 0.012,
    grimeBias: 0.52,
    normalScale: 0.58,
  });

  const coping = createWeatheredConcreteMaterial(tex, {
    color: 0xd0cdc4,
    pbr: tex.exteriorBaseConcrete,
    uvScale: 0.36,
    dampStrength: 0.68,
    jointScale: 0.35,
    wearStrength: 0.85,
    minRough: 0.84,
    maxRough: 0.97,
    bumpScale: 0.009,
    grimeBias: 0.28,
  });

  const slate = createWeatheredConcreteMaterial(tex, {
    color: 0x616362,
    pbr: tex.exteriorBaseConcrete,
    uvScale: 0.4,
    dampStrength: 0.8,
    jointScale: 0.42,
    wearStrength: 0.9,
    minRough: 0.82,
    maxRough: 0.96,
    bumpScale: 0.011,
    grimeBias: 0.4,
  });

  const pale = createWeatheredConcreteMaterial(tex, {
    color: 0xbcbab0,
    pbr: tex.beigeWall,
    uvScale: 0.35,
    dampStrength: 0.78,
    jointScale: 0.0,
    wearStrength: 0.90,
    minRough: 0.85,
    maxRough: 0.97,
    bumpScale: 0.011,
    grimeBias: 0.30,
  });

  const rock = createWeatheredConcreteMaterial(tex, {
    color: 0xcbc6bb,
    pbr: tex.exteriorBaseConcrete,
    uvScale: 0.38,
    dampStrength: 0.9,
    jointScale: 0.5,
    wearStrength: 0.96,
    minRough: 0.86,
    maxRough: 0.98,
    bumpScale: 0.012,
    grimeBias: 0.42,
    normalScale: 0.58,
  });

  const cement = createWeatheredConcreteMaterial(tex, {
    color: 0xd1cec4,
    pbr: tex.worn,
    uvScale: 0.32,
    dampStrength: 0.65,
    jointScale: 0.32,
    wearStrength: 0.82,
    minRough: 0.85,
    maxRough: 0.97,
    bumpScale: 0.008,
    grimeBias: 0.25,
  });

  const cementEdge = createWeatheredConcreteMaterial(tex, {
    color: 0xaea99f,
    pbr: tex.exteriorBaseConcrete,
    uvScale: 0.42,
    dampStrength: 0.75,
    jointScale: 0.55,
    wearStrength: 0.9,
    minRough: 0.85,
    maxRough: 0.97,
    bumpScale: 0.01,
    grimeBias: 0.36,
  });

  const stone = createWeatheredConcreteMaterial(tex, {
    color: 0x6c6963,
    pbr: tex.exteriorBaseConcrete,
    uvScale: 0.46,
    dampStrength: 0.82,
    jointScale: 0.55,
    wearStrength: 0.92,
    minRough: 0.84,
    maxRough: 0.97,
    bumpScale: 0.011,
    grimeBias: 0.4,
  });

  const gravel = new T.MeshStandardMaterial({
    map: tex.soil,
    normalMap: tex.exteriorBaseConcrete.normalMap,
    normalScale: new T.Vector2(0.75, 0.75),
    roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
    color: 0x867d62,
    roughness: 0.96,
    metalness: 0.0,
  });

  const flagRed = new T.MeshStandardMaterial({
    color: 0xb82e26,
    normalMap: tex.exteriorPlaster.normalMap,
    normalScale: new T.Vector2(0.24, 0.24),
    roughness: 0.92,
    metalness: 0.0,
    side: T.DoubleSide,
  });

  const solarBlue = new T.MeshStandardMaterial({
    color: 0x1e3550,
    normalMap: tex.paintedMetal.normalMap,
    normalScale: new T.Vector2(0.22, 0.22),
    roughnessMap: tex.paintedMetal.roughnessMap,
    roughness: 0.34,
    metalness: 0.45,
  });

  const glass = new T.MeshStandardMaterial({
    color: 0x3b4d5a,
    roughness: 0.18,
    metalness: 0.36,
  });
  glass.userData.finish = 'pane';
  glass.onBeforeCompile = (shader) => {
    shader.uniforms.uGPatina = { value: tex.patinaNoise };
    shader.uniforms.uGWear = { value: tex.weathering };
    shader.vertexShader =
      `varying vec3 vGWPos;\nvarying vec3 vGWNorm;\n` +
      shader.vertexShader.replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
         vec4 gwSurf = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           gwSurf = instanceMatrix * gwSurf;
         #endif
         vGWPos = (modelMatrix * gwSurf).xyz;
         vGWNorm = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader =
      `varying vec3 vGWPos;\nvarying vec3 vGWNorm;\nuniform sampler2D uGPatina;\nuniform sampler2D uGWear;\n` +
      shader.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         {
           vec3 gwn = abs(normalize(vGWNorm));
           if (gwn.y < 0.55) {
             vec2 guv = gwn.x > 0.6 ? vec2(vGWPos.z, vGWPos.y) : vec2(vGWPos.x, vGWPos.y);
             vec2 paneCell = floor(guv * vec2(1.05, 0.55));
             float bayShade = fract(sin(dot(paneCell, vec2(19.7, 43.3))) * 43758.5453);
             vec2 mf = abs(fract(guv * vec2(1.05, 0.55)) - 0.5);
             float vBar = smoothstep(0.455, 0.482, mf.x);
             float hBar = smoothstep(0.445, 0.478, mf.y);
             float mullionMask = max(vBar, hBar);
             float glassDust = texture2D(uGWear, guv * 0.45).r;
             diffuseColor.rgb *= 0.72 + 0.48 * bayShade + 0.20 * glassDust;
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.26, 0.28), mullionMask * 0.88);
             roughnessFactor = mix(clamp(0.16 + (1.0 - glassDust) * 0.12, 0.14, 0.34), 0.68, mullionMask);
             metalnessFactor = mix(metalnessFactor, 0.28, mullionMask);
           }
         }`,
      );
  };

  const officeFloorTile = new T.MeshStandardMaterial({
    color: 0xe2ddd2,
    map: tex.officeTile.map,
    normalMap: tex.officeTile.normalMap,
    normalScale: new T.Vector2(0.5, 0.5),
    roughnessMap: tex.officeTile.roughnessMap,
    roughness: 0.68,
    metalness: 0.02,
  });

  const palette: CampusWeatheredPalette = {
    wallStucco,
    wallWarmStone,
    wallDorm,
    wallCanteen,
    wallCanteenBand,
    wallGateRed,
    wallDampBase,
    coping,
    slate,
    pale,
    rock,
    cement,
    cementEdge,
    stone,
    asphalt: createWeatheredGroundMaterial(tex, 'asphalt'),
    paving: createWeatheredGroundMaterial(tex, 'plaza'),
    sidewalk: createWeatheredGroundMaterial(tex, 'sidewalk'),
    skywalkFloor: createWeatheredGroundMaterial(tex, 'skywalk'),
    gravel,
    lawn: createWeatheredLawnMaterial(tex),
    trackRed: createWeatheredSportMaterial(tex, 'track'),
    turfLight: createWeatheredSportMaterial(tex, 'turf-light'),
    turfDark: createWeatheredSportMaterial(tex, 'turf-dark'),
    courtTeal: createWeatheredSportMaterial(tex, 'court-teal'),
    courtApron: createWeatheredSportMaterial(tex, 'court-apron'),
    tableBlue: createWeatheredSportMaterial(tex, 'table-blue'),
    lineWhite: createWeatheredSportMaterial(tex, 'line-white'),
    lineYellow: createWeatheredSportMaterial(tex, 'line-yellow'),
    steelRoof: createWeatheredRoofMaterial(tex, 'steel-roof', 0x516478),
    dormRoof: createWeatheredRoofMaterial(tex, 'steel-roof', 0x526273),
    canopyWhite: createWeatheredRoofMaterial(tex, 'canopy', 0xe8e4da),
    woodDeck: createWeatheredRoofMaterial(tex, 'wood-deck', 0x997c60),
    bronze: createWeatheredMetalMaterial(tex, 0x525453, { roughness: 0.62, metalness: 0.36 }),
    mullion: createWeatheredMetalMaterial(tex, 0x6f7476, { roughness: 0.56, metalness: 0.38 }),
    trim: createWeatheredMetalMaterial(tex, 0xcacbc6, { roughness: 0.60, metalness: 0.28 }),
    frameBlue: createWeatheredMetalMaterial(tex, 0x22517d, { roughness: 0.66, metalness: 0.14, useBluePlate: true }),
    fenceIron: createWeatheredMetalMaterial(tex, 0x3b4045, { roughness: 0.66, metalness: 0.38 }),
    flagRed,
    solarBlue,
    glass,
    officeFloorTile,
  };

  paletteCache.set(tex, palette);
  return palette;
}

const Z_VERT_WORLD_INJECT = /* glsl */ `
#include <worldpos_vertex>
vec4 zSurf = vec4(transformed, 1.0);
vec3 zObjN = objectNormal;
#ifdef USE_INSTANCING
  zSurf = instanceMatrix * zSurf;
  zObjN = mat3(instanceMatrix) * zObjN;
#endif
vZPos = (modelMatrix * zSurf).xyz;
vZNorm = normalize(mat3(modelMatrix) * zObjN);
`;

const Z_COMMON_GLSL = /* glsl */ `
varying vec3 vZPos;
varying vec3 vZNorm;
uniform sampler2D uZPatina;
uniform sampler2D uZWear;
uniform sampler2D uZSoil;

vec2 zTriplanarUV(vec3 p, vec3 n) {
  vec3 an = abs(n);
  if (an.y > 0.65) return p.xz;
  return an.x > 0.6 ? vec2(p.z, p.y) : vec2(p.x, p.y);
}

vec3 zPerturbNormal(vec3 N, vec3 viewPos, float h, float scale) {
  vec3 dPosX = dFdx(viewPos);
  vec3 dPosY = dFdy(viewPos);
  vec3 r1 = cross(dPosY, N);
  vec3 r2 = cross(N, dPosX);
  float det = dot(dPosX, r1);
  if (abs(det) < 1e-7) return N;
  float dBx = dFdx(h);
  float dBy = dFdy(h);
  vec3 surfGrad = sign(det) * (dBx * r1 + dBy * r2);
  return normalize(abs(det) * N - scale * surfGrad);
}
`;

const refinedMaterials = new WeakSet<T.Material>();

/**
 * Upgrades zone-specific and teaching-building materials in-place prior to `batchStaticGroup`
 * and `injectClassroomRadiance`:
 * - Fixes `#011` corridor pillars blowing out pure white with zero light/shadow contrast
 * - Upgrades `#011` corridor floor to crisp medium-tone speckled mineral terrazzo
 * - Replaces blurry low-freq concrete smears on `#017` walkway with fine-grained pitted concrete & soot stipple
 * - Upgrades `#078` & `#042` herringbone brick pavers with per-brick hue/weathering variation
 */
export function refineCampusZoneMaterials(
  teachingGroup: T.Object3D,
  siteGroup: T.Object3D,
  tex: ClassroomTextures,
): void {
  const processObj = (root: T.Object3D) => {
    root.traverse((obj) => {
      if (!(obj instanceof T.Mesh)) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!(m instanceof T.MeshStandardMaterial) || refinedMaterials.has(m)) continue;
        refinedMaterials.add(m);
        const finish = (m.userData.finish as string | undefined) ?? '';

        if (finish === 'corridor-plaster') {
          // Root fix for #011 pillars: crisp sunlit/shadowed off-white plaster (0.74-0.80) + clear fine dirt streaks & floor scuffs
          m.color.setHex(0xe2dcd0);
          m.normalMap = tex.exteriorPlaster.normalMap ?? null;
          m.normalScale.set(0.48, 0.48);
          m.roughness = 0.89;
          m.metalness = 0.0;
          m.onBeforeCompile = (shader) => {
            shader.uniforms.uZPatina = { value: tex.patinaNoise };
            shader.uniforms.uZWear = { value: tex.weathering };
            shader.uniforms.uZSoil = { value: tex.soil };
            shader.vertexShader =
              `varying vec3 vZPos;\nvarying vec3 vZNorm;\n` +
              shader.vertexShader.replace('#include <worldpos_vertex>', Z_VERT_WORLD_INJECT);
            shader.fragmentShader =
              Z_COMMON_GLSL +
              '\n' +
              shader.fragmentShader
                .replace(
                  '#include <map_fragment>',
                  `vec3 wnC = normalize(vZNorm);
                   vec2 cuv = zTriplanarUV(vZPos, wnC);
                   vec3 cTex = texture2D(map, cuv * 0.38).rgb * diffuse;
                   float cPat = texture2D(uZPatina, cuv * 0.18).r;
                   float cFine = texture2D(uZPatina, cuv * 4.8).g;
                   float cWear = pow(clamp(texture2D(uZWear, cuv * 0.85).r, 0.001, 1.0), 0.45);
                   float localFloorY = mod(max(vZPos.y - (${grade.toFixed(3)}), 0.0), 3.78);
                   float footScuff = 1.0 - smoothstep(0.06, 0.62, localFloorY);
                   float topEdge = smoothstep(3.10, 3.72, localFloorY);
                   float streak = smoothstep(0.44, 0.84, texture2D(uZPatina, vec2(cuv.x * 1.15, cuv.y * 0.14)).r) * (1.0 - abs(wnC.y));
                   float gritDot = smoothstep(0.58, 0.88, cFine) * (0.45 + 0.55 * cPat);
                   diffuseColor.rgb = cTex * (0.96 + (cPat - 0.5) * 0.12 + (cFine - 0.5) * 0.14 + (cWear - 0.5) * 0.16);
                   diffuseColor.rgb *= 1.0 - footScuff * 0.16 - topEdge * 0.09 - streak * 0.14 - gritDot * 0.11;`,
                )
                .replace(
                  '#include <normal_fragment_maps>',
                  `#include <normal_fragment_maps>
                   {
                     vec3 wnB = normalize(vZNorm);
                     vec2 buv = zTriplanarUV(vZPos, wnB);
                     float microH = texture2D(uZPatina, buv * 4.8).g * 0.6 + pow(clamp(texture2D(uZWear, buv * 2.8).r, 0.001, 1.0), 0.45) * 0.4;
                     float localFY = mod(max(vZPos.y - (${grade.toFixed(3)}), 0.0), 3.78);
                     float scuffR = 1.0 - smoothstep(0.06, 0.62, localFY);
                     roughnessFactor = clamp(0.85 + (microH - 0.5) * 0.10 + scuffR * 0.05, 0.80, 0.96);
                     float camD = length(vViewPosition);
                     normal = zPerturbNormal(normal, -vViewPosition, microH, 0.013 * (1.0 - smoothstep(10.0, 48.0, camD)));
                   }`,
                )
                .replace(
                  '#include <lights_fragment_end>',
                  `#include <lights_fragment_end>
                   // Sculpted sunset light vs cool shade across T1 4F south corridor pillar faces (#011)
                   float t1SouthCorr = step(3.6, vZPos.x) * step(vZPos.x, 7.6) * step(-24.0, vZPos.z) * step(vZPos.z, 72.0);
                   float sunsetGate = smoothstep(0.18, 0.62, uDusk) * uSunVisible * (1.0 - 0.85 * uOvercast) * t1SouthCorr;
                   if (sunsetGate > 0.01) {
                     vec3 wnP = normalize(vZNorm);
                     float localFY = mod(max(vZPos.y - (${grade.toFixed(3)}), 0.0), 3.78);
                     float aboveParapet = smoothstep(0.72, 1.48, localFY);
                     float sunFace = max(0.0, wnP.x * 0.72 + wnP.z * 0.62 + wnP.y * 0.14);
                     float shadeFace = max(0.0, -wnP.x * 0.85 - wnP.z * 0.30);
                     float isCeiling = smoothstep(-0.25, -0.92, wnP.y);
                     vec3 goldSun = vec3(1.0, 0.80, 0.50);
                     reflectedLight.directDiffuse += diffuseColor.rgb * goldSun * (sunFace * (0.34 + 0.42 * aboveParapet) + isCeiling * 0.14) * sunsetGate;
                     reflectedLight.indirectDiffuse *= mix(vec3(0.84, 0.88, 0.98), vec3(1.14, 1.04, 0.90), clamp(sunFace + isCeiling * 0.45 - shadeFace * 0.40, 0.0, 1.0) * sunsetGate);
                   }`,
                );
            m.customProgramCacheKey = () => 'refined-corridor-plaster-v3';
          };
          m.needsUpdate = true;
        } else if (finish === 'teaching-white-tile') {
          m.color.setHex(0xd4d0c6);
          m.roughness = 0.30;
          m.onBeforeCompile = (shader) => {
            shader.uniforms.uZPatina = { value: tex.patinaNoise };
            shader.uniforms.uZWear = { value: tex.weathering };
            shader.uniforms.uZSoil = { value: tex.soil };
            shader.vertexShader =
              `varying vec3 vZPos;\nvarying vec3 vZNorm;\n` +
              shader.vertexShader.replace('#include <worldpos_vertex>', Z_VERT_WORLD_INJECT);
            shader.fragmentShader =
              Z_COMMON_GLSL +
              '\n' +
              shader.fragmentShader
                .replace(
                  '#include <map_fragment>',
                  `vec3 wnT = abs(normalize(vZNorm));
                   vec2 tuv = wnT.y > 0.65 ? vZPos.xz : (wnT.x > 0.6 ? vec2(vZPos.z, vZPos.y) : vec2(vZPos.x, vZPos.y));
                   vec4 sampledDiffuseColor = texture2D(map, tuv * vec2(0.75, 0.95));
                   float localFloorY = mod(max(vZPos.y - (${grade.toFixed(3)}), 0.0), 3.78);
                   float kickDust = 1.0 - smoothstep(0.02, 0.24, localFloorY);
                   float tileWear = texture2D(uZPatina, tuv * 0.38).r;
                   sampledDiffuseColor.rgb *= (0.93 + 0.12 * tileWear) * (1.0 - kickDust * 0.22);
                   diffuseColor *= sampledDiffuseColor;`,
                )
                .replace(
                  '#include <lights_fragment_end>',
                  `#include <lights_fragment_end>
                   float t1SouthCorr = step(3.6, vZPos.x) * step(vZPos.x, 7.6) * step(-24.0, vZPos.z) * step(vZPos.z, 72.0);
                   float sunsetGate = smoothstep(0.18, 0.62, uDusk) * uSunVisible * (1.0 - 0.85 * uOvercast) * t1SouthCorr;
                   if (sunsetGate > 0.01) {
                     vec3 wnP = normalize(vZNorm);
                     float colSlot = fract((vZPos.z - (7.25 - vZPos.x) * 0.42 + 19.24) / 4.84);
                     float bayBeam = smoothstep(0.06, 0.14, colSlot) * (1.0 - smoothstep(0.84, 0.94, colSlot));
                     float southFace = max(0.0, wnP.x * 0.78 + wnP.z * 0.45);
                     reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.78, 0.46) * (southFace * bayBeam * 0.58) * sunsetGate;
                     reflectedLight.indirectDiffuse *= mix(vec3(0.80, 0.83, 0.90), vec3(1.04, 0.96, 0.86), southFace * sunsetGate);
                   }`,
                );
            m.customProgramCacheKey = () => 'refined-white-tile';
          };
          m.needsUpdate = true;
        } else if (finish === 'corridor-terrazzo') {
          m.color.setHex(0x9a9488);
          m.map = tex.terrazzoAggregate.map;
          m.normalMap = tex.terrazzoAggregate.normalMap ?? null;
          m.normalScale.set(0.28, 0.28);
          m.roughnessMap = tex.terrazzoAggregate.roughnessMap ?? null;
          m.roughness = 0.42;
          if (m instanceof T.MeshPhysicalMaterial) {
            m.clearcoat = 0.46;
            m.clearcoatRoughness = 0.24;
          }
          m.onBeforeCompile = (shader) => {
            shader.uniforms.uZPatina = { value: tex.patinaNoise };
            shader.uniforms.uZWear = { value: tex.weathering };
            shader.uniforms.uZSoil = { value: tex.soil };
            shader.vertexShader =
              `varying vec3 vZPos;\nvarying vec3 vZNorm;\n` +
              shader.vertexShader.replace('#include <worldpos_vertex>', Z_VERT_WORLD_INJECT);
            shader.fragmentShader =
              Z_COMMON_GLSL +
              '\n' +
              shader.fragmentShader
                .replace(
                  '#include <map_fragment>',
                  `vec2 fst = vZPos.xz;
                   vec3 tCol = texture2D(map, fst * 0.62).rgb * diffuse;
                   float tWear = texture2D(uZPatina, fst * 0.28).r;
                   float chipA = texture2D(uZPatina, fst * 4.8).g;
                   float chipB = texture2D(uZWear, fst * 2.4 + 0.19).r;
                   float darkFleck = smoothstep(0.58, 0.88, chipA) * (0.4 + 0.6 * smoothstep(0.35, 0.85, chipB));
                   float paleFleck = smoothstep(0.62, 0.90, 1.0 - chipA) * smoothstep(0.42, 0.82, chipB);
                   // 1.20m brass/mortar terrazzo divider grid matching #011
                   vec2 tGrid = fst / 1.20;
                   vec2 gDist = 0.5 - abs(fract(tGrid) - 0.5);
                   vec2 gw = min(fwidth(tGrid), vec2(0.16));
                   vec2 gStrip = 1.0 - smoothstep(vec2(0.002) - gw * 0.5, vec2(0.006) + gw * 0.5, gDist);
                   float seam = max(gStrip.x, gStrip.y);
                   vec3 stone = tCol * (0.88 + 0.16 * tWear);
                   stone = mix(stone, stone * 0.42, darkFleck * 0.72);
                   stone = mix(stone, stone * 1.38 + vec3(0.06), paleFleck * 0.55);
                   diffuseColor.rgb = mix(stone, vec3(0.24, 0.22, 0.19), seam * 0.72);`,
                )
                .replace(
                  '#include <roughnessmap_fragment>',
                  `#include <roughnessmap_fragment>
                   float wearR = texture2D(uZPatina, vZPos.xz * 0.35).r;
                   roughnessFactor = clamp(roughnessFactor * 0.88 + (0.5 - wearR) * 0.14, 0.22, 0.52);`,
                )
                .replace(
                  '#include <lights_fragment_end>',
                  `#include <lights_fragment_end>
                   float t1SouthCorr = step(3.6, vZPos.x) * step(vZPos.x, 7.6) * step(-24.0, vZPos.z) * step(vZPos.z, 72.0);
                   float sunsetGate = smoothstep(0.18, 0.62, uDusk) * uSunVisible * (1.0 - 0.85 * uOvercast) * t1SouthCorr;
                   if (sunsetGate > 0.01) {
                     float colSlot = fract((vZPos.z - (7.25 - vZPos.x) * 0.42 + 19.24) / 4.84);
                     float bayBeam = smoothstep(0.08, 0.18, colSlot) * (1.0 - smoothstep(0.82, 0.92, colSlot));
                     float floorStrip = smoothstep(4.2, 5.4, vZPos.x) * (1.0 - smoothstep(6.8, 7.25, vZPos.x));
                     float sunPatch = bayBeam * floorStrip;
                     vec3 Vc = normalize(cameraPosition - vZPos);
                     float fres = pow(1.0 - max(Vc.y, 0.0), 3.0);
                     float rightBand = smoothstep(4.4, 6.4, vZPos.x);
                     vec3 goldSheen = mix(vec3(0.95, 0.76, 0.48), vec3(1.0, 0.86, 0.54), sunPatch);
                     reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.74, 0.42) * (sunPatch * 0.16 + 0.02) * sunsetGate;
                     reflectedLight.directSpecular += goldSheen * (0.20 + 0.52 * sunPatch) * (0.30 + 0.70 * fres) * (0.48 + 0.52 * rightBand) * sunsetGate;
                   }`,
                );
            m.customProgramCacheKey = () => 'refined-corridor-terrazzo-v3';
          };
          m.needsUpdate = true;
        } else if (finish === 'pond-dirty-concrete' || finish === 'pond-soot-coping') {
          // #017 fine-grained pitted concrete & crisp soot stippling (eliminates blurry low-freq smears)
          const isSoot = finish === 'pond-soot-coping';
          m.color.setHex(isSoot ? 0xc4c5c0 : 0xd2d0c8);
          m.map = tex.fineConcrete.map;
          m.bumpMap = null;
          m.normalMap = tex.fineConcrete.normalMap ?? null;
          m.normalScale.set(isSoot ? 0.86 : 0.70, isSoot ? 0.86 : 0.70);
          m.roughnessMap = tex.fineConcrete.roughnessMap ?? null;
          m.roughness = isSoot ? 0.93 : 0.90;
          m.onBeforeCompile = (shader) => {
            shader.uniforms.uZPatina = { value: tex.patinaNoise };
            shader.uniforms.uZWear = { value: tex.weathering };
            shader.uniforms.uZSoil = { value: tex.soil };
            shader.vertexShader =
              `varying vec3 vZPos;\nvarying vec3 vZNorm;\n` +
              shader.vertexShader.replace('#include <worldpos_vertex>', Z_VERT_WORLD_INJECT);
            shader.fragmentShader =
              Z_COMMON_GLSL +
              '\n' +
              shader.fragmentShader
                .replace(
                  '#include <map_fragment>',
                  `vec3 wnC = normalize(vZNorm);
                   vec2 tuv = zTriplanarUV(vZPos, wnC);
                   float scale = ${isSoot ? '1.65' : '1.42'};
                   vec3 baseC = texture2D(map, tuv * scale).rgb;
                   float macro = texture2D(uZPatina, tuv * 0.24).r;
                   float stipple = texture2D(uZPatina, tuv * 6.8).g;
                   float grit = pow(clamp(texture2D(uZWear, tuv * 4.1).r, 0.001, 1.0), 0.45);
                   float sootPatch = smoothstep(0.46, 0.76, macro * 0.38 + (1.0 - stipple) * 0.62);
                   ${
                     isSoot
                       ? `baseC *= 0.80 + 0.28 * stipple;
                          baseC = mix(baseC, vec3(0.07, 0.075, 0.07) * (0.60 + 0.60 * grit), sootPatch * 0.76);
                          float edgeWear = smoothstep(0.55, 0.85, wnC.y) * smoothstep(0.54, 0.84, grit);
                          baseC = mix(baseC, vec3(0.76, 0.76, 0.74), edgeWear * 0.26);`
                       : `baseC *= 0.86 + 0.22 * stipple + 0.12 * (grit - 0.5);
                          baseC = mix(baseC, vec3(0.16, 0.17, 0.15), sootPatch * 0.44);`
                   }
                   diffuseColor.rgb *= baseC;`,
                )
                .replace(
                  '#include <normal_fragment_maps>',
                  `#include <normal_fragment_maps>
                   {
                     vec3 wnB = normalize(vZNorm);
                     vec2 buv = zTriplanarUV(vZPos, wnB);
                     float microH = texture2D(uZPatina, buv * 7.2).g * 0.62 + pow(clamp(texture2D(uZWear, buv * 3.8).r, 0.001, 1.0), 0.45) * 0.38;
                     float camD = length(vViewPosition);
                     normal = zPerturbNormal(normal, -vViewPosition, microH, ${isSoot ? '0.018' : '0.014'} * (1.0 - smoothstep(8.0, 42.0, camD)));
                   }`,
                );
            m.customProgramCacheKey = () => (isSoot ? 'refined-soot-coping' : 'refined-dirty-concrete');
          };
          m.needsUpdate = true;
        } else if (finish === 'courtyard-herringbone' || finish === 'pond-herringbone-brick') {
          // #078 & #042 per-brick varied weathered herringbone pavers with dirt joints & micro-bump
          const isPondPath = finish === 'pond-herringbone-brick';
          m.color.setHex(isPondPath ? 0x928e85 : 0xdad6cc);
          m.map = tex.weatheredHerringbone.map;
          m.bumpMap = null;
          m.normalMap = tex.weatheredHerringbone.normalMap ?? null;
          m.normalScale.set(0.84, 0.84);
          m.roughnessMap = tex.weatheredHerringbone.roughnessMap ?? null;
          m.roughness = 0.92;
          m.onBeforeCompile = (shader) => {
            shader.uniforms.uZPatina = { value: tex.patinaNoise };
            shader.uniforms.uZWear = { value: tex.weathering };
            shader.uniforms.uZSoil = { value: tex.soil };
            shader.vertexShader =
              `varying vec3 vZPos;\nvarying vec3 vZNorm;\n` +
              shader.vertexShader.replace('#include <worldpos_vertex>', Z_VERT_WORLD_INJECT);
            shader.fragmentShader =
              Z_COMMON_GLSL +
              '\n' +
              shader.fragmentShader
                .replace(
                  '#include <map_fragment>',
                  `vec2 huv = vZPos.xz * ${isPondPath ? '0.72' : '0.68'};
                   vec3 hb = texture2D(map, huv).rgb * diffuse;
                   float macroA = texture2D(uZPatina, vZPos.xz * 0.085).r;
                   float macroB = texture2D(uZPatina, vZPos.xz * 0.24 + 0.31).g;
                   vec3 soilD = texture2D(uZSoil, vZPos.xz * 0.18).rgb;
                   float fineG = texture2D(uZPatina, vZPos.xz * 5.2).g;
                   hb *= 0.90 + 0.22 * macroA + 0.10 * (fineG - 0.5);
                   float mossMask = smoothstep(0.58, 0.90, macroB * 0.65 + (1.0 - macroA) * 0.35);
                   hb = mix(hb, soilD * ${isPondPath ? 'vec3(0.46, 0.52, 0.36)' : 'vec3(0.58, 0.55, 0.46)'}, mossMask * ${isPondPath ? '0.32' : '0.22'});
                   diffuseColor.rgb = hb;`,
                )
                .replace(
                  '#include <normal_fragment_maps>',
                  `#include <normal_fragment_maps>
                   {
                     float gritH = texture2D(uZPatina, vZPos.xz * 6.0).g;
                     float camD = length(vViewPosition);
                     normal = zPerturbNormal(normal, -vViewPosition, gritH, 0.012 * (1.0 - smoothstep(10.0, 45.0, camD)));
                   }`,
                );
            m.customProgramCacheKey = () => (isPondPath ? 'refined-pond-hb' : 'refined-courtyard-hb');
          };
          m.needsUpdate = true;
        } else if (finish === 'teaching-facade-dirty') {
          m.normalMap = tex.exteriorPlaster.normalMap ?? null;
          m.normalScale.set(0.52, 0.52);
          m.needsUpdate = true;
        } else if (finish === 'teaching-dark-brick') {
          // Avoid uPatina uniform redefinition against radiance.ts PROBE_FIELD_GLSL
          m.onBeforeCompile = (shader) => {
            shader.uniforms.uZPatina = { value: tex.patinaNoise };
            shader.uniforms.uZWear = { value: tex.weathering };
            shader.uniforms.uZSoil = { value: tex.soil };
            shader.vertexShader =
              `varying vec3 vZPos;\nvarying vec3 vZNorm;\n` +
              shader.vertexShader.replace('#include <worldpos_vertex>', Z_VERT_WORLD_INJECT);
            shader.fragmentShader =
              Z_COMMON_GLSL +
              '\n' +
              shader.fragmentShader.replace(
                '#include <map_fragment>',
                `vec3 wnB = abs(normalize(vZNorm));
                 vec2 buv = wnB.y > 0.65 ? vZPos.xz : (wnB.x > 0.6 ? vec2(vZPos.z, vZPos.y) : vec2(vZPos.x, vZPos.y));
                 vec4 sampledDiffuseColor = texture2D(map, buv * vec2(0.85, 0.85));
                 float bPat = texture2D(uZPatina, buv * 0.22).r;
                 float bFine = texture2D(uZPatina, buv * 3.8).g;
                 sampledDiffuseColor.rgb *= 0.88 + 0.20 * bPat + 0.10 * (bFine - 0.5);
                 diffuseColor *= sampledDiffuseColor;`,
              );
            m.customProgramCacheKey = () => 'refined-teaching-dark-brick';
          };
          m.needsUpdate = true;
        }
      }
    });
  };
  processObj(teachingGroup);
  processObj(siteGroup);
}
