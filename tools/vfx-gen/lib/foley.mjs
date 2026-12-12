import { readFileSync } from "node:fs";
import { clamp, lerp, Rng } from "../core/math.js";
import { acousticCue } from "./acoustic-scores.mjs";
import { addTexture, flecks, flow, struck, spatialTrace } from "./acoustic-textures.mjs";
import { cueNames } from "./audio-edit.mjs";

export const SAMPLE_RATE = 44100;
const asset = new URL("../foley/", import.meta.url);
const samples = new Map();
const frames = ms => Math.round(ms * SAMPLE_RATE / 1000);
const level = db => 10 ** (db / 20);
const smooth = x => x * x * (3 - 2 * x);

function recording(name) {
  if (samples.has(name)) return samples.get(name);
  const wav = readFileSync(new URL(name + ".wav", asset));
  if (wav.toString("ascii", 0, 4) !== "RIFF" || wav.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("无效的拟音素材：" + name);
  }
  let format, data;
  for (let at = 12; at + 8 <= wav.length; ) {
    const n = wav.readUInt32LE(at + 4);
    const id = wav.toString("ascii", at, at + 4);
    const chunk = wav.subarray(at + 8, at + 8 + n);
    if (id === "fmt ") format = chunk;
    if (id === "data") data = chunk;
    at += 8 + n + (n % 2);
  }
  const channels = format?.readUInt16LE(2);
  if (!data?.length || format?.readUInt16LE(0) !== 1 || ![1, 2].includes(channels)
      || format.readUInt32LE(4) !== SAMPLE_RATE || format.readUInt16LE(14) !== 16) {
    throw new Error("拟音素材需要 44.1 kHz 的 16 位 PCM：" + name);
  }
  const pcm = new Int16Array(data.length / 2);
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) {
    pcm[i] = data.readInt16LE(i * 2);
    peak = Math.max(peak, Math.abs(pcm[i]));
  }
  const result = { pcm, channels, length: pcm.length / channels, peak: peak || 1 };
  samples.set(name, result);
  return result;
}

function point(source, p, c) {
  const i = Math.floor(p), j = Math.min(i + 1, source.length - 1);
  const ch = Math.min(c, source.channels - 1);
  return lerp(source.pcm[i * source.channels + ch], source.pcm[j * source.channels + ch], p - i);
}

function stamp(out, name, {
  peakDb = -14, speed = 1, fadeIn = 7, fadeOut = 46, at = 0, pan = 0,
  motion, loop = false, natural = false, swap = false, source = recording(name),
  capMs, panOffset = 0, sweep,
} = {}) {
  const start = frames(at);
  const count = Math.min(out.length / 2 - start, capMs == null ? Infinity : frames(capMs),
    loop ? Infinity : Math.ceil(source.length / speed));
  if (count < 1) return;
  const attack = Math.min(frames(fadeIn), count * .22);
  const release = Math.min(frames(fadeOut), count * .4);
  const blend = Math.min(frames(125), Math.floor(source.length * .19));
  const period = source.length - blend;
  const effective = loop ? Math.max(1, Math.round(count * speed / period)) * period / count : speed;
  const gain = natural ? 1 / 32768 : level(peakDb) / source.peak;
  const positionAt = spatialTrace(motion, (motion?.length ? 0 : pan) + panOffset, true, sweep, count * 1000 / SAMPLE_RATE);
  let cursor = 0;
  for (let i = 0; i < count; i++) {
    const ms = (i + start) * 1000 / SAMPLE_RATE;
    const position = sweep?.length ? positionAt(ms - at) : positionAt(ms);
    let strength = 1;
    if (motion?.length) {
      while (cursor + 1 < motion.length && motion[cursor + 1].offsetMs <= ms) cursor++;
      const a = motion[cursor], b = motion[cursor + 1];
      const u = b ? clamp((ms - a.offsetMs) / Math.max(1, b.offsetMs - a.offsetMs)) : 0;
      const velocity = lerp(a.speed, b?.speed ?? a.speed, u);
      strength = .56 + .44 * clamp(velocity / 950);
    }
    const fade = loop ? 1 : Math.min(1, attack ? i / attack : 1, release ? (count - 1 - i) / release : 1);
    const p = loop ? (i * effective) % period + blend : Math.min(i * effective, source.length - 1);
    const amount = loop && p >= period ? smooth(clamp((p - period) / blend)) : 0;
    const volume = strength * fade * gain;
    for (let c = 0; c < 2; c++) {
      const ch = swap ? 1 - c : c;
      const a = point(source, p, ch);
      const sample = amount > 0 ? a * Math.sqrt(1 - amount) + point(source, p - period, ch) * Math.sqrt(amount) : a;
      out[2 * (i + start) + c] += sample * volume * Math.sqrt(1 + (c ? position : -position));
    }
  }
}

const blendRate = hz => 1 - Math.exp(-2 * Math.PI * clamp(hz, 18, 17000) / SAMPLE_RATE);

function conditioned(source, low, high) {
  if (!low && !high) return source;
  const pcm = new Float32Array(source.pcm.length);
  const lowTrack = [0, 0], highTrack = [0, 0];
  const a = low ? blendRate(low) : 0, b = high ? blendRate(high) : 1;
  let peak = 0;
  for (let i = 0; i < pcm.length; i++) {
    const c = i % source.channels, sample = source.pcm[i];
    lowTrack[c] += a * (sample - lowTrack[c]);
    highTrack[c] += b * (sample - highTrack[c]);
    pcm[i] = highTrack[c] - lowTrack[c];
    peak = Math.max(peak, Math.abs(pcm[i]));
  }
  return { ...source, pcm, peak: peak || 1 };
}

const filtered = new Map();
function takeFor(layer) {
  const name = layer.name + (layer.take ? "-" + (layer.take + 1) : "");
  const key = name + ":" + (layer.low ?? 0) + ":" + (layer.high ?? 0);
  if (filtered.size > 48) filtered.clear();
  if (!filtered.has(key)) filtered.set(key, conditioned(recording(name), layer.low, layer.high));
  return filtered.get(key);
}

export function recordedCue(event, context, remainingMs, ordinal = 1) {
  if (!Object.hasOwn(cueNames, event.soundId)) throw new Error("未知音效：" + event.soundId);
  const shape = {
    ...context, ordinal, character: event.character, acoustic: event.acoustic,
    motionEnd: event.motion?.at(-1)?.offsetMs, durationMs: event.durationMs,
    force: ((event.strength ?? .64) - .52) * 3.2, debris: event.debris,
  };
  const { ms, layers } = acousticCue(event.soundId, shape);
  const length = Math.min(event.durationMs ?? ms, remainingMs);
  const out = new Float32Array(Math.max(1, frames(length)) * 2);
  const random = new Rng(context.seed);
  const colors = {
    thunder: flecks(-22, Math.min(length * .79, 224), 910, 6700, { at: 9, strike: true, count: 11, ramp: 1.4 }),
    venom: flow(-24, Math.min(length * .92, 380), 310, 2950, { attack: 32, release: 189, flutter: .81 }),
    void: flow(-20, Math.min(length * .91, 408), 74, 650, { attack: 42, release: 139, fall: .62, weight: .84 }),
    holy: struck(-24, Math.min(length * .91, 408), [[391, 1, 107], [663, .34, 83], [1172, .12, 72]], { at: 22, excite: 10, attack: 24 }),
    ice: flecks(-23, Math.min(length * .88, 234), 1260, 6800, { at: 16, strike: true, count: 15, ramp: 1.6 }),
    fire: flecks(-22, Math.min(length * .86, 293), 640, 4810, { at: 18, strike: true, count: 19, ramp: 1.1 }),
  };
  const accent = colors[context.element];
  const normalElement = context.effect?.startsWith("z-dragon-slash") ? ["ice", "fire"]
    : context.effect === "celestial-verdict" ? ["holy"] : context.effect === "thunder-breath-first-form" ? ["thunder", "ice", "fire"] : [];
  const extraColor = accent && !normalElement.includes(context.element) && /^(blade|radiant|verdict|electric)/.test(event.soundId);
  for (const layer of extraColor ? [...layers, accent] : layers) {
    if (layer.kind === "mic") {
      stamp(out, layer.name, {
        source: takeFor(layer), peakDb: layer.db, at: layer.at, pan: event.pan, panOffset: layer.pan,
        capMs: layer.ms, speed: (layer.speed ?? 1) * random.range(.977, 1.029),
        fadeIn: layer.fadeIn ?? 4, fadeOut: layer.fadeOut ?? 56,
        motion: layer.follow === false ? null : event.motion, loop: layer.loop, sweep: layer.sweep,
      });
    } else {
      addTexture(out, layer, {
        pan: event.pan, motion: event.motion, seed: (random.next() * 4294967296) >>> 0,
      });
    }
  }
  return out;
}

/** Keep approved Foley mixes intact, including their existing loop seam. */
export function recordedMaster(name, durationMs, { loop, swap }) {
  const source = recording(name);
  const out = new Float32Array(frames(durationMs) * 2);
  if (loop && out.length / 2 !== source.length) {
    stamp(out, name, { loop: true, natural: true, swap });
  } else {
    const size = Math.min(out.length / 2, source.length);
    const truncated = size < source.length;
    for (let i = 0; i < size; i++) {
      const fade = truncated ? clamp((size - i - 1) / frames(26)) : 1;
      for (let c = 0; c < 2; c++) out[i * 2 + c] = point(source, i, swap ? 1 - c : c) / 32768 * fade;
    }
  }
  return out;
}
