import { hex } from "../../core/color.js";

const palette = [
  "#153c59", "#236393", "#309bc9", "#58c8e7", "#a0eaff", // blue downstroke
  "#124951", "#1a7582", "#249faa", "#40ccca", "#79ebe1", "#c5fff3", // jade upstroke
  "#ffffff", // reserved for the crossing frame
  "#ad502c", "#ee8739", "#ffc867", "#ffe6a5", // copper and gold sparks
];
const origin = [44, 92], cross = [100, 55];
const fps = 30, returnFrame = 7, flashFrame = 9;

export const meta = {
  name: "青锋交叉斩",
  desc: "细青蓝下切，停拍后宽亮反挑，X 交点仅一帧白闪并甩出橙金方火花。",
  tags: ["melee", "slash", "combo", "cross", "pixel-art", "directional", "one-shot"],
  size: [164, 108], origin, duration: 24 / fps, fps, loop: false,
  options: { palette, seed: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
  },
};

// Sample each curve along X; both pass through the same pixel-space point.
function path(x0, y0, x1, y1) {
  const span = x1 - x0, rise = y1 - y0, atX = (cross[0] - x0) / span;
  const bow = (cross[1] - y0 - atX * rise) / (4 * atX * (1 - atX));
  return {
    x0, x1,
    x: t => x0 + span * t,
    y: t => y0 + rise * t + 4 * bow * t * (1 - t),
    slope: t => (rise + 4 * bow * (1 - 2 * t)) / span,
  };
}
const down = path(66, 24, 123, 78);
const up = path(53, 81, 143, 12);

// Starting point, leading tip, shoulder width, brightness tier; each entry is
// one frame. The opening passes are separated by three frames of held residue.
const first = [
  [.00,.26,3.8,2], [.00,.51,5.2,2], [.00,.81,5.8,2], [.00,1.0,5.7,2],
  [.01,.99,4.7,1], [.01,.99,4.1,1], [.02,.98,3.8,1],
  [.02,.98,3.8,1], [.02,.98,3.9,1], [.02,.98,4.4,2],
  [.03,.96,3.9,1], [.05,.95,3.7,1], [.12,.90,3.4,1], [.21,.84,3.1,1],
  [.27,.79,2.8,1], [.32,.76,2.6,0], [.38,.73,2.3,0], [.43,.70,2.1,0],
  [.47,.68,1.8,0], [.50,.66,1.8,0], [.54,.65,1.5,0], [.56,.64,1.2,0],
];
const second = [
  ...Array(returnFrame).fill(null),
  [.00,.28,7.9,2], [.00,.50,9.7,2], [.00,.86,12.0,2], [.00,1.0,12.2,2],
  [.02,.99,10.5,2], [.06,.95,8.5,1], [.12,.89,7.5,1], [.20,.83,6.4,1],
  [.25,.77,5.4,1], [.30,.71,4.4,0], [.35,.67,3.8,0], [.39,.63,3.1,0],
  [.42,.61,2.7,0], [.45,.58,2.3,0], [.48,.56,2.0,0],
];

function tipMotion(curve, contours) {
  return age => {
    const tip = contours[Math.round(age * fps)];
    return tip ? [curve.x(tip[1]) - origin[0], curve.y(tip[1]) - origin[1]] : null;
  };
}

export function buildSound() {
  return { material: "steel", element: "none", cues: [
    { t: 0, soundId: "blade-sweep", gain: .69, motion: tipMotion(down, first.slice(0, 4)) },
    { t: returnFrame / fps, soundId: "blade-return", gain: .94, motion: tipMotion(up, second.slice(returnFrame, returnFrame + 4)) },
    { t: flashFrame / fps, soundId: "blade-hit", gain: .85, soundX: cross[0] - origin[0] },
  ] };
}

function blue(t, v, heat) {
  if (!heat) return v > .44 ? 2 : 1;
  if (v < .16) return 0;
  if (v < .37) return 1;
  if (v < .61) return 2;
  return heat === 2 && t > .35 && v > .74 ? 4 : 3;
}

function jade(t, v, heat) {
  if (!heat) return v > .60 ? 7 : 6;
  if (v < .10) return 5;
  if (v < .27) return t < .26 ? 6 : 7;
  if (v < .52) return t < .26 ? 7 : 8;
  if (v < .73) return t < .31 ? 8 : 9;
  if (v > .91 && t < .4) return 7;
  return heat === 2 && t > .34 ? 10 : 9;
}

function slash(put, curve, contour, bright, color) {
  if (!contour) return;
  const [lo, hi, size, heat] = contour;
  for (let x = Math.floor(curve.x(lo)); x <= Math.ceil(curve.x(hi)); x++) {
    const u = (x + .5 - curve.x0) / (curve.x1 - curve.x0);
    const t = (u - lo) / (hi - lo);
    if (t <= 0 || t >= 1) continue;
    const spine = curve.y(u);
    const width = size * Math.sin(Math.PI * t) ** .62 * (.60 + .74 * t);
    const normal = Math.hypot(1, curve.slope(u));
    const side = bright ? .66 : .48;
    const y0 = spine - width * normal * side, y1 = spine + width * normal * (1 - side);
    for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
      const v = (y + .5 - y0) / (y1 - y0);
      if (v >= 0 && v <= 1) put(x, y, color(t, bright ? 1 - v : v, heat));
    }
  }
}

// Orange-gold square embers: offset, launch velocity, size, lifetime.
const sparks = [
  [-6,-4,-3.5,-2.0,2,7], [-5,5,-4.0,1.5,2,7], [7,-5,3.2,-3.6,3,8],
  [8,5,4.2,.2,3,8], [2,-8,1.1,-4.3,1,7], [-1,7,-.3,3.0,1,6],
  [12,0,4.7,-1.8,2,9],
];
// Tiny remnants leave both blade ends and are gone before the crossing breaks.
const chips = [
  [down,.09,12,6,-1.15,-.65,2], [down,.18,13,6,-.8,-1.2,1],
  [down,.90,12,7,1.35,.8,2], [down,.84,14,6,1.2,1.25,1],
  [down,.76,15,5,.9,1.15,1],
  [up,.08,12,7,-1.25,.73,7], [up,.14,13,6,-1.35,1.3,8],
  [up,.24,15,5,-.75,.65,7],
  [up,.90,12,7,1.1,-.72,8], [up,.84,14,7,1.4,-.95,7], [up,.75,15,6,1.2,-.7,7],
];
const flash = [
  [-2,-3,4], [-1,-2,11], [0,-1,11], [1,-1,11], [2,-2,10], [3,-3,10],
  [-4,0,4], [-3,0,10], [-2,0,11], [-1,0,11], [0,0,11], [1,0,11], [2,0,11], [3,0,10], [4,0,4],
  [-3,2,10], [-2,1,11], [-1,1,11], [0,1,11], [1,1,11], [2,2,10], [3,3,4],
  [0,-4,10], [0,-3,10], [0,2,11], [0,3,10], [0,4,4],
];

export function create(options) {
  const colors = options.palette.map(hex);
  return {
    draw(p, t) {
      const f = Math.floor(t * fps + 1e-8), sparkAge = f - flashFrame;
      const put = (x, y, c) => p.px(x - origin[0], y - origin[1], colors[c]);
      slash(put, down, first[f], false, blue);
      slash(put, up, second[f], true, jade);
      for (const [curve, u, start, life, dx, dy, ink] of chips) {
        const age = f - start;
        if (age < 0 || age >= life) continue;
        const x = Math.round(curve.x(u) + dx * (age + 1)), y = Math.round(curve.y(u) + dy * (age + 1));
        const c = age < 2 ? ink : ink < 5 ? 1 : 6;
        put(x, y, c);
        if (age === 0 && dx > 0) put(x+1, y, c);
      }
      if (sparkAge >= 0) for (const [ox, oy, vx, vy, size, life] of sparks) {
        if (sparkAge >= life) continue;
        const x = Math.round(cross[0] + ox + vx * sparkAge);
        const y = Math.round(cross[1] + oy + vy * sparkAge + .20 * sparkAge ** 2);
        const width = sparkAge === 0 ? size : sparkAge < 3 ? Math.min(size, 2) : 1;
        const tone = sparkAge === 0 ? 15 : sparkAge <= 2 ? 14 : sparkAge < life-2 ? 13 : 12;
        for (let j = 0; j < width; j++) for (let i = 0; i < width; i++) {
          put(x+i, y+j, width === 3 && (i === 0 || j === 2) ? 13 : tone);
        }
      }
      if (f === flashFrame) for (const [x,y,c] of flash) put(cross[0]+x, cross[1]+y, c);
      if (f === 22) put(...cross, 6);
    },
  };
}
