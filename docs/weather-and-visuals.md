# 天空、天气与脏旧材质体系

WEG 的室外与室内渲染以「真实县城中学的自然空气感」为目标，由 **时间 × 天气 × 天空解耦架构**、**同源大气与动态 `Sky-PMREM` 反射闭环**、以及 **全校脏旧 PBR 反塑料体系**三部分构成。

## 1. 时间 × 天气 × 天空解耦架构

### 1.1 24 小时晴空太阳曲线 (`src/worlds/school/environment/worldTime.ts`)

`worldTime.ts` 仅负责 24 小时连续太阳/月亮轨迹、昼夜色温、室内外灯光开关与精确至秒的 `HH:MM:SS` 时钟，**彻底不绑定天气与湿面**（绝不出现「晚上必然下雨或地面泛水渍」的耦合问题）：

- **现实世界**：1:1 实时跟踪本地系统时间（`getLivePresentEpochMs`），时钟每秒真实跳动。
- **过去此刻**：60× 流速推进（1 现实秒 = 1 虚拟分钟），离开或超时时通过 `evaluateFastForwardClock` 执行约 3.2 秒、5 轮昼夜交替的连续快进。

### 1.2 独立天气状态机 (`src/worlds/school/environment/weather.ts`)

`WeatherEngine` 独立驱动云量、阴天遮蔽、降雨强度、地面湿度、风速、雾密度增益与雷闪开关，支持 **5 种全时段可用天气**：

| 天气 ID | 中文标签 | 现实世界初始概率 | 核心表现 |
| --- | --- | --- | --- |
| `sunny` | 晴朗 | 45% | 纯净瑞利钴蓝天顶、明亮清透地平线（低雾 `0.0011`），晴夜 0 云 0 雨 0 湿面 + 锐利星点与月亮 |
| `partly-cloudy` | 晴间多云 | 30% | 实拍自然积云与晴空层次，柔和风速，0 降雨 0 湿面 |
| `overcast` | 阴天 | 12% | 厚重冷灰层积云漫射天光，太阳大幅衰减，保持干地（0 雨 0 湿面） |
| `rain` | 小雨 | 8% | 阴灰云层 + 按比例缩减的柔和斜雨丝与水花 + 湿润反光地面（`wetness: 0.62`） |
| `storm` | 暴雨 | 5% | 低垂翻涌积雨云 + 18,000 实例雨丝与 2,200 实例水花 + 远雷云内闪光 + 高湿积水（`wetness: 0.95`） |

- **现实世界演进**：按 20 分钟现实时间窗做确定性播种，每 15–30 现实分钟经马尔可夫链平滑过渡到相邻天气，且整体倾向干爽晴朗。
- **低频稀有天象（~6%）**：仅在干燥的 `sunny` / `partly-cloudy` 下以约 6.4% 概率触发 `dramatic-sunset`（奶油火烧云晚霞，3.2%）或 `clear-milkyway`（清晰银河暗尘带，3.2%），确保日常天空清透真实、稀有天象偶遇惊艳。
- **过去此刻绑定**：`evening-wake` 绑定 `partly-cloudy`，`noon-field` 绑定 `sunny`，`lights-out` 绑定 `storm`；同时向 `window.__school` / `window.__classroom` 暴露 `getWeather()` 与 `setWeather(id, { rare?, immediate? })`。
- **雨丝避雨遮蔽**：`createStormWeather` 在顶点着色器中内嵌 T1–T5 教学楼屋顶包围盒判断（`isSheltered`），全校降雨仅占 2 次 Draw Call，且绝不漏进室内与连廊檐下；雨丝靠近校园高压钠灯时计算背向散射暖光。

## 2. 物理大气、实拍云与动态 `Sky-PMREM` 反射闭环 (`src/worlds/school/environment/sky.ts`)

### 2.1 四轨天空渲染（0 新增二进制资产）

- **瑞利 + 米氏物理散射**：由 `SHARED_ATMOS_GLSL`（`evalWegSkyColor`）按实时太阳方向 `uSunDir` 计算天顶钴蓝衰减、地平线散射带与迎阳米氏暖晕，在 24 小时任意时刻与 3.2 秒快进中完全连续、零硬切。
- **实拍积云去奶油化**：`partly-cloudy` 零新增外部文件，直接复用 69 项白名单内的 CC0 实拍全景 `kloofendal_48d_partly_cloudy.webp`，修补原图太阳针孔并在 **sRGB 空间**按蓝天色度 `(b - r) / b` 连续分离云体与晴空，保留实拍云的雪白受光面与灰蓝阴影底，杜绝纯低频噪声带来的“柔焦奶油云”感。
- **阴天 / 暴雨云与物理夜空**：阴雨天切换高频碎裂层积云与偶发远雷云内闪；夜空叠加抗闪烁多星等繁星、月面与月华散射晕，仅在 `clear-milkyway` 时拉高倾斜银河微尘带权重。
- **光学通透修正 (`src/worlds/school/environment/optics.ts`)**：在强晴日（`sunnyDay`）中和高光暖黄分色、恢复自然饱和度并收紧眩光高斯半径，防止蓝天与白墙泛黄发灰。

### 2.2 四条物理反射联动链路

1. **动态 `Sky-PMREM` 探针**：维护一个仅含动态天空球与随天色同步的校园地平线反光底碗的轻量 `probeScene`（<2,000 三角形），复用常驻 `PMREMGenerator` 烘焙 256px HalfFloat 环境贴图写入 `scene.environment`。单次烘焙耗时约 `0.8–1.5ms`，常规时钟下按太阳角 `>1.5°` 或权重变化 `>0.04` 节流触发，3.2 秒快进期间每 `90ms` 更新一次，彻底取代静态死蓝盒环境光。
2. **方向性大气透视雾 (`src/worlds/school/environment/radiance.ts`)**：全校建筑、远山笔架山与地面着色器共享 `evalWegSkyColor`，按视线方向与高度指数融合迎阳暖雾与背阳天青，消除惨白平面 `FogExp2` 割裂感。
3. **校内水池与建筑玻璃**：水池 `Reflector` 实时倒映动态天空球与云影，并同步接收 `uSunColor` / `uSkyHorizon` / `uNight` / `uStorm`；教学楼玻璃窗（`pane`）直接按反射向量解析评估实时大气与动态 `envMap`。
4. **雨夜湿水泥地与水洼**：`ground` 材质的掠射 Fresnel 反射直接采样实时天顶与地平线颜色，叠加雨滴涟漪法线与钠灯拉长高光。

## 3. 全校园脏旧 PBR 体系 (`src/worlds/school/environment/weathering.ts`)

为彻底消除 3D 校园中常见的「光滑塑料面」与大立面贴图重复感，WEG 在外围马路空气墙内的全部室外建筑、道路、操场、看台、树池与围墙上统一接入 `weathering.ts` 反光滑着色管线：

- **强制哑光粗糙度下限**：对所有非玻璃、非水面、非积水表面施加物理哑光 `roughnessFactor` 下限与低金属度上限（`metalness <= 0.05..0.06`），杜绝塑料高光。
- **世界空间三平面防重复**：按世界坐标 `vWPos` 与法线 `vWNorm` 计算三平面 UV，并叠加旋转 `30°` 的低频副采样打破 `50–90m` 教学楼外立面与大广场的平铺接缝。
- **真实岁月痕迹层**：
  - **地面泛潮与墙脚苔渍（Rising Damp）**：按距地高度 `0..1.38m` 叠加不规则泛潮压暗与底部微苔。
  - **层间挑檐雨痕（Under-Eave Rain Streaks）**：按层高周期在窗台、女儿墙与挑檐下沿生成纵向雨冲污渍。
  - **Mikkelsen 屏幕空间微凹凸（`wPerturbNormal`）**：基于 `dFdx/dFdy` 注入抹灰与混凝土颗粒微起伏，并在 `18–95m` 间平滑衰减避免远处闪烁。
- **着色器缓存隔离**：每种材质变体携带独立 `userData.finish`，确保与 `radiance.ts` 的离线 GI 探针、实时天光与湿面注入无缝叠加而不发生程序缓存键冲突。

## 4. 开源 Web 3D 视觉参考基准

WEG 在纯 Three.js + 零 API 费用约束下，主要吸收了以下开源 WebGL 项目的核心工程实践：

| 参考项目 | 核心借鉴点 | 在 WEG 中的落地 |
| --- | --- | --- |
| **Kōenji Station**（[norio/tokyo-platform](https://github.com/norio/tokyo-platform)） | Poly Haven CC0 贴图 + 2 跳体素辐照度探针 + `CubeCamera→PMREM` + 表面脏旧着色（`patina.ts`） | `daylight/dusk-probes.bin`、`weathering.ts`、`optics.ts` 与动态 `Sky-PMREM` |
| **SceneCV**（[AnnoyingC/scene-cv](https://github.com/AnnoyingC/scene-cv)） | 多星等抗闪烁程序夜空（`fwidth` 像素保护 + 数学银河带 + 隔云月华）与分层光影控制 | `sky.ts` 夜空繁星、月晕与稀有银河带 |
| **Fruit Blade**（[asv3nd3r/fruit-blade](https://github.com/asv3nd3r/fruit-blade)） | 统一天光驱动 GPU 实例化雨丝/水花、高压钠灯背向散射与湿润柏油掠射反射 | `weather.ts` 实例化降雨与 `radiance.ts` 雨夜湿面钠灯反射 |
| **Cloud Lab**（[lovisdotio/cloud-lab](https://github.com/lovisdotio/cloud-lab)） | 双瓣 Henyey-Greenstein 前向银边散射与多阶衰减云底补光 | `sky.ts` 立体云层受光与稀有火烧云银边 |
