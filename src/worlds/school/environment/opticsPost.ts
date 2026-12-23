import * as T from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { DAYTIME_PRESET, ROOM } from '../campus/constants';

const FULLSCREEN_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const RECONSTRUCT_GLSL = /* glsl */ `
  varying vec2 vUv;
  uniform highp sampler2D uDepthTex;
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform vec3 uSunDir;

  float hash12(vec2 p) {
    return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
  }

  vec3 viewPoint(vec2 uv) {
    float z = textureLod(uDepthTex, uv, 0.0).r;
    z = z * 2.0 - 1.0;
    vec4 h = uInvProj * vec4(uv * 2.0 - 1.0, z, 1.0);
    return h.xyz / h.w;
  }
`;

const CONTACT_AO_GLSL = /* glsl */ `
  uniform vec2 uPx;

  float horizonAO(vec2 uv, vec3 p) {
    float distZ = -p.z;
    if (distZ > 18.0 || distZ < 0.08) return 1.0;
    vec3 a = viewPoint(uv + vec2(uPx.x, 0.0)) - p;
    vec3 b = p - viewPoint(uv - vec2(uPx.x, 0.0));
    vec3 c = viewPoint(uv + vec2(0.0, uPx.y)) - p;
    vec3 d = p - viewPoint(uv - vec2(0.0, uPx.y));
    vec3 n = normalize(cross(abs(a.z) < abs(b.z) ? a : b, abs(c.z) < abs(d.z) ? c : d));

    float ang = 6.2831853 * hash12(gl_FragCoord.xy);
    vec2 dir = vec2(cos(ang), sin(ang));
    float occ = 0.0;
    float r = min(84.0, 0.34 / (distZ * uPx.y));
    mat2 turn = mat2(-0.73737, 0.67549, -0.67549, -0.73737);

    for (int j = 0; j < 10; j++) {
      float t = (float(j) + 0.5) / 10.0;
      vec2 tap = uv + round(dir * (1.4 + r * t * t)) * uPx;
      if (tap.x <= 0.001 || tap.x >= 0.999 || tap.y <= 0.001 || tap.y >= 0.999) {
        dir = turn * dir;
        continue;
      }
      vec3 v = viewPoint(tap) - p;
      float len = length(v);
      float h = max(0.0, dot(n, v) / max(len, 0.0001) - 0.085);
      occ += h * max(0.0, 1.0 - len * len * 3.8);
      dir = turn * dir;
    }
    return clamp(1.0 - occ * 0.232, 0.32, 1.0);
  }
`;

const SHAFTS_FRAG = /* glsl */ `
  ${RECONSTRUCT_GLSL}
  uniform highp sampler2DShadow uShadowTex;
  uniform mat4 uWorldToSun;
  uniform float uShaftStrength;

  void main() {
    vec3 viewPos = viewPoint(vUv);
    vec3 rayW = mat3(uCamWorld) * viewPos;
    float maxDist = min(13.5, length(rayW));
    vec3 dirW = normalize(rayW);
    vec3 camPos = uCamWorld[3].xyz;

    vec3 stepW = dirW * (maxDist / 26.0);
    float jitter = fract(hash12(gl_FragCoord.xy)*5.237);
    vec3 sampleW = camPos + stepW * jitter;

    float lit = 0.0;
    for (int i = 0; i < 26; i++) {
      float inRoom =
        step(${(-ROOM.halfW - 0.1).toFixed(2)}, sampleW.x) *
        step(sampleW.x, ${(ROOM.halfW + 0.15).toFixed(2)}) *
        step(${(-ROOM.halfL - 0.1).toFixed(2)}, sampleW.z) *
        step(sampleW.z, ${(ROOM.halfL + 0.15).toFixed(2)}) *
        step(0.05, sampleW.y) *
        step(sampleW.y, ${(ROOM.height - 0.05).toFixed(2)});
      if (inRoom > 0.5) {
        vec4 sCoord = uWorldToSun * vec4(sampleW, 1.0);
        vec3 suv = sCoord.xyz / sCoord.w;
        if (suv.x > 0.0 && suv.x < 1.0 && suv.y > 0.0 && suv.y < 1.0 && suv.z > 0.0 && suv.z < 1.0) {
          lit += textureLod(uShadowTex, suv, 0.0);
        }
      }
      sampleW += stepW;
    }

    float mu = max(0.0, dot(dirW, uSunDir));
    float mie = 0.45 + 1.25 / (0.13 + (1.0 - mu) * (1.0 - mu) * 4.5);
    float density = (lit / 26.0) * maxDist * 0.0115 * mie * uShaftStrength;
    vec3 beamCol = vec3(1.0, 0.89, 0.68) * min(density, 0.48);
    gl_FragColor = vec4(beamCol, 1.0);
  }
`;

const DOWNSAMPLE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform vec2 uTexel;
  uniform sampler2D uSrc;
  uniform float uFirst;
  uniform float uBloomThreshold;

  vec3 tap(vec2 offset) {
    vec3 c = texture2D(uSrc, vUv + offset * uTexel).rgb;
    if (uFirst > 0.5) {
      c = max(min(c, vec3(10.0)) - vec3(uBloomThreshold), vec3(0.0));
    }
    return c;
  }

  void main() {
    vec3 sum = 4.0 * tap(vec2(0.0));
    for (int i = 0; i < 4; i++) {
      vec2 d = vec2(i >= 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0);
      sum += 2.0 * tap(d * 0.95) + tap(d * 2.1);
    }
    gl_FragColor = vec4(sum / 16.0, 1.0);
  }
`;

const FILM_FRAG = /* glsl */ `
  ${RECONSTRUCT_GLSL}
  ${CONTACT_AO_GLSL}

  uniform sampler2D uSceneHDR;
  uniform sampler2D uBeams;
  uniform sampler2D uBlur0;
  uniform sampler2D uBlur1;
  uniform sampler2D uBlur2;
  uniform sampler2D uBlur3;
  uniform sampler2D uBlur4;
  uniform float uTime;
  uniform float uExposure;
  uniform vec3 uSunScreen;
  uniform float uDusk;
  uniform float uNight;
  uniform float uOvercast;
  uniform float uStorm;
  uniform float uEnableAO;
  uniform float uEnableBloom;
  uniform float uEnableShafts;
  uniform float uEnableGlare;

  vec3 veilingGlare(){
    if(uNight > 0.85 || uStorm > 0.78 || uOvercast > 0.72) return vec3(0.);
    vec2 centre=uSunScreen.xy;
    if(uSunScreen.z<.1||max(abs(centre.x-.5),abs(centre.y-.5))>.501)return vec3(0.);
    vec2 delta=(vUv-centre)*vec2(uPx.y/uPx.x,1.);
    float d2=dot(delta,delta);
    float open=0.;
    for(int i=0;i<7;i++){
      float a=2.39996*float(i);
      vec2 tap=centre+vec2(cos(a),sin(a))*.004*sqrt(float(i));
      open+=step(.999992,textureLod(uDepthTex,tap,0.).r);
    }
    vec2 ghost=(vUv-.5)+.515*(centre-.5);
    float halo=.0055/(.004+d2)+.042*exp(-5.4*d2);
    float flare=.075*exp(-240.*dot(ghost,ghost));
    float streak=exp(-abs(delta.y)*240.-abs(delta.x)*9.);
    float weatherFade = (1.0 - smoothstep(0.15, 0.78, uStorm)) * (1.0 - smoothstep(0.18, 0.72, uOvercast));
    return weatherFade * (1.0 - smoothstep(0.25, 0.85, uNight)) * open/7.*(halo+flare+.36*streak)*mix(.24,.64,uDusk)*mix(vec3(1.,.95,.86),vec3(1.,.62,.28),uDusk);
  }

  vec3 filmicShoulder(vec3 x) {
    x = max(x - vec3(0.003), vec3(0.0));
    float y = dot(x, vec3(0.24, 0.68, 0.08));
    x = mix(x, vec3(y), 0.08 * smoothstep(1.1, 4.2, y));
    vec3 f = (x * (2.48 * x + 0.04)) / (x * (2.43 * x + 0.72) + 0.145);
    return clamp(f, 0.0, 1.0);
  }

  void main() {
    vec2 centered = vUv * 2.0 - 1.0;
    float r2 = dot(centered, centered);
    vec2 ca = centered * r2 * 0.00028;

    vec3 col = vec3(
      texture2D(uSceneHDR, vUv + ca).r,
      texture2D(uSceneHDR, vUv).g,
      texture2D(uSceneHDR, vUv - ca).b
    );

    if (uEnableAO > 0.5) {
      vec3 vp = viewPoint(vUv);
      float lumaPre = dot(col, vec3(0.3, 0.6, 0.1));
      if (lumaPre < 1.8) {
        float ao = horizonAO(vUv, vp);
        col *= mix(ao, 1.0, smoothstep(0.55, 1.6, lumaPre));
      }
    }

    vec3 bloom = vec3(0.0);
    if (uEnableBloom > 0.5) {
      bloom =
        0.24 * texture2D(uBlur0, vUv).rgb +
        0.22 * texture2D(uBlur1, vUv).rgb +
        0.20 * texture2D(uBlur2, vUv).rgb +
        0.24 * texture2D(uBlur3, vUv).rgb +
        0.26 * texture2D(uBlur4, vUv).rgb;
    }
    vec3 beams = vec3(0.0);
    if (uEnableShafts > 0.5) {
      vec2 span=3.23*uPx;
      beams=texture2D(uBeams,vUv).rgb*.24;
      beams+=.19*(texture2D(uBeams,vUv+span).rgb+texture2D(uBeams,vUv-span).rgb+
        texture2D(uBeams,vUv+vec2(span.x,-span.y)).rgb+texture2D(uBeams,vUv+vec2(-span.x,span.y)).rgb);
    }

    float sunnyDay = (1.0 - smoothstep(0.12, 0.75, uDusk)) * (1.0 - smoothstep(0.12, 0.72, uNight)) * (1.0 - 0.78 * uOvercast) * (1.0 - 0.85 * uStorm);
    float bloomGain = mix(mix(mix(0.14, 0.095, sunnyDay), 0.22, uDusk), 0.28, uNight);
    vec3 glare = uEnableGlare > 0.5 ? veilingGlare() : vec3(0.0);
    col += bloom * bloomGain + beams * mix(vec3(.96,.95,.93),vec3(1.,.64,.32),uDusk)+glare;
    col *= 1.0 - 0.07 * r2 - 0.075*r2*r2;

    vec3 film = filmicShoulder(col * uExposure);
    float luma = dot(film, vec3(0.23, 0.69, 0.08));
    float sat = mix(mix(0.94, 0.90, uDusk), 1.045, sunnyDay);
    film = mix(vec3(luma), film, sat);
    film += vec3(0.001, 0.003, 0.006) * (1.0 - smoothstep(0.0, 0.28, luma)) * (1.0 - 0.60 * sunnyDay);
    vec3 loTint = mix(vec3(0.955, 1.008, 1.048), vec3(0.988, 1.002, 1.018), sunnyDay);
    vec3 hiTint = mix(vec3(1.024, 1.005, 0.968), vec3(1.004, 1.003, 1.002), sunnyDay);
    film *= mix(loTint, hiTint, smoothstep(0.18, 0.78, luma));

    gl_FragColor = vec4(max(film, vec3(0.0)), 1.0);
    #include <colorspace_fragment>

    float grain = hash12(gl_FragCoord.xy + fract(uTime * 11.0) * 197.0) - 0.5;
    gl_FragColor.rgb += grain * (0.015 - 0.007 * luma);
  }
`;

export interface PostStageState {
  dusk: number;
  night: number;
  overcast: number;
  storm: number;
  bloomThreshold: number;
  shaftStrength: number;
  sunDir: T.Vector3;
  ao: boolean;
  bloom: boolean;
  shafts: boolean;
  glare: boolean;
  samples: number;
}

export interface OpticsPostPass {
  setSize(w: number, h: number): void;
  setSamples(samples: number): void;
  syncState(state: PostStageState): void;
  render(
    renderer: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    sun: T.DirectionalLight,
    time: number,
    exposure: number,
    state: PostStageState,
  ): { calls: number; triangles: number };
  dispose(): void;
}

export function createOpticsPostPass(
  camera: T.PerspectiveCamera,
  sun: T.DirectionalLight,
  maxSamples: number,
  initialSamples: number,
): OpticsPostPass {
  const makeHdrTarget = (samples: number) => {
    const rt = new T.WebGLRenderTarget(1, 1, {
      depthBuffer: true,
      samples: Math.min(samples, maxSamples),
      format: T.RGBAFormat,
      type: T.HalfFloatType,
    });
    rt.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
    return rt;
  };

  const makeHalfTarget = () =>
    new T.WebGLRenderTarget(1, 1, {
      depthBuffer: false,
      format: T.RGBAFormat,
      type: T.HalfFloatType,
      minFilter: T.LinearFilter,
      magFilter: T.LinearFilter,
    });

  let currentSamples = Math.min(initialSamples, maxSamples);
  let hdrTarget = makeHdrTarget(currentSamples);
  const beamsTarget = makeHalfTarget();
  const blurTargets = Array.from({ length: 5 }, () => makeHalfTarget());
  const px = new T.Vector2(1 / 1280, 1 / 720);

  const commonUniforms = {
    uDepthTex: { value: hdrTarget.depthTexture as T.DepthTexture },
    uInvProj: { value: camera.projectionMatrixInverse },
    uCamWorld: { value: camera.matrixWorld },
    uSunDir: { value: DAYTIME_PRESET.sunDir.clone() },
  };

  const makeQuad = (fragmentShader: string, uniforms: Record<string, T.IUniform>) =>
    new FullScreenQuad(
      new T.ShaderMaterial({
        vertexShader: FULLSCREEN_VERT,
        fragmentShader,
        uniforms,
        depthTest: false,
        depthWrite: false,
      }),
    );

  const shadowTexUniform = { value: sun.shadow.map ? sun.shadow.map.depthTexture : null };
  const strength = { value: DAYTIME_PRESET.shaftStrength };
  const shaftsQuad = makeQuad(SHAFTS_FRAG, {
    ...commonUniforms,
    uShadowTex: shadowTexUniform,
    uWorldToSun: { value: sun.shadow.matrix },
    uShaftStrength: strength,
  });

  const downUniforms = {
    uTexel: { value: new T.Vector2() },
    uSrc: { value: hdrTarget.texture as T.Texture },
    uFirst: { value: 1 },
    uBloomThreshold: { value: 0.88 },
  };
  const downQuad = makeQuad(DOWNSAMPLE_FRAG, downUniforms);

  const sunScreen = new T.Vector3();
  const filmUniforms = {
    uSunScreen: { value: sunScreen },
    uDusk: { value: 0 },
    uNight: { value: 0 },
    uOvercast: { value: 0 },
    uStorm: { value: 0 },
    uEnableAO: { value: 0 },
    uEnableBloom: { value: 0 },
    uEnableShafts: { value: 0 },
    uEnableGlare: { value: 0 },
    ...commonUniforms,
    uPx: { value: px },
    uSceneHDR: { value: hdrTarget.texture },
    uBeams: { value: beamsTarget.texture },
    uBlur0: { value: blurTargets[0].texture },
    uBlur1: { value: blurTargets[1].texture },
    uBlur2: { value: blurTargets[2].texture },
    uBlur3: { value: blurTargets[3].texture },
    uBlur4: { value: blurTargets[4].texture },
    uTime: { value: 0 },
    uExposure: { value: DAYTIME_PRESET.exposure },
  };
  const filmQuad = makeQuad(FILM_FRAG, filmUniforms);

  let lastW = 1;
  let lastH = 1;

  return {
    setSize(w: number, h: number) {
      lastW = w;
      lastH = h;
      px.set(1 / w, 1 / h);
      hdrTarget.setSize(w, h);
      beamsTarget.setSize(Math.max(2, Math.ceil(w / 3)), Math.max(2, Math.ceil(h / 3)));
      blurTargets.forEach((rt, idx) => {
        rt.setSize(Math.max(1, w >> (idx + 1)), Math.max(1, h >> (idx + 1)));
      });
    },
    setSamples(samples: number) {
      const nextSamples = Math.min(samples, maxSamples);
      if (nextSamples === currentSamples) return;
      currentSamples = nextSamples;
      hdrTarget.dispose();
      hdrTarget = makeHdrTarget(currentSamples);
      hdrTarget.setSize(lastW, lastH);
      commonUniforms.uDepthTex.value = hdrTarget.depthTexture as T.DepthTexture;
      downUniforms.uSrc.value = hdrTarget.texture;
      filmUniforms.uSceneHDR.value = hdrTarget.texture;
    },
    syncState(state: PostStageState) {
      filmUniforms.uDusk.value = state.dusk;
      filmUniforms.uNight.value = state.night;
      filmUniforms.uOvercast.value = state.overcast;
      filmUniforms.uStorm.value = state.storm;
      downUniforms.uBloomThreshold.value = state.bloomThreshold;
      commonUniforms.uSunDir.value.copy(state.sunDir);
      strength.value = state.shaftStrength;
      filmUniforms.uEnableAO.value = state.ao ? 1 : 0;
      filmUniforms.uEnableBloom.value = state.bloom ? 1 : 0;
      filmUniforms.uEnableGlare.value = state.glare ? 1 : 0;
    },
    render(renderer, scene, cameraRef, sunRef, time, exposure, state) {
      filmUniforms.uTime.value = time;
      filmUniforms.uExposure.value = exposure;
      renderer.toneMapping = T.NoToneMapping;
      renderer.toneMappingExposure = 1.0;

      renderer.setRenderTarget(hdrTarget);
      renderer.render(scene, cameraRef);
      sunScreen.copy(commonUniforms.uSunDir.value).transformDirection(cameraRef.matrixWorldInverse);
      const facing = -sunScreen.z;
      sunScreen.applyMatrix4(cameraRef.projectionMatrix).multiplyScalar(0.5).addScalar(0.5);
      sunScreen.z = facing;
      const calls = renderer.info.render.calls;
      const triangles = renderer.info.render.triangles;

      if (sunRef.shadow.map?.depthTexture) {
        shadowTexUniform.value = sunRef.shadow.map.depthTexture;
      }

      const shaftsActive = state.shafts && Boolean(shadowTexUniform.value) && strength.value > 0.005;
      filmUniforms.uEnableShafts.value = shaftsActive ? 1 : 0;
      if (shaftsActive) {
        renderer.setRenderTarget(beamsTarget);
        shaftsQuad.render(renderer);
      }

      if (state.bloom) {
        let src = hdrTarget;
        for (const rt of blurTargets) {
          downUniforms.uTexel.value.set(1 / src.width, 1 / src.height);
          downUniforms.uSrc.value = src.texture;
          downUniforms.uFirst.value = src === hdrTarget ? 1 : 0;
          renderer.setRenderTarget(rt);
          downQuad.render(renderer);
          src = rt;
        }
      }

      renderer.setRenderTarget(null);
      filmQuad.render(renderer);
      return { calls, triangles };
    },
    dispose() {
      hdrTarget.dispose();
      beamsTarget.dispose();
      blurTargets.forEach((rt) => rt.dispose());
      for (const quad of [shaftsQuad, downQuad, filmQuad]) {
        quad.material.dispose();
        quad.dispose();
      }
    },
  };
}
