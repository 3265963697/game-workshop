import { hex } from "../../core/color.js";

const palette = ["#305478", "#537fae", "#7bb7dc", "#a7dff7", "#c7efff", "#e5f8ff", "#ffffff"];
const origin = [16, 8];
const fps = 50;
const period = 12;

export const meta = {
  name: "冰弹飞行",
  desc: "浅蓝菱形弹头固定向右，白色前尖；两三粒稀疏冰屑沿尾部后退。",
  tags: ["ice", "projectile", "directional", "pixel-art", "loop"],
  size: [32, 16], origin, duration: period / fps, fps, loop: true, audio: false,
  options: { palette, seed: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
  },
};

// One immutable head. A broad light facet sits above a narrow, cooler facet.
// The smaller rear angle and white front point keep the direction legible at 1×.
const head = [
  [15, "BM"],
  [14, "BHIIB"],
  [13, "BHHIIIMB"],
  [11, "BBHHHIIIICCCM"],
  [10, "BMMHHHHHIIICCCCWW"],
  [10, "BSSMMMMMMIIICCW"],
  [11, "BBSSSMMMMIIB"],
  [13, "BSSSMMMB"],
  [14, "BSSMB"],
  [15, "BB"],
];
const inks = { B: 0, S: 1, M: 2, H: 3, I: 4, C: 5, W: 6 };

// Release at four-frame intervals; the ten-frame life always leaves two or
// three separated chips. Ages wrap across the seam, not the individual paths.
const travel = [8, 8, 7, 6, 6, 5, 4, 3, 2, 2];
const paths = [
  { release: 0, y: [6, 6, 5, 5, 5, 4, 4, 4, 3, 3], drift: -1 },
  { release: 4, y: [9, 9, 9, 10, 10, 10, 11, 11, 12, 12], drift: 1 },
  { release: 8, y: [7, 7, 7, 8, 8, 8, 8, 7, 7, 7], drift: 0 },
];

export function create(options) {
  const colors = options.palette.map(hex);
  return {
    draw(p, t) {
      const put = (x, y, i) => p.px(x - origin[0], y - origin[1], colors[i]);
      for (const [row, [x, line]] of head.entries()) {
        for (let i = 0; i < line.length; i++) put(x + i, row + 3, inks[line[i]]);
      }
      const frame = Math.floor(t * fps + 1e-8) % period;
      for (const path of paths) {
        const age = (frame - path.release + period) % period;
        if (age >= travel.length) continue;
        const x = travel[age], y = path.y[age];
        put(x, y, age < 3 ? 3 : age < 7 ? 2 : 1);
        if (age < 3) put(x - 1, y + path.drift, age === 0 ? 2 : 1);
        if (age === 0 && path.drift) put(x - 1, y, 4);
      }
    },
  };
}
