import * as T from 'three';
import { SPORTS_COMPLEX } from '../../../classroom/campusPlan';
import {
  clearCharacterColliders,
  computeWalkerColliderGeometry,
  upsertCharacterCollider,
} from './characterCollision';
import { rosterByRole, type WorldPersonaMode } from './characterRoster';
import {
  createTintedGugaTexture,
  extractGugaAccessories,
  getCachedGugaSuitMask,
  getSharedGugaTextureCache,
  GUGA_PRESETS,
  loadGugaSuitMask,
  type GugaAccessoryId,
  type GugaPresetId,
  type GugaPresetMaterialBinding,
} from './gugaAppearance';
import {
  createRiggedGugaVisual,
  FATGUGA_BASE_HEIGHT_M,
  isRiggedGugaPrototype,
  updateRiggedGugaPose,
  type GugaRiggedVisual,
} from './gugaRiggedCharacter';
import { seededRandom } from '../../../classroom/parts';
import { plan } from '../../../classroom/plan';
import { createPlayerAvatar, getDefaultPlayerAvatar, registerDefaultPlayerAvatar } from './playerAvatar';
import { links, locate, siteLevel, type SitePoint } from '../../../classroom/site';

export interface CampusGugaAppearanceSummary {
  total: number;
  blackCount: number;
  blackRatio: number;
  byPreset: Record<GugaPresetId, number>;
  blackWithBackpack: number;
}

export interface CampusCrowdBuild {
  group: T.Group;
  totalCount: number;
  studentCount: number;
  teacherCount: number;
  gugaCount: number;
  appearanceSummary?: CampusGugaAppearanceSummary;
  refreshModels: () => void;
  setWorldPersonaMode: (mode: WorldPersonaMode) => void;
  getWorldPersonaMode: () => WorldPersonaMode;
  update: (
    dt: number,
    elapsed: number,
    nightWeight: number,
    stormWeight: number,
    cameraPos?: T.Vector3,
    playerPos?: T.Vector3 | null,
  ) => void;
}

type RoleKind = 'student' | 'teacher' | 'guga';

interface RouteWaypoint {
  x: number;
  z: number;
}

interface WalkerAgent {
  id: string;
  role: RoleKind;
  gender: 'female' | 'male';
  sheltered: boolean;
  nightActive: boolean;
  route: RouteWaypoint[];
  loop: boolean;
  standing: boolean;
  standingYaw: number;
  maxAvoidOffset: number;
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
  routeX: number;
  routeZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  avoidOffset: number;
  avoidSide: 1 | -1;
  avoidSideLocked: boolean;
  yieldFactor: number;
  motionWeight: number;
  gazeYawOffset: number;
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
  /** Max lateral sidestep distance from route centerline (kept tight on bridges/corridors) */
  maxAvoidOffset?: number;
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
      maxAvoidOffset: 0.65,
      agents: [
        { role: 'guga', speed: 0.96, nightActive: true, startT: 0.04 },
        { role: 'student', speed: 1.18, nightActive: true, startT: 0.24 },
        { role: 'teacher', speed: 1.04, nightActive: true, startT: 0.56 },
        { role: 'student', speed: 1.26, nightActive: false, startT: 0.84 },
      ],
    },
    // 1b. Idle FatGuga greeting at T1 corridor just south of 602 back door
    {
      route: worldWaypoints([[5.5, 5.6]]),
      standing: true,
      standingYaw: -2.86,
      maxAvoidOffset: 0,
      agents: [{ role: 'guga', speed: 0, nightActive: true, startT: 0 }],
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
      maxAvoidOffset: 0.65,
      agents: [
        { role: 'student', speed: 1.22, nightActive: true, startT: 0.12 },
        { role: 'guga', speed: 0.94, nightActive: true, startT: 0.28 },
        { role: 'teacher', speed: 1.02, nightActive: true, startT: 0.52 },
        { role: 'student', speed: 1.28, nightActive: false, startT: 0.8 },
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
      maxAvoidOffset: 1.05,
      agents: [
        { role: 'student', speed: 1.32, nightActive: true, startT: 0.14 },
        { role: 'guga', speed: 1.02, nightActive: true, startT: 0.3 },
        { role: 'teacher', speed: 1.08, nightActive: false, startT: 0.54 },
        { role: 'student', speed: 1.24, nightActive: false, startT: 0.8 },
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
      maxAvoidOffset: 1.05,
      agents: [
        { role: 'student', speed: 1.28, nightActive: true, startT: 0.22 },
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
      maxAvoidOffset: 1.15,
      agents: [
        { role: 'student', speed: 1.16, nightActive: true, startT: 0.12 },
        { role: 'guga', speed: 0.98, nightActive: true, startT: 0.28 },
        { role: 'teacher', speed: 1.02, nightActive: false, startT: 0.52 },
        { role: 'student', speed: 1.22, nightActive: false, startT: 0.78 },
      ],
    },
    // 6. South Plaza Standing Pair chatting calmly
    {
      route: planWaypoints([[234.5, 429.0]]),
      standing: true,
      standingYaw: 0.85,
      maxAvoidOffset: 0,
      agents: [{ role: 'student', speed: 0, startT: 0 }],
    },
    {
      route: planWaypoints([[235.6, 428.3]]),
      standing: true,
      standingYaw: -2.2,
      maxAvoidOffset: 0,
      agents: [{ role: 'student', speed: 0, startT: 0 }],
    },
    // 7. Pond Z-Jetty Concrete Boardwalk (follows exact plan.jetty centerline over the lake!)
    {
      route: planWaypoints([...plan.jetty].reverse() as SitePoint[]),
      maxAvoidOffset: 0.34,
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
      maxAvoidOffset: 0.55,
      agents: [
        { role: 'student', speed: 1.14, nightActive: false, startT: 0.3 },
        { role: 'student', speed: 1.18, nightActive: false, startT: 0.78 },
      ],
    },
    // 9. 400m Athletics Track Oval (joggers & walkers!)
    {
      route: buildTrackLoop(3.5),
      loop: true,
      maxAvoidOffset: 1.15,
      agents: [
        { role: 'student', speed: 2.35, nightActive: true, startT: 0.08 },
        { role: 'guga', speed: 1.85, nightActive: true, startT: 0.2 },
        { role: 'student', speed: 2.2, nightActive: false, startT: 0.38 },
        { role: 'student', speed: 1.38, nightActive: true, startT: 0.62 },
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
      maxAvoidOffset: 0.9,
      agents: [
        { role: 'student', speed: 1.26, nightActive: true, startT: 0.25 },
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
      maxAvoidOffset: 1.0,
      agents: [
        { role: 'student', speed: 1.3, nightActive: true, startT: 0.18 },
        { role: 'teacher', speed: 1.06, nightActive: false, startT: 0.52 },
        { role: 'student', speed: 1.26, nightActive: true, startT: 0.84 },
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
  guga?: GugaRiggedVisual;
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
        sharedShirtMat.transparent = false;
        sharedShirtMat.depthWrite = true;
      }
      obj.material = sharedShirtMat;
    } else {
      // Ensure skin/head/eyes/outfit meshes stay strictly opaque with solid depth writes
      mat.transparent = false;
      mat.depthWrite = true;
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

interface CampusGugaLookSpec {
  preset: GugaPresetId;
  extraAccessories?: readonly GugaAccessoryId[];
}

const COLOR_PRESET_CYCLE: readonly GugaPresetId[] = [
  'researcher-blue',
  'engineer-green',
  'agent-pink',
  'student-butter',
  'student-lavender',
];

// 36 campus FatGugas: 21 helper-black (58.3%, incl. 4 with Sculta backpack) + 15 multi-color/accessorized (3 each).
// Ensures T1 corridor outside 602 and nearby avenues show classic black majority alongside vibrant wardrobe variants.
const CAMPUS_GUGA_LINEUP: readonly CampusGugaLookSpec[] = [
  { preset: 'helper-black' }, // 0: T1 corridor outside 602
  { preset: 'engineer-green' }, // 1: T1 corridor (grass green + glasses + headphones)
  { preset: 'helper-black' }, // 2: T1 corridor
  { preset: 'agent-pink' }, // 3: T1 corridor (peach pink + red tie)
  { preset: 'helper-black' }, // 4: T1 corridor standing greeting at 602 back door
  { preset: 'helper-black', extraAccessories: ['backpack'] }, // 5: T1-T5 skywalk
  { preset: 'researcher-blue' }, // 6: T1-T5 skywalk
  { preset: 'helper-black' }, // 7: T1-T5 skywalk
  { preset: 'student-butter' }, // 8: T1-T5 skywalk (butter yellow + backpack)
  { preset: 'helper-black' }, // 9: Main Ave west
  { preset: 'engineer-green' }, // 10: Main Ave west
  { preset: 'helper-black' }, // 11: Main Ave west
  { preset: 'student-lavender' }, // 12: Main Ave west
  { preset: 'helper-black', extraAccessories: ['backpack'] }, // 13: Main Ave east
  { preset: 'agent-pink' }, // 14: Main Ave east
  { preset: 'helper-black' }, // 15: Main Ave east
  { preset: 'helper-black' }, // 16: South Plaza
  { preset: 'researcher-blue' }, // 17: South Plaza
  { preset: 'helper-black' }, // 18: South Plaza
  { preset: 'student-butter' }, // 19: South Plaza
  { preset: 'helper-black' }, // 20: South Plaza standing pair
  { preset: 'student-lavender' }, // 21: South Plaza standing pair
  { preset: 'helper-black' }, // 22: Pond Z-Jetty
  { preset: 'agent-pink' }, // 23: Pond Z-Jetty
  { preset: 'helper-black', extraAccessories: ['backpack'] }, // 24: Pond West Bank
  { preset: 'researcher-blue' }, // 25: Pond West Bank
  { preset: 'helper-black' }, // 26: 400m Track
  { preset: 'engineer-green' }, // 27: 400m Track
  { preset: 'helper-black' }, // 28: 400m Track
  { preset: 'student-butter' }, // 29: 400m Track
  { preset: 'helper-black' }, // 30: 400m Track
  { preset: 'helper-black', extraAccessories: ['backpack'] }, // 31: Basketball & TT Court
  { preset: 'student-lavender' }, // 32: Basketball & TT Court
  { preset: 'helper-black' }, // 33: Canteen & Dorm Road
  { preset: 'helper-black' }, // 34: Canteen & Dorm Road
  { preset: 'helper-black' }, // 35: Canteen & Dorm Road
];

function resolveCampusGugaLook(idx: number): CampusGugaLookSpec {
  if (idx < CAMPUS_GUGA_LINEUP.length) return CAMPUS_GUGA_LINEUP[idx];
  const slot = (idx - CAMPUS_GUGA_LINEUP.length) % 10;
  if (slot < 6) return { preset: 'helper-black' };
  return { preset: COLOR_PRESET_CYCLE[(idx + slot) % COLOR_PRESET_CYCLE.length] };
}

/**
 * Builds campus-wide walking and chatting figures:
 * - 'present' mode (default): all campus NPCs appear as individualized 37-bone FatGugas
 *   (strictly >55% classic black + multi-color masked presets & Sculta bone-mounted accessories).
 * - 'moment' mode: restores realistic MPFB2 CC0 walking students & teachers and hides FatGugas.
 */
export function buildCampusCrowd(
  prototypes?: Map<string, T.Group>,
  initialMode: WorldPersonaMode = 'present',
): CampusCrowdBuild {
  const group = new T.Group();
  group.name = 'campus-crowd';

  const presentGroup = new T.Group();
  presentGroup.name = 'campus-crowd-present';
  const momentGroup = new T.Group();
  momentGroup.name = 'campus-crowd-moment';
  group.add(presentGroup, momentGroup);

  // Reset walker colliders cleanly on rebuild (preserving classroom seated/teacher colliders)
  clearCharacterColliders('walker');

  const rng = seededRandom(20261214);
  const routes = buildCampusRoutes();
  const agents: WalkerAgent[] = [];

  let studentCount = 0;
  let teacherCount = 0;
  let gugaCount = 0;

  for (const def of routes) {
    for (const spec of def.agents) {
      const isTeacher = spec.role === 'teacher';
      const isGuga = spec.role === 'guga';
      if (isTeacher) teacherCount++;
      else if (isGuga) gugaCount++;
      else studentCount++;
      const gender: 'female' | 'male' = rng() < 0.5 ? 'female' : 'male';
      const init = sampleRoute(def.route, spec.startT, !!def.loop);
      const y = siteLevel(init.x, init.z);

      agents.push({
        id: `campus-walker-${agents.length}`,
        role: spec.role,
        gender,
        sheltered: !!def.sheltered,
        nightActive: !!spec.nightActive,
        route: def.route,
        loop: !!def.loop,
        standing: !!def.standing,
        standingYaw: def.standingYaw ?? 0,
        maxAvoidOffset: def.maxAvoidOffset ?? 0.9,
        segment: init.seg,
        progress: init.prog,
        direction: rng() < 0.5 ? 1 : -1,
        speed: spec.speed,
        stridePhase: rng() * Math.PI * 2,
        heightScale: isGuga
          ? FATGUGA_BASE_HEIGHT_M - 0.03 + rng() * 0.07
          : isTeacher
            ? 1.0 + (rng() - 0.3) * 0.04
            : 0.96 + rng() * 0.07,
        shirtHex: isTeacher
          ? TEACHER_SHIRTS[Math.floor(rng() * TEACHER_SHIRTS.length)]
          : STUDENT_SHIRTS[Math.floor(rng() * STUDENT_SHIRTS.length)],
        pantsHex: PANTS_COLORS[Math.floor(rng() * PANTS_COLORS.length)],
        hairHex: HAIR_COLORS[Math.floor(rng() * HAIR_COLORS.length)],
        skinHex: SKIN_COLORS[Math.floor(rng() * SKIN_COLORS.length)],
        bagHex: isTeacher ? 0x5c3e2e : rng() < 0.5 ? 0x1e2536 : 0x2b313a,
        routeX: init.x,
        routeZ: init.z,
        x: init.x,
        y,
        z: init.z,
        yaw: def.standing ? (def.standingYaw ?? 0) : init.yaw,
        avoidOffset: 0,
        avoidSide: 1,
        avoidSideLocked: false,
        yieldFactor: 1,
        motionWeight: def.standing ? 0 : 1,
        gazeYawOffset: 0,
      });
    }
  }

  const N = agents.length;
  let presentGugaVisuals: GugaRiggedVisual[] | null = null;
  let presentProxyBody: T.InstancedMesh | null = null;
  let presentProxyFace: T.InstancedMesh | null = null;
  let presentProxyColors: number[] = [];
  let appearanceSummary: CampusGugaAppearanceSummary | undefined;
  let glbVisuals: (GlbWalkerVisual | null)[] | null = null;
  let glbProxyTop: T.InstancedMesh | null = null;
  let glbProxyBottom: T.InstancedMesh | null = null;
  let allMeshes: T.InstancedMesh[] = [];
  let headMesh!: T.InstancedMesh;
  let hairMesh!: T.InstancedMesh;
  let torsoMesh!: T.InstancedMesh;
  let pelvisMesh!: T.InstancedMesh;
  let legMesh!: T.InstancedMesh;
  let shoeMesh!: T.InstancedMesh;
  let armMesh!: T.InstancedMesh;
  let bagMesh!: T.InstancedMesh;

  // Install models onto the existing walkers without resetting routes or collision IDs.
  function installModels() {
    const walkStudentProtos = rosterByRole('student-walking')
      .map((e) => prototypes?.get(e.id))
      .filter((g): g is T.Group => Boolean(g));
    const teacherProtos = rosterByRole('teacher')
      .map((e) => prototypes?.get(e.id))
      .filter((g): g is T.Group => Boolean(g));
    const gugaProto = rosterByRole('guga-walking')
      .map((e) => prototypes?.get(e.id))
      .find((g): g is T.Group => isRiggedGugaPrototype(g));
    const useGlbCrowd = walkStudentProtos.length > 0 && teacherProtos.length > 0;

    // Guest GLBs load independently, including when the campus cast is deferred.
    const player = getDefaultPlayerAvatar();
    if (!player) {
      const avatar = createPlayerAvatar(gugaProto);
      group.add(avatar.group);
      registerDefaultPlayerAvatar(avatar);
    } else if (gugaProto && !presentGugaVisuals) {
      player.setPrototype(gugaProto);
      if (player.group.parent !== group) group.add(player.group);
    }
    if (gugaProto && !presentGugaVisuals) {
      const scultaAccessories = extractGugaAccessories(prototypes);
      const cachedMask = getCachedGugaSuitMask();
      const sharedTexCache = getSharedGugaTextureCache();
      const presetMaterialPool = new Map<string, T.MeshStandardMaterial>();
      const pendingBindings: GugaPresetMaterialBinding[] = [];

      const byPreset: Record<GugaPresetId, number> = {
        'helper-black': 0,
        'researcher-blue': 0,
        'engineer-green': 0,
        'agent-pink': 0,
        'student-butter': 0,
        'student-lavender': 0,
      };
      let blackWithBackpack = 0;

      presentProxyColors = [];
      presentGugaVisuals = agents.map((a, idx) => {
        const gugaHeight =
          a.role === 'teacher'
            ? 1.24 + rng() * 0.08
            : a.role === 'guga'
              ? a.heightScale
              : FATGUGA_BASE_HEIGHT_M - 0.06 + rng() * 0.14;
        const look = resolveCampusGugaLook(idx);
        presentProxyColors.push(GUGA_PRESETS[look.preset].suitHex ?? 0x262930);
        byPreset[look.preset]++;
        if (look.preset === 'helper-black' && look.extraAccessories?.includes('backpack')) {
          blackWithBackpack++;
        }
        const gugaVis = createRiggedGugaVisual(gugaProto, gugaHeight, idx * 1.37, {
          appearancePreset: look.preset,
          extraAccessories: look.extraAccessories,
          scultaAccessories,
          maskImage: cachedMask,
          textureCache: sharedTexCache,
          materialPool: presetMaterialPool,
          pendingBindings,
        });
        gugaVis.root.userData.gugaPreset = look.preset;
        gugaVis.root.userData.gugaAccessories = gugaVis.accessoriesApplied ?? [];
        presentGroup.add(gugaVis.root);
        return gugaVis;
      });

      // Lightweight instanced FatGuga proxy for walkers >24m away (avoids 49.5k-tri 37-bone skinning at distance).
      const proxyBodyGeo = new T.CapsuleGeometry(0.24, 0.44, 4, 8);
      const proxyFaceGeo = new T.SphereGeometry(0.16, 8, 6);
      const proxyBodyMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.0 });
      const proxyFaceMat = new T.MeshStandardMaterial({ color: 0xf6efe4, roughness: 0.84, metalness: 0.0 });
      proxyBodyMat.userData.finish = 'character';
      proxyFaceMat.userData.finish = 'character';
      presentProxyBody = new T.InstancedMesh(proxyBodyGeo, proxyBodyMat, N);
      presentProxyFace = new T.InstancedMesh(proxyFaceGeo, proxyFaceMat, N);
      presentProxyBody.castShadow = false;
      presentProxyBody.receiveShadow = true;
      presentProxyFace.castShadow = false;
      presentProxyFace.receiveShadow = true;
      presentProxyBody.frustumCulled = false;
      presentProxyFace.frustumCulled = false;
      presentProxyBody.count = 0;
      presentProxyFace.count = 0;
      presentProxyBody.visible = false;
      presentProxyFace.visible = false;
      presentGroup.add(presentProxyBody, presentProxyFace);

      const blackCount = byPreset['helper-black'];
      appearanceSummary = {
        total: N,
        blackCount,
        blackRatio: N > 0 ? blackCount / N : 0,
        byPreset,
        blackWithBackpack,
      };
      presentGroup.userData.gugaAppearanceSummary = appearanceSummary;
      if (typeof document !== 'undefined') {
        document.body.dataset.gugaAppearanceSummary = JSON.stringify(appearanceSummary);
      }

      if (pendingBindings.length > 0 && !cachedMask) {
        void loadGugaSuitMask().then((maskImg) => {
          if (!maskImg) return;
          for (const binding of pendingBindings) {
            binding.material.map = createTintedGugaTexture(
              binding.baseMap,
              maskImg,
              binding.suitHex,
              sharedTexCache,
            );
            binding.material.needsUpdate = true;
          }
        });
      }
    }

    if (useGlbCrowd && !glbVisuals) {
      for (const mesh of allMeshes) {
        momentGroup.remove(mesh);
        mesh.dispose();
        mesh.geometry.dispose();
        const material = mesh.material as T.Material;
        material.dispose();
      }
      allMeshes = [];
      glbVisuals = agents.map((a, idx) => {
        if (a.role === 'guga') return null;
        const pool = a.role === 'teacher' ? teacherProtos : walkStudentProtos;
        const proto = pool[idx % pool.length];
        const vis = buildGlbWalkerVisual(proto, a.shirtHex, a.role);
        vis.root.scale.setScalar(a.heightScale);
        momentGroup.add(vis.root);
        return vis;
      });

      const topGeo = new T.CapsuleGeometry(0.16, 0.42, 4, 8);
      const botGeo = new T.CylinderGeometry(0.14, 0.12, 0.78, 8);
      const topMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.0 });
      const botMat = new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.0 });
      topMat.userData.finish = 'character';
      botMat.userData.finish = 'character';
      glbProxyTop = new T.InstancedMesh(topGeo, topMat, N);
      glbProxyBottom = new T.InstancedMesh(botGeo, botMat, N);
      glbProxyTop.castShadow = false;
      glbProxyBottom.castShadow = false;
      glbProxyTop.receiveShadow = true;
      glbProxyBottom.receiveShadow = true;
      glbProxyTop.frustumCulled = false;
      glbProxyBottom.frustumCulled = false;
      glbProxyTop.count = 0;
      glbProxyBottom.count = 0;
      glbProxyTop.visible = false;
      glbProxyBottom.visible = false;
      momentGroup.add(glbProxyTop, glbProxyBottom);
    }
  }
  installModels();
  if (!glbVisuals) {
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
      momentGroup.add(m);
    }
  }

  let personaMode: WorldPersonaMode = initialMode;
  let lastElapsed = 0;
  let lastNightWeight = 0;
  let lastStormWeight = 0;
  let lastCameraPos: T.Vector3 | undefined;

  const isAgentActive = (a: WalkerAgent, stormyOrLate: boolean): boolean => {
    if (personaMode === 'moment' && a.role === 'guga') return false;
    if (personaMode === 'present' && lastStormWeight <= 0.45 && a.role === 'guga') return true;
    return !stormyOrLate || a.nightActive;
  };

  const dummy = new T.Object3D();
  const rootQuat = new T.Quaternion();
  const partQuat = new T.Quaternion();
  const localOff = new T.Vector3();
  const yAxis = new T.Vector3(0, 1, 0);
  const xAxis = new T.Vector3(1, 0, 0);
  const zeroMat = new T.Matrix4().makeScale(0, 0, 0);

  const syncColliders = (nightWeight: number, stormWeight: number) => {
    const stormyOrLate = nightWeight > 0.68 || stormWeight > 0.45;
    const usingGugas = personaMode === 'present' && Boolean(presentGugaVisuals);
    for (let i = 0; i < N; i++) {
      const a = agents[i];
      const active = isAgentActive(a, stormyOrLate);
      const hScale = usingGugas && presentGugaVisuals ? presentGugaVisuals[i].heightScale : a.heightScale;
      const bounds = computeWalkerColliderGeometry(a.y, hScale, usingGugas);
      upsertCharacterCollider({
        id: a.id,
        x: a.x,
        z: a.z,
        minY: a.y - 0.05,
        maxY: bounds.topY,
        radius: bounds.radius,
        kind: 'walker',
        headX: a.x,
        headZ: a.z,
        headMinY: bounds.headMinY,
        headMaxY: bounds.headMaxY,
        headRadius: bounds.headRadius,
        active,
      });
    }
  };

  const proxyTint = new T.Color();
  function syncMatrices(elapsed: number, nightWeight: number, stormWeight: number, cameraPos?: T.Vector3) {
    const stormyOrLate = nightWeight > 0.68 || stormWeight > 0.45;
    const showPresentGugas = personaMode === 'present' && Boolean(presentGugaVisuals);
    presentGroup.visible = showPresentGugas;
    momentGroup.visible = !showPresentGugas;
    const inside602 = Boolean(cameraPos && Math.abs(cameraPos.x) < 4.5 && Math.abs(cameraPos.z) < 5.5 && cameraPos.y < 3.8);
    const highAerial = Boolean(cameraPos && cameraPos.y > 68);

    if (showPresentGugas && presentGugaVisuals) {
      let proxyCount = 0;
      const riggedCutSq = inside602 ? 18 * 18 : 24 * 24;
      const farCutSq = inside602 ? 30 * 30 : 84 * 84;
      for (let i = 0; i < N; i++) {
        const a = agents[i];
        const gugaVis = presentGugaVisuals[i];
        const active = isAgentActive(a, stormyOrLate);
        const dx = cameraPos ? a.x - cameraPos.x : 0;
        const dz = cameraPos ? a.z - cameraPos.z : 0;
        const dSq = dx * dx + dz * dz;
        const useRigged = active && !highAerial && dSq < riggedCutSq;
        gugaVis.root.visible = useRigged;
        if (useRigged) {
          gugaVis.root.position.set(a.x, a.y, a.z);
          gugaVis.root.rotation.y = a.yaw;
          updateRiggedGugaPose(gugaVis, {
            elapsed,
            stridePhase: a.stridePhase,
            speed: a.speed,
            motionWeight: a.motionWeight,
            standing: a.standing,
            gazeYawOffset: a.gazeYawOffset,
          });
        } else if (active && !highAerial && dSq < farCutSq && presentProxyBody && presentProxyFace) {
          const hs = gugaVis.heightScale;
          const bob = a.standing ? 0 : Math.abs(Math.sin(a.stridePhase)) * 0.025 * a.motionWeight;
          dummy.position.set(a.x, a.y + 0.48 * hs + bob, a.z);
          dummy.rotation.set(0, a.yaw, 0);
          dummy.scale.set(hs, hs, hs);
          dummy.updateMatrix();
          presentProxyBody.setMatrixAt(proxyCount, dummy.matrix);
          presentProxyBody.setColorAt(proxyCount, proxyTint.setHex(presentProxyColors[i] ?? 0x262930));

          const fwdX = Math.sin(a.yaw) * 0.14 * hs;
          const fwdZ = Math.cos(a.yaw) * 0.14 * hs;
          dummy.position.set(a.x + fwdX, a.y + 0.66 * hs + bob, a.z + fwdZ);
          dummy.scale.set(hs, hs * 0.9, hs * 0.85);
          dummy.updateMatrix();
          presentProxyFace.setMatrixAt(proxyCount, dummy.matrix);
          proxyCount++;
        }
      }
      if (presentProxyBody && presentProxyFace) {
        presentProxyBody.count = proxyCount;
        presentProxyFace.count = proxyCount;
        presentProxyBody.visible = proxyCount > 0;
        presentProxyFace.visible = proxyCount > 0;
        if (proxyCount > 0) {
          presentProxyBody.instanceMatrix.needsUpdate = true;
          if (presentProxyBody.instanceColor) presentProxyBody.instanceColor.needsUpdate = true;
          presentProxyFace.instanceMatrix.needsUpdate = true;
        }
      }
      return;
    }

    if (glbVisuals) {
      let proxyCount = 0;
      const glbCutSq = inside602 ? 24 * 24 : 34 * 34;
      const farCutSq = inside602 ? 32 * 32 : 86 * 86;
      for (let i = 0; i < N; i++) {
        const a = agents[i];
        const vis = glbVisuals[i];
        if (!vis) continue;
        const active = isAgentActive(a, stormyOrLate);
        const dx = cameraPos ? a.x - cameraPos.x : 0;
        const dz = cameraPos ? a.z - cameraPos.z : 0;
        const dSq = dx * dx + dz * dz;
        const useGlb = active && !highAerial && dSq < glbCutSq;
        vis.root.visible = useGlb;
        if (useGlb) {
          const moveAmp = a.standing ? 0 : a.motionWeight;
          const swing = Math.sin(a.stridePhase) * (a.speed > 1.8 ? 0.42 : 0.31) * moveAmp;
          const bob = Math.abs(Math.sin(a.stridePhase)) * 0.022 * moveAmp;
          vis.root.position.set(a.x, a.y + bob, a.z);
          vis.root.rotation.y = a.yaw;
          if (vis.leftLeg) vis.leftLeg.rotation.x = swing;
          if (vis.rightLeg) vis.rightLeg.rotation.x = -swing;
          if (vis.leftArm) vis.leftArm.rotation.x = -swing * 0.78;
          if (vis.rightArm) vis.rightArm.rotation.x = swing * 0.78;
          if (vis.head) {
            const idleHead = a.standing ? Math.sin(elapsed * 0.9 + i) * 0.16 : Math.sin(elapsed * 0.6 + i) * 0.06;
            vis.head.rotation.y = idleHead + a.gazeYawOffset;
          }
          if (vis.torso) vis.torso.rotation.y = a.standing ? Math.sin(elapsed * 0.5 + i) * 0.05 : -swing * 0.12;
        } else if (active && !highAerial && dSq < farCutSq && glbProxyTop && glbProxyBottom) {
          const h = a.heightScale;
          const bob = a.standing ? 0 : Math.abs(Math.sin(a.stridePhase)) * 0.022 * a.motionWeight;
          dummy.position.set(a.x, a.y + 1.24 * h + bob, a.z);
          dummy.rotation.set(0, a.yaw, 0);
          dummy.scale.set(h, h, h);
          dummy.updateMatrix();
          glbProxyTop.setMatrixAt(proxyCount, dummy.matrix);
          glbProxyTop.setColorAt(proxyCount, proxyTint.setHex(a.shirtHex));

          dummy.position.set(a.x, a.y + 0.42 * h + bob, a.z);
          dummy.updateMatrix();
          glbProxyBottom.setMatrixAt(proxyCount, dummy.matrix);
          glbProxyBottom.setColorAt(proxyCount, proxyTint.setHex(a.pantsHex));
          proxyCount++;
        }
      }
      if (glbProxyTop && glbProxyBottom) {
        glbProxyTop.count = proxyCount;
        glbProxyBottom.count = proxyCount;
        glbProxyTop.visible = proxyCount > 0;
        glbProxyBottom.visible = proxyCount > 0;
        if (proxyCount > 0) {
          glbProxyTop.instanceMatrix.needsUpdate = true;
          if (glbProxyTop.instanceColor) glbProxyTop.instanceColor.needsUpdate = true;
          glbProxyBottom.instanceMatrix.needsUpdate = true;
          if (glbProxyBottom.instanceColor) glbProxyBottom.instanceColor.needsUpdate = true;
        }
      }
      return;
    }

    for (let i = 0; i < N; i++) {
      const a = agents[i];
      const active = isAgentActive(a, stormyOrLate);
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
      const moveAmp = a.standing ? 0 : a.motionWeight;
      const swing = Math.sin(a.stridePhase) * (a.speed > 1.8 ? 0.56 : 0.36) * moveAmp;
      const bob =
        a.standing || moveAmp < 0.08
          ? Math.sin(elapsed * 1.6 + i) * 0.005
          : Math.abs(Math.sin(a.stridePhase)) * 0.028 * h * moveAmp;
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

  // Initial pose & collider registration
  syncMatrices(0, 0, 0);
  syncColliders(0, 0);

  // Shortest signed angular difference in [-PI, PI]
  const wrapAngle = (rad: number): number => {
    let a = rad;
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  };

  const HARD_PLAYER_MIN_DIST = 0.68; // > walker radius (0.36) + player radius (0.196) + near-plane safety

  const setWorldPersonaMode = (mode: WorldPersonaMode) => {
    if (personaMode === mode) return;
    personaMode = mode;
    syncColliders(lastNightWeight, lastStormWeight);
    syncMatrices(lastElapsed, lastNightWeight, lastStormWeight, lastCameraPos);
  };

  return {
    group,
    totalCount: N,
    studentCount,
    teacherCount,
    gugaCount,
    get appearanceSummary() { return appearanceSummary; },
    refreshModels() {
      installModels();
      syncColliders(lastNightWeight, lastStormWeight);
      syncMatrices(lastElapsed, lastNightWeight, lastStormWeight, lastCameraPos);
    },
    setWorldPersonaMode,
    getWorldPersonaMode: () => personaMode,
    update(dt, elapsed, nightWeight, stormWeight, cameraPos, playerPos) {
      lastElapsed = elapsed;
      lastNightWeight = nightWeight;
      lastStormWeight = stormWeight;
      lastCameraPos = cameraPos;

      const stormy = stormWeight > 0.45;
      const stormyOrLate = nightWeight > 0.68 || stormy;
      const paceMul = stormy ? 1.42 : 1.0;
      const avoidPos = playerPos !== undefined ? playerPos : cameraPos;

      for (const a of agents) {
        const active = isAgentActive(a, stormyOrLate);
        if (a.standing || a.route.length < 2) {
          // Subtle polite glance toward nearby player for chatting students
          let targetGaze = 0;
          if (active && avoidPos && Math.abs(avoidPos.y - (a.y + 1.0)) < 2.4) {
            const dx = avoidPos.x - a.x;
            const dz = avoidPos.z - a.z;
            if (dx * dx + dz * dz < 2.2 * 2.2) {
              const toPlayerYaw = Math.atan2(dx, dz);
              targetGaze = T.MathUtils.clamp(wrapAngle(toPlayerYaw - a.yaw), -0.42, 0.42);
            }
          }
          a.gazeYawOffset = T.MathUtils.damp(a.gazeYawOffset, targetGaze, 5, dt);
          continue;
        }

        if (!a.loop) {
          if (a.segment <= 0 && a.direction < 0) a.direction = 1;
          else if (a.segment >= a.route.length - 1 && a.direction > 0) a.direction = -1;
        }

        const cur = a.route[a.segment];
        const nextIdx = a.loop
          ? (a.segment + (a.direction > 0 ? 1 : a.route.length - 1)) % a.route.length
          : T.MathUtils.clamp(a.segment + a.direction, 0, a.route.length - 1);
        const nxt = a.route[nextIdx];
        const segDx = nxt.x - cur.x;
        const segDz = nxt.z - cur.z;
        const segLen = Math.max(0.1, Math.hypot(segDx, segDz));
        const dirX = segDx / segLen;
        const dirZ = segDz / segLen;
        // Right-hand perpendicular normal in XZ plane
        const perpX = dirZ;
        const perpZ = -dirX;

        const playerNearVertically = Boolean(
          active && avoidPos && Math.abs(avoidPos.y - (a.y + 1.0)) < 2.4,
        );

        let targetOffset = 0;
        let targetYield = 1;
        let targetGaze = 0;

        if (playerNearVertically && avoidPos) {
          const rDx = avoidPos.x - a.routeX;
          const rDz = avoidPos.z - a.routeZ;
          const distRoute = Math.hypot(rDx, rDz);

          const pDx = avoidPos.x - a.x;
          const pDz = avoidPos.z - a.z;
          const distActual = Math.hypot(pDx, pDz);

          const fwdDist = pDx * dirX + pDz * dirZ;
          const latPlayer = rDx * perpX + rDz * perpZ;

          if (distActual < 2.1 || distRoute < 2.1) {
            if (!a.avoidSideLocked) {
              // Pick the side away from the player and lock it until passed so NPC never zigzags
              a.avoidSide = latPlayer >= 0 ? -1 : 1;
              a.avoidSideLocked = true;
            }
          } else if (distActual > 2.45 && distRoute > 2.45) {
            a.avoidSideLocked = false;
          }

          // Smooth lateral sidestep when approaching player within ~2.3m (peaks before 1.35m on wide avenues)
          if (fwdDist > -0.9 && fwdDist < 2.5 && Math.min(distRoute, distActual) < 2.4) {
            const desiredClearLat = 1.18;
            const signedGap = a.avoidSide * latPlayer;
            const neededMag = Math.max(0, desiredClearLat + signedGap);
            const proximityWeight = 1 - T.MathUtils.smoothstep(Math.min(distRoute, distActual), 1.35, 2.4);
            targetOffset = T.MathUtils.clamp(
              a.avoidSide * neededMag * proximityWeight,
              -a.maxAvoidOffset,
              a.maxAvoidOffset,
            );
          }

          // Polite yield/stop if player stands directly in our path and sidestep cannot clear safely
          const projectedLatGap = Math.abs(latPlayer - targetOffset);
          if (fwdDist > -0.15 && fwdDist < 1.55 && projectedLatGap < 0.96) {
            if (distActual < 1.15) {
              targetYield = 0;
            } else {
              targetYield = T.MathUtils.smoothstep(distActual, 1.12, 1.6);
            }
          }
          if (distActual < 0.88 && fwdDist > -0.3) {
            targetYield = 0;
          }

          if (distActual < 1.85) {
            const toPlayerYaw = Math.atan2(pDx, pDz);
            targetGaze = T.MathUtils.clamp(wrapAngle(toPlayerYaw - a.yaw), -0.45, 0.45);
          }
        } else {
          a.avoidSideLocked = false;
        }

        a.avoidOffset = T.MathUtils.damp(a.avoidOffset, targetOffset, 5.2, dt);
        a.yieldFactor = T.MathUtils.damp(
          a.yieldFactor,
          targetYield,
          targetYield < a.yieldFactor ? 15 : 5.5,
          dt,
        );
        a.gazeYawOffset = T.MathUtils.damp(a.gazeYawOffset, targetGaze, 6, dt);

        const prevX = a.x;
        const prevZ = a.z;
        const v = a.speed * paceMul * a.yieldFactor;

        if (v > 0.005) {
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
        }

        const p0 = a.route[a.segment];
        const p1Idx = a.loop
          ? (a.segment + (a.direction > 0 ? 1 : a.route.length - 1)) % a.route.length
          : T.MathUtils.clamp(a.segment + a.direction, 0, a.route.length - 1);
        const p1 = a.route[p1Idx];
        const fDx = p1.x - p0.x;
        const fDz = p1.z - p0.z;
        const fLen = Math.max(0.1, Math.hypot(fDx, fDz));
        const fDirX = fDx / fLen;
        const fDirZ = fDz / fLen;
        const fPerpX = fDirZ;
        const fPerpZ = -fDirX;

        a.routeX = T.MathUtils.lerp(p0.x, p1.x, a.progress);
        a.routeZ = T.MathUtils.lerp(p0.z, p1.z, a.progress);

        let candX = a.routeX + fPerpX * a.avoidOffset;
        let candZ = a.routeZ + fPerpZ * a.avoidOffset;

        // Hard non-penetration safety clamp: an NPC can NEVER step into the player's camera sphere
        if (playerNearVertically && avoidPos) {
          const hDx = candX - avoidPos.x;
          const hDz = candZ - avoidPos.z;
          const hDist = Math.hypot(hDx, hDz);
          if (hDist < HARD_PLAYER_MIN_DIST) {
            if (a.maxAvoidOffset <= 0.45) {
              // Narrow walkway (e.g. Pond Z-Jetty over water): stay strictly on deck by backing off along route
              const prevDist = Math.hypot(prevX - avoidPos.x, prevZ - avoidPos.z);
              if (prevDist >= HARD_PLAYER_MIN_DIST) {
                candX = prevX;
                candZ = prevZ;
              } else {
                const backPush = HARD_PLAYER_MIN_DIST - hDist + 0.02;
                candX -= fDirX * backPush;
                candZ -= fDirZ * backPush;
              }
            } else if (hDist > 1e-4) {
              const scale = HARD_PLAYER_MIN_DIST / hDist;
              candX = avoidPos.x + hDx * scale;
              candZ = avoidPos.z + hDz * scale;
            } else {
              candX = avoidPos.x + fPerpX * a.avoidSide * HARD_PLAYER_MIN_DIST;
              candZ = avoidPos.z + fPerpZ * a.avoidSide * HARD_PLAYER_MIN_DIST;
            }
          }
        }

        a.x = candX;
        a.z = candZ;
        a.y = siteLevel(a.x, a.z);

        const moveDx = a.x - prevX;
        const moveDz = a.z - prevZ;
        const stepDist = Math.hypot(moveDx, moveDz);
        const effSpeed = dt > 1e-4 ? stepDist / dt : 0;
        const routeYaw = Math.atan2(fDirX, fDirZ);
        const targetYaw = effSpeed > 0.2 ? Math.atan2(moveDx, moveDz) : routeYaw;
        a.yaw = a.yaw + wrapAngle(targetYaw - a.yaw) * (1 - Math.exp(-dt * 8));

        const targetMotion = T.MathUtils.clamp(effSpeed / Math.max(0.4, a.speed * paceMul), 0, 1);
        a.motionWeight = T.MathUtils.damp(a.motionWeight, targetMotion, 10, dt);
        const isGugaStride = personaMode === 'present' ? Boolean(presentGugaVisuals) : a.role === 'guga';
        a.stridePhase += stepDist * (isGugaStride ? 6.6 : 4.4);
      }

      syncColliders(nightWeight, stormWeight);
      syncMatrices(elapsed, nightWeight, stormWeight, cameraPos);
    },
  };
}
