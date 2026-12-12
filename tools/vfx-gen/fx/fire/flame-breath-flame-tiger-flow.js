import { fit } from "../../core/color.js";
import { clamp, ease, lerp, rng, seg, smooth } from "../../core/math.js";

const PALETTE = ["#39101d", "#691623", "#982023", "#c72a21", "#eb3a1c", "#ff5219",
  "#ff721b", "#ff9b28", "#ffc145", "#ffe170", "#fff2ab", "#fff9de"];
const ARC = 0.065, FORM = 0.27, HIT = 0.76, END = 1.50;
const HIT_X = 190, HIT_Y = -75;

export const meta = {
  name: "炎之呼吸 · 伍之型 炎虎（流焰版）",
  desc: "白热刀线卷成虎形，同一股火流穿过眉骨、前爪与后鬃，随前扑拉开成散焰。",
  tags: ["fire", "slash", "tiger", "anime"],
  size: [384, 216], origin: [124, 174], fps: 30, duration: END, loop: false,
  options: { palette: PALETTE, seed: 52, intensity: 1, embers: 1 },
  params: {
    palette: { type: "color[]", min: PALETTE.length, default: PALETTE },
    seed: { type: "int", min: 0, max: 2147483647, default: 52 },
    intensity: { type: "number", min: 0.8, max: 1.2, default: 1 },
    embers: { type: "number", min: 0.25, max: 1.25, default: 1 },
  },
};

function spline(knots, closed, steps = 5) {
  const count = knots.length, at = (i) => knots[closed ? (i + count) % count : clamp(i, 0, count - 1)];
  const out = [];
  for (let i = 0; i < count - (closed ? 0 : 1); i++) {
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      out.push(b.map((v, k) => {
        const m = (c[k] - a[k]) * 0.5, n = (d[k] - v) * 0.5;
        return v + t * (m + t * (3 * (c[k] - v) - 2 * m - n
          + t * (2 * (v - c[k]) + m + n)));
      }));
    }
  }
  out.push(closed ? out[0] : at(count - 1));
  return out;
}

// Spine, brow, cheek and paws are continuations of the same ribbons that draw the opening cut.
// Each knot is [x, y, half-width] in the tiger's moving reference frame.
const SPINES = [
  [[-137,-45,0],[-113,-40,5],[-83,-56,8],[-58,-64,9],[-34,-52,12],[-16,-35,11],[1,-31,6]],
  [[-155,-16,0],[-123,-16,7],[-88,-45,12],[-56,-44,16],[-27,-30,17],[5,-24,11],[33,-15,4]],
  [[-158,17,0],[-128,3,7],[-98,-1,13],[-69,-17,16],[-37,-15,22],[-10,-3,20],[31,1,11],[53,5,3]],
  [[-156,46,0],[-128,32,7],[-103,22,9],[-71,22,16],[-40,12,17],[-10,14,18],[28,22,9]],
  [[-139,65,0],[-113,55,6],[-85,46,10],[-53,47,10],[-31,37,13],[-7,36,10],[14,43,4]],
  [[-117,73,0],[-94,63,4],[-63,64,6],[-42,54,8],[-22,52,11],[2,56,9],[25,53,7],[38,54,4],[42,56,1]],
  [[-98,47,0],[-73,39,4],[-50,40,8],[-25,27,11],[1,26,7],[21,34,5],[39,35,5],[48,37,1]],
].map((knots) => spline(knots, false));

function outline(knots) {
  const path = spline(knots, true, 3);
  return path.slice(0, -1).map(([x, y], i) => {
    const dx = path[i + 1][0] - x, dy = path[i + 1][1] - y;
    return { x, y, dx, dy, inv: 1 / Math.max(0.01, dx * dx + dy * dy) };
  });
}

const FACE = outline([
  [-52,23],[-42,-2],[-34,-22],[-26,-30],[-30,-41],[-26,-51],[-17,-54],[-10,-50],[-7,-40],
  [6,-38],[21,-37],[32,-32],[39,-23],[42,-16],[50,-12],[62,-10],[66,-4],[64,4],
  [57,9],[44,11],[33,18],[19,26],[1,35],[-22,34],[-38,31],
]);
const JAW = outline([
  [-17,13],[4,12],[21,15],[35,20],[45,24],[54,23],[58,26],[54,31],[43,35],[26,37],[4,32],[-11,26],
]);
const BITE = outline([
  [19,14],[30,10],[44,9],[55,6],[69,4],[75,13],[70,24],[58,25],[46,24],[34,22],[25,19],
]);
const EYE = outline([[12,-20],[20,-20],[29,-18],[36,-18],[29,-14],[21,-14]]);
const BROW = outline([[-11,-28],[1,-29],[17,-25],[35,-20],[25,-20],[13,-22],[1,-23]]);
const EAR = outline([[-25,-42],[-22,-48],[-17,-49],[-12,-44],[-11,-38],[-18,-40]]);
const NOSE = outline([[53,-8],[59,-10],[65,-7],[66,-1],[62,2],[55,-1]]);
const FANG = outline([[55,7],[49,8],[49,14],[47,21],[52,18],[57,7]]);
const STRIPES = [
  outline([[-24,-30],[-12,-32],[0,-32],[12,-29],[2,-28],[-11,-27],[-16,-23],[-11,-20],[-25,-23],[-32,-24]]),
  outline([[-41,-9],[-30,-12],[-21,-16],[-10,-13],[-17,-10],[-24,-5],[-13,-4],[-32,-2],[-44,-5]]),
  outline([[-42,14],[-24,9],[-13,4],[1,4],[-7,9],[-21,14],[-26,20],[-34,19]]),
];

function signed(shape, px, py) {
  let inside = false, best = Infinity;
  for (const { x, y, dx, dy, inv } of shape) {
    const a = px - x, b = py - y, k = clamp((a * dx + b * dy) * inv);
    const ex = a - k * dx, ey = b - k * dy;
    best = Math.min(best, ex * ex + ey * ey);
    if ((b < 0) !== (b < dy) && a < dx * b / dy) inside = !inside;
  }
  return (inside ? 1 : -1) * Math.sqrt(best);
}

function union(a, b, k) {
  const h = Math.max(0, k - Math.abs(a - b));
  return Math.max(a, b) + h * h / (4 * k);
}

function jetPose(t) {
  const run = seg(t, FORM, HIT);
  const press = smooth(0.58, HIT, t);
  const fracture = smooth(HIT, 1.02, t);
  return {
    x: 31 + 94 * (0.22 * ease.outQuad(run) + 0.78 * ease.inQuad(run)) + 13 * fracture,
    y: -84 - 10 * Math.sin(Math.PI * run) + 13 * press + 6 * fracture,
    sx: lerp(0.61, 1.04, smooth(FORM, 0.49, t)) * (1 + 0.04 * press + 0.16 * fracture),
    sy: lerp(0.45, 1, smooth(FORM, 0.49, t)) * (1 - 0.08 * press - 0.30 * fracture),
    jaw: 14 * smooth(0.38, HIT, t),
    fracture,
  };
}

function cutPoint(q, lane, head) {
  const a = lerp(2.05, 5.82, 0.05 + 0.95 * head * q);
  return [-18 + (70 + lane) * Math.cos(a), -55 + (50 + lane) * Math.sin(a)];
}

function fireSpine(shape, lane, t, pose, power) {
  const head = ease.outQuad(seg(t, ARC, 0.35)), start = smooth(ARC, 0.15, t);
  const drift = (lane - 2.5) * 2.5, wake = pose.fracture;
  const shrink = 1 - 0.81 * smooth(0.94, 1.27, t);
  return shape.map(([u, v, w], n) => {
    const q = n / (shape.length - 1);
    // The nose end straightens first. The rear still traces the swing while it unwraps.
    const grain = smooth(0.29 - 0.055 * q, 0.49 - 0.085 * q, t);
    const fringe = Math.abs(lane - 2);
    const [kx, ky] = cutPoint(lerp(0.021 * fringe, 1 - 0.018 * fringe, q), drift, head);
    const peel = 1 - smooth(-135, -14, u);
    const wave = Math.sin(u * 0.072 + t * 29 + lane * 0.91)
      + 0.28 * Math.sin(u * 0.163 + t * 43 - lane * 0.77);
    const x = pose.x + (u + wake * (v * 0.45 + 27 * (q - 0.4))) * pose.sx;
    const y = pose.y + (v + wave * (0.95 + 4.4 * peel) + (lane - 3) * 10 * wake * (0.45 + q)) * pose.sy;
    const slashWidth = start * (0.28 + 5.8 * Math.sin(Math.PI * q) ** 0.79 * (1 - fringe * 0.15));
    const pinch = smooth(0.33, 0.85, Math.sin(q * 10.5 + lane * 1.7 + 12 * t));
    const lift = (1 + (0.11 * wave) * peel) * (1 - 0.90 * wake * pinch);
    return [lerp(kx, x, grain), lerp(ky, y, grain),
      Math.max(0, lerp(slashWidth, w * pose.sy * lift, grain) * power * (1 - 0.59 * wake) * shrink)];
  });
}

// A single surface is shaded from accumulated ribbons. Scratch holds the closest
// segment per ribbon, so adding curve samples cannot brighten its seams.
function rasterRibbon(p, pts, body, core, scratch, heat) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  scratch.fill(0);
  for (let j = 1; j < pts.length; j++) {
    const [ax, ay, aw] = pts[j - 1], [bx, by, bw] = pts[j];
    const pad = Math.max(aw, bw), dx = bx - ax, dy = by - ay;
    if (pad < 0.5) continue;
    const inv = 1 / Math.max(0.01, dx * dx + dy * dy);
    const l = Math.min(ax, bx) - pad, r = Math.max(ax, bx) + pad;
    const top = Math.min(ay, by) - pad, bot = Math.max(ay, by) + pad;
    x0 = Math.min(x0, l); x1 = Math.max(x1, r); y0 = Math.min(y0, top); y1 = Math.max(y1, bot);
    p.each(l, top, r, bot, (x, y, sx, sy) => {
      const a = x - ax, b = y - ay, k = clamp((a * dx + b * dy) * inv);
      const w = lerp(aw, bw, k), ex = a - k * dx, ey = b - k * dy;
      const ds = ex * ex + ey * ey;
      if (ds >= w * w) return;
      const i = (sy - p.oy) * p.w + sx - p.ox;
      scratch[i] = Math.max(scratch[i], 1 - Math.sqrt(ds) / w);
    });
  }
  if (!Number.isFinite(x0)) return;
  p.each(x0, y0, x1, y1, (_x, _y, sx, sy) => {
    const i = (sy - p.oy) * p.w + sx - p.ox, d = scratch[i];
    if (d <= 0) return;
    body[i] = union(body[i], d, 0.23);
    core[i] = Math.max(core[i], d * heat);
  });
}

function fractureSpines(t, seed) {
  return Array.from({ length: 6 }, (_, i) => {
    const r = rng(seed, 92, i), u = seg(t, HIT + i * 0.009, 1.24 + r.range(-0.06, 0.06));
    if (u <= 0 || u >= 1) return null;
    const angle = [-2.80, -2.32, -1.24, -0.38, 0.55, 1.93][i];
    const reach = r.range(34, 66) * ease.outCubic(u);
    const dx = Math.cos(angle) * reach, dy = Math.sin(angle) * reach;
    const w = r.range(3.2, 8) * (1 - u) * smooth(0, 0.17, u);
    return spline([
      [HIT_X - 19 + dx * 0.35, HIT_Y + dy * 0.42 + 8, 0],
      [HIT_X - 11 + dx * 0.60, HIT_Y + dy * 0.71 + 3, w * 0.60],
      [HIT_X - 6 + dx * 0.83 - dy * 0.14, HIT_Y + dy * 0.88 + dx * 0.14, w],
      [HIT_X - 6 + dx, HIT_Y + dy, 0.2],
    ], false, 4);
  });
}

function markHeat(x, y) {
  let cooler = 0;
  if (x < 15 && x > -47 && y < 24 && y > -36) {
    for (const mark of STRIPES) cooler = Math.max(cooler, smooth(-3.5, 1.2, signed(mark, x, y)) * 0.39);
  }
  if (x > -15 && x < 38 && y > -32 && y < -17) cooler = Math.max(cooler, 0.51 * smooth(-1.4, 1.4, signed(BROW, x, y)));
  if (x > -32 && x < -7 && y < -35) cooler = Math.max(cooler, 0.56 * smooth(-1, 1.7, signed(EAR, x, y)));
  if (x > 46 && y > -13 && y < 4) cooler = Math.max(cooler, 0.66 * smooth(-1.4, 1.1, signed(NOSE, x, y)));
  let white = 0;
  if (x > 8 && x < 39 && y > -25 && y < -10) {
    const eye = signed(EYE, x, y);
    cooler = Math.max(cooler, 0.76 * smooth(-2.3, -0.3, eye));
    const pupil = smooth(0.65, 2.6, Math.abs(x - 26.5));
    white = smooth(0, 1.1, eye) * pupil;
  }
  return [cooler, white];
}

function paint(p, colors, t, o, pose, body, core, seedPhase) {
  const faceIn = smooth(0.287, 0.46, t), split = pose.fracture;
  const faceOut = smooth(0.81, 1.075, t);
  const detail = smooth(0.35, 0.49, t) * (1 - faceOut);
  const cooling = smooth(0.78, 1.27, t);
  const snap = smooth(0.715, HIT, t) * (1 - smooth(HIT, 0.87, t));
  p.each(-155, -205, 275, 49, (x, y, sx, sy) => {
    const i = (sy - p.oy) * p.w + sx - p.ox;
    let d = body[i], hot = core[i];
    const lx = (x - pose.x) / pose.sx, ly = (y - pose.y) / pose.sy;
    const px = lx + 0.9 * Math.sin(ly * 0.20 + t * 23);
    const py = ly + 1.4 * Math.sin(lx * 0.15 + t * 19);
    let face = 0, bite = -5, tooth = 0;
    if (faceIn > 0 && faceOut < 1 && px > -58 && px < 75 && py > -58 && py < 56) {
      const jaw = pose.jaw * smooth(-1, 48, px);
      const crown = signed(FACE, px, py);
      const chin = signed(JAW, px, py - jaw);
      face = clamp((union(crown, chin, 7) + 2.2) / 20, 0, 0.94) * faceIn * (1 - faceOut);
      if (face > 0) {
        d = union(d, face, 0.25);
        hot = union(hot, face * 0.75, 0.27);
      }
      if (px > 15 && py > 3 && py < 29 + jaw) {
        bite = signed(BITE, px, py - pose.jaw * 0.51) + jaw * 0.34;
        if (px > 44 && px < 59 && py < 23) tooth = detail * smooth(-0.4, 0.9, signed(FANG, px, py));
        d = Math.max(d * (1 - 0.91 * smooth(-0.4, 2.3, bite) * detail), tooth * 0.56);
      }
    }
    if (d < 0.09) return;
    // These coordinates travel through both the face and the wake, pulling the
    // hot contours backwards into the same sheared, moving flame grain.
    const phase = (x - pose.x) * 0.071 + t * 29 + seedPhase;
    const flow = ly + 5.2 * Math.sin(lx * 0.061 + 0.29 * phase) + 2.7 * Math.sin(phase);
    const streak = 0.65 * Math.sin(flow * 0.32 + phase * 0.48)
      + 0.35 * Math.sin(flow * 0.56 - phase * 0.81);
    const cells = Math.sin(lx * 0.107 + ly * 0.17 + t * 12) * Math.sin(ly * 0.167 - lx * 0.040 - t * 17);
    const erosion = 0.105 + 0.045 * streak + split * (0.085 + 0.23 * cells)
      + 0.71 * cooling + face * split * (0.38 + 0.56 * smooth(-28, 53, lx));
    if (d <= erosion) return;

    let cooler = 0, white = 0;
    if (face > 0 && detail > 0) {
      [cooler, white] = markHeat(px, py);
      cooler *= detail;
      white *= detail;
    }
    const bodyHeat = 0.23 + 0.33 * smooth(erosion, erosion + 0.49, d) + 0.17 * hot;
    const edge = smooth(erosion, erosion + 0.26, d);
    const front = smooth(23, 56, lx) * (1 - smooth(12, 22, Math.abs(ly - 3)));
    const arcCore = (1 - smooth(0.31, 0.46, t)) * 0.16 * hot;
    const crest = 0.115 * streak + 0.14 * Math.max(0, streak) ** 3;
    const h = bodyHeat + edge * (crest + 0.044 * cells + 0.085 * (o.intensity - 1)) + arcCore
      + 0.18 * snap * front - 0.39 * cooling - cooler - 0.13 * smooth(-1.5, 3, bite) * detail;
    const band = Math.floor(clamp(Math.max(h, white * 1.11, tooth * 0.97)) * (colors.length - 0.001));
    p.put(sx, sy, colors[band]);
  });
}

function makeEmbers(o) {
  const motes = [];
  const add = (n, key, make) => {
    for (let i = 0; i < Math.round(n * o.embers); i++) {
      motes.push(make(rng(o.seed, key, i)));
    }
  };
  add(24, 19, r => {
    const t = r.range(0.14, 0.38), u = r.range(0.55, 0.99);
    const [x, y] = cutPoint(u, r.range(-2, 8), ease.outQuad(seg(t, ARC, 0.35)));
    return [x, y, t, r.range(0.12, 0.28), r.range(-54, 11), r.range(-51, 9), r.range(0.6, 1.5)];
  });
  add(29, 27, r => {
    const t = r.range(0.42, 0.79), pose = jetPose(t), k = r.int(0, SPINES.length - 1);
    const path = SPINES[k], [x, y, w] = path[r.int(3, 14)];
    return [pose.x + x * pose.sx, pose.y + (y + r.range(-1, 1) * w) * pose.sy,
      t, r.range(0.15, 0.39), r.range(-102, -27), r.range(-35, 21), r.range(0.56, 1.65)];
  });
  add(55, 35, r => {
    const angle = r.range(-2.9, 3.2), speed = r.range(40, 137), dy = Math.sin(angle);
    return [HIT_X + r.range(-39, 10), HIT_Y + r.range(-15, 18), r.range(HIT, 0.96), r.range(0.23, 0.53),
      Math.cos(angle) * speed - 21, dy * speed * 0.77 - 13, r.range(0.55, 2.05)];
  });
  return motes;
}

function paintEmbers(p, colors, t, motes) {
  for (const [x0, y0, born, life, vx, vy, r] of motes) {
    const age = t - born, u = age / life;
    if (u <= 0 || u >= 1) continue;
    const d = age * (1 - u * 0.35), x = x0 + vx * d, y = y0 + vy * d + 47 * age * age;
    const warm = 1 - u, s = r * (0.35 + warm * 0.65);
    const hot = Math.floor(1 + warm * 8);
    p.beam(x - vx * s * 0.029, y - (vy + age * 94) * s * 0.029,
      x, y, Math.max(0.87, s * 1.02), colors[hot]);
    if (s >= 1.13) p.dot(x, y, colors[Math.min(11, hot + 2)]);
  }
}

export function create(o) {
  const colors = fit(o.palette, PALETTE.length), motes = makeEmbers(o);
  const seedPhase = rng(o.seed, 4).range(-1.2, 1.2);
  let body, core, scratch;
  return {
    update() {},
    draw(p, t) {
      if (t < ARC) return;
      const pose = jetPose(t);
      if (t < 1.28) {
        if (body?.length !== p.w * p.h) {
          body = new Float32Array(p.w * p.h);
          core = new Float32Array(body.length);
          scratch = new Float32Array(body.length);
        } else {
          body.fill(0);
          core.fill(0);
        }
        const heat = 1 - 0.55 * smooth(HIT, 1.12, t);
        SPINES.forEach((spine, lane) => rasterRibbon(p, fireSpine(spine, lane, t, pose, o.intensity),
          body, core, scratch, (lane === 2 ? 1 : 0.80) * heat));
        if (t > HIT) for (const spine of fractureSpines(t, o.seed)) {
          if (spine) rasterRibbon(p, spine, body, core, scratch, heat);
        }
        paint(p, colors, t, o, pose, body, core, seedPhase);
      }
      paintEmbers(p, colors, t, motes);
    },
  };
}
