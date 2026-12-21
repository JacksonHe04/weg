# WEG 文档中心

本目录收录 WEG（无限月读 · 青阳中学）可长期维护的公开技术与空间参考文档。系统架构说明当前实现，迁移路线图记录目标架构与待办。资产数量以[分发清单](../tools/assets/manifest.mjs)为准。

## 文档索引

| 文档 | 内容范围 | 适用场景 |
| --- | --- | --- |
| [工程架构与 React 迁移路线图](react-migration.md) | React 与 Vite 技术选型、目标目录、世界接口、逐项 TODO、验收与回退 | 认领、实施和验收每次重构 |
| [系统架构与运行机制](architecture.md) | 平台外壳、校园运行时、现实世界与过去此刻双时间模型、运动与统一弧线运镜、小地图传送、人物碰撞、69 项白名单审计与 Vercel 部署 | 了解整体代码结构、时间规则、构建边界与线上发布 |
| [青阳中学空间与教学楼规范](campus-layout.md) | 新校区米制坐标系、19 个地标清单、T1–T5 教学楼 6/5/4 年级 18 班退台布局、掀帘厕所、2F 翻窗露台、5F 锁门与外围空气墙 | 查阅校园坐标映射、建筑体量、教室编号与交互机关 |
| [天空、天气与脏旧材质体系](weather-and-visuals.md) | 时间 × 天气 × 天空解耦状态机、5 种天气与低频稀有天象、物理大气与动态 `Sky-PMREM`、全校脏旧 PBR 与渲染视觉基准 | 调整光影、天气概率、反射闭环与建筑表面质感 |
| [零成本 CC0 资产与 3D 建模管线](assets-and-3d-pipeline.md) | 69 项 CC0 静态资产盘点、Sculta 硬表面与 Blender + MPFB2 写实人物双轨管线、Poly Haven PBR 规范与免费 3D 资产许可排雷 | 新增模型、替换贴图或核验公开仓版权合规 |

## 相关入口

- 项目首页与操作速查：[README.md](../README.md)
- 静态演示与可选远程对象存储契约：[infra/asset-storage/README.md](../infra/asset-storage/README.md)
- CC0 1.0 贴图与人物资产署名：[public/classroom/CREDITS.md](../public/classroom/CREDITS.md)
