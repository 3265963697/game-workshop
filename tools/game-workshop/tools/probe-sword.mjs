/**
 * 剑体（sword 对象）参数有效性探测。
 * 固定用 swords/sword-gate 渲染，逐个改 sword 里的键，比 md5。
 * 输出 docs/qa/param-probe-sword.json
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const ROOT = process.cwd();
const OUTROOT = path.join(ROOT, ".tmp-sword");
let seq = 0;
const sw = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/sword.json"), "utf8"));
const spec0 = JSON.parse(JSON.stringify(sw.presets.spirit.spec));

function render(sword) {
  const dir = path.join(OUTROOT, String(++seq));
  fs.mkdirSync(dir, { recursive: true });
  const opts = { frameCount: 16, frameMs: 33, sword };
  try {
    execFileSync(process.execPath, ["cli.cjs", "render", "swords/sword-gate", "--out", dir, "--options", JSON.stringify(opts)], {
      cwd: ROOT, stdio: "ignore",
    });
  } catch { return null; }
  const p = path.join(dir, "sheet.png");
  return fs.existsSync(p) ? crypto.createHash("md5").update(fs.readFileSync(p)).digest("hex").slice(0, 12) : null;
}

/** 当前值以 spec 为准（sword.json 的 group 参数没带 default 字段） */
function alt(p) {
  const cur = spec0[p.key];
  if (p.type === "color") return cur === "#ff0000" ? "#00ff00" : "#ff0000";
  if (p.type === "toggle") return !cur;
  if (p.type === "select") {
    const opts = (p.options || []).map((o) => (typeof o === "string" ? o : o.value)).filter((v) => v !== undefined);
    return opts.find((v) => v !== cur);
  }
  const min = p.min ?? 0, max = p.max ?? 1;
  if (typeof cur === "number") {
    if (Math.abs(cur - max) > 1e-9) return max;
    if (Math.abs(cur - min) > 1e-9) return min;
  }
  return max;
}

const base = render(spec0);
console.log("base", base);
const rows = [];
for (const g of sw.groups) {
  for (const p of g.params) {
    const v = alt(p);
    if (v === undefined) { rows.push({ group: g.zh, key: p.key, zh: p.zh, skipped: true }); continue; }
    const spec = { ...spec0, [p.key]: v };
    const h = render(spec);
    const changed = h !== null && h !== base;
    rows.push({ group: g.zh, key: p.key, zh: p.zh, type: p.type, from: spec0[p.key], to: v, changed, failed: h === null });
    if (!changed) console.log("✗", g.zh, p.key, p.zh, "from", spec0[p.key], "to", v, h === null ? "(渲染失败)" : "(无变化)");
  }
}
fs.writeFileSync(path.join(ROOT, "docs/qa/param-probe-sword.json"), JSON.stringify(rows, null, 1));
console.log("\n无变化/失败:", rows.filter((r) => !r.changed && !r.skipped).map((r) => r.key).join(", ") || "无");
