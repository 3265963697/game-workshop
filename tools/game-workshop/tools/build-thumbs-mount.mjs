// 飞剑和剑体挑静态帧，挂载示例交给动画脚本同时生成条带和封面。
// 用法：node tools/build-thumbs-mount.mjs [--only trail/moon] [--force]
// 注意：脚本不删任何目录，work 目录保留在 .tmp-thumbs/ 下，需要时手动清一次。
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { decodePng, encodePng, crop, bounds } from "../lib/png.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url)).replace(/[\\/]tools$/, "");
const OUT = path.join(ROOT, "app", "thumbs");
const TMP = path.join(ROOT, ".tmp-thumbs");
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(TMP, { recursive: true });

const SIZE = 120;      // 输出缩略图边长
const INNER = 108;     // 内容最长边（留 6px 边距）
const SWORD_FRAMES = 24;

const sword = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/sword.json"), "utf8"));
const only = process.argv.includes("--only") ? process.argv[process.argv.indexOf("--only") + 1] : null;
const force = process.argv.includes("--force");

if (!only || /^(trail|afterimage|layerfx)\//.test(only)) {
  execFileSync(process.execPath, ["tools/build-thumbs-anim.mjs","--mounts",...process.argv.slice(2)],
    {cwd:ROOT,stdio:"inherit"});
}

/**
 * 从图集里挑一帧并裁到内容包围盒。
 *
 * 原版卡片是实时播放，静态缩略图只能选一帧，规则要让"一眼认出效果"：
 *  - layerfx（作用在角色上，改变角色外观）：在"像素数 ≥ 峰值 85%"的帧里取居中那一帧。
 *    消失类会停在"裂开/溶解到一半"，出现类会停在"刚成形的后段"，都不会停在空白帧。
 *  - 其余（飞剑 / 刀光 / 残影）：取"和第 1 帧差异最大、且像素数不低于峰值 50%"的帧，
 *    这样飞剑不会停在天上的第 1 帧，刀光停在第 1 次挥砍最亮的那一帧。
 */
function bestFrame(sheetFile, metaFile, kind) {
  const sheet = decodePng(fs.readFileSync(sheetFile));
  const meta = JSON.parse(fs.readFileSync(metaFile, "utf8"));
  const list = meta.frames || [];
  const rows = [];
  for (let i = 0; i < list.length; i++) {
    const f = list[i].frame || list[i];
    if (!f || !f.w || !f.h) continue;
    const piece = crop(sheet, f.x, f.y, f.w, f.h);
    let opaque = 0;
    for (let p = 3; p < piece.data.length; p += 4) if (piece.data[p] > 8) opaque++;
    rows.push({ piece, opaque, index: i, w: f.w, h: f.h });
  }
  if (!rows.length) return { best: null, total: 0 };

  const peak = Math.max(...rows.map((r) => r.opaque));
  const ref = rows[0].piece;
  const sameSize = (a, b) => a.w === b.w && a.h === b.h;
  let pick = rows[0];

  if (kind === "layerfx") {
    const cand = rows.filter((r) => r.opaque >= peak * 0.85);
    pick = cand.length ? cand[Math.floor((cand.length - 1) / 2)] : rows[0];
  } else {
    let bestScore = -1;
    for (const r of rows) {
      if (r.opaque < peak * 0.5) continue;
      let score = 0;
      if (sameSize(r.piece, ref)) {
        const a = r.piece.data, b = ref.data;
        for (let p = 0; p < a.length; p += 4) {
          if (a[p + 3] <= 8) continue;
          const da = b[p + 3] <= 8 ? 255
            : Math.abs(a[p] - b[p]) + Math.abs(a[p + 1] - b[p + 1]) + Math.abs(a[p + 2] - b[p + 2]);
          if (da > 48) score++;
        }
      } else {
        score = r.opaque;
      }
      if (score > bestScore) { bestScore = score; pick = r; }
    }
  }

  const bb = bounds(pick.piece);
  const img = bb ? crop(pick.piece, bb.x, bb.y, bb.w, bb.h) : pick.piece;
  return {
    best: { img, opaque: pick.opaque, coverage: pick.opaque / (pick.w * pick.h), index: pick.index, w: bb ? bb.w : pick.w, h: bb ? bb.h : pick.h },
    total: rows.length,
  };
}

/** 等比放大到长边 INNER，再居中 pad 成 SIZE×SIZE，透明底 */
const SRC_PNG = path.join(TMP, ".__src.png");
function writeThumb(piece, dest) {
  fs.writeFileSync(SRC_PNG, encodePng(piece));
  const scale = INNER / Math.max(piece.w, piece.h);
  const w = Math.max(1, Math.round(piece.w * scale));
  const h = Math.max(1, Math.round(piece.h * scale));
  const px = Math.floor((SIZE - w) / 2);
  const py = Math.floor((SIZE - h) / 2);
  execFileSync("ffmpeg", [
    "-y", "-v", "error", "-i", SRC_PNG,
    "-vf", `format=rgba,scale=${w}:${h}:flags=neighbor,pad=${SIZE}:${SIZE}:${px}:${py}:color=black@0`,
    "-frames:v", "1", "-pix_fmt", "rgba", dest,
  ], { stdio: "ignore" });
}

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/catalog.zh.json"), "utf8"));
const targets = catalog.filter((p) => ["flying-sword", "sword-style"].includes(p.kind));
let done = 0, skipped = 0;
const failed = [];
const report = [];

for (const p of targets) {
  if (only && p.id !== only) continue;
  const dest = path.join(OUT, p.id.replace(/\//g, "__") + ".png");
  if (fs.existsSync(dest) && !force) { skipped++; continue; }
  const work = path.join(TMP, p.id.replace(/\//g, "__"));
  fs.mkdirSync(work, { recursive: true });
  try {
    if (p.kind === "flying-sword") {
      execFileSync(process.execPath, ["cli.cjs", "render", p.id, "--out", work,
        "--options", JSON.stringify({ frameCount: SWORD_FRAMES, frameMs: 40, light: 0 })], { cwd: ROOT, stdio: "ignore" });
    } else if (p.kind === "sword-style") {
      /* blade/* 不能单独 render，只能借一把飞剑把 sword 参数覆盖成该剑体 */
      const spec = sword.presets[p.id.split("/")[1]]?.spec;
      if (!spec) throw new Error("剑体预设里没有这款");
      execFileSync(process.execPath, ["cli.cjs", "render", "swords/sky-sword", "--out", work,
        "--options", JSON.stringify({ frameCount: SWORD_FRAMES, frameMs: 40, light: 0, sword: spec })], { cwd: ROOT, stdio: "ignore" });
    }
    const { best, total } = bestFrame(path.join(work, "sheet.png"), path.join(work, "sheet.json"), p.kind === "layerfx" ? "layerfx" : "other");
    if (!best) throw new Error("图集里没有可用帧");
    writeThumb(best.img, dest);
    report.push({ id: p.id, frame: `${best.index + 1}/${total}`, size: `${best.w}x${best.h}`, cover: +(best.coverage * 100).toFixed(1) });
    done++;
  } catch (e) {
    failed.push(p.id + ": " + String(e.message).slice(0, 90));
  }
}

report.sort((a, b) => a.cover - b.cover);
console.log(JSON.stringify({
  total: targets.length, done, skipped, failed: failed.length,
  lowest: report.slice(0, 10),
  failedIds: failed.slice(0, 12),
}, null, 1));
