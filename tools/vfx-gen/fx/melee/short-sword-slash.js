import { hex } from "../../core/color.js";

const palette = ["#864a3b", "#bd7444", "#edab54", "#ffd77c", "#fff0b0", "#fffbed"];
const fps = 50;

// [back angle, leading angle, maximum width, heat]. Each pose lasts 20 ms.
// The leading tip gets to the lower right in 40 ms; the back shrinks forward.
const arc = [
  [-63, -35, 3.5, 2],
  [-61,   8, 6.3, 3],
  [-58,  52, 7.3, 3],
  [-48,  61, 4.8, 2],
  [-21,  62, 3.1, 1],
  [  7,  61, 1.9, 0],
];

// Flecks start in the space the rear arc occupied and carry its downward motion.
const flecks = [
  [], [], [], [],
  [[17, -20, "12"], [22, -15, "22"]],
  [[18, -19, "1"], [23, -14, "11"], [26, -9, "12"]],
  [[19, -18, "0"], [24, -12, "1"], [27, -7, "1"]],
  [[25, -11, "0"], [27, -5, "0"]],
  [],
];

export const meta = {
  name: "普通剑斩",
  desc: "以持剑手为原点的白黄短月牙，迅速下扫，细刃收窄后尾缘断成少量碎点。",
  tags: ["melee", "slash", "sword", "pixel-art", "one-shot"],
  size: [64, 64], origin: [32, 32], duration: flecks.length / fps, fps, loop: false, audio: false,
  options: { palette, seed: 1, direction: "right" },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
    direction: { type: "string", enum: ["right", "left"], default: "right" },
  },
};

const deg = 180 / Math.PI;

function edgeColor(u, across, heat) {
  if (heat === 0) return u > 0.38 && across > 0.32 ? 2 : 1;
  if (across < 0.17) return u < 0.36 ? 0 : 1;
  if (u < 0.28) return across < 0.55 ? 1 : 2;
  if (heat === 1) return across < 0.52 ? 2 : 3;
  if (across < 0.46) return u > 0.56 ? 3 : 2;
  if (heat === 3 && across > 0.63 && u > 0.46) return 5;
  return u > 0.43 ? 4 : 3;
}

export function create(options) {
  const colors = options.palette.map(hex);
  const left = options.direction === "left";
  return {
    draw(p, t) {
      const frame = Math.floor(t * fps + 1e-8);
      // Reflect pixel centers about the hand pivot, preserving all color clusters.
      const put = (x, y, color) => p.px(left ? -x - 1 : x, y, colors[color]);
      if (arc[frame]) {
        const [start, end, width, heat] = arc[frame];
        for (let y = -28; y < 28; y++) for (let x = 7; x < 29; x++) {
          const xx = x + 0.5, yy = y + 0.5;
          const u = (Math.atan2(yy, xx) * deg - start) / (end - start);
          if (u <= 0 || u >= 1) continue;
          // A broad shoulder trails the bright point. The blade vanishes by
          // cutting away thickness and stepping through the palette, no soft glow.
          const outer = 24.15 + 2.05 * Math.sin(Math.PI * u) + 1.5 * u;
          const taper = Math.pow(Math.sin(Math.PI * u), 0.77) * (0.50 + 0.92 * u);
          const across = 1 + (Math.hypot(xx, yy) - outer) / (width * taper);
          if (across > 0 && across <= 1) put(x, y, edgeColor(u, across, heat));
        }
      }
      for (const [x, y, inks] of flecks[frame] ?? []) {
        for (let i = 0; i < inks.length; i++) put(x + i, y + i, Number(inks[i]));
      }
    },
  };
}
