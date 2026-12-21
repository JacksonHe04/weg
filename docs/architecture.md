# 系统架构与运行机制

WEG（无限月读）采用纯静态多页 Web 架构（Vite 8 + TypeScript 5.9 + Three.js 0.187 + React 19 + Lucide），以「青阳中学」作为当前完整实装的 3D 互动世界，同时在 `/about/` 保留原世界模型导览页面。

后续目录与接口调整按[工程架构与 React 迁移路线图](react-migration.md)逐项验收。

## 1. 目录与入口边界

Vite 以仓库根下的 src 为页面根，配置、命令、资源白名单和构建输出保留仓库根路径。About 两种发布版本共用正文和交互。独立版由 tools/build-notes.mjs 构建至 dist/notes，不进入主站。

- **多页入口**：根页 `/`（沉浸式世界入口）、`/privacy/`（浏览器统计偏好）、`/about/`（项目介绍与世界模型导览）、`/school/`（校园兼容入口）、`/classroom/`（独立教室调试入口）。
- **平台外壳 (`src/app/`、`src/platform/`、`src/features/`)**：负责路由参数解析、全屏舞台生命周期、四边/方向键/滚轮切换、右上角纯图标工具栏（`icons.ts` 基于 `lucide`）、右上角日期时钟条、加载封面、收藏与本机发布弹窗。
- **世界注册与作品目录 (`src/worlds/`、`src/platform/moments/`)**：`src/worlds/index.ts` 注册世界适配器；`src/app/bootstrap.ts` 组合学校的五个内置此刻与平台的本机声明式创作校验，不允许本机创作注入自定义脚本或外部资源 URL。
- **校园运行时 (`src/worlds/school/`、`src/worlds/school/runtime/standalone.ts`)**：`src/worlds/school/runtime.ts` 将底层的青阳校园 3D 场景、时间与天气引擎、小地图、碰撞与运镜装配为符合平台 `Stage` 契约的可切换世界。

主站通过 src/app/bootstrap.ts 启动世界会话。工具栏、导航、时钟和提示使用同一个 React 根，静音按钮只订阅引擎确认的静音和可用状态。地图在 React 容器内按帧更新 SVG，设置只在打开时同步世界时间。独立教室、学校 iframe 和导览仍各自启动。

## 2. 现实世界与过去此刻（双时间模型）

WEG 严格区分两种时间态，**不使用「主线 / 副本」等游戏化概念**：

| 维度 | 现实世界（Present World） | 过去此刻（Past Moment） |
| --- | --- | --- |
| 时间流速 | **1:1 实时同步本地系统时钟**（`getLivePresentEpochMs`），精确至 `HH:MM:SS` | **60× 加速时钟**（1 现实秒 = 1 虚拟分钟），从该此刻绑定的历史日期与分钟起算 |
| 可变性 | 自由探索与留存：玩家位姿、朝向、飞行状态持久化到 `weg.school.present.v1` | **不可篡改的历史切片**：每次切入均按原始日期、地点与天气重置 |
| 天气机制 | 由 `WeatherEngine` 按自然分布随机初始化，每 15–30 现实分钟经马尔可夫链缓变 | 显式绑定该此刻天气（如 `evening-wake` 晴间多云、`noon-field` 晴朗、`lights-out` 暴雨） |
| 空间与时间边界 | 全校园开放（受外围马路空气墙约束） | 绑定隐藏的 **三维空间包围盒（`spaceBounds`）** 与 **时间窗口（默认 45 虚拟分钟）** |

五个内置此刻见[青阳中学此刻目录](../src/worlds/school/moments/index.ts)。

- `evening-wake`（`2022.06.04 17:45`，晴间多云，602 教室窗边座位，空间范围 `[-3.95..3.95, -0.35..3.65, -4.95..4.95]`）
- `noon-field`（`2022.06.05 13:40`，晴朗，田径场，空间范围 `[-355..-156, -2..22, -44..95]`）
- `lights-out`（`2022.05.28 21:15`，暴雨停电，602 教室窗边座位，同 602 空间范围）
- national-day（2021.10.01，国庆黄昏，北门）
- gaokao-eve（2022.06.06，高考前夜，格物楼北红砖广场）

**骤然归现（Fast-Forward Return）**：在过去此刻中，一旦玩家走出隐藏的三维空间边界、停留满时间窗口，或主动点击返回现实按钮，系统立即触发约 **3.2 秒**的昼夜快进（`evaluateFastForwardClock`，默认扫过 5 轮清晰可见的昼夜交替与年份滚动），随后平滑落回现实世界的实时时钟与自然天气。

## 3. 移动、物理与统一弧线运镜

### 3.1 地面移动与飞行模式 (`src/worlds/school/interactions/controls.ts`)

- **单次物理跳跃**：接地状态按 `Space` 触发单次抛物线跳跃，严格禁止空中二段跳；坐姿按 `Space` 或 `WASD` 先起身。
- **水平飞行与自由落体**：按 `V` 或点击飞行图标开启飞行模式；飞行时 `WASD` 沿纯水平面推进，`Space` 上升，`Shift + Space` 下降；再次按 `V` 关闭飞行后立即切回真实重力落体，落至脚下地面或当前楼层地板。
- **加速模式**：点击加速图标或按住 `Shift` 提高移动速度，两者同时生效时进一步提速。

### 3.2 统一三次贝塞尔弧线运镜 (`src/worlds/school/opening.ts`)

首次页面加载的开场降落、右上角「俯瞰视角」升空、以及「回到地面」降落，全部复用同一套 `createSweepingArcTrajectory` + `sampleCameraArc` 引擎：

- `computeOverviewPose(fromPos)` 沿「校园几何中心 → 当前玩家位置」的射线向外延伸并抬升至建筑顶上方（`y >= 44m`），自动钳位在外围空气墙内，视线对准校园几何中心。
- 起止点采用五次/三次混合缓动（`cinemaEase`）与渐进视线锁定，保证 `u = 0` 与 `u = 1` 零跳变；在俯瞰锚点附近点击「回到地面」会沿对称弧线原路返回起飞前位姿，离开锚点则直接降落至脚下地面或楼层。

## 4. 1:1 矢量小地图与全图传送 (`src/worlds/school/campus/campusMap.ts`)

- **零二进制矢量渲染**：小地图与全图弹窗全部由 `campusPlan.ts` 单一事实源生成纯 SVG，不引入任何静态位图。
- **左上角 1:1 局部雷达**：固定 `138m × 138m` 视野窗口（桌面端 `128×128 px`、移动端 `86×86 px`），以玩家为中心实时旋转视角锥并高亮最近地标。
- **GTA 风格全图传送**：点击小地图弹出居中全校地图弹窗，支持在地图上直接点击标记或从侧栏列表选择 **19 个地标** 一键瞬移。

## 5. 人物实心碰撞与校园人群避让

- **统一圆柱体碰撞 (`src/worlds/school/characters/characterCollision.ts`)**：采用零 GC 原地更新的 3D 垂直圆柱体注册表与滑动推出求解器，覆盖全校 **54 名 602 坐姿同学**（含前倾头部子圆柱）、**1 名讲台教师** 与 **28 名校园动态师生**。
- **防穿脑约束**：碰撞半径计入相机近裁剪面（`near = 0.08`，最大近角约 `0.17m`）与步行晃动余量，杜绝镜头穿透人物头骨或眼球，同时保持 602 教室过道流畅通行；飞行模式下仅检测相机所在高度带，允许高空掠过但仍防止低空穿头。
- **NPC 主动避让 (`src/worlds/school/characters/crowd.ts`)**：校园内 28 名师生沿走廊、连廊、广场、拱桥与田径场跑道循环漫步或交谈，靠近玩家时会在安全横向偏移范围内侧身让行并减速，窄桥与走廊自动收紧偏移避免掉出护栏。

## 6. 资产白名单、隐私边界与 Vercel 部署

### 6.1 构建与审计管线 (`vite.config.js`、`tools/audit.mjs`、`tools/privacy.mjs`)

WEG 在构建期与 Git 索引层实施双保险隐私隔离：

- **禁止入仓与禁止打包**：`tools/privacy.mjs` 拦截 `.agents/`、`_satellites/`、`AGENTS.md`、`.env*` 以及除白名单外的所有媒体/模型/字体二进制。
- **69 项白名单强校验**：`tools/assets/manifest.mjs` 登记了全部 **69 项 CC0 1.0 校园资产**（41 张 WebP 贴图 + 26 个 GLB 模型 + 2 份烘焙辐照度探针 `daylight-probes.bin` / `dusk-probes.bin`）的精确字节数与 SHA-256。`tools/audit.mjs` 强制核对数量为 69 且哈希逐字节匹配。
- **双构建形态**：
  - `pnpm build` 输出 `dist-platform/`（零外部二进制，回退至程序材质与光照）；
  - `pnpm build:demo` 输出 `dist-demo/`（将通过 SHA-256 校验的 69 项资产打包至 `api/weg-assets/worlds/school/...`，供静态演示与生产托管）。

### 6.2 线上托管（Vercel）

线上正式站点 `https://weg.inon.space/` 由 Vercel 托管，直接绑定公开仓 `main` 分支自动构建：

- 运行环境：Node `24.x` + `pnpm 12.6`
- 构建与校验：执行 `pnpm build:demo` 与 `pnpm audit:demo`，发布产物目录 `dist-demo/`
- 自定义域名：Cloudflare DNS-only CNAME 解析至 Vercel，自动签发 TLS 证书
