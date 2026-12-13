import * as T from 'three';
import { seededRandom } from './parts';
import { grade, northern, parapet, wall, wingEast, wingWest } from './site';

export interface StormWeatherSystem {
  group: T.Group;
  update: (
    time: number,
    rainStrength: number,
    cameraPos: T.Vector3,
    nearestLamps: readonly T.Vector3[],
  ) => void;
  dispose: () => void;
}

function buildShelterGLSL(): string {
  // Exclude rain inside T1 (602 + corridor + 601 + west wing) and T2-T5 northern blocks
  const checks: string[] = [
    `inBox(p, vec3(${(-wall - 0.15).toFixed(2)}, ${(grade - 0.5).toFixed(2)}, ${(wingEast - 0.2).toFixed(2)}), vec3(${(parapet + 0.15).toFixed(2)}, 19.6, ${(wingWest + 0.2).toFixed(2)}))`,
  ];
  for (const b of northern) {
    checks.push(
      `inBox(p, vec3(${(b.x - 7.35).toFixed(2)}, ${(grade - 0.5).toFixed(2)}, ${(b.z - 45.2).toFixed(2)}), vec3(${(b.x + 7.35).toFixed(2)}, 19.6, ${(b.z + 45.2).toFixed(2)}))`,
    );
  }
  return `
    float inBox(vec3 p, vec3 lo, vec3 hi) {
      vec3 s = step(lo, p) * step(p, hi);
      return s.x * s.y * s.z;
    }
    float isSheltered(vec3 p) {
      float m = 0.0;
      ${checks.map((c) => `m = max(m, ${c});`).join('\n      ')}
      return m;
    }
  `;
}

const RAIN_VERT = /* glsl */ `
  attribute vec4 aSeed;
  varying vec2 vUv;
  varying vec3 vCol;
  uniform float uTime;
  uniform float uRain;
  uniform vec3 uCamPos;
  uniform vec3 uLamp0;
  uniform vec3 uLamp1;
  uniform vec3 uLamp2;
  uniform vec3 uLamp3;
  uniform float uLampStrength;

  ${buildShelterGLSL()}

  vec3 sodiumBackscatter(vec3 c, vec3 viewDir, vec3 lp) {
    vec3 f = c - lp;
    float d2 = dot(f, f);
    if (d2 > 420.0) return vec3(0.0);
    float downCone = smoothstep(-0.22, 0.38, -f.y * inversesqrt(d2 + 0.04));
    float back = max(0.0, dot(normalize(-f), viewDir));
    return vec3(1.0, 0.56, 0.2) * downCone * (1.2 + 3.4 * back * back) * 24.0 / (0.65 + d2);
  }

  void main() {
    vUv = uv * 2.0 - 1.0;
    float speed = mix(12.5, 18.5, aSeed.w);
    float gust = 3.2 + 0.95 * sin(uTime * 1.4 + aSeed.z * 11.0) + 0.65 * sin(uTime * 0.63);
    vec3 vel = vec3(gust, -speed, -2.1 + 0.55 * cos(uTime * 0.9 + aSeed.x * 9.0));

    float heightSpan = 15.5;
    float fall = uTime * speed + aSeed.y * heightSpan;
    vec3 c;
    c.y = ${grade.toFixed(2)} + heightSpan - mod(fall, heightSpan);
    vec2 box = vec2(30.0, 30.0);
    vec2 drift = vec2(vel.x * uTime * 0.42, vel.z * uTime * 0.42);
    c.xz = uCamPos.xz + mod(vec2(aSeed.x, aSeed.z) * box + drift - uCamPos.xz, box) - 0.5 * box;

    float sheltered = isSheltered(c);
    vec3 rel = c - uCamPos;
    float d = length(rel);
    vec3 viewDir = rel / max(d, 0.001);

    float streakTime = mix(0.024, 0.04, aSeed.w);
    vec3 streakVec = vel * streakTime;
    vec3 side = normalize(cross(streakVec, rel));
    float thickness = max(d * 0.00115, mix(0.002, 0.0044, aSeed.w));

    vec3 worldPos = c + streakVec * (vUv.y * 0.5) + side * (vUv.x * thickness);

    float distFade = smoothstep(0.9, 2.6, d) * (1.0 - smoothstep(13.0, 18.5, d));
    float groundFade = smoothstep(${grade.toFixed(2)}, ${(grade + 0.35).toFixed(2)}, c.y);
    float fade = (1.0 - sheltered) * distFade * groundFade * uRain;

    vec3 col = vec3(0.42, 0.58, 0.84) * (0.24 + 0.38 * aSeed.w);
    if (uLampStrength > 0.02) {
      vec3 lampGlow =
        sodiumBackscatter(c, viewDir, uLamp0) +
        sodiumBackscatter(c, viewDir, uLamp1) +
        sodiumBackscatter(c, viewDir, uLamp2) +
        sodiumBackscatter(c, viewDir, uLamp3);
      col += lampGlow * uLampStrength;
    }

    vCol = col * fade * (0.34 + 0.44 * aSeed.w);
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const RAIN_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vCol;
  void main() {
    float core = exp(-5.4 * vUv.x * vUv.x) * (0.55 + 0.45 * cos(3.14159 * vUv.y)) * (1.0 - smoothstep(0.84, 1.0, abs(vUv.y)));
    vec3 c = vCol * core;
    if (max(c.r, max(c.g, c.b)) < 0.002) discard;
    gl_FragColor = vec4(c, 1.0);
  }
`;

const SPLASH_VERT = /* glsl */ `
  attribute vec4 aSeed;
  varying vec2 vUv;
  varying vec3 vCol;
  uniform float uTime;
  uniform float uRain;
  uniform vec3 uCamPos;
  uniform vec3 uLamp0;
  uniform vec3 uLamp1;
  uniform float uLampStrength;

  ${buildShelterGLSL()}

  void main() {
    vUv = uv * 2.0 - 1.0;
    vec2 box = vec2(26.0, 26.0);
    vec3 c;
    c.xz = uCamPos.xz + mod(vec2(aSeed.x, aSeed.z) * box - uCamPos.xz, box) - 0.5 * box;
    c.y = ${(grade + 0.025).toFixed(3)};

    float phase = fract(uTime * mix(2.1, 3.6, aSeed.y) + aSeed.w * 7.3);
    float age = phase * 0.24;
    float rise = max(0.0, age * (1.55 - 6.2 * age));
    c.y += rise;

    float sheltered = isSheltered(c);
    vec3 rel = c - uCamPos;
    float d = length(rel);
    vec3 right = normalize(cross(rel, vec3(0.0, 1.0, 0.0)));
    float rad = mix(0.011, 0.024, phase) * (0.7 + 0.5 * aSeed.w);
    vec3 worldPos = c + right * vUv.x * rad + vec3(0.0, vUv.y * rad * 0.75, 0.0);

    float fade = (1.0 - sheltered) * uRain * (1.0 - smoothstep(0.0, 0.85, phase)) * smoothstep(0.7, 2.4, d) * (1.0 - smoothstep(8.5, 13.0, d));
    vec3 col = vec3(0.28, 0.44, 0.66) * 0.34;
    if (uLampStrength > 0.02) {
      vec3 f0 = c - uLamp0;
      vec3 f1 = c - uLamp1;
      col += vec3(1.0, 0.5, 0.16) * uLampStrength * (7.5 / (1.2 + dot(f0, f0)) + 7.5 / (1.2 + dot(f1, f1)));
    }
    vCol = col * fade * 0.56;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const SPLASH_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vCol;
  void main() {
    float r = length(vUv);
    float ring = smoothstep(1.0, 0.35, r) * (0.45 + 0.55 * smoothstep(0.15, 0.6, r));
    vec3 c = vCol * ring;
    if (max(c.r, max(c.g, c.b)) < 0.002) discard;
    gl_FragColor = vec4(c, 1.0);
  }
`;

function makeInstancedQuad(count: number, seedBase: number): T.InstancedBufferGeometry {
  const rng = seededRandom(seedBase);
  const geo = new T.InstancedBufferGeometry();
  geo.setIndex([0, 1, 2, 2, 1, 3]);
  geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(12), 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = rng();
  geo.setAttribute('aSeed', new T.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = count;
  return geo;
}

/**
 * Fruit Blade-inspired GPU instanced storm rain + splashes (2 draw calls total).
 * Wraps smoothly around the player across the entire Qingyang campus while staying
 * strictly outside 602 and teaching block roofs.
 */
export function createStormWeather(scene: T.Scene): StormWeatherSystem {
  const group = new T.Group();
  group.name = 'storm-weather';
  group.visible = false;

  const uniforms = {
    uTime: { value: 0 },
    uRain: { value: 0 },
    uCamPos: { value: new T.Vector3() },
    uLamp0: { value: new T.Vector3(0, -100, 0) },
    uLamp1: { value: new T.Vector3(0, -100, 0) },
    uLamp2: { value: new T.Vector3(0, -100, 0) },
    uLamp3: { value: new T.Vector3(0, -100, 0) },
    uLampStrength: { value: 0 },
  };

  const rainGeo = makeInstancedQuad(18000, 20260901);
  const rainMat = new T.ShaderMaterial({
    vertexShader: RAIN_VERT,
    fragmentShader: RAIN_FRAG,
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const rainMesh = new T.Mesh(rainGeo, rainMat);
  rainMesh.frustumCulled = false;
  rainMesh.renderOrder = 18;

  const splashGeo = makeInstancedQuad(2200, 20260902);
  const splashMat = new T.ShaderMaterial({
    vertexShader: SPLASH_VERT,
    fragmentShader: SPLASH_FRAG,
    uniforms,
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const splashMesh = new T.Mesh(splashGeo, splashMat);
  splashMesh.frustumCulled = false;
  splashMesh.renderOrder = 19;

  group.add(rainMesh, splashMesh);
  scene.add(group);

  return {
    group,
    update(time, rainStrength, cameraPos, nearestLamps) {
      const active = rainStrength > 0.02;
      group.visible = active;
      if (!active) return;

      uniforms.uTime.value = time;
      uniforms.uRain.value = rainStrength;
      uniforms.uCamPos.value.copy(cameraPos);
      uniforms.uLampStrength.value = nearestLamps.length > 0 ? rainStrength : 0;
      const targets = [uniforms.uLamp0, uniforms.uLamp1, uniforms.uLamp2, uniforms.uLamp3];
      for (let i = 0; i < 4; i++) {
        if (i < nearestLamps.length) targets[i].value.copy(nearestLamps[i]);
        else targets[i].value.set(0, -200, 0);
      }
    },
    dispose() {
      rainGeo.dispose();
      rainMat.dispose();
      splashGeo.dispose();
      splashMat.dispose();
      group.removeFromParent();
    },
  };
}
