import * as T from 'three';
import { getActiveClassroomAudio } from '../sound/audio';
import { triggerBuildingInteraction } from '../interactions/buildingInteractions';
import { getLatestTrackedPlayerPose } from '../campus/landmarks';
import { grade, locate, queryCampus3DObstacles } from '../campus/site';
import { getMomentNarrative } from './index';
import type { CampusElectricGateState, CampusGateSystem } from '../campus/zones/gatesAndPerimeter';

export interface CornerMemorySpec {
  id: string;
  order: number;
  title: string;
  place: string;
  hint: string;
  worldPos: readonly [number, number, number];
  radius: number;
  maxDy: number;
  monologues: readonly string[];
}

const MEMORIES_STORAGE_KEY = 'weg.memories.v1';

function planPos(e: number, v: number, dy: number): readonly [number, number, number] {
  const [wx, wz] = locate([e, v]);
  return [wx, grade + dy, wz];
}

export const CORNER_MEMORIES: readonly CornerMemorySpec[] = [
  {
    id: 'note-602',
    order: 1,
    title: '602 窗边课桌纸条',
    place: '格物楼 1F · 602 教室',
    hint: '回到 602 教室靠北窗的第三排课桌旁',
    worldPos: [-3.08, 0.96, -0.73],
    radius: 2.35,
    maxDy: 2.2,
    monologues: [
      '压在练习册角下的半张草稿纸，背面用蓝黑钢笔写着一句没来得及递出去的话——',
      '「等高考完那天傍晚，我们沿着状元桥走到南门，把这四年走完。」',
    ],
  },
  {
    id: 'lock-4f5f',
    order: 2,
    title: '4F→5F 楼梯铁门锁',
    place: '格物楼 · 四楼通往五楼楼梯口',
    hint: '沿着格物楼东侧楼梯往上，到四楼尽头的铁栅门前',
    worldPos: [1.65, 14.2, -18.06],
    radius: 3.1,
    maxDy: 2.6,
    monologues: [
      '黄铜挂锁总是锁着五楼的空教室，晚自习下课总有人站在栏杆边往楼下看一眼。',
      '以为门后藏着什么秘密，后来才明白，锁住的只是当时舍不得走完的楼梯。',
    ],
  },
  {
    id: 'bridge-yuan',
    order: 3,
    title: '状元桥桥顶望水',
    place: '中轴水景 · 状元桥顶',
    hint: '跨过校内水池东岸，走上拱起的状元桥桥顶',
    worldPos: planPos(278.19, 356.91, 1.35),
    radius: 3.6,
    maxDy: 3.0,
    monologues: [
      '晚饭后总有人在桥顶停留两分钟，看教学楼的灯光一格一格落进水里。',
      '桥底下水很静，风吹过来时，连明天要背的古诗文也跟着慢了一拍。',
    ],
  },
  {
    id: 'pergola-weishi',
    order: 4,
    title: '唯是廊夜灯绿椅',
    place: '图书馆北 · 唯是长廊',
    hint: '去图书馆北面草地上的三折木架长廊里走走',
    worldPos: planPos(216.0, 282.0, 0.85),
    radius: 4.2,
    maxDy: 2.8,
    monologues: [
      '藤架底下那几张漆面略微斑驳的绿木椅，坐过早读前背单词的人，也坐过月考后沉默的人。',
      '头顶的木条把日光和路灯剪成一条一条，刚好够放下一段说不出口的心事。',
    ],
  },
  {
    id: 'stone-yongquan',
    order: 5,
    title: '涌泉池刻石',
    place: '主楼东翼 · 涌泉池假山旁',
    hint: '绕过弧形主楼东翼，去涌泉池旁的刻石看一眼',
    worldPos: planPos(285.2, 344.5, 0.95),
    radius: 4.0,
    maxDy: 2.8,
    monologues: [
      '刻石上的字在风吹日晒里淡了些，池边的草却每年春天都照样长出来。',
      '走得再远，回想起青中时，脑海里最先亮起来的往往是这一块晒暖的石头。',
    ],
  },
  {
    id: 'library-west',
    order: 6,
    title: '图书馆西门仰望天空',
    place: '弧形主楼 · 图书馆西门',
    hint: '走到弧形主楼北侧圆形庭院西门外，抬头看天',
    worldPos: planPos(225.2, 287.5, 0.9),
    radius: 4.0,
    maxDy: 2.8,
    monologues: [
      '穿过圆形庭院的玻璃门，一抬头就是被屋檐切出的一整块干净天空。',
      '那时候总觉得围墙外才是世界，却不知道抬头时这方寸天色已足够辽阔。',
    ],
  },
  {
    id: 'grandstand-wind',
    order: 7,
    title: '操场看台黄昏风',
    place: '田径场 · 西看台台阶',
    hint: '去操场西侧十跨水泥看台坐一会儿，吹吹操场的风',
    worldPos: planPos(68.0, 152.5, 1.35),
    radius: 5.5,
    maxDy: 4.2,
    monologues: [
      '坐在看台第三排的水泥台阶上，跑道上永远有人在跑完最后两圈。',
      '风从东边宿舍楼吹过来，带着草坪味和一点点还没散去的广播余音。',
    ],
  },
  {
    id: 'north-avenue',
    order: 8,
    title: '北门大道落叶树荫',
    place: '北门大道 · 香樟树荫下',
    hint: '沿着北门大道往北走，在行道树荫底下停一停',
    worldPos: planPos(226.5, 118.0, 0.9),
    radius: 4.4,
    maxDy: 2.8,
    monologues: [
      '开学、放假、国庆挂红旗、深夜走读生推车出校……脚下的柏油路记下了所有脚步。',
      '再往前几十步就是北门了——如果推开校门，门外会是什么样子呢？',
    ],
  },
];

export const ENDING_COPY_LINES: readonly string[] = [
  '在校门里面的时候，总以为外面的世界无比喧嚣、车水马龙。',
  '真等到把这道电动伸缩门彻底推开、真正跨出来，才发现——',
  '门外没有人，什么都没有。',
  '原来把这四年装得满满当当的，从来不是围墙，而是墙里的光和并肩的人。',
];

export interface StoryHudState {
  discoveredIds: string[];
  totalCount: number;
  activeMomentId: string | null;
  endingActive: boolean;
  endingBlend: number;
  gates: { id: string; name: string; isOpen: boolean; openAmount: number }[];
}

export interface StoryArcController {
  group: T.Group;
  setActiveMoment: (momentId: string | null) => void;
  update: (elapsed: number, dt: number) => void;
  discoverMemory: (id: string) => boolean;
  resetMemories: () => void;
  getState: () => StoryHudState;
  dispose: () => void;
}

const STORY_STYLE_CSS = `
#weg-story-hud {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 22;
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif;
}
body.hud-hidden #weg-story-hud,
body:not(.ready) #weg-story-hud {
  display: none !important;
}
.weg-memory-cluster {
  position: fixed;
  top: max(16px, env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  pointer-events: none;
  transition: opacity 0.35s ease;
}
body.standalone-classroom .weg-memory-cluster {
  top: max(60px, calc(env(safe-area-inset-top) + 46px));
}
.weg-memory-pill {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  border: 1px solid rgba(255, 248, 232, 0.24);
  background: rgba(18, 22, 27, 0.56);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: rgba(255, 251, 242, 0.94);
  font-size: 12.5px;
  letter-spacing: 0.08em;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
  transition: background 0.2s ease, border-color 0.2s ease, transform 0.2s ease;
}
.weg-memory-pill:hover {
  background: rgba(24, 30, 38, 0.78);
  border-color: rgba(244, 208, 138, 0.55);
}
.weg-memory-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #f4d08a;
  box-shadow: 0 0 8px rgba(244, 208, 138, 0.85);
}
.weg-memory-count {
  font-variant-numeric: tabular-nums;
  color: #f8deaa;
  font-weight: 600;
}
.weg-story-guidance {
  max-width: min(44vw, 440px);
  padding: 3px 12px;
  border-radius: 999px;
  background: rgba(16, 20, 24, 0.38);
  color: rgba(252, 246, 234, 0.78);
  font-size: 11.5px;
  letter-spacing: 0.05em;
  text-align: center;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.65);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.weg-memory-drawer-guidance {
  padding: 7px 10px;
  border-radius: 9px;
  background: rgba(244, 208, 138, 0.09);
  border: 1px solid rgba(244, 208, 138, 0.24);
  font-size: 11.5px;
  line-height: 1.5;
  color: rgba(255, 242, 212, 0.92);
}
.weg-memory-drawer {
  pointer-events: auto;
  width: min(90vw, 400px);
  max-height: min(62vh, 460px);
  overflow-y: auto;
  padding: 14px 16px;
  border-radius: 14px;
  border: 1px solid rgba(255, 248, 232, 0.22);
  background: rgba(16, 20, 25, 0.86);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  box-shadow: 0 18px 46px rgba(0, 0, 0, 0.45);
  color: rgba(255, 251, 244, 0.94);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.weg-memory-drawer[hidden] { display: none; }
.weg-memory-drawer-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  padding-bottom: 6px;
  border-bottom: 1px solid rgba(255, 250, 240, 0.12);
}
.weg-memory-drawer-title {
  font: 500 14px/1.3 "Songti SC", "STSong", serif;
  letter-spacing: 0.12em;
  color: #fae4b5;
}
.weg-memory-drawer-sub {
  font-size: 11px;
  color: rgba(255, 250, 240, 0.56);
}
.weg-memory-item {
  padding: 8px 10px;
  border-radius: 9px;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.06);
}
.weg-memory-item.collected {
  border-color: rgba(244, 208, 138, 0.28);
  background: rgba(244, 208, 138, 0.08);
}
.weg-memory-item-top {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 500;
}
.weg-memory-item-place {
  font-size: 11px;
  color: rgba(255, 245, 224, 0.58);
}
.weg-memory-item-text {
  margin-top: 4px;
  font-size: 11.5px;
  line-height: 1.55;
  color: rgba(255, 250, 242, 0.78);
}

.weg-story-prompt {
  pointer-events: auto;
  position: fixed;
  left: 50%;
  bottom: max(124px, calc(env(safe-area-inset-bottom) + 104px));
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  gap: 9px;
  padding: 8px 16px 8px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 244, 218, 0.34);
  background: rgba(20, 24, 30, 0.72);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  color: #fffaf0;
  font-size: 13px;
  letter-spacing: 0.05em;
  cursor: pointer;
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.32);
}
.weg-story-prompt[hidden] { display: none; }
.weg-story-prompt-key {
  display: inline-grid;
  place-items: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  border-radius: 6px;
  background: rgba(244, 208, 138, 0.22);
  border: 1px solid rgba(244, 208, 138, 0.55);
  color: #f9dea3;
  font-size: 11.5px;
  font-weight: 600;
}

.weg-story-monologue {
  position: fixed;
  left: 50%;
  bottom: max(54px, calc(env(safe-area-inset-bottom) + 46px));
  transform: translateX(-50%);
  width: min(88vw, 640px);
  text-align: center;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.65s ease, transform 0.65s ease;
}
.weg-story-monologue.visible {
  opacity: 1;
}
.weg-story-monologue.yielded {
  opacity: 0 !important;
}
.weg-story-monologue-tag {
  font-size: 11px;
  letter-spacing: 0.18em;
  color: rgba(248, 224, 174, 0.88);
  margin-bottom: 4px;
  text-shadow: 0 1px 8px rgba(0, 0, 0, 0.8);
}
.weg-story-monologue-line {
  font: 400 clamp(14px, 1.8vw, 17px)/1.7 "Songti SC", "STSong", "PingFang SC", serif;
  letter-spacing: 0.08em;
  color: #fffef9;
  text-shadow: 0 2px 12px rgba(8, 12, 18, 0.85);
}

/* Outside-gate quiet pale void veil & restrained ending epilogue */
.weg-ending-veil {
  position: fixed;
  inset: 0;
  pointer-events: none;
  opacity: 0;
  background: radial-gradient(
    circle at 50% 42%,
    rgba(244, 246, 249, 0.34) 0%,
    rgba(238, 242, 247, 0.72) 48%,
    rgba(232, 237, 244, 0.93) 100%
  );
  backdrop-filter: saturate(0.32) brightness(1.06);
  -webkit-backdrop-filter: saturate(0.32) brightness(1.06);
  transition: opacity 0.45s ease;
}
.weg-ending-panel {
  position: fixed;
  left: 50%;
  bottom: max(48px, calc(env(safe-area-inset-bottom) + 38px));
  transform: translateX(-50%);
  width: min(88vw, 660px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  text-align: center;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.85s ease;
}
.weg-ending-panel.visible {
  opacity: 1;
}
.weg-ending-lines {
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.weg-ending-line {
  font: 400 clamp(14px, 1.9vw, 18px)/1.75 "Songti SC", "STSong", "PingFang SC", serif;
  letter-spacing: 0.1em;
  color: #1f2730;
  text-shadow: 0 1px 10px rgba(255, 255, 255, 0.85);
  opacity: 0;
  transform: translateY(6px);
  transition: opacity 0.9s ease, transform 0.9s ease;
}
.weg-ending-line.shown {
  opacity: 1;
  transform: translateY(0);
}
.weg-ending-return-btn {
  pointer-events: auto;
  margin-top: 6px;
  padding: 9px 22px;
  border-radius: 999px;
  border: 1px solid rgba(36, 46, 58, 0.28);
  background: rgba(255, 255, 255, 0.78);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: #1e2730;
  font-size: 13px;
  letter-spacing: 0.12em;
  cursor: pointer;
  box-shadow: 0 10px 26px rgba(20, 28, 38, 0.12);
  opacity: 0;
  transition: opacity 0.8s ease, background 0.2s ease, transform 0.2s ease;
}
.weg-ending-return-btn.shown {
  opacity: 1;
}
.weg-ending-return-btn:hover {
  background: rgba(255, 255, 255, 0.96);
  transform: translateY(-1px);
}
@media (min-width: 960px) and (max-width: 1279px) and (min-height: 541px) {
  .weg-story-guidance {
    display: none;
  }
}
@media (max-width: 959px) and (min-height: 541px) {
  .weg-story-guidance {
    display: none;
  }
  .weg-memory-cluster {
    top: calc(18px + env(safe-area-inset-top) + 136px);
    left: max(20px, env(safe-area-inset-left));
    transform: none;
    align-items: flex-start;
  }
  .weg-memory-pill {
    height: 30px;
    padding: 0 11px;
    gap: 6px;
    font-size: 11.5px;
  }
  .weg-memory-drawer {
    width: min(calc(100vw - 24px), 360px);
    max-height: min(52dvh, 380px);
  }
}
@media (max-width: 760px) and (min-height: 541px) {
  .weg-memory-cluster {
    top: calc(18px + env(safe-area-inset-top) + 144px);
    left: max(10px, env(safe-area-inset-left));
  }
}
@media (max-height: 540px) {
  .weg-story-guidance {
    display: none;
  }
  .weg-memory-cluster {
    top: calc(10px + env(safe-area-inset-top) + 38px);
    left: calc(max(12px, env(safe-area-inset-left)) + 90px);
    transform: none;
    align-items: flex-start;
  }
  .weg-memory-pill {
    height: 28px;
    padding: 0 10px;
    gap: 6px;
    font-size: 11px;
  }
  .weg-memory-drawer {
    width: min(calc(100vw - 120px), 360px);
    max-height: calc(100dvh - 104px);
  }
  .weg-story-monologue {
    bottom: max(94px, calc(env(safe-area-inset-bottom) + 90px));
    width: min(calc(100vw - 336px), 500px);
  }
  .weg-story-monologue-tag {
    font-size: 10px;
    margin-bottom: 2px;
  }
  .weg-story-monologue-line {
    font-size: 13px;
    line-height: 1.45;
  }
  .weg-story-prompt {
    bottom: max(96px, calc(env(safe-area-inset-bottom) + 92px));
    max-width: calc(100vw - 320px);
    padding: 6px 12px;
    font-size: 12px;
  }
  .weg-ending-panel {
    bottom: max(22px, calc(env(safe-area-inset-bottom) + 18px));
    gap: 8px;
  }
  .weg-ending-line {
    font-size: 13.5px;
    line-height: 1.5;
  }
}
@media (min-height: 541px) and (max-width: 680px), (min-height: 541px) and (max-width: 959px) {
  body[data-weg-mobile-host="1"] .weg-story-monologue {
    bottom: max(290px, calc(env(safe-area-inset-bottom) + 278px));
    width: min(84vw, 336px);
  }
  body[data-weg-mobile-host="1"] .weg-story-monologue-tag {
    font-size: 10.5px;
  }
  body[data-weg-mobile-host="1"] .weg-story-monologue-line {
    font-size: 14px;
    line-height: 1.58;
  }
  body[data-weg-mobile-host="1"] .weg-story-prompt {
    bottom: max(268px, calc(env(safe-area-inset-bottom) + 258px));
    max-width: 82vw;
    font-size: 12px;
    padding: 7px 13px;
  }
}
@media (min-height: 541px) and (max-width: 680px) {
  .weg-story-monologue {
    bottom: max(290px, calc(env(safe-area-inset-bottom) + 278px));
    width: min(84vw, 336px);
  }
  .weg-story-monologue-tag {
    font-size: 10.5px;
  }
  .weg-story-monologue-line {
    font-size: 14px;
    line-height: 1.58;
  }
  .weg-story-prompt {
    bottom: max(268px, calc(env(safe-area-inset-bottom) + 258px));
    max-width: 82vw;
    font-size: 12px;
    padding: 7px 13px;
  }
}
body[data-weg-mobile-host="1"] .weg-story-prompt-key {
  display: none;
}
`;

export function createStoryArcController(
  gateSystem: CampusGateSystem | null,
  onReturnInsideCampus?: () => void,
): StoryArcController {
  const root = new T.Group();
  root.name = 'story-arc-world';

  // --- 1. 3D Corner Memory Motes & Ending Horizon Mist ---
  const orbGeo = new T.SphereGeometry(0.14, 16, 12);
  const haloGeo = new T.RingGeometry(0.24, 0.34, 24);
  haloGeo.rotateX(-Math.PI * 0.5);

  const motes: {
    spec: CornerMemorySpec;
    orb: T.Mesh;
    halo: T.Mesh;
    orbMat: T.MeshBasicMaterial;
    haloMat: T.MeshBasicMaterial;
    baseY: number;
  }[] = [];

  for (const spec of CORNER_MEMORIES) {
    const orbMat = new T.MeshBasicMaterial({
      color: 0xffe4a8,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const haloMat = new T.MeshBasicMaterial({
      color: 0xf7cf84,
      transparent: true,
      opacity: 0.42,
      side: T.DoubleSide,
      depthWrite: false,
    });
    const orb = new T.Mesh(orbGeo, orbMat);
    orb.position.set(spec.worldPos[0], spec.worldPos[1], spec.worldPos[2]);
    const halo = new T.Mesh(haloGeo, haloMat);
    halo.position.set(spec.worldPos[0], spec.worldPos[1] - 0.35, spec.worldPos[2]);
    root.add(orb, halo);
    motes.push({ spec, orb, halo, orbMat, haloMat, baseY: spec.worldPos[1] });
  }

  // Pale empty horizon mist dome surrounding the player once stepping outside campus gates
  const endingDomeGeo = new T.SphereGeometry(26, 28, 16);
  const endingDomeMat = new T.MeshBasicMaterial({
    color: 0xeef2f6,
    transparent: true,
    opacity: 0,
    side: T.BackSide,
    depthWrite: false,
    fog: false,
  });
  const endingDome = new T.Mesh(endingDomeGeo, endingDomeMat);
  endingDome.visible = false;
  root.add(endingDome);

  // --- 2. Persistent Collected State ---
  const discovered = new Set<string>();
  try {
    const saved = JSON.parse(localStorage.getItem(MEMORIES_STORAGE_KEY) ?? '[]');
    if (Array.isArray(saved)) {
      for (const id of saved) {
        if (typeof id === 'string' && CORNER_MEMORIES.some((m) => m.id === id)) {
          discovered.add(id);
        }
      }
    }
  } catch {
    /* ignore storage error */
  }

  const saveDiscovered = () => {
    try {
      localStorage.setItem(MEMORIES_STORAGE_KEY, JSON.stringify([...discovered]));
    } catch {
      /* ignore */
    }
  };

  // --- 3. Mount Restrained Story HUD ---
  let styleEl = document.getElementById('weg-story-style') as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'weg-story-style';
    styleEl.textContent = STORY_STYLE_CSS;
    document.head.appendChild(styleEl);
  }

  const existingHud = document.getElementById('weg-story-hud');
  if (existingHud) existingHud.remove();

  const hud = document.createElement('div');
  hud.id = 'weg-story-hud';
  hud.innerHTML = `
    <div class="weg-ending-veil" data-el="ending-veil"></div>
    <div class="weg-memory-cluster">
      <button type="button" class="weg-memory-pill" data-el="pill" aria-expanded="false">
        <span class="weg-memory-dot" aria-hidden="true"></span>
        <span>记忆收录</span>
        <span class="weg-memory-count" data-el="count">0 / ${CORNER_MEMORIES.length}</span>
      </button>
      <div class="weg-story-guidance" data-el="guidance"></div>
      <div class="weg-memory-drawer" data-el="drawer" hidden>
        <div class="weg-memory-drawer-head">
          <span class="weg-memory-drawer-title">青阳记忆收录</span>
          <span class="weg-memory-drawer-sub">散落在校园八处的微光</span>
        </div>
        <div class="weg-memory-drawer-guidance" data-el="drawer-guidance"></div>
        <div data-el="drawer-list"></div>
      </div>
    </div>
    <button type="button" class="weg-story-prompt" data-el="prompt" hidden>
      <span class="weg-story-prompt-key">E</span>
      <span data-el="prompt-label"></span>
    </button>
    <div class="weg-story-monologue" data-el="monologue" aria-live="polite">
      <div class="weg-story-monologue-tag" data-el="monologue-tag"></div>
      <div class="weg-story-monologue-line" data-el="monologue-line"></div>
    </div>
    <div class="weg-ending-panel" data-el="ending-panel" aria-live="polite">
      <div class="weg-ending-lines" data-el="ending-lines"></div>
      <button type="button" class="weg-ending-return-btn" data-el="ending-return">回到校园当下</button>
    </div>
  `;
  document.body.appendChild(hud);

  const q = <E extends HTMLElement>(sel: string) => hud.querySelector<E>(sel)!;
  const pillBtn = q<HTMLButtonElement>('[data-el="pill"]');
  const countEl = q<HTMLElement>('[data-el="count"]');
  const guidanceEl = q<HTMLElement>('[data-el="guidance"]');
  const drawerEl = q<HTMLElement>('[data-el="drawer"]');
  const drawerGuidanceEl = q<HTMLElement>('[data-el="drawer-guidance"]');
  const drawerListEl = q<HTMLElement>('[data-el="drawer-list"]');
  const promptBtn = q<HTMLButtonElement>('[data-el="prompt"]');
  const promptLabelEl = q<HTMLElement>('[data-el="prompt-label"]');
  const monologueWrap = q<HTMLElement>('[data-el="monologue"]');
  const monologueTagEl = q<HTMLElement>('[data-el="monologue-tag"]');
  const monologueLineEl = q<HTMLElement>('[data-el="monologue-line"]');
  const endingVeil = q<HTMLElement>('[data-el="ending-veil"]');
  const endingPanel = q<HTMLElement>('[data-el="ending-panel"]');
  const endingLinesWrap = q<HTMLElement>('[data-el="ending-lines"]');
  const endingReturnBtn = q<HTMLButtonElement>('[data-el="ending-return"]');

  const endingLineEls: HTMLElement[] = ENDING_COPY_LINES.map((text) => {
    const p = document.createElement('div');
    p.className = 'weg-ending-line';
    p.textContent = text;
    endingLinesWrap.appendChild(p);
    return p;
  });

  let activeMomentId: string | null = null;
  let nearbyMemory: CornerMemorySpec | null = null;
  let nearbyDwellSec = 0;
  let nearbyGate: CampusElectricGateState | null = null;
  let endingActive = false;
  let endingBlend = 0;
  let endingStartedAtMs = 0;
  let readySeconds = 0;
  let lastPlayerX = 0;
  let lastPlayerZ = 0;

  const RETRACT_DOOR_IDS: Record<CampusElectricGateState['id'], readonly string[]> = {
    'gate-south': ['gate-south-retract'],
    'gate-north': ['gate-north-retract-w', 'gate-north-retract-e'],
    'gate-east': ['gate-east-retract'],
  };

  const isBuildingRetractOpen = (gate: CampusElectricGateState): boolean => {
    const doorIds = RETRACT_DOOR_IDS[gate.id];
    const cols = queryCampus3DObstacles(gate.worldX, gate.worldZ, grade - 0.2, grade + 1.5, 11.0);
    // When all matching building-interior gate colliders are open (omitted by queryCampus3DObstacles), it is open
    return doorIds.every((did) => !cols.some((c) => c.tag === `door:${did}`));
  };

  const prevInteriorOpen = new Map<CampusElectricGateState['id'], boolean>();
  const syncBuildingRetractDoors = (gate: CampusElectricGateState, open: boolean) => {
    const doorIds = RETRACT_DOOR_IDS[gate.id];
    const cols = queryCampus3DObstacles(gate.worldX, gate.worldZ, grade - 0.2, grade + 1.5, 11.0);
    for (const did of doorIds) {
      const currentlyClosed = cols.some((c) => c.tag === `door:${did}`);
      if (open && currentlyClosed) {
        triggerBuildingInteraction(did, { x: gate.worldX, y: grade + 1.54, z: gate.worldZ });
      } else if (!open && !currentlyClosed) {
        triggerBuildingInteraction(did, { x: gate.worldX + 20, y: grade + 1.54, z: gate.worldZ + 20 });
      }
    }
  };

  let monologueQueue: { tag: string; line: string; holdSec: number }[] = [];
  let monologueActiveTimer = 0;

  const enqueueMonologue = (tag: string, lines: readonly string[], holdSec = 4.6, replace = true) => {
    const items = lines.map((line) => ({ tag, line, holdSec }));
    if (replace) {
      monologueQueue = items;
      monologueActiveTimer = 0;
    } else {
      monologueQueue.push(...items);
    }
    showNextMonologue();
  };

  const showNextMonologue = () => {
    const next = monologueQueue.shift();
    if (!next) {
      monologueWrap.classList.remove('visible');
      return;
    }
    monologueTagEl.textContent = next.tag;
    monologueLineEl.textContent = next.line;
    monologueWrap.classList.add('visible');
    monologueActiveTimer = next.holdSec;
  };

  const renderDrawerAndPill = () => {
    const cnt = discovered.size;
    countEl.textContent = `${cnt} / ${CORNER_MEMORIES.length}`;

    // Gentle non-intrusive guidance whisper
    const remaining = CORNER_MEMORIES.filter((m) => !discovered.has(m.id));
    let guidanceText = '';
    if (endingActive) {
      guidanceText = '校门之外 · 一片安静的留白';
    } else if (cnt === CORNER_MEMORIES.length) {
      guidanceText = '8 处记忆已收拢齐整，去推开南大门 / 北门 / 东门走出去看看吧';
    } else if (cnt >= 3) {
      guidanceText = `已收拢 ${cnt} 段记忆 · 校门电动伸缩门已解锁，或继续寻访剩余 ${remaining.length} 处角落`;
    } else if (remaining.length > 0) {
      const nextSpot = remaining[0];
      guidanceText = `轻轻漫步即可：${nextSpot.hint}`;
    }
    guidanceEl.textContent = guidanceText;
    drawerGuidanceEl.textContent = guidanceText;

    drawerListEl.replaceChildren();
    for (const m of CORNER_MEMORIES) {
      const has = discovered.has(m.id);
      const card = document.createElement('div');
      card.className = has ? 'weg-memory-item collected' : 'weg-memory-item';
      const top = document.createElement('div');
      top.className = 'weg-memory-item-top';
      const name = document.createElement('span');
      name.textContent = has ? `${m.order}. ${m.title}` : `${m.order}. 未收拢的角落`;
      const place = document.createElement('span');
      place.className = 'weg-memory-item-place';
      place.textContent = m.place;
      top.append(name, place);

      const body = document.createElement('div');
      body.className = 'weg-memory-item-text';
      body.textContent = has ? m.monologues.join(' ') : m.hint;
      card.append(top, body);
      drawerListEl.appendChild(card);
    }
  };

  pillBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const openingDrawer = drawerEl.hidden;
    drawerEl.hidden = !openingDrawer;
    pillBtn.setAttribute('aria-expanded', String(openingDrawer));
  });

  const discoverMemory = (id: string): boolean => {
    const spec = CORNER_MEMORIES.find((m) => m.id === id);
    if (!spec) return false;
    const isNew = !discovered.has(id);
    if (isNew) {
      discovered.add(id);
      saveDiscovered();
      renderDrawerAndPill();
      getActiveClassroomAudio()?.playMemoryChime(spec.order - 1);
    }
    enqueueMonologue(`记忆收录（${discovered.size} / ${CORNER_MEMORIES.length}）· ${spec.title}`, spec.monologues, 4.8, true);
    return isNew;
  };

  const triggerGateInteraction = (gate: CampusElectricGateState, skipBuildingSync = false) => {
    const opening = gate.toggle();
    if (!skipBuildingSync) {
      syncBuildingRetractDoors(gate, opening);
    }
    getActiveClassroomAudio()?.playElectricGate(opening);
    if (opening) {
      enqueueMonologue(
        `${gate.name} · 电动伸缩门`,
        discovered.size >= 3
          ? ['电机低鸣响起，不锈钢伸缩门缓缓向两侧收拢——踏出这道门，去看看外面吧。']
          : ['电动伸缩门缓缓向两侧退开。校内还有一些旧记忆在等，不过随时都能走出去看看。'],
        4.4,
        true,
      );
    }
  };

  const handleInteractAction = (): boolean => {
    if (nearbyMemory && !discovered.has(nearbyMemory.id)) {
      discoverMemory(nearbyMemory.id);
      return true;
    }
    if (nearbyGate) {
      // Check on next microtask whether controls.ts already toggled the building-door gate
      const targetGate = nearbyGate;
      const beforeInteriorOpen = isBuildingRetractOpen(targetGate);
      window.setTimeout(() => {
        const afterInteriorOpen = isBuildingRetractOpen(targetGate);
        if (afterInteriorOpen !== beforeInteriorOpen) {
          if (targetGate.isOpen !== afterInteriorOpen) {
            targetGate.setOpen(afterInteriorOpen);
            getActiveClassroomAudio()?.playElectricGate(afterInteriorOpen);
            if (afterInteriorOpen) {
              enqueueMonologue(
                `${targetGate.name} · 电动伸缩门`,
                discovered.size >= 3
                  ? ['电机低鸣响起，不锈钢伸缩门缓缓向两侧收拢——踏出这道门，去看看外面吧。']
                  : ['电动伸缩门缓缓向两侧退开。校内还有一些旧记忆在等，不过随时都能走出去看看。'],
                4.4,
                true,
              );
            }
          }
        } else {
          triggerGateInteraction(targetGate, false);
        }
      }, 0);
      return true;
    }
    return false;
  };

  promptBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    handleInteractAction();
  });

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.isComposing || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!document.body.classList.contains('ready')) return;
    if (e.code === 'KeyE') {
      handleInteractAction();
    } else if (e.code === 'Escape' && !drawerEl.hidden) {
      drawerEl.hidden = true;
      pillBtn.setAttribute('aria-expanded', 'false');
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const returnInsideCampus = () => {
    endingActive = false;
    endingStartedAtMs = 0;
    const audio = getActiveClassroomAudio();
    audio?.setEndingQuiet(0);
    audio?.setBgmCue(activeMomentId ? (getMomentNarrative(activeMomentId)?.bgmCue ?? 'present') : 'present', 1800);
    if (onReturnInsideCampus) {
      onReturnInsideCampus();
    } else {
      try {
        const classroom = (window as unknown as { __classroom?: { teleportTo?: (id: string) => boolean } }).__classroom;
        if (classroom?.teleportTo?.('south-plaza')) return;
      } catch {
        /* ignore */
      }
      try {
        const selfSchool = (window as unknown as { school?: { teleportTo?: (id: string) => boolean } }).school;
        if (selfSchool?.teleportTo?.('south-plaza')) return;
      } catch {
        /* ignore */
      }
      try {
        const parentHost = (window.parent as unknown as { __school?: { teleportTo?: (id: string) => boolean } }).__school;
        parentHost?.teleportTo?.('south-plaza');
      } catch {
        /* ignore */
      }
    }
  };
  endingReturnBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    returnInsideCampus();
  });

  renderDrawerAndPill();

  const update = (elapsed: number, dt: number) => {
    const safeDt = Math.max(0.001, Math.min(dt, 0.1));
    if (document.body.classList.contains('ready')) {
      readySeconds += safeDt;
    }

    // 1. Update animated electric gates & keep buildingInteriors retract doors synced
    if (gateSystem) {
      for (const g of gateSystem.gates) {
        const bOpen = isBuildingRetractOpen(g);
        const prevB = prevInteriorOpen.get(g.id) ?? false;
        if (bOpen !== prevB) {
          prevInteriorOpen.set(g.id, bOpen);
          if (g.isOpen !== bOpen) g.setOpen(bOpen);
        } else if (g.isOpen !== bOpen) {
          syncBuildingRetractDoors(g, g.isOpen);
          prevInteriorOpen.set(g.id, g.isOpen);
        }
      }
      gateSystem.update(safeDt);
    }

    // 2. Monologue timer (yield gracefully while teacher #line dialogue is visible so subtitles never overlap)
    const teacherLineActive = Boolean(document.getElementById('line')?.textContent?.trim());
    monologueWrap.classList.toggle('yielded', teacherLineActive);
    if (!teacherLineActive && monologueActiveTimer > 0) {
      monologueActiveTimer -= safeDt;
      if (monologueActiveTimer <= 0) {
        showNextMonologue();
      }
    }

    // 3. Read tracked player position
    const pose = getLatestTrackedPlayerPose();
    const px = pose.valid ? pose.x : lastPlayerX;
    const py = pose.valid ? pose.y : 0;
    const pz = pose.valid ? pose.z : lastPlayerZ;
    lastPlayerX = px;
    lastPlayerZ = pz;

    // 4. Animate 3D corner memory motes & detect proximity
    let closestUncollected: CornerMemorySpec | null = null;
    let closestDist = Infinity;

    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      const collected = discovered.has(m.spec.id);
      const bob = Math.sin(elapsed * 2.1 + i * 0.9) * 0.12;
      m.orb.position.y = m.baseY + bob;
      m.halo.rotation.z = elapsed * 0.55 + i;
      const pulse = 0.72 + 0.28 * Math.sin(elapsed * 2.8 + i);
      m.orbMat.opacity = collected ? 0.16 : 0.84 * pulse;
      m.haloMat.opacity = collected ? 0.08 : 0.44 * pulse;
      m.orb.scale.setScalar(collected ? 0.62 : 0.92 + 0.12 * pulse);

      if (!collected && pose.valid && readySeconds > 1.2) {
        const horiz = Math.hypot(px - m.spec.worldPos[0], pz - m.spec.worldPos[2]);
        const dy = Math.abs(py - m.spec.worldPos[1]);
        if (horiz <= m.spec.radius && dy <= m.spec.maxDy && horiz < closestDist) {
          closestDist = horiz;
          closestUncollected = m.spec;
        }
      }
    }

    if (closestUncollected) {
      if (nearbyMemory?.id === closestUncollected.id) {
        nearbyDwellSec += safeDt;
        if (nearbyDwellSec >= 0.65) {
          discoverMemory(closestUncollected.id);
          nearbyDwellSec = 0;
        }
      } else {
        nearbyMemory = closestUncollected;
        nearbyDwellSec = 0;
      }
    } else {
      nearbyMemory = null;
      nearbyDwellSec = 0;
    }

    // 5. Electric gate proximity
    nearbyGate = pose.valid && gateSystem ? gateSystem.findNearbyGate(px, py, pz, 7.6) : null;

    // 6. Contextual action prompt (avoid double prompt pill when controls #action-prompt is visible for a gate)
    const controlsPromptVisible = !document.getElementById('action-prompt')?.hidden;
    if (nearbyMemory && !discovered.has(nearbyMemory.id)) {
      promptBtn.hidden = false;
      promptLabelEl.textContent = `拾起回忆 · ${nearbyMemory.title}`;
    } else if (nearbyGate && !controlsPromptVisible) {
      promptBtn.hidden = false;
      if (!nearbyGate.isOpen) {
        const rem = Math.max(0, 3 - discovered.size);
        const touchHost = document.body.dataset.wegMobileHost === '1';
        promptLabelEl.textContent =
          rem > 0
            ? `推开${nearbyGate.name}电动伸缩门（似乎还差 ${rem} 段回忆未收拢 · ${touchHost ? '轻触' : '按 E '}仍可直接推开）`
            : `打开${nearbyGate.name}电动伸缩门`;
      } else {
        promptLabelEl.textContent = `合上${nearbyGate.name}电动伸缩门`;
      }
    } else {
      promptBtn.hidden = true;
    }

    // 7. Outside-gate ending detection & pale void transition
    const isOutside =
      Boolean(pose.valid && gateSystem?.isOutsideCampusThreshold(px, pz)) && py < grade + 4.5;
    if (isOutside !== endingActive) {
      endingActive = isOutside;
      renderDrawerAndPill();
      const audio = getActiveClassroomAudio();
      if (endingActive) {
        endingStartedAtMs = performance.now();
        monologueQueue = [];
        monologueWrap.classList.remove('visible');
        audio?.setBgmCue('ending', 2400);
      } else {
        audio?.setEndingQuiet(0);
        const fallbackCue = activeMomentId ? (getMomentNarrative(activeMomentId)?.bgmCue ?? 'present') : 'present';
        audio?.setBgmCue(fallbackCue, 2200);
      }
    }

    const targetBlend = endingActive ? 1 : 0;
    endingBlend += (targetBlend - endingBlend) * Math.min(1, safeDt * 1.45);
    if (endingBlend > 0.01) {
      endingDome.visible = true;
      endingDome.position.set(px, py + 1.5, pz);
      endingDomeMat.opacity = endingBlend * 0.78;
      endingVeil.style.opacity = String((endingBlend * 0.92).toFixed(3));
      getActiveClassroomAudio()?.setEndingQuiet(endingBlend);
    } else {
      endingDome.visible = false;
      endingVeil.style.opacity = '0';
    }

    if (endingActive) {
      const wallElapsedSec = (performance.now() - endingStartedAtMs) / 1000;
      endingPanel.classList.add('visible');
      endingLineEls.forEach((el, idx) => {
        el.classList.toggle('shown', wallElapsedSec >= 0.4 + idx * 1.15);
      });
      endingReturnBtn.classList.toggle('shown', wallElapsedSec >= 0.4 + endingLineEls.length * 1.15 + 0.3);
    } else {
      endingPanel.classList.remove('visible');
      endingLineEls.forEach((el) => el.classList.remove('shown'));
      endingReturnBtn.classList.remove('shown');
    }
  };

  const setActiveMoment = (momentId: string | null) => {
    activeMomentId = momentId;
    const audio = getActiveClassroomAudio();
    const narr = getMomentNarrative(momentId);
    if (narr) {
      audio?.setBgmCue(narr.bgmCue, 2200);
      enqueueMonologue(`${narr.timeLabel} · ${narr.location}`, narr.monologues, 5.2, true);
    } else {
      audio?.setBgmCue('present', 2200);
      monologueQueue = [];
      monologueWrap.classList.remove('visible');
    }
  };

  const getState = (): StoryHudState => ({
    discoveredIds: [...discovered],
    totalCount: CORNER_MEMORIES.length,
    activeMomentId,
    endingActive,
    endingBlend: +endingBlend.toFixed(3),
    gates: (gateSystem?.gates ?? []).map((g) => ({
      id: g.id,
      name: g.name,
      isOpen: g.isOpen,
      openAmount: +g.openAmount.toFixed(3),
    })),
  });

  const controller: StoryArcController = {
    group: root,
    setActiveMoment,
    update,
    discoverMemory,
    resetMemories() {
      discovered.clear();
      saveDiscovered();
      renderDrawerAndPill();
    },
    getState,
    dispose() {
      if (debugHost.__wegStory === controller) delete debugHost.__wegStory;
      window.removeEventListener('keydown', onKeyDown);
      hud.remove();
      orbGeo.dispose();
      haloGeo.dispose();
      endingDomeGeo.dispose();
      endingDomeMat.dispose();
      for (const m of motes) {
        m.orbMat.dispose();
        m.haloMat.dispose();
      }
      root.removeFromParent();
    },
  };

  // Expose lightweight story QA handle on window for verification & /classroom/
  const debugHost = window as Window & { __wegStory?: StoryArcController };
  debugHost.__wegStory = controller;
  return controller;
}
