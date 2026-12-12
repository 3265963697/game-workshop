# 成就徽章高光

游戏工坊 → 我的作品 → 成就徽章高光 → 打开编辑。在「特效层」中可选择示例裁切效果、单独亮带或单独星点。示例盾形只是裁切轮廓，图集不含徽章和文字。

| 文件 | 用途 |
| --- | --- |
| [band/sheet.png](band/sheet.png) 与 [帧数据](band/sheet.json) | 暖白亮带；用实际徽章的 alpha 裁切 |
| [stars/sheet.png](stars/sheet.png) 与 [帧数据](stars/sheet.json) | 独立的右上角星点，保留轮廓外的部分 |
| [sheet.png](sheet.png) 与 [帧数据](sheet.json) | 已按示例盾形裁切的亮带和星点 |
| [badge-shine.mjs](badge-shine.mjs) | 可选的 Canvas 2D 裁切示例 |
| [preview.gif](preview.gif) / [review.png](review.png) | 带示例徽章和文字的演示与分解，徽章和文字不在图集中 |

三个图集均为透明 PNG，64×64 px 单帧，锚点 `(32, 32)`，18 帧，每帧 25 ms。共 450 ms，单次播放。徽章弹入且停稳时从 0 ms 开始；亮带先从左下扫到右上，约 275 ms 起右上两颗星依次闪现。末帧全透明。动图仅为了观看而反复演示。

换徽章时，把亮带和星点作为同一时间轴的两层。将亮带的 alpha 乘以徽章原图的 alpha，再合成到徽章上；星点保持独立，不受徽章轮廓裁切。亮带的最亮处约 25% 不透明。文字单独绘制在最上层；若文字已烘在徽章中，可用同尺寸文字保护遮罩从特效层扣除对应像素。两层对齐到同一 64×64 区域，建议把徽章主体放在中央约 46×46 px 范围，留出右上角的星点空间，使用最近邻采样。

Canvas 2D 示例：先画原徽章，随后调用 `drawBadgeShine(ctx, scratch, { badge, band, stars, frames, elapsedMs, x, y, textMask })`，最后画独立文字。这里 `scratch` 是专用的 64×64 临时画布，`badge` 与可选的 `textMask` 为对齐后的同尺寸图像，`band` 和 `stars` 为各层图集，`frames` 取自任一层的 `sheet.json`。

由游戏工坊的[原创绘制模块](../../../tools/vfx-gen/fx/ui/achievement-badge-shine.js)和[配方](../../../tools/vfx-gen/recipes/achievement-badge-shine.recipe.json)渲染，无外部素材。
