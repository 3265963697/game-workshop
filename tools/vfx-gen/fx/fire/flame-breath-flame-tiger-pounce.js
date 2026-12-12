import { fit } from "../../core/color.js";
import { clamp, ease, lerp, rng, seg, smooth } from "../../core/math.js";
import { flameRibbon, flameSweep } from "../../lib/flame-ribbon.js";
import { starburst } from "../../lib/burst.js";

import { drawTigerPixels, launchFoot, palette as PALETTE } from "./flame-tiger-pixels.js";

const START = 0.074, FORM = 0.212, SPRING = 9 / 30, DIVE = 0.469, HIT = 22 / 30, HOLD = 25 / 30, END = 1.50;
const TARGET = [192, -35];
const sweep = flameSweep({ x: -24, y: -71, rx: 65, ry: 43, tilt: -0.31, from: 2.29, to: 5.89 });

export const meta = {
  name: "炎之呼吸 · 伍之型 炎虎（俯扑咬击）",
  desc: "炎虎屈腿蹬出，探爪张口斜扑，背鬃与尾火持续燃烧，在固定落点合颚。",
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

function bolt(t) {
  const rise = ease.outQuad(seg(t, SPRING, DIVE));
  const down = ease.inQuad(seg(t, DIVE, HIT));
  const fade = smooth(HOLD + 0.01, 1.045, t);
  const coil = smooth(FORM, SPRING, t) * (1-rise);
  const liftAngle = smooth(SPRING, 0.403, t) * (1 - smooth(0.425, 0.58, t));
  return {
    x: lerp(38, 96, rise) + (TARGET[0] - 96) * down,
    y: lerp(-69, -114, rise) + (TARGET[1] + 114) * down + 9 * coil,
    tilt: 0.08 * coil - 0.15 * liftAngle + 0.42 * ease.inCubic(seg(t, DIVE, HIT - 0.02)),
    scale: lerp(0.76, 0.96, rise) * (1 - 0.09 * fade),
    show: smooth(FORM, 0.325, t) * (1 - fade),
    fade,
  };
}

function position(pose, [x, y]) {
  const dx = x * pose.scale, dy = y * pose.scale;
  return [pose.x + dx * pose.c - dy * pose.s, pose.y + dx * pose.s + dy * pose.c];
}

function pushOff(p, C, t, [x, y]) {
  const u = seg(t, SPRING, SPRING + 0.145);
  if (u <= 0 || u >= 1) return;
  const tail = 4 + 15 * ease.outQuad(u);
  const edge = y + 1 + 2 * u;
  const a = 1 - u * u;
  p.poly([[x + 3, edge], [x - tail * 0.24, edge + 2], [x - tail, edge + 1],
    [x - tail * 0.79, edge - 1], [x - tail * 0.35, edge - 1.6], [x - 1, edge - 3]], C(u < .42 ? 6 : 3), a);
  p.beam(x - tail * .56, edge, x + 1 - 4 * u, edge - 1, 1, C(u < .32 ? 9 : 5), a);
}

function sparks(o) {
  return Array.from({ length: Math.round(95 * o.embers) }, (_, i) => {
    const r = rng(o.seed, i, 685);
    const hit = i % 3 !== 0;
    const at = hit ? HIT + r.range(0, 0.18) : r.range(0.28, HIT - 0.025);
    const pose = bolt(at);
    pose.c = Math.cos(pose.tilt);
    pose.s = Math.sin(pose.tilt);
    const [x, y] = hit ? [TARGET[0] + r.range(-7, 8), TARGET[1] + r.range(-4, 5)]
      : position(pose, [r.range(-199, -118), r.range(-30, 19)]);
    const angle = r.range(-3.03, -0.2), force = r.range(27, 110);
    return { at, x, y, vx: hit ? Math.cos(angle) * force * 0.90 : r.range(-38, 7),
      vy: hit ? Math.sin(angle) * force * 0.74 : r.range(-55, -15),
      life: r.range(0.18, hit ? 0.54 : 0.35), size: r.range(0.68, 2.1) };
  });
}

function impact(p, C, t, o) {
  if (t + 1e-8 < HIT || t > HIT + 0.19) return;
  const u = seg(t, HIT, HIT + 0.17), [x, y] = TARGET;
  const flash = 1 - smooth(0, 0.49, u);
  // The flare is drawn outwards from the closed jaw, leaving the brow visible.
  if (flash > 0.02) starburst(p, C, x + 3, y + 2, (1.6 + 2.8 * flash) * o.intensity, flash, {
    white: 11, hot: 8, spikes: [[0.86,-0.52,3.6],[0.99,0.26,4.4],[0.60,0.80,3.2],[-0.42,0.89,2.3]],
  });
  if (u > 0 && u < 1) {
    const w = 8 + 34 * ease.outQuad(u);
    const y0 = y + 10 + 5 * u;
    p.poly([[x - w * 0.8, y0 + 2], [x - w * 0.4, y0], [x + w * 0.3, y0 - 3],
      [x + w, y0 - 1], [x + w * 0.48, y0 + 1], [x + w * 0.02, y0 + 2]], C(u < 0.32 ? 7 : u < 0.63 ? 5 : 2), 1 - u * u);
  }
}

export function create(o) {
  const colors = fit(o.palette, PALETTE.length), C = (i) => colors[clamp(i, 0, colors.length - 1)];
  const arcColor = (i) => C(Math.round(i * (colors.length - 1) / 9));
  const embers = sparks(o);
  const coil = bolt(SPRING);
  coil.c = Math.cos(coil.tilt);
  coil.s = Math.sin(coil.tilt);
  const foot = position(coil, launchFoot);
  return {
    update() {},
    draw(p, t) {
      if (t < START) return;
      if (t < 0.47) {
        const head = ease.outQuad(seg(t, START, 0.325));
        const pull = smooth(0.26, 0.47, t);
        flameRibbon(p, arcColor, sweep, { head, tail: Math.max(0, head - 0.89) + 0.84 * pull,
          heat: 1 - 0.91 * pull, drift: 0.065 * pull, width: 0.177 * o.intensity, seed: o.seed, time: t });
      }
      const pose = bolt(t);
      pushOff(p, C, t, foot);
      drawTigerPixels(p, C, pose, t);
      impact(p, C, t, o);
      for (const s of embers) {
        const age = t - s.at, u = age / s.life;
        if (u <= 0 || u >= 1) continue;
        const trail = 1 - u, drift = age * (1 - u * 0.34);
        const x = s.x + s.vx * drift, y = s.y + s.vy * drift + 46 * age * age;
        p.beam(x - s.vx * 0.02 * trail, y - (s.vy + 92 * age) * 0.02 * trail, x, y,
          Math.max(0.88, s.size * (0.42 + 0.58 * trail)), C(Math.floor(2 + 7 * trail)));
      }
    },
  };
}
