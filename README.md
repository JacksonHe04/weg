# WEG · 无限月读（青阳中学）

**WEG（World's End Girlfriend · 无限月读）** 是一个运行在浏览器里的 3D 互动世界平台。首次进入时可在本机登记并选择形象，随后进入安徽省青阳中学（新校区）实时校园，在 **1:1 实时演进的现实世界** 与 **不可篡改的过去此刻** 之间穿行。

- 线上体验：**https://weg.inon.space/**
- 原世界模型导览：**https://weg.inon.space/about/**

## 核心特性

- **现实世界 1:1 与过去此刻 60× 双时间态**：现实世界按本地系统时间精确至 `HH:MM:SS` 实时流转并持久化位姿；过去此刻（`evening-wake` 傍晚醒来、`noon-field` 午后操场、`lights-out` 晚自习停电、`national-day` 国庆、`gaokao-eve` 高考前夜）以 60× 流速运行且不可篡改，走出隐藏的三维空间边界或停留满时间窗口后，自动触发 3.2 秒昼夜快进回到现实世界。
- **青阳中学新校区全校园与 T1–T5 可进出教学楼**：按 `435m × 550m` 米制坐标系还原 19 个校园地标、五栋五层教学楼（6/5/4 年级 18 班退台排布）与 4 段共线连廊；支持推开教室门、按 `E` 掀开男女厕所门帘（还原 5 坑位南北向流动冲水沟）、2F 西端翻窗上室外露台，以及 4F→5F 楼梯铁栅门开锁。
- **1:1 PUBG 矢量小地图 + GTA 全图传送**：左上角纯 SVG 实时局部雷达（`138m × 138m`），点击展开全校地图弹窗，支持 19 个地标一键传送。
- **时间 × 天气 × 天空解耦引擎**：晴朗、晴间多云、阴天、小雨、暴雨 5 种全时段天气与约 6% 低频稀有天象（奶油火烧云 / 清晰银河）；物理瑞利+米氏大气、实拍 sRGB 云层、动态 `Sky-PMREM` 环境反射、暴雨湿面与高压钠灯反光全部同源联动。
- **自由运动与统一弧线运镜**：支持地面行走、单次物理跳跃（无空中二段跳）、水平飞行、`V` 键切回重力自由落体与加速模式；首次开场、高空俯瞰与降落共用同一套三次贝塞尔弧线运镜引擎。
- **18 套 CC0 写实师生与全校脏旧 PBR**：基于 Blender + MPFB2 离线生成的东亚师生 GLB（602 教室 54 席 + 讲台教师 + 28 名校园漫步师生），配合统一圆柱体实心碰撞防穿脑与 NPC 主动避让；外围马路空气墙内全校建筑与道路均覆盖 Poly Haven CC0 脏旧 PBR 与反塑料着色。

## 操作与按键速查

| 按键 / 控件 | 功能 |
| --- | --- |
| `W` `A` `S` `D` / 左下角摇杆 | 前后左右移动（飞行模式下沿纯水平面推进；坐姿按键自动起身） |
| 拖动画面 | 环顾视角。触屏可用左手推摇杆，右手同时转向 |
| `Space` | 接地时单次物理跳跃；飞行模式下上升 |
| `Shift` / `Shift + Space` | 地面奔跑加速；飞行模式下 `Shift + Space` 下降 |
| `V` | 切换飞行模式与真实重力自由落体 |
| `E` | 情景交互（掀开/放下厕所门帘、2F 翻窗进出露台、4F→5F 铁门开锁、开关教室门） |
| `F` | 602 教室课桌旁坐下或起身，在载具旁上车或下车 |
| `←` `→` / `↑` `↓` / 屏幕边缘切换 | 切换此刻 / 切换世界 |
| `M` | 静音 / 取消静音 |
| 点击右上角时钟 / `T` | 切换时段预设 |
| 左上角小地图 | 打开全校地图弹窗，点击 19 个地标瞬移 |
| 右上角纯图标栏 | 俯瞰与落地、飞行、加速、视角、静音、截图与设置 |
| 设置 | 调整时间、天空、天气，重新选择形象或查看更新日志 |

## 本地开发与构建

使用 Node `24.x`（见 `.nvmrc`）和 `pnpm 12.6.0`。首次修改控件可以从 [HUD 预览](tools/preview/README.md)开始，接入新世界前先看[注册与生命周期](docs/architecture.md#world-registration)。

```bash
pnpm install --frozen-lockfile

# 开发模式（默认不加载本机媒体，使用程序材质与光照）
pnpm dev

# 单独预览桌面和窄屏 HUD，模拟五种状态，无需加载校园
pnpm preview:ui

# 回环地址开发模式（允许 127.0.0.1 读取白名单内 69 项 CC0 成品）
pnpm dev:local

# 普通构建（输出 dist-platform/，零外部二进制，可独立运行）
pnpm build
pnpm preview

# 完整静态演示与生产构建（打包 69 项经 SHA-256 核验的 CC0 成品至 dist-demo/）
pnpm build:demo
python3 -m http.server 4209 --bind 127.0.0.1 --directory dist-demo
```

### 提交前与发布前白名单审计

仓库使用 `tools/audit.mjs` 与 `tools/assets/manifest.mjs` 强制核验 69 项 CC0 静态资产哈希及隐私边界，提交与发布前应确保 5 项全绿：

```bash
pnpm audit:source && pnpm build && pnpm audit:build && pnpm build:demo && pnpm audit:demo
```

## 开发检查

在仓库根执行。独立阅读版与两种主站构建都准备好后，包体检查会分别报告各页面初始与异步依赖。浏览器用例使用本地预览、独立上下文和虚构数据。

`pnpm check:bundle` 还会估算桌面端进入「傍晚醒来」时揭幕前的脚本量。首页、校园 iframe、工具栏和世界适配器的静态依赖按 URL 去重，另计 HTML 内联脚本的增长。相对 8232f87 的增量上限为 80 KiB。选角、触屏和延后加载的设置需按各自入口另测，浏览器实测方法见[性能记录](docs/react-migration.md#measured)。

~~~sh
pnpm typecheck && pnpm lint && pnpm format:check
pnpm check:boundaries && pnpm test
node --test tools/tests/infra.mjs
pnpm build && pnpm build:demo && node tools/build-notes.mjs
pnpm check:bundle
# 首次使用时安装所需的 Playwright 浏览器
pnpm exec playwright install chromium firefox webkit
pnpm test:e2e --grep-invert @scene
# 另行运行需要 WebGL 的场景检查
pnpm test:e2e --grep @scene
~~~

## 文档导航

长期技术、空间与资产规范统一维护在 `docs/` 目录：

- [docs/README.md](docs/README.md) — 文档中心与阅读路线
- [界面预览与新增能力示例](tools/preview/README.md) — 在本机调试静音、视角、返回与错误恢复
- [WEG 工程架构与 React 迁移路线图](docs/react-migration.md) — 目标目录、分阶段 TODO、验收与回退
- [docs/architecture.md](docs/architecture.md) — 系统架构、双时间模型、运镜与 Vercel 部署
- [docs/campus-layout.md](docs/campus-layout.md) — 青阳中学米制坐标系、19 地标与 T1–T5 教学楼布局
- [docs/weather-and-visuals.md](docs/weather-and-visuals.md) — 天气解耦引擎、物理大气、动态反射与脏旧 PBR
- [docs/assets-and-3d-pipeline.md](docs/assets-and-3d-pipeline.md) — 69 项 CC0 资产、Sculta / MPFB2 双轨建模与许可排雷
- [infra/asset-storage/README.md](infra/asset-storage/README.md) — 静态演示与可选远程对象存储说明
- [public/classroom/CREDITS.md](public/classroom/CREDITS.md) — CC0 1.0 资产逐项署名清单

## 仓库结构

```text
.
├── src/
│   ├── app/               # 启动、入场、导航和 React 挂载
│   ├── features/          # 工具栏、设置、触控、地图与此刻
│   ├── platform/          # 世界会话、输入、资产读取与统计
│   ├── engine/            # 时钟、相机、碰撞、材质与声音算法
│   ├── worlds/school/     # 青阳中学的校园、建筑、人物、交互、环境与运行时
│   ├── shared/            # 跨功能控件和基础样式
│   ├── about/             # 世界模型导览与独立阅读版
│   ├── privacy/           # 本机统计偏好
│   ├── school/            # iframe 入口
│   └── classroom/         # 仅保留独立教室 HTML 入口
├── public/classroom/      # 69 项核准成品与署名
├── infra/                 # 遥测服务、导览数据库与可选私有存储
├── docs/                  # 架构、空间规范与迁移进度
├── tools/                 # 构建、资产清单、审计和测试
└── vite.config.js         # 五入口多页构建
```

## 开源与 CC0 1.0 致谢

- PBR 贴图与天空全景：[Poly Haven](https://polyhaven.com/license)（CC0 1.0 Public Domain）
- 写实师生 3D 模型：Blender + [MPFB2 / MakeHuman](https://static.makehumancommunity.org/mpfb.html)（CC0 1.0 Public Domain）
- 渲染、图标与硬表面工具：[Three.js](https://threejs.org/)、[Lucide](https://lucide.dev/)、[Sculta](https://github.com/wrong-nebula/sculta)

> `/about/` 保留了 WEG 早期的「世界末日女朋友 · 世界模型社区与数据库」导览页面（基于可溯源实体与视图分层原则构建）。
