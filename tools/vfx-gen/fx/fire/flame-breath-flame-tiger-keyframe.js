import { inflateSync } from "node:zlib";
import { fit } from "../../core/color.js";
import { clamp, ease, lerp, rng, seg, smooth } from "../../core/math.js";
import { flameRibbon, flameSweep } from "../../lib/flame-ribbon.js";
import { starburst } from "../../lib/burst.js";
import art from "./assets/flame-tiger-keyframe.json" with { type: "json" };

const PALETTE = art.palette;
const pixels = inflateSync(Buffer.from(art.pixels, "base64"));
const { width, height } = art;
const BEGIN = 0.082, OPEN = 0.24, CREST = 0.61, HIT = 0.76, END = 1.50;
const HIT_X = 201, HIT_Y = -73;
const NX = 26, NY = 14;
const sweep = flameSweep({ x: -25, y: -59, rx: 68, ry: 42, tilt: -0.22, from: 2.32, to: 6.04 });

export const meta = {
  name: "炎之呼吸 · 伍之型 炎虎（关键帧版）",
  desc: "刀弧卷进虎形。肩、爪与火尾沿同一张像素关键帧伸展，扑击后拉散成焰片和余烬。",
  size: [384, 216], origin: [124, 174], fps: 30, duration: END, loop: false,
  tags: ["fire", "slash", "tiger", "anime"],
  options: { palette: PALETTE, seed: 52, intensity: 1, embers: 1 },
  params: {
    palette: { type: "color[]", min: PALETTE.length, default: PALETTE },
    seed: { type: "int", min: 0, max: 2147483647, default: 52 },
    intensity: { type: "number", min: 0.8, max: 1.2, default: 1 },
    embers: { type: "number", min: 0.25, max: 1.25, default: 1 },
  },
};

function motion(t, power) {
  const opening = smooth(OPEN, 0.50, t);
  const run = seg(t, OPEN, HIT);
  const press = smooth(CREST, HIT, t);
  const shed = smooth(HIT, 1.19, t);
  const spread = 0.27 * ease.outCubic(run) + 0.73 * ease.inQuad(run);
  return {
    x: lerp(2, 87, spread) + 10 * shed,
    y: -85 - 8 * Math.sin(Math.PI * run) + 8 * press + 5 * shed,
    sx: lerp(0.47, 0.96, opening) + 0.06 * press + 0.039 * shed,
    sy: (lerp(0.17, 1.0, opening) - 0.13 * press - 0.16 * shed) * lerp(1, power, 0.16),
    opening, press, shed,
  };
}

function knit(u, v, pose, t, phase) {
  const { opening, press, shed, sx, sy } = pose;
  const rear = 1 - smooth(0.17, 0.70, u);
  const paw = smooth(0.59, 0.86, u) * smooth(0.56, 0.86, v);
  const body = smooth(0.33, 0.59, u) * (1 - smooth(0.76, 0.94, u));
  const phaseX = u * 17 + t * 25 + phase;
  const lash = Math.sin(phaseX) + 0.23 * Math.sin(u * 33 + t * 39 + v * 8);
  const curl = (1 - opening) * (24 * Math.cos((u - 0.82) * Math.PI * 1.5) - 13 + 29 * rear * rear);
  const gather = smooth(0.39, 0.52, t) * (1 - smooth(0.52, 0.69, t));
  const recoil = smooth(HIT, 0.89, t) * (1 - smooth(0.89, 1.16, t));
  return [
    pose.x + (u - 0.5) * width * sx + (11 * press - 8 * gather) * paw - 7 * rear * lash
      + 6 * Math.sin(t * 18 + v * 4) * body + 16 * shed * (u - 0.54),
    pose.y + (v - 0.5) * height * sy + curl + (1.35 + rear * 7) * lash
      + 5 * Math.sin(t * 21 + u * 11) * body + paw * (8 * press - 10 * gather - 11 * recoil)
      + (v - 0.5) * 26 * shed,
    u, v,
  ];
}

// One mesh carries the painted silhouette, its markings and the hot lines.
// Subpixel motion is sampled onto the same hard pixel grid on every frame.
function triangle(p, a, b, c, shade) {
  const dx = b[0] - a[0], dy = b[1] - a[1], ex = c[0] - a[0], ey = c[1] - a[1];
  const area = dx * ey - dy * ex;
  if (Math.abs(area) < 0.003) return;
  const iv = 1 / area;
  p.each(Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]),
    Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), (x, y, sx, sy) => {
      const px = x - a[0], py = y - a[1];
      const s = (px * ey - py * ex) * iv, t = (dx * py - dy * px) * iv;
      if (s < -1e-8 || t < -1e-8 || s + t > 1 + 1e-8) return;
      const u = a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]);
      const v = a[3] + s * (b[3] - a[3]) + t * (c[3] - a[3]);
      const color = shade(u, v);
      if (color) p.put(sx, sy, color);
    });
}

function paintTiger(p, colors, t, pose, phase, power) {
  const sprout = smooth(OPEN, 0.47, t);
  if (sprout <= 0 || t >= 1.22) return;
  const tear = smooth(HIT + 0.015, 1.17, t);
  const cool = smooth(0.77, 1.20, t);
  const cooling = Math.round(6 * cool);
  const charge = smooth(0.69, HIT, t) * (1 - smooth(HIT, 0.86, t));
  const grid = Array.from({ length: (NX + 1) * (NY + 1) }, (_, i) =>
    knit((i % (NX + 1)) / NX, Math.floor(i / (NX + 1)) / NY, pose, t, phase));
  const shade = (u, v) => {
    const src = pixels[Math.min(height - 1, Math.max(0, (v * height) | 0)) * width
      + Math.min(width - 1, Math.max(0, (u * width) | 0))];
    if (!src) return 0;
    const band = src - 1;
    const fold = v - 0.589 + 0.11 * (u - 0.62) * Math.sin(7 * u - 0.8);
    const wake = (1 - smooth(0.06, 0.78, u)) * 0.10;
    const lit = band / (colors.length - 1);
    const gate = smooth(0.08, 0.91, Math.abs(fold) * 1.83 + wake - 0.20 * lit);
    if (sprout < gate) return 0;

    const ripple = Math.sin(v * 26 - u * 13 + 1.85 * Math.sin(u * 13 + t * 19) + phase);
    const pulse = Math.sin(u * 21 + t * 30 + 0.63 * ripple + v * 2);
    if (tear > 0) {
      // Pull the painted heat along slanted curls; thin spots let go before the hot ridges.
      const cross = Math.sin(u * 19 + v * 7 - t * 26 + phase) * Math.sin(v * 25 - u * 8 + t * 17);
      const edge = smooth(0.17, 0.86, u) * 0.17;
      const limit = 0.54 + lit * 0.31 + 0.19 * ripple + 0.13 * cross - edge;
      if (tear > limit || v < (tear - 0.22) * 0.23 || v > 1 - (tear - 0.22) * 0.2) return 0;
    }
    const temper = (1 - smooth(0.64, 0.98, u) * 0.65) * (0.49 + 0.43 * lit);
    const surge = pulse * temper * (0.78 + 0.9 * smooth(0.85, 1.11, power));
    const gloss = charge * smooth(0.62, 0.96, u) * Math.max(0, ripple) * 2.7;
    const fromCut = (1 - smooth(0.28, 0.48, t)) * 3.8 * Math.max(0, 1 - Math.abs(fold) * 4);
    const index = Math.round(band + surge + gloss + fromCut - cooling);
    return colors[clamp(index, 0, colors.length - 1)];
  };
  for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) {
    const i = y * (NX + 1) + x, j = i + NX + 1;
    triangle(p, grid[i], grid[i + 1], grid[j], shade);
    triangle(p, grid[i + 1], grid[j + 1], grid[j], shade);
  }
}

function fireMotes(o) {
  const out = [];
  for (let i = 0; i < Math.round(103 * o.embers); i++) {
    const r = rng(o.seed, 38, i);
    const kind = i % 5;
    let x, y, born, vx, vy;
    if (kind === 0) {
      born = r.range(0.16, 0.42);
      [x, y] = sweep.point(r.range(0.18, 0.79), r.range(1, 1.17));
      vx = r.range(-46, 36);
      vy = r.range(-45, 41);
    } else if (kind <= 2) {
      born = r.range(0.40, 0.93);
      const u = r.range(0.13, 0.71), v = r.next() < 0.51 ? r.range(0.13, 0.34) : r.range(0.73, 0.93);
      [x, y] = knit(u, v, motion(born, o.intensity), born, 0);
      vx = r.range(-81, -19);
      vy = v < 0.5 ? r.range(-60, -17) : r.range(3, 41);
    } else {
      born = r.range(0.765, 0.997);
      x = HIT_X + r.range(-24, 7);
      y = HIT_Y + r.range(-23, 22);
      vx = r.range(-133, 52);
      vy = r.range(-117, 102);
    }
    out.push({ x, y, born, vx, vy, life: r.range(0.19, kind <= 2 ? 0.43 : 0.52), size: r.range(0.62, 1.9) });
  }
  return out;
}

export function create(o) {
  const colors = fit(o.palette, PALETTE.length), C = (i) => colors[Math.round(i * (colors.length - 1) / 9)];
  const motes = fireMotes(o), phase = rng(o.seed, 77).range(-0.7, 0.7);
  return {
    update() {},
    draw(p, t) {
      if (t < BEGIN) return;
      if (t < 0.51) {
        const toward = ease.outQuad(seg(t, BEGIN, 0.335));
        const pull = smooth(0.27, 0.505, t);
        flameRibbon(p, C, sweep, {
          head: toward, tail: Math.max(0, toward - 0.90) + 0.84 * pull,
          heat: 1 - 0.90 * pull, drift: 0.085 * pull, width: 0.17 * o.intensity,
          seed: o.seed, time: t,
        });
      }
      paintTiger(p, colors, t, motion(t, o.intensity), phase, o.intensity);
      const flash = smooth(0.737, HIT, t) * (1 - smooth(HIT, 0.852, t));
      if (flash > 0.016) starburst(p, C, HIT_X, HIT_Y, 2 + 4.5 * flash, flash, {
        white: 9, hot: 7, spikes: [[1, -0.05, 3.5], [-1, 0.12, 3.5], [0.30, -0.95, 2.4], [0.33, 0.95, 1.9]],
      });
      for (const m of motes) {
        const age = t - m.born, u = age / m.life;
        if (u <= 0 || u >= 1) continue;
        const drift = age * (1 - 0.40 * u), x = m.x + drift * m.vx, y = m.y + drift * m.vy + 49 * age * age;
        const fade = 1 - u, span = m.size * fade * 0.033;
        p.beam(x - m.vx * span, y - (m.vy + 98 * age) * span, x, y,
          Math.max(0.88, m.size * (0.45 + 0.55 * fade)), C(2 + 6 * fade));
      }
    },
  };
}
