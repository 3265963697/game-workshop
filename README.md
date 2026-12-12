# 游戏工坊 · Game Workshop

在浏览器里制作 **2D 像素特效和角色动画**。从预设开始调色、改节奏，也可以导入自己的动画，逐帧对齐拖尾、残影和音效。编辑与渲染在本机完成，可导出透明图集、动图、Cocos 和 Godot 资源。

[下载项目](https://github.com/95276657ccc/game-workshop/archive/refs/heads/main.zip) · [快速启动](#快速启动) · [跟着示例做](#跟着示例做) · [导出到游戏](#导出到游戏) · [完整使用说明](tools/game-workshop/docs/使用说明.md)

<table>
<tr>
<th width="33%">剑狱 · 八方锁杀</th>
<th width="33%">龙翔九天</th>
<th width="34%">圣剑裁决-破晓神谕</th>
</tr>
<tr>
<td align="center"><a href="assets/vfx/eightfold-prison/preview.gif"><img src="assets/vfx/eightfold-prison/preview.gif" width="232" alt="八柄飞剑围成剑阵，后撤蓄力，分两批贯穿中心"></a></td>
<td align="center"><a href="assets/vfx/nine-skies/preview.gif"><img src="assets/vfx/nine-skies/preview.gif" width="168" alt="青龙从云中盘旋而起，昂首吐珠，九道弧光化作星雨"></a></td>
<td align="center"><a href="assets/vfx/dawn-sanctum/preview.gif"><img src="assets/vfx/dawn-sanctum/preview.gif" width="288" alt="圣剑垂直落下，击碎法印，蓝金色六翼从剑身两侧展开"></a></td>
</tr>
<tr>
<td align="center">更换剑体，调整两击间隔<br><a href="assets/vfx/eightfold-prison/">素材说明</a> · <a href="tools/game-workshop/projects/剑狱___八方锁杀.json">工程</a></td>
<td align="center">重配鳞片颜色，控制星屑数量<br><a href="assets/vfx/nine-skies/">素材说明</a> · <a href="tools/game-workshop/projects/龙翔九天.json">工程</a></td>
<td align="center">让落剑、碎裂和钟声对准画面<br><a href="assets/vfx/dawn-sanctum/preview.mp4">有声视频</a> · <a href="tools/game-workshop/projects/圣剑裁决-破晓神谕.json">工程</a></td>
</tr>
</table>

三段 GIF 循环展示，工程默认单次播放。启动后点右上角 **「我的作品」**，搜索作品名即可打开，不用另行下载素材。

## 快速启动

安装 [Node.js 24](https://nodejs.org/)，[下载 ZIP](https://github.com/95276657ccc/game-workshop/archive/refs/heads/main.zip) 并完整解压。使用编辑器无需运行 `npm install`，制作并导出 PNG 图集也无需安装 FFmpeg。

**Windows** 用户双击 [启动游戏工坊.bat](tools/game-workshop/启动游戏工坊.bat)，浏览器会自动打开。使用期间请保留命令行窗口。

**命令行启动** 可在 Windows、macOS 或 Linux 上运行。已有项目时，直接在仓库根目录执行最后一行。

```sh
git clone https://github.com/95276657ccc/game-workshop.git
cd game-workshop
node tools/game-workshop/server.mjs --host 127.0.0.1 --port 8770
```

打开 <http://127.0.0.1:8770/>。服务只接受本机连接，按 `Ctrl+C` 停止。

<details>
<summary>端口被占用，或换地址后找不到草稿？</summary>

更换端口时，把启动命令和浏览器地址中的 `8770` 一起改成空闲端口。Windows 脚本遇到占用 8770 且缺少作品同步接口的旧服务时，会尝试 8772。

浏览器按地址保存草稿，`localhost`、`127.0.0.1` 和不同端口的草稿相互独立。换地址或更新前，先在原窗口保存作品。已保存的工程可在同一份工坊的「我的作品」中找到。

</details>

## 跟着示例做

### 给圣剑落地配音

![破晓神谕编辑器实拍，左侧是图层，中间是第 38 帧，右侧列出音效触发点，底部帧条用音符标记声音](tools/game-workshop/docs/readme/dawn.png)

1. 在「我的作品」搜索 **破晓神谕**，点「打开编辑」。点击底部帧条上的缩略图，观察落剑和展翼的先后顺序。
2. 点底栏「编辑音效」。右侧列出 8 个触发点。点击「圣剑落地」旁的 **第 27 帧 · 867 ms**，画面会跳到命中瞬间。
3. 对比下一帧的「重击落地」。展开它的「调整片段」，把音量设为 0，再点「试听整段」，听听少了这一层重击的区别。也可以调整毫秒偏移，让声音提前或延后。
4. 点「保存」，填写新名称并「另存为」。再选「导出 → 导出选中图层 → 序列帧（图集 + JSON）」，点击下载生成的 ZIP。

这个示例共 **72 帧、2.4 秒**。解压后用 `sheet.png` 和 `sheet.json` 播放动画，配套的 `sfx.wav` 从第一帧开始播放。`sfx.json` 记录各个声音的触发时刻，方便在引擎里分开控制。

### 调整剑阵的两次命中

打开 **剑狱 · 八方锁杀**，选中飞剑图层。原工程的两次命中在第 **43** 和 **50** 帧。把右侧「两击间隔（帧）」从 7 调到 6，重新播放，观察第二批飞剑何时穿过中心。

点「更换剑体外观」可以换一套剑身。贴图剑保留 PNG 原色，切换配色只改变剑气、牵丝和火星。示例使用的[朱雀贴图](assets/sprites/xianxia-longswords-pixel/manifest.json)尚未核实供应方授权，商用前请确认条款或换成自己的贴图。

<details>
<summary>查看剑体外观、围阵半径和两击间隔的设置位置</summary>

![剑狱第 29 帧，右侧显示围阵半径、蓄力后撤、两击间隔和朱雀剑体外观](tools/game-workshop/docs/readme/sword.png)

</details>

### 给青龙换色，调整星雨疏密

打开 **龙翔九天**，在右侧「配色板」选一组新颜色，再展开「编辑色阶」微调单个颜色。保持随机种子不变，把「星屑数量」从 72 降到 24，播放后半段对比星雨疏密。调低「须鬃摆幅」还能让长须的摆动更轻。

<details>
<summary>查看青龙的配色板和生成参数</summary>

![龙翔九天第 54 帧，右侧显示配色板、随机种子、辉光强度、须鬃摆幅与星屑数量](tools/game-workshop/docs/readme/dragon.png)

</details>

## 用自己的素材制作动画

| 想做什么 | 在工坊里怎么操作 |
| --- | --- |
| 把插画做成像素角色 | 「图片转像素」中粘贴图片，框选主体，选择「精细」或「复古」。打开网格检查边缘，点色板替换同色像素，再「加入工坊图层」。 |
| 给角色动作加拖尾 | 「导入动画」载入 PNG 序列、GIF、动图 WebP、APNG 或视频。在「攻击拖尾」选择外观并应用，至少在两帧中标注刀柄 A 和刀尖 B，工坊会连接轨迹。 |
| 对齐角色和特效 | 开启「洋葱皮」对照相邻帧，切到「轨道视图」查看各图层的生效范围。点轨道上的一格即可同时切换图层和帧。 |
| 组合已有作品 | 从「我的作品」选「添加到当前工程」，把已有作品叠到当前画布。拖动图层对齐位置，导出前检查是否有内容超出画布。 |
| 复用调好的参数 | 点「存为预设」保存当前效果。需要跨设备继续编辑时，从「保存」导出 `.gwork`，在另一台电脑的同版本工坊里选「我的作品 → 导入工程包」。 |

## 导出到游戏

「导出整个画布」合成所有可见图层。「导出选中图层」只保留目标图层和附加效果。多图层整画布暂不混音，需要音效时可单独导出带声音的图层。

| 目标 | 导出选项 | 使用提示 |
| --- | --- | --- |
| 通用 2D 引擎 | 序列帧（图集 + JSON） | 按帧表读取位置、时长和锚点。保留半透明辉光时优先用 PNG。 |
| 逐帧后期处理 | 拆分为图片 | 每帧一张透明 PNG，方便在其他编辑器中修改。 |
| Cocos Creator | Cocos | 包含图集、`.plist` 和 TypeScript 播放组件。将 `frames.json` 拖进组件的 **Timing** 槽。 |
| Godot | 烘焙帧或代码驱动包 | 本页三个示例都选「Godot（烘焙帧）」。支持代码驱动的预设还可导出可运行工程。 |
| 分享预览 | GIF 或动图 WebP | 需安装 [FFmpeg](https://ffmpeg.org/download.html) 并加入 PATH。动图无声，音频可在「图层音效」中单独下载。 |

**工程与备份**　工程保存在 [projects/](tools/game-workshop/projects/)，「我的作品 → 历史」可打开最近 10 次覆盖前的副本。示例、个人作品和部分导出文件共用这个目录，提交代码前请检查 `git status`。[查看存档与备份说明](tools/game-workshop/docs/使用说明.md#6-工程存取)

## 命令行

无需启动网页服务。在仓库根目录查找「剑狱」、查看参数，再生成图集。

```sh
node tools/game-workshop/cli.cjs list eightfold-prison
node tools/game-workshop/cli.cjs inspect swords/eightfold-prison
node tools/game-workshop/cli.cjs render swords/eightfold-prison --out ./sword-demo
```

输出目录包含 `sheet.png` 和 `sheet.json`。这条命令使用预设默认参数，网页示例另配了朱雀贴图和 72 帧时间轴。重复渲染会覆盖同名文件，请为不同版本指定不同目录。

- 给已有动画添加效果，参考 [CLI 的 apply 示例](tools/game-workshop/README.md#apply-effects-to-sprite-frames)。CLI 直接读取单个图片文件需要 Python 3 和 Pillow，读取视频需要 `ffmpeg` 和 `ffprobe`。
- 要设计新的形状或运动轨迹，参考 [自定义特效生成器指南](tools/vfx-gen/docs/需求到特效.md)。

## 开发与测试

网页界面位于 [app/](tools/game-workshop/app/)，[server.mjs](tools/game-workshop/server.mjs) 负责本地服务、工程存取和渲染调用。[vfx-gen/](tools/vfx-gen/) 包含自定义特效生成器及其测试。

使用 Node.js 24，确保 `ffmpeg` 和 `ffprobe` 在 PATH 中。从仓库根目录运行以下命令。

```sh
cd tools/game-workshop
npm ci
npm test
npx playwright-core install chromium
npm run test:browser
```

Windows 已安装 Chrome 或 Edge 时可跳过 Chromium 安装，也可将环境变量 `WORKSHOP_CHROME` 指向浏览器可执行文件。Linux 环境可参考 [GitHub Actions 工作流](.github/workflows/workshop-tests.yml) 安装系统依赖。

反馈问题时，请附上操作系统、Node.js 和浏览器版本、复现步骤、预期效果及实际结果。涉及渲染差异时，附上预设名称、参数或可公开的最小示例工程。

## 许可与署名

- **源码**采用 [MIT 许可证](LICENSE)，允许使用、修改、商用和再分发。分发源码或实质性部分时请保留版权和许可声明。
- **随附原创素材**采用[独立素材许可](ASSET-LICENSE.md)。可以用于商业游戏、应用和视频，随作品发行。未经另行许可，不得单独分发或打包销售素材。
- **自己的作品**由你决定如何授权。使用随附素材、外部资源或第三方设计时，仍需遵守对应条款。
- **第三方内容**按各自许可使用。请查看[第三方声明](tools/game-workshop/THIRD-PARTY.md)、[PixelFX 许可证](tools/vfx-gen/LICENSE-pixelfx.txt)、[录音来源](tools/vfx-gen/foley/README.md)和各素材目录中的署名文件。
