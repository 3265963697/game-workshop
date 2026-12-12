import { TAU } from "../../core/math.js";
import { createMatureFlower, meta as bloom } from "./flower-bloom.js";

export const meta = {
  name: "小花 · 微风摆动",
  desc: "从小花生长第 84 帧的盛开姿势开始，根部固定，花头和两片叶子随茎弯曲。",
  tags: ["plant", "flower", "wind", "loop"],
  size: bloom.size, origin: bloom.origin, duration: 2.4, fps: 30, loop: true, audio: false,
  options: { palette: bloom.options.palette, seed: 12, sway: 1 },
  params: {
    palette: bloom.params.palette,
    seed: { type: "int", min: 12, max: 12, default: 12 },
    sway: { type: "number", min: 0, max: 1.6, default: 1 },
  },
};

export function create(o) {
  const plant = createMatureFlower(o.palette);
  return {
    drawBack: plant.drawBack,
    draw(p, t) {
      const phase = TAU * (t / meta.duration % 1);
      // Start at the screenshot's rightward pose, with zero speed at the seam.
      // A small asymmetry makes the gust ease in and drift back at different rates.
      const bend = -8.65 * (1 - Math.cos(phase)) * (1 + .13 * Math.sin(phase)) * o.sway;
      // Lag each leaf's turn, subtracting its initial offset to preserve frame 84.
      const lag = (a) => Math.cos(phase - a) - Math.cos(a);
      plant.draw(p, bend, .104 * lag(.29) * o.sway, .132 * lag(.53) * o.sway);
    },
  };
}
