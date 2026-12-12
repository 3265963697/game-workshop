/**
 * 把 55 个挂载类预设的实拍渲图拼成一张总览图，用于人工肉眼验收。
 * 做法：读 .cache/<key>.json 拿图集坐标，生成一个 HTML 网格（CSS background-position 裁切），
 * 再用浏览器截长图。这样不需要额外的图像合成依赖。
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");
const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/runtime.json"), "utf8"));
const names = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/mount-names.json"), "utf8"));

import { frames, effectFor } from "./demo-carrier.mjs";

const KIND_ZH = { trail: "攻击拖尾", afterimage: "残影", layerfx: "图层特效" };
const cells = [];
for (const id of Object.keys(runtime).sort()) {
  const project = { name: "smoke-" + id, frames, effects: [effectFor(id, runtime[id])] };
  const key = crypto.createHash("sha1").update("A|" + JSON.stringify(project)).digest("hex").slice(0, 16);
  const mp = path.join(ROOT, ".cache", key + ".json");
  if (!fs.existsSync(mp)) { console.warn("缺缓存", id); continue; }
  const m = JSON.parse(fs.readFileSync(mp, "utf8"));
  const fi = Math.min(18, m.frames.length - 1);
  const f = m.frames[fi];
  cells.push({ id, kind: KIND_ZH[id.split("/")[0]], name: names[id]?.name || id.split("/")[1], frame: f, url: `/cache/${key}.png`, n: m.frames.length, sw: m.sheetW, sh: m.sheetH });
}

const SCALE = 0.44, CELL = 116;
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>挂载特效总览</title>
<style>
 body{margin:0;background:#0d1016;color:#e7ecf3;font:13px/1.5 "Microsoft YaHei",system-ui,sans-serif;padding:22px}
 h1{font-size:17px;margin:0 0 4px}p.sub{color:#8b98ab;font-size:12px;margin:0 0 18px}
 .grid{display:grid;grid-template-columns:repeat(7,${CELL + 14}px);gap:14px 14px}
 .card{background:#151a23;border:1px solid #232b38;border-radius:9px;padding:8px;text-align:center}
 .cv{width:${CELL}px;height:${CELL}px;background-repeat:no-repeat;image-rendering:pixelated;margin:0 auto;
     background-color:#10141c;border-radius:6px;background-position:center}
 .nm{font-size:12px;margin-top:6px;color:#dfe6ef;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .id{font-size:10px;color:#63708a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
 .tag{display:inline-block;font-size:10px;padding:0 5px;border-radius:4px;background:#1d2634;color:#7f90aa;margin-top:3px}
</style>
<h1>游戏工坊 · 本地版 — 挂载类预设全量实拍（55 个）</h1>
<p class="sub">每个卡片 = 该预设挂在 32 帧挥剑角色上、由 cli apply 真实渲染出的第 19 帧。分类：攻击拖尾 22 · 残影 9 · 图层特效 24。</p>
<div class="grid">
${cells.map((c) => {
  const s = SCALE;
  return `  <div class="card">
    <div class="cv" style="background-image:url('${c.url}');background-size:${c.sw * s}px ${c.sh * s}px;background-position:${-c.frame.x * s + (CELL - c.frame.w * s) / 2}px ${-c.frame.y * s + (CELL - c.frame.h * s) / 2}px"></div>
    <div class="nm">${c.name}</div>
    <div class="id">${c.id}</div>
    <div class="tag">${c.kind} · ${c.n}帧</div>
  </div>`;
}).join("\n")}
</div></html>`;

const out = path.join(ROOT, "app/_contact.html");
fs.writeFileSync(out, html);
console.log("已生成", out, "卡片数", cells.length);
