import { create as createPounce, meta as base } from "./flame-tiger-reference-pounce.js";
import { HIT } from "./flame-tiger-reference-motion.js";
import * as artwork from "./flame-tiger-workshop-art.js";

export const meta = {
  ...base,
  name: "炎虎 · 原像素扑击（无刀光）",
  desc: "以工坊转换的 87×46 炎虎为原画。四脚站稳，向后压低重心蓄力，再蹬地前扑。着地迸出贴地火浪。",
  size: base.size.map(value => Math.round(value * artwork.UNIT)),
  origin: base.origin.map(value => Math.round(value * artwork.UNIT)),
  pixelQuality: { until: (HIT + 9) / base.fps, minInterior: 700,
    maxFragmented: 0.29, maxWindowFragmented: 0.46, requiredPatch: artwork.facePatch,
    requiredPatchUntil: (artwork.SOURCE_FRAME + 2) / base.fps },
  options: { ...base.options, palette: artwork.palette, impactStyle: "wave" },
  params: { ...base.params, palette: { ...base.params.palette, min: artwork.palette.length, default: artwork.palette },
    impactStyle: { type: "string", enum: ["wave", "none"], default: "wave" } },
};

export function create(options) {
  return createPounce(options, { windupSlash: false, standingStart: true, artwork });
}
