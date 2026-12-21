# 系统架构与运行机制

WEG（无限月读）采用纯静态多页 Web 架构（Vite 8.4.4 + TypeScript 6.0.3 + Three.js 0.187 + React 19.3.1 + Lucide React），以「青阳中学」作为当前完整实装的 3D 互动世界，同时在 `/about/` 保留原世界模型导览页面。

后续目录与接口调整按[工程架构与 React 迁移路线图](react-migration.md)逐项验收。

## 1. 目录与入口边界

Vite 以仓库根下的 src 为页面根，配置、命令、资源白名单和构建输出保留仓库根路径。About 两种发布版本共用正文和交互。独立版由 tools/build-notes.mjs 构建至 dist/notes，不进入主站。

- **多页入口**：根页 `/`（沉浸式世界入口）、`/privacy/`（浏览器统计偏好）、`/about/`（项目介绍与世界模型导览）、`/school/`（校园兼容入口）、`/classroom/`（独立教室调试入口）。
- **平台外壳 (`src/app/`、`src/platform/`、`src/features/`)**：负责路由参数解析、全屏舞台生命周期、四边/方向键/滚轮切换、右上角纯图标工具栏（React 与 Lucide React）、右上角日期时钟条、加载封面、本机收藏与设置面板。
- **世界注册与作品目录 (`src/worlds/`、`src/platform/moments/`)**：`src/worlds/index.ts` 注册世界适配器；`src/app/bootstrap.ts` 组合学校的五个内置此刻与平台的本机声明式创作校验，不允许本机创作注入自定义脚本或外部资源 URL。
- **校园运行时 (`src/worlds/school/`、`src/worlds/school/runtime/standalone.ts`)**：`src/worlds/school/runtime.ts` 将底层的青阳校园 3D 场景、时间与天气引擎、小地图、碰撞与运镜装配为符合平台 `Stage` 契约的可切换世界。

主站通过 src/app/bootstrap.ts 启动世界会话。工具栏、导航、时钟和提示使用同一个 React 根，静音按钮只订阅引擎确认的静音和可用状态。地图在 React 容器内按帧更新 SVG，设置只在打开时同步世界时间。独立教室、学校 iframe 和导览仍各自启动。

### 1.1 首次进入与恢复

[浏览器入口](../src/app/bootstrap.ts)先绑定输入与舞台，再异步挂载 HUD。首次登记与校园同时准备，登记页只在本机保存名字、年份、来源和形象。场景报告有效画面后停止计算加载超时，直到表单提交才继续运镜、时钟与此刻倒计时。模块下载有独立的超时，填写时间没有上限。

[世界会话](../src/platform/session/worldSession.ts)统一管理加载、重试、切换和销毁。回访读取本机资料。切换同一世界的此刻时复用 iframe。页面从缓存恢复时，已经离场的过渡动画会结算为现实世界，旧会话不能再改动 UI。场景控制器确认可用并且遮罩消失后，才启用触控。

**多指输入**　平台在当前场景文档里挂载[触控组件](../src/features/controls/MobileControls.tsx)，让摇杆、动作键和画布接收同一组触点。跨文档手势可能只在第一根手指所在的文档内分发，见 [Touch Events §5.2](https://www.w3.org/TR/touch-events/#touchevent-implementer-s-note)。每个控件只释放自己持有的指针。父页面提供安全区边距，切换场景时跟随会话移除控件与监听。平台的方向键、滚轮和工具栏仍由外层页面管理。

<a id="world-registration"></a>

### 1.2 注册另一个世界

在[世界注册表](../src/worlds/index.ts)增加一项，声明稳定 ID、名称、现实世界入口、允许的入口与行为，以及异步加载函数。每个世界必须提供自己的 present 参数。即使没有发布过任何此刻，也能从现实世界进入。可选的 presentStorageKey 用于判定默认世界是否有存档，loadEntry 用于首次登记与设置中的形象选择。

上下切换遵循注册表顺序，左右切换只访问当前世界的此刻。跨世界切换会先离开旧会话。同一世界切换此刻时复用场景。进入时由适配器报告可用操作，缺少静音、地图或移动能力时隐藏对应控件。只有学校使用当前的校园预加载和专属渲染器。

### 1.3 通用算法与校园实现

| 通用模块 | 学校提供的数据或策略 |
| --- | --- |
| [时钟](../src/engine/simulation/worldClock.ts)与[相机曲线](../src/engine/camera/arc.ts) | 此刻的日期、时间、机位、校园中心及边界 |
| [圆柱体接触求解](../src/engine/simulation/cylinderContacts.ts) | 师生位置、身体和头部范围、步行与飞行容差 |
| [云噪声](../src/engine/atmosphere/cloudNoise.ts)和[材质贴图](../src/engine/rendering/materialMaps.ts) | 天空和表面材质参数、着色器、探针布局 |
| [贴图解码](../src/engine/assets/textureDecode.ts)与[解析队列](../src/engine/assets/parseQueue.ts) | 首批素材、延后加载、错误回退与位姿相关的优先级 |
| [声音混合](../src/engine/sound/mix.ts) | 校园声场、曲目、时间与区域切换 |

两个校园入口共用[建场步骤](../src/worlds/school/runtime/assembly.ts)和[灯光计算](../src/worlds/school/runtime/lighting.ts)，各自控制加载、音频手势与帧调度。停车模型与车灯属于不同组，倒影和室内剔除只隐藏可视模型。切换人物层后重新绑定辐照度，生产构建保留原有着色器缓存和按画质更新的倒影。

<a id="resource-release"></a>

### 1.4 离场时由谁释放资源

| 资源 | 释放责任 |
| --- | --- |
| 订阅、触摸输入、地图和 iframe | [会话](../src/platform/session/worldSession.ts)先中断信号并取消订阅，再调用适配器的 dispose。按键释放回原窗口，地图停止更新，宿主移除旧 iframe |
| 贴图、几何与材质 | 资源解析队列只负责调度。学校持有同一场景共享的模型和贴图，异步加载完成时已失效的纹理立即释放。装扮切换释放角色独占资源，公共资源随场景和 WebGL 上下文一起退出 |
| 渲染目标 | [后处理](../src/worlds/school/environment/optics.ts)释放 HDR、光束与模糊缓冲区。反射器管理自己的目标与材质，[校园运行时](../src/worlds/school/runtime.ts)释放水面几何、阴影、渲染器及上下文 |
| 音乐和音效 | [校园音频](../src/worlds/school/sound/audio.ts)管理音频上下文和音效总线，委托[音乐控制器](../src/worlds/school/sound/bgm.ts)停止曲目，移除监听后关闭上下文 |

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

## 4. 1:1 矢量小地图与全图传送

[地图视图](../src/platform/world/mapView.ts)接收[学校地图数据](../src/worlds/school/campus/map.ts)，主站通过 React 容器挂载，独立教室直接使用原生视图。地图上的标记坐标与传送后的玩家落点分开保存，避免把玩家放进建筑或水面。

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

- **禁止入仓与禁止打包**：隐私规则拦截本地工作记录、环境文件、非分发目录和白名单外的媒体、模型与字体。
- **69 项白名单强校验**：`tools/assets/manifest.mjs` 登记了全部 **69 项 CC0 1.0 校园资产**（41 张 WebP 贴图 + 26 个 GLB 模型 + 2 份烘焙辐照度探针 `daylight-probes.bin` / `dusk-probes.bin`）的精确字节数与 SHA-256。`tools/audit.mjs` 强制核对数量为 69 且哈希逐字节匹配。
- **双构建形态**：
  - `pnpm build` 输出 `dist-platform/`（零外部二进制，回退至程序材质与光照）；
  - `pnpm build:demo` 输出 `dist-demo/`（将通过 SHA-256 校验的 69 项资产打包至 `api/weg-assets/worlds/school/...`，供静态演示与生产托管）。

[访问统计偏好](../src/privacy/index.html)只作用于当前浏览器。遥测请求、资料提交、场景就绪、遮罩揭幕与首次移动各自独立。首次画面计时排除填写表单的等待，保存的名字不进入统计事件。自动化检查使用隔离环境，场景验收关闭遥测。

可选形象中的外部模型按需读取，保留其各自的署名与授权范围。它们不属于上述 69 项校内成品，不能落入公开仓或默认构建的媒体清单。

### 6.2 线上托管（Vercel）

线上正式站点 `https://weg.inon.space/` 由 Vercel 托管，直接绑定公开仓 `main` 分支自动构建：

- 运行环境：Node `24.x` + `pnpm 12.6`
- 构建与校验：执行 `pnpm build:demo` 与 `pnpm audit:demo`，发布产物目录 `dist-demo/`
- 自定义域名：Cloudflare DNS-only CNAME 解析至 Vercel，自动签发 TLS 证书
