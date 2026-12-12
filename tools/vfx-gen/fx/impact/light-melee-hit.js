import { hex } from "../../core/color.js";

const palette = ["#55263a", "#bb5637", "#ffac5e", "#fff4d3"];
const fps = 25;

export const meta = {
  name: "普通近战命中｜轻型",
  desc: "中心接触点亮起四尖星，星芒迅速张开，再顺着攻击方向碎散。",
  tags: ["impact", "hit", "light", "directional", "one-shot"],
  size: [48, 48], origin: [24, 24], duration: 6 / fps, fps, loop: false, audio: false,
  options: { palette, attackAngle: 0, seed: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    attackAngle: { type: "int", min: -180, max: 180, default: 0 },
    seed: { type: "int", min: 1, max: 1, default: 1 }, // Hand-placed pixels.
  },
};

// Each row starts at the given local X. A tapered four-point silhouette keeps the
// hit readable without filling the target sprite; D is its narrow contrast rim.
const stars = [
  { y: -6, rows: [
    [0, "D"], [0, "DA"], [-1, "DGA"], [-1, "D@GD"], [-2, "DG@@AD"],
    [-4, "DAG@@@GAD"], [-6, "DAGG@@@@@GGAD"], [-4, "DAG@@@GAD"],
    [-2, "DA@@GD"], [-1, "DG@D"], [-1, "AGD"], [-1, "AD"], [0, "D"],
  ] },
  { y: -8, rows: [
    [0, "D"], [0, "AD"], [-1, "DAD"], [-1, "DGD"], [-1, "D@GD"], [-2, "DG@@D"],
    [-3, "DG@@@AD"], [-5, "DAGG@@@@GAD"], [-8, "DAGGG@@@@@@GGGGAAAD"],
    [-5, "DAGG@@@@@GAD"], [-3, "DAG@@@D"], [-2, "DA@@D"],
    [-1, "DG@D"], [-1, "DGD"], [-1, "DA"], [-1, "D"],
  ] },
];

const glyph = { D: 0, A: 1, G: 2, "@": 3 };
const starMaps = stars.map(({ y, rows }) => new Map(rows.flatMap(([x, ink], row) =>
  [...ink].map((c, i) => [`${x + i},${y + row}`, glyph[c]]))));

// Follow individual tips from the opening star. Only four forward tracks survive
// the break; the small rear flecks drop out before they mask the contact point.
const fragments = [
  [],
  [[11, -4, "AG"], [8, 5, "DG"]],
  [[13, -2, "DGG"], [9, -7, "DGA"], [6, 7, "GA"], [10, 3, "DG"], [-7, 1, "AG"], [-2, -7, "A"]],
  [[17, -2, "DG"], [12, -9, "AG"], [9, 9, "A"], [14, 4, "A"]],
  [[20, -2, "A"], [15, -11, "A"]],
  [], // One clear 40 ms cell; no afterimage on the next frame or next hit.
];

export function create(options) {
  const colors = options.palette.map(hex);
  const theta = options.attackAngle * Math.PI / 180;
  const c = Math.cos(theta), s = Math.sin(theta);

  return {
    draw(p, t) {
      const frame = Math.floor(t * fps + 1e-8);
      const star = starMaps[frame];
      // Inverse sample the authored star so turning it does not punch holes in the bright core.
      if (star) for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) {
        const index = star.get(`${Math.round(x * c + y * s)},${Math.round(y * c - x * s)}`);
        if (index !== undefined) p.px(x, y, colors[index]);
      }
      for (const [x, y, ink] of fragments[frame] ?? []) {
        const px = Math.round(x * c - y * s), py = Math.round(x * s + y * c);
        [...ink].forEach((shade, i) => p.px(px + Math.round(i * c), py + Math.round(i * s), colors[glyph[shade]]));
      }
    },
  };
}
