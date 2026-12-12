import { fit } from "../../core/color.js";

const palette = [
  "#11121b", "#1c202b", "#292c3b", "#3e4155", "#5f6279",
  "#402568", "#7742c2", "#b275ff", "#e1bcff", "#fff5ff",
  "#522c93", "#9755e6",
];
const fps = 30;
const ignite = 1.55;
const sweepTime = 0.27;

export const meta = {
  name: "魔刀千刃 · 碎刃归位",
  desc: "空柄静止，碎片从两侧旋入并逐段拼合，刀尖到位后紫光沿裂缝扫过。",
  tags: ["sword", "reform", "shards", "pixel-art", "one-shot"],
  size: [232, 320], origin: [116, 264], duration: 2.4, fps, loop: false, audio: false,
  options: { palette, seed: 7, spread: 1, glow: 0.9 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 0, max: 9999, default: 7 },
    spread: { type: "number", min: 0.55, max: 1.1, default: 1 },
    glow: { type: "number", min: 0, max: 1, default: 0.9 },
  },
};

const tip = -248, tipX = 5, root = -44;
// Both sides stay parallel along the body. Only the last 18 rows close into
// the point, with the rounded edge meeting the straight spine.
const curve = [[tip, tipX, tipX], [-246, 2, tipX], [-242, -1, tipX], [-237, -3, tipX],
  [-230, -5, tipX], [root, -5, tipX]];
const sites = [
  [-3, -47], [4, -49], [-4, -57], [3, -63], [4, -74], [-3, -80], [3, -91],
  [-4, -98], [3, -110], [4, -121], [-4, -125], [2, -136], [3, -146], [-3, -157],
  [1, -168], [-3, -178], [3, -185], [-2, -196], [3, -205], [-3, -214], [1, -222],
  [3, -229], [-2, -234], [3, -240], [tipX, -247],
];

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const lerp = (a, b, u) => a + (b - a) * u;
const smooth = (v) => v * v * (3 - 2 * v);
const key = (x, y) => (y - tip) * 32 + x + 16;

function profile(y) {
  const i = curve.findIndex(([row]) => y <= row);
  if (i <= 0) return curve[0].slice(1);
  const [y0, l0, r0] = curve[i - 1], [y1, l1, r1] = curve[i];
  const u = (y - y0) / (y1 - y0);
  return [Math.round(lerp(l0, l1, u)), Math.round(lerp(r0, r1, u))];
}

// Partition the finished silhouette once. Flying and seated shards use the very
// same pixels, so the blade closes cleanly without swapping in a new sprite.
const blade = new Map();
const fragments = sites.map(([x, y]) => ({ x, y, pixels: [], radius: 0 }));
for (let y = tip; y <= root; y++) {
  const [left, right] = profile(y);
  for (let x = left; x <= right; x++) {
    let id = 0, best = Infinity;
    for (let i = 0; i < sites.length; i++) {
      const [sx, sy] = sites[i];
      const d = (x - sx) ** 2 * 2.6 + (y - sy) ** 2;
      if (d < best) { best = d; id = i; }
    }
    blade.set(key(x, y), { x, y, id, edge: x === left || x === right });
  }
}

// A small pale eye and two branching lines echo the pattern at the
// base of the reference blade. Like the cracks, the emblem is split by the shards.
const motif = new Set();
for (const stroke of [
  [[3, -49], [0, -50], [-1, -53], [0, -56], [2, -54], [3, -49]],
  [[-4, -47], [-3, -51], [-1, -56], [1, -62], [1, -66], [3, -72], [3, -81]],
  [[-1, -49], [-2, -53], [-2, -56], [0, -61], [0, -65], [2, -69], [2, -76]],
  [[4, -47], [4, -52], [3, -56], [4, -61], [4, -67]],
]) {
  for (let i = 1; i < stroke.length; i++) {
    const [ax, ay] = stroke[i - 1], [bx, by] = stroke[i];
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    for (let j = 0; j <= n; j++) motif.add(key(Math.round(lerp(ax, bx, j / n)), Math.round(lerp(ay, by, j / n))));
  }
}
for (const cell of blade.values()) {
  const { x, y, id } = cell;
  const [left, right] = profile(y);
  const next = blade.get(key(x + 1, y)), below = blade.get(key(x, y + 1));
  cell.seam = !cell.edge && ((next && next.id !== id) || (below && below.id !== id));
  cell.mark = motif.has(key(x, y));
  const atShoulder = smooth(clamp((y - root + 44) / 44));
  cell.dark = x >= lerp(right + 1, left - 1, atShoulder) || cell.mark;
  cell.edgeLight = x === right || (x === right - 1 && (y + 2 * id) % 9 > -5);
  cell.shade = cell.dark ? (cell.mark ? 4 : cell.seam || x === left ? 1 : x === right ? 4 : 2) :
    (x === left || cell.seam ? 5 : cell.edgeLight ? 8 :
      x < left + 3 ? 10 : x >= 2 || (id % 3 === 0 && x >= -1) ? 11 : 6);
  const f = fragments[id];
  f.pixels.push(cell);
  f.radius = Math.max(f.radius, Math.hypot(x - f.x, y - f.y));
}

// The thin disc and long, plain grip follow the side-view reference.
// A low-contrast highlight suggests the grip's round section.
const guard = [
  "0012344432100",
  "01233344444333210",
  "01344433333333334444310",
  "01222222222222222222210",
  "00111122222111100",
];
const hilt = [
  ...guard,
  "01234432210",
  "01343322210",
  ...Array(63).fill("01233322210"),
  "01237873210",
  "01282328210",
  "01283728210",
  "01272327210",
  "01237873210",
  "01233322110",
  "01233322110",
  "011222110",
  "0111110",
];
const randomFor = (seed, i) => {
  const n = Math.sin(17.13 + (seed + 1) * 70.71 + i * 93.17) * 43758.5453;
  return n - Math.floor(n);
};

function motion(f, u) {
  // A quadratic arc stays inside the triangle of its control points.
  const v = u * u * (2.25 - 1.25 * u);
  const arc = (a, b, c) => lerp(lerp(a, b, v), lerp(b, c, v), v);
  return [arc(f.sx, f.bx, f.x), arc(f.sy, f.by, f.y),
    f.spin * (1 - smooth(clamp(u / 0.94)))];
}

function trail(p, C, f, t, glow) {
  const span = f.dock - f.start;
  const u = (t - f.start) / span;
  if (!glow || u < 0.14 || t > f.dock + 0.14) return;
  for (let i = 0; i <= 48; i++) {
    const v = u - 0.14 / span * (1 - i / 48);
    if (v < 0 || v > 1) continue;
    const [x, y] = motion(f, v);
    const a = glow * v * (i / 48);
    p.blend(x, y, C[7], a);
    if (i > 19) p.blend(x, y + f.side, C[7], a * 0.48);
  }
}

function drawFlying(p, colors, f, u, age, glow) {
  const [cx, cy, angle] = motion(f, u);
  const opacity = smooth(clamp(age / 0.13));
  const glint = glow * Math.sin(Math.PI * u) ** 4;
  const sn = Math.sin(angle), cs = Math.cos(angle), r = Math.ceil(f.radius + 1);
  for (let y = Math.floor(cy) - r; y <= cy + r; y++) {
    for (let x = Math.floor(cx) - r; x <= cx + r; x++) {
      const dx = x - cx, dy = y - cy;
      const px = Math.round(f.x + cs * dx + sn * dy);
      const py = Math.round(f.y - sn * dx + cs * dy);
      const cell = blade.get(key(px, py));
      if (cell?.id !== f.id || cell.x !== px || cell.y !== py) continue;
      const color = cell.edgeLight ? 8 : cell.seam || cell.edge ? 5 : cell.dark ? 4 : cell.shade;
      const lit = glint > 0.56 && cell.edgeLight ? 9 : glint > 0.32 && color === 6 ? 7 : color;
      p.dot(x, y, colors[lit], opacity);
    }
  }
}

function contact(p, C, f, age, glow) {
  const u = age / 0.22;
  if (!glow || u < 0 || u >= 1) return;
  const side = -f.side, reach = 1 - (1 - u) ** 2;
  const x = side * (5 + reach * (10 + f.id % 5 * 3));
  const y = f.y + reach * (f.id % 3 - 1) * 7;
  for (let i = 0; i < 6 * (1 - u); i++) {
    p.dot(x - i * side, y, C[i < 2 ? 9 : 7], glow * (1 - u));
  }
  p.dot(-x * 0.76, f.y + reach * 10, C[8], glow * (1 - u));
}

export function create({ palette: ramp = palette, seed = 7, spread = 1, glow = 0.9 }) {
  const C = fit(ramp, palette.length);
  const moving = fragments.map((f, id) => {
    const side = id % 2 ? 1 : -1;
    const j = randomFor(seed, id), k = randomFor(seed, id + 30);
    const dock = id === fragments.length - 1 ? 1.50 : 0.52 + id * 0.037 + k * 0.012;
    const sx = side * (58 + (id % 4 < 2 ? 26 : 0) + 12 * j);
    const sy = 18 - id * 10 + (k - 0.5) * 8;
    return { ...f, id, side, dock,
      sx: side * Math.min(110 - f.radius, side * lerp(f.x, sx, spread)),
      sy: Math.max(-258 + f.radius, lerp(f.y, sy, spread)),
      bx: lerp(f.x, side * (64 + 22 * k), spread),
      by: lerp(f.y, clamp(f.y + side * (32 + 24 * j), -237, 26), spread),
      spin: -side * (1.6 + j * 2.7),
      start: 0.08 + id * 0.018 + 0.055 * k,
    };
  });

  const heatAt = (y, t, x = 0) => {
    const rowTime = t - ignite - sweepTime * (root - y) / (root - tip) + x * 0.003;
    const ember = 0.25 + 0.05 * Math.sin((root - y) * 0.10 - (t - ignite) * 5);
    return glow * (rowTime < 0 ? 0 : ember + (1 - ember) * clamp(1 - rowTime / 0.25) ** 2);
  };
  return {
    drawBack(p, t) {
      for (const f of moving) trail(p, C, f, t, glow);
      if (!glow) return;
      const charge = clamp(1 - Math.abs(t - 0.45) / 0.37);
      if (charge) p.disc(0, root, 18, C[7], d => glow * charge * (1 - d) ** 2);
      if (t < ignite) return;
      const wave = (t - ignite) / sweepTime;
      if (wave < 1.22) {
        const y = lerp(root, tip, clamp(wave));
        const strength = glow * clamp((1.22 - wave) / 0.22);
        p.disc(0, y, 14, C[7], d => strength * (1 - d) ** 2);
        for (let x = -32; x <= 32; x++) {
          p.blend(x, y, C[7], strength * (1 - Math.abs(x) / 32) ** 2);
        }
      }
      for (let y = tip - 4; y <= root + 2; y++) {
        const row = clamp(y, tip, root), [l, r] = profile(row), heat = heatAt(row, t);
        const gap = y < tip ? tip - y : Math.max(0, y - root);
        for (let x = l - 5; x <= r + 5; x++) {
          const d = Math.hypot(Math.max(l - x, x - r, 0), gap);
          if (d >= 1 && d < 5) p.blend(x, y, C[7], heat * (1 - d / 5) ** 2 * 0.6);
        }
      }
    },
    draw(p, t) {
      for (const f of moving) {
        if (t >= f.start && t < f.dock) {
          drawFlying(p, C, f, clamp((t - f.start) / (f.dock - f.start)), t - f.start, glow);
        }
      }
      for (const f of moving) {
        const age = t - f.dock;
        if (age < 0) continue;
        for (const cell of f.pixels) {
          const { x, y, seam, edgeLight, dark, shade, mark } = cell;
          const heat = Math.max(heatAt(y, t, x), glow * clamp(1 - age / 0.12) ** 2);
          const color = heat > 0.53 ? (mark || seam || edgeLight ? 9 : heat > 0.78 ? 8 : 7) :
            heat > 0.08 ? (mark ? 8 : seam ? (dark ? 6 : 8) : shade) :
              shade;
          p.px(x, y, C[color]);
        }
        contact(p, C, f, age, glow);
      }
      for (const [i, line] of hilt.entries()) {
        const x = -Math.floor(line.length / 2);
        for (let j = 0; j < line.length; j++) p.px(x + j, root + 1 + i, C[parseInt(line[j], 16)]);
      }
      const age = t - (ignite + sweepTime);
      if (age >= 0 && age < 0.28 && glow > 0.1) {
        const extent = Math.max(1, Math.round((1 - age / 0.28) * 23 * glow));
        for (let d = -extent; d <= extent; d++) {
          p.px(tipX + d, tip, C[Math.abs(d) < extent * 0.43 ? 9 : 7]);
          if (Math.abs(d) < extent * 0.48) p.px(tipX, tip + d, C[Math.abs(d) < 3 ? 9 : 7]);
        }
        p.px(tipX, tip, C[9]);
      }
    },
  };
}
