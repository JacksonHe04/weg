import * as T from 'three';
import { CORRIDOR_WINDOW, DESK_LAYOUT, DOOR_SPECS, ROOM } from './constants';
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


export function buildTeachingBuildings(_tex: ClassroomTextures): T.Group {
  return new T.Group();
}

export const TEACHING_BUILDING_LAYOUT = BUILDING_SPECS;
export const SKYWALK_LAYOUT = SKYWALK_SPECS;
