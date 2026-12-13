import * as T from 'three';
import { CORRIDOR_WINDOW, DESK_LAYOUT, DOOR_SPECS, NORTH_WINDOWS, ROOM } from './constants';
import { jambBlue } from './doors';
import {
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

export function createCanonicalClassroomGeos(): CanonicalClassroomGeos {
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
export function buildRoomPlaqueAtlasMesh(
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

export function makeBuildingSignTex(name: string): T.CanvasTexture {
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

export function buildTeachingBuildings(_tex: ClassroomTextures): T.Group {
  return new T.Group();
}

export const TEACHING_BUILDING_LAYOUT = BUILDING_SPECS;
export const SKYWALK_LAYOUT = SKYWALK_SPECS;
