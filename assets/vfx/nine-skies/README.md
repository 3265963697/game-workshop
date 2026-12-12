# 龙翔九天

在游戏工坊的「我的作品」打开[龙翔九天](../../../tools/game-workshop/projects/龙翔九天.json)，可以调整色板、辉光强度、须鬃摆幅、星屑数量和随机种子。预览动图循环展示，工程为单次播放，无音轨。

[动图](preview.gif) · [关键帧](review.png) · [透明图集](sheet.png) · [帧数据](sheet.json)

每帧 288×400，30 FPS，96 帧共 3.2 秒。图集 12 列 8 行，按行读取。起云点在每帧左上起 (144, 360)，建议最近邻采样。第 96 帧透明，用于清场。JSON 中的帧名用作索引，贴图区域见 frame 字段。

青龙从卷云中盘旋而起，青玉鳞片上的流光从尾部掠至龙首，金鬃与长须随风后掠。龙珠从吻前散出九道弧光，化作星雨。全部图形由[原创绘制模块](../../../tools/vfx-gen/fx/dragon/nine-skies.js)生成，无外部贴图。GIF 受限于 256 色，游戏内请使用保留半透明辉光的 PNG 图集。

在 tools/vfx-gen 下运行 `node tools/render.mjs --recipe recipes/nine-skies.recipe.json --out out/nine-skies --gif --gifbg 21100c` 可重新生成图集、逐帧 PNG 和预览。
