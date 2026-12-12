import { test, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, existsSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { decodePng, encodePng } from "../tools/png.mjs";
import { verifyGif } from "../tools/gif.mjs";
import { loadRecipe } from "../lib/recipe.mjs";
import { Painter } from "../core/painter.js";
import { diveBlade, diveImpact } from "../lib/dive.js";
import { impactColumn } from "../lib/burst.js";
import { fireLine, samplePath } from "../lib/fire-line.js";
import { groundScorch } from "../lib/scorch.js";
import { meta as tigerMeta } from "../fx/fire/flame-tiger-reference-pounce.js";
import { articulatedPose, HIT } from "../fx/fire/flame-tiger-reference-motion.js";
import { SOURCE_FRAME, UNIT } from "../fx/fire/flame-tiger-workshop-art.js";
import tigerSource from "../fx/fire/assets/flame-tiger-workshop-87x46.json" with { type: "json" };
import { create as createWaterTornado, meta as tornadoMeta } from "../fx/water/water-tornado.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const temp = realpathSync(tmpdir());
const dir = mkdtempSync(join(temp, "vfxgen-test-"));
after(() => {
  const path = realpathSync(dir);
  if (dirname(path) === temp && basename(path).startsWith("vfxgen-test-")) rmSync(path, { recursive: true, force: true });
});

const fx = "fx/dragon/z-dragon-slash-act.js";
const sample = "recipes/z-dragon-slash.recipe.json";
const ice = "recipes/z-dragon-slash-ice.recipe.json";
const budget = { maxInkPct: 12.4, maxLightPct: 7.2, minEdgePx: 2, maxColors: 576 };
const budgetArgs = ["--budget", JSON.stringify(budget)];
const files = d => readdirSync(d, { withFileTypes: true, recursive: true })
  .filter(e => e.isFile()).map(e => join(e.parentPath || e.path, e.name).slice(d.length + 1)).sort();

function cli(out, args, expected = 0) {
  const result = spawnSync(process.execPath, ["tools/render.mjs", ...args, "--out", out], { cwd: root, encoding: "utf8" });
  assert.ifError(result.error);
  assert.equal(result.status, expected, result.stderr + result.stdout);
  return result;
}
function equalFiles(a, b) {
  const names = files(a);
  assert.deepEqual(names, files(b));
  for (const f of names) assert(readFileSync(join(a, f)).equals(readFileSync(join(b, f))), f);
}

test("plain pixel person breathes locally with planted feet and an identical loop seam", () => {
  const out = join(dir, "plain-person-idle");
  cli(out, ["--recipe", "recipes/plain-person-idle.recipe.json"]);
  const { frames, meta } = JSON.parse(readFileSync(join(out, "sheet.json")));
  assert.equal(meta.vfxgen.loop, true);
  assert.equal(meta.vfxgen.sampling, "point");
  assert.equal(meta.vfxgen.durationMs, 1200);
  assert.equal(meta.vfxgen.audio, undefined);
  assert.deepEqual(meta.vfxgen.anchor, { x: 24, y: 44 });
  assert.equal(frames.length, 30);
  const rasters = frames.map(({ filename, duration }) => {
    assert.equal(duration, 40);
    const { w, h, data } = decodePng(readFileSync(join(out, filename)));
    assert.deepEqual([w, h], [48, 48]);
    assert.equal(data[3], 0);
    return new Uint32Array(data.buffer, data.byteOffset, w * h);
  });
  const neutral = rasters[0];
  const poses = new Set();
  let maxSilhouetteDelta = 0;
  for (const raster of rasters) {
    let silhouette = 0;
    for (let i = 0; i < raster.length; i++) {
      const alpha = raster[i] >>> 24;
      assert(alpha === 0 || alpha === 255);
      if (raster[i] === neutral[i]) continue;
      const x = i % 48, y = Math.floor(i / 48);
      assert(x >= 19 && x <= 29 && y >= 16 && y <= 21, `pixel drift at (${x}, ${y})`);
      if (alpha !== (neutral[i] >>> 24)) silhouette++;
    }
    maxSilhouetteDelta = Math.max(maxSilhouetteDelta, silhouette);
    poses.add(Buffer.from(raster.buffer, raster.byteOffset, raster.byteLength).toString("base64"));
  }
  assert(maxSilhouetteDelta > 0 && maxSilhouetteDelta <= 4, "only a few chest and shoulder edge pixels may move");
  assert.equal(poses.size, 4);
  assert.deepEqual(rasters.at(-1), neutral);
});

test("tiger changes silhouette without particles, keeps toes planted and closes its jaw independently", () => {
  const recipe = "recipes/flame-tiger-reference-pounce.recipe.json";
  const out = join(dir, "reference-tiger"), bare = join(dir, "reference-tiger-bare");
  cli(out, ["--recipe", recipe]);
  const preview = verifyGif(readFileSync(join(out, "preview.gif")));
  assert.equal(preview.ok, true);
  assert.equal(preview.frames, 42);
  const { frames, meta } = JSON.parse(readFileSync(join(out, "sheet.json")));
  assert.equal(frames.reduce((ms, frame) => ms + frame.duration, 0), 1400);
  assert.equal(meta.vfxgen.loop, false);

  cli(bare, ["--recipe", recipe, "--opts", '{"intensity":0,"embers":0,"impactStyle":"none"}']);
  const getFrame = (n) => readFileSync(join(bare, "frames", `f${String(n).padStart(3, "0")}.png`));
  const o = tigerMeta.options, pose = (f, options = o) => articulatedPose(f, options);
  const mask = (f) => {
    const { w, h, data } = decodePng(getFrame(f));
    const [ox, oy] = pose(f).shoulder.map((n, i) => Math.round(n + tigerMeta.origin[i]));
    const set = new Set();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3]) set.add(`${x-ox},${y-oy}`);
    }
    return set;
  };
  for (const [a, b] of [[9, 11], [11, 14], [14, 17], [17, HIT], [HIT, 26]]) {
    const first = mask(a), next = mask(b), union = new Set([...first, ...next]);
    const common = [...first].filter((p) => next.has(p)).length;
    assert(1 - common / union.size > 0.22, `frames ${a} and ${b} should differ even when aligned at the shoulder`);
  }
  assert(getFrame(HIT).equals(getFrame(HIT + 2)));
  assert(!getFrame(HIT).equals(getFrame(HIT + 4)));
  assert.deepEqual(pose(5).nearRear[3], pose(9).nearRear[3]);
  assert.deepEqual(pose(HIT).nearFront[3], pose(27).nearFront[3]);
  assert.deepEqual(pose(HIT).farFront[3], pose(27).farFront[3]);
  assert(pose(26).shoulder[1] > pose(HIT).shoulder[1] + 7);
  assert(pose(17).jaw > 0 && pose(HIT).jaw < -0.56);
  assert.deepEqual(pose(HIT).head, pose(HIT, { ...o, biteFlex: 0 }).head);
  assert.notEqual(pose(HIT).jaw, pose(HIT, { ...o, biteFlex: 0 }).jaw);
  assert.notDeepEqual(pose(17).nearFront[3], pose(17, { ...o, clawFlex: 0 }).nearFront[3]);
  assert.notDeepEqual(pose(9).tailTip, pose(9, { ...o, tailFlex: 0 }).tailTip);
  assert(pose(HIT, { ...o, reach: 112 }).nearFront[3][0] > pose(HIT, { ...o, reach: 52 }).nearFront[3][0]);
});

test("no-slash tiger keeps its source coat and silhouette continuous into the landing", () => {
  const out = join(dir, "reference-tiger-no-slash");
  cli(out, ["--recipe", "recipes/flame-tiger-reference-pounce-no-slash.recipe.json",
    "--opts", '{"intensity":0,"embers":0}']);
  const sheet = (folder) => JSON.parse(readFileSync(join(folder, "sheet.json")));
  const png = (folder, f) => decodePng(readFileSync(join(folder, "frames", `f${String(f).padStart(3, "0")}.png`)));
  const first = png(out, 0);
  const { pixelQuality } = JSON.parse(readFileSync(join(out, "metrics.json")));
  assert.deepEqual(pixelQuality.frames.map(f => f.frame), Array.from({ length: HIT + 9 }, (_, i) => i));
  assert(pixelQuality.frames.slice(0, SOURCE_FRAME + 2).every(f => f.referenceMatched === true));
  assert(pixelQuality.frames.slice(SOURCE_FRAME + 2).every(f => f.referenceMatched === null));
  assert.equal(first.w, 216);
  assert.equal(first.h, 106);
  assert(first.data.some((v, i) => i % 4 === 3 && v === 255), "the tiger is present as soon as it spawns");
  assert(first.data.some((v, i) => i % 4 === 3 && v === 0), "the sprite has a transparent background");
  // At 1x these windows isolate the forward toes, the two hind-leg silhouettes
  // and the lower jaw. Fragmentation alone didn't catch the previous shapes.
  const count = (left, top, right, bottom, match = () => true) => {
    let n = 0;
    for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
      const i = (y * first.w + x) * 4;
      if (first.data[i + 3] === 255 && match(first.data[i], first.data[i + 1])) n++;
    }
    return n;
  };
  assert(count(74, 76, 78, 80) >= 8, "the near front toes extend forward from the heel");
  assert(count(85, 75, 89, 79) >= 5, "the far front toes have a separate forward contour");
  assert(count(40, 65, 51, 71) >= 60 && count(47, 68, 54, 74) >= 30, "both hind legs retain their volume");
  assert(count(96, 60, 100, 64, (r, g) => r > 240 && g >= 207) >= 4, "the pale lower jaw remains below the muzzle at rest");
  const pose = (f) => articulatedPose(f, tigerMeta.options, { standingStart: true });
  const standing = pose(0), loaded = pose(9);
  assert.deepEqual(standing, pose(2));
  assert(standing.head[1] < loaded.head[1] - 15, "the standing head is above the loaded pose");
  assert(standing.shoulder[0] > loaded.shoulder[0] + 12, "the weight shifts back before the jump");
  for (let f = 1; f <= 9; f++) for (const leg of ["nearFront", "farFront", "nearRear", "farRear"]) {
    const [x, y] = pose(f)[leg][3], [sx, sy] = standing[leg][3];
    assert(Math.hypot(x - sx, y - sy) < 1e-9, `${leg} slides on frame ${f}`);
  }
  for (let f = 9; f < 42; f++) assert.deepEqual(pose(f), articulatedPose(f, tigerMeta.options));
  const { frames, meta } = sheet(out);
  assert.equal(frames.length, 42);
  assert.equal(frames.reduce((ms, frame) => ms + frame.duration, 0), 1400);
  const attack = png(out, SOURCE_FRAME);
  const { x, y } = meta.vfxgen.anchor;
  const [sx, sy] = pose(SOURCE_FRAME).shoulder;
  const ax = x + Math.round(sx * UNIT - 48), ay = y + Math.round(sy * UNIT - 14);
  const expected = new Uint8Array(attack.w * attack.h * 4);
  const pixels = inflateSync(Buffer.from(tigerSource.pixels, "base64"));
  for (const [i, index] of pixels.entries()) {
    if (!index) continue;
    const rgb = Buffer.from(tigerSource.palette[index - 1].slice(1), "hex");
    expected.set([...rgb, 255], ((ay + Math.floor(i / tigerSource.width)) * attack.w + ax + i % tigerSource.width) * 4);
  }
  assert(Buffer.from(attack.data).equals(expected), "the pounce is a native-pixel copy of the supplied sprite");
  // Remove root travel by finding the bounded integer translation that
  // preserves the most outline and exact coat colors. A plausible but
  // different tiger image at the seam still fails this comparison.
  const ink = ({ w, data }) => {
    const result = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i+3]) result.push([i/4%w, Math.floor(i/4/w), data[i]*65536 + data[i+1]*256 + data[i+2]]);
    }
    return result;
  };
  let previous = ink(png(out, SOURCE_FRAME + 1));
  for (let f = SOURCE_FRAME + 2; f <= HIT + 8; f++) {
    const next = png(out, f), visible = ink(next);
    let best = { silhouette: 0, coat: 0, score: 0 };
    for (let dy = -3; dy <= 12; dy++) for (let dx = -3; dx <= 16; dx++) {
      let common = 0, exact = 0;
      for (const [x, y, color] of previous) {
        const u = x + dx, v = y + dy;
        if (u < 0 || u >= next.w || v < 0 || v >= next.h) continue;
        const q = (v*next.w+u)*4;
        if (!next.data[q+3]) continue;
        common++;
        exact += Number(color === next.data[q]*65536 + next.data[q+1]*256 + next.data[q+2]);
      }
      const union = previous.length + visible.length - common;
      const score = (common + 2*exact) / union;
      if (score > best.score) best = { score, silhouette: common/union, coat: exact/common };
    }
    const seam = f === SOURCE_FRAME + 2;
    assert(best.silhouette >= (seam ? .89 : .80) && best.coat >= (seam ? .74 : .48),
      `frame ${f} → ${f + 1}: unexpected pose or texture jump ${JSON.stringify(best)}`);
    previous = visible;
  }
});

test("the no-slash landing firewave stays behind the tiger and below its chin", () => {
  const recipe = ["--recipe", "recipes/flame-tiger-reference-pounce-no-slash.recipe.json"];
  const calm = join(dir, "tiger-landing-without-wave"), impact = join(dir, "tiger-landing-with-wave");
  cli(calm, [...recipe, "--opts", '{"impactStyle":"none"}']);
  cli(impact, recipe);
  const readFrame = (folder, frame) => decodePng(readFileSync(join(folder, "frames",
    `f${String(frame).padStart(3, "0")}.png`)));
  for (const frame of [HIT, HIT + 2, HIT + 4, HIT + 6, HIT + 8]) {
    const a = readFrame(calm, frame), b = readFrame(impact, frame);
    let added = 0;
    for (let i = 0; i < a.data.length; i += 4) {
      if (a.data[i + 3]) {
        assert(a.data.subarray(i,i+4).every((channel,j)=>channel===b.data[i+j]),
          `fire painted over the tiger on frame ${frame + 1}`);
      } else if (b.data[i + 3]) {
        added++;
        assert(Math.floor(i / 4 / a.w) >= 76, `fire climbed into the face on frame ${frame + 1}`);
      }
    }
    assert(added > 0, `ground fire should still be visible on frame ${frame + 1}`);
  }
});

test("the renderer rejects the old tiger opener before publishing an atlas", () => {
  const out = join(dir, "rejected-tiger"), fixture = join(dir, "old-opener.mjs");
  const url = name => JSON.stringify(new URL(`../fx/fire/${name}.js`, import.meta.url).href);
  // Rebuild the offending first frame with its actual old drawing path and
  // standing pose. It is opaque where expected, uses the original palette,
  // and fits the canvas, but the resampled face and paws are fragmented.
  writeFileSync(fixture, `
    import { meta as checked } from ${url("flame-tiger-reference-pounce-no-slash")};
    import { meta as original } from ${url("flame-tiger-reference-pounce")};
    import { articulatedPose } from ${url("flame-tiger-reference-motion")};
    import { drawReferenceTiger, palette } from ${url("flame-tiger-reference-art")};
    import { hex } from ${JSON.stringify(new URL("../core/color.js", import.meta.url).href)};
    export const meta = { ...checked, size: original.size, origin: original.origin };
    export const create = opts => ({
      draw(p) {
        drawReferenceTiger(p, i => hex(palette[i]),
          articulatedPose(0, opts, { standingStart: true }), {});
      }
    });
  `);
  const result = cli(out, ["--fx", fixture, "--frames", "1", "--bg", "202733", "--scale", "3"], 1);
  assert.match(result.stderr, /像素质检失败.*帧 1：局部像素碎裂/);
  assert(!existsSync(out), "the rejected image is never published");
});

test("direct effect, freshly frozen recipe and shipped three-cue recipe reproduce every byte", () => {
  const a = join(dir, "original"), b = join(dir, "saved"), c = join(dir, "shipped"), frozen = join(dir, "frozen.json");
  cli(a, ["--fx", fx, "--bg", "ground", ...budgetArgs, "--save", frozen]);
  cli(b, ["--recipe", frozen]);
  cli(c, ["--recipe", sample]);
  equalFiles(a, b);
  equalFiles(b, c);

  const shot = decodePng(readFileSync(join(c, "frames", "f013.png")));
  assert.equal(shot.w, 232);
  assert.equal(shot.h, 168);
  assert(shot.data.some((v, i) => i % 4 === 3 && v === 0));
  assert(shot.data.some((v, i) => i % 4 === 3 && v === 255));
  const gif = verifyGif(readFileSync(join(c, "preview.gif")));
  assert.equal(gif.ok, true);
  assert.equal(gif.frames, 59);
  const { frames, meta } = JSON.parse(readFileSync(join(c, "sheet.json")));
  assert.equal(meta.vfxgen.act.hits.length, 3);
  assert(meta.vfxgen.act.windup > 0);
  assert.equal(frames.length, 59);
  assert.deepEqual(new Set(frames.map(f => f.duration)), new Set([41, 42]));
  assert.equal(frames.reduce((ms, f) => ms + f.duration, 0), 2458);
  assert.equal(meta.vfxgen.durationMs, 2458);
});

test("editing the dive hit stop changes the natural frame count without changing the action span", () => {
  const action = [];
  for (const [diveStop, count, durationMs] of [[0, 57, 2375], [4, 61, 2542]]) {
    const out = join(dir, `dive-stop-${diveStop}`);
    cli(out, ["--fx", fx, "--opts", JSON.stringify({ diveStop })]);
    const { frames, meta: { vfxgen } } = JSON.parse(readFileSync(join(out, "sheet.json")));
    assert.equal(frames.length, count);
    assert.equal(frames.reduce((ms, frame) => ms + frame.duration, 0), durationMs);
    assert.equal(vfxgen.durationMs, durationMs);
    assert.deepEqual(vfxgen.anchor, { x: 116, y: 140 });
    assert.deepEqual(vfxgen.act.hits.map((hit) => hit.freeze), [1 / 24, 1 / 24, diveStop / 24]);
    const { hits, ...span } = vfxgen.act;
    action.push(span);
  }
  assert.deepEqual(action[0], action[1]);
});

test("dragon audio follows the actual output clock through hit stop", () => {
  const timelines = [];
  const stoppedFrames = [];
  const out = join(dir, "dragon-audio");
  for (const sweepStop of [1, 4]) {
    cli(out, ["--fx", fx, "--opts", JSON.stringify({ sweepStop })]);
    const { frames, meta: { vfxgen } } = JSON.parse(readFileSync(join(out, "sheet.json")));
    const { audio, durationMs } = vfxgen;
    let elapsed = 0;
    const starts = new Set(frames.map(({ duration }) => {
      const start = elapsed;
      elapsed += duration;
      return start;
    }));
    assert.equal(audio.durationMs, elapsed);
    assert.equal(audio.events.length, 7);
    assert(audio.events.every(({ timeMs }) => starts.has(timeMs)));
    assert.equal(audio.material, "steel");
    assert.equal(audio.element, "fire");
    const hits = audio.events.filter(({ soundId }) => soundId.endsWith("-hit"));
    timelines.push(hits.map(({ timeMs }) => timeMs));
    assert.deepEqual(hits.map(({ strength }) => strength), [0.4, 0.6, 1]);
    assert.equal(new Set(audio.events.map(({ clipId }) => clipId)).size, 7);
    const [sweep, follow] = audio.events.filter(({ soundId }) => soundId === "blade-sweep");
    assert(sweep.motion[0].pan < -0.1 && sweep.motion.at(-1).pan > 0.4);
    assert(Math.max(...sweep.motion.map(({ speed }) => speed)) > 500);
    assert.equal(sweep.motion.at(-1).speed, 0);
    stoppedFrames.push(sweep.motion.filter(({ speed }) => speed === 0).length);
    assert(!readFileSync(join(out, audio.clips[sweep.clipId])).equals(readFileSync(join(out, audio.clips[follow.clipId]))));
    assert(!readFileSync(join(out, audio.clips[hits[0].clipId])).equals(readFileSync(join(out, audio.clips[hits[1].clipId]))));
    const wav = readFileSync(join(out, audio.file));
    assert.equal(wav.toString("ascii", 8, 12), "WAVE");
    assert.equal(wav.readUInt16LE(22), 2);
    assert.equal(wav.readUInt32LE(24), 44100);
    assert.equal(wav.readUInt32LE(40), Math.round(durationMs * 44.1) * 4);
    assert(wav.subarray(44 + 44100 * 4).some(byte => byte !== 0));
  }
  assert.deepEqual(timelines, [[500, 1167, 1583], [500, 1333, 1750]]);
  assert(stoppedFrames[1] > stoppedFrames[0]);

  const clean = join(dir, "dragon-glass");
  cli(clean, ["--fx", fx, "--opts", JSON.stringify({ sweepStop: 4, soundMaterial: "glass", soundElement: "ice" })]);
  const glass = JSON.parse(readFileSync(join(clean, "sheet.json"))).meta.vfxgen.audio;
  assert.deepEqual([glass.material, glass.element], ["glass", "ice"]);
  assert.deepEqual(glass.events.filter(({ strength }) => strength).map(({ timeMs }) => timeMs), timelines[1]);
  assert(readFileSync(join(clean, "sheet.png")).equals(readFileSync(join(out, "sheet.png"))));
  assert(!readFileSync(join(clean, glass.file)).equals(readFileSync(join(out, glass.file))));

  cli(out, ["--fx", "fx/earth/meteor-impact.js"]);
  assert(readdirSync(out).includes("sfx.wav"));
  assert(!readdirSync(out).some(file => /^sfx-(?:blade|ground-hit-2)/.test(file)));
});

test("the 2x atlas metadata slices the same pixels as the native PNG sequence", () => {
  const out = join(dir, "meteor-2x");
  cli(out, ["--fx", "fx/earth/meteor-impact.js", "--scale", "2"]);
  const { frames, meta } = JSON.parse(readFileSync(join(out, "sheet.json")));
  const metrics = JSON.parse(readFileSync(join(out, "metrics.json")));
  const atlas = decodePng(readFileSync(join(out, meta.image)));
  const f = frames[5]; // a visible frame outside both the first column and first row
  const frame = decodePng(readFileSync(join(out, f.filename)));
  const { x, y, w, h } = f.frame;

  assert.deepEqual(meta.size, { w: atlas.w, h: atlas.h });
  assert.deepEqual([frame.w, frame.h], [192, 144]);
  assert.deepEqual(f.frame, { x: 384, y: 288, w: 384, h: 288 });
  assert.deepEqual(f.sourceSize, { w, h });
  assert.deepEqual(f.spriteSourceSize, { x: 0, y: 0, w, h });
  assert.deepEqual(meta.vfxgen.anchor, { x: 192, y: 232 });
  assert.deepEqual(meta.vfxgen.bounds, Object.fromEntries(Object.entries(metrics.bounds).map(([k, v]) => [k, v * 2])));

  for (let row = 0; row < h; row++) {
    const expected = new Uint8ClampedArray(w * 4);
    for (let col = 0; col < frame.w; col++) {
      const from = (Math.floor(row / 2) * frame.w + col) * 4;
      const pixel = frame.data.subarray(from, from + 4);
      expected.set(pixel, col * 8);
      expected.set(pixel, col * 8 + 4);
    }
    const start = ((y + row) * atlas.w + x) * 4;
    assert.deepEqual(atlas.data.subarray(start, start + w * 4), expected, `atlas row ${row}`);
  }
});

test("the standalone thunder slash shares its charge, dash and impact timing with audio", () => {
  const recipe = "recipes/thunder-breath-first-form.recipe.json";
  for (const [chargeFrames, dashMs, hitMs] of [[10, 333, 433], [13, 433, 533]]) {
    const out = join(dir, `thunder-${chargeFrames}`);
    cli(out, ["--recipe", recipe, "--opts", JSON.stringify({ chargeFrames })]);
    const { frames, meta } = JSON.parse(readFileSync(join(out, "sheet.json")));
    const { audio, durationMs, anchor, act } = meta.vfxgen;
    assert.equal(act, undefined);
    assert.deepEqual(anchor, { x: 57, y: 109 });
    assert.equal(frames.length, 33);
    assert.equal(durationMs, 1100);
    assert.equal(audio.durationMs, durationMs);
    assert.deepEqual([audio.material, audio.element], ["arc", "thunder"]);
    const [charge, dash, hit] = audio.events;
    assert.deepEqual(audio.events.map(event => event.soundId), ["electric-charge", "electric-dash", "electric-crack"]);
    assert.deepEqual([charge.timeMs, dash.timeMs, hit.timeMs], [67, dashMs, hitMs]);
    assert(dash.motion[0].pan < -0.4 && dash.motion.at(-1).pan > 0.5);
    assert(dash.motion.some(point => point.speed > 1500));
    assert(hit.pan > 0.5);
    const frame = decodePng(readFileSync(join(out, frames[chargeFrames + 3].filename)));
    assert.equal(frame.data[3], 0);
    assert(frame.data.some((value, i) => i % 4 === 3 && value === 255));
    for (const filename of [audio.file, ...Object.values(audio.clips)]) {
      assert.equal(readFileSync(join(out, filename)).toString("ascii", 0, 4), "RIFF");
    }
  }
});

function waveRange(wav, startMs = 0, endMs = Infinity) {
  const from = 44 + Math.round(startMs * 44.1) * 4;
  const to = Math.min(wav.length, 44 + Math.round(endMs * 44.1) * 4);
  let peak = 0;
  for (let i = from; i < to; i += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(i)));
  return peak;
}

test("new effects get motion-shaped audio without defining a sound cue", () => {
  const effect = join(dir, "unnamed-effect.mjs");
  const scene = `
    export function create() {
      return { draw(p, t) {
        if (t >= .19) p.circle(-8, -9, t >= .49 ? 8 : 3, 0xff66ccff);
      }};
    }
  `;
  for (const [tags, profile, expected] of [
    [[], "air", ["air-move"]],
    [["water"], "water", ["water-sweep", "water-splash"]],
  ]) {
    writeFileSync(effect, `export const meta = { size: [64, 48], origin: [32, 24], duration: .9, fps: 30, tags: ${JSON.stringify(tags)} };` + scene);
    const out = join(dir, "auto-foley-" + profile);
    cli(out, ["--fx", effect, "--bg", "12141a"]);
    const info = JSON.parse(readFileSync(join(out, "sfx.json")));
    assert.equal(info.source, "hybrid-foley");
    assert.equal(info.profile, profile);
    assert.deepEqual(info.events.map(e => e.soundId), expected);
    assert.equal(info.events[0].timeMs, 400);
    assert(info.events[0].acoustic.mass > 0);
    if (profile === "water") assert.equal(info.events[1].timeMs, 500);
    const wav = readFileSync(join(out, info.file));
    assert.equal(wav.readUInt32LE(24), 44100);
    assert.equal(wav.length, 44 + 4 * 39690);
    assert.equal(waveRange(wav, 0, 400), 0);
    assert(waveRange(wav, 410) > 900, "fallback mix must contain audible PCM after the trigger");
  }
  // Same material, seed and cadence; a larger draw still changes the actual mix.
  writeFileSync(effect, 'export const meta = { size: [64, 48], origin: [32, 24], duration: .9, fps: 30, tags: ["water"] };'
    + scene.replace("? 8 : 3", "? 14 : 5"));
  const larger = join(dir, "auto-foley-water-large");
  cli(larger, ["--fx", effect]);
  const baseline = join(dir, "auto-foley-water");
  const read = path => JSON.parse(readFileSync(join(path, "sfx.json")));
  assert.deepEqual(read(larger).events.map(e => e.timeMs), read(baseline).events.map(e => e.timeMs));
  assert(read(larger).events[1].acoustic.mass > read(baseline).events[1].acoustic.mass);
  assert(!readFileSync(join(larger, "sfx.wav")).equals(readFileSync(join(baseline, "sfx.wav"))));
});

test("poison fog triggers one fitted pop per bubble, or just the loop bed at zero bubbles", () => {
  for (const count of [0, 1]) {
    const out = join(dir, "poison-audio-" + count);
    cli(out, ["--fx", "fx/poison/poison-fog.js", "--opts", JSON.stringify({ bubbles: count })]);
    const { file, events, durationMs, loop } = JSON.parse(readFileSync(join(out, "sfx.json")));
    assert.equal(loop, true);
    assert.equal(events.filter(e => e.soundId === "poison-bed").length, 1);
    const bubbles = events.filter(e => e.soundId === "bubble-rise");
    assert.equal(bubbles.length, count * 10);
    assert(bubbles.every(e => e.character.radius >= 1.4 && e.character.radius <= 3.1 && e.timeMs < durationMs));
    const wav = readFileSync(join(out, file));
    assert.equal(wav.length, 44 + durationMs * 44.1 * 4);
    assert(waveRange(wav, 0, 50) > 250 && waveRange(wav, durationMs - 50) > 250);
  }
});

test("the approved water tornado sound is a seamless, full-length recording", () => {
  const out = join(dir, "tornado-foley");
  cli(out, ["--fx", "fx/water/water-tornado.js"]);
  const audio = JSON.parse(readFileSync(join(out, "sfx.json")));
  assert.equal(audio.loop, true);
  assert.deepEqual(audio.markers, [{ timeMs: 0, action: "water-bed" }]);
  const wav = readFileSync(join(out, audio.file));
  assert.equal(audio.durationMs, 1800);
  assert.equal(wav.length, 44 + 4 * 79380);
  assert(waveRange(wav, 0, 10) > 1000 && waveRange(wav, 1790) > 1000);
  for (const channel of [0, 2]) {
    const at = frame => wav.readInt16LE(44 + frame * 4 + channel);
    const last = 79379;
    const steps = Array.from({ length: 500 }, (_, i) => (
      [Math.abs(at(i + 1) - at(i)), Math.abs(at(last - i) - at(last - i - 1))]
    )).flat().sort((a, b) => a - b);
    assert(Math.abs(at(0) - at(last)) <= steps[950], "the join is within the recording's normal sample-to-sample changes");
  }
});

test("preview scene only changes the GIF, while disabling shake changes painted hit frames", () => {
  const a = join(dir, "ground"), b = join(dir, "sky"), c = join(dir, "still");
  cli(a, ["--recipe", sample]);
  cli(b, ["--recipe", sample, "--bg", "sky"]);
  cli(c, ["--recipe", sample, "--shake", "0"]);
  for (const name of files(a)) {
    const same = readFileSync(join(a, name)).equals(readFileSync(join(b, name)));
    assert.equal(same, name !== "preview.gif", name);
  }
  assert(files(a).some(name => name.startsWith("frames") && !readFileSync(join(a, name)).equals(readFileSync(join(c, name)))));
});

test("inheritance and typed variables flow through validation and can be frozen", () => {
  const a = join(dir, "ice"), b = join(dir, "ice-repeat"), frozen = join(dir, "ice.json");
  cli(a, ["--recipe", ice, "--vars", '{"variantSeed":41}', "--save", frozen]);
  const cfg = loadRecipe(frozen);
  assert.equal(cfg.render.seed, 41);
  assert.equal(cfg.opts.seed, 41);
  assert.equal(cfg.opts.palette.length, 11);
  assert.equal(cfg.opts.reverseAt, 0.34);
  assert.equal(cfg.opts.diveAt, 0.9);
  cli(b, ["--recipe", frozen]);
  equalFiles(a, b);
  const invalid = cli(join(dir, "invalid-palette"), ["--recipe", ice, "--vars", '{"palette":["#fff"]}'], 1);
  assert.match(invalid.stderr, /至少需要 11 色/);
  const invalidTime = cli(join(dir, "invalid-time"), ["--recipe", sample, "--opts", '{"diveAt":0.1}'], 1);
  assert.match(invalidTime.stderr, /diveAt 至少晚于/);
  const cycle = join(dir, "cycle.json");
  writeFileSync(cycle, JSON.stringify({ extends: "cycle.json" }));
  assert.throws(() => loadRecipe(cycle), /继承循环/);
});

test("all four budget gates exit 1 before any frame or saved recipe is written", () => {
  for (const [limit, value, label] of [
    ["maxInkPct", 1, /峰值墨量/],
    ["maxLightPct", 0, /峰值发光覆盖率/],
    ["minEdgePx", 50, /最小边距/],
    ["maxColors", 10, /单帧最多可见 RGB 颜色/],
  ]) {
    const out = join(dir, limit), frozen = join(dir, limit + ".json");
    const r = cli(out, ["--recipe", sample, "--save", frozen, "--budget", JSON.stringify({ [limit]: value })], 1);
    assert.match(r.stderr, /超预算/);
    assert.match(r.stderr, label);
    assert.equal(existsSync(out), false);
    assert.equal(existsSync(frozen), false);
  }
});

test("rerendering into an existing directory removes stale frames and GIF while preserving sidecars", () => {
  const out = join(dir, "rerender"), fresh = join(dir, "fresh");
  const args = ["--fx", "fx/earth/meteor-impact.js"];
  cli(out, [...args, "--frames", "3", "--gif"]);
  const sidecar = join(out, "frames", "notes.txt");
  writeFileSync(sidecar, "Keep this file");
  assert(existsSync(join(out, "frames", "f002.png")));
  assert(existsSync(join(out, "preview.gif")));

  cli(out, [...args, "--frames", "2"]);
  cli(fresh, [...args, "--frames", "2"]);
  assert.deepEqual(files(out).filter(name => name !== join("frames", "notes.txt")), files(fresh));
  assert.equal(readFileSync(sidecar, "utf8"), "Keep this file");
  for (const name of files(fresh)) assert(readFileSync(join(out, name)).equals(readFileSync(join(fresh, name))), name);
});

test("inspect compare reports frame count, dimensions and RGBA changes as failures", () => {
  const base = join(dir, "compare-base"), candidate = join(dir, "compare-candidate");
  for (const target of [base, candidate]) mkdirSync(join(target, "frames"), { recursive: true });
  const set = (target, name, w, values) =>
    writeFileSync(join(target, "frames", name), encodePng(w, 1, Uint8Array.from(values)));
  const compare = (status, message) => {
    const result = spawnSync(process.execPath, ["tools/inspect.mjs", "--in", base, "--compare", candidate], { cwd: root, encoding: "utf8" });
    assert.ifError(result.error);
    assert.equal(result.status, status, result.stderr + result.stdout);
    assert.match(result.stdout, message);
  };
  const pixel = [10, 20, 30, 255];
  set(base, "f999.png", 1, pixel);
  set(base, "f1000.png", 1, pixel);
  set(candidate, "f999.png", 1, pixel);
  compare(1, /帧数不同/);

  set(candidate, "f1000.png", 1, pixel);
  compare(0, /全部 2 帧 RGBA 像素一致/);
  set(candidate, "f1000.png", 1, [18, 37, 30, 242]);
  compare(1, /帧\s+1\s+差异像素\s+1\s+最大通道差 17/);
  set(candidate, "f1000.png", 1, [10, 20, 30, 242]);
  compare(1, /帧\s+1\s+差异像素\s+1\s+最大通道差 13/);

  for (const name of ["f999.png", "f1000.png"]) set(candidate, name, 2, [...pixel, ...pixel]);
  compare(1, /尺寸不同/);
});

const extent = 192, origin = -extent / 2;
const pixelAt = (x, y) => (y - origin) * extent + (x - origin);
const palette = i => (0xff000000 | ((i + 1) * 0x0a100b)) >>> 0;
const blade = p => diveBlade(p, palette, 3, 24);

test("water tornado keeps its ground contact while the bare funnel animates across the seam", () => {
  const { size: [w, h], origin: [x, y], fps, duration, loop, options } = tornadoMeta;
  const at = (draw, t) => {
    const frame = { w, h, ox: -x, oy: -y, color: new Uint32Array(w * h), light: new Uint32Array(w * h) };
    draw(new Painter(frame), t);
    return frame.color;
  };
  assert.equal(loop, true);
  for (const direction of ["clockwise", "counterclockwise"]) {
    const { draw } = createWaterTornado({ ...options, direction, foam: 0, spray: 0 });
    const frames = Array.from({ length: duration * fps }, (_, i) => at(draw, i / fps));
    assert.deepEqual(at(draw, duration), frames[0]);
    const changes = (a, b) => {
      let n = 0;
      for (let i = 0; i < (y - 20) * w; i++) n += (a[i] === 0) !== (b[i] === 0);
      return n;
    };
    for (const pixels of frames) {
      assert(pixels[y * w + x], "ground contact at the sprite origin should remain covered");
    }
    const deltas = frames.slice(1).map((pixels, i) => changes(frames[i], pixels)).sort((a, b) => a - b);
    const seam = changes(frames.at(-1), frames[0]), median = deltas[deltas.length >> 1];
    assert(median > 0, "the water silhouette itself should move with foam and spray disabled");
    assert(seam >= 0.5 * median && seam <= 1.5 * median, `seam: ${seam}; median: ${median}`);
  }
});

function paint(draw, x = 0, y = 0, flip = false, angle = 0) {
  const frame = { w: extent, h: extent, ox: origin, oy: origin, color: new Uint32Array(extent ** 2), light: new Uint32Array(extent ** 2) };
  draw(new Painter(frame).place(x, y, flip, angle));
  return frame;
}

function remap(buffer, map) {
  const shifted = new Uint32Array(buffer.length);
  buffer.forEach((value, i) => {
    if (!value) return;
    const [x, y] = map(i % extent + origin, Math.floor(i / extent) + origin);
    assert(x >= origin && x < origin + extent && y >= origin && y < origin + extent);
    shifted[pixelAt(x, y)] = value;
  });
  return shifted;
}

test("local effect geometry and its light translate together", () => {
  const paths = {
    diveBlade: blade,
    diveImpact: p => diveImpact(p, palette, 2, 12, 0.8),
    impactColumn: p => impactColumn(p, palette, 2, 12, 22),
    fireLine: p => fireLine(p, palette, samplePath(s => [48 * s - 24, 8 - 12 * s], 32), 0, 1),
    groundScorch: p => groundScorch(p, palette, 1, { floorY: 4 }),
  };
  // Whole Bayer tiles keep screen-space dither in phase after translation.
  const dx = 32, dy = -12;
  for (const [name, draw] of Object.entries(paths)) {
    const a = paint(draw), b = paint(draw, dx, dy);
    assert(a.color.some(Boolean), name);
    for (const plane of ["color", "light"]) {
      const expected = remap(a[plane], (x, y) => [x + dx, y + dy]);
      assert(b[plane].every((value, i) => value === expected[i]), name + " " + plane);
    }
  }
});

test("dive blade opaque pixels and light follow mirror and quarter-turn placement", () => {
  const a = paint(blade);
  const points = [[3, 5, 7], [9, 5, 3]];
  const variants = [
    ["mirror", paint(blade, 0, 0, true), (x, y) => [-x - 1, y]],
    ["quarter turn", paint(blade, 0, 0, false, Math.PI / 2), (x, y) => [-y - 1, x]],
  ];
  assert(a.light.some(Boolean));
  for (const [name, b, map] of variants) {
    for (const [x, y, color] of points) {
      assert.equal(a.color[pixelAt(x, y)], palette(color));
      assert.equal(b.color[pixelAt(...map(x, y))], palette(color), name);
    }
    const expectedLight = remap(a.light, map);
    assert(b.light.every((value, i) => value === expectedLight[i]), name + " light");
  }
});

