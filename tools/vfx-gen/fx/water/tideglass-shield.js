import { hex } from "../../core/color.js";
import { TAU, clamp } from "../../core/math.js";

const palette = [
  "#10395e", "#176184", "#208eae", "#39b9cc",
  "#71dfe4", "#a9f3ee", "#ebfff9",
];
const options = { palette, seed: 1, membrane: .7, spray: 1 };
export const meta = {
  name: "水护盾 · 回潮",
  desc: "正圆形半透明水盾，青蓝水流沿圆内卷动，白沫从浪尖甩出。",
  tags: ["water", "shield", "loop", "pixel-art"],
  size: [128, 128], origin: [64, 64], fps: 24, duration: 2, loop: true, audio: false,
  options,
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: options.seed },
    membrane: { type: "number", min: 0, max: 1, default: options.membrane },
    spray: { type: "number", min: 0, max: 1, default: options.spray },
  },
};

const radius = 46;
const outline = 1.18 / radius;
const { abs, atan2, cos, floor, hypot, max, pow, sin, sqrt } = Math;
const fract = x => x - floor(x);
const turn = x => fract(x / TAU) * TAU;
const smooth = x => { const u = clamp(x); return u * u * (3 - 2 * u); };
// Each wrap enters just inside the rim, bends inward across the front of the
// membrane, then curls back into its wake. The unequal depths avoid a gear shape.
const folds = [
  { angle: .52, length: 2.14, depth: .30, width: .143 },
  { angle: 2.75, length: 1.66, depth: .23, width: .113 },
  { angle: 4.70, length: 1.55, depth: .19, width: .092 },
];
const drops = [
  [.02, 0, .205, 8, .19], [.06, 0, .135, 5, .11], [.29, 1, .18, 10, -.23],
  [.33, 1, .13, 5, .15], [.54, 2, .20, 10, .26], [.61, 2, .14, 6, -.10],
  [.77, 0, .17, 8, .21], [.81, 0, .12, 5, .14], [.93, 2, .16, 7, .16],
];

// Rasterize the circular silhouette once; only the water inside it moves.
const pixels = [];
for (let y = -radius; y < radius; ++y) for (let x = -radius; x < radius; ++x) {
  const u = (x + .5) / radius, v = (y + .5) / radius, r = hypot(u, v), a = atan2(v, u);
  if (r > 1) continue;
  // The broader specular patch remains on the upper left as the water passes.
  const key = pow(max(0, cos(a + 2.16)), 6);
  const bounce = pow(max(0, cos(a - .69)), 10);
  pixels.push({ x, y, u, v, r, a, key, bounce });
}

export function create(o) {
  const colors = o.palette.map(hex);
  const ink = (i, a) => a ? (colors[i] & 0xffffff) | (a << 24) : 0;
  const body = [0, 16, 29, 48, 74].map(a => ink(2, Math.round(a * o.membrane)));
  const refract = [ink(3, 44), ink(4, 64), ink(4, 147)];
  const current = [
    ink(0, 180), ink(1, 218), ink(2, 240), ink(3, 248), colors[4], colors[5], colors[6],
  ];
  const rimColor = [ink(2, 196), ink(3, 220), ink(4, 238), colors[5]];

  return { draw(p, t) {
    const time = fract(t / meta.duration), phase = time * TAU;
    const heads = folds.map(({ angle }, i) => angle + phase + .12 * sin(phase + i * 2));
    for (const { x, y, u, v, r, a, key, bounce } of pixels) {
      const inset = 1 - r;
      if (inset < outline) {
        const highlight = key * .65 + bounce * .48 + .12 * sin(8 * a - 2 * phase)
          + .06 * cos(13 * a + phase);
        p.px(x, y, rimColor[highlight > .60 ? 3 : highlight > .37 ? 2 : highlight > .14 ? 1 : 0]);
        continue;
      }
      let color = body[r > .91 ? 4 : r > .79 ? 3 : r > .54 ? 2 : 1];

      // Oblique refraction at the shoulders, projected onto the front hemisphere.
      // Its highlights are deliberately weaker over the space a character occupies.
      const z = sqrt(1 - r * r);
      const lens = v + .34 * u - .33 * z;
      const bend = sin(8.1 * u + 3.5 * z + phase) * .065 + .032 * sin(16 * u - phase);
      const upper = abs(lens + .77 + bend);
      const lower = abs(lens - .38 - bend * .61);
      if (r < .92 && (upper < .047 || (v > .27 && lower < .043))) {
        color = refract[upper < .018 || lower < .015 ? 1 : 0];
      }
      if (inset < .114) {
        const highlight = key * .65 + bounce * .48 + .16 * sin(8 * a - 2 * phase)
          + .09 * cos(13 * a + phase);
        if (inset < .028 + .024 * (key + bounce) && highlight > .26) color = rimColor[1];
        // Off-centre twin reflections suggest the thickness of the water skin.
        if (key > .47 && abs(inset - (.069 + .040 * key)) < .012) color = refract[2];
      }

      let strongest = -1;
      for (let i = 0; r > .56 && i < folds.length; ++i) {
        const { length, depth, width } = folds[i];
        const s = turn(heads[i] - a) / length;
        if (s >= 1) continue;
        const taper = pow(sin(Math.PI * s), .66);
        const dip = depth * pow(sin(Math.PI * pow(s, .55)), 1.55);
        const wrinkle = .017 * sin(24 * s + phase + 2 * i) + .008 * sin(45 * s - phase);
        const stream = .018 + dip + wrinkle * taper;
        const band = .011 + width * taper * (.57 + .43 * sin(11 * s + 1.6) ** 2);
        const d = (inset - stream) / band;
        const lit = .65 + .29 * key + .15 * bounce + .13 * sin(17 * s + i + phase);
        if (d > -1 && d < .85) {
          const scallop = .38 + .20 * sin(31 * s + phase + i) + .12 * sin(57 * s - phase);
          const foam = .12 < s && s < .82 && sin(43 * s + 2 * i) > -.35;
          const shade = d > scallop ? 0 : d > .26 ? 1 : d > -.20 ? 2
            : d > -.65 ? 3 : !foam ? 4 : lit > .88 && d < -.80 ? 6 : 5;
          strongest = max(strongest, shade);
        }
        // Small offshoots peel away from the current and taper off into the glass.
        if (.17 < s && s < .59 && abs(inset - stream - band - (.025 + .048 * sin(8 * s))) < .012) {
          strongest = max(strongest, s < .32 ? 2 : 1);
        }
        if (.28 < s && s < .66 && abs(inset - stream + band * 1.48) < .010
            && sin(36 * s + i) > -.2) {
          strongest = max(strongest, 4);
        }
      }
      if (strongest >= 0) color = current[strongest];
      if (color) p.px(x, y, color);
    }

    for (let i = 0; i < drops.length; ++i) {
      const [start, fold, lifespan, reach, glide] = drops[i];
      const age = fract(time - start) / lifespan;
      if (age >= 1 || i >= Math.round(o.spray * drops.length)) continue;
      const angle = folds[fold].angle + start * TAU - .22 + glide * age;
      const distance = radius + 2.5 + .84 * reach * smooth(age);
      const x = distance * cos(angle), y = distance * sin(angle) + 3 * age * age;
      const drop = (dx, dy, color) => {
        // Keep a transparent pixel between the continuous contour and the spray.
        if (hypot(floor(dx) + .5, floor(dy) + .5) >= radius + 1.4) p.px(dx, dy, color);
      };
      if (age < .54 && i % 3 !== 1) {
        drop(x, y + 1, current[2]);
        drop(x + 1, y, current[3]);
      }
      drop(x, y, age < .36 ? colors[6] : age < .72 ? current[4] : current[2]);
    }
  }};
}
