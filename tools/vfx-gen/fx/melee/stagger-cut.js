import { hex } from "../../core/color.js";

const palette = ["#f6ecd7", "#19454b", "#ef9a52"]; // Ivory, deep teal, warm orange.
const fps = 24;
const origin = [48, 32];
const tips = [[35, 24], [62, 37], [86, 51]];
const splitFrame = 4;
const crumbleFrame = 6;

export const meta = {
  name: "错层断斩",
  desc: "一道象牙白阶梯楔刃向右下扫，顿一帧后残痕上下错层，从断口向两端逐格剥落。",
  tags: ["melee", "slash", "pixel-art", "one-shot"],
  size: [96, 64], origin, duration: 12 / fps, fps, loop: false,
  options: { palette, seed: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
  },
};

export function buildSound() {
  return { material: "steel", element: "none", cues: [
    { t: 0, soundId: "blade-sweep", gain: .90, motion(age) {
      const tip = tips[Math.round(age * fps)];
      return tip ? [tip[0] - origin[0], tip[1] - origin[1]] : null;
    } },
    { t: splitFrame / fps, soundId: "shear-snap", gain: .79, soundX: 1 },
    { t: crumbleFrame / fps, soundId: "shear-chips", gain: .48, soundX: 0 },
  ] };
}

// Column profiles describe a foil-like face plus a single dark bevel. All
// interpolation is floored onto the pixel grid; the finished blade is straight.
const profiles = [
  [[12, 11, 12], [17, 12, 17], [24, 16, 21], [30, 20, 24], [35, 24, 24]],
  [[12, 11, 12], [19, 13, 18], [34, 20, 28], [49, 28, 35], [56, 32, 38], [62, 37, 37]],
  [[12, 11, 12], [19, 13, 18], [34, 20, 28], [49, 28, 36], [66, 38, 44], [78, 45, 49], [86, 51, 51]],
];

function raster(profile) {
  const pixels = [];
  for (let i = 1; i < profile.length; i++) {
    const [ax, at, ab] = profile[i - 1], [bx, bt, bb] = profile[i];
    for (let x = ax; x < bx + Number(i === profile.length - 1); x++) {
      const u = (x - ax) / (bx - ax);
      const top = Math.floor(at + (bt - at) * u), bottom = Math.floor(ab + (bb - ab) * u);
      for (let y = top; y <= bottom; y++) {
        pixels.push([x, y, y === bottom && bottom - top > 1 ? 1 : 0]);
      }
    }
  }
  return pixels;
}
const blades = profiles.map(raster);

// A shallow staircase crosses the steeper blade. At a fixed screen X, the
// shifted upper lip now ends higher, so the two cut faces pull apart.
const seam = x => 32 + Math.floor((x - 48) / 6) + Number(x >= 48 && x <= 50);
const erosion = [[86, 12], [55, 38], [46, 47], [37, 58], [28, 71]];
const shards = {
  7: [[46, 27, "111"], [57, 38, "11"]],
  8: [[37, 23, "1001"], [60, 41, "011"], [63, 42, "11"]],
  9: [[26, 19, "100001"], [65, 44, "11000"], [52, 33, "111"]],
  10: [[22, 18, "1111"], [69, 46, "1001"]],
};

export function create(options) {
  const colors = options.palette.map(hex);
  return { draw(p, t) {
    const f = Math.floor(t * fps + 1e-8);
    const put = (x, y, ink) => p.px(x - origin[0], y - origin[1], colors[ink]);
    if (f < splitFrame) {
      for (const pixel of blades[Math.min(f, 2)]) put(...pixel);
      return;
    }
    const loss = erosion[f - splitFrame];
    if (loss) for (const [x, y, ink] of blades[2]) {
      const n = y - seam(x);
      const upper = n < 0;
      const grain = [0, 0, 2, 1][y & 3];
      if (n === 0 || n === 1 || (upper ? x > loss[0] - grain : x < loss[1] + grain)) continue;
      // Kiss just the solid lips with orange, without bridging the gap.
      const hot = f === splitFrame && (upper ? n === -1 && x >= 49 && x <= 51 : n === 2 && x >= 43 && x <= 44);
      put(x + (upper ? 6 : -3), y, hot ? 2 : ink);
    }
    for (const [x, y, inks] of shards[f] ?? []) {
      for (let i = 0; i < inks.length; i++) put(x + i, y, Number(inks[i]));
    }
  } };
}
