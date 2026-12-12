// 从 cli.cjs 里抽出「剑体（飞剑外观）」的参数规格与 19 套预设，并配上官方中文词条。
// 产出 app/data/sword.json
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url)).replace(/[\\/]tools$/, "");
const src = fs.readFileSync(path.join(ROOT, "cli.cjs"), "utf8");
const i18n = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/workshop-i18n.json"), "utf8"));
const zh = (k, fb) => i18n["frameWorkshop." + k]?.zh || fb;

/* 1. 参数规格：抓 z3=[{group:"blade",...}] 这个字面量 */
const start = src.indexOf('z3=[{group:"blade"');
if (start < 0) throw new Error("没找到剑体参数表");
let depth = 0, end = -1;
for (let i = src.indexOf("[", start); i < src.length; i++) {
  if (src[i] === "[") depth++;
  else if (src[i] === "]") { depth--; if (depth === 0) { end = i + 1; break; } }
}
const literal = src.slice(src.indexOf("[", start), end);
const on = (key, min, max, step) => ({ key, type: "range", min, max, step: step ?? 1 });
const tc = (key, options) => ({ key, type: "select", options });
const dL = (key) => ({ key, type: "toggle" });
const Lg = (key) => ({ key, type: "color" });
const groups = eval(literal); // 仅本地可信数据

for (const g of groups) {
  g.zh = zh("sword.group." + g.group, g.group);
  for (const p of g.params) {
    p.zh = zh("sword.param." + p.key, p.key);
    if (p.type === "select") p.optionZh = p.options.map((o) => zh(`sword.${p.key}.${o}`, zh(`sword.option.${p.key}.${o}`, o)));
  }
}

/* 2. 19 套剑体预设 */
const ids = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/catalog.zh.json"), "utf8"))
  .filter((p) => p.kind === "sword-style").map((p) => p.id.split("/")[1]);

const presets = {};
for (const id of ids) {
  const out = execFileSync(process.execPath, ["cli.cjs", "inspect", "blade/" + id], { cwd: ROOT, encoding: "utf8" });
  const j = JSON.parse(out);
  presets[id] = { zh: zh("sword.preset." + id, id), en: i18n[`frameWorkshop.sword.preset.${id}`]?.en || id, spec: j.preset.spec };
}

const outFile = path.join(ROOT, "app/data/sword.json");
fs.writeFileSync(outFile, JSON.stringify({ groups, presets }, null, 1));
console.log(JSON.stringify({
  groups: groups.map((g) => `${g.zh}(${g.params.length})`),
  params: groups.reduce((n, g) => n + g.params.length, 0),
  presets: Object.keys(presets).length,
  bytes: fs.statSync(outFile).size,
}, null, 1));
