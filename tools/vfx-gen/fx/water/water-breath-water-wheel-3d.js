import { fit } from "../../core/color.js";
import { bump, ease, lerp, rng, seg, smooth, TAU } from "../../core/math.js";
import { meta as flat } from "./water-breath-water-wheel.js";

const START = 0.09, CLOSE = 0.55, BREAK = 0.69, END = 1.10;
const LEAD = -2.63, FOCAL = 280, RX = 88, RY = 83;
const { travel: _travel, ...baseOptions } = flat.options;
const { travel: _travelParam, ...baseParams } = flat.params;

export const meta = {
  ...flat,
  name: "水之呼吸 · 贰之型 水车（环身斩）",
  desc: "沿 +Z 正视，水刃绕原点掠过上方远弧和下方近弧，浪片与飞沫有真实遮挡。",
  origin: [168, 110],
  tags: [...flat.tags, "3d"],
  options: { ...baseOptions, pitch: -67 },
  params: { ...baseParams, pitch: { type: "int", min: -78, max: -45, default: -67 } },
};

function headAt(t) {
  const cut = seg(t, START, CLOSE);
  return 1.017 * (0.27 * cut + 0.73 * ease.inOutSine(cut)) + 0.15 * smooth(CLOSE, 0.87, t);
}

// World +Y is up, +Z is toward the straight-on camera. The center stays at O.
function orbit(pitch) {
  const rad = pitch * Math.PI / 180, c = Math.cos(rad), s = Math.sin(rad);
  function turn(x, y, z) { return [x, c * y - s * z, s * y + c * z]; }
  function point(u, radial = 0, axial = 0, scale = 1) {
    const a = LEAD + u * TAU;
    return turn((RX * scale + radial) * Math.cos(a), -(RY * scale + radial) * Math.sin(a), axial);
  }
  return { turn, point };
}

function project([x, y, z]) {
  const scale = FOCAL / (FOCAL - z);
  return [x * scale, -y * scale, scale];
}

function painter3d(p, depth) {
  depth.fill(0);
  function triangle(a, b, c, color, lift = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], ex = c[0] - a[0], ey = c[1] - a[1];
    const k = dx * ey - dy * ex;
    if (Math.abs(k) < 0.01) return;
    p.each(Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]),
      Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), (x, y, sx, sy) => {
        const px = x - a[0], py = y - a[1];
        const u = (px * ey - py * ex) / k, v = (dx * py - dy * px) / k;
        if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) return;
        const z = a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]) + lift;
        const i = (sy - p.oy) * p.w + sx - p.ox;
        if (z <= depth[i]) return;
        depth[i] = z;
        p.put(sx, sy, color);
      });
  }
  return {
    triangle,
    quad(a, b, c, d, color, lift) {
      triangle(a, b, c, color, lift);
      triangle(a, c, d, color, lift);
    },
  };
}

function spanMesh(mesh, a, b, count, edge, shade, lift) {
  if (b - a < 0.004) return;
  let u = a, near = edge(u, 0), far = edge(u, 1);
  for (let i = 1; i <= count; i++) {
    const v = lerp(a, b, i / count), n = edge(v, 0), f = edge(v, 1);
    mesh.quad(near, far, f, n, shade((u + v) * 0.5, (near[2] + n[2] + far[2] + f[2]) * 0.25), lift);
    u = v;
    near = n;
    far = f;
  }
}

function makeStreams(seed) {
  return Array.from({ length: 37 }, (_, i) => {
    const r = rng(seed, 90, i);
    const crest = i % 3 === 0;
    return { crest, bright: i % 4 < 2, phase: (i + r.next()) / 37, speed: r.range(0.14, 0.36),
      length: crest ? r.range(0.063, 0.114) : r.range(0.047, 0.20),
      rise: r.range(3, 12), lane: r.range(-0.7, 0.76), breadth: r.range(0.11, 0.29) };
  });
}

function ringScale(t) { return 0.94 + 0.06 * smooth(START, CLOSE, t) + 0.048 * smooth(BREAK, END, t); }

function drawArc(mesh, C, { point }, t, o, streams) {
  const head = headAt(t), fade = smooth(BREAK, END, t);
  const tail = Math.max(0, head - 1.018) + 1.005 * ease.inQuad(fade);
  if (head - tail < 0.008 || t >= END) return;
  const scale = ringScale(t);
  const gap = 0.067 * smooth(0.12, 0.80, fade);
  const tear = [0.73, 0.91];
  const sectors = gap > 0.003 ? [[tail, Math.min(head, tear[0])],
    [Math.max(tail, tear[0] + gap), Math.min(head, tear[1])],
    [Math.max(tail, tear[1] + gap * 0.70), head]] : [[tail, head]];
  const color = (i) => C(Math.max(0, i - Math.floor(4 * fade)));
  const section = (u) => {
    const a = LEAD + u * TAU;
    const near = smooth(-0.57, 0.87, Math.sin(a));
    const pinch = (0.13 + 0.87 * smooth(0, 0.13, u - tail)) *
      (0.05 + 0.95 * smooth(0, 0.043, head - u));
    const torn = gap > 0.003 ? Math.min(...tear.map((edge, i) => 0.34 + 0.66 * smooth(0, 0.031,
      Math.min(Math.abs(u - edge), Math.abs(u - edge - gap * (i === 0 ? 1 : 0.70)))))) : 1;
    const wave = Math.sin(u * TAU * 7 - 24 * t) + 0.56 * Math.sin(u * TAU * 13 + 31 * t);
    return { near, width: (5.6 + 5.8 * near + 1.36 * wave) * pinch * torn * o.width * (1 - 0.52 * fade),
      ridge: (2.5 + 4.2 * near + 0.62 * wave) * pinch * torn * o.width * (1 - 0.72 * fade),
      offset: (1.5 * wave + Math.sin(u * TAU * 3 - 18 * t)) * pinch };
  };
  const surface = (u, v, s = section(u), r = 0, z = 0) => project(point(u,
    s.offset + s.width * v + r, s.ridge * (1 - v * v * 0.72) + z, scale));

  for (const [start, end] of sectors) {
    const n = Math.ceil((end - start) * 128);
    if (n < 1) continue;
    const face = (lo, hi, z, shade) => spanMesh(mesh, start, end, n,
      (u, side) => surface(u, side ? hi : lo, section(u), 0, z), shade);
    face(-1.13, 1.12, -1.9, (_u, depth) => color(depth > 1.09 ? 2 : 1));
    face(-1.00, -0.30, 0, (_u, depth) => color(depth > 1.10 ? 4 : 2));
    face(-0.30, 0.50, 0, (_u, depth) => color(depth > 1.16 ? 5 : depth > 1.01 ? 4 : 3));
    face(0.50, 1.00, 0, (_u, depth) => color(depth > 1.19 ? 6 : depth > 1.01 ? 5 : 4));
  }

  for (const line of streams) {
    for (let lap = -1; lap <= 1; lap++) {
      const start = line.phase + line.speed * t + lap, end = start + line.length;
      const edge = (u, side) => {
        const s = section(u), q = seg(u, start, end), taper = Math.sin(Math.PI * q) ** 0.74;
        if (!line.crest) return surface(u, line.lane + 0.17 * q + side * line.breadth * taper,
          s, 0, 0.36 * taper);
        const curl = smooth(0.28, 0.71, q) * (1 - 0.63 * smooth(0.70, 1, q));
        const size = line.rise * taper * (0.55 + 0.69 * s.near) * (1 - 0.84 * fade);
        return surface(u, 0.70 + 0.17 * q, s, side * size * (0.32 + 0.76 * curl),
          0.75 + side * size * curl * (line.lane + 0.65));
      };
      for (const [a, b] of sectors) {
        spanMesh(mesh, Math.max(a, start), Math.min(b, end), 13, edge, (_u, depth) =>
          color(line.crest ? (depth > 1.20 ? (line.bright ? 8 : 7) : depth > 1.02 ? 6 : 5)
            : (depth > 1.14 ? (line.bright ? 7 : 6) : 5)), 0.00004);
      }
    }
  }

  if (t < 0.72) {
    const lo = Math.max(tail, head - 0.13), intensity = 1 - smooth(CLOSE, 0.72, t);
    spanMesh(mesh, lo, head, 24, (u, side) => surface(u,
      0.84 + side * 0.33 * bump(u, lo, head) * intensity, section(u), 0.5, 0.85),
    (_u, depth) => color(depth > 1.03 ? 8 : 6), 0.00006);
  }
}

function drawWake(mesh, C, { point }, t, o) {
  for (let i = 0; i < 7; i++) {
    const r = rng(o.seed, 671, i);
    const start = r.range(0.53, 0.79), born = r.range(0.44, 0.68);
    const age = (t - born) / r.range(0.19, 0.34);
    if (age <= 0 || age >= 1) continue;
    const pulse = Math.sin(Math.PI * age);
    const u0 = start + 0.07 * age, u1 = u0 + pulse * r.range(0.028, 0.096);
    const drift = (6 + 15 * age) * o.width, fall = -6 - 8 * age;
    const edge = (u, side) => {
      const q = seg(u, u0, u1), swell = pulse * Math.sin(Math.PI * q);
      return project(point(u, drift + side * 5 * swell,
        fall + 3 * q + side * 2.4 * swell, ringScale(t)));
    };
    spanMesh(mesh, u0, u1, 12, edge, () => C(age < 0.59 ? 6 : 3));
    spanMesh(mesh, u0, u1, 12, (u, side) => edge(u, 0.33 + 0.31 * side),
      () => C(age < 0.56 ? 7 : 4), 0.00009);
  }
}

function makeSpray(o, { turn, point }) {
  return Array.from({ length: Math.round(116 * o.spray) }, (_, i) => {
    const r = rng(o.seed, 258, i);
    const detached = i % 5 === 0, chip = i % 10 === 0;
    const born = detached ? r.range(0.55, 0.87) : r.range(0.16, 0.76);
    const u = detached ? r.range(0.51, 0.77) : headAt(born) - r.range(0.02, 0.16);
    const a = LEAD + u * TAU, spread = r.range(19, 85), tangent = r.range(18, 91);
    const origin = point(u, r.range(4, 12), r.range(-4, 8), ringScale(born));
    const velocity = turn(Math.cos(a) * spread - Math.sin(a) * tangent,
      -Math.sin(a) * spread - Math.cos(a) * tangent, r.range(-36, 78));
    return { born, origin, velocity, life: r.range(0.13, chip ? 0.36 : 0.32),
      size: chip ? r.range(1.5, 3.9) : r.range(0.56, 1.55), trail: chip ? r.range(0.04, 0.10) : r.range(0.017, 0.056) };
  });
}

function drawSpray(mesh, C, drops, t) {
  for (const { born, origin, velocity: v, life, size, trail } of drops) {
    const dt = t - born, age = dt / life;
    if (age < 0 || age >= 1) continue;
    const drift = (s) => [origin[0] + v[0] * s, origin[1] + v[1] * s - 78 * s * s, origin[2] + v[2] * s];
    const a = project(drift(dt)), b = project(drift(Math.max(0, dt - trail * (1 - 0.5 * age))));
    const dx = a[0] - b[0], dy = a[1] - b[1];
    const w = size * a[2] * (1 - 0.77 * age) / (Math.hypot(dx, dy) || 1);
    const mid = [lerp(b[0], a[0], 0.71), lerp(b[1], a[1], 0.71), lerp(b[2], a[2], 0.71)];
    const tip = [mid[0] - dy * w, mid[1] + dx * w, mid[2]];
    const other = [mid[0] + dy * w, mid[1] - dx * w, mid[2]];
    const tone = a[2] > 1.13 ? 7 : a[2] > 1.02 ? 6 : 4;
    const shade = tone - (age > 0.58 ? 2 : age > 0.36 ? 1 : 0);
    mesh.quad(b, tip, a, other, C(shade));
    if (size > 1.7) mesh.triangle(a, tip, mid, C(shade + 1), 0.00008);
  }
}

export function create(o) {
  const palette = fit(o.palette, flat.options.palette.length), C = i => palette[i];
  const wheel = orbit(o.pitch), streams = makeStreams(o.seed), drops = makeSpray(o, wheel);
  let depth;
  return {
    update() {},
    draw(p, t) {
      if (t < 0.035) return;
      depth = depth?.length === p.w * p.h ? depth : new Float32Array(p.w * p.h);
      const mesh = painter3d(p, depth);
      if (t >= START) {
        drawArc(mesh, C, wheel, t, o, streams);
        drawWake(mesh, C, wheel, t, o);
      }
      else {
        const [x, y] = project(wheel.point(0, 0, 0, ringScale(t)));
        const [u, v] = project(wheel.point(-0.022 * bump(t, 0.035, START + 0.022), 0, 0, ringScale(t)));
        p.beam(u, v, x, y, 1.45, C(6));
      }
      drawSpray(mesh, C, drops, t);
    },
  };
}
