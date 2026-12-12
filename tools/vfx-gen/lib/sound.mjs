import { clamp } from "../core/math.js";
import { recordedCue, recordedMaster, SAMPLE_RATE } from "./foley.mjs";
import { designNote } from "./acoustic-scores.mjs";
import { readImportedWav } from "./audio-edit.mjs";

const CHANNELS = 2;
const MIX_FILE = "sfx.wav";
export const soundFiles = [MIX_FILE, "sfx.json"];
export const materialNames = {
  steel: "钢刃", air: "风压", arc: "电弧", flame: "热浪",
  glass: "晶刃", gravity: "引力", blast: "爆裂",
};
export const elementNames = {
  auto: "随预设配色", none: "无", fire: "火焰", ice: "冰裂",
  thunder: "雷电", venom: "毒蚀", void: "虚空", holy: "圣光",
};
const clipFile = (id) => `sfx-${id}.wav`;
const samplesAt = (ms) => Math.round(ms * SAMPLE_RATE / 1000) * CHANNELS;

function encodeWav(samples) {
  const bytes = samples.length * 2;
  const wav = Buffer.alloc(44 + bytes);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + bytes, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(CHANNELS, 22);
  wav.writeUInt32LE(SAMPLE_RATE, 24);
  wav.writeUInt32LE(SAMPLE_RATE * CHANNELS * 2, 28);
  wav.writeUInt16LE(CHANNELS * 2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(bytes, 40);
  let peak = .89;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  const scale = 32768 * .89 / peak;
  for (let i = 0; i < samples.length; i++) wav.writeInt16LE(Math.round(samples[i] * scale), 44 + i * 2);
  return wav;
}

export function createSoundRecorder({ material = "steel", element = "none", effect, seed, fps, width, originX, flip = false }) {
  const events = [];
  const active = [];
  const panAt = (x) => clamp((originX + (flip ? -x : x)) * 2 / width - 1, -0.86, 0.86);
  return {
    hasCues: () => events.length > 0,
    cue(cue, timeMs) {
      const { t, soundId, gain = 1, soundX = 0, amp, motion, debris, durationMs, character, acoustic } = cue;
      const event = { timeMs, soundId, gain, pan: panAt(soundX) };
      if (amp !== undefined) event.strength = clamp(amp / 5, 0.14, 1);
      if (debris !== undefined) event.debris = debris;
      if (durationMs !== undefined) event.durationMs = durationMs;
      if (character) event.character = character;
      if (acoustic) event.acoustic = acoustic;
      if (motion) {
        event.motion = [];
        active.push({ event, t, motion, last: null });
      }
      events.push(event);
    },
    frame(timeMs, motionTime) {
      // Action time gives positions; actual elapsed frame time gives speed, including freezes.
      for (let i = active.length - 1; i >= 0; i--) {
        const track = active[i];
        const { event, motion, t, last } = track;
        const offsetMs = timeMs - event.timeMs;
        const point = motionTime + 1e-9 >= t && (!last || motionTime >= last.motionTime) ? motion(Math.max(0, motionTime - t)) : null;
        if (!point) {
          if (last) event.motion.push({ offsetMs, pan: last.pan, speed: 0 });
          active.splice(i, 1);
          continue;
        }
        const reference = last?.point ?? motion(motionTime - t + 1 / fps) ?? point;
        const elapsed = last ? (timeMs - last.timeMs) / 1000 : 1 / fps;
        const speed = Math.hypot(point[0] - reference[0], point[1] - reference[1]) / elapsed;
        const pan = panAt(point[0]);
        event.motion.push({ offsetMs, pan, speed });
        track.last = { point, pan, timeMs, motionTime };
      }
    },
    bake(durationMs, { loop = false, profile, edit } = {}) {
      return bakeSound(events, durationMs, { material, element, effect, seed, loop, profile, edit });
    },
  };
}

function metadata(durationMs, { material, element, effect, profile, clips, events, loop, source = "recorded-foley" }) {
  const note = designNote(effect, element);
  return { file: MIX_FILE, durationMs, sampleRate: SAMPLE_RATE, channels: CHANNELS, material, element,
    source, ...(profile ? { profile } : {}), ...(loop ? { loop: true } : {}), ...(note ? { designNote: note } : {}), clips, events };
}

function fadeEdges(mix, fadeIn = false) {
  const tail = Math.min(Math.floor(mix.length / CHANNELS / 2), samplesAt(12) / CHANNELS);
  for (let i = 0; i < tail; i++) {
    for (let c = 0; c < CHANNELS; c++) {
      mix[mix.length - (i + 1) * CHANNELS + c] *= i / tail;
      if (fadeIn) mix[i * CHANNELS + c] *= i / tail;
    }
  }
}

function bakeSound(events, durationMs, { material, element, effect, seed = 1, loop, profile, edit }) {
  const mix = new Float32Array(samplesAt(durationMs));
  const files = new Map(), clips = {}, counts = new Map();
  events.sort((a, b) => a.timeMs - b.timeMs).forEach((event, index) => {
    const { timeMs, soundId } = event;
    const count = (counts.get(soundId) ?? 0) + 1;
    counts.set(soundId, count);
    event.clipId = count === 1 ? soundId : `${soundId}-${count}`;
    const tweak = edit?.cues?.[event.clipId];
    const isBed = loop && soundId.endsWith("-bed");
    if (!isBed && tweak?.offsetMs) {
      event.originalTimeMs = timeMs;
      event.timeMs = clamp(timeMs + tweak.offsetMs, 0, durationMs - 1);
    }
    event.gain *= (tweak?.gain ?? 1) * (edit?.gain ?? 1);
    if (tweak?.replacement && tweak.replacement !== soundId) event.replacement = tweak.replacement;
    const cue = event.replacement ? { ...event, soundId: event.replacement, character: undefined } : event;
    const clip = recordedCue(cue, { material, element, effect: event.replacement ? undefined : effect,
      seed: seed ^ Math.imul(index + 1, 0x6c078965) }, loop ? durationMs : durationMs - event.timeMs, event.replacement ? 1 : count);
    clips[event.clipId] = clipFile(event.clipId);
    files.set(clips[event.clipId], encodeWav(clip));
    const start = samplesAt(event.timeMs);
    const end = Math.min(clip.length, loop ? mix.length : mix.length - start);
    for (let i = 0; i < end; i++) {
      const at = start + i;
      mix[at < mix.length ? at : at - mix.length] += clip[i] * event.gain;
    }
  });
  if (!loop) fadeEdges(mix);
  events.sort((a, b) => a.timeMs - b.timeMs);
  files.set(MIX_FILE, encodeWav(mix));
  return { files, metadata: metadata(durationMs, { material, element, effect, profile, clips, events, loop, source: "hybrid-foley" }) };
}

const modulo = (n, total) => ((n % total) + total) % total;

function placeMaster(source, durationMs, loop, edit, imported = false) {
  const mix = new Float32Array(samplesAt(durationMs));
  const offset = edit?.offsetMs ?? 0, shift = samplesAt(offset);
  const gain = edit?.gain ?? 1;
  for (let i = 0; i < mix.length; i++) {
    const at = loop ? modulo(i - shift, mix.length) : i - shift;
    if (at >= 0 && at < source.length) mix[i] = source[at] * gain;
  }
  if (!loop && (shift || imported)) {
    // Fade the edges of imported or cropped audio so its cut doesn't click.
    const first = Math.max(0, shift);
    const end = Math.min(mix.length, source.length + shift);
    if (end > first) fadeEdges(mix.subarray(first, end), true);
  }
  return mix;
}

export function bakeFoleyMaster(name, durationMs, { loop = false, swap = false, markers, edit, ...profile }) {
  const original = recordedMaster(name, durationMs, { loop, swap });
  const mix = edit ? placeMaster(original, durationMs, loop, edit) : original;
  const offset = edit?.offsetMs ?? 0;
  if (offset) markers = markers.map(marker => ({
    ...marker, timeMs: loop ? modulo(marker.timeMs + offset, durationMs) : marker.timeMs + offset,
  })).filter(marker => marker.timeMs >= 0 && marker.timeMs < durationMs).sort((a, b) => a.timeMs - b.timeMs);
  return { files: new Map([[MIX_FILE, encodeWav(mix)]]),
    metadata: { ...metadata(durationMs, { ...profile, clips: {}, events: [], loop }), master: true, markers } };
}

export function bakeImportedAudio(wav, durationMs, { loop, edit, profile, material, element }) {
  const data = readImportedWav(wav);
  const source = new Float32Array(loop ? Math.min(data.length / 2, samplesAt(durationMs)) : data.length / 2);
  for (let i = 0; i < source.length; i++) source[i] = data.readInt16LE(i * 2) / 32768;
  if (loop) fadeEdges(source, true);
  const mix = placeMaster(source, durationMs, loop, edit, true);
  const start = edit.offsetMs ?? 0;
  const markAt = loop ? modulo(start, durationMs) : Math.max(0, start);
  return {
    files: new Map([[MIX_FILE, encodeWav(mix)]]),
    metadata: { ...metadata(durationMs, { profile, material, element, clips: {}, events: [], loop }),
      source: "imported", master: true, name: edit.asset.name,
      markers: markAt < durationMs && (loop || source.length / CHANNELS * 1000 / SAMPLE_RATE + start > 0)
        ? [{ timeMs: markAt, action: "imported-start" }] : [] },
  };
}
