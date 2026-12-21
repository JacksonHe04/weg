import { bay, centre, links, northern, parapet, stairWidth, wall } from '../../../classroom/site';

// One layout drives floor geometry, collision sampling and the interactive ground-floor doors.
const BUILDING_LENGTH = 90;
export const EAST_CORNER_W = 1.35;
export const RESTROOM_W = 3.4;
export const STAIR_HALF = stairWidth * 0.5;
const SKYWALK_WIDTH = 3.25;

export interface FloorRoomSpec {
  /** Logical slot index on this floor: 0=E2(602), 1=E1(601), 2=W1, 3=W2, 4=W3, 5=W4(1F–3F wing) */
  slotIdx: number;
  z: number;
  /** Pure numeric class label (e.g. "601", "507", "415") or null for unnumbered empty classrooms */
  label: string | null;
  /** True for unnumbered empty classrooms (2F/3F wing, 3F/4F west, all 5F rooms, and T4/T5 spare rooms) */
  empty: boolean;
}

export interface TeachingBuildingSpec {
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

export const { buildings: BUILDING_SPECS, skywalks: SKYWALK_SPECS } = buildSpecs();

/** Exported T1 1F classroom slots (602, 601, 603, 604, 605, 606) for interactive doors in doors.ts */
export const T1_FIRST_FLOOR_ROOMS = BUILDING_SPECS[0].roomsByFloor[0].map((r) => ({
  slotIdx: r.slotIdx,
  z: r.z,
  plate: r.label ?? '606',
}));
