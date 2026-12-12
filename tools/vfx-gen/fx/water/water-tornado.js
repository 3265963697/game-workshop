import { fit } from "../../core/color.js";
import { clamp, wrap } from "../../core/math.js";
import { makeWaterVortex } from "../../lib/water-vortex.js";

const palette = ["#081c38","#0c3058","#134678","#165f95","#147faf","#209bc6",
  "#3ab5d7","#63cfeb","#89e1f3","#b0eef8","#d0fbff","#f1feff"];
const duration = 1.8;
const defaults = { palette, seed: 314, turns: 2, direction: "clockwise", height: 1, width: 1, band: 1, foam: 1, spray: 1 };
const knob = (min, max) => ({ type: "number", min, max, default: 1 });

export const meta = {
  name: "水龙卷 · 原地循环",
  desc: "底部吸水旋进，水带绕固定轴心向上，顶口翻卷并甩出飞沫。无位移，无首尾停顿。",
  size: [224, 208], origin: [112, 176], duration, fps: 30, loop: true,
  tags: ["water", "vortex", "tornado", "loop"],
  options: defaults,
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 0, max: 2147483647, default: defaults.seed },
    turns: { type: "int", min: 1, max: 3, default: 2 },
    direction: { type: "string", enum: ["clockwise", "counterclockwise"], default: "clockwise" },
    height: knob(0.70, 1.15),
    width: knob(0.72, 1.15),
    band: knob(0.65, 1.30),
    foam: knob(0, 1.30),
    spray: knob(0, 1.45),
  },
};

export function create(o) {
  const colors = fit(o.palette, palette.length);
  const C = (i) => colors[clamp(i, 0, colors.length - 1)];
  const draw = makeWaterVortex({ ...o, sign: o.direction === "clockwise" ? 1 : -1 });
  return { draw: (p, t) => draw(p, C, wrap(t / duration, 1)) };
}
