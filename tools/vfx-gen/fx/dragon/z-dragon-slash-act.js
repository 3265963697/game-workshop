// Character version of the Z slash. The three cues share the same clock as the pose and hit tracks.
import { READY, chain, ParticleList, Rng, clamp, seg, lerp, ease, hex } from "../../core/index.js";
import { arcBlade, seal, diveBlade, diveImpact, fireLine, fireball, starburst, samplePath } from "../../lib/index.js";
import { meta as original } from "./z-dragon-slash.js";
import { materialNames, elementNames } from "../../lib/sound.mjs";

const TIMES = { sweepAt: 0, reverseAt: 0.34, diveAt: 0.90 };
const STOPS = { sweepStop: 1, reverseStop: 1, diveStop: 2 }; // frames at 24 fps
const SWEEP_HIT = 0.22, RETURN_HIT = 0.50, DIVE_HIT = 0.315;
const DIVE_BLADE_START = 0.195;
const STYLES = {
  bladeStyle: { type: "string", enum: ["twin", "needle", "crescent"], default: "twin" },
  particleStyle: { type: "string", enum: ["debris", "sparks", "none"], default: "debris" },
  impactStyle: { type: "string", enum: ["burst", "ripple", "none"], default: "burst" },
};
const PAL = original.options.palette;
const TARGET_X = 44;
const A = [-68, -60], B = [57, -60], C = [-60, -16], D = [67, -16];
const CENTER = [(B[0] + C[0]) / 2, (B[1] + C[1]) / 2];
const LAND = CENTER[0];
const strokes = {
  sweep: { from: A, to: B, sign: -1, start: 0, begin: -0.025, finish: 0.235, end: 0.255 },
  reverse: { from: B, to: C, sign: 1, start: 0, begin: -0.03, finish: 0.235, end: 0.255 },
  follow: { from: C, to: D, sign: -1, start: 0.28, begin: 0.28, finish: 0.515, end: 0.53 },
};
const SWEEP_HIT_X = TARGET_X - 3, RETURN_HIT_X = TARGET_X - 4;
const strokeProgress = (stroke, t) => seg(t, stroke.begin, stroke.finish);
const diveTip = t => lerp(-38, -1, ease.inCubic(seg(t, DIVE_BLADE_START, DIVE_HIT)));
const Z = [A, B, C, D];
const lengths = Z.slice(1).map(([x, y], i) => Math.hypot(x - Z[i][0], y - Z[i][1]));
const total = lengths.reduce((a, b) => a + b);
const middle = (lengths[0] + lengths[1] / 2) / total;

function pathAt(s) {
  let d = clamp(s) * total;
  let i = 0;
  for (; i < lengths.length - 1 && d > lengths[i]; i++) d -= lengths[i];
  return [lerp(Z[i][0], Z[i + 1][0], d / lengths[i]), lerp(Z[i][1], Z[i + 1][1], d / lengths[i])];
}
const path = samplePath(pathAt);
const pose = (x, y, arm) => ({ ...READY, x, y, weapon: "greatsword", sa: -0.55, ...arm });
const idle = (x) => pose(x, 0, { fx: 7, fy: -23, bx: -6, by: -23, sa: 0.38 });

export const meta = {
  name: "Z dragon slash / sword act",
  desc: "A sword fighter carves a violet Z, locks the two turning points, then plunges to ignite it in both directions.",
  tags: ["dragon", "slash", "combo", "act", "one-shot"],
  size: [232, 168], origin: [116, 140], duration: 1.96, fps: 24, loop: false,
  options: { palette: PAL, seed: 5, ...TIMES, ...STOPS, debris: 19,
    soundMaterial: "steel", soundElement: "auto",
    ...Object.fromEntries(Object.entries(STYLES).map(([key, spec]) => [key, spec.default])) },
  params: {
    palette: original.params.palette, seed: original.params.seed,
    sweepAt: { type: "number", min: 0, max: 1, default: TIMES.sweepAt },
    reverseAt: { type: "number", min: 0, max: 2, default: TIMES.reverseAt },
    diveAt: { type: "number", min: 0, max: 3, default: TIMES.diveAt },
    ...Object.fromEntries(Object.entries(STOPS).map(([key, value]) =>
      [key, { type: "int", min: 0, max: 8, default: value }])),
    debris: { type: "int", min: 0, max: 32, default: 19 },
    soundMaterial: { type: "string", enum: Object.keys(materialNames), labels: materialNames, default: "steel" },
    soundElement: { type: "string", enum: Object.keys(elementNames), labels: elementNames, default: "auto" },
    ...STYLES,
  },
};

function timing(o = {}) {
  const { sweepAt: a, reverseAt: b, diveAt: c } = { ...TIMES, ...o };
  if (b - a < 0.30 - 1e-8 || c - b < 0.54 - 1e-8) {
    throw new Error("之字龙斩：reverseAt 至少晚于 sweepAt 0.30 秒，diveAt 至少晚于 reverseAt 0.54 秒");
  }
  return [a, b, c];
}

export function buildAct(o) {
  const [a, b, c] = timing(o);
  const { sweepStop, reverseStop, diveStop } = { ...STOPS, ...o };
  return {
    target: { x: TARGET_X },
    audio: { material: o?.soundMaterial ?? "steel", element: !o?.soundElement || o.soundElement === "auto" ? "fire" : o.soundElement },
    poses: [
      [-0.26, idle(-59)],
      [a - 0.08, pose(-62, 0, { crouch: 7, lean: -4, fx: -10, fy: -35, sa: 3.85, two: true, ffx: 10, fbx: -9 }), "in"],
      [a + 0.025, pose(-46, -13, { fx: -8, fy: -32, sa: 4.25, y: -13, toeF: 1, ghost: true }), "out"],
      [a + 0.14, pose(-20, -23, { fx: 13, fy: -33, sa: 6.05, lean: 5, ffx: 12, ffy: -2, fby: -6, ghost: true }), "out"],
      [a + 0.22, pose(0, -15, { fx: 15, fy: -29, sa: 6.56, lean: 7, ffx: 10, fbx: -8, ghost: true }), "line"],
      [b - 0.025, pose(1, -8, { fx: 9, fy: -34, sa: 5.23, two: true, crouch: 3 }), "out"],
      [b + 0.10, pose(-12, -10, { fx: 10, fy: -26, sa: 4.68, y: -10, ghost: true }), "in"],
      [b + 0.22, pose(-40, 0, { fx: -8, fy: -19, sa: 3.47, crouch: 8, ffx: 11, fbx: -12, ghost: true }), "out"],
      [b + 0.30, pose(-42, 0, { fx: -8, fy: -21, sa: 3.47, crouch: 7, lean: -4, two: true }), "out"],
      [b + 0.44, pose(-13, 0, { fx: 13, fy: -21, sa: 6.15, crouch: 5, lean: 9, ffx: 15, fbx: -14, ghost: true }), "in"],
      [b + 0.50, pose(0, 0, { fx: 14, fy: -20, sa: 6.26, crouch: 6, lean: 8, ffx: 12, fbx: -12, ghost: true }), "out"],
      [c + 0.015, pose(-5, 0, { fx: 10, fy: -21, sa: 5.15, two: true, crouch: 9, ffx: 9, fbx: -9 })],
      [c + 0.135, pose(LAND - 8, -49, { fx: 8, fy: -30, sa: 4.83, two: true, ffx: 6, fby: -9, ghost: true }), "out"],
      [c + 0.205, pose(LAND - 7, -47, { fx: 8, fy: -25, sa: 7.74, two: true, ffx: 8, fby: -9, ghost: true }), "snap"],
      [c + 0.315, pose(LAND - 8, 0, { fx: 10, fy: -25, sa: 7.80, wl: 0.78, crouch: 10, lean: 7, ffx: 14, fbx: -12, two: true, ghost: true }), "in"],
      [c + 0.48, pose(LAND - 9, 0, { fx: 10, fy: -23, sa: 7.49, wl: 0.78, crouch: 7, lean: 4, ffx: 13, fbx: -11, two: true }), "out"],
      [c + 0.73, idle(-16), "out"],
      [c + 1.06, idle(-16)],
    ],
    hits: [
      { t: a + SWEEP_HIT, stop: sweepStop / 24, shake: 0.09, amp: 2, push: 1.25, strawSpeed: 0.36,
        soundId: "blade-hit", gain: 0.62, soundX: SWEEP_HIT_X },
      { t: b + RETURN_HIT, stop: reverseStop / 24, shake: 0.10, amp: 3, push: 2.15, strawSpeed: 0.36, skin: "red",
        soundId: "blade-hit", gain: 0.84, soundX: RETURN_HIT_X },
      { t: c + DIVE_HIT, stop: diveStop / 24, shake: 0.21, amp: 5, push: 3.25, strawSpeed: 0.36, skin: "shadow",
        soundId: "ground-hit", gain: 1, soundX: LAND, debris: o?.particleStyle === "none" ? 0 : 1 },
    ],
    sounds: [
      strokeSound(a, strokes.sweep, "blade-sweep", 0.76),
      strokeSound(b, strokes.reverse, "blade-return", 0.74),
      strokeSound(b, strokes.follow, "blade-sweep", 0.64),
      { t: c + DIVE_BLADE_START, soundId: "blade-dive", gain: 0.82,
        motion: age => age + DIVE_BLADE_START <= DIVE_HIT ? [LAND, diveTip(age + DIVE_BLADE_START)] : null },
    ],
    dust: [
      { t: b + 0.21, n: 6, x: -39, dir: 1 },
      { t: c + 0.315, n: 11, x: LAND, c: "#78658e" },
    ],
  };
}
export const act = buildAct();

function strokeSound(stageTime, stroke, soundId, gain) {
  return { t: stageTime + stroke.start, soundId, gain, motion(age) {
    const t = stroke.start + age;
    if (t >= stroke.end) return null;
    // The visible blade head uses the same easing in arcBlade().
    const u = ease.outQuad(strokeProgress(stroke, t));
    return stroke.from.map((pos, i) => lerp(pos, stroke.to[i], u));
  } };
}

const ramp = o => {
  const colors = o.palette.map(hex);
  return i => colors[clamp(i | 0, 0, colors.length - 1)];
};
const stage = (duration, create) => ({ meta: { duration }, create });

function drawBlade(p, col, from, to, u, sign, style) {
  if (style === "needle") {
    arcBlade(p, col, from, to, u, { body: 68, width: 1.25, bow: sign * 5 });
    return;
  }
  if (style === "crescent") {
    arcBlade(p, col, from, to, u, { body: 52, width: 4.2, bow: sign * 17 });
    return;
  }
  arcBlade(p, col, from, to, u - 0.07, { body: 49, width: 1.65, bow: sign * 8, offset: 5 * -sign, alpha: 0.9 });
  arcBlade(p, col, from, to, u, { body: 61, width: 2.65, bow: sign * 11 });
}

function drawStroke(p, col, stroke, t, style) {
  if (t >= stroke.start && t < stroke.end) {
    drawBlade(p, col, stroke.from, stroke.to, strokeProgress(stroke, t), stroke.sign, style);
  }
}

function drawHit(p, col, x, y, f, style, { ground = false, radius = 12 } = {}) {
  if (style === "none" || !(f > 0)) return;
  if (style === "ripple") {
    const rx = (ground ? 8 : 4) + (ground ? 31 : 14) * ease.outCubic(1 - f);
    const ry = rx * (ground ? 0.36 : 0.72);
    const color = col(f > 0.45 ? 8 : 5);
    p.shade(x - rx, y - ry, x + rx, y + ry, (px, py, pixel) => {
      const d = ((px - x) / rx) ** 2 + ((py - y) / ry) ** 2;
      if (d >= 0.73 && d <= 1) { pixel.c = color; pixel.a = 1; }
    });
  } else if (ground) {
    diveImpact(p, col, x, y, f, { cross: 35, height: 67 });
  } else {
    starburst(p, col, x, y, radius, f);
  }
}

const sweep = stage(0.86, o => {
  const col = ramp(o);
  return { draw(p, t) {
    drawStroke(p, col, strokes.sweep, t, o.bladeStyle);
    if (t >= 0.225) seal(p, col, ...B, t - 0.225, 1 - seg(t, 0.6, 0.86));
    if (t >= SWEEP_HIT && t < 0.34) drawHit(p, col, SWEEP_HIT_X, -32, 1 - seg(t, SWEEP_HIT, 0.34), o.impactStyle);
  } };
});

const reverse = stage(1.02, o => {
  const col = ramp(o);
  return { draw(p, t) {
    drawStroke(p, col, strokes.reverse, t, o.bladeStyle);
    if (t >= 0.22) seal(p, col, ...C, t - 0.22, 1 - seg(t, 0.7, 1.02));
    drawStroke(p, col, strokes.follow, t, o.bladeStyle);
    if (t >= RETURN_HIT && t < 0.64) drawHit(p, col, RETURN_HIT_X, -18, 1 - seg(t, RETURN_HIT, 0.64), o.impactStyle, { radius: 13 });
  } };
});

const dive = stage(1.06, o => {
  const col = ramp(o), rocks = new ParticleList(), random = new Rng(o.seed + 887);
  const impact = DIVE_HIT, ends = 0.84;
  let elapsed = 0, spawned = false;
  return {
    update(dt) {
      elapsed += dt;
      if (o.particleStyle !== "none" && !spawned && elapsed + 1e-9 >= impact) {
        spawned = true;
        for (let i = 0; i < o.debris; i++) {
          const dir = i % 2 ? 1 : -1;
          rocks.add({ x: LAND + random.range(-5, 5), y: -1, vx: dir * random.range(32, 118),
            vy: -random.range(30, 110), g: 330, drag: 1.8, ground: -1, bounce: 0.38,
            life: random.range(0.28, 0.53), size: random.range(0.95, 2.35) });
        }
      }
      if (spawned) rocks.update(dt);
    },
    drawBack(p, t) {
      if (t < impact || t >= 1.045) return;
      const u = ease.inOutQuad(seg(t, impact, ends));
      const a = lerp(middle, 0, u), b = lerp(middle, 1, u);
      const fade = 1 - seg(t, 0.88, 1.045);
      p.fade *= fade;
      fireLine(p, col, path, a, b, { time: t, cool: lerp(0.93, 0.52, seg(t, 0.58, 0.95)) });
    },
    draw(p, t) {
      if (t > DIVE_BLADE_START && t < impact) {
        diveBlade(p, col, LAND, diveTip(t), { segs: 22 });
      }
      if (t >= impact) {
        drawHit(p, col, LAND, -1, 1 - seg(t, impact, 0.51), o.impactStyle, { ground: true });
        const u = ease.inOutQuad(seg(t, impact, ends));
        if (t < ends) {
          const a = lerp(middle, 0, u), b = lerp(middle, 1, u);
          for (const [x, y] of [pathAt(a), pathAt(b)]) fireball(p, col, x, y, 4.8, { time: t });
        } else if (t < 1.04) {
          const f = 1 - seg(t, ends, 1.04);
          for (const [x, y] of [A, D]) {
            starburst(p, col, x, y, 12, f);
            p.ring(x, y, 5 + 18 * (1 - f), 1, col(7), f);
          }
        }
      }
      for (const k of rocks.list) {
        const life = ParticleList.k(k);
        if (o.particleStyle === "sparks") {
          const tail = 0.07 * life;
          p.line(k.x - k.vx * tail, k.y - k.vy * tail, k.x, k.y, col(life > 0.5 ? 6 : 4), 1);
          p.dot(k.x, k.y, col(life > 0.5 ? 8 : 7), 1);
        } else {
          p.disc(k.x, k.y, k.size, col(life > 0.5 ? 2 : 1), life);
          p.dot(k.x - 0.5, k.y - 1, col(life > 0.6 ? 8 : 5), life);
        }
      }
    },
  };
});

export function create(o) {
  const [a, b, c] = timing(o);
  const blade = { palette: o.palette, bladeStyle: o.bladeStyle, impactStyle: o.impactStyle };
  return chain([
    { fx: sweep, t: a, ...blade },
    { fx: reverse, t: b, ...blade },
    { fx: dive, t: c, palette: o.palette, debris: o.debris, particleStyle: o.particleStyle, impactStyle: o.impactStyle },
  ])(o);
}

