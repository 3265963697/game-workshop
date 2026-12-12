import { hex, mix } from "../../core/color.js";
import { clamp, lerp, rng, smooth, TAU } from "../../core/math.js";

const palette = ["#521409", "#85210a", "#b92b0c", "#e23d0d", "#fa5912",
  "#ff801d", "#ffa338", "#ffc450", "#ffe075", "#fff19e", "#fffbd3"];
export const meta = {
  name: "太阳 · 炽浆喷发",
  desc: "爆点位于太阳正面：光球鼓亮、裂开，熔浆般的亮液向四周飞溅，再落回球面。",
  size: [224, 224], origin: [112, 112], duration: 6, fps: 24, loop: true, audio: false,
  tags: ["sun", "star", "fire", "sphere", "loop"],
  options: { palette, seed: 37, activity: 1, corona: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 0, max: 2147483647, default: 37 },
    activity: { type: "number", min: 0, max: 1.25, default: 1 },
    corona: { type: "number", min: 0, max: 1.4, default: 1 },
  },
};

const R = 71;
const { atan2, cos, exp, floor, hypot, max, pow, round, sin, sqrt } = Math;
const frac = x => x - floor(x);
const fade = (x) => x * x * (3 - 2 * x);
const pack = (c, a) => (c & 0xffffff) | (round(clamp(a) * 255) << 24);

// Work on the visible hemisphere. Orthographic projection gives every
// screen pixel a 3D normal, so the mottling foreshortens towards the limb.
const disc = [], halo = [];
for (let y = -102; y < 102; ++y) for (let x = -102; x < 102; ++x) {
  const nx = (x + .5) / R, ny = (y + .5) / R, d = hypot(nx, ny);
  if (d < 1 + .5 / R) {
    const z = sqrt(max(0, 1 - d * d));
    disc.push({ x, y, nx, ny, z, cover: clamp(.5 + (1 - d) * R) });
  }
  if (d > 1 - .5 / R) {
    const a = atan2(ny, nx), dist = (d - 1) * R;
    const stream = pow(.5 + .5 * cos(5 * a + .8), 3) * (.70 + .30 * sin(13 * a));
    if (dist < 24) halo.push({ x, y, dist, a, stream });
  }
}

// Vents on the visible hemisphere, with a local tangent frame at each spot.
const events = [
  { start: .48, span: 1.75, nx: -.39, ny: -.27, size: 13.6, height: 37, bias: .4, power: 1, jets: 8 },
  { start: 2.67, span: 1.25, nx: .40, ny: -.19, size: 9.8, height: 29, bias: 1.7, power: .86, jets: 6 },
  { start: 4.25, span: 1.55, nx: .03, ny: .41, size: 12.1, height: 34, bias: -1.5, power: .92, jets: 7 },
].map(e => {
  const d = hypot(e.nx, e.ny), z = sqrt(1 - d * d);
  return { ...e, z, x: R * e.nx, y: R * e.ny,
    tx: -e.ny / d, ty: e.nx / d, vx: e.nx * z / d, vy: e.ny * z / d, vz: -d };
});

function noiseField(random) {
  const values = Float32Array.from({ length: 32768 }, () => random.range(0, 1));
  const at = (x, y, z) => values[(x & 31) | ((y & 31) << 5) | ((z & 31) << 10)];
  return (x, y, z) => {
    const ix = floor(x), iy = floor(y), iz = floor(z);
    const u = fade(x - ix), v = fade(y - iy), w = fade(z - iz);
    return lerp(
      lerp(lerp(at(ix, iy, iz), at(ix + 1, iy, iz), u),
        lerp(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), u), v),
      lerp(lerp(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), u),
        lerp(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), u), v), w);
  };
}

// Tangent coordinates follow the sphere before lifting along its normal.
function project(e, u, v, h) {
  const r = (R + h) / hypot(R, u, v);
  return [r * (R * e.nx + u * e.tx + v * e.vx), r * (R * e.ny + u * e.ty + v * e.vy)];
}

function surfaceRupture(e, age, amp, x, y, nx, ny, z, grain) {
  if ((x - e.x) ** 2 + (y - e.y) ** 2 > (e.size * 2.8) ** 2) return 0;
  const u = R * (nx * e.tx + ny * e.ty), v = R * (nx * e.vx + ny * e.vy + z * e.vz);
  const a = atan2(v, u);
  const jag = 1 + .14 * sin(a * 3 + e.bias) + .08 * sin(a * 7 - age * 3) + .10 * (grain - .5);
  const r = hypot(u, v) / (e.size * jag);
  const swell = smooth(0, .15, age) * (1 - smooth(.18, .29, age));
  const tear = smooth(.16, .25, age) * (1 - smooth(.44, .91, age));
  const expand = smooth(.19, .86, age);
  const rim = .50 + 1.14 * expand;
  const track = r - rim;
  const cracks = pow(.5 + .5 * sin(a * 5 + sin(a * 4 + age * 5) + e.bias), 2);
  const lip = exp(-((track / (.084 + cracks * .14)) ** 2)) * (.28 + cracks * .72);
  const crust = exp(-(((track - .20) / .18) ** 2)) * (.52 + .48 * cracks);
  const bowl = exp(-((r / max(.34, rim * .63)) ** 2));
  // A dark red trough on the inside of a glowing, ragged lip gives the vent depth.
  return amp * e.power * (swell * (.38 * exp(-r * r * 3.8) - .18 * exp(-(((r - .60) / .19) ** 2)))
    + tear * (.67 * lip - .27 * crust - .33 * bowl * (.72 + .28 * grain)
      - .12 * exp(-r * r / 2.2))
    + .13 * tear * exp(-r * r / 1.12) * grain);
}

// Draw dense, tapered chunks of molten plasma with a bright face and red skin.
function molten(p, C, x, y, width, stretch, ux, uy, hot, opacity, phase) {
  const radius = stretch * 1.19 + 1;
  p.each(x - radius, y - radius, x + radius, y + radius, (px, py, sx, sy) => {
    const dx = px - x, dy = py - y;
    const u = (dx * ux + dy * uy) / stretch, v = (dx * uy - dy * ux) / width;
    const d = hypot(u, v * (1 + .26 * u));
    const rim = 1 + .10 * sin(u * 7 + v * 4 + phase);
    const alpha = clamp((rim - d) * width * 1.6);
    if (!alpha) return;
    const lit = clamp(1.05 - hypot(u - .17, v + .22));
    const color = C(round(clamp(.23 + .37 * hot + .48 * lit) * 10));
    p.blendPx(sx, sy, color, opacity * alpha);
  });
}

function drawEjecta(p, C, e, age, strength, jets, drops) {
  const mass = Math.min(1.13, strength);
  const swell = smooth(0, .16, age) * (1 - smooth(.20, .36, age));
  if (swell > .04) {
    const [x, y] = project(e, .5 * sin(age * 15), .7, swell * e.height * .38 * mass);
    const w = e.size * (.16 + .22 * swell) * max(.65, mass);
    molten(p, C, x, y, w, w * 1.94, e.ty, -e.tx, .84, clamp(swell * strength), e.bias);
  }
  // Short, irregular sheets rise from the opening and break off into droplets.
  for (const { angle, rise, spread, width, delay, curl } of jets) {
    const time = (age - delay) / .52;
    if (time <= 0 || time >= 1) continue;
    const burst = smooth(0, .24, time) * (1 - smooth(.49, 1, time));
    const wave = pow(sin(Math.PI * time), .81);
    const reach = (4 + spread * smooth(0, .79, time)) * mass;
    const height = rise * wave * mass;
    const detach = smooth(.32, .95, time) * .77;
    const [xa, ya] = project(e, 0, 0, 0);
    const [xb, yb] = project(e, reach * cos(angle), reach * sin(angle), height);
    const len = hypot(xb - xa, yb - ya) || 1;
    const ux = (xb - xa) / len, uy = (yb - ya) / len;
    for (let j = 0; j <= 14; ++j) {
      const s = lerp(detach, 1, j / 14);
      const a = angle + curl * s * s + .15 * sin(6 * s - time * 5);
      const [x, y] = project(e, reach * s * cos(a), reach * s * sin(a),
        height * pow(s, .82) * (1 + .12 * sin(7 * s + angle)));
      const w = max(.60, width * (.96 - .64 * s) * (.73 + .27 * sin(9 * s + angle) ** 2) * mass);
      const lit = .99 - .31 * time - .15 * s + .081 * cos(j * 2 + angle);
      molten(p, C, x, y, w, w * (1.5 + s), ux, uy, lit,
        clamp(burst * e.power * strength * .82), angle + time * 5);
    }
  }

  for (const { delay, life, angle, reach, lift, size, bend } of drops) {
    const t = (age - delay) / life;
    if (t <= 0 || t >= 1) continue;
    const splash = (f) => {
      const q = angle + bend * f;
      const r = (3 + reach * f) * mass;
      return project(e, r * cos(q), r * sin(q), lift * 4 * f * (1 - f) * mass);
    };
    const [x, y] = splash(t), [px, py] = splash(t - .016);
    const d = hypot(x - px, y - py) || 1;
    const opacity = smooth(0, .10, t) * (1 - smooth(.66, 1, t)) * e.power * strength;
    const w = size * (.62 + .38 * sin(Math.PI * t)) * max(.55, mass);
    molten(p, C, x, y, w, w * (1.42 + .51 * sin(Math.PI * t)), (x - px) / d, (y - py) / d,
      .96 - t * .48, clamp(opacity), angle + t * 5);
  }
}

export function create(o) {
  const random = rng(o.seed, 73);
  const noise = noiseField(random);
  const colors = o.palette.map(hex);
  const C = (i) => colors[i];
  const ramp = Array.from({ length: 65 }, (_, i) => {
    const f = i * (palette.length - 1) / 64;
    return mix(C(floor(f)), C(Math.min(palette.length - 1, floor(f) + 1)), frac(f));
  });
  const ejecta = events.map((e) => ({
    jets: Array.from({ length: e.jets }, (_, i) => ({
      angle: e.bias + i * TAU / e.jets + random.range(-.23, .23),
      delay: random.range(.155, .23), rise: e.height * random.range(.44, 1.1),
      spread: random.range(10, 25), width: random.range(4.5, 6.3), curl: random.range(-.47, .43),
    })),
    drops: Array.from({ length: e.jets * 5 }, (_, i) => ({
      angle: e.bias + i * TAU / (e.jets * 5) + random.range(-.22, .22),
      delay: random.range(.20, .39), life: random.range(.32, .55),
      reach: random.range(9, 25), lift: e.height * random.range(.28, 1.07),
      size: i % 5 === 0 ? random.range(2.0, 3.8) : random.range(.62, 1.47),
      bend: random.range(-.30, .31),
    })),
  }));

  return {
    drawBack(p, t) {
      if (!o.corona) return;
      const phase = frac(t / meta.duration) * TAU;
      for (const { x, y, dist, a, stream } of halo) {
        const flutter = .84 + .16 * sin(26 * a - dist * .29 - phase * 2);
        const far = (1 - smooth(9, 24, dist)) * stream * .17 * exp(-dist / 8);
        const near = .42 * exp(-max(0, dist) / (2.25 + 2.4 * stream));
        const plume = max(0, near + far - .005) * flutter * o.corona;
        if (plume > .012) p.px(x, y, pack(C(dist < 2.0 ? 5 : dist < 6 ? 3 : 2), plume));
      }
    },
    draw(p, t) {
      const time = frac(t / meta.duration) * meta.duration, phase = time / meta.duration * TAU;
      const cx = cos(phase), cy = sin(phase);
      const active = events.map((e, i) => ({ e, i, age: (time - e.start) / e.span }))
        .filter(({ age }) => o.activity > 0 && age > 0 && age < 1);
      // Evolve the cells through closed paths in the noise field; no frame-to-
      // frame random calls or reversals of the whole globe at the loop point.
      const drift = .075 * sin(phase - .2) + .022 * sin(2 * phase);
      const cs = cos(drift), sn = sin(drift);
      for (const { x, y, nx, ny, z, cover } of disc) {
        const X = nx * cs + z * sn, Y = ny, Z = z * cs - nx * sn;
        const flow = noise(5.6 * X + .41 * cx, 5.6 * Y + .43 * cy, 5.6 * Z + 1.2);
        const continent = noise(3.35 * X - .20 * cy, 3.35 * Y + 2.7 + .18 * cx, 3.35 * Z + 1.8);
        const warp = .69 * (flow - .5);
        const a = noise(20 * X + warp + .53 * cx, 20 * Y + .35 * cy, 20 * Z + .45 * cy);
        const b = noise(34 * X - 1.7 * warp + .69 * cy, 34 * Y + .74 * cx, 34 * Z - .48 * cy);
        const c = noise(53 * X + .92 * cx, 53 * Y - .8 * cy + warp, 53 * Z + .65 * cy);
        const grain = .52 * a + .30 * b + .18 * c;
        const limb = pow(z, .51);
        // Local depressions are turbulent patches, not stationary black dots.
        const spot = smooth(.57, .84, flow * .70 + continent * .30) * (.63 + .37 * b) * .26;
        let heat = .078 + limb * .354 - .037 * nx - .041 * ny + .341 * grain
          + .17 * (continent - .4) - spot + .079 * smooth(.48, .83, grain);
        for (const { e, age } of active) heat += surfaceRupture(e, age, o.activity, x, y, nx, ny, z, grain);
        p.px(x, y, pack(ramp[round(clamp(heat) * 64)], cover));
      }
      for (const { e, i, age } of active) {
        drawEjecta(p, C, e, age, o.activity, ejecta[i].jets, ejecta[i].drops);
      }
    },
  };
}
