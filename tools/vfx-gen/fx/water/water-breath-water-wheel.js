import { fit } from "../../core/color.js";
import { bump, clamp, ease, lerp, rng, seg, smooth, TAU } from "../../core/math.js";

const PAL = ["#10214a", "#163978", "#2059a6", "#1b84c7", "#2caeeb",
  "#66d5fa", "#a1edff", "#e2faff", "#fbffff"];
const START = 0.10;
const CLOSE = 0.54;
const CUT = 0.65;
const FADE = 1.06;
const ANGLE = 0.24;

// Episode 4 reference: https://kimetsu-no-yaiba.fandom.com/wiki/File:Tanjiro_using_Second_Style_Water_Wheel_on_Hand_Demon.gif
// All artwork is drawn by the workshop renderer; the reference is not used as a texture.
export const meta = {
  name: "水之呼吸 · 贰之型 水车",
  desc: "蓝色刀迹立着翻成一整圈，刀头带出白浪，末端裂成向前甩出的飞沫。",
  tags: ["water", "wheel", "slash", "anime"],
  size: [336, 240],
  origin: [104, 193],
  fps: 30,
  duration: 1.23,
  loop: false,
  options: { palette: PAL, seed: 28, width: 1, travel: 1, spray: 1 },
  params: {
    palette: { type: "color[]", min: PAL.length, default: PAL },
    seed: { type: "int", min: 0, max: 2147483647, default: 28 },
    width: { type: "number", min: 0.65, max: 1.4, default: 1 },
    travel: { type: "number", min: 0.55, max: 1.3, default: 1 },
    spray: { type: "number", min: 0.3, max: 1.4, default: 1 },
  },
};

function sweepHead(t) {
  const u = seg(t, START, CLOSE);
  return (0.36 * u + 0.64 * ease.inOutSine(u)) * 1.02
    + 0.205 * ease.outQuad(seg(t, CLOSE, 0.89));
}

export function wheelCenter(t, travel) {
  const advance = seg(t, START, 0.84);
  return [-7 + 87 * travel * ease.inOutSine(advance),
    -75 - 11 * bump(t, START, 0.78) + 16 * smooth(CLOSE, 0.84, t)];
}

function wheel(t, travel) {
  const advance = seg(t, START, 0.84);
  const [x, y] = wheelCenter(t, travel);
  const tilt = lerp(-0.25, -0.12, advance);
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const rx = 59 + 3 * smooth(START, CLOSE, t);
  const ry = 65 + 4 * bump(t, START, 0.78);
  return (u, r = 0) => {
    const a = ANGLE + u * TAU;
    const px = (rx + r) * Math.cos(a), py = (ry + r) * Math.sin(a);
    return [x + px * c - py * s, y + px * s + py * c];
  };
}

// A thin crescent reads as a cut. Uneven cross sections and offset streamlines
// give the same outline a body of water without filling the hollow center.
function ribbon(p, at, start, end, inner, outer, color, opacity = 1) {
  if (end - start < 0.003 || opacity <= 0) return;
  const n = Math.max(3, Math.ceil((end - start) * 168));
  const a = [], b = [];
  for (let i = 0; i <= n; i++) {
    const k = i / n, u = lerp(start, end, k);
    a.push(at(u, outer(u, k)));
    b.push(at(u, inner(u, k)));
  }
  p.poly(a.concat(b.reverse()), color, opacity);
}

function drawWheel(p, C, at, t, o, strands) {
  if (t <= START || t >= FADE) return;
  const head = sweepHead(t);
  const loss = smooth(0.64, FADE, t);
  const tail = Math.max(0, head - 1.02) + 1.005 * ease.inQuad(loss);
  if (head <= tail + 0.01) return;
  const pinch = (u) => (0.12 + 0.88 * smooth(0, 0.15, u - tail)) *
    (0.15 + 0.85 * smooth(0, 0.043, head - u));
  const cross = (u) => {
    const a = ANGLE + u * TAU;
    const near = 0.5 + 0.5 * Math.cos(a - 0.62);
    const ripple = 1.35 * Math.sin(u * TAU * 7 - t * 21) + 0.75 * Math.cos(u * TAU * 13 + t * 16);
    return (5.9 + 5.8 * near + ripple) * pinch(u) * o.width * (1 - loss * 0.62);
  };
  const spine = (u) => 0.6 + 1.8 * Math.sin(u * TAU * 3 - t * 9) * pinch(u);
  const low = (u) => spine(u) - 0.72 * cross(u);
  const high = (u) => spine(u) + cross(u);
  const shade = (i) => C(Math.max(0, i - Math.floor(loss * 4)));
  const cracks = [0.72, 0.91].map((u, i) => [u, u + smooth(0.24 + i * 0.1, 0.85, loss) * 0.047])
    .filter(([a, b]) => b > a);
  const stroke = (from, to, inner, outer, color, opacity = 1) => {
    for (const [a, b] of cracks) {
      if (from < b && to > a) {
        ribbon(p, at, from, Math.min(to, a), inner, outer, color, opacity);
        from = Math.max(from, b);
      }
    }
    ribbon(p, at, from, to, inner, outer, color, opacity);
  };
  stroke(tail, head, (u) => low(u) - 1.25 * pinch(u), (u) => high(u) + 1.45 * pinch(u), shade(0));
  stroke(tail, head, low, high, shade(2));
  stroke(tail, head, (u) => spine(u) - cross(u) * 0.34, (u) => high(u) - cross(u) * 0.13, shade(3));

  for (const strand of strands) {
    const drift = strand.root + t * strand.speed;
    const k0 = Math.floor(tail - drift - strand.len);
    const k1 = Math.ceil(head - drift);
    for (let turn = k0; turn <= k1; turn++) {
      const root = drift + turn;
      const from = Math.max(tail, root), to = Math.min(head, root + strand.len);
      if (to <= from) continue;
      const taper = (u) => bump(u, root, root + strand.len) ** 0.72;
      const r = (u) => spine(u) + cross(u) * (strand.lane + 0.21 * (u - root) / strand.len
        + 0.075 * Math.sin(u * 25 + strand.phase));
      stroke(from, to, r, (u) => r(u) + strand.thickness * taper(u) * pinch(u), shade(strand.color));
    }
  }

  // Break the foam lip into tapered brush marks, with the sharpest one at the blade head.
  for (let i = 0; i < 14; i++) {
    const root = Math.floor(tail * 14) / 14 + i / 14 + 0.024 * Math.sin(i * 5.2 + t * 13);
    const length = 0.036 + 0.028 * (0.5 + 0.5 * Math.cos(i * 7.9));
    const left = Math.max(tail, root), right = Math.min(head, root + length);
    const lip = (u) => bump(u, root, root + length) ** 0.63 * pinch(u);
    stroke(left, right, (u) => high(u) - lip(u) * 2.5,
      (u) => high(u) + lip(u) * 2.7, shade(i % 3 ? 6 : 7));
  }
  const blade = Math.max(tail, head - 0.18);
  const flash = 1 - smooth(CUT - 0.015, 0.80, t);
  const bladeWidth = (u) => 4.0 * bump(u, blade, head) * flash;
  ribbon(p, at, blade, head, (u) => high(u) - bladeWidth(u) * 0.75,
    (u) => high(u) + bladeWidth(u) * 0.45, C(8), flash);
  return { head, tail, high, pinch, shade, cracks, loss };
}

function makeStrands(seed) {
  return Array.from({ length: 28 }, (_, i) => {
    const r = rng(seed, i);
    return { root: r.next(), speed: r.range(0.14, 0.53), len: r.range(0.042, 0.26),
      lane: r.range(-0.62, 0.7), phase: r.range(0, TAU), thickness: r.range(0.85, 2.5),
      color: r.pick([1, 4, 4, 5, 5, 6]) };
  });
}

function makeCrests(seed) {
  return Array.from({ length: 16 }, (_, i) => {
    const r = rng(seed, 80, i);
    return { u: (i + r.range(0.14, 0.84)) / 16, reach: r.range(0.053, 0.091),
      height: r.range(5, 13) * (i % 4 === 1 ? 1.28 : 1), lag: r.range(0.04, 0.13) };
  });
}

function drawCrests(p, at, t, o, ring, crests) {
  const { head, tail, high, pinch, shade, cracks, loss } = ring;
  for (const crest of crests) {
    const root = crest.u;
    if (root - crest.reach * 0.35 < tail || root > head - 0.019) continue;
    if (cracks.some(([a, b]) => root > a - 0.03 && root < b + 0.03)) continue;
    const growth = smooth(0.019, crest.lag, head - root);
    const h = crest.height * growth * pinch(root) * o.width * (1 - loss * 0.85);
    if (h < 1.3) continue;
    const l = crest.reach, r = high(root) - 2.0;
    const pos = (du, dr) => at(root + l * du, r + dr * h);
    // The hooked tip curls back into a narrow trough; it isn't a radial spike.
    p.poly([pos(-0.86, -0.19), pos(-0.37, 0.06), pos(-0.02, 0.65),
      pos(0.29, 1.00), pos(0.47, 0.84), pos(0.58, 0.53), pos(0.40, 0.65),
      pos(0.19, 0.53), pos(0.07, 0.24), pos(0.44, 0.28), pos(0.38, -0.10),
      pos(-0.03, -0.35)], shade(4));
    p.poly([pos(-0.63, -0.05), pos(-0.30, 0.21), pos(-0.02, 0.71),
      pos(0.29, 1.00), pos(0.44, 0.85), pos(0.53, 0.63), pos(0.36, 0.79),
      pos(0.17, 0.65), pos(-0.02, 0.35), pos(-0.30, 0.07)], shade(7));
    if (h > 7 && crest.reach > 0.073) {
      const [x, y] = pos(0.37, 1.03 + 0.16 * Math.sin(t * 19 + root * TAU));
      p.circle(x, y, 1.3, shade(6));
    }
  }
}

function makeSpray(o) {
  return Array.from({ length: Math.round(104 * o.spray) }, (_, i) => {
    const r = rng(o.seed, 420, i);
    const scattering = i % 7 < 4;
    const born = scattering ? r.range(0.17, 0.67) : r.range(CUT - 0.028, 0.88);
    const at = wheel(born, o.travel);
    const u = scattering ? sweepHead(born) - r.range(0.012, 0.17) : r.range(0.93, 1.04);
    const [x, y] = at(u, r.range(4, 10) * o.width);
    const [tx, ty] = at(u + 0.01);
    const [bx, by] = at(u);
    const a = ANGLE + u * TAU - 0.18;
    const spread = r.range(24, 96);
    const tangent = r.range(7, 19);
    return { born, x, y, life: r.range(0.14, scattering ? 0.38 : 0.45), weight: r.next(),
      vx: scattering ? (tx - bx) * tangent + Math.cos(a) * spread + 18 : r.range(-70, 111),
      vy: scattering ? (ty - by) * tangent + Math.sin(a) * spread : r.range(-102, -13),
      gravity: r.range(58, 131) };
  });
}

function drawSpray(p, C, t, spray) {
  for (const s of spray) {
    const age = t - s.born, u = age / Math.min(s.life, 1.24 - s.born);
    if (u < 0 || u >= 1) continue;
    const x = s.x + s.vx * age * (1 - 0.28 * u), y = s.y + s.vy * age + s.gravity * age * age;
    const shine = Math.min(1, (1 - u) * 3.2), weight = s.weight * (1 - 0.72 * u);
    const length = 0.027 * weight;
    const dx = s.vx * length, dy = (s.vy + 2 * s.gravity * age) * length;
    if (weight > 0.38) {
      p.beam(x - dx * 1.4, y - dy * 1.4, x, y, 1.7 + weight, C(2), shine);
      p.beam(x - dx * 0.52, y - dy * 0.52, x, y, 0.8 + weight, C(weight > 0.66 ? 7 : 5), shine);
    } else {
      p.dot(x, y, C(u < 0.48 ? 6 : 3), shine);
    }
  }
}

function drawBreak(p, C, t, o) {
  const u = seg(t, CUT, 1.04);
  if (u <= 0 || u >= 1) return;
  const [cx, cy] = wheel(CUT, o.travel)(1.033, 7);
  for (let i = 0; i < 8; i++) {
    const r = rng(o.seed, 618, i);
    const age = seg(u, i % 4 * 0.04, 0.87 + 0.018 * i);
    if (age <= 0 || age >= 1) continue;
    const direction = i < 2 ? -1 : 1;
    const reach = r.range(17, 62) * direction, lift = r.range(12, 39);
    const x = cx + reach * ease.outQuad(age) * 0.69 + r.range(-6, 5);
    const y = cy - lift * Math.sin(Math.PI * age * 0.83) + r.range(-5, 5);
    const span = reach * Math.sin(Math.PI * age) * 0.64;
    const w = r.range(2.8, 6.3) * Math.sin(Math.PI * age);
    const trail = age > 0.68 ? 2 : age > 0.4 ? 1 : 0;
    p.poly([[x - span * 0.49, y + w], [x, y - w * 0.32],
      [x + span * 0.68, y - w * 1.8], [x + span * 0.45, y + w * 0.22],
      [x + span * 0.19, y + w]], C(4 - trail));
    p.poly([[x - span * 0.28, y + w * 0.56], [x + span * 0.68, y - w * 1.8],
      [x + span * 0.28, y + w * 0.05]], C((i % 3 === 1 ? 6 : 7) - trail));
  }
}

export function create(o) {
  const palette = fit(o.palette, PAL.length);
  const C = (i) => palette[i];
  const strands = makeStrands(o.seed), crests = makeCrests(o.seed), spray = makeSpray(o);
  return {
    update() {},
    draw(p, t) {
      const at = wheel(t, o.travel);
      const tension = bump(t, 0.026, START + 0.048);
      if (tension > 0) {
        const [x, y] = at(0);
        p.beam(x - 11 * tension, y + 4 * tension, x + 8 * tension, y - 3 * tension, 1.5, C(6), tension);
        p.dot(x, y, C(8), tension);
      }
      const ring = drawWheel(p, C, at, t, o, strands);
      if (ring) drawCrests(p, at, t, o, ring, crests);
      drawBreak(p, C, t, o);
      drawSpray(p, C, t, spray);
    },
  };
}
