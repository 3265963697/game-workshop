import { hex } from "../../core/color.js";

// Opaque pixel clusters: red rim, vermilion, flame orange, amber, gold,
// warm highlight, then three dimmer shades for the detached embers.
const palette = ["#ad3529", "#e34a28", "#fc7426", "#ffa32e", "#ffd35e", "#ffefa7",
  "#c36b35", "#a7542d", "#7f3d29"];
const origin = [16, 40];
const duration = 0.9;

export const meta = {
  name: "篝火循环",
  desc: "固定焰根的橙红与暖黄小火焰。火舌交替升缩，暗橙火星从焰尖上方飘走。",
  tags: ["fire", "campfire", "pixel-art", "loop"],
  size: [32, 40], origin, duration, fps: 20, loop: true, audio: false,
  bleed: true, // The stationary flame root reaches the bottom row.
  options: { palette, seed: 1, embers: 2 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
    embers: { type: "int", min: 0, max: 2, default: 2 },
  },
};

// Two short lifetimes in one period. One pixel per ember, with color stepping
// down as it rises. Neither trail crosses or resets visibly at the seam.
const sparks = [
  [4, [[8, 6], [7, 5], [7, 4], [6, 3], [5, 2]]],
  [7, [[22, 10], [23, 8], [23, 7], [24, 6]]],
];

export function create(options) {
  const colors = options.palette.map(hex);
  return {
    draw(p, t) {
      const a = t / duration * 2 * Math.PI;
      // Side tongues trade height; the central tongue bends on a different beat.
      const l = 4.5 * Math.cos(a - 1.05);
      const r = 4.5 * Math.cos(a + 2.09);
      const sway = 1.7 * Math.sin(a + 0.55) + 0.55 * Math.sin(2 * a - 0.3);
      const tip = 1.25 * Math.sin(2 * a + 0.7);
      const curl = 0.95 * Math.sin(a - 0.3);
      const fill = (color, contour) =>
        p.poly(contour.map(([x, y]) => [x - origin[0], y - origin[1]]), colors[color]);

      fill(0, [
        [11, 40], [8, 38], [6, 35], [5, 32], [5, 28], [6, 24], [8, 20 - l * .26],
        [8, 17 - l * .66], [7 + curl, 13 - l], [10 + curl, 15 - l * .84],
        [11 + curl, 18 - l * .61], [11, 23 - l * .26], [13 + sway * .3, 20],
        [14 + sway, 16], [14 + sway, 12 - tip * .64], [16 + sway, 9 - tip],
        [19 + sway, 6.8 - tip], [18.5 + sway, 11 - tip * .68], [19 + sway, 14],
        [21 + sway, 18], [22 + sway * .35, 23 - r * .24], [24, 20 - r * .40],
        [24 - curl, 17 - r * .73], [23 - curl, 13 - r],
        [26 - curl, 16 - r * .80], [27, 20 - r * .47], [27, 24 - r * .2],
        [28, 29], [27, 34], [25, 37], [21, 40],
      ]);

      fill(1, [
        [12, 39], [8.5, 37], [6.4, 34], [6.2, 29], [7.2, 25], [9.4, 20 - l * .30],
        [8.7 + curl, 14.8 - l], [10.4 + curl, 18.2 - l * .62], [10.5, 24],
        [13.8 + sway * .3, 22], [15.5 + sway, 17], [15 + sway, 13 - tip * .5],
        [17.7 + sway, 9.1 - tip], [17.6 + sway, 13 - tip * .3], [19.6 + sway, 18.7],
        [21.5 + sway * .35, 24.4], [24.6, 22 - r * .34], [25.1 - curl, 18.6 - r * .68],
        [24.6 - curl, 15.1 - r], [26.4, 20.1 - r * .46], [26.1, 24.5 - r * .2],
        [27, 29], [26.1, 33], [23.8, 37], [20.5, 39],
      ]);

      fill(2, [
        [12, 38], [8.6, 35], [7.7, 31], [8.4, 27], [10 + curl * .4, 24 - l * .52],
        [10.3, 28], [12.9, 25], [15.4 + sway * .6, 21.1], [16.1 + sway, 17.6 - tip * .35],
        [17.2 + sway, 14.4 - tip * .34], [17.7 + sway, 19.3], [20.3 + sway * .6, 22.4],
        [22, 28], [24.3, 26], [25.5, 23.4 - r * .57],
        [25.7, 28], [25.6, 32], [23.6, 35.4], [20.2, 38.5], [16, 39],
      ]);

      fill(3, [
        [12.8, 38], [10, 35.3], [9.6, 32], [11.3 + curl, 28.4], [12.6, 30],
        [14.1 + sway * .4, 26], [15.1 + sway * .65, 24],
        [16.5 + sway * .7, 20.7 - l * .17], [17.6 + sway * .6, 24.8],
        [20.1 + sway * .4, 27.6], [21, 31], [23.6, 28.9 - r * .36],
        [23.4, 33.4], [21.2, 36.5], [18.8, 38.8], [15, 39.1],
      ]);

      fill(4, [
        [13.2, 38.1], [11.5, 35.5], [12, 33.3], [13.7, 32.2],
        [15.4 + sway * .48, 29], [16.4 + sway * .65, 25.7 - l * .15],
        [17.3 + sway * .5, 29.8], [18.8 + curl, 31.8], [19.6, 34.3],
        [21.3, 32.8 - r * .24], [21, 35.2], [18.8, 37.8], [17, 38.7], [14.5, 38.8],
      ]);

      fill(5, [
        [14.5, 37.5], [13.6, 35.7], [14.4, 34.4], [15.8 + sway * .33, 33.5],
        [16.6 + sway * .33, 31.6 - l * .12], [17.2 + curl, 34.5],
        [18.2, 35.3], [17.7, 36.9], [16.4, 37.8],
      ]);

      const frame = Math.floor(t * meta.fps + 1e-8) % 18;
      for (let i = 0; i < options.embers; i++) {
        const [start, path] = sparks[i];
        const age = frame - start;
        if (age < 0 || age >= path.length) continue;
        const [x, y] = path[age];
        p.px(x - origin[0], y - origin[1], colors[age < 2 ? 6 : age < path.length - 1 ? 7 : 8]);
      }
    },
  };
}
