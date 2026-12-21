import * as T from 'three';
import {
  ADMIN_OFFICE,
  BINGGONG_BLDG,
  CAMPUS_GATES,
  CAMPUS_PERIMETER,
  CAMPUS_SHEDS,
  CANTEEN_BLDG,
  DORM_CORRIDORS,
  MAIN_COMPLEX,
  N1_BLDG,
  SPORTS_COMPLEX,
  STUDENT_DORMS,
  SW_CORNER_BLDG,
  TEACHER_DORM,
  UNDERGROUND_GARAGE,
} from '../campus/campusPlan';
import {
  addBox,
  clearMeshCutouts,
  registerDoorwayCutout,
  registerRoofHatchCutout,
  type SolidCollider3D,
} from '../campus/parts';
import { plan } from '../campus/plan';
import {
  annex,
  arts,
  artsWing,
  bay,
  centre,
  edges,
  grade,
  hall,
  libraryWing,
  links,
  locate,
  m1EastWing,
  northern,
  parapet,
  registerCampusInteriorProvider,
  rotunda,
  stairWidth,
  unlocate,
  wall,
  type SitePoint,
  type WallSegment,
} from '../campus/site';
import { ROOM } from '../campus/constants';
import type { ClassroomTextures } from '../environment/textures';
import type { CampusWeatheredPalette } from '../environment/weathering';

export type BuildingDoorStyle = 'glass' | 'wood' | 'metal' | 'scroll' | 'gate' | 'enamel';

export interface BuildingDoorSpec {
  id: string;
  label: string;
  hingeX: number;
  floorY: number;
  hingeZ: number;
  baseRotY: number;
  width: number;
  height: number;
  doubleLeaf: boolean;
  swingSign: 1 | -1;
  style: BuildingDoorStyle;
  centerX: number;
  centerZ: number;
  cosY: number;
  sinY: number;
  thickness: number;
  /** Optional initial open state (true for pre-opened classroom doors) */
  initialOpen?: boolean;
  /** Optional custom max open angle in radians */
  maxOpenAngle?: number;
  /** Optional paired door ID (toggles together, e.g. adjacent portal leaves) */
  pairedId?: string;
}

interface DoorRuntimeEntry {
  spec: BuildingDoorSpec;
  isOpen: boolean;
}

interface StairwellSpec {
  id: string;
  /** World center X, Z of stairwell shaft */
  cx: number;
  cz: number;
  rotY: number;
  cosY: number;
  sinY: number;
  /** Length along local X (landing + flightRun + midLanding) */
  flightRun: number;
  landingLen: number;
  midLandingLen: number;
  /** Total width along local Z (split into 2 lanes: -Z return, +Z climb) */
  width: number;
  /** Floor elevations in ascending order (last element may be rooftop) */
  floorHeights: readonly number[];
  /** +1 = climb lane (+Z) goes from +X toward -X; -1 = opposite */
  climbDirX: 1 | -1;
  hasRooftopPenthouse: boolean;
}

interface FloorRegion {
  id: string;
  floorHeights: readonly number[];
  /** Optional OBB check */
  obb?: { cx: number; cz: number; hw: number; hd: number; cosY: number; sinY: number };
  /** Optional polygon check in world space */
  poly?: readonly SitePoint[];
  /** Optional inner courtyard hole polygon in world space */
  holePoly?: readonly SitePoint[];
  /** Rectangular cutouts (stairwell shafts) in local coordinates of the region */
  cutouts: readonly {
    cx: number;
    cz: number;
    hw: number;
    hd: number;
    cosY: number;
    sinY: number;
    minFloorIdx: number;
    maxFloorIdx: number;
  }[];
  /** Optional stepped grandstand tier sampler */
  customSampler?: (x: number, z: number, currentFootY: number) => number | null;
}

interface WallSegment3D {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  minY: number;
  maxY: number;
  isOpen?: () => boolean;
}

interface BuildingBucket {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  colliders: SolidCollider3D[];
  segments: WallSegment3D[];
}

export interface RectOpeningSpec {
  id: string;
  label: string;
  side: 'north' | 'south' | 'east' | 'west';
  /** Position along the wall axis (local Z for north/south walls, local X for east/west walls) */
  offset: number;
  width: number;
  height: number;
  floorIdx: number;
  doubleLeaf?: boolean;
  swingSign?: 1 | -1;
  style?: BuildingDoorStyle;
  /** If true, open portal with no physical door leaf (e.g. corridor skywalk connection) */
  openPortal?: boolean;
}

export interface RectStairSpec {
  id: string;
  localX: number;
  localZ: number;
  width: number;
  flightRun: number;
  landingLen?: number;
  midLandingLen?: number;
  rotLocal?: number;
  fromFloor?: number;
  toFloor?: number;
  hasRooftopPenthouse?: boolean;
  penthouseExitSide?: 'north' | 'south' | 'east' | 'west';
  /** If true, omit ground-floor stair visuals (e.g. only upper floors) */
  skipGroundFloor?: boolean;
}

export interface RectBuildingSetup {
  id: string;
  name: string;
  cx: number;
  cy: number;
  deg: number;
  /** Size along local X (North-South in plan) and local Z (East-West in plan) */
  sizeX: number;
  sizeZ: number;
  wallThick?: number;
  floorHeights: readonly number[];
  /** Optional open top rooftop elevation (if different from last floorHeight) */
  rooftopY: number;
  parapetHeight?: number;
  openings: readonly RectOpeningSpec[];
  stairs: readonly RectStairSpec[];
  /** Whether to generate interior corridor partition & room bays */
  interiorStyle?: 'dorm' | 'canteen' | 'n1' | 'office' | 'sw-front' | 'sw-rear' | 'guardroom';
  /** If true, exterior shell already exists elsewhere; only build interior slabs/stairs/walls inside */
  interiorOnly?: boolean;
  /** Optional rooftop obstacle exclusion (e.g., N1 solar panels or SW dome) */
  skipRooftopParapet?: boolean;
}

interface PolyOpeningSpec {
  id: string;
  label: string;
  edgeIdx: number;
  /** Fraction [0..1] along the edge for the doorway center */
  tCenter: number;
  width: number;
  height: number;
  floorIdx: number;
  doubleLeaf?: boolean;
  swingSign?: 1 | -1;
  style?: BuildingDoorStyle;
  openPortal?: boolean;
}

export interface PolyBuildingSetup {
  id: string;
  name: string;
  polyWorld: readonly SitePoint[];
  holeWorld?: readonly SitePoint[];
  wallThick?: number;
  floorHeights: readonly number[];
  rooftopY: number;
  parapetHeight?: number;
  openings: readonly PolyOpeningSpec[];
  stairs: readonly {
    id: string;
    worldX: number;
    worldZ: number;
    rotY: number;
    width: number;
    flightRun: number;
    hasRooftopPenthouse?: boolean;
    penthouseExitSide?: 'front' | 'back' | 'left' | 'right';
  }[];
  /** If true, skip generating outer walls because `campus.ts` already draws them (we register DoorwayCutouts instead!) */
  usesExternalShell?: boolean;
  /** If true, roof patch at `rooftopY` is in `campus.ts` (we register RoofHatchCutouts instead!) */
  usesExternalRoofPatch?: boolean;
  interiorStyle?: 'library' | 'hall' | 'rotunda' | 'east-wing' | 'arts' | 'admin' | 'binggong';
}

// ============================================================================
// Internal Registries
// ============================================================================

let initialized = false;
let doorOpenLookup: ((id: string) => boolean) | null = null;

const doorSpecs: BuildingDoorSpec[] = [];
const doorEntries = new Map<string, DoorRuntimeEntry>();
const stairwells: StairwellSpec[] = [];
const floorRegions: FloorRegion[] = [];
const buckets: BuildingBucket[] = [];
const rectVisualBuilders: Map<string, (g: T.Group, tex: ClassroomTextures, pal: CampusWeatheredPalette) => void> =
  new Map();
const polyVisualBuilders: Map<string, (g: T.Group, tex: ClassroomTextures, pal: CampusWeatheredPalette) => void> =
  new Map();
const extraVisualBuilders: ((g: T.Group, tex: ClassroomTextures, pal: CampusWeatheredPalette) => void)[] = [];

const wallSegmentBuf: WallSegment[] = [];
const colliderQueryBuf: SolidCollider3D[] = [];

export function setBuildingDoorOpenLookup(fn: (id: string) => boolean): void {
  doorOpenLookup = fn;
}

export function isBuildingDoorOpen(id: string): boolean {
  if (doorOpenLookup) return doorOpenLookup(id);
  return doorEntries.get(id)?.isOpen ?? false;
}

export function getBuildingDoorSpecs(): readonly BuildingDoorSpec[] {
  ensureCampusInteriorsRegistered();
  return doorSpecs;
}

function planRotToWorldYaw(deg: number): number {
  return ((plan.t1[2] - deg) * Math.PI) / 180;
}

function localToWorld(
  cx: number,
  cz: number,
  cosY: number,
  sinY: number,
  lx: number,
  lz: number,
): [number, number] {
  return [cx + lx * cosY + lz * sinY, cz - lx * sinY + lz * cosY];
}

function worldToLocal(
  cx: number,
  cz: number,
  cosY: number,
  sinY: number,
  wx: number,
  wz: number,
): [number, number] {
  const dx = wx - cx;
  const dz = wz - cz;
  return [dx * cosY - dz * sinY, dx * sinY + dz * cosY];
}

function pointInPoly(x: number, z: number, poly: readonly SitePoint[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const zi = poly[i][1];
    const xj = poly[j][0];
    const zj = poly[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function createBucket(minX: number, maxX: number, minZ: number, maxZ: number): BuildingBucket {
  const b: BuildingBucket = {
    minX: minX - 4,
    maxX: maxX + 4,
    minZ: minZ - 4,
    maxZ: maxZ + 4,
    colliders: [],
    segments: [],
  };
  buckets.push(b);
  return b;
}

function pushBucketBox(
  bucket: BuildingBucket,
  wx: number,
  wz: number,
  w: number,
  d: number,
  minY: number,
  maxY: number,
  rotY: number,
  kind: SolidCollider3D['kind'],
  tag: string,
  opts?: { isOpen?: () => boolean; add2DSegment?: boolean },
): void {
  if (w <= 0.005 || d <= 0.005 || maxY <= minY + 0.005) return;
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  bucket.colliders.push({
    x: wx,
    z: wz,
    hw: w * 0.5,
    hd: d * 0.5,
    minY,
    maxY,
    rotY,
    cosY,
    sinY,
    isOpen: opts?.isOpen,
    kind,
    tag,
  });
  if (opts?.add2DSegment) {
    if (w >= d) {
      const [ax, az] = localToWorld(wx, wz, cosY, sinY, -w * 0.5, 0);
      const [bx, bz] = localToWorld(wx, wz, cosY, sinY, w * 0.5, 0);
      bucket.segments.push({ ax, az, bx, bz, minY, maxY, isOpen: opts.isOpen });
    } else {
      const [ax, az] = localToWorld(wx, wz, cosY, sinY, 0, -d * 0.5);
      const [bx, bz] = localToWorld(wx, wz, cosY, sinY, 0, d * 0.5);
      bucket.segments.push({ ax, az, bx, bz, minY, maxY, isOpen: opts.isOpen });
    }
  }
}

function registerInteractiveDoor(
  bucket: BuildingBucket,
  params: {
    id: string;
    label: string;
    centerX: number;
    centerZ: number;
    floorY: number;
    baseRotY: number;
    width: number;
    height: number;
    doubleLeaf: boolean;
    swingSign: 1 | -1;
    style: BuildingDoorStyle;
    thickness?: number;
    initialOpen?: boolean;
    maxOpenAngle?: number;
    pairedId?: string;
  },
): void {
  const thickness = params.thickness ?? 0.08;
  const cosY = Math.cos(params.baseRotY);
  const sinY = Math.sin(params.baseRotY);
  const [hingeX, hingeZ] = localToWorld(params.centerX, params.centerZ, cosY, sinY, 0, -params.width * 0.5);
  const spec: BuildingDoorSpec = {
    id: params.id,
    label: params.label,
    hingeX,
    floorY: params.floorY,
    hingeZ,
    baseRotY: params.baseRotY,
    width: params.width,
    height: params.height,
    doubleLeaf: params.doubleLeaf,
    swingSign: params.swingSign,
    style: params.style,
    centerX: params.centerX,
    centerZ: params.centerZ,
    cosY,
    sinY,
    thickness,
    initialOpen: params.initialOpen,
    maxOpenAngle: params.maxOpenAngle,
    pairedId: params.pairedId,
  };
  doorSpecs.push(spec);
  doorEntries.set(spec.id, { spec, isOpen: Boolean(params.initialOpen) });
  pushBucketBox(
    bucket,
    params.centerX,
    params.centerZ,
    thickness + 0.08,
    params.width,
    params.floorY,
    params.floorY + params.height,
    params.baseRotY,
    'door',
    `door:${params.id}`,
    {
      isOpen: () => isBuildingDoorOpen(params.id),
      add2DSegment: true,
    },
  );
}

// ============================================================================
// Stairwell Registration, Height Sampling & Mesh Builder
// ============================================================================

function addDoglegStairwell(
  bucket: BuildingBucket,
  opts: {
    id: string;
    cx: number;
    cz: number;
    rotY: number;
    width: number;
    flightRun: number;
    landingLen: number;
    midLandingLen: number;
    floorHeights: readonly number[];
    climbDirX: 1 | -1;
    hasRooftopPenthouse: boolean;
    penthouseExitSide?: 'front' | 'back' | 'left' | 'right';
    penthouseWallMat?: 'wall' | 'glass';
    skipGroundFloor?: boolean;
  },
): {
  spec: StairwellSpec;
  buildMeshes: (parent: T.Group, pal: CampusWeatheredPalette) => void;
} {
  const cosY = Math.cos(opts.rotY);
  const sinY = Math.sin(opts.rotY);
  const spec: StairwellSpec = {
    id: opts.id,
    cx: opts.cx,
    cz: opts.cz,
    rotY: opts.rotY,
    cosY,
    sinY,
    flightRun: opts.flightRun,
    landingLen: opts.landingLen,
    midLandingLen: opts.midLandingLen,
    width: opts.width,
    floorHeights: opts.floorHeights,
    climbDirX: opts.climbDirX,
    hasRooftopPenthouse: opts.hasRooftopPenthouse,
  };
  stairwells.push(spec);

  const halfW = opts.width * 0.5;
  const laneW = halfW - 0.08;
  const halfRun = opts.flightRun * 0.5;
  const minY = opts.floorHeights[0];
  const maxY = opts.floorHeights[opts.floorHeights.length - 1];
  const shaftTopY = opts.hasRooftopPenthouse ? maxY + 2.75 : maxY;
  const totalLenX = opts.flightRun + opts.landingLen + opts.midLandingLen;
  const shaftMidX = opts.climbDirX * ((opts.landingLen - opts.midLandingLen) * 0.5);

  // Center handrail dividing climb (+Z) and return (-Z) flights
  const [divWx, divWz] = localToWorld(opts.cx, opts.cz, cosY, sinY, 0, 0);
  pushBucketBox(bucket, divWx, divWz, opts.flightRun, 0.14, minY, shaftTopY, opts.rotY, 'railing', `${opts.id}-divider`, {
    add2DSegment: true,
  });

  // Side walls enclosing mid-landing & flank edges above 1F (leaving floor landing side open to corridor!)
  const midXCenter = -opts.climbDirX * (halfRun + opts.midLandingLen * 0.5);
  const [midWx, midWz] = localToWorld(opts.cx, opts.cz, cosY, sinY, midXCenter, 0);
  pushBucketBox(bucket, midWx, midWz, 0.2, opts.width, minY, shaftTopY, opts.rotY, 'wall', `${opts.id}-mid-wall`, {
    add2DSegment: true,
  });

  for (const s of [-1, 1]) {
    const [flWx, flWz] = localToWorld(opts.cx, opts.cz, cosY, sinY, shaftMidX, s * (halfW - 0.08));
    pushBucketBox(bucket, flWx, flWz, totalLenX, 0.18, minY, shaftTopY, opts.rotY, 'wall', `${opts.id}-flank`, {
      add2DSegment: true,
    });
  }

  // Top floor safety guardrail on the unused climb (+Z) lane so players cannot fall down shaft
  const landEdgeX = opts.climbDirX * halfRun;
  const [railWx, railWz] = localToWorld(opts.cx, opts.cz, cosY, sinY, landEdgeX, halfW * 0.5);
  pushBucketBox(bucket, railWx, railWz, 0.16, halfW, maxY - 0.3, maxY + 1.25, opts.rotY, 'railing', `${opts.id}-top-guard`, {
    add2DSegment: true,
  });

  // Rooftop stairhead penthouse + [E] door onto rooftop
  const doorLaneW = Math.max(1.05, halfW - 0.16);
  const penthouseExitDoorWidth = doorLaneW;
  if (opts.hasRooftopPenthouse) {
    const pentMinY = maxY;
    const pentMaxY = maxY + 2.7;
    const exitX = opts.climbDirX * (halfRun + opts.landingLen);
    const doorCenterZ = -doorLaneW * 0.5;
    // Wall next to doorway on exit face (+Z half)
    const [pwWx, pwWz] = localToWorld(opts.cx, opts.cz, cosY, sinY, exitX, halfW * 0.5);
    pushBucketBox(bucket, pwWx, pwWz, 0.22, halfW, pentMinY, pentMaxY, opts.rotY, 'wall', `${opts.id}-pent-wall`, {
      add2DSegment: true,
    });
    // Interactive [E] rooftop exit door on the return (-Z) lane
    const [pdWx, pdWz] = localToWorld(opts.cx, opts.cz, cosY, sinY, exitX, doorCenterZ);
    const doorRotY = opts.climbDirX === 1 ? opts.rotY : opts.rotY + Math.PI;
    registerInteractiveDoor(bucket, {
      id: `${opts.id}-roof-door`,
      label: '天台楼梯门',
      centerX: pdWx,
      centerZ: pdWz,
      floorY: maxY,
      baseRotY: doorRotY,
      width: penthouseExitDoorWidth,
      height: 2.15,
      doubleLeaf: false,
      swingSign: 1,
      style: 'metal',
    });
    // Penthouse roof slab
    const [prWx, prWz] = localToWorld(opts.cx, opts.cz, cosY, sinY, shaftMidX, 0);
    pushBucketBox(bucket, prWx, prWz, totalLenX + 0.3, opts.width + 0.3, pentMaxY - 0.1, pentMaxY + 0.18, opts.rotY, 'roof', `${opts.id}-pent-roof`);
  }

  const buildMeshes = (parent: T.Group, pal: CampusWeatheredPalette) => {
    const g = new T.Group();
    g.position.set(opts.cx, 0, opts.cz);
    g.rotation.y = opts.rotY;

    const treadMat = pal.cement;
    const nosingMat = pal.rock;
    const railMat = pal.mullion;
    const wallMat = opts.penthouseWallMat === 'glass' ? pal.glass : pal.wallStucco;
    const numFloors = opts.floorHeights.length;

    for (let f = 0; f < numFloors - 1; f++) {
      if (f === 0 && opts.skipGroundFloor) continue;
      const y0 = opts.floorHeights[f];
      const y1 = opts.floorHeights[f + 1];
      const riseTotal = y1 - y0;
      const steps1 = 9;
      const steps2 = 9;
      const midY = y0 + riseTotal * (steps1 / (steps1 + steps2));

      // Mid-landing slab
      const midX = -opts.climbDirX * (halfRun + opts.midLandingLen * 0.5);
      addBox(g, treadMat, midX, midY - 0.1, 0, opts.midLandingLen, 0.2, opts.width - 0.24);
      // Floor landing slab at y1
      const landX = opts.climbDirX * (halfRun + opts.landingLen * 0.5);
      addBox(g, treadMat, landX, y1 - 0.1, 0, opts.landingLen, 0.2, opts.width - 0.24);

      // Flight 1 (+Z lane): climbs from (climbDirX * halfRun, y0) -> (-climbDirX * halfRun, midY)
      const stepRun1 = opts.flightRun / steps1;
      const stepRise1 = (midY - y0) / steps1;
      for (let s = 0; s < steps1; s++) {
        const sx = opts.climbDirX * halfRun - opts.climbDirX * (s + 0.5) * stepRun1;
        const sy = y0 + (s + 1) * stepRise1;
        addBox(g, treadMat, sx, sy - stepRise1 * 0.55, halfW * 0.5, stepRun1 + 0.03, stepRise1 + 0.08, laneW);
        addBox(g, nosingMat, sx + opts.climbDirX * (stepRun1 * 0.44), sy + 0.005, halfW * 0.5, 0.04, 0.015, laneW - 0.04);
      }

      // Flight 2 (-Z lane): climbs from (-climbDirX * halfRun, midY) -> (climbDirX * halfRun, y1)
      const stepRun2 = opts.flightRun / steps2;
      const stepRise2 = (y1 - midY) / steps2;
      for (let s = 0; s < steps2; s++) {
        const sx = -opts.climbDirX * halfRun + opts.climbDirX * (s + 0.5) * stepRun2;
        const sy = midY + (s + 1) * stepRise2;
        addBox(g, treadMat, sx, sy - stepRise2 * 0.55, -halfW * 0.5, stepRun2 + 0.03, stepRise2 + 0.08, laneW);
        addBox(g, nosingMat, sx - opts.climbDirX * (stepRun2 * 0.44), sy + 0.005, -halfW * 0.5, 0.04, 0.015, laneW - 0.04);
      }

      // Sloped center divider handrail
      const ang1 = Math.atan2(midY - y0, opts.flightRun);
      const len1 = Math.hypot(opts.flightRun, midY - y0);
      addBox(g, railMat, 0, (y0 + midY) * 0.5 + 0.88, 0.05, len1, 0.05, 0.05, 0, 0, -opts.climbDirX * ang1);
      const ang2 = Math.atan2(y1 - midY, opts.flightRun);
      const len2 = Math.hypot(opts.flightRun, y1 - midY);
      addBox(g, railMat, 0, (midY + y1) * 0.5 + 0.88, -0.05, len2, 0.05, 0.05, 0, 0, opts.climbDirX * ang2);
    }

    // Flank walls & mid-landing end wall (from 1F up to top of stairwell / penthouse)
    const wallH = shaftTopY - minY;
    const wallMidY = (minY + shaftTopY) * 0.5;
    addBox(g, wallMat, midXCenter, wallMidY, 0, 0.18, wallH, opts.width);
    for (const s of [-1, 1]) {
      addBox(g, wallMat, shaftMidX, wallMidY, s * (halfW - 0.08), totalLenX, wallH, 0.16);
    }

    // Top floor safety guardrail on climb (+Z) half
    addBox(g, railMat, landEdgeX, maxY + 0.92, halfW * 0.5, 0.05, 0.05, laneW);
    addBox(g, railMat, landEdgeX, maxY + 0.48, halfW * 0.5, 0.04, 0.04, laneW);
    addBox(g, railMat, landEdgeX, maxY + 0.46, halfW * 0.5, 0.04, 0.92, 0.04);

    if (opts.hasRooftopPenthouse) {
      const pentH = 2.7;
      const exitX = opts.climbDirX * (halfRun + opts.landingLen);
      // Solid half on climb lane + lintel above exit door
      addBox(g, pal.wallStucco, exitX, maxY + pentH * 0.5, halfW * 0.5, 0.2, pentH, halfW);
      addBox(g, pal.wallStucco, exitX, maxY + 2.15 + (pentH - 2.15) * 0.5, -halfW * 0.5, 0.2, pentH - 2.15, halfW);
      // Rooftop penthouse cap roof
      addBox(g, pal.coping, shaftMidX, maxY + pentH + 0.08, 0, totalLenX + 0.32, 0.22, opts.width + 0.32);
    }

    g.traverse((o) => {
      o.userData.interiorGenerated = true;
    });
    parent.add(g);
  };

  return { spec, buildMeshes };
}

function sampleSingleStairwell(sw: StairwellSpec, x: number, z: number, currentFootY: number): number | null {
  const [lx, lz] = worldToLocal(sw.cx, sw.cz, sw.cosY, sw.sinY, x, z);
  const halfW = sw.width * 0.5;
  const halfRun = sw.flightRun * 0.5;
  if (Math.abs(lz) > halfW + 0.08) return null;
  const minLx = sw.climbDirX === 1 ? -halfRun - sw.midLandingLen : -halfRun - sw.landingLen;
  const maxLx = sw.climbDirX === 1 ? halfRun + sw.landingLen : halfRun + sw.midLandingLen;
  if (lx < minLx - 0.08 || lx > maxLx + 0.08) return null;

  const candidates: number[] = [];
  const xNorm = lx * sw.climbDirX; // +halfRun = floor landing side, -halfRun = mid-landing side
  const n = sw.floorHeights.length;

  if (xNorm >= halfRun) {
    for (let f = 0; f < n; f++) candidates.push(sw.floorHeights[f]);
  } else if (xNorm <= -halfRun) {
    for (let f = 0; f < n - 1; f++) {
      const y0 = sw.floorHeights[f];
      const y1 = sw.floorHeights[f + 1];
      candidates.push(y0 + (y1 - y0) * 0.5);
    }
  } else if (lz >= 0) {
    // Climb lane (+Z): goes UP from xNorm = +halfRun (y0) to xNorm = -halfRun (midY)
    const t = T.MathUtils.clamp((halfRun - xNorm) / sw.flightRun, 0, 1);
    for (let f = 0; f < n - 1; f++) {
      const y0 = sw.floorHeights[f];
      const y1 = sw.floorHeights[f + 1];
      const midY = y0 + (y1 - y0) * 0.5;
      candidates.push(y0 + t * (midY - y0));
    }
  } else {
    // Return lane (-Z): goes UP from xNorm = -halfRun (midY) to xNorm = +halfRun (y1)
    const u = T.MathUtils.clamp((xNorm + halfRun) / sw.flightRun, 0, 1);
    for (let f = 0; f < n - 1; f++) {
      const y0 = sw.floorHeights[f];
      const y1 = sw.floorHeights[f + 1];
      const midY = y0 + (y1 - y0) * 0.5;
      candidates.push(midY + u * (y1 - midY));
    }
  }

  let best = candidates[0];
  let bestDist = Math.abs(best - currentFootY);
  for (let i = 1; i < candidates.length; i++) {
    const d = Math.abs(candidates[i] - currentFootY);
    if (d < bestDist) {
      bestDist = d;
      best = candidates[i];
    }
  }
  // Keep vertical stair tracking anchored on active flight when turning cleanly on landings
  if (bestDist > 0.85 && Math.abs(lx - (sw.climbDirX === 1 ? -halfRun : halfRun)) <= 0.18) {
    const landingCandidates: number[] = [];
    for (let f = 0; f < n - 1; f++) {
      const y0 = sw.floorHeights[f];
      const y1 = sw.floorHeights[f + 1];
      landingCandidates.push(y0 + (y1 - y0) * 0.5);
    }
    for (const c of landingCandidates) {
      const d = Math.abs(c - currentFootY);
      if (d < bestDist) {
        bestDist = d;
        best = c;
      }
    }
  }
  return best;
}

// ============================================================================
// Modular Rectangular Building Interior Generator
// ============================================================================

function splitWallIntervals(
  spanMin: number,
  spanMax: number,
  openings: readonly { center: number; width: number; height: number }[],
): {
  solidSegs: [number, number][];
  lintels: { center: number; width: number; bottomY: number }[];
} {
  const sorted = [...openings].sort((a, b) => a.center - b.center);
  const solidSegs: [number, number][] = [];
  const lintels: { center: number; width: number; bottomY: number }[] = [];
  let cursor = spanMin;
  for (const op of sorted) {
    const a = Math.max(spanMin, op.center - op.width * 0.5);
    const b = Math.min(spanMax, op.center + op.width * 0.5);
    if (a > cursor + 0.04) solidSegs.push([cursor, a]);
    if (b > a + 0.04) lintels.push({ center: (a + b) * 0.5, width: b - a, bottomY: op.height });
    cursor = Math.max(cursor, b);
  }
  if (spanMax > cursor + 0.04) solidSegs.push([cursor, spanMax]);
  return { solidSegs, lintels };
}

function addSlabsAroundCutouts(
  parent: T.Group | null,
  mat: T.Material | null,
  bucket: BuildingBucket,
  cx: number,
  cz: number,
  rotY: number,
  cosY: number,
  sinY: number,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  slabTopY: number,
  slabThick: number,
  cutouts: readonly { minX: number; maxX: number; minZ: number; maxZ: number }[],
  kind: 'slab' | 'roof',
  tag: string,
): void {
  // Split [minX, maxX] x [minZ, maxZ] using an exact 2D grid of cutout boundaries
  const xs = [minX, maxX];
  const zs = [minZ, maxZ];
  for (const c of cutouts) {
    if (c.minX > minX + 0.02 && c.minX < maxX - 0.02) xs.push(c.minX);
    if (c.maxX > minX + 0.02 && c.maxX < maxX - 0.02) xs.push(c.maxX);
    if (c.minZ > minZ + 0.02 && c.minZ < maxZ - 0.02) zs.push(c.minZ);
    if (c.maxZ > minZ + 0.02 && c.maxZ < maxZ - 0.02) zs.push(c.maxZ);
  }
  xs.sort((a, b) => a - b);
  zs.sort((a, b) => a - b);

  const midY = slabTopY - slabThick * 0.5;
  for (let ix = 0; ix < xs.length - 1; ix++) {
    const x0 = xs[ix];
    const x1 = xs[ix + 1];
    if (x1 - x0 < 0.03) continue;
    const mx = (x0 + x1) * 0.5;
    for (let iz = 0; iz < zs.length - 1; iz++) {
      const z0 = zs[iz];
      const z1 = zs[iz + 1];
      if (z1 - z0 < 0.03) continue;
      const mz = (z0 + z1) * 0.5;
      const insideCutout = cutouts.some(
        (c) => mx > c.minX && mx < c.maxX && mz > c.minZ && mz < c.maxZ,
      );
      if (insideCutout) continue;
      if (parent && mat) {
        addBox(parent, mat, mx, midY, mz, x1 - x0, slabThick, z1 - z0);
      }
      const [wx, wz] = localToWorld(cx, cz, cosY, sinY, mx, mz);
      pushBucketBox(bucket, wx, wz, x1 - x0, z1 - z0, slabTopY - slabThick, slabTopY, rotY, kind, tag);
    }
  }
}

function registerRectBuilding(spec: RectBuildingSetup): void {
  const [cx, cz] = locate([spec.cx, spec.cy]);
  const rotY = planRotToWorldYaw(spec.deg);
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const hx = spec.sizeX * 0.5;
  const hz = spec.sizeZ * 0.5;
  const wallT = spec.wallThick ?? 0.28;
  const radius = Math.hypot(hx, hz);
  const bucket = createBucket(cx - radius, cx + radius, cz - radius, cz + radius);

  const allLevels = [...spec.floorHeights, spec.rooftopY];
  const stairBuilders: ((parent: T.Group, pal: CampusWeatheredPalette) => void)[] = [];
  const stairCutouts: {
    cx: number;
    cz: number;
    hw: number;
    hd: number;
    cosY: number;
    sinY: number;
    minFloorIdx: number;
    maxFloorIdx: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
  }[] = [];

  for (const st of spec.stairs) {
    const fromF = st.fromFloor ?? 0;
    const toF = st.toFloor ?? allLevels.length - 1;
    const stairHeights = allLevels.slice(fromF, toF + 1);
    const [swWx, swWz] = localToWorld(cx, cz, cosY, sinY, st.localX, st.localZ);
    const swRot = rotY + (st.rotLocal ?? 0);
    const landingLen = st.landingLen ?? 1.4;
    const midLen = st.midLandingLen ?? 1.3;
    const { buildMeshes } = addDoglegStairwell(bucket, {
      id: `${spec.id}-${st.id}`,
      cx: swWx,
      cz: swWz,
      rotY: swRot,
      width: st.width,
      flightRun: st.flightRun,
      landingLen,
      midLandingLen: midLen,
      floorHeights: stairHeights,
      climbDirX: 1,
      hasRooftopPenthouse: st.hasRooftopPenthouse ?? toF === allLevels.length - 1,
      skipGroundFloor: st.skipGroundFloor,
    });
    stairBuilders.push(buildMeshes);

    // Cutout excludes the floor landing (+X end) so stepping onto upper floors is solid!
    const cutMinX = st.localX - st.flightRun * 0.5 - midLen;
    const cutMaxX = st.localX + st.flightRun * 0.5 + 0.06;
    const cutMinZ = st.localZ - st.width * 0.5 + 0.1;
    const cutMaxZ = st.localZ + st.width * 0.5 - 0.1;
    stairCutouts.push({
      cx: swWx - Math.cos(swRot) * (midLen * 0.5),
      cz: swWz + Math.sin(swRot) * (midLen * 0.5),
      hw: (st.flightRun + midLen) * 0.5,
      hd: st.width * 0.5,
      cosY: Math.cos(swRot),
      sinY: Math.sin(swRot),
      minFloorIdx: fromF + 1,
      maxFloorIdx: toF,
      minX: cutMinX,
      maxX: cutMaxX,
      minZ: cutMinZ,
      maxZ: cutMaxZ,
    });
  }

  floorRegions.push({
    id: spec.id,
    floorHeights: allLevels,
    obb: { cx, cz, hw: hx + 0.08, hd: hz + 0.08, cosY, sinY },
    cutouts: stairCutouts,
  });

  // Register interactive doors for openings
  for (const op of spec.openings) {
    if (op.openPortal) continue;
    const fy = allLevels[op.floorIdx];
    let lx = 0;
    let lz = 0;
    let baseRot = rotY;
    if (op.side === 'north') {
      lx = -hx + wallT * 0.5;
      lz = op.offset;
      baseRot = rotY + Math.PI;
    } else if (op.side === 'south') {
      lx = hx - wallT * 0.5;
      lz = op.offset;
      baseRot = rotY;
    } else if (op.side === 'east') {
      lx = op.offset;
      lz = -hz + wallT * 0.5;
      baseRot = rotY + Math.PI * 0.5;
    } else {
      lx = op.offset;
      lz = hz - wallT * 0.5;
      baseRot = rotY - Math.PI * 0.5;
    }
    const [wx, wz] = localToWorld(cx, cz, cosY, sinY, lx, lz);
    registerInteractiveDoor(bucket, {
      id: `${spec.id}-${op.id}`,
      label: op.label,
      centerX: wx,
      centerZ: wz,
      floorY: fy,
      baseRotY: baseRot,
      width: op.width,
      height: op.height,
      doubleLeaf: op.doubleLeaf ?? op.width >= 1.6,
      swingSign: op.swingSign ?? 1,
      style: op.style ?? 'glass',
    });
  }

  // Register wall colliders per floor & rooftop parapet
  const numStoreys = allLevels.length - 1;
  for (let f = 0; f < numStoreys; f++) {
    const fMin = allLevels[f];
    const fMax = allLevels[f + 1];
    for (const side of ['north', 'south', 'east', 'west'] as const) {
      const sideOps = spec.openings
        .filter((o) => o.side === side && o.floorIdx === f)
        .map((o) => ({ center: o.offset, width: o.width, height: o.height }));
      const isNS = side === 'north' || side === 'south';
      const span = isNS ? hz - wallT : hx - wallT;
      const { solidSegs, lintels } = splitWallIntervals(-span, span, sideOps);
      const fixedCoord =
        side === 'north' ? -hx + wallT * 0.5 : side === 'south' ? hx - wallT * 0.5 : side === 'east' ? -hz + wallT * 0.5 : hz - wallT * 0.5;

      for (const [a, b] of solidSegs) {
        const mid = (a + b) * 0.5;
        const len = b - a;
        const [wx, wz] = localToWorld(cx, cz, cosY, sinY, isNS ? fixedCoord : mid, isNS ? mid : fixedCoord);
        pushBucketBox(
          bucket,
          wx,
          wz,
          isNS ? wallT : len,
          isNS ? len : wallT,
          fMin,
          fMax,
          rotY,
          'wall',
          `${spec.id}-f${f}-${side}`,
          { add2DSegment: true },
        );
      }
      for (const ln of lintels) {
        if (fMax <= fMin + ln.bottomY + 0.05) continue;
        const [wx, wz] = localToWorld(cx, cz, cosY, sinY, isNS ? fixedCoord : ln.center, isNS ? ln.center : fixedCoord);
        pushBucketBox(
          bucket,
          wx,
          wz,
          isNS ? wallT : ln.width,
          isNS ? ln.width : wallT,
          fMin + ln.bottomY,
          fMax,
          rotY,
          'wall',
          `${spec.id}-f${f}-${side}-lintel`,
        );
      }
    }
  }

  // Rooftop perimeter parapet railings
  const paraH = spec.parapetHeight ?? 1.15;
  if (!spec.skipRooftopParapet) {
    const rMin = spec.rooftopY - 0.1;
    const rMax = spec.rooftopY + paraH;
    for (const s of [-1, 1]) {
      const [wxNS, wzNS] = localToWorld(cx, cz, cosY, sinY, s * (hx - 0.15), 0);
      pushBucketBox(bucket, wxNS, wzNS, 0.28, spec.sizeZ, rMin, rMax, rotY, 'railing', `${spec.id}-roof-para-ns`, {
        add2DSegment: true,
      });
      const [wxEW, wzEW] = localToWorld(cx, cz, cosY, sinY, 0, s * (hz - 0.15));
      pushBucketBox(bucket, wxEW, wzEW, spec.sizeX, 0.28, rMin, rMax, rotY, 'railing', `${spec.id}-roof-para-ew`, {
        add2DSegment: true,
      });
    }
  }

  // Interior partition walls (corridors for dorms/offices)
  if (spec.interiorStyle === 'dorm') {
    const corrHalf = 1.15;
    for (let f = 0; f < numStoreys; f++) {
      const fMin = allLevels[f];
      const fMax = allLevels[f + 1];
      for (const s of [-1, 1]) {
        // Leave central entrance cross-aisle and stairwell bays clear
        for (const [za, zb] of [
          [-hz + 1.5, -hz * 0.34 - 2.6],
          [-hz * 0.34 + 2.6, -2.0],
          [2.0, hz * 0.34 - 2.6],
          [hz * 0.34 + 2.6, hz - 3.6],
        ] as const) {
          if (zb - za < 0.6) continue;
          const [wx, wz] = localToWorld(cx, cz, cosY, sinY, s * corrHalf, (za + zb) * 0.5);
          pushBucketBox(bucket, wx, wz, 0.16, zb - za, fMin, fMax, rotY, 'wall', `${spec.id}-corr-wall`, {
            add2DSegment: true,
          });
        }
      }
    }
  }

  // Register floor slabs + rooftop slab colliders NOW (so collision always exists even before mesh mount)
  for (let f = 0; f < allLevels.length; f++) {
    const activeCutouts = stairCutouts.filter((c) => f >= c.minFloorIdx && f <= c.maxFloorIdx);
    addSlabsAroundCutouts(
      null,
      null,
      bucket,
      cx,
      cz,
      rotY,
      cosY,
      sinY,
      -hx,
      hx,
      -hz,
      hz,
      allLevels[f],
      0.22,
      activeCutouts,
      f === allLevels.length - 1 ? 'roof' : 'slab',
      `${spec.id}-slab-${f}`,
    );
  }

  // Visual mesh builder called by zones/*.ts / campusLandmarks3d.ts
  rectVisualBuilders.set(spec.id, (g, _tex, pal) => {
    const root = new T.Group();
    root.position.set(cx, 0, cz);
    root.rotation.y = rotY;

    const wallMat =
      spec.interiorStyle === 'canteen'
        ? pal.wallCanteen
        : spec.interiorStyle === 'dorm' ||
            spec.interiorStyle === 'n1' ||
            spec.interiorStyle === 'guardroom' ||
            spec.interiorStyle === 'sw-front' ||
            spec.interiorStyle === 'sw-rear'
          ? pal.wallDorm
          : spec.interiorStyle === 'office'
            ? pal.wallWarmStone
            : pal.wallStucco;
    const floorMat = spec.interiorStyle === 'canteen' || spec.interiorStyle === 'n1' ? pal.cement : pal.officeFloorTile;

    // 1. Exterior walls with doorway openings (unless exterior shell is drawn separately)
    if (!spec.interiorOnly) {
      for (let f = 0; f < numStoreys; f++) {
        const fMin = allLevels[f];
        const fMax = allLevels[f + 1];
        const visualMin = f === 0 ? Math.min(fMin, grade - 0.08) : fMin;
        const fH = fMax - visualMin;
        for (const side of ['north', 'south', 'east', 'west'] as const) {
          const sideOps = spec.openings
            .filter((o) => o.side === side && o.floorIdx === f)
            .map((o) => ({ center: o.offset, width: o.width, height: o.height }));
          const isNS = side === 'north' || side === 'south';
          const span = isNS ? hz : hx;
          const { solidSegs, lintels } = splitWallIntervals(-span, span, sideOps);
          const fixedCoord =
            side === 'north'
              ? -hx + wallT * 0.5
              : side === 'south'
                ? hx - wallT * 0.5
                : side === 'east'
                  ? -hz + wallT * 0.5
                  : hz - wallT * 0.5;
          for (const [a, b] of solidSegs) {
            const len = b - a;
            const mid = (a + b) * 0.5;
            addBox(
              root,
              wallMat,
              isNS ? fixedCoord : mid,
              (visualMin + fMax) * 0.5,
              isNS ? mid : fixedCoord,
              isNS ? wallT : len,
              fH,
              isNS ? len : wallT,
            );
          }
          for (const ln of lintels) {
            const lh = fMax - (fMin + ln.bottomY);
            if (lh > 0.05) {
              addBox(
                root,
                wallMat,
                isNS ? fixedCoord : ln.center,
                fMin + ln.bottomY + lh * 0.5,
                isNS ? ln.center : fixedCoord,
                isNS ? wallT : ln.width,
                lh,
                isNS ? ln.width : wallT,
              );
            }
          }
        }
      }
    }

    // 2. Floor slabs & rooftop deck (with stairwell holes)
    for (let f = 0; f < allLevels.length; f++) {
      const activeCutouts = stairCutouts.filter((c) => f >= c.minFloorIdx && f <= c.maxFloorIdx);
      const isRoof = f === allLevels.length - 1;
      const xs = [-hx, hx];
      const zs = [-hz, hz];
      for (const c of activeCutouts) {
        if (c.minX > -hx + 0.02 && c.minX < hx - 0.02) xs.push(c.minX);
        if (c.maxX > -hx + 0.02 && c.maxX < hx - 0.02) xs.push(c.maxX);
        if (c.minZ > -hz + 0.02 && c.minZ < hz - 0.02) zs.push(c.minZ);
        if (c.maxZ > -hz + 0.02 && c.maxZ < hz - 0.02) zs.push(c.maxZ);
      }
      xs.sort((a, b) => a - b);
      zs.sort((a, b) => a - b);
      for (let ix = 0; ix < xs.length - 1; ix++) {
        for (let iz = 0; iz < zs.length - 1; iz++) {
          const x0 = xs[ix],
            x1 = xs[ix + 1],
            z0 = zs[iz],
            z1 = zs[iz + 1];
          if (x1 - x0 < 0.03 || z1 - z0 < 0.03) continue;
          const mx = (x0 + x1) * 0.5;
          const mz = (z0 + z1) * 0.5;
          if (activeCutouts.some((c) => mx > c.minX && mx < c.maxX && mz > c.minZ && mz < c.maxZ)) continue;
          addBox(root, isRoof ? pal.coping : floorMat, mx, allLevels[f] - 0.11, mz, x1 - x0, 0.22, z1 - z0);
        }
      }
    }

    // 3. Rooftop parapet coping
    if (!spec.skipRooftopParapet && !spec.interiorOnly) {
      for (const s of [-1, 1]) {
        addBox(root, pal.coping, s * (hx - 0.14), spec.rooftopY + paraH * 0.5, 0, 0.26, paraH, spec.sizeZ);
        addBox(root, pal.coping, 0, spec.rooftopY + paraH * 0.5, s * (hz - 0.14), spec.sizeX, paraH, 0.26);
      }
    }

    // 4. Interior corridor partitions, columns & thematic furnishings
    if (spec.interiorStyle === 'dorm') {
      const corrHalf = 1.15;
      for (let f = 0; f < numStoreys; f++) {
        const fy = allLevels[f];
        const fh = allLevels[f + 1] - fy;
        for (const s of [-1, 1]) {
          for (const [za, zb] of [
            [-hz + 1.5, -hz * 0.34 - 2.6],
            [-hz * 0.34 + 2.6, -2.0],
            [2.0, hz * 0.34 - 2.6],
            [hz * 0.34 + 2.6, hz - 3.6],
          ] as const) {
            if (zb - za < 0.6) continue;
            addBox(root, pal.wallStucco, s * corrHalf, fy + fh * 0.5, (za + zb) * 0.5, 0.16, fh - 0.22, zb - za);
          }
        }
      }
    } else if (spec.interiorStyle === 'canteen' || spec.interiorStyle === 'n1') {
      const colsX = spec.interiorStyle === 'canteen' ? [-14, -4, 6, 16] : [-5, 5];
      const colsZ = spec.interiorStyle === 'canteen' ? [-16, -6, 6, 16] : [-16, -6, 6, 16];
      const topFloorY = allLevels[numStoreys];
      for (const px of colsX) {
        for (const pz of colsZ) {
          addBox(root, pal.wallStucco, px, (allLevels[0] + topFloorY) * 0.5, pz, 0.56, topFloorY - allLevels[0], 0.56);
          const [wx, wz] = localToWorld(cx, cz, cosY, sinY, px, pz);
          pushBucketBox(bucket, wx, wz, 0.6, 0.6, allLevels[0], topFloorY, rotY, 'prop', `${spec.id}-col`);
        }
      }
      if (spec.interiorStyle === 'canteen') {
        // Long dining tables in bays clear of main aisle & central stair
        for (let f = 0; f < numStoreys; f++) {
          const fy = allLevels[f];
          for (const tx of [-18, -10, 10, 18]) {
            for (const tz of [-12, 12]) {
              addBox(root, pal.woodDeck, tx, fy + 0.76, tz, 2.2, 0.08, 1.1);
              addBox(root, pal.mullion, tx, fy + 0.38, tz, 1.8, 0.72, 0.12);
            }
          }
        }
      }
    }

    // 5. Entrance granite steps when 1F slab is raised above grade
    if (spec.floorHeights[0] > grade + 0.08) {
      for (const op of spec.openings) {
        if (op.floorIdx !== 0 || op.openPortal) continue;
        const stepOut = 0.65;
        const sx =
          op.side === 'north' ? -hx - stepOut : op.side === 'south' ? hx + stepOut : op.offset;
        const sz =
          op.side === 'east' ? -hz - stepOut : op.side === 'west' ? hz + stepOut : op.offset;
        const isNS = op.side === 'north' || op.side === 'south';
        addBox(
          root,
          pal.rock,
          sx,
          (grade + spec.floorHeights[0]) * 0.5,
          sz,
          isNS ? 1.3 : op.width + 0.6,
          spec.floorHeights[0] - grade,
          isNS ? op.width + 0.6 : 1.3,
        );
      }
    }

    root.traverse((o) => {
      o.userData.interiorGenerated = true;
    });
    g.add(root);

    for (const buildStair of stairBuilders) {
      buildStair(g, pal);
    }
  });
}

// ============================================================================
// Modular Polygonal / Curved Building Interior Generator
// ============================================================================

function registerPolyBuilding(spec: PolyBuildingSetup): void {
  let minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const [x, z] of spec.polyWorld) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  const bucket = createBucket(minX, maxX, minZ, maxZ);
  const allLevels = [...spec.floorHeights, spec.rooftopY];
  const wallT = spec.wallThick ?? 0.32;
  const numStoreys = allLevels.length - 1;
  const stairBuilders: ((parent: T.Group, pal: CampusWeatheredPalette) => void)[] = [];
  const stairCutouts: {
    cx: number;
    cz: number;
    hw: number;
    hd: number;
    cosY: number;
    sinY: number;
    minFloorIdx: number;
    maxFloorIdx: number;
    holeWorld: SitePoint[];
  }[] = [];

  for (const st of spec.stairs) {
    const cosS = Math.cos(st.rotY);
    const sinS = Math.sin(st.rotY);
    const midLen = 1.25;
    const landLen = 1.35;
    const { buildMeshes } = addDoglegStairwell(bucket, {
      id: `${spec.id}-${st.id}`,
      cx: st.worldX,
      cz: st.worldZ,
      rotY: st.rotY,
      width: st.width,
      flightRun: st.flightRun,
      landingLen: landLen,
      midLandingLen: midLen,
      floorHeights: allLevels,
      climbDirX: 1,
      hasRooftopPenthouse: st.hasRooftopPenthouse ?? true,
    });
    stairBuilders.push(buildMeshes);

    const cutHw = (st.flightRun + midLen) * 0.5;
    const cutHd = (st.width - 0.16) * 0.5;
    const [holeCx, holeCz] = localToWorld(st.worldX, st.worldZ, cosS, sinS, -midLen * 0.5, 0);
    const holeWorld: SitePoint[] = [
      localToWorld(holeCx, holeCz, cosS, sinS, -cutHw, -cutHd),
      localToWorld(holeCx, holeCz, cosS, sinS, cutHw, -cutHd),
      localToWorld(holeCx, holeCz, cosS, sinS, cutHw, cutHd),
      localToWorld(holeCx, holeCz, cosS, sinS, -cutHw, cutHd),
    ];
    stairCutouts.push({
      cx: holeCx,
      cz: holeCz,
      hw: cutHw,
      hd: cutHd,
      cosY: cosS,
      sinY: sinS,
      minFloorIdx: 1,
      maxFloorIdx: allLevels.length - 1,
      holeWorld,
    });
    if (spec.usesExternalRoofPatch) {
      registerRoofHatchCutout(spec.rooftopY, spec.polyWorld, holeWorld);
    }
  }

  floorRegions.push({
    id: spec.id,
    floorHeights: allLevels,
    poly: spec.polyWorld,
    holePoly: spec.holeWorld,
    cutouts: stairCutouts,
  });

  // Process polygon edges & openings
  const polyEdges = edges(spec.polyWorld);
  const edgeOpeningMap = new Map<number, PolyOpeningSpec[]>();
  for (const op of spec.openings) {
    const arr = edgeOpeningMap.get(op.edgeIdx) ?? [];
    arr.push(op);
    edgeOpeningMap.set(op.edgeIdx, arr);
  }

  const wallMeshSegments: {
    cx: number;
    cz: number;
    len: number;
    rotY: number;
    minY: number;
    maxY: number;
  }[] = [];

  for (let ei = 0; ei < polyEdges.length; ei++) {
    const [a, b] = polyEdges[ei];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz);
    if (len < 0.05) continue;
    const edgeRotY = Math.atan2(dx, dz);
    // Outward normal for CW/CCW: compute relative to polygon interior check
    const midX = (a[0] + b[0]) * 0.5;
    const midZ = (a[1] + b[1]) * 0.5;
    const nx0 = dz / len;
    const nz0 = -dx / len;
    const testInside = pointInPoly(midX + nx0 * 0.4, midZ + nz0 * 0.4, spec.polyWorld);
    const outNx = testInside ? -nx0 : nx0;
    const outNz = testInside ? -nz0 : nz0;
    const doorBaseRotY = Math.atan2(-outNz, outNx);

    const ops = edgeOpeningMap.get(ei) ?? [];
    for (const op of ops) {
      const fy = allLevels[op.floorIdx];
      const tx = a[0] + dx * op.tCenter;
      const tz = a[1] + dz * op.tCenter;
      if (!op.openPortal) {
        registerInteractiveDoor(bucket, {
          id: `${spec.id}-${op.id}`,
          label: op.label,
          centerX: tx,
          centerZ: tz,
          floorY: fy,
          baseRotY: doorBaseRotY,
          width: op.width,
          height: op.height,
          doubleLeaf: op.doubleLeaf ?? op.width >= 1.6,
          swingSign: op.swingSign ?? 1,
          style: op.style ?? 'glass',
        });
      }
      if (spec.usesExternalShell) {
        registerDoorwayCutout({
          x: tx,
          z: tz,
          width: wallT + 1.55,
          depth: op.width,
          minY: fy - 0.6,
          maxY: fy + op.height,
          rotY: edgeRotY,
        });
      }
    }

    for (let f = 0; f < numStoreys; f++) {
      const fMin = allLevels[f];
      const fMax = allLevels[f + 1];
      const fOps = ops
        .filter((o) => o.floorIdx === f)
        .map((o) => ({ center: o.tCenter * len, width: o.width, height: o.height }));
      const { solidSegs, lintels } = splitWallIntervals(0, len, fOps);
      for (const [s0, s1] of solidSegs) {
        const segLen = s1 - s0;
        const sm = (s0 + s1) * 0.5 / len;
        const wx = a[0] + dx * sm;
        const wz = a[1] + dz * sm;
        pushBucketBox(bucket, wx, wz, wallT, segLen, fMin, fMax, edgeRotY, 'wall', `${spec.id}-edge-${ei}`, {
          add2DSegment: true,
        });
        if (!spec.usesExternalShell) {
          const visualMin = f === 0 ? Math.min(fMin, grade - 0.08) : fMin;
          wallMeshSegments.push({ cx: wx, cz: wz, len: segLen + 0.08, rotY: edgeRotY, minY: visualMin, maxY: fMax });
        }
      }
      for (const ln of lintels) {
        if (fMax <= fMin + ln.bottomY + 0.05) continue;
        const sm = ln.center / len;
        const wx = a[0] + dx * sm;
        const wz = a[1] + dz * sm;
        pushBucketBox(bucket, wx, wz, wallT, ln.width, fMin + ln.bottomY, fMax, edgeRotY, 'wall', `${spec.id}-lintel-${ei}`);
        if (!spec.usesExternalShell) {
          wallMeshSegments.push({ cx: wx, cz: wz, len: ln.width + 0.04, rotY: edgeRotY, minY: fMin + ln.bottomY, maxY: fMax });
        }
      }
    }

    // Rooftop perimeter parapet railing
    const paraH = spec.parapetHeight ?? 1.15;
    pushBucketBox(
      bucket,
      midX,
      midZ,
      0.34,
      len + 0.1,
      spec.rooftopY - 0.1,
      spec.rooftopY + paraH,
      edgeRotY,
      'railing',
      `${spec.id}-roof-para`,
      { add2DSegment: true },
    );
  }

  // Inner courtyard hole walls / upper railings (e.g. M1 Rotunda)
  if (spec.holeWorld) {
    for (const [a, b] of edges(spec.holeWorld)) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      const edgeRotY = Math.atan2(dx, dz);
      const midX = (a[0] + b[0]) * 0.5;
      const midZ = (a[1] + b[1]) * 0.5;
      for (let f = 1; f < numStoreys; f++) {
        pushBucketBox(
          bucket,
          midX,
          midZ,
          0.26,
          len + 0.08,
          allLevels[f],
          allLevels[f] + 1.12,
          edgeRotY,
          'railing',
          `${spec.id}-courtyard-rail`,
          { add2DSegment: true },
        );
      }
      pushBucketBox(
        bucket,
        midX,
        midZ,
        0.3,
        len + 0.08,
        spec.rooftopY - 0.1,
        spec.rooftopY + 1.15,
        edgeRotY,
        'railing',
        `${spec.id}-courtyard-roof-rail`,
        { add2DSegment: true },
      );
    }
  }

  // Register floor slabs as solid colliders (split bounding or polygon interior strips via scanlines or AABB)
  // For collision in fly mode, subdivide the polygon AABB into a clean grid of boxes strictly inside poly (minus stair cutouts!)
  const gridN = 6;
  const stepX = (maxX - minX) / gridN;
  const stepZ = (maxZ - minZ) / gridN;
  for (let f = 0; f < allLevels.length; f++) {
    const slabTopY = allLevels[f];
    const activeCutouts = stairCutouts.filter((c) => f >= c.minFloorIdx && f <= c.maxFloorIdx);
    const isRoof = f === allLevels.length - 1;
    for (let ix = 0; ix < gridN; ix++) {
      for (let iz = 0; iz < gridN; iz++) {
        const cx = minX + (ix + 0.5) * stepX;
        const cz = minZ + (iz + 0.5) * stepZ;
        if (!pointInPoly(cx, cz, spec.polyWorld)) continue;
        if (spec.holeWorld && pointInPoly(cx, cz, spec.holeWorld)) continue;
        const hitsCutout = activeCutouts.some((c) => {
          const [lx, lz] = worldToLocal(c.cx, c.cz, c.cosY, c.sinY, cx, cz);
          return Math.abs(lx) < c.hw + stepX * 0.35 && Math.abs(lz) < c.hd + stepZ * 0.35;
        });
        if (hitsCutout) continue;
        pushBucketBox(
          bucket,
          cx,
          cz,
          stepX,
          stepZ,
          slabTopY - 0.22,
          slabTopY,
          0,
          isRoof ? 'roof' : 'slab',
          `${spec.id}-polyslab-f${f}`,
        );
      }
    }
  }

  polyVisualBuilders.set(spec.id, (g, _tex, pal) => {
    const root = new T.Group();
    const floorMat = pal.officeFloorTile;
    const wallMat = spec.interiorStyle === 'admin' ? pal.wallWarmStone : pal.wallStucco;

    // 1. Walls if not drawn externally
    for (const seg of wallMeshSegments) {
      addBox(root, wallMat, seg.cx, (seg.minY + seg.maxY) * 0.5, seg.cz, wallT, seg.maxY - seg.minY, seg.len, 0, seg.rotY, 0);
    }

    // 2. Watertight extruded 3D floor slabs (plus rooftop if not external)
    const buildPolySlab = (slabTopY: number, holes: readonly (readonly SitePoint[])[], mat: T.Material) => {
      const shape = new T.Shape(spec.polyWorld.map(([x, z]) => new T.Vector2(x, -z)));
      if (spec.holeWorld) {
        shape.holes.push(new T.Shape(spec.holeWorld.map(([x, z]) => new T.Vector2(x, -z))));
      }
      for (const h of holes) {
        shape.holes.push(new T.Shape(h.map(([x, z]) => new T.Vector2(x, -z))));
      }
      const geo = new T.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: false });
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 3, uv.getY(i) / 3);
      const mesh = new T.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI * 0.5;
      mesh.position.y = slabTopY - 0.2;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      root.add(mesh);
    };

    const maxVisualFloor = spec.usesExternalRoofPatch ? allLevels.length - 1 : allLevels.length;
    for (let f = 0; f < maxVisualFloor; f++) {
      const activeHoles = stairCutouts.filter((c) => f >= c.minFloorIdx && f <= c.maxFloorIdx).map((c) => c.holeWorld);
      const isRoof = f === allLevels.length - 1;
      buildPolySlab(allLevels[f], activeHoles, isRoof ? pal.coping : floorMat);
    }

    // 3. Rooftop parapet coping & inner courtyard railings
    const paraH = spec.parapetHeight ?? 1.12;
    for (const [a, b] of polyEdges) {
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      const ry = Math.atan2(dx, dz);
      addBox(root, pal.coping, (a[0] + b[0]) * 0.5, spec.rooftopY + paraH * 0.5, (a[1] + b[1]) * 0.5, 0.26, paraH, len + 0.14, 0, ry, 0);
    }
    if (spec.holeWorld) {
      for (const [a, b] of edges(spec.holeWorld)) {
        const dx = b[0] - a[0];
        const dz = b[1] - a[1];
        const len = Math.hypot(dx, dz);
        const ry = Math.atan2(dx, dz);
        for (let f = 1; f < numStoreys; f++) {
          addBox(root, pal.fenceIron, (a[0] + b[0]) * 0.5, allLevels[f] + 0.55, (a[1] + b[1]) * 0.5, 0.12, 1.05, len + 0.08, 0, ry, 0);
        }
        addBox(root, pal.coping, (a[0] + b[0]) * 0.5, spec.rooftopY + 0.55, (a[1] + b[1]) * 0.5, 0.24, 1.1, len + 0.1, 0, ry, 0);
      }
    }

    // 4. Thematic interior details (Library shelves, Hall auditorium desks, Art pedestals)
    if (spec.interiorStyle === 'library') {
      const libCenter = locate([243.5, 304.0]);
      for (let f = 0; f < numStoreys; f++) {
        const fy = allLevels[f];
        for (const sz of [-5.5, -1.5, 2.5, 6.5]) {
          addBox(root, pal.woodDeck, libCenter[0] - 2.5, fy + 1.05, libCenter[1] + sz, 0.48, 2.1, 2.8);
          addBox(root, pal.woodDeck, libCenter[0] + 4.5, fy + 0.4, libCenter[1] + sz, 1.1, 0.8, 2.2);
        }
      }
    } else if (spec.interiorStyle === 'hall' || spec.interiorStyle === 'arts') {
      const cPt = spec.interiorStyle === 'hall' ? locate([plan.hall[0], plan.hall[1]]) : locate([plan.art[0], plan.art[1]]);
      for (const sx of [-4.5, 4.5]) {
        for (const sz of [-4.5, 4.5]) {
          addBox(root, pal.wallStucco, cPt[0] + sx, (allLevels[0] + spec.rooftopY) * 0.5, cPt[1] + sz, 0.55, spec.rooftopY - allLevels[0], 0.55);
          pushBucketBox(bucket, cPt[0] + sx, cPt[1] + sz, 0.6, 0.6, allLevels[0], spec.rooftopY, 0, 'prop', `${spec.id}-pillar`);
        }
      }
    }

    root.traverse((o) => {
      o.userData.interiorGenerated = true;
    });
    g.add(root);

    for (const buildStair of stairBuilders) {
      buildStair(g, pal);
    }
  });
}

// ============================================================================
// Campus-Wide Registration of ALL Non-Teaching Buildings & Special Structures
// ============================================================================

function registerAllBuildings(): void {
  doorSpecs.length = 0;
  doorEntries.clear();
  stairwells.length = 0;
  floorRegions.length = 0;
  buckets.length = 0;
  rectVisualBuilders.clear();
  polyVisualBuilders.clear();
  extraVisualBuilders.length = 0;
  clearMeshCutouts();

  // --- 1. Student Dorms E1–E4 (6F + Rooftop + Skywalk Corridor Connections DC1–DC3) ---
  for (let idx = 0; idx < STUDENT_DORMS.length; idx++) {
    const d = STUDENT_DORMS[idx];
    const floorH = 3.35;
    const heights = Array.from({ length: d.floors }, (_, f) => grade + 0.14 + f * floorH);
    const rooftopY = grade + d.floors * floorH + 0.18;

    const openings: RectOpeningSpec[] = [
      { id: 'main-n', label: `${d.code}宿舍正门`, side: 'north', offset: 0, width: 2.2, height: 2.35, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      { id: 'main-s', label: `${d.code}宿舍南门`, side: 'south', offset: 0, width: 2.2, height: 2.35, floorIdx: 0, doubleLeaf: true, style: 'glass' },
    ];
    // Connect E1–E4 to West skywalk corridors DC1–DC3 on ALL 6 floors (zLocal ≈ +28.7..31.5 on N/S walls)
    const dormCorrPortalOffset = d.w * 0.5 - 2.35;
    const dormCorrPortalWidth = 5.2;
    for (let f = 0; f < d.floors; f++) {
      // North wall connects toward E(idx+1) corridor (idx=0 is E4, idx=3 is E1!)
      if (idx > 0) {
        openings.push({ id: `corr-n-${f}`, label: `${d.code}连廊`, side: 'north', offset: dormCorrPortalOffset, width: dormCorrPortalWidth, height: 2.5, floorIdx: f, openPortal: true });
      }
      if (idx < STUDENT_DORMS.length - 1) {
        openings.push({ id: `corr-s-${f}`, label: `${d.code}连廊`, side: 'south', offset: dormCorrPortalOffset, width: dormCorrPortalWidth, height: 2.5, floorIdx: f, openPortal: true });
      }
      // South balcony doors on 2F–6F so player can walk out onto balconies
      if (f >= 1) {
        openings.push({ id: `balc-e-${f}`, label: `${d.code}${f + 1}F阳台门`, side: 'south', offset: -12, width: 1.15, height: 2.1, floorIdx: f, doubleLeaf: false, style: 'glass' });
        openings.push({ id: `balc-w-${f}`, label: `${d.code}${f + 1}F阳台门`, side: 'south', offset: 12, width: 1.15, height: 2.1, floorIdx: f, doubleLeaf: false, style: 'glass' });
      }
    }

    registerRectBuilding({
      id: d.id,
      name: d.name,
      cx: d.cx,
      cy: d.cy,
      deg: d.deg,
      sizeX: d.h,
      sizeZ: d.w,
      floorHeights: heights,
      rooftopY,
      openings,
      stairs: [
        { id: 'stair-e', localX: -0.6, localZ: -d.w * 0.34, width: 3.6, flightRun: 3.6, hasRooftopPenthouse: true },
        { id: 'stair-w', localX: -0.6, localZ: d.w * 0.34, width: 3.6, flightRun: 3.6, hasRooftopPenthouse: true },
      ],
      interiorStyle: 'dorm',
      interiorOnly: false,
      skipRooftopParapet: true, // dormRoof in pondAndBridge wraps parapet cleanly; we add collision parapet below
    });

    // Add outer balcony floor strips + balcony railing colliders on 2F–6F & dormRoof parapet collider
    const [dcx, dcz] = locate([d.cx, d.cy]);
    const drot = planRotToWorldYaw(d.deg);
    const dcos = Math.cos(drot);
    const dsin = Math.sin(drot);
    const dormBucket = buckets[buckets.length - 1];
    const hasSouthCorr = idx < STUDENT_DORMS.length - 1;
    const balcFloorRegion = floorRegions.find((r) => r.id === d.id);
    if (balcFloorRegion?.obb) {
      balcFloorRegion.obb.hw += 0.85;
    }
    const { solidSegs: balcRailSegs } = hasSouthCorr
      ? splitWallIntervals(-d.w * 0.5 + 0.4, d.w * 0.5 - 0.4, [{ center: dormCorrPortalOffset, width: dormCorrPortalWidth, height: 2.5 }])
      : { solidSegs: [[-d.w * 0.5 + 0.4, d.w * 0.5 - 0.4]] as [number, number][] };
    for (let f = 1; f < d.floors; f++) {
      const by = heights[f];
      const [bx, bz] = localToWorld(dcx, dcz, dcos, dsin, d.h * 0.5 + 0.38, 0);
      pushBucketBox(dormBucket, bx, bz, 0.85, d.w - 0.8, by - 0.2, by, drot, 'slab', `${d.id}-balcony-${f}`);
      for (const [sa, sb] of balcRailSegs) {
        const segLen = sb - sa;
        if (segLen <= 0.2) continue;
        const [rx, rz] = localToWorld(dcx, dcz, dcos, dsin, d.h * 0.5 + 0.72, (sa + sb) * 0.5);
        pushBucketBox(dormBucket, rx, rz, 0.14, segLen, by, by + 1.15, drot, 'railing', `${d.id}-balc-rail-${f}`, { add2DSegment: true });
      }
    }
    // Rooftop parapet collider around dormRoof
    for (const s of [-1, 1]) {
      const [rxNS, rzNS] = localToWorld(dcx, dcz, dcos, dsin, s * (d.h * 0.5 + 0.18), 0);
      pushBucketBox(dormBucket, rxNS, rzNS, 0.36, d.w + 0.6, rooftopY - 0.1, rooftopY + 1.2, drot, 'railing', `${d.id}-roof-rail`, { add2DSegment: true });
      const [rxEW, rzEW] = localToWorld(dcx, dcz, dcos, dsin, 0, s * (d.w * 0.5 + 0.18));
      pushBucketBox(dormBucket, rxEW, rzEW, d.h + 0.6, 0.36, rooftopY - 0.1, rooftopY + 1.2, drot, 'railing', `${d.id}-roof-rail`, { add2DSegment: true });
    }
  }

  // Dorm Skywalk Corridors DC1–DC3 (walkable 1F–6F + roof!)
  for (const corr of DORM_CORRIDORS) {
    const [ccx, ccz] = locate([corr.cx, corr.cy]);
    const crot = planRotToWorldYaw(corr.deg);
    const ccos = Math.cos(crot);
    const csin = Math.sin(crot);
    const chx = corr.h * 0.5;
    const chz = corr.w * 0.5;
    const cRadius = Math.hypot(chx, chz);
    const cBucket = createBucket(ccx - cRadius, ccx + cRadius, ccz - cRadius, ccz + cRadius);
    const cHeights = Array.from({ length: corr.floors }, (_, f) => grade + 0.14 + f * 3.35);
    const cRoofY = grade + corr.floors * 3.35 + 0.34;
    floorRegions.push({
      id: corr.id,
      floorHeights: [...cHeights, cRoofY],
      obb: { cx: ccx, cz: ccz, hw: chx + 0.4, hd: chz, cosY: ccos, sinY: csin },
      cutouts: [],
    });
    for (let f = 0; f < corr.floors; f++) {
      const fy = cHeights[f];
      pushBucketBox(cBucket, ccx, ccz, corr.h, corr.w, fy - 0.22, fy, crot, 'slab', `${corr.id}-deck-${f}`);
      for (const s of [-1, 1]) {
        const [rx, rz] = localToWorld(ccx, ccz, ccos, csin, 0, s * (chz - 0.16));
        pushBucketBox(cBucket, rx, rz, corr.h - 0.2, 0.24, fy, fy + 1.18, crot, 'railing', `${corr.id}-rail-${f}`, { add2DSegment: true });
      }
    }
    pushBucketBox(cBucket, ccx, ccz, corr.h + 0.4, corr.w + 0.4, cRoofY - 0.32, cRoofY, crot, 'roof', `${corr.id}-roof`);
  }

  // --- 2. Teacher Dorm E5 (6F + Rooftop) ---
  {
    const td = TEACHER_DORM;
    const floorH = 3.35;
    const heights = Array.from({ length: td.floors }, (_, f) => grade + 0.14 + f * floorH);
    const rooftopY = grade + td.floors * floorH + 0.18;
    const openings: RectOpeningSpec[] = [
      { id: 'main-n', label: '教师宿舍北门', side: 'north', offset: 0, width: 2.2, height: 2.35, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      { id: 'main-s', label: '教师宿舍南门', side: 'south', offset: 0, width: 2.2, height: 2.35, floorIdx: 0, doubleLeaf: true, style: 'glass' },
    ];
    for (let f = 1; f < td.floors; f++) {
      openings.push({ id: `balc-${f}`, label: `教师宿舍${f + 1}F阳台门`, side: 'south', offset: 0, width: 1.25, height: 2.1, floorIdx: f, doubleLeaf: false, style: 'glass' });
    }
    registerRectBuilding({
      id: td.id,
      name: td.name,
      cx: td.cx,
      cy: td.cy,
      deg: td.deg,
      sizeX: td.h,
      sizeZ: td.w,
      floorHeights: heights,
      rooftopY,
      openings,
      stairs: [
        { id: 'stair-e', localX: -0.6, localZ: -td.w * 0.34, width: 3.6, flightRun: 3.6, hasRooftopPenthouse: true },
        { id: 'stair-w', localX: -0.6, localZ: td.w * 0.34, width: 3.6, flightRun: 3.6, hasRooftopPenthouse: true },
      ],
      interiorStyle: 'dorm',
      interiorOnly: false,
      skipRooftopParapet: true,
    });
    const [tcx, tcz] = locate([td.cx, td.cy]);
    const trot = planRotToWorldYaw(td.deg);
    const tcos = Math.cos(trot);
    const tsin = Math.sin(trot);
    const tBucket = buckets[buckets.length - 1];
    const e5FloorRegion = floorRegions.find((r) => r.id === td.id);
    if (e5FloorRegion?.obb) {
      e5FloorRegion.obb.hw += 0.85;
    }
    for (let f = 1; f < td.floors; f++) {
      const by = heights[f];
      const [bx, bz] = localToWorld(tcx, tcz, tcos, tsin, td.h * 0.5 + 0.38, 0);
      pushBucketBox(tBucket, bx, bz, 0.85, td.w - 0.8, by - 0.2, by, trot, 'slab', `${td.id}-balcony-${f}`);
      const [rx, rz] = localToWorld(tcx, tcz, tcos, tsin, td.h * 0.5 + 0.72, 0);
      pushBucketBox(tBucket, rx, rz, 0.14, td.w - 0.8, by, by + 1.15, trot, 'railing', `${td.id}-balc-rail-${f}`, { add2DSegment: true });
    }
    for (const s of [-1, 1]) {
      const [rxNS, rzNS] = localToWorld(tcx, tcz, tcos, tsin, s * (td.h * 0.5 + 0.18), 0);
      pushBucketBox(tBucket, rxNS, rzNS, 0.36, td.w + 0.6, rooftopY - 0.1, rooftopY + 1.2, trot, 'railing', `${td.id}-roof-rail`, { add2DSegment: true });
      const [rxEW, rzEW] = localToWorld(tcx, tcz, tcos, tsin, 0, s * (td.w * 0.5 + 0.18));
      pushBucketBox(tBucket, rxEW, rzEW, td.h + 0.6, 0.36, rooftopY - 0.1, rooftopY + 1.2, trot, 'railing', `${td.id}-roof-rail`, { add2DSegment: true });
    }
  }

  // --- 3. Canteen (3F + Rooftop) & N1 Solar Building (2F + Rooftop) ---
  registerRectBuilding({
    id: CANTEEN_BLDG.id,
    name: CANTEEN_BLDG.name,
    cx: CANTEEN_BLDG.cx,
    cy: CANTEEN_BLDG.cy,
    deg: CANTEEN_BLDG.deg,
    sizeX: CANTEEN_BLDG.h,
    sizeZ: CANTEEN_BLDG.w,
    floorHeights: [grade + 0.18, grade + 4.35, grade + 8.55],
    rooftopY: grade + 12.95,
    openings: [
      { id: 'south-main', label: '食堂南大门', side: 'south', offset: 0, width: 3.2, height: 2.55, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      { id: 'west-side', label: '食堂西门', side: 'west', offset: 8, width: 2.4, height: 2.45, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      { id: 'north-side', label: '食堂北门', side: 'north', offset: 0, width: 2.4, height: 2.45, floorIdx: 0, doubleLeaf: true, style: 'glass' },
    ],
    stairs: [
      { id: 'stair-main', localX: -8, localZ: 6, width: 4.2, flightRun: 4.2, hasRooftopPenthouse: true },
    ],
    interiorStyle: 'canteen',
  });

  registerRectBuilding({
    id: N1_BLDG.id,
    name: N1_BLDG.name,
    cx: N1_BLDG.cx,
    cy: N1_BLDG.cy,
    deg: N1_BLDG.deg,
    sizeX: N1_BLDG.h,
    sizeZ: N1_BLDG.w,
    floorHeights: [grade + 0.18, grade + 4.35],
    rooftopY: grade + 8.65,
    openings: [
      { id: 'south-main', label: 'N1楼大门', side: 'south', offset: 0, width: 2.4, height: 2.45, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      { id: 'east-side', label: 'N1楼东门', side: 'east', offset: 0, width: 2.0, height: 2.35, floorIdx: 0, doubleLeaf: true, style: 'metal' },
    ],
    stairs: [
      { id: 'stair-main', localX: -2.0, localZ: -14.5, width: 3.6, flightRun: 3.6, hasRooftopPenthouse: true },
    ],
    interiorStyle: 'n1',
  });
  // Register N1 rooftop solar panel colliders so player walks cleanly around panels
  {
    const [ncx, ncz] = locate([N1_BLDG.cx, N1_BLDG.cy]);
    const nrot = planRotToWorldYaw(N1_BLDG.deg);
    const ncos = Math.cos(nrot);
    const nsin = Math.sin(nrot);
    const nBucket = buckets[buckets.length - 1];
    const nRoofY = grade + 8.65;
    for (let r = 0; r < 5; r++) {
      const rx = -N1_BLDG.h * 0.38 + r * ((N1_BLDG.h * 0.76) / 4);
      for (let col = 0; col < 10; col++) {
        const rz = -N1_BLDG.w * 0.43 + col * ((N1_BLDG.w * 0.86) / 9);
        const [wx, wz] = localToWorld(ncx, ncz, ncos, nsin, rx, rz);
        pushBucketBox(nBucket, wx, wz, 2.4, 3.6, nRoofY, nRoofY + 0.9, nrot, 'prop', 'n1-solar-panel');
      }
    }
  }

  // --- 4. Admin Office (4F + Rooftop, Moon-Gate Atrium) & Binggong Building (5F + Rooftop) ---
  {
    const adminPolyW = ADMIN_OFFICE.poly.map(locate);
    const nw = ADMIN_OFFICE.poly[0];
    const ne = ADMIN_OFFICE.poly[1];
    const archCx = (nw[0] + ne[0]) * 0.5;
    const archCy = nw[1] + 6.5;
    const [acx, acz] = locate([archCx, archCy]);
    const arot = planRotToWorldYaw(0);
    const acos = Math.cos(arot);
    const asin = Math.sin(arot);
    const [stairWx, stairWz] = localToWorld(acx, acz, acos, asin, 0, -14.5);

    registerPolyBuilding({
      id: ADMIN_OFFICE.id,
      name: ADMIN_OFFICE.name,
      polyWorld: adminPolyW,
      floorHeights: [grade + 0.16, grade + 3.85, grade + 7.55, grade + 11.25],
      rooftopY: 14.8,
      openings: [
        // North edge 0 has the open Moon-Gate circular arch leading to the recessed glass curtain wall
        { id: 'north-arch', label: '办公楼拱门入口', edgeIdx: 0, tCenter: 0.5, width: 10.6, height: 6.8, floorIdx: 0, openPortal: true },
        { id: 'west-door', label: '办公楼西侧门', edgeIdx: 5, tCenter: 0.5, width: 2.0, height: 2.4, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      ],
      stairs: [
        { id: 'stair-e', worldX: stairWx, worldZ: stairWz, rotY: arot, width: 3.8, flightRun: 3.8, hasRooftopPenthouse: true },
      ],
      usesExternalShell: true,
      usesExternalRoofPatch: true,
      interiorStyle: 'admin',
    });
    // Register Moon-Gate glass curtain entrance door + 2F balcony bridge slab
    const adminBucket = buckets[buckets.length - 1];
    const [curtWx, curtWz] = localToWorld(acx, acz, acos, asin, -1.8, 0);
    registerInteractiveDoor(adminBucket, {
      id: 'admin-curtain-door',
      label: '办公楼圆拱大厅门',
      centerX: curtWx,
      centerZ: curtWz,
      floorY: grade + 0.16,
      baseRotY: arot + Math.PI,
      width: 2.6,
      height: 2.45,
      doubleLeaf: true,
      swingSign: 1,
      style: 'glass',
    });
    const [balcWx, balcWz] = localToWorld(acx, acz, acos, asin, -3.5, 0);
    pushBucketBox(adminBucket, balcWx, balcWz, 4.4, 11.4, grade + 3.45, grade + 3.88, arot, 'slab', 'admin-2f-balcony');
  }

  {
    const bgPolyW = BINGGONG_BLDG.poly.map(locate);
    const bgStair = locate([344.0, 475.5]);
    const brot = planRotToWorldYaw(0);
    registerPolyBuilding({
      id: BINGGONG_BLDG.id,
      name: BINGGONG_BLDG.name,
      polyWorld: bgPolyW,
      floorHeights: [grade + 0.16, 3.7, 7.4, 11.1, 14.8],
      rooftopY: 18.5,
      openings: [
        { id: 'north-main', label: '秉公楼北大门', edgeIdx: 0, tCenter: 0.5, width: 2.6, height: 2.5, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        { id: 'west-main', label: '秉公楼西门', edgeIdx: 3, tCenter: 0.5, width: 2.2, height: 2.4, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      ],
      stairs: [
        { id: 'stair-main', worldX: bgStair[0], worldZ: bgStair[1], rotY: brot, width: 3.8, flightRun: 3.8, hasRooftopPenthouse: true },
      ],
      usesExternalShell: true,
      usesExternalRoofPatch: true,
      interiorStyle: 'binggong',
    });
  }

  // --- 5. Library Wing + Projecting NW Wing & Glass Stair Tower + M1 Rotunda + M1 East Wing + M1 Oval Hall + M1 Annex ---
  {
    const libFacadePos = locate([230.1, 307.6]);
    const libFacadeRot = planRotToWorldYaw(-5.1);
    const libStairPos = locate([245.5, 301.5]);

    registerPolyBuilding({
      id: 'bldg-library-wing',
      name: '图书馆北翼',
      polyWorld: libraryWing,
      floorHeights: [grade + 0.42, 3.8, 7.4],
      rooftopY: 11.2,
      openings: [
        // Edge 3 is West entrance (libFacade at t=0.37; t=0.82 connects to nwGroup)
        { id: 'west-main', label: '图书馆正门', edgeIdx: 3, tCenter: 0.37, width: 2.72, height: 2.38, floorIdx: 0, openPortal: true },
        { id: 'west-nw-conn', label: '北翼玻璃塔通道', edgeIdx: 3, tCenter: 0.82, width: 2.2, height: 2.4, floorIdx: 0, openPortal: true },
        // Edge 2 connects South into M1 Oval Hall
        { id: 'south-hall', label: '主楼连通道', edgeIdx: 2, tCenter: 0.5, width: 2.8, height: 2.5, floorIdx: 0, openPortal: true },
        { id: 'south-hall-2f', label: '主楼二层连通道', edgeIdx: 2, tCenter: 0.5, width: 2.8, height: 2.5, floorIdx: 1, openPortal: true },
      ],
      stairs: [
        { id: 'stair-main', worldX: libStairPos[0], worldZ: libStairPos[1], rotY: libFacadeRot, width: 3.8, flightRun: 3.8, hasRooftopPenthouse: true },
      ],
      usesExternalShell: true,
      usesExternalRoofPatch: true,
      interiorStyle: 'library',
    });

    // Register exact libFacade doorway interactive scroll double door
    const libBucket = buckets[buckets.length - 1];
    const libCos = Math.cos(libFacadeRot);
    const libSin = Math.sin(libFacadeRot);
    const [lfDoorWx, lfDoorWz] = localToWorld(libFacadePos[0], libFacadePos[1], libCos, libSin, 0, 0.44);
    registerInteractiveDoor(libBucket, {
      id: 'lib-front-scroll-door',
      label: '图书馆大门',
      centerX: lfDoorWx,
      centerZ: lfDoorWz,
      floorY: grade + 0.42,
      baseRotY: libFacadeRot - Math.PI * 0.5,
      width: 2.68,
      height: 2.28,
      doubleLeaf: true,
      swingSign: 1,
      style: 'scroll',
    });

    // Projecting North Wing & Glass Curtain-Wall Stair Tower ([226.4, 295.0], 7.6 x 7.4, 3F + Rooftop 12.65)
    registerRectBuilding({
      id: 'bldg-lib-nw',
      name: '图书馆北侧楼与玻璃楼梯塔',
      cx: 226.4,
      cy: 295.0,
      deg: -3.5,
      sizeX: 7.6,
      sizeZ: 7.4,
      floorHeights: [grade + 0.42, 3.8, 7.4],
      rooftopY: grade + 12.65,
      openings: [
        { id: 'vestibule-s', label: '北翼玻璃门厅门', side: 'south', offset: -1.4, width: 1.9, height: 2.4, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        { id: 'east-conn', label: '图书馆连通口', side: 'east', offset: 0, width: 2.4, height: 2.4, floorIdx: 0, openPortal: true },
      ],
      stairs: [
        // Aligns inside the protruding glass curtain-wall stair tower (tx=2.4, tz=3.2)
        { id: 'glass-tower', localX: 1.8, localZ: 2.2, width: 3.1, flightRun: 2.8, landingLen: 0.9, midLandingLen: 0.9, hasRooftopPenthouse: true },
      ],
      interiorStyle: 'office',
      interiorOnly: false,
    });

    // M1 North Circular Courtyard Rotunda (annular 3F + Rooftop 11.2)
    const rotStair = locate([MAIN_COMPLEX.m1Rotunda.cx + 7.8, MAIN_COMPLEX.m1Rotunda.cy]);
    registerPolyBuilding({
      id: 'bldg-m1-rotunda',
      name: 'M1北圆形庭院楼',
      polyWorld: rotunda,
      holeWorld: Array.from({ length: 32 }, (_, i) => {
        const a = (i / 32) * Math.PI * 2;
        return locate([
          MAIN_COMPLEX.m1Rotunda.cx + Math.cos(a) * MAIN_COMPLEX.m1Rotunda.innerR,
          MAIN_COMPLEX.m1Rotunda.cy + Math.sin(a) * MAIN_COMPLEX.m1Rotunda.innerR,
        ]);
      }),
      floorHeights: [grade + 0.25, 3.65, 7.35],
      rooftopY: 11.2,
      openings: [
        // Edge 24 faces West (e=226.8, v=287.1, pergola/lawn side); Edge 12 faces South (v=298.2, courtyard)
        { id: 'west-door', label: '圆形庭院西门', edgeIdx: 24, tCenter: 0.5, width: 2.4, height: 2.4, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        { id: 'south-door', label: '圆形庭院南门', edgeIdx: 12, tCenter: 0.5, width: 2.4, height: 2.4, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      ],
      stairs: [
        { id: 'stair-e', worldX: rotStair[0], worldZ: rotStair[1], rotY: 0, width: 3.0, flightRun: 3.0, hasRooftopPenthouse: true },
      ],
      usesExternalShell: true,
      usesExternalRoofPatch: true,
    });

    // M1 Curved East Wing (3F + Rooftop 11.4)
    const ewStair = locate([260.0, 310.0]);
    registerPolyBuilding({
      id: 'bldg-m1-east-wing',
      name: 'M1东翼弧形楼',
      polyWorld: m1EastWing,
      floorHeights: [grade + 0.25, 3.6, 7.2],
      rooftopY: 11.4,
      openings: [
        // Edge 1 faces East toward Yongquan Creek (e=263.8, v=306.6)
        { id: 'east-door', label: 'M1东翼东门', edgeIdx: 1, tCenter: 0.5, width: 2.4, height: 2.4, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        // Edge 6 faces West toward central plaza/hall (e=256.9, v=332.4)
        { id: 'west-door', label: 'M1东翼西门', edgeIdx: 6, tCenter: 0.5, width: 2.2, height: 2.4, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      ],
      stairs: [
        { id: 'stair-mid', worldX: ewStair[0], worldZ: ewStair[1], rotY: planRotToWorldYaw(-6), width: 3.2, flightRun: 3.2, hasRooftopPenthouse: true },
      ],
      usesExternalShell: true,
      usesExternalRoofPatch: true,
    });

    // M1 Oval Hall (5F + Rooftop 18.43)
    const hallStair = locate([plan.hall[0] + 6.0, plan.hall[1] - 3.0]);
    registerPolyBuilding({
      id: 'bldg-m1-hall',
      name: 'M1弧形主楼礼堂',
      polyWorld: hall,
      floorHeights: [grade + 0.36, 3.6, 7.2, 10.8, 14.4],
      rooftopY: 18.43,
      openings: [
        // Edge 31 faces NW arc (~[227.6, 321.2], matches m1SideDoor!)
        { id: 'nw-side', label: '主楼西北侧门', edgeIdx: 31, tCenter: 0.5, width: 2.2, height: 2.4, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        // Edge 14 faces South main entrance (e=239.3, v=351.6, facing South Plaza)
        { id: 'south-main', label: '主楼南大门', edgeIdx: 14, tCenter: 0.5, width: 3.2, height: 2.6, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        // Edge 37 connects North to Library Wing (e=243.0, v=315.4)
        { id: 'north-lib', label: '主楼图书馆通道', edgeIdx: 37, tCenter: 0.5, width: 2.8, height: 2.5, floorIdx: 0, openPortal: true },
        { id: 'north-lib-2f', label: '主楼二层通道', edgeIdx: 37, tCenter: 0.5, width: 2.8, height: 2.5, floorIdx: 1, openPortal: true },
        // Edge 7 connects SE to Annex
        { id: 'se-annex', label: '主楼附楼通道', edgeIdx: 7, tCenter: 0.5, width: 2.4, height: 2.4, floorIdx: 0, openPortal: true },
      ],
      stairs: [
        { id: 'stair-main', worldX: hallStair[0], worldZ: hallStair[1], rotY: planRotToWorldYaw(-12), width: 3.8, flightRun: 3.8, hasRooftopPenthouse: true },
      ],
      usesExternalShell: true,
      usesExternalRoofPatch: true,
      interiorStyle: 'hall',
    });

    // M1 SE Annex (3F + Rooftop 12.16)
    const annexStair = locate([256.8, 349.5]);
    registerPolyBuilding({
      id: 'bldg-m1-annex',
      name: 'M1东南附楼',
      polyWorld: annex,
      floorHeights: [grade + 0.36, 4.0, 8.0],
      rooftopY: 12.16,
      openings: [
        { id: 'south-door', label: '主楼附楼南门', edgeIdx: 2, tCenter: 0.5, width: 2.2, height: 2.4, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        { id: 'nw-conn', label: '附楼大厅通道', edgeIdx: 3, tCenter: 0.5, width: 2.4, height: 2.4, floorIdx: 0, openPortal: true },
      ],
      stairs: [
        { id: 'stair-main', worldX: annexStair[0], worldZ: annexStair[1], rotY: planRotToWorldYaw(-14), width: 3.2, flightRun: 3.2, hasRooftopPenthouse: true },
      ],
      usesExternalShell: true,
      usesExternalRoofPatch: true,
    });
  }

  // --- 6. Art Building A1 (arts 3F + Rooftop 12.22, artsWing 4F + Rooftop 14.67) ---
  {
    const artStair = locate([154.5, 446.0]);
    registerPolyBuilding({
      id: 'bldg-a1-oval',
      name: '艺术楼A1主厅',
      polyWorld: arts,
      floorHeights: [grade + 0.25, 3.65, 7.3],
      rooftopY: 12.22,
      openings: [
        // Edge 37 faces -X North (portal in campus.ts at e=149.6, v=434.7!)
        { id: 'north-portal', label: '艺术楼A1正门', edgeIdx: 37, tCenter: 0.5, width: 2.8, height: 2.55, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        // Edge 14 faces South toward artsWing (e=148.8, v=455.8)
        { id: 'south-door', label: '艺术楼A1南门', edgeIdx: 14, tCenter: 0.5, width: 2.4, height: 2.45, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      ],
      stairs: [
        { id: 'stair-main', worldX: artStair[0], worldZ: artStair[1], rotY: planRotToWorldYaw(-15), width: 3.4, flightRun: 3.4, hasRooftopPenthouse: true },
      ],
      usesExternalShell: true,
      usesExternalRoofPatch: false,
      interiorStyle: 'arts',
    });
    // Register portal-specific cutout at campus.ts portal glass center (x - 10.59, z)
    const [artCx, artCz] = locate([plan.art[0], plan.art[1]]);
    registerDoorwayCutout({
      x: artCx - 10.59,
      z: artCz,
      width: 1.2,
      depth: 2.45,
      minY: grade - 0.5,
      maxY: 2.55,
      rotY: 0,
    });

    const wingStair = locate([135.0, 468.5]);
    registerPolyBuilding({
      id: 'bldg-a1-wing',
      name: '艺术楼A1教学翼',
      polyWorld: artsWing,
      floorHeights: [grade + 0.25, 3.65, 7.3, 10.95],
      rooftopY: 14.67,
      openings: [
        // Edge 4 faces East plaza (e=169.2, v=467.0)
        { id: 'east-plaza', label: '艺术楼东广场门', edgeIdx: 4, tCenter: 0.5, width: 2.4, height: 2.45, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        // Edge 6 faces North toward A1 oval (e=143.1, v=464.6)
        { id: 'north-oval', label: '艺术楼南翼北门', edgeIdx: 6, tCenter: 0.5, width: 2.4, height: 2.45, floorIdx: 0, doubleLeaf: true, style: 'glass' },
      ],
      stairs: [
        { id: 'stair-main', worldX: wingStair[0], worldZ: wingStair[1], rotY: planRotToWorldYaw(-8), width: 3.4, flightRun: 3.4, hasRooftopPenthouse: true },
      ],
      usesExternalShell: true,
      usesExternalRoofPatch: true,
    });
  }

  // --- 7. Southwest Corner Building (2F Portico Terrace + Dome + 4F Rear Body + Rooftop) ---
  {
    const sw = SW_CORNER_BLDG;
    const [swCx, swCz] = locate([sw.cx, sw.cy]);
    const swRot = planRotToWorldYaw(sw.deg);
    const swCos = Math.cos(swRot);
    const swSin = Math.sin(swRot);

    // Front 2-story portico (local (-0.4, -3.4), size 22.8 x 7.2, 2F + Terrace 7.7)
    const [fCx, fCz] = localToWorld(swCx, swCz, swCos, swSin, -0.4, -3.4);
    const [fPlanE, fPlanV] = unlocate(fCx, fCz);
    registerRectBuilding({
      id: 'bldg-sw-front-portico',
      name: '西南角楼前廊',
      cx: fPlanE,
      cy: fPlanV,
      deg: sw.deg,
      sizeX: 22.8,
      sizeZ: 7.2,
      floorHeights: [grade + 0.36, grade + 3.95],
      rooftopY: grade + 7.7,
      openings: [
        { id: 'east-entry', label: '西南角楼正门', side: 'east', offset: -2.4, width: 2.6, height: 2.45, floorIdx: 0, doubleLeaf: true, style: 'glass' },
        { id: 'rear-link-1f', label: '西南角楼内廊', side: 'west', offset: 0, width: 4.0, height: 2.8, floorIdx: 0, openPortal: true },
        { id: 'rear-link-2f', label: '西南角楼二层内廊', side: 'west', offset: 0, width: 4.0, height: 2.8, floorIdx: 1, openPortal: true },
      ],
      stairs: [], // Served by rear main body stairwell + rooftop mechanical penthouse door!
      interiorStyle: 'sw-front',
      interiorOnly: false,
    });
    // Register SW portico dome collider & mechanical penthouse rooftop exit door
    const swFrontBucket = buckets[buckets.length - 1];
    const [domeWx, domeWz] = localToWorld(swCx, swCz, swCos, swSin, -0.6, -3.6);
    pushBucketBox(swFrontBucket, domeWx, domeWz, 14.0, 10.2, grade + 7.4, grade + 10.4, swRot, 'roof', 'sw-dome');
    // Portico columns
    for (const px of [-12.2, -5.8, 0.8, 5.6]) {
      const [colWx, colWz] = localToWorld(swCx, swCz, swCos, swSin, px, -8.25);
      pushBucketBox(swFrontBucket, colWx, colWz, 1.06, 1.06, grade, grade + 7.7, swRot, 'prop', 'sw-portico-col');
    }

    // Rear 4-story main body (local (0.8, 5.2), size 23.5 x 9.6, 4F + Rooftop 14.8)
    const [rCx, rCz] = localToWorld(swCx, swCz, swCos, swSin, 0.8, 5.2);
    const [rPlanE, rPlanV] = unlocate(rCx, rCz);
    registerRectBuilding({
      id: 'bldg-sw-rear-main',
      name: '西南角主楼',
      cx: rPlanE,
      cy: rPlanV,
      deg: sw.deg,
      sizeX: 23.5,
      sizeZ: 9.6,
      floorHeights: [grade + 0.36, grade + 3.95, grade + 7.7, grade + 11.2],
      rooftopY: grade + 14.8,
      openings: [
        { id: 'front-link-1f', label: '西南角楼内廊', side: 'east', offset: 0, width: 4.0, height: 2.8, floorIdx: 0, openPortal: true },
        { id: 'front-link-2f', label: '西南角楼二层内廊', side: 'east', offset: 0, width: 4.0, height: 2.8, floorIdx: 1, openPortal: true },
        // 3F door opening out onto 2F portico terrace around the dome!
        { id: 'terrace-door', label: '西南角楼二层露台门', side: 'east', offset: 7.0, width: 1.55, height: 2.15, floorIdx: 2, doubleLeaf: false, style: 'metal' },
      ],
      stairs: [
        { id: 'stair-main', localX: 3.5, localZ: 0.5, width: 3.6, flightRun: 3.6, hasRooftopPenthouse: true },
      ],
      interiorStyle: 'sw-rear',
      interiorOnly: false,
    });
    // Cut visual holes in gatesAndPerimeter swStuccoMat outer cladding at SW rear terrace door & inner links
    {
      const [tdWx, tdWz] = localToWorld(swCx, swCz, swCos, swSin, 7.8, 0.34);
      registerDoorwayCutout({
        x: tdWx,
        z: tdWz,
        width: 0.75,
        depth: 1.65,
        minY: grade + 7.65,
        maxY: grade + 9.9,
        rotY: swRot,
      });
      const [lkWx, lkWz] = localToWorld(swCx, swCz, swCos, swSin, 0.8, 0.34);
      registerDoorwayCutout({
        x: lkWx,
        z: lkWz,
        width: 0.75,
        depth: 4.1,
        minY: grade + 0.3,
        maxY: grade + 6.9,
        rotY: swRot,
      });
    }
  }

  // --- 8. Gate Guardrooms (East & North) + Campus Gate Scissor Gates + South Gate 3D Piers/Header ---
  {
    // South Gate: 2 piers, 4 columns, upper header beam (portal archway y < 6.55 stays 100% open!) + retractable gate
    const sg = CAMPUS_GATES.find((gt) => gt.id === 'gate-south')!;
    const [sgx, sgz] = locate(sg.pos);
    const srot = planRotToWorldYaw(sg.deg);
    const scos = Math.cos(srot);
    const ssin = Math.sin(srot);
    const sgBucket = createBucket(sgx - 20, sgx + 20, sgz - 20, sgz + 20);
    // Header beam above archway
    pushBucketBox(sgBucket, sgx, sgz, 3.8, 33.4, grade + 6.55, grade + 9.65, srot, 'roof', 'south-gate-header');
    // Piers on left/right of portal
    for (const s of [-1, 1]) {
      const [px, pz] = localToWorld(sgx, sgz, scos, ssin, 0, s * 12.1);
      pushBucketBox(sgBucket, px, pz, 3.8, 9.3, grade, grade + 9.5, srot, 'wall', 'south-gate-pier-3d', { add2DSegment: true });
    }
    // 4 cylindrical columns inside portal opening
    for (const cx of [-1.05, 1.05]) {
      for (const cz of [-5.1, 5.1]) {
        const [wx, wz] = localToWorld(sgx, sgz, scos, ssin, cx, cz);
        pushBucketBox(sgBucket, wx, wz, 0.92, 0.92, grade, grade + 6.6, srot, 'prop', 'south-gate-col');
      }
    }
    // Retractable electric scissor gate ([E] open/close)
    const [gateWx, gateWz] = localToWorld(sgx, sgz, scos, ssin, 0.35, 0);
    registerInteractiveDoor(sgBucket, {
      id: 'gate-south-retract',
      label: '南大门电动伸缩门',
      centerX: gateWx,
      centerZ: gateWz,
      floorY: grade,
      baseRotY: srot,
      width: 14.4,
      height: 1.62,
      doubleLeaf: false,
      swingSign: 1,
      style: 'gate',
      thickness: 0.32,
    });

    // North Gate Guardroom & Overhead Beam
    const ng = CAMPUS_GATES.find((gt) => gt.id === 'gate-north')!;
    const [ngx, ngz] = locate(ng.pos);
    const nrot = planRotToWorldYaw(ng.deg);
    const ncos = Math.cos(nrot);
    const nsin = Math.sin(nrot);
    const ngBucket = createBucket(ngx - 18, ngx + 18, ngz - 18, ngz + 18);
    pushBucketBox(ngBucket, ngx, ngz, ng.h * 0.9, ng.w + 2.2, grade + 5.2, grade + 7.0, nrot, 'roof', 'north-gate-header');
    for (const s of [-1, 1]) {
      const [px, pz] = localToWorld(ngx, ngz, ncos, nsin, 0, s * ng.w * 0.42);
      pushBucketBox(ngBucket, px, pz, ng.h * 0.72, 2.2, grade, grade + 5.8, nrot, 'wall', 'north-gate-pier', { add2DSegment: true });
    }
    // North Gate Guardroom (local (0, ng.w*0.42 + 2.2), 3.4 x 2.8, H=3.18)
    const [ngGuardWx, ngGuardWz] = localToWorld(ngx, ngz, ncos, nsin, 0, ng.w * 0.42 + 2.2);
    const [ngGuardE, ngGuardV] = unlocate(ngGuardWx, ngGuardWz);
    registerRectBuilding({
      id: 'guardroom-north',
      name: '北门门卫室',
      cx: ngGuardE,
      cy: ngGuardV,
      deg: ng.deg,
      sizeX: 3.4,
      sizeZ: 2.8,
      floorHeights: [grade + 0.08],
      rooftopY: grade + 3.18,
      parapetHeight: 0.45,
      openings: [
        { id: 'entry', label: '北门门卫室门', side: 'south', offset: 0, width: 1.0, height: 2.1, floorIdx: 0, doubleLeaf: false, style: 'metal' },
      ],
      stairs: [],
      interiorStyle: 'guardroom',
      interiorOnly: false,
    });
    // North gate twin retractable gates
    for (const [gid, offZ] of [
      ['gate-north-retract-w', -ng.w * 0.42 + 2.8],
      ['gate-north-retract-e', ng.w * 0.42 - 2.8],
    ] as const) {
      const [gwx, gwz] = localToWorld(ngx, ngz, ncos, nsin, 0, offZ);
      registerInteractiveDoor(ngBucket, {
        id: gid,
        label: '北门伸缩门',
        centerX: gwx,
        centerZ: gwz,
        floorY: grade,
        baseRotY: nrot,
        width: 4.4,
        height: 1.54,
        doubleLeaf: false,
        swingSign: 1,
        style: 'gate',
        thickness: 0.28,
      });
    }

    // East Gate Guardroom & Retractable Gate
    const eg = CAMPUS_GATES.find((gt) => gt.id === 'gate-east')!;
    const [egx, egz] = locate(eg.pos);
    const erot = planRotToWorldYaw(eg.deg) + Math.PI * 0.5;
    const ecos = Math.cos(erot);
    const esin = Math.sin(erot);
    const egBucket = createBucket(egx - 14, egx + 14, egz - 14, egz + 14);
    const [egGuardWx, egGuardWz] = localToWorld(egx, egz, ecos, esin, 0, -eg.h * 0.44 - 2.15);
    const [egGuardE, egGuardV] = unlocate(egGuardWx, egGuardWz);
    registerRectBuilding({
      id: 'guardroom-east',
      name: '东门门卫室',
      cx: egGuardE,
      cy: egGuardV,
      deg: eg.deg - 90,
      sizeX: 3.0,
      sizeZ: 2.5,
      floorHeights: [grade + 0.08],
      rooftopY: grade + 3.02,
      parapetHeight: 0.45,
      openings: [
        { id: 'entry', label: '东门门卫室门', side: 'north', offset: 0, width: 1.0, height: 2.1, floorIdx: 0, doubleLeaf: false, style: 'metal' },
      ],
      stairs: [],
      interiorStyle: 'guardroom',
      interiorOnly: false,
    });
    const [egGateWx, egGateWz] = localToWorld(egx, egz, ecos, esin, 0, -eg.h * 0.12);
    registerInteractiveDoor(egBucket, {
      id: 'gate-east-retract',
      label: '东门伸缩门',
      centerX: egGateWx,
      centerZ: egGateWz,
      floorY: grade,
      baseRotY: erot,
      width: eg.h * 0.58,
      height: 1.5,
      doubleLeaf: false,
      swingSign: 1,
      style: 'gate',
      thickness: 0.28,
    });
  }

  // --- 9. West Grandstand (Walkable 7-Tier Seating + West-Side N-S Corridor & Doors #109) ---
  {
    const st = SPORTS_COMPLEX.grandstand;
    const [gcx, gcz] = locate([st.cx, st.cy]);
    const grot = planRotToWorldYaw(st.deg);
    const gcos = Math.cos(grot);
    const gsin = Math.sin(grot);
    const gBucket = createBucket(gcx - 70, gcx + 70, gcz - 22, gcz + 22);

    const doorZ0 = 3.6;
    const doorZ1 = 6.0;
    const doorCenterZ = (doorZ0 + doorZ1) * 0.5;
    const doorW = doorZ1 - doorZ0;
    const doorH = 2.38;
    const corrEastZ = 2.5;
    const corrCenterZ = 4.8;
    const corrWidthZ = 4.6;
    const corrClearH = 3.05;

    // Rear solid wall + sloped end cheek walls (split around west-side doorway!) + front low parapet + tensile roof canopy
    const [rearWx, rearWz] = localToWorld(gcx, gcz, gcos, gsin, 0, st.w * 0.5 - 0.6);
    pushBucketBox(gBucket, rearWx, rearWz, st.h - 0.5, 0.7, grade, grade + 7.5, grot, 'wall', 'grandstand-rear', { add2DSegment: true });
    const [frontWx, frontWz] = localToWorld(gcx, gcz, gcos, gsin, 0, -st.w * 0.5 + 0.35);
    pushBucketBox(gBucket, frontWx, frontWz, st.h - 0.8, 0.32, grade, grade + 1.15, grot, 'railing', 'grandstand-front-rail', { add2DSegment: true });

    // Corridor East partition wall (separates N-S interior passage from tier substructure) + corridor ceiling slab
    const [corrWallWx, corrWallWz] = localToWorld(gcx, gcz, gcos, gsin, 0, corrEastZ);
    pushBucketBox(gBucket, corrWallWx, corrWallWz, st.h - 0.9, 0.28, grade, grade + corrClearH, grot, 'wall', 'grandstand-corr-east-wall', { add2DSegment: true });
    const [corrCeilWx, corrCeilWz] = localToWorld(gcx, gcz, gcos, gsin, 0, corrCenterZ);
    pushBucketBox(gBucket, corrCeilWx, corrCeilWz, st.h - 0.4, corrWidthZ + 0.2, grade + corrClearH, grade + corrClearH + 0.34, grot, 'slab', 'grandstand-corr-ceiling');

    const wallFrontZ = -st.w * 0.5 + 0.35; // -7.65
    const wallBackZ = st.w * 0.5 - 0.6;    // +7.4
    for (const end of [-1, 1]) {
      const ex = end * (st.h * 0.5 - 0.25);
      // East solid cheek wall segment (-7.65 .. +3.6)
      const eastLen = doorZ0 - wallFrontZ;
      const [ewxE, ewzE] = localToWorld(gcx, gcz, gcos, gsin, ex, (wallFrontZ + doorZ0) * 0.5);
      pushBucketBox(gBucket, ewxE, ewzE, 0.55, eastLen, grade, grade + 5.6, grot, 'wall', 'grandstand-cheek-east', { add2DSegment: true });
      // West cheek pier (+6.0 .. +7.4)
      const westLen = wallBackZ - doorZ1;
      const [ewxW, ewzW] = localToWorld(gcx, gcz, gcos, gsin, ex, (doorZ1 + wallBackZ) * 0.5);
      pushBucketBox(gBucket, ewxW, ewzW, 0.55, westLen, grade, grade + 5.6, grot, 'wall', 'grandstand-cheek-west', { add2DSegment: true });
      // Lintel above doorway (+3.6 .. +6.0)
      const [ewxL, ewzL] = localToWorld(gcx, gcz, gcos, gsin, ex, doorCenterZ);
      pushBucketBox(gBucket, ewxL, ewzL, 0.55, doorW, grade + doorH, grade + 5.6, grot, 'wall', 'grandstand-cheek-lintel');

      // Interactive [E] double glass doors at North and South ends on west side (#109)
      const [dwx, dwz] = localToWorld(gcx, gcz, gcos, gsin, ex, doorCenterZ);
      registerInteractiveDoor(gBucket, {
        id: end < 0 ? 'grandstand-north-door' : 'grandstand-south-door',
        label: end < 0 ? '西看台北侧长廊门' : '西看台南侧长廊门',
        centerX: dwx,
        centerZ: dwz,
        floorY: grade + 0.08,
        baseRotY: grot,
        width: doorW,
        height: doorH,
        doubleLeaf: true,
        swingSign: end < 0 ? -1 : 1,
        style: 'glass',
      });
    }
    // Roof canopy overhead
    const [canWx, canWz] = localToWorld(gcx, gcz, gcos, gsin, 0, -0.6);
    pushBucketBox(gBucket, canWx, canWz, st.h, st.w * 0.96, grade + 7.3, grade + 9.4, grot, 'roof', 'grandstand-canopy');

    // Walkable stepped tiers + west-side N-S interior corridor floor (#109)
    floorRegions.push({
      id: 'west-grandstand',
      floorHeights: [grade + 0.08, grade + 0.65, grade + 4.88],
      cutouts: [],
      customSampler: (x, z, curY) => {
        const [lx, lz] = worldToLocal(gcx, gcz, gcos, gsin, x, z);
        if (Math.abs(lx) > st.h * 0.5 + 0.4 || lz < -st.w * 0.5 - 0.4 || lz > st.w * 0.5 - 0.9) return null;
        if (lz >= corrEastZ + 0.05) {
          if (curY < grade + 2.2) return grade + 0.08;
          return grade + 3.38;
        }
        if (Math.abs(lx) > st.h * 0.5 - 0.5) return null;
        // Outside front apron (-8.4 .. -7.3) steps onto tier 0 (0.65m), then rises 0.65m every 1.35m along +Z
        if (lz < -st.w * 0.5 + 0.55) return grade + 0.35;
        const tierIdx = T.MathUtils.clamp(Math.floor((lz - (-st.w * 0.5 + 0.55)) / 1.35), 0, 6);
        return grade + 0.92 + tierIdx * 0.65;
      },
    });
  }

  // --- 10. Underground Garage 3D Walls, Columns, Split Ceiling Slabs, Tunnel, Ramp & Aligned Glass Stair House ---
  {
    const hallSpec = UNDERGROUND_GARAGE.hall;
    const tunSpec = UNDERGROUND_GARAGE.pedTunnel;
    const st = UNDERGROUND_GARAGE.pedStairHouse;
    const ramp = UNDERGROUND_GARAGE.carRamp;
    const [hcx, hcz] = locate([hallSpec.cx, hallSpec.cy]);
    const [tcx, tcz] = locate([tunSpec.cx, tunSpec.cy]);
    const [scx, scz] = locate([st.cx, st.cy]);
    const [rcx, rcz] = locate([ramp.cx, ramp.cy]);
    const allPts: [number, number][] = [
      ...hallSpec.poly.map((p) => locate(p) as [number, number]),
      ...tunSpec.poly.map((p) => locate(p) as [number, number]),
      ...st.poly.map((p) => locate(p) as [number, number]),
      ...ramp.poly.map((p) => locate(p) as [number, number]),
    ];
    let minGx = Infinity,
      maxGx = -Infinity,
      minGz = Infinity,
      maxGz = -Infinity;
    for (const [px, pz] of allPts) {
      if (px < minGx) minGx = px;
      if (px > maxGx) maxGx = px;
      if (pz < minGz) minGz = pz;
      if (pz > maxGz) maxGz = pz;
    }

    const hrot = planRotToWorldYaw(hallSpec.deg);
    const hcos = Math.cos(hrot);
    const hsin = Math.sin(hrot);
    const fy = grade + hallSpec.floorYOffset;
    const ch = hallSpec.clearH;
    const gBucket = createBucket(minGx - 6, maxGx + 6, minGz - 6, maxGz + 6);

    // Split ceiling slabs (leaves carRamp NE opening clear!)
    const [cMainWx, cMainWz] = localToWorld(hcx, hcz, hcos, hsin, 0, 2.25);
    pushBucketBox(gBucket, cMainWx, cMainWz, hallSpec.h, hallSpec.w - 4.5, fy + ch, fy + ch + 0.32, hrot, 'slab', 'garage-ceil-main');
    const [cSeWx, cSeWz] = localToWorld(hcx, hcz, hcos, hsin, 11.0, -12.25);
    pushBucketBox(gBucket, cSeWx, cSeWz, 13.0, 4.5, fy + ch, fy + ch + 0.32, hrot, 'slab', 'garage-ceil-se');
    // Basement floor slab
    pushBucketBox(gBucket, hcx, hcz, hallSpec.h, hallSpec.w, fy - 0.25, fy, hrot, 'slab', 'garage-floor');

    // Perimeter walls underground (West wall split around pedTunnel portal X_local [+10.6, +14.8]; South wall closed)
    const [nwWx, nwWz] = localToWorld(hcx, hcz, hcos, hsin, -hallSpec.h * 0.5, 2.25);
    pushBucketBox(gBucket, nwWx, nwWz, 0.38, hallSpec.w - 4.5, fy, fy + ch, hrot, 'wall', 'garage-wall-n', { add2DSegment: true });
    const [wwNWx, wwNWz] = localToWorld(hcx, hcz, hcos, hsin, -3.45, hallSpec.w * 0.5);
    pushBucketBox(gBucket, wwNWx, wwNWz, 28.1, 0.38, fy, fy + ch, hrot, 'wall', 'garage-wall-w-n', { add2DSegment: true });
    const [wwSWx, wwSWz] = localToWorld(hcx, hcz, hcos, hsin, 16.15, hallSpec.w * 0.5);
    pushBucketBox(gBucket, wwSWx, wwSWz, 2.7, 0.38, fy, fy + ch, hrot, 'wall', 'garage-wall-w-s', { add2DSegment: true });
    const [ewWx, ewWz] = localToWorld(hcx, hcz, hcos, hsin, 11.5, -hallSpec.w * 0.5);
    pushBucketBox(gBucket, ewWx, ewWz, 12.0, 0.38, fy, fy + ch, hrot, 'wall', 'garage-wall-e', { add2DSegment: true });
    const [swWx, swWz] = localToWorld(hcx, hcz, hcos, hsin, hallSpec.h * 0.5, 0);
    pushBucketBox(gBucket, swWx, swWz, 0.38, hallSpec.w, fy, fy + ch, hrot, 'wall', 'garage-wall-s', { add2DSegment: true });

    // SW fire-zone partition wall (#085 hero hydrant wall)
    const [fwWx, fwWz] = localToWorld(hcx, hcz, hcos, hsin, 16.1, 3.2);
    pushBucketBox(gBucket, fwWx, fwWz, 0.32, 9.6, fy, fy + ch, hrot, 'wall', 'garage-sw-fire-wall', { add2DSegment: true });
    for (const fz of [-1.6, 8.0]) {
      const [swStubX, swStubZ] = localToWorld(hcx, hcz, hcos, hsin, 16.8, fz);
      pushBucketBox(gBucket, swStubX, swStubZ, 1.4, 0.32, fy, fy + ch, hrot, 'wall', 'garage-sw-fire-stub', { add2DSegment: true });
    }

    // 9 structural columns inside underground garage
    for (const cxLocal of [-10.0, 0, 10.0]) {
      for (const czLocal of [-8.0, 0, 8.0]) {
        const [wx, wz] = localToWorld(hcx, hcz, hcos, hsin, cxLocal, czLocal);
        pushBucketBox(gBucket, wx, wz, 0.72, 0.72, fy, fy + ch, hrot, 'prop', 'garage-col', { add2DSegment: true });
      }
    }

    // Subterranean connecting tunnel (pedStairHouse <-> garage hall) 3D walls, floor & ceiling
    const trot = planRotToWorldYaw(tunSpec.deg);
    const tcos = Math.cos(trot);
    const tsin = Math.sin(trot);
    pushBucketBox(gBucket, tcx, tcz, tunSpec.h + 0.3, tunSpec.w, fy - 0.25, fy, trot, 'slab', 'garage-tunnel-floor');
    pushBucketBox(gBucket, tcx, tcz, tunSpec.h + 0.5, tunSpec.w, fy + ch, fy + ch + 0.28, trot, 'slab', 'garage-tunnel-ceil');
    const [tnWx, tnWz] = localToWorld(tcx, tcz, tcos, tsin, -tunSpec.h * 0.5, 0);
    pushBucketBox(gBucket, tnWx, tnWz, 0.36, tunSpec.w, fy, fy + ch, trot, 'wall', 'garage-tunnel-n', { add2DSegment: true });
    const tunSouthLen = tunSpec.w - 7.0;
    const tunSouthCz = -tunSpec.w * 0.5 + tunSouthLen * 0.5;
    const [tsWx, tsWz] = localToWorld(tcx, tcz, tcos, tsin, tunSpec.h * 0.5, tunSouthCz);
    pushBucketBox(gBucket, tsWx, tsWz, 0.36, tunSouthLen, fy, fy + ch, trot, 'wall', 'garage-tunnel-s', { add2DSegment: true });
    const [twWx, twWz] = localToWorld(tcx, tcz, tcos, tsin, 0, tunSpec.w * 0.5);
    pushBucketBox(gBucket, twWx, twWz, tunSpec.h + 0.4, 0.36, fy, fy + ch, trot, 'wall', 'garage-tunnel-w', { add2DSegment: true });

    // Pedestrian glass stair house walls (surface + underground shaft), switchback dividers, roof & [E] South glass door
    const srot = planRotToWorldYaw(st.deg);
    const scos = Math.cos(srot);
    const ssin = Math.sin(srot);
    pushBucketBox(gBucket, scx, scz, st.h + 1.05, st.w + 1.05, grade + 2.9, grade + 3.25, srot, 'roof', 'garage-stairhouse-roof');
    // Surface north & side glass walls (grade .. grade + 3.0)
    const [shNorthWx, shNorthWz] = localToWorld(scx, scz, scos, ssin, -st.h * 0.5, 0);
    pushBucketBox(gBucket, shNorthWx, shNorthWz, 0.28, st.w, grade, grade + 3.0, srot, 'wall', 'garage-stairhouse-n', { add2DSegment: true });
    for (const side of [-1, 1]) {
      const [shSideWx, shSideWz] = localToWorld(scx, scz, scos, ssin, 0, side * st.w * 0.5);
      pushBucketBox(gBucket, shSideWx, shSideWz, st.h, 0.28, fy, grade + 3.0, srot, 'wall', 'garage-stairhouse-side', { add2DSegment: true });
      // South flank walls leaving central 2.2m doorway
      const [shSouthWx, shSouthWz] = localToWorld(scx, scz, scos, ssin, st.h * 0.5, side * st.w * 0.38);
      pushBucketBox(gBucket, shSouthWx, shSouthWz, 0.22, st.w * 0.24, grade, grade + 3.0, srot, 'wall', 'garage-stairhouse-s-flank', { add2DSegment: true });
    }
    // Underground south shaft wall (fy .. grade)
    const [shBaseSWx, shBaseSWz] = localToWorld(scx, scz, scos, ssin, st.h * 0.5, 0);
    pushBucketBox(gBucket, shBaseSWx, shBaseSWz, 0.32, st.w + 0.2, fy, grade + 0.05, srot, 'wall', 'garage-stairhouse-shaft-s', { add2DSegment: true });
    // Internal switchback handrail dividers guiding walker smoothly: vestibule -> East Flight 1 -> Mid-landing -> West Flight 2 -> Bottom landing -> Tunnel
    const [div1Wx, div1Wz] = localToWorld(scx, scz, scos, ssin, 1.75, -0.35);
    pushBucketBox(gBucket, div1Wx, div1Wz, 0.14, 3.2, grade - 0.5, grade + 1.4, srot, 'railing', 'garage-stair-div-1', { add2DSegment: true });
    const [div2Wx, div2Wz] = localToWorld(scx, scz, scos, ssin, -0.15, 0.75);
    pushBucketBox(gBucket, div2Wx, div2Wz, 0.14, 5.1, fy, grade + 1.4, srot, 'railing', 'garage-stair-div-2', { add2DSegment: true });
    const [div3Wx, div3Wz] = localToWorld(scx, scz, scos, ssin, -2.25, -0.95);
    pushBucketBox(gBucket, div3Wx, div3Wz, 0.14, 4.6, fy, grade - 0.3, srot, 'railing', 'garage-stair-div-3', { add2DSegment: true });

    const [shDoorWx, shDoorWz] = localToWorld(scx, scz, scos, ssin, st.h * 0.5, 0);
    registerInteractiveDoor(gBucket, {
      id: 'garage-stairhouse-door',
      label: '地下车库玻璃楼梯门',
      centerX: shDoorWx,
      centerZ: shDoorWz,
      floorY: grade + 0.36,
      baseRotY: srot,
      width: 2.2,
      height: 2.4,
      doubleLeaf: true,
      swingSign: 1,
      style: 'glass',
    });

    // Car ramp canopy & 3D retaining walls (West retaining wall ends at u=0.80 so bottom 4.4m enters garage hall!)
    const rrot = planRotToWorldYaw(ramp.deg);
    const rcos = Math.cos(rrot);
    const rsin = Math.sin(rrot);
    const [rcanWx, rcanWz] = localToWorld(rcx, rcz, rcos, rsin, -ramp.h * 0.5 + 3.4, 0);
    pushBucketBox(gBucket, rcanWx, rcanWz, 7.2, ramp.w + 1.0, grade + 2.65, grade + 2.9, rrot, 'roof', 'garage-ramp-canopy');
    const [reWx, reWz] = localToWorld(rcx, rcz, rcos, rsin, 0, -(ramp.w * 0.5 + 0.2));
    pushBucketBox(gBucket, reWx, reWz, ramp.h + 0.4, 0.36, fy, grade + 0.8, rrot, 'wall', 'garage-ramp-wall-e');
    const rampWestLen = ramp.h * 0.8;
    const [rwWx, rwWz] = localToWorld(rcx, rcz, rcos, rsin, -ramp.h * 0.5 + rampWestLen * 0.5, ramp.w * 0.5 + 0.2);
    pushBucketBox(gBucket, rwWx, rwWz, rampWestLen, 0.36, fy, grade + 0.8, rrot, 'wall', 'garage-ramp-wall-w');
    const [rsWx, rsWz] = localToWorld(rcx, rcz, rcos, rsin, ramp.h * 0.5 + 0.2, 0);
    pushBucketBox(gBucket, rsWx, rsWz, 0.36, ramp.w + 0.8, fy, grade + 0.8, rrot, 'wall', 'garage-ramp-wall-s');
  }

  // --- 11. T1–T5 Teaching Buildings & Skywalks 3D Roof/Floor Slabs (prevents fly-mode roof clipping!) ---
  {
    const STOREY = 3.78;
    const FLOORS = 5;
    const B_HEIGHT = STOREY * FLOORS;
    const bSpecs = [
      { x: 0, zCenter: centre },
      ...northern.map((n) => ({ x: n.x, zCenter: n.z })),
    ];
    const tbBucket = createBucket(-220, 40, -100, 100);
    for (const b of bSpecs) {
      const zEast = b.zCenter - 45;
      const zWest1F = b.zCenter + 45;
      const zWestUpper = zWest1F - bay;
      const upperLen = zWestUpper - (zEast - 1.35);
      const upperMidZ = (zEast - 1.35 + zWestUpper) * 0.5;
      // 5F ceiling / pitched roof collider over upper footprint
      pushBucketBox(tbBucket, b.x, upperMidZ, wall + parapet, upperLen, B_HEIGHT - 0.1, B_HEIGHT + 1.6, 0, 'roof', 'tb-5f-roof');
      // 4F outdoor terrace floor slab collider
      pushBucketBox(tbBucket, b.x + (parapet - wall) * 0.5, (zWestUpper + zWest1F) * 0.5, wall + parapet, bay, 3 * STOREY - 0.24, 3 * STOREY, 0, 'slab', 'tb-4f-terrace');
      // Intermediate floor slabs (2F–5F) clear of East & West stair shafts so fly mode respects ceilings too
      const eastStairMaxZ = zEast + stairWidth;
      const westStairMinZ = zWestUpper - stairWidth;
      const midRoomLen = westStairMinZ - eastStairMaxZ;
      const midRoomZ = (eastStairMaxZ + westStairMinZ) * 0.5;
      for (let f = 1; f < FLOORS; f++) {
        const fy = f * STOREY;
        pushBucketBox(tbBucket, b.x + (parapet - wall) * 0.5, midRoomZ, wall + parapet, midRoomLen, fy - 0.24, fy, 0, 'slab', `tb-slab-f${f}`);
      }
    }
    for (const link of links) {
      const xMid = (link.x0 + link.x1) * 0.5;
      pushBucketBox(tbBucket, xMid, link.z, Math.abs(link.x1 - link.x0) + 14, 3.25, B_HEIGHT - 0.25, B_HEIGHT, 0, 'roof', 'tb-skywalk-roof');
    }

    // Register all 258 non-T1-1F classroom doors (T1 2F-5F + T2-T5 1F-5F) as fully interactive [E] doors + colliders
    const jambW = 0.042;
    const leafW = 1.0 - jambW * 2 - 0.008;
    const leafH = ROOM.doorHeight - jambW - 0.012;
    const RESTROOM_W = 3.4;
    const GRADE_PREFIXES: readonly (number | null)[] = [6, 5, 4, null, null];
    const fmtClass = (p: number | null, n: number) => (p === null ? null : `${p}${String(n).padStart(2, '0')}`);
    const doorSpecsMeta = [
      { id: 'front', z0: -4.25, z1: -3.25, hingeAtStart: true, maxAngle: 1.62 },
      { id: 'back', z0: 3.25, z1: 4.25, hingeAtStart: false, maxAngle: 1.74 },
    ] as const;

    for (let bIdx = 0; bIdx < bSpecs.length; bIdx++) {
      const b = bSpecs[bIdx];
      const code = `T${bIdx + 1}`;
      const gradePrefix = GRADE_PREFIXES[bIdx] ?? null;
      const zEast = b.zCenter - 45;
      const zWest1F = b.zCenter + 45;
      const zWestUpper = zWest1F - bay;
      const endOfEastStair = zEast + stairWidth;
      const westStairStart = zWestUpper - stairWidth;
      const w3Start = westStairStart - bay;
      const slotW2End = w3Start - RESTROOM_W * 2;
      const slotZs = [
        endOfEastStair + bay * 1.5, // 0: E2
        endOfEastStair + bay * 0.5, // 1: E1
        slotW2End - bay * 1.5, // 2: W1
        slotW2End - bay * 0.5, // 3: W2
        w3Start + bay * 0.5, // 4: W3
        zWestUpper + bay * 0.5, // 5: W4
      ];
      const floorRooms: readonly (readonly [number, number | null])[][] = [
        [
          [0, 2],
          [1, 1],
          [2, 3],
          [3, 4],
          [4, 5],
          [5, 6],
        ],
        [
          [0, 8],
          [1, 7],
          [2, 9],
          [3, 10],
          [5, null],
        ],
        [
          [0, 12],
          [1, 11],
          [2, 13],
          [3, null],
          [4, null],
          [5, null],
        ],
        [
          [0, 16],
          [1, 15],
          [2, 17],
          [3, 18],
          [4, null],
        ],
        [
          [0, null],
          [1, null],
          [2, null],
          [3, null],
          [4, null],
        ],
      ];

      const doorX = b.x + wall - 0.018;
      for (let f = 0; f < FLOORS; f++) {
        if (bIdx === 0 && f === 0) continue; // T1 1F classroom doors belong to doors.ts
        const fy = f * STOREY;
        const startsOpen = !(bIdx === 0 && f === 3); // T1 4F starts closed; other floors start open
        for (const [slotIdx, classNum] of floorRooms[f]) {
          const roomZ = slotZs[slotIdx];
          const label = classNum !== null ? fmtClass(gradePrefix, classNum) : null;
          const roomName = label ?? `${code} ${f + 1}F教室`;
          for (const ds of doorSpecsMeta) {
            const centerZ = roomZ + (ds.z0 + ds.z1) * 0.5;
            registerInteractiveDoor(tbBucket, {
              id: `tb-${code}-f${f + 1}-s${slotIdx}-${ds.id}`,
              label: `${roomName}${ds.id === 'front' ? '前门' : '后门'}`,
              centerX: doorX,
              centerZ,
              floorY: fy,
              baseRotY: ds.hingeAtStart ? 0 : Math.PI,
              width: leafW,
              height: leafH,
              doubleLeaf: false,
              swingSign: ds.hingeAtStart ? 1 : -1,
              style: 'enamel',
              thickness: 0.046,
              initialOpen: startsOpen,
              maxOpenAngle: ds.maxAngle,
            });
          }
        }
      }
    }
  }

  // --- 12. Campus Perimeter Fence & Shed/Carport Roofs (prevents fly-mode clipping!) ---
  {
    const perimWorld = CAMPUS_PERIMETER.map(locate);
    const pBucket = createBucket(-400, 120, -240, 140);
    for (const [a, b] of edges(perimWorld)) {
      const mx = (a[0] + b[0]) * 0.5;
      const mz = (a[1] + b[1]) * 0.5;
      const nearGate = CAMPUS_GATES.some((gt) => {
        const gp = locate(gt.pos);
        return Math.hypot(mx - gp[0], mz - gp[1]) < Math.max(gt.w, gt.h) * 0.58 + 5;
      });
      if (nearGate) continue;
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const len = Math.hypot(dx, dz);
      const ry = Math.atan2(dx, dz);
      pushBucketBox(pBucket, mx, mz, 0.52, len + 0.2, grade, grade + 2.4, ry, 'wall', 'campus-perimeter-fence');
    }
    for (const shed of CAMPUS_SHEDS) {
      const [sx, sz] = locate([shed.cx, shed.cy]);
      const srot = planRotToWorldYaw(shed.deg);
      pushBucketBox(pBucket, sx, sz, shed.h, shed.w, grade + 2.4, grade + 3.4, srot, 'roof', `shed-roof-${shed.id}`);
    }
  }

  // --- 13. Extra Visual Hooks (Grandstand Side Steps + Exterior Shell Interior Meshes) ---
  extraVisualBuilders.push((g, _tex, pal) => {
    // West Grandstand North & South entry steps so walkers can climb onto tier 0 from the track
    const st = SPORTS_COMPLEX.grandstand;
    const [gcx, gcz] = locate([st.cx, st.cy]);
    const grot = planRotToWorldYaw(st.deg);
    const gg = new T.Group();
    gg.position.set(gcx, 0, gcz);
    gg.rotation.y = grot;
    for (let s = 0; s < 3; s++) {
      addBox(gg, pal.cement, 0, grade + 0.14 * (s + 0.5), -st.w * 0.5 - 0.1 + s * 0.35, st.h - 2, 0.14 * (s + 1), 0.36);
    }
    gg.traverse((o) => {
      o.userData.interiorGenerated = true;
    });
    g.add(gg);
  });
}

// ============================================================================
// Public Lifecycle & Runtime Query APIs
// ============================================================================

export function ensureCampusInteriorsRegistered(force = false): void {
  if (initialized && !force) return;
  initialized = true;
  registerAllBuildings();
  registerCampusInteriorProvider({
    sampleFloorY: sampleCampusFloorY,
    getWallSegments: getCampusInteriorWallSegments,
    getObstacles3D: getCampusInteriorObstacles,
  });
}

export function mountBuildingInteriorVisuals(
  buildingId: string,
  parent: T.Group,
  tex: ClassroomTextures,
  pal: CampusWeatheredPalette,
): void {
  ensureCampusInteriorsRegistered();
  const rectFn = rectVisualBuilders.get(buildingId);
  if (rectFn) rectFn(parent, tex, pal);
  const polyFn = polyVisualBuilders.get(buildingId);
  if (polyFn) polyFn(parent, tex, pal);
}

export function mountExtraCampusInteriorVisuals(
  parent: T.Group,
  tex: ClassroomTextures,
  pal: CampusWeatheredPalette,
): void {
  ensureCampusInteriorsRegistered();
  for (const fn of extraVisualBuilders) {
    fn(parent, tex, pal);
  }
}

export function sampleCampusFloorY(x: number, z: number, currentFootY: number): number | null {
  ensureCampusInteriorsRegistered();

  // 1. Check continuous stairwells first (highest precision across 1F -> rooftop)
  for (const sw of stairwells) {
    const sy = sampleSingleStairwell(sw, x, z, currentFootY);
    if (sy !== null) return sy;
  }

  // 2. Check building floor & rooftop regions
  let bestY: number | null = null;
  let bestDist = Infinity;

  for (const reg of floorRegions) {
    if (reg.customSampler) {
      const cy = reg.customSampler(x, z, currentFootY);
      if (cy !== null) return cy;
      continue;
    }
    let inside = false;
    let inCutout = false;

    if (reg.obb) {
      const [lx, lz] = worldToLocal(reg.obb.cx, reg.obb.cz, reg.obb.cosY, reg.obb.sinY, x, z);
      if (Math.abs(lx) <= reg.obb.hw && Math.abs(lz) <= reg.obb.hd) {
        inside = true;
      }
    } else if (reg.poly) {
      if (pointInPoly(x, z, reg.poly) && (!reg.holePoly || !pointInPoly(x, z, reg.holePoly))) {
        inside = true;
      }
    }
    if (!inside) continue;

    for (let fi = 0; fi < reg.floorHeights.length; fi++) {
      const fy = reg.floorHeights[fi];
      // Check if this floor has a stairwell cutout at (x, z)
      inCutout = false;
      for (const cut of reg.cutouts) {
        if (fi < cut.minFloorIdx || fi > cut.maxFloorIdx) continue;
        const [clx, clz] = worldToLocal(cut.cx, cut.cz, cut.cosY, cut.sinY, x, z);
        if (Math.abs(clx) < cut.hw - 0.08 && Math.abs(clz) < cut.hd - 0.08) {
          inCutout = true;
          break;
        }
      }
      if (inCutout) continue;

      const d = Math.abs(fy - currentFootY);
      if (d < bestDist) {
        bestDist = d;
        bestY = fy;
      }
    }
  }

  return bestY;
}

export function getCampusInteriorWallSegments(x: number, z: number, currentFootY: number): readonly WallSegment[] {
  ensureCampusInteriorsRegistered();
  wallSegmentBuf.length = 0;
  for (const b of buckets) {
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
    for (const seg of b.segments) {
      if (seg.isOpen?.()) continue;
      if (currentFootY >= seg.maxY - 0.25 || currentFootY + 1.55 <= seg.minY + 0.05) continue;
      wallSegmentBuf.push([
        [seg.ax, seg.az],
        [seg.bx, seg.bz],
      ]);
    }
  }
  return wallSegmentBuf;
}

export function getCampusInteriorObstacles(
  x: number,
  z: number,
  minY: number,
  maxY: number,
): readonly SolidCollider3D[] {
  ensureCampusInteriorsRegistered();
  colliderQueryBuf.length = 0;
  for (const b of buckets) {
    if (x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
    for (const col of b.colliders) {
      if (col.isOpen?.()) continue;
      if (maxY < col.minY || minY > col.maxY) continue;
      colliderQueryBuf.push(col);
    }
  }
  return colliderQueryBuf;
}
