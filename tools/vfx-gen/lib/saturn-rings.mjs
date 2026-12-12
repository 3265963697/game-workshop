import { clamp, lerp, TAU } from "../core/math.js";

const { cos, sin, floor, round, hypot, sqrt, max, min } = Math;
const inner = 1, outer = 2.30;
const rad = degrees => degrees * TAU / 360;

export function createSaturnRings({ latitude, tilt }, { w, data }, radius, light) {
  const angle = rad(tilt), view = rad(latitude);
  const cr = cos(angle), sr = sin(angle), cv = cos(view), sv = sin(view);
  const normal = [-sr * cv, cr * cv, sv];
  const [lx, ly, lz] = light;
  const dotLight = normal[0] * lx + normal[1] * ly + normal[2] * lz;
  const litGain = .79 + .28 * Math.abs(dotLight);
  const limit = Math.ceil(radius * outer + 1);
  const back = [], front = [];

  function sample(r) {
    const f = (r - inner) / (outer - inner) * (w - 1);
    const x = floor(f), a = x * 4, b = min(x + 1, w - 1) * 4, mix = f - x;
    return [0, 1, 2, 3].map(c => lerp(data[a + c], data[b + c], mix));
  }

  for (let y = -limit; y < limit; ++y) for (let x = -limit; x < limit; ++x) {
    // Supersample the inclined ring so even the Cassini Division survives the 168px export.
    const parts = [[0, 0, 0, 0], [0, 0, 0, 0]];
    for (let j = 0; j < 4; ++j) for (let i = 0; i < 4; ++i) {
      const sx = (x + (i + .5) / 4) / radius, sy = -(y + (j + .5) / 4) / radius;
      const u = cr * sx + sr * sy, v = -sr * sx + cr * sy;
      const q = -v / sv, r = hypot(u, q);
      if (r < inner || r > outer) continue;
      const [red, green, blue, alpha] = sample(r);
      if (!alpha) continue;
      const z = q * cv, along = sx * lx + sy * ly + z * lz;
      const miss = sqrt(max(0, r * r - along * along));
      const shadow = along < 0 ? lerp(.22, 1, clamp((miss - .91) / .12)) : 1;
      const gain = litGain * shadow, a = alpha / 255;
      const part = parts[+(q >= 0)];
      part[0] += (47 + 1.17 * red) * gain * a;
      part[1] += (43 + 1.14 * green) * gain * a;
      part[2] += (37 + 1.09 * blue) * gain * a;
      part[3] += a;
    }
    for (const [index, [r, g, b, a]] of parts.entries()) {
      if (a < .08) continue;
      (index ? front : back).push({ x, y, alpha: a / 16,
        color: 0xff000000 | round(b / a) << 16 | round(g / a) << 8 | round(r / a) });
    }
  }
  const paint = (p, pixels) => {
    for (const { x, y, alpha, color } of pixels) p.blend(x, y, color, alpha);
  };
  return {
    drawBack: p => paint(p, back),
    drawFront: p => paint(p, front),
    shade(x, y, z) {
      if (Math.abs(dotLight) < .01) return 1;
      const t = -(normal[0] * x + normal[1] * y + normal[2] * z) / dotLight;
      if (t <= 0) return 1;
      const r = hypot(x + t * lx, y + t * ly, z + t * lz);
      if (r <= inner || r >= outer) return 1;
      // Average neighboring ring bands so the projected shadow stays readable.
      const opacity = [-.05, 0, .05].reduce((a, dr) => a + sample(clamp(r + dr, inner, outer))[3], 0) / 765;
      return 1 - .53 * opacity;
    },
  };
}
