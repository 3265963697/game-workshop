import { bolt, clamp, ease, hex, lerp, rng, seg, TAU } from "../../core/index.js";
import { elementNames, materialNames } from "../../lib/sound.mjs";

const FPS = 30;
const DASH_TIME = 3 / FPS;
const CHARGE_SOUND_START = 2 / FPS;
const AFTERGLOW = 0.55;
const STRIKE_Y = -37;
// Copper and gold around the blade, blue-violet on the smaller electrical branches.
const PALETTE = ["#472346", "#9c471d", "#f08a28", "#ffce45", "#fff098", "#fffbea", "#4d65dd", "#8adfff", "#d3f7ff"];

export const meta = {
  name: "Thunder Breathing · Thunderclap and Flash",
  desc: "A low, charged dash with a narrow lightning blade, a single contact flash and broken residual arcs.",
  tags: ["thunder", "slash", "dash", "one-shot"],
  size: [256, 144], origin: [57, 109], duration: 1.1, fps: FPS, loop: false,
  options: { palette: PALETTE, seed: 43, chargeFrames: 10, reach: 154, intensity: 1, soundMaterial: "arc", soundElement: "auto" },
  params: {
    palette: { type: "color[]", min: PALETTE.length, max: PALETTE.length, default: PALETTE },
    seed: { type: "int", min: 0, max: 2147483647, default: 43 },
    chargeFrames: { type: "int", min: 6, max: 13, default: 10 },
    reach: { type: "int", min: 100, max: 160, default: 154 },
    intensity: { type: "number", min: 0.55, max: 1.2, default: 1 },
    soundMaterial: { type: "string", enum: Object.keys(materialNames), labels: materialNames, default: "arc" },
    soundElement: { type: "string", enum: Object.keys(elementNames), labels: elementNames, default: "auto" },
  },
};

const route = [[0, -25], [0.07, -30], [0.16, -29], [0.22, -35], [0.35, -29], [0.48, -36],
  [0.54, -34], [0.63, -42], [0.76, -36], [0.85, -43], [0.94, -39], [1, STRIKE_Y]];

function pointOnSlash(u, reach) {
  const x = clamp(u);
  const index = route.findIndex(([end]) => end >= x);
  if (index <= 0) return [0, route[0][1]];
  const [a, y0] = route[index - 1], [b, y1] = route[index];
  return [x * reach, lerp(y0, y1, (x - a) / (b - a))];
}

const dashProgress = (age) => ease.outQuad(seg(age, 0, DASH_TIME));
const launchTime = (o) => o.chargeFrames / FPS;
const contactTime = (o) => launchTime(o) + DASH_TIME;

function chargePoint(time, charge, arc, phase) {
  const u = ease.inQuad(seg(time, 0, charge));
  const angle = (0.9 + time * 2.8 + arc * 0.36) * TAU + phase;
  const radius = lerp(27 - arc * 3.8, 8, u);
  return [Math.cos(angle) * radius, -17 + Math.sin(angle) * radius * 0.47 - arc * 2.2];
}

export function buildSound(o) {
  const charge = launchTime(o);
  return { material: o.soundMaterial, element: o.soundElement === "auto" ? "thunder" : o.soundElement, cues: [
    { t: CHARGE_SOUND_START, soundId: "electric-charge", gain: 0.48 * o.intensity,
      motion: (age) => age + CHARGE_SOUND_START < charge ? chargePoint(age + CHARGE_SOUND_START, charge, 0, 0) : null },
    { t: charge, soundId: "electric-dash", gain: 0.82 * o.intensity,
      motion: (age) => age <= DASH_TIME ? pointOnSlash(dashProgress(age), o.reach) : null },
    { t: contactTime(o), soundId: "electric-crack", gain: 0.86 * o.intensity,
      soundX: o.reach, amp: 3.9 * o.intensity, debris: 0.65 },
  ] };
}

const wakeBands = [
  { from: 0.004, to: 0.27, width: 2.15, hold: 0.33, bend: 0.9 },
  { from: 0.13, to: 0.56, width: 2.65, hold: 0.38, bend: -0.6 },
  { from: 0.39, to: 0.78, width: 2.5, hold: 0.46, bend: 0.5 },
  { from: 0.66, to: 1, width: 2.35, hold: AFTERGLOW, bend: -0.45 },
];
const wakeWisps = [
  { from: 0.028, to: 0.36, width: 0.76, bend: 12, hold: 0.33, slip: 18 },
  { from: 0.14, to: 0.39, width: 0.55, bend: -6, hold: 0.30, slip: 12 },
  { from: 0.31, to: 0.70, width: 0.87, bend: 10, hold: 0.43, slip: 13 },
  { from: 0.46, to: 0.79, width: 0.74, bend: -10, hold: 0.40, slip: 10 },
  { from: 0.63, to: 0.92, width: 0.55, bend: 6, hold: 0.38, slip: 8 },
];

function wakePoint(u, reach, drift) {
  const [x, center] = pointOnSlash(u, reach);
  const [, left] = pointOnSlash(u - 0.018, reach);
  const [, right] = pointOnSlash(u + 0.018, reach);
  const curl = Math.sin(Math.PI * u) * (Math.sin(26 * u + drift) * 1.35 + Math.sin(12 * u - drift) * 1.1);
  return [x, center * 0.64 + (left + right) * 0.18 + curl];
}

// Each cross-section follows the local curve. Zero-width ends form points without adding caps.
function ribbon(p, points, color, alpha, scale = 1, offset = 0) {
  if (points.length < 2 || alpha < 0.025) return;
  const upper = [], lower = [];
  for (let i = 0; i < points.length; i++) {
    const [x, y, width] = points[i];
    const prev = points[Math.max(i - 1, 0)], next = points[Math.min(i + 1, points.length - 1)];
    const dx = next[0] - prev[0], dy = next[1] - prev[1], length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length, ny = dx / length;
    const first = width * (offset - scale), second = width * (offset + scale);
    upper.push([x + nx * first, y + ny * first]);
    lower.push([x + nx * second, y + ny * second]);
  }
  p.poly([...upper, ...lower.reverse()], color, alpha);
}

function makeFilaments(o) {
  const roots = [0.045, 0.12, 0.205, 0.33, 0.40, 0.485, 0.57, 0.665, 0.76, 0.84];
  return roots.map((root, i) => {
    const random = rng(o.seed, 42, i);
    const u = root + random.range(-0.012, 0.012);
    const side = i % 2 === 0 ? -1 : 1;
    const reach = side * (i % 3 === 1 ? random.range(15, 24) : random.range(7, 16));
    const trail = random.range(-27, 9);
    const curl = random.range(4, 10);
    const points = Array.from({ length: 9 }, (_, j) => {
      const v = j / 8;
      return [trail * v + curl * Math.sin(Math.PI * v),
        reach * ease.inQuad(v) + side * Math.sin(v * 8.8) * (1 + v * 1.7)];
    });
    const fork = i % 3 === 1 ? null : { from: 3 + i % 2, x: random.range(-11, 9), y: side * random.range(4, 9) };
    return { u, end: random.range(0.23, 0.47), width: random.range(0.74, 1.48), cool: i % 4 !== 0, points, fork };
  });
}

function makeSparks(o) {
  return Array.from({ length: 39 }, (_, i) => {
    const random = rng(o.seed, 82, i);
    const launch = i < 11;
    const u = launch ? random.range(0, 0.18) : random.range(0.28, 1);
    const [x, y] = pointOnSlash(u, o.reach);
    return { x, y: y + random.range(-8, 6), wait: launch ? u * DASH_TIME : DASH_TIME + random.range(0, 0.12),
      life: random.range(0.15, 0.46), vx: random.range(-38, u > 0.8 ? 55 : 34),
      vy: random.range(-80, 28), size: i % 6 ? 1 : 2, cool: i % 4 === 0 };
  });
}

function flashAlong(p, color, x0, y0, x1, y1, radius, power) {
  const dx = x1 - x0, dy = y1 - y0, span = dx * dx + dy * dy || 1;
  p.shade(Math.min(x0, x1) - radius, Math.min(y0, y1) - radius,
    Math.max(x0, x1) + radius, Math.max(y0, y1) + radius, (x, y, pixel) => {
      const u = clamp(((x - x0) * dx + (y - y0) * dy) / span);
      const distance = Math.hypot(x - x0 - dx * u, y - y0 - dy * u) / radius;
      const intensity = distance < 0.32 ? 0.84 : distance < 0.61 ? 0.38 : 0.16;
      if (distance < 1) { pixel.l = color; pixel.k = intensity * power; }
    });
}

function paintCharge(p, c, t, charge, intensity) {
  const u = seg(t, 0, charge);
  const gain = (0.12 + 0.36 * Math.sqrt(u) + 0.52 * ease.inQuad(u)) * intensity;
  for (let arc = 0; arc < 5; arc++) {
    const pts = Array.from({ length: 6 }, (_, i) => chargePoint(t, charge, arc, i * 0.28));
    for (let j = 1; j < pts.length; j++) pts[j][1] += (j % 2 ? 2 : -1) * u;
    p.polyline(pts, c[arc % 2 ? 6 : 7], gain * 0.94);
    if (u > 0.45) p.line(...pts[1], ...pts[2], c[8], gain * 0.82);
    p.dot(...pts[2], c[8], gain);
  }
  const radius = lerp(14, 6, u);
  flashAlong(p, c[6], -18, -4, 12, -8, 9, gain * 0.30);
  p.polyline([[-radius - 10, -3], [-radius, -6], [-5, -3], [2, -9], [radius + 3, -4], [radius + 10, -6]], c[7], gain);
  p.polyline([[-17, -10], [-11, -15], [-6, -13], [0, -21], [6, -17], [13, -24]], c[4], gain);
  p.line(-5, -15, 4, -20, c[5], gain * 0.93);
}

function wakeRibbon(band, end, reach, drift, thickness) {
  const steps = Math.max(3, Math.ceil((end - band.from) * reach / 2.5));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const v = i / steps;
    const u = lerp(band.from, end, v);
    const [x, y] = wakePoint(u, reach, drift);
    const flare = Math.pow(Math.sin(Math.PI * v), 0.72);
    const veins = 0.76 + 0.28 * Math.sin(u * 34 + drift) + 0.13 * Math.sin(u * 71 - drift * 0.5);
    return [x - (band.slip ?? 0) * ((1 - v) ** 1.4), y + flare * band.bend, thickness * flare * veins];
  });
}

function paintWake(p, c, o, age, progress) {
  const drift = age * 5.4;
  const gain = Math.min(1, o.intensity);
  for (const wisp of wakeWisps) {
    const end = Math.min(progress, wisp.to);
    if (end <= wisp.from || age >= wisp.hold) continue;
    const alive = 1 - ease.inQuad(seg(age, 0.11, wisp.hold));
    const points = wakeRibbon(wisp, end, o.reach, drift, wisp.width * alive);
    ribbon(p, points, c[6], gain * alive * 0.70, 1.7, 0.35);
    ribbon(p, points, c[7], gain * alive * 0.80);
  }
  for (const band of wakeBands) {
    const end = Math.min(progress, band.to);
    if (end <= band.from || age >= band.hold) continue;
    const alive = 1 - ease.inQuad(seg(age, DASH_TIME + 0.028, band.hold));
    const points = wakeRibbon(band, end, o.reach, drift, band.width * (0.28 + alive * 0.91));
    // Overlapping soft discs give the wake a halo as its solid core thins out.
    for (let i = 1; i < points.length - 1; i += 2) {
      const [x, y, width] = points[i];
      const opacity = gain * alive * Math.min(1, width) * 0.18;
      p.disc(x, y, 2 + width * 2.6, c[7], distance => opacity * (1 - distance) ** 2);
    }
    ribbon(p, points, c[6], gain * alive * 0.37, 2.2, 0.37);
    ribbon(p, points, c[2], gain * alive * 0.81, 1.38, 0.16);
    ribbon(p, points, c[3], gain * alive);
    ribbon(p, points, alive > 0.56 ? c[5] : c[4], gain * alive, 0.49, -0.19);
  }
}

function paintFilament(p, c, o, arc, age, progress) {
  if (arc.u > progress || age >= arc.end) return;
  const life = 1 - seg(age, DASH_TIME * 0.95, arc.end);
  const alpha = Math.min(1, life * o.intensity);
  const [x, y] = wakePoint(arc.u, o.reach, age * 5.4);
  const stretch = 0.88 + age * 0.64;
  const points = arc.points.map(([dx, dy], i) => {
    const v = i / (arc.points.length - 1);
    const width = arc.width * (1 - v) ** 0.91 * (0.55 + life * 0.45);
    return [x + dx + Math.sin(v * 4 + age * 11) * v * 2.4, y + dy * stretch, width];
  });
  ribbon(p, points, c[arc.cool ? 6 : 2], alpha * 0.76, 1.78, 0.30);
  ribbon(p, points, c[arc.cool ? 7 : 3], alpha * 0.93, 1.04);
  ribbon(p, points, c[arc.cool ? 8 : 4], alpha * 0.80, 0.52, -0.22);
  if (arc.fork) {
    const { from, x: dx, y: dy } = arc.fork;
    const [ax, ay] = points[from];
    const fork = [[ax, ay, 0.66], [ax + dx * 0.4 - 1.6, ay + dy * 0.22, 0.59],
      [ax + dx * 0.74, ay + dy * 0.59, 0.36], [ax + dx, ay + dy, 0]];
    ribbon(p, fork, c[arc.cool ? 7 : 3], alpha * 0.66);
  }
}

function paintBladeHead(p, c, o, age, progress) {
  if (age >= DASH_TIME + 0.06) return;
  const [x, y] = pointOnSlash(progress, o.reach);
  const alpha = 1 - seg(age, DASH_TIME + 0.018, DASH_TIME + 0.06);
  const length = Math.min(76, 21 + progress * 57);
  flashAlong(p, c[3], x - 34, y + 4, x + 7, y - 2, 7, alpha * 0.58 * o.intensity);
  p.poly([[x - length, y + 13], [x - 29, y - 4], [x + 13, y - 7], [x - 7, y + 6]], c[2], alpha);
  p.poly([[x - length + 5, y + 10], [x - 24, y - 2], [x + 13, y - 7], [x - 8, y + 3]], c[4], alpha);
  p.poly([[x - length + 14, y + 7], [x - 19, y - 1], [x + 12, y - 7], [x - 8, y + 2]], c[5], alpha);
  p.line(x - length - 6, y + 13, x - 4, y + 8, c[7], alpha * 0.9);
}

function paintLaunch(p, c, age, intensity) {
  if (age >= 0.16) return;
  const u = seg(age, 0, 0.16);
  const strength = Math.min(1, (1 - ease.outQuad(u)) * intensity);
  const spread = lerp(22, 41, ease.outQuad(u));
  const slip = [[-spread, 2, 0], [-spread * 0.73, -2, 0.66], [-16, -3, 0.8], [-5, -8, 1.9],
    [0, -12, 1.2], [8, -11, 0.78], [15, -8, 0]];
  ribbon(p, slip, c[2], strength * 0.64, 1.8, 0.75);
  ribbon(p, slip, c[4], strength, 0.88);
  const recoil = [[-24 - 12 * u, -9, 0], [-20, -13, 0.53], [-15, -13, 0.89],
    [-8, -19, 1.1], [-5, -23, 0.68], [1, -24, 0]];
  ribbon(p, recoil, c[6], strength * 0.85, 1.42, 0.7);
  ribbon(p, recoil, c[7], strength, 0.81);
}

function paintContact(p, c, o, time, crown) {
  if (time < -1e-9 || time > 0.52) return;
  const x = o.reach, y = STRIKE_Y;
  const u = seg(time, 0, 0.52);
  const flash = (1 - ease.outQuad(seg(time, 0, 0.13))) * o.intensity;
  const ground = Math.min(1, (1 - u) * o.intensity);
  const radius = lerp(6, 30, ease.outQuad(u));
  p.ellipse(x - 7, -1, radius, 3, c[1], 0.39 * ground);
  p.polyline([[x - radius - 9, -1], [x - 10, -4], [x - 2, -2], [x + 12, -8], [x + radius, -5]], c[3], ground * 0.54);
  flashAlong(p, c[3], x - 23, y + 6, x + 18, y - 8, 12, flash * 0.46);
  flashAlong(p, c[7], x - 7, y + 21, x + 7, y - 24, 6.5, ground * 0.24);
  const span = 26 * Math.min(1, flash);
  p.poly([[x - span - 10, y + 10], [x - 4, y - 3], [x + 12, y - span], [x + 5, y + 2],
    [x + span, y + 7], [x + 1, y + 7], [x - 5, y + span], [x - 5, y + 8]], c[3], flash);
  p.beam(x - span - 11, y + 8, x + Math.min(28, span + 9), y - 3, 3.4, c[5], flash);
  p.beam(x - 6, y + span, x + 11, y - span, 2.5, c[5], flash);
  for (const item of crown) {
    p.polyline(item, c[6], ground);
    p.polyline(item.slice(0, item.length - 1), c[7], ground * (0.85 - u * 0.50));
  }
}

export function create(o) {
  const c = o.palette.map(hex);
  const charge = launchTime(o);
  const filaments = makeFilaments(o);
  const sparks = makeSparks(o);
  const crown = [[-34, -21], [-10, -39], [16, -27], [24, 3], [-13, 35], [17, 29]].map(([x, y], i) => (
    bolt(rng(o.seed, 93, i), o.reach, STRIKE_Y, o.reach + x, STRIKE_Y + y, { jag: 0.37, depth: 3 })
  ));
  return { draw(p, t) {
    if (t < charge) {
      paintCharge(p, c, t, charge, o.intensity);
      return;
    }
    const age = t - charge;
    const progress = dashProgress(age);
    paintLaunch(p, c, age, o.intensity);
    paintWake(p, c, o, age, progress);
    for (const arc of filaments) paintFilament(p, c, o, arc, age, progress);
    paintBladeHead(p, c, o, age, progress);
    paintContact(p, c, o, t - contactTime(o), crown);
    for (const spark of sparks) {
      const dt = age - spark.wait;
      if (dt < 0 || dt >= spark.life) continue;
      const life = 1 - dt / spark.life;
      const x = spark.x + spark.vx * dt;
      const y = spark.y + spark.vy * dt + 85 * dt * dt;
      const alpha = Math.min(1, life * o.intensity);
      p.line(x - spark.vx * 0.037 * life, y - spark.vy * 0.018, x, y, c[spark.cool ? 7 : 3], alpha);
      p.dot(x, y, c[spark.cool ? 8 : 5], alpha);
      if (spark.size === 2) p.dot(x + 1, y, c[4], alpha);
    }
  } };
}
