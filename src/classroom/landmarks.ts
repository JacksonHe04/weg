import { getActiveClassroomAudio } from '../worlds/school/sound/audio';
import { REAR_VIEW } from './constants';
import { locate, planLookYaw, unlocate, worldYawToPlanHeading, type SitePoint } from './site';

export interface PlayerPoseSample {
  x: number;
  y: number;
  z: number;
  atMs: number;
  valid: boolean;
}

const latestPlayerPose: PlayerPoseSample = {
  x: REAR_VIEW.x,
  y: 0,
  z: REAR_VIEW.z,
  atMs: 0,
  valid: false,
};

export function getLatestTrackedPlayerPose(): Readonly<PlayerPoseSample> {
  return latestPlayerPose;
}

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
    name: '艺术楼（A1）与东石材广场',
    shortName: '艺术楼 A1',
    category: 'teaching',
    description: '南大门西侧弧形翼、椭圆大厅与东侧石材地面广场',
    mapPos: [150.0, 452.0],
    spawn: {
      kind: 'plan',
      pos: [176.0, 452.0],
      lookAt: [148.0, 452.0],
      pitch: 0.02,
    },
  },
  {
    id: 'sw-corner-building',
    name: '西南角建筑',
    shortName: '西南角楼',
    category: 'teaching',
    description: '校园西南角双层前廊穹顶与四层双塔楼复合建筑',
    mapPos: [69.0, 456.0],
    spawn: {
      kind: 'plan',
      pos: [94.0, 450.0],
      lookAt: [67.0, 456.0],
      pitch: 0.05,
    },
  },
  {
    id: 'south-gate',
    name: '南大门',
    shortName: '南大门',
    category: 'gate',
    description: '临芙蓉大道三开间主牌楼校门，郭沫若题「安徽省青阳中学」',
    mapPos: [228.2, 479.0],
    spawn: {
      kind: 'plan',
      pos: [228.2, 498.5],
      lookAt: [228.2, 455.0],
      pitch: 0.05,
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
    name: '校内水池与水泥栈道',
    shortName: '校内水池',
    category: 'axis',
    description: '水景湖面、东岸脏旧水泥 Z 字栈道，北接状元桥与涌泉池',
    mapPos: [252.0, 381.0],
    spawn: {
      kind: 'plan',
      pos: [263.8, 401.2],
      lookAt: [264.0, 360.0],
      pitch: -0.04,
    },
  },
  {
    id: 'yongquan-pond',
    name: '涌泉池与状元桥',
    shortName: '涌泉池',
    category: 'axis',
    description: 'M1 东翼与宿舍区之间的涌泉池假山、刻石与状元桥',
    mapPos: [285.2, 344.5],
    spawn: {
      kind: 'plan',
      pos: [285.6, 353.0],
      lookAt: [272.5, 318.0],
      pitch: 0.02,
    },
  },
  {
    id: 'zhixiu-pavilion',
    name: '执秀亭',
    shortName: '执秀亭',
    category: 'axis',
    description: '水池东南岸六角亭，面朝水池、背向东南角秉公楼',
    mapPos: [291.5, 412.5],
    spawn: {
      kind: 'plan',
      pos: [272.0, 396.0],
      lookAt: [305.0, 432.0],
      pitch: 0.03,
    },
  },
  {
    id: 'main-building',
    name: '弧形主楼（M1）与图书馆',
    shortName: '弧形主楼',
    category: 'axis',
    description: '椭圆礼堂大厅、北连图书馆翼与北侧圆形庭院',
    mapPos: [242.5, 326.0],
    spawn: {
      kind: 'plan',
      pos: [203.0, 326.0],
      lookAt: [244.0, 320.0],
      pitch: 0.05,
    },
  },
  {
    id: 'library-pergola',
    name: '图书馆北草地长廊',
    shortName: '草地长廊',
    category: 'axis',
    description: '主干道东侧草地三段折线藤架长廊，南接通往图书馆东西路',
    mapPos: [216.0, 282.0],
    spawn: {
      kind: 'plan',
      pos: [215.5, 266.0],
      lookAt: [218.0, 295.0],
      pitch: -0.02,
    },
  },
  {
    id: 'athletics-field',
    name: '田径场与足球场',
    shortName: '田径场',
    category: 'sports',
    description: '400m 跑道、双色球场、10 跨西看台（北侧水泥柱地）与操场南门',
    mapPos: [121.8, 151.6],
    spawn: {
      kind: 'plan',
      pos: [165.0, 152.0],
      lookAt: [92.0, 152.0],
      pitch: -0.02,
    },
  },
  {
    id: 'ball-courts',
    name: '操场东侧球场区',
    shortName: '球场区',
    category: 'sports',
    description: '东门北侧绿篮球+红乒乓东西并排；东门南侧篮球场与2并排羽毛球场',
    mapPos: [200.0, 148.0],
    spawn: {
      kind: 'plan',
      pos: [216.0, 150.0],
      lookAt: [194.0, 110.0],
      pitch: -0.02,
    },
  },
  {
    id: 'garage-se',
    name: '操场东南地下车库与车棚',
    shortName: '地下车库',
    category: 'sports',
    description: '南北 2:1 地上电动车棚、东侧汽车坡道与南侧玻璃屋人行阶梯入口',
    mapPos: [212.0, 224.0],
    spawn: {
      kind: 'plan',
      pos: [225.0, 200.0],
      lookAt: [214.0, 224.0],
      pitch: -0.04,
    },
  },
  {
    id: 'north-gate',
    name: '北门',
    shortName: '北门',
    category: 'gate',
    description: '临翰林路北校门，直通操场与食堂广场',
    mapPos: [227.7, 58.0],
    spawn: {
      kind: 'plan',
      pos: [227.7, 78.0],
      lookAt: [227.7, 50.0],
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

export interface LandmarkArrivalZone {
  id: string;
  name: string;
  subtitle: string;
  planPos: SitePoint;
  enterRadius: number;
  maxWorldY?: number;
}

export const LANDMARK_ARRIVAL_ZONES: readonly LandmarkArrivalZone[] = [
  { id: 'room-602', name: '602 教室', subtitle: '格物楼 1F', planPos: [152.0, 409.5], enterRadius: 5.5, maxWorldY: 3.4 },
  { id: 'south-gate', name: '南大门', subtitle: '安徽省青阳中学', planPos: [228.2, 479.0], enterRadius: 15.0 },
  { id: 'zhuangyuan-bridge', name: '状元桥', subtitle: '涌泉池北端石拱桥', planPos: [278.19, 356.91], enterRadius: 9.5 },
  { id: 'yongquan-pond', name: '涌泉池', subtitle: '假山刻石与亭池', planPos: [285.2, 344.5], enterRadius: 12.0 },
  { id: 'zhixiu-pavilion', name: '执秀亭', subtitle: '水池东南岸六角亭', planPos: [291.5, 412.5], enterRadius: 12.0 },
  { id: 'library-pergola', name: '唯美长廊', subtitle: '图书馆北侧草地藤架', planPos: [216.0, 282.0], enterRadius: 14.5 },
  { id: 'main-building', name: '图书馆 M1', subtitle: '弧形主楼与北翼庭院', planPos: [242.5, 326.0], enterRadius: 21.0 },
  { id: 'binggong-building', name: '秉公楼', subtitle: '东南角教学综合楼', planPos: [330.8, 474.0], enterRadius: 20.0 },
  { id: 'athletics-field', name: '田径场', subtitle: '400 米跑道与足球场', planPos: [121.8, 151.6], enterRadius: 38.0 },
  { id: 'north-gate', name: '北门', subtitle: '临翰林路北校门', planPos: [227.7, 58.0], enterRadius: 15.0 },
  { id: 'east-gate', name: '东门', subtitle: '临校东道路东校门', planPos: [352.1, 254.8], enterRadius: 15.0 },
  { id: 'garage-se', name: '地下车库', subtitle: '操场东南地库与车棚', planPos: [212.0, 224.0], enterRadius: 15.0 },
  { id: 'teaching-blocks', name: '教学楼连廊', subtitle: '致知楼至修身楼', planPos: [137.0, 334.5], enterRadius: 17.0 },
  { id: 'art-building', name: '艺术楼 A1', subtitle: '椭圆大厅与东石材广场', planPos: [158.0, 452.0], enterRadius: 17.5 },
  { id: 'campus-pond', name: '校内水池', subtitle: '中轴水域与水泥栈道', planPos: [245.0, 381.0], enterRadius: 17.0 },
  { id: 'canteen', name: '食堂广场', subtitle: '食堂与 N1 楼南侧', planPos: [261.7, 155.0], enterRadius: 19.0 },
  { id: 'dorms', name: '学生宿舍区', subtitle: 'E1–E4 宿舍与连廊', planPos: [324.0, 328.0], enterRadius: 20.0 },
  { id: 'ball-courts', name: '东侧球场区', subtitle: '篮球与乒乓羽毛球场', planPos: [200.0, 148.0], enterRadius: 16.0 },
];

export interface LandmarkArrivalEvent {
  zone: LandmarkArrivalZone;
}

export interface LandmarkArrivalTrackerOptions {
  dwellMs?: number;
  exitMargin?: number;
  cooldownMs?: number;
}

/**
 * Hysteresis + dwell + cooldown landmark arrival detector (#042).
 * Prevents jittery re-triggers when skirting radii and suppresses spam during movement.
 */
export function createLandmarkArrivalTracker(opts?: LandmarkArrivalTrackerOptions) {
  const dwellMs = opts?.dwellMs ?? 450;
  const exitMargin = opts?.exitMargin ?? 4.5;
  const cooldownMs = opts?.cooldownMs ?? 90_000;

  let insideId: string | null = null;
  let candidateId: string | null = null;
  let candidateEnteredAt = 0;
  const lastTriggeredAt = new Map<string, number>();

  const compiled = LANDMARK_ARRIVAL_ZONES.map((zone) => {
    const [wx, wz] = locate(zone.planPos);
    return { zone, wx, wz };
  });

  return {
    reset() {
      insideId = null;
      candidateId = null;
      candidateEnteredAt = 0;
    },
    seedInside(worldX: number, worldY: number, worldZ: number, nowMs: number) {
      latestPlayerPose.x = worldX;
      latestPlayerPose.y = worldY;
      latestPlayerPose.z = worldZ;
      latestPlayerPose.atMs = nowMs;
      latestPlayerPose.valid = true;
      getActiveClassroomAudio()?.setPlayerAltitude(worldY);
      let best: { zone: LandmarkArrivalZone; d: number } | null = null;
      for (const item of compiled) {
        if (typeof item.zone.maxWorldY === 'number' && worldY > item.zone.maxWorldY) continue;
        const d = Math.hypot(worldX - item.wx, worldZ - item.wz);
        if (d <= item.zone.enterRadius && (!best || d < best.d)) {
          best = { zone: item.zone, d };
        }
      }
      insideId = best ? best.zone.id : null;
      if (best) lastTriggeredAt.set(best.zone.id, nowMs);
      candidateId = null;
      candidateEnteredAt = 0;
    },
    update(worldX: number, worldY: number, worldZ: number, nowMs: number): LandmarkArrivalEvent | null {
      latestPlayerPose.x = worldX;
      latestPlayerPose.y = worldY;
      latestPlayerPose.z = worldZ;
      latestPlayerPose.atMs = nowMs;
      latestPlayerPose.valid = true;
      getActiveClassroomAudio()?.setPlayerAltitude(worldY);
      // Hysteresis check while currently inside a landmark radius
      if (insideId) {
        const cur = compiled.find((item) => item.zone.id === insideId);
        if (cur) {
          const dist = Math.hypot(worldX - cur.wx, worldZ - cur.wz);
          const overHeight = typeof cur.zone.maxWorldY === 'number' && worldY > cur.zone.maxWorldY + 1.5;
          if (!overHeight && dist <= cur.zone.enterRadius + exitMargin) {
            return null;
          }
        }
        insideId = null;
      }

      // Find nearest landmark whose enterRadius contains the player
      let nearest: { zone: LandmarkArrivalZone; d: number } | null = null;
      for (const item of compiled) {
        if (typeof item.zone.maxWorldY === 'number' && worldY > item.zone.maxWorldY) continue;
        const d = Math.hypot(worldX - item.wx, worldZ - item.wz);
        if (d <= item.zone.enterRadius && (!nearest || d < nearest.d)) {
          nearest = { zone: item.zone, d };
        }
      }

      if (!nearest) {
        candidateId = null;
        candidateEnteredAt = 0;
        return null;
      }

      const id = nearest.zone.id;
      if (candidateId !== id) {
        candidateId = id;
        candidateEnteredAt = nowMs;
        return null;
      }

      if (nowMs - candidateEnteredAt < dwellMs) {
        return null;
      }

      insideId = id;
      candidateId = null;
      const last = lastTriggeredAt.get(id) ?? -Infinity;
      if (nowMs - last < cooldownMs) {
        return null;
      }
      lastTriggeredAt.set(id, nowMs);
      return { zone: nearest.zone };
    },
  };
}
