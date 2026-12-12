import { blue, green, hex, red } from "../core/color.js";
import { clamp, lerp, TAU } from "../core/math.js";

const { asin, atan2, cos, exp, floor, hypot, max, min, round, sin, sqrt } = Math;
const rad = degrees => TAU * degrees / 360;
const frac = x => x - floor(x);
export function createRotatingGlobe(o, { w, h, data }, {
  duration, radius: R = 129, light = [-.38, .46, .80], ambient = .77, diffuse = .28, pixelThresholds,
  direction = 1, polarRatio = 1, shade,
}) {
  const colors = o.palette.map(hex);
  const [nightAir, dayAir, haze] = colors;
  const lat = rad(o.latitude), roll = rad(o.tilt);
  const ls = sin(lat), lc = cos(lat), rs = sin(roll), rc = cos(roll);
  const apparentPolarRatio = sqrt(ls * ls + (polarRatio * lc) ** 2);
  const disc = [], air = [];
  const start = o.startLongitude / 360;
  const channels = color => [red(color), green(color), blue(color)];
  const airColor = [channels(nightAir), channels(dayAir)];
  const mist = channels(haze);
  const atmosphere = o.atmosphere ?? 0;

  for (let y = -R - 12; y < R + 12; ++y) for (let x = -R - 12; x < R + 12; ++x) {
    // Screen y grows down; geographic latitude grows north.
    const sx = (x + .5) / R, sy = -(y + .5) / R;
    const u = rc * sx + rs * sy, v = (-rs * sx + rc * sy) / (polarRatio === 1 ? 1 : apparentPolarRatio);
    const r = polarRatio === 1 ? hypot(sx, sy) : hypot(u, v), z = sqrt(max(0, 1 - r * r));
    const sun = max(0, light[0] * sx + light[1] * sy + light[2] * z);
    if (r > 1 - .5 / R && atmosphere) {
      const dist = max(0, (r - 1) * R);
      const glow = (.14 + sun * .24) * exp(-dist / (1.46 + sun * 1.05)) * atmosphere;
      if (glow > .009) {
        const a = round(clamp(glow) * 255);
        const [r, g, b] = airColor[0].map((c, i) => round(lerp(c, airColor[1][i], sun)));
        air.push({ x, y, color: a << 24 | b << 16 | g << 8 | r });
      }
    }
    const alpha = pixelThresholds ? (r <= 1 ? 255 : 0) : round(clamp(.5 + (1 - r) * R) * 255);
    if (!alpha) continue;
    // Undo camera roll and latitude to get longitude and latitude on the sphere.
    const latitude = asin(clamp(lc * v + ls * z, -1, 1));
    const longitude = atan2(u, lc * z - ls * v) / TAU;
    const yy = clamp((.5 - latitude / Math.PI) * h - .5, 0, h - 1);
    const iy = floor(yy);
    const gain = (ambient + diffuse * sun) * (shade ? shade(sx, sy, z) : 1);
    const scatter = (1 - z) ** 4.4 * (.04 + .17 * sun) * atmosphere;
    disc.push({ x, y, u: longitude + start + .5, row: iy * w * 4,
      row2: min(h - 1, iy + 1) * w * 4, fy: yy - iy, gain, scatter, alpha });
  }

  return {
    drawBack(p) {
      for (const px of air) p.px(px.x, px.y, px.color);
    },
    draw(p, t) {
      const turn = frac(t / duration);
      for (const { x, y, u, row, row2, fy, gain, scatter, alpha } of disc) {
        // By default an eastward turn; the longitude lookup wraps at the dateline.
        const xx = frac(u - direction * turn) * w - .5, ix = floor(xx), fx = xx - ix;
        const a = ((ix + w) % w) * 4, b = ((ix + 1) % w) * 4;
        const sample = (i) => {
          const top = lerp(data[row + a + i], data[row + b + i], fx);
          const bot = lerp(data[row2 + a + i], data[row2 + b + i], fx);
          return min(255, round(lerp(lerp(top, bot, fy) * gain, mist[i], scatter)));
        };
        const r = sample(0), g = sample(1), blue = sample(2);
        if (pixelThresholds) {
          const value = .2126 * r + .7152 * g + .0722 * blue;
          let swatch = 0;
          while (swatch < pixelThresholds.length && value >= pixelThresholds[swatch]) ++swatch;
          p.px(x, y, colors[swatch]);
        } else {
          p.px(x, y, alpha << 24 | blue << 16 | g << 8 | r);
        }
      }
    },
  };
}
