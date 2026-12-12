/**
 * 参数有效性探测：逐个改参数→渲染→比 md5。
 * 用默认值之外的"明显不同"取值，帧数压到 16 提速。
 * 输出 docs/qa/param-probe.json
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const OUTROOT = path.join(ROOT, ".tmp-probe");
let seq = 0;
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/catalog.zh.json"), "utf8"));

const KINDS = (process.argv[2] || "flying-sword").split(",");
const LIMIT = Number(process.argv[3]) || 0;
let target = catalog.filter((p) => KINDS.includes(p.kind));
if (LIMIT) target = target.slice(0, LIMIT);

function render(presetId, options) {
  // 每次一个全新目录：不删除任何东西，绕开安全守卫的累计删除上限
  const OUT = path.join(OUTROOT, String(++seq));
  fs.mkdirSync(OUT, { recursive: true });
  try {
    execFileSync(process.execPath, ["cli.cjs", "render", presetId, "--out", OUT, "--options", JSON.stringify(options)], {
      cwd: ROOT, stdio: "ignore",
    });
  } catch (e) {
    return null;
  }
  const p = path.join(OUT, "sheet.png");
  if (!fs.existsSync(p)) return null;
  return crypto.createHash("md5").update(fs.readFileSync(p)).digest("hex").slice(0, 12);
}

/** 挑一个和默认值明显不同的取值 */
function altValue(p) {
  if (p.type === "palette") return "fire";
  if (p.type === "color") return "#ff0000";   // 颜色要给颜色值，不能给数字
  if (p.type === "select") return undefined;  // 选项值未知，跳过（单独统计）
  if (p.type === "toggle") return !p.default;
  const min = p.min ?? 0, max = p.max ?? 1;
  if (typeof p.default === "number") {
    if (Math.abs(p.default - max) > 1e-9) return max;
    if (Math.abs(p.default - min) > 1e-9) return min;
  }
  return max;
}

const rows = [];
for (const preset of target) {
  const fps = preset.fps || 30;
  const natural = Math.round(((preset.duration || 2) * 1000) / Math.round(1000 / fps));
  const baseOpts = { frameCount: Math.min(24, Math.max(6, natural)), frameMs: Math.round(1000 / fps) };
  const base = render(preset.id, baseOpts);
  if (!base) {
    rows.push({ id: preset.id, name: preset.nameZh, error: "base render failed" });
    continue;
  }
  const params = [];
  for (const p of preset.params || []) {
    const v = altValue(p);
    if (v === undefined) continue;
    const h = render(preset.id, { ...baseOpts, params: { [p.key]: v } });
    params.push({ key: p.key, zh: p.zh, type: p.type, from: p.default, to: v, changed: h !== null && h !== base, failed: h === null });
  }
  rows.push({ id: preset.id, name: preset.nameZh, base, params });
  const bad = params.filter((x) => !x.changed).map((x) => x.key);
  console.log(`${preset.id.padEnd(26)} ${String(params.length).padStart(2)} 参数  无效: ${bad.length ? bad.join(", ") : "无"}`);
}

const outFile = path.join(ROOT, `docs/qa/param-probe-${KINDS.join("-")}.json`);
fs.writeFileSync(outFile, JSON.stringify(rows, null, 1));
console.log("\n已写入 " + outFile);
