import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { mkdir, rename, unlink, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { promisify } from "node:util";

const root = fileURLToPath(new URL("../../vfx-gen/", import.meta.url));
const renderer = path.join(root, "tools", "render.mjs");
const exec = promisify(execFile);
const [major, minor] = process.versions.node.split(".").map(Number);
const supported = major > 22 || (major === 22 && minor >= 7);
export const isGenerated = (id) => typeof id === "string" && id.startsWith("vfxgen/");
export const generatedFormats = new Set(["sheet", "cocos", "png-frames", "webp", "gif", "godot-baked"]);
const audioDir = fileURLToPath(new URL("../.workshop-state/audio/", import.meta.url));
const audioTools = () => import(new URL("../../vfx-gen/lib/audio-edit.mjs", import.meta.url));
const bundledAudioDir = fileURLToPath(new URL("../assets/audio/", import.meta.url));

async function importedTrack(input) {
  const edit = (await audioTools()).normalizeAudioEdit(input);
  if (!edit?.asset) return { edit };
  const name = edit.asset.id + ".wav";
  const audioFile = [audioDir, bundledAudioDir].map(dir => path.join(dir, name)).find(existsSync);
  if (!audioFile) throw new Error("找不到替换的音轨，请重新导入 WAV");
  return { edit, audioFile };
}

export async function renderImportedTrack(input, durationMs, loop) {
  const { edit, audioFile } = await importedTrack(input);
  if (!audioFile) throw new Error("请选择 WAV 音轨");
  const { bakeImportedAudio } = await import("../../vfx-gen/lib/sound.mjs");
  return bakeImportedAudio(readFileSync(audioFile), durationMs, { loop, edit });
}

export async function generatedAudioInfo() {
  if (!await presets) return undefined;
  const { cueNames, maxImportMs } = await audioTools();
  return { cueNames, maxImportMs };
}

export async function storeGeneratedAudio(body) {
  const { readImportedWav } = await audioTools();
  readImportedWav(body);
  const id = createHash("sha256").update(body).digest("hex");
  const target = path.join(audioDir, id + ".wav");
  if (!existsSync(target)) {
    await mkdir(audioDir, { recursive: true });
    const stage = path.join(audioDir, "." + randomUUID() + ".tmp");
    try {
      await writeFile(stage, body, { flag: "wx" });
      await rename(stage, target);
    } finally {
      await unlink(stage).catch(error => { if (error.code !== "ENOENT") throw error; });
    }
  }
  return { id };
}

const dragon = {
  layerName: "之字龙斩", duration: 2.458,
  desc: "剑士三段连斩：横扫、折返、俯冲落地。配色、刀光、粒子和命中修饰可以自由组合。",
  controls: [["sweepStop", "横扫停顿"], ["reverseStop", "折返停顿"], ["diveStop", "俯冲停顿"]],
  palettes: ["violet", "ice"],
  sound: [["soundMaterial", "主体材质"], ["soundElement", "元素音色"]],
  soundByPalette: { violet: "fire", ice: "ice" },
  soundHint: "紫焰默认用火焰，冰霜默认用冰裂。也可以任选材质和元素，点击播放试听。",
  appearance: [
    ["bladeStyle", "挥斩刀光", { twin: "双锋", needle: "细刃", crescent: "宽月弧" }],
    ["particleStyle", "落地粒子", { debris: "碎石", sparks: "飞星", none: "关闭" }],
    ["impactStyle", "命中修饰", { burst: "星爆 / 十字闪", ripple: "扩散环", none: "关闭" }],
  ],
};
const referenceTigerControls = [["reach", "扑击行程"], ["hitStop", "落点顿帧"], ["clawFlex", "探爪幅度", 0.05],
  ["biteFlex", "咬合幅度", 0.05], ["tailFlex", "摆尾幅度", 0.05], ["intensity", "火焰强度", 0.05], ["embers", "余烬密度", 0.05]];

const definitions = [
  { id: "vfxgen/moon-rotation", nameZh: "月球 · 自转", layerName: "月球 · 自转",
    recipe: "moon-rotation", palette: "moon-rotation", paletteLabel: "像素月岩 · 七阶灰",
    desc: "原生 64×64 硬边像素，月海与大环形山依次可见，48 帧 / 3.2 秒循环。",
    controls: [["startLongitude", "起始经度（°）"], ["latitude", "视角纬度（°）"], ["tilt", "画面倾角（°）"]] },
  { id: "vfxgen/earth-rotation", nameZh: "地球 · 连续自转", layerName: "地球 · 连续自转",
    recipe: "earth-rotation", palette: "earth-rotation", paletteLabel: "自然日间 · 淡蓝大气",
    desc: "真实全球地表贴图，七大洲与主要岛屿随球面自西向东转过一圈。168×168，192 帧 / 8 秒循环。",
    controls: [["startLongitude", "起始经度（°）"], ["latitude", "视角纬度（°）"],
      ["tilt", "画面倾角（°）"], ["atmosphere", "大气强度", .05]] },
  { id: "vfxgen/solar-prominence", nameZh: "太阳 · 炽浆喷发", layerName: "太阳 · 炽浆喷发",
    recipe: "solar-prominence", palette: "solar-prominence", paletteLabel: "橙红日冕 · 金白光球",
    desc: "球面爆点先鼓亮，再裂开甩出熔浆般的亮滴。三个爆点错开，224×224，144 帧 / 6 秒循环。",
    controls: [["activity", "喷发强度", .05], ["corona", "日冕强度", .05]] },
  { id: "vfxgen/tideglass-shield", nameZh: "水护盾 · 回潮", layerName: "水护盾 · 回潮",
    recipe: "tideglass-shield", palette: "tideglass-shield", paletteLabel: "深海青蓝 · 浅青白沫",
    desc: "固定正圆盾缘，青蓝水流沿圆内翻卷，浪尖甩出白沫。128×128，48 帧 / 24 FPS，2 秒循环。",
    controls: [["membrane", "水膜浓度", 0.05], ["spray", "水珠密度", 0.05]] },
  { id: "vfxgen/ripple-shield-loop", nameZh: "水纹护盾 · 持续循环", layerName: "水纹护盾 · 持续循环",
    recipe: "ripple-shield-loop", palette: "ripple-shield-loop", paletteLabel: "深蓝水线 · 浅青锋边",
    desc: "固定竖向水幕，左上与右下两段短弧提亮，两道水纹交错沿盾面向右上流动。96×96，48 帧 / 30 FPS，无缝循环。",
    controls: [] },
  { id: "vfxgen/stagger-cut-remake", nameZh: "错层断斩 · 重制版", layerName: "错层断斩 · 重制版",
    recipe: "stagger-cut-remake", palette: "stagger-cut-remake", paletteLabel: "近白锋口 · 青色折面 · 暖橙断口",
    desc: "一次向右下的折面重斩，锋口熄灭后薄板沿长轴掰开，先碎上片、后碎下片。96×64，15 帧 / 30 FPS 单次播放。",
    controls: [] },
  { id: "vfxgen/stagger-cut", nameZh: "错层断斩", layerName: "错层断斩",
    recipe: "stagger-cut", palette: "stagger-cut", paletteLabel: "象牙白 · 深青 · 暖橙",
    desc: "单道阶梯楔刃向右下扫，停一帧后残痕上截右移 6 像素、下截左移 3 像素，再从断口逐格崩落。96×64，12 帧 / 24 FPS 单次播放。",
    controls: [] },
  { id: "vfxgen/teal-cross-slash", nameZh: "青锋交叉斩", layerName: "青锋交叉斩",
    recipe: "teal-cross-slash", palette: "teal-cross-slash", paletteLabel: "青蓝下切 · 玉青反挑 · 橙金火花",
    desc: "细青蓝刀痕先下切，停拍后宽亮刀弧反挑成 X，交点仅一帧白闪。164×108，24 帧 / 30 FPS 单次播放。",
    controls: [] },
  { id: "vfxgen/pixel-block-transition", nameZh: "像素方块转场", layerName: "像素方块转场",
    recipe: "pixel-block-transition", palette: "pixel-block-transition", paletteLabel: "深炭色",
    desc: "四周向中心覆盖，全遮挡后从中心向外揭开。两段各 300 毫秒；工坊预览中间停留 160 毫秒。",
    controls: [["tilePx", "方块边长（像素）"]] },
  { id: "vfxgen/achievement-badge-shine", nameZh: "成就徽章高光", layerName: "成就徽章高光",
    recipe: "achievement-badge-shine", palette: "achievement-badge-shine", paletteLabel: "暖白亮带 · 淡金星点",
    desc: "暖白亮带从左下扫向右上，随后两颗小星依次亮灭。450 毫秒单次播放，可分别导出亮带和星点。",
    controls: [], appearance: [["part", "特效层", { preview: "示例轮廓内亮带与星点", band: "亮带（需用徽章遮罩）", stars: "星点" }]] },
  { id: "vfxgen/chest-reward-burst", nameZh: "宝箱开启奖励喷发", layerName: "宝箱开启奖励喷发",
    recipe: "chest-reward-burst", palette: "chest-reward-burst", paletteLabel: "蜜金 · 象牙白高光",
    desc: "箱口先喷出短束暖金亮点，金币分道上抛，在各自的顶点闪光并在下落途中消失。64×64，底部中央锚点，520 毫秒单次播放。",
    controls: [["coins", "金币数量"]] },
  { id: "vfxgen/ice-bolt-flight", nameZh: "冰弹飞行", layerName: "冰弹飞行",
    recipe: "ice-bolt-flight", palette: "ice-bolt-flight", paletteLabel: "冰蓝晶面 · 白色前尖",
    desc: "朝右的浅蓝菱形弹头固定，尾部依次飘落两三颗冰屑。32×16，中心锚点，240 毫秒循环。",
    controls: [] },
  { id: "vfxgen/short-sword-slash", nameZh: "普通剑斩", layerName: "普通剑斩",
    recipe: "short-sword-slash", palette: "short-sword-slash", paletteLabel: "暖白刃光 · 琥珀尾迹",
    desc: "白黄短月牙绕持剑手向下扫，亮刃收细，后缘断成两三颗碎点。64×64，180 毫秒单次播放。",
    controls: [], appearance: [["direction", "挥砍方向", { right: "向右下扫", left: "向左下扫" }]] },
  { id: "vfxgen/nine-skies", nameZh: "龙翔九天", layerName: "龙翔九天",
    recipe: "nine-skies", palette: "nine-skies", paletteLabel: "青玉鳞 · 琥珀金",
    desc: "青龙乘云盘旋，流光沿龙脊上行，昂首吐珠，九道光弧散作星雨。288×400，96 帧 / 3.2 秒单次播放。",
    controls: [["intensity", "辉光强度", 0.05], ["wind", "须鬃摆幅", 0.05], ["sparks", "星屑数量"]] },
  { id: "vfxgen/thousand-shard-reform", nameZh: "魔刀千刃 · 碎刃归位", layerName: "魔刀千刃 · 碎刃归位",
    recipe: "thousand-shard-reform", palette: "thousand-shard-reform", paletteLabel: "乌钢刀身 · 紫白裂光",
    desc: "空柄静止，25 枚碎片从四面旋入，逐段拼成细长紫刃。刀尖归位后紫光扫过裂纹，点亮刀根鬼纹。232×320，72 帧 / 2.4 秒单次播放。",
    controls: [["spread", "碎片起始范围", 0.05], ["glow", "成剑光强", 0.05]] },
  { id: "vfxgen/fire-tornado-rise", nameZh: "火龙卷 · 烈焰升腾", layerName: "火龙卷 · 烈焰升腾",
    recipe: "fire-tornado-rise", palette: "fire-tornado-rise", paletteLabel: "朱红 · 琥珀 · 金白",
    desc: "贴地火环起势，金白焰芯沿火柱盘旋，外焰抛出卷曲火舌和火星，散开后仍有余烬上飘。192×196，72 帧 / 2.4 秒单次播放。",
    controls: [["width", "龙卷宽度", 0.05], ["heat", "焰芯亮度", 0.05], ["embers", "火星数量"]] },
  { id: "vfxgen/campfire-loop", nameZh: "篝火循环", layerName: "篝火循环",
    recipe: "campfire-loop", palette: "campfire-loop", paletteLabel: "赤橙外焰 · 蜜黄焰芯",
    desc: "固定焰根，左右火舌交替升缩，暗橙火星偶尔飘起。32×40，底部中央锚点，18 帧 / 900 毫秒循环。",
    controls: [["embers", "每周期火星数"]] },
  { id: "vfxgen/shield-deflect", nameZh: "格挡弹开", layerName: "格挡弹开",
    recipe: "shield-deflect", palette: "shield-deflect", paletteLabel: "青白盾缘",
    desc: "盾缘的青白短弧一闪，细火花从触点沿盾面两端擦出。40×40，亮弧中点锚定，6 帧 / 200 毫秒单次播放。",
    controls: [["shieldAngle", "盾面朝向（°）"]] },
  { id: "vfxgen/landing-dust", nameZh: "落地尘", layerName: "落地尘",
    recipe: "landing-dust", palette: "landing-dust", paletteLabel: "浅棕沙尘",
    desc: "双侧浅棕尘贴地向外散开，中央留空避开鞋底。48×24，底部中央锚点，6 帧 / 240 毫秒单次播放。",
    controls: [] },
  { id: "vfxgen/light-melee-hit", nameZh: "普通近战命中｜轻型", layerName: "普通近战命中｜轻型",
    recipe: "light-melee-hit", palette: "light-melee-hit", paletteLabel: "奶白亮芯 · 琥珀碎片",
    desc: "48×48 中心锚点。四尖亮星在两帧内张开，暖色碎片沿攻击方向散开，6 帧 / 240 毫秒单次播放。",
    controls: [["attackAngle", "攻击方向（°）"]] },
  { id: "vfxgen/rain-lane-courier-idle", nameZh: "雨巷信使 · 四帧待机", layerName: "雨巷信使 · 四帧待机",
    recipe: "rain-lane-courier-idle", palette: "rain-lane-courier", paletteLabel: "琥珀雨衣 · 青绿围巾",
    desc: "40×40 朝右像素信使。四帧表现原地呼吸和围巾轻摆，无声循环。", controls: [] },
  { id: "vfxgen/plain-person-idle", nameZh: "普通像素人物 · 待机", layerName: "普通像素人物 · 待机",
    recipe: "plain-person-idle", palette: "plain-person", paletteLabel: "棕发 · 蓝上衣 · 深灰长裤",
    desc: "48×48 朝右侧视像素人物。只动胸肩和衣褶，双脚固定，1.2 秒无声循环。", controls: [] },
  { ...dragon, id: "vfxgen/z-dragon-slash", nameZh: "之字龙斩 · 紫焰", recipe: "z-dragon-slash", palette: "violet" },
  { ...dragon, id: "vfxgen/z-dragon-slash-ice", nameZh: "之字龙斩 · 冰霜", recipe: "z-dragon-slash-ice", palette: "ice" },
  { id: "vfxgen/thunder-breath-first-form", nameZh: "雷之呼吸 · 霹雳一闪", recipe: "thunder-breath-first-form", palette: "electric-gold",
    desc: "压低蓄电后朝右瞬身，白金刀光贯穿，落点雷鸣和蓝白余电分支。可叠加在角色动画上。",
    controls: [["chargeFrames", "蓄势帧数"], ["reach", "突进距离"], ["intensity", "雷光强度", 0.05]],
    sound: [["soundMaterial", "主体材质"], ["soundElement", "元素音色"]], soundByPalette: { "electric-gold": "thunder" },
    soundHint: "默认以电弧和雷电声表现蓄势、掠过和落点。也可以换一种材质或元素试听。" },
  { id: "vfxgen/celestial-verdict", nameZh: "圣剑裁决", recipe: "celestial-verdict", palette: "radiant-gold",
    desc: "双弧聚光铸成白金圣剑，悬停后坠入斜透视的八芒法阵，散成金色星火。",
    controls: [["sealSize", "法阵大小", 0.05], ["intensity", "圣光强度", 0.05]],
    sound: [["soundMaterial", "主体材质"], ["soundElement", "元素音色"]],
    soundHint: "默认用晶刃和圣光音色表现起阵、铸剑、下坠与落地。" },
  { id: "vfxgen/dawn-sanctum", nameZh: "圣剑裁决 · 破晓神谕", recipe: "dawn-sanctum", palette: "dawn-sanctum",
    paletteLabel: "冰晶蓝与日冕金", desc: "双刃合铸，陨星坠地。六翼自剑格展开，光羽渐次化作星屑。",
    controls: [["span", "六翼跨度", 0.05], ["sealSize", "地阵半径", 0.05], ["intensity", "辉光强度", 0.05]],
    sound: [["soundMaterial", "主体材质"], ["soundElement", "元素音色"]],
    soundHint: "钟鸣与冰晶合拢，剑落后接续展翼风声和碎晶余音。" },
  { id: "vfxgen/seraph-verdict", nameZh: "圣剑裁决 · 六翼天罚", recipe: "seraph-verdict", palette: "radiant-gold",
    desc: "日轮凝剑，剑落时六翼分层展开，冰蓝冲击环横扫金色法阵。",
    controls: [["span", "光翼跨度", 0.05], ["sealSize", "法阵大小", 0.05], ["intensity", "圣光强度", 0.05]],
    sound: [["soundMaterial", "主体材质"], ["soundElement", "元素音色"]],
    soundHint: "铸剑钟音、破空声和落地冲击与动作同步。" },
  { id: "vfxgen/meteor", nameZh: "陨石坠击", recipe: "meteor", palette: "ember",
    desc: "陨石落地后迸发碎片和地裂。可调种子、威力、碎片数和裂纹数。",
    controls: [["power", "威力", 0.05], ["debris", "碎片数"], ["cracks", "裂纹数"]] },
  { id: "vfxgen/meteor-quake", nameZh: "陨石坠落 · 地裂震击",
    layerName: "陨石坠落 · 地裂震击", recipe: "meteor-quake", palette: "meteor-quake",
    desc: "朱红火舌绕过暗紫岩芯，触地闪出短促白光。岩板沿裂口依次掀起，尘散后留下深坑。",
    controls: [["shakeStrength", "震动强度", 0.05], ["debris", "碎石数量"], ["fractures", "地裂数量"]] },
  { id: "vfxgen/flame-breath-triple-slash", nameZh: "炎之呼吸 · 三段斩",
    layerName: "炎之呼吸 · 三段斩", recipe: "flame-breath-triple-slash", palette: "flame-breath",
    desc: "白热刀锋带出朱红火舌。横扫、反撩、落地重劈，最后散成贴地焰浪和余烬。",
    controls: [["intensity", "火焰强度", 0.05], ["embers", "余烬密度", 0.05]] },
  { id: "vfxgen/flame-breath-flame-tiger", nameZh: "炎之呼吸 · 伍之型 炎虎",
    layerName: "炎之呼吸 · 伍之型 炎虎", recipe: "flame-breath-flame-tiger", palette: "flame-tiger",
    desc: "白热刀弧卷成焰虎，朝右扑出，命中时炸成余火。纯特效，可叠在角色动画上。",
    controls: [["intensity", "火焰强度", 0.05], ["embers", "余烬密度", 0.05]] },
  { id: "vfxgen/flame-breath-flame-tiger-flow", nameZh: "炎之呼吸 · 伍之型 炎虎（流焰版）",
    layerName: "炎之呼吸 · 伍之型 炎虎（流焰版）", recipe: "flame-breath-flame-tiger-flow", palette: "flame-tiger-flow",
    desc: "白热刀线卷成虎形。同一股火流穿过眉骨、前爪和后鬃，随前扑拉开成散焰。",
    controls: [["intensity", "火焰强度", 0.05], ["embers", "余烬密度", 0.05]] },
  { id: "vfxgen/flame-breath-flame-tiger-keyframe", nameZh: "炎之呼吸 · 伍之型 炎虎（关键帧版）",
    layerName: "炎之呼吸 · 伍之型 炎虎（关键帧版）", recipe: "flame-breath-flame-tiger-keyframe", palette: "flame-tiger-keyframe",
    desc: "参考演示绘出的像素焰虎从刀弧里显形，双爪前探，扑击后撕成焰片和余烬。",
    controls: [["intensity", "火焰强度", 0.05], ["embers", "余烬密度", 0.05]] },
  { id: "vfxgen/flame-breath-flame-tiger-pounce", nameZh: "炎之呼吸 · 伍之型 炎虎（俯扑咬击）",
    layerName: "炎之呼吸 · 伍之型 炎虎（俯扑咬击）", recipe: "flame-breath-flame-tiger-pounce", palette: "flame-tiger-pounce",
    desc: "炎虎屈腿蹬出，探爪俯扑，在固定落点合颚。背鬃、爪边和尾尖的火舌独立燃烧。",
    controls: [["intensity", "火焰强度", 0.05], ["embers", "余烬密度", 0.05]] },
  { id: "vfxgen/flame-tiger-reference-pounce", nameZh: "炎虎 · 原像素扑击",
    layerName: "炎虎 · 原像素扑击", recipe: "flame-tiger-reference-pounce", palette: "flame-tiger-reference",
    desc: "按蹬地、收腿、探爪、承重分别绘制姿势。前爪触地后定住，肩背继续压低；上下颚独立开合，流焰沿背鬃和尾巴散开。",
    controls: referenceTigerControls,
    appearance: [["impactStyle", "落点表现", { claws: "三道火爪", wave: "贴地焰浪", none: "关闭" }]] },
  { id: "vfxgen/flame-tiger-reference-pounce-no-slash", nameZh: "炎虎 · 原像素扑击（无刀光）",
    layerName: "炎虎 · 原像素扑击（无刀光）", recipe: "flame-tiger-reference-pounce-no-slash", palette: "flame-tiger-reference",
    paletteLabel: "工坊转换原图 · 24 色",
    desc: "使用工坊转出的 87×46 像素原图。先四脚站稳，再后缩蓄力，伸爪前扑，落地用贴地火浪收势。",
    controls: referenceTigerControls,
    appearance: [["impactStyle", "落点表现", { wave: "贴地焰浪", none: "关闭" }]] },
  { id: "vfxgen/water-breath-water-wheel", nameZh: "水之呼吸 · 贰之型 水车",
    layerName: "水之呼吸 · 贰之型 水车", recipe: "water-breath-water-wheel", palette: "water-wheel",
    desc: "竖直圆斩随前翻合拢，外缘翻白，切到低点后甩出碎浪和水滴。",
    controls: [["width", "水刃宽度", 0.05], ["travel", "前移距离", 0.05], ["spray", "飞沫密度", 0.05]] },
  { id: "vfxgen/water-breath-water-wheel-3d", nameZh: "水之呼吸 · 贰之型 水车（环身斩）",
    layerName: "水之呼吸 · 贰之型 水车（环身斩）", recipe: "water-breath-water-wheel-3d", palette: "water-wheel",
    desc: "从 +Z 看，水刃以原点为中心环扫。远侧在上，近侧在下。",
    controls: [["pitch", "绕 X 轴角度（°）"], ["width", "水刃宽度", 0.05], ["spray", "飞沫密度", 0.05]] },
  { id: "vfxgen/water-tornado", nameZh: "水龙卷 · 原地循环",
    layerName: "水龙卷 · 原地循环", recipe: "water-tornado", palette: "water-tornado",
    desc: "底部固定吸水，水带绕轴上卷，顶口甩出飞沫。可反向旋转，透明背景无缝循环。",
    controls: [["turns", "每段旋转圈数"], ["height", "水柱高度", 0.05], ["width", "漏斗宽度", 0.05],
      ["band", "水带厚度", 0.05], ["foam", "泡沫强度", 0.05], ["spray", "飞沫密度", 0.05]],
    appearance: [["direction", "旋转方向（俯视）", { clockwise: "顺时针", counterclockwise: "逆时针" }]] },
  { id: "vfxgen/poison-fog", nameZh: "毒雾 · 地面翻涌",
    layerName: "毒雾 · 地面翻涌", recipe: "poison-fog", palette: "poison-fog",
    desc: "贴地毒雾分层翻涌，雾顶抽出毒气丝，雾中冒泡炸成酸绿飞沫。原地不动，透明背景无缝循环。",
    controls: [["density", "雾团密度", 0.05], ["bubbles", "气泡密度", 0.05], ["rise", "雾体高度", 0.05]] },
  { id: "vfxgen/flower-breeze-loop", nameZh: "小花 · 微风摆动", layerName: "小花 · 微风摆动",
    recipe: "flower-breeze-loop", palette: "flower-breeze-loop", paletteLabel: "嫩绿与樱粉",
    desc: "以小花生长第 84 帧为起始姿势，根部固定，花头和两片叶子随茎轻摆。72 帧 / 2.4 秒循环。",
    controls: [["sway", "风摆幅度", 0.05]] },
  { id: "vfxgen/flower-bloom", nameZh: "小花生长 · 种子到绽放",
    layerName: "小花生长 · 种子到绽放", recipe: "flower-bloom", palette: "flower-bloom",
    desc: "种子落地裂壳，嫩芽顶土抽茎，两片叶展开后结蕾开花，开完在风里摇摆。",
    controls: [["height", "株高", 0.05], ["petals", "花瓣数"], ["sway", "风摆幅度", 0.05]] },
  { id: "vfxgen/sunflower-bloom", nameZh: "向日葵 · 从种子到盛开",
    layerName: "向日葵 · 从种子到盛开", recipe: "sunflower-bloom", palette: "sunflower-bloom",
    desc: "葵花籽裂壳发芽，抽茎展叶，合拢的花苞转正，双层金黄花瓣展开，花粉随风散开。",
    controls: [["height", "株高", 0.05], ["sway", "风摆幅度", 0.05], ["pollen", "花粉密度", 0.05]] },
  { id: "vfxgen/red-fox-pounce-deepseekv4-1flash", nameZh: "赤狐短扑_deepseekv4.1flash",
    layerName: "赤狐短扑_deepseekv4.1flash", recipe: "red-fox-pounce-deepseekv4-1flash", palette: "red-fox", paletteLabel: "红褐与奶白",
    desc: "侧视像素红狐的一次短扑：压低蓄力、后腿蹬地、腾空伸展，前爪先落地压肩，后腿收进来再站稳，尾巴滞后收势。透明背景，30 帧 / 1.2 秒。",
    controls: [["reach", "扑击行程"], ["depth", "起伏幅度", 0.05], ["tailFlex", "摆尾幅度", 0.05]] },
];
const palettes = { violet: "紫焰", ice: "冰霜", "electric-gold": "金白闪电", "radiant-gold": "白金圣光", ember: "炽焰", "meteor-quake": "熔岩与岩层",
  "flame-breath": "炎之呼吸", "flame-tiger": "炎虎", "flame-tiger-flow": "流焰",
  "flame-tiger-keyframe": "金焰朱红", "flame-tiger-pounce": "金红火焰", "flame-tiger-reference": "原图 32 色",
  "water-wheel": "水之呼吸", "water-tornado": "深蓝与白沫", "poison-fog": "毒沼绿与酸绿高光",
  "flower-bloom": "嫩绿与樱粉", "sunflower-bloom": "葵叶绿与向日金" };

const colorChannels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const colorHex = /^#[0-9a-f]{6}$/i;

function adaptPalette(source, original) {
  const colors = source.map(colorChannels);
  // Follow the effect's original brightness slots, even when accent colors follow the white core.
  const levels = original.map((hex) => {
    const [r, g, b] = colorChannels(hex);
    return r * 0.2126 + g * 0.7152 + b * 0.0722;
  });
  const min = Math.min(...levels), max = Math.max(...levels);
  return levels.map((level, index) => {
    const t = max > min ? (level - min) / (max - min) : index / Math.max(1, levels.length - 1);
    const position = t * (colors.length - 1);
    const a = Math.floor(position), b = Math.min(a + 1, colors.length - 1);
    const rgb = colors[a].map((value, channel) =>
      Math.round(value + (colors[b][channel] - value) * (position - a)).toString(16).padStart(2, "0"));
    return "#" + rgb.join("");
  });
}

function hashSources(hash, dir) {
  for (const item of readdirSync(path.join(root, dir), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const name = path.join(dir, item.name);
    if (item.isDirectory()) hashSources(hash, name);
    else if (/\.(?:m?js|json|wav|png)$/.test(item.name)) hash.update(name + "\0").update(readFileSync(path.join(root, name))).update("\0");
  }
}

const presets = (async () => {
  if (!supported || !existsSync(renderer)) return null;
  const { loadRecipe, recipeEffect } = await import(new URL("../../vfx-gen/lib/recipe.mjs", import.meta.url));
  const { solarPlanets, planetSize, planetDuration, planetFps } = await import(new URL("../../vfx-gen/lib/solar-planets.mjs", import.meta.url));
  const planets = Object.entries(solarPlanets).map(([planet, { label, feature, paletteLabel }]) => {
    const recipe = `${planet}-rotation`, nameZh = `${label} · 自转`;
    return {
      id: "vfxgen/" + recipe, nameZh, layerName: nameZh, recipe, palette: recipe, paletteLabel,
      desc: `${feature}。 ${planetSize}×${planetSize}，${planetDuration * planetFps} 帧 / ${planetDuration} 秒循环。`,
      controls: [["startLongitude", "起始经度（°）"], ["latitude", "视角纬度（°）"],
        ["tilt", "画面倾角（°）"], ["atmosphere", "大气强度", .05]],
    };
  });
  const hash = createHash("sha256").update(process.versions.node).update(readFileSync(fileURLToPath(import.meta.url)));
  for (const dir of ["core", "foley", "fx", "lib", "recipes", "tools"]) hashSources(hash, dir);
  const version = hash.digest("hex");
  const recipes = [...definitions.slice(0, 2), ...planets, ...definitions.slice(2)].map((def) => ({
    def, recipe: loadRecipe(path.join(root, "recipes", def.recipe + ".recipe.json")),
  }));
  const sharedPalettes = Object.entries(JSON.parse(readFileSync(new URL("../app/data/palettes.json", import.meta.url), "utf8")));
  const entries = new Map();
  for (const { def, recipe } of recipes) {
    const fx = recipeEffect(root, recipe.fx);
    const { meta } = await import(new URL("../../vfx-gen/" + fx.id, import.meta.url));
    const controls = [{ key: "seed", label: "随机种子", ...meta.params.seed, default: recipe.render.seed }];
    for (const [key, label, step = 1] of def.controls) {
      const spec = meta.params[key];
      controls.push({ key, label, step, ...spec, default: recipe.opts[key] ?? spec.default });
    }
    const choicesFor = ([key, label, labels], useRecipe) => {
      const spec = meta.params[key];
      return { key, label, default: useRecipe ? recipe.opts[key] ?? spec.default : spec.default,
        choices: spec.enum.map((id) => ({ id, label: (labels ?? spec.labels)?.[id] ?? id })) };
    };
    const appearance = (def.appearance ?? []).map(item => choicesFor(item, true));
    const sound = (def.sound ?? []).map(item => choicesFor(item, false));
    const options = Object.fromEntries([...controls, ...appearance, ...sound].map((c) => [c.key, c.default]));
    const original = recipe.opts.palette ?? meta.params.palette.default;
    const native = (def.palettes ?? [def.palette]).map((id) => ({
      id, label: id === def.palette ? def.paletteLabel ?? palettes[id] : palettes[id],
      colors: id === def.palette ? original : recipes.find((entry) => entry.def.palette === id).recipe.opts.palette,
    }));
    const choices = [...native, ...sharedPalettes.map(([key, colors]) => ({
      id: "workshop:" + key, key, colors: adaptPalette(colors, original),
    }))];
    const catalog = { id: def.id, kind: "vfxgen", nameZh: def.nameZh, layerName: def.layerName, desc: def.desc,
      size: meta.size, duration: def.duration || meta.duration, fps: recipe.render.fps ?? meta.fps,
      defaults: { palette: def.palette, ...options }, controls, palettes: choices,
      ...(appearance.length ? { appearance } : {}), ...(sound.length ? { sound, soundHint: def.soundHint } : {}) };
    entries.set(def.id, { catalog, recipe, fx, version, soundByPalette: def.soundByPalette });
  }
  return entries;
})().catch((error) => {
  console.warn("vfx-gen 自定义特效未加载：" + error.message);
  return null;
});

export async function generatedCatalog() {
  return [...((await presets)?.values() ?? [])].map((entry) => entry.catalog);
}

export async function generatedRequest(id, input = {}) {
  const entries = await presets;
  if (!entries) throw new Error("自定义特效需要同目录的 vfx-gen 和 Node.js 22.7 或更高版本");
  const entry = entries.get(id);
  if (!entry) throw new Error("未知的自定义特效预设");
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("自定义特效参数必须是对象");
  const { catalog, recipe, fx, version, soundByPalette } = entry;
  for (const key of Object.keys(input)) {
    if (!Object.hasOwn(catalog.defaults, key) && !["paletteColors", "audioEdit"].includes(key)) throw new Error("未知的自定义特效参数：" + key);
  }
  const palette = catalog.palettes.find((p) => p.id === (input.palette ?? catalog.defaults.palette));
  if (!palette) throw new Error("无效的自定义特效配色");
  const colors = input.paletteColors ?? palette.colors;
  if (!Array.isArray(colors) || colors.length !== palette.colors.length
    || colors.some((color) => typeof color !== "string" || !colorHex.test(color))) {
    throw new Error(`自定义色板需要 ${palette.colors.length} 个 #RRGGBB 颜色`);
  }
  const options = { ...recipe.opts, palette: colors.map((color) => color.toLowerCase()) };
  for (const spec of [...(catalog.appearance ?? []), ...(catalog.sound ?? [])]) {
    const value = input[spec.key] ?? spec.default;
    if (!spec.choices.some((choice) => choice.id === value)) {
      throw new Error(`${spec.label}的选项无效`);
    }
    options[spec.key] = value;
  }
  if (options.soundElement === "auto" && soundByPalette) {
    options.soundElement = soundByPalette[palette.id] ?? soundByPalette[catalog.defaults.palette];
  }
  for (const spec of catalog.controls) {
    const value = input[spec.key] ?? spec.default;
    if (!Number.isFinite(value) || (spec.type === "int" && !Number.isInteger(value)) || value < spec.min || value > spec.max) {
      throw new Error(`${spec.label}必须在 ${spec.min}～${spec.max} 之间${spec.type === "int" ? "且为整数" : ""}`);
    }
    options[spec.key] = value;
  }
  const settings = { fps: catalog.fps, shake: recipe.render.shake ?? 1 };
  const { edit, audioFile } = input.audioEdit === undefined ? {} : await importedTrack(input.audioEdit);
  const key = createHash("sha256").update(JSON.stringify([version, fx.id, settings, options, edit])).digest("hex").slice(0, 24);
  return { key, fx: fx.path, options, edit, audioFile, ...settings };
}

export async function runGenerated(request, outDir) {
  const { fx, options, fps, shake, edit, audioFile } = request;
  // Use recipe defaults without its fixed frame count or opaque preview settings.
  try {
    await exec(process.execPath, [renderer, "--fx", fx, "--out", outDir,
      "--opts", JSON.stringify(options), "--seed", String(options.seed), "--fps", String(fps), "--shake", String(shake),
      ...(edit ? ["--audio-edit", JSON.stringify(edit)] : []), ...(audioFile ? ["--audio-file", audioFile] : [])],
    { cwd: root, timeout: 30_000, maxBuffer: 64 * 1024, windowsHide: true });
  } catch (error) {
    throw new Error(error.killed ? "自定义特效渲染超时，请重试" : String(error.stderr || error.message).trim().slice(0, 500));
  }
}
