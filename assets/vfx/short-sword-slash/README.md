# 普通剑斩

在游戏工坊打开「我的作品 → 普通剑斩 → 打开编辑」，通过「外观组合 → 挥砍方向」选择向右或向左下扫。默认向右。

| 方向 | 图集 | 切片与播放数据 |
| --- | --- | --- |
| 向右下扫 | [sheet.png](sheet.png) | [sheet.json](sheet.json) |
| 向左下扫 | [sheet.png](left/sheet.png) | [sheet.json](left/sheet.json) |

每帧 64×64 px，9 帧，每帧 20 ms，总计 180 ms。锚点 `(32, 32)` 对齐角色的持剑手，坐标从左上角起算，Y 轴朝下。方向切换时锚点不动；图集 alpha 透明。按 JSON 的顺序使用最近邻采样，单次播放，最后一帧清空。素材只含刃光和碎点。

[过程预览](preview.gif)在每次完整播放后留一小段空白，再重复演示；[逐帧分解](review.png)中的十字和底色只用于检查。图集由工坊的[原创绘制模块](../../../tools/vfx-gen/fx/melee/short-sword-slash.js)和[配方](../../../tools/vfx-gen/recipes/short-sword-slash.recipe.json)渲染，无外部素材。
