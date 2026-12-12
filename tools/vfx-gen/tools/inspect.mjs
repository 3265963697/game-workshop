#!/usr/bin/env node
// 像素诊断 —— 让"白芯贴没贴边""刃体居不居中""哪帧卡住了"能精确到像素判断
//
// 为什么需要它：sheet.png 在对话里会被压缩，30 帧挤一张图时单像素偏移完全看不出来。
// 前几轮"刃太厚""白芯贴边""尾部 12 帧静止"都是靠反复重渲试出来的，
// 这个工具可以直接读某一帧的某一行，不用猜。
//
// 用法：
//   node tools/inspect.mjs --in out/zslash --all                     逐帧摘要表
//   node tools/inspect.mjs --in out/zslash --frame 3 --mode hot      白热像素分布图
//   node tools/inspect.mjs --in out/zslash --frame 3 --mode hue      色相分布图
//   node tools/inspect.mjs --in out/zslash --frame 3 --row 42        横向截面
//   node tools/inspect.mjs --in out/zslash --frame 3 --col 104       纵向截面
//   node tools/inspect.mjs --in out/a --compare out/b                逐帧差异像素数

import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { resolve, join, basename } from "node:path";
import { decodePng } from "./png.mjs";

function argv() {
  const a = process.argv.slice(2), o = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith("--")) o[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true;
  }
  return o;
}

const USAGE = `用法：
  node tools/inspect.mjs --in <OUT_DIR> --all
  node tools/inspect.mjs --in <OUT_DIR> --frame <N> [--mode ascii|hot|hue] [--width 96]
  node tools/inspect.mjs --in <OUT_DIR> --frame <N> [--row Y | --col X]
  node tools/inspect.mjs --in <DIR_A> --compare <DIR_B>`;

const arg = argv();

// ---------- 载入帧 ----------
function loadFrames(dirOrFile) {
  const p = resolve(dirOrFile);
  if (!existsSync(p)) throw new Error(`路径不存在：${p}`);
  if (statSync(p).isFile()) {
    const { w, h, data } = decodePng(readFileSync(p));
    return { names: [basename(p)], w, h, frames: [data] };
  }
  const fdir = join(p, "frames");
  if (!existsSync(fdir)) throw new Error(`${p} 下没有 frames/ 目录`);
  const names = readdirSync(fdir).filter((f) => f.endsWith(".png")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  if (!names.length) throw new Error(`${fdir} 里没有 PNG`);
  let w = 0, h = 0;
  const frames = names.map((n) => {
    const d = decodePng(readFileSync(join(fdir, n)));
    if (!w) { w = d.w; h = d.h; }
    else if (d.w !== w || d.h !== h) throw new Error(`${n} 尺寸不一致`);
    return d.data;
  });
  return { names, w, h, frames };
}

const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
const hex = (r, g, b) => "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");

function hueChar(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  if (mx < 40) return "K";
  if (mx - mn < 26) return "W";
  let hh;
  if (mx === r) hh = ((g - b) / (mx - mn) + 6) % 6;
  else if (mx === g) hh = (b - r) / (mx - mn) + 2;
  else hh = (r - g) / (mx - mn) + 4;
  hh *= 60;
  if (hh < 15 || hh >= 345) return "R";
  if (hh < 40) return "O";
  if (hh < 70) return "Y";
  if (hh < 165) return "G";
  if (hh < 200) return "C";
  if (hh < 260) return "B";
  return "P";
}

/** 单帧统计：墨量、包围盒、白热包围盒与四边距 */
function analyse(px, w, h) {
  let ink = 0, opaque = 0;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  let hx0 = w, hy0 = h, hx1 = -1, hy1 = -1, hot = 0;
  const colors = new Map();

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = px[i + 3];
      if (a <= 8) continue;
      ink++;
      if (a > 200) opaque++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      if (a > 200 && lum(r, g, b) >= 210) {
        hot++;
        if (x < hx0) hx0 = x;
        if (x > hx1) hx1 = x;
        if (y < hy0) hy0 = y;
        if (y > hy1) hy1 = y;
      }
      if (ink <= 4000) {
        const k = (r << 16) | (g << 8) | b;
        colors.set(k, (colors.get(k) || 0) + 1);
      }
    }
  }

  return {
    ink: +((ink / (w * h)) * 100).toFixed(2),
    opaque: +((opaque / (w * h)) * 100).toFixed(2),
    bbox: x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1],
    hot, hotBox: hx1 < 0 ? null : [hx0, hy0, hx1 - hx0 + 1, hy1 - hy0 + 1],
    margins: { L: x0, T: y0, R: w - 1 - x1, B: h - 1 - y1 },
    hotMargins: hx1 < 0 ? null : { L: hx0, T: hy0, R: w - 1 - hx1, B: h - 1 - hy1 },
    colors,
  };
}

// ---------- 逐帧摘要 ----------
function reportAll(loaded, fps) {
  const { w, h, frames, names } = loaded;
  console.log(`\n${names.length} 帧  ${w}x${h}${fps ? `  @${fps}fps` : ""}\n`);
  console.log("帧  墨量%  不透明%  白热px  包围盒               白热四边距");
  const stats = frames.map((px, i) => {
    const s = analyse(px, w, h);
    const bb = s.bbox ? `${s.bbox.join(",")}`.padEnd(20) : "（全空）".padEnd(20);
    const hm = s.hotMargins ? `${s.hotMargins.L}/${s.hotMargins.T}/${s.hotMargins.R}/${s.hotMargins.B}` : "-";
    const flag = s.ink < 0.05 ? "  ← 空帧" : s.hotMargins && Math.min(...Object.values(s.hotMargins)) <= 1 ? "  ← 白热贴边" : "";
    console.log(`${String(i).padStart(2)}  ${String(s.ink).padStart(5)}  ${String(s.opaque).padStart(7)}  ${String(s.hot).padStart(6)}  ${bb}  ${hm}${flag}`);
    return s;
  });

  const inks = stats.map((s) => s.ink);
  const tailFrom = Math.floor(inks.length * 0.66);
  const dead = inks.slice(tailFrom).filter((v) => v < 0.6).length;
  const empty = inks.filter((v) => v < 0.05).length;
  let maxDrop = 0, dropAt = -1;
  for (let i = 1; i < inks.length; i++) {
    const d = inks[i - 1] - inks[i];
    if (d > maxDrop) { maxDrop = d; dropAt = i; }
  }
  console.log("");
  if (empty) console.log(`! ${empty} 个空帧，播放时会闪`);
  if (dead >= 3) console.log(`! 尾段 ${dead} 帧墨量 <0.6%，收尾会显得断掉`);
  if (maxDrop > 4) console.log(`! 帧 ${dropAt - 1}→${dropAt} 墨量骤降 ${maxDrop.toFixed(1)}%，节奏有断口`);
  if (!empty && !dead && maxDrop <= 4) console.log("节奏连续，无空帧、无断尾");
}

// ---------- ASCII 图 ----------
function reportAscii(loaded, frameIdx, mode, targetWidth, full) {
  const { w, h, frames } = loaded;
  const px = frames[frameIdx];
  const s = analyse(px, w, h);
  const M = s.bbox ? s.margins : null;

  console.log(`\n帧 ${frameIdx}  ${w}x${h}  墨量 ${s.ink}%  包围盒 ${s.bbox ? s.bbox.join(",") : "全空"}`);
  if (s.hotMargins) {
    const m = s.hotMargins;
    console.log(`白热 ${s.hot}px  四边距 左${m.L} 上${m.T} 右${m.R} 下${m.B}` +
      (Math.min(m.L, m.T, m.R, m.B) <= 1 ? "  ← 有白热像素贴边，放大后会被裁切" : ""));
  } else {
    console.log("无白热像素（没有 lum≥210 且 alpha>200 的点）");
  }
  if (!M) return;

  // 默认裁到内容 + 2px，否则 168 行里 130 行是空白，看不出东西
  const pad = 2;
  const vx0 = full ? 0 : Math.max(0, M.L - pad);
  const vy0 = full ? 0 : Math.max(0, M.T - pad);
  const vx1 = full ? w - 1 : Math.min(w - 1, w - 1 - M.R + pad);
  const vy1 = full ? h - 1 : Math.min(h - 1, h - 1 - M.B + pad);
  const vw = vx1 - vx0 + 1, vh = vy1 - vy0 + 1;
  const block = Math.max(1, Math.ceil(vw / Math.max(16, targetWidth)));
  const cols = Math.ceil(vw / block);
  const rows = Math.ceil(vh / block);

  const legend = mode === "hot"
    ? "  # 白热(lum≥210)   + 亮(lum≥160)   . 其余"
    : mode === "hue"
      ? "  R红 O橙 Y黄 G绿 C青 B蓝 P紫 W灰白 K暗"
      : "  # 白热  * 亮  + 中  : 暗  . 很暗  , 微透明";
  console.log(`区域 x ${vx0}..${vx1}  y ${vy0}..${vy1}   1 字符 = ${block}x${block} 像素（块内取最亮）`);
  console.log(legend);

  const lines = [];
  for (let ry = 0; ry < rows; ry++) {
    let line = "";
    for (let cx = 0; cx < cols; cx++) {
      let best = -1, bestA = -1, bestL = -1;
      for (let y = vy0 + ry * block; y < Math.min(vy1 + 1, vy0 + (ry + 1) * block); y++) {
        for (let x = vx0 + cx * block; x < Math.min(vx1 + 1, vx0 + (cx + 1) * block); x++) {
          const i = (y * w + x) * 4;
          const a = px[i + 3];
          if (a <= 8) continue;
          const L = lum(px[i], px[i + 1], px[i + 2]);
          if (a > bestA || (a === bestA && L > bestL)) { best = i; bestA = a; bestL = L; }
        }
      }
      if (best < 0) { line += " "; continue; }
      const r = px[best], g = px[best + 1], b = px[best + 2], a = px[best + 3];
      if (mode === "hot") line += bestL >= 210 && a > 200 ? "#" : bestL >= 160 ? "+" : ".";
      else if (mode === "hue") line += hueChar(r, g, b);
      else line += a < 40 ? "," : bestL < 70 ? "." : bestL < 130 ? ":" : bestL < 190 ? "+" : bestL < 230 ? "*" : "#";
    }
    lines.push(String(vy0 + ry * block).padStart(4) + " |" + line);
  }
  console.log("");
  console.log(lines.join("\n"));
}

// ---------- 截面 ----------
function reportLine(loaded, frameIdx, axis, at) {
  const { w, h, frames } = loaded;
  const px = frames[frameIdx];
  const isRow = axis === "row";
  const n = isRow ? w : h;
  if (at < 0 || at >= (isRow ? h : w)) {
    console.log(`超出范围：${isRow ? `row 应在 0..${h - 1}` : `col 应在 0..${w - 1}`}`);
    return;
  }

  const hits = [];
  for (let k = 0; k < n; k++) {
    const x = isRow ? k : at, y = isRow ? at : k;
    const i = (y * w + x) * 4;
    const a = px[i + 3];
    if (a <= 8) continue;
    hits.push({ k, r: px[i], g: px[i + 1], b: px[i + 2], a, L: Math.round(lum(px[i], px[i + 1], px[i + 2])) });
  }

  console.log(`\n帧 ${frameIdx}  ${axis} ${at}  非透明 ${hits.length} px`);
  if (!hits.length) { console.log("（全透明）"); return; }

  // 连续同色合并成区间，避免一行刷出上百条
  const runs = [];
  for (const p of hits) {
    const last = runs[runs.length - 1];
    if (last && last.b === p.b && last.g === p.g && last.r === p.r && p.k === last.k1 + 1) {
      last.k1 = p.k;
    } else {
      runs.push({ k0: p.k, k1: p.k, r: p.r, g: p.g, b: p.b, a: p.a, L: p.L });
    }
  }
  for (const r of runs) {
    const span = r.k0 === r.k1 ? `${r.k0}` : `${r.k0}..${r.k1}`;
    const wpx = r.k1 - r.k0 + 1;
    console.log(`  ${axis === "row" ? "x" : "y"}=${span.padEnd(9)} 宽度 ${String(wpx).padStart(3)}px  ${hex(r.r, r.g, r.b)}  lum ${String(r.L).padStart(3)}  a ${r.a}`);
  }

  // 最白像素的位置：判断"白芯是否居中"就看这一行
  const white = hits.filter((p) => p.L >= 210 && p.a > 200);
  if (white.length) {
    const lo = white[0].k, hi = white[white.length - 1].k;
    const mid = (lo + hi) / 2;
    const others = hits.filter((p) => !(p.L >= 210 && p.a > 200)).map((p) => p.k);
    const bodyMid = others.length ? (others[0] + others[others.length - 1]) / 2 : mid;
    console.log(`\n  白热区间 ${lo}..${hi}（中点 ${mid.toFixed(1)}）  整体区间 ${hits[0].k}..${hits[hits.length - 1].k}（中点 ${bodyMid.toFixed(1)}）`);
    console.log(`  白热相对整体偏移 ${(mid - bodyMid).toFixed(1)} px`);
    console.log(`  注：水平/垂直截面切斜向刃身时天然不对称，这个数值只在垂直于刃身的截面上才能判断居中。`);
  }
}

// ---------- 差异比较 ----------
function compare(aDir, bDir) {
  const A = loadFrames(aDir), B = loadFrames(bDir);
  console.log(`\nA ${A.names.length} 帧 ${A.w}x${A.h}\nB ${B.names.length} 帧 ${B.w}x${B.h}\n`);
  if (A.w !== B.w || A.h !== B.h) {
    console.log("尺寸不同，无法逐帧比较");
    return false;
  }
  if (A.frames.length !== B.frames.length) {
    console.log(`帧数不同：A ${A.frames.length} / B ${B.frames.length}`);
    return false;
  }
  const n = A.frames.length;
  let bad = 0;
  const rows = [];
  for (let i = 0; i < n; i++) {
    const a = A.frames[i], b = B.frames[i];
    let diff = 0, maxd = 0;
    for (let p = 0; p < a.length; p += 4) {
      const d = Math.max(Math.abs(a[p] - b[p]), Math.abs(a[p + 1] - b[p + 1]),
        Math.abs(a[p + 2] - b[p + 2]), Math.abs(a[p + 3] - b[p + 3]));
      if (d) { diff++; if (d > maxd) maxd = d; }
    }
    if (diff) bad++;
    rows.push(`帧 ${String(i).padStart(2)}  差异像素 ${String(diff).padStart(5)}  最大通道差 ${maxd}`);
  }
  console.log(rows.join("\n"));
  console.log(bad ? `\n${bad} / ${n} 帧有差异` : `\n全部 ${n} 帧 RGBA 像素一致`);
  return bad === 0;
}

// ---------- 入口 ----------
try {
  if (arg.compare) {
    process.exitCode = compare(arg.in ?? "out/default", arg.compare) ? 0 : 1;
  } else {
    if (!arg.in) { console.log(USAGE); process.exit(1); }
    const loaded = loadFrames(arg.in);
    if (arg.all) {
      reportAll(loaded, arg.fps ? +arg.fps : null);
    } else if (arg.frame != null) {
      const idx = Math.max(0, Math.min(loaded.frames.length - 1, +arg.frame));
      if (arg.row != null) reportLine(loaded, idx, "row", +arg.row);
      else if (arg.col != null) reportLine(loaded, idx, "col", +arg.col);
      else reportAscii(loaded, idx, arg.mode ?? "ascii", +(arg.width ?? 96), !!arg.full);
    } else {
      console.log(USAGE);
    }
  }
} catch (e) {
  console.error(`错误：${e.message}`);
  process.exit(1);
}
