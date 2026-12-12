import { inflateSync } from "node:zlib";
import { clamp, smooth } from "../../core/math.js";
import art from "./assets/flame-tiger-pixels.json" with { type: "json" };
import leap from "./assets/flame-tiger-leap.json" with { type: "json" };

export const palette = art.palette;
export const launchFoot = leap.launchFoot;
const { width, height, anchor, fps, firstFrame, lastFrame } = leap;
const size = width * height;
const atlas = inflateSync(Buffer.from(leap.pixels, "base64"));
if (atlas.length !== size * (lastFrame - firstFrame + 1)) {
  throw new Error("Invalid flame tiger leap atlas");
}

// Each baked frame shares the fixed bite anchor and has already been
// repainted at the relevant pose, with separate animated flame tongues.
export function drawTigerPixels(p, C, pose, t) {
  if (pose.show <= 0.005) return;
  const offset = size * (clamp(Math.floor(t * fps + 0.5), firstFrame, lastFrame) - firstFrame);
  const c = Math.cos(pose.tilt), s = Math.sin(pose.tilt), k = pose.scale;
  const [ax, ay] = anchor;
  const points = [[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) =>
    [pose.x + k * ((x - ax) * c - (y - ay) * s), pose.y + k * ((x - ax) * s + (y - ay) * c)]);
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const opacity = smooth(0, 0.48, pose.show);
  p.each(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y, sx, sy) => {
    const dx = (x - pose.x) / k, dy = (y - pose.y) / k;
    const px = Math.floor(ax + dx * c + dy * s), py = Math.floor(ay - dx * s + dy * c);
    if (px < 0 || py < 0 || px >= width || py >= height) return;
    const value = atlas[offset + py * width + px];
    if (value) p.put(sx, sy, C(value - 1), opacity);
  });
}
