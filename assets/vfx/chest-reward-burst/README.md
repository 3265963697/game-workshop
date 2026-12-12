# 宝箱开启奖励喷发

可编辑工程：游戏工坊 → 我的作品 → 宝箱开启奖励喷发 → 打开编辑。图层属性可选两枚或三枚金币，工坊默认三枚。

| 文件 | 用途 |
| --- | --- |
| [sheet.png](sheet.png) | 透明 PNG 图集，原始像素尺寸 |
| [sheet.json](sheet.json) | 26 帧的切片、时长、锚点和播放设置 |
| [preview.gif](preview.gif) | 放大演示，每次播放后略停再重播 |
| [review.png](review.png) | 关键帧和深浅底原生尺寸检查 |

单帧 64×64 px，共 26 帧，每帧 20 ms，520 ms 单次播放。锚点为从左上角量起的 `(32, 64)`，即底边正中。放到箱口中心，在箱盖打开的当帧触发，使用最近邻采样。第一次喷发的亮点束宽 7 px。默认三枚金币的顶点闪光分别发生在 200、240、300 ms；回落后逐渐消失，最后一帧清空。

素材只含箱口上方的亮点和金币，背景全透明。由工坊的[原创绘制模块](../../../tools/vfx-gen/fx/pickups/chest-reward-burst.js)与[配方](../../../tools/vfx-gen/recipes/chest-reward-burst.recipe.json)渲染，无外部素材。
