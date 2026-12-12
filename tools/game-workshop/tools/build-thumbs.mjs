// 生成 pixelfx 卡片和大图共用的静态缩略图。
// 用法：node tools/build-thumbs.mjs [--only ice/frost-nova] [--force]
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng, encodePng } from "../lib/png.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const OUT = path.join(ROOT, "app", "thumbs");
const TMP = path.join(ROOT, ".tmp-thumbs", "pixelfx-poster");
const SAMPLES = 25;
const SIZE = 120;
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "app", "data", "catalog.zh.json"), "utf8"));
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const force = process.argv.includes("--force");
const list = catalog.filter((p) => p.kind === "pixelfx" && (!only || p.id === only));
if (!list.length) throw new Error(`没有匹配的预设：${only}`);

function frameInfo(sheet, { x, y, w, h }, at) {
  let ink = 0, white = 0;
  let left = w, top = h, right = -1, bottom = -1;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const i = ((y + dy) * sheet.w + x + dx) * 4;
      const alpha = sheet.data[i + 3];
      if (alpha < 16) continue;
      ink += alpha;
      left = Math.min(left, dx);
      top = Math.min(top, dy);
      right = Math.max(right, dx);
      bottom = Math.max(bottom, dy);
      if (alpha >= 224 && Math.min(sheet.data[i], sheet.data[i + 1], sheet.data[i + 2]) >= 235) white++;
    }
  }
  return {
    at, ink, flash: white >= w * h * 0.8,
    x: x + left, y: y + top, w: right - left + 1, h: bottom - top + 1,
  };
}

function pickFrame(sheet, frames) {
  let at = 0;
  const visible = frames.map(({ frame, duration }) => {
    const row = frameInfo(sheet, frame, at + duration / 2);
    at += duration;
    return row;
  }).filter((row) => row.ink > 0);
  let candidates = visible.filter((row) => !row.flash);
  if (!candidates.length) candidates = visible;
  if (!candidates.length) throw new Error("没有可见帧");
  const peak = Math.max(...candidates.map((row) => row.ink));
  // 只在效果成形的区间找中点，淡入和消散时剩下的几粒像素不算。
  const active = candidates.filter((row) => row.ink >= peak * 0.3);
  const span = active.at(-1).at - active[0].at;
  const middle = active[0].at + span / 2;
  const distance = (row) => Math.abs(row.at - middle);
  // 中间三分之一里优先用画面更饱满的帧。若效果有断档，就取最接近中间的可见帧。
  const center = active.filter((row) => distance(row) <= span / 6);
  if (!center.length) return active.reduce((best, row) => distance(row) < distance(best) ? row : best);
  return center.reduce((best, row) => row.ink > best.ink ||
    (row.ink === best.ink && distance(row) < distance(best)) ? row : best);
}

function poster(sheet, frame) {
  const scale = (SIZE - 12) / Math.max(frame.w, frame.h);
  const w = Math.max(1, Math.round(frame.w * scale));
  const h = Math.max(1, Math.round(frame.h * scale));
  const left = Math.floor((SIZE - w) / 2), top = Math.floor((SIZE - h) / 2);
  const data = Buffer.alloc(SIZE * SIZE * 4);
  for (let y = 0; y < h; y++) {
    const sy = frame.y + Math.floor((y + 0.5) * frame.h / h);
    for (let x = 0; x < w; x++) {
      const sx = frame.x + Math.floor((x + 0.5) * frame.w / w);
      const from = (sy * sheet.w + sx) * 4;
      sheet.data.copy(data, ((y + top) * SIZE + x + left) * 4, from, from + 4);
    }
  }
  return encodePng({ w: SIZE, h: SIZE, data });
}

let done = 0, skipped = 0;
const failed = [];
for (const p of list) {
  const name = p.id.replace(/\//g, "__") + ".png";
  const dest = path.join(OUT, name);
  if (fs.existsSync(dest) && !force) { skipped++; continue; }
  try {
    const frameMs = Math.max(10, Math.round(p.duration * 1000 / SAMPLES));
    execFileSync(process.execPath, ["cli.cjs", "render", p.id, "--out", TMP,
      "--options", JSON.stringify({ frameCount: SAMPLES, frameMs })],
      { cwd: ROOT, stdio: "ignore" });
    const sheet = decodePng(fs.readFileSync(path.join(TMP, "sheet.png")));
    const { frames } = JSON.parse(fs.readFileSync(path.join(TMP, "sheet.json"), "utf8"));
    fs.writeFileSync(dest, poster(sheet, pickFrame(sheet, frames)));
    done++;
  } catch (e) {
    failed.push(`${p.id}: ${e.message}`);
  }
}
console.log(JSON.stringify({ total: list.length, done, skipped, failed }, null, 1));
if (failed.length) process.exitCode = 1;
