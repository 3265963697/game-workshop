import { hex } from "../../core/color.js";

const palette = ["#85482e", "#bd7734", "#e4a53e", "#ffca5c", "#ffe58e", "#fff4c3", "#fffdf1"];
const fps = 50;
const frameCount = 26;

export const meta = {
  name: "宝箱开启奖励喷发",
  desc: "从箱口喷出短束暖金亮点，金币沿不同抛物线弹起，在顶点闪亮并于回落时消失。",
  tags: ["pickup", "chest", "reward", "gold", "pixel-art", "one-shot"],
  size: [64, 64], origin: [32, 64], duration: frameCount / fps, fps, loop: false, audio: false,
  options: { palette, seed: 1, coins: 3 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
    coins: { type: "int", min: 2, max: 3, default: 3 },
  },
};

// Short packet of separate points, no rays or glow. Each tuple gives release and
// life in frames plus start X/Y, side drift, lift, and whether it has a hot tip.
const specks = [
  [0, 7, -1, 2, -1, 12, true], [0, 8, 2, 6, 0, 13, false],
  [0, 6, -3, 10, -1, 7, true], [0, 8, 0, 14, 1, 7, false],
  [0, 7, 3, 3, 2, 10, false], [1, 7, -3, 5, -2, 9, false],
  [1, 8, 1, 8, 3, 11, true], [1, 7, -2, 17, -1, 5, false],
  [2, 7, 0, 3, 0, 13, false], [2, 6, 3, 12, 1, 7, true],
  [3, 6, -1, 6, 0, 8, false],
];

// apex is the duration of the rising half. At u = 1 each flight reaches its
// own maximum height and glints for one frame before starting down.
const middle = { start: 1, apex: 9, x: 0, dx: 1.1, height: 32, phase: 0 };
const left = { start: 2, apex: 10, x: -1, dx: -5.7, height: 26, phase: 2 };
const right = { start: 4, apex: 11, x: 2, dx: 5.9, height: 21, phase: 4 };

const face = [
  "..KLL..",
  ".KLGGT.",
  "KLGHGGT",
  "KLHTHGT",
  "KLGGGGT",
  ".TGGGT.",
  "..TKK..",
];
const oblique = [".KLL.", "KLGTT", "KHGGT", "KLHGT", "KHGTT", ".KGT.", "..T.."];
const edge = [".L.", "LGT", "LGT", "LGT", "GTT", ".T."];
const tiny = [".L.", "HGT", ".T."];
const turn = [edge, oblique, face, face, oblique, edge, oblique];
const ink = { K: 0, T: 1, G: 3, H: 4, L: 5 };

export function create(options) {
  const colors = options.palette.map(hex);
  const flights = options.coins === 3 ? [middle, left, right] : [left, right];

  function stamp(p, rows, x, y, flash) {
    for (const [j, row] of rows.entries()) {
      for (const [i, c] of [...row].entries()) {
        if (c === ".") continue;
        const shade = ink[c];
        p.px(x + i - Math.floor(row.length / 2), y + j - Math.floor(rows.length / 2),
          colors[flash && shade >= 3 ? Math.min(5, shade + 1) : shade]);
      }
    }
  }

  return {
    draw(p, t) {
      const frame = Math.floor(t * fps + 1e-8);
      for (const [start, life, x, y, dx, lift, hot] of specks) {
        const age = frame - start;
        if (age < 0 || age >= life) continue;
        const u = age / life;
        const dxNow = Math.round(x + dx * u);
        const dyNow = -Math.round(y + lift * (1 - (1 - u) ** 2));
        p.px(dxNow, dyNow, colors[u < .34 ? 4 : u < .65 ? 3 : 2]);
        if (hot && age < 2) p.px(dxNow, dyNow - 1, colors[5]);
      }
      for (const coin of flights) {
        const age = frame - coin.start;
        const life = Math.min(coin.apex * 2, frameCount - 1 - coin.start);
        if (age < 0 || age >= life) continue;
        const u = age / coin.apex;
        const x = Math.round(coin.x + coin.dx * u);
        const y = -Math.round(5 + coin.height * (2 * u - u * u));
        const flash = age === coin.apex;
        if (age === life - 1) {
          p.px(x, y, colors[2]);
        } else if (age >= life - 3) {
          stamp(p, tiny, x, y, false);
        } else {
          stamp(p, flash ? face : turn[(Math.floor(age / 2) + coin.phase) % turn.length], x, y, flash);
        }
        if (flash) {
          // An attached cross on the upper rim, followed by a clean silhouette.
          for (const [i, j, tone] of [[0, 0, 6], [0, -1, 5], [0, -2, 4], [0, 1, 6], [-1, 0, 6], [1, 0, 6], [2, 0, 5]]) {
            p.px(x + 1 + i, y - 3 + j, colors[tone]);
          }
        }
      }
    },
  };
}
