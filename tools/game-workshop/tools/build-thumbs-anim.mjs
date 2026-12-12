// 生成"悬停播放"用的动画缩略图（app/thumbs/anim/*.png）。
//
// 挂载示例按原速输出 192px 动画和同取景静态图，其他预设默认取 10 格 × 88px。
// 仅重建挂载示例：node tools/build-thumbs-anim.mjs --mounts --force
//
// 关键点：
//  - 用并集包围盒而不是逐帧包围盒，否则每帧各自裁紧会导致播放时大小跳动
//  - 取帧区间从"第一帧有内容"到"最后一帧有内容"，消失/出现类不会采到空白
//  - 全部走 JS 最近邻缩放 + 一次 encodePng，不调 ffmpeg（326 个预设 × 10 帧会太慢）
//
// 用法：node tools/build-thumbs-anim.mjs [--only fire/fireball] [--force] [--n 10]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng, encodePng, crop, bounds } from "../lib/png.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url)).replace(/[\\/]tools$/, "");
const OUT = path.join(ROOT, "app", "thumbs", "anim");
const TMP = path.join(ROOT, ".tmp-thumbs");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const INDEX = path.join(OUT, "index.json");
const INNER = 80;        // 内容最长边
const CELL = 88;         // 每格边长（留 4px 边距）
const ANIM_N = Number((process.argv.includes("--n") && process.argv[process.argv.indexOf("--n") + 1]) || 10);
const SWORD_FRAMES = 24;
import { absoluteFrames as carrierFrames, effectFor } from "./demo-carrier.mjs";

const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/runtime.json"), "utf8"));
const sword = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/sword.json"), "utf8"));
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const force = process.argv.includes("--force");

/* ---------------- 像素工具 ---------------- */
function opaqueOf(img) {
  let n = 0;
  for (let p = 3; p < img.data.length; p += 4) if (img.data[p] > 8) n++;
  return n;
}

/** 最近邻缩放到长边 <= INNER，返回新图 */
function fitInner(img, inner = INNER) {
  const s = Math.min(inner / img.w, inner / img.h);
  const w = Math.max(1, Math.round(img.w * s));
  const h = Math.max(1, Math.round(img.h * s));
  const out = { w, h, data: Buffer.alloc(w * h * 4) };
  for (let y = 0; y < h; y++) {
    const sy = Math.min(img.h - 1, Math.floor((y / h) * img.h));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(img.w - 1, Math.floor((x / w) * img.w));
      const si = (sy * img.w + sx) * 4;
      const di = (y * w + x) * 4;
      out.data[di] = img.data[si];
      out.data[di + 1] = img.data[si + 1];
      out.data[di + 2] = img.data[si + 2];
      out.data[di + 3] = img.data[si + 3];
    }
  }
  return out;
}

/** 把 src 居中贴进 dst 的 (ox,oy) */
function blit(dst, src, ox, oy) {
  for (let y = 0; y < src.h; y++) {
    const dy = oy + y;
    if (dy < 0 || dy >= dst.h) continue;
    for (let x = 0; x < src.w; x++) {
      const dx = ox + x;
      if (dx < 0 || dx >= dst.w) continue;
      const si = (y * src.w + x) * 4;
      const a = src.data[si + 3];
      if (!a) continue;
      const di = (dy * dst.w + dx) * 4;
      dst.data[di] = src.data[si];
      dst.data[di + 1] = src.data[si + 1];
      dst.data[di + 2] = src.data[si + 2];
      dst.data[di + 3] = a;
    }
  }
}

/** 去掉零星几粒就飞很远的杂点：按「列/行的墨量」各掐掉 1.5%，再外扩 4% 留白 */
function inkBox(pieces, picks, trim = 0.015) {
  const first = pieces[picks[0]].piece;
  const w = first.w, h = first.h;
  const xs = new Float64Array(w), ys = new Float64Array(h);
  let total = 0;
  for (const i of picks) {
    const p = pieces[i].piece;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = p.data[(y * w + x) * 4 + 3];
        if (a > 8) { xs[x] += a; ys[y] += a; total += a; }
      }
    }
  }
  if (!total) return null;
  const cut = total * trim;
  let acc = 0, x0 = 0;
  for (; x0 < w; x0++) { acc += xs[x0]; if (acc >= cut) break; }
  acc = 0; let x1 = w - 1;
  for (; x1 >= 0; x1--) { acc += xs[x1]; if (acc >= cut) break; }
  acc = 0; let y0 = 0;
  for (; y0 < h; y0++) { acc += ys[y0]; if (acc >= cut) break; }
  acc = 0; let y1 = h - 1;
  for (; y1 >= 0; y1--) { acc += ys[y1]; if (acc >= cut) break; }
  if (x1 <= x0 || y1 <= y0) return null;
  const padX = Math.max(1, Math.round((x1 - x0 + 1) * 0.04));
  const padY = Math.max(1, Math.round((y1 - y0 + 1) * 0.04));
  return { x: x0 - padX, y: y0 - padY, w: x1 - x0 + 1 + padX * 2, h: y1 - y0 + 1 + padY * 2 };
}

/**
 * 从图集里采 ANIM_N 帧拼成横向条带。
 * 返回 { strip, n, dur } —— 没有任何可见内容的帧会被跳过。
 */
function stripFrom(sheetFile, metaFile, kind, id) {
  const sheet = decodePng(fs.readFileSync(sheetFile));
  const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
  const cells = (meta.frames || []).map((f) => f.frame || f).filter((f) => f && f.w && f.h);
  if (!cells.length) return null;

  const pieces = [];
  for (const f of cells) {
    const piece = crop(sheet, f.x, f.y, f.w, f.h);
    pieces.push({ piece, opaque: opaqueOf(piece) });
  }
  // 掐掉首尾几乎空白的帧（飞剑第 1 帧还在天上、消失类末帧已经散尽），
  // 否则卡片悬停时前两帧看上去像是"图没了"
  const peak = Math.max(...pieces.map((p) => p.opaque));
  const floor = Math.max(1, Math.floor(peak * 0.03));
  const alive = pieces.map((p, i) => (p.opaque >= floor ? i : -1)).filter((i) => i >= 0);
  if (!alive.length) return null;

  // 首尾再收一次：只有 3% 像素的帧在 88px 格子里基本等于空的（剑还在画面外）
  const solid = Math.max(1, Math.floor(peak * 0.12));
  let first = alive[0];
  let last = alive[alive.length - 1];
  while (first < last && pieces[first].opaque < solid) first++;
  while (last > first && pieces[last].opaque < solid) last--;

  const mounted = ["trail", "afterimage", "layerfx"].includes(kind);
  const cellSize = mounted ? 192 : CELL;
  const span = last - first + 1;
  if (mounted) { first = 0; last = pieces.length - 1; }
  const n = mounted ? pieces.length : Math.min(ANIM_N, span);
  const picks = [];
  for (let k = 0; k < n; k++) picks.push(first + (n === 1 ? 0 : Math.round((k * (last - first)) / (n - 1))));

  // 用全段统一取景框，避免跟随每帧的包围盒缩放。
  const boxes = picks.map((i) => bounds(pieces[i].piece)).filter(Boolean);
  if (!boxes.length) return null;
  let box;
  if (mounted) {
    box = {x:0, y:0, w:pieces[0].piece.w, h:pieces[0].piece.h};
    if (kind === "layerfx") box = inkBox(pieces,picks,0.0001) || box;
  } else {
    box = { ...boxes[0] };
    for (const b of boxes.slice(1)) {
      const x2 = Math.max(box.x + box.w, b.x + b.w);
      const y2 = Math.max(box.y + box.h, b.y + b.h);
      box.x = Math.min(box.x, b.x);
      box.y = Math.min(box.y, b.y);
      box.w = x2 - box.x;
      box.h = y2 - box.y;
    }
    /* 位移远大于本体时（天降巨剑、弹球、飞弹）：
     * 并集会把主体压细，但改成"以中位包围盒为准"又会把飞出画面的帧整格变空，
     * 卡片悬停时一半格子什么都没有。所以并集照旧——让人看到完整轨迹，
     * 主体细一点也没关系；真正要保证的是"每一格都有东西"。
     * 另外按墨量各掐 1.5% 的边：零星几粒飘很远的灰尘会把取景框撑大一大圈，
     * 掐掉之后主体立刻大了 1.5~2 倍。 */
    const ib = inkBox(pieces, picks);
    if (ib) box = ib;
  }

  const strip = { w: cellSize * picks.length, h: cellSize, data: Buffer.alloc(cellSize ** 2 * picks.length * 4) };
  for (let k = 0; k < picks.length; k++) {
    const cell = pieces[picks[k]].piece;
    const cx = Math.max(0, box.x), cy = Math.max(0, box.y);
    const cw = Math.min(box.w, cell.w - cx), ch = Math.min(box.h, cell.h - cy);
    if (cw <= 0 || ch <= 0) continue;
    const cut = crop(cell, cx, cy, cw, ch);
    const fit = fitInner(cut, mounted ? cellSize - 4 : INNER);
    blit(strip, fit, k * cellSize + Math.floor((cellSize - fit.w) / 2), Math.floor((cellSize - fit.h) / 2));
  }

  const dur = (meta.frames?.[0]?.duration) || 33;
  // Disappearance effects need an earlier pose so that the silhouette is still legible.
  const disappear = /\/(dissolve|shatter|melt|disintegrate|pixelate-out|burn|beam-out|sand-fall|fade-dither|shrink-pop)$/.test(id);
  const pose = disappear ? Math.floor(picks.length * 0.17) : 18 - first;
  const poster = mounted ? crop(strip, Math.max(0,Math.min(picks.length-1,pose))*cellSize,0,cellSize,cellSize) : null;
  return { strip, n: picks.length, dur, poster };
}

/* ---------------- 主流程 ---------------- */
const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/catalog.zh.json"), "utf8"));
const targets = catalog.filter((p) => ["pixelfx", "flying-sword", "sword-style", "trail", "afterimage", "layerfx"].includes(p.kind));

const index = fs.existsSync(INDEX) ? JSON.parse(fs.readFileSync(INDEX, "utf8")) : {};
const JOB_JSON = path.join(TMP, ".job-anim.json");
const failed = [];
let done = 0, skipped = 0;

for (const p of targets) {
  if (process.argv.includes("--mounts") && !["trail","afterimage","layerfx"].includes(p.kind)) continue;
  if (only && p.id !== only) continue;
  const dest = path.join(OUT, p.id.replace(/[\\/]/g, "__") + ".png");
  if (fs.existsSync(dest) && !force && index[p.id] && (!["trail","afterimage","layerfx"].includes(p.kind) || fs.existsSync(path.join(OUT, "..", path.basename(dest))))) { skipped++; continue; }
  const work = path.join(TMP, "anim-" + p.id.replace(/[\\/]/g, "__"));
  fs.mkdirSync(work, { recursive: true });
  try {
    if (p.kind === "pixelfx") {
      execFileSync(process.execPath, ["cli.cjs", "render", p.id, "--out", work,
        "--options", JSON.stringify({ frameCount: 18, frameMs: 40, light: 0 })], { cwd: ROOT, stdio: "ignore" });
    } else if (p.kind === "flying-sword") {
      execFileSync(process.execPath, ["cli.cjs", "render", p.id, "--out", work,
        "--options", JSON.stringify({ frameCount: SWORD_FRAMES, frameMs: 40, light: 0 })], { cwd: ROOT, stdio: "ignore" });
    } else if (p.kind === "sword-style") {
      const spec = sword.presets[p.id.split("/")[1]]?.spec;
      if (!spec) throw new Error("剑体预设里没有这款");
      execFileSync(process.execPath, ["cli.cjs", "render", "swords/sky-sword", "--out", work,
        "--options", JSON.stringify({ frameCount: SWORD_FRAMES, frameMs: 40, light: 0, sword: spec })], { cwd: ROOT, stdio: "ignore" });
    } else {
      // 原速渲染，静态封面和动态条带共用同一镜头。
      fs.writeFileSync(JOB_JSON, JSON.stringify({ name: "anim", frames: carrierFrames, effects: [effectFor(p.id, runtime[p.id])] }));
      execFileSync(process.execPath, ["cli.cjs", "apply", JOB_JSON, "--out", work], { cwd: ROOT, stdio: "pipe" });
    }
    const r = stripFrom(path.join(work, "sheet.png"), path.join(work, "sheet.json"), p.kind, p.id);
    if (!r) throw new Error("没有可见帧");
    fs.writeFileSync(dest, encodePng(r.strip));
    if (r.poster) fs.writeFileSync(path.join(OUT, "..", path.basename(dest)), encodePng(r.poster));
    index[p.id] = { n: r.n, fw: r.strip.h, fh: r.strip.h, dur: r.dur, file: path.basename(dest) };
    done++;
    if (done % 20 === 0) {
      fs.writeFileSync(INDEX, JSON.stringify(index, null, 0));
      console.log(`… ${done} 完成（累计 ${Object.keys(index).length} 条）`);
    }
  } catch (e) {
    failed.push(p.id + ": " + String(e.stderr || e.message).slice(0, 180));
  }
}

fs.writeFileSync(INDEX, JSON.stringify(index, null, 0));
console.log(JSON.stringify({
  total: targets.length, done, skipped,
  indexed: Object.keys(index).length,
  failed: failed.length,
  failedIds: failed.slice(0, 10),
}, null, 1));

if (failed.length) process.exitCode = 1;
