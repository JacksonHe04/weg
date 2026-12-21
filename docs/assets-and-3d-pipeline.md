# 零成本 CC0 资产与 3D 建模管线

WEG 坚持 **0 API 费用、100% CC0 1.0 公开仓合规**原则，所有进入源码与演示包的贴图、模型和探针均在 `tools/assets/manifest.mjs` 中登记精确字节数与 SHA-256，由 `tools/audit.mjs` 强制校验。

## 1. 69 项白名单资产总览 (`tools/assets/manifest.mjs`)

| 类别 | 数量 | 格式与规格 | 来源与许可 |
| --- | --- | --- | --- |
| **PBR 材质与环境贴图** | 40 张 | 1K WebP（12 套 3 通道 PBR + 2 张 1536px 天空全景 + 土壤 + 脏旧遮罩） | [Poly Haven](https://polyhaven.com/license)（CC0 1.0） |
| **东亚高中师生模型** | 18 个 | 精简静态/行走 `.glb`（10 坐姿学生 + 5 行走学生 + 3 教师，单件 ~205–335 KB） | 本地 Blender + [MPFB2 / MakeHuman](https://static.makehumancommunity.org/mpfb.html)（CC0 1.0） |
| **肥咕嘎与装扮** | 6 项 | 1 张 WebP 服装遮罩、1 个角色 GLB 与 4 个配饰 GLB | [角色与配饰署名](../public/classroom/CREDITS.md) |
| **可驾驶载具** | 3 个 | 自行车、电动车、轿车 GLB | [载具署名](../public/classroom/CREDITS.md) |
| **烘焙辐照度探针** | 2 份 | `daylight-probes.bin`、`dusk-probes.bin`（各 153,600 字节，半精度 RGBA 6 方向） | WEG 本地离线烘焙 |

> 完整单品出处清单见 [public/classroom/CREDITS.md](../public/classroom/CREDITS.md)。普通构建（`pnpm build`）不打包任何二进制并自动回退到程序材质；演示与生产构建（`pnpm build:demo`）仅放行上述 69 项经 SHA-256 核验的成品。

## 2. 双轨 3D 建模分工：Sculta + Blender/MPFB2

| 工具 | 适用对象 | 核心优势与工作流 |
| --- | --- | --- |
| **Sculta（硬表面首选）** | 校园建筑构件、教室课桌/讲台/黑板/储物柜、门窗护栏与硬表面道具 | 纯 Rust/WASM 无头参数化建模（[wrong-nebula/sculta](https://github.com/wrong-nebula/sculta)，npm 包 `sculta-3d`），15–30 ms 生成严格水密流形（`WT=ok NM=0 B=0`）的 Y-up PBR `.glb`，自带 `--critique` 穿插检查、无 GPU 4 视角 PNG 预览与带尺寸工程蓝图 SVG，可经 CLI 或 `sculta-mcp` 直接驱动 |
| **Blender + MPFB2（写实人物专用）** | 东亚高中生、教师人体、坐姿/行走体态、面部特征与校服材质 | 本地离线零费用生成，内置年龄（16–18 岁）、性别与东亚脸型比例滑块；核心人体、皮肤、默认发型与衣物全部为 **CC0 1.0**，减面后导出轻量化 `.glb` |

### Sculta 典型校验命令

```bash
sculta eval --strict --critique --scene --size 1024 \
  --out model.glb --render preview_quad.png --draw blueprint.svg \
  part.sculta
```

### Blender + MPFB2 人物实例化与材质约定

- **分层命名与零冗余渲染**：坐姿模板按 602 座椅局部原点 `(0, 0, 0)`、面向 `-Z`、椅面 `y = 0.44m` 烘焙，分 `Body / Shirt / Pants / Shoes / Hair / Eyes / Eyebrows / Glasses` 层次导出；运行时通过 `THREE.InstancedMesh` 与 `setColorAt` 复用少量几何体覆盖全班 54 席（支持白校服、雾蓝、炭灰、豆沙绿等真实夏季衣色变化，相邻同桌错开模板）。
- **头发与透明避坑**：导入后对 `Hair` 与 `Eyebrows` 强制使用 `alphaTest = 0.42`、`transparent = false`、`DoubleSide`，避免 WebGL 透明排序穿帮与透头鬼影；皮肤设定 `roughness = 0.62`、`metalness = 0.0` 并开启投影与受影。

## 3. Poly Haven CC0 PBR 贴图规范

WEG 的 `loadPBR()` 严格区分色彩空间：`*_diff.webp` 使用 `SRGBColorSpace`，`*_nor.webp` 与 `*_rough.webp` 使用 `NoColorSpace`。全部压制为 1K WebP 控制带宽：

| 资产 ID | 适用部位 | 关键参数与备注 |
| --- | --- | --- |
| `painted_plaster_wall` | 602 内墙上半段与天花板粉刷层 | `roughness: 0.90`，自然哑光乳胶漆质感 |
| `white_plaster_rough_02` | 教学楼外立面与走廊外墙 | 替换偏平淡底墙，强化风化颗粒 |
| `dirty_concrete` | 建筑外墙泛潮裙脚、台阶与散水 | 与 `weathering.ts` 墙脚泛潮层联动 |
| `concrete_floor_worn_001` | 校园广场、连廊与室外水泥地面 | 消除纯色程序地面假感 |
| `terrazzo_tiles` | 602 教室与教学楼主走廊水磨石地 | 配合 `radiance.ts` 铜条分格与座底 AO |
| `floor_tiles_08` | 教师办公室与功能房方格地砖 | 哑光偏温灰地砖 |
| `plywood` / `wood_table_worn` | 课桌木纹基底、办公室旧木桌与老木门 | 耐磨木纹与边缘掉漆 |
| `blue_metal_plate` / `silver_iron_podium` | 铁皮柜/门框及 2.10m 旧银白铁质宽讲台 | `silver_iron_podium` 由 CC0 `blue_metal_plate` 派生 |
| `asphalt_02` / `soil` / `weathering` | 校内外柏油道路、树池绿地与全局脏旧遮罩 | 全校外围空气墙内道路与植被基底 |
| `kloofendal_48d_partly_cloudy` / `qwantani_sunrise` | 日间实拍云层提取与黄昏参考全景 | 1536px WebP，`sky.ts` 用于 sRGB 实拍云分离 |

## 4. 免费 3D 资产与东亚真人扫描公开仓合规排雷指南

若后续扩展角色或环境模型，请严格按公开仓（MIT / 公开 Git 仓库）许可边界选型，避免误引入侵权或禁商用资产：

### 第一梯队：0 元且可合法进入公开 Git 仓（CC0 1.0 / CC BY 4.0）

| 来源 | 许可 | 特点与适用建议 |
| --- | --- | --- |
| **Poly Haven**（[polyhaven.com](https://polyhaven.com)） | CC0 1.0 | 贴图、HDRI、环境道具主力来源，零署名负担 |
| **MPFB2 / MakeHuman 核心资产**（[extensions.blender.org/add-ons/mpfb](https://extensions.blender.org/add-ons/mpfb)） | CC0 1.0（插件代码 GPLv3） | 唯一零版权隐患的东亚高中生批产底座；使用第三方社区衣物前须单独核查许可 |
| **Quaternius Universal Base Characters**（[quaternius.com](https://quaternius.com)） | CC0 1.0 | 含 Teen 体型与配套动作库，适合半风格化原型（偏卡通，不适合写实校园路线） |
| **Sketchfab `endonoriko`（Atelier Brown）**（[sketchfab.com/endonoriko](https://sketchfab.com/endonoriko)） | CC BY 4.0 | 14 款免费东亚真人摄影测量扫描（含坐姿白衬衫男 `Typing-japanese-man`、坐姿女 `Free 018 Kana Sitting`、中年讲课男 `Free 049 Ken` 等，19k–35k 面，可减面换校服并署名入仓） |
| **Sketchfab `hong227`**（[sketchfab.com/hong227](https://sketchfab.com/hong227)） | CC BY 4.0 | 3 款 4.8k–8.4k 面超轻量写实东亚女青年（`Jakyung`、`Housewife Model`、`Gracy Lee`），无需大幅减面，须署名 |
| **Renderpeople Sketchfab 官方频道**（[sketchfab.com/renderpeople](https://sketchfab.com/renderpeople)） | CC BY 4.0 | 含亚裔女性 `Mei Posed 001` 等免费样板（**注意区分**：仅 Sketchfab 频道标 CC BY 4.0；官网直接下载走商业 EULA 禁裸入公开仓） |

### 第二梯队：0 元可商用，但严禁原始文件进公开 Git 仓

- **Quixel Megascans on Fab**（`fab.com`）：墙面渗水、剥落与脚印贴花质量顶尖，但 Fab Standard License 严禁原始贴图/模型提交到公开仓或直链分发，仅可留私有工程烘焙进最终贴图。
- **Humano3D Free Samples**（[humano3d.com/free-sample](https://humano3d.com/free-sample/)）、**Renderpeople 官网免费包**（[renderpeople.com/free-3d-people](https://renderpeople.com/free-3d-people/)）、**3DPeople Free**（[3dpeople.com](https://3dpeople.com/en/shop/?orderby=price)）、**Adobe Mixamo**（`mixamo.com`）：免费商用，但 EULA 均禁止裸 `.fbx/.obj/.glb` 进公开仓库。

### 第三梯队：版权禁区（严禁用于 WEG 仓库或线上服务）

- **顶尖学术 3D 真人扫描数据集**：清华 [THuman2.0](https://github.com/ytrock/THuman2.0-Dataset) / [THuman-Ins-Sit](https://github.com/jiajunzhang16/ins-hoi)、商汤 [HuMMan](https://github.com/MotrixLab/humman_toolbox)、上海 AI Lab [DNA-Rendering](https://dna-rendering.github.io/)、韩国 [2K2K](https://github.com/SangHunHan92/2K2K) —— 全部严格限定 **Non-Commercial Research Only**，明文禁止用于 Web 服务、游戏、应用或任何二次分发，仅可查阅论文预览图作人体比例参考。
- **国内传统模型站与网盘搬运包**：主流室内/素材站（爱给网、CG模型网、3D溜溜、建E、模之屋等）普遍存在 VIP 收费墙、`.max` 格式锁死、明文禁止发布传播或二次配布，以及商业扫描库盗版搬运风险，一律不采用。
