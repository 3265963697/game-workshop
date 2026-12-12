# 剑狱 · 八方锁杀

在游戏工坊的「我的作品」打开[朱雀示例](../../../tools/game-workshop/projects/剑狱___八方锁杀.json)，选中飞剑图层，点击「更换剑体外观」。也可从顶栏「飞剑」先选择外观，再选「剑狱 · 八方锁杀」。贴图剑保留原色，特效配色控制剑气、牵丝和火星。参数剑可以单独调整剑身和护手。

八剑错落入阵，剑尖依次指向中心。后撤时护手之间的牵丝绷紧，短暂停顿后断开。两组各四柄剑分道贯穿，第二击重新点亮第一击的残痕。剑体大小、围阵半径、蓄力后撤、两击间隔和火星数量均可调整。默认第 43 和 50 帧出现两次命中亮光（首帧记为 1）。

## 朱雀版导出

[循环预览](preview.gif) · [关键帧](review.png) · [透明图集](sheet.png) · [帧数据](sheet.json)

单次播放，72 帧，每帧 33 毫秒，共 2.376 秒，无音轨。图集为 9 列 8 行，单帧 321×322，目标中心在左上起 (160,161)。使用最近邻采样。工坊会按实际内容裁边，替换剑体或改参数后请读取新 JSON 中的 meta.gameWorkshop.anchor。Godot 选「烘焙帧」。

[招式源码](../../../tools/game-workshop/lib/eightfold-prison.cjs)调用工坊的飞剑绘制接口。示例剑体来自项目已有的[朱雀贴图](../../sprites/xianxia-longswords-pixel/swords/02-vermilion-phoenix.png)，[素材记录](../../sprites/xianxia-longswords-pixel/manifest.json)标注供应方条款尚未核验。商用前请确认该素材授权或换用有权使用的剑体。
