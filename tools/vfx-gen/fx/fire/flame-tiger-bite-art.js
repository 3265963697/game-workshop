import { inflateSync } from "node:zlib";
import { lerp, smooth } from "../../core/math.js";
import art from "./assets/flame-tiger-bite-art.json" with { type: "json" };

const { width, height, anchor, jawPivot, jawClose } = art;
const size = width * height;
const poses = inflateSync(Buffer.from(art.pixels, "base64"));
if (poses.length !== size * 3) throw new Error("Invalid flame tiger artwork");
const body = poses.subarray(0, size);
const jaw = poses.subarray(size, 2 * size);
const contact = poses.subarray(2 * size);

export const palette = art.palette;

function sample(x, y, src) {
  if (x < 0 || y < 0 || x >= width || y >= height) return 0;
  return src[(y | 0) * width + (x | 0)];
}

// A rigid silhouette takes the plunge. The jaw hinges behind the cheek and
// uses a local contact drawing where the fangs and tongue disappear.
export function drawBiteArt(p, C, pose) {
  if (pose.show <= 0.005) return;
  const c = Math.cos(pose.tilt), s = Math.sin(pose.tilt), k = pose.scale;
  const angle = lerp(jawClose, 0, pose.jaw), jc = Math.cos(angle), js = Math.sin(angle);
  const [ax, ay] = anchor, [jx, jy] = jawPivot;
  const points = [[-3, -3], [width + 3, -3], [-3, height + 3], [width + 3, height + 3]].map(([x, y]) =>
    [pose.x + k * ((x - ax) * c - (y - ay) * s), pose.y + k * ((x - ax) * s + (y - ay) * c)]);
  const xs = points.map(([x]) => x), ys = points.map(([, y]) => y);
  const a = smooth(0, 0.48, pose.show);
  const shut = pose.jaw <= 0.18;
  p.each(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), (x, y, sx, sy) => {
    const dx = (x - pose.x) / k, dy = (y - pose.y) / k;
    const px = ax + dx * c + dy * s, py = ay - dx * s + dy * c;
    let index = sample(px, py, body);
    if (!index && px > jx - 8 && py > jy - 23 && py < jy + 32) {
      const mx = px - jx, my = py - jy;
      index = sample(jx + mx * jc + my * js, jy - mx * js + my * jc, jaw);
    }
    if (shut) {
      const override = sample(px, py, contact);
      if (override === 255) return;
      if (override) index = override;
    }
    if (index) p.put(sx, sy, C(index - 1), a);
  });
}
