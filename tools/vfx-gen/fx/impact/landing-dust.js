import { hex } from "../../core/color.js";

const palette = ["#84664f", "#b08b69", "#d8b690", "#eed1a9"];
const fps = 25;

export const meta = {
  name: "落地尘",
  desc: "接地即从两侧弹出浅棕尘团。贴地散开，碎成几粒再清空。",
  tags: ["impact", "landing", "dust", "pixel-art", "one-shot"],
  size: [48, 24], origin: [24, 24], duration: 6 / fps, fps, loop: false, audio: false,
  bleed: true, // The ground-touching pixels deliberately use the last row.
  options: { palette, seed: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
  },
};

// Each row's X measures outwards from the gap under the feet. Independent left
// and right silhouettes break up the symmetry without changing either side's height.
const left = [
  [-5, [[10, "tt"], [9, "thht"], [8, "mhttmt"], [8, "mttttmtm"], [8, "bbmmmbm"]]],
  [-4, [[13, "tt"], [10, "mthhtttm.t"], [9, "mtttmtthttm"], [9, "bbmm.mmmbmm"]]],
  [-4, [[17, "t"], [13, "mttht.m..t"], [11, "mmtmt...mm"], [11, ".mbm....m"]]],
  [-3, [[19, "t"], [15, "mt...m.t"], [14, "m....m"]]],
  [-2, [[21, "m"], [18, "m"]]],
];

const right = [
  [-6, [[11, "t"], [10, "thht"], [9, "thhtht"], [8, "mttttttm"], [8, "mttmtmtmm"], [8, "bmbmmbb"]]],
  [-5, [[14, "t"], [11, "ttthht.t"], [10, "mthttthtmt"], [9, "mttttmtmtmmm"], [9, "bmmb.bbmmmb"]]],
  [-4, [[18, "t"], [14, "ttht..mt"], [12, "mtmt..m...t"], [11, "mbm....m"]]],
  [-3, [[20, "t"], [16, "tm..m.t"], [14, "m.....m"]]],
  [-2, [[22, "m"], [19, "m"]]],
];

const index = { b: 0, m: 1, t: 2, h: 3 };

export function create(options) {
  const colors = options.palette.map(hex);
  function plume(p, pose, mirror) {
    if (!pose) return; // Frame six is intentionally clear.
    const [top, rows] = pose;
    rows.forEach(([start, row], j) => {
      for (let i = 0; i < row.length; i++) {
        const ink = index[row[i]];
        if (ink === undefined) continue;
        const x = start + i;
        p.px(mirror ? -x - 1 : x, top + j, colors[ink]);
      }
    });
  }
  return {
    draw(p, t) {
      const frame = Math.floor(t * fps + 1e-8);
      plume(p, left[frame], true);
      plume(p, right[frame], false);
    },
  };
}
