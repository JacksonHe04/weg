import * as T from 'three';
import { SPORTS_COMPLEX } from './campusPlan';
import { rosterByRole } from './characterRoster';
import { seededRandom } from './parts';
import { plan } from './plan';
import { links, locate, siteLevel, type SitePoint } from './site';

export interface CampusCrowdBuild {
  group: T.Group;
  totalCount: number;
  studentCount: number;
  teacherCount: number;
  update: (dt: number, elapsed: number, nightWeight: number, stormWeight: number, cameraPos?: T.Vector3) => void;
}

type RoleKind = 'student' | 'teacher';

interface RouteWaypoint {
  x: number;
  z: number;
}

interface WalkerAgent {
  role: RoleKind;
  gender: 'female' | 'male';
  sheltered: boolean;
  nightActive: boolean;
  route: RouteWaypoint[];
  loop: boolean;
  standing: boolean;
  standingYaw: number;
  segment: number;
  progress: number;
  direction: 1 | -1;
  speed: number;
  stridePhase: number;
  heightScale: number;
  shirtHex: number;
  pantsHex: number;
  hairHex: number;
  skinHex: number;
  bagHex: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

const STUDENT_SHIRTS = [0xf2f5f8, 0xe8f0f8, 0xd4e4f5, 0xf4f1e8, 0xdbe6f0, 0x324560, 0x4b5664];
const TEACHER_SHIRTS = [0xc9daea, 0xeef1f5, 0xd9d2c5, 0x42576b, 0x6c5856, 0x4c625a];
const PANTS_COLORS = [0x1f2636, 0x252b38, 0x2c3038, 0x1c1e24, 0x343c4c];
const SKIN_COLORS = [0xe2b192, 0xd6a180, 0xe8bc9e, 0xc99374];
const HAIR_COLORS = [0x1b191d, 0x241f22, 0x2d2421, 0x19181c];

function planWaypoints(pts: readonly SitePoint[]): RouteWaypoint[] {
  return pts.map((p) => {
    const [x, z] = locate(p);
    return { x, z };
  });
}

function worldWaypoints(pts: readonly SitePoint[]): RouteWaypoint[] {
  return pts.map(([x, z]) => ({ x, z }));
}

function buildTrackLoop(laneOffset: number): RouteWaypoint[] {
  const tr = SPORTS_COMPLEX.track;
  const rx = tr.outerW * 0.5 - laneOffset;
  const ry = tr.outerH * 0.5 - laneOffset;
  const rad = (tr.deg * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const pts: RouteWaypoint[] = [];
  const steps = 28;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const lx = Math.cos(a) * rx;
    const ly = Math.sin(a) * ry;
    const [x, z] = locate([tr.cx + lx * ca - ly * sa, tr.cy + lx * sa + ly * ca]);
    pts.push({ x, z });
  }
  return pts;
}

interface RouteDef {
  route: RouteWaypoint[];
  loop?: boolean;
  sheltered?: boolean;
  standing?: boolean;
  standingYaw?: number;
  agents: Array<{ role: RoleKind; speed: number; nightActive?: boolean; startT: number }>;
}

function buildCampusRoutes(): RouteDef[] {
  const skyZ = links[0]?.z ?? 12.2;
  return [
    // 1. T1 Corridor (west of 602, safely clear of 602 doors at z in [-4, 4])
    {
      route: worldWaypoints([
        [5.75, 7.2],
        [5.75, 24.5],
        [5.75, 44.0],
      ]),
      sheltered: true,
      agents: [
        { role: 'student', speed: 1.18, nightActive: true, startT: 0.18 },
        { role: 'teacher', speed: 1.04, nightActive: true, startT: 0.54 },
        { role: 'student', speed: 1.26, nightActive: false, startT: 0.82 },
      ],
    },
    // 2. T1-T5 Central Skywalk (sheltered covered gallery linking all 5 teaching blocks)
    {
      route: worldWaypoints([
        [5.4, skyZ],
        [-14.0, skyZ],
        [-38.0, skyZ],
        [-62.0, skyZ],
      ]),
      sheltered: true,
      agents: [
        { role: 'student', speed: 1.22, nightActive: true, startT: 0.15 },
        { role: 'teacher', speed: 1.02, nightActive: true, startT: 0.48 },
        { role: 'student', speed: 1.28, nightActive: false, startT: 0.78 },
      ],
    },
    // 3. Central North-South Main Avenue (west side)
    {
      route: planWaypoints([
        [193.5, 436],
        [193.5, 385],
        [193.5, 330],
        [193.5, 282],
      ]),
      agents: [
        { role: 'student', speed: 1.32, nightActive: true, startT: 0.14 },
        { role: 'teacher', speed: 1.08, nightActive: false, startT: 0.45 },
        { role: 'student', speed: 1.24, nightActive: false, startT: 0.76 },
      ],
    },
    // 4. Central North-South Main Avenue (east side)
    {
      route: planWaypoints([
        [198.2, 444],
        [198.2, 392],
        [198.2, 338],
        [198.2, 274],
      ]),
      agents: [
        { role: 'student', speed: 1.28, nightActive: false, startT: 0.22 },
        { role: 'student', speed: 1.35, nightActive: true, startT: 0.56 },
        { role: 'teacher', speed: 1.06, nightActive: false, startT: 0.85 },
      ],
    },
    // 5. South Ceremonial Plaza Promenade (clear of monument screen)
    {
      route: planWaypoints([
        [227.5, 434.5],
        [262.5, 434.5],
        [262.5, 422.5],
        [227.5, 422.5],
      ]),
      loop: true,
      agents: [
        { role: 'student', speed: 1.16, nightActive: true, startT: 0.12 },
        { role: 'teacher', speed: 1.02, nightActive: false, startT: 0.42 },
        { role: 'student', speed: 1.22, nightActive: false, startT: 0.72 },
      ],
    },
    // 6. South Plaza Standing Pair chatting calmly
    {
      route: planWaypoints([[234.5, 429.0]]),
      standing: true,
      standingYaw: 0.85,
      agents: [{ role: 'student', speed: 0, startT: 0 }],
    },
    {
      route: planWaypoints([[235.6, 428.3]]),
      standing: true,
      standingYaw: -2.2,
      agents: [{ role: 'student', speed: 0, startT: 0 }],
    },
    // 7. Pond Z-Jetty Concrete Boardwalk (follows exact plan.jetty centerline over the lake!)
    {
      route: planWaypoints([...plan.jetty].reverse() as SitePoint[]),
      agents: [
        { role: 'student', speed: 1.04, nightActive: false, startT: 0.28 },
        { role: 'teacher', speed: 0.96, nightActive: false, startT: 0.72 },
      ],
    },
    // 8. Pond West Dry Bank & Avenue Edge (strictly west of lake shore e < 207)
    {
      route: planWaypoints([
        [205.5, 404.0],
        [205.5, 376.0],
        [205.5, 352.0],
      ]),
      agents: [
        { role: 'student', speed: 1.14, nightActive: false, startT: 0.3 },
        { role: 'student', speed: 1.18, nightActive: false, startT: 0.78 },
      ],
    },
    // 9. 400m Athletics Track Oval (joggers & walkers!)
    {
      route: buildTrackLoop(3.5),
      loop: true,
      agents: [
        { role: 'student', speed: 2.35, nightActive: false, startT: 0.08 },
        { role: 'student', speed: 2.2, nightActive: false, startT: 0.34 },
        { role: 'student', speed: 1.38, nightActive: false, startT: 0.61 },
        { role: 'teacher', speed: 1.15, nightActive: false, startT: 0.86 },
      ],
    },
    // 10. Basketball & Table Tennis Court Sidewalk
    {
      route: planWaypoints([
        [211.0, 122.0],
        [211.0, 158.0],
        [211.0, 192.0],
      ]),
      agents: [
        { role: 'student', speed: 1.26, nightActive: false, startT: 0.25 },
        { role: 'student', speed: 1.2, nightActive: false, startT: 0.72 },
      ],
    },
    // 11. Canteen & Dorm East Road
    {
      route: planWaypoints([
        [264.0, 198.0],
        [264.0, 240.0],
        [284.0, 254.0],
        [284.0, 345.0],
        [284.0, 412.0],
      ]),
      agents: [
        { role: 'student', speed: 1.3, nightActive: false, startT: 0.18 },
        { role: 'teacher', speed: 1.06, nightActive: false, startT: 0.52 },
        { role: 'student', speed: 1.26, nightActive: false, startT: 0.84 },
      ],
    },
  ];
}

function sampleRoute(
  route: RouteWaypoint[],
  tNorm: number,
  loop: boolean,
): { seg: number; prog: number; x: number; z: number; yaw: number } {
  if (route.length <= 1) {
    return { seg: 0, prog: 0, x: route[0].x, z: route[0].z, yaw: 0 };
  }
  const segCount = loop ? route.length : route.length - 1;
  const scaled = T.MathUtils.clamp(tNorm, 0, 0.9999) * segCount;
  const seg = Math.floor(scaled);
  const prog = scaled - seg;
  const a = route[seg];
  const b = route[(seg + 1) % route.length];
  const x = T.MathUtils.lerp(a.x, b.x, prog);
  const z = T.MathUtils.lerp(a.z, b.z, prog);
  const yaw = Math.atan2(b.x - a.x, b.z - a.z);
  return { seg, prog, x, z, yaw };
}

interface GlbWalkerVisual {
  root: T.Group;
  torso?: T.Object3D;
  head?: T.Object3D;
  leftArm?: T.Object3D;
  rightArm?: T.Object3D;
  leftLeg?: T.Object3D;
  rightLeg?: T.Object3D;
}

function buildGlbWalkerVisual(proto: T.Group, shirtHex: number, role: RoleKind): GlbWalkerVisual {
  const root = proto.clone(true);
  let sharedShirtMat: T.MeshStandardMaterial | undefined;
  root.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return;
    const isHair = /hair|eyebrow/i.test(obj.name);
    obj.castShadow = !isHair;
    obj.receiveShadow = true;
    const mat = obj.material as T.MeshStandardMaterial;
    if (!mat) return;
    if (isHair) {
      mat.alphaTest = 0.42;
      mat.transparent = false;
      mat.depthWrite = true;
      mat.roughness = Math.max(mat.roughness, 0.74);
      mat.metalness = 0.0;
      mat.side = T.DoubleSide;
    } else if (role === 'student' && /shirt/i.test(obj.name)) {
      if (!sharedShirtMat) {
        sharedShirtMat = mat.clone();
        sharedShirtMat.color.setHex(shirtHex);
        sharedShirtMat.roughness = 0.88;
      }
      obj.material = sharedShirtMat;
    }
  });
  return {
    root,
    torso: root.getObjectByName('Torso') ?? undefined,
    head: root.getObjectByName('Head') ?? undefined,
    leftArm: root.getObjectByName('LeftArm') ?? undefined,
    rightArm: root.getObjectByName('RightArm') ?? undefined,
    leftLeg: root.getObjectByName('LeftLeg') ?? undefined,
    rightLeg: root.getObjectByName('RightLeg') ?? undefined,
  };
}

/**
 * Builds campus-wide walking and chatting students & teachers (28 figures).
 * Uses real MPFB2 CC0 joint-pivoted walking student & teacher GLBs when loaded,
 * with distance culling (95m) and an 8-draw-call instanced fallback for no-asset builds.
 */
export function buildCampusCrowd(prototypes?: Map<string, T.Group>): CampusCrowdBuild {
  const group = new T.Group();
  group.name = 'campus-crowd';

  const walkStudentProtos = rosterByRole('student-walking')
    .map((e) => prototypes?.get(e.id))
    .filter((g): g is T.Group => Boolean(g));
  const teacherProtos = rosterByRole('teacher')
    .map((e) => prototypes?.get(e.id))
    .filter((g): g is T.Group => Boolean(g));
  const useGlbCrowd = walkStudentProtos.length > 0 && teacherProtos.length > 0;

  const rng = seededRandom(20261214);
  const routes = buildCampusRoutes();
  const agents: WalkerAgent[] = [];

  let studentCount = 0;
  let teacherCount = 0;

  for (const def of routes) {
    for (const spec of def.agents) {
      const isTeacher = spec.role === 'teacher';
      if (isTeacher) teacherCount++;
      else studentCount++;
      const gender: 'female' | 'male' = rng() < 0.5 ? 'female' : 'male';
      const init = sampleRoute(def.route, spec.startT, !!def.loop);
      const y = siteLevel(init.x, init.z);

      agents.push({
        role: spec.role,
        gender,
        sheltered: !!def.sheltered,
        nightActive: !!spec.nightActive,
        route: def.route,
        loop: !!def.loop,
        standing: !!def.standing,
        standingYaw: def.standingYaw ?? 0,
        segment: init.seg,
        progress: init.prog,
        direction: rng() < 0.5 ? 1 : -1,
        speed: spec.speed,
        stridePhase: rng() * Math.PI * 2,
        heightScale: isTeacher ? 1.0 + (rng() - 0.3) * 0.04 : 0.96 + rng() * 0.07,
        shirtHex: isTeacher
          ? TEACHER_SHIRTS[Math.floor(rng() * TEACHER_SHIRTS.length)]
          : STUDENT_SHIRTS[Math.floor(rng() * STUDENT_SHIRTS.length)],
        pantsHex: PANTS_COLORS[Math.floor(rng() * PANTS_COLORS.length)],
        hairHex: HAIR_COLORS[Math.floor(rng() * HAIR_COLORS.length)],
        skinHex: SKIN_COLORS[Math.floor(rng() * SKIN_COLORS.length)],
        bagHex: isTeacher ? 0x5c3e2e : rng() < 0.5 ? 0x1e2536 : 0x2b313a,
        x: init.x,
        y,
        z: init.z,
        yaw: def.standing ? (def.standingYaw ?? 0) : init.yaw,
      });
    }
  }

  const N = agents.length;
  let glbVisuals: GlbWalkerVisual[] | null = null;
  let allMeshes: T.InstancedMesh[] = [];
  let headMesh!: T.InstancedMesh;
  let hairMesh!: T.InstancedMesh;
  let torsoMesh!: T.InstancedMesh;
  let pelvisMesh!: T.InstancedMesh;
  let legMesh!: T.InstancedMesh;
  let shoeMesh!: T.InstancedMesh;
  let armMesh!: T.InstancedMesh;
  let bagMesh!: T.InstancedMesh;

  if (useGlbCrowd) {
    glbVisuals = agents.map((a, idx) => {
      const pool = a.role === 'teacher' ? teacherProtos : walkStudentProtos;
      const proto = pool[idx % pool.length];
      const vis = buildGlbWalkerVisual(proto, a.shirtHex, a.role);
      vis.root.scale.setScalar(a.heightScale);
      group.add(vis.root);
      return vis;
    });
  } else {
    const headGeo = new T.SphereGeometry(0.09, 12, 10);
    const hairGeo = new T.SphereGeometry(0.097, 12, 10);
    const torsoGeo = new T.CapsuleGeometry(0.138, 0.26, 6, 12);
    const pelvisGeo = new T.CylinderGeometry(0.132, 0.128, 0.16, 10);
    const legGeo = new T.CylinderGeometry(0.056, 0.042, 0.78, 8);
    const shoeGeo = new T.BoxGeometry(0.086, 0.062, 0.21);
    const armGeo = new T.CapsuleGeometry(0.036, 0.44, 4, 8);
    const bagGeo = new T.BoxGeometry(0.2, 0.28, 0.095);

    const matte = (roughness: number) => new T.MeshStandardMaterial({ color: 0xffffff, roughness, metalness: 0.0 });
    headMesh = new T.InstancedMesh(headGeo, matte(0.68), N);
    hairMesh = new T.InstancedMesh(hairGeo, matte(0.76), N);
    torsoMesh = new T.InstancedMesh(torsoGeo, matte(0.88), N);
    pelvisMesh = new T.InstancedMesh(pelvisGeo, matte(0.9), N);
    legMesh = new T.InstancedMesh(legGeo, matte(0.9), N * 2);
    shoeMesh = new T.InstancedMesh(shoeGeo, matte(0.62), N * 2);
    armMesh = new T.InstancedMesh(armGeo, matte(0.84), N * 2);
    bagMesh = new T.InstancedMesh(bagGeo, matte(0.82), N);

    const tmpCol = new T.Color();
    for (let i = 0; i < N; i++) {
      const a = agents[i];
      headMesh.setColorAt(i, tmpCol.setHex(a.skinHex));
      hairMesh.setColorAt(i, tmpCol.setHex(a.hairHex));
      torsoMesh.setColorAt(i, tmpCol.setHex(a.shirtHex));
      pelvisMesh.setColorAt(i, tmpCol.setHex(a.pantsHex));
      bagMesh.setColorAt(i, tmpCol.setHex(a.bagHex));
      for (let s = 0; s < 2; s++) {
        legMesh.setColorAt(i * 2 + s, tmpCol.setHex(a.pantsHex));
        shoeMesh.setColorAt(i * 2 + s, tmpCol.setHex(a.role === 'teacher' ? 0x1e1d20 : 0xe4e2da));
        armMesh.setColorAt(i * 2 + s, tmpCol.setHex(a.shirtHex));
      }
    }

    allMeshes = [headMesh, hairMesh, torsoMesh, pelvisMesh, legMesh, shoeMesh, armMesh, bagMesh];
    for (const m of allMeshes) {
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      group.add(m);
    }
  }

  const dummy = new T.Object3D();
  const rootQuat = new T.Quaternion();
  const partQuat = new T.Quaternion();
  const localOff = new T.Vector3();
  const yAxis = new T.Vector3(0, 1, 0);
  const xAxis = new T.Vector3(1, 0, 0);
  const zeroMat = new T.Matrix4().makeScale(0, 0, 0);

  function syncMatrices(elapsed: number, nightWeight: number, stormWeight: number, cameraPos?: T.Vector3) {
    const stormyOrLate = nightWeight > 0.68 || stormWeight > 0.45;

    if (glbVisuals) {
      for (let i = 0; i < N; i++) {
        const a = agents[i];
        const vis = glbVisuals[i];
        const active = !stormyOrLate || a.nightActive;
        const nearCam =
          !cameraPos || (a.x - cameraPos.x) * (a.x - cameraPos.x) + (a.z - cameraPos.z) * (a.z - cameraPos.z) < 92 * 92;
        vis.root.visible = active && nearCam;
        if (!vis.root.visible) continue;

        const swing = a.standing ? 0 : Math.sin(a.stridePhase) * (a.speed > 1.8 ? 0.42 : 0.31);
        const bob = a.standing ? 0 : Math.abs(Math.sin(a.stridePhase)) * 0.022;
        vis.root.position.set(a.x, a.y + bob, a.z);
        vis.root.rotation.y = a.yaw;
        if (vis.leftLeg) vis.leftLeg.rotation.x = swing;
        if (vis.rightLeg) vis.rightLeg.rotation.x = -swing;
        if (vis.leftArm) vis.leftArm.rotation.x = -swing * 0.78;
        if (vis.rightArm) vis.rightArm.rotation.x = swing * 0.78;
        if (vis.head) vis.head.rotation.y = a.standing ? Math.sin(elapsed * 0.9 + i) * 0.16 : Math.sin(elapsed * 0.6 + i) * 0.06;
        if (vis.torso) vis.torso.rotation.y = a.standing ? Math.sin(elapsed * 0.5 + i) * 0.05 : -swing * 0.12;
      }
      return;
    }

    for (let i = 0; i < N; i++) {
      const a = agents[i];
      const active = !stormyOrLate || a.nightActive;
      if (!active) {
        headMesh.setMatrixAt(i, zeroMat);
        hairMesh.setMatrixAt(i, zeroMat);
        torsoMesh.setMatrixAt(i, zeroMat);
        pelvisMesh.setMatrixAt(i, zeroMat);
        bagMesh.setMatrixAt(i, zeroMat);
        legMesh.setMatrixAt(i * 2, zeroMat);
        legMesh.setMatrixAt(i * 2 + 1, zeroMat);
        shoeMesh.setMatrixAt(i * 2, zeroMat);
        shoeMesh.setMatrixAt(i * 2 + 1, zeroMat);
        armMesh.setMatrixAt(i * 2, zeroMat);
        armMesh.setMatrixAt(i * 2 + 1, zeroMat);
        continue;
      }

      const h = a.heightScale;
      const swing = a.standing ? 0 : Math.sin(a.stridePhase) * (a.speed > 1.8 ? 0.56 : 0.36);
      const bob = a.standing ? Math.sin(elapsed * 1.6 + i) * 0.005 : Math.abs(Math.sin(a.stridePhase)) * 0.028 * h;
      rootQuat.setFromAxisAngle(yAxis, a.yaw);

      const place = (
        inst: T.InstancedMesh,
        idx: number,
        lx: number,
        ly: number,
        lz: number,
        sx: number,
        sy: number,
        sz: number,
        pitch = 0,
      ) => {
        localOff.set(lx * h, ly * h + bob, lz * h).applyQuaternion(rootQuat);
        dummy.position.set(a.x + localOff.x, a.y + localOff.y, a.z + localOff.z);
        dummy.quaternion.copy(rootQuat);
        if (pitch !== 0) {
          partQuat.setFromAxisAngle(xAxis, pitch);
          dummy.quaternion.multiply(partQuat);
        }
        dummy.scale.set(sx * h, sy * h, sz * h);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      };

      const shoulderW = a.gender === 'male' ? 1.06 : 0.93;
      place(headMesh, i, 0, 1.56, 0.01, 0.96, 1.12, 1.0);
      place(hairMesh, i, 0, 1.59, -0.015, 1.0, a.gender === 'female' ? 1.24 : 1.0, 1.04);
      place(torsoMesh, i, 0, 1.18, 0, 1.12 * shoulderW, 1.0, 0.74);
      place(pelvisMesh, i, 0, 0.87, 0, 1.04, 1.0, 0.76);

      // Students wear backpack on back (-Z); teachers carry a flat lesson folder under arm (+X)
      if (a.role === 'student') {
        place(bagMesh, i, 0, 1.19, -0.14, 1.0, 1.0, 1.0);
      } else {
        place(bagMesh, i, 0.185, 1.02, 0.05, 0.26, 0.85, 1.65, 0.15);
      }

      for (let s = 0; s < 2; s++) {
        const side = s === 0 ? -1 : 1;
        const legAngle = side * swing;
        const armAngle = -side * swing * 0.82;

        // Leg pivoting roughly around hip y = 0.82
        const legOffZ = Math.sin(legAngle) * 0.18;
        const legOffY = 0.43 + (1 - Math.cos(legAngle)) * 0.04;
        place(legMesh, i * 2 + s, side * 0.084, legOffY, legOffZ, 1, 1, 1, -legAngle);

        const footZ = Math.sin(legAngle) * 0.36 + 0.03;
        const footY = 0.036 + Math.max(0, Math.sin(a.stridePhase + (s ? Math.PI : 0))) * 0.045;
        place(shoeMesh, i * 2 + s, side * 0.084, footY, footZ, 1, 1, 1, -legAngle * 0.35);

        // Arm tucked naturally against rounded shoulders (y = 1.38)
        const armZ = Math.sin(armAngle) * 0.14;
        place(armMesh, i * 2 + s, side * 0.178 * shoulderW, 1.13, armZ, 1, 1, 1, -armAngle);
      }
    }

    for (const m of allMeshes) m.instanceMatrix.needsUpdate = true;
  }

  // Initial pose
  syncMatrices(0, 0, 0);

  return {
    group,
    totalCount: N,
    studentCount,
    teacherCount,
    update(dt, elapsed, nightWeight, stormWeight, cameraPos) {
      const stormy = stormWeight > 0.45;
      const paceMul = stormy ? 1.42 : 1.0;

      for (const a of agents) {
        if (a.standing || a.route.length < 2) continue;
        if (!a.loop) {
          if (a.segment <= 0 && a.direction < 0) a.direction = 1;
          else if (a.segment >= a.route.length - 1 && a.direction > 0) a.direction = -1;
        }
        const v = a.speed * paceMul;
        const cur = a.route[a.segment];
        const nextIdx = a.loop
          ? (a.segment + (a.direction > 0 ? 1 : a.route.length - 1)) % a.route.length
          : T.MathUtils.clamp(a.segment + a.direction, 0, a.route.length - 1);
        const nxt = a.route[nextIdx];
        const segLen = Math.max(0.1, Math.hypot(nxt.x - cur.x, nxt.z - cur.z));

        a.progress += (v * dt) / segLen;
        if (a.progress >= 1) {
          a.progress -= 1;
          a.segment = nextIdx;
          if (!a.loop) {
            if (a.segment >= a.route.length - 1) {
              a.segment = a.route.length - 1;
              a.direction = -1;
            } else if (a.segment <= 0) {
              a.segment = 0;
              a.direction = 1;
            }
          }
        }

        const p0 = a.route[a.segment];
        const p1Idx = a.loop
          ? (a.segment + (a.direction > 0 ? 1 : a.route.length - 1)) % a.route.length
          : T.MathUtils.clamp(a.segment + a.direction, 0, a.route.length - 1);
        const p1 = a.route[p1Idx];
        a.x = T.MathUtils.lerp(p0.x, p1.x, a.progress);
        a.z = T.MathUtils.lerp(p0.z, p1.z, a.progress);
        a.y = siteLevel(a.x, a.z);
        a.yaw = Math.atan2(p1.x - p0.x, p1.z - p0.z);
        a.stridePhase += dt * v * 4.4;
      }

      syncMatrices(elapsed, nightWeight, stormWeight, cameraPos);
    },
  };
}
