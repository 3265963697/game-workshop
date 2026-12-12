// The fire column and layered flame shapes adapt Pixelfx's fire/fire-tornado
// (Patch and Hugo Duprez, MIT; see ../../LICENSE-pixelfx.txt and ../../NOTICE-pixelfx.md).
import { fit, hex, mix } from "../../core/color.js";
import { clamp, lerp, noise, rng, smooth, TAU } from "../../core/math.js";
import {
  BACK_LAYERS, BIG_LAYERS, LAYERS, drift, firePuff, flameBlade, flameTongue,
  floorLight, hotFirst, pnoise, smokePuff, spark,
} from "./_pixelfx-flame.js";

const palette = [
  "#461711", "#812214", "#bc3019", "#ef4e18", "#ff8223",
  "#ffc03b", "#ffe273", "#fff6b6", "#ffffff",
];
const duration = 2.4;
const options = { palette, seed: 37, width: 1, heat: 1, embers: 36 };

export const meta = {
  name: "火龙卷 · 烈焰升腾",
  desc: "火环点燃地面，金白焰芯沿螺旋翻涌；卷边抛出火舌和火星，火柱断开后余烬继续上升。",
  tags: ["fire", "tornado", "vortex", "pixel-art", "one-shot"],
  size: [192, 196], origin: [96, 168], duration, fps: 30, loop: false, audio: false, options,
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 0, max: 9999, default: options.seed },
    width: { type: "number", min: 0.7, max: 1.15, default: 1 },
    heat: { type: "number", min: 0.25, max: 1, default: 1 },
    embers: { type: "int", min: 0, max: 60, default: options.embers },
  },
};

const riseAt = (t) => smooth(0.14, 0.80, t);
const releaseAt = (t) => smooth(1.49, 2.06, t);
const groundAt = (t) => smooth(0.015, 0.30, t) * (1 - smooth(1.59, 2.24, t));
const turn = (t) => TAU * (1.37 * t + 0.35 * smooth(0.16, 0.90, t) + 0.20 * smooth(1.52, 2.13, t));

function funnel(t, o) {
  const rise = riseAt(t), release = releaseAt(t), w = o.width * lerp(0.52, 1, rise);
  return {
    ht: lerp(10, 111, rise) + release * 11,
    release,
    rise,
    spin: (v) => turn(t) + 5.75 * v,
    cx: (v) => (5.6 * Math.sin(v * 4.2 - t * 8.2) + 5 * Math.sin(t * 4.4)) * v
      + (3 + release * 17) * v * v,
    rad: (v) => (4.5 + 27 * v ** 1.37) * w * (1 + 0.14 * release * v),
  };
}

function core(p, t, o, H, g, N, glow) {
  if (g.rise < 0.029 || g.release >= 0.999) return;
  const s = o.seed;
  const intensity = smooth(0.023, 0.28, g.rise);
  const flicker = 0.97 + 0.09 * N(8, s + 1);
  const foot = g.release ** 1.6 * 0.98;
  const pNoise = (x, seed) => pnoise(x, 97, s + seed);

  // Work row by row through a twisted surface. The front of each spiral
  // has a thin white crest; the troughs and the far edges stay red.
  for (let y = -Math.floor(g.ht * foot); y >= -g.ht * 1.17; y--) {
    const v = -y / g.ht, vv = Math.min(1, v), cx = g.cx(vv);
    const split = smooth(0.68, 1.21, v);
    const radius = g.rad(vv) * (1 + 0.16 * N(4, s + 2, y * 0.13));
    const angle = g.spin(v);
    const left = 0.38 * Math.max(0, pNoise(-y * 0.26 + t * 14, 3));
    const right = 0.38 * Math.max(0, pNoise(-y * 0.26 + t * 14 + 13, 4));
    for (let x = Math.floor(cx - radius * 1.39); x <= Math.ceil(cx + radius * 1.39); x++) {
      const dx = (x + 0.5 - cx) / radius;
      const edge = 1 + (dx < 0 ? left : right);
      const span = Math.abs(dx);
      if (span > edge) continue;
      const theta = Math.asin(clamp(dx, -1, 1)), depth = Math.cos(theta);
      const tear = 0.23 * pNoise(y * 0.41 + dx * 3 - t * 23, 6);
      const band = 0.5 + 0.5 * Math.sin((theta + angle + tear) * 3);
      const grain = pNoise(x * 0.45 + y * 0.37 - t * 17, 5);
      const window = Math.max(split * 0.71, g.release * 0.91);
      if (window > 0.04 && band < 0.22 + window * 0.79 + grain * 0.12) continue;
      if (span > 0.83 && band < 0.22 + Math.max(0, grain) * 0.29) continue;
      const crest = band * band * band;
      let heat = (0.17 + 0.39 * depth + 0.61 * crest - 0.21 * vv
        + 0.10 * (1 - vv) + 0.085 * grain - 0.15 * split) * flicker;
      heat -= (1 - o.heat) * 0.28 + g.release * 0.41 + (1 - intensity) * 0.23;
      if (span > 1) heat = 0.27 + 0.31 * crest - (span - 1) * 1.5 - g.release * 0.22;
      if (heat < 0.11 && (span > 0.94 || g.release > 0.38)) continue;
      const ink = H[heat > 0.975 ? 0 : heat > 0.87 ? 1 : heat > 0.74 ? 2 : heat > 0.60 ? 3
        : heat > 0.46 ? 4 : heat > 0.335 ? 5 : heat > 0.22 ? 6 : heat > 0.105 ? 7 : 8];
      p.px(x, y, ink);
    }
    if (y % 12 === 0 && v <= 1 && v >= foot + g.release * 0.07) {
      p.glow(cx, y, 10 + radius * 1.06, glow, 0.095 * intensity * o.heat * (1 - g.release) ** 2);
    }
  }
}

function footRing(p, t, o, H, N, power, front) {
  const phase = turn(t) * 1.16;
  const R = (6 + 24 * power) * o.width;
  // Two broken spirals under the flame, a dim rear half and bright front.
  for (let i = 0; i < 128; i++) {
    const a = i / 128 * TAU + phase, z = Math.sin(a), k = (i % 64) / 64;
    if ((z >= 0) !== front || k < 0.14 || k > 0.95) continue;
    const r = R * (0.51 + 0.55 * k) + 1.5 * N(3, i >> 3);
    const x = Math.cos(a) * r, y = z * r * 0.24;
    const hot = k > 0.46 && k < 0.78;
    p.dot(x, y + 1, H[front ? 6 : 8], power);
    p.dot(x, y, H[front ? (hot ? 3 : 4) : (hot ? 5 : 7)], power);
    if (front && hot && power > 0.48) p.px(x, y - 1, H[o.heat > 0.62 ? 1 : 3]);
  }
  for (let i = 0; i < 9; i++) {
    const a = phase + i * TAU / 9, z = Math.sin(a);
    if ((z >= 0) !== front) continue;
    const n = o.seed + i * 19, r = R * (0.54 + 0.36 * (0.5 + 0.5 * N(2, n)));
    const h = power * (3 + 7 * (0.5 + 0.5 * N(5, n + 1)));
    flameTongue(p, Math.cos(a) * r, z * r * 0.24, h, (0.8 + 1.05 * power),
      Math.sin(a) * h * 0.9, N, n, H, front && o.heat > 0.65 ? LAYERS : BACK_LAYERS);
  }
}

function schedule(o, count, salt, start, span, make) {
  return Array.from({ length: count }, (_, i) => {
    const r = rng(o.seed + salt, i);
    const born = start + span * (i + r.next()) / count;
    return make(r, born, funnel(born, o), i);
  });
}

export function create(o) {
  const H = hotFirst(fit(o.palette, 9));
  const glow = mix(H[4], H[2], 0.42);
  const smoke = mix(hex("#62535a"), H[7], 0.29);
  const sparkRamp = [H[o.heat > 0.68 ? 1 : 2], H[3], H[5], H[6]];

  const flames = schedule(o, 86, 200, 0.28, 1.58, (r, born, g, i) => {
    const u = i % 4 === 0 ? r.range(0.69, 0.99) : r.range(0.09, 0.91);
    const a = g.spin(u) + r.range(-0.85, 0.85) + (i % 2) * Math.PI;
    const side = Math.cos(a) < 0 ? -1 : 1;
    return {
      born, front: Math.sin(a) > 0.02, side, u,
      x: g.cx(u) + Math.cos(a) * g.rad(u), y: -u * g.ht,
      speed: r.range(20, 57) * (0.64 + g.rise * 0.36),
      life: r.range(0.20, 0.39), size: r.range(1.6, 3.9) * (0.55 + g.rise * 0.45),
      f: r.next(), tongue: i % 4 === 0,
    };
  });
  const sparks = schedule(o, o.embers * 2, 500, 0.085, 1.88, (r, born, g, i) => {
    const floor = i % 4 === 0 || born < 0.32;
    const u = floor ? 0 : r.range(0.12, 0.96);
    const a = g.spin(u) + r.range(0, TAU);
    const R = floor ? (11 + 15 * groundAt(born)) : g.rad(u) + r.range(0, 4);
    return {
      born, a, R, cx: g.cx(u), y: floor ? 0 : -g.ht * u,
      speed: r.range(4, 9), spread: r.range(14, i % 3 === 0 ? 58 : 34),
      rise: r.range(13, 39), life: Math.min(r.range(0.28, 0.57), 2.375 - born),
    };
  });
  const smokePuffs = schedule(o, 20, 300, 0.58, 1.29, (r, born, g) => {
    const a = r.range(0, TAU);
    return {
      born, a, x: g.cx(1), y: -g.ht * r.range(0.86, 1.01), R: g.rad(1) * r.range(0.6, 0.93),
      size: r.range(2.7, 5.1), rise: r.range(15, 27), life: Math.min(r.range(0.42, 0.71), 2.37 - born),
    };
  });

  const active = (t, q) => t >= q.born && t - q.born < q.life;
  return {
    draw(p, t) {
      if (t <= 0 || t >= 2.38) return;
      const g = funnel(t, o), power = groundAt(t);
      const N = (rate, seed, off = 0) => noise(t * rate + off, seed);
      if (t < 0.19) {
        const k = smooth(0.006, 0.052, t) * (1 - smooth(0.09, 0.19, t));
        for (let i = 0; i < 3; i++) {
          const a = turn(t) * 1.8 + i * TAU / 3;
          const r = (3 + 62 * t) * o.width, x = Math.cos(a) * r, y = Math.sin(a) * r * 0.26;
          p.line(x * 0.80, y * 0.80, x, y, H[i === 0 && t > 0.045 ? 2 : 5], k);
          p.glow(x, y, 4, glow, k * o.heat * 0.26);
        }
      }
      for (const q of smokePuffs) {
        if (!active(t, q)) continue;
        const age = t - q.born, a = q.a + age * 3.5;
        smokePuff(p, q.x + Math.cos(a) * (q.R + age * 9), q.y - age * q.rise + Math.sin(a) * 4,
          1 - age / q.life, q.size, smoke, false, 0.55);
      }

      const scatter = (front) => {
        for (const q of sparks) {
          if (!active(t, q)) continue;
          const age = t - q.born, a = q.a + age * q.speed, z = Math.sin(a);
          if ((z >= 0) !== front) continue;
          const R = q.R + q.spread * age, ca = Math.cos(a);
          const x = q.cx + ca * R, y = q.y + z * R * 0.25 - age * (q.rise + 14 * age);
          const k = 1 - age / q.life;
          if (k < 0.23 && Math.sin(q.a * 11 + t * 45) < 0) continue;
          spark(p, x, y, ca * q.spread - z * R * q.speed, ca * R * q.speed * 0.25 - q.rise,
            k * (front ? 1 : 0.65), sparkRamp);
        }
        for (const q of flames) {
          if (q.front !== front || !active(t, q)) continue;
          const age = t - q.born, k = 1 - age / q.life;
          const [x, y] = drift(q.x, q.y, q.side * q.speed, -q.speed * 0.45, age, 0, -92, 3.1, 3.6);
          if (q.tongue && k > 0.51) {
            flameBlade(p, x, y, q.side * 0.58, -0.815, (5 + 10 * q.u) * k, q.size * 0.79,
              -q.side * (4 + 4 * q.u), N, q.f * 1000, H, front && o.heat > 0.65 ? BIG_LAYERS : BACK_LAYERS);
          }
          firePuff(p, x, y, k * (front ? 1 : 0.83), q.size, q.f, H, 0.13 * o.heat, q.side * 0.5, -0.86);
        }
      };

      if (power > 0.025) {
        floorLight(p, 0, 0.8, (16 + 31 * power) * o.width, 4 + 9 * power, glow, 0.56 * power * o.heat);
        footRing(p, t, o, H, N, power, false);
      }
      scatter(false);
      core(p, t, o, H, g, N, glow);
      scatter(true);
      if (power > 0.025) footRing(p, t, o, H, N, power, true);
    },
  };
}
