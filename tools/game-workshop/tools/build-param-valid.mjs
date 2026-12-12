/**
 * 汇总 tools/probe-params.mjs 的探测结果 → app/data/param-valid.json
 * 只收录「改了值但输出完全不变、且渲染没失败」的参数：这类参数是预设绘制代码根本不读的。
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const QA = path.join(ROOT, "docs/qa");

const files = fs.readdirSync(QA).filter((f) => f.startsWith("param-probe-") && f.endsWith(".json"));
const out = {};
let total = 0;
for (const f of files) {
  const rows = JSON.parse(fs.readFileSync(path.join(QA, f), "utf8"));
  for (const row of rows) {
    const dead = (row.params || []).filter((p) => !p.changed && !p.failed).map((p) => p.key);
    if (dead.length) {
      out[row.id] = [...new Set([...(out[row.id] || []), ...dead])];
      total += dead.length;
    }
  }
}
const file = path.join(ROOT, "app/data/param-valid.json");
fs.writeFileSync(file, JSON.stringify(out, null, 1));
console.log(`来源 ${files.length} 个探测文件，${Object.keys(out).length} 个预设共 ${total} 个死参数 → app/data/param-valid.json`);
for (const [id, keys] of Object.entries(out)) console.log(`  ${id.padEnd(28)} ${keys.join(", ")}`);
