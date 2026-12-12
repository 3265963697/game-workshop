# 魔刀千刃 · 碎刃归位

可编辑工程：游戏工坊 → 我的作品 → 魔刀千刃 · 碎刃归位。可调碎片起始范围、成剑光强、色板和随机种子。

护手先聚起微光，25 片碎刃从两侧沿弧线旋入，拖尾在归位后消散。刀身由下而上拼合，接缝依次闪亮。最后一片刀尖归位，紫光沿刀身扫过裂缝，点亮黑色刀根上的鬼纹。单次播放，2.4 秒；最后一帧保留完整发光刀身。刀身长 205 px，主体等宽 11 px，仅刀尖收窄；握柄长 74 px，薄护手横宽 23 px。

交付：[预览 GIF](preview.gif) · [关键帧](review.png) · [原版与全刀参考对比](comparison.png) · [透明图集](sheet.png) · [图集帧数据](sheet.json)。72 帧，30 FPS，每帧 232×320，持刀手锚点为左上起 (116, 264)，建议最近邻采样。GIF 循环仅用于预览。

整体比例使用用户确认的[完整侧视参考图](https://www.ss-knife.com.tw/images/product/m/sc_1514.jpg)：细紫刃、薄护手和末端有小徽记的黑色握柄。刀根纹样还参考了萌娘百科的[《伍六七》魔刀千刃特写](https://zh.moegirl.org.cn/File:%E9%AD%94%E5%88%80%E5%8D%83%E5%88%83.png)。侧视照片仅出现在对比图左侧；游戏图集由[像素绘制模块](../../../tools/vfx-gen/fx/melee/thousand-shard-reform.js)和[配方](../../../tools/vfx-gen/recipes/thousand-shard-reform.recipe.json)程序化绘制。
