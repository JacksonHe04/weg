import { REAR_VIEW } from './constants';
import { locate, planLookYaw, unlocate, worldYawToPlanHeading, type SitePoint } from './site';

export type LandmarkCategory = 'teaching' | 'axis' | 'sports' | 'life' | 'gate';

export interface CampusLandmark {
  id: string;
  name: string;
  shortName: string;
  category: LandmarkCategory;
  description: string;
  mapPos: SitePoint;
  spawn:
    | {
        kind: 'world';
        x: number;
        z: number;
        yaw: number;
        pitch: number;
        seated?: boolean;
      }
    | {
        kind: 'plan';
        pos: SitePoint;
        lookAt: SitePoint;
        pitch?: number;
      };
}

export interface ResolvedSpawn {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  seated: boolean;
}

export const planToWorld = (e: number, v: number): SitePoint => locate([e, v]);
export const worldToPlan = (x: number, z: number): SitePoint => unlocate(x, z);
export { worldYawToPlanHeading, planLookYaw };

export const CAMPUS_LANDMARKS: readonly CampusLandmark[] = [
  {
    id: 'room-602',
    name: '602 教室（格物楼 T1）',
    shortName: '602 教室',
    category: 'teaching',
    description: '格物楼 1F 东起第 2 间，课桌、黑板与窗外树影',
    mapPos: [152.0, 409.5],
    spawn: {
      kind: 'world',
      x: REAR_VIEW.x,
      z: REAR_VIEW.z,
      yaw: REAR_VIEW.yaw,
      pitch: REAR_VIEW.pitch,
      seated: false,
    },
  },
  {
    id: 'teaching-blocks',
    name: '教学楼 T2–T5 与直线连廊',
    shortName: '教学楼连廊',
    category: 'teaching',
    description: '五排平行教学楼与南北贯通的同轴直线连廊',
    mapPos: [137.0, 334.5],
    spawn: {
      kind: 'plan',
      pos: [136.8, 356.0],
      lookAt: [140.2, 260.0],
      pitch: -0.04,
    },
  },
  {
    id: 'art-building',
    name: '艺术楼（A1）',
    shortName: '艺术楼 A1',
    category: 'teaching',
    description: '南大门西侧弧形翼与椭圆大厅',
    mapPos: [138.0, 456.0],
    spawn: {
      kind: 'plan',
      pos: [146.0, 426.0],
      lookAt: [142.0, 456.0],
      pitch: -0.02,
    },
  },
  {
    id: 'south-gate',
    name: '南大门',
    shortName: '南大门',
    category: 'gate',
    description: '临芙蓉大道主校门，郭沫若题「安徽省青阳中学」',
    mapPos: [228.2, 478.2],
    spawn: {
      kind: 'plan',
      pos: [228.2, 496.5],
      lookAt: [228.2, 455.0],
      pitch: 0.04,
    },
  },
  {
    id: 'south-plaza',
    name: '南广场与石刻影壁',
    shortName: '南广场',
    category: 'axis',
    description: '中轴礼仪广场与石刻影壁，北望水池与主楼',
    mapPos: [245.2, 420.0],
    spawn: {
      kind: 'plan',
      pos: [245.2, 432.0],
      lookAt: [245.2, 405.0],
      pitch: 0.02,
    },
  },
  {
    id: 'campus-pond',
    name: '校内水池与拱桥',
    shortName: '校内水池',
    category: 'axis',
    description: '水景湖面、东岸 Z 字亲水栈道与北颈石拱桥',
    mapPos: [252.0, 381.0],
    spawn: {
      kind: 'plan',
      pos: [263.8, 401.2],
      lookAt: [264.0, 360.0],
      pitch: -0.04,
    },
  },
  {
    id: 'main-building',
    name: '弧形主楼（M1）与圆形庭院',
    shortName: '弧形主楼',
    category: 'axis',
    description: '椭圆大厅、弧形东翼回廊与北侧圆形庭院',
    mapPos: [242.5, 333.5],
    spawn: {
      kind: 'plan',
      pos: [203.0, 326.0],
      lookAt: [244.0, 328.0],
      pitch: 0.05,
    },
  },
  {
    id: 'athletics-field',
    name: '田径场与足球场',
    shortName: '田径场',
    category: 'sports',
    description: '400m 标准跑道、双色草皮球场、10 跨张拉膜西看台与升旗台',
    mapPos: [121.8, 153.7],
    spawn: {
      kind: 'plan',
      pos: [165.0, 154.0],
      lookAt: [92.0, 154.0],
      pitch: -0.02,
    },
  },
  {
    id: 'ball-courts',
    name: '北篮球场与乒乓球场',
    shortName: '球场区',
    category: 'sports',
    description: '北侧 2×2 篮球场与南侧 2×4 乒乓球桌区',
    mapPos: [197.5, 162.0],
    spawn: {
      kind: 'plan',
      pos: [204.0, 174.0],
      lookAt: [194.0, 126.0],
      pitch: -0.03,
    },
  },
  {
    id: 'north-gate',
    name: '北门',
    shortName: '北门',
    category: 'gate',
    description: '临翰林路北校门，直通球场与食堂',
    mapPos: [230.3, 58.0],
    spawn: {
      kind: 'plan',
      pos: [228.5, 78.0],
      lookAt: [230.3, 52.0],
      pitch: 0.02,
    },
  },
  {
    id: 'east-gate',
    name: '东门',
    shortName: '东门',
    category: 'gate',
    description: '临校东道路东校门，毗邻宿舍区',
    mapPos: [352.1, 254.8],
    spawn: {
      kind: 'plan',
      pos: [330.0, 248.5],
      lookAt: [356.0, 255.0],
      pitch: 0.02,
    },
  },
  {
    id: 'canteen',
    name: '食堂与 N1',
    shortName: '食堂',
    category: 'life',
    description: '东北大跨度食堂方厅及北侧屋顶光伏建筑 N1',
    mapPos: [261.7, 133.0],
    spawn: {
      kind: 'plan',
      pos: [264.0, 200.0],
      lookAt: [262.0, 130.0],
      pitch: 0.04,
    },
  },
  {
    id: 'dorms',
    name: '学生宿舍 E1–E4 与教师宿舍 E5',
    shortName: '宿舍区',
    category: 'life',
    description: '东区四排斜向学生宿舍与连廊、北侧教师宿舍 E5',
    mapPos: [324.0, 328.0],
    spawn: {
      kind: 'plan',
      pos: [284.0, 415.0],
      lookAt: [330.0, 355.0],
      pitch: 0.05,
    },
  },
  {
    id: 'admin-binggong',
    name: '办公楼与秉公楼',
    shortName: '办公/秉公楼',
    category: 'life',
    description: '南大门东侧行政办公楼与东南角秉公楼',
    mapPos: [322.0, 464.0],
    spawn: {
      kind: 'plan',
      pos: [280.0, 439.0],
      lookAt: [322.0, 464.0],
      pitch: 0.04,
    },
  },
];

export const LANDMARK_BY_ID = new Map(CAMPUS_LANDMARKS.map((l) => [l.id, l]));

export function resolveLandmarkSpawn(landmark: CampusLandmark): ResolvedSpawn {
  if (landmark.spawn.kind === 'world') {
    return {
      x: landmark.spawn.x,
      z: landmark.spawn.z,
      yaw: landmark.spawn.yaw,
      pitch: landmark.spawn.pitch,
      seated: landmark.spawn.seated ?? false,
    };
  }
  const [x, z] = locate(landmark.spawn.pos);
  const yaw = planLookYaw(landmark.spawn.pos, landmark.spawn.lookAt);
  return {
    x,
    z,
    yaw,
    pitch: landmark.spawn.pitch ?? 0,
    seated: false,
  };
}

export function nearestLandmark(e: number, v: number): CampusLandmark {
  let best = CAMPUS_LANDMARKS[0];
  let bestDist = Infinity;
  for (const lm of CAMPUS_LANDMARKS) {
    let d = Math.hypot(e - lm.mapPos[0], v - lm.mapPos[1]);
    if (lm.spawn.kind === 'plan') {
      const ds = Math.hypot(e - lm.spawn.pos[0], v - lm.spawn.pos[1]);
      if (ds < d) d = ds;
    }
    if (d < bestDist) {
      bestDist = d;
      best = lm;
    }
  }
  return best;
}
