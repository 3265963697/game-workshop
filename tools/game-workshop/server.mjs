// 游戏工坊—— 本地服务
// 职责：托管纯静态前端 + 把渲染/挂载/导出请求转给官方 cli.cjs（离线，无网络）
// 启动：node server.mjs [--port 8770]
import { projects, projectFile } from "./lib/projects.mjs";
import { projectPackages, packageLimit } from "./lib/project-package.mjs";
import { cacheManager } from "./lib/cache-manager.mjs";
import { workIndex } from "./app/js/work-index.js";
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import os from "node:os";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { decodePng, encodePng, crop } from "./lib/png.mjs";
import { makeZip } from "./lib/zip.mjs";
import { generatedAudioInfo, generatedCatalog, generatedFormats, generatedRequest, isGenerated, renderImportedTrack, runGenerated, storeGeneratedAudio } from "./lib/vfxgen.mjs";
import { canvasFormats, compositeCanvas } from "./lib/composite.mjs";
import { writeAnimation } from "./lib/animation-export.mjs";
import { godotSpriteFrames } from "./lib/godot-export.mjs";
import { portableOptions } from "./app/js/preset-options.js";
import { isSwordEffect, swordAppearances } from "./lib/sword-appearances.mjs";
import { isOriginalVisibilityAction, originalVisibilityStore } from "./lib/original-visibility.mjs";
import { originalCategoryStore } from "./lib/original-categories.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(ROOT, "app");
const CACHE = path.join(ROOT, ".cache");
const PROJECTS = path.join(ROOT, "projects");
const PRESETS = path.join(ROOT, "user-presets");
const ASSETS = path.join(ROOT, "assets");
const WORK = path.join(ROOT, ".work");
const CLI = path.join(ROOT, "cli.cjs");
const swordLibrary = swordAppearances(ROOT, CACHE);
const workshopState = path.join(ROOT, ".workshop-state");
const packages = projectPackages(ROOT);
const cache = cacheManager(CACHE,workshopState);
const saves = projects(PROJECTS, workshopState);
const originalVisibility = originalVisibilityStore(workshopState);
const originalCategories = originalCategoryStore(workshopState);
for (const d of [CACHE, PROJECTS, ASSETS, WORK]) fs.mkdirSync(d, { recursive: true });

const commandValue = (arg) => process.argv.includes(arg) ? process.argv[process.argv.indexOf(arg) + 1] : undefined;
const PORT = Number(commandValue("--port") ?? 8770);
const HOST = commandValue("--host");
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
  ".webp": "image/webp", ".gif": "image/gif", ".zip": "application/zip",
  ".wav": "audio/wav",
  ".ts": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".plist": "text/plain; charset=utf-8",
};

/* ================= 通用 ================= */
const WORKSHOP_KEYS = ["frameCount", "frameMs", "scale", "flip", "angle", "seed", "light", "palette", "loop", "x", "y", "startMs"];

function runCli(args, cwd = ROOT, swordSprite) {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, WORKSHOP_SWORD_SPRITE: swordSprite || "" };
    execFile(process.execPath, [CLI, ...args], { cwd, env, maxBuffer: 1 << 28 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(String(stderr || stdout || err.message).trim().slice(0, 500)));
      resolve(stdout);
    });
  });
}

function runBin(bin, args, cwd = ROOT) {
  return new Promise((resolve, reject) => {
    execFile(bin, args, { cwd, maxBuffer: 1 << 28 }, (err, stdout, stderr) => {
      if (err) return reject(new Error(String(stderr || err.message).trim().slice(0, 400)));
      resolve(stdout);
    });
  });
}

let ffmpegOk = null;
async function hasFfmpeg() {
  if (ffmpegOk !== null) return ffmpegOk;
  try { await runBin("ffmpeg", ["-version"]); ffmpegOk = true; } catch { ffmpegOk = false; }
  return ffmpegOk;
}

function normalizeOptions(input = {}) {
  const o = {};
  for (const k of WORKSHOP_KEYS) if (input[k] !== undefined && input[k] !== null && input[k] !== "") o[k] = input[k];
  if (input.params && typeof input.params === "object") {
    const p = {};
    for (const [k, v] of Object.entries(input.params)) if (v !== null && v !== undefined) p[k] = v;
    if (Object.keys(p).length) o.params = p;
  }
  // 飞剑「剑体」是一整个对象（剑身/符文/护手/宝石/剑格/剑柄/发光），原样透传
  if (input.sword && typeof input.sword === "object") {
    const sw = {};
    for (const [k, v] of Object.entries(input.sword)) if (v !== null && v !== undefined) sw[k] = v;
    if (Object.keys(sw).length) o.sword = sw;
  }
  return o;
}

async function readSheet(dir) {
  const sheet = JSON.parse(await fsp.readFile(path.join(dir, "sheet.json"), "utf8"));
  const f0 = sheet.frames[0];
  const m = sheet.meta.gameWorkshop || sheet.meta.meowa || sheet.meta.vfxgen || {};
  return {
    frames: sheet.frames.map((f) => ({
      x: f.frame.x, y: f.frame.y, w: f.frame.w, h: f.frame.h,
      duration: f.duration, rotated: !!f.rotated,
    })),
    sheetW: sheet.meta.size.w, sheetH: sheet.meta.size.h,
    frameW: f0.frame.w, frameH: f0.frame.h,
    anchor: m.anchor || { x: f0.frame.w / 2, y: f0.frame.h },
    durationMs: m.durationMs || sheet.frames.reduce((a, f) => a + f.duration, 0),
    loop: m.loop !== false,
    bounds: m.bounds || null,
    ...(m.audio ? { audio: m.audio } : {}),
    ...(sheet.meta.vfxgen ? { generator: "vfx-gen" } : {}),
  };
}

/* ================= 独立特效渲染 ================= */
const inflight = new Map();
const generating = new Map();
const audioFiles = (audio) => audio ? [audio.file, ...Object.values(audio.clips)] : [];
const cachedAudio = (key, file) => path.join(CACHE, `${key}.${file}`);

async function previewImageAudio({ edit, durations, loop }) {
  if (!Array.isArray(durations) || durations.length < 1 || durations.length > 400
    || durations.some(ms => !Number.isSafeInteger(ms) || ms < 1) || typeof loop !== "boolean") {
    throw new Error("动画的音轨时序无效");
  }
  const durationMs = durations.reduce((total, ms) => total + ms, 0);
  if (durationMs > 240_000) throw new Error("音轨预览支持最长 4 分钟的动画");
  const key = crypto.createHash("sha256").update(JSON.stringify(["image-audio", edit, durations, loop])).digest("hex").slice(0, 24);
  const metadata = cachedAudio(key, "audio.json");
  if (inflight.has(key)) return inflight.get(key);
  const job = (async () => {
    if (fs.existsSync(metadata) && fs.existsSync(cachedAudio(key, "sfx.wav"))) {
      return JSON.parse(await fsp.readFile(metadata, "utf8")).audio;
    }
    const { files, metadata: track } = await renderImportedTrack(edit, durationMs, loop);
    const audio = { ...track, imageKey: key, url: `/cache/${key}.${track.file}` };
    for (const [name, wav] of files) await fsp.writeFile(cachedAudio(key, name), wav);
    await fsp.writeFile(metadata, JSON.stringify({ durations, loop, audio }));
    return audio;
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

async function renderGenerated(id, options) {
  const request = await generatedRequest(id, options);
  const { key } = request;
  const png = path.join(CACHE, `${key}.png`);
  const sheet = path.join(CACHE, `${key}.sheet.json`);
  const thumb = path.join(CACHE, `${key}.thumb.png`);
  const manifest = path.join(CACHE, `${key}.json`);
  if (generating.has(key)) return generating.get(key);
  if ([png, sheet, thumb, manifest].every((file) => fs.existsSync(file))) {
    const meta = JSON.parse(await fsp.readFile(manifest, "utf8"));
    if (audioFiles(meta.audio).every(file => fs.existsSync(cachedAudio(key, file)))) return { key, ...meta };
    if (generating.has(key)) return generating.get(key);
  }
  if (generating.size >= 4) throw new Error("自定义特效正在渲染，请稍后重试");

  const job = (async () => {
    const start = path.resolve(CACHE, "vfxgen-");
    const dir = await fsp.mkdtemp(start);
    try {
      await runGenerated(request, dir);
      const meta = await readSheet(dir);
      const { peakFrame } = JSON.parse(await fsp.readFile(path.join(dir, "metrics.json"), "utf8"));
      const previewFrame = path.join(dir, "frames", `f${String(peakFrame).padStart(3, "0")}.png`);
      await Promise.all([
        fsp.copyFile(path.join(dir, "sheet.png"), png),
        fsp.copyFile(path.join(dir, "sheet.json"), sheet),
        fsp.copyFile(previewFrame, thumb),
        ...audioFiles(meta.audio).map(file => fsp.copyFile(path.join(dir, file), cachedAudio(key, file))),
      ]);
      await fsp.writeFile(manifest, JSON.stringify(meta));
      return { key, ...meta };
    } finally {
      // mkdtemp is given an absolute prefix inside CACHE.
      if (path.dirname(dir) === CACHE && dir.startsWith(start)) await fsp.rm(dir, { recursive: true, force: true });
    }
  })().finally(() => generating.delete(key));
  generating.set(key, job);
  return job;
}

async function renderPreset(presetId, options) {
  if (isGenerated(presetId)) return renderGenerated(presetId, options);
  const opts = normalizeOptions(options);
  const sprite = isSwordEffect(presetId) && options?.swordAppearance
    ? await swordLibrary.rendererInput(options.swordAppearance) : null;
  // v2 避免新导出复用带有旧格式标识的图集 JSON。
  const keyOf = (o) => crypto.createHash("sha1").update("R2|" + presetId + JSON.stringify(o) + (sprite ? `|blade-v1:${sprite.hash}` : "")).digest("hex").slice(0, 16);
  const key0 = keyOf(opts);
  const cached = (key) => {
    const png = path.join(CACHE, key + ".png");
    const meta = path.join(CACHE, key + ".json");
    return fs.existsSync(png) && fs.existsSync(meta) ? meta : null;
  };
  const hit0 = cached(key0);
  if (hit0) return { key: key0, ...JSON.parse(await fsp.readFile(hit0, "utf8")) };
  if (inflight.has(key0)) return inflight.get(key0);

  // Render within the atlas limit. Prefer keeping enough frames to show the move.
  const job = (async () => {
    const spriteFile = sprite ? await swordLibrary.stageInput(sprite) : undefined;
    let cur = { ...opts };
    let asked = null;
    const status = (meta) => {
      const shrink = asked && asked !== meta.frames.length ? { from: asked, to: meta.frames.length } : null;
      const scaleLimit = (cur.scale ?? 1) !== (opts.scale ?? 1) || (cur.params?.scale ?? 1) !== (opts.params?.scale ?? 1)
        ? { output: cur.scale ?? 1, effect: cur.params?.scale ?? 1 } : null;
      return { shrink, scaleLimit };
    };
    for (let i = 0; i < 16; i++) {
      const key = keyOf(cur);
      const hit = cached(key);
      if (hit) {
        const meta = JSON.parse(await fsp.readFile(hit, "utf8"));
        return { key, ...meta, ...status(meta) };
      }
      const outDir = path.join(CACHE, "sheet-" + key);
      await fsp.mkdir(outDir, { recursive: true });
      try {
        await runCli(["render", presetId, "--out", outDir, "--options", JSON.stringify(cur)], ROOT, spriteFile);
      } catch (e) {
        const msg = String(e.message || e);
        if (!msg.includes("exceeds the local renderer limit")) throw e;
        const [, w, h, count] = msg.match(/\[canvas (\d+)x(\d+), (\d+) frames\]/) || [];
        const fc = Number(cur.frameCount) || Number(count) || 60;
        const capacity = w && h ? Math.min(Math.floor(24e6 / (w * h)), Math.floor(8192 / w) * Math.floor(8192 / h)) : 0;
        asked ||= fc;
        if (isSwordEffect(presetId) && capacity < Math.min(8, fc)) {
          const scale = cur.scale ?? 1;
          if (scale > 1) { cur = { ...cur, scale: Math.max(1, Math.floor(scale * 0.7)) }; continue; }
          const effectScale = cur.params?.scale ?? 1;
          const min = presetId === "swords/sky-sword" ? 0.3 : presetId === "swords/giant-slash" ? 0.4 : 0.2;
          if (effectScale > min) {
            cur = { ...cur, params: { ...cur.params, scale: Math.max(min, Math.floor(effectScale * 14) / 20) } };
            continue;
          }
        }
        if (fc <= 1) throw new Error("画布超限：单帧也放不下，请调小缩放或减少同时出现的剑数");
        const next = Math.max(1, Math.min(fc - 1, capacity || Math.floor(fc * 0.7)));
        const ms = Math.min(1000, Math.round(asked * (opts.frameMs ?? 33) / next));
        cur = { ...cur, frameCount: next, frameMs: ms };
        continue;
      }
      const meta = await readSheet(outDir);
      await fsp.copyFile(path.join(outDir, "sheet.png"), path.join(CACHE, key + ".png"));
      await fsp.copyFile(path.join(outDir, "sheet.json"), path.join(CACHE, key + ".sheet.json"));
      await fsp.writeFile(path.join(CACHE, key + ".json"), JSON.stringify(meta));
      return { key, ...meta, ...status(meta) };
    }
    throw new Error("画布超限：多次降帧仍未成功");
  })().finally(() => inflight.delete(key0));

  inflight.set(key0, job);
  return job;
}

/* ================= 挂载特效（cli apply） ================= */
/** 把前端 project 落盘到 ROOT 根下（cli 以 project.json 所在目录解析相对素材路径） */
function writeProject(tag, project) {
  const p = JSON.parse(JSON.stringify(project));
  delete p.canvas; // canvas 是本工具的画布窗口，cli 不认识这个字段
  if (Array.isArray(p.frames)) {
    for (const f of p.frames) {
      if (!f.path) throw new Error("frames 缺少 path");
      const abs = path.resolve(ROOT, f.path);
      if (!abs.startsWith(ROOT)) throw new Error("非法素材路径");
      if (!fs.existsSync(abs)) throw new Error("素材缺失：" + f.path);
    }
  }
  const file = path.join(ROOT, `.job-${tag}.json`);
  fs.writeFileSync(file, JSON.stringify(p, null, 1));
  return { file, project: p };
}

async function applyProject(project, sourceKey) {
  const key = crypto.createHash("sha1").update((sourceKey ? `A2|${sourceKey}|` : "A|") + JSON.stringify(project)).digest("hex").slice(0, 16);
  const png = path.join(CACHE, key + ".png");
  const metaPath = path.join(CACHE, key + ".json");
  if (fs.existsSync(png) && fs.existsSync(metaPath)) {
    return { key, ...JSON.parse(await fsp.readFile(metaPath, "utf8")) };
  }
  if (inflight.has(key)) return inflight.get(key);

  const job = (async () => {
    const outDir = path.join(CACHE, "apply-" + key);
    await fsp.mkdir(outDir, { recursive: true });
    let file, frameDir, source;
    try {
      if (sourceKey) {
        // The input is a workshop render, never a user-supplied file path.
        source = JSON.parse(await fsp.readFile(path.join(CACHE, `${sourceKey}.json`), "utf8"));
        const atlas = decodePng(await fsp.readFile(path.join(CACHE, `${sourceKey}.png`)));
        frameDir = await fsp.mkdtemp(path.join(CACHE, "apply-src-"));
        const frames = [];
        for (const [i, f] of source.frames.entries()) {
          const frameFile = path.join(frameDir, `${i}.png`);
          await fsp.writeFile(frameFile, encodePng(crop(atlas, f.x, f.y, f.w, f.h)));
          frames.push({ path: path.relative(ROOT, frameFile), durationMs: f.duration });
        }
        project = { ...project, frames };
      }
      ({ file } = writeProject(key, project));
      await runCli(["apply", path.relative(ROOT, file), "--out", outDir]);
    } finally {
      if (file) await fsp.rm(file, { force: true }).catch(() => {});
      if (frameDir) await fsp.rm(frameDir, { recursive: true, force: true });
    }
    const meta = await readSheet(outDir);
    if (source) {
      if (source.frames.length !== meta.frames.length) throw new Error("叠加效果改变了原动画的帧数");
      meta.frames.forEach((f, i) => { f.duration = source.frames[i].duration; });
      meta.durationMs = source.durationMs;
      meta.loop = source.loop;
      meta.anchor = {
        x: source.anchor.x + Math.round((meta.frameW - source.frameW) / 2),
        y: source.anchor.y + Math.round((meta.frameH - source.frameH) / 2),
      };
      if (source.audio) Object.assign(meta, { audio: source.audio, audioKey: source.audioKey || sourceKey });
    }
    await fsp.copyFile(path.join(outDir, "sheet.png"), png);
    await fsp.copyFile(path.join(outDir, "sheet.json"), metaPath.replace(/\.json$/, ".sheet.json"));
    await fsp.writeFile(metaPath, JSON.stringify(meta));
    return { key, ...meta };
  })().finally(() => inflight.delete(key));

  inflight.set(key, job);
  return job;
}

async function presetSource(layer, item, options, catalog) {
  if (!layer || !["trail", "afterimage", "layerfx"].includes(item.kind)) {
    throw new Error("这种预设不需要来源图层");
  }
  if (item.kind === "trail" && !(Array.isArray(options.keys) && options.keys.length >= 2)) {
    throw new Error("请先标好至少两个刀身关键帧");
  }
  const name = typeof layer.name === "string" ? layer.name.slice(0, 120) : "来源图层";
  if (layer.type === "image") {
    if (typeof layer.assetId !== "string" || !/^[a-z0-9_-]+$/i.test(layer.assetId)
      || !Array.isArray(layer.srcFrames) || !layer.srcFrames.length) throw new Error("来源动画缺少素材");
    const meta = await fsp.readFile(path.join(ASSETS, layer.assetId, "meta.json"), "utf8").then(JSON.parse)
      .catch(() => { throw new Error("找不到来源动画的素材"); });
    const byPath = new Map(meta.frames.map((frame) => [frame.path, frame]));
    const srcFrames = layer.srcFrames.map((frame) => {
      const src = byPath.get(frame?.path);
      if (!src || !/^\d+\.png$/.test(path.posix.basename(src.path)) || src.path !== `assets/${layer.assetId}/${path.posix.basename(src.path)}`) {
        throw new Error("来源动画包含无法读取的帧");
      }
      const duration = Number(frame.duration);
      return { ...src, url: "/" + src.path, duration: duration > 0 && Number.isFinite(duration) ? duration : src.duration };
    });
    return { type: "image", name, assetId: layer.assetId, srcFrames };
  }
  const kind = { pixelfx: "pixelfx", sword: "flying-sword", vfxgen: "vfxgen" }[layer.type];
  const base = kind === "vfxgen" ? (await generatedCatalog()).find((p) => p.id === layer.presetId)
    : catalog.find((p) => p.id === layer.presetId);
  if (!kind || base?.kind !== kind || !layer.options || typeof layer.options !== "object" || Array.isArray(layer.options) || item.kind === "trail") {
    throw new Error("无法保存这个来源图层");
  }
  return { type: layer.type, name, presetId: layer.presetId, options: portableOptions(kind, layer.options) };
}

async function renderSavedPreset(record) {
  if (!record.source) {
    if (/^(trail|afterimage|layerfx)\//.test(record.presetId)) return null;
    return renderPreset(record.presetId, record.options);
  }
  const { layer, options } = record.source;
  const frames = layer.srcFrames?.map((f) => ({ path: f.path, durationMs: f.duration }));
  const sourceKey = layer.type === "image" ? undefined : (await renderPreset(layer.presetId, layer.options)).key;
  const effects = [{ kind: record.presetId.split("/")[0], ...options }];
  return applyProject({ name: record.name, frames, effects }, sourceKey);
}

/* ================= 导出 ================= */
function plistFor(meta, fileName) {
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const pad = String(meta.frames.length).length;
  const body = meta.frames.map((f, i) => {
    const name = `${fileName}_${String(i).padStart(Math.max(3, pad), "0")}.png`;
    return `    <key>${esc(name)}</key>
    <dict>
      <key>frame</key><string>{{${f.x},${f.y}},{${f.w},${f.h}}}</string>
      <key>offset</key><string>{0,0}</string>
      <key>rotated</key><${f.rotated ? "true" : "false"}/>
      <key>sourceColorRect</key><string>{{0,0},{${f.w},${f.h}}}</string>
      <key>sourceSize</key><string>{${f.w},${f.h}}</string>
    </dict>`;
  }).join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>frames</key>
  <dict>
${body}
  </dict>
  <key>metadata</key>
  <dict>
    <key>format</key><integer>2</integer>
    <key>realTextureFileName</key><string>${esc(fileName)}.png</string>
    <key>size</key><string>{${meta.sheetW},${meta.sheetH}}</string>
    <key>textureFileName</key><string>${esc(fileName)}.png</string>
    <key>smartupdate</key><string>游戏工坊本地版</string>
  </dict>
</dict>
</plist>
`;
}

const COCOS_PLAYER = `// 游戏工坊 · Cocos Creator 3.x 播放脚本（自动生成）
// 用法：
//   1) 把同名的 .png 与 .plist 一起拖进 Cocos 资源管理器（保持同目录）
//   2) 把本文件放到 assets/scripts/ 下，挂到要播放特效的节点上
//   3) 在属性面板里指定 Sprite、SpriteAtlas 和 frames.json（Timing）
//
// 说明：Cocos 导入 TexturePacker 的 .plist 会自动拆成 SpriteFrame 子资源，
// 顺序与 plist 中 frames 的键顺序一致（即 000, 001, ...）。

import { _decorator, Component, JsonAsset, Sprite, SpriteAtlas, SpriteFrame, UITransform } from 'cc';
const { ccclass, property } = _decorator;

interface VfxTiming {
    durations?: number[];
    loop?: boolean;
    cocos?: { anchor?: { x: number; y: number } };
}

@ccclass('GameWorkshopVfxPlayer')
export class GameWorkshopVfxPlayer extends Component {
    @property(SpriteAtlas)
    atlas: SpriteAtlas | null = null;

    @property(Sprite)
    sprite: Sprite | null = null;

    @property(JsonAsset)
    timing: JsonAsset | null = null;

    /** 未指定 frames.json 时的循环设置 */
    @property
    loop = true;

    private _frames: SpriteFrame[] = [];
    private _durations: number[] = [];
    private _i = 0;
    private _t = 0;
    private _playing = false;

    start() { this.useAtlas(); }

    /** 由外部注入帧序列（推荐：读 frames.json） */
    useFrames(frames: SpriteFrame[], durations: number[]) {
        this._frames = frames;
        this._durations = durations;
        this.play();
    }

    /** 直接取图集里的子资源，按名字排序 */
    useAtlas() {
        if (!this.atlas || !this.sprite) return;
        const all = this.atlas.getSpriteFrames().slice();
        all.sort((a, b) => a.name.localeCompare(b.name));
        const timing = this.timing?.json as VfxTiming | undefined;
        if (typeof timing?.loop === 'boolean') this.loop = timing.loop;
        const anchor = timing?.cocos?.anchor;
        if (anchor) this.sprite.node.getComponent(UITransform)?.setAnchorPoint(anchor.x, anchor.y);
        this.useFrames(all, timing?.durations ?? []);
    }

    play() {
        if (!this._frames.length) return;
        this._i = 0; this._t = 0;
        this._playing = true;
        this.sprite && (this.sprite.spriteFrame = this._frames[0]);
    }

    stop() { this._playing = false; }

    update(dt: number) {
        if (!this._playing || !this.sprite) return;
        this._t += dt * 1000;
        while (true) {
            const ms = this._durations[this._i];
            const cur = Number.isFinite(ms) && ms > 0 ? ms : 33;
            if (this._t < cur) break;
            this._t -= cur;
            this._i++;
            if (this._i >= this._frames.length) {
                if (!this.loop) { this._playing = false; this._i = this._frames.length - 1; break; }
                this._i = 0;
            }
            this.sprite.spriteFrame = this._frames[this._i];
        }
    }
}
`;

/* ---------------- 画布裁剪：按前端给的字号窗口重排每帧 ---------------- */

/** 越界透明填充的裁剪 */
function cropClamped(src, frame, sx, sy, w, h) {
  const out = Buffer.alloc(w * h * 4);
  const x0 = Math.max(0, -sx), y0 = Math.max(0, -sy);
  const x1 = Math.min(w, frame.w - sx), y1 = Math.min(h, frame.h - sy);
  if (x1 <= x0 || y1 <= y0) return { w, h, data: out };
  for (let y = y0; y < y1; y++) {
    const srcRow = ((frame.y + sy + y) * src.w + (frame.x + sx + x0)) * 4;
    const dstRow = (y * w + x0) * 4;
    src.data.copy(out, dstRow, srcRow, srcRow + (x1 - x0) * 4);
  }
  return { w, h, data: out };
}

/**
 * 把 CLI 产出的图集按画布窗口 {w,h,ox,oy} 重裁，并重排成新图集。
 * 返回新的 meta / sheet.png buffer / sheet.json 对象 / 每帧 PNG buffer。
 */
function repackForCanvas(sheetBuf, meta, cv) {
  const src = decodePng(sheetBuf);
  const n = meta.frames.length;
  const cols = Math.min(n, Math.max(1, Math.ceil(Math.sqrt(n))));
  const rows = Math.ceil(n / cols);
  const sheetW = cols * cv.w, sheetH = rows * cv.h;
  if (sheetW > 8192 || sheetH > 8192 || sheetW * sheetH > 24_000_000) {
    throw new Error(`裁剪后的图集 ${sheetW}×${sheetH} 超出渲染器上限（单边 8192px / 2400 万像素），请把画布调小`);
  }
  const out = Buffer.alloc(sheetW * sheetH * 4);
  const frames = [], pngs = [];
  for (let i = 0; i < n; i++) {
    const f = meta.frames[i];
    const cell = cropClamped(src, f, cv.ox, cv.oy, cv.w, cv.h);
    const cx = (i % cols) * cv.w, cy = Math.floor(i / cols) * cv.h;
    for (let y = 0; y < cv.h; y++) {
      cell.data.copy(out, ((cy + y) * sheetW + cx) * 4, y * cv.w * 4, (y + 1) * cv.w * 4);
    }
    frames.push({ x: cx, y: cy, w: cv.w, h: cv.h, duration: f.duration, rotated: false });
    pngs.push(encodePng(cell));
  }

  const anchor = {
    x: Math.max(0, Math.min(cv.w, meta.anchor.x - cv.ox)),
    y: Math.max(0, Math.min(cv.h, meta.anchor.y - cv.oy)),
  };
  let bounds = meta.bounds
    ? { x: meta.bounds.x - cv.ox, y: meta.bounds.y - cv.oy, width: cv.w, height: cv.h }
    : null;
  if (meta.generator === "vfx-gen" && meta.bounds) {
    // vfx-gen 描述的是相对脚底锚点的内容包围盒。
    const b = meta.bounds;
    const x = b.x + meta.anchor.x - cv.ox, y = b.y + meta.anchor.y - cv.oy;
    const left = Math.max(0, x), top = Math.max(0, y);
    const right = Math.min(cv.w, x + b.width), bottom = Math.min(cv.h, y + b.height);
    bounds = right > left && bottom > top
      ? { x: left - anchor.x, y: top - anchor.y, width: right - left, height: bottom - top }
      : null;
  }
  const newMeta = {
    ...meta, frames, sheetW, sheetH, frameW: cv.w, frameH: cv.h, anchor, bounds,
  };
  const json = {
    frames: frames.map((f, i) => ({
      filename: `frame-${String(i + 1).padStart(3, "0")}.png`,
      frame: { x: f.x, y: f.y, w: f.w, h: f.h },
      rotated: false, trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w: f.w, h: f.h },
      sourceSize: { w: f.w, h: f.h },
      duration: f.duration,
    })),
    meta: {
      app: "Game Workshop", version: "1",
      image: "sheet.png", format: "RGBA8888",
      size: { w: sheetW, h: sheetH }, scale: "1",
      frameTags: [{ name: "animation", from: 0, to: n - 1, direction: "forward" }],
      gameWorkshop: { bounds, anchor, durationMs: meta.durationMs, loop: meta.loop, sampling: "nearest" },
    },
  };
  return { meta: newMeta, png: encodePng({ w: sheetW, h: sheetH, data: out }), json, frames: pngs };
}

function frameBuffers(sheetPng, meta) {
  const sheet = decodePng(sheetPng);
  return meta.frames.map((f) => encodePng(crop(sheet, f.x, f.y, f.w, f.h)));
}

// Carry one layer's audio only when its playback clock matches the canvas.
async function canvasAudio(plan) {
  if (typeof plan.audioKey === "string" && /^[a-f0-9]{24}$/.test(plan.audioKey)) {
    const data = await fsp.readFile(cachedAudio(plan.audioKey, "audio.json"), "utf8").catch(error => {
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (!data) return null;
    const { durations, loop, audio } = JSON.parse(data);
    if (!plan.tracks.some(track => track.length === durations.length)
      || durations.length !== plan.durations.length || loop !== (plan.loop !== false)
      || !durations.every((ms, i) => ms === plan.durations[i])) return null;
    const { imageKey, url, ...metadata } = audio;
    return { key: plan.audioKey, audio: metadata };
  }
  if (plan.tracks.length !== 1) return null;
  const [track] = plan.tracks;
  const source = track[0]?.source;
  const key = /^\/cache\/([a-f0-9]{16}|[a-f0-9]{24})\.png$/.exec(source)?.[1];
  if (!key || track.length !== plan.durations.length) return null;
  const data = await fsp.readFile(path.join(CACHE, `${key}.json`), "utf8").catch(error => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
  if (!data) return null;
  const { audio, audioKey, frames } = JSON.parse(data);
  if (!audio || frames.length !== track.length || !track.every((frame, i) => (
    frame.source === source && frame.sx === frames[i].x && frame.sy === frames[i].y
    && plan.durations[i] === frames[i].duration
  ))) return null;
  return { key: audioKey || key, audio };
}

async function exportBundle(kind, project, opts = {}) {
  const whole = !!project.composition;
  const godot = kind === "godot-code";
  if (godot && project.presetId === "swords/eightfold-prison") {
    throw new Error("八方锁杀请使用 Godot（烘焙帧）导出");
  }
  if (godot && isSwordEffect(project.presetId) && project.options?.swordAppearance) {
    throw new Error("贴图剑体请使用 Godot（烘焙帧）导出，以保留剑体外观");
  }
  const generated = !whole && !project.effects && isGenerated(project.presetId);
  if (whole && !canvasFormats.has(kind)) throw new Error("整个画布仅支持烘焙素材格式");
  if (generated && !generatedFormats.has(kind)) throw new Error("此格式不支持自定义特效");
  if (!canvasFormats.has(kind) && !godot) throw new Error("未知的导出格式");
  const name = (opts.name || "vfx").replace(/[^\w\u4e00-\u9fa5.-]/g, "_").slice(0, 40);
  const stamp = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);
  const prefix = path.resolve(WORK, `e-${stamp}-`);
  const jobDir = await fsp.mkdtemp(prefix);
  const tag = path.basename(jobDir).slice(2);
  const outDir = path.join(jobDir, "out");

  let projectFile = null;
  try {
    // 1) 先产生 sheet
    let meta, sheetPng, sheetJson, sound;
    if (whole) {
      const result = await compositeCanvas(project.composition, (source) => {
        const file = source.startsWith("/cache/") ? path.join(CACHE, path.basename(source)) : path.join(ROOT, source.slice(1));
        return fsp.readFile(file);
      });
      ({ meta, png: sheetPng, json: sheetJson } = result);
      sound = await canvasAudio(project.composition);
    } else if (!project.effects && !godot) {
      const { key, ...rendered } = await renderPreset(project.presetId, project.options);
      meta = rendered;
      if (meta.audio) sound = { key, audio: meta.audio };
      [sheetPng, sheetJson] = await Promise.all([
        fsp.readFile(path.join(CACHE, key + ".png")), fsp.readFile(path.join(CACHE, key + ".sheet.json")),
      ]);
    } else if (project.effects) {
      const w = writeProject("export-" + tag, project);
      projectFile = w.file;
      const args = ["apply", path.relative(ROOT, projectFile), "--out", outDir];
      if (kind === "godot-code") args.push("--godot");
      await runCli(args);
    } else {
      const args = ["render", project.presetId, "--out", outDir, "--options", JSON.stringify(normalizeOptions(project.options || {}))];
      if (kind === "godot-code") args.push("--godot");
      await runCli(args);
    }

    const result = { kind, name, files: [], zip: null };

    /* ---- Godot：cli 自己打的 zip 直接交付 ---- */
    if (godot) {
      const godotZip = path.join(outDir, "godot.zip");
      if (!fs.existsSync(godotZip)) throw new Error("Godot 导出失败：未生成 godot.zip");
      const target = path.join(PROJECTS, `${name}-godot-${tag}.zip`);
      await fsp.copyFile(godotZip, target);
      result.zip = "/projects/" + path.basename(target);
      result.files = ["godot.zip"];
      if (project.canvas) result.note = "Godot 工程由官方内核生成，按渲染器原始尺寸，不受画布裁剪影响";
      return result;
    }

    meta ??= await readSheet(outDir);
    sheetPng ??= await fsp.readFile(path.join(outDir, "sheet.png"));
    sheetJson ??= await fsp.readFile(path.join(outDir, "sheet.json"));
    let framesPng;

    /* ---- 画布裁剪：按前端给的窗口重裁每帧并重排图集 ---- */
    const cv = whole ? null : project.canvas;
    const hasCrop = cv && Number(cv.w) > 0 && Number(cv.h) > 0
      && (cv.w !== meta.frameW || cv.h !== meta.frameH || cv.ox || cv.oy);
    if (hasCrop) {
      const rep = repackForCanvas(sheetPng, meta, {
        w: Math.round(cv.w), h: Math.round(cv.h),
        ox: Math.round(cv.ox || 0), oy: Math.round(cv.oy || 0),
      });
      meta = rep.meta;
      sheetPng = rep.png;
      sheetJson = Buffer.from(JSON.stringify(rep.json, null, 1));
      framesPng = rep.frames;
      result.canvas = { w: meta.frameW, h: meta.frameH, ox: Math.round(cv.ox || 0), oy: Math.round(cv.oy || 0) };
    } else {
      framesPng = frameBuffers(sheetPng, meta);
    }
    const pad = 3;
    const frameName = (i) => `${String(i).padStart(pad, "0")}.png`;

    /* ---- WebP / GIF：ffmpeg 合成 ---- */
    if (kind === "webp" || kind === "gif") {
      if (!(await hasFfmpeg())) throw new Error("系统未找到 ffmpeg，无法导出动图。可改用「序列帧」");
      const seqDir = path.join(jobDir, "seq");
      await fsp.mkdir(seqDir, { recursive: true });
      const outFile = path.join(jobDir, `${name}.${kind === "webp" ? "webp" : "gif"}`);
      await writeAnimation(kind, framesPng, meta, seqDir, outFile, (args) => runBin("ffmpeg", args));
      const target = path.join(PROJECTS, `${name}-${kind}-${tag}.${kind}`);
      await fsp.copyFile(outFile, target);
      result.files = [path.basename(target)];
      result.zip = "/projects/" + path.basename(target);
      result.bytes = (await fsp.stat(target)).size;
      const { audio, ...visual } = meta;
      result.meta = visual;
      if (sound) result.note = "需要音效时，请选择序列帧素材包。";
      return result;
    }

    /* ---- 组装 zip ---- */
    const entries = [];
    if (sound) meta.audio = sound.audio;
    const manifest = {
      generator: "游戏工坊 · 本地版",
      name, kind, exportedAt: new Date().toISOString(),
      frameCount: meta.frames.length,
      cell: { w: meta.frameW, h: meta.frameH },
      sheet: { w: meta.sheetW, h: meta.sheetH },
      anchor: meta.anchor, durationMs: meta.durationMs, loop: meta.loop,
      durations: meta.frames.map((f) => f.duration),
      ...(sound ? { audio: "sfx.json" } : {}),
    };

    if (kind === "godot-baked") {
      entries.push({ name: "sheet.png", data: sheetPng });
      entries.push({ name: "animation.tres", data: Buffer.from(godotSpriteFrames(meta)) });
      entries.push({ name: "frames.json", data: Buffer.from(JSON.stringify(manifest, null, 1)) });
      entries.push({ name: "README.txt", data: Buffer.from("将本目录拷入 Godot 4 项目，保持 PNG 和 TRES 同目录。把 animation.tres 指定给 AnimatedSprite2D 的 Sprite Frames，选择最近邻过滤。若需要对齐枢轴，用 frames.json 的 anchor 设置偏移。") });
    } else if (kind === "png-frames") {
      for (let i = 0; i < framesPng.length; i++) entries.push({ name: `frames/${frameName(i)}`, data: framesPng[i] });
      entries.push({ name: "frames.json", data: Buffer.from(JSON.stringify(manifest, null, 1)) });
    } else if (kind === "cocos") {
      const base = name;
      entries.push({ name: `${base}.png`, data: sheetPng });
      entries.push({ name: `${base}.plist`, data: Buffer.from(plistFor(meta, base)) });
      for (let i = 0; i < framesPng.length; i++) entries.push({ name: `frames/${frameName(i)}`, data: framesPng[i] });
      entries.push({ name: "frames.json", data: Buffer.from(JSON.stringify({
        ...manifest,
        cocos: {
          atlas: `${base}.plist`,
          texture: `${base}.png`,
          note: "把 .png 与 .plist 放同目录同名，Cocos 会自动切成 SpriteFrame；顺序 = frames.json 的 durations 顺序",
          anchor: { x: meta.anchor.x / meta.frameW, y: 1 - meta.anchor.y / meta.frameH },
        },
      }, null, 1)) });
      entries.push({ name: "GameWorkshopVfxPlayer.ts", data: Buffer.from(COCOS_PLAYER) });
      entries.push({ name: "README.txt", data: Buffer.from(cocosReadme(name, meta), "utf8") });
    } else {
      if (generated || sound) {
        const sheet = JSON.parse(sheetJson.toString("utf8"));
        if (generated) sheet.frames.forEach((frame, i) => { frame.filename = `frames/${frameName(i)}`; });
        if (sound && !sheet.meta.vfxgen?.audio) sheet.meta.gameWorkshop.audio = sound.audio;
        sheetJson = Buffer.from(JSON.stringify(sheet, null, 1));
      }
      // 默认：序列帧（图集 + JSON + 逐帧 PNG）
      entries.push({ name: "sheet.png", data: sheetPng });
      entries.push({ name: "sheet.json", data: sheetJson });
      for (let i = 0; i < framesPng.length; i++) entries.push({ name: `frames/${frameName(i)}`, data: framesPng[i] });
      entries.push({ name: "manifest.json", data: Buffer.from(JSON.stringify(manifest, null, 1)) });
      if (projectFile) entries.push({ name: "project.json", data: await fsp.readFile(projectFile) });
      entries.push({ name: "README.txt", data: Buffer.from(sheetReadme(name, meta), "utf8") });
    }

    if (sound) {
      entries.push({ name: "sfx.json", data: Buffer.from(JSON.stringify(sound.audio, null, 2)) });
      for (const name of audioFiles(sound.audio)) {
        entries.push({ name, data: await fsp.readFile(cachedAudio(sound.key, name)) });
      }
    }

    const zipBuf = makeZip(entries);
    const target = path.join(PROJECTS, `${name}-${kind}-${tag}.zip`);
    await fsp.writeFile(target, zipBuf);
    result.files = entries.map((e) => e.name);
    result.zip = "/projects/" + path.basename(target);
    result.bytes = zipBuf.length;
    result.meta = meta;
    return result;
  } finally {
    if (projectFile) await fsp.rm(projectFile, { force: true }).catch(() => {});
    if (path.dirname(jobDir) === WORK && jobDir.startsWith(prefix)) {
      await fsp.rm(jobDir, { recursive: true, force: true }).catch(() => {});
    }
  }
}

function sheetReadme(name, meta) {
  return `${name} — 游戏工坊 · 本地版导出

目录
  sheet.png        纹理图集（${meta.sheetW}×${meta.sheetH}，${meta.frames.length} 帧）
  sheet.json       Aseprite 数组格式清单（逐帧 rect / duration / trimmed）
  manifest.json    精简清单：单元格 ${meta.frameW}×${meta.frameH}、锚点 ${meta.anchor.x},${meta.anchor.y}、总时长 ${meta.durationMs}ms
  frames/          逐帧 PNG（已按 sheet.json 裁好）
  project.json     载体及挂载特效配置（仅载体导出时包含）

锚点
  锚点位于单元格 (${meta.anchor.x}, ${meta.anchor.y})，即脚底中心。
  播放时请把精灵按该点对齐角色位置。

帧率
  逐帧时长见 sheet.json 的 frames[].duration（毫秒），总时长 ${meta.durationMs}ms。
`;
}

function cocosReadme(name, meta) {
  return `${name} — Cocos Creator 3.x 交付包

1) 把 ${name}.png 和 ${name}.plist 放在同一目录，一起拖进 Cocos 资源管理器。
   Cocos 会识别 TexturePacker 格式，自动把每帧切成 SpriteFrame 子资源。
2) 把 GameWorkshopVfxPlayer.ts 放到 assets/scripts/，挂到播放节点，指定 Sprite 与 SpriteAtlas。
3) 把 frames.json 导入 Cocos 并拖到组件的 Timing 槽。组件会读取逐帧时长、循环设置和精灵锚点。

关键数据
  单元格        ${meta.frameW}×${meta.frameH}
  图集          ${meta.sheetW}×${meta.sheetH}
  帧数          ${meta.frames.length}
  锚点(像素)    ${meta.anchor.x}, ${meta.anchor.y}
  锚点(归一化)  ${(meta.anchor.x / meta.frameW).toFixed(4)}, ${(1 - meta.anchor.y / meta.frameH).toFixed(4)}
  总时长        ${meta.durationMs}ms

注意
  - plist 中 frames 的键顺序 = 播放顺序（000, 001, ...）。
  - frames/ 目录里也放了逐帧 PNG，若不想用图集可自行导入成 SpriteFrame 数组。
`;
}

/* ================= HTTP ================= */
function json(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(body);
}

async function readBody(req, limit = 96 * 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const c of req) {
    size += c.length;
    if (size > limit) throw new Error("请求体过大");
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

await cache.manage({action:"auto"}).catch(e=>console.warn("缓存维护失败",e.message));
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  const p = decodeURIComponent(url.pathname);

  try {
    if (p === "/api/work-index-version" || p === "/api/storage-version") return json(res,200,{version:1});
    if (p === "/api/project-package" && req.method === "POST") {
      try {
        if (url.searchParams.has("import")) return json(res,200,await packages.restore(await readBody(req,packageLimit)));
        const bytes = await packages.pack(JSON.parse(await readBody(req)));
        res.writeHead(200,{"content-type":"application/zip","cache-control":"no-store"});
        return res.end(bytes);
      } catch (e) { return json(res,400,{error:e.message}); }
    }
    if (p === "/api/cache-manager") {
      try {
        const body = req.method === "POST" ? JSON.parse(await readBody(req,65536)) : {};
        if (body.action && (inflight.size || generating.size)) return json(res,409,{error:"正在渲染，请稍后再清理"});
        return json(res,200,await cache.manage(body));
      } catch (e) { return json(res,400,{error:e.message}); }
    }
    /* ---- 数据 ---- */
    if (p === "/api/catalog") {
      const catalog = JSON.parse(await fsp.readFile(path.join(APP, "data/catalog.zh.json"), "utf8"));
      return json(res, 200, [...catalog, ...await generatedCatalog()]);
    }
    if (p === "/api/original-visibility" && req.method === "GET") return json(res, 200, await originalVisibility.list());
    if (p === "/api/original-visibility" && req.method === "POST") {
      let body;
      try { body = JSON.parse(await readBody(req, 64 * 1024)); }
      catch { return json(res, 400, { error: "原创特效删除记录不正确或过大" }); }
      if (!isOriginalVisibilityAction(body)) return json(res, 400, { error: "原创特效操作无效" });
      return json(res, 200, await originalVisibility.change(body));
    }
    if (p === "/api/original-categories" && req.method === "GET") return json(res, 200, await originalCategories.list());
    if (p === "/api/original-categories" && req.method === "POST") {
      try {
        const body = JSON.parse(await readBody(req, 64 * 1024));
        let validIds;
        if (body?.action === "assign") {
          const [catalog, { removed, cleared }] = await Promise.all([generatedCatalog(), originalVisibility.list()]);
          const hidden = new Set([...removed, ...cleared]);
          const files = (await fsp.readdir(PROJECTS)).filter(f=>f.endsWith(".json"));
          const works = await Promise.all(files.map(async file=>{
            try {
              const doc = JSON.parse(await saves.read(file));
              if (Array.isArray(doc?.layers)) return {file,doc};
            } catch { /* Ignore unreadable projects just like the library. */ }
          }));
          validIds = new Set(workIndex(works.filter(Boolean),catalog).map(p=>p.id).filter(id=>!hidden.has(id)));
        }
        return json(res, 200, await originalCategories.change(body, validIds));
      } catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (p === "/api/vfxgen-thumbnail" && req.method === "GET") {
      const { key } = await renderGenerated(url.searchParams.get("id"));
      res.writeHead(302, { location: `/cache/${key}.thumb.png`, "cache-control": "no-store" });
      return res.end();
    }
    if (p === "/api/palettes") return json(res, 200, JSON.parse(await fsp.readFile(path.join(APP, "data/palettes.json"), "utf8")));
    if (p === "/api/i18n") return json(res, 200, JSON.parse(await fsp.readFile(path.join(APP, "data/workshop-i18n.json"), "utf8")));
    if (p === "/api/capabilities") return json(res, 200, { ffmpeg: await hasFfmpeg(), vfxAudio: await generatedAudioInfo() });

    if (p === "/api/sword-appearances" && req.method === "GET") return json(res, 200, await swordLibrary.list());
    if (p === "/api/sword-appearances" && req.method === "POST") {
      try {
        const { name, dataUrl } = JSON.parse((await readBody(req, 2 * 1024 * 1024)).toString("utf8"));
        return json(res, 201, await swordLibrary.add(name, dataUrl));
      } catch (error) { return json(res, 400, { error: error.message }); }
    }
    const swordImage = /^\/api\/sword-appearances\/([a-z0-9-]+)\.png$/.exec(p);
    if (swordImage && req.method === "GET") {
      const png = await swordLibrary.png(swordImage[1]);
      if (!png) return json(res, 404, { error: "飞剑外观不存在" });
      res.writeHead(200, { "Content-Type": "image/png", "Content-Length": png.length });
      return res.end(png);
    }

    /* ---- 预览渲染 ---- */
    if (p === "/api/render" && req.method === "POST") {
      const body = JSON.parse((await readBody(req)).toString("utf8"));
      if (!body.presetId) return json(res, 400, { error: "缺少 presetId" });
      const t0 = Date.now();
      const out = await renderPreset(body.presetId, body.options);
      const response = { ...out, url: `/cache/${out.key}.png`, renderMs: Date.now() - t0 };
      if (out.audio) response.audio = { ...out.audio, url: `/cache/${out.key}.${out.audio.file}` };
      return json(res, 200, response);
    }

    /* ---- 素材上传（浏览器解码后的 WAV 与逐帧 PNG） ---- */
    if (p === "/api/vfx-audio" && req.method === "POST") {
      try {
        const bytes = await readBody(req, 44 + 44100 * 4 * 30);
        return json(res, 201, await storeGeneratedAudio(bytes));
      } catch (error) { return json(res, 400, { error: error.message }); }
    }

    if (p === "/api/image-audio" && req.method === "POST") {
      try {
        const request = JSON.parse((await readBody(req)).toString("utf8"));
        return json(res, 200, await previewImageAudio(request));
      } catch (error) { return json(res, 400, { error: error.message }); }
    }
    if (p === "/api/assets" && req.method === "POST") {
      const body = JSON.parse((await readBody(req)).toString("utf8"));
      const frames = body.frames || [];
      if (!frames.length) return json(res, 400, { error: "没有帧数据" });
      if (frames.length > 400) return json(res, 400, { error: "帧数超过 400" });
      const id = "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const dir = path.join(ASSETS, id);
      await fsp.mkdir(dir, { recursive: true });

      const out = [];
      for (let i = 0; i < frames.length; i++) {
        const f = frames[i];
        const b64 = String(f.dataUrl || "").replace(/^data:image\/\w+;base64,/, "");
        const buf = Buffer.from(b64, "base64");
        const img = decodePng(buf);
        const fileName = String(i).padStart(3, "0") + ".png";
        await fsp.writeFile(path.join(dir, fileName), buf);
        out.push({ path: `assets/${id}/${fileName}`, w: img.w, h: img.h, duration: f.duration || 100 });
      }
      const meta = { id, name: body.name || "导入图层", frames: out, count: out.length, savedAt: new Date().toISOString() };
      await fsp.writeFile(path.join(dir, "meta.json"), JSON.stringify(meta, null, 1));
      return json(res, 200, { ...meta, id });
    }

    if (p === "/api/assets" && req.method === "GET") {
      const dirs = (await fsp.readdir(ASSETS)).filter((d) => fs.existsSync(path.join(ASSETS, d, "meta.json")));
      const list = [];
      for (const d of dirs) {
        try { list.push(JSON.parse(await fsp.readFile(path.join(ASSETS, d, "meta.json"), "utf8"))); } catch {}
      }
      return json(res, 200, list);
    }

    /* ---- 挂载特效预览 ---- */
    if (p === "/api/apply" && req.method === "POST") {
      const body = JSON.parse((await readBody(req)).toString("utf8"));
      const sourceKey = body.sourceKey;
      if (sourceKey !== undefined && (typeof sourceKey !== "string" || !/^(?:[a-f0-9]{16}|[a-f0-9]{24})$/.test(sourceKey))) {
        return json(res, 400, { error: "动画来源无效" });
      }
      if (!sourceKey && !body.project?.frames?.length) return json(res, 400, { error: "缺少动画画面" });
      if (!body.project?.effects?.length) return json(res, 400, { error: "没有挂载任何特效" });
      const t0 = Date.now();
      const out = await applyProject(body.project, sourceKey);
      const response = { ...out, url: `/cache/${out.key}.png`, renderMs: Date.now() - t0 };
      if (out.audio) response.audio = { ...out.audio, url: `/cache/${out.audioKey || out.key}.${out.audio.file}` };
      return json(res, 200, response);
    }

    /* ---- 导出 ---- */
    if (p === "/api/export" && req.method === "POST") {
      const body = JSON.parse((await readBody(req)).toString("utf8"));
      const kind = body.kind || "sheet";
      if (body.project?.effects && !body.project.frames?.length) return json(res, 400, { error: "载体帧缺失" });
      if (!body.project?.composition && !body.project?.effects && !body.project?.presetId) return json(res, 400, { error: "缺少 presetId 或 project" });
      const t0 = Date.now();
      const out = await exportBundle(kind, body.project, { name: body.name });
      return json(res, 200, { ...out, exportMs: Date.now() - t0 });
    }

    /* ---- 本机个人预设 ---- */
    if (p === "/api/user-presets" && req.method === "GET") {
      const files = await fsp.readdir(PRESETS).catch((err) => {
        if (err.code === "ENOENT") return [];
        throw err;
      });
      const presets = await Promise.all(files.filter((f) => /^[\da-f-]{36}\.json$/.test(f))
        .map(async (f) => JSON.parse(await fsp.readFile(path.join(PRESETS, f), "utf8"))));
      return json(res, 200, presets.sort((a, b) => b.savedAt.localeCompare(a.savedAt)));
    }
    if (p === "/api/user-presets" && req.method === "POST") {
      let body;
      try { body = JSON.parse(await readBody(req, 256 * 1024)); }
      catch { return json(res, 400, { error: "预设数据不正确或过大" }); }
      const name = typeof body?.name === "string" ? body.name.trim() : "";
      if (!name || name.length > 60 || /[<>\x00-\x1f\x7f]/.test(name)) {
        return json(res, 400, { error: "请输入 1–60 个字符的名称，不含尖括号或换行" });
      }
      const { presetId, options } = body;
      if (!options || typeof options !== "object" || Array.isArray(options)) {
        return json(res, 400, { error: "预设缺少特效参数" });
      }
      const catalog = JSON.parse(await fsp.readFile(path.join(APP, "data/catalog.zh.json"), "utf8"));
      const item = catalog.find((entry) => entry.id === presetId) || (await generatedCatalog()).find((entry) => entry.id === presetId);
      if (!item || !["pixelfx", "vfxgen", "flying-sword", "trail", "afterimage", "layerfx"].includes(item.kind)) {
        return json(res, 400, { error: "这种图层不能存为特效预设" });
      }
      const id = crypto.randomUUID();
      const record = { id, name, presetId, options: portableOptions(item.kind, options), savedAt: new Date().toISOString() };
      if (body.source !== undefined) {
        try {
          const layer = await presetSource(body.source, item, options, catalog);
          record.source = { layer, options };
        } catch (e) { return json(res, 400, { error: e.message }); }
      }
      await fsp.mkdir(PRESETS, { recursive: true });
      const temp = path.join(PRESETS, `.${id}.tmp`);
      try {
        await fsp.writeFile(temp, JSON.stringify(record, null, 2), { flag: "wx" });
        await fsp.rename(temp, path.join(PRESETS, id + ".json"));
      } finally { await fsp.rm(temp, { force: true }).catch(() => {}); }
      return json(res, 201, record);
    }
    const userPreset = /^\/api\/user-presets\/([\da-f-]{36})(\/preview)?$/.exec(p);
    if (userPreset?.[2] && req.method === "GET") {
      const record = await fsp.readFile(path.join(PRESETS, userPreset[1] + ".json"), "utf8").then(JSON.parse)
        .catch((err) => { if (err.code === "ENOENT") return null; throw err; });
      if (!record) return json(res, 404, { error: "预设不存在" });
      const out = await renderSavedPreset(record);
      return json(res, 200, out ? { url: `/cache/${out.key}.png`, frames: out.frames } : null);
    }
    if (userPreset && !userPreset[2] && req.method === "DELETE") {
      await fsp.rm(path.join(PRESETS, userPreset[1] + ".json"), { force: true });
      return json(res, 200, { ok: true });
    }

    /* ---- 工程存取 ---- */
    if (p === "/api/projects" && req.method === "GET") {
      const files = (await fsp.readdir(PROJECTS)).filter((f) => f.endsWith(".json"));
      return json(res, 200, files);
    }
    if (p.startsWith("/api/projects/")) {
      try {
        const file = projectFile(p.slice("/api/projects/".length));
        if (req.method === "GET") {
          if (url.searchParams.has("history")) return json(res,200,await saves.list(file));
          const data = await saves.read(file,url.searchParams.get("version"));
          if (url.searchParams.has("info")) return json(res,200,{file,revision:data ? saves.revision(data) : "",doc:data && JSON.parse(data)});
          if (!data) return json(res,404,{error:"工程不存在"});
          res.writeHead(200,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});
          return res.end(data);
        }
        if (req.method === "DELETE") return json(res,200,await saves.change(file,null,req.headers["x-revision"]));
        if (req.method === "POST" || req.method === "PUT") {
          const doc = JSON.parse(await readBody(req));
          if (!Array.isArray(doc?.layers)) return json(res,400,{error:"工程文件缺少图层列表"});
          return json(res,200,await saves.change(file,doc,req.headers["x-revision"]));
        }
      } catch (e) { return json(res,e.status || 400,{error:e.message}); }
    }

    /* ---- 静态内容 ---- */
    if (p.startsWith("/cache/")) {
      cache.touch(path.basename(p).split(".")[0]);
      const f = path.join(CACHE, path.basename(p));
      if (!fs.existsSync(f)) return json(res, 404, { error: "not found" });
      res.writeHead(200, { "content-type": path.extname(f) === ".wav" ? MIME[".wav"] : "image/png", "cache-control": "public, max-age=31536000, immutable" });
      return res.end(await fsp.readFile(f));
    }
    if (p.startsWith("/projects/")) {
      const f = path.join(PROJECTS, path.basename(p));
      if (!fs.existsSync(f)) return json(res, 404, { error: "not found" });
      const ext = path.extname(f);
      res.writeHead(200, {
        "content-type": MIME[ext] || "application/octet-stream",
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(f))}`,
      });
      return res.end(await fsp.readFile(f));
    }
    if (p.startsWith("/assets/")) {
      const f = path.join(ROOT, p);
      if (!f.startsWith(ASSETS) || !fs.existsSync(f)) return json(res, 404, { error: "not found" });
      res.writeHead(200, { "content-type": MIME[path.extname(f)] || "application/octet-stream", "cache-control": "public, max-age=300" });
      return res.end(await fsp.readFile(f));
    }

    const rel = p === "/" ? "index.html" : p.replace(/^\/+/, "");
    const file = path.join(APP, rel);
    if (!file.startsWith(APP)) return json(res, 403, { error: "forbidden" });
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) return json(res, 404, { error: "文件不存在: " + rel });
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" });
    return res.end(await fsp.readFile(file));
  } catch (e) {
    json(res, 500, { error: String(e.message || e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`游戏工坊 · 本地版  http://${HOST || "localhost"}:${server.address().port}`);
  console.log(`渲染内核: ${CLI}`);
  console.log(`素材库: ${ASSETS}`);
});
