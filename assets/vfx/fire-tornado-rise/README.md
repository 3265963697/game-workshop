# 火龙卷 · 烈焰升腾

游戏工坊 → 我的作品 → 火龙卷 · 烈焰升腾。可调龙卷宽度、焰芯亮度、火星数量、随机种子和色板。

贴地火环先点燃，暗红火柱裹着金白焰芯盘旋升高。卷边不断甩出带亮尖的火舌，前后的火星掠过卷身、向外飞散。火柱从底部脱开，顶部碎成几股燃尽，余烬继续上飘。单次播放，2.4 秒，首尾回到透明。

[动图预览](preview.gif) · [新版关键帧](review.png) · [新旧对照](before-after.png) · [透明图集](sheet.png) · [帧数据](sheet.json)。192×196 px，72 帧，30 FPS，落地点从左上量起为 (96, 168)。推荐最近邻采样；动图底色仅用于预览。

由工坊的[绘制模块](../../../tools/vfx-gen/fx/fire/fire-tornado-rise.js)和[配方](../../../tools/vfx-gen/recipes/fire-tornado-rise.recipe.json)生成。火柱绘制和[火焰辅助函数](../../../tools/vfx-gen/fx/fire/_pixelfx-flame.js)改编自 [Pixelfx 原版](https://github.com/patch-gg/pixelfx/blob/5294518ce7c72e48b6100a744596e0acf57f2826/src/fx/fire/fire-tornado.js)，原作 Patch、Hugo Duprez；[MIT 许可证](../../../tools/vfx-gen/LICENSE-pixelfx.txt)。
