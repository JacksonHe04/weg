import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { addBox, addCylinder, addObstacle, addRod, makePaint, seededRandom } from './parts';
import {
  annex,
  arts,
  artsWing,
  bank,
  edges,
  grade,
  hall,
  jetty,
  locate,
  stairCentre,
  stairWidth,
  stairFront,
  type Outline,
  type SitePoint,
} from './site';
import { plan } from './plan';
import type { ClassroomTextures } from './textures';
import type { SkyAtmosphereUniforms } from './sky';
import { buildFullCampusLandmarks, type CampusNightLights } from './campusLandmarks3d';
import { getCampusWeatheredPalette, type CampusWeatheredPalette } from './weathering';

const groundShape = (p: Outline) => new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z)));

function strip(
  g: T.Group,
  mat: T.Material,
  a: SitePoint,
  b: SitePoint,
  width: number,
  y: number,
  h: number,
  extend = 0,
) {
  const [x, z] = a,
    dx = b[0] - x,
    dz = b[1] - z;
  return addBox(g, mat, x + dx * 0.5, y, z + dz * 0.5, width, h, Math.hypot(dx, dz) + extend, 0, Math.atan2(dx, dz));
}
function patch(g: T.Group, mat: T.Material, outline: Outline, y: number, scale: number, hole?: Outline) {
  const shape = groundShape(outline);
  if (hole) shape.holes.push(groundShape(hole));
  const geo = new T.ShapeGeometry(shape);
  const { uv } = geo.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / scale, uv.getY(i) / scale);
  const m = new T.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  m.receiveShadow = true;
  g.add(m);
  return m;
}
function ribbon(a: SitePoint, b: SitePoint, width: number) {
  const k = (width * 0.5) / Math.hypot(b[1] - a[1], b[0] - a[0]);
  const shift = ([x, z]: SitePoint, s: number): SitePoint => [x + (b[1] - a[1]) * k * s, z - (b[0] - a[0]) * k * s];
  return [shift(a, -1), shift(b, -1), shift(b, 1), shift(a, 1)];
}

// The projected reflection is sampled at wind-displaced coordinates.
// The actual shoreline, towers, trees AND live dynamic sky/clouds/sunset appear on the water from either bank.
export function lakeSurface(
  tex: ClassroomTextures,
  time: { value: number },
  sun: { value: T.Vector3 },
  rain: { value: number } = { value: 0 },
  skyAtmosphere?: SkyAtmosphereUniforms,
) {
  const lake = new Reflector(new T.ShapeGeometry(groundShape(bank)), {
    textureWidth: 768,
    textureHeight: 432,
    multisample: 0,
    clipBias: 0.0004,
  });
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = grade - 0.21;
  const mat = lake.material as T.ShaderMaterial;
  Object.assign(mat.uniforms, {
    noiseMap: { value: tex.patinaNoise },
    seconds: time,
    lightDir: skyAtmosphere ? skyAtmosphere.uSunDir : sun,
    uRain: rain,
    uSunColor: skyAtmosphere ? skyAtmosphere.uSunColor : { value: new T.Color(0xfff1d6) },
    uSkyHorizon: skyAtmosphere ? skyAtmosphere.uSkyHorizon : { value: new T.Color(0xdcebf7) },
    uNight: skyAtmosphere ? skyAtmosphere.uNight : { value: 0 },
    uDusk: skyAtmosphere ? skyAtmosphere.uDusk : { value: 0 },
    uOvercast: skyAtmosphere ? skyAtmosphere.uOvercast : { value: 0 },
    uSunVisible: skyAtmosphere ? skyAtmosphere.uSunVisible : { value: 1 },
    uFogDensity: skyAtmosphere ? skyAtmosphere.uFogDensity : { value: 0.0036 },
  });
  mat.vertexShader = `
    uniform mat4 textureMatrix;
    varying vec4 projected;
    varying vec3 point;
    void main(){
      vec4 p=vec4(position,1.);
      projected=textureMatrix*p;
      point=(modelMatrix*p).xyz;
      gl_Position=projectionMatrix*modelViewMatrix*p;
    }`;
  mat.fragmentShader = `
    uniform sampler2D tDiffuse,noiseMap;
    uniform float seconds;
    uniform float uRain;
    uniform float uNight;
    uniform float uDusk;
    uniform float uOvercast;
    uniform float uSunVisible;
    uniform float uFogDensity;
    uniform vec3 lightDir;
    uniform vec3 uSunColor;
    uniform vec3 uSkyHorizon;
    varying vec4 projected;
    varying vec3 point;
    float dropWave(vec2 q, float t){
      vec2 id=floor(q), f=fract(q);
      vec3 h=fract(vec3(id.x*.1031,id.y*.1030,(id.x+id.y)*.0973));
      h+=dot(h,h.yzx+33.33);
      h=fract((h.xxy+h.yzz)*h.zyx);
      vec2 d=f-mix(vec2(.22),vec2(.78),h.xy);
      float r=length(d);
      float age=fract(t+h.z);
      float dr=r-age*.38;
      float w=smoothstep(-.12,-.04,dr)*(1.-smoothstep(-.015,.02,dr))*(1.-age)*smoothstep(.0,.16,age);
      return cos(dr*85.)*w;
    }
    void main(){
      vec2 p=point.xz;
      vec2 u=p*vec2(.32,.074);
      vec2 w=texture2D(noiseMap,u+vec2(.029,.013)*seconds).rg-.5;
      w+=texture2D(noiseMap,p.yx*vec2(.112,.51)-.017*seconds).gr-.5;
      if(uRain>.05){
        float rip=dropWave(p*1.1,seconds*2.1)+dropWave(p*1.85+5.2,seconds*2.6);
        w+=vec2(rip,-rip)*.16*uRain;
      }
      vec3 toEye=cameraPosition-point;
      float dist=length(toEye);
      vec3 ray=toEye/max(dist,0.001);
      vec3 n=normalize(vec3(w.x*.18,1.,w.y*.18));
      vec2 uv=projected.xy/projected.w;
      vec3 mirrored=texture2D(tDiffuse,clamp(uv+w*vec2(.011,.028),vec2(0.002),vec2(0.998))).rgb;
      float facing=clamp(dot(ray,n),0.,1.);
      // Physical water Schlick Fresnel: steeper angles reveal deep pond green, grazing angles mirror the true sky & sunset!
      float fresnel=0.06+0.88*pow(1.-facing,3.6);
      vec3 reflDir=reflect(-ray,n);
      float clearSpec=(1.-.85*uRain)*(1.-.88*uOvercast);
      float sunSpec=pow(max(dot(reflDir,lightDir),0.),mix(210.,95.,uDusk))*uSunVisible*clearSpec;
      float broadGlint=pow(max(dot(reflDir,lightDir),0.),24.)*uSunVisible*clearSpec*mix(0.08,0.28,uDusk);
      vec3 deepBody=mix(vec3(0.028,0.072,0.064),vec3(0.008,0.016,0.028),uNight);
      vec3 reflTint=mix(vec3(0.88,0.93,0.92),vec3(0.96,0.92,0.90),max(uDusk,uNight*0.5));
      vec3 water=mix(deepBody,min(mirrored,vec3(4.2))*reflTint,fresnel);
      vec3 glintCol=mix(uSunColor*1.65,vec3(1.0,0.68,0.34)*1.85,uDusk);
      water+=glintCol*(sunSpec*1.8+broadGlint);
      // Couple distant lake horizon seamlessly with atmospheric fog
      float fogF=clamp(1.-exp(-pow(uFogDensity*dist*0.78,2.0)),0.,0.92);
      vec3 ovHoriz=mix(vec3(0.56,0.60,0.65),vec3(0.036,0.050,0.078),smoothstep(0.15,0.88,uNight));
      vec3 fogHorizon=mix(uSkyHorizon,ovHoriz,uOvercast*0.82);
      water=mix(water,fogHorizon,fogF*0.85);
      gl_FragColor=vec4(water,1.);
    }`;
  return lake;
}

function addGentleLawnMound(
  g: T.Group,
  mat: T.Material,
  x: number,
  z: number,
  rx: number,
  rz: number,
  height: number,
  rotY = 0,
) {
  const segR = 14;
  const segH = 4;
  const geo = new T.BufferGeometry();
  const verts: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  // Center apex
  verts.push(0, height, 0);
  uvs.push(0, 0);
  for (let ring = 1; ring <= segH; ring++) {
    const t = ring / segH;
    // Smooth cosine bell curve that meets ground tangentially with zero seam step
    const y = height * 0.5 * (1 + Math.cos(t * Math.PI)) - 0.03 * t;
    for (let s = 0; s < segR; s++) {
      const a = (s / segR) * Math.PI * 2;
      const vx = Math.cos(a) * rx * t;
      const vz = Math.sin(a) * rz * t;
      verts.push(vx, y, vz);
      uvs.push(vx / 6, vz / 6);
    }
  }
  for (let s = 0; s < segR; s++) {
    const next = (s + 1) % segR;
    idx.push(0, 1 + next, 1 + s);
  }
  for (let ring = 1; ring < segH; ring++) {
    const base0 = 1 + (ring - 1) * segR;
    const base1 = 1 + ring * segR;
    for (let s = 0; s < segR; s++) {
      const next = (s + 1) % segR;
      idx.push(base0 + s, base0 + next, base1 + next);
      idx.push(base0 + s, base1 + next, base1 + s);
    }
  }
  geo.setAttribute('position', new T.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const m = new T.Mesh(geo, mat);
  m.position.set(x, grade - 0.036, z);
  m.rotation.y = rotY;
  m.castShadow = false;
  m.receiveShadow = true;
  g.add(m);
  return m;
}

function architecture(g: T.Group, tex: ClassroomTextures, pal: CampusWeatheredPalette, nightWindow?: T.Material) {
  const { wallStucco: wall, wallDampBase: dampBase, rock: stone, coping, bronze, glass, pale, slate } = pal;
  function volume(paths: Outline, height: number, round: boolean, art = false) {
    patch(g, coping, paths, height, 3);
    for (const [i, [a, b]] of edges(paths).entries()) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const slices = Math.max(1, Math.ceil(len / 3.85));
      strip(g, wall, a, b, 0.36, (height + grade) / 2, height - grade, 0.14);
      // Rising-damp concrete skirt + projecting stone water-table cap ledge
      strip(g, dampBase, a, b, 0.52, grade + 0.52, 1.04, 0.14);
      strip(g, stone, a, b, 0.58, grade + 1.06, 0.09, 0.14);
      // Deep stepped parapet coping + weathered metal drip flashing
      strip(g, coping, a, b, 0.96, height - 0.185, 0.38, 0.12);
      strip(g, slate, a, b, 0.68, height - 0.42, 0.1, 0.12);
      strip(g, bronze, a, b, 1.02, height + 0.032, 0.075, 0.12);
      // Vertical corner/bay pilaster relief breaks up smooth facade massing
      if (!round || i % 2 === 0) {
        addBox(g, pale, a[0], (height + grade) * 0.5, a[1], 0.44, height - grade, 0.44);
        addBox(g, dampBase, a[0], grade + 0.55, a[1], 0.52, 1.1, 0.52);
      }
      const floors = Math.floor(height / 3.58);
      for (let f = 0; f < floors; f++) {
        const y = f * 3.58;
        if (round && !art) {
          if (i % 3 === f % 3) strip(g, bronze, a, b, 0.39, y + 2.242, 0.24, -len * 0.56);
          if (i < 16 || i > 41) continue;
        }
        const at = (t: number): SitePoint => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        for (let j = 0; j < slices; j++) {
          const start = at((j + 0.075) / slices),
            end = at((j + 0.925) / slices);
          const litMat = nightWindow && (i + f + j) % 3 === 0 ? nightWindow : glass;
          strip(g, litMat, start, end, 0.423, y + 1.81, 1.912);
          // Projecting weathered window sill & upper drip eyebrow
          strip(g, pale, start, end, 0.56, y + 0.806, 0.132, 0.14);
          strip(g, coping, start, end, 0.52, y + 2.8, 0.085, 0.12);
          strip(g, bronze, start, end, 0.452, y + 2.188, 0.052);
          strip(g, bronze, at((j + 0.49) / slices), at((j + 0.51) / slices), 0.465, y + 1.81, 1.913);
        }
        strip(g, coping, a, b, 0.56, y + 3.255, 0.166, 0.12);
        if (round && art) addBox(g, coping, a[0], y + 1.57, a[1], 0.46, 3.58, 0.46);
      }
    }
  }
  volume(arts, 11.28, true, true);
  volume(artsWing, 14.67, false);
  volume(hall, 18.43, true);
  volume(annex, 12.16, false);
  const [x, z] = locate([plan.art[0], plan.art[1]]);
  for (const [h, r, d] of [
    [11.44, 1, 0.29],
    [11.76, 0.929, 0.41],
    [12.07, 0.81, 0.24],
  ]) {
    const roof = addCylinder(g, h > 12 ? glass : coping, x, h, z, r, r, d, 48);
    roof.scale.set(plan.art[4], 1, plan.art[3]);
    roof.rotation.y = -0.21;
  }
  const portal = new T.Group();
  portal.position.set(x - 10.59, 0, z);
  portal.rotation.y = Math.PI;
  addBox(portal, glass, 0, 1.642, 0, 0.57, 4.172, 7.7);
  for (let i = -4; i <= 4; i++) addBox(portal, bronze, 0.334, 1.64, i * 0.886, 0.115, 4.166, 0.067);
  addBox(portal, bronze, 1.389, 3.835, 0, 3.9, 0.37, 10.76);
  addBox(portal, coping, 1.437, 4.22, 0, 3.95, 0.541, 10.92);
  addBox(portal, slate, 1.45, 4.52, 0, 4.08, 0.09, 11.1);
  addBox(
    portal,
    new T.MeshStandardMaterial({
      map: tex.campusSigns[1],
      bumpMap: tex.campusSigns[1],
      bumpScale: 0.015,
      roughness: 0.76,
      metalness: 0.06,
    }),
    3.44,
    4.097,
    0,
    0.07,
    1.251,
    3.34,
  );
  for (const s of [-1, 1]) {
    // Stone pedestal base + column shaft + capital collar
    addBox(portal, dampBase, 2.81, grade + 0.36, s * 4.36, 0.72, 0.72, 0.72);
    addCylinder(portal, stone, 2.81, 1.619, s * 4.36, 0.226, 0.266, 4.144, 16);
    addBox(portal, coping, 2.81, 3.62, s * 4.36, 0.64, 0.18, 0.64);
    addObstacle(x - 13.4, z + s * 4.36, 0.51, 0.51, 'art-column');
  }
  addObstacle(x - 10.59, z, 0.58, 7.71, 'art-entrance');
  g.add(portal);
}

export function campus(tex: ClassroomTextures): { group: T.Group; nightLights: CampusNightLights } {
  const g = new T.Group();
  const pal = getCampusWeatheredPalette(tex);
  const { lawn, paving, sidewalk, asphalt, gravel, rock, coping, slate, bronze, pale, woodDeck, wallDampBase, lineWhite } = pal;
  patch(
    g,
    lawn,
    [
      [-480, -360],
      [240, -360],
      [240, 260],
      [-480, 260],
    ],
    grade - 0.036,
    6,
    bank,
  );
  function path(outline: Outline, width: number, y: number, mat: T.Material, kerb = false) {
    for (const [a, b] of edges(outline, false)) {
      const p = ribbon(a, b, width);
      patch(g, mat, p, y, mat === asphalt ? 4 : 2.66);
      if (kerb) for (let k = 0; k <= 2; k += 2) strip(g, rock, p[k], p[k + 1], 0.18, y + 0.016, 0.092);
    }
  }
  path(plan.avenue.map(locate), 12, grade + 0.003, asphalt, true);
  // Sidewalks flanking central avenue + worn dashed center stripe
  {
    const avePts = plan.avenue.map(locate);
    for (const [a, b] of edges(avePts, false)) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      for (const s of [-1, 1]) {
        const sa: SitePoint = [a[0] + nx * s * 7.2, a[1] + nz * s * 7.2];
        const sb: SitePoint = [b[0] + nx * s * 7.2, b[1] + nz * s * 7.2];
        patch(g, sidewalk, ribbon(sa, sb, 2.2), grade + 0.015, 2.4);
      }
      // Dashed centerline along avenue
      const dashes = Math.floor(len / 7.5);
      for (let d = 0; d < dashes; d++) {
        const t0 = (d * 7.5 + 1.0) / len;
        const t1 = Math.min(1, (d * 7.5 + 4.4) / len);
        if (t1 <= t0) continue;
        strip(
          g,
          lineWhite,
          [a[0] + dx * t0, a[1] + dz * t0],
          [a[0] + dx * t1, a[1] + dz * t1],
          0.16,
          grade + 0.011,
          0.008,
        );
      }
    }
  }
  path(plan.south.map(locate), 8, grade, asphalt, true);
  // Service paths skirt the north stair exit and the south gallery.
  path(
    [
      [-9.8, 77],
      [-9.8, -44],
    ],
    4.52,
    grade + 0.009,
    paving,
  );
  path(
    [
      [stairFront + 0.01, stairCentre],
      [-10, stairCentre],
    ],
    stairWidth + 0.03,
    grade + 0.012,
    paving,
  );
  path(
    [
      [11, 76],
      [11, -31],
    ],
    4.13,
    grade + 0.007,
    paving,
    true,
  );
  path(
    [
      [-9.8, 73],
      [11, 73],
    ],
    4.8,
    grade + 0.013,
    paving,
  );
  path(
    [
      [5.5, 71],
      [5.5, 75],
    ],
    3.6,
    grade + 0.018,
    paving,
  );
  path(
    [
      [11, -24],
      [-10, -24],
    ],
    4.67,
    grade + 0.013,
    paving,
  );
  path(
    [
      [26, 4.62],
      [11, 4.62],
    ],
    5.13,
    grade + 0.016,
    paving,
  );
  path(
    [
      [-6.12, -14.2],
      [-6.12, 12.7],
    ],
    2.22,
    grade,
    gravel,
  );
  path(
    [
      [-9.8, -43],
      [-9.8, -76],
    ],
    4.3,
    grade + 0.021,
    paving,
  );
  path(
    [
      [-9.8, -62],
      [21, -62],
    ],
    3.64,
    grade + 0.012,
    paving,
  );
  path(
    [
      [21, -39],
      [21, -70],
    ],
    4.8,
    grade + 0.017,
    paving,
  );
  // Sedge clusters and low slivers of rock break up the waterline.
  const shoreSeed = seededRandom(56374);
  const blades: number[] = [],
    shade: number[] = [];
  for (const [a, b] of edges(bank)) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      length = Math.hypot(dx, dz);
    const nx = -dz / length,
      nz = dx / length;
    if (shoreSeed() < 0.61 && a[1] > -110) {
      for (let j = 0; j < 72; j++) {
        const d = 0.24 + shoreSeed() * 0.67,
          t = shoreSeed();
        const x = a[0] + t * dx + nx * d,
          z = a[1] + t * dz + nz * d;
        const h = 0.09 + shoreSeed() * 0.308;
        const lean = 0.158 * shoreSeed() - 0.079;
        const w = 0.008 + shoreSeed() * 0.019;
        const y = grade - 0.045;
        blades.push(x - w, y, z + w, x + w, y, z - w, x + lean, y + h, z + lean * 1.76);
        const v = 0.24 + shoreSeed() * 0.5;
        shade.push(0.2, 0.26, 0.2, 0.18, 0.22, 0.14, v * 1.47, v * 1.5, v * 0.72);
        if (j % 24 === 0) addCylinder(g, rock, x, y + 0.034, z, 0.085, 0.16, 0.143, 7, 0.12, lean * 20, 0.27);
      }
    }
    strip(g, slate, a, b, 0.33, grade - 0.32, 0.54, 0.07);
    strip(g, coping, a, b, 0.425, grade - 0.028, 0.131, 0.08);
  }
  const sedge = new T.BufferGeometry();
  sedge.setAttribute('position', new T.Float32BufferAttribute(blades, 3));
  sedge.setAttribute('color', new T.Float32BufferAttribute(shade, 3));
  sedge.computeVertexNormals();
  g.add(new T.Mesh(sedge, makePaint(0x94a250, 0.91, 0, { side: T.DoubleSide })));
  // Weathered timber boardwalk jetty over the pond with stone footings, edge curbs & corner bollards
  for (const [a, b] of jetty) {
    strip(g, wallDampBase, a, b, 2.48, grade - 0.16, 0.28, 2.44);
    strip(g, woodDeck, a, b, 2.28, grade + 0.005, 0.09, 2.28);
    for (const [p, q] of edges(ribbon(a, b, 2.34)).filter((_, i) => i % 2 === 0)) {
      strip(g, coping, p, q, 0.13, grade + 0.072, 0.13);
    }
    // Corner low timber/bronze bollard posts along walkway edge
    const [ax, az] = a;
    const [bx, bz] = b;
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz) || 1;
    const nx = -dz / len;
    const nz = dx / len;
    for (const s of [-1, 1]) {
      addBox(g, bronze, ax + nx * s * 1.12, grade + 0.28, az + nz * s * 1.12, 0.11, 0.46, 0.11);
      addBox(g, bronze, bx + nx * s * 1.12, grade + 0.28, bz + nz * s * 1.12, 0.11, 0.46, 0.11);
    }
  }
  const plaza = plan.plaza.map(locate);
  for (const e of [223.37, 266.51]) {
    for (const s of [408, 420, 433]) {
      const [x, z] = locate([e, s]);
      for (const d of [-0.58, 0.58]) {
        addBox(g, wallDampBase, x + d, grade + 0.04, z, 0.2, 0.08, 0.58);
        addBox(g, rock, x + d, grade + 0.23, z, 0.14, 0.4, 0.52);
      }
      for (let i = -2; i <= 2; i++)
        addBox(g, woodDeck, x, grade + 0.459, z + i * 0.098, 1.73, 0.063, 0.087);
      addObstacle(x, z, 1.73, 0.53, 'granite-bench');
    }
  }
  patch(g, paving, plaza, grade + 0.021, 3.64);
  const mapLine = (a: SitePoint, b: SitePoint, w: number) =>
    strip(g, slate, locate(a), locate(b), w, grade + 0.024, 0.012);
  for (const e of [220.65, 229.89, 245.21, 260.55, 269.71]) mapLine([e, 402.75], [e, 439.61], 0.14);
  for (const s of [403.2, 412.53, 426.4, 439.17]) {
    for (const d of [0, 0.48]) mapLine([220.62, s + d], [269.72, s + d], 0.22);
  }
  // Monument proportions and engraving are inferred. Its base follows the plan exactly.
  const [mx, mz] = locate([245.21, 414.89]);
  const screen = new T.Group();
  screen.position.set(mx, grade + 0.03, mz);
  screen.rotation.y = Math.PI + (plan.t1[2] * Math.PI) / 180;
  addBox(screen, wallDampBase, 0, 0.157, 0, 2.6, 0.31, 22);
  addBox(screen, slate, 0, 0.514, 0, 1.43, 0.476, 21.12);
  addBox(screen, rock, 0, 1.898, 0, 0.91, 2.56, 20.56);
  addBox(screen, slate, 0, 3.18, 0, 1.29, 0.237, 21.17);
  addBox(screen, pale, 0, 3.349, 0, 1.48, 0.129, 21.45);
  for (let k = -5; k <= 5; k++) addBox(screen, slate, 0, 1.92, k * 2.03, 1.026, 2.34, 0.066);
  addBox(
    screen,
    new T.MeshStandardMaterial({
      map: tex.campusSigns[2],
      bumpMap: tex.campusSigns[2],
      bumpScale: 0.055,
      roughnessMap: tex.exteriorBaseConcrete.roughnessMap,
      roughness: 0.84,
      metalness: 0.02,
    }),
    -0.545,
    1.928,
    0,
    0.12,
    2.21,
    13.42,
  );
  for (const s of [-1, 1]) {
    addBox(screen, pale, 0, 1.983, s * 10.283, 1.24, 3.317, 0.61);
    addBox(screen, wallDampBase, 0, 0.42, s * 10.283, 1.38, 0.84, 0.74);
    addBox(screen, slate, 0, 3.598, s * 10.283, 1.443, 0.22, 0.82);
  }
  g.add(screen);
  // Subtle organic earth/grass micro-undulations strictly in open greenbelts (clear of roads, pond, courts & buildings)
  const lawnMounds: readonly [number, number, number, number, number, number][] = [
    // Pond surrounding green embankments
    [204, 376, 6.5, 9.5, 0.28, 0.2],
    [297, 362, 5.8, 7.2, 0.24, -0.3],
    [289, 412, 7.0, 6.2, 0.22, 0.4],
    [214, 412, 5.2, 6.4, 0.2, -0.2],
    // Open lawns west of Arts building & south of T1
    [102, 438, 12.0, 5.5, 0.26, 0.15],
    [166, 434, 7.5, 4.8, 0.19, -0.25],
    // Outer greenbelts between perimeter wall & outer roads (Hanlin, Furong, Lincheng, East lane)
    [125, 495, 22.0, 7.5, 0.34, 0.08],
    [325, 498, 20.0, 7.2, 0.32, -0.1],
    [37.5, 165, 6.5, 24.0, 0.35, 0.04],
    [38.5, 345, 6.5, 26.0, 0.32, -0.05],
    [135, 40.5, 24.0, 5.8, 0.3, 0.05],
    [285, 39.5, 18.0, 5.5, 0.28, -0.06],
    [358, 130, 6.0, 18.0, 0.3, 0.18],
    [386, 310, 6.5, 16.0, 0.28, 0.2],
  ];
  for (const [pe, pv, rx, rz, h, rot] of lawnMounds) {
    const [wx, wz] = locate([pe, pv]);
    addGentleLawnMound(g, lawn, wx, wz, rx, rz, h, rot);
  }
  const nightLights = buildFullCampusLandmarks(g, tex, pal);
  const rand = seededRandom(4437);
  for (const e of [188.6, 202.74])
    for (let s = 353; s < 435; s += 16) {
      const [x, z] = locate([e, s]);
      addCylinder(g, bronze, x, grade + 2.8, z, 0.054, 0.097, 5.6, 9);
      addCylinder(g, slate, x, grade + 0.296, z, 0.135, 0.153, 0.603, 9);
      addRod(g, bronze, x, grade + 5.26, z, x, grade + 5.68, z + (e < 190 ? 1 : -1) * 1.17, 0.048, 7);
      addBox(g, nightLights.lamps, x, grade + 5.678, z + (e < 190 ? 1 : -1) * 1.28, 0.32, 0.13, 0.75);
      addObstacle(x, z, 0.27, 0.27, 'lamp');
    }
  // The first wooded foothills run out into the plain. Further ridges climb
  // behind them, with a different profile so the saddles overlap in perspective.
  const ridge = makePaint(0x435952, 0.96, 0, { side: T.DoubleSide, finish: 'hills' });
  const v: number[] = [],
    idx: number[] = [];
  for (const [radius, height, depth] of [
    [335, 14, 26],
    [385, 25, 42],
    [440, 40, 56],
  ]) {
    const sections = 7;
    const stride = sections + 1;
    for (let i = 0; i <= 896; i++) {
      const angle = ((i % 896) * Math.PI) / 448;
      const fold = 4 * Math.sin(angle * 8 + radius) + 1.92 * Math.cos(angle * 23);
      for (let j = 0; j <= sections; j++) {
        const s = j / sections;
        const t = angle + (1 - s) * (0.061 * Math.cos(10 * angle) + 0.036);
        const r = radius + fold - depth * (1 - s);
        const contour =
          1 +
          0.26 * Math.cos(t * 6 + radius) +
          0.19 * Math.sin(t * 14 - radius) +
          0.11 * Math.cos(t * 33 + radius) +
          0.044 * Math.sin(t * 57) +
          0.025 * Math.cos(t * 118);
        const y = -1.77 + s * (height * contour + rand() * 1.13) + 0.76 * Math.sin(j + 20 * t);
        const k = v.length / 3;
        v.push(-145 + Math.cos(angle) * r, y, -75 + Math.sin(angle) * r);
        if (i && j) idx.push(k - stride - 1, k - 1, k, k - stride - 1, k, k - stride);
      }
    }
  }
  const terrain = new T.BufferGeometry();
  terrain.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  terrain.setIndex(idx);
  terrain.computeVertexNormals();
  g.add(new T.Mesh(terrain, ridge));
  architecture(g, tex, pal, nightLights.windows);
  return { group: g, nightLights };
}
