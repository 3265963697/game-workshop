// 绘制原语库 —— 效果文件只做编排，不再抄几何代码
//
// 每个原语都接受 (p, C, ...)，其中：
//   p = Painter（core/painter.js）
//   C = 色阶取色函数 (下标) => 色值。色阶由效果自己定义，原语不碰配色。
//
// 这样同一个 arcBlade 既可以是紫色龙斩，也可以是金色圣剑、青色风刃。

export { arcBlade } from "./arc-blade.js";
export { seal } from "./seal.js";
export { fireball } from "./fireball.js";
export { fireLine, samplePath } from "./fire-line.js";
export { diveBlade, diveImpact } from "./dive.js";
export { dustWall } from "./wall.js";
export { groundCrack } from "./crack.js";
export { starburst, impactColumn } from "./burst.js";
export { groundScorch } from "./scorch.js";
