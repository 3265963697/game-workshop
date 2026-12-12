import { clamp, lerp, Rng } from "../core/math.js";

export const HZ = 44100;
const phase = 2 * Math.PI;
const nframes = ms => Math.round(ms * HZ / 1000);
const dB = value => 10 ** (value / 20);
const curve = x => x * x * (3 - 2 * x);
const cutoff = hz => 1 - Math.exp(-phase * clamp(hz, 5, 17000) / HZ);

// A single timeline for recorded and modeled layers. Stops do not turn a sweep into
// a centered noise burst: the last physical position carries its remaining tail.
export function spatialTrace(motion, pan, follow = true, sweep, duration = 1) {
  let cursor = 0;
  return ms => {
    let x = pan ?? 0;
    if (follow && motion?.length) {
      while (cursor + 1 < motion.length && motion[cursor + 1].offsetMs <= ms) cursor++;
      const a = motion[cursor], b = motion[cursor + 1];
      const q = b ? clamp((ms - a.offsetMs) / Math.max(1, b.offsetMs - a.offsetMs)) : 0;
      x += lerp(a.pan, b?.pan ?? a.pan, q) * .77;
    }
    if (sweep?.length > 1) {
      const k = clamp(ms / Math.max(1, duration)) * (sweep.length - 1);
      const a = Math.floor(k), b = Math.min(sweep.length - 1, a + 1);
      x += lerp(sweep[a], sweep[b], curve(k - a));
    }
    return clamp(x, -.89, .89);
  };
}

export const flow = (db, ms, low, high, opts = {}) => ({ kind: "flow", db, ms, low, high, ...opts });
export const flecks = (db, ms, low, high, opts = {}) => ({ kind: "flecks", db, ms, low, high, ...opts });
export const struck = (db, ms, modes, opts = {}) => ({ kind: "struck", db, ms, modes, ...opts });
export const membrane = (db, ms, hz, opts = {}) => ({ kind: "membrane", db, ms, hz, ...opts });

function grainBed(target, spec, random, band) {
  const { low, high, count = 14 } = spec;
  const n = target.length, grainMs = spec.grain ?? [3, 23];
  const move = spec.ramp ?? 1;
  const u = spec.swarm ? (random.next() + random.next() + random.next()) / 3 : random.next();
  for (let j = 0; j < count; j++) {
    // A few close specks, many quiet ones. No clocked pulse train.
    const start = Math.round((j === 0 && spec.strike ? 0 : random.next() ** move * .94) * (n - 1));
    const width = Math.max(4, nframes(random.range(...grainMs)));
    const a = cutoff(low * random.range(.68, 1.46)), b = cutoff(high * random.range(.77, 1.25));
    const gain = random.range(.2, .98) ** 2 * (.74 + .26 * u);
    let lowTrack = 0, highTrack = 0;
    for (let i = 0; i < Math.min(n - start, width); i++) {
      const x = random.range(-1, 1);
      lowTrack += a * (x - lowTrack); highTrack += b * (x - highTrack);
      const p = i / width;
      target[start + i] += (highTrack - lowTrack) * Math.min(1, p * 15) * (1 - p) ** (band ? 2.2 : 3) * gain;
    }
  }
}

function flowBed(target, spec, random, channel) {
  const { low, high, fall = .88, flutter = .34 } = spec;
  const n = target.length;
  let lo = 0, hi = 0, body = 0, eddy = 0, wind = 0, texture = 0;
  let a = cutoff(low), b = cutoff(high);
  const bodyA = cutoff(low * .6), bodyB = cutoff(high * .26), eddyRate = cutoff(13), textureRate = cutoff(44);
  for (let i = 0; i < n; i++) {
    const progress = i / Math.max(1, n - 1);
    const x = random.range(-1, 1);
    const r = random.range(-1, 1);
    wind += eddyRate * (r - wind);
    eddy += textureRate * (x - eddy);
    if ((i & 127) === 0) {
      const color = lerp(1, fall, progress) * (1 + clamp(wind * 4, -.28, .28));
      a = cutoff(low * color);
      b = cutoff(high * color);
    }
    lo += a * (x - lo);
    hi += b * (x - hi);
    body += bodyB * (x - body);
    texture += bodyA * (x - texture);
    const volume = 1 - flutter * .34 + flutter * clamp(Math.abs(eddy) * 5 + wind * 4, -.36, .8);
    target[i] = ((hi - lo) + (body - texture) * (spec.weight ?? .35)) * volume;
  }
  if (channel) return;
  if (spec.grainCount) grainBed(target, { ...spec, count: spec.grainCount, grain: spec.grain ?? [8, 41] }, random, true);
}

function modes(target, spec, random) {
  for (const [frequency, relative, life] of spec.modes) {
    const f = frequency * random.range(.972, 1.028);
    const w = phase * f / HZ, loss = Math.exp(-1 / Math.max(1, nframes(life)));
    const push = Math.cos(w) * loss * 2, prev = loss * loss;
    const impulse = nframes(spec.excite ?? 5);
    let a = 0, b = 0;
    for (let i = 0; i < target.length; i++) {
      const force = i < impulse ? random.range(-1, 1) * (1 - i / Math.max(1, impulse)) : 0;
      const next = push * a - prev * b + force;
      target[i] += next * relative * Math.sin(w);
      b = a; a = next;
    }
  }
}

function bubble(target, spec, random) {
  const f = spec.hz * random.range(.91, 1.10), drift = spec.drift ?? .24;
  const damping = nframes(spec.life ?? 29);
  let phi = 0, low = 0;
  const rate = cutoff(Math.min(3700, f * 3.1));
  for (let i = 0; i < target.length; i++) {
    const u = i / Math.max(1, target.length - 1);
    phi += phase * f * (1 + drift * Math.sqrt(u)) / HZ;
    const x = random.range(-1, 1);
    low += rate * (x - low);
    const click = (x - low) * .23 * Math.exp(-i / nframes(3.5));
    target[i] = (Math.sin(phi) + .17 * Math.sin(phi * 1.51) + .14 * low)
      * Math.exp(-i / Math.max(1, damping)) + click;
  }
}

/** Draw a finite texture, including overrun for a bed's sample-accurate circular crossfade. */
export function addTexture(out, spec, { seed, motion, pan = 0 }) {
  const at = nframes(spec.at ?? 0);
  const n = Math.min(out.length / 2 - at, Math.max(1, nframes(spec.ms)));
  if (n < 2) return;
  const cross = spec.loop ? Math.min(Math.floor(n * .22), nframes(92)) : 0;
  const data = [new Float32Array(n + cross), new Float32Array(n + cross)];
  for (let c = 0; c < 2; c++) {
    const random = new Rng(seed ^ (c && spec.kind === "flow" ? 0x6d279e5b : 0));
    if (spec.kind === "flow") flowBed(data[c], spec, random, c);
    if (spec.kind === "flecks") grainBed(data[c], spec, random, false);
    if (spec.kind === "struck") modes(data[c], spec, random);
    if (spec.kind === "membrane") bubble(data[c], spec, random);
  }
  let peak = 0;
  for (const channel of data) for (const x of channel) peak = Math.max(peak, Math.abs(x));
  if (peak < 1e-9) return;
  const gain = dB(spec.db) / peak;
  const attack = Math.min(n * .55, nframes(spec.attack ?? (spec.kind === "flow" ? 32 : 2.4)));
  const release = Math.min(n * .6, nframes(spec.release ?? (spec.kind === "flow" ? 135 : 21)));
  const follow = spec.follow !== false;
  const position = spatialTrace(motion, (follow && motion?.length ? 0 : pan) + (spec.pan ?? 0), follow, spec.sweep, spec.ms);
  for (let i = 0; i < n; i++) {
    const p = i + cross;
    const blend = cross && p >= n ? curve((p - n) / cross) : 0;
    const env = cross ? 1 : curve(clamp(i / Math.max(1, attack))) * curve(clamp((n - i - 1) / Math.max(1, release)));
    const x = position((i + at) * 1000 / HZ);
    for (let c = 0; c < 2; c++) {
      const sample = lerp(data[c][p], blend ? data[c][p - n] : 0, blend);
      const coherent = c && spec.kind === "flow"
        ? lerp(lerp(data[0][p], blend ? data[0][p - n] : 0, blend), sample, .43) : sample;
      out[2 * (at + i) + c] += coherent * gain * env * Math.sqrt(1 + (c ? x : -x));
    }
  }
}
