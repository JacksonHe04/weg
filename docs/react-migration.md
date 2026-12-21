# WEG 工程架构与 React 迁移路线图

**目标是让一次功能改动尽量只涉及一个功能目录。** 新增一项 HUD 操作时，开发者应当能用模拟世界独立预览、用真实校园验收，并在出错时单独撤回。新增世界时，平台应当无需了解它的场景实现。

**保留根目录下的 src/ 与 public/。** 日常开发从 src/ 进入，世界模型导览与独立阅读版共用一个 [About 模块](#about)。React 管理工具栏、提示、地图容器、设置和触控界面。原生 Three.js 继续负责场景和帧循环。

**接下来先看[触控与键鼠验收](#device-checks)和[收尾清单](#m8)。** 真机与内存复核仍有空项。开发命令见[快速开始](../README.md)，当前机制见[系统架构](architecture.md)，性能样本见[实测记录](#measured)。

[推进顺序](#plan) · [版本选择](#stack) · [目录分工](#layout) · [About](#about) · [主站源码](#web-src) · [接口与状态](#contract) · [搬迁清单](#m0r) · [验收与性能](#verify) · [发布与回退](#release) · [接手模板](#handoff)

<a id="plan"></a>

## 1. 如何推进和更新这份计划

每个可勾选项有固定编号。**认领最早满足依赖的小项**，在变更说明里写明编号、负责范围和验收方法。并行改动按目录分工，涉及同一入口、锁文件或世界接口的变更排队合入。

| 阶段 | 依赖 | 本阶段交付 | 验收后能做什么 |
| --- | --- | --- | --- |
| [M0 基线](#m0) | 无 | 行为样本、性能记录、回退点 | 知道哪些行为必须原样保留 |
| [M0R 根目录](#m0r) | M0 | 根级 src、五个普通目录、About 的两种输出 | 在固定位置接入 React |
| [M1 工具链](#m1) | M0R 入口路径稳定 | React 最小入口、双构建、自动检查 | 独立开发组件 |
| [M2 世界接口](#m2) | M0R 入口路径稳定，可与 M1 并行 | 单一通知路径、会话管理、模拟世界 | 不加载校园也能验证 UI |
| [M3 首个按钮](#m3) | M1、M2 | 静音按钮与基础样式 | 验证重渲染、输入和包体成本 |
| [M4 平台界面](#m4) | M3 | HUD、设置、弹窗、此刻、触控和地图 | 旧平台 DOM 代码可逐块退出 |
| [M5 启动与入口](#m5) | M4 | 完成平台装配、保留五入口与独立阅读版 | 删除旧平台入口 |
| [M6 引擎与校园](#m6) | M2 后可梳理，M5 后切换 | 通用引擎、青阳模块、共用装配 | 新场景可以复用引擎 |
| [M7 工程治理](#m7) | M1 起渐进启用，M6 后收口 | 依赖规则、CI、开发示例和清理 | 新功能默认遵守目录边界 |
| [M8 收尾](#m8) | M0–M7 | 回归证据、回退演练和最终架构 | 结束双轨维护 |

**勾选规则**　实现、对应验收和回退方法齐备才改为已完成。行尾附变更链接和一句结果，保留编号。未通过的项保留空框并写明阻塞条件。拆分时追加子编号，移除需求时保留原编号和决策依据。阶段进度直接看下方复选框，不维护第二份百分比。

**提交粒度**　每次只改一个可回退单元，单次差异不超过 1,000 行。文件移动、行为调整、批量格式化分开。发现大文件需要拆分时，先在原路径抽一个模块并保留入口，下一次再改调用方。避免同时保留两套可写状态。

<a id="stack"></a>

## 2. 技术栈按兼容组合升级

**已采用 React 与 React DOM 19.3.1、Vite 8.4.4、TypeScript 6.0.3。** 版本号以当前锁文件为准。原始候选表保留用于升级复查。

| 决策 | 试验依据与复查条件 |
| --- | --- |
| 保留 Node 24 与 pnpm 12.6.0 | pnpm 12.30.1 本地冻结安装和单测通过，等托管环境兼容验证后再切换 |
| Vite 使用 8.4.4 | 首轮验证时 8.4.5 尚未达到包管理器的最短发布时间。8.4.4 两种产物通过，实际热更新一次约 280 ms，场景和收藏保持。新版本仍需独立复测 |
| TypeScript 使用 6.0.3 | 将元素的 hidden 转为明确布尔值。7.1.2 与当前 typescript-eslint 不兼容，边界工具也依赖旧编译器 API |
| 保留 Three.js 0.187.0 | 验证时 0.188.0 与类型包尚未满足发布时间策略。待两包均可安装时再对照固定机位和 GPU 开销 |
| 暂缓 React Compiler | 仅对两个组件试用，初始脚本增加 19 B gzip，异步脚本合计增加 1,282 B gzip。没有足够的真实交互收益证据 |
| 使用原生 CSS 与现有订阅接口 | Tailwind 4.3.5 单控件试用新增一项 CSS 请求。当前按功能拆分的样式保持同一级联顺序。状态订阅由 useSyncExternalStore 完成，不额外引入全局状态库 |

[独立界面预览](../tools/preview/README.md)可在桌面与窄屏下验证五种模拟状态。构建、类型检查和测试命令见[快速开始](../README.md)。

版本快照取自 2026-12-22 的 [npm 官方注册表](https://registry.npmjs.org/) latest 标签。仓库基线来自 [package.json](../package.json) 和 [锁文件](../pnpm-lock.yaml) 在 c7a5339 的解析结果。候选表记录最初的选择范围。实际采用版本见上表和锁文件，下次升级时重新核对稳定标签、引擎要求和同伴依赖。

| 范围 | 基线 → 候选 | 采用条件与成本 |
| --- | --- | --- |
| 运行环境 | Node 24.x、pnpm 12.6.0 → 首批保持 | 与生产一致。pnpm 12.30.1 单独验证冻结安装、锁文件和托管端支持，避免环境与 UI 同时变化。[Node 发布线](https://nodejs.org/en/about/previous-releases) |
| UI | 原生 DOM → React 与 React DOM 19.3.1 | 两包同版，类型包分别为 19.3.4 与 19.3.0。先接一个根节点，核算新增下载与执行成本。[渐进接入](https://react.dev/learn/add-react-to-an-existing-project) |
| 构建 | Vite 8.3.8 → 8.4.5，React 插件 6.3.1 | 先在原 Vite 上接入插件，升级单独提交。保留多页输入、分包和资产拦截。[官方插件](https://vite.dev/plugins/) · [多页构建](https://vite.dev/guide/build.html) |
| 类型 | TypeScript 5.9.3 → 先验证 6.0，再评估 7.1.2 | typescript-eslint 8.77.0 的 TypeScript 范围为 ≥4.8.4 且 <6.1.0。7.x 先做隔离试验，等待兼容或验证替代方案。[包元数据](https://registry.npmjs.org/typescript-eslint/8.77.0) · [6.0 迁移说明](https://www.typescriptlang.org/docs/handbook/release-notes/typescript-6-0.html) |
| 3D | Three.js 与类型包 0.187.0 → 0.188.0，保留 three-mesh-bvh 0.10.1 | UI 迁移时锁定当前渲染器。独立检查着色器、色彩、光照、碰撞和帧时间后再升。[迁移指南](https://github.com/mrdoob/three.js/wiki/Migration-Guide) |
| 共享状态 | React 局部状态、外部订阅，可选 Zustand 5.1.0 | 多个面板确实共享可写 UI 状态时才引入。世界状态只读，避免同一字段存在两个真值。[外部订阅](https://react.dev/reference/react/useSyncExternalStore) · [独立 store](https://zustand.docs.pmnd.rs/reference/apis/create-store) |
| 样式 | 原 CSS → CSS Modules、Tailwind CSS 与 Vite 插件 4.3.5 | 复杂 HUD 用模块样式，普通布局共用设计变量。先隔离全局重置，检查 iframe 与旧页面。[Vite 集成](https://tailwindcss.com/docs/installation/using-vite) |
| 控件 | lucide-react 1.94.0、shadcn CLI 4.24.1、Radix UI 1.9.1 | 图标按需导入。只引入实际需要的对话框、滑块等源码，核对键盘与焦点行为。CLI 不进入运行包。[组件接入](https://ui.shadcn.com/docs/installation/vite) |
| 质量 | ESLint 10.17.0、typescript-eslint 8.77.0、React Hooks 插件 7.1.1、Prettier 3.10.3 | 静态规则与格式各用一套。先约束新增代码，再逐目录清理旧告警。[依赖支持](https://typescript-eslint.io/users/dependency-versions/) |
| 验证 | Vitest 5.1.2、Playwright Test 1.66.1 | 前者验证纯逻辑，后者覆盖跨窗口交互。真实 GPU 与真机另测。[Vitest](https://vitest.dev/guide/) · [Playwright](https://playwright.dev/docs/intro) |

**React Compiler 单独评估。** 先记录工具栏和设置面板的提交次数、交互耗时与构建时长，再按[官方安装说明](https://react.dev/learn/react-compiler/installation)对少量组件试用。只有实际收益足以抵消构建成本时才扩大范围。不得依赖编译优化修复错误的订阅模型。

**先保持一个前端包。** 现有五个 HTML 入口共用静态构建，暂不增加服务端渲染、全局路由器或新的 3D 渲染层。等引擎出现第二个独立构建的使用方，或 Worker 与前端需要共用独立发布的协议，再按 [pnpm workspace](https://pnpm.io/workspaces) 拆包。拆包前先验证部署根目录、缓存命中、类型检查和单例依赖。

<a id="layout"></a>

## 3. 目标目录与依赖方向

### 3.1 主站源码放在根目录下的 src/

**按谁使用、何时运行划分目录。** WEG 的主要开发对象是一个浏览器互动世界。把前端代码和发布资产留在原位，合并散落的页面入口、云端配置和工具后，Git 跟踪的普通顶层目录从 13 个收至 5 个。

~~~text
weg/
├── src/                  浏览器里的 WEG
├── public/               获准分发的成品与署名
├── infra/                服务端与部署配置
├── tools/                开发、构建与检查脚本
├── docs/                 长期文档
├── eslint.config.mjs
├── CHANGELOG.md
├── README.md
├── package.json
├── pnpm-lock.yaml
├── tsconfig.json
└── vite.config.js
~~~

根级配置、版本钩子和常用命令保持原位。上图省略隐藏配置、本机资料、依赖缓存和构建产物。

#### 一个天气选择器涉及哪些目录

| 改动 | 放在哪里 | 判断依据 |
| --- | --- | --- |
| 调整按钮焦点、尺寸和禁用态 | src/shared/ui | 其他功能也能直接使用，组件不需要知道天气或校园 |
| 让用户在设置里选雪天 | src/features/settings | 这里决定显示哪些选项、点击后发送什么命令 |
| 实现雪花运动和遮挡计算 | src/engine/atmosphere | 换成另一座城市，世界模拟算法仍然成立 |
| 标出青阳中学哪些走廊有顶棚 | src/worlds/school | 依赖这所学校的建筑数据 |
| 在打包前核对贴图哈希 | tools/ | 在开发机或 CI 里执行，产物交付后即结束 |
| 配置私有存储的读取权限 | infra/ | 约束服务端如何接收请求、访问和保存数据 |

**可复用只是起点。** 同时被三个世界使用的碰撞算法仍归 engine。多个面板都用的时间线规则仍归 platform。只有脱离游戏语义也能成立的控件、Hook 和纯函数才进入 shared。只被一个功能使用的实现先放回该功能。单元测试、跨页面测试和夹具统一放在 tools/tests，避免暴露给主站。

~~~text
infra/
├── telemetry/            接收事件的 Worker、遥测库表结构与服务配置
├── catalog/              世界模型导览数据库的迁移
├── asset-storage/        可选的服务端读取器与私有桶策略
└── legacy/weg-proxy/     旧代理，排除在默认发布流程之外

tools/
├── preview/              独立 HUD 预览
├── tests/                模拟世界、单元检查与跨浏览器用例
├── assets/manifest.mjs   构建与审计共用的资产清单
├── audit.mjs             Git 索引与构建产物检查
├── privacy.mjs           路径和输出限制
├── build-notes.mjs       从 About 生成独立阅读版
└── bump-version.mjs      提交时更新版本
~~~

同一功能可以横跨两端。例如，浏览器记录首帧的代码归 src/platform/telemetry，云端接收事件的 Worker 归 infra/telemetry。浏览器代码不能导入服务端实现、凭据或构建脚本。

<a id="about"></a>

#### About 一份正文，两种发布方式

当前[构建脚本](../tools/build-notes.mjs)从 [About](../src/about/index.html) 提取世界模型定义至参考文献的 **8 个章节**，插入[独立阅读版模板](../src/about/standalone/index.html)。两版共用同一份导览交互和基础样式。正文只在 About 修改。

| 出口 | 两版共用 | 该版本独有 |
| --- | --- | --- |
| WEG 的 /about/ | 八节正文、推演实验、导航交互和基础样式 | WEG 介绍、携带 moment 参数返回校园 |
| 独立输出 dist/notes | 同一份导览内容 | 窗前视差实验、独立页头页脚、站点元数据 |

独立版模板和视差实验放在 src/about/standalone/，只由独立构建读取。它不增加游戏入口，也不加载游戏资源和遥测。保留现有发布命令，修改一处正文后同时检查两版。

#### 五个网址与源码路径

主站的 [Vite root](https://vite.dev/config/shared-options.html#root) 指向仓库根下的 src/。[多页构建按 HTML 实际路径输出](https://vite.dev/guide/build.html#multi-page-app)，所以 src/index.html 对应 /，src/about/index.html 对应 /about/，src/privacy/index.html 对应 /privacy/。src/school/index.html 和 src/classroom/index.html 分别保留 /school/ 与 /classroom/ 两个兼容入口，只负责启动页面。所有校园实现归 src/worlds/school，新增世界默认只加世界模块与注册项。

仓库根仍负责版本、环境文件、public/classroom 及 dist-platform、dist-demo、dist/notes。明确指定每项路径，保留关闭 public 整目录复制的策略，只清理本次构建的[目标输出目录](https://vite.dev/config/build-options.html#build-emptyoutdir)。

<a id="web-src"></a>

### 3.2 浏览器源码按功能和变化频率组织

以下以仓库根目录下的 src 为起点，列出本轮实际使用的主要模块。搬迁记录中保留旧文件名，源码链接指向现有实现。

~~~text
src/
├── index.html                  主站入口
├── privacy/index.html          统计偏好入口
├── school/index.html           仅保留学校 iframe 入口
├── classroom/index.html        仅保留独立教室入口
├── app/
│   ├── bootstrap.ts            装配服务、输入、恢复和资源交接
│   ├── main.tsx                创建 React 根并挂载各个界面
│   ├── welcome.ts              协调登记表单和校园揭幕
│   ├── boot/                   启动、恢复、阶段计时
│   ├── navigation/             URL、历史记录与世界选择
│   └── styles/                 主题变量、图层、安全区
├── features/
│   ├── hud/                    工具栏、时钟、到达提示
│   ├── settings/               时间、天气、偏好、更新记录
│   ├── moments/                此刻导航与收藏
│   ├── controls/               触摸控件和提示
│   └── minimap/                地图面板和传送入口
├── platform/
│   ├── world.ts                World、Stage、Host 协议
│   ├── world/                  能力声明与地图视图
│   ├── entry/                  首次登记信息校验与本机存储
│   ├── session/                装载、切换、销毁、只读快照
│   ├── moments/                目录、校验、收藏和本地持久化
│   ├── input.ts                键盘、滚轮、焦点与优先级
│   ├── mobileControls.ts       触摸输入与跨窗口按键释放
│   ├── storage.ts              资源地址、缓存与回退
│   └── telemetry.ts            页面指标、场景事件与退出开关
├── engine/
│   ├── rendering/              贴图参数与质量调节
│   ├── atmosphere/             云噪声算法
│   ├── simulation/             时钟、碰撞和运动计算
│   ├── camera/                 运镜曲线与通用相机算法
│   ├── sound/                  声音混合算法
│   └── assets/                 贴图解码、解析队列与任务调度
├── worlds/
│   ├── index.ts                注册与动态加载
│   └── school/
│       ├── index.ts            平台适配器
│       ├── runtime.ts          iframe 场景与帧循环
│       ├── runtime/            共用建场、光照与独立入口
│       ├── entry/              首次登记与形象预览
│       ├── campus/             平面、坐标、地标、分区和地图投影
│       ├── buildings/          教学楼、室内、门窗、家具
│       ├── characters/         师生、玩家、装扮和碰撞注册
│       ├── interactions/       载具、坐下、传送与校园行为
│       ├── environment/        校园光照、天气和材质参数
│       ├── moments/            五个内置此刻、叙事与开场机位
│       ├── sound/              校园音效与音乐
│       └── assets.ts           学校资产装配和降级策略
├── shared/
│   └── ui/                     可复用的图标按钮与时钟样式
└── about/
    ├── index.html              WEG 介绍和导览正文
    ├── main.ts                 关于页入口与返回校园逻辑
    ├── guide.ts                两种输出共用的导览交互
    ├── styles.css              两种输出共用的基础样式
    └── standalone/             独立阅读版模板与视差实验
~~~

### 3.3 哪些模块可以互相引用

| 模块 | 允许依赖 | 需要拦截的例子 |
| --- | --- | --- |
| app | 功能公开入口、平台、世界注册表 | 直接构造校园材质或操作玩家骨骼 |
| features | 平台公开协议、会话选择器、共享 UI | 设置面板导入 SchoolHostHandle，或一个功能直接改另一个功能的 store |
| platform | 同层协议、纯函数、注入的资源与世界工厂 | 静态导入学校、React 组件或 Three.js 场景 |
| worlds/school | 引擎、平台协议、注入的服务、学校内部实现 | 读取 React 根节点、导入另一个世界的私有模块 |
| engine | Three.js、数学库、通用函数 | 导入具体校名、602 坐标、平台存档键、React |
| shared | 同层更底层工具、通用 UI 库 | 反向导入平台、功能或学校 |
| about | 共用导览，独立版只额外依赖自己的模板与实验 | 因复用一个按钮而加载校园引擎 |

**依赖靠参数注入解决。** app 从注册表选择世界，再把选中的世界传给会话，学校通过能力接口提供地图、时间和天气。引擎只接收数值、资源句柄和回调。共用类型放在拥有该语义的模块，类型导入也遵守边界。

同一功能的组件、状态推导和样式放在同一目录。组件文件用 PascalCase，逻辑模块用 camelCase。跨功能调用经过公开入口，禁止顶层聚合导出意外拉入 Three.js。

~~~text
features/settings/
├── index.ts                    公开挂载函数与类型
├── mount.tsx                   设置面板挂载、焦点与订阅
├── SettingsPanel.tsx           组合布局与命令
├── TimePicker.tsx              时间与预设
├── WeatherPicker.tsx           天气与天象
├── ChangelogDialog.tsx         更新记录
├── model.ts                    状态推导与互斥规则
└── panel.css                   面板样式
~~~

<a id="contract"></a>

## 4. 界面、平台与世界如何协作

### 4.1 每种状态只有一个写入方

| 状态 | 唯一写入方 | UI 的读取方式 | 更新时机 |
| --- | --- | --- | --- |
| 悬停、面板内草稿 | 当前 React 组件 | 局部 state | 用户输入 |
| 地图、设置、日志弹窗的互斥与焦点 | 平台 UI 的弹层控制器 | 选择器或 Context | 打开、关闭、切场 |
| 活动世界、目标此刻、加载阶段 | 平台会话 | 稳定只读快照 | 导航或加载阶段变化 |
| 实际时间线、飞行、静音、视角 | 当前 Stage | 会话转发变更 | 引擎确认后 |
| 时钟文本、就绪状态 | 世界运行时 | 按显示值去重 | 显示值变化，快进时允许限频 |
| 地图箭头、玩家姿态、相机、摇杆向量 | 帧循环与输入控制器 | 命令式绘制或 ref | 每帧或输入事件 |
| 此刻收藏、已存位置 | 对应持久化模块 | 校验后的记录 | 明确操作或既有存档时机 |

[学校适配器](../src/worlds/school/index.ts) 通过 Stage 订阅通知运动与时间线变化。[会话](../src/platform/session/worldSession.ts) 只为不支持订阅的世界启用 HostHud 回调，确认变化后再通知 [UI](../src/app/bootstrap.ts)。

目标数据流以静音为例：

~~~text
快捷键 / 触控 / 工具栏
        ↓ 同一个用户命令
平台会话 → 当前 Stage → 音频系统
        ↑ 引擎确认后的运动状态
不可变快照 → 仅订阅 muted 的按钮和提示
~~~

[静音接口](../src/features/hud/mute.ts)提供静音值、可用性、触控提示与切换命令。[按钮](../src/features/hud/MuteButton.tsx)用 [useSyncExternalStore](https://react.dev/reference/react/useSyncExternalStore) 分别订阅静音值和可用性。世界没有该能力时隐藏按钮，尚未就绪时禁用。命令失败时保留上次确认值并提示。

### 4.2 会话的创建、切换与销毁

1. **启动。** HTML 先展示可独立工作的加载层，保留入口失败后的重试。平台创建会话标识和 AbortController，复用已有预加载 iframe。React 只挂在独立容器中，不能清空舞台。参见 [createRoot](https://react.dev/reference/react-dom/client/createRoot)。
2. **挂载。** 注册表动态加载适配器。先绑定回调，再读取当前快照，最后进入目标此刻。所有异步结果校验会话标识，丢弃已经离场的回调。
3. **揭幕。** 场景确认有效画面后执行原有淡出、解除 inert、恢复输入与移交音频。页面加载、GPU 就绪、揭幕完成、首次移动分开计时。
4. **切换。** 同一世界内优先使用 Stage.enter，保留现有揭幕中切换的特殊处理。跨世界或重试时先注销旧会话，再安装新会话。浏览器后退只应用目标状态，避免再次写入历史。
5. **销毁。** 中断请求，解绑父页与 iframe 监听，取消动画帧、定时器和订阅，停止会话音频，再释放场景自有资源。共享资源由最后一个持有者释放。重复销毁无副作用。

**生命周期由平台持有。** React 组件卸载只清理自己订阅的资源。开发模式用 [StrictMode](https://react.dev/reference/react/StrictMode) 检查重复挂载与清理，禁止用全局布尔值屏蔽第二次执行。组件错误、场景加载失败、模块下载失败各自有恢复入口。

## 5. 逐项实施清单

<a id="m0"></a>

### M0　先建立可复现的对照组

基线 8232f87 在 Apple M2、Chromium 158 的普通构建上走完冷启、落座、移动、收藏、五个此刻和返回现在。迁移至 35046a5 后复走同一路线，全程保持一个 iframe。相同 1066 × 874、DPR 1 条件下，揭幕前父页与 iframe 请求的 JS 去重后按 gzip 计从 479,220 增至 550,850 字节，增加约 70 KiB。各一次取样。后续十冷十暖分组记录见[实测口径](#measured)。

- [x] M0.1 记录迁移前提交、锁文件、Node、浏览器、设备、分辨率、DPR、画质、天气和入口参数。将未提交的场景实验与基准构建隔离 · [8232f87](https://github.com/JacksonHe04/weg/commit/8232f873005f6819001516031d392cd91f9399c5) 锁定 0.0.161 与原锁文件，隔离场景实验
- [x] M0.2 按[验收表](#verify)保存根页、五个内置此刻、独立教室和导览的预期行为，标注现有缺陷，区分原有问题与新增回归 · [8232f87](https://github.com/JacksonHe04/weg/commit/8232f873005f6819001516031d392cd91f9399c5) 五个此刻共用一个 iframe，独立教室可直达
- [x] M0.3 保存两种构建的入口依赖图、压缩体积和资源瀑布，标明首帧前实际请求的文件，记录设备上的启动与稳态开销 · [6fad45b](https://github.com/JacksonHe04/weg/commit/6fad45beb34f89515c90b8133d4719f78a7f8637) 两版各完成十冷十暖与三轮 60 秒实景采样，按画质分开解释
- [x] M0.4 用虚构数据准备旧存档、收藏、本机此刻、损坏 JSON 和无存储权限样本，检查当前读取、回退与写入行为 · [8232f87](https://github.com/JacksonHe04/weg/commit/8232f873005f6819001516031d392cd91f9399c5) 虚构位姿、收藏和异常存储已复核
- [x] M0.5 记录现有导航、输入、加载、地图和弹窗的 DOM 所有权，列出读写同一节点的 CSS、脚本和自动检查 · [8232f87](https://github.com/JacksonHe04/weg/commit/8232f873005f6819001516031d392cd91f9399c5) 已逐项核对舞台、导航、工具栏和弹层写入方
- [x] M0.6 在原版本演练恢复入口、还原存档样本、运行五项检查和 About 独立阅读版构建，记录通过的回退提交 · [8232f87](https://github.com/JacksonHe04/weg/commit/8232f873005f6819001516031d392cd91f9399c5) 复原旧入口并验证连续失败只重载一次

**过关条件**　另一位开发者能在相同条件下复现一次从冷启动到落座、移动、切换此刻和返回现在的完整过程。缺少真机数据的设备明确标为待测。

<a id="m0r"></a>

### M0R　先整理仓库根，再改主站内部

**保留 src、public 与根级工程配置。** 先在原路径盘点依赖，外围目录逐组整理。页面入口切换与 React 接入分开提交，每一批都能单独构建、回退。

- [x] M0R.1 盘点根脚本、CI、版本钩子、托管路径与五个 HTML 的模块引用。记录 [Vite 主配置](../vite.config.js) 的输入、资产路径和输出约束，在现有布局跑通[构建检查](#release) · [8232f87](https://github.com/JacksonHe04/weg/commit/8232f873005f6819001516031d392cd91f9399c5) 核对五个页面与两种构建
- [x] M0R.2 将 db 移至 infra/catalog，将 cloudflare/weg-proxy 移至 infra/legacy/weg-proxy。更新迁移说明中的相对路径，保留已合入 SQL 原文，确认默认构建不会部署旧代理 · [ddd1a88](https://github.com/JacksonHe04/weg/commit/ddd1a88167b062bbd38c702eb6b4fc7121b6cc23) 空库执行通过，旧代理未接入发布
- [x] M0R.3 将 cloudflare/telemetry-worker 整体移至 infra/telemetry，保留专用表、独立配置和命令。用本地样本检查统计脚本的读取路径，确认遥测库与导览库分离 · [ddd1a88](https://github.com/JacksonHe04/weg/commit/ddd1a88167b062bbd38c702eb6b4fc7121b6cc23) 两个工作目录请求本地样本均通过
- [x] M0R.4 将 supabase/manifest.mjs 移至 tools/assets，构建和审计引用同一份清单。将 storage 与剩余的 supabase 配置收进 infra/asset-storage，保留其中的 supabase 子目录和访问策略 · [ddd1a88](https://github.com/JacksonHe04/weg/commit/ddd1a88167b062bbd38c702eb6b4fc7121b6cc23) 白名单与可选服务已分离
- [x] M0R.5 将 src/main.ts、src/styles.css、src/platform/about.ts 归入 src/about，将 notes 下的模板和视差实验收进 standalone。修正[构建脚本](../tools/build-notes.mjs)及脚本引用，先从原 About 页面提取正文，确认两版各有 8 节且均只出现一次 · [03c6882](https://github.com/JacksonHe04/weg/commit/03c688279a6411250db404908153e2a93539421d) 八节正文无重复，视差入口独立
- [x] M0R.6 将五个 HTML 按原 URL 层级移进 src，更新独立版读取正文的路径。主站 Vite root 指向 src，逐项修正 HTML 模块地址、开发允许列表、缓存、环境与输出目录。验证开发、回环资产和预览模式，禁止主站暴露独立版模板或测试夹具 · [e7ba36f](https://github.com/JacksonHe04/weg/commit/e7ba36ffaeff32dc12cab63f1430521452424514) 开发、本地资产与预览分别验证 93、93、28 项请求
- [x] M0R.7 保持 public/classroom、署名和 69 项成品原位。复核[索引审计](../tools/audit.mjs)、开发读取路径、分包与教室入口重写。用隔离索引验证少一项、篡改一项或增加未核准文件均会失败 · [ddd1a88](https://github.com/JacksonHe04/weg/commit/ddd1a88167b062bbd38c702eb6b4fc7121b6cc23) 三种异常索引均被拒绝
- [x] M0R.8 核对旧版 vite.config.ts 的调用方，迁完引用后移除旧配置。更新工程指引和链接。干净检出后确认普通顶层目录只有 src、public、infra、tools、docs，复跑两种主站构建与独立阅读版构建 · [e7ba36f](https://github.com/JacksonHe04/weg/commit/e7ba36ffaeff32dc12cab63f1430521452424514) 五个普通目录，独立副本构建通过

**过关条件**　根目录命令、五个公共地址、查询参数与资产地址保持兼容。修改一处 About 正文后，两种输出均能看到同一变化，独立版视差实验和主站返回入口互不混入。若某组失败，回退该组文件及路径配置。

<a id="m1"></a>

### M1　让 React 进入现有 Vite 工程

- [x] M1.1 核对 [Vite 主配置](../vite.config.js) 的脚本引用，保留多页和隐私插件。在 React 接入前后分别记录依赖变化，确认没有第二份 React · [35046a5](https://github.com/JacksonHe04/weg/commit/35046a5a4f09087ca720e27e74b3e1f51f0c71c6) React 和 React DOM 各一份
- [x] M1.2 加入 React、React DOM、类型包和官方插件，配置 TypeScript 的 react-jsx。保持严格检查，先在独立 UI 容器渲染无副作用的示例 · [35046a5](https://github.com/JacksonHe04/weg/commit/35046a5a4f09087ca720e27e74b3e1f51f0c71c6) 严格 TSX，独立挂载静音按钮
- [x] M1.3 精确放行开发用 TSX、模块样式和实际需要的 React Refresh 请求。验证合法模块返回正确内容，未授权路径、环境文件与非白名单媒体仍被拒绝 · [35046a5](https://github.com/JacksonHe04/weg/commit/35046a5a4f09087ca720e27e74b3e1f51f0c71c6) 开发与本地资产模式请求通过，私有路径继续拒绝
- [x] M1.4 验证普通开发模式可热更新 UI，场景和存档保持不变。本地资产模式继续遵守现有 HMR 关闭策略，手工刷新可以启动 · [6be0995](https://github.com/JacksonHe04/weg/commit/6be0995cbbb62fafb3f096014564c15e3e5fc759) 五次控件热更新均保留 iframe，回环资产模式手动刷新仍能进场
- [x] M1.5 为 app、features、platform、engine、worlds、shared 同步配置编辑器、构建和测试的路径解析，检查构建工具直接导入的模块无需浏览器别名 · [a8867b2](https://github.com/JacksonHe04/weg/commit/a8867b25afa2643250a9dcc512faebb9dab0cce5) 编译器、Vitest、Vite 和边界检查共用源码路径映射
- [x] M1.6 将 ESLint、Hooks 规则、Prettier 和类型检查接入新增文件。分离浏览器、工具和测试的类型环境，避免测试全局类型泄漏 · [a8867b2](https://github.com/JacksonHe04/weg/commit/a8867b25afa2643250a9dcc512faebb9dab0cce5) 浏览器和测试类型分离，新增模块的 ESLint、Hooks 与格式检查通过
- [x] M1.7 配置最小 Vitest 与 Playwright 用例。让测试启动使用独立配置，测试夹具及报告不进入五入口和发布清单 · [0df34fd](https://github.com/JacksonHe04/weg/commit/0df34fd6c09c315b18430f0c6ddf856220c8711f) Vitest 与 Playwright 隔离配置通过，三浏览器九个基础用例通过
- [x] M1.8 单独试升 Vite，比较两种构建的输出、插件顺序、热更新和首帧。记录采用或暂缓的理由，保留原锁文件回退点 · [6be0995](https://github.com/JacksonHe04/weg/commit/6be0995cbbb62fafb3f096014564c15e3e5fc759) 采用 8.4.4。主站五入口、真实热更新与首帧已验证，前一锁文件可回退

**过关条件**　示例在开发、普通构建和演示构建均可见。学校 iframe、独立教室和导览不因根页使用 React 就加载 React。撤回插件和示例即可恢复原入口。

<a id="m2"></a>

### M2　先把世界变成可独立测试的接口

- [x] M2.1 从 [world.ts](../src/platform/world.ts) 整理必需生命周期与可选能力。为时间、天气、地图、移动、静音和截图列出可用、未就绪、不支持三种结果 · [887de0b](https://github.com/JacksonHe04/weg/commit/887de0bfacdf1fa8454d9864505ae7428815171f) 能力按三种可用状态暴露
- [x] M2.2 把 start、leave、重试、超时和切场从平台入口移入 session。会话拥有输入绑定、取消信号、订阅和释放顺序 · [887de0b](https://github.com/JacksonHe04/weg/commit/887de0bfacdf1fa8454d9864505ae7428815171f) 会话独立持有加载、取消与释放
- [x] M2.3 收敛运动与时间线通知。Stage 订阅作为首选路径，旧 HostHud 仅在缺少订阅时回退。验证初值、一次变化、重复值与销毁后的晚到通知 · [887de0b](https://github.com/JacksonHe04/weg/commit/887de0bfacdf1fa8454d9864505ae7428815171f) 订阅和兼容回调互斥
- [x] M2.4 分开时钟、运动、加载与地图可见性快照。保持显示值不变时引用稳定，禁止逐帧分配整份 UI 对象 · [887de0b](https://github.com/JacksonHe04/weg/commit/887de0bfacdf1fa8454d9864505ae7428815171f) 相同快照不重复通知
- [x] M2.5 封装设置所需能力，移除设置对具体学校类型的依赖。先保留时间同步适配器，确保滑动期间引擎回读不会抢走输入 · [9b7c595](https://github.com/JacksonHe04/weg/commit/9b7c5957ce94144f97ebc749c38cd759985f3a6f) 设置按能力读取，拖动与引擎回读测试通过
- [x] M2.6 建立测试专用模拟世界，可切换正常、无静音、延迟就绪、加载失败与销毁后回调。禁止写入生产注册表 · [887de0b](https://github.com/JacksonHe04/weg/commit/887de0bfacdf1fa8454d9864505ae7428815171f) 模拟世界未加入正式注册表
- [x] M2.7 用测试验证 A→B→A 快速切换、挂载中重试、重复销毁、回退导航与首次进入。断言旧会话不能修改新世界状态 · [887de0b](https://github.com/JacksonHe04/weg/commit/887de0bfacdf1fa8454d9864505ae7428815171f) 七组会话测试通过

**过关条件**　原界面仍可操作。模拟世界能独立驱动 UI，连续两次相同通知只产生一次可观察变化。必要时将旧入口切回原适配器。

<a id="m3"></a>

### M3　用一个静音按钮验证架构

初次迁移保留了静音单控件回退。切换完整工具栏后，[统一挂载入口](../src/app/main.tsx) 负责工具栏、导航、时钟和通知。分包出错时保留原生刷新按钮。需要排查旧实现时，可用 35046a5 构建并指定 legacyHud=1。

- [x] M3.1 为静音控件分配唯一挂载点，记录现有尺寸、焦点、触摸热区、快捷键和 aria-pressed。移交时同步撤下原 DOM 写入与点击监听 · [35046a5](https://github.com/JacksonHe04/weg/commit/35046a5a4f09087ca720e27e74b3e1f51f0c71c6) 单一挂载点，桌面 40 px、窄屏 32 px
- [x] M3.2 实现共享 IconButton、静音能力选择器和 MuteButton。点击只发一次命令，状态、图标、提示与可访问名称由确认值派生 · [35046a5](https://github.com/JacksonHe04/weg/commit/35046a5a4f09087ca720e27e74b3e1f51f0c71c6) 点击、M 键和触摸后的值与引擎一致
- [x] M3.3 让键盘 M、鼠标和触控共用命令入口，验证首次交互解锁音频、iframe 焦点、场景切换和静音失败提示 · [4f7fa0e](https://github.com/JacksonHe04/weg/commit/4f7fa0e8099526a8dafdefed79d63d09407e3fd4) 手势与一次性音频交接通过单测，浏览器点击、触控、M 键和会话故障反馈均已检查
- [x] M3.4 建立颜色、间距、圆角、层级、安全区与减少动态效果变量。只在新 UI 试用 Tailwind，检查默认按钮、SVG、表单和旧样式没有变化 · [2bc6a75](https://github.com/JacksonHe04/weg/commit/2bc6a7520a3792df8cfc6e3bdf2a04aebc564ffc) 16 个变量覆盖 76 处引用，解析值及媒体查询顺序一致。Tailwind 单控件试验后未纳入依赖
- [x] M3.5 比较迁移前后截图、React 提交次数、首次交互和包体。连续移动 30 秒且静音值不变时，静音状态订阅产生的额外提交数为 0 · [65b85f5](https://github.com/JacksonHe04/weg/commit/65b85f5fe62f8c819d328eb50603e2fa9514179d) 真实操场连续移动 30 秒，Profiler 记录静音按钮额外提交 0 次，点按后提交 1 次
- [x] M3.6 删除临时示例。保留短期单一入口开关，验证新旧路径互斥，记录默认路径、撤回方法和删除开关的阶段 · [35046a5](https://github.com/JacksonHe04/weg/commit/35046a5a4f09087ca720e27e74b3e1f51f0c71c6) 过渡开关已实测，后续工具栏统一后移除

**过关条件**　一次操作只切一次音频，失败时显示与引擎一致。切换实现无需重新创建校园。未满足[性能条件](#verify)时先调整加载和订阅，暂停扩大范围。

<a id="m4"></a>

### M4　按用户操作迁移界面

以下六组均从 M3 的组件和会话接口出发。各组只接管自己的节点，在同一变更中删除对应的旧监听、样式写入与失效选择器。每组独立验收和回退。

#### M4A　工具栏与时钟

- [x] M4A.1 依次迁移俯瞰与落地、飞行、加速、视角和截图，保留桌面快捷键、移动端提示、禁用态和无能力时的隐藏规则 · [cb592b8](https://github.com/JacksonHe04/weg/commit/cb592b896629aa8d3ff08099abf1e069178d2163) 每条命令单独判断就绪和可用状态。仅提供状态、只提供一个动作和完整操作三类适配器均有验证
- [x] M4A.2 迁移实时时钟、过去此刻日期、快进状态与回到现在按钮，确认秒值变化只刷新时钟区域 · [a429a5e](https://github.com/JacksonHe04/weg/commit/a429a5e65ee0613e21899e23f6ed2e7ba0980b0a) 六次时钟更新只刷新时钟订阅者
- [x] M4A.3 迁移到达提示、轻提示和错误提示。清理旧定时器，验证快速到达两个地标不会被上一条提示提前关闭 · [a429a5e](https://github.com/JacksonHe04/weg/commit/a429a5e65ee0613e21899e23f6ed2e7ba0980b0a) 连发到达通知取消旧计时器，加载异常保留原生重试
- [x] M4A.4 在飞行、游泳、乘车、落座和恢复存档后核对图标与实际运动状态，检查窄屏无遮挡 · [d828e2c](https://github.com/JacksonHe04/weg/commit/d828e2c8635c89f83bf0a74aaf09978de6c7698a) 飞行、上浮下潜、上车刹车、落座和位姿恢复已验证，模拟横竖屏操作区没有互相遮盖

#### M4B　设置、更新记录与装扮

- [x] M4B.1 从 [设置面板](../src/features/settings/SettingsPanel.tsx) 抽出时间格式、预设匹配与天气选项。使用同一个时间模型处理预设、拖动和恢复实时 · [9b7c595](https://github.com/JacksonHe04/weg/commit/9b7c5957ce94144f97ebc749c38cd759985f3a6f) 时间格式、预设和天气组合已分离
- [x] M4B.2 以世界能力生成可选项，覆盖晴、多云、阴、雨、风暴与雪，保持自然天气概率和手动选择逻辑分离 · [9b7c595](https://github.com/JacksonHe04/weg/commit/9b7c5957ce94144f97ebc749c38cd759985f3a6f) 六个常规天气选项与罕见天象分离，真场景切雪、转晴通过
- [x] M4B.3 面板可见时才订阅。替换原 260 ms 轮询前，验证拖动、跨午夜、切换时间线、关闭重开和快速点击 · [9b7c595](https://github.com/JacksonHe04/weg/commit/9b7c5957ce94144f97ebc749c38cd759985f3a6f) 面板关闭时退订，手动重置和拖动已验证
- [x] M4B.4 统一弹层栈、焦点归还和 Escape 行为。父页与 iframe 任一窗口操作最多关闭最上层一次，输入框编辑时禁止触发游戏操作 · [9b7c595](https://github.com/JacksonHe04/weg/commit/9b7c5957ce94144f97ebc749c38cd759985f3a6f) 关闭弹窗后焦点回到 iframe
- [x] M4B.5 分离更新记录数据与渲染，保留版本显示、本地调试权限和生产隔离。重用已有记录来源，避免复制内容 · [efcd10e](https://github.com/JacksonHe04/weg/commit/efcd10ec8c0e6101ba990e512503ad16b0715e65) 更新记录与本地调试分离，生产模式隐藏调试区
- [x] M4B.6 将装扮选择与骨骼挂载分开。验证配饰切换、模型未就绪、重新进场和资源失败时的处理，保持原有功能可见范围 · [763abad](https://github.com/JacksonHe04/weg/commit/763abaddececb8a84e4204a5ebebbb87a4d48d8c) 预览和场景分别挂载，重新选角保留原资料，窄屏六色与四个配饰均可见

#### M4C　此刻、收藏与 URL

- [x] M4C.1 将 [此刻模块](../src/platform/moments/catalog.ts) 拆成平台校验与持久化、学校内置内容、React 导航界面。保留 ID、日期、顺序、边界、天气和叙事 · [3e8e9af](https://github.com/JacksonHe04/weg/commit/3e8e9af21ca36d7af9d2381281c4e182974ac1a3) 目录、校验、学校内容和界面分离
- [x] M4C.2 统一四边、方向键、滚轮、滑动与浏览器前进后退的导航意图。一次操作只写一次历史记录，返回时恢复原 URL、标题与选中态 · [3e8e9af](https://github.com/JacksonHe04/weg/commit/3e8e9af21ca36d7af9d2381281c4e182974ac1a3) 模拟世界验证 16 次进入只挂载一次
- [x] M4C.3 验证 evening-wake、noon-field、lights-out、national-day、gaokao-eve 五条深链，覆盖无参数、非法 ID、已保存现实位姿与打开导览再返回 · [3e8e9af](https://github.com/JacksonHe04/weg/commit/3e8e9af21ca36d7af9d2381281c4e182974ac1a3) 浏览器逐一打开五条深链，非法 ID 正确回到现在，导览返回参数保留
- [x] M4C.4 保留 weg.school.present.v1、weg.moments.1 和 weg.heart. 前缀。验证收藏取消、刷新、配额耗尽、存储被禁与坏数据降级 · [3e8e9af](https://github.com/JacksonHe04/weg/commit/3e8e9af21ca36d7af9d2381281c4e182974ac1a3) 实测收藏取消和新旧版位姿往返，配额与权限失败使用隔离样本
- [x] M4C.5 保留本机声明式创作校验，拒绝脚本与外部资源地址。按当前实际入口验证可达功能，未开放的入口保持原状 · [95b8b36](https://github.com/JacksonHe04/weg/commit/95b8b36ce09c7df5faca952d64af9bee9c3e0d5b) 五组此刻和存储测试通过，未开放发布入口

<a id="device-checks"></a>

#### M4D　键鼠和移动端

**真机复测顺序**　从现实世界的空旷场地开始。先按住摇杆加速，另一指连续左右转向，再交换按下顺序。分别松开左手、右手，确认另一指继续生效。再试移动、转向与跳跃三指同时操作。重复横屏、竖屏、切换此刻和锁屏恢复，记录系统、浏览器、版本与是否在应用内打开。

[浏览器用例](../tools/tests/e2e/entries.spec.mjs)检查摇杆与画布共用同一文档、输入中断后的位移和箭头点击位置。[慢加载回归](https://github.com/JacksonHe04/weg/commit/2d02caf0c312d454c7e047a1978bbd81048e851b)先按住备用摇杆，再放行触控分包。旧摇杆隐藏后应自动停下，旧触点继续拖动不会干扰下一次输入。该用例在 232 失败，修复后通过。慢加载和双指注入只在 Chromium 上执行。WebKit 与 Firefox 的补充检查使用合成指针事件，验证部分松手、继续转向与三指操作，不能代替手机验收。

- [x] M4D.1 将 [输入路由](../src/platform/input.ts) 与 [触控控制器](../src/platform/mobileControls.ts) 的事件处理从视图中分离，明确弹窗、编辑、游戏、导航的优先级 · [d828e2c](https://github.com/JacksonHe04/weg/commit/d828e2c8635c89f83bf0a74aaf09978de6c7698a) 触控视图与输入状态分离，按键及指针释放通过模拟检查
- [ ] M4D.2 触控摇杆直接写入输入控制器，React 只显示模式变化。验证双指移动与转向、按住加速、上升下降、跳跃和游泳 · [7d0e0cb](https://github.com/JacksonHe04/weg/commit/7d0e0cb529d3ef3b046cb67040fb8d6a0f2d5f82) 0.0.226 真机反馈仍无法同时移动和转向，重新打开此项。已将触控移入场景，Chromium 多点注入通过两种顺序与取消重试，待真机复测
- [ ] M4D.3 覆盖指针取消、拖出区域、浏览器失焦、锁屏恢复、转屏和切换 iframe。所有持续按键和触摸向量能归零 · [9027554](https://github.com/JacksonHe04/weg/commit/9027554e71f8975bad2a5242866dc9cdf9469ff4) 已复现并修复转屏、隐藏、窗口缩放后仍在移动的问题。复用 iframe 切换此刻会释放摇杆，尚需真机锁屏与恢复验证
- [ ] M4D.4 桌面检查指针锁、输入法组合、滚轮惯性与方向键长按。手机横竖屏检查安全区、系统手势与控制区重叠 · [e897165](https://github.com/JacksonHe04/weg/commit/e8971655de0c8d414110e9546a54646d5543cc03) 已修复横屏上方世界箭头被工具栏遮挡的问题。Firefox 指针锁、惯性滚轮和方向键长按及三浏览器输入法事件通过。待真机核对安全区与系统手势

#### M4E　地图与传送

- [x] M4E.1 以 campusPlan 和 landmarks 为坐标与地标来源，学校提供地图投影和传送能力，平台只持有面板状态 · [c35aea4](https://github.com/JacksonHe04/weg/commit/c35aea47810000c0f2303e5d8792f2e8fec718b0) 地图语义由学校提供，平台经接口传送
- [x] M4E.2 地图底图和玩家方向标保留命令式更新。React 持有容器，地图控制器拥有其子树，卸载时移除监听和绘制循环 · [c35aea4](https://github.com/JacksonHe04/weg/commit/c35aea47810000c0f2303e5d8792f2e8fec718b0) React 挂载容器，SVG 按帧更新，撤销订阅测试通过
- [x] M4E.3 逐个检查 19 个地标的标记、列表与落点，确认小地图方向随镜头变化，打开全图时输入被正确拦截 · [60ea3c5](https://github.com/JacksonHe04/weg/commit/60ea3c5b7d66d04d2cd7997cf1f925d789d053b3) 标记与侧栏逐项测试。实际浏览器 19 次传送后均能前进，未重建场景
- [x] M4E.4 验证传送到边界外、打开地图时切换此刻、地图不可用的模拟世界和关闭后焦点恢复 · [60ea3c5](https://github.com/JacksonHe04/weg/commit/60ea3c5b7d66d04d2cd7997cf1f925d789d053b3) 模拟了切场、无地图世界、卸载和恢复焦点

#### M4F　统一视觉与复用

- [x] M4F.1 将原全局样式逐组移入功能目录，保留启动样式与公共变量。检查原内联 CSS 的加载时序，避免未着色首屏 · [56a0a39](https://github.com/JacksonHe04/weg/commit/56a0a39cc037f9759ab5251c732513df18c27db5) 拆分后的主站与隔离预览样式逐字节一致，后续仅替换等效变量
- [x] M4F.2 统一按钮、滑块、弹窗、提示的交互状态与可访问名称。验证键盘可达、焦点可见、系统减少动态效果和文本放大 · [c3e6d52](https://github.com/JacksonHe04/weg/commit/c3e6d5290fd485affd1dfe323491c1af213c82ac) 键盘开关弹窗并归还焦点。在减少动态效果下把设置与日志文字放大到两倍，320、390、844、900 px 窗口均无水平溢出或可见控件重叠
- [x] M4F.3 比较图标分包，移除已无调用方的旧图标包装和重复依赖。检查旧页面仍使用的图标入口后再删包 · [91d6a1e](https://github.com/JacksonHe04/weg/commit/91d6a1e1d0693cbaad649ddcf0d45579d2f56248) 删除旧 DOM 图标包装、lucide 包和手工图标分组

<a id="m5"></a>

### M5　切换平台启动，保持五个公共入口

- [x] M5.1 保留 [根页 HTML](../src/index.html) 的初始加载文案、入口加载错误、单次自动恢复、超时和手动重试。模拟模块无法下载，确保 React 未启动时仍可恢复 · [e7ba36f](https://github.com/JacksonHe04/weg/commit/e7ba36ffaeff32dc12cab63f1430521452424514) 模块失效和超时保留 HTML 恢复按钮
- [x] M5.2 把会话、导航、音频手势和遥测装配迁到 app。明确启动层向 React 的一次性交接点，禁止两个控制器同时控制 loading 或 stage · [a429a5e](https://github.com/JacksonHe04/weg/commit/a429a5e65ee0613e21899e23f6ed2e7ba0980b0a) React 只拥有界面和插槽，会话与舞台由平台管理
- [x] M5.3 保留学校 iframe 的预加载复用、有效首帧确认和降级提示。验证跳过开场、切场中重试、资源超时、遮罩消失和首次移动 · [6fad45b](https://github.com/JacksonHe04/weg/commit/6fad45beb34f89515c90b8133d4719f78a7f8637) 预加载复用、跳过入场、启动超时和异步恢复已验证，填写 100 秒未消耗时间窗
- [x] M5.4 在 React 入口切换后回归 [About 的两种输出](#about)。禁用脚本检查正文和章节锚点，启用脚本检查推演、返回原此刻及独立版的视差实验 · [0df34fd](https://github.com/JacksonHe04/weg/commit/0df34fd6c09c315b18430f0c6ddf856220c8711f) 两种输出的八节正文和视差交互在三个浏览器通过
- [x] M5.5 清理旧平台主入口，保留薄兼容导出直至所有调用方迁完。确认五个 HTML 的脚本、样式、深链和开发服务器允许列表同步生效 · [35046a5](https://github.com/JacksonHe04/weg/commit/35046a5a4f09087ca720e27e74b3e1f51f0c71c6) 主入口已迁入 app，五个地址保留
- [x] M5.6 平台切换后复查开发、预览、CI 和托管均使用仓库根的同一份五入口配置。验证从仓库根执行命令时不会回退到默认单页构建 · [a85cee0](https://github.com/JacksonHe04/weg/commit/a85cee07984c1140d40f0330bc41d1ab36adfff1) Vite 使用五入口配置，CI 从根执行，两种构建均包含隐私页

**过关条件**　根页可以正常进入校园和恢复故障，独立教室无需根页，About 两种输出均可独立阅读。回退时同时恢复 HTML 和对应模块版本。

<a id="m6"></a>

### M6　从 classroom 拆出通用引擎与青阳中学

先拆没有场景依赖的函数。凡是带有校园坐标、师生名单、教学楼参数或叙事的逻辑都留在学校。每移动一个模块，同步检查动态导入、CSS、着色器、构建重写、分包匹配和文档链接。

| 迁移前的模块 | 目标归属 | 验证重点 |
| --- | --- | --- |
| worldTime、storyArc | 通用时钟到 simulation，日期与剧情到 school/moments | 现实、过去、返回三态与边界 |
| controls、worlds/school/opening | 输入解算到 simulation，曲线到 camera，机位到学校 | 602 穿窗、跳过、着陆、视角 |
| optics、radiance | rendering、lighting，探针布局留在学校 | 曝光、反射、阴影、质量切档 |
| sky、weather、weathering、textures | atmosphere、材质算法与学校 environment | 时段、天气概率、湿润、积雪和粗糙度 |
| audio、bgm | sound 与学校场景配置 | 手势解锁、静音、混响、离场停止 |
| campusPlan、site、plan、landmarks、campusMap | school/campus | 坐标变换、室内外地图与落点 |
| architecture、teaching、teachingBuildings、doors、furniture、buildingInteriors | school/buildings | 楼层、连廊、门窗、台阶、课桌通道 |
| campus、exterior、grassField、campusLandmarks3d、zones | school/campus 与 environment | 远近切换、分区懒加载与遮挡 |
| characterCollision、classmates、crowd、characterRoster | 通用碰撞计算与 school/characters | 头部防穿透、过道、行人避让 |
| playerAvatar、gugaAppearance、gugaRiggedCharacter | school/characters | 第一与第三视角、配饰、动画和资源清理 |
| vehicles、buildingInteractions | school/interactions | 上下车、门窗动作和交互优先级 |
| main、worlds/school/runtime、assets、keys | school/runtime、school/assets 与公共装配函数 | 双入口、回退资源、按需加载 |

- [x] M6.1 生成当前导入图和文件归属表，覆盖上表以外的 constants、parts、类型声明和样式。列出循环依赖，按消费者拆分通用常量与校园数据 · [ec3939a](https://github.com/JacksonHe04/weg/commit/ec3939ac1ae2f40e7e76de45534492b3f16c68e2) 依赖图定位的六个循环已全部解除，布局和分区类型各有唯一归属，学校常量留在校园目录
- [x] M6.2 先迁时钟计算和相机曲线，用固定时间输入与机位采样对照。解开 controls 对学校开场模块的直接依赖 · [3663890](https://github.com/JacksonHe04/weg/commit/36638905f14bb3d0827b335f4a15e802f087a8b2) 四个时区的时钟、弧线和相机姿态逐值对照一致
- [x] M6.3 抽出运动与碰撞计算，保留学校的碰撞注册。实走教室前后门、课桌通道、五层楼梯、连廊、天台、泳池和车辆路线 · [14c6029](https://github.com/JacksonHe04/weg/commit/14c602994f6f650c77544fb6f0bfd125d40fb56a) 30,364 组接触计算与旧版一致，2,043 个过道样本无阻挡。七条通行路线按键实走，另测上下车、刹车及游泳
- [x] M6.4 分开渲染器、天气算法与学校参数。比对固定机位的晴昼、黄昏、雨夜和雪景，确认昼夜与天气独立，光照和湿面没有回退 · [23ea271](https://github.com/JacksonHe04/weg/commit/23ea2710e6a9a8dede4af1c3633b110282b4fd38) 四种天色固定机位截图逐组比对，51,093 次画质采样与原算法一致
- [x] M6.5 拆分音效、音乐、资源解码与缓存。明确纹理、几何、材质、渲染目标和音频节点的所有者，检查多次进出后的资源计数 · [06fb1be](https://github.com/JacksonHe04/weg/commit/06fb1be34e2bb251c9f94533a349e93cd00407d9) 已明确[释放责任](architecture.md#resource-release)。隔离 Chromium 十轮进出均释放旧场景、音频和图形上下文。EgoLite 旧文档留存问题在 M8.3 继续追踪
- [x] M6.6 按校区、建筑、角色、交互逐组搬迁。每组先保持导出签名，再调整调用方，最后移除兼容路径 · [1cd66a5](https://github.com/JacksonHe04/weg/commit/1cd66a55e5dde668da90b8675645eb7da12575ef) 三批共迁移 48 个文件，原目录只保留 HTML
- [x] M6.7 合并独立教室和 iframe 真正共用的初始化与销毁逻辑。保留各自输入、HUD、启动参数与资产来源差异 · [7b96047](https://github.com/JacksonHe04/weg/commit/7b960470ca3b9598fd3fa38d45198c79a351f086) 两入口共用建场、控制和光照，180 组光照与 90 组路灯采样逐值一致，保留各自生命周期
- [x] M6.8 验证 Vite 对 worlds/school/runtime/standalone.ts 的导入重写与校园分区的分包结果。验证普通构建无外部成品依赖，演示构建没有重复 Three.js · [1cd66a5](https://github.com/JacksonHe04/weg/commit/1cd66a55e5dde668da90b8675645eb7da12575ef) 独立入口三处导入重写对准新目录，两种资产模式均通过
- [x] M6.9 用一个只存在于测试中的最小世界检验注册、进入、无能力降级、离场和返回校园。记录仍要求改学校或平台内部的地方并消除耦合 · [a582352](https://github.com/JacksonHe04/weg/commit/a582352ac20907c5e13a7458dfc741e4cfb60ad5) 隔离注册无此刻、无能力世界，直接进入时校园请求为零。从学校按 ↓ 切入，再点上箭头返回，旧世界销毁且只恢复一个校园 iframe

**过关条件**　引擎没有学校与 React 的反向依赖。模拟世界无需修改现有功能组件即可接入。原 src/classroom 只保留 index.html。删除其他旧模块前，用导入图和运行时网络请求双重确认无残留引用。

<a id="m7"></a>

### M7　让新功能的默认开发路径更短

| 想做的事 | 首选入口 | 开发时最小验证 | 合入前真实验证 |
| --- | --- | --- | --- |
| 加一个 HUD 按钮 | features/hud | 模拟支持、未就绪、失败 | 键盘、触控、真实引擎各一次 |
| 加一种世界能力 | platform/world | 模拟世界声明能力与缺失能力 | 学校适配器、离场与重新进入 |
| 加一个过去此刻 | worlds/school/moments | 校验 ID、日期、边界和时间窗 | 深链进入、越界返回、刷新存档 |
| 改教学楼 | worlds/school/buildings | 校园坐标、碰撞和固定机位 | 独立教室与平台入口各走一遍 |
| 调整渲染算法 | engine 对应子系统 | 固定输入、指定画质和机位 | 多设备画面、帧时间和释放 |
| 改导览正文 | src/about/index.html | 章节完整、锚点可达 | 验证主站和独立阅读版 |

- [x] M7.1 给新增文件启用 [ESLint 导入限制](https://eslint.org/docs/latest/rules/no-restricted-imports)，同时检查相对路径和别名。用依赖图补查动态导入、循环与跨层类型引用，给遗留例外标明移除编号 · [a8867b2](https://github.com/JacksonHe04/weg/commit/a8867b25afa2643250a9dcc512faebb9dab0cce5) 新引入的跨层依赖和循环检测反例均被拒绝
- [x] M7.2 增加测试专用 UI 预览入口，复用模拟世界切换桌面、窄屏、无能力、错误、返回中等状态。确认预览代码、测试数据和测试路由不会进入生产包 · [95974ca](https://github.com/JacksonHe04/weg/commit/95974ca3b27396f8d11f0a5d44e215e08767f191) 桌面和 390 px 视口共十种组合，无外部请求或溢出
- [x] M7.3 提供一个可运行的新增能力示例，从协议、模拟状态到控件、键盘和验收。第二次出现同类需求时再抽模板，避免生成空目录 · [95974ca](https://github.com/JacksonHe04/weg/commit/95974ca3b27396f8d11f0a5d44e215e08767f191) 运行 pnpm preview:ui，按预览说明复现按钮与 M 键的命令计数
- [x] M7.4 统一拟新增的 pnpm typecheck、lint、test、test:e2e、check:boundaries、check:bundle 命令。先实现脚本再写入快速开始，保持现有脚本兼容 · [a8867b2](https://github.com/JacksonHe04/weg/commit/a8867b25afa2643250a9dcc512faebb9dab0cce5) 工程脚本已接入本地与持续集成
- [x] M7.5 CI 从干净检出和冻结锁文件安装开始。并行跑静态检查与纯逻辑测试，分别构建并审计两个输出，再对产物执行关键交互与分包检查 · [a85cee0](https://github.com/JacksonHe04/weg/commit/a85cee07984c1140d40f0330bc41d1ab36adfff1) GitHub Actions 已验证静态检查、测试、产物及三个浏览器的基础路径
- [x] M7.6 给 About 两种输出加独立构建检查。前端、Worker 与数据迁移的任务按路径划分，公共契约改动触发双方检查。外部贡献的检查不需要生产凭据 · [a85cee0](https://github.com/JacksonHe04/weg/commit/a85cee07984c1140d40f0330bc41d1ab36adfff1) 导览与独立版分别验收，服务工作流验证空库迁移、健康响应与隐私偏好
- [x] M7.7 引入按入口统计的包体差异报告。对新增首屏依赖、重复 React 或 Three.js、意外加载校园的导览页、丢失动态分包给出具体导入路径 · [554263d](https://github.com/JacksonHe04/weg/commit/554263d0845e1f74e531bb04bcdbe93349b9fb7e) 新增桌面揭幕前的脚本合计，覆盖宿主、校园、工具栏和适配器。提前引入设置、丢失启动模块及内联超限反例均已拦截
- [x] M7.8 独立验证 TypeScript、Three.js、pnpm 与 React Compiler 的候选升级。每次只改变一组相互依赖的工具，记录版本、兼容性、性能结果与回退点 · [8aeb838](https://github.com/JacksonHe04/weg/commit/8aeb838f13c975d29e8c4ba83587e05fe103d679) 逐项验证版本与构建限制，详见技术栈记录
- [x] M7.9 用同一项小功能比较首次启动、改动到可见、最小验证和完整 CI 用时，以及改动跨越的目录数。记录实际改善与剩余瓶颈 · [a85cee0](https://github.com/JacksonHe04/weg/commit/a85cee07984c1140d40f0330bc41d1ab36adfff1) 对照五次属性修改、开发启动、最小验证耗时与一次完整工作流，详见实测记录

**过关条件**　新成员能在不下载校园成品的情况下开发和验证控件，再用真实学校完成验收。故意引入一次反向依赖与一次重复订阅，检查工具分别给出可定位的失败。

<a id="m8"></a>

### M8　删除过渡层，结束迁移

- [x] M8.1 搜索旧 DOM 选择器、已迁移导入、临时开关、兼容导出和未使用依赖。逐项删除，保留旧存档读取能力和面向用户的公共 URL · [a4378b7](https://github.com/JacksonHe04/weg/commit/a4378b785c04388c41300f9009ce66bb4bccd746) 清除临时静音开关、原目录兼容入口、重复图标包和全部导入例外
- [ ] M8.2 从干净检出按快速开始运行开发、两种构建、About 独立阅读版、自动验证和真机抽查。补齐未测项，记录已知限制 · [93401e2](https://github.com/JacksonHe04/weg/commit/93401e2df5eb8a6ea6ef265d5ae5e24880a6f76f) 干净快照已验证安装、开发、两种构建、独立阅读版及自动检查。尚缺实体 iPhone 和 Android 的 GPU、触摸、声音与恢复验收
- [ ] M8.3 对比 M0 与最终版本的首帧、帧时间、包体、内存及开发效率。对超预算项记录处置结果，必要时撤回对应改动 · [bc81179](https://github.com/JacksonHe04/weg/commit/bc811794986960546c86c83f18dc05f73c0b9fa6) 首帧、帧时间、包体、内存和热更新已用 232 复测，见[实测记录](#measured)。仍需确认 EgoLite 的旧文档留存对长时间使用和真机内存的影响
- [x] M8.4 用迁移前存档启动新版本，再用旧版读取兼容数据，演练一次恢复上一个稳定构建。不得清空玩家数据来通过测试 · [2efc085](https://github.com/JacksonHe04/weg/commit/2efc085a012f4f26402bf1a25e1de2a987244fdf) 隔离同源演练旧版 → 新版 → 旧版，位置、收藏和本机此刻可往返
- [x] M8.5 更新根 README、系统架构、目录说明、构建命令、发布记录与本页链接。确认当前机制只有一个权威说明，本页保留迁移依据和完成记录 · [93401e2](https://github.com/JacksonHe04/weg/commit/93401e2df5eb8a6ea6ef265d5ae5e24880a6f76f) [快速开始](../README.md)、[架构](architecture.md)、[发布记录](../CHANGELOG.md)和本页互相衔接，指向实际构建入口

<a id="verify"></a>

## 6. 如何证明行为与性能没有回退

<a id="measured"></a>

### 迁移后复测 · 0.0.232

用正式站 89e73e5 对应的本地演示产物与 8232f87 交替测试。五个页面、首页入口脚本与触控分包均和正式站逐字节相同。下表记录 Apple M2、8 GiB、Chromium 158、1066 × 874、DPR 1 下从导航开始到画面揭幕的时间。两版都进入 evening-wake，关闭开场、遥测和 CDN，每轮用新回环地址冷启，再复用该地址暖启。

| 版本与缓存 | 成功次数 | 中位数 | 最慢 | 均衡档中位数（次数） | 低档中位数（次数） |
| --- | --- | --- | --- | --- | --- |
| 迁移前冷启 | 10/10 | 4,136 ms | 7,823 ms | 3,870 ms（7） | 7,147 ms（3） |
| 迁移后冷启 | 10/10 | 3,495.5 ms | 6,551 ms | 3,495.5 ms（10） | 无样本 |
| 迁移前暖启 | 10/10 | 4,141 ms | 11,106 ms | 4,141 ms（8） | 4,825 ms（2） |
| 迁移后暖启 | 10/10 | 3,553.5 ms | 8,255 ms | 3,197 ms（7） | 3,801 ms（3） |

自动画质档位、实际路线长度与后台负载有波动。成功指前台可见并进入指定此刻。仅 14 次记录包含子窗口错误观察结果，不能据此认定 40 次子窗口都没有报错。

- **脚本预算**　揭幕前外部 JS 按 URL 去重后为 564,327 B gzip，基线为 484,339 B。加上内联脚本新增的 32 B，距 80 KiB 增量门槛还剩 1,900 B。范围限于上述桌面入口，首次选角与触屏分包另计。
- **稳态帧时间**　晴天 12:30 的操场路线每版三轮，每轮前进 30 秒、采样 60 秒。六轮整体 p50 均为 16.7 ms。最高画质档 p95 旧版为 17.9、17.9、17.8 ms，新版为 17.9、17.9、17.7 ms。未触发同档连续两轮回退门槛。
- **页面与内存**　单独使用隔离 Chromium 进行静音、移动、设置操作。按均衡档分组，旧版 3 例、新版 2 例，按下 W 至首次移动中位数分别为 3.6 与 3.95 ms，回收后活动页面 JS 堆中位数为 120.94 与 47.42 MB。顶层页面 LCP 分别为 24 与 34 ms，INP 为 56 与 64 ms，CLS 为 0.0013 与 0.0031。这些小样本不代表手机、显存或长期占用。两版首帧事件对淡出动画的计时范围有差异，跨版本统一按可见揭幕比较。
- **开发反馈**　每版再做五次静音按钮属性修改。旧版五次刷新整页，中位数 3,519 ms。新版五次均保留校园窗口，中位数 107 ms。新建开发服务器至收到入口 HTML 的中位数分别为 22 和 39 ms。

### 迁移过程中的对照与预算修正

同一台 Apple M2、8 GiB、Chromium 158、1066 × 874、DPR 1，以本地 dist-demo 进入 evening-wake，关闭遥测、CDN 和开场运镜。对照 8232f87 与 f8e5ae0，按轮交换先后顺序。每次冷启动使用新的回环地址，暖启动复用同一地址。**两版各 20 次均成功**，但实际自动档位不同。下表按揭幕时档位拆分，数字为导航至遮罩隐藏的中位数，括号内是样本量。

| 档位 | 旧版冷启动 | 新版冷启动 | 旧版暖启动 | 新版暖启动 |
| --- | --- | --- | --- | --- |
| 均衡 | 5,478 ms（4） | 3,115 ms（5） | 6,140 ms（5） | 5,471 ms（7） |
| 低 | 9,317 ms（6） | 9,358 ms（5） | 10,178 ms（5） | 7,340 ms（3） |

旧版冷、暖最慢分别为 18,350 和 17,207 ms。新版分别为 16,088 和 9,335 ms。同期还有渲染管线与首访交接的改动，样本不能单独归因于 UI 框架，也不代表运营商网络或真机结果。

**入口体积与实际请求分别看。** 静态依赖图不包含后续动态加载和学校 iframe。旧版揭幕前父页与 iframe 去重后的 JS 为 484,339 B gzip。f8e5ae0 有 16 次为 564,013 B，另 4 次为 573,072 B，后者超过 80 KiB 增量门槛。四次都把同一毫秒的设置分包计入。后续改为遮罩移除后跨两次动画帧再请求，避免与当次绘制竞争。在基于 c3e6d52 且已加入新版更新日志的候选包上，用相同的 evening-wake 入口另测三冷三暖。六轮均为均衡档且成功揭幕，脚本均为 564,907 B，比基线多 80,568 B，距 80 KiB 门槛剩 1,352 B。这组六轮仅用于修复后复查。

### 开发反馈与实景复查

把静音按钮的一个属性改为新值，从写入源文件计时，到控件可见并读回新值为止。两版各测五次，使用独立检出和同一台电脑。旧版 8232f87 五次均刷新整页，中位数 3,601 ms。新版 6fad45b 五次均局部刷新，中位数 115 ms，页面时间原点和 iframe 引用不变。**这是一次控件编辑的反馈时间**，不能换算成整个项目的开发效率。

- 开发服务器启动至收到入口 HTML 的中位数从 24 ms 变为 41 ms，均在同一进程中连续创建五次，和生产首帧分开统计
- 新版单独运行世界会话测试的墙钟时间中位数为 147 ms。旧版没有对应的独立命令。一次[完整验证工作流](https://github.com/JacksonHe04/weg/actions/runs/50885767392)从开始到完成为 82 秒，旧版没有同等 CI 基线
- 旧版静音按钮的声明、图标和交互分布于根 HTML 与平台脚本，新版的按钮、状态文案和样式集中在 features/hud。单改属性两版都只需动一个文件

对照 8232f87 与 6fad45b，晴天 12:30 从操场相同落点开始，前进 30 秒、继续采样至 60 秒，各三轮。新版三轮均衡档帧时间 p95 为 17.0–17.2 ms，旧版为 17.1–34.3 ms。每轮中途均有自动调档，各档采样时长不同。旧版第一轮受低档长帧影响，移动距离较短。新版三轮静音按钮的 DOM 变更次数均为零。独立组件测量中，六次时钟走秒只更新了时钟。另在 65b85f5 隔离开发构建中用 [React Profiler](https://react.dev/reference/react/Profiler) 包裹静音按钮，操场连续移动 30 秒期间额外提交 0 次，随后点按静音提交 1 次。新版三轮揭幕前脚本均为 564,129 B gzip，比该路线的旧版增加 79,790 B。

**图形与状态回归**　相同 602 机位检查晴昼、黄昏、雨夜和雪天，核对人物、阴影、光照和按钮位置。风扇、人物动作与天气粒子按时间变化。19 个地标测试分别从地图进入并向前移动。登记界面停留 100 秒，时钟保持 17:45、已用时间为零。登记结束后可切换第三视角，刷新复用登记信息，从设置重新选择形象。旧版 → 新版 → 旧版的同源回退演练保留了南广场位姿、收藏和合成的本机此刻。

**资源计数**　在隔离 Chromium 中，用普通构建连续重建校园十次，每轮都切换声音并恢复。每次离场前均为 253 个几何体、96 张纹理。每轮创建一个音频上下文并调用一次关闭，旧 WebGL 上下文均失效。回收后每轮剩 1 个文档、232 个节点，JS 堆约 6–7 MB，旧 iframe、文档、场景、地图和宿主的弱引用均已释放。

**尚需复核的资源差异**　EgoLite 的四轮检查中，离场后旧文档的弱引用仍存活，另四类已释放。JS 堆由约 158 MB 增至 211 MB，最后等待 10 秒并再次回收后未下降。不带应用代码的空白 iframe 对照也出现旧文档留存。现有证据无法区分浏览器环境和应用各自的影响。上述检查通过页面事件模拟离场，真机锁屏、后台恢复和长期内存仍需实测。

### 6.1 五入口和交互验收

每项记录提交、设备、步骤、预期、实际与证据。桌面覆盖 Chromium、Firefox 与 WebKit，移动端至少实测一台 iOS Safari 和一台 Android Chrome。浏览器模拟用于布局排查，无法替代真机 GPU、内存、触摸和音频验证。

| 场景 | 复现动作 | 通过条件 |
| --- | --- | --- |
| 根页冷启动 | 清缓存进入，跳过或走完运镜 | 加载层持续到有效画面，落座后可移动，无黑屏与重复音频 |
| 异常恢复 | 分别延迟入口、iframe、贴图，模拟加载失败和网络恢复 | 阶段可区分，重试有限，恢复后只有一个活动会话 |
| 现实世界 | 移动、转向、刷新、跨午夜 | 本地时钟 1:1，保存和恢复位姿，首次用户与返回用户路径一致可用 |
| 过去此刻 | 五条深链逐一进入，越界、等待或手动返回 | 60×，默认 45 虚拟分钟，约 3.2 秒快进，未污染现实存档 |
| 快速切换 | 加载时切换、连续前进后退、反复重试 | URL、标题、画面和按钮属于同一会话，旧异步结果不覆盖新状态 |
| 键盘和触控 | 打开弹窗、输入、切焦、转屏、手指取消 | 一次操作生效一次，无穿透、卡键、误切场或重复监听 |
| 地图与人物 | 地标传送、穿过教室过道、接近行人、上下车 | 落点可走、相机不穿头、地图朝向正确、交互后可恢复移动 |
| 画面与声音 | 固定日期、天气、机位和画质，切换静音、视角和场景 | 比较天空、材质、阴影和角色，声音不叠加，隐藏 UI 后画面一致 |
| 学校与教室 | 通过根页进入 /school/ 的 iframe，再直达 /classroom/ | 两种装配都能显示场景，独立入口不等待父页注入 |
| About 两种输出 | 禁用脚本阅读 /about/，恢复脚本操作实验并检查 dist/notes | 八节正文及锚点齐全，返回当前此刻和视差实验各自可用，独立版产物不进入游戏包 |
| 隐私与遥测 | 退出统计、切换世界、断网恢复，对照请求和事件 | 退出后无新增采集，首帧与首次移动无重复，日志不包含私有路径或凭据 |

### 6.2 性能预算与测量方法

以下是本轮使用的初始门槛。已取得的样本与限制见[实测记录](#measured)。按设备、入口、冷暖缓存分别报告，不将不同设备混算。相同设备交替运行基线和候选，固定画质、机位、路线、网络条件和后台负载。

| 指标 | 测量方式 | 初始处置条件 |
| --- | --- | --- |
| 根页首屏脚本 | 从导航到揭幕，去重求和 JS 的 gzip 字节，单列新增框架与业务代码 | 相对基线新增超过 80 KiB 时分析首屏导入链，优先延迟非必需面板 |
| 可见首帧 | 每组各 10 次冷启动和 10 次暖启动，报告中位数、最慢值与成功数 | 中位数退化超过 5% 且超过 150 ms 时复测，任何新增可复现启动失败阻断切换 |
| 页面与场景 | 分开记录导航至揭幕、会话启动至 first_frame_ready、首次移动和页面 LCP、INP、CLS | 禁止以页面 LCP 代替场景首帧。首帧事件范围改变时先校准计时点 |
| 稳态帧时间 | 预热后同路线走 60 秒，重复 3 次，记录每轮 p50、p95、长帧、绘制调用与画质档 | 同档 p95 帧时间连续两轮退化超过 5% 时定位，禁止靠自动降档掩盖差异 |
| UI 更新 | 用 React Profiler 记录静止、行走、切换面板与拖动时间 | 无关控件不随帧刷新，单次命令没有重复副作用 |
| 资源释放 | 连续 10 次进出世界，比较稳定后的活动帧循环、监听、音频、纹理与几何计数 | 离场后无旧会话活动，资源持续单调增长时排查缓存和释放 |
| 开发反馈 | 同一设备测 5 次冷启动、保存到界面更新、最小测试和完整构建 | 记录中位数。改 UI 不应重建校园，预览不请求学校资产 |

**超预算处理**　保留失败样本，复查画质、浏览器、缓存和网络差异。按最近一次小变更复现，区分新增框架开销、重复工作和测量噪声。结果仍不明确时保持旧路径，记录需要补测的条件。不能将一次成功加载写成稳定性结论。

<a id="release"></a>

## 7. 合入、部署和回退

### 7.1 现有构建检查

每次提交和推送前运行现有五项检查。源码审计读取 Git 索引，所以先核对本次路径与待提交内容。普通构建和演示构建使用不同产物目录。

~~~sh
pnpm audit:source && pnpm build && pnpm audit:build && pnpm build:demo && pnpm audit:demo
~~~

涉及 About、共享样式和构建工具的变更还要执行以下检查。

~~~sh
node tools/build-notes.mjs
~~~

| 检查对象 | 必须保持的约束 |
| --- | --- |
| 源码与资产 | [清单](../tools/assets/manifest.mjs) 与 [审计](../tools/audit.mjs) 一致，现有 69 项为 41 张 WebP、26 个 GLB 和 2 份探针。核对路径、数量、字节数、SHA-256 和[署名](../public/classroom/CREDITS.md) |
| dist-platform | 五个 HTML 入口齐全，程序材质和光照回退可用，无校园二进制成品 |
| dist-demo | 五入口和全部核准成品齐全，资源前缀、版本键、同源回退和缓存策略可用 |
| dist/notes | 独立输出，仅含导览所需章节和实验，无游戏资源、遥测或私有路径 |
| 生产发布 | 主分支推送会触发部署。提交钩子只递增第三位版本。用户可感知的变化同步到两份既有更新记录 |

### 7.2 每个阶段怎样撤回

| 异常 | 第一动作 | 恢复后复验 |
| --- | --- | --- |
| UI 操作失效或重复 | 切回该功能旧入口，先解除新监听再恢复旧控件 | 单次点击、快捷键、触控各一次，场景继续运行 |
| 会话泄漏或落座失败 | 恢复上一版会话装配与匹配的适配器 | 连续进出、重试和浏览器后退 |
| 页面无法启动 | 恢复同一稳定版本的 HTML、哈希脚本、样式和资源清单 | 冷启动、旧标签页刷新、入口失败重试 |
| 画面异常或帧率下降 | 单独撤回引擎模块或渲染依赖升级 | 同设备、同档位、同机位对照 |
| 存档不兼容 | 停止新格式写入，保留原记录，恢复旧读取器 | 旧存档、新建存档和损坏样本分别验证 |
| 资产审计失败 | 停止发布，恢复已核准清单和对应文件 | 两种构建重新通过，确认来源与署名 |

开关只保留到旧路径被移除，之后用独立回退提交恢复最近稳定版本。涉及存档格式变化时先备份，采用新键和兼容读取，验证旧版可恢复后再考虑清理。禁止通过放宽审计、重写共享历史或删除本地数据解决回归。

<a id="handoff"></a>

## 8. 每次接手一个 TODO

按阶段依赖查找未勾选的编号。入口路径稳定后，工具链和会话接口可并行推进。涉及锁文件、Vite、HTML 入口和世界协议的改动指定一位集成人，其他开发者通过已约定的模块接口工作。首个静音按钮过关后，再分开推进各组功能。

将以下内容填入变更说明，检查完成后在原 TODO 行尾追加链接与结论。只公开可复现步骤和脱敏结果。

~~~text
编号与范围    M3.2 · 静音按钮
依赖与基线    M1、M2 的通过记录，迁移前提交
涉及边界      HUD 组件、静音接口、旧按钮挂载点
本次不改      音频算法、校园装配、存档结构
验证路径      模拟世界 → 桌面快捷键 → iframe → 手机触控
结果与证据    环境、预期、实际、构建结果、可公开的变更链接
回退方式      恢复哪一处入口，如何确认单次操作只切换一次
未完成事项    阻塞条件和可独立继续的编号
~~~
