import { hex } from "../../core/color.js";

const palette = ["#20566a", "#388697", "#57c6cd", "#a2f3ef", "#f0fffc"];
const fps = 30;

export const meta = {
  name: "格挡弹开",
  desc: "盾缘的青白短弧从接触点亮起，细火花向盾面两端擦出并向外弹开。",
  tags: ["impact", "shield", "block", "directional", "one-shot"],
  size: [40, 40], origin: [20, 20], duration: 6 / fps, fps, loop: false, audio: false,
  options: { palette, shieldAngle: 0, seed: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    shieldAngle: { type: "int", min: -180, max: 180, default: 0 },
    seed: { type: "int", min: 1, max: 1, default: 1 },
  },
};

const shade = { d: 0, t: 1, c: 2, a: 3, w: 4 };
// Right-facing shield: the tips recede into -X; the bright midpoint stays at (0, 0).
const arcs = [
  { y: -6, rows: [
    [-3, "t"], [-3, "tc"], [-2, "dta"], [-2, "dca"], [-2, "taw"], [-1, "cw"],
    [-1, "aw"], [-1, "aw"], [-2, "taw"], [-2, "dca"], [-3, "dca"], [-3, "tc"], [-3, "t"],
  ] },
  { y: -8, rows: [
    [-5, "t"], [-5, "tc"], [-4, "tca"], [-3, "dca"], [-3, "tcad"], [-2, "tcw"],
    [-2, "dawt"], [-1, "cwa"], [-1, "cwa"], [-1, "cwa"], [-2, "dawt"], [-2, "tcw"],
    [-3, "tcad"], [-3, "dca"], [-4, "tca"], [-5, "tc"], [-5, "d"],
  ] },
  { y: -6, rows: [
    [-4, "t"], [-3, "tc"], [-3, "dc"], [-2, "ct"], [-2, "tc"], [-1, "tc"],
    [-1, "tt"], [-1, "tc"], [-2, "tc"], [-2, "ct"], [-3, "dc"], [-3, "tc"], [-4, "t"],
  ] },
];

// Upper/lower sparks start nearly tangent to the shield. Their tips peel out
// into +X as the tracks separate. Each entry is tail -> head with a pixel ramp.
const tracks = [
  [],
  [[-3, -6, -3, -10, "tac"], [-3, 6, -4, 10, "tac"]],
  [[-3, -7, 1, -14, "tcwac"], [-4, 7, -2, 13, "tcwac"],
    [0, -6, 3, -10, "dtct"], [-1, 6, 1, 10, "dtct"]],
  [[0, -10, 5, -16, "dtcat"], [-2, 10, 2, 15, "dtcat"],
    [4, -10, 7, -13, "dtc"], [1, 9, 4, 13, "dtt"]],
  [[6, -15, 7, -16, "dt"], [3, 14, 5, 16, "dt"], [9, -12, 9, -12, "d"]],
  [], // Explicit clear cell at the end of a one-shot.
];

export function create(options) {
  const colors = options.palette.map(hex);
  const theta = options.shieldAngle * Math.PI / 180;
  const c = Math.cos(theta), s = Math.sin(theta);
  const rotate = (x, y) => [Math.round(x * c - y * s), Math.round(x * s + y * c)];

  return {
    draw(p, t) {
      const frame = Math.floor(t * fps + 1e-8);
      for (const [x0, y0, x1, y1, ramp] of tracks[frame] ?? []) {
        const start = rotate(x0, y0), end = rotate(x1, y1);
        p.line(...start, ...end, u => colors[shade[ramp[Math.round(u * (ramp.length - 1))]]]);
      }
      // Sample the hand-drawn arc backwards so its crest does not split when rotated.
      const arc = arcs[frame];
      if (arc) for (let y = -10; y <= 10; y++) for (let x = -10; x <= 10; x++) {
        const row = arc.rows[Math.round(y * c - x * s) - arc.y];
        const ink = row?.[1][Math.round(x * c + y * s) - row[0]];
        if (ink) p.px(x, y, colors[shade[ink]]);
      }
    },
  };
}
