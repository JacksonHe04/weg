declare const __WEG_VERSION__: string
export const APP_VERSION = __WEG_VERSION__

export interface ChangelogEntry {
  readonly version: string
  readonly date: string
  readonly title: string
  readonly items: readonly string[]
  readonly highlight?: boolean
}

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    version: '0.0.167',
    date: '2026-12-22',
    title: '声音与此刻切换',
    items: [
      '静音按钮与键盘 M 同步显示声音状态。切换此刻时，不再重复处理同一次状态变化。',
      '修正国庆黄昏加载页的年份，保留无法读取的本机此刻记录。',
    ],
  },
  {
    version: '0.0.161',
    date: '2026-12-22',
    title: '访问统计偏好',
    items: ['新增浏览器统计偏好，可将本浏览器的历史和后续访问排除在统计之外。'],
  },
  {
    version: '0.0.157',
    date: '2026-12-22',
    title: '访问来源统计',
    items: ['进场时只记录来源分类，不再随启动记录发送完整页面地址。'],
  },
  {
    version: '0.0.156',
    date: '2026-12-22',
    title: '进场体验观测',
    items: ['分开统计网页加载、校园画面出现和首次移动输入，帮助定位进场和操作卡顿。'],
  },
  {
    version: '0.0.155',
    date: '2026-12-22',
    title: '开场加载恢复',
    items: [
      '版本切换时遇到入口脚本加载失败，页面会自动重试一次。',
      '慢速网络下减少肥咕嘎模型的重复下载。',
    ],
  },
  {
    version: '0.0.154',
    date: '2026-12-22',
    title: '弱网加载优化',
    items: ['弱网下给正在下载的贴图和人物模型留出更多时间，减少中途重下。'],
  },
  {
    version: '0.0.153',
    date: '2026-12-22',
    title: '国内校园资源加速',
    highlight: true,
    items: [
      '校园资源接入国内加速节点，无法连接时会自动从原站加载。',
      '优先加载当前时空的人物和眼前的材质，其余细节在进入后补齐。',
      '手机和电脑从较轻的画质起步，再按实测帧率调整。',
    ],
  },
  {
    version: '0.0.152',
    date: '2026-12-22',
    title: '弱网进校与校园漫游优化',
    items: [
      '网络较慢时先用基础材质和简化模型进入校园，部分贴图会在首帧后补齐。',
      '加载页会显示搭建校园、准备光影和绘制第一帧的进度。',
      '草坪跟随视野附近的区域分批生成，远处教室和停放车辆减少重复绘制。',
    ],
  },
  {
    version: '0.0.148',
    date: '2026-12-16',
    title: '全校畅游、校园记忆与手机零重叠精修',
    items: [
      '首屏加载大幅减负，自动适配设备画质与内存，手机与轻量电脑都能稳稳进入校园。',
      '全校 369 扇门与电动伸缩校门均可推开进出，地下车库斜坡、操场西看台内廊与全部楼栋彻底贯通。',
      '池塘与明渠支持真实入水游泳、水下视角与水声波纹；手机横竖屏完整触控与零重叠 HUD 就绪。',
      '上线 5 段「过去此刻」时间线、8 处散落校园角落记忆收录、校门之外留白终局与多轨动态配乐音效。',
      '重绘自然晴空与双层积云、全校立体密实草坪，并对照实拍精修 23 处校门、水池、桥面与楼宇细节。',
    ],
  },
  {
    version: '0.0.137',
    date: '2026-12-16',
    title: '手机双端操控补齐与站内更新日志',
    items: [
      '全面优化小屏幕竖屏与横屏安全区排布，避免顶部按钮、小地图与切换箭头遮挡。',
      '设置面板底部新增版本号与更新日志弹窗入口，随时查看版本变化与体验优化记录。',
    ],
  },
  {
    version: '0.0.130',
    date: '2026-12-15',
    title: '全校贯通、视角切换与统一设置面板',
    items: [
      '开放校园建筑室内通道、楼梯与屋顶漫游，并完善立体碰撞边界。',
      '支持第一人称与第三人称视角切换、校园载具驾驶及多色校服配饰搭配。',
      '新增冬日厚雪天气与节日主题氛围，整合时间、天空、天气与截图至统一设置面板。',
    ],
  },
  {
    version: '0.0.90',
    date: '2026-12-14',
    title: '教学楼交互、天气解耦与全局质感升级',
    items: [
      '新增教学楼门帘掀开、二楼翻窗进出露台及五楼铁栅门开锁交互。',
      '彻底解耦时间与天气引擎，升级物理大气天空、动态云层与真实日夜反射。',
      '全校园立面与地面升级写实质感，并加入校园师生实体碰撞与主动避让。',
    ],
  },
  {
    version: '0.0.55',
    date: '2026-12-13',
    title: '青阳中学 3D 实时世界平台上线',
    items: [
      '根页直接进入青阳中学 3D 校园，同步保留世界模型专题导览页面。',
      '推出 1:1 实时演进的现实世界与 60 倍速回放的过去此刻双时间态体验。',
      '上线实时矢量雷达小地图、全校 14 地标一键传送及统一弧线俯瞰运镜。',
    ],
  },
  {
    version: '0.0.11',
    date: '2026-11-22',
    title: '世界模型导览页发布',
    items: [
      '上线面向中文读者的世界模型专题导览、时间线与预测误差交互沙盒。',
    ],
  },
]

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

export interface RenderChangelogOptions {
  showVersion?: boolean
}

export function renderChangelogHtml(
  entries: readonly ChangelogEntry[] = CHANGELOG_ENTRIES,
  options: RenderChangelogOptions = {},
): string {
  const showVersion = options.showVersion ?? true
  const headerHtml = showVersion
    ? `<header class="weg-changelog-head"><span class="weg-changelog-label">当前版本</span><code class="weg-changelog-version">v${escapeHtml(APP_VERSION)}</code></header>`
    : ''

  const listHtml = entries
    .map(entry => {
      const itemsHtml = entry.items
        .map(item => `<li>${escapeHtml(item)}</li>`)
        .join('')
      const highlightAttr = entry.highlight ? ' data-highlight="true"' : ''
      return [
        `<li class="weg-changelog-item"${highlightAttr}>`,
        `<div class="weg-changelog-meta">`,
        `<span class="weg-changelog-ver">v${escapeHtml(entry.version)}</span>`,
        `<time class="weg-changelog-date" datetime="${escapeHtml(entry.date)}">${escapeHtml(entry.date)}</time>`,
        `</div>`,
        `<h3 class="weg-changelog-title">${escapeHtml(entry.title)}</h3>`,
        `<ul class="weg-changelog-notes">${itemsHtml}</ul>`,
        `</li>`,
      ].join('')
    })
    .join('')

  return `<section class="weg-changelog" aria-label="更新日志">${headerHtml}<ol class="weg-changelog-list">${listHtml}</ol></section>`
}
