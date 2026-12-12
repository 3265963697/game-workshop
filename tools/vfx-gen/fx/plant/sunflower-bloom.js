import { fit } from "../../core/color.js";
import { bump, clamp, lerp, rng, seg, smooth, TAU } from "../../core/math.js";

const pigments = {
  soilEdge: "#3b2629", soilDark: "#5b3831", soil: "#855339", soilLight: "#ac754e",
  seedEdge: "#30252a", shell: "#594039", stripe: "#caac83",
  greenEdge: "#233a28", greenShadow: "#335a32", green: "#52843d",
  greenLight: "#7eab4e", vein: "#a5c969",
  petalEdge: "#9a4429", amber: "#ca682c", gold: "#f1a832", yellow: "#ffca46",
  litYellow: "#ffe16f", glint: "#fff0a4",
  diskEdge: "#492824", diskShade: "#683b2a", disk: "#8c5230", diskLight: "#b87840",
};
const palette = Object.values(pigments);
const defaults = { palette, seed: 47, height: 1, sway: 1, pollen: 1 };
const amount = (min, max) => ({ type: "number", min, max, default: 1 });

export const meta = {
  name: "向日葵 · 从种子到盛开",
  desc: "带条纹的葵花籽裂壳，嫩芽破土，宽叶舒展。花苞转正后，双层金黄花瓣错开展开，露出带籽纹的花盘。",
  tags: ["plant", "sunflower", "sprout", "bloom", "oneshot"],
  size: [144, 144], origin: [72, 126], duration: 3.6, fps: 30, loop: false,
  options: defaults,
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 0, max: 2147483647, default: defaults.seed },
    height: amount(0.85, 1.15),
    sway: amount(0, 1.5),
    pollen: amount(0, 1),
  },
};

// Place a silhouette drawn along the local x axis, with independent length and width.
function place(x, y, angle, length, width) {
  const cos = Math.cos(angle), sin = Math.sin(angle);
  return (points) => points.map(([u, v]) => [x + u * length * cos - v * width * sin, y + u * length * sin + v * width * cos]);
}

function ground(p, c) {
  p.poly([[-24, 6], [-20, 3], [-13, 2], [-9, 0], [-4, 1], [2, -1], [7, 1], [13, 1], [18, 3], [22, 4],
    [24, 6], [17, 8], [7, 9], [-7, 9], [-13, 8], [-20, 8]], c.soilEdge);
  p.poly([[-22, 6], [-17, 4], [-11, 3], [-8, 1], [-3, 2], [2, 0], [7, 2], [13, 2], [19, 4], [22, 6],
    [13, 7], [6, 8], [-9, 8], [-16, 7]], c.soilDark);
  p.poly([[-20, 5], [-12, 3], [-8, 1], [-4, 2], [1, 1], [7, 2], [12, 2], [17, 4], [13, 5],
    [6, 5], [1, 7], [-6, 5], [-12, 6]], c.soil);
  p.polyline([[-15, 4], [-11, 3], [-8, 2], [-6, 2]], c.soilLight);
  p.line(7, 3, 12, 3, c.soilLight);
  p.ellipse(0, 2.5, 4.5, 1.5, c.soilEdge);
  for (const [x, y, lit] of [[-27, 6, false], [-17, 6, true], [-12, 7, false], [-5, 5, true],
    [6, 6, false], [15, 5, true], [19, 6, false], [26, 7, true]]) p.dot(x, y, lit ? c.soilLight : c.soilDark);
}

function seed(p, c, t) {
  const split = smooth(0.38, 0.63, t);
  const lift = 1.5 * bump(t, 0.36, 0.60);
  for (const side of [-1, 1]) {
    const shell = place(side * (0.23 + 5 * split), -1 - lift - bump(t, 0.43, 0.74),
      -1.93 + side * 0.52 * split, 10 - 3 * split, side * (1 - 0.27 * split));
    p.poly(shell([[0, 0], [0.19, 3.6], [0.53, 4.7], [0.76, 4.2], [1, 1.4], [0.94, 0], [0.55, -0.4]]), c.seedEdge);
    p.poly(shell([[0.2, 0.2], [0.35, 2.8], [0.56, 3.6], [0.76, 3.2], [0.88, 1.3], [0.7, 0.2]]), c.shell);
    p.polyline(shell([[0.27, 1.1], [0.54, 2.3], [0.73, 2], [0.85, 1]]), c.stripe);
  }
}

function drawStem(p, c, stemAt, growth, height) {
  const rows = Math.round(height);
  for (let row = 0; row <= rows; row++) {
    const u = row / rows;
    const [x, y] = stemAt(u);
    const radius = lerp(1.1, 2.7, growth) * (1 - u * 0.46);
    p.line(x - radius, y, x + radius, y, c.greenEdge);
    p.line(x - radius + 0.85, y, x + radius - 0.7, y, u > 0.8 ? c.greenLight : c.green);
    if (radius > 1.95) p.dot(x - radius + 1, y, c.greenLight);
  }
}

function cotyledons(p, c, stemAt, t) {
  const unfold = smooth(0.57, 0.99, t);
  const size = unfold * (1 - 0.92 * smooth(1.30, 2.00, t));
  if (size < 0.11) return;
  const [x, y] = stemAt(lerp(0.99, 0.21, smooth(0.96, 1.75, t)));
  for (const side of [-1, 1]) {
    const blade = place(x, y, -Math.PI / 2 + side * 1.1 * unfold, 12 * size, 3.8 * size);
    p.poly(blade([[0, 0], [0.28, -0.73], [0.63, -1], [0.87, -0.7], [1, -0.18], [0.89, 0.55],
      [0.57, 0.87], [0.29, 0.64]]), c.greenShadow);
    p.poly(blade([[0.14, 0], [0.43, -0.56], [0.73, -0.69], [0.93, -0.17], [0.7, 0.34], [0.39, 0.42]]), c.greenLight);
    p.polyline(blade([[0.2, 0.07], [0.52, -0.04], [0.78, -0.22]]), c.vein);
  }
}

function trueLeaf(p, c, stemAt, position, side, open, bend) {
  if (open < 0.025) return;
  const [x, y] = stemAt(position);
  const angle = -Math.PI / 2 + side * lerp(0.16, 1.45, open) + bend * 0.018;
  const petiole = place(x, y, angle, 8 * open, 1);
  const [bx, by] = petiole([[1, 0]])[0];
  p.polyline(petiole([[0, 0], [0.55, 1], [1, 0]]), c.greenShadow);
  p.polyline(petiole([[0.15, -0.65], [0.55, 0], [1, 0]]), c.greenLight);

  const blade = place(bx, by, angle + side * 0.2 * open, 27 * open, side * 12 * open * lerp(0.19, 1, open));
  p.poly(blade([[0, 0], [0.09, -0.45], [0.03, -0.67], [0.20, -0.99], [0.39, -0.96], [0.41, -1.05],
    [0.65, -0.74], [0.66, -0.82], [1, -0.06], [0.77, 0.43], [0.73, 0.38], [0.53, 0.81], [0.48, 0.74],
    [0.23, 0.90], [0.08, 0.63], [0.12, 0.37]]), c.greenEdge);
  p.poly(blade([[0.07, 0], [0.14, -0.41], [0.1, -0.62], [0.23, -0.85], [0.39, -0.85], [0.61, -0.68],
    [0.93, -0.06], [0.69, 0.40], [0.48, 0.63], [0.24, 0.76], [0.14, 0.54]]), c.greenShadow);
  p.poly(blade([[0.09, 0], [0.19, -0.43], [0.15, -0.63], [0.24, -0.79], [0.39, -0.77],
    [0.62, -0.58], [0.9, -0.09], [0.62, 0.19], [0.36, 0.31], [0.22, 0.56]]), c.green);
  if (open < 0.36) return;
  p.polyline(blade([[0.07, 0.02], [0.34, -0.05], [0.61, -0.08], [0.86, -0.09]]), c.greenLight);
  p.polyline(blade([[0.2, -0.01], [0.24, -0.25], [0.21, -0.55]]), c.greenLight);
  p.polyline(blade([[0.46, -0.06], [0.43, -0.34], [0.35, -0.62]]), c.greenLight);
  p.polyline(blade([[0.38, -0.03], [0.34, 0.25], [0.28, 0.46]]), c.green);
}

function drawPetal(p, c, locate, open, front, lit) {
  p.poly(locate([[0, 0], [0.21, -0.54], [0.48, -0.98], [0.75, -0.87], [0.92, -0.48], [1, -0.07],
    [0.9, 0.5], [0.71, 0.84], [0.48, 0.89], [0.18, 0.48]]), c.petalEdge);
  p.poly(locate([[0.09, 0], [0.28, -0.48], [0.51, -0.78], [0.72, -0.69], [0.9, -0.31], [0.96, -0.06],
    [0.82, 0.43], [0.67, 0.65], [0.47, 0.66], [0.21, 0.36]]), front ? c.gold : c.amber);
  if (open < 0.22) return;
  p.poly(locate([[0.18, -0.10], [0.44, -0.47], [0.67, -0.57], [0.92, -0.12], [0.8, 0.14], [0.61, 0.24],
    [0.44, 0.18], [0.3, 0.05]]), lit ? c.litYellow : front ? c.yellow : c.gold);
  if (lit) p.polyline(locate([[0.47, -0.39], [0.63, -0.44], [0.81, -0.25]]), c.glint);
}

const goldenAngle = TAU * (1 - (Math.sqrt(5) - 1) / 2);

function flowerHead(p, c, t, x, tipY, bend, petals) {
  const bud = smooth(1.66, 2.14, t);
  if (bud < 0.025) return;
  const face = smooth(2.11, 2.86, t);
  const fold = lerp(0.48, 1, face);
  const radius = lerp(2, 13.5, bud * lerp(0.68, 1, face));
  const y = tipY - radius * 0.66;
  const tilt = bend * 0.023 - 0.22 * (1 - face);
  p.ellipse(x, y + radius * 0.62, radius * 0.70, radius * 0.57, c.greenEdge);
  p.ellipse(x - radius * 0.10, y + radius * 0.58, radius * 0.53, radius * 0.43, c.green);

  for (const { angle, reach, delay, front } of petals) {
    const open = smooth(2.11 + delay, 2.73 + delay, t);
    if (open < 0.025) continue;
    const a = angle + tilt + 0.62 * (1 - open);
    const attachment = radius * 0.63 * open;
    const length = reach * lerp(0.25, 1, open) * (1 + 0.06 * bump(t, 2.64 + delay, 2.99 + delay));
    const width = (front ? 4.7 : 4.4) * lerp(0.35, 1, open);
    const rotate = place(Math.cos(a) * attachment, Math.sin(a) * attachment, a, length, width);
    const locate = (points) => rotate(points).map(([u, v]) => [x + u * fold, y + v * lerp(0.7, 1, face)]);
    drawPetal(p, c, locate, open, front, front && Math.sin(a) - Math.cos(a) * 0.35 < 0.45);
  }

  const rx = radius * fold, ry = radius * lerp(1.09, 0.89, face);
  const reveal = smooth(0.19, 0.82, face);
  p.ellipse(x, y, rx, ry, c.greenEdge);
  if (reveal < 1) {
    p.ellipse(x - rx * 0.15, y - ry * 0.13, rx * 0.69, ry * 0.81, c.greenShadow);
    p.poly([[x - rx * 0.78, y - ry * 0.19], [x - rx * 0.43, y - ry * 0.83], [x + rx * 0.04, y - ry * 0.97],
      [x + rx * 0.10, y - ry * 0.40], [x - rx * 0.27, y + ry * 0.51]], c.greenLight);
    p.ellipse(x + rx * 0.29, y - ry * 0.41, rx * face * 0.7, ry * face * 0.7, c.gold);
  }
  if (reveal <= 0) return;
  const diskX = x + rx * 0.43 * (1 - reveal), diskY = y - ry * 0.22 * (1 - reveal);
  p.ellipse(diskX, diskY, rx * reveal, ry * reveal, c.diskEdge);
  p.ellipse(diskX, diskY, (rx - 1) * reveal, (ry - 1) * reveal,
    (d, a) => d > 0.83 && Math.sin(a) < 0 ? c.diskLight : d > 0.66 ? c.disk : c.diskShade);
  for (let i = 0; i < 91 * reveal; i++) {
    const r = Math.sqrt(i / 91) * 0.83;
    const a = i * goldenAngle + tilt;
    const u = Math.cos(a) * r, v = Math.sin(a) * r;
    p.dot(diskX + u * rx, diskY + v * ry, i % 3 === 0 ? c.diskEdge : i % 4 === 0 ? c.diskLight : c.disk);
  }
}

export function create(o) {
  const colors = fit(o.palette, palette.length);
  const c = Object.fromEntries(Object.keys(pigments).map((name, index) => [name, colors[index]]));
  const random = rng(o.seed, 47);
  const petals = [false, true].flatMap((front) => {
    const count = front ? 15 : 16;
    return Array.from({ length: count }, (_, i) => ({
      front, angle: (i + (front ? 0.5 : 0)) * TAU / count + random.range(-0.045, 0.045),
      reach: random.range(17.8, 21.2) + (front ? 0 : 1.3), delay: i / count * 0.17 + (front ? 0.05 : 0),
    }));
  });
  const dirt = Array.from({ length: 9 }, () => ({ x: random.range(-4, 4), vx: random.range(-22, 22), rise: random.range(2, 8) }));
  const pollen = Array.from({ length: 13 }, (_, i) => ({
    angle: i * TAU / 13 + random.range(-0.16, 0.16), reach: random.range(30, 43), start: random.range(2.70, 2.91),
  }));

  return {
    draw(p, t) {
      ground(p, c);
      seed(p, c, t);
      const dust = seg(t, 0.49, 0.89);
      if (dust > 0 && dust < 1) {
        for (const { x, vx, rise } of dirt) p.dot(x + vx * dust, -rise * 4 * dust * (1 - dust), c.soilLight, 1 - dust);
      }

      const growth = 0.27 * smooth(0.44, 1.09, t) + 0.73 * smooth(0.94, 2.13, t);
      const h = 72 * growth * o.height + 1.45 * bump(t, 1.97, 2.30);
      if (h < 1) return;
      const bend = o.sway * (4.3 * Math.sin((t - 1.27) * 3.6) * smooth(0.9, 2.2, t)
        + 2 * bump(t, 2.36, 3.13));
      const stemAt = (u) => [3.6 * growth * Math.sin(u * Math.PI * 1.15) + bend * u ** 2, 2 - h * u];
      drawStem(p, c, stemAt, growth, h);
      cotyledons(p, c, stemAt, t);
      trueLeaf(p, c, stemAt, 0.39, -1, smooth(1.08, 1.77, t), bend);
      trueLeaf(p, c, stemAt, 0.63, 1, smooth(1.38, 2.04, t), bend);

      const [x, tipY] = stemAt(1);
      flowerHead(p, c, t, x, tipY, bend, petals);
      for (let i = 0; i < Math.round(pollen.length * o.pollen); i++) {
        const { angle, reach, start } = pollen[i];
        const age = seg(t, start, start + 0.49);
        if (age === 0 || age === 1) continue;
        const distance = lerp(reach * 0.67, reach, smooth(0, 1, age));
        const px = x + Math.cos(angle) * distance + 4 * age;
        const centerY = tipY - 8 - 6 * age;
        const vertical = Math.min(distance, meta.origin[1] + centerY - 5);
        const py = centerY + Math.sin(angle) * vertical;
        const opacity = clamp(bump(age, 0, 1) * 1.4);
        p.dot(px, py, i % 3 === 0 ? c.glint : c.gold, opacity);
        if (i % 4 === 0 && opacity > 0.82) p.dot(px, py - 1, c.yellow, opacity);
      }
    },
  };
}
