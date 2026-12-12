import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { setTimeout as delay } from "node:timers/promises";
import { planComposition } from "../app/js/composition.js";
import { createHistory, projectSnapshot } from "../app/js/history.js";
import { latestQueue } from "../app/js/latest.js";
import { decodePng } from "../lib/png.mjs";
import { startWorkshop, solidLayer, unzip, swordPng } from "./fixture.mjs";

test("uploaded sword artwork replaces the body across the nine motions and survives export", async (t) => {
  const ws = await startWorkshop(t);
  const dataUrl = "data:image/png;base64," + swordPng().toString("base64");
  const look = await ws.json("/api/sword-appearances", { name: "紫锋", dataUrl });
  assert.deepEqual(await ws.json("/api/sword-appearances"), [look]);
  assert.equal((await ws.req("/api/sword-appearances", { name: "错误图片", dataUrl: "data:image/png;base64,eA==" })).status, 400);
  assert.equal(decodePng(await ws.bytes(look.url)).h, 33);
  const hasBlade = (png) => {
    const { data } = decodePng(png);
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] === 251 && data[i + 1] === 9 && data[i + 2] === 208 && data[i + 3]) return true;
    }
    return false;
  };
  const catalog = await ws.json("/api/catalog");
  const swords = catalog.filter((p) => p.kind === "flying-sword");
  assert.equal(swords.length, 9);
  assert(swords.some(p => p.id === "swords/eightfold-prison"));
  const opts = { swordAppearance: look.id, frameCount: 22, frameMs: 60, light: 0 };
  await Promise.all(swords.map(async ({ id: presetId }) => {
    const result = await ws.json("/api/render", { presetId, options: opts });
    assert(hasBlade(await ws.bytes(result.url)), presetId);
  }));
  const presetId = "swords/sky-sword";
  const base = await ws.json("/api/render", { presetId, options: { ...opts, swordAppearance: null } });
  assert(!hasBlade(await ws.bytes(base.url)));
  const colorOptions = { ...opts, palette: "ember", scale: 2, angle: 22, flip: true, light: 0.9 };
  const colored = await ws.json("/api/render", { presetId, options: colorOptions });
  const recolored = await ws.json("/api/render", { presetId, options: { ...colorOptions, palette: "ice" } });
  assert.notDeepEqual(await ws.bytes(colored.url), await ws.bytes(recolored.url));
  const saved = await ws.json("/api/user-presets", { name: "紫锋天降", presetId, options: opts });
  assert.equal((await ws.json("/api/user-presets"))[0].options.swordAppearance, look.id);
  const preview = await ws.json(`/api/user-presets/${saved.id}/preview`);
  assert(hasBlade(await ws.bytes(preview.url)));
  const exported = await ws.json("/api/export", { kind: "godot-baked", name: "紫锋天降", project: { presetId, options: opts } });
  const files = unzip(await ws.bytes(exported.zip));
  assert(files["animation.tres"]);
  assert(hasBlade(files["sheet.png"]));
  const oversized = await ws.json("/api/render", {
    presetId: "swords/sword-rise", options: {
      ...opts, frameCount: 13, frameMs: 100, angle: 180, light: 2, palette: "gold",
      params: { scale: 3, count: 12, spread: 2.5, height: 2, gate: "dark-pool", gatesize: 3, gatecolor: "gold", runes: 32, spin: 4, motes: 120 },
    },
  });
  assert(oversized.scaleLimit?.effect < 3);
  assert(oversized.frames.length >= 2);
});

const view = (layer) => ({ frames: layer.srcFrames.map((f) => ({ ...f, x: 0, y: 0 })) });
const C = { w: 3, h: 3, ox: 1, oy: 0 };

test("composite exports preserve pixel order, crop, short tracks, clock and anchors", async (t) => {
  const ws = await startWorkshop(t);
  const back = await solidLayer(ws, "base", 4, 3, [
    [[255, 0, 0, 255], 80], [[0, 255, 0, 255], 240], [[255, 255, 255, 255], 120],
  ]);
  const front = await solidLayer(ws, "overlay", 2, 1, [[[0, 0, 255, 128], 19]]);
  const views = [{ ...view(back), loop: false }, view(front)];
  const composition = planComposition(views, { w: 4, h: 3 }, C);
  const send = (kind) => ws.json("/api/export", { name: "regression", kind, project: { composition } });
  await t.test("whole Cocos zip matches canvas source pixels and preserves timing", async () => {
    const res = await send("cocos");
    const files = unzip(await ws.bytes(res.zip));
    assert(files["GameWorkshopVfxPlayer.ts"].toString().includes("@ccclass('GameWorkshopVfxPlayer')"));
    assert(files["README.txt"].toString().includes("GameWorkshopVfxPlayer.ts"));
    const manifest = JSON.parse(files["frames.json"]);
    assert.equal(manifest.generator, "游戏工坊 · 本地版");
    assert.deepEqual(manifest.durations, [80, 240, 120]);
    assert.equal(manifest.durationMs, 440);
    assert.equal(manifest.loop, false);
    assert.equal(manifest.frameCount, 3);
    assert.deepEqual(manifest.anchor, { x: 1, y: 3 });
    assert.deepEqual(manifest.cocos.anchor, { x: 1 / 3, y: 0 });
    assert.match(files["regression.plist"].toString(), /regression_002\.png/);
    for (const [i, mix, background] of [
      [0, [127, 0, 128, 255], [255, 0, 0, 255]],
      [1, [0, 127, 128, 255], [0, 255, 0, 255]],
      [2, [127, 127, 255, 255], [255, 255, 255, 255]],
    ]) {
      const img = decodePng(files[`frames/00${i}.png`]);
      assert.deepEqual([img.w, img.h], [3, 3]);
      assert.deepEqual([...img.data.subarray(12, 16)], mix);
      assert.deepEqual([...img.data.subarray(20, 24)], background);
    }
  });
  await t.test("Godot baked zip uses the same cropped atlas and per-frame timing", async () => {
    const res = await send("godot-baked");
    const files = unzip(await ws.bytes(res.zip));
    const meta = JSON.parse(files["frames.json"]);
    assert.deepEqual(meta.cell, { w: 3, h: 3 });
    assert.deepEqual(meta.durations, [80, 240, 120]);
    assert.match(files["animation.tres"].toString(), /"duration": 240\.0/);
    assert.match(files["animation.tres"].toString(), /"loop": false/);
    assert.equal(decodePng(files["sheet.png"]).w, meta.sheet.w);
  });
  await t.test("legacy atlases retain their offsets when exported into a Game Workshop Godot project", async () => {
    const res = await send("sheet");
    const files = unzip(await ws.bytes(res.zip));
    const sheet = JSON.parse(files["sheet.json"]);
    assert.equal(sheet.meta.app, "Game Workshop");
    assert.deepEqual(sheet.meta.gameWorkshop.anchor, { x: 1, y: 3 });
    const { gameWorkshop, ...plainMeta } = sheet.meta;
    await writeFile(path.join(ws.root, "atlas.png"), files["sheet.png"]);
    async function applyAtlas(name, meta, ...flags) {
      const atlas = name + "-atlas.json", project = name + "-project.json";
      await Promise.all([
        writeFile(path.join(ws.root, atlas), JSON.stringify({ ...sheet, meta })),
        writeFile(path.join(ws.root, project), JSON.stringify({
          sheet: { image: "atlas.png", json: atlas }, effects: [{ kind: "glow" }],
        })),
      ]);
      await promisify(execFile)(process.execPath, ["cli.cjs", "apply", project, "--out", name, ...flags], { cwd: ws.root });
      const result = JSON.parse(await readFile(path.join(ws.root, name, "sheet.json")));
      return result.meta.gameWorkshop.bounds;
    }
    const [baseBounds, legacyBounds] = await Promise.all([
      applyAtlas("base-atlas", sheet.meta),
      applyAtlas("legacy-atlas", { ...plainMeta, meowa: { ...gameWorkshop, bounds: { x: -7, y: -11 } } }, "--godot"),
    ]);
    assert.deepEqual(legacyBounds, { ...baseBounds, x: baseBounds.x - 7, y: baseBounds.y - 11 });
    const godot = unzip(await readFile(path.join(ws.root, "legacy-atlas", "godot.zip")));
    assert(godot["demo/demo.tscn"].toString().includes("res://game_workshop_fx/fx_player.gd"));
    assert(godot["game_workshop_fx/fx_player.gd"].toString().includes("class_name GameWorkshopFxPlayer"));
    const metadata = JSON.parse(godot["game_workshop_fx/effects.json"]);
    assert.equal(metadata.generator, "Game Workshop");
  });
  await t.test("animated formats preserve variable and final delays and one-shot playback", async (sub) => {
    const { ffmpeg } = await ws.json("/api/capabilities");
    if (!ffmpeg) return sub.skip("install FFmpeg to verify animated files");
    const [gif, webp] = await Promise.all([send("gif"), send("webp")]);
    const gifBytes = await ws.bytes(gif.zip);
    assert(!gifBytes.includes(Buffer.from("NETSCAPE2.0")), "one-shot GIF must not include a loop extension");
    const file = path.join(ws.root, "projects", path.basename(gif.zip));
    const probe = await promisify(execFile)("ffprobe", ["-v", "error", "-select_streams", "v:0",
      "-show_entries", "packet=duration_time", "-of", "csv=p=0", file]);
    assert.deepEqual(probe.stdout.trim().split(/\s+/).map((s) => Math.round(Number(s) * 1000)), [80, 240, 120]);
    const b = await ws.bytes(webp.zip);
    assert.equal(b.toString("ascii", 8, 12), "WEBP");
    const durations = [];
    let loops;
    for (let i = 12; i + 8 < b.length;) {
      const tag = b.toString("ascii", i, i + 4), size = b.readUInt32LE(i + 4);
      if (tag === "ANMF") durations.push(b.readUIntLE(i + 20, 3));
      else if (tag === "ANIM") loops = b.readUInt16LE(i + 12);
      i += 8 + size + size % 2;
    }
    assert.equal(loops, 1);
    assert.deepEqual(durations, [80, 240, 120]);
  });
  await t.test("transparent GIF frames clear the previous image", async (sub) => {
    if (!(await ws.json("/api/capabilities")).ffmpeg) return sub.skip("install FFmpeg");
    const layer = await solidLayer(ws, "transparent", 2, 2, [
      [[255, 0, 0, 255], 80], [[0, 0, 0, 0], 240], [[0, 0, 255, 255], 120],
      [[0, 0, 0, 0], 60],
    ]);
    const dim = { w: 2, h: 2, ox: 0, oy: 0 };
    const composition = planComposition([view(layer)], dim, dim);
    const gif = await ws.json("/api/export", { name: "transparent", kind: "gif", project: { composition } });
    const diskPath = path.join(ws.root, "projects", path.basename(gif.zip));
    const { stdout } = await promisify(execFile)("ffmpeg", ["-v", "error", "-i", diskPath,
      "-vsync", "0", "-pix_fmt", "rgba", "-f", "rawvideo", "-"], { encoding: "buffer" });
    assert.equal(stdout.length, 4 * 16);
    for (let at = 0; at < 16; at += 4) {
      assert.deepEqual([...stdout.subarray(at, at + 4)], [255, 0, 0, 255]);
      assert.equal(stdout[16 + at + 3], 0);
      assert.deepEqual([...stdout.subarray(32 + at, 36 + at)], [0, 0, 255, 255]);
      assert.equal(stdout[48 + at + 3], 0);
    }
  });
  await t.test("dragon appearance choices change pixels without changing the move's timing", async () => {
    const presetId = "vfxgen/z-dragon-slash";
    const preview = (options) => ws.json("/api/render", { presetId, options });
    const original = await preview({});
    const originalPixels = decodePng(await ws.bytes(original.url)).data;
    const styles = [
      { palette: "ice" }, { bladeStyle: "needle" }, { bladeStyle: "crescent" },
      { particleStyle: "sparks" }, { particleStyle: "none" },
      { impactStyle: "ripple" }, { impactStyle: "none" },
    ];
    for (const options of styles) {
      const variant = await preview(options);
      assert.deepEqual(variant.frames, original.frames);
      assert.deepEqual(variant.anchor, original.anchor);
      assert.equal(variant.loop, original.loop);
      const pixels = decodePng(await ws.bytes(variant.url)).data;
      assert.notEqual(Buffer.compare(pixels, originalPixels), 0, JSON.stringify(options));
      if (options.palette === "ice") {
        assert.equal(original.audio.element, "fire");
        assert.equal(variant.audio.element, "ice");
      }
    }
    const customSound = await preview({ palette: "ice", soundMaterial: "glass", soundElement: "thunder" });
    const defaultIce = await preview({ palette: "ice" });
    assert.deepEqual([customSound.audio.material, customSound.audio.element], ["glass", "thunder"]);
    assert((await ws.bytes(customSound.url)).equals(await ws.bytes(defaultIce.url)));
    assert(!(await ws.bytes(customSound.audio.url)).equals(await ws.bytes(defaultIce.audio.url)));
    const invalid = await ws.req("/api/render", { presetId, options: { bladeStyle: "unknown" } });
    assert.equal(invalid.ok, false);
    assert.match((await invalid.json()).error, /挥斩刀光的选项无效/);
  });
  await t.test("selected custom Cocos export preserves trimmed anchor and matches preview clock", async () => {
    const presetId = "vfxgen/z-dragon-slash";
    const catalog = (await ws.json("/api/catalog")).filter((p) => p.kind === "vfxgen");
    for (const preset of catalog) {
      const count = preset.palettes.find((p) => p.id === preset.defaults.palette).colors.length;
      assert.equal(preset.palettes.filter((p) => p.id.startsWith("workshop:")).length, 27);
      assert(preset.palettes.every((p) => p.colors.length === count && p.colors.every((c) => /^#[0-9a-f]{6}$/i.test(c))));
    }
    const palette = catalog.find((p) => p.id === presetId).palettes.find((p) => p.id === "workshop:gold");
    const colors = palette.colors.slice();
    colors[8] = "#16f7c7";
    const options = { diveStop: 6, palette: palette.id, paletteColors: colors, bladeStyle: "crescent", particleStyle: "sparks", impactStyle: "ripple" };
    const preview = await ws.json("/api/render", { presetId, options });
    const unedited = await ws.json("/api/render", { presetId, options: { ...options, paletteColors: undefined } });
    assert.deepEqual(preview.frames, unedited.frames);
    const source = decodePng(await ws.bytes(preview.url));
    assert.notEqual(Buffer.compare(source.data, decodePng(await ws.bytes(unedited.url)).data), 0);
    const invalid = await ws.req("/api/render", { presetId, options: { ...options, paletteColors: ["#ababab"] } });
    assert.equal(invalid.ok, false);
    assert.match((await invalid.json()).error, /自定义色板需要 11 个/);
    const crop = { w: 220, h: 160, ox: 4, oy: 2 };
    const res = await ws.json("/api/export", { name: "dragon", kind: "cocos", project: { presetId, options, canvas: crop } });
    const files = unzip(await ws.bytes(res.zip));
    const meta = JSON.parse(files["frames.json"]);
    assert.deepEqual(meta.durations, preview.frames.map((f) => f.duration));
    assert.notEqual(meta.frameCount, 59, "changing hit stop should change frame count");
    assert.deepEqual(meta.anchor, { x: preview.anchor.x - 4, y: preview.anchor.y - 2 });
    assert.equal(meta.loop, false);
    const audioResponse = await ws.req(preview.audio.url);
    assert.equal(audioResponse.headers.get("content-type"), "audio/wav");
    const wav = Buffer.from(await audioResponse.arrayBuffer());
    const { url, ...audio } = preview.audio;
    assert.deepEqual(JSON.parse(files["sfx.json"]), audio);
    assert.equal(meta.audio, "sfx.json");
    assert(wav.equals(files[audio.file]));
    for (const clip of Object.values(audio.clips)) assert.equal(files[clip].toString("ascii", 0, 4), "RIFF");
    assert(audio.events.every(event => files[audio.clips[event.clipId]]));
    const dims = { w: preview.frameW, h: preview.frameH, ox: 0, oy: 0 };
    const composition = planComposition([preview], dims, dims);
    const canvasExport = await ws.json("/api/export", { name: "dragon-canvas", kind: "sheet", project: { composition } });
    const canvasFiles = unzip(await ws.bytes(canvasExport.zip));
    assert(wav.equals(canvasFiles[audio.file]));
    assert.deepEqual(JSON.parse(canvasFiles["sheet.json"]).meta.gameWorkshop.audio, audio);
    const frame = preview.frames[32];
    const exported = decodePng(files["frames/032.png"]);
    assert.deepEqual([exported.w, exported.h], [crop.w, crop.h]);
    for (let y = 0; y < crop.h; y++) {
      const start = ((frame.y + crop.oy + y) * source.w + frame.x + crop.ox) * 4;
      assert.deepEqual(exported.data.subarray(y * crop.w * 4, (y + 1) * crop.w * 4),
        source.data.subarray(start, start + crop.w * 4));
    }
  });
  await t.test("the standalone thunder layer previews and exports its synchronized audio", async () => {
    const presetId = "vfxgen/thunder-breath-first-form";
    const options = { chargeFrames: 13 };
    const preview = await ws.json("/api/render", { presetId, options });
    const { url, ...audio } = preview.audio;
    assert.deepEqual(audio.events.map(event => event.timeMs), [67, 433, 533]);
    assert.equal(audio.element, "thunder");
    const zip = await ws.json("/api/export", { name: "thunder", kind: "sheet", project: { presetId, options } });
    const files = unzip(await ws.bytes(zip.zip));
    assert.deepEqual(JSON.parse(files["sfx.json"]), audio);
    assert((await ws.bytes(url)).equals(files[audio.file]));
    assert(audio.events.every(event => files[audio.clips[event.clipId]]));
  });
  await t.test("a previously silent meteor previews and exports its recorded impact", async () => {
    const project = { presetId: "vfxgen/meteor", options: {} };
    const preview = await ws.json("/api/render", project);
    const { url, ...audio } = preview.audio;
    assert.equal(audio.source, "hybrid-foley");
    assert.equal(audio.durationMs, preview.frames.reduce((ms, frame) => ms + frame.duration, 0));
    const impact = audio.events.find(event => event.soundId === "ground-hit");
    assert.equal(impact.timeMs, 333);
    const zip = await ws.json("/api/export", { name: "meteor", kind: "png-frames", project });
    const files = unzip(await ws.bytes(zip.zip));
    assert.deepEqual(JSON.parse(files["sfx.json"]), audio);
    assert.deepEqual(await ws.bytes(url), files[audio.file]);
    const clip = files[audio.clips[impact.clipId]];
    assert.equal(clip.readUInt16LE(34), 16);
    let peak = 0;
    for (let i = 44; i < clip.length; i += 2) peak = Math.max(peak, Math.abs(clip.readInt16LE(i)));
    assert(peak > 1000 && peak < 32767, "the meteor impact has audible PCM without clipping");
  });
  await t.test("compositing and exporting a generated animation preserves its original sound and playback clock", async () => {
    const original = await ws.json("/api/render", { presetId: "vfxgen/thunder-breath-first-form", options: { chargeFrames: 13 } });
    const project = { effects: [{ kind: "layerfx", fxId: "glow", params: { intensity: 1 } }] };
    const composite = await ws.json("/api/apply", { project, sourceKey: original.key });
    assert.notEqual(composite.key, original.key);
    assert.equal(composite.loop, false);
    assert.deepEqual(composite.frames.map((f) => f.duration), original.frames.map((f) => f.duration));
    assert.deepEqual(composite.audio, original.audio);
    const dims = { w: composite.frameW, h: composite.frameH, ox: 0, oy: 0 };
    const composition = planComposition([composite], dims, dims);
    const result = await ws.json("/api/export", { kind: "sheet", name: "thunder-glow", project: { composition } });
    const files = unzip(await ws.bytes(result.zip));
    assert.deepEqual(JSON.parse(files["sfx.json"]).events, original.audio.events);
    assert.deepEqual(files[original.audio.file], await ws.bytes(original.audio.url));
  });
  await t.test("a built-in pixel effect and a flying sword can both be used as sources for layer effects", async () => {
    for (const presetId of ["melee/claw-swipe", "swords/flying-sword"]) {
      const source = await ws.json("/api/render", { presetId, options: { frameCount: 6, scale: 1 } });
      const project = { effects: [{ kind: "layerfx", fxId: "hit-flash", params: {} }] };
      const composite = await ws.json("/api/apply", { project, sourceKey: source.key });
      assert.equal(composite.frames.length, source.frames.length);
      assert.equal(composite.durationMs, source.durationMs);
      assert.notDeepEqual(await ws.bytes(composite.url), await ws.bytes(source.url));
    }
  });
  await t.test("a saved project reopens with independent layer parameters and rejects a malformed overwrite", async () => {
    const project = projectSnapshot({ name: "regression", layers: [back, front], activeId: back.id, canvas: C, base: { w: 4, h: 3 } });
    await ws.json("/api/projects/regression.json", project);
    const path = "/api/projects/regression.json";
    assert.deepEqual(await ws.json(path), project);
    assert.equal((await ws.req(path, { bogus: true })).status, 400);
    assert.deepEqual(await ws.json(path), project);
    project.layers[0].srcFrames.pop();
    const {revision} = await ws.json(path+"?info");
    assert.equal((await ws.req(path,project)).status,409);
    assert.equal((await fetch(ws.url+path,{method:"POST",headers:{"x-revision":revision},body:JSON.stringify(project)})).status,200);
    assert.deepEqual(await ws.json(path), project);
  });
});

test("undo/redo restore durable frames and mount data without storing previews, and coalesce slider edits", () => {
  const project = { name: "example", layers: [
    { id: "c", type: "image", srcFrames: [{ path: "a/000.png" }, { path: "a/001.png" }] },
    { id: "m", type: "layerfx", targetId: "c", options: { value: 1 } },
  ], activeId: "c" };
  const history = createHistory(projectSnapshot(project));
  project.layers[0].composite = { frames: ["temporary"] };
  project.canvas = { auto: true, w: 64, h: 64 };
  assert.equal(history.record(projectSnapshot(project)), false);
  project.layers[0].srcFrames.pop();
  history.record(projectSnapshot(project));
  for (const v of [2, 3, 4]) {
    project.layers[1].options.value = v;
    history.record(projectSnapshot(project), "slider");
  }
  assert.equal(history.undo().layers[1].options.value, 1);
  assert.equal(history.undo().layers[0].srcFrames.length, 2);
  assert.equal(history.dirty, false);
  assert.equal(history.redo().layers[0].srcFrames.length, 1);
  assert.equal(history.redo().layers[1].options.value, 4);
  history.markSaved();
  assert.equal(history.dirty, false);
});

test("continuous edits discard old results at enqueue time and only run the latest pending value", async () => {
  const layer = { value: 1 };
  const started = [], committed = [];
  let finishOld;
  const old = new Promise((resolve) => { finishOld = resolve; });
  const schedule = latestQueue(async (l, current) => {
    const value = l.value;
    started.push(value);
    if (value === 1) await old;
    if (current()) committed.push(value);
  });
  const a = schedule(layer);
  await Promise.resolve();
  layer.value = 2;
  const b = schedule(layer, 30);
  layer.value = 3;
  const c = schedule(layer, 30);
  finishOld();
  await a;
  assert.deepEqual(committed, [], "older result may finish during the next edit's debounce window");
  await Promise.all([b, c]);
  assert.deepEqual(started, [1, 3]);
  assert.deepEqual(committed, [3]);
});

test("frame edits remap poses, ranges, reference and audio offsets", async () => {
  const {editFrames} = await import("../app/js/frame-edit.js");
  const c = {srcFrames:Array.from({length:12},()=>({duration:40})), options:{audioEdit:{asset:{},offsetMs:130}}};
  const trail = {keys:[0,3,6,9,11].map(index=>({index})),frameDepths:{3:"back"}};
  const effect = {from:3,to:9};
  const mounts = [trail,effect].map(options=>({options}));
  assert.equal(editFrames(c,mounts,[1],false,3),2);
  assert.deepEqual(trail.keys.map(k=>k.index),[0,2,5,8,10]);
  assert.equal(c.options.audioEdit.offsetMs,90);
  assert.deepEqual(effect,{from:2,to:8});
  editFrames(c,mounts,[2],true,2);
  assert.deepEqual(trail.keys.map(k=>k.index),[0,2,3,6,9,11]);
  assert.deepEqual(trail.frameDepths,{2:"back",3:"back"});
  assert.deepEqual(effect,{from:2,to:9});
});

test("project filenames, concurrent save protection and ten backups survive restart", async t=>{
  const ws = await startWorkshop(t);
  const a = "/api/projects/Test%20A.json", b = "/api/projects/Test_A.json";
  const doc = {name:"Test A",layers:[]};
  await ws.json(a,doc);
  await ws.json(b,{...doc,name:"Test_A"});
  assert.deepEqual(await ws.json(a),doc);
  const {revision} = await ws.json(a+"?info");
  const post = () => fetch(ws.url+a,{method:"POST",headers:{"x-revision":revision},body:JSON.stringify({...doc,n:1})});
  assert.deepEqual((await Promise.all([post(),post()])).map(r=>r.status).sort(),[200,409]);
  for(let n=2;n<=12;n++) {
    const current = await ws.json(a+"?info");
    const res = await fetch(ws.url+a,{method:"POST",headers:{"x-revision":current.revision},body:JSON.stringify({...doc,n})});
    assert.equal(res.status,200);
  }
  await ws.restart();
  const history = await ws.json(a+"?history");
  assert.equal(history.length,10);
  assert.equal((await ws.json(a+"?version="+history[0])).n,11);
  assert.equal((await ws.json(a+"?version="+history.at(-1))).n,2);
  assert.equal((await ws.json(b)).name,"Test_A");
});

test("portable projects restore image, audio and custom appearance in a clean workshop", async t=>{
  const ws = await startWorkshop(t), other = await startWorkshop(t);
  const layer = await solidLayer(ws,"sample",2,2,[[[4,5,6,255],80]]);
  const wav = Buffer.from("524946462800000057415645666d7420100000000100020044ac000010b1020004001000646174610400000001000100","hex");
  const asset = await (await fetch(ws.url+"/api/vfx-audio",{method:"POST",body:wav})).json();
  layer.options = {audioEdit:{asset:{...asset,name:"sample.wav"}}};
  const look = await ws.json("/api/sword-appearances",{name:"贴图",dataUrl:"data:image/png;base64,"+swordPng().toString("base64")});
  const project = {name:"travel",layers:[layer,{id:"look",type:"sword",options:{swordAppearance:look.id}}]};
  const bytes = Buffer.from(await (await ws.req("/api/project-package",{project})).arrayBuffer());
  const restore = () => fetch(other.url+"/api/project-package?import",{method:"POST",body:bytes});
  const result = await restore();
  assert.equal(result.status,200);
  const [imported] = (await result.json()).layers;
  assert.notEqual(imported.assetId,layer.assetId);
  assert.deepEqual(await other.bytes(imported.srcFrames[0].url),await ws.bytes(layer.srcFrames[0].url));
  assert.deepEqual(await other.bytes(look.url),await ws.bytes(look.url));
  const audio = await other.json("/api/image-audio",{edit:imported.options.audioEdit,durations:[80],loop:true});
  assert.equal(audio.durationMs,80);
  bytes[60]^=1;
  assert.equal((await restore()).status,400);
});

test("cache cleanup protects current files, unknown entries and projects",async t=>{
  const ws = await startWorkshop(t);
  const a="1234567890abcdef", b="abcdef1234567890";
  for (const file of [a+".png",b+".png","mine.png"]) await writeFile(path.join(ws.root,".cache",file),"test");
  await ws.json("/api/projects/test",{name:"test",layers:[]});
  await ws.json("/api/cache-manager",{action:"limit",limit:128});
  const result = await ws.json("/api/cache-manager",{action:"clear",keep:[a]});
  assert.equal(result.removed,4);
  assert.equal(result.bytes,4);
  assert.equal(result.limit,128);
  assert.equal(await readFile(path.join(ws.root,".cache","mine.png"),"utf8"),"test");
  assert.equal((await ws.json("/api/projects/test")).name,"test");
});

test("legacy image IDs work in canvas export",async()=>{
  const {compositeCanvas} = await import("../lib/composite.mjs");
  const f = {source:"/assets/bsun7k4x2m/000.png",w:1,h:1,x:0,y:0,sx:0,sy:0};
  await compositeCanvas({w:1,h:1,anchor:{x:0,y:0},tracks:[[f]],durations:[40]},async()=>swordPng());
});
