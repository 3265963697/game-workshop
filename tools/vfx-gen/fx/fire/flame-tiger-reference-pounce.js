import { fit } from "../../core/color.js";
import { bump, clamp, ease, lerp, rng, seg, smooth } from "../../core/math.js";
import { flameRibbon, flameSweep } from "../../lib/flame-ribbon.js";
import { drawReferenceTiger, landmarks, palette, tigerPoint } from "./flame-tiger-reference-art.js";
import { articulatedPose, HIT } from "./flame-tiger-reference-motion.js";

const FPS = 30, END = 42;
const defaults = { palette, seed: 74, reach: 84, hitStop: 2, clawFlex: 1, biteFlex: 1, tailFlex: 1,
  intensity: 1, embers: 1, impactStyle: "claws" };
const flex = { type: "number", min: 0, max: 1.25, default: 1 };
const stage = [360, 176], origin = [43, 133];
const arc = flameSweep({ x: 36, y: -37, rx: 49, ry: 25, tilt: -0.35, from: 2.5, to: 6.12 });
const heatSlots = [5, 8, 14, 17, 21, 23, 24, 25, 27, 31];

export const meta = {
  name: "炎虎 · 原像素扑击",
  desc: "分开绘制并驱动四肢、脊背和咬合。炎虎蹬地收腿，探爪先触地，再压肩收身散成火焰。",
  size: stage, origin, fps: FPS, duration: END / FPS, loop: false,
  tags: ["fire", "tiger", "pounce", "pixel"],
  options: defaults,
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 0, max: 2147483647, default: defaults.seed },
    reach: { type: "int", min: 52, max: 112, default: defaults.reach },
    hitStop: { type: "int", min: 0, max: 4, default: defaults.hitStop },
    clawFlex: flex,
    biteFlex: flex,
    tailFlex: flex,
    intensity: { type: "number", min: 0, max: 1.35, default: defaults.intensity },
    embers: { type: "number", min: 0, max: 1.5, default: defaults.embers },
    impactStyle: { type: "string", enum: ["claws", "wave", "none"], default: defaults.impactStyle },
  },
};

function flameTip(p, C, x, y, length, lift, width, heat) {
  if (length < 3 || width < 0.6) return;
  const a = [x, y], b = [x - length * 0.41, y - lift * 0.42];
  const c = [x - length, y - lift], d = [x - length * 0.69, y - lift * 0.24];
  p.poly([[x + 3, y + width], [x - length * 0.26, y + width * 0.55], d, c,
    [x - length * 0.74, y - lift * 0.54], b, [x - length * 0.2, y - width], a], C(heat > 0.62 ? 4 : 2));
  p.poly([[x, y + 1], b, [x - length * 0.73, y - lift * 0.72],
    [x - length * 0.44, y - lift * 0.27], [x - length * 0.14, y]], C(heat > 0.62 ? 7 : 4));
  if (heat > 0.76) p.line(x - length * 0.31, y - lift * 0.31, x - 1, y, C(8));
}

function drawWake(p, C, pose, frame, intensity) {
  const sweep = smooth(8, 12, frame) * (1 - smooth(19, HIT + 2, frame));
  const recoil = 0.48 * bump(frame, HIT + 1, HIT + 10);
  const heat = Math.max(sweep, recoil);
  if (heat < 0.03 || intensity <= 0) return;
  for (const [i, pt] of landmarks.mane.entries()) {
    const [x, y] = tigerPoint(pose, ...pt);
    const phase = frame * 0.68 - i * 0.83;
    const length = (9 + i * 1.35 + 5 * Math.sin(phase)) * intensity * heat;
    flameTip(p, C, x + 2, y + 1, length, 4 + Math.sin(phase - 0.6) * 2 + 8 * heat, (1.8 + i * 0.24) * intensity,
      (0.72 + 0.19 * Math.cos(phase)) * heat);
  }
  const [x, y] = tigerPoint(pose, ...landmarks.tail);
  flameTip(p, C, x + 5, y + 1, 25 * intensity * heat, -3 + 7 * Math.sin(frame * 0.71), 2.1 * intensity, heat);
  if(sweep<.25) return;
  for (let i = 0; i < 3; i++) {
    const [xx, yy] = tigerPoint(pose, 48 + 3 * i, 39 + 9 * i);
    const length = (31 + (i % 2) * 13) * intensity * sweep;
    p.poly([[xx + 5, yy], [xx - length, yy + 5 + i], [xx - length * 0.57, yy + 1], [xx - 4, yy - 1]],
      C(i === 1 ? 3 : 2));
    if (sweep > 0.55) p.line(xx - length * 0.65, yy + 2, xx - length * 0.31, yy, C(i === 1 ? 7 : 5));
  }
}

function gouge(p, C, x, y, u, i, intensity) {
  const life = 1 - u, reach = (15 + 29 * ease.outCubic(u)) * (0.82 + 0.18 * intensity) - i * 4;
  const w = (1.3 + 2.25 * life) * Math.min(1.28, intensity);
  const a = x - 10 - i * 5, b = y + i * 4.9 - 4 + 3 * u;
  p.poly([[a - 9, b + 4], [a + reach * 0.15, b - 1], [a + reach * 0.73, b - 5],
    [a + reach, b - 5 - i], [a + reach * 0.69, b - 2 + w], [a + reach * 0.29, b + 2 + w]], C(u < 0.5 ? 3 : 1));
  p.poly([[a - 4, b + 2], [a + reach * 0.69, b - 4], [a + reach - 3, b - 5 - i],
    [a + reach * 0.64, b - 3 + w], [a + reach * 0.25, b + w]], C(u < 0.33 ? 6 : u < 0.63 ? 4 : 2));
  if (u < 0.35) p.line(a + reach * 0.28, b + 1, a + reach * 0.92, b - 4 - i, C(u < 0.17 ? 9 : 7));
}

function impact(p, C, frame, [x, y], o) {
  const age = frame - HIT;
  if (age < 0 || age >= 19 || o.intensity <= 0 || o.impactStyle === "none") return;
  if (age < 3) {
    const k = (1 - age / 4) * Math.min(1.22, o.intensity);
    const flash = (dx, dy) => [
      [x + 2, y + 2], [x + dx * k * 0.48, y + dy * k * 0.47 - 2],
      [x + dx * k, y + dy * k], [x + dx * k * 0.45, y + dy * k * 0.53 + 1],
    ];
    p.poly(flash(18, -12), C(8));
    p.poly(flash(24, 3), C(9));
    p.poly(flash(12, 10), C(7));
  }
  const cooling = seg(age, 4, 19);
  if (age >= 4) for (let i = 0; i < 5; i++) {
    const xx = x - 22 + i * 9 + Math.round(ease.outQuad(cooling) * (i - 2) * 3);
    const yy = y + 11 + (i % 3) * 2 + cooling * 2;
    const flare = (1 - cooling) * (0.45 + 0.55 * Math.sin(age * 0.58 + i * 1.4) ** 2);
    flameTip(p, C, xx + 4, yy, (4 + 20 * flare) * o.intensity, 10 * flare, flare * 2.4, flare);
    if (flare > 0.11) p.line(xx - 2 - flare * 6, yy + 1, xx + flare * 6, yy, C(flare > 0.44 ? 5 : 2));
  }
  if (age >= 11) return;
  const u = age / 11;
  if (o.impactStyle === "claws") for (let i = 0; i < 3; i++) gouge(p, C, x + 4, y + 5, u, i, o.intensity);
  const r = (5 + 34 * ease.outCubic(u)) * (0.8 + 0.2 * o.intensity);
  const ground = y + 9 + u * 5;
  const w = Math.max(0.65, (1 - u) * 2.7 * o.intensity);
  p.poly([[x - r, ground + 2], [x - r * 0.49, ground - 1], [x - 6, ground - 2],
    [x + r * 0.7, ground - 3], [x + r, ground - 1], [x + r * 0.35, ground + w],
    [x, ground + w + 1], [x - r * 0.48, ground + w]], C(u < 0.4 ? 4 : 2));
  if (age < 6) p.line(x - r * 0.47, ground + 1, x + r * 0.77, ground - 2, C(age < 2 ? 8 : 5));
  if (o.impactStyle === "wave" && age < 9) {
    const rise = 6 + 5 * ease.outQuad(u);
    p.poly([[x - r * 0.6, ground + 1], [x + r * 0.08, ground - 3], [x + r * 0.46, ground - rise],
      [x + r * 0.87, ground - rise - 1], [x + r * 0.62, ground - 4], [x + r * 0.26, ground]], C(u < 0.45 ? 6 : 3));
  }
}

function particlePlan(o, target) {
  return Array.from({ length: Math.round(76 * o.embers) }, (_, i) => {
    const r = rng(o.seed, i, 903), type = i % 4;
    const at = type === 0 ? r.range(5, 19) : type === 1 ? r.range(25, 34) : r.range(HIT, HIT + 7);
    const pose = articulatedPose(at, o);
    const [x, y] = type === 0 ? tigerPoint(pose, r.range(12, 93), r.range(15, 49))
      : type === 1 ? tigerPoint(pose, r.range(33, 142), r.range(22, 61))
        : [target[0] + r.range(-12, 6), target[1] + r.range(-4, 9)];
    const vx = type < 2 ? r.range(-39, 5) : r.range(-67, 46);
    const vy = type === 0 ? r.range(-45, -12) : r.range(-78, -16);
    return { x, y, vx, vy, at, life: Math.min(END - 0.8 - at, r.range(6, 15)), size: r.range(0.6, 1.95), bright: r.chance(0.32) };
  });
}

function drawEmbers(p, C, frame, particles) {
  for (const s of particles) {
    const age = frame - s.at, u = age / s.life;
    if (u <= 0 || u >= 1) continue;
    const t = age / FPS, x = s.x + t * s.vx, y = s.y + s.vy * t + 55 * t * t;
    const length = s.size * (1 - u);
    p.line(x - s.vx * length * 0.028, y - s.vy * length * 0.026, x, y, C(u < 0.33 ? 3 : 2));
    p.px(x, y, C(u < 0.28 ? s.bright ? 8 : 6 : u < 0.69 ? 4 : 2));
  }
}

export function create(o, { windupSlash = true, standingStart = false, artwork = null } = {}) {
  const colors = fit(o.palette, artwork?.palette.length ?? palette.length), index = (k) => colors[k];
  const heat = artwork?.heatSlots ?? heatSlots;
  const C = (k) => index(heat[clamp(k, 0, heat.length - 1)]);
  const target = articulatedPose(HIT, o).nearFront[3];
  const push = articulatedPose(9, o).nearRear[3];
  const particles = particlePlan(o, target);
  const motion = { standingStart };
  const recovery = artwork?.createLanding(o);
  return {
    draw(p, t) {
      const frame = Math.round(t * FPS * 1e8) / 1e8, pose = articulatedPose(frame, o, motion);
      const n = artwork?.UNIT;
      const fx = n ? {
        px: (x,y,c) => p.px(x*n,y*n,c),
        line: (x1,y1,x2,y2,c) => p.line(x1*n,y1*n,x2*n,y2*n,c),
        poly: (points,c) => p.poly(points.map(([x,y])=>[x*n,y*n]),c),
      } : p;
      if (windupSlash && frame < 13 && o.intensity > 0) {
        const head = ease.outQuad(seg(frame + 0.8, 0, 9)), pull = smooth(7, 13, frame);
        flameRibbon(p, C, arc, { head, tail: head * pull, heat: (1 - pull) * Math.min(1, o.intensity + 0.26),
          drift: 0.025 * pull, width: 0.095 + 0.037 * o.intensity, seed: o.seed, time: t });
      }
      if (frame < 13 && o.intensity > 0) {
        const spark = bump(frame, 7, 13);
        if (spark > 0.05) {
          const [x, y] = push;
          flameTip(fx, C, x + 4, y + 2, 26 * spark * o.intensity, 2 + 4 * spark, 3 * spark, spark);
        }
      }
      drawWake(fx, C, pose, frame, o.intensity);
      drawEmbers(fx, C, frame, particles);
      if (artwork && frame >= HIT) {
        // In the workshop sprite the firewave sits on the ground plane behind
        // the tiger. Keep its upper tips below the muzzle and forearm detail.
        const lowY = (y) => target[1] + 6 + (y-target[1])*.61;
        impact({
          poly: (points,c) => fx.poly(points.map(([x,y])=>[x,lowY(y)]),c),
          line: (x1,y1,x2,y2,c) => fx.line(x1,lowY(y1),x2,lowY(y2),c),
        }, k=>C(Math.min(k,7)), frame, target, o);
      }
      const reveal = windupSlash ? smooth(3.5, 8, frame) : 1;
      const paint = {
        reveal, dissolve: smooth(HIT + 4 + o.hitStop, 35 + o.hitStop, frame), edgeColor: C,
      };
      if (recovery && frame >= artwork.SOURCE_FRAME + 2) recovery(p, index, pose, frame, paint);
      else if (artwork) artwork.drawWorkshopOpening(p, index, pose, frame, o);
      else drawReferenceTiger(p, index, pose, paint);
      if (!artwork) impact(fx, C, frame, target, o);
    },
  };
}
