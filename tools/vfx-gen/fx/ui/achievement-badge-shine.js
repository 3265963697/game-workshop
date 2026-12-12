import { hex } from "../../core/color.js";

const palette = ["#e0ac68", "#ffd793", "#ffebbb", "#fff5d9", "#fffbed"];
const fps = 40;

export const meta = {
  name: "成就徽章高光",
  desc: "低透明度的暖白斜带扫过徽章，随后右上角两颗小星错峰闪一下。",
  tags: ["ui", "achievement", "badge", "pixel-art", "one-shot"],
  size: [64, 64], origin: [32, 32], duration: 18 / fps, fps, loop: false, audio: false,
  options: { palette, seed: 1, part: "preview" },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
    part: { type: "string", enum: ["preview", "band", "stars"], default: "preview" },
  },
};

// Widths of a neutral shield used only to preview clipping inside the workshop.
// The two export tracks let the game substitute the actual badge alpha instead.
export const previewWidths = [
  19, 20, 21, 22, 23, 23, 23, 23, 23, 23, 23, 23, 23, 23, 23, 23,
  23, 23, 23, 23, 23, 23, 23, 23, 23, 22, 22, 21, 20, 19, 18, 17,
  16, 15, 14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 3, 1,
];

const sweep = [-55, -36, -28, -19, -10, -1, 8, 17, 26, 36, 51];
const points = [
  { start: 11, x: 18, y: -18, small: false },
  { start: 13, x: 25, y: -23, small: true },
];

export function create(options) {
  const colors = options.palette.map(hex);
  const masked = options.part === "preview";
  return {
    draw(p, t) {
      const frame = Math.floor(t * fps + 1e-8);
      if (options.part !== "stars" && sweep[frame] !== undefined) {
        const center = sweep[frame];
        for (let y = -32; y < 32; y++) {
          const w = masked ? previewWidths[y + 23] ?? 0 : 32;
          for (let x = -w; x < w; x++) {
            const d = x - y - center;
            // A crisp bright core and two short steps at the rear soften the
            // sweep without whitening the badge art underneath.
            if (d >= -1 && d <= 2) p.blend(x, y, colors[3], .25);
            else if (d >= -5 && d <= 3) p.blend(x, y, colors[2], .15);
            else if (d >= -9 && d < -5) p.blend(x, y, colors[1], .075);
          }
        }
      }
      if (options.part === "band") return;
      for (const star of points) {
        const age = frame - star.start;
        if (age < 0 || age >= (star.small ? 4 : 5)) continue;
        const x = star.x + (age >= 2 ? 1 : 0), y = star.y - (age >= 2 ? 1 : 0);
        if (star.small ? age === 3 : age === 4) {
          p.px(x, y, colors[0]);
          continue;
        }
        const full = age === 1;
        const fading = star.small ? age === 2 : age === 3;
        const v = full ? (star.small ? 2 : 3) : 1 + Number(age === 2 && !star.small);
        const h = full && !star.small ? 2 : 1;
        for (let k = -v; k <= v; k++) p.px(x, y + k, colors[Math.abs(k) === v ? (fading ? 0 : 1) : 3]);
        for (let k = -h; k <= h; k++) p.px(x + k, y, colors[Math.abs(k) === h ? (fading ? 0 : 2) : 3]);
        p.px(x, y, colors[fading ? 2 : 4]);
      }
    },
  };
}
