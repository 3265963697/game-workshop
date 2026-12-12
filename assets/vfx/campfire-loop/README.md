# 篝火循环

游戏工坊可编辑作品：**我的作品 → 篝火循环 → 打开编辑**。在图层属性中可更换配色，并将每周期火星数设为 0、1 或 2。

| 文件 | 用途 |
| --- | --- |
| [sheet.png](sheet.png) | 透明 RGBA 图集，原始像素尺寸 |
| [sheet.json](sheet.json) | 18 帧的切片、时长、锚点和循环设置 |
| [preview.gif](preview.gif) | 6 倍放大的 900 毫秒循环预览，深色底仅用于展示 |
| [review.png](review.png) | 逐帧分解及 1 倍深浅底检查 |
| [metrics.json](metrics.json) | 工坊渲染检查报告 |

单帧 32×40 px，每帧 50 ms，循环周期 900 ms。锚点为距左上角 `(16, 40)` 的底边中心（归一化坐标 `(0.5, 1)`，Y 轴向下）。请按 `sheet.json` 的帧顺序播放，采用最近邻采样。画面仅含火焰和火星。

素材由游戏工坊的 [原创绘制模块](../../../tools/vfx-gen/fx/fire/campfire-loop.js) 结合 [配方](../../../tools/vfx-gen/recipes/campfire-loop.recipe.json) 渲染，无外部素材。验证项目包含帧尺寸、透明度、固定焰根、火星数量及循环接缝。
