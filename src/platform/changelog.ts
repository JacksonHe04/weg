import { version as packageVersion } from '../../package.json'

export const APP_VERSION: string = packageVersion

export interface ChangelogEntry {
  readonly version: string
  readonly date: string
  readonly title: string
  readonly items: readonly string[]
  readonly highlight?: boolean
}

export const CHANGELOG_ENTRIES: readonly ChangelogEntry[] = [
  {
    version: APP_VERSION,
    date: '2026-12-15',
    title: '版本追踪与更新日志底座',
    highlight: true,
    items: [
      '建立三位语义版本号与更新日志数据结构，支持在界面中展示当前版本与历史更新记录。',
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
