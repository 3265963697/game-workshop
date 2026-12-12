import { clamp, lerp, noise, smooth, TAU, wrap } from "../core/math.js";

const maxFlameReach = 2.15;
const tipWidth = 1.26;

// The same projected sweep supplies the blade, its detached curls and its embers.
export function flameSweep({ x, y, rx, ry, tilt, from, to }) {
  const cos = Math.cos(tilt), sin = Math.sin(tilt);
  const sign = Math.sign(to - from), span = Math.abs(to - from);
  return {
    extent: [x, y, Math.hypot(rx * cos, ry * sin), Math.hypot(rx * sin, ry * cos)],
    point(u, r = 1) {
      const a = from + (to - from) * u;
      const ax = rx * Math.cos(a) * r, ay = ry * Math.sin(a) * r;
      return [x + ax * cos - ay * sin, y + ax * sin + ay * cos];
    },
    sample(px, py, fn) {
      const dx = px - x, dy = py - y;
      const ax = (dx * cos + dy * sin) / rx, ay = (dy * cos - dx * sin) / ry;
      const u = wrap((Math.atan2(ay, ax) - from) * sign, TAU) / span;
      if (u <= 1) return fn(u, Math.hypot(ax, ay));
    },
  };
}

// Smooth hot cutting edge on the inside; a widening, scalloped flame wake on the outside.
export function flameRibbon(p, C, sweep, { head, tail, heat, drift, width, seed, time }) {
  const length = head - tail;
  if (length < 0.015 || heat <= 0) return;
  const [x, y, ex, ey] = sweep.extent;
  const extent = 1 + width * tipWidth * maxFlameReach + drift;
  const alpha = smooth(0, 0.52, heat);
  p.shade(x - ex * extent, y - ey * extent, x + ex * extent, y + ey * extent, (px, py, out) => {
    return sweep.sample(px, py, (u, r) => {
      const s = (u - tail) / length;
      if (s < 0 || s > 1) return;
      const shape = Math.pow(Math.sin(Math.PI * s), 0.67) * lerp(0.69, tipWidth, s);
      const rad = (r - 1 - drift) / Math.max(0.011, width * shape);
      if (rad < -0.43 || rad > maxFlameReach) return;
      // Shifting the noise along the radial coordinate leans the flame backwards as it peels off.
      const phase = u * 15 + rad * 1.13 + time * 4;
      const plume = Math.pow(clamp(0.5 + 0.54 * noise(phase, seed)), 1.6);
      const rim = 0.52 + plume * 1.42 + 0.14 * noise(phase * 2.6, seed + 4);
      if (rad > rim) return;

      const fade = Math.floor((1 - heat) * 5.1 + (1 - smooth(0, 0.28, s)) * 1.9);
      const serration = noise(u * 32 + time * 2, seed + 11);
      const cut = rad + 0.06 * serration;
      let band = rad > rim - 0.15 ? 3 : rad > rim - 0.34 ? 4 : rad > 0.70 ? 5
        : cut > 0.36 ? 6 : cut > 0.14 ? 7 : cut > -0.16 ? 9 : cut > -0.30 ? 8 : 5;
      if (rad > 0.33 && rad < rim - 0.2 && noise(phase * 1.7 + rad * 0.44, seed + 2) < -0.34) band -= 2;
      if (band === 9 && (s < 0.24 || (s < 0.86 && serration < -0.28))) band = 8;
      out.a = alpha * (rad > 0.43 ? lerp(0.55, 1, smooth(0, 0.28, heat)) : 1);
      return C(Math.max(1, band - fade));
    });
  });
}

// A broken secondary ribbon follows the same ellipse but sheds into outward curls.
export function flameCurl(p, C, sweep, { u, r, length, flare, width, heat }) {
  const outside = [], inside = [], streak = [];
  for (let i = 0; i <= 10; i++) {
    const k = i / 10;
    const radius = r + flare * (1 - k) ** 1.7;
    const w = width * Math.sin(Math.PI * k) ** 0.8;
    const at = u - length * (1 - k);
    outside.push(sweep.point(at, radius + w));
    inside.push(sweep.point(at, radius - w * 0.58));
    if (i > 3) streak.push(sweep.point(at, radius));
  }
  p.poly([...outside, ...inside.reverse()], C(heat > 0.55 ? 5 : 2), heat);
  if (heat > 0.35) p.polyline(streak, C(heat > 0.7 ? 7 : 4), heat);
}
