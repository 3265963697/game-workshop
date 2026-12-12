# 像素方块转场

在游戏工坊「我的作品 → 像素方块转场」打开可编辑预览。默认画布 320×180 px、方块边长 10 px，方块颜色及尺寸可调。预览自带 160 ms 中间停留；固定时长图集用于素材查看。

在游戏中使用 [pixel-block-transition.mjs](pixel-block-transition.mjs) 或将三个阶段移植到自己的引擎：

1. **覆盖：300 ms。** 四边的方块沿整数像素网格向内填充。先把整个视口画为不透明深色，再触发 `onCovered`。
2. **等待：不限时。** 在 `onCovered` 后切换或加载场景，过渡层保持全遮挡。新场景准备好之后调用 `signalReady()`。
3. **揭开：300 ms。** 从中心反向逐块揭开新场景；结束时转场层不再绘制。

```js
import { createBlockTransition } from "./pixel-block-transition.mjs";

const transition = createBlockTransition({
  tilePx: 10,
  onCovered: async () => {
    await loadAndCommitNextScene();
    transition.signalReady();
  },
});

// 玩家触发换场时调用 transition.start()。
// 每帧先画当前场景、结束所有场景裁切，再把转场画在最上面。
function frame(time) {
  drawCurrentScene();
  transition.draw(ctx, time);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

Canvas 运行模块从实际视口计算网格。所有方块使用相同的整数像素尺寸；视口边界不是方块大小的整数倍时，由视口裁去边缘超出的部分。用项目的原生逻辑分辨率绘制，放大时采用最近邻。只使用全透明和全不透明两种状态，不做模糊、阴影或渐变。

[透明转场图集](sheet.png) · [预览帧数据](sheet.json) · [两张示例场景中的演示](preview.gif)。示例场景和文字不会进入转场素材。
