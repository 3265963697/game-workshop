# 赤狐短扑

固定侧视，赤狐朝右短扑。红褐毛色用整块暖色像素分面，亮色集中在胸口、下颌和尾尖。远侧腿更暗，前后爪依序承重；身体先恢复站姿，尾巴回摆后停住。

- 图集：`sheet.png` 和 `sheet.json`。30 格，每格 128×96、40 ms，使用 JSON 中的矩形读取；采样用最近邻，单次播放，末帧保持。地面基准 `y=74`，包含该行的仅是踩实的爪底。
- 工坊工程：`tools/game-workshop/projects/赤狐短扑.json`。在「我的作品」中点「打开编辑」，再点播放可试听同步音效。迁移工程时，连同 `tools/game-workshop/assets/amxhbyaclfbs/` 下的透明 PNG 序列和[音效 WAV](../../../tools/game-workshop/assets/audio/59899b8f1c219d0bafaba48ad11024635d8dff88420dee53ae5ef142f3569bf1.wav)复制到对应位置。
- 音效为 1.2 秒立体声，包含蹬地、风切、前后爪落地和收势摩擦声。剪辑使用工坊自带的[拟音素材](../../../tools/vfx-gen/foley/README.md)。
- 生成源码：`tools/vfx-gen/fx/character/red-fox-pounce.js`。所有姿态、配色和轮廓均由源码描绘，无外部素材。由仓库根目录执行以下命令可重建序列和图集：

```sh
node tools/vfx-gen/tools/render.mjs --fx fx/character/red-fox-pounce.js --out ../../.work/red-fox-pounce --frames 30 --fps 25 --scale 1 --shake 0
```

动作节点（从第 1 帧起计）：第 8–9 帧蹬地，第 10–16 帧腾空，第 17–18 帧前爪依次落地，第 20–21 帧后爪落地，第 27–30 帧站稳静止。
