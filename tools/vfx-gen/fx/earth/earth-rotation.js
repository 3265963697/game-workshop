import { readFileSync } from "node:fs";
import { createRotatingGlobe } from "../../lib/rotating-globe.mjs";
import { decodePng } from "../../tools/png.mjs";

const palette = ["#3567a8", "#69b6ff", "#d9eeff"];
const bounds = (min, max, value) => ({ type: "number", min, max, default: value });
export const meta = {
  name: "地球 · 连续自转",
  desc: "真实全球日间贴图投到球面，保留七大洲和主要岛屿，8 秒自西向东完整自转一圈。",
  size: [168, 168], origin: [84, 84], duration: 8, fps: 24, loop: true, audio: false,
  tags: ["earth", "sphere", "rotation", "loop"],
  options: { palette, seed: 1, startLongitude: 110, latitude: -9, tilt: -14, atmosphere: 1 },
  params: {
    palette: { type: "color[]", min: 3, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
    startLongitude: bounds(-180, 180, 110),
    latitude: bounds(-20, 20, -9),
    tilt: bounds(-35, 35, -14),
    atmosphere: bounds(0, 1.4, 1),
  },
};

let map;
export function create(o) {
  // Solar System Scope, Earth day map, CC BY 4.0. See assets/earth-day-credit.md.
  map ??= decodePng(readFileSync(new URL("./assets/ssscope-earth-day.png", import.meta.url)));
  return createRotatingGlobe(o, map, { duration: meta.duration, radius: 75 });
}
