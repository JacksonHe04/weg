import * as T from 'three';
import {
  clearBuildingInteractionRegistry,
  isCurtainOpen,
  isFloor5LockUnlocked,
  registerCurtain,
  registerFloor5Lock,
  registerTerraceWindow,
  registerTroughWater,
} from './buildingInteractions';
import { CORRIDOR_WINDOW, DESK_LAYOUT, DOOR_SPECS, ROOM } from './constants';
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
  parapet,
  stairFront,
  stairWidth,
  stepLevel,
  tread,
  wall,
} from './site';
import type { ClassroomTextures } from './textures';
import { getCampusWeatheredPalette } from './weathering';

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

const RESTROOM_W = 3.4;
const RESTROOM_OUTER_W = 2.66;
const RESTROOM_OUTER_H = 2.38;
const RESTROOM_DOOR_W = 1.72;
const RESTROOM_DOOR_H = 2.15;
const RESTROOM_CURTAIN_LOCAL_X = 1.68;
const EAST_CORNER_W = 1.35;
const EAST_CORNER_NORTH_X = wall - 2.4;
const SKYWALK_WIDTH = 3.8;

/** Standard non-602 classroom north facade: 2 wide 3-pane windows per classroom (#113). */
const CLASSROOM_NORTH_WINDOWS = [
  { z0: -4.05, z1: -0.55 },
  { z0: 0.55, z1: 4.05 },
] as const;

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
  /** Optional dynamic gate/curtain guard; obstacle is skipped once open/unlocked */
  curtainId?: string;
  floor5LockId?: string;
}

export interface FloorRoomSpec {
  /** Logical slot index on this floor: 0=E2(602), 1=E1(601), 2=W1, 3=W2, 4=W3, 5=W4(1F–3F wing) */
  slotIdx: number;
  z: number;
  /** Pure numeric class label (e.g. "601", "507", "415") or null for unnumbered empty classrooms */
  label: string | null;
  /** True for unnumbered empty classrooms (2F/3F wing, 3F/4F west, all 5F rooms, and T4/T5 spare rooms) */
  empty: boolean;
}

interface TeachingBuildingSpec {
  index: number;
  code: string;
  name: string;
  /** Grade prefix for T1=6 (高三), T2=5 (高二), T3=4 (高一); null for T4/T5 */
  gradePrefix: number | null;
  x: number;
  zCenter: number;
  zEast: number;
  /** Narrow dead-end alcove east of East Stairwell (#028/#058/#059) */
  eastCorner: readonly [number, number];
  /** 1F–3F west end (full 90m, includes 3-story stepped west wing W4) */
  zWest1F: number;
  /** 4F–5F stepped-back west end (1 classroom bay narrower; 3F roof becomes 4F outdoor terrace!) */
  zWestUpper: number;
  eastStairZ: number;
  westStairZ: number;
  breezeway: readonly [number, number];
  eastOffice: readonly [number, number];
  westOffice: readonly [number, number];
  /** East -> West: Men's Restroom first, then Women's Restroom */
  mensRestroom: readonly [number, number];
  womensRestroom: readonly [number, number];
  /** Two 1x standard teacher offices on 2F directly west of Women's Restroom */
  westOffices2F: readonly [readonly [number, number], readonly [number, number]];
  /** 4F outdoor concrete terrace directly atop 3F's west wing W4 (#113/#121) */
  terrace4F: readonly [number, number];
  /** Per-floor classroom layouts (index 0..4 for 1F..5F) */
  roomsByFloor: readonly (readonly FloorRoomSpec[])[];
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
const GRADE_PREFIXES: readonly (number | null)[] = [6, 5, 4, null, null];

function fmtClass(prefix: number | null, classNum: number | null): string | null {
  if (prefix === null || classNum === null) return null;
  return `${prefix}${String(classNum).padStart(2, '0')}`;
}

function buildSpecs(): { buildings: TeachingBuildingSpec[]; skywalks: SkywalkSpec[] } {
  const rawCenters: readonly { x: number; zCenter: number }[] = [
    { x: 0, zCenter: centre },
    ...northern.map((n) => ({ x: n.x, zCenter: n.z })),
  ];

  const buildings: TeachingBuildingSpec[] = rawCenters.map(({ x, zCenter }, index) => {
    const gradePrefix = GRADE_PREFIXES[index] ?? null;
    const zEast = zCenter - BUILDING_LENGTH * 0.5;
    const eastCorner: readonly [number, number] = [zEast - EAST_CORNER_W, zEast];
    const zWest1F = zCenter + BUILDING_LENGTH * 0.5;
    const zWestUpper = zWest1F - bay;
    const eastStairZ = zEast + STAIR_HALF;
    const endOfEastStair = zEast + stairWidth;
    const westStairStart = zWestUpper - stairWidth;
    const westStairZ = westStairStart + STAIR_HALF;

    const northLinkIdx = index < links.length ? index : null;
    const southLinkIdx = index > 0 ? index - 1 : null;
    const alignLink = links[northLinkIdx ?? southLinkIdx!];
    const breezeway: readonly [number, number] = [
      alignLink.z - SKYWALK_WIDTH * 0.5,
      alignLink.z + SKYWALK_WIDTH * 0.5,
    ];

    // East wing: 2 classroom bays immediately west of East Stairwell (T1: E1 = -9.68 [601], E2 = 0 [602])
    const slotE1Z = endOfEastStair + bay * 0.5;
    const slotE2Z = endOfEastStair + bay * 1.5;
    const eastOffice: readonly [number, number] = [endOfEastStair + bay * 2, breezeway[0]];

    // West wing packed cleanly east of West Stairwell (which sits right east of the 1F–3F west wing!)
    const w3Start = westStairStart - bay;
    const slotW3Z = w3Start + bay * 0.5;
    const slotW4Z = zWestUpper + bay * 0.5; // 1F–3F 3-story wing (X06 on 1F) / 4F outdoor terrace roof!

    const womensRestroom: readonly [number, number] = [w3Start - RESTROOM_W, w3Start];
    const mensRestroom: readonly [number, number] = [womensRestroom[0] - RESTROOM_W, womensRestroom[0]];

    const slotW2End = mensRestroom[0];
    const slotW2Z = slotW2End - bay * 0.5;
    const slotW1Z = slotW2End - bay * 1.5;
    const westOffice: readonly [number, number] = [breezeway[1], slotW2End - bay * 2];

    const westOffices2F: readonly [readonly [number, number], readonly [number, number]] = [
      [w3Start, w3Start + bay * 0.5],
      [w3Start + bay * 0.5, westStairStart],
    ];
    const terrace4F: readonly [number, number] = [zWestUpper, zWest1F];

    // Exact floor-by-floor class numbering & empty classroom layout:
    // 1F: 6 classrooms E->W (X01, X02, X03, X04, X05, X06)
    // 2F: 4 numbered classrooms (X07, X08, X09, X10) + Men/Women Restrooms + 2x West Teacher Offices + 2F wing W4 (empty)
    // 3F: 3 numbered classrooms (X11, X12, X13) + 3 Empty Classrooms (W2, W3, W4)
    // 4F: 4 numbered classrooms (X15, X16, X17, X18) + 1 Empty Classroom (W3) + 4F Outdoor Terrace atop W4!
    // 5F: ALL 5 Empty Classrooms (locked behind 4F->5F stairwell iron gates!)
    const roomsByFloor: FloorRoomSpec[][] = [
      // 1F (6 rooms)
      [
        { slotIdx: 0, z: slotE2Z, label: fmtClass(gradePrefix, 2), empty: false },
        { slotIdx: 1, z: slotE1Z, label: fmtClass(gradePrefix, 1), empty: false },
        { slotIdx: 2, z: slotW1Z, label: fmtClass(gradePrefix, 3), empty: false },
        { slotIdx: 3, z: slotW2Z, label: fmtClass(gradePrefix, 4), empty: false },
        { slotIdx: 4, z: slotW3Z, label: fmtClass(gradePrefix, 5), empty: false },
        { slotIdx: 5, z: slotW4Z, label: fmtClass(gradePrefix, 6), empty: false },
      ],
      // 2F (4 numbered rooms; W3 is two 1x teacher offices, W4 is 2F of the 3-story wing)
      [
        { slotIdx: 0, z: slotE2Z, label: fmtClass(gradePrefix, 8), empty: false },
        { slotIdx: 1, z: slotE1Z, label: fmtClass(gradePrefix, 7), empty: false },
        { slotIdx: 2, z: slotW1Z, label: fmtClass(gradePrefix, 9), empty: false },
        { slotIdx: 3, z: slotW2Z, label: fmtClass(gradePrefix, 10), empty: false },
        { slotIdx: 5, z: slotW4Z, label: null, empty: true },
      ],
      // 3F (X11, X12, X13 + 3 empty classrooms including 3F of the 3-story wing)
      [
        { slotIdx: 0, z: slotE2Z, label: fmtClass(gradePrefix, 12), empty: false },
        { slotIdx: 1, z: slotE1Z, label: fmtClass(gradePrefix, 11), empty: false },
        { slotIdx: 2, z: slotW1Z, label: fmtClass(gradePrefix, 13), empty: false },
        { slotIdx: 3, z: slotW2Z, label: null, empty: true },
        { slotIdx: 4, z: slotW3Z, label: null, empty: true },
        { slotIdx: 5, z: slotW4Z, label: null, empty: true },
      ],
      // 4F (X15, X16, X17, X18 + 1 empty classroom; W4 roof is 4F outdoor terrace)
      [
        { slotIdx: 0, z: slotE2Z, label: fmtClass(gradePrefix, 16), empty: false },
        { slotIdx: 1, z: slotE1Z, label: fmtClass(gradePrefix, 15), empty: false },
        { slotIdx: 2, z: slotW1Z, label: fmtClass(gradePrefix, 17), empty: false },
        { slotIdx: 3, z: slotW2Z, label: fmtClass(gradePrefix, 18), empty: false },
        { slotIdx: 4, z: slotW3Z, label: null, empty: true },
      ],
      // 5F (ALL empty classrooms!)
      [
        { slotIdx: 0, z: slotE2Z, label: null, empty: true },
        { slotIdx: 1, z: slotE1Z, label: null, empty: true },
        { slotIdx: 2, z: slotW1Z, label: null, empty: true },
        { slotIdx: 3, z: slotW2Z, label: null, empty: true },
        { slotIdx: 4, z: slotW3Z, label: null, empty: true },
      ],
    ];

    return {
      index,
      code: `T${index + 1}`,
      name: BUILDING_NAMES[index],
      gradePrefix,
      x,
      zCenter,
      zEast,
      eastCorner,
      zWest1F,
      zWestUpper,
      eastStairZ,
      westStairZ,
      breezeway,
      eastOffice,
      westOffice,
      mensRestroom,
      womensRestroom,
      westOffices2F,
      terrace4F,
      roomsByFloor,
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
      z0: link.z - SKYWALK_WIDTH * 0.5,
      z1: link.z + SKYWALK_WIDTH * 0.5,
      zMid: link.z,
    };
  });

  return { buildings, skywalks };
}

const { buildings: BUILDING_SPECS, skywalks: SKYWALK_SPECS } = buildSpecs();

/** Exported T1 1F classroom slots (602, 601, 603, 604, 605, 606) for interactive doors in doors.ts */
export const T1_FIRST_FLOOR_ROOMS = BUILDING_SPECS[0].roomsByFloor[0].map((r) => ({
  slotIdx: r.slotIdx,
  z: r.z,
  plate: r.label ?? '606',
}));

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

function addClassroomObstacles(list: LayeredObstacle[], bx: number, roomZ: number, floorY: number, empty: boolean): void {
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

  if (empty) return;

  // 7 rows × 4 desk-chair pairs (aisles completely walkable!)
  const { rowCentersZ, pairCentersX, deskW, pairGap } = DESK_LAYOUT;
  const pairW = deskW * 2 + pairGap;
  for (const rz of rowCentersZ) {
    for (const px of pairCentersX) {
      pushLayered(list, bx + px, roomZ + rz + 0.185, pairW, 0.79, minY, maxY, 'tb-desk-pair');
    }
  }
}

function addRestroomObstacles(
  list: LayeredObstacle[],
  bx: number,
  z0: number,
  z1: number,
  floorY: number,
  gender: 'men' | 'women',
  curtainId: string,
): void {
  const zm = (z0 + z1) * 0.5;
  const wZ = z1 - z0;
  const halfZ = wZ * 0.5;
  const halfOuter = RESTROOM_OUTER_W * 0.5;
  const halfDoor = RESTROOM_DOOR_W * 0.5;
  const minY = floorY - 0.55;
  const maxY = floorY + 3.15;

  // East, West & North perimeter walls
  pushLayered(list, bx, z0 + 0.08, wall * 2, 0.16, minY, maxY, 'tb-restroom-wall');
  pushLayered(list, bx, z1 - 0.08, wall * 2, 0.16, minY, maxY, 'tb-restroom-wall');
  pushLayered(list, bx - wall + 0.12, zm, 0.24, wZ, minY, maxY, 'tb-restroom-wall');

  // South corridor wall piers leaving the wide outer wash-alcove opening completely uncurtained
  const outerPierLen = Math.max(0.08, halfZ - halfOuter);
  const xCorr = bx + wall - 0.12;
  pushLayered(list, xCorr, z0 + outerPierLen * 0.5, 0.24, outerPierLen, minY, maxY, 'tb-restroom-pier');
  pushLayered(list, xCorr, z1 - outerPierLen * 0.5, 0.24, outerPierLen, minY, maxY, 'tb-restroom-pier');

  // Outer washbasin alcove counters (2 symmetric basins per side = 4 sinks outside the curtain, #024!)
  pushLayered(list, bx + 2.68, z0 + 0.4, 1.54, 0.5, minY, maxY, 'tb-restroom-sink');
  pushLayered(list, bx + 2.68, z1 - 0.4, 1.54, 0.5, minY, maxY, 'tb-restroom-sink');

  // Inner partition wall north of washbasins leaving the slightly narrower curtained doorway
  const innerPierLen = Math.max(0.08, halfZ - halfDoor);
  const curtainX = bx + RESTROOM_CURTAIN_LOCAL_X;
  pushLayered(list, curtainX, z0 + innerPierLen * 0.5, 0.22, innerPierLen, minY, maxY, 'tb-restroom-inner-pier');
  pushLayered(list, curtainX, z1 - innerPierLen * 0.5, 0.22, innerPierLen, minY, maxY, 'tb-restroom-inner-pier');

  // Dynamic curtain barrier at the narrower inner doorway (disabled when player presses E)
  list.push({
    x: curtainX,
    z: zm,
    hw: 0.09,
    hd: halfDoor,
    minY,
    maxY,
    tag: 'tb-restroom-curtain',
    curtainId,
  });

  // Interior fixture colliders north of the curtain (no washbasin inside!)
  pushLayered(list, bx - 1.075, zm + 1.04, 4.75, 0.96, minY, maxY, 'tb-restroom-squat');
  if (gender === 'men') {
    pushLayered(list, bx - 0.95, zm - 1.24, 4.4, 0.58, minY, maxY, 'tb-restroom-urinal');
  } else {
    pushLayered(list, bx - 1.075, zm - 1.04, 4.75, 0.96, minY, maxY, 'tb-restroom-squat');
  }
}

function addStairwellObstacles(
  list: LayeredObstacle[],
  bx: number,
  sc: number,
  lockId: string,
): void {
  const fullMinY = -1.2;
  const fullMaxY = BUILDING_HEIGHT + 1.5;

  // East & West stairwell flank walls
  pushLayered(list, bx + (stairFront + wall) * 0.5, sc - STAIR_HALF + 0.094, wall - stairFront, 0.19, fullMinY, fullMaxY, 'tb-stair-flank');
  pushLayered(list, bx + (stairFront + wall) * 0.5, sc + STAIR_HALF - 0.094, wall - stairFront, 0.19, fullMinY, fullMaxY, 'tb-stair-flank');

  // Center steel handrail / balustrade dividing climb flight (+Z half) and return/entrance flight (-Z half)
  pushLayered(list, bx + (STAIR_BEND + landingX) * 0.5, sc, flightRun, 0.14, fullMinY, fullMaxY, 'tb-stair-divider');

  // Upper north exterior stairwell wall (2F–5F mid-landings, keeping 1F north entrance completely open!)
  pushLayered(list, bx + stairFront + 0.096, sc, 0.2, stairWidth, 1.15, fullMaxY, 'tb-stair-north-upper');

  // 1F ground-level low-headroom under-stair screen on the climb (+Z) half only
  pushLayered(list, bx + stairFront + 0.096, sc + STAIR_HALF * 0.5, 0.2, STAIR_HALF, -1.2, 1.15, 'tb-stair-under-screen');

  // 1F stairwell south window wall (east/entrance side of x = bx + wall, leaving 3.02m portal open to corridor, #058)
  pushLayered(list, bx + wall - 0.11, sc - STAIR_HALF + 0.85, 0.22, 1.7, -0.6, 3.15, 'tb-stair-1f-south-win');

  // 5F top safety balustrade across the unused climb (+Z) half so players cannot step off 5F landing into the 4F shaft
  const topY = (BUILDING_FLOORS - 1) * STOREY;
  pushLayered(list, bx + landingX, sc + STAIR_HALF * 0.5, 0.16, STAIR_HALF, topY - 0.7, topY + 2.4, 'tb-stair-top-rail');

  // Dynamic 4F->5F locked iron security gate at top of returning flight (-Z half)
  list.push({
    x: bx + landingX + 0.08,
    z: sc - STAIR_HALF * 0.5,
    hw: 0.14,
    hd: STAIR_HALF * 0.5,
    minY: topY - 1.35,
    maxY: topY + 3.4,
    tag: 'tb-floor5-lock',
    floor5LockId: lockId,
  });
}

function populateObstacles(): void {
  buildingBuckets.length = 0;
  skywalkObstacles.length = 0;
  clearBuildingInteractionRegistry();

  for (const b of BUILDING_SPECS) {
    const list: LayeredObstacle[] = [];
    const bx = b.x;
    const galleryX = bx + (wall + parapet) * 0.5;
    const southLink = b.southLinkIdx !== null ? SKYWALK_SPECS[b.southLinkIdx] : null;
    const topY = (BUILDING_FLOORS - 1) * STOREY;

    // East & West 1F–5F Dogleg Stairwells + 4F->5F locked iron gate registrations
    for (const [tag, stairZ] of [
      ['east', b.eastStairZ],
      ['west', b.westStairZ],
    ] as const) {
      const lockId = `${b.code}-5F-${tag}-lock`;
      addStairwellObstacles(list, bx, stairZ, lockId);
      registerFloor5Lock({
        id: lockId,
        buildingIndex: b.index,
        x: bx + landingX + 0.08,
        floorY: topY,
        z: stairZ - STAIR_HALF * 0.5,
        width: STAIR_HALF,
        hingeZ: stairZ - STAIR_HALF,
      });
    }

    // 4F west-end outdoor terrace climbable window registration (atop 3-story wing!)
    registerTerraceWindow({
      id: `${b.code}-4F-terrace-window`,
      buildingIndex: b.index,
      x: galleryX,
      floorY: 3 * STOREY,
      z: b.zWestUpper,
    });

    // Per-floor spaces
    for (let f = 0; f < BUILDING_FLOORS; f++) {
      const floorY = f * STOREY;
      const minY = floorY - 0.55;
      const maxY = floorY + 3.15;
      // 1F–3F extend to full zWest1F; 4F–5F step back to zWestUpper
      const floorZWest = f <= 2 ? b.zWest1F : b.zWestUpper;

      // Classrooms on this floor (skip T1 1F Slot 0 = 602 because architecture.ts + furniture.ts own 602!)
      for (const room of b.roomsByFloor[f]) {
        if (b.index === 0 && f === 0 && room.slotIdx === 0) continue;
        addClassroomObstacles(list, bx, room.z, floorY, room.empty);
      }

      // Central East & West teacher offices (flanking skywalk breezeway; on 2F westOffice houses the 3 functional doors)
      const eoW = b.eastOffice[1] - b.eastOffice[0];
      if (eoW > 0.2) {
        pushLayered(list, bx, (b.eastOffice[0] + b.eastOffice[1]) * 0.5, wall * 2, eoW, minY, maxY, 'tb-office');
      }
      const woW = b.westOffice[1] - b.westOffice[0];
      if (woW > 0.2) {
        pushLayered(list, bx, (b.westOffice[0] + b.westOffice[1]) * 0.5, wall * 2, woW, minY, maxY, 'tb-office');
      }

      // 2F far-west pair of 1x standard teacher offices (directly west of Women's Restroom)
      if (f === 1) {
        for (const [oz0, oz1] of b.westOffices2F) {
          pushLayered(list, bx, (oz0 + oz1) * 0.5, wall * 2, oz1 - oz0, minY, maxY, 'tb-office-2f');
        }
      }

      // Real walk-in Men's (East) & Women's (West) Restrooms with 4 outer sinks & inner curtained doorway
      const menCurtainId = `${b.code}-${f + 1}F-men-curtain`;
      const womenCurtainId = `${b.code}-${f + 1}F-women-curtain`;
      const menMidZ = (b.mensRestroom[0] + b.mensRestroom[1]) * 0.5;
      const womenMidZ = (b.womensRestroom[0] + b.womensRestroom[1]) * 0.5;

      registerCurtain({
        id: menCurtainId,
        buildingIndex: b.index,
        floor: f,
        gender: 'men',
        x: bx + RESTROOM_CURTAIN_LOCAL_X,
        floorY,
        z: menMidZ,
        width: RESTROOM_DOOR_W,
        height: RESTROOM_DOOR_H,
      });
      registerCurtain({
        id: womenCurtainId,
        buildingIndex: b.index,
        floor: f,
        gender: 'women',
        x: bx + RESTROOM_CURTAIN_LOCAL_X,
        floorY,
        z: womenMidZ,
        width: RESTROOM_DOOR_W,
        height: RESTROOM_DOOR_H,
      });

      // Register South->North animated flush water channels (1 in Men's left + 2 in Women's left & right)
      registerTroughWater({ x: bx - 1.075, y: floorY + 0.095, z: menMidZ + 1.04, lengthX: 4.65, widthZ: 0.2 });
      registerTroughWater({ x: bx - 1.075, y: floorY + 0.095, z: womenMidZ + 1.04, lengthX: 4.65, widthZ: 0.2 });
      registerTroughWater({ x: bx - 1.075, y: floorY + 0.095, z: womenMidZ - 1.04, lengthX: 4.65, widthZ: 0.2 });

      addRestroomObstacles(list, bx, b.mensRestroom[0], b.mensRestroom[1], floorY, 'men', menCurtainId);
      addRestroomObstacles(list, bx, b.womensRestroom[0], b.womensRestroom[1], floorY, 'women', womenCurtainId);

      // South corridor chest-high parapet wall (extends east across eastCorner, split open at incoming south skywalk on T2–T5!)
      const railX = bx + parapet - 0.12;
      const cornerStartZ = b.eastCorner[0];
      if (southLink) {
        const eastSegLen = southLink.z0 - cornerStartZ;
        if (eastSegLen > 0.1) {
          pushLayered(list, railX, (cornerStartZ + southLink.z0) * 0.5, 0.24, eastSegLen, minY, maxY, 'tb-parapet');
        }
        const westSegLen = floorZWest - southLink.z1;
        if (westSegLen > 0.1) {
          pushLayered(list, railX, (southLink.z1 + floorZWest) * 0.5, 0.24, westSegLen, minY, maxY, 'tb-parapet');
        }
      } else {
        const spanLen = floorZWest - cornerStartZ;
        pushLayered(list, railX, (cornerStartZ + floorZWest) * 0.5, 0.24, spanLen, minY, maxY, 'tb-parapet');
      }

      // East narrow corner perimeter rails (east edge & north end of alcove east of East Stairwell, #028/#059)
      const cornerCenterX = bx + (EAST_CORNER_NORTH_X + parapet) * 0.5;
      const cornerDepthX = parapet - EAST_CORNER_NORTH_X;
      pushLayered(list, cornerCenterX, b.eastCorner[0] + 0.11, cornerDepthX, 0.24, minY, maxY, 'tb-east-corner-rail');
      pushLayered(
        list,
        bx + EAST_CORNER_NORTH_X + 0.11,
        (b.eastCorner[0] + b.eastCorner[1]) * 0.5,
        0.24,
        EAST_CORNER_W,
        minY,
        maxY,
        'tb-east-corner-north',
      );

      // West corridor end barrier:
      // - 1F: open at zWest1F with exterior steps down to west ground (#016)!
      // - 2F–3F: closed at zWest1F with waist-high end railing
      // - 4F: climbable window at zWestUpper onto 4F outdoor terrace!
      // - 5F: end rail at zWestUpper
      if (f === 1 || f === 2) {
        pushLayered(list, galleryX, b.zWest1F - 0.11, parapet - wall, 0.24, minY, maxY, 'tb-end-rail');
      } else if (f >= 3) {
        pushLayered(list, galleryX, b.zWestUpper - 0.11, parapet - wall, 0.26, minY, maxY, f === 3 ? 'tb-terrace-window-wall' : 'tb-end-rail');
      }

      // 4F Outdoor Terrace perimeter safety parapets (North, West, South edges around [zWestUpper, zWest1F])
      if (f === 3) {
        const tLen = b.terrace4F[1] - b.terrace4F[0];
        const tMid = (b.terrace4F[0] + b.terrace4F[1]) * 0.5;
        pushLayered(list, bx - wall + 0.12, tMid, 0.24, tLen, minY, maxY, 'tb-terrace-parapet');
        pushLayered(list, bx + parapet - 0.12, tMid, 0.24, tLen, minY, maxY, 'tb-terrace-parapet');
        pushLayered(list, bx + (parapet - wall) * 0.5, b.terrace4F[1] - 0.12, wall + parapet, 0.24, minY, maxY, 'tb-terrace-parapet');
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

    // Structural arcade columns along south parapet (5 floors up to zWestUpper; 3-story wing posts up to 3F top!)
    const postX = bx + parapet - 0.235;
    for (const pz of getArcadePostZs(b, false)) {
      if (southLink && pz > southLink.z0 + 0.2 && pz < southLink.z1 - 0.2) continue;
      pushLayered(list, postX, pz, 0.46, 0.45, -1.0, BUILDING_HEIGHT + 0.5, 'tb-arcade-post');
    }
    for (const pz of getArcadePostZs(b, true)) {
      pushLayered(list, postX, pz, 0.46, 0.45, -1.0, 3 * STOREY - 0.1, 'tb-arcade-post-wing');
    }

    buildingBuckets.push({
      minX: bx - wall - 3.5,
      maxX: bx + parapet + 3.5,
      minZ: b.eastCorner[0] - 3.5,
      maxZ: b.zWest1F + 3.5,
      obstacles: list,
    });
  }

  // 4 Five-Story Skywalks (narrowed side walls & railings on all 5 floors)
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

function getArcadePostZs(b: TeachingBuildingSpec, wing3StoryOnly: boolean): number[] {
  if (wing3StoryOnly) {
    return [b.zWestUpper + bay * 0.5, b.zWest1F - 0.22];
  }
  const endOfEastStair = b.zEast + stairWidth;
  const westStairStart = b.westStairZ - STAIR_HALF;
  const posts: number[] = [
    b.eastCorner[0] + 0.22,
    b.zEast,
    endOfEastStair,
    endOfEastStair + bay * 0.5,
    endOfEastStair + bay,
    endOfEastStair + bay * 1.5,
    endOfEastStair + bay * 2,
    (b.eastOffice[0] + b.eastOffice[1]) * 0.5,
    b.breezeway[0],
    b.breezeway[1],
    b.westOffice[1],
  ];
  for (let j = 1; j <= 4; j++) posts.push(b.westOffice[1] + bay * 0.5 * j);
  posts.push(
    b.mensRestroom[1],
    b.womensRestroom[1],
    b.womensRestroom[1] + bay * 0.5,
    westStairStart,
    b.zWestUpper - 0.22,
  );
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
 * their East & West 1F–5F dogleg staircases, 3-story west wing + 4F outdoor terraces,
 * east narrow corner alcoves, west end steps, or 4 five-story skywalks.
 * Returns null outside teaching buildings & skywalks so callers fall back to siteLevel(x, z).
 */
export function sampleBuildingFloorY(x: number, z: number, currentFootY: number): number | null {
  // 1. Check Teaching Buildings T1–T5
  for (const b of BUILDING_SPECS) {
    const lx = x - b.x;
    if (lx < -wall - 0.05 || lx > parapet + 0.05) continue;

    // West-end 3-step exterior stair (1F corridor down to grade, #016)
    if (z > b.zWest1F && z <= b.zWest1F + tread * 3 + 0.25 && lx >= wall - 0.05 && currentFootY < 1.2) {
      return stepLevel(z - b.zWest1F);
    }

    if (z < b.eastCorner[0] - 0.05 || z > b.zWest1F + 0.05) continue;

    // East narrow corner alcove east of East Stairwell (1F–5F, #028/#059)
    if (z < b.zEast) {
      if (lx < EAST_CORNER_NORTH_X - 0.05) return null;
      const floorIdx = T.MathUtils.clamp(Math.round(currentFootY / STOREY), 0, BUILDING_FLOORS - 1);
      return floorIdx === 0 ? galleryY : floorIdx * STOREY;
    }

    // West stepped-back 3-story wing & 4F outdoor terrace zone (z ∈ [zWestUpper, zWest1F]):
    // 1F–3F = enclosed wing + corridor; 4F = walkable open-air concrete terrace; 5F = open sky!
    if (z > b.zWestUpper + 0.04) {
      if (currentFootY >= 3 * STOREY - 1.8) return 3 * STOREY;
      if (currentFootY >= 2 * STOREY - 1.8) return 2 * STOREY;
      if (currentFootY >= STOREY - 1.8) return STOREY;
      return lx >= wall ? galleryY : 0;
    }

    // Inside East or West Stairwell (1F North Door entrance + 1F–5F flights)
    for (const stairZ of [b.eastStairZ, b.westStairZ]) {
      if (Math.abs(z - stairZ) <= STAIR_HALF + 0.02) {
        if (lx <= wall + 0.04 && lx >= stairFront - 0.18) {
          return sampleStairwellY(lx, z - stairZ, currentFootY);
        }
        // 1F north entrance recess outside stairFront sits flush on campus grade (-0.45)
        if (lx < stairFront - 0.18) {
          return grade;
        }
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
 * Returns floor-filtered teaching building / staircase / restroom / terrace / skywalk AABB obstacles
 * near (x, z, currentFootY). Dynamically skips lifted restroom curtains and unlocked 4F->5F gates.
 */
export function getBuildingObstacles(x: number, z: number, currentFootY: number): readonly BuildingObstacle[] {
  queryResultBuf.length = 0;
  const reach = 4.2;

  for (const bucket of buildingBuckets) {
    if (x < bucket.minX || x > bucket.maxX || z < bucket.minZ || z > bucket.maxZ) continue;
    for (const obs of bucket.obstacles) {
      if (currentFootY < obs.minY || currentFootY > obs.maxY) continue;
      if (obs.curtainId && isCurtainOpen(obs.curtainId)) continue;
      if (obs.floor5LockId && isFloor5LockUnlocked(obs.floor5LockId)) continue;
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
  sparseDesksBlue: T.BufferGeometry;
  sparseDesksFrame: T.BufferGeometry;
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
    [-halfL - wallThick, CLASSROOM_NORTH_WINDOWS[0].z0],
    [CLASSROOM_NORTH_WINDOWS[0].z1, CLASSROOM_NORTH_WINDOWS[1].z0],
    [CLASSROOM_NORTH_WINDOWS[1].z1, halfL + wallThick],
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

  // Two wide 3-pane exterior windows per classroom (#113)
  for (const win of CLASSROOM_NORTH_WINDOWS) {
    const bw = win.z1 - win.z0;
    const zMid = (win.z0 + win.z1) * 0.5;
    const fx = -halfW - wallThick * 0.52;
    const ft = 0.048;
    const fd = 0.07;
    // Stone sill + exterior drip hood
    trimBoxes.push({ x: -halfW - 0.05, y: ROOM.windowSill - 0.018, z: zMid, w: wallThick + 0.14, h: 0.038, d: bw + 0.08, color: 0xd8d3c8, roughness: 0.64, metalness: 0.03 });
    trimBoxes.push({ x: -halfW - wallThick - 0.13, y: ROOM.windowTop + 0.06, z: zMid, w: 0.28, h: 0.08, d: bw + 0.12, color: 0xe5dfd3, roughness: 0.88, metalness: 0.0 });
    // Outer aluminum frame + transom + 3-pane vertical mullions
    trimBoxes.push({ x: fx, y: ROOM.windowSill + ft * 0.5, z: zMid, w: fd, h: ft, d: bw, color: 0x7d848a, roughness: 0.38, metalness: 0.45 });
    trimBoxes.push({ x: fx, y: ROOM.windowTop - ft * 0.5, z: zMid, w: fd, h: ft, d: bw, color: 0x7d848a, roughness: 0.38, metalness: 0.45 });
    trimBoxes.push({ x: fx, y: winSpanMidY, z: win.z0 + ft * 0.5, w: fd, h: winSpanH, d: ft, color: 0x7d848a, roughness: 0.38, metalness: 0.45 });
    trimBoxes.push({ x: fx, y: winSpanMidY, z: win.z1 - ft * 0.5, w: fd, h: winSpanH, d: ft, color: 0x7d848a, roughness: 0.38, metalness: 0.45 });
    const transomY = 2.42;
    trimBoxes.push({ x: fx, y: transomY, z: zMid, w: fd, h: 0.044, d: bw - ft * 2, color: 0x7d848a, roughness: 0.38, metalness: 0.45 });
    for (let i = 1; i <= 2; i++) {
      trimBoxes.push({ x: fx, y: (transomY + ROOM.windowTop) * 0.5, z: win.z0 + (bw * i) / 3, w: 0.042, h: ROOM.windowTop - transomY - ft, d: 0.034, color: 0x7d848a, roughness: 0.38, metalness: 0.45 });
    }
    const lowerH = transomY - ROOM.windowSill - ft;
    const lowerMidY = (ROOM.windowSill + transomY) * 0.5;
    for (const frac of [1 / 3, 2 / 3]) {
      trimBoxes.push({ x: fx, y: lowerMidY, z: win.z0 + bw * frac, w: 0.036, h: lowerH, d: 0.034, color: 0x757c82, roughness: 0.36, metalness: 0.42 });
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
  trimBoxes.push({ x: xCorr, y: CORRIDOR_WINDOW.y0 - 0.016, z: cwMid, w: wallThick + 0.06, h: 0.034, d: cwLen + 0.04, color: 0xd8d3c8, roughness: 0.64, metalness: 0.03 });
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

  // 4b. Sparse Desks for Empty Classrooms (3 spare desks pushed against the back wall so empty rooms feel unmistakably stark & spacious!)
  const sparseBlueBoxes: BoxSpec[] = [];
  const sparseFrameBoxes: BoxSpec[] = [];
  for (const [sx, sz, sry] of [
    [-2.55, 3.85, 0.06],
    [-1.92, 3.88, -0.04],
    [1.85, 3.9, 0.14],
  ] as const) {
    sparseBlueBoxes.push({ x: sx, y: deskH - 0.02, z: sz, w: deskW, h: 0.043, d: deskD, ry: sry });
    sparseFrameBoxes.push({ x: sx, y: deskH - 0.108, z: sz, w: deskW - 0.043, h: 0.146, d: deskD - 0.053, ry: sry, color: 0xd6d6cf, roughness: 0.66, metalness: 0.08 });
    for (const k of [-1, 1]) {
      sparseFrameBoxes.push({ x: sx + 0.223 * k, y: 0.301, z: sz, w: 0.033, h: 0.603, d: 0.142, ry: sry, color: 0x737879, roughness: 0.32, metalness: 0.46 });
      sparseFrameBoxes.push({ x: sx + 0.223 * k, y: 0.027, z: sz, w: 0.044, h: 0.05, d: 0.41, ry: sry, color: 0x615e59, roughness: 0.73, metalness: 0.1 });
    }
  }

  // 5. Swung-Open Blue Solid Enamel Doors + Blue Jamb Casings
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
    sparseDesksBlue: mergeBoxes(sparseBlueBoxes),
    sparseDesksFrame: mergeBoxes(sparseFrameBoxes, true),
    openDoorLeaves: mergeBoxes(doorLeafBoxes),
    openDoorCasings: mergeBoxes(doorCasingBoxes, true),
  };
}

interface CanonicalRestroomGeos {
  floor: T.BufferGeometry;
  plaster: T.BufferGeometry;
  tile: T.BufferGeometry;
  trim: T.BufferGeometry;
  tubes: T.BufferGeometry;
}

/**
 * Canonical Walk-In Chinese High School Restroom Geometry (instanced 25x for Men's & 25x for Women's).
 * Local space: x ∈ [-wall, +wall] (-X = North vent wall, +X = South 2-door-wide square curtained entrance),
 * z ∈ [-RESTROOM_W/2, +RESTROOM_W/2] (-Z = East / player's RIGHT when entering, +Z = West / player's LEFT).
 * - Men's: LEFT (+Z) = 5-stall doorless N-S tiled flushing trough squat bank; RIGHT (-Z) = ceramic urinal trough.
 * - Women's: BOTH LEFT (+Z) & RIGHT (-Z) = 5-stall doorless N-S tiled flushing trough squat banks.
 */
function createCanonicalRestroomGeos(gender: 'men' | 'women'): CanonicalRestroomGeos {
  const { halfW, height, wallThick } = ROOM;
  const halfZ = RESTROOM_W * 0.5;
  const innerZ = halfZ - 0.14;
  const halfOuter = RESTROOM_OUTER_W * 0.5;
  const halfDoor = RESTROOM_DOOR_W * 0.5;

  const floor = mergeBoxes([{ x: 0, y: -0.03, z: 0, w: wall * 2, h: 0.06, d: RESTROOM_W }]);
  const plasterBoxes: BoxSpec[] = [];
  const tileBoxes: BoxSpec[] = [];
  const trimBoxes: BoxSpec[] = [];
  const tubeBoxes: BoxSpec[] = [];

  // Ceiling slab flush beneath upper floor
  plasterBoxes.push({ x: 0, y: height + 0.06, z: 0, w: wall * 2, h: 0.12, d: RESTROOM_W });

  // East & West side walls + ceramic tile wainscot (1.65m tall in wet restrooms!)
  const wetTileH = 1.65;
  for (const s of [-1, 1] as const) {
    plasterBoxes.push({ x: 0, y: height * 0.5, z: s * (halfZ - 0.07), w: wall * 2, h: height, d: 0.14 });
    tileBoxes.push({ x: 0, y: wetTileH * 0.5, z: s * (innerZ - 0.008), w: ROOM.width, h: wetTileH, d: 0.016 });
    trimBoxes.push({ x: 0, y: wetTileH + 0.016, z: s * (innerZ - 0.012), w: ROOM.width, h: 0.032, d: 0.024, color: 0xe4e0d5, roughness: 0.35, metalness: 0.04 });
  }

  // North exterior wall (x = -wall) with 2 high frosted vent windows
  const xNorth = -halfW - wallThick * 0.5;
  plasterBoxes.push({ x: xNorth, y: 1.1, z: 0, w: wallThick, h: 2.2, d: RESTROOM_W });
  plasterBoxes.push({ x: xNorth, y: 3.3, z: 0, w: wallThick, h: 0.6, d: RESTROOM_W });
  plasterBoxes.push({ x: xNorth, y: 2.6, z: 0, w: wallThick, h: 0.8, d: 0.42 });
  plasterBoxes.push({ x: xNorth, y: 2.6, z: -halfZ + 0.25, w: wallThick, h: 0.8, d: 0.5 });
  plasterBoxes.push({ x: xNorth, y: 2.6, z: halfZ - 0.25, w: wallThick, h: 0.8, d: 0.5 });
  tileBoxes.push({ x: -halfW + 0.01, y: wetTileH * 0.5, z: 0, w: 0.018, h: wetTileH, d: innerZ * 2 });
  for (const wz of [-0.74, 0.74]) {
    trimBoxes.push({ x: xNorth, y: 2.6, z: wz, w: 0.06, h: 0.78, d: 0.98, color: 0xc8d4db, roughness: 0.42, metalness: 0.16 });
    trimBoxes.push({ x: xNorth, y: 2.21, z: wz, w: 0.26, h: 0.04, d: 1.04, color: 0xd8d3c8, roughness: 0.55, metalness: 0.04 });
  }

  // 1. South corridor wall (x = +halfW) with WIDE OPEN ARCHWAY into the outer washbasin alcove (#024!)
  const xCorr = halfW + wallThick * 0.5;
  const outerPierW = halfZ - halfOuter;
  for (const s of [-1, 1] as const) {
    const pz = s * (halfOuter + outerPierW * 0.5);
    plasterBoxes.push({ x: xCorr, y: height * 0.5, z: pz, w: wallThick, h: height, d: outerPierW });
    tileBoxes.push({ x: halfW - 0.01, y: wetTileH * 0.5, z: pz, w: 0.018, h: wetTileH, d: outerPierW });
    tileBoxes.push({ x: halfW + wallThick + 0.01, y: ROOM.wainscotH * 0.5, z: pz, w: 0.016, h: ROOM.wainscotH, d: outerPierW });
  }
  const outerLintelH = height - RESTROOM_OUTER_H;
  plasterBoxes.push({ x: xCorr, y: RESTROOM_OUTER_H + outerLintelH * 0.5, z: 0, w: wallThick, h: outerLintelH, d: RESTROOM_OUTER_W });
  trimBoxes.push({ x: xCorr, y: RESTROOM_OUTER_H + 0.018, z: 0, w: wallThick + 0.03, h: 0.036, d: RESTROOM_OUTER_W + 0.04, color: 0xd4d1c8, roughness: 0.62, metalness: 0.04 });

  // 2. Outer Washbasin Alcove (OUTSIDE the curtain! Symmetrical 2 basins per side = 4 washbasins total, #024)
  for (const s of [-1, 1] as const) {
    const counterZ = s * (innerZ - 0.24);
    // Tiled support legs & dark-granite vanity slab
    tileBoxes.push({ x: 1.98, y: 0.39, z: counterZ, w: 0.08, h: 0.78, d: 0.44 });
    tileBoxes.push({ x: 3.38, y: 0.39, z: counterZ, w: 0.08, h: 0.78, d: 0.44 });
    trimBoxes.push({ x: 2.68, y: 0.8, z: counterZ, w: 1.5, h: 0.055, d: 0.48, color: 0x7a7b78, roughness: 0.42, metalness: 0.06 });
    // Mirror strip above the 2 washbasins
    trimBoxes.push({ x: 2.68, y: 1.38, z: s * (innerZ - 0.024), w: 1.36, h: 0.56, d: 0.02, color: 0xc8d4dd, roughness: 0.14, metalness: 0.72 });
    for (const bxSink of [2.3, 3.06]) {
      // Ceramic oval/rect sink rim + basin recess + chrome faucet + drain trap
      trimBoxes.push({ x: bxSink, y: 0.84, z: counterZ, w: 0.46, h: 0.036, d: 0.36, color: 0xf4f5f2, roughness: 0.24, metalness: 0.04 });
      trimBoxes.push({ x: bxSink, y: 0.858, z: counterZ, w: 0.36, h: 0.012, d: 0.26, color: 0xd9dfe2, roughness: 0.28, metalness: 0.06 });
      trimBoxes.push({ x: bxSink, y: 0.94, z: s * (innerZ - 0.08), w: 0.034, h: 0.15, d: 0.034, color: 0xc8ced2, roughness: 0.22, metalness: 0.88 });
      trimBoxes.push({ x: bxSink, y: 1.0, z: s * (innerZ - 0.14), w: 0.03, h: 0.03, d: 0.12, color: 0xc8ced2, roughness: 0.22, metalness: 0.88 });
      trimBoxes.push({ x: bxSink, y: 0.58, z: counterZ, w: 0.042, h: 0.38, d: 0.042, color: 0xb6bcc2, roughness: 0.32, metalness: 0.72 });
    }
  }

  // 3. Inner Partition Wall (x = RESTROOM_CURTAIN_LOCAL_X) with SLIGHTLY NARROWER CURTAINED DOORWAY (1.72m x 2.15m)
  const innerPierW = halfZ - halfDoor;
  for (const s of [-1, 1] as const) {
    const pz = s * (halfDoor + innerPierW * 0.5);
    plasterBoxes.push({ x: RESTROOM_CURTAIN_LOCAL_X, y: height * 0.5, z: pz, w: 0.2, h: height, d: innerPierW });
    tileBoxes.push({ x: RESTROOM_CURTAIN_LOCAL_X + 0.108, y: wetTileH * 0.5, z: pz, w: 0.016, h: wetTileH, d: innerPierW });
    tileBoxes.push({ x: RESTROOM_CURTAIN_LOCAL_X - 0.108, y: wetTileH * 0.5, z: pz, w: 0.016, h: wetTileH, d: innerPierW });
  }
  const innerLintelH = height - RESTROOM_DOOR_H;
  plasterBoxes.push({ x: RESTROOM_CURTAIN_LOCAL_X, y: RESTROOM_DOOR_H + innerLintelH * 0.5, z: 0, w: 0.2, h: innerLintelH, d: RESTROOM_DOOR_W });
  trimBoxes.push({ x: RESTROOM_CURTAIN_LOCAL_X, y: RESTROOM_DOOR_H + 0.018, z: 0, w: 0.23, h: 0.036, d: RESTROOM_DOOR_W + 0.04, color: 0xd4d1c8, roughness: 0.62, metalness: 0.04 });
  for (const s of [-1, 1] as const) {
    trimBoxes.push({ x: RESTROOM_CURTAIN_LOCAL_X, y: RESTROOM_DOOR_H * 0.5, z: s * (halfDoor - 0.018), w: 0.23, h: RESTROOM_DOOR_H, d: 0.036, color: 0xd4d1c8, roughness: 0.62, metalness: 0.04 });
  }

  // Ceiling fluorescent light banks (one in wash alcove, one in stall interior)
  for (const lx of [-0.95, 2.68]) {
    trimBoxes.push({ x: lx, y: 3.46, z: 0, w: 1.08, h: 0.045, d: 0.16, color: 0xe8e7e2, roughness: 0.42, metalness: 0.18 });
    tubeBoxes.push({ x: lx, y: 3.42, z: -0.04, w: 1.02, h: 0.035, d: 0.04 });
    tubeBoxes.push({ x: lx, y: 3.42, z: 0.04, w: 1.02, h: 0.035, d: 0.04 });
  }

  // Helper: 5-Stall Doorless North-South Flushing Trough Squat Bank (north of curtain; NO sink inside!)
  const addSquatBank = (sideSign: -1 | 1) => {
    const bankX0 = -3.45; // North drain end
    const bankX1 = 1.3;   // South cistern inlet end (cleanly north of inner curtain wall)
    const bankLen = bankX1 - bankX0; // 4.75m => 5 stalls × 0.95m each
    const bankMidX = (bankX0 + bankX1) * 0.5;
    const troughZ = sideSign * 1.04;
    const troughHalfW = 0.13;
    const innerEdgeZ = sideSign * 0.54;
    const outerWallZ = sideSign * innerZ;

    // Raised concrete/ceramic tiled squat platform flanking the continuous N-S recessed flushing trough
    const innerDeckW = Math.abs(troughZ - sideSign * troughHalfW - innerEdgeZ);
    const innerDeckZ = (innerEdgeZ + (troughZ - sideSign * troughHalfW)) * 0.5;
    const outerDeckW = Math.abs(outerWallZ - (troughZ + sideSign * troughHalfW));
    const outerDeckZ = (outerWallZ + (troughZ + sideSign * troughHalfW)) * 0.5;
    tileBoxes.push({ x: bankMidX, y: 0.11, z: innerDeckZ, w: bankLen, h: 0.22, d: innerDeckW });
    tileBoxes.push({ x: bankMidX, y: 0.11, z: outerDeckZ, w: bankLen, h: 0.22, d: outerDeckW });
    trimBoxes.push({ x: bankMidX, y: 0.045, z: troughZ, w: bankLen, h: 0.05, d: troughHalfW * 2 + 0.04, color: 0xe6ecee, roughness: 0.24, metalness: 0.06 });
    trimBoxes.push({ x: bankMidX, y: 0.225, z: innerEdgeZ, w: bankLen, h: 0.025, d: 0.05, color: 0xbcb8ae, roughness: 0.55, metalness: 0.05 });

    const stallStep = bankLen / 5;
    for (let i = 0; i < 5; i++) {
      const stallX = bankX0 + (i + 0.5) * stallStep;
      trimBoxes.push({ x: stallX, y: 0.228, z: troughZ - 0.19, w: 0.32, h: 0.018, d: 0.14, color: 0xf4f4f0, roughness: 0.36, metalness: 0.04 });
      trimBoxes.push({ x: stallX, y: 0.228, z: troughZ + 0.19, w: 0.32, h: 0.018, d: 0.14, color: 0xf4f4f0, roughness: 0.36, metalness: 0.04 });
      if (i < 4) {
        const divX = bankX0 + (i + 1) * stallStep;
        const divW = Math.abs(outerWallZ - innerEdgeZ);
        const divZ = (outerWallZ + innerEdgeZ) * 0.5;
        tileBoxes.push({ x: divX, y: 0.22 + 0.54, z: divZ, w: 0.095, h: 1.08, d: divW });
        trimBoxes.push({ x: divX, y: 0.22 + 1.095, z: divZ, w: 0.115, h: 0.032, d: divW + 0.02, color: 0xdedad0, roughness: 0.45, metalness: 0.04 });
      }
    }
    const divW = Math.abs(outerWallZ - innerEdgeZ);
    const divZ = (outerWallZ + innerEdgeZ) * 0.5;
    tileBoxes.push({ x: bankX1 + 0.05, y: 0.72, z: divZ, w: 0.1, h: 1.44, d: divW });

    // South-end overhead automatic flush cistern tank + vertical downpipe flushing South (+X) -> North (-X)!
    trimBoxes.push({ x: bankX1 + 0.14, y: 2.28, z: troughZ, w: 0.3, h: 0.44, d: 0.42, color: 0xe4e8ec, roughness: 0.32, metalness: 0.12 });
    trimBoxes.push({ x: bankX1 + 0.06, y: 1.18, z: troughZ, w: 0.055, h: 2.02, d: 0.055, color: 0x9aa2a8, roughness: 0.34, metalness: 0.72 });
    // North-end cast-iron floor drain grate at bottom of channel
    trimBoxes.push({ x: bankX0 + 0.08, y: 0.075, z: troughZ, w: 0.18, h: 0.02, d: 0.22, color: 0x454a4d, roughness: 0.62, metalness: 0.55 });
  };

  // Left side (+Z when walking in North): ALWAYS 5-stall doorless N-S squat bank
  addSquatBank(1);

  if (gender === 'men') {
    // Right side (-Z when walking in North): Continuous white ceramic urinal trough (小便槽)
    const uX0 = -3.15;
    const uX1 = 1.25;
    const uLen = uX1 - uX0;
    const uMidX = (uX0 + uX1) * 0.5;
    tileBoxes.push({ x: uMidX, y: 0.88, z: -innerZ + 0.11, w: uLen, h: 1.38, d: 0.2 });
    trimBoxes.push({ x: uMidX, y: 0.08, z: -innerZ + 0.34, w: uLen, h: 0.16, d: 0.34, color: 0xeef1f2, roughness: 0.22, metalness: 0.08 });
    trimBoxes.push({ x: uMidX, y: 0.07, z: -innerZ + 0.58, w: uLen, h: 0.14, d: 0.16, color: 0xc8c5bc, roughness: 0.58, metalness: 0.05 });
    tileBoxes.push({ x: uX1 + 0.05, y: 0.78, z: -innerZ + 0.34, w: 0.1, h: 1.56, d: 0.68 });
    trimBoxes.push({ x: uMidX, y: 1.48, z: -innerZ + 0.23, w: uLen - 0.16, h: 0.032, d: 0.032, color: 0xc2c8cc, roughness: 0.28, metalness: 0.82 });
    trimBoxes.push({ x: uX1 - 0.04, y: 1.18, z: -innerZ + 0.23, w: 0.032, h: 0.64, d: 0.032, color: 0xc2c8cc, roughness: 0.28, metalness: 0.82 });
  } else {
    // Women's Right side (-Z): second 5-stall doorless N-S squat bank!
    addSquatBank(-1);
  }

  return {
    floor,
    plaster: mergeBoxes(plasterBoxes),
    tile: mergeBoxes(tileBoxes),
    trim: mergeBoxes(trimBoxes, true),
    tubes: mergeBoxes(tubeBoxes),
  };
}

function makeRestroomGenderSignTex(label: '男' | '女'): T.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = label === '男' ? '#15529e' : '#9c3658';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#eef3fa';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 66px "PingFang SC","Microsoft YaHei",sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label === '男' ? '男 厕' : '女 厕', 128, 66);
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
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
  glass: T.MeshPhysicalMaterial;
  whiteTile: T.MeshStandardMaterial;
  officeFloor: T.MeshStandardMaterial;
  officeDeskWood: T.MeshStandardMaterial;
  darkDoor: T.MeshStandardMaterial;
  frameBlue: T.MeshStandardMaterial;
  enamelBlue: T.MeshPhysicalMaterial;
  lampGlow: T.MeshStandardMaterial;
  exitGreen: T.MeshStandardMaterial;
  officeSign: T.MeshStandardMaterial;
  menSign: T.MeshStandardMaterial;
  womenSign: T.MeshStandardMaterial;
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

  // 1F approach landing + 2-step north entrance (entranceZ half) + ground apron out to -wall
  addDeck(g, mats.corridorFloor, landingCenterX, sc, approach, stairWidth);
  addDeck(g, mats.corridorFloor, start - tread * 0.5, entranceZ, tread, half, entranceLevel(landingX - tread * 0.5));
  addDeck(g, mats.corridorFloor, (front + start - tread) * 0.5, entranceZ, landingX - tread - stairFront, half, grade);
  addDeck(g, mats.corridorFloor, (bx - wall + front) * 0.5, entranceZ, front - (bx - wall), half, grade);
  for (const x of [start, start - tread]) {
    const lvl = entranceLevel(x - bx + 0.02);
    addBox(g, mats.stone, x + 0.029, lvl + 0.001, entranceZ, 0.058, 0.007, half - 0.08);
    addBox(g, mats.cementEdge, x - 0.006, lvl - 0.108, entranceZ, 0.013, 0.209, half - 0.02);
  }
  addDeck(g, mats.corridorFloor, (front + start) * 0.5, climbZ, start - front, half, grade);

  // 1F north entrance frame trim (entranceZ half, #121 North Door)
  addBox(g, mats.mullion, front + 0.06, (grade + STAIR_MID_H) * 0.5, sc - half + 0.19, 0.1, STAIR_MID_H - grade, 0.07);
  addBox(g, mats.mullion, front + 0.06, (grade + STAIR_MID_H) * 0.5, sc - 0.04, 0.1, STAIR_MID_H - grade, 0.07);
  addBox(g, mats.mullion, front + 0.06, STAIR_MID_H - 0.035, entranceZ, 0.1, 0.07, half - 0.18);

  // Under-stair neat recessed screen wall on north face of climb half (1F ground level only)
  addBox(g, mats.facade, front + 0.096, (grade + STAIR_MID_H) * 0.5, climbZ, 0.19, STAIR_MID_H - grade, half);

  // 1F stairwell south window (on east/entrance half of x = wallX, leaving 3.02m portal open to corridor, #058)
  const swLen = 1.7;
  const swZ = sc - half + swLen * 0.5;
  const swX = wallX - 0.11;
  addBox(g, mats.facade, swX, 0.475, swZ, 0.2, 0.95, swLen);
  addBox(g, mats.whiteTile, swX - 0.108, 0.475, swZ, 0.016, 0.95, swLen);
  addBox(g, mats.whiteTile, swX + 0.108, 0.475, swZ, 0.016, 0.95, swLen);
  addBox(g, mats.facade, swX, (2.52 + STOREY) * 0.5, swZ, 0.2, STOREY - 2.52, swLen);
  addBox(g, mats.stone, swX, 0.96, swZ, 0.26, 0.04, swLen + 0.04);
  addBox(g, mats.mullion, swX, 2.5, swZ, 0.06, 0.04, swLen);
  for (const wz of [sc - half + 0.03, swZ, sc - half + swLen - 0.03]) {
    addBox(g, mats.mullion, swX, 1.74, wz, 0.06, 1.54, 0.045);
  }
  const swGlass = addBox(g, mats.glass, swX, 1.74, swZ, 0.01, 1.5, swLen - 0.08);
  swGlass.castShadow = false;
  swGlass.receiveShadow = false;

  // Stairwell flank walls:
  // - East stairwell: solid east flank wall separating East Narrow Corner (#028/#058), tiled on east face!
  // - West stairwell: west flank wall above 3F (4F–5F) facing the 4F outdoor terrace!
  if (isEast) {
    const flankZ = sc - half + 0.094;
    addBox(g, mats.facade, (front + wallX) * 0.5, (BUILDING_HEIGHT + grade) * 0.5, flankZ, wallX - front, BUILDING_HEIGHT - grade, 0.188);
    addBox(g, mats.dampBase, (front + wallX) * 0.5, grade + 0.52, flankZ, wallX - front + 0.02, 1.04, 0.22);
    for (let fi = 0; fi < BUILDING_FLOORS; fi++) {
      addBox(g, mats.whiteTile, (front + wallX) * 0.5, fi * STOREY + 0.6, sc - half - 0.008, wallX - front, 1.2, 0.016);
    }
    addBox(g, mats.stone, bx, grade * 0.5, sc + half - 0.018, wall * 2, -grade, 0.036);
  } else {
    const westFlankZ = sc + half - 0.094;
    addBox(
      g,
      mats.facade,
      (front + wallX) * 0.5,
      3 * STOREY + STOREY,
      westFlankZ,
      wallX - front,
      STOREY * 2,
      0.188,
    );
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

    // North stairwell wall + glazing on 2F–5F (both East & West stairwells show clear stairwell windows!)
    if (i > 0) {
      addBox(g, mats.facade, front + 0.096, level + 1.88, sc, 0.192, STOREY, stairWidth);
      addFacadePane(g, mats, front, level + 1.64, sc, 3.78, -1, !isEast || bx === 0);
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
    const signMat = new T.MeshStandardMaterial({ map: signTex, bumpMap: signTex, bumpScale: 0.014, metalness: 0.08, roughness: 0.74 });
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
  const westStairStart = b.westStairZ - STAIR_HALF;
  const southLink = b.southLinkIdx !== null ? SKYWALK_SPECS[b.southLinkIdx] : null;
  const isHero = b.index === 0;
  const upperLen = b.zWestUpper - b.eastCorner[0];
  const upperCenterZ = (b.eastCorner[0] + b.zWestUpper) * 0.5;
  const wingLen = b.zWest1F - b.eastCorner[0];
  const wingCenterZ = (b.eastCorner[0] + b.zWest1F) * 0.5;
  const cornerCenterX = bx + (EAST_CORNER_NORTH_X + parapet) * 0.5;
  const cornerDepthX = parapet - EAST_CORNER_NORTH_X;
  const cornerAlcoveX = bx + (EAST_CORNER_NORTH_X + wall) * 0.5;
  const cornerAlcoveW = wall - EAST_CORNER_NORTH_X;
  const cornerMidZ = (b.eastCorner[0] + b.eastCorner[1]) * 0.5;

  // 1F Ground Decks & Damp Concrete Base Skirt (extends east into eastCorner, split cleanly around East & West stairwells & breezeway!)
  addDeck(g, mats.corridorFloor, galleryX, wingCenterZ, corrW, wingLen);
  addDeck(g, mats.corridorFloor, cornerAlcoveX, cornerMidZ, cornerAlcoveW, EAST_CORNER_W);
  const northSolidSpans: readonly [number, number][] = [
    [endOfEastStair, b.breezeway[0]],
    [b.breezeway[1], westStairStart],
    [b.zWestUpper, b.zWest1F],
  ];
  for (const [z0, z1] of northSolidSpans) {
    if (z1 - z0 <= 0.1) continue;
    const zm = (z0 + z1) * 0.5;
    addDeck(g, mats.dampBase, bx, zm, wall * 2, z1 - z0, -0.06);
    addBox(g, mats.dampBase, bx - wall - 0.04, grade + 0.52, zm, 0.09, 1.04, z1 - z0);
  }
  // Damp concrete outer apron on south corridor edge (starts from eastCorner[0], split at incoming south skywalk on T2–T5!)
  if (southLink) {
    const eastLen = southLink.z0 - b.eastCorner[0];
    if (eastLen > 0.1) {
      addBox(g, mats.dampBase, bx + parapet + 0.03, grade + 0.46, (b.eastCorner[0] + southLink.z0) * 0.5, 0.08, 0.92, eastLen);
    }
    const westLen = b.zWest1F - southLink.z1;
    if (westLen > 0.1) {
      addBox(g, mats.dampBase, bx + parapet + 0.03, grade + 0.46, (southLink.z1 + b.zWest1F) * 0.5, 0.08, 0.92, westLen);
    }
  } else {
    addBox(g, mats.dampBase, bx + parapet + 0.03, grade + 0.46, wingCenterZ, 0.08, 0.92, wingLen);
  }
  // Breezeway 1F floor deck
  const bwLen = b.breezeway[1] - b.breezeway[0];
  const bwMid = (b.breezeway[0] + b.breezeway[1]) * 0.5;
  addDeck(g, mats.skywalkFloor, bx, bwMid, wall * 2, bwLen, galleryY);
  for (const side of [-1, 1]) {
    addBox(g, mats.stone, bx, 0.084, bwMid + side * (bwLen * 0.5 - 0.03), wall * 2, 0.169, 0.064);
    addBox(g, mats.trim, bx, 1.221, bwMid + side * (bwLen * 0.5 - 0.03), wall * 2, 0.046, 0.069);
  }

  // East & West 1F–5F Dogleg Staircases (West stairwell adds real 1F North Door + 2F–5F stairwell windows, #121!)
  const eastSign = b.index === 0 ? tex.campusSigns[0] : makeBuildingSignTex(b.name);
  buildStairwell(g, bx, b.eastStairZ, mats, true, eastSign);
  buildStairwell(g, bx, b.westStairZ, mats, false, null);

  // Structural Arcade Columns along South Parapet (5 floors up to zWestUpper; 3-story wing posts up to 3F top!)
  const postZs = getArcadePostZs(b, false);
  for (const pz of postZs) {
    if (southLink && pz > southLink.z0 + 0.2 && pz < southLink.z1 - 0.2) continue;
    addBox(g, mats.facade, bx + parapet - 0.235, BUILDING_HEIGHT * 0.5, pz, 0.461, BUILDING_HEIGHT, 0.448);
    addBox(g, mats.dampBase, bx + parapet - 0.235, 0.42, pz, 0.485, 0.86, 0.472);
  }
  for (const pz of getArcadePostZs(b, true)) {
    addBox(g, mats.facade, bx + parapet - 0.235, 3 * STOREY * 0.5, pz, 0.461, 3 * STOREY, 0.448);
    addBox(g, mats.dampBase, bx + parapet - 0.235, 0.42, pz, 0.485, 0.86, 0.472);
  }
  // East narrow corner structural columns (#028)
  for (const cx of [bx + EAST_CORNER_NORTH_X + 0.22, bx + wall - 0.22]) {
    addBox(g, mats.facade, cx, BUILDING_HEIGHT * 0.5, b.eastCorner[0] + 0.22, 0.44, BUILDING_HEIGHT, 0.44);
    addBox(g, mats.dampBase, cx, 0.42, b.eastCorner[0] + 0.22, 0.465, 0.86, 0.465);
  }

  const placeOfficeDoor = (y: number, z: number, side: number, signMat: T.Material) => {
    const wx = bx + wall;
    addBox(g, mats.frameBlue, wx + 0.024, y + 1.114, z, 0.064, 2.228, 1.147);
    addBox(g, mats.enamelBlue, wx + 0.071, y + 1.088, z, 0.042, 2.147, 1.01);
    addBox(g, mats.darkGlass, wx + 0.076, y + 2.481, z, 0.039, 0.423, 1.01);
    addBox(g, mats.trim, wx + 0.119, y + 0.969, z + side * 0.341, 0.091, 0.036, 0.19);
    addBox(g, signMat, wx + 0.112, y + 1.546, z, 0.022, 0.178, 0.456);
  };

  // All 5 Floors: 1F–3F full 90m wing + East Corner; 4F–5F stepped back with 4F Outdoor Terrace!
  for (let f = 0; f < BUILDING_FLOORS; f++) {
    const y = f * STOREY;
    const floorZWest = f <= 2 ? b.zWest1F : b.zWestUpper;
    const floorLen = floorZWest - b.eastCorner[0];
    const floorCenterZ = (b.eastCorner[0] + floorZWest) * 0.5;
    const bodyLen = floorZWest - b.zEast;
    const bodyCenterZ = (b.zEast + floorZWest) * 0.5;

    // Upper floor walkable corridor slab (2F–3F full wing, 4F–5F up to zWestUpper) + East Corner alcove + 5F roof
    if (f > 0) {
      addBox(g, mats.corridorFloor, galleryX, y - 0.094, floorCenterZ, corrW + 0.16, 0.188, floorLen + 0.12);
      addBox(g, mats.corridorFloor, cornerAlcoveX, y - 0.094, cornerMidZ, cornerAlcoveW + 0.12, 0.188, EAST_CORNER_W + 0.08);
      addBox(g, mats.skywalkFloor, bx, y - 0.094, bwMid, wall * 2 + 0.1, 0.188, bwLen);
    }
    if (f === BUILDING_FLOORS - 1) {
      addBox(g, mats.cement, galleryX, y + STOREY - 0.094, upperCenterZ, corrW + 0.18, 0.19, upperLen + 0.14);
      addBox(g, mats.cement, cornerAlcoveX, y + STOREY - 0.094, cornerMidZ, cornerAlcoveW + 0.14, 0.19, EAST_CORNER_W + 0.1);
      addBox(g, mats.cement, bx, y + STOREY - 0.094, bwMid, wall * 2 + 0.1, 0.19, bwLen);
    }

    // Horizontal spandrel & slab edge bands (1F–3F full 90m; 4F–5F run to zWestUpper, skipping West Stairwell recess!)
    addBox(g, mats.facade, bx + parapet - 0.17, y + STOREY - 0.274, floorCenterZ, 0.412, 0.554, floorLen);
    addBox(g, mats.facade, bx - wall, y + STOREY - 0.159, (endOfEastStair + westStairStart) * 0.5, 0.244, 0.318, westStairStart - endOfEastStair);
    if (f <= 2) {
      addBox(g, mats.facade, bx - wall, y + STOREY - 0.159, (b.zWestUpper + b.zWest1F) * 0.5, 0.244, 0.318, b.zWest1F - b.zWestUpper);
    }
    addBox(g, mats.facade, bx + wall, y + STOREY - 0.266, bodyCenterZ, 0.213, 0.531, bodyLen);
    for (const endZ of [b.eastCorner[0] + 0.13, floorZWest - 0.13]) {
      addBox(g, mats.facade, galleryX, y + STOREY - 0.26, endZ, corrW, 0.52, 0.28);
    }

    // South corridor chest-high parapet railing (starts from eastCorner[0], split at incoming south skywalk on T2–T5!)
    const railX = bx + parapet - 0.12;
    const railDetail = isHero || f === 0;
    if (southLink) {
      const eastLen = southLink.z0 - b.eastCorner[0];
      if (eastLen > 0.2) addRail(g, mats, mats.facade, railX, y, (b.eastCorner[0] + southLink.z0) * 0.5, eastLen, 'z', railDetail);
      const westLen = floorZWest - southLink.z1;
      if (westLen > 0.2) addRail(g, mats, mats.facade, railX, y, (southLink.z1 + floorZWest) * 0.5, westLen, 'z', railDetail);
    } else {
      addRail(g, mats, mats.facade, railX, y, floorCenterZ, floorLen, 'z', railDetail);
    }

    // East narrow corner perimeter railings & white tile wainscot (#028/#059)
    addRail(g, mats, mats.facade, cornerCenterX, y, b.eastCorner[0] + 0.109, cornerDepthX, 'x', railDetail);
    addRail(g, mats, mats.facade, bx + EAST_CORNER_NORTH_X + 0.109, y, cornerMidZ, EAST_CORNER_W, 'z', railDetail);

    // West end closure across 1F–5F:
    // - 1F: Open west exit portal + glowing green exit sign (#016)
    // - 2F–3F: Waist-high end rail at zWest1F
    // - 4F: Solid west corridor wall containing the CLIMBABLE WINDOW onto the 4F outdoor concrete terrace (#113/#121)!
    // - 5F: Stepped-back end railing at zWestUpper
    if (f === 0) {
      const exitZ = b.zWest1F - 0.11;
      addBox(g, mats.facade, bx + wall + 0.11, y + STOREY * 0.5, exitZ, 0.22, STOREY, 0.24);
      addBox(g, mats.facade, bx + parapet - 0.11, y + STOREY * 0.5, exitZ, 0.22, STOREY, 0.24);
      addBox(g, mats.facade, galleryX, y + 3.16, exitZ, corrW, 1.24, 0.24);
      addBox(g, mats.mullion, galleryX, y + 2.48, exitZ, 0.44, 0.18, 0.07);
      addBox(g, mats.exitGreen, galleryX, y + 2.48, exitZ + 0.04, 0.36, 0.12, 0.015);
    } else if (f === 1 || f === 2) {
      addRail(g, mats, mats.facade, galleryX, y, b.zWest1F - 0.104, corrW, 'x', railDetail);
    } else if (f === 3) {
      const wz = b.zWestUpper - 0.1;
      const winBot = y + 0.9;
      const winTop = y + 2.48;
      const winHalfW = 1.15;
      addBox(g, mats.facade, galleryX, y + 0.45, wz, corrW, 0.9, 0.22);
      addBox(g, mats.facade, galleryX, (winTop + y + STOREY) * 0.5, wz, corrW, y + STOREY - winTop, 0.22);
      const sidePierW = (corrW - winHalfW * 2) * 0.5;
      addBox(g, mats.facade, bx + wall + sidePierW * 0.5, (winBot + winTop) * 0.5, wz, sidePierW, winTop - winBot, 0.22);
      addBox(g, mats.facade, bx + parapet - sidePierW * 0.5, (winBot + winTop) * 0.5, wz, sidePierW, winTop - winBot, 0.22);
      addBox(g, mats.stone, galleryX, winBot - 0.02, wz, winHalfW * 2 + 0.16, 0.05, 0.3);
      addBox(g, mats.trim, galleryX, winTop - 0.025, wz, winHalfW * 2, 0.05, 0.08);
      addBox(g, mats.trim, galleryX - winHalfW + 0.025, (winBot + winTop) * 0.5, wz, 0.05, winTop - winBot, 0.08);
      addBox(g, mats.trim, galleryX + winHalfW - 0.025, (winBot + winTop) * 0.5, wz, 0.05, winTop - winBot, 0.08);
      const sashW = winHalfW * 0.95;
      const sashX = galleryX - winHalfW * 0.5;
      addBox(g, mats.mullion, sashX, (winBot + winTop) * 0.5, wz, sashW, 0.04, 0.05);
      addBox(g, mats.trim, sashX + sashW * 0.5, (winBot + winTop) * 0.5, wz, 0.04, winTop - winBot - 0.08, 0.05);
      addBox(g, mats.darkGlass, sashX, (winBot + winTop) * 0.5, wz, sashW - 0.06, winTop - winBot - 0.12, 0.014);

      // 4F Outdoor Concrete Terrace Deck (台子) directly atop 3F's west wing W4 (#113/#121)!
      const tLen = b.terrace4F[1] - b.terrace4F[0];
      const tMid = (b.terrace4F[0] + b.terrace4F[1]) * 0.5;
      const tWidthX = wall + parapet;
      const tCenterX = bx + (parapet - wall) * 0.5;
      addBox(g, mats.skywalkFloor, tCenterX, y - 0.09, tMid, tWidthX + 0.12, 0.18, tLen + 0.08);
      addRail(g, mats, mats.facade, bx - wall + 0.12, y, tMid, tLen, 'z', true);
      addRail(g, mats, mats.facade, bx + parapet - 0.12, y, tMid, tLen, 'z', true);
      addRail(g, mats, mats.facade, tCenterX, y, b.terrace4F[1] - 0.12, tWidthX, 'x', true);
    } else if (f === 4) {
      addRail(g, mats, mats.facade, galleryX, y, b.zWestUpper - 0.104, corrW, 'x', false);
    }

    // T5 north breezeway edge railing on all 5 floors
    if (b.northLinkIdx === null) {
      addRail(g, mats, mats.facade, bx - wall, y, bwMid, bwLen, 'z', true);
    }

    // Teacher Office Builder (central East/West offices + 2F breezeway 3-door functional wing #128 + 2F westOffices2F)
    const buildOffice = (z0: number, z1: number, side: number, isWest2FRooms = false) => {
      const w = z1 - z0;
      if (w <= 0.3) return;
      const bodyZ0 = isWest2FRooms ? z0 + 0.34 : z0;
      const bodyW = z1 - bodyZ0;
      const zm = (bodyZ0 + z1) * 0.5;
      if (bodyW > 0.2) {
        addBox(g, mats.facade, bx, y + STOREY * 0.5, zm, wall * 2, STOREY, bodyW);
        addBox(g, mats.whiteTile, bx + wall + 0.014, y + 0.585, zm, 0.025, 1.17, bodyW);
        if (f === 0 || f === 1) {
          addBox(g, mats.dampBase, bx + wall + 0.03, y + 0.14, zm, 0.038, 0.28, bodyW);
          addBox(g, mats.officeFloor, bx + wall - 0.65, y + 0.03, zm + side * Math.min(0.42, bodyW * 0.2), 1.2, 0.04, Math.min(2.2, bodyW * 0.42));
          addBox(g, mats.officeDeskWood, bx + wall - 0.58, y + 0.76, zm + side * Math.min(0.42, bodyW * 0.2), 0.72, 0.042, Math.min(1.42, bodyW * 0.34));
        }
        const paneW = Math.min(bodyW * 0.42, Math.max(0.45, bodyW - 0.55));
        addFacadePane(g, mats, bx + wall, y + 1.962, zm + side * Math.min(0.62, bodyW * 0.14), paneW, 1, isHero && f <= 1);
        for (const s of [-1, 1]) {
          addFacadePane(g, mats, bx - wall, y + 1.96, zm + s * bodyW * 0.234, Math.min(bodyW * 0.33, 2.2), -1, isHero && f <= 1);
        }
        if (!isWest2FRooms) {
          const doorOffset = bodyW < 2.2 ? 0 : side * Math.max(0.65, bodyW * 0.5 - 1.15);
          placeOfficeDoor(y, zm - doorOffset, side, mats.officeSign);
        }
      }

      // 2F Breezeway West Wall: 3 recessed doors for Drinking Water / Sink Pump / Table Utility Rooms (#128!)
      if (isWest2FRooms) {
        const doorCentersX = [-2.35, 0, 2.35];
        const doorW = 0.94;
        const doorH = 2.14;
        const pierSpans: readonly [number, number][] = [
          [-wall, doorCentersX[0] - doorW * 0.5],
          [doorCentersX[0] + doorW * 0.5, doorCentersX[1] - doorW * 0.5],
          [doorCentersX[1] + doorW * 0.5, doorCentersX[2] - doorW * 0.5],
          [doorCentersX[2] + doorW * 0.5, wall],
        ];
        const faceZ = z0 + 0.17;
        for (const [px0, px1] of pierSpans) {
          const plen = px1 - px0;
          const pxm = (px0 + px1) * 0.5;
          addBox(g, mats.facade, bx + pxm, y + STOREY * 0.5, faceZ, plen, STOREY, 0.34);
          addBox(g, mats.whiteTile, bx + pxm, y + 0.6, z0 - 0.012, plen, 1.2, 0.018);
        }
        for (const dx of doorCentersX) {
          addBox(g, mats.facade, bx + dx, y + (doorH + STOREY) * 0.5, faceZ, doorW, STOREY - doorH, 0.34);
          // Recessed dark doorway jamb + dark wooden/steel door leaf + brushed lever handle
          addBox(g, mats.mullion, bx + dx, y + doorH - 0.025, z0 + 0.12, doorW, 0.05, 0.24);
          addBox(g, mats.mullion, bx + dx - doorW * 0.5 + 0.025, y + doorH * 0.5, z0 + 0.12, 0.05, doorH, 0.24);
          addBox(g, mats.mullion, bx + dx + doorW * 0.5 - 0.025, y + doorH * 0.5, z0 + 0.12, 0.05, doorH, 0.24);
          addBox(g, mats.darkDoor, bx + dx, y + doorH * 0.5, z0 + 0.22, doorW - 0.09, doorH - 0.05, 0.045);
          addBox(g, mats.trim, bx + dx + 0.3, y + 0.98, z0 + 0.19, 0.14, 0.03, 0.06);
        }
      }
    };
    buildOffice(b.eastOffice[0], b.eastOffice[1], 1);
    buildOffice(b.westOffice[0], b.westOffice[1], -1, f === 1);
    if (f === 1) {
      // 2F Breezeway East sealed wall tiled wainscot (#128!)
      addBox(g, mats.whiteTile, bx, y + 0.6, b.breezeway[0] + 0.012, wall * 2, 1.2, 0.018);
      buildOffice(b.westOffices2F[0][0], b.westOffices2F[0][1], 1);
      buildOffice(b.westOffices2F[1][0], b.westOffices2F[1][1], -1);
    }

    // Men's (East) & Women's (West) Restroom Gender Plaques mounted cleanly above each wide outer archway!
    const menMidZ = (b.mensRestroom[0] + b.mensRestroom[1]) * 0.5;
    const womenMidZ = (b.womensRestroom[0] + b.womensRestroom[1]) * 0.5;
    addBox(g, mats.menSign, bx + wall + 0.04, y + RESTROOM_OUTER_H + 0.24, menMidZ, 0.024, 0.24, 0.52);
    addBox(g, mats.womenSign, bx + wall + 0.04, y + RESTROOM_OUTER_H + 0.24, womenMidZ, 0.024, 0.24, 0.52);

    // Corridor fluorescent ceiling lamps (1F–5F)
    for (let pi = 0; pi < postZs.length - 1; pi += f === 0 && isHero ? 1 : 2) {
      const lz = postZs[pi];
      addBox(g, mats.trim, galleryX, y + 3.514, lz, 0.092, 0.092, 1.145);
      addBox(g, mats.lampGlow, galleryX, y + 3.458, lz, 0.068, 0.027, 1.087);
    }
  }

  // Exterior north-wall rain drainpipes (3-story wing W4 stops at 3F roof; 5-story span goes full height)
  for (const room of b.roomsByFloor[0]) {
    const pipeTop = room.slotIdx === 5 ? 3 * STOREY : BUILDING_HEIGHT;
    addRod(g, mats.mullion, bx - wall - 0.157, grade, room.z + 4.48, bx - wall - 0.157, pipeTop, room.z + 4.48, 0.063, 7);
  }

  // West-end 3-step entrance stairs (1F open corridor down to campus grade, #016)
  for (let i = 0; i < 3; i++) {
    const d = tread * (i + 0.5);
    const sy = stepLevel(d);
    addDeck(g, mats.cement, galleryX, b.zWest1F + d, corrW, tread, sy);
    addBox(g, mats.stone, galleryX, sy + 0.002, b.zWest1F + d - tread * 0.4, corrW - 0.08, 0.01, 0.058);
  }

  // Pitched blue-grey steel roof covering 5F stepped-back footprint [eastCorner[0], zWestUpper] (leaves 4F terrace open-air!)
  const roofLen = upperLen + 0.3;
  for (const dir of [-1, 1]) {
    addBox(g, mats.roof, bx + dir * 3.72, BUILDING_HEIGHT + 0.782, upperCenterZ, 7.76, 0.16, roofLen, 0, 0, -dir * 0.193);
    addBox(g, mats.trim, bx + dir * 7.54, BUILDING_HEIGHT + 0.082, upperCenterZ, 0.123, 0.22, roofLen + 0.04);
  }
  addBox(g, mats.roof, bx, BUILDING_HEIGHT + 1.54, upperCenterZ, 0.223, 0.166, roofLen + 0.08);
}

function buildSkywalks(g: T.Group, mats: SharedMats): void {
  for (const sw of SKYWALK_SPECS) {
    const d = sw.xb - sw.xa;
    const xMid = (sw.xa + sw.xb) * 0.5;
    const wZ = sw.z1 - sw.z0;

    // 1F foundation deck
    addDeck(g, mats.skywalkFloor, xMid, sw.zMid, d, wZ, galleryY);

    // Expansion joints, ceiling lamps & windowed 2F–5F corridor walls (#030/#046/#078/#128)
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

      // 1F open colonnade vs 2F–5F narrowed multi-pane windowed skywalk gallery
      for (const side of [-1, 1]) {
        const edgeZ = sw.zMid + side * (wZ * 0.5 - 0.177);
        if (floor === 0) {
          addRail(g, mats, mats.cement, xMid, y, edgeZ, d, 'x', true);
        } else {
          // Waist wall (0..1.04m) + interior tile wainscot + stone sill + upper lintel
          addBox(g, mats.facade, xMid, y + 0.52, edgeZ, d, 1.04, 0.2);
          addBox(g, mats.whiteTile, xMid, y + 0.52, edgeZ - side * 0.108, d, 1.04, 0.016);
          addBox(g, mats.stone, xMid, y + 1.05, edgeZ, d, 0.045, 0.26);
          addBox(g, mats.facade, xMid, y + (2.86 + STOREY) * 0.5, edgeZ, d, STOREY - 2.86, 0.2);

          // 6 continuous windowed spans between structural columns (each span with 4-pane aluminum mullions + clear glass!)
          const spanLen = d / 6;
          for (let j = 0; j < 6; j++) {
            const winX = sw.xa + (j + 0.5) * spanLen;
            const clearW = spanLen - 0.44;
            const winH = 2.86 - 1.07;
            const winMidY = y + (1.07 + 2.86) * 0.5;
            addBox(g, mats.mullion, winX, y + 1.09, edgeZ, clearW, 0.04, 0.055);
            addBox(g, mats.mullion, winX, y + 2.84, edgeZ, clearW, 0.04, 0.055);
            addBox(g, mats.mullion, winX, y + 2.38, edgeZ, clearW, 0.036, 0.048);
            for (const frac of [0.25, 0.5, 0.75]) {
              addBox(g, mats.mullion, winX - clearW * 0.5 + clearW * frac, winMidY, edgeZ, 0.032, winH, 0.046);
            }
            const gPane = addBox(g, mats.glass, winX, winMidY, edgeZ, clearW - 0.02, winH - 0.04, 0.01);
            gPane.castShadow = false;
            gPane.receiveShadow = false;
          }
        }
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

  const pal = getCampusWeatheredPalette(tex);
  const skywalkFloor = pal.skywalkFloor;

  const officeFloor = pal.officeFloorTile;

  const officeDeskWood = new T.MeshStandardMaterial({
    color: 0xc8b298,
    map: tex.doorWood.map,
    normalMap: tex.doorWood.normalMap,
    normalScale: new T.Vector2(0.45, 0.45),
    roughnessMap: tex.doorWood.roughnessMap,
    roughness: 0.72,
    metalness: 0.02,
  });
  officeDeskWood.userData.finish = 'wood';

  const sharedMats: SharedMats = {
    facade: pal.wallStucco,
    dampBase: pal.wallDampBase,
    corridorFloor,
    skywalkFloor,
    cement: pal.cement,
    cementEdge: pal.cementEdge,
    stone: pal.stone,
    trim: pal.trim,
    mullion: pal.mullion,
    roof: pal.steelRoof,
    darkGlass: pal.glass,
    glass: glassMat,
    whiteTile: new T.MeshStandardMaterial({
      map: tex.whiteTile.map,
      normalMap: tex.whiteTile.normalMap,
      normalScale: new T.Vector2(0.45, 0.45),
      roughnessMap: tex.whiteTile.roughnessMap,
      roughness: 0.85,
    }),
    officeFloor,
    officeDeskWood,
    darkDoor: makePaint(0x4b382d, 0.68, 0.08),
    frameBlue: pal.frameBlue,
    enamelBlue,
    lampGlow: makePaint(0xfff6df, 0.4, 0, { emissiveIntensity: 1.87 }),
    exitGreen: makePaint(0x28e072, 0.3, 0.1, { emissive: 0x22dc6e, emissiveIntensity: 1.45, finish: 'emergency' }),
    officeSign: new T.MeshStandardMaterial({ map: tex.wingSigns[0], metalness: 0.1, roughness: 0.62 }),
    menSign: new T.MeshStandardMaterial({ map: makeRestroomGenderSignTex('男'), metalness: 0.1, roughness: 0.56 }),
    womenSign: new T.MeshStandardMaterial({ map: makeRestroomGenderSignTex('女'), metalness: 0.1, roughness: 0.56 }),
  };

  // --- Tier 1: GPU-Instanced Real Classrooms (active 6xx/5xx/4xx rooms + empty 3F/4F/5F rooms; 602 stays untouched!) ---
  const canonical = createCanonicalClassroomGeos();
  const allClassroomMats: T.Matrix4[] = [];
  const openDoorRoomMats: T.Matrix4[] = [];
  const perBuildingFullDeskMats: T.Matrix4[][] = BUILDING_SPECS.map(() => []);
  const sparseDeskMats: T.Matrix4[] = [];
  const plaquePlacements: { x: number; y: number; z: number; label: string }[] = [];
  const menRestroomMats: T.Matrix4[] = [];
  const womenRestroomMats: T.Matrix4[] = [];

  for (const b of BUILDING_SPECS) {
    const menMidZ = (b.mensRestroom[0] + b.mensRestroom[1]) * 0.5;
    const womenMidZ = (b.womensRestroom[0] + b.womensRestroom[1]) * 0.5;

    for (let f = 0; f < BUILDING_FLOORS; f++) {
      const fy = f * STOREY;
      menRestroomMats.push(new T.Matrix4().makeTranslation(b.x, fy, menMidZ));
      womenRestroomMats.push(new T.Matrix4().makeTranslation(b.x, fy, womenMidZ));

      for (const room of b.roomsByFloor[f]) {
        // Protect 602 (T1 1F slot 0) completely!
        if (b.index === 0 && f === 0 && room.slotIdx === 0) continue;

        const m = new T.Matrix4().makeTranslation(b.x, fy, room.z);
        allClassroomMats.push(m);
        if (room.empty) {
          sparseDeskMats.push(m);
        } else {
          perBuildingFullDeskMats[b.index].push(m);
        }

        // T1 1F rooms already have interactive hinged doors + plaques from doors.ts
        if (!(b.index === 0 && f === 0)) {
          openDoorRoomMats.push(m);
          if (room.label) {
            plaquePlacements.push({
              x: b.x + wall + 0.024,
              y: fy + 1.66,
              z: room.z - 2.68,
              label: room.label,
            });
          }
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

  // Classroom shells, fixtures, blackboards, lecterns & open blue doors
  addInstanced(canonical.floor, floorMat, allClassroomMats, false, true);
  addInstanced(canonical.plaster, plasterMat, allClassroomMats, true, true);
  addInstanced(canonical.tile, tileMat, allClassroomMats, false, true);
  addInstanced(canonical.trim, paintVertexMat, allClassroomMats, true, true);
  addInstanced(canonical.glass, glassMat, allClassroomMats, false, false);
  addInstanced(canonical.tubes, tubeMat, allClassroomMats, false, false);
  addInstanced(canonical.lectern, lecternMat, allClassroomMats, true, true);
  addInstanced(canonical.openDoorLeaves, enamelBlue, openDoorRoomMats, true, true);
  addInstanced(canonical.openDoorCasings, paintVertexMat, openDoorRoomMats, true, true);

  // 1 draw call for ALL pure-number grade plaques (607-618, 501-518, 401-418)!
  if (plaquePlacements.length > 0) {
    root.add(buildRoomPlaqueAtlasMesh(plaquePlacements));
  }

  // Per-building instanced full 56-seat desks for active classrooms + 2 draw calls for sparse empty classrooms!
  for (let bi = 0; bi < BUILDING_SPECS.length; bi++) {
    const matsList = perBuildingFullDeskMats[bi];
    addInstanced(canonical.desksBlue, blueDeskMat, matsList, true, true);
    addInstanced(canonical.desksFrame, paintVertexMat, matsList, false, true);
  }
  addInstanced(canonical.sparseDesksBlue, blueDeskMat, sparseDeskMats, true, true);
  addInstanced(canonical.sparseDesksFrame, paintVertexMat, sparseDeskMats, false, true);

  // --- Tier 1b: GPU-Instanced Men's (25x) & Women's (25x) Real Walk-In Restrooms ---
  const mensGeo = createCanonicalRestroomGeos('men');
  const womensGeo = createCanonicalRestroomGeos('women');
  for (const [rGeo, rMats] of [
    [mensGeo, menRestroomMats],
    [womensGeo, womenRestroomMats],
  ] as const) {
    addInstanced(rGeo.floor, floorMat, rMats, false, true);
    addInstanced(rGeo.plaster, plasterMat, rMats, true, true);
    addInstanced(rGeo.tile, tileMat, rMats, false, true);
    addInstanced(rGeo.trim, paintVertexMat, rMats, true, true);
    addInstanced(rGeo.tubes, tubeMat, rMats, false, false);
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
