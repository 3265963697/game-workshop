import { readFileSync } from "node:fs";
import { createRotatingGlobe } from "../../lib/rotating-globe.mjs";
import { decodePng } from "../../tools/png.mjs";

const palette = ["#292733", "#423f4d", "#5d5968", "#777381", "#938e9a", "#b3acb5", "#d8d1d4"];
const pixelThresholds = [59, 78, 99, 120, 144, 172];
const bounds = (min, max, value) => ({ type: "number", min, max, default: value });
export const meta = {
  name: "月球 · 自转",
  desc: "原生 64×64 像素画，七级月岩灰、硬边轮廓，月海和大环形山随自转掠过。",
  size: [64, 64], origin: [32, 32], duration: 3.2, fps: 15, loop: true, audio: false,
  tags: ["moon", "sphere", "rotation", "loop", "pixel-art"],
  options: { palette, seed: 1, startLongitude: 2, latitude: 5, tilt: -8 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
    startLongitude: bounds(-180, 180, 2),
    latitude: bounds(-20, 20, 5),
    tilt: bounds(-35, 35, -8),
  },
};

let map;
export function create(o) {
  map ??= decodePng(readFileSync(new URL("./assets/moon-day-map.png", import.meta.url)));
  return createRotatingGlobe(o, map, {
    duration: meta.duration, radius: 27, light: [-.48, .42, .77], ambient: .48, diffuse: .64, pixelThresholds,
  });
}
