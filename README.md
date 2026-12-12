# 游戏工坊 · Game Workshop

在浏览器里制作 2D 游戏特效。你可以从预设开始调色、改节奏，也可以导入角色动画，在时间轴上叠加残影、拖尾和发光。编辑和渲染都在本机完成，作品可导出为透明序列帧、动图或游戏引擎资源。

| [火龙卷 · 烈焰升腾](assets/vfx/fire-tornado-rise/) | [水护盾 · 回潮](assets/vfx/tideglass-shield/) | [成就徽章高光](assets/vfx/achievement-badge-shine/) |
| :---: | :---: | :---: |
| <img src="assets/vfx/fire-tornado-rise/preview.gif" width="192" alt="火焰旋转上升，火星从顶部散开"> | <img src="assets/vfx/tideglass-shield/preview.gif" width="192" alt="青蓝色水带沿圆形护盾循环翻卷"> | <img src="assets/vfx/achievement-badge-shine/preview.gif" width="192" alt="亮带扫过徽章，边缘闪出星点"> |

[快速启动](#快速启动) · [第一个特效](#第一个特效) · [完整使用说明](tools/game-workshop/docs/使用说明.md) · [命令行](#命令行) · [开发与测试](#开发与测试)

## 快速启动

安装 [Node.js](https://nodejs.org/) **24**，与仓库的自动化测试环境保持一致。基础编辑器支持 Node.js 18 及以上版本。日常使用无需运行 `npm install`。

[下载 ZIP](https://github.com/95276657ccc/game-workshop/archive/refs/heads/main.zip) 并完整解压，或用 Git 获取项目。

```sh
git clone https://github.com/95276657ccc/game-workshop.git
cd game-workshop
```

**Windows** 可以直接双击 [启动游戏工坊.bat](tools/game-workshop/启动游戏工坊.bat)，浏览器会自动打开。使用期间请保留命令行窗口。

**手动启动** 时，在仓库根目录运行以下命令。指定 `127.0.0.1` 可将访问范围限定在本机。

```sh
node tools/game-workshop/server.mjs --host 127.0.0.1 --port 8770
```

打开 <http://127.0.0.1:8770/>，按 `Ctrl+C` 停止服务。如果端口被占用，可把命令和地址里的 `8770` 同时换成其他空闲端口。

> 浏览器草稿按访问地址分别保存。`localhost`、`127.0.0.1` 和不同端口之间不会共享草稿。Windows 脚本遇到占用 8770 且缺少作品同步接口的旧服务时，会尝试使用 8772。更新或换地址前，请先在原窗口保存作品。旧快捷方式请指向上面的启动脚本。

## 第一个特效

用仓库自带的[水护盾示例](assets/vfx/tideglass-shield/)试一次从编辑到导出的流程，无需准备素材或安装 FFmpeg。

1. 打开「我的作品」，找到「水护盾 · 回潮」，点击「打开编辑」。
2. 选中护盾图层，在右侧调整配色或水珠密度，播放预览，检查循环衔接。
3. 点击「保存」，选择「另存为」，给自己的版本起名，保留原示例。
4. 点击「导出」，范围选「整个画布」，再选「序列帧（图集 + JSON）」。

导出包包含 PNG 图集、逐帧图片和 JSON 帧表。图集把所有帧排在一张图上，帧表记录每帧的位置和播放时长。接入游戏时请一起保留。原版护盾每帧为 128 × 128 像素，48 帧循环播放 2 秒。

### 按用途选择导出格式

| 用途 | 推荐格式 | 使用提示 |
| --- | --- | --- |
| 在游戏中播放 | PNG 图集 + JSON | 需要单独处理某一帧时可用包内的逐帧 PNG |
| 在聊天或文档中展示 | GIF 或动图 WebP | 需要 [FFmpeg](https://ffmpeg.org/download.html)，安装后确认终端能运行 `ffmpeg -version` |
| 接入 Cocos Creator | Cocos | 包含图集、`.plist` 和 TypeScript 播放组件 |
| 接入 Godot | Godot 烘焙帧或代码驱动包 | 要保留画布裁剪时选烘焙帧。代码驱动包适用于支持该模式的特效 |

「整个画布」合成所有可见图层。「选中图层」只导出目标图层及附加效果。带音效的工坊原创特效可单独下载 WAV，多图层整画布导出暂不混音。更多示例见 [特效素材库](assets/vfx/) 和 [角色素材库](assets/sprites/)。

### 保存与备份

- **继续编辑**　「保存」将工程写入 [projects/](tools/game-workshop/projects/)。在「我的作品 → 历史」中可以打开最近 10 次覆盖前的副本。
- **换机或分享**　在「保存」窗口选择「导出工程包」，再到相同版本的工坊中选择「我的作品 → 导入工程包」，载入 `.gwork` 文件。
- **提交代码前**　检查 `git status`。示例和个人作品共用工程目录，请确认要公开的文件。历史版本和渲染缓存由 Git 忽略。[存档与备份说明](tools/game-workshop/docs/使用说明.md#6-工程存取)

## 命令行

批量制作素材时，可以直接调用 CLI，无需启动网页服务。下面的命令从仓库根目录查找冰霜新星、查看参数，再渲染一份带 Godot 示例的图集。

```sh
node tools/game-workshop/cli.cjs list frost-nova
node tools/game-workshop/cli.cjs inspect ice/frost-nova
node tools/game-workshop/cli.cjs render ice/frost-nova --out ./frost-nova --godot
```

输出目录中会生成 `sheet.png`、`sheet.json` 和 `godot.zip`。解压后可用 Godot 4.4 或更高版本打开 `project.godot`。重复渲染会覆盖同名文件，请为不同版本指定不同的 `--out` 目录。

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
