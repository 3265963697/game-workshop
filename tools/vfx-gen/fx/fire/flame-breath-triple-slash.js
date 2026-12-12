import { clamp, ease, lerp, rng, seg, smooth, TAU } from "../../core/math.js";
import { fit } from "../../core/color.js";
import { starburst } from "../../lib/burst.js";
import { flameCurl, flameRibbon, flameSweep } from "../../lib/flame-ribbon.js";

const PAL = ["#200b16", "#5a1021", "#9a1c22", "#d72b26", "#f34722",
  "#ff691e", "#ff9728", "#ffcc48", "#fff08a", "#fff9d7"];
const beats = [
  { at: 0.10, travel: 0.18, decay: 0.27, width: 0.24, sparks: 35,
    x: 3, y: -47, rx: 81, ry: 27, tilt: -0.09, from: 3.52, to: -0.21 },
  { at: 0.397, travel: 0.163, decay: 0.29, width: 0.225, sparks: 43,
    x: -13, y: -59, rx: 61, ry: 46, tilt: -0.54, from: 0.87, to: 4.95 },
  { at: 0.75, travel: 0.25, decay: 0.31, width: 0.29, sparks: 54,
    x: 7, y: -60.7, rx: 76, ry: 52, tilt: 0.60, from: -2.20, to: 0.80 },
].map(beat => ({ ...beat, sweep: flameSweep(beat) }));
const impactAt = 1;
const emberEnd = 1.55;
const [impactX, impactY] = beats[2].sweep.point(1);

export const meta = {
  name: "炎之呼吸 · 三段斩",
  desc: "横扫、反撩、落地重劈。白热刀锋拖出朱红火舌，最后一刀掀起贴地焰浪。",
  tags: ["fire", "slash", "combo", "anime"],
  size: [288, 208],
  origin: [141, 171],
  fps: 30,
  duration: 1.60,
  loop: false,
  options: { palette: PAL, seed: 19, intensity: 1, embers: 1 },
  params: {
    palette: { type: "color[]", min: PAL.length, default: PAL },
    seed: { type: "int", min: 0, max: 2147483647, default: 19 },
    intensity: { type: "number", min: 0.75, max: 1.15, default: 1 },
    embers: { type: "number", min: 0.25, max: 1.3, default: 1 },
  },
};

const lead = (u) => ease.inOutSine(u) * 0.42 + u * 0.58;

function gatherEmbers(o) {
  const motes = [];
  for (const [id, beat] of beats.entries()) {
    for (let i = 0; i < Math.round(beat.sparks * o.embers); i++) {
      const r = rng(o.seed, id, i);
      const flight = r.range(0.06, 0.98), u = lead(flight), radius = r.range(0.98, 1.22);
      const [x, y] = beat.sweep.point(u, radius), [ox, oy] = beat.sweep.point(u, radius + 0.035);
      const [tx, ty] = beat.sweep.point(u + 0.02, radius);
      motes.push({
        t: beat.at + beat.travel * flight + r.range(0.005, 0.063),
        x, y, vx: (ox - x) * r.range(4, 13) + (tx - x) * r.range(0, 10),
        vy: (oy - y) * r.range(3, 12) + (ty - y) * r.range(0, 8) - r.range(7, 30),
        life: r.range(0.14, 0.37), gravity: r.range(17, 55), weight: r.next(),
      });
    }
  }
  for (let i = 0; i < Math.round(47 * o.embers); i++) {
    const r = rng(o.seed, 101, i);
    const sign = r.sign();
    motes.push({
      t: impactAt + r.range(0, 0.19), x: impactX + r.range(0, 22) * sign, y: impactY + r.range(-5, 4),
      vx: sign * r.range(18, 116), vy: -r.range(25, 141),
      life: r.range(0.19, 0.49), gravity: r.range(38, 118), weight: r.next(),
    });
  }
  return motes;
}

function drawEmbers(p, C, t, motes) {
  for (const m of motes) {
    const a = t - m.t, u = a / Math.min(m.life, emberEnd - m.t);
    if (u < 0 || u >= 1) continue;
    const drag = a * (1 - 0.31 * u), x = m.x + m.vx * drag, y = m.y + m.vy * drag + m.gravity * a * a;
    const heat = 1 - u, c = C(Math.ceil(2 + heat * (m.weight > 0.48 ? 6 : 4)));
    const stretch = 0.024 * heat * m.weight;
    if (m.weight > 0.42 && heat > 0.24) {
      p.line(x - m.vx * stretch, y - (m.vy + 2 * m.gravity * a) * stretch, x, y, C(Math.ceil(1 + 5 * heat)), heat);
    }
    if (m.weight > 0.78 && heat > 0.57) p.circle(x, y, lerp(0.8, 1.55, heat), c, 1);
    else p.dot(x, y, c, Math.min(1, 2.8 * heat));
  }
}

function drawSlash(p, C, t, beat, seed, intensity) {
  const age = t - beat.at;
  if (age < 0 || age >= beat.travel + beat.decay) return;
  const head = lead(seg(age, 0, beat.travel));
  const spent = seg(age, beat.travel, beat.travel + beat.decay);
  const tail = Math.max(0, head - 0.91) + 0.73 * ease.inQuad(spent);
  const heat = 1 - Math.pow(spent, 0.83);
  const drift = spent * 0.13;
  const width = beat.width * intensity * (1 - spent * 0.32);

  for (let i = 0; i < 6; i++) {
    const r = rng(seed, i);
    const u = r.range(0.16, 0.28) + i * 0.126;
    if (u > head - 0.018 || u < tail + 0.07) continue;
    const lift = 0.025 * Math.sin(t * 24 + i);
    flameCurl(p, C, beat.sweep, {
      u, r: 1 + width * r.range(0.94, 1.60) + drift * 1.6 + lift,
      length: r.range(0.045, 0.128), flare: r.range(0.08, 0.24),
      width: width * r.range(0.14, 0.26), heat: heat * r.range(0.53, 0.96),
    });
  }
  flameRibbon(p, C, beat.sweep, { head, tail, heat, drift, width, seed, time: age });
  if (heat > 0.72 && head > 0.045) {
    const [x, y] = beat.sweep.point(head);
    const [sx, sy] = beat.sweep.point(Math.max(tail, head - 0.08));
    p.beam(sx, sy, x, y, 2 + intensity, C(9));
    p.glow(x, y, 9, C(6), 0.32 * (1 - spent));
  }
}

function drawImpact(p, C, t, o) {
  const age = t - impactAt;
  if (age < -0.0001 || age > 0.51) return;
  const u = clamp(age / 0.45);
  const { intensity } = o, heat = 1 - u;
  const spread = ease.outCubic(u);
  const radius = (6 + 72 * spread) * intensity;
  const wave = flameSweep({ x: impactX, y: impactY + 1, rx: radius, ry: 2.8 + radius * 0.18,
    tilt: -0.055, from: -0.36, to: TAU - 0.361 });
  if (heat > 0.05) {
    p.shade(impactX - radius - 11, impactY - 21, impactX + radius + 11, impactY + 23, (x, y, out) => {
      return wave.sample(x, y, (s, r) => {
        const fray = 0.03 * Math.sin(s * TAU * 11 + 10 * u) + 0.032 * Math.sin(s * TAU * 17 - u * 14);
        const width = 0.13 - 0.085 * u + fray;
        if (r < 1 - width || r > 1 || (u > 0.38 && Math.sin(s * TAU * 9 + u * 6) < -1.2 + u)) return;
        out.a = Math.min(1, heat * 2.5);
        return C(Math.round(lerp(2, r > 0.965 ? 8 : 6, heat)));
      });
    });
  }

  // Curved tongues peel out of the contact point, then break into dark red wisps.
  for (let i = 0; i < 15; i++) {
    const r = rng(o.seed, 214, i);
    const a = age - r.range(-0.02, 0.10);
    const k = a / r.range(0.24, 0.43);
    if (k < 0 || k >= 1) continue;
    const s = r.sign(), h = r.range(14, 48) * intensity;
    const reach = r.range(12, 72) * intensity;
    const size = Math.sin(Math.PI * k) ** 0.63;
    const rootX = impactX + s * reach * ease.outQuad(k) * 0.57, rootY = impactY + r.range(-4, 4);
    const rise = h * size * (0.75 + 0.25 * (1 - k));
    const lean = s * reach * (0.16 + k * 0.36);
    const w = r.range(2.7, 6.9) * size * intensity;
    const aMul = Math.min(1, (1 - k) * 2.6);
    p.poly([[rootX - w, rootY], [rootX + lean * 0.22 - w, rootY - rise * 0.55],
      [rootX + lean, rootY - rise], [rootX + lean * 0.72, rootY - rise * 0.43],
      [rootX + w, rootY + 1]], C(k < 0.5 ? 4 : 2), aMul);
    p.poly([[rootX - w * 0.53, rootY], [rootX + lean * 0.25, rootY - rise * 0.38],
      [rootX + lean * 0.83, rootY - rise * 0.83], [rootX + w * 0.5, rootY]],
      C(k < 0.35 ? 7 : k < 0.64 ? 5 : 3), aMul);
  }
  if (age < 0.07) {
    const punch = 1 - clamp(age / 0.07);
    starburst(p, C, impactX, impactY, (2 + 5 * punch) * intensity, punch, {
      white: 9, hot: 7, spikes: [[1, 0, 4.7], [-1, 0, 5.8], [-0.34, -0.94, 4.4], [0.6, -0.8, 3.1], [0.5, 0.23, 4]],
    });
    p.glow(impactX, impactY, 12, C(6), 0.35 * punch);
  }
}

export function create(o) {
  const colors = fit(o.palette, PAL.length);
  const C = (i) => colors[i];
  const motes = gatherEmbers(o);
  return {
    update() {},
    draw(p, t) {
      if (t < beats[0].at + 0.035) {
        const q = smooth(0, beats[0].at, t) * (1 - smooth(beats[0].at, beats[0].at + 0.035, t));
        if (q > 0) {
          const [x, y] = beats[0].sweep.point(0);
          p.line(x - 7 * q, y + 3 * q, x + 6 * q, y - 3 * q, C(7), q);
          p.line(x - 2 * q, y - 4 * q, x + 2 * q, y + 4 * q, C(8), q);
          p.glow(x, y, 8, C(6), q * 0.28);
        }
      }
      for (const [i, beat] of beats.entries()) drawSlash(p, C, t, beat, o.seed + i * 61, o.intensity);
      drawImpact(p, C, t, o);
      drawEmbers(p, C, t, motes);
    },
  };
}
