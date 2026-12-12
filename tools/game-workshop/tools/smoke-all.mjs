/**
 * 全量冒烟测试：把 runtime.json 里 55 个挂载类预设逐个走一遍 /api/apply，
 * 解码回传的 sheet.png，统计不透明像素数量与帧数，用于确认每条渲染管线都真的出货。
 *
 * 用法：node tools/smoke-all.mjs [--base http://localhost:8770]
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng } from "../lib/png.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const BASE = (process.argv.includes("--base") && process.argv[process.argv.indexOf("--base") + 1]) || "http://localhost:8770";

const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/runtime.json"), "utf8"));

import { frames, effectFor } from "./demo-carrier.mjs";

async function post(url, body) {
  const r = await fetch(BASE + url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const txt = await r.text();
  let j = null;
  try { j = JSON.parse(txt); } catch { j = { error: txt.slice(0, 300) }; }
  if (!r.ok) throw new Error(j?.error || `HTTP ${r.status}`);
  return j;
}

const rows = [];
const ids = Object.keys(runtime).sort();

for (const id of ids) {
  const def = runtime[id];
  const kind = id.split("/")[0];
  let eff;
  try { eff = effectFor(id, def); } catch (e) { rows.push({ id, kind, frames: 0, sheet: "—", ink: 0, pct: 0, box: "—", ms: 0, ok: false, err: e.message }); continue; }

  const project = { name: "smoke-" + id, frames, effects: [eff] };
  const t0 = Date.now();
  try {
    const out = await post("/api/apply", { project });
    const buf = Buffer.from(await (await fetch(BASE + out.url)).arrayBuffer());
    const img = decodePng(buf);
    let ink = 0, minX = 1e9, minY = 1e9, maxX = -1, maxY = -1;
    for (let y = 0; y < img.h; y++) {
      for (let x = 0; x < img.w; x++) {
        const a = img.data[(y * img.w + x) * 4 + 3];
        if (a > 0) { ink++; if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y; }
      }
    }
    rows.push({
      id, kind,
      frames: out.frames?.length ?? 0,
      sheet: `${out.sheetW}x${out.sheetH}`,
      ink,
      pct: +((ink / (out.sheetW * out.sheetH)) * 100).toFixed(2),
      box: maxX < 0 ? "—" : `${maxX - minX + 1}x${maxY - minY + 1}`,
      ms: Date.now() - t0,
      ok: ink > 0 && (out.frames?.length ?? 0) > 0,
    });
  } catch (e) {
    rows.push({ id, kind, frames: 0, sheet: "—", ink: 0, pct: 0, box: "—", ms: Date.now() - t0, ok: false, err: String(e.message).slice(0, 160) });
  }
  process.stdout.write(rows.at(-1).ok ? "." : "X");
}
console.log("\n");

const bad = rows.filter((r) => !r.ok);
const pad = (s, n) => String(s).padEnd(n);
console.log(pad("预设", 30) + pad("类型", 13) + pad("帧", 5) + pad("图集", 11) + pad("不透明像素", 13) + pad("占比%", 8) + pad("内容框", 10) + "耗时ms");
for (const r of rows) {
  console.log(pad(r.id, 30) + pad(r.kind, 13) + pad(r.frames, 5) + pad(r.sheet, 11) + pad(r.ink, 13) + pad(r.pct, 8) + pad(r.box, 10) + r.ms + (r.err ? "  !! " + r.err : ""));
}

const byKind = {};
for (const r of rows) {
  byKind[r.kind] ||= { n: 0, ok: 0 };
  byKind[r.kind].n++;
  if (r.ok) byKind[r.kind].ok++;
}
console.log("\n分类汇总：");
for (const [k, v] of Object.entries(byKind)) console.log(`  ${k}: ${v.ok}/${v.n}`);
console.log(`\n总计：${rows.length - bad.length}/${rows.length} 通过`);
if (bad.length) {
  console.log("失败清单：");
  for (const b of bad) console.log(`  ${b.id} → ${b.err || `ink=${b.ink} frames=${b.frames}`}`);
  process.exitCode = 1;
}

await fsp.writeFile(path.join(ROOT, "docs/qa/smoke-all.json"), JSON.stringify(rows, null, 1));
