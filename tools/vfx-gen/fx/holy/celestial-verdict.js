import { clamp, ease, hex, lerp, noise2, rand, rng, seg, smooth, TAU } from "../../core/index.js";
import { elementNames, materialNames } from "../../lib/sound.mjs";

const FPS = 30;
const RISE = 2 / FPS;
const FORGE = 17 / FPS;
const PREFLASH = 29 / FPS;
const DROP = 32 / FPS;
const HIT = 35 / FPS;
const LANDED_TIP = 1;
const LANDED_LENGTH = 1.23;
const DISSOLVE_START = 1.65;
const DISSOLVE_END = 1.96;
const DURATION = 2.2;
const TILT = -0.29;
const PALETTE = ["#663711", "#ac5c1d", "#ef9f35", "#ffd16b", "#ffecab", "#fffbed", "#fffefc", "#dbac72"];
const fallProgress = t => ease.inQuad(seg(t, DROP, HIT));

export const meta = {
  name: "Celestial Verdict",
  desc: "Twin arcs forge a suspended sword. It drops into a gilded seal and dissolves in rising light.",
  tags: ["holy", "sword", "magic", "one-shot"],
  size: [192, 192], origin: [96, 148], duration: DURATION, fps: FPS, loop: false,
  options: { palette: PALETTE, seed: 91, sealSize: 1, intensity: 1, soundMaterial: "glass", soundElement: "auto" },
  params: {
    palette: { type: "color[]", min: PALETTE.length, max: PALETTE.length, default: PALETTE },
    seed: { type: "int", min: 0, max: 2147483647, default: 91 },
    sealSize: { type: "number", min: 0.7, max: 1.1, default: 1 },
    intensity: { type: "number", min: 0.55, max: 1.2, default: 1 },
    soundMaterial: { type: "string", enum: Object.keys(materialNames), labels: materialNames, default: "glass" },
    soundElement: { type: "string", enum: Object.keys(elementNames), labels: elementNames, default: "auto" },
  },
};

function swordTip(t) {
  const hover = -51 - 7 * smooth(FORGE, 0.84, t) + Math.sin(t * 13) * 1.2 * (1 - smooth(0.9, DROP, t));
  return lerp(hover, LANDED_TIP, fallProgress(t));
}

export function buildSound(o) {
  return { material: o.soundMaterial, element: o.soundElement === "auto" ? "holy" : o.soundElement, cues: [
    { t: RISE, soundId: "radiant-chime", gain: 0.63 * o.intensity },
    { t: FORGE, soundId: "radiant-chime", gain: 0.8 * o.intensity },
    { t: DROP, soundId: "blade-dive", gain: 0.69 * o.intensity,
      motion: age => age + DROP <= HIT + 1e-9 ? [0, swordTip(age + DROP)] : null },
    { t: HIT, soundId: "verdict-impact", gain: 0.99 * o.intensity, amp: 4.8 * o.intensity, debris: 0.32 },
  ] };
}

function diamond(p, x, y, rx, ry, color, alpha) {
  p.poly([[x - rx, y], [x, y - ry], [x + rx, y], [x, y + ry]], color, alpha);
}

function star(p, c, x, y, size, alpha) {
  if (alpha <= 0.035) return;
  p.disc(x, y, size * 2, c[3], d => 0.30 * alpha * (1 - d) ** 2);
  diamond(p, x, y, size * 0.33, size, c[3], alpha);
  p.line(x - size * 0.56, y, x + size * 0.56, y, c[4], alpha);
  p.dot(x, y, c[6], alpha);
}

function stream(p, c, points, alpha, core) {
  if (alpha <= 0.03) return;
  const sections = points.map(([x, y, width], i) => {
    const a = points[Math.max(i - 1, 0)], b = points[Math.min(i + 1, points.length - 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy) || 1;
    return [x, y, -dy * width / length, dx * width / length];
  });
  const edge = (width, offset, color, gain) => {
    const left = sections.map(([x, y, nx, ny]) => [x + nx * (offset - width), y + ny * (offset - width)]);
    const right = sections.map(([x, y, nx, ny]) => [x + nx * (offset + width), y + ny * (offset + width)]);
    p.poly([...left, ...right.reverse()], color, gain * alpha);
  };
  edge(1.35, 0.09, c[1], 0.77);
  edge(0.97, 0.12, c[2], 0.94);
  edge(0.63, 0, c[4], 0.97);
  edge(0.29, -0.14, core, 1);
}

function sealPoint(y, tilt, squash, radius, angle) {
  const x = radius * Math.cos(angle), z = radius * Math.sin(angle) * squash;
  return [x * Math.cos(tilt) - z * Math.sin(tilt), y + x * Math.sin(tilt) + z * Math.cos(tilt)];
}

function paintSealRims(p, c, y, tilt, squash, radius, spin, alpha) {
  const cosine = Math.cos(tilt), sine = Math.sin(tilt);
  const halfWidth = radius * Math.hypot(cosine, sine * squash);
  const halfHeight = radius * Math.hypot(sine, cosine * squash);
  p.shade(-halfWidth, y - halfHeight, halfWidth, y + halfHeight, (x, z, pixel) => {
    const dy = z - y;
    const localX = (x * cosine + dy * sine) / radius;
    const localY = (dy * cosine - x * sine) / (radius * squash);
    const r = Math.hypot(localX, localY);
    const outer = Math.abs(r - 0.96) / 0.040;
    const inner = Math.abs(r - 0.81) / 0.029;
    const edge = Math.min(outer, inner);
    if (edge >= 1) return;
    const sweep = 0.5 + 0.5 * Math.cos(2 * Math.atan2(localY, localX) + spin * 3);
    pixel.c = edge < 0.43 ? c[sweep > 0.46 ? 5 : 4] : c[edge < 0.78 ? 3 : 2];
    pixel.a = alpha * (edge < 0.8 ? 1 : 0.84);
  });
}

function paintSeal(p, c, { y, tilt, squash, radius, spin, alpha, trace, etched, illuminated = false }) {
  if (alpha < 0.03 || trace <= 0) return;
  const point = (r, a) => sealPoint(y, tilt, squash, radius * r, a);
  const arc = (r, a, b, color, opacity) => {
    const steps = Math.max(2, Math.ceil(radius * r * (b - a) / 2.8));
    let previous = point(r, a);
    for (let i = 1; i <= steps; i++) {
      const next = point(r, lerp(a, b, i / steps));
      p.line(...previous, ...next, color, alpha * opacity);
      previous = next;
    }
  };
  const turn = trace * TAU;
  if (illuminated) {
    paintSealRims(p, c, y, tilt, squash, radius, spin, alpha);
    arc(0.89, -spin - turn, -spin, c[2], 0.63);
  } else {
    arc(1, spin, spin + turn, c[2], 1);
    arc(0.96, spin, spin + turn, c[4], 1);
    arc(0.82, -spin - turn, -spin, c[3], 0.82);
  }
  if (!etched) return;
  const line = (r0, a0, r1, a1, color, gain) => (
    p.line(...point(r0, a0), ...point(r1, a1), color, alpha * gain)
  );
  const compass = spin * 0.24;
  for (let i = 0; i < 8; i++) {
    const a = compass + i * TAU / 8;
    line(0.74, a, 0.28, a + TAU / 16, c[3], 0.81);
    line(0.28, a + TAU / 16, 0.74, a + TAU / 8, c[4], 0.86);
    line(0.83, a, 0.92, a, c[5], 0.94);
    const [x, z] = point(0.74, a);
    diamond(p, x, z, 2.5, 1.4, c[4], alpha);
    arc(0.90, a + 0.14, a + 0.51, c[2], 0.70);
    if (i % 2 === 0) line(0.88, a + 0.29, 0.92, a + 0.34, c[5], 0.85);
  }
  arc(0.24, compass, compass + TAU, c[2], 0.68);
}

function arcPoint(side, u, offset = 0) {
  const angle = lerp(-0.15, Math.PI / 2, u);
  const radius = 65 + 17 * Math.sin(Math.PI * u) + offset;
  return [side * Math.cos(angle) * radius, -16 - Math.sin(angle) * (108 + offset * 0.4)];
}

function paintGatheringArcs(p, c, t, intensity) {
  for (const side of [-1, 1]) {
    const progress = seg(t, RISE + (side === 1 ? 0.020 : 0), 0.43) ** 1.12;
    const fade = 1 - smooth(0.51, 0.78, t);
    if (progress <= 0 || fade <= 0) continue;
    const alpha = clamp(fade * smooth(RISE, 0.145, t) * intensity);
    const tail = 0.29 * smooth(0.49, 0.74, t);
    const span = progress - tail;
    const points = Array.from({ length: 26 }, (_, i) => {
      const v = i / 25, u = lerp(tail, progress, v);
      const [x, y] = arcPoint(side, u, Math.sin(u * 26 + t * 8) * 1.1);
      const width = Math.sin(v * Math.PI) ** 0.66 * (1.9 + v * 1.75) * (0.59 + 0.41 * fade);
      return [x, y, width];
    });
    stream(p, c, points, alpha, c[6]);
    for (const offset of [-4.5, 4.7]) {
      const trail = Array.from({ length: 21 }, (_, i) => {
        const v = i / 20, u = lerp(tail, tail + span * 0.9, v);
        const [x, y] = arcPoint(side, u, offset * (0.45 + 0.55 * Math.sin(Math.PI * v)));
        return [x, y, Math.sin(v * Math.PI) * 0.88];
      });
      stream(p, c, trail, alpha * 0.65, c[4]);
    }
    const [x, y] = arcPoint(side, progress);
    star(p, c, x, y, 3.0 + 2.7 * fade, alpha);
    for (let i = 0; i < 7; i++) {
      const phase = (i / 7 + t * 2.15 + (side > 0 ? 0.15 : 0)) % 1;
      const u = lerp(tail, progress, phase);
      const [sx, sy] = arcPoint(side, u, Math.sin(i * 9.1 + t * 7) * 6.5);
      star(p, c, sx, sy, i % 3 === 0 ? 3.1 : 1.4, alpha * Math.sin(phase * Math.PI) * 0.84);
    }
  }
}

function paintSword(p, c, tip, width, length, reveal, dissolve, intensity, design) {
  const alpha = clamp(reveal * intensity);
  if (alpha < 0.03 || dissolve >= 1) return;
  const cut = lerp(17, -118, dissolve);
  const formed = lerp(-104, 17, ease.outCubic(reveal));
  const facet = (points, color) => p.poly(points.map(([x, y]) => [x * width, tip + y * length]), (x, y) => {
    const bladeY = (y - tip) / length;
    const grain = noise2(x * 0.24, bladeY * 0.18, 169) * 13 - 5;
    const edge = Math.min(formed, cut + grain) - bladeY;
    return rand(Math.floor(x), Math.floor(y), 217) < clamp(edge / 9) ? color : 0;
  }, Math.max(0.72, alpha));

  if (design) return design(facet, c);
  facet([[-10, -77], [10, -77], [7.5, -29], [4, -12], [0, 1], [-4, -12], [-7.5, -29]], c[1]);
  facet([[-8, -76], [7.5, -76], [6, -29], [0, 0], [-6, -29]], c[3]);
  facet([[-7.7, -75], [-0.6, -76], [0, -2], [-4.5, -20], [-6.1, -38]], c[5]);
  facet([[0, -76], [5.7, -74], [4.4, -29], [0, -2], [1, -30]], c[4]);
  facet([[-1.35, -75], [1.45, -75], [1.15, -24], [0, -1], [-0.85, -24]], c[6]);
  facet([[-4.7, -98], [4.7, -98], [3.9, -79], [-3.9, -79]], c[1]);
  facet([[-3.6, -96], [2.9, -96], [2, -80], [-2.8, -80]], c[7]);
  for (const y of [-93, -88, -83]) facet([[-3.7, y], [3.5, y - 2], [3.5, y], [-3.7, y + 2]], c[2]);
  facet([[-6, -99], [0, -107], [6, -99], [0, -93]], c[3]);
  facet([[-3, -100], [0, -105], [3, -100], [0, -95]], c[6]);
  facet([[-26, -85], [-15, -85.5], [-8, -80], [0, -87], [8, -80], [15, -85.5], [26, -85],
    [19, -76], [10, -75], [0, -70], [-10, -75], [-19, -76]], c[1]);
  facet([[-24, -84], [-15, -84], [-8, -79], [0, -85], [8, -79], [15, -84], [24, -84],
    [17, -78], [8, -76], [0, -73], [-8, -76], [-17, -78]], c[3]);
  facet([[-24, -84], [-15, -84], [-6, -79], [0, -83], [6, -79], [15, -84], [24, -84],
    [16, -80], [8, -77], [0, -78], [-8, -77], [-16, -80]], c[5]);
  facet([[-4, -80], [0, -85], [4, -80], [0, -74]], c[6]);
}

function paintPreflash(p, c, t, y, intensity) {
  const pulse = smooth(PREFLASH - 1 / FPS, PREFLASH, t) * (1 - smooth(PREFLASH, DROP, t));
  if (pulse <= 0.025) return;
  const reach = 32 + pulse * 17;
  const alpha = clamp(pulse * intensity);
  p.disc(0, y, 25, c[2], d => 0.28 * alpha * (1 - d) ** 2);
  diamond(p, 0, y, reach, 3.8, c[3], alpha);
  diamond(p, 0, y, reach * 0.73, 1.6, c[6], alpha);
  star(p, c, 0, y, 8, alpha);
}

function paintImpact(p, c, age, fall, tip, intensity) {
  if (age < DROP - HIT) return;
  const release = 1 - smooth(0.09, 0.41, age);
  if (release <= 0.025) return;
  const spread = ease.outQuad(seg(age, 0, 0.25));
  const alpha = clamp(lerp(0.98, 1, fall) * release * intensity);
  const base = tip + 24 * (1 - fall);
  for (const side of [-1, 1]) {
    const points = Array.from({ length: 21 }, (_, i) => {
      const u = i / 20;
      const x = side * lerp(0.8, 56 + 9 * spread, u ** 1.72);
      const y = base - u * lerp(90, 119, fall) + u * 8 * spread;
      const width = Math.sin(Math.PI * u) ** 0.64 * lerp(16, 3.2, spread ** 1.6);
      return [x, y, width];
    });
    stream(p, c, points, alpha, c[6]);
    const [x, y] = points.at(-1);
    star(p, c, x, y, 3.8, alpha * 0.72);
  }
  if (age >= 0) {
    const flash = clamp((1 - smooth(0.023, 0.17, age)) * intensity);
    p.disc(0, 0, 32 + 8 * spread, c[3], d => 0.54 * flash * (1 - d) ** 2);
    diamond(p, 0, 0, (35 + 29 * spread) * flash, (8 + 2 * spread) * flash, c[4], flash);
    diamond(p, 0, 0, 26 * flash, 7 * flash, c[6], flash);
    star(p, c, 0, 0, 10 * flash + 1, flash);
  }
}

function makeSparks(seed, sealSize) {
  return Array.from({ length: 60 }, (_, i) => {
    const random = rng(seed, 317, i), fadeBlade = i >= 42;
    const angle = random.range(0, TAU);
    const [x, y] = sealPoint(0, TILT, 0.36, random.range(16, 63) * sealSize, angle);
    const distance = random.range(8, 30);
    const life = random.range(0.26, 0.64);
    const bladeY = random.range(-103, -9);
    const start = fadeBlade ? lerp(DISSOLVE_START + 0.02, DISSOLVE_END - 0.055, -bladeY / 105)
      : HIT + random.range(0, i < 18 ? 0.07 : 0.26);
    return {
      x: fadeBlade ? random.range(-6.5, 6.5) : x,
      y: fadeBlade ? bladeY * LANDED_LENGTH + LANDED_TIP : y,
      start,
      life: fadeBlade ? Math.min(life, 2.15 - start) : life,
      vx: Math.cos(angle) * distance * (fadeBlade ? 0.6 : 1),
      vy: random.range(-35, -14), flicker: random.range(0, TAU),
      size: i % 5 === 0 ? random.range(2.6, 4.4) : random.range(0.8, 2),
    };
  });
}

export function create(o) {
  return createVerdict(o);
}

export function createVerdict(o, design) {
  const c = o.palette.map(hex);
  const sparks = makeSparks(o.seed, o.sealSize);
  return { draw(p, t) {
    const age = t - HIT + 1e-9;
    const tip = swordTip(t);
    const fall = fallProgress(t);
    const width = lerp(0.77, 1.13, fall);
    const length = lerp(0.70, LANDED_LENGTH, fall);
    const dissolve = smooth(DISSOLVE_START, DISSOLVE_END, t);
    const ready = smooth(0, 0.14, t) * (1 - smooth(0.48, 0.79, t));
    const strength = clamp(o.intensity);

    if (age < 0) {
      const radius = lerp(12, 61, ease.outQuad(seg(t, 0, 0.25))) * o.sealSize;
      paintSeal(p, c, { y: 0, tilt: TILT, squash: 0.33, radius,
        spin: t * 1.9 - 1.2, trace: smooth(0, 0.18, t), alpha: ready * 0.86 * strength, etched: false });
      star(p, c, 0, -1, lerp(6, 1, smooth(0.01, 0.21, t)), (1 - smooth(0.07, 0.24, t)) * strength);
      for (const side of [-1, 1]) {
        const [x, y] = arcPoint(side, 0);
        star(p, c, x, y, 3.4 + 2 * ready, strength * ready * (1 - smooth(0.37, 0.66, t)));
      }
    } else {
      const spread = ease.outCubic(seg(age, 0, 0.25));
      const alpha = (1 - smooth(0.66, 0.99, age)) * strength;
      const radius = lerp(49, 85, spread) * o.sealSize;
      p.disc(0, 0, 10 + radius * 0.44, c[2], d => 0.24 * alpha * (1 - d) ** 2);
      paintSeal(p, c, { y: 0, tilt: TILT, squash: 0.34, radius,
        spin: -0.65 + age * 1.5, trace: 1, alpha, etched: true, illuminated: true });
      const ringAlpha = (1 - smooth(0.08, 0.37, age)) * strength;
      paintSeal(p, c, { y: 0, tilt: TILT, squash: 0.34, radius: Math.min(94, radius + 6 * spread),
        spin: age, trace: 1, alpha: ringAlpha * 0.52, etched: false });
    }

    paintGatheringArcs(p, c, t, o.intensity);
    const halo = smooth(0.28, 0.45, t) * (1 - smooth(DROP, HIT, t));
    if (halo > 0) {
      const y = lerp(-123, tip - 78 * length, smooth(0.43, 0.64, t));
      const radius = 28 + 3 * Math.sin(t * 8) - 10 * smooth(0.89, DROP, t);
      const spin = t * 4.2;
      p.disc(0, y, 22, c[3], d => 0.28 * halo * strength * (1 - d) ** 2);
      paintSeal(p, c, { y, tilt: 0, squash: 0.30, radius,
        spin, trace: smooth(0.29, 0.43, t), alpha: halo * 0.96 * strength, etched: true });
      for (const offset of [0, Math.PI]) {
        const [x, z] = sealPoint(y, 0, 0.30, radius, spin + offset);
        star(p, c, x, z, 3.7, halo * strength);
      }
    }

    paintImpact(p, c, age, fall, tip, o.intensity);
    const reveal = smooth(FORGE - 1 / FPS, FORGE + 4 / FPS, t);
    if (reveal > 0) {
      for (let i = 0; i < 5; i++) {
        const along = 12 + i * 19;
        if (along < dissolve * 107) continue;
        p.disc(0, tip - along * length, (10 + i * 1.5) * width, c[3], d => 0.21 * reveal * strength * (1 - d) ** 2);
      }
      paintSword(p, c, tip, width, length, reveal, dissolve, o.intensity, design);
      const glint = 1 - smooth(0.13, 0.56, age);
      const ignition = smooth(FORGE, 0.65, t);
      star(p, c, 0, tip - 82 * length, 3 + fall * 2, ignition * glint * strength);
      paintPreflash(p, c, t, tip - 45 * length, o.intensity);
    }

    for (const spot of sparks) {
      const dt = t - spot.start;
      if (dt < 0 || dt >= spot.life) continue;
      const u = dt / spot.life;
      const alpha = Math.sin(Math.PI * u) ** 0.68 * strength * (0.56 + 0.44 * Math.sin(t * 20 + spot.flicker) ** 2);
      const x = spot.x + spot.vx * dt, y = spot.y + spot.vy * dt + 11 * dt * dt;
      star(p, c, x, y, spot.size * (1 - u * 0.44), alpha);
    }
  } };
}
