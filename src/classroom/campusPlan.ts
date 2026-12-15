/**
 * Single source of truth for Anhui Qingyang High School (New Campus) metric layout.
 * Coordinate system matches the orthographic plan: 435m x 550m, 1 unit = 1m,
 * +e = East (right), +v = South (down), -v = North (up).
 * Consumed by both the 3D campus builder and the 2D SVG minimap / full-campus map.
 */
export type PlanPoint = readonly [number, number];
export type PlanPoly = readonly PlanPoint[];

export const CAMPUS_MAP = {
  width: 435,
  height: 550,
} as const;

export interface PlanRoad {
  id: string;
  label?: string;
  pts: PlanPoly;
  width: number;
  median?: boolean;
}

export interface PlanRectBuilding {
  id: string;
  code: string;
  name: string;
  cx: number;
  cy: number;
  w: number;
  h: number;
  deg: number;
  floors: number;
  poly: PlanPoly;
}

export interface PlanPolyBuilding {
  id: string;
  name: string;
  floors: number;
  poly: PlanPoly;
  center: PlanPoint;
}

export interface PlanGate {
  id: string;
  name: string;
  pos: PlanPoint;
  w: number;
  h: number;
  deg: number;
}

export function rectPoly(cx: number, cy: number, w: number, h: number, deg: number): PlanPoint[] {
  const rad = (deg * Math.PI) / 180;
  const ca = Math.cos(rad);
  const sa = Math.sin(rad);
  const hw = w * 0.5;
  const hh = h * 0.5;
  const corners: PlanPoint[] = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return corners.map(([dx, dy]) => [cx + dx * ca - dy * sa, cy + dx * sa + dy * ca]);
}

function makeRect(
  id: string,
  code: string,
  name: string,
  cx: number,
  cy: number,
  w: number,
  h: number,
  deg: number,
  floors: number,
): PlanRectBuilding {
  return { id, code, name, cx, cy, w, h, deg, floors, poly: rectPoly(cx, cy, w, h, deg) };
}

export const CAMPUS_PERIMETER: PlanPoly = [
  [58.51, 54.79],
  [200.0, 48.4],
  [218.09, 57.98],
  [242.55, 57.98],
  [257.45, 54.79],
  [310.64, 53.72],
  [322.34, 109.04],
  [343.62, 215.43],
  [353.19, 257.98],
  [372.34, 353.72],
  [396.81, 468.09],
  [400.0, 489.36],
  [257.98, 484.04],
  [242.55, 479.26],
  [213.83, 479.26],
  [192.55, 482.45],
  [64.89, 479.26],
  [52.13, 465.43],
  [47.87, 65.43],
];

export const OUTER_ROADS: readonly PlanRoad[] = [
  {
    id: 'road-east-lane',
    label: '校东道路',
    pts: [
      [320.21, 22.87],
      [330.85, 87.77],
      [354.26, 215.43],
      [364.36, 268.62],
      [385.64, 364.36],
      [410.64, 518.62],
    ],
    width: 9.5,
  },
  {
    id: 'road-hanlin',
    label: '翰林路',
    pts: [
      [25.53, 30.32],
      [186.17, 25.0],
      [345.74, 20.74],
      [441.49, 20.74],
    ],
    width: 24.0,
    median: true,
  },
  {
    id: 'road-lincheng-south',
    label: '临城南路',
    pts: [
      [22.34, -5.32],
      [25.53, 226.06],
      [29.26, 558.51],
    ],
    width: 32.0,
    median: true,
  },
  {
    id: 'road-furong-ave',
    label: '芙蓉大道（S219）',
    pts: [
      [-5.32, 513.3],
      [228.72, 518.62],
      [441.49, 523.94],
    ],
    width: 34.0,
    median: true,
  },
];

export const INTERNAL_ROADS: readonly PlanRoad[] = [
  { id: 'inroad-central-ns', pts: [[195.74, 439.89], [195.74, 249.47]], width: 12.0 },
  { id: 'inroad-north-ns', pts: [[227.66, 247.34], [227.66, 30.32]], width: 8.5 },
  { id: 'inroad-mid-ew', pts: [[75.53, 251.6], [227.66, 245.21], [311.17, 242.02], [352.13, 253.72], [364.36, 256.8]], width: 8.5 },
  {
    id: 'inroad-south-ew',
    pts: [
      [73.4, 429.26],
      [195.74, 437.77],
      [348.4, 439.89],
      [373.4, 429.26],
      [376.6, 401.6],
      [359.57, 305.85],
      [352.13, 253.72],
    ],
    width: 8.0,
  },
  { id: 'inroad-west-loop', pts: [[75.2, 444.0], [73.4, 429.26], [71.28, 265.96], [75.53, 251.6]], width: 7.5 },
  { id: 'inroad-south-entry', pts: [[228.19, 516.49], [228.19, 439.89]], width: 11.0 },
  { id: 'inroad-pergola-lib', pts: [[196.0, 313.0], [231.5, 310.5]], width: 3.6 },
  { id: 'inroad-pond-bridge', pts: [[196.0, 357.0], [244.0, 357.5], [268.0, 361.0], [278.19, 356.91], [295.0, 356.0]], width: 3.4 },
  { id: 'inroad-canteen-pond', pts: [[268.5, 207.0], [269.5, 272.0]], width: 3.2 },
];

export const CAMPUS_PLAZAS: readonly { id: string; pts: PlanPoly; grid?: boolean }[] = [
  { id: 'plaza-south-axis', pts: [[220.21, 402.66], [270.21, 402.66], [270.21, 439.89], [220.21, 439.89]], grid: true },
  {
    id: 'plaza-a1-east',
    pts: [
      [163.5, 441.0],
      [194.5, 441.0],
      [194.5, 473.0],
      [172.0, 473.0],
      [170.0, 460.5],
      [163.5, 456.0],
    ],
    grid: true,
  },
  { id: 'plaza-gate-west-lot', pts: [[195.5, 444.15], [217.02, 444.15], [217.02, 472.87], [195.5, 472.87]] },
  { id: 'plaza-gate-east-lot', pts: [[239.36, 444.15], [286.17, 444.15], [286.17, 472.87], [239.36, 472.87]] },
  { id: 'plaza-canteen-forecourt', pts: [[232.98, 163.3], [319.15, 163.3], [319.15, 206.91], [232.98, 206.91]] },
  { id: 'plaza-south-gate-apron', pts: [[204.0, 480.0], [252.0, 480.0], [252.0, 501.0], [204.0, 501.0]], grid: true },
];

export const WATER_FEATURES = {
  pondMain: [
    [209.57, 383.51],
    [210.64, 370.74],
    [221.28, 362.23],
    [239.36, 364.36],
    [257.98, 368.62],
    [270.21, 364.36],
    [277.66, 358.3],
    [285.11, 361.17],
    [294.68, 370.74],
    [294.68, 381.38],
    [286.17, 387.77],
    [285.11, 398.4],
    [275.53, 404.79],
    [264.89, 400.53],
    [256.38, 393.09],
    [240.43, 390.96],
    [227.66, 397.34],
    [213.83, 393.09],
  ] as PlanPoly,
  pondCreek: [
    [273.5, 355.2],
    [264.0, 338.0],
    [262.0, 315.0],
    [263.5, 294.0],
    [257.45, 273.94],
    [262.77, 269.68],
    [270.21, 275.0],
    [275.5, 297.0],
    [281.5, 318.0],
    [283.5, 338.0],
    [282.5, 355.2],
  ] as PlanPoly,
  yongquanPond: {
    cx: 273.0,
    cy: 326.0,
    rockery: [272.5, 318.0] as PlanPoint,
    stoneTablet: [285.2, 344.5] as PlanPoint,
    stoneDeg: -18.0,
  },
  zWalkway: [
    [282.98, 382.45],
    [272.34, 382.45],
    [272.34, 392.02],
    [263.83, 392.02],
    [263.83, 400.53],
  ] as PlanPoly,
  archBridge: rectPoly(278.19, 356.91, 11.0, 4.2, -12.0) as PlanPoly,
  archBridgeSpec: { cx: 278.19, cy: 356.91, length: 11.0, width: 4.2, deg: -12.0 },
  zhixiuPavilion: { cx: 291.5, cy: 412.5, radius: 3.4, deg: -135.0 },
  stoneScreen: [
    [234.21, 413.59],
    [256.21, 413.59],
    [256.21, 416.19],
    [234.21, 416.19],
  ] as PlanPoly,
} as const;

export const TEACHING_BLOCKS: readonly PlanRectBuilding[] = [
  makeRect('bldg-t5', 'T5', '教学楼 T5', 129.26, 260.11, 90.0, 14.5, -2.7, 5),
  makeRect('bldg-t4', 'T4', '教学楼 T4', 128.72, 297.34, 90.0, 14.5, -2.7, 5),
  makeRect('bldg-t3', 'T3', '教学楼 T3', 128.19, 334.57, 90.0, 14.5, -2.7, 5),
  makeRect('bldg-t2', 'T2', '教学楼 T2', 127.66, 371.81, 90.0, 14.5, -2.7, 5),
  makeRect('bldg-t1', 'T1', '格物楼（T1）', 127.13, 409.04, 90.0, 14.5, -2.7, 5),
];

export const TEACHING_CORRIDORS: readonly PlanRectBuilding[] = [
  makeRect('corr-t5-t4', 'C4', '直线连廊', 140.21, 278.72, 7.6, 24.5, -2.7, 5),
  makeRect('corr-t4-t3', 'C3', '直线连廊', 138.46, 315.96, 7.6, 24.5, -2.7, 5),
  makeRect('corr-t3-t2', 'C2', '直线连廊', 136.7, 353.19, 7.6, 24.5, -2.7, 5),
  makeRect('corr-t2-t1', 'C1', '直线连廊', 134.95, 390.43, 7.6, 24.5, -2.7, 5),
];

export const STUDENT_DORMS: readonly PlanRectBuilding[] = [
  makeRect('bldg-e4', 'E4', '学生宿舍 E4', 318.09, 273.94, 63.5, 15.5, -10.6, 6),
  makeRect('bldg-e3', 'E3', '学生宿舍 E3', 323.4, 310.11, 63.5, 15.5, -10.6, 6),
  makeRect('bldg-e2', 'E2', '学生宿舍 E2', 328.72, 346.28, 63.5, 15.5, -10.6, 6),
  makeRect('bldg-e1', 'E1', '学生宿舍 E1', 334.04, 382.45, 63.5, 15.5, -10.6, 6),
];

export const DORM_CORRIDORS: readonly PlanRectBuilding[] = [
  makeRect('corr-e4-e3', 'DC3', '宿舍连廊', 289.36, 296.28, 7.2, 24.5, -10.6, 6),
  makeRect('corr-e3-e2', 'DC2', '宿舍连廊', 294.68, 332.45, 7.2, 24.5, -10.6, 6),
  makeRect('corr-e2-e1', 'DC1', '宿舍连廊', 300.0, 368.62, 7.2, 24.5, -10.6, 6),
];

export const TEACHER_DORM = makeRect('bldg-e5', 'E5', '教师宿舍（E5）', 304.26, 221.81, 54.0, 15.5, -2.5, 6);
export const CANTEEN_BLDG = makeRect('bldg-canteen', 'CANTEEN', '食堂', 261.7, 132.98, 53.0, 58.0, -2.0, 3);
export const N1_BLDG = makeRect('bldg-n1', 'N1', 'N1', 259.57, 83.51, 51.0, 22.0, -2.0, 2);

export const ADMIN_OFFICE: PlanPolyBuilding = {
  id: 'bldg-admin-office',
  name: '办公楼',
  floors: 4,
  poly: [
    [291.49, 444.15],
    [342.55, 444.15],
    [342.55, 459.04],
    [310.64, 459.04],
    [310.64, 468.62],
    [291.49, 468.62],
  ],
  center: [312.77, 452.66],
};

export const BINGGONG_BLDG: PlanPolyBuilding = {
  id: 'bldg-binggong',
  name: '秉公楼',
  floors: 5,
  poly: [
    [306.38, 467.55],
    [357.45, 467.55],
    [357.45, 483.51],
    [292.55, 483.51],
    [292.55, 469.68],
    [306.38, 469.68],
  ],
  center: [330.85, 475.53],
};

export const MAIN_COMPLEX = {
  m1Oval: { cx: 242.55, cy: 333.51, rx: 21.5, ry: 18.0, deg: -12.0 },
  m1Rotunda: { cx: 237.23, cy: 287.77, rx: 10.5, ry: 10.5, innerR: 5.5, deg: 0.0 },
  libraryWing: [
    [228.5, 290.0],
    [255.0, 286.0],
    [258.5, 316.0],
    [231.0, 318.0],
  ] as PlanPoly,
  m1SeAnnex: [
    [248.96, 344.37],
    [262.55, 340.98],
    [265.94, 354.57],
    [252.35, 357.96],
  ] as PlanPoly,
  m1EastWing: [
    [259.57, 345.74],
    [265.96, 320.74],
    [261.7, 292.55],
    [253.19, 272.87],
    [247.87, 276.06],
    [255.32, 296.28],
    [259.57, 320.74],
    [254.26, 344.15],
  ] as PlanPoly,
  a1Oval: { cx: 150.0, cy: 445.21, rx: 12.2, ry: 10.5, deg: -15.0 },
  a1Wing: [
    [81.91, 454.79],
    [105.32, 466.49],
    [131.91, 473.4],
    [155.32, 475.0],
    [170.21, 471.81],
    [168.09, 462.23],
    [154.26, 465.43],
    [131.91, 463.83],
    [107.45, 456.91],
    [87.23, 446.28],
  ] as PlanPoly,
} as const;

export const PERGOLA_SEGMENTS: readonly { id: string; a: PlanPoint; b: PlanPoint; width: number }[] = [
  { id: 'pergola-north', a: [216.0, 256.0], b: [215.0, 272.5], width: 3.4 },
  { id: 'pergola-mid', a: [215.0, 272.5], b: [218.5, 290.0], width: 3.4 },
  { id: 'pergola-sw', a: [218.5, 290.0], b: [207.5, 305.5], width: 3.4 },
];

export const SW_CORNER_BLDG = {
  id: 'bldg-sw-corner',
  name: '东南角秉公楼',
  cx: 371.0,
  cy: 469.0,
  deg: -90.0,
  frontPortico: makeRect('bldg-sw-front', 'SW_FRONT', '东南角前廊', 370.6, 465.6, 10.5, 23.0, -90.0, 2),
  rearMain: makeRect('bldg-sw-rear', 'SW_REAR', '东南角主翼', 371.8, 474.2, 11.5, 26.0, -90.0, 4),
  domeCenter: [370.4, 465.3] as PlanPoint,
  poly: [
    [358.2, 460.0],
    [383.8, 460.0],
    [383.8, 479.0],
    [358.2, 479.0],
  ] as PlanPoly,
} as const;

export const SPORTS_COMPLEX = {
  track: {
    cx: 121.81,
    cy: 151.6,
    outerW: 94.7,
    outerH: 184.0,
    pitchW: 68.1,
    pitchH: 107.4,
    deg: -1.5,
  },
  grandstand: {
    cx: 62.77,
    cy: 152.5,
    w: 16.0,
    h: 122.0,
    deg: -1.5,
    bays: 10,
    poly: rectPoly(62.77, 152.5, 16.0, 122.0, -1.5) as PlanPoly,
  },
  grandstandNorthApron: {
    cx: 63.5,
    cy: 84.5,
    w: 18.5,
    h: 14.0,
    deg: -1.5,
    poly: rectPoly(63.5, 84.5, 18.5, 14.0, -1.5) as PlanPoly,
  },
  northPracticeGoal: {
    cx: 102.0,
    cy: 64.5,
    deg: -1.5,
  },
  flagpole: [173.4, 151.0] as PlanPoint,
  eastGate: { cx: 221.5, cy: 162.0, w: 6.5, deg: -1.5 },
  southGate: { cx: 184.5, cy: 241.2, w: 6.5, deg: -2.0 },
  basketball: {
    cx: 189.25,
    cy: 102.5,
    w: 24.5,
    h: 85.0,
    deg: -1.5,
  },
  basketballNorth: {
    cx: 189.25,
    cy: 102.5,
    w: 24.5,
    h: 85.0,
    deg: -1.5,
  },
  tableTennis: {
    cx: 211.25,
    cy: 102.5,
    w: 19.5,
    h: 85.0,
    deg: -1.5,
  },
  basketballSouth: {
    cx: 199.0,
    cy: 182.5,
    w: 44.0,
    h: 32.0,
    deg: -1.5,
  },
  badminton: {
    cx: 189.5,
    cy: 208.0,
    w: 23.0,
    h: 16.0,
    deg: -1.5,
  },
} as const;

export const UNDERGROUND_GARAGE = {
  shed: makeRect('shed-garage-se', 'GARAGE_SHED', '操场东南车棚', 210.0, 218.0, 13.0, 26.0, -1.5, 1),
  carRamp: {
    cx: 219.2,
    cy: 215.0,
    w: 4.8,
    h: 22.0,
    deg: -1.5,
    poly: rectPoly(219.2, 215.0, 4.8, 22.0, -1.5) as PlanPoly,
  },
  pedStairHouse: {
    cx: 174.5,
    cy: 237.8,
    w: 7.0,
    h: 6.5,
    deg: -1.5,
    poly: rectPoly(174.5, 237.8, 7.0, 6.5, -1.5) as PlanPoly,
  },
  pedTunnel: {
    cx: 182.25,
    cy: 234.2,
    w: 22.5,
    h: 4.2,
    deg: -1.5,
    poly: rectPoly(182.25, 234.2, 22.5, 4.2, -1.5) as PlanPoly,
  },
  hall: {
    cx: 206.5,
    cy: 221.5,
    w: 29.0,
    h: 35.0,
    deg: -1.5,
    floorYOffset: -3.6,
    clearH: 3.1,
    poly: rectPoly(206.5, 221.5, 29.0, 35.0, -1.5) as PlanPoly,
  },
} as const;

export const CAMPUS_GATES: readonly PlanGate[] = [
  { id: 'gate-south', name: '南大门', pos: [228.19, 479.0], w: 34.0, h: 10.0, deg: 1.0 },
  { id: 'gate-north', name: '北门', pos: [227.66, 57.98], w: 22.0, h: 6.5, deg: -1.5 },
  { id: 'gate-east', name: '东门', pos: [352.13, 254.79], w: 5.5, h: 12.5, deg: -12.0 },
];

export const CAMPUS_SHEDS: readonly PlanRectBuilding[] = [
  makeRect('shed-west-1', '', '车棚', 62.6, 278.0, 6.5, 26.0, -2.5, 1),
  makeRect('shed-west-2', '', '车棚', 63.2, 310.0, 6.5, 26.0, -2.5, 1),
  makeRect('shed-west-3', '', '车棚', 63.8, 342.0, 6.5, 26.0, -2.5, 1),
  makeRect('shed-west-4', '', '车棚', 64.4, 374.0, 6.5, 26.0, -2.5, 1),
  makeRect('shed-west-5', '', '车棚', 65.0, 406.0, 6.5, 26.0, -2.5, 1),
  makeRect('shed-canteen-w', '', '车棚', 237.5, 190.0, 7.5, 46.0, -2.0, 1),
  makeRect('shed-e5-s', '', '车棚', 300.0, 233.51, 46.0, 6.5, -2.5, 1),
  makeRect('shed-gate-w1', '', '车棚', 182.0, 474.5, 24.0, 4.8, 0.0, 1),
  makeRect('shed-gate-w2', '', '车棚', 209.04, 457.98, 5.5, 27.0, 0.0, 1),
  makeRect('shed-gate-e', '', '车棚', 262.77, 470.21, 23.0, 5.0, 0.0, 1),
  makeRect('shed-se-e', '', '车棚', 391.5, 474.0, 5.0, 20.0, 0.0, 1),
];

export const CAMPUS_PLAN_TREES: readonly PlanPoint[] = [
  [190.43, 477.13], [199.47, 477.13], [255.32, 477.13], [267.02, 477.13],
  [207.45, 361.7], [208.51, 400.53], [282.98, 337.77], [290.43, 353.72],
  [300.0, 393.62], [288.3, 420.21], [184.04, 265.96], [184.04, 303.19],
  [184.04, 340.43], [184.04, 377.66], [184.04, 414.89], [55.85, 268.62],
  [55.85, 311.17], [55.85, 353.72], [55.85, 396.28], [87.77, 434.57],
  [111.7, 434.57], [164.89, 436.17], [211.7, 420.21], [217.02, 429.26],
  [288.3, 288.83], [292.55, 325.0], [296.81, 361.17], [301.06, 397.34],
  [355.0, 448.0], [385.5, 443.5], [281.91, 429.26], [239.36, 65.43],
  [289.89, 66.49], [316.49, 183.51],
];

export const CORRIDOR_SIGHTLINE: readonly [PlanPoint, PlanPoint] = [
  [133.82, 414.36],
  [141.34, 254.79],
];
