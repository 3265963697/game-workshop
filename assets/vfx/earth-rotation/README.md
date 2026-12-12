# 地球 · 连续自转

真实全球日间贴图投到球面上，地球自西向东匀速转一圈。镜头略偏南，让南极洲轮廓也能辨认。画面不叠云层和政治边界，保留原贴图的海陆轮廓。

在游戏工坊选择 **我的作品 → 地球 · 连续自转 → 打开编辑**。可调起始经度、视角纬度、画面倾角和大气强度。

- [动图预览](preview.gif)：深色背景仅用于展示。
- [整圈角度核查图](coverage.png)：从东经 110° 起，每隔 45° 抽取一帧。
- [透明素材包](earth-rotation.zip)：PNG 图集、JSON 帧表、192 张独立 PNG 和署名说明。每帧 168×168，24 FPS，8 秒无缝循环，中心锚点为 `(84, 84)`，无声。

使用 [Solar System Scope 的全球日间贴图](https://www.solarsystemscope.com/textures/)，基于 NASA Blue Marble 等数据，贴图按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 授权。仅做球面投影、光照和大气绘制，未手工重绘或删减陆地。复用时保留 [CREDITS.txt](CREDITS.txt) 中的来源与许可说明。

用 [Natural Earth 1:50m 陆地数据](https://www.naturalearthdata.com/downloads/50m-physical-vectors/50m-land/) 对照了贴图和成片。[核查记录](geography-checks.json) 列出了七大洲、台湾岛、海南岛、格陵兰岛等代表性地点对应的帧与像素位置。更小的岛屿和海峡受 168 像素的输出尺寸限制。
