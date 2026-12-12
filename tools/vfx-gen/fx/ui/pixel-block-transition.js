import { hex } from "../../core/color.js";
import { buildBlockGrid, paintBlockMask } from "../../lib/pixel-block-transition.mjs";

const palette = ["#15141d"];
const fps = 50, size = [320, 180];
const phaseMs = 300, previewHoldMs = 160;

export const meta = {
  name: "像素方块转场",
  desc: "深色网格方块从四周填向中心，全遮挡后再从中心向外揭开。",
  tags: ["transition", "screen", "pixel-art", "grid", "one-shot"],
  size, origin: [0, 0], duration: (phaseMs * 2 + previewHoldMs + 20) / 1000,
  fps, loop: false, bleed: true, audio: false,
  options: { palette, seed: 1, tilePx: 10 },
  params: {
    palette: { type: "color[]", min: 1, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
    tilePx: { type: "int", min: 6, max: 24, default: 10 },
  },
};

export function create(options) {
  const grid = buildBlockGrid(...size, options.tilePx);
  const color = hex(options.palette[0]);
  return {
    draw(p, t) {
      const ms = Math.round(t * 1000), revealAt = phaseMs + previewHoldMs;
      const amount = ms < phaseMs ? ms / phaseMs : ms < revealAt ? 1 : 1 - (ms - revealAt) / phaseMs;
      paintBlockMask(grid, amount, (x, y, w, h) => p.rect(x, y, w, h, color));
    },
  };
}
