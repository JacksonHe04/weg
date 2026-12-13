import * as T from 'three';
import { CORRIDOR_WINDOW, DESK_LAYOUT, DOOR_SPECS, NORTH_WINDOWS, ROOM } from './constants';
import { blueEnamel, jambBlue } from './doors';
import { addBox, addRod, makePaint } from './parts';
import {
  approach,
  bay,
  centre,
  entranceLevel,
  flightRun,
  galleryY,
  grade,
  landingX,
  links,
  northern,
  office as t1OfficeWidth,
  parapet,
  stairFront,
  stairWidth,
  stepLevel,
  tread,
  wall,
} from './site';
import { baseConcreteMaterial, facadeMaterial } from './teaching';
import type { ClassroomTextures } from './textures';

export const BUILDING_STOREY_H = 3.78;
export const BUILDING_FLOORS = 5;

const STOREY = BUILDING_STOREY_H;
const BUILDING_HEIGHT = STOREY * BUILDING_FLOORS;
const BUILDING_LENGTH = 90;
const STAIR_FIRST_STEPS = 12;
const STAIR_TOTAL_STEPS = 22;
const STAIR_PITCH = STOREY / STAIR_TOTAL_STEPS;
const STAIR_MID_H = STAIR_PITCH * STAIR_FIRST_STEPS;
const STAIR_HALF = stairWidth * 0.5;
const STAIR_BEND = landingX - flightRun;

export interface BuildingObstacle {
  x: number;
  z: number;
  hw: number;
  hd: number;
  tag?: string;
}

interface LayeredObstacle extends BuildingObstacle {
  minY: number;
  maxY: number;
}

interface RoomSlot {
  /** 0 = 2nd from east (602 on T1), 1 = eastmost (601 on T1), 2..4 = west rooms */
  roomIdx: number;
  z: number;
  labelForFloor: (floor: number) => string;
}

interface TeachingBuildingSpec {
  index: number;
  code: string;
  name: string;
  x: number;
  zCenter: number;
  zEast: number;
  zWest: number;
  eastStairZ: number;
  westStairZ: number;
  breezeway: readonly [number, number];
  eastOffice: readonly [number, number];
  westOffice: readonly [number, number];
  wc: readonly [number, number];
  rooms: readonly RoomSlot[];
  southLinkIdx: number | null;
  northLinkIdx: number | null;
}

interface SkywalkSpec {
  index: number;
  xa: number;
  xb: number;
  z0: number;
  z1: number;
  zMid: number;
}

const BUILDING_NAMES = ['格物楼', '致知楼', '诚意楼', '正心楼', '修身楼'] as const;

function makeRoomLabel(buildingIndex: number, floor: number, roomOrder: number): string {
  // T1 (格物楼) keeps iconic 601..605 on 1F, and 611..615 / 621..625 / 631..635 / 641..645 on 2F–5F.
  // T2–T5 use clean 3-digit pure numbers: T2 = 201..245, T3 = 301..345, T4 = 401..445, T5 = 501..545.
  if (buildingIndex === 0) {
    return String(600 + floor * 10 + roomOrder);
  }
  const prefix = buildingIndex + 1;
  return String(prefix * 100 + floor * 10 + roomOrder);
}

function buildSpecs(): { buildings: TeachingBuildingSpec[]; skywalks: SkywalkSpec[] } {
  const rawCenters: readonly { x: number; zCenter: number }[] = [
    { x: 0, zCenter: centre },
    ...northern.map((n) => ({ x: n.x, zCenter: n.z })),
  ];

  const buildings: TeachingBuildingSpec[] = rawCenters.map(({ x, zCenter }, index) => {
    const zEast = zCenter - BUILDING_LENGTH * 0.5;
    const zWest = zCenter + BUILDING_LENGTH * 0.5;
    const eastStairZ = zEast + STAIR_HALF;
    const endOfEastStair = zEast + stairWidth;

    // Align breezeway with the outgoing north skywalk (or incoming link on T5)
    const northLinkIdx = index < links.length ? index : null;
    const southLinkIdx = index > 0 ? index - 1 : null;
    const alignLink = links[northLinkIdx ?? southLinkIdx!];
    const breezeway: readonly [number, number] = [alignLink.z0, alignLink.z1];

    // Two standard classrooms east of the breezeway (on T1: roomOrder 1 = 601 at -9.68, roomOrder 2 = 602 at 0)
    const eastRoom1Z = endOfEastStair + bay * 0.5;
    const eastRoom0Z = endOfEastStair + bay * 1.5;
    const eastOfficeStart = endOfEastStair + bay * 2;
    const eastOffice: readonly [number, number] = [eastOfficeStart, breezeway[0]];

    const westOffice: readonly [number, number] = [breezeway[1], breezeway[1] + t1OfficeWidth];
    const westClassesStart = westOffice[1];
    const westRoom2Z = westClassesStart + bay * 0.5;
    const westRoom3Z = westClassesStart + bay * 1.5;

    const farWestRoomStart = zWest - bay;
    const westRoom4Z = zWest - bay * 0.5;
    const westStairStart = farWestRoomStart - stairWidth;
    const westStairZ = westStairStart + STAIR_HALF;
    const wc: readonly [number, number] = [westClassesStart + bay * 2, westStairStart];

    const rooms: RoomSlot[] = [
      { roomIdx: 0, z: eastRoom0Z, labelForFloor: (f) => makeRoomLabel(index, f, 2) },
      { roomIdx: 1, z: eastRoom1Z, labelForFloor: (f) => makeRoomLabel(index, f, 1) },
      { roomIdx: 2, z: westRoom2Z, labelForFloor: (f) => makeRoomLabel(index, f, 3) },
      { roomIdx: 3, z: westRoom3Z, labelForFloor: (f) => makeRoomLabel(index, f, 4) },
      { roomIdx: 4, z: westRoom4Z, labelForFloor: (f) => makeRoomLabel(index, f, 5) },
    ];

    return {
      index,
      code: `T${index + 1}`,
      name: BUILDING_NAMES[index],
      x,
      zCenter,
      zEast,
      zWest,
      eastStairZ,
      westStairZ,
      breezeway,
      eastOffice,
      westOffice,
      wc,
      rooms,
      southLinkIdx,
      northLinkIdx,
    };
  });

  const skywalks: SkywalkSpec[] = links.map((link, i) => {
    const xa = buildings[i + 1].x + parapet;
    const xb = buildings[i].x - wall;
    return {
      index: i,
      xa,
      xb,
      z0: link.z0,
      z1: link.z1,
      zMid: link.z,
    };
  });

  return { buildings, skywalks };
}

const { buildings: BUILDING_SPECS, skywalks: SKYWALK_SPECS } = buildSpecs();

// ============================================================================
// Floor-Aware Collision Registry & Elevation Sampling (used by controls.ts)
// ============================================================================

interface BuildingObstacleBucket {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  obstacles: LayeredObstacle[];
}

const buildingBuckets: BuildingObstacleBucket[] = [];
const skywalkObstacles: LayeredObstacle[] = [];

function pushLayered(
  list: LayeredObstacle[],
  x: number,
  z: number,
  w: number,
  d: number,
  minY: number,
  maxY: number,
  tag?: string,
): void {
  if (w <= 0.001 || d <= 0.001) return;
  list.push({ x, z, hw: w * 0.5, hd: d * 0.5, minY, maxY, tag });
}

function addClassroomObstacles(list: LayeredObstacle[], bx: number, roomZ: number, floorY: number): void {
  const { halfW, halfL, wallThick } = ROOM;
  const minY = floorY - 0.55;
  const maxY = floorY + 3.15;

  // Front & back solid walls
  pushLayered(list, bx, roomZ - halfL - wallThick * 0.5, wall * 2, wallThick, minY, maxY, 'tb-front-wall');
  pushLayered(list, bx, roomZ + halfL + wallThick * 0.5, wall * 2, wallThick, minY, maxY, 'tb-back-wall');
  // North window wall
  pushLayered(list, bx - halfW - wallThick * 0.5, roomZ, wallThick, bay, minY, maxY, 'tb-north-wall');

  // Corridor wall piers leaving exact 1.0m front & back doorway openings
  const xCorr = bx + halfW + wallThick * 0.5;
  const frontDoor = DOOR_SPECS[0];
  const backDoor = DOOR_SPECS[1];
  const corrPiers: readonly [number, number][] = [
    [-halfL - wallThick, frontDoor.z0],
    [frontDoor.z1, CORRIDOR_WINDOW.z0],
    [CORRIDOR_WINDOW.z1, backDoor.z0],
    [backDoor.z1, halfL + wallThick],
  ];
  for (const [z0, z1] of corrPiers) {
    pushLayered(list, xCorr, roomZ + (z0 + z1) * 0.5, wallThick, z1 - z0, minY, maxY, 'tb-corr-pier');
  }
  // Corridor high-window wall between doors
  const cwLen = CORRIDOR_WINDOW.z1 - CORRIDOR_WINDOW.z0;
  const cwMid = (CORRIDOR_WINDOW.z0 + CORRIDOR_WINDOW.z1) * 0.5;
  pushLayered(list, xCorr, roomZ + cwMid, wallThick, cwLen, minY, maxY, 'tb-corr-win');

  // Front teacher lectern
  pushLayered(list, bx - 0.22, roomZ - 3.77, 2.16, 0.64, minY, maxY, 'tb-lectern');

  // 7 rows × 4 desk-chair pairs (aisles completely walkable!)
  const { rowCentersZ, pairCentersX, deskW, pairGap } = DESK_LAYOUT;
  const pairW = deskW * 2 + pairGap;
  for (const rz of rowCentersZ) {
    for (const px of pairCentersX) {
      pushLayered(list, bx + px, roomZ + rz + 0.185, pairW, 0.79, minY, maxY, 'tb-desk-pair');
    }
  }
}

function addStairwellObstacles(list: LayeredObstacle[], bx: number, sc: number, isEast: boolean): void {
  const fullMinY = -1.2;
  const fullMaxY = BUILDING_HEIGHT + 1.5;

  // Outer stairwell flank walls
  if (isEast) {
    pushLayered(list, bx + (stairFront + wall) * 0.5, sc - STAIR_HALF + 0.094, wall - stairFront, 0.19, fullMinY, fullMaxY, 'tb-stair-flank');
  } else {
    pushLayered(list, bx + (stairFront + wall) * 0.5, sc - STAIR_HALF - 0.06, wall - stairFront, 0.18, fullMinY, fullMaxY, 'tb-stair-flank');
  }
  // West flank of stairwell (shared with adjacent room's front wall, extend through full height so stairways are always enclosed)
  pushLayered(list, bx + (stairFront + wall) * 0.5, sc + STAIR_HALF + 0.08, wall - stairFront, 0.18, fullMinY, fullMaxY, 'tb-stair-flank');

  // Center steel handrail / balustrade dividing climb flight (+Z half) and return/entrance flight (-Z half)
  pushLayered(list, bx + (STAIR_BEND + landingX) * 0.5, sc, flightRun, 0.14, fullMinY, fullMaxY, 'tb-stair-divider');

  // Upper north exterior stairwell wall (2F–5F mid-landings, keeping 1F north entrance completely open!)
  pushLayered(list, bx + stairFront + 0.096, sc, 0.2, stairWidth, 1.15, fullMaxY, 'tb-stair-north-upper');

  // 1F ground-level low-headroom under-stair screen on the climb (+Z) half only
  // (Prevents walking from north courtyard into the low triangle under flight 1, while climbing from 1F corridor arrives at y=2.06m > 1.15m!)
  pushLayered(list, bx + stairFront + 0.096, sc + STAIR_HALF * 0.5, 0.2, STAIR_HALF, -1.2, 1.15, 'tb-stair-under-screen');

  // 5F top safety balustrade across the unused climb (+Z) half so players cannot step off 5F landing into the 4F shaft
  const topY = (BUILDING_FLOORS - 1) * STOREY;
  pushLayered(list, bx + landingX, sc + STAIR_HALF * 0.5, 0.16, STAIR_HALF, topY - 0.7, topY + 2.4, 'tb-stair-top-rail');
}

function populateObstacles(): void {
  buildingBuckets.length = 0;
  skywalkObstacles.length = 0;

  for (const b of BUILDING_SPECS) {
    const list: LayeredObstacle[] = [];
    const bx = b.x;
    const galleryX = bx + (wall + parapet) * 0.5;
    const southLink = b.southLinkIdx !== null ? SKYWALK_SPECS[b.southLinkIdx] : null;

    // Stairwells (both East & West, full 1F–5F)
    addStairwellObstacles(list, bx, b.eastStairZ, true);
    addStairwellObstacles(list, bx, b.westStairZ, false);

    // Per-floor spaces
    for (let f = 0; f < BUILDING_FLOORS; f++) {
      const floorY = f * STOREY;
      const minY = floorY - 0.55;
      const maxY = floorY + 3.15;

      // 5 real classrooms per floor (skip T1 1F Room 0 = 602 because architecture.ts + furniture.ts own 602's obstacles!)
      for (const room of b.rooms) {
        if (b.index === 0 && f === 0 && room.roomIdx === 0) continue;
        addClassroomObstacles(list, bx, room.z, floorY);
      }

      // East & West teacher offices
      const eoW = b.eastOffice[1] - b.eastOffice[0];
      if (eoW > 0.2) {
        pushLayered(list, bx, (b.eastOffice[0] + b.eastOffice[1]) * 0.5, wall * 2, eoW, minY, maxY, 'tb-office');
      }
      const woW = b.westOffice[1] - b.westOffice[0];
      if (woW > 0.2) {
        pushLayered(list, bx, (b.westOffice[0] + b.westOffice[1]) * 0.5, wall * 2, woW, minY, maxY, 'tb-office');
      }

      // WC bay
      const wcW = b.wc[1] - b.wc[0];
      if (wcW > 0.2) {
        pushLayered(list, bx, (b.wc[0] + b.wc[1]) * 0.5, wall * 2, wcW, minY, maxY, 'tb-wc');
      }

      // South corridor chest-high parapet wall (split open at incoming south skywalk on T2–T5!)
      const railX = bx + parapet - 0.12;
      if (southLink) {
        const eastSegLen = southLink.z0 - b.zEast;
        if (eastSegLen > 0.1) {
          pushLayered(list, railX, (b.zEast + southLink.z0) * 0.5, 0.24, eastSegLen, minY, maxY, 'tb-parapet');
        }
        const westSegLen = b.zWest - southLink.z1;
        if (westSegLen > 0.1) {
          pushLayered(list, railX, (southLink.z1 + b.zWest) * 0.5, 0.24, westSegLen, minY, maxY, 'tb-parapet');
        }
      } else {
        pushLayered(list, railX, b.zCenter, 0.24, BUILDING_LENGTH, minY, maxY, 'tb-parapet');
      }

      // East corridor end parapet on all floors
      pushLayered(list, galleryX, b.zEast + 0.11, parapet - wall, 0.24, minY, maxY, 'tb-end-rail');
      // West corridor end parapet on 2F–5F only (1F has exterior campus steps!)
      if (f > 0) {
        pushLayered(list, galleryX, b.zWest - 0.11, parapet - wall, 0.24, minY, maxY, 'tb-end-rail');
      }

      // T5 north breezeway edge railing on all floors (no north skywalk beyond T5)
      if (b.northLinkIdx === null) {
        pushLayered(
          list,
          bx - wall,
          (b.breezeway[0] + b.breezeway[1]) * 0.5,
          0.24,
          b.breezeway[1] - b.breezeway[0],
          minY,
          maxY,
          'tb-north-rail',
        );
      }
    }

    // Structural arcade columns along south parapet (all 5 floors)
    const postX = bx + parapet - 0.235;
    for (const pz of getArcadePostZs(b)) {
      if (southLink && pz > southLink.z0 + 0.2 && pz < southLink.z1 - 0.2) continue;
      pushLayered(list, postX, pz, 0.46, 0.45, -1.0, BUILDING_HEIGHT + 0.5, 'tb-arcade-post');
    }

    buildingBuckets.push({
      minX: bx - wall - 3.5,
      maxX: bx + parapet + 3.5,
      minZ: b.zEast - 3.5,
      maxZ: b.zWest + 3.5,
      obstacles: list,
    });
  }

  // 4 Five-Story Skywalks (side railings & posts on all 5 floors)
  for (const sw of SKYWALK_SPECS) {
    const spanX = sw.xb - sw.xa;
    const midX = (sw.xa + sw.xb) * 0.5;
    const wZ = sw.z1 - sw.z0;
    for (const side of [-1, 1]) {
      const edgeZ = sw.zMid + side * (wZ * 0.5 - 0.18);
      pushLayered(skywalkObstacles, midX, edgeZ, spanX, 0.28, -1.0, BUILDING_HEIGHT + 0.5, 'tb-skywalk-rail');
    }
  }
}

function getArcadePostZs(b: TeachingBuildingSpec): number[] {
  const endOfEastStair = b.zEast + stairWidth;
  const posts: number[] = [
    b.zEast + 0.22,
    endOfEastStair,
    endOfEastStair + bay * 0.5,
    endOfEastStair + bay,
    endOfEastStair + bay * 1.5,
    endOfEastStair + bay * 2,
    (b.eastOffice[0] + b.eastOffice[1]) * 0.5,
    b.breezeway[0],
    b.breezeway[1],
    (b.westOffice[0] + b.westOffice[1]) * 0.5,
    b.westOffice[1],
  ];
  for (let j = 1; j <= 4; j++) posts.push(b.westOffice[1] + bay * 0.5 * j);
  posts.push((b.wc[0] + b.wc[1]) * 0.5, b.westStairZ - STAIR_HALF, b.westStairZ + STAIR_HALF, b.zWest - bay * 0.5, b.zWest - 0.22);
  return posts;
}

populateObstacles();

function sampleStairwellY(lx: number, lz: number, currentFootY: number): number {
  const candidates: number[] = [];

  if (lx >= landingX) {
    // Corridor-side floor landings (1F..5F)
    candidates.push(galleryY);
    for (let f = 1; f < BUILDING_FLOORS; f++) candidates.push(f * STOREY);
  } else if (lx <= STAIR_BEND) {
    // North mid-floor turn landings (1.5F..4.5F) + ground exit on the entrance (-Z) half
    if (lz < 0) candidates.push(grade);
    for (let f = 0; f < BUILDING_FLOORS - 1; f++) candidates.push(f * STOREY + STAIR_MID_H);
  } else if (lz >= 0) {
    // Climb half (+Z): going UP as lx decreases from landingX to STAIR_BEND
    const t = T.MathUtils.clamp((landingX - lx) / flightRun, 0, 1);
    for (let f = 0; f < BUILDING_FLOORS - 1; f++) {
      const y0 = f === 0 ? galleryY : f * STOREY;
      const y1 = f * STOREY + STAIR_MID_H;
      candidates.push(y0 + t * (y1 - y0));
    }
  } else {
    // Return / entrance half (-Z): 1F ground exit steps + returning flights (1.5F->2F .. 4.5F->5F)
    candidates.push(entranceLevel(lx));
    const u = T.MathUtils.clamp((lx - STAIR_BEND) / flightRun, 0, 1);
    for (let f = 0; f < BUILDING_FLOORS - 1; f++) {
      const y0 = f * STOREY + STAIR_MID_H;
      const y1 = (f + 1) * STOREY;
      candidates.push(y0 + u * (y1 - y0));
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
  return best;
}

/**
 * Samples walkable floor elevation y inside any of T1–T5 teaching buildings,
 * their east/west 1F–5F dogleg staircases, west end steps, or the 4 five-story skywalks.
 * Returns null outside teaching buildings & skywalks so callers fall back to siteLevel(x, z).
 */
export function sampleBuildingFloorY(x: number, z: number, currentFootY: number): number | null {
  // 1. Check Teaching Buildings T1–T5
  for (const b of BUILDING_SPECS) {
    const lx = x - b.x;
    if (lx < -wall - 0.05 || lx > parapet + 0.05) continue;

    // West-end 3-step exterior stair (1F corridor down to grade)
    if (z > b.zWest && z <= b.zWest + tread * 3 + 0.15 && lx >= wall - 0.05 && currentFootY < 1.2) {
      return stepLevel(z - b.zWest);
    }

    if (z < b.zEast - 0.05 || z > b.zWest + 0.05) continue;

    // Inside East or West Stairwell
    if (lx <= wall + 0.04 && lx >= stairFront - 0.18) {
      for (const sc of [b.eastStairZ, b.westStairZ]) {
        if (Math.abs(z - sc) <= STAIR_HALF + 0.02) {
          return sampleStairwellY(lx, z - sc, currentFootY);
        }
      }
    }

    // Outside stairwell north recess on 1F (x < stairFront in stairwell z-span is outdoor courtyard)
    if (lx < stairFront - 0.18) {
      if (Math.abs(z - b.eastStairZ) <= STAIR_HALF || Math.abs(z - b.westStairZ) <= STAIR_HALF) {
        return null;
      }
    }

    // Standard teaching floor (1F–5F)
    const floorIdx = T.MathUtils.clamp(Math.round(currentFootY / STOREY), 0, BUILDING_FLOORS - 1);
    if (floorIdx === 0) {
      const inBreezeway = z >= b.breezeway[0] && z <= b.breezeway[1];
      return lx >= wall || inBreezeway ? galleryY : 0;
    }
    return floorIdx * STOREY;
  }

  // 2. Check 4 Five-Story Skywalks (T1↔T2↔T3↔T4↔T5)
  for (const sw of SKYWALK_SPECS) {
    if (x >= sw.xa - 0.15 && x <= sw.xb + 0.15 && z >= sw.z0 - 0.05 && z <= sw.z1 + 0.05) {
      const floorIdx = T.MathUtils.clamp(Math.round(currentFootY / STOREY), 0, BUILDING_FLOORS - 1);
      return floorIdx === 0 ? galleryY : floorIdx * STOREY;
    }
  }

  return null;
}

const queryResultBuf: BuildingObstacle[] = [];

/**
 * Returns floor-filtered teaching building / staircase / skywalk AABB obstacles near (x, z, currentFootY).
 */
export function getBuildingObstacles(x: number, z: number, currentFootY: number): readonly BuildingObstacle[] {
  queryResultBuf.length = 0;
  const reach = 4.2;

  for (const bucket of buildingBuckets) {
    if (x < bucket.minX || x > bucket.maxX || z < bucket.minZ || z > bucket.maxZ) continue;
    for (const obs of bucket.obstacles) {
      if (currentFootY < obs.minY || currentFootY > obs.maxY) continue;
      if (Math.abs(x - obs.x) > obs.hw + reach || Math.abs(z - obs.z) > obs.hd + reach) continue;
      queryResultBuf.push(obs);
    }
  }

  for (const obs of skywalkObstacles) {
    if (currentFootY < obs.minY || currentFootY > obs.maxY) continue;
    if (Math.abs(x - obs.x) > obs.hw + reach || Math.abs(z - obs.z) > obs.hd + reach) continue;
    queryResultBuf.push(obs);
  }

  return queryResultBuf;
}

// ============================================================================
// Geometry Merging Helpers (Instanced Classroom Modules & Room Plaque Atlas)
// ============================================================================

interface BoxSpec {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  ry?: number;
  color?: number;
  roughness?: number;
  metalness?: number;
}

const unitBoxGeo = new T.BoxGeometry(1, 1, 1);

function mergeBoxes(specs: readonly BoxSpec[], isPaint = false): T.BufferGeometry {
  const srcPos = unitBoxGeo.attributes.position;
  const srcNorm = unitBoxGeo.attributes.normal;
  const srcUv = unitBoxGeo.attributes.uv;
  const srcIdx = unitBoxGeo.index!;
  const vPerBox = srcPos.count;
  const iPerBox = srcIdx.count;

  const totalVerts = specs.length * vPerBox;
  const totalIdx = specs.length * iPerBox;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const colors = isPaint ? new Float32Array(totalVerts * 3) : null;
  const indices = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx);

  const tmpColor = new T.Color();
  let vBase = 0;
  let iOff = 0;

  for (const b of specs) {
    const ry = b.ry ?? 0;
    const cy = Math.cos(ry);
    const sy = Math.sin(ry);
    if (isPaint) tmpColor.setHex(b.color ?? 0xffffff);
    const rgh = b.roughness ?? 0.65;
    const met = b.metalness ?? 0.08;

    for (let i = 0; i < vPerBox; i++) {
      const px = srcPos.getX(i) * b.w;
      const py = srcPos.getY(i) * b.h;
      const pz = srcPos.getZ(i) * b.d;
      const o3 = (vBase + i) * 3;
      const o2 = (vBase + i) * 2;

      positions[o3] = b.x + px * cy + pz * sy;
      positions[o3 + 1] = b.y + py;
      positions[o3 + 2] = b.z - px * sy + pz * cy;

      const nx = srcNorm.getX(i);
      const ny = srcNorm.getY(i);
      const nz = srcNorm.getZ(i);
      normals[o3] = nx * cy + nz * sy;
      normals[o3 + 1] = ny;
      normals[o3 + 2] = -nx * sy + nz * cy;

      if (isPaint) {
        uvs[o2] = rgh;
        uvs[o2 + 1] = met;
        colors![o3] = tmpColor.r;
        colors![o3 + 1] = tmpColor.g;
        colors![o3 + 2] = tmpColor.b;
      } else {
        uvs[o2] = srcUv.getX(i);
        uvs[o2 + 1] = srcUv.getY(i);
      }
    }

    for (let i = 0; i < iPerBox; i++) {
      indices[iOff++] = vBase + srcIdx.getX(i);
    }
    vBase += vPerBox;
  }

  const geo = new T.BufferGeometry();
  geo.setIndex(new T.BufferAttribute(indices, 1));
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));
  if (colors) geo.setAttribute('color', new T.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Canonical Standard Classroom Geometry (shared across 124 real classrooms via GPU InstancedMesh).
 * Dimensions match 602 classroom (ROOM.width=7.2, ROOM.length=9.2, ROOM.height=3.6) to the millimeter.
 */
interface CanonicalClassroomGeos {
  floor: T.BufferGeometry;
  plaster: T.BufferGeometry;
  tile: T.BufferGeometry;
  trim: T.BufferGeometry;
  glass: T.BufferGeometry;
  tubes: T.BufferGeometry;
  lectern: T.BufferGeometry;
  desksBlue: T.BufferGeometry;
  desksFrame: T.BufferGeometry;
  openDoorLeaves: T.BufferGeometry;
  openDoorCasings: T.BufferGeometry;
}

function createCanonicalClassroomGeos(): CanonicalClassroomGeos {
  const { halfW, halfL, height, wallThick, wainscotH, beamBottom } = ROOM;

  // 1. Floor slab (top cleanly at y=0, bottom at -0.06, flush above lower floor's ceiling slab [-0.18..-0.06])
  const floor = mergeBoxes([{ x: 0, y: -0.03, z: 0, w: ROOM.width + wallThick * 2, h: 0.06, d: ROOM.length + wallThick * 2 }]);

  // 2. Interior Plaster Walls + Ceiling + Structural Beams
  const plasterBoxes: BoxSpec[] = [];
  // Ceiling slab sits at y = 3.60..3.72 (flush beneath upper floor's terrazzo slab at 3.72..3.78!)
  plasterBoxes.push({ x: 0, y: height + 0.06, z: 0, w: ROOM.width + wallThick * 2, h: 0.12, d: ROOM.length + wallThick * 2 });
  const beamH = height - beamBottom;
  const beamYs = height - beamH * 0.5;
  for (const bz of [-4.45, -1.5, 1.5, 4.45]) {
    plasterBoxes.push({ x: 0, y: beamYs, z: bz, w: ROOM.width, h: beamH, d: 0.28 });
  }
  plasterBoxes.push({ x: -0.38, y: beamYs, z: 0, w: 0.255, h: beamH, d: ROOM.length });
  plasterBoxes.push({ x: -halfW + 0.14, y: beamYs, z: 0, w: 0.28, h: beamH, d: ROOM.length });
  plasterBoxes.push({ x: halfW - 0.14, y: beamYs, z: 0, w: 0.28, h: beamH, d: ROOM.length });

  // Front & back solid walls
  const tileBoxes: BoxSpec[] = [];
  const trimBoxes: BoxSpec[] = [];
  const glassBoxes: BoxSpec[] = [];

  for (const [zFace, inward] of [
    [-halfL, 1],
    [halfL, -1],
  ] as const) {
    const zCenter = zFace - inward * (wallThick * 0.5);
    plasterBoxes.push({ x: 0, y: height * 0.5, z: zCenter, w: ROOM.width + wallThick * 2, h: height, d: wallThick });
    const tileZ = zFace + inward * 0.008;
    tileBoxes.push({ x: 0, y: wainscotH * 0.5, z: tileZ, w: ROOM.width, h: wainscotH, d: 0.014 });
    trimBoxes.push({ x: 0, y: wainscotH + 0.016, z: tileZ + inward * 0.004, w: ROOM.width, h: 0.032, d: 0.022, color: 0xe8e4da, roughness: 0.25, metalness: 0.06 });
    trimBoxes.push({ x: 0, y: 0.055, z: tileZ + inward * 0.005, w: ROOM.width, h: 0.11, d: 0.018, color: 0x6d6961, roughness: 0.52, metalness: 0.06 });
  }

  // North window wall (x = -halfW)
  const xWin = -halfW - wallThick * 0.5;
  plasterBoxes.push({ x: xWin, y: ROOM.windowSill * 0.5, z: 0, w: wallThick, h: ROOM.windowSill, d: bay });
  tileBoxes.push({ x: -halfW + 0.008, y: ROOM.windowSill * 0.5, z: 0, w: 0.014, h: ROOM.windowSill, d: ROOM.length });
  trimBoxes.push({ x: -halfW + 0.013, y: 0.055, z: 0, w: 0.018, h: 0.11, d: ROOM.length, color: 0x6d6961, roughness: 0.52, metalness: 0.06 });
  const lintelH = height - ROOM.windowTop;
  plasterBoxes.push({ x: xWin, y: ROOM.windowTop + lintelH * 0.5, z: 0, w: wallThick, h: lintelH, d: bay });

  const winSpanH = ROOM.windowTop - ROOM.windowSill;
  const winSpanMidY = (ROOM.windowSill + ROOM.windowTop) * 0.5;
  const northPiers: readonly [number, number][] = [
    [-halfL - wallThick, NORTH_WINDOWS[0].z0],
    [NORTH_WINDOWS[0].z1, NORTH_WINDOWS[1].z0],
    [NORTH_WINDOWS[1].z1, NORTH_WINDOWS[2].z0],
    [NORTH_WINDOWS[2].z1, halfL + wallThick],
  ];
  for (const [z0, z1] of northPiers) {
    plasterBoxes.push({ x: xWin, y: winSpanMidY, z: (z0 + z1) * 0.5, w: wallThick, h: winSpanH, d: z1 - z0 });
    const cz0 = Math.max(-halfL, z0);
    const cz1 = Math.min(halfL, z1);
    if (cz1 > cz0 && wainscotH > ROOM.windowSill) {
      const eh = wainscotH - ROOM.windowSill;
      tileBoxes.push({ x: -halfW + 0.008, y: ROOM.windowSill + eh * 0.5, z: (cz0 + cz1) * 0.5, w: 0.014, h: eh, d: cz1 - cz0 });
      trimBoxes.push({ x: -halfW + 0.012, y: wainscotH + 0.016, z: (cz0 + cz1) * 0.5, w: 0.022, h: 0.032, d: cz1 - cz0, color: 0xe8e4da, roughness: 0.25, metalness: 0.06 });
    }
  }

  for (const win of NORTH_WINDOWS) {
    const bw = win.z1 - win.z0;
    const zMid = (win.z0 + win.z1) * 0.5;
    const fx = -halfW - wallThick * 0.52;
    const ft = 0.048;
    const fd = 0.07;
    // Stone sill + exterior drip hood
    trimBoxes.push({ x: -halfW - 0.05, y: ROOM.windowSill - 0.018, z: zMid, w: wallThick + 0.14, h: 0.038, d: bw + 0.08, color: 0xd8d3c8, roughness: 0.36, metalness: 0.05 });
    trimBoxes.push({ x: -halfW - wallThick - 0.13, y: ROOM.windowTop + 0.06, z: zMid, w: 0.28, h: 0.08, d: bw + 0.12, color: 0xe5dfd3, roughness: 0.88, metalness: 0.0 });
    // Outer aluminum frame + transom + mullions
    trimBoxes.push({ x: fx, y: ROOM.windowSill + ft * 0.5, z: zMid, w: fd, h: ft, d: bw, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
    trimBoxes.push({ x: fx, y: ROOM.windowTop - ft * 0.5, z: zMid, w: fd, h: ft, d: bw, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
    trimBoxes.push({ x: fx, y: winSpanMidY, z: win.z0 + ft * 0.5, w: fd, h: winSpanH, d: ft, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
    trimBoxes.push({ x: fx, y: winSpanMidY, z: win.z1 - ft * 0.5, w: fd, h: winSpanH, d: ft, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
    const transomY = 2.42;
    trimBoxes.push({ x: fx, y: transomY, z: zMid, w: fd, h: 0.044, d: bw - ft * 2, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
    for (let i = 1; i <= 2; i++) {
      trimBoxes.push({ x: fx, y: (transomY + ROOM.windowTop) * 0.5, z: win.z0 + (bw * i) / 3, w: 0.042, h: ROOM.windowTop - transomY - ft, d: 0.034, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
    }
    const lowerH = transomY - ROOM.windowSill - ft;
    const lowerMidY = (ROOM.windowSill + transomY) * 0.5;
    for (const frac of [0.25, 0.5, 0.75]) {
      trimBoxes.push({ x: fx, y: lowerMidY, z: win.z0 + bw * frac, w: 0.032, h: lowerH, d: 0.03, color: 0xdadede, roughness: 0.32, metalness: 0.37 });
    }
    glassBoxes.push({ x: fx, y: winSpanMidY, z: zMid, w: 0.008, h: winSpanH - ft * 2, d: bw - ft * 2 });
  }

  // Corridor wall (x = +halfW)
  const xCorr = halfW + wallThick * 0.5;
  const frontDoor = DOOR_SPECS[0];
  const backDoor = DOOR_SPECS[1];
  const corrPiers: readonly [number, number][] = [
    [-halfL - wallThick, frontDoor.z0],
    [frontDoor.z1, CORRIDOR_WINDOW.z0],
    [CORRIDOR_WINDOW.z1, backDoor.z0],
    [backDoor.z1, halfL + wallThick],
  ];
  for (const [z0, z1] of corrPiers) {
    plasterBoxes.push({ x: xCorr, y: height * 0.5, z: (z0 + z1) * 0.5, w: wallThick, h: height, d: z1 - z0 });
    const cz0 = Math.max(-halfL, z0);
    const cz1 = Math.min(halfL, z1);
    if (cz1 > cz0) {
      const clen = cz1 - cz0;
      const cmid = (cz0 + cz1) * 0.5;
      // Interior & exterior corridor ceramic wainscot
      for (const tx of [halfW - 0.008, halfW + wallThick + 0.008]) {
        const sgn = tx < halfW ? -1 : 1;
        tileBoxes.push({ x: tx, y: wainscotH * 0.5, z: cmid, w: 0.014, h: wainscotH, d: clen });
        trimBoxes.push({ x: tx + sgn * 0.004, y: wainscotH + 0.016, z: cmid, w: 0.022, h: 0.032, d: clen, color: 0xe8e4da, roughness: 0.25, metalness: 0.06 });
        trimBoxes.push({ x: tx + sgn * 0.005, y: 0.055, z: cmid, w: 0.018, h: 0.11, d: clen, color: 0x6d6961, roughness: 0.52, metalness: 0.06 });
      }
    }
  }

  // Door transoms & upper lintels
  for (const door of DOOR_SPECS) {
    const dw = door.z1 - door.z0;
    const dz = (door.z0 + door.z1) * 0.5;
    const transomBot = ROOM.doorHeight + 0.06;
    const transomTop = CORRIDOR_WINDOW.y1;
    plasterBoxes.push({ x: xCorr, y: ROOM.doorHeight + 0.03, z: dz, w: wallThick, h: 0.06, d: dw });
    const topH = height - transomTop;
    plasterBoxes.push({ x: xCorr, y: transomTop + topH * 0.5, z: dz, w: wallThick, h: topH, d: dw });
    const th = transomTop - transomBot;
    const ty = (transomBot + transomTop) * 0.5;
    trimBoxes.push({ x: xCorr, y: transomBot + 0.018, z: dz, w: 0.055, h: 0.036, d: dw, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
    trimBoxes.push({ x: xCorr, y: transomTop - 0.018, z: dz, w: 0.055, h: 0.036, d: dw, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
    trimBoxes.push({ x: xCorr, y: ty, z: dz, w: 0.04, h: th, d: 0.03, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
    glassBoxes.push({ x: xCorr, y: ty, z: dz, w: 0.008, h: th - 0.04, d: dw - 0.04 });
  }

  // Corridor high window section
  const cwLen = CORRIDOR_WINDOW.z1 - CORRIDOR_WINDOW.z0;
  const cwMid = (CORRIDOR_WINDOW.z0 + CORRIDOR_WINDOW.z1) * 0.5;
  plasterBoxes.push({ x: xCorr, y: CORRIDOR_WINDOW.y0 * 0.5, z: cwMid, w: wallThick, h: CORRIDOR_WINDOW.y0, d: cwLen });
  for (const tx of [halfW - 0.008, halfW + wallThick + 0.008]) {
    const sgn = tx < halfW ? -1 : 1;
    tileBoxes.push({ x: tx, y: wainscotH * 0.5, z: cwMid, w: 0.014, h: wainscotH, d: cwLen });
    trimBoxes.push({ x: tx + sgn * 0.004, y: wainscotH + 0.016, z: cwMid, w: 0.022, h: 0.032, d: cwLen, color: 0xe8e4da, roughness: 0.25, metalness: 0.06 });
    trimBoxes.push({ x: tx + sgn * 0.005, y: 0.055, z: cwMid, w: 0.018, h: 0.11, d: cwLen, color: 0x6d6961, roughness: 0.52, metalness: 0.06 });
  }
  trimBoxes.push({ x: xCorr, y: CORRIDOR_WINDOW.y0 - 0.016, z: cwMid, w: wallThick + 0.06, h: 0.034, d: cwLen + 0.04, color: 0xd8d3c8, roughness: 0.36, metalness: 0.05 });
  const cwTopH = height - CORRIDOR_WINDOW.y1;
  plasterBoxes.push({ x: xCorr, y: CORRIDOR_WINDOW.y1 + cwTopH * 0.5, z: cwMid, w: wallThick, h: cwTopH, d: cwLen });
  const cwH = CORRIDOR_WINDOW.y1 - CORRIDOR_WINDOW.y0;
  const cwMidY = (CORRIDOR_WINDOW.y0 + CORRIDOR_WINDOW.y1) * 0.5;
  trimBoxes.push({ x: xCorr, y: CORRIDOR_WINDOW.y0 + 0.022, z: cwMid, w: 0.06, h: 0.044, d: cwLen, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
  trimBoxes.push({ x: xCorr, y: CORRIDOR_WINDOW.y1 - 0.022, z: cwMid, w: 0.06, h: 0.044, d: cwLen, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
  trimBoxes.push({ x: xCorr, y: cwMidY + 0.25, z: cwMid, w: 0.045, h: 0.034, d: cwLen, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
  for (let i = 0; i <= 4; i++) {
    trimBoxes.push({ x: xCorr, y: cwMidY, z: CORRIDOR_WINDOW.z0 + (cwLen * i) / 4, w: 0.052, h: cwH, d: 0.036, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
  }
  glassBoxes.push({ x: xCorr, y: cwMidY, z: cwMid, w: 0.008, h: cwH - 0.05, d: cwLen - 0.05 });

  // Front & rear green slate blackboards + aluminum frames
  for (const k of [-1, 1]) {
    trimBoxes.push({ x: 0, y: 1.58, z: k * 4.53, w: 4.67, h: 1.44, d: 0.097, color: 0xdadbd6, roughness: 0.37, metalness: 0.38 });
    trimBoxes.push({ x: 0, y: 1.58, z: k * 4.47, w: 4.57, h: 1.34, d: 0.044, color: 0x163934, roughness: 0.72, metalness: 0.04 });
    // Chalk tray
    trimBoxes.push({ x: 0, y: 0.85, z: k * 4.44, w: 4.62, h: 0.045, d: 0.09, color: 0xdadbd6, roughness: 0.37, metalness: 0.38 });
  }

  // Hanging ceiling fluorescent fixtures (3 × 3 grid matching 602)
  const tubeBoxes: BoxSpec[] = [];
  for (const fx of [-2.46, 0, 2.46]) {
    for (const fz of [-2.85, 0.1, 3.05]) {
      const fy = 3.41;
      trimBoxes.push({ x: fx, y: (fy + height) * 0.5, z: fz - 0.42, w: 0.012, h: height - fy, d: 0.012, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
      trimBoxes.push({ x: fx, y: (fy + height) * 0.5, z: fz + 0.42, w: 0.012, h: height - fy, d: 0.012, color: 0xdadbd7, roughness: 0.35, metalness: 0.47 });
      trimBoxes.push({ x: fx, y: fy + 0.025, z: fz, w: 0.16, h: 0.045, d: 1.24, color: 0xe8e7e2, roughness: 0.42, metalness: 0.18 });
      tubeBoxes.push({ x: fx - 0.04, y: fy - 0.01, z: fz, w: 0.045, h: 0.037, d: 1.18 });
      tubeBoxes.push({ x: fx + 0.04, y: fy - 0.01, z: fz, w: 0.045, h: 0.037, d: 1.18 });
    }
  }

  // 3. Old silver-white metal lectern (3–4 desks wide, matching 602!)
  const lectern = mergeBoxes([
    { x: -0.22, y: 0.47, z: -3.77, w: 2.16, h: 0.94, d: 0.64 },
    { x: -0.22, y: 0.96, z: -3.77, w: 2.22, h: 0.045, d: 0.68 },
    { x: -0.22, y: 1.03, z: -4.08, w: 2.22, h: 0.11, d: 0.035 },
  ]);

  // 4. 56-seat Blue Desk & Chair Grid (matching DESK_LAYOUT)
  const blueDeskBoxes: BoxSpec[] = [];
  const frameDeskBoxes: BoxSpec[] = [];
  const { rowCentersZ, pairCentersX, deskW, deskH, deskD, pairGap } = DESK_LAYOUT;
  for (const rz of rowCentersZ) {
    for (const px of pairCentersX) {
      for (const side of [-1, 1]) {
        const x = px + side * (deskW + pairGap) * 0.5;
        // Blue polymer desktop, chair seat & backrest
        blueDeskBoxes.push({ x, y: deskH - 0.02, z: rz, w: deskW, h: 0.043, d: deskD });
        blueDeskBoxes.push({ x, y: 0.452, z: rz + 0.391, w: 0.371, h: 0.042, d: 0.341 });
        blueDeskBoxes.push({ x, y: 0.693, z: rz + 0.545, w: 0.367, h: 0.196, d: 0.033 });
        // Bookbox + steel legs & feet
        frameDeskBoxes.push({ x, y: deskH - 0.108, z: rz - 0.028, w: deskW - 0.043, h: 0.146, d: deskD - 0.053, color: 0xd6d6cf, roughness: 0.66, metalness: 0.08 });
        for (const k of [-1, 1]) {
          frameDeskBoxes.push({ x: x + 0.223 * k, y: 0.301, z: rz, w: 0.033, h: 0.603, d: 0.142, color: 0x737879, roughness: 0.32, metalness: 0.46 });
          frameDeskBoxes.push({ x: x + 0.223 * k, y: 0.027, z: rz, w: 0.044, h: 0.05, d: 0.41, color: 0x615e59, roughness: 0.73, metalness: 0.1 });
          frameDeskBoxes.push({ x: x + 0.153 * k, y: 0.37, z: rz + 0.51, w: 0.026, h: 0.74, d: 0.028, color: 0x737879, roughness: 0.32, metalness: 0.46 });
          frameDeskBoxes.push({ x: x + 0.153 * k, y: 0.219, z: rz + 0.251, w: 0.026, h: 0.438, d: 0.028, color: 0x737879, roughness: 0.32, metalness: 0.46 });
        }
      }
    }
  }

  // 5. Swung-Open Blue Solid Enamel Doors + Blue Jamb Casings (for the 120 non-T1-1F classrooms so every room is freely walk-in!)
  const doorLeafBoxes: BoxSpec[] = [];
  const doorCasingBoxes: BoxSpec[] = [];
  const dh = ROOM.doorHeight;
  const jambW = 0.042;
  const jambDepth = wallThick + 0.035;
  const corrInnerX = halfW + wallThick;

  for (const spec of DOOR_SPECS) {
    const dw = spec.z1 - spec.z0;
    const dzMid = (spec.z0 + spec.z1) * 0.5;
    // Blue steel door jambs + threshold
    doorCasingBoxes.push({ x: xCorr, y: dh * 0.5, z: spec.z0 + jambW * 0.5, w: jambDepth, h: dh, d: jambW, color: jambBlue, roughness: 0.52, metalness: 0.04 });
    doorCasingBoxes.push({ x: xCorr, y: dh * 0.5, z: spec.z1 - jambW * 0.5, w: jambDepth, h: dh, d: jambW, color: jambBlue, roughness: 0.52, metalness: 0.04 });
    doorCasingBoxes.push({ x: xCorr, y: dh - jambW * 0.5, z: dzMid, w: jambDepth, h: jambW, d: dw, color: jambBlue, roughness: 0.52, metalness: 0.04 });
    doorCasingBoxes.push({ x: xCorr, y: 0.006, z: dzMid, w: wallThick, h: 0.012, d: dw - jambW * 2, color: 0x969ca2, roughness: 0.38, metalness: 0.72 });

    // Blue door leaf swung wide outward (~98° along corridor wall so doorway is wide open & inviting!)
    const leafW = dw - jambW * 2 - 0.008;
    const leafH = dh - jambW - 0.012;
    const leafThick = 0.046;
    const hingeX = corrInnerX - 0.018;
    const leafDirZ = spec.hingeZ === spec.z0 ? 1 : -1;
    const hingeZ = spec.hingeZ === spec.z0 ? spec.z0 + jambW + 0.004 : spec.z1 - jambW - 0.004;
    const openAngle = spec.id === 'front-door' ? spec.maxAngle : 1.74;
    const rotY = openAngle * leafDirZ;
    // Local center of leaf in hinge space is (0, leafH/2 + 0.012, leafDirZ * leafW/2)
    const cz = leafDirZ * (leafW * 0.5);
    const leafCX = hingeX + cz * Math.sin(rotY);
    const leafCZ = hingeZ + cz * Math.cos(rotY);
    doorLeafBoxes.push({ x: leafCX, y: leafH * 0.5 + 0.012, z: leafCZ, w: leafThick, h: leafH, d: leafW, ry: rotY });
    // Brushed stainless kickplate + lever handle on the open leaf
    doorCasingBoxes.push({ x: leafCX, y: 0.12, z: leafCZ, w: leafThick + 0.012, h: 0.2, d: leafW - 0.06, ry: rotY, color: 0xa9b0b6, roughness: 0.3, metalness: 0.85 });
    const handleOffset = leafDirZ * (leafW - 0.1);
    const hx = hingeX + handleOffset * Math.sin(rotY);
    const hz = hingeZ + handleOffset * Math.cos(rotY);
    doorCasingBoxes.push({ x: hx, y: 1.0, z: hz, w: leafThick + 0.12, h: 0.025, d: 0.13, ry: rotY, color: 0xd0d6dc, roughness: 0.2, metalness: 0.9 });
  }

  return {
    floor,
    plaster: mergeBoxes(plasterBoxes),
    tile: mergeBoxes(tileBoxes),
    trim: mergeBoxes(trimBoxes, true),
    glass: mergeBoxes(glassBoxes),
    tubes: mergeBoxes(tubeBoxes),
    lectern,
    desksBlue: mergeBoxes(blueDeskBoxes),
    desksFrame: mergeBoxes(frameDeskBoxes, true),
    openDoorLeaves: mergeBoxes(doorLeafBoxes),
    openDoorCasings: mergeBoxes(doorCasingBoxes, true),
  };
}

/**
 * Single CanvasTexture atlas + single merged quad mesh for ALL 120 non-T1-1F classroom pure-number plaques!
 * Matches the exact royal-blue white-framed pure-digit look of 602/601.
 */
function buildRoomPlaqueAtlasMesh(
  placements: readonly { x: number; y: number; z: number; label: string }[],
): T.Mesh {
  const cols = 16;
  const rows = 8;
  const cellW = 128;
  const cellH = 64;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cellW;
  canvas.height = rows * cellH;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#104699';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const labelToCell = new Map<string, number>();
  for (const p of placements) {
    if (labelToCell.has(p.label)) continue;
    const idx = labelToCell.size;
    if (idx >= cols * rows) break;
    labelToCell.set(p.label, idx);
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const ox = col * cellW;
    const oy = row * cellH;

    ctx.fillStyle = '#104699';
    ctx.fillRect(ox + 1, oy + 1, cellW - 2, cellH - 2);
    ctx.strokeStyle = '#e6edf8';
    ctx.lineWidth = 2;
    ctx.strokeRect(ox + 4, oy + 4, cellW - 8, cellH - 8);
    ctx.fillStyle = '#fafbfa';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 40px Arial,sans-serif';
    ctx.fillText(p.label, ox + cellW * 0.5, oy + cellH * 0.53, cellW - 18);
    ctx.fillStyle = '#c9d0d9';
    for (const rx of [ox + 10, ox + cellW - 10]) {
      ctx.beginPath();
      ctx.arc(rx, oy + cellH * 0.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const atlasTex = new T.CanvasTexture(canvas);
  atlasTex.colorSpace = T.SRGBColorSpace;
  atlasTex.anisotropy = 4;
  atlasTex.needsUpdate = true;

  const n = placements.length;
  const positions = new Float32Array(n * 4 * 3);
  const normals = new Float32Array(n * 4 * 3);
  const uvs = new Float32Array(n * 4 * 2);
  const indices = new Uint16Array(n * 6);
  const halfH = 0.082;
  const halfW = 0.21;

  for (let i = 0; i < n; i++) {
    const p = placements[i];
    const cell = labelToCell.get(p.label) ?? 0;
    const col = cell % cols;
    const row = Math.floor(cell / cols);
    const u0 = (col + 0.02) / cols;
    const u1 = (col + 0.98) / cols;
    // Canvas Y=0 is top, WebGL flipY=true maps V=1 to top
    const vTop = 1 - (row + 0.04) / rows;
    const vBot = 1 - (row + 0.96) / rows;

    const vb = i * 4;
    // Quad facing +X (corridor side): left = +Z, right = -Z when viewed from +X looking -X
    const verts: readonly [number, number, number, number, number][] = [
      [p.x, p.y - halfH, p.z + halfW, u0, vBot],
      [p.x, p.y - halfH, p.z - halfW, u1, vBot],
      [p.x, p.y + halfH, p.z - halfW, u1, vTop],
      [p.x, p.y + halfH, p.z + halfW, u0, vTop],
    ];
    for (let k = 0; k < 4; k++) {
      const o3 = (vb + k) * 3;
      const o2 = (vb + k) * 2;
      positions[o3] = verts[k][0];
      positions[o3 + 1] = verts[k][1];
      positions[o3 + 2] = verts[k][2];
      normals[o3] = 1;
      normals[o3 + 1] = 0;
      normals[o3 + 2] = 0;
      uvs[o2] = verts[k][3];
      uvs[o2 + 1] = verts[k][4];
    }
    const ib = i * 6;
    indices[ib] = vb;
    indices[ib + 1] = vb + 1;
    indices[ib + 2] = vb + 2;
    indices[ib + 3] = vb;
    indices[ib + 4] = vb + 2;
    indices[ib + 5] = vb + 3;
  }

  const geo = new T.BufferGeometry();
  geo.setIndex(new T.BufferAttribute(indices, 1));
  geo.setAttribute('position', new T.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new T.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2));

  const mat = new T.MeshStandardMaterial({ map: atlasTex, roughness: 0.39, metalness: 0.08 });
  const mesh = new T.Mesh(geo, mat);
  mesh.userData.noBatch = true;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return mesh;
}

function makeBuildingSignTex(name: string): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 192;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#414953';
  ctx.fillRect(0, 0, 512, 192);
  ctx.strokeStyle = '#6c7682';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 176);
  ctx.font = '700 108px "Songti SC","STSong",serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 4;
  ctx.shadowColor = '#191c1f';
  ctx.fillStyle = '#eee7d5';
  ctx.fillText(name, 256, 100, 440);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

// ============================================================================
// Reusable Structural Builders (Stairwells, Corridor Envelope, Skywalks)
// ============================================================================

interface SharedMats {
  facade: T.MeshStandardMaterial;
  dampBase: T.MeshStandardMaterial;
  corridorFloor: T.MeshStandardMaterial;
  skywalkFloor: T.MeshStandardMaterial;
  cement: T.MeshStandardMaterial;
  cementEdge: T.MeshStandardMaterial;
  stone: T.MeshStandardMaterial;
  trim: T.MeshStandardMaterial;
  mullion: T.MeshStandardMaterial;
  roof: T.MeshStandardMaterial;
  darkGlass: T.MeshStandardMaterial;
  whiteTile: T.MeshStandardMaterial;
  officeFloor: T.MeshStandardMaterial;
  officeDeskWood: T.MeshStandardMaterial;
  frameBlue: T.MeshStandardMaterial;
  enamelBlue: T.MeshPhysicalMaterial;
  lampGlow: T.MeshStandardMaterial;
  officeSign: T.MeshStandardMaterial;
  wcSign: T.MeshStandardMaterial;
}

function addDeck(g: T.Group, mat: T.Material, x: number, z: number, w: number, d: number, y = galleryY): void {
  addBox(g, mat, x, (grade + y) * 0.5 - 0.05, z, w, y - grade + 0.1, d);
}

function addFacadePane(g: T.Group, mats: SharedMats, x: number, y: number, z: number, width: number, side: number, detail = true): void {
  addBox(g, mats.darkGlass, x + side * 0.03, y, z, 0.062, 1.77, width);
  addBox(g, mats.trim, x + side * 0.09, y - 0.921, z, 0.21, 0.09, width + 0.15);
  if (!detail) return;
  for (const k of [-2, -1, 0, 1, 2]) {
    addBox(g, mats.trim, x + side * 0.083, y, z + width * k * 0.25, 0.063, 1.78, 0.049);
  }
  for (const h of [0.37, 0.88]) {
    addBox(g, mats.mullion, x + side * 0.08, y + h, z, 0.066, 0.053, width);
  }
}

function addRail(
  g: T.Group,
  mats: SharedMats,
  wallMat: T.Material,
  x: number,
  y: number,
  z: number,
  len: number,
  axis: 'x' | 'z',
  detail = true,
): void {
  if (len <= 0.15) return;
  const alongX = axis === 'x';
  const span = (m: T.Material, h: number, w: number, t: number) =>
    addBox(g, m, x, y + h, z, alongX ? len : w, t, alongX ? w : len);
  span(wallMat, 0.43, 0.195, 0.86);
  span(mats.stone, 0.878, 0.235, 0.046);
  span(mats.mullion, ROOM.corridorRailingH - 0.02, 0.062, 0.046);
  if (detail) {
    const count = Math.max(1, Math.ceil(len / 1.43));
    for (let j = 0; j < count; j++) {
      const d = len * ((j + 0.5) / count - 0.5);
      addBox(g, mats.mullion, x + (alongX ? d : 0), y + 0.998, z + (alongX ? 0 : d), 0.037, 0.217, 0.037);
    }
  }
}

function buildStairwell(
  g: T.Group,
  bx: number,
  sc: number,
  mats: SharedMats,
  isEast: boolean,
  signTex: T.Texture | null,
): void {
  const half = STAIR_HALF;
  const front = bx + stairFront;
  const start = bx + landingX;
  const bend = bx + STAIR_BEND;
  const wallX = bx + wall;
  const landingCenterX = (wallX + start) * 0.5;
  const entranceZ = sc - half * 0.5;
  const climbZ = sc + half * 0.5;

  // 1F approach landing + 2-step north entrance (entranceZ half) + ground apron
  addDeck(g, mats.corridorFloor, landingCenterX, sc, approach, stairWidth);
  addDeck(g, mats.corridorFloor, start - tread * 0.5, entranceZ, tread, half, entranceLevel(landingX - tread * 0.5));
  addDeck(g, mats.corridorFloor, (front + start - tread) * 0.5, entranceZ, landingX - tread - stairFront, half, grade);
  for (const x of [start, start - tread]) {
    const lvl = entranceLevel(x - bx + 0.02);
    addBox(g, mats.stone, x + 0.029, lvl + 0.001, entranceZ, 0.058, 0.007, half - 0.08);
    addBox(g, mats.cementEdge, x - 0.006, lvl - 0.108, entranceZ, 0.013, 0.209, half - 0.02);
  }
  addDeck(g, mats.corridorFloor, (front + start) * 0.5, climbZ, start - front, half, grade);

  // Under-stair neat recessed screen wall on north face of climb half (1F ground level only)
  addBox(g, mats.facade, front + 0.096, (grade + STAIR_MID_H) * 0.5, climbZ, 0.19, STAIR_MID_H - grade, half);

  // Outer stairwell flank wall (East stairwell has exterior east flank wall with stairwell windows)
  if (isEast) {
    const flankZ = sc - half + 0.094;
    addBox(g, mats.facade, (front + wallX) * 0.5, (BUILDING_HEIGHT + grade) * 0.5, flankZ, wallX - front, BUILDING_HEIGHT - grade, 0.188);
    addBox(g, mats.dampBase, (front + wallX) * 0.5, grade + 0.52, flankZ, wallX - front + 0.02, 1.04, 0.22);
    // Continue adjacent classroom plinth down to grade
    addBox(g, mats.stone, bx, grade * 0.5, sc + half - 0.018, wall * 2, -grade, 0.036);
  }

  // All 5 floors + 4 continuous double-flight dogleg runs (1F->2F->3F->4F->5F)
  for (let i = 0; i < BUILDING_FLOORS; i++) {
    const level = i * STOREY;
    const landingY = level + STAIR_MID_H;

    if (i < BUILDING_FLOORS - 1) {
      // Upper corridor-side floor landing & mid-floor turn landing
      addBox(g, mats.corridorFloor, landingCenterX, level + STOREY - 0.096, sc, approach, 0.192, stairWidth);
      addBox(g, mats.corridorFloor, (front + bend) * 0.5, landingY - 0.103, sc, bend - front, 0.206, stairWidth);

      for (const returning of [false, true]) {
        const steps = returning ? STAIR_TOTAL_STEPS - STAIR_FIRST_STEPS : STAIR_FIRST_STEPS;
        const dir = returning ? 1 : -1;
        const ox = returning ? bend : start;
        const oy = returning ? landingY : level;
        const z = returning ? entranceZ : climbZ;
        const edgeZ = sc + (returning ? -0.052 : 0.052);
        const dy = STAIR_PITCH * steps;
        const span = flightRun / steps;

        // Continuous concrete soffit under sawtooth treads
        addBox(
          g,
          mats.cement,
          (start + bend) * 0.5,
          oy + dy * 0.5 - 0.13,
          z,
          Math.hypot(flightRun, dy),
          0.194,
          half - 0.032,
          0,
          0,
          Math.atan2(dir * dy, flightRun),
        );

        // Treads + anti-slip nosing + balusters
        for (let j = 0; j < steps; j++) {
          const x = ox + dir * (j + 0.5) * span;
          const h = oy + (j + 1) * STAIR_PITCH;
          addBox(g, mats.cementEdge, x, h - 0.108, z, span, 0.216, half - 0.04);
          addBox(g, mats.stone, x - dir * (span * 0.5 - 0.031), h + 0.002, z, 0.036, 0.008, half - 0.072);
          if (j % 3 === 0) {
            addBox(g, mats.mullion, x, h + 0.412, edgeZ, 0.037, 0.844, 0.037);
          }
        }
        // Sloping steel handrail
        addRod(g, mats.mullion, ox, oy + 0.91, edgeZ, ox + dir * flightRun, oy + dy + 0.91, edgeZ, 0.035, 6);
      }
    }

    // North stairwell wall + glazing on 2F–5F
    if (i > 0) {
      addBox(g, mats.facade, front + 0.096, level + 1.88, sc, 0.192, STOREY, stairWidth);
      addFacadePane(g, mats, front, level + 1.64, sc, 3.78, -1, isEast && bx === 0);
    }

    // East stairwell exterior flank glazing
    if (isEast) {
      const zFace = sc - half;
      for (const wx of [front + 1.62, wallX - 1.62]) {
        addBox(g, mats.darkGlass, wx, level + 1.83, zFace - 0.018, 2.67, 2.06, 0.058);
        if (bx === 0) {
          for (const f of [-1, 0, 1]) addBox(g, mats.trim, wx + 1.32 * f, level + 1.83, zFace - 0.067, 0.046, 2.092, 0.064);
          addBox(g, mats.trim, wx, level + 2.24, zFace - 0.067, 2.71, 0.053, 0.051);
        }
      }
    }
  }

  // 5F top safety handrail across the unused climb half (+Z)
  const topY = (BUILDING_FLOORS - 1) * STOREY;
  addBox(g, mats.mullion, start, topY + 0.96, climbZ, 0.05, 0.05, half - 0.08);
  addBox(g, mats.mullion, start, topY + 0.52, climbZ, 0.038, 0.038, half - 0.08);
  for (const offset of [-0.95, 0, 0.95]) {
    addBox(g, mats.mullion, start, topY + 0.48, climbZ + offset, 0.038, 0.96, 0.038);
  }

  // Stairwell ceiling slab over 5F
  addBox(g, mats.cement, (wallX + front) * 0.5, BUILDING_HEIGHT - 0.094, sc, wallX - front, 0.19, stairWidth);

  // 1F north entrance lintel, drip canopy & building name plaque (on East stairwell)
  addBox(g, mats.facade, front + 0.094, (STOREY + STAIR_MID_H) * 0.5, sc, 0.188, STOREY - STAIR_MID_H, stairWidth);
  addBox(g, mats.stone, front - 0.196, STAIR_MID_H + 0.112, sc, 0.733, 0.166, stairWidth + 0.21);
  if (signTex) {
    const signMat = new T.MeshStandardMaterial({ map: signTex, metalness: 0.15, roughness: 0.46 });
    const signMesh = addBox(g, signMat, front - 0.045, STAIR_MID_H + 0.947, sc, 0.096, 0.741, 2.293);
    signMesh.userData.noBatch = true;
  }
}

function buildBuildingEnvelope(
  g: T.Group,
  b: TeachingBuildingSpec,
  mats: SharedMats,
  tex: ClassroomTextures,
): void {
  const bx = b.x;
  const galleryX = bx + (wall + parapet) * 0.5;
  const corrW = parapet - wall;
  const endOfEastStair = b.zEast + stairWidth;
  const southLink = b.southLinkIdx !== null ? SKYWALK_SPECS[b.southLinkIdx] : null;
  const isHero = b.index === 0;

  // 1F Ground Decks & Damp Concrete Base Skirt (split cleanly around breezeway, west stairwell & south skywalk!)
  addDeck(g, mats.corridorFloor, galleryX, b.zCenter, corrW, BUILDING_LENGTH);
  const northSolidSpans: readonly [number, number][] = [
    [endOfEastStair, b.breezeway[0]],
    [b.breezeway[1], b.westStairZ - STAIR_HALF],
    [b.westStairZ + STAIR_HALF, b.zWest],
  ];
  for (const [z0, z1] of northSolidSpans) {
    if (z1 - z0 <= 0.1) continue;
    const zm = (z0 + z1) * 0.5;
    addDeck(g, mats.dampBase, bx, zm, wall * 2, z1 - z0, -0.06);
    addBox(g, mats.dampBase, bx - wall - 0.04, grade + 0.52, zm, 0.09, 1.04, z1 - z0);
  }
  // Damp concrete outer apron on south corridor edge (split open at incoming south skywalk on T2–T5!)
  if (southLink) {
    const eastLen = southLink.z0 - b.zEast;
    if (eastLen > 0.1) {
      addBox(g, mats.dampBase, bx + parapet + 0.03, grade + 0.46, (b.zEast + southLink.z0) * 0.5, 0.08, 0.92, eastLen);
    }
    const westLen = b.zWest - southLink.z1;
    if (westLen > 0.1) {
      addBox(g, mats.dampBase, bx + parapet + 0.03, grade + 0.46, (southLink.z1 + b.zWest) * 0.5, 0.08, 0.92, westLen);
    }
  } else {
    addBox(g, mats.dampBase, bx + parapet + 0.03, grade + 0.46, b.zCenter, 0.08, 0.92, BUILDING_LENGTH);
  }
  // Breezeway 1F floor deck
  const bwLen = b.breezeway[1] - b.breezeway[0];
  const bwMid = (b.breezeway[0] + b.breezeway[1]) * 0.5;
  addDeck(g, mats.skywalkFloor, bx, bwMid, wall * 2, bwLen, galleryY);
  // Breezeway curb & rail on 1F (T1 iconic steel trim)
  for (const side of [-1, 1]) {
    addBox(g, mats.stone, bx, 0.084, bwMid + side * (bwLen * 0.5 - 0.03), wall * 2, 0.169, 0.064);
    addBox(g, mats.trim, bx, 1.221, bwMid + side * (bwLen * 0.5 - 0.03), wall * 2, 0.046, 0.069);
  }

  // East & West 1F–5F Dogleg Staircases
  const eastSign = b.index === 0 ? tex.campusSigns[0] : makeBuildingSignTex(b.name);
  buildStairwell(g, bx, b.eastStairZ, mats, true, eastSign);
  buildStairwell(g, bx, b.westStairZ, mats, false, null);

  // Structural Arcade Columns along South Parapet (full 5-story height)
  const postZs = getArcadePostZs(b);
  for (const pz of postZs) {
    if (southLink && pz > southLink.z0 + 0.2 && pz < southLink.z1 - 0.2) continue;
    addBox(g, mats.facade, bx + parapet - 0.235, BUILDING_HEIGHT * 0.5, pz, 0.461, BUILDING_HEIGHT, 0.448);
    addBox(g, mats.dampBase, bx + parapet - 0.235, 0.42, pz, 0.485, 0.86, 0.472);
  }

  const placeOfficeDoor = (y: number, z: number, side: number, signMat: T.Material) => {
    const wx = bx + wall;
    addBox(g, mats.frameBlue, wx + 0.024, y + 1.114, z, 0.064, 2.228, 1.147);
    addBox(g, mats.enamelBlue, wx + 0.071, y + 1.088, z, 0.042, 2.147, 1.01);
    addBox(g, mats.darkGlass, wx + 0.076, y + 2.481, z, 0.039, 0.423, 1.01);
    addBox(g, mats.trim, wx + 0.119, y + 0.969, z + side * 0.341, 0.091, 0.036, 0.19);
    addBox(g, signMat, wx + 0.112, y + 1.546, z, 0.022, 0.178, 0.456);
  };

  // All 5 Floors: Corridor Slabs, Parapets, Offices, WCs, Spandrel Bands, Corridor Lights
  for (let f = 0; f < BUILDING_FLOORS; f++) {
    const y = f * STOREY;

    // Upper floor walkable corridor slab (2F–5F) & roof slab over 5F
    if (f > 0) {
      addBox(g, mats.corridorFloor, galleryX, y - 0.094, b.zCenter, corrW + 0.16, 0.188, BUILDING_LENGTH + 0.12);
      // Breezeway floor slab on 2F–5F
      addBox(g, mats.skywalkFloor, bx, y - 0.094, bwMid, wall * 2 + 0.1, 0.188, bwLen);
    }
    if (f === BUILDING_FLOORS - 1) {
      // 5F corridor & breezeway ceiling slab
      addBox(g, mats.cement, galleryX, y + STOREY - 0.094, b.zCenter, corrW + 0.18, 0.19, BUILDING_LENGTH + 0.14);
      addBox(g, mats.cement, bx, y + STOREY - 0.094, bwMid, wall * 2 + 0.1, 0.19, bwLen);
    }

    // South corridor spandrel beam + north & classroom-wall horizontal slab bands (zero inter-floor cracks!)
    addBox(g, mats.facade, bx + parapet - 0.17, y + STOREY - 0.274, b.zCenter, 0.412, 0.554, BUILDING_LENGTH);
    addBox(g, mats.facade, bx - wall, y + STOREY - 0.159, (b.zWest + endOfEastStair) * 0.5, 0.244, 0.318, b.zWest - endOfEastStair);
    addBox(g, mats.facade, bx + wall, y + STOREY - 0.266, b.zCenter, 0.213, 0.531, BUILDING_LENGTH);
    for (const endZ of [b.zEast + 0.13, b.zWest - 0.13]) {
      addBox(g, mats.facade, galleryX, y + STOREY - 0.26, endZ, corrW, 0.52, 0.28);
    }

    // South corridor chest-high parapet railing (split cleanly at incoming skywalk on T2–T5!)
    const railX = bx + parapet - 0.12;
    const railDetail = isHero || f === 0;
    if (southLink) {
      const eastLen = southLink.z0 - b.zEast;
      if (eastLen > 0.2) addRail(g, mats, mats.facade, railX, y, (b.zEast + southLink.z0) * 0.5, eastLen, 'z', railDetail);
      const westLen = b.zWest - southLink.z1;
      if (westLen > 0.2) addRail(g, mats, mats.facade, railX, y, (southLink.z1 + b.zWest) * 0.5, westLen, 'z', railDetail);
    } else {
      addRail(g, mats, mats.facade, railX, y, b.zCenter, BUILDING_LENGTH, 'z', railDetail);
    }
    // Corridor east end railing (all floors) & west end railing (2F–5F)
    addRail(g, mats, mats.facade, galleryX, y, b.zEast + 0.109, corrW, 'x', railDetail);
    if (f > 0) addRail(g, mats, mats.facade, galleryX, y, b.zWest - 0.104, corrW, 'x', false);

    // T5 north breezeway edge railing on all 5 floors
    if (b.northLinkIdx === null) {
      addRail(g, mats, mats.facade, bx - wall, y, bwMid, bwLen, 'z', true);
    }

    // East & West Teacher Offices (all 5 floors)
    const buildOffice = (z0: number, z1: number, side: number) => {
      const w = z1 - z0;
      if (w <= 0.3) return;
      const zm = (z0 + z1) * 0.5;
      addBox(g, mats.facade, bx, y + STOREY * 0.5, zm, wall * 2, STOREY, w);
      addBox(g, mats.whiteTile, bx + wall + 0.014, y + 0.585, zm, 0.025, 1.17, w);
      if (f === 0) {
        addBox(g, mats.dampBase, bx + wall + 0.03, 0.14, zm, 0.038, 0.28, w);
        // Visible tiled office floor strip & worn wooden desk inside 1F window bay
        addBox(g, mats.officeFloor, bx + wall - 0.65, 0.03, zm + side * 0.65, 1.2, 0.04, w * 0.45);
        addBox(g, mats.officeDeskWood, bx + wall - 0.58, 0.76, zm + side * 0.65, 0.72, 0.042, Math.min(1.42, w * 0.36));
      }
      addFacadePane(g, mats, bx + wall, y + 1.962, zm + side * Math.min(0.72, w * 0.14), w * 0.48, 1, isHero && f === 0);
      for (const s of [-1, 1]) {
        addFacadePane(g, mats, bx - wall, y + 1.96, zm + s * w * 0.234, w * 0.35, -1, isHero && f === 0);
      }
      const doorZ = zm - side * Math.max(0.8, w * 0.5 - 1.28);
      placeOfficeDoor(y, doorZ, side, mats.officeSign);
    };
    buildOffice(b.eastOffice[0], b.eastOffice[1], 1);
    buildOffice(b.westOffice[0], b.westOffice[1], -1);

    // WC Bay (all 5 floors)
    const wcW = b.wc[1] - b.wc[0];
    if (wcW > 0.5) {
      const wcMid = (b.wc[0] + b.wc[1]) * 0.5;
      addBox(g, mats.facade, bx, y + STOREY * 0.5, wcMid, wall * 2, STOREY, wcW);
      addBox(g, mats.whiteTile, bx + wall + 0.014, y + 0.585, wcMid, 0.025, 1.17, wcW);
      const doorOff = Math.min(2.1, wcW * 0.3);
      placeOfficeDoor(y, wcMid - doorOff, 1, mats.wcSign);
      placeOfficeDoor(y, wcMid + doorOff, -1, mats.wcSign);
      for (let k = 0; k < 5; k++) {
        addBox(g, mats.darkGlass, bx + wall + 0.066, y + 2.671, wcMid + (k - 2) * 0.51, 0.076, 0.55, 0.395);
      }
      for (const s of [-1, 1]) {
        addBox(g, mats.darkGlass, bx - wall - 0.04, y + 2.52, wcMid + s * wcW * 0.24, 0.07, 0.72, wcW * 0.28);
      }
    }

    // Corridor fluorescent ceiling lamps (1F–5F)
    for (let pi = 0; pi < postZs.length - 1; pi += f === 0 && isHero ? 1 : 2) {
      const lz = postZs[pi];
      addBox(g, mats.trim, galleryX, y + 3.514, lz, 0.092, 0.092, 1.145);
      addBox(g, mats.lampGlow, galleryX, y + 3.458, lz, 0.068, 0.027, 1.087);
    }
  }

  // Exterior north-wall rain drainpipes
  for (const room of b.rooms) {
    addRod(g, mats.mullion, bx - wall - 0.157, grade, room.z + 4.48, bx - wall - 0.157, BUILDING_HEIGHT, room.z + 4.48, 0.063, 7);
  }

  // West-end 3-step entrance stairs (1F corridor down to campus grade)
  for (let i = 0; i < 3; i++) {
    const d = tread * (i + 0.5);
    addDeck(g, mats.cement, galleryX, b.zWest + d, corrW, tread, stepLevel(d));
  }

  // Pitched blue-grey steel roof (east 75m) + flat parapet roof (far-west 15m)
  for (const dir of [-1, 1]) {
    addBox(g, mats.roof, bx + dir * 3.72, BUILDING_HEIGHT + 0.782, b.zCenter - 7.5, 7.76, 0.16, 75.23, 0, 0, -dir * 0.193);
    addBox(g, mats.trim, bx + dir * 7.54, BUILDING_HEIGHT + 0.082, b.zCenter - 7.5, 0.123, 0.22, 75.26);
  }
  addBox(g, mats.roof, bx, BUILDING_HEIGHT + 1.54, b.zCenter - 7.5, 0.223, 0.166, 75.31);
  addBox(g, mats.cement, bx, BUILDING_HEIGHT + 0.304, b.zWest - 7.5, 14.8, 0.612, 15.02);
}

function buildSkywalks(g: T.Group, mats: SharedMats): void {
  for (const sw of SKYWALK_SPECS) {
    const d = sw.xb - sw.xa;
    const xMid = (sw.xa + sw.xb) * 0.5;
    const wZ = sw.z1 - sw.z0;

    // 1F foundation deck
    addDeck(g, mats.skywalkFloor, xMid, sw.zMid, d, wZ, galleryY);

    // Expansion joints & ceiling lamps on all 5 floors
    for (let floor = 0; floor < BUILDING_FLOORS; floor++) {
      const y = floor * STOREY;

      // Upper floor walkable deck (2F–5F) & 5F roof slab
      if (floor > 0) {
        addBox(g, mats.skywalkFloor, xMid, y - 0.1, sw.zMid, d, 0.2, wZ);
      }
      if (floor === BUILDING_FLOORS - 1) {
        addBox(g, mats.cement, xMid, y + STOREY - 0.12, sw.zMid, d, 0.25, wZ);
      }

      // Ceiling fluorescent fixtures along skywalk
      const lampCount = floor === 0 ? 6 : 3;
      for (let k = 0; k < lampCount; k++) {
        const dx = sw.xa + (d * (k + 0.5)) / lampCount;
        addBox(g, mats.trim, dx, y + 3.49, sw.zMid, 0.112, 0.107, 1.413);
        addBox(g, mats.lampGlow, dx, y + 3.422, sw.zMid, 0.087, 0.031, 1.374);
        if (floor === 0) {
          addBox(g, mats.stone, dx, 0.001, sw.zMid, 0.039, 0.033, wZ);
        }
      }

      // East & West chest-high parapet walls + structural columns
      for (const side of [-1, 1]) {
        const edgeZ = sw.zMid + side * (wZ * 0.5 - 0.177);
        addRail(g, mats, mats.cement, xMid, y, edgeZ, d, 'x', sw.index === 0 || floor === 0);
        for (let j = 1; j < 6; j++) {
          const px = sw.xa + (j * d) / 6;
          addBox(g, mats.facade, px, y + STOREY * 0.5, edgeZ, 0.48, STOREY, 0.439);
        }
      }
    }
  }
}

// ============================================================================
// Main Entry Point: Build All T1–T5 Teaching Buildings + 1F–5F Skywalks
// ============================================================================

export function buildTeachingBuildings(tex: ClassroomTextures): T.Group {
  const root = new T.Group();
  root.name = 'teaching-buildings-t1-t5';

  // --- Shared Poly Haven CC0 PBR Materials (consistent with 602!) ---
  const floorMat = new T.MeshStandardMaterial({
    color: 0xe6e1d5,
    map: tex.terrazzo.map,
    normalMap: tex.terrazzo.normalMap,
    normalScale: new T.Vector2(0.42, 0.42),
    roughnessMap: tex.terrazzo.roughnessMap,
    roughness: 0.62,
    metalness: 0.04,
  });
  floorMat.userData.finish = 'floor';

  const plasterMat = new T.MeshStandardMaterial({
    color: 0xf6f4ee,
    map: tex.plaster.map,
    normalMap: tex.plaster.normalMap,
    normalScale: new T.Vector2(0.28, 0.28),
    roughnessMap: tex.plaster.roughnessMap,
    roughness: 0.9,
    metalness: 0.0,
  });
  plasterMat.userData.finish = 'plaster';

  const tileMat = new T.MeshStandardMaterial({
    color: 0xf7f5ef,
    map: tex.whiteTile.map,
    normalMap: tex.whiteTile.normalMap,
    normalScale: new T.Vector2(0.6, 0.6),
    roughnessMap: tex.whiteTile.roughnessMap,
    roughness: 0.92,
    metalness: 0.04,
  });
  tileMat.userData.finish = 'tile';

  const paintVertexMat = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.65,
    metalness: 0.1,
  });
  paintVertexMat.userData.finish = 'paint';

  const glassMat = new T.MeshPhysicalMaterial({
    color: 0xdff0fa,
    roughness: 0.06,
    metalness: 0.08,
    transparent: true,
    opacity: 0.12,
    reflectivity: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    depthWrite: false,
    side: T.DoubleSide,
  });

  const tubeMat = makePaint(0xfffdfa, 0.28, 0, { emissiveIntensity: 5.2 });

  const lecternMat = new T.MeshStandardMaterial({
    color: 0xe2e6ea,
    map: tex.lecternMetal.map,
    normalMap: tex.lecternMetal.normalMap,
    normalScale: new T.Vector2(0.36, 0.36),
    roughnessMap: tex.lecternMetal.roughnessMap,
    roughness: 0.62,
    metalness: 0.4,
  });
  lecternMat.userData.finish = 'metal';

  const blueDeskMat = makePaint(0x4669ac, 0.47, 0.06, { finish: 'polymer' });
  const enamelBlue = blueEnamel(tex);

  const corridorFloor = new T.MeshStandardMaterial({
    color: 0xe2ddd2,
    map: tex.terrazzo.map,
    normalMap: tex.terrazzo.normalMap,
    normalScale: new T.Vector2(0.26, 0.26),
    roughnessMap: tex.terrazzo.roughnessMap,
    roughness: 0.68,
    metalness: 0.02,
  });
  corridorFloor.userData.finish = 'floor';

  const skywalkFloor = new T.MeshStandardMaterial({
    color: 0xdcd9d2,
    map: tex.worn.map,
    normalMap: tex.worn.normalMap,
    normalScale: new T.Vector2(0.46, 0.46),
    roughnessMap: tex.worn.roughnessMap,
    roughness: 0.84,
    metalness: 0.02,
  });
  skywalkFloor.userData.finish = 'ground';

  const officeFloor = new T.MeshStandardMaterial({
    color: 0xe8e3d9,
    map: tex.officeTile.map,
    normalMap: tex.officeTile.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughnessMap: tex.officeTile.roughnessMap,
    roughness: 0.58,
    metalness: 0.03,
  });

  const officeDeskWood = new T.MeshStandardMaterial({
    color: 0xc8b298,
    map: tex.doorWood.map,
    normalMap: tex.doorWood.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughnessMap: tex.doorWood.roughnessMap,
    roughness: 0.66,
    metalness: 0.02,
  });
  officeDeskWood.userData.finish = 'wood';

  const sharedMats: SharedMats = {
    facade: facadeMaterial(tex),
    dampBase: baseConcreteMaterial(tex),
    corridorFloor,
    skywalkFloor,
    cement: makePaint(0xd1cec4, 0.87, 0.01),
    cementEdge: makePaint(0xaba89e, 0.78, 0.02),
    stone: makePaint(0x615e59, 0.73, 0.1),
    trim: makePaint(0xdadbd6, 0.37, 0.38),
    mullion: makePaint(0x737879, 0.28, 0.46),
    roof: makePaint(0x52687e, 0.51, 0.28),
    darkGlass: makePaint(0x203341, 0.25, 0.32, { finish: 'pane' }),
    whiteTile: new T.MeshStandardMaterial({ map: tex.whiteTile.map, roughness: 0.49 }),
    officeFloor,
    officeDeskWood,
    frameBlue: makePaint(jambBlue, 0.54, 0.04),
    enamelBlue,
    lampGlow: makePaint(0xfff6df, 0.4, 0, { emissiveIntensity: 1.87 }),
    officeSign: new T.MeshStandardMaterial({ map: tex.wingSigns[0], metalness: 0.15, roughness: 0.46 }),
    wcSign: new T.MeshStandardMaterial({ map: tex.wingSigns[1], metalness: 0.15, roughness: 0.46 }),
  };

  // --- Tier 1: GPU-Instanced Real Classrooms (124 rooms = T1 1F×4 + T1 2F–5F×20 + T2–T5×100; 602 stays untouched!) ---
  const canonical = createCanonicalClassroomGeos();
  const allClassroomMats: T.Matrix4[] = [];
  const openDoorRoomMats: T.Matrix4[] = [];
  const perBuildingRoomMats: T.Matrix4[][] = BUILDING_SPECS.map(() => []);
  const plaquePlacements: { x: number; y: number; z: number; label: string }[] = [];

  for (const b of BUILDING_SPECS) {
    for (let f = 0; f < BUILDING_FLOORS; f++) {
      const fy = f * STOREY;
      for (const room of b.rooms) {
        // Protect 602 (T1 1F room 0) completely!
        if (b.index === 0 && f === 0 && room.roomIdx === 0) continue;

        const m = new T.Matrix4().makeTranslation(b.x, fy, room.z);
        allClassroomMats.push(m);
        perBuildingRoomMats[b.index].push(m);

        // T1 1F rooms 1..4 already have interactive hinged doors + plaques from doors.ts
        if (!(b.index === 0 && f === 0)) {
          openDoorRoomMats.push(m);
          plaquePlacements.push({
            x: b.x + wall + 0.024,
            y: fy + 1.66,
            z: room.z - 2.68,
            label: room.labelForFloor(f),
          });
        }
      }
    }
  }

  const addInstanced = (
    geo: T.BufferGeometry,
    mat: T.Material,
    matrices: readonly T.Matrix4[],
    castShadow: boolean,
    receiveShadow: boolean,
  ) => {
    if (matrices.length === 0) return;
    const im = new T.InstancedMesh(geo, mat, matrices.length);
    for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = castShadow;
    im.receiveShadow = receiveShadow;
    im.computeBoundingSphere();
    root.add(im);
  };

  // 8 draw calls for ALL 124 real classroom shells + fixtures + blackboards + lecterns + open blue doors!
  addInstanced(canonical.floor, floorMat, allClassroomMats, false, true);
  addInstanced(canonical.plaster, plasterMat, allClassroomMats, true, true);
  addInstanced(canonical.tile, tileMat, allClassroomMats, false, true);
  addInstanced(canonical.trim, paintVertexMat, allClassroomMats, true, true);
  addInstanced(canonical.glass, glassMat, allClassroomMats, false, false);
  addInstanced(canonical.tubes, tubeMat, allClassroomMats, false, false);
  addInstanced(canonical.lectern, lecternMat, allClassroomMats, true, true);
  addInstanced(canonical.openDoorLeaves, enamelBlue, openDoorRoomMats, true, true);
  addInstanced(canonical.openDoorCasings, paintVertexMat, openDoorRoomMats, true, true);

  // 1 draw call for all 120 pure-number room plaques!
  if (plaquePlacements.length > 0) {
    root.add(buildRoomPlaqueAtlasMesh(plaquePlacements));
  }

  // Per-building instanced classroom desks & chairs (5 × 2 = 10 draw calls, frustum-culled per building!)
  for (let bi = 0; bi < BUILDING_SPECS.length; bi++) {
    const matsList = perBuildingRoomMats[bi];
    addInstanced(canonical.desksBlue, blueDeskMat, matsList, true, true);
    addInstanced(canonical.desksFrame, paintVertexMat, matsList, false, true);
  }

  // --- Tier 2 & 3: All 5 Teaching Building Envelopes, Corridors, Offices, WCs & 10 Stairwells ---
  const envelopes = new T.Group();
  envelopes.name = 'teaching-envelopes';
  for (const b of BUILDING_SPECS) {
    buildBuildingEnvelope(envelopes, b, sharedMats, tex);
  }

  // --- Tier 4: All 4 Five-Story Skywalks (T1↔T2↔T3↔T4↔T5) ---
  buildSkywalks(envelopes, sharedMats);

  root.add(envelopes);
  return root;
}

// Re-export exact building specs for debugging / QA verification
export const TEACHING_BUILDING_LAYOUT = BUILDING_SPECS;
export const SKYWALK_LAYOUT = SKYWALK_SPECS;
