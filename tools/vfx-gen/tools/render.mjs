// 渲染器：一个效果模块 → 帧序列 PNG + 图集 + sheet.json + 量化自检报告
//
//   node tools/render.mjs --fx fx/earth/meteor-impact.js --out out/meteor
//   node tools/render.mjs --fx fx/earth/meteor-impact.js --frames 24 --fps 24 --scale 3 --seed 7
//
// 设计约束：帧是逐帧顺序推进的（粒子/物理有状态），所以一次渲染必须从 t=0 走到尾，
// 不能随机访问某帧，否则状态不一致。

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createFrame, createFx, composite, createAct, actSpan, actTiming, backdrop, BACKDROPS } from "../core/index.js";
import { fit } from "../core/color.js";
import { encodePng, upscale, packSheet } from "./png.mjs";
import { checkParams, describeParams } from "./params.mjs";
import { encodeGif, verifyGif } from "./gif.mjs";
import { jsonObject, loadRecipe, recipeEffect, saveRecipe, snapshotOptions } from "../lib/recipe.mjs";
import { auditBudget, resolveBudget } from "../lib/budget.mjs";
import { checkPixelClusters } from "../lib/pixel-quality.mjs";
import { bakeFoleyMaster, bakeImportedAudio, createSoundRecorder, soundFiles } from "../lib/sound.mjs";
import { normalizeAudioEdit } from "../lib/audio-edit.mjs";
import { addAutomaticCues, foleyPlan, foleySignal } from "../lib/foley-plan.mjs";
import { publishRender } from "./output.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

function argv() {
  const a = process.argv.slice(2), o = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith("--")) o[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith("--") ? a[++i] : true;
  }
  return o;
}

function runError(error) {
  console.error(error.message);
  process.exit(1);
}

const raw = argv();
if (raw.help || (!raw.fx && !raw.recipe) || (raw.fx && raw.recipe)) {
  console.error("usage: node tools/render.mjs (--fx <effect.js> | --recipe <file>) [--out DIR] [--opts JSON] [--vars JSON] [--save FILE] [--budget [JSON]]");
  console.error("render: [--frames N] [--fps N] [--scale N] [--seed N] [--shake 0..1] [--bg hex|ground|sky|dark|light|black] [--gif] [--gifbg hex]");
  process.exit(raw.help ? 0 : 1);
}

const renderKeys = ["frames", "fps", "scale", "seed", "shake", "bg", "gif", "gifbg"];
let recipe, arg, parsed, fxPath, fxId, savePath, budgetInput, audioEdit, importedAudio;
try {
  if (raw.vars && !raw.recipe) throw new Error("--vars 只能与 --recipe 一起使用");
  for (const name of ["fx", "recipe", "save", "out"]) {
    if (raw[name] === true) throw new Error(`--${name} 缺少路径`);
  }
  const vars = raw.vars ? jsonObject(raw.vars, "--vars") : {};
  recipe = raw.recipe ? loadRecipe(resolve(ROOT, raw.recipe), vars) : null;
  for (const key of Object.keys(recipe?.render ?? {})) {
    if (!renderKeys.includes(key)) throw new Error(`未知配方 render 字段：${key}`);
  }
  arg = { ...recipe?.render, ...raw };
  if (recipe || arg.save) {
    const effect = recipeEffect(ROOT, recipe?.fx ?? raw.fx);
    fxPath = effect.path;
    fxId = effect.id;
  } else {
    fxPath = resolve(ROOT, raw.fx);
    fxId = raw.fx;
  }
  if (arg.save) {
    savePath = resolve(ROOT, arg.save);
    if (existsSync(savePath)) throw new Error(`--save 路径已存在：${savePath}`);
  }
  parsed = { ...recipe?.opts, ...(arg.opts ? jsonObject(arg.opts, "--opts") : {}) };
  if (arg["audio-edit"] !== undefined) audioEdit = normalizeAudioEdit(jsonObject(arg["audio-edit"], "--audio-edit"));
  if (audioEdit?.asset || arg["audio-file"] !== undefined) {
    if (!audioEdit?.asset || typeof arg["audio-file"] !== "string") throw new Error("替换音轨需要 --audio-file");
    importedAudio = readFileSync(resolve(ROOT, arg["audio-file"]));
  }
  if (recipe?.budget !== undefined || arg.budget !== undefined) {
    budgetInput = { ...recipe?.budget, ...(arg.budget === true || arg.budget === undefined ? {} : jsonObject(arg.budget, "--budget")) };
  }
} catch (e) {
  runError(e);
}

let mod;
try { mod = await import(pathToFileURL(fxPath).href); }
catch (e) { runError(new Error(`无法加载效果 "${fxId}"：${e.message}`)); }
const meta = mod.meta ?? {};
const [W, H] = meta.size ?? [128, 128];
const [OX, OY] = meta.origin ?? [W / 2, H];
const duration = meta.duration ?? 1;

const { errors, warnings: paramWarnings, resolved: extra } = checkParams(meta, parsed);
if (errors.length) {
  console.error(`\n[参数错误] ${meta.name ?? fxId}`);
  errors.forEach((e) => console.error(`  x ${e}`));
  console.error(`\n该效果的参数：\n${describeParams(meta)}`);
  process.exit(1);
}
paramWarnings.forEach((w) => console.error(`  ! ${w}`));

function integer(value, name, min, max) {
  const v = typeof value === "number" || typeof value === "string" && value.trim() ? Number(value) : NaN;
  if (!Number.isInteger(v) || v < min || v > max) runError(new Error(`${name} 必须是 ${min}～${max} 之间的整数`));
  return v;
}
function hexBg(value, label) {
  if (typeof value !== "string" || !/^#?[\da-f]{1,6}$/i.test(value)) runError(new Error(`${label} 不是有效的十六进制底色`));
  return Number("0x" + value.replace("#", ""));
}

const fps = integer(arg.fps ?? meta.fps ?? 24, "--fps", 1, 120);
const seed = integer(arg.seed ?? extra.seed ?? meta.options?.seed ?? 1, "--seed", 0, 2147483647);
const scale = integer(arg.scale ?? 1, "--scale", 1, 8);
const outDir = resolve(ROOT, arg.out ?? "out/default");
const isScene = BACKDROPS.includes(arg.bg);
const bg = arg.bg == null || isScene ? null : hexBg(arg.bg, "--bg");
const bleed = !!meta.bleed;
if (arg.gif !== undefined && typeof arg.gif !== "boolean") runError(new Error("gif 必须是布尔值，命令行只传 --gif"));
const wantGif = !!arg.gif || isScene;
const explicitGifBg = arg.gifbg == null ? null : hexBg(arg.gifbg, "--gifbg");
const gifBg = wantGif
  ? explicitGifBg ?? (isScene ? backdrop(arg.bg, W, H, Math.round(OY + (extra.y ?? 0))) : 0x12141a)
  : null;
const gifFrames = wantGif ? [] : null;
const shake = typeof arg.shake === "boolean" ? NaN : Number(arg.shake ?? 1);
if (!Number.isFinite(shake) || shake < 0 || shake > 1) runError(new Error("--shake 必须在 0 到 1 之间"));
let budget, standaloneSound;
try {
  if (budgetInput) budget = resolveBudget(budgetInput, { bleed });
  if (mod.buildAct) mod = { ...mod, act: mod.buildAct({ ...extra, seed }) };
  if (!mod.act && mod.buildSound) standaloneSound = mod.buildSound({ ...extra, seed, fps });
} catch (e) { runError(e); }
let savedOptions;
if (savePath) {
  try { savedOptions = snapshotOptions(meta, extra, seed); }
  catch (e) { runError(e); }
}
const performed = !!mod.act;
const span = performed ? actSpan(mod) : null;
const heldFrames = (mod.act?.hits ?? []).filter(h => h.t >= span.from && h.t <= span.to)
  .reduce((n, h) => n + Math.ceil(Math.max(0, (h.stop ?? 0) * fps - 1e-9)), 0);
const naturalFrames = performed && !meta.loop
  ? Math.ceil((span.to - span.from) * fps - 1e-9) + heldFrames + 1
  : Math.round(duration * fps);
const frames = integer(arg.frames ?? Math.max(1, naturalFrames), "--frames", 1, 1200);
const frameBoundaryMs = i => Math.round(i * 1000 / fps);

const frame = createFrame(W, H, -OX, -OY);
const rgba = new Uint8ClampedArray(W * H * 4);
const pixelQuality = meta.pixelQuality;
const referenceColors = pixelQuality?.requiredPatch?.length
  ? fit(extra.palette ?? meta.options.palette, meta.options.palette.length) : null;
const transparent = (budget || pixelQuality) && bg !== null ? new Uint8ClampedArray(W * H * 4) : null;
const pixelChecks = [];
const fx = (performed ? createAct : createFx)(mod, { ...extra, seed });
const shifted = performed ? createFrame(W, H, -OX, -OY) : null;

// Shift the painted layers together; keep the export pivot and preview backdrop fixed.
function moveFrame(from, [x, y]) {
  const dx = Math.round(x * shake), dy = Math.round(y * shake);
  if (!dx && !dy) return from;
  const left = Math.max(0, -dx), right = Math.min(W, W - dx);
  const top = Math.max(0, -dy), bottom = Math.min(H, H - dy);
  for (const layer of ["color", "light"]) {
    shifted[layer].fill(0);
    if (right <= left) continue;
    for (let row = top; row < bottom; row++) {
      shifted[layer].set(from[layer].subarray(row * W + left, row * W + right), (row + dy) * W + left + dx);
    }
  }
  return shifted;
}

const stats = [];
const raws = [];
const soundProfile = performed ? mod.act.audio : standaloneSound;
const autoSound = meta.audio !== false;
const naturalSound = autoSound ? foleyPlan(meta, fxId, extra) : {};
const originX = OX + (extra.x ?? 0);
const recorder = createSoundRecorder({ ...naturalSound, ...soundProfile, fps, seed, width: W, originX, flip: extra.flip });
const signal = autoSound && !naturalSound.master && !naturalSound.cues && !standaloneSound?.cues?.length && foleySignal(W, H);
const cues = (standaloneSound?.cues ?? []).slice().sort((a, b) => a.t - b.t);
let nextCue = 0, lastMotionTime = 0;
let nextFrame = 0;
if (performed) {
  fx.onHit = fx.onSound = (cue) => {
    if (cue.soundId && nextFrame < frames) recorder.cue(cue, frameBoundaryMs(nextFrame));
  };
}

for (let i = 0; i < frames; i++) {
  const timeMs = frameBoundaryMs(i);
  const motionTime = meta.loop && fx.t >= duration ? fx.t % duration : fx.t;
  if (motionTime < lastMotionTime) nextCue = 0;
  while (nextCue < cues.length && cues[nextCue].t <= motionTime + 1e-9) recorder.cue(cues[nextCue++], timeMs);
  recorder.frame(timeMs, motionTime);
  lastMotionTime = motionTime;
  frame.color.fill(0);
  frame.light.fill(0);
  if (performed) fx.draw(frame);
  else {
    fx.draw(frame, "back");
    fx.draw(frame, "front");
  }
  if (signal) signal.observe(frame);
  const painted = performed ? moveFrame(frame, fx.shake) : frame;
  composite(painted, rgba, bg, 1);
  const inspectPixels = pixelQuality && i < pixelQuality.until * fps - 1e-9;
  const sourcePixels = transparent && (budget || inspectPixels) ? composite(painted, transparent, null, 1) : rgba;
  if (inspectPixels) {
    const checks = i < (pixelQuality.requiredPatchUntil ?? pixelQuality.until) * fps - 1e-9
      ? pixelQuality : { ...pixelQuality, requiredPatch: null };
    const { error, ...result } = checkPixelClusters(sourcePixels, W, H, checks, i, referenceColors);
    if (error) runError(new Error(`[像素质检失败] ${meta.name ?? fxId}：${error}`));
    pixelChecks.push(result);
  }

  // GIF 必须不透明：合成到给定底色，否则光晕会出现白边
  if (wantGif) {
    const g = new Uint8ClampedArray(W * H * 4);
    composite(painted, g, gifBg, 1);
    gifFrames.push(g);
  }

  const buf = new Uint8ClampedArray(rgba);
  raws.push(buf);

  let ink = 0, lit = 0, opaque = 0;
  let minX = W, minY = H, maxX = -1, maxY = -1;
  const hueBins = new Array(12).fill(0);
  for (let p = 0; p < W * H; p++) {
    const a = buf[p * 4 + 3];
    if (a > 8) {
      ink++;
      if (a > 200) opaque++;
      const x = p % W, y = (p / W) | 0;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      const r = buf[p * 4], g = buf[p * 4 + 1], b = buf[p * 4 + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx - mn > 24 && mx > 40) {
        let hh;
        if (mx === r) hh = ((g - b) / (mx - mn) + 6) % 6;
        else if (mx === g) hh = (b - r) / (mx - mn) + 2;
        else hh = (r - g) / (mx - mn) + 4;
        hueBins[Math.floor(hh * 2) % 12]++;
      }
    }
    if (painted.light[p] & 0xffffff) lit++;
  }
  let budgetStats;
  if (budget) {
    const pixels = sourcePixels;
    const colors = new Set();
    let count = 0, edge = Infinity;
    for (let p = 0; p < W * H; p++) {
      const j = p * 4;
      if (pixels[j + 3] <= 8) continue;
      count++;
      colors.add((pixels[j] << 16) | (pixels[j + 1] << 8) | pixels[j + 2]);
      const x = p % W, y = (p / W) | 0;
      edge = Math.min(edge, x, y, W - x - 1, H - y - 1);
    }
    budgetStats = { inkRaw: count / (W * H) * 100, lightRaw: lit / (W * H) * 100, edge, colors: colors.size };
  }
  // These events take effect on the next frame we draw, including any preceding hit stop.
  nextFrame = i + 1;
  fx.update(1 / fps);
  stats.push({
    i,
    t: +(i / fps).toFixed(3),
    ink: +((ink / (W * H)) * 100).toFixed(2),
    opaque: +((opaque / (W * H)) * 100).toFixed(2),
    light: +((lit / (W * H)) * 100).toFixed(2),
    bbox: maxX < 0 ? null : [minX, minY, maxX - minX + 1, maxY - minY + 1],
    hue: hueBins,
    ...budgetStats,
  });
}

const audit = budget ? auditBudget(budget, stats) : null;
if (audit?.errors.length) {
  console.error("[超预算] " + fxId);
  for (const error of audit.errors) console.error("  x " + error);
  process.exit(1);
}

// ---- 图集：近似正方形，使用与游戏工坊兼容的列优先排布
const cols = Math.max(1, Math.ceil(Math.sqrt(frames * H / W)));
const rows = Math.ceil(frames / cols);
const packed = packSheet(raws, W, H, cols, rows);
const sheetSrc = scale > 1 ? upscale(packed.width, packed.height, packed.data, scale) : packed.data;

const union = stats.reduce((a, s) => {
  if (!s.bbox) return a;
  const [x, y, w, h] = s.bbox;
  return { x0: Math.min(a.x0, x), y0: Math.min(a.y0, y), x1: Math.max(a.x1, x + w), y1: Math.max(a.y1, y + h) };
}, { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
const bounds = union.x1 < 0 ? null : {
  x: union.x0 - OX,
  y: union.y0 - OY,
  width: union.x1 - union.x0,
  height: union.y1 - union.y0,
};

// 图集坐标用 sheet.png 的像素；单帧 PNG 和诊断仍用原画布坐标。
const cell = { w: W * scale, h: H * scale };
const atlasBounds = bounds && {
  x: bounds.x * scale, y: bounds.y * scale,
  width: bounds.width * scale, height: bounds.height * scale,
};
// 先对累计时间取整，再相减，避免每帧取整的误差累积。
const durationMs = frameBoundaryMs(frames);
let sound;
try {
  if (importedAudio) {
    sound = bakeImportedAudio(importedAudio, durationMs, { ...naturalSound, ...soundProfile, loop: meta.loop, edit: audioEdit });
  } else if (!recorder.hasCues() && naturalSound.master) {
    const { file, markers } = naturalSound.master;
    sound = bakeFoleyMaster(file, durationMs, {
      ...naturalSound, loop: meta.loop, swap: extra.flip || extra.direction === "counterclockwise",
      markers: markers.filter(marker => marker.timeMs < durationMs), edit: audioEdit,
    });
  } else if (autoSound || recorder.hasCues()) {
    if (autoSound && !recorder.hasCues()) {
      addAutomaticCues(recorder, naturalSound, signal?.readings ?? [],
        { fps, frameBoundaryMs, frames, loop: meta.loop, originX, flip: extra.flip });
    }
    sound = recorder.bake(durationMs, { loop: meta.loop, profile: naturalSound.profile, edit: audioEdit });
  }
} catch (error) { runError(error); }
const sheet = {
  frames: stats.map((s, i) => ({
    filename: `frames/f${String(i).padStart(3, "0")}.png`,
    frame: { x: (i % cols) * cell.w, y: Math.floor(i / cols) * cell.h, ...cell },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, ...cell },
    sourceSize: cell,
    duration: frameBoundaryMs(i + 1) - frameBoundaryMs(i),
  })),
  meta: {
    app: "vfx-gen",
    version: "1",
    image: "sheet.png",
    format: "RGBA8888",
    size: { w: packed.width * scale, h: packed.height * scale },
    scale: String(scale),
    frameTags: [{ name: "animation", from: 0, to: frames - 1, direction: "forward" }],
    vfxgen: {
      effect: fxId,
      version: meta.name ?? "",
      bounds: atlasBounds,
      anchor: { x: OX * scale, y: OY * scale },
      durationMs: frameBoundaryMs(frames),
      frameMs: frameBoundaryMs(1),
      loop: !!meta.loop,
      sampling: "point",
      seed,
      ...(performed ? { act: actTiming(mod) } : {}),
      ...(sound ? { audio: sound.metadata } : {}),
    },
  },
};

// ---- 量化自检
const peak = stats.reduce((b, s) => (s.ink > b.ink ? s : b), stats[0]);
const first = stats[0], last = stats[stats.length - 1];
const lightPeak = stats.reduce((b, s) => (s.light > b.light ? s : b), stats[0]);
const empty = stats.filter((s) => s.ink < 0.05).length;
const tailFrom = Math.floor(stats.length * 0.66);
const deadTail = stats.slice(tailFrom).filter((s) => s.ink < 0.6).length;
const tailInk = stats.slice(tailFrom).map((s) => s.ink);
const tiny = stats.filter((s) => s.ink > 0 && s.ink < 1).length;
const report = {
  effect: meta.name, size: [W, H], origin: [OX, OY], fps, frames, scale, seed,
  sheet: sheet.meta.size, columns: cols, rows,
  peakFrame: peak.i, peakInk: peak.ink,
  lightPeakFrame: lightPeak.i, lightPeakPct: lightPeak.light,
  emptyFrames: empty, nearEmptyFrames: tiny, deadTailFrames: deadTail, bleed,
  bounds, firstLastInk: [first.ink, last.ink],
  ...(audit ? { budget: { limits: audit.limits, measured: audit.measured } } : {}),
  ...(pixelQuality ? { pixelQuality: { limits: pixelQuality, frames: pixelChecks } } : {}),
  warnings: bg !== null ? [] : [
    empty ? `${empty} 帧完全空白（首尾空帧在播放时会闪一下）` : null,
    peak.ink > 55 ? `峰值墨量 ${peak.ink}% 偏高，可能糊成一团` : null,
    peak.ink < 3 ? `峰值墨量仅 ${peak.ink}%，主体过小` : null,
    !bleed && bounds && (bounds.x < -OX + 1 || bounds.y < -OY + 1 || bounds.x + bounds.width > W - OX - 1 || bounds.y + bounds.height > H - OY - 1)
      ? "内容贴边，放大或移动后会被裁切" : null,
    deadTail >= 3 ? `尾段 ${deadTail} 帧墨量 <0.6%，收尾会显得"断掉"` : null,
    meta.loop && Math.abs(first.ink - last.ink) > 6 ? `声明循环但首末墨量差 ${Math.abs(first.ink - last.ink).toFixed(1)}%，循环会跳` : null,
  ].filter(Boolean),
};
const gifBuf = wantGif ? encodeGif(gifFrames, W, H, { fps, loop: meta.loop ? 0 : 1, tailHold: 3 }) : null;
const verifiedGif = gifBuf ? verifyGif(gifBuf) : null;
if (verifiedGif && !verifiedGif.ok) runError(new Error("GIF 结构异常：" + verifiedGif.problems.join("; ")));

try {
  publishRender(outDir, (stage, frameDir) => {
    for (const [i, buf] of raws.entries()) {
      writeFileSync(resolve(frameDir, `f${String(i).padStart(3, "0")}.png`), encodePng(W, H, buf));
    }
    writeFileSync(resolve(stage, "sheet.png"), encodePng(packed.width * scale, packed.height * scale, sheetSrc));
    writeFileSync(resolve(stage, "sheet.json"), JSON.stringify(sheet, null, 1));
    writeFileSync(resolve(stage, "metrics.json"), JSON.stringify(report, null, 1));
    if (gifBuf) writeFileSync(resolve(stage, "preview.gif"), gifBuf);
    if (sound) {
      for (const [name, wav] of sound.files) writeFileSync(resolve(stage, name), wav);
      writeFileSync(resolve(stage, "sfx.json"), JSON.stringify(sound.metadata, null, 1));
    }
  }, ["preview.gif", ...new Set([...soundFiles, ...(sound?.files.keys() ?? [])])]);
} catch (e) { runError(e); }

console.log(`\n${meta.name ?? fxId}  ${W}x${H}  ${frames}帧 @${fps}fps  scale ${scale}`);
console.log(`图集 ${packed.width * scale}x${packed.height * scale}  ${cols}列x${rows}行`);
console.log(`峰值 帧${peak.i} ${peak.ink}%  |  发光峰值 帧${lightPeak.i} ${lightPeak.light}%`);
console.log(`空白帧 ${empty}  近空帧 ${tiny}  尾段墨量 ${tailInk.join("/")}  包围盒 ${bounds ? `${bounds.width}x${bounds.height}` : "无"}`);
if (report.warnings.length) report.warnings.forEach((w) => console.log(`  ! ${w}`));
if (verifiedGif) {
  const v = verifiedGif;
  console.log(`GIF ${(gifBuf.length / 1024).toFixed(1)}KB  ${v.frames} 帧  ${v.w}x${v.h}  调色板 ${v.gctSize / 3} 色  结构自检通过`);
}
if (savePath) {
  const render = { fps, frames, scale, seed, shake, gif: wantGif };
  if (arg.bg != null) render.bg = arg.bg;
  if (arg.gifbg != null) render.gifbg = arg.gifbg;
  try {
    mkdirSync(dirname(savePath), { recursive: true });
    saveRecipe(savePath, { fx: fxId, opts: savedOptions, render, budget });
  } catch (e) { runError(e); }
  console.log(`配方已固化：${savePath}`);
}
console.log(`→ ${outDir}`);
