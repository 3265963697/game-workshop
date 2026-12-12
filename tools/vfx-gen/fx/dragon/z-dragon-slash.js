// 之字龙斩 · 顶点星锁 · 俯冲点燃 —— 完全由代码生成（库里没有对应预设）
//
// 一条 Z 路径把四拍连成一记连招：
//   Q0 ──────→ Q1        1) 上横扫：左→右，双刃（主刃 + 拖尾刃），之字脊 + 龙牙
//                ╲        2) 顶点星锁（Q1）：六边封环收紧 + 四角卡榫锁死 + 四芒星
//                 ╲       3) 斜斩：右上→左下，走 Z 的对角线
//                  Q2     4) 顶点星锁（Q2）
//   Q0 ←──── Q2 ──────→ Q3   5) 下横扫：左→右
//                 │        6) 俯冲斩：自上而下贯穿 Z 中心，砸在斜线中点 HIT
//                 ▼        7) 点燃：两枚火球从落点沿 Z 对开奔跑，到两端炸开，路径留余温
//
// 三条自检经验（上一版陨石踩过的坑，这里直接规避）：
//   1) 发光层在透明底上会变成半透明糊块 → glow ≤ 12px、强度 ≤ 0.35，亮度靠实心像素承担。
//   2) 硬边结构（刃身、撞击柱）一律 alpha=1，靠换色衰减；只有"消散"才用 alpha，
//      让它被 Bayer 抖成点阵 —— 那正好是像素特效该有的消散方式。
//   3) 所有进 line/beam 的坐标必须 Number.isFinite，NaN 会让 Bresenham 死循环。
//
// 坐标系：局部空间，原点在 Z 中心，y 向上为负。

import { Rng, clamp, lerp, seg, smooth, ease } from "../../core/math.js";
import { hex } from "../../core/color.js";
import { Particles, P } from "../../core/sim.js";
import { arcBlade } from "../../lib/arc-blade.js";
import { seal } from "../../lib/seal.js";
import { fireball } from "../../lib/fireball.js";
import { fireLine } from "../../lib/fire-line.js";
import { diveBlade, diveImpact } from "../../lib/dive.js";

// 紫 → 洋红 → 白热，另加一档金色只给星锁用（与紫系互补，两套系统才分得开）
const PAL = [
  "#0a0714", // 0 影 / 暗缝
  "#1a0f2e", // 1 暗紫
  "#331650", // 2 紫暗
  "#521f7a", // 3 紫
  "#7a2aa6", // 4 亮紫
  "#a83ad0", // 5 品紫
  "#d060f0", // 6 洋红
  "#f0a8ff", // 7 淡粉紫
  "#ffffff", // 8 白热
  "#ffd25c", // 9 金
  "#fff0b8", // 10 淡金
];

// ---- Z 路径：两条横线 + 一条对角线
const Q0 = [-68, -54]; // 左上
const Q1 = [68, -54]; // 右上（顶点 1）
const Q2 = [-68, 40]; // 左下（顶点 2）
const Q3 = [68, 40]; // 右下
const HIT = [0, -7]; // 斜线中点 = 俯冲落点

const SEGS = [[Q0, Q1], [Q1, Q2], [Q2, Q3]];
const LEN = SEGS.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
const TOTAL = LEN.reduce((a, b) => a + b, 0);
const CUM = [0, LEN[0] / TOTAL, (LEN[0] + LEN[1]) / TOTAL, 1];

function pathAt(s) {
  s = clamp(s, 0, 1);
  let i = 0;
  while (i < SEGS.length - 1 && s > CUM[i + 1]) i++;
  const span = CUM[i + 1] - CUM[i];
  const u = span > 1e-9 ? clamp((s - CUM[i]) / span) : 0;
  const [ax, ay] = SEGS[i][0], [bx, by] = SEGS[i][1];
  return [lerp(ax, bx, u), lerp(ay, by, u)];
}

// 路径采样点（画余温缝用）
const SAMPLES = (() => {
  const out = [], N = 132;
  for (let i = 0; i <= N; i++) {
    const s = i / N;
    const [x, y] = pathAt(s);
    out.push({ x, y, s });
  }
  return out;
})();

// ---- 节拍（秒）
const T = {
  a1: -0.05, b1: 0.19, // 1 上横扫
  lock1: 0.195, //        2 顶点星锁
  a2: 0.23, b2: 0.37, //  3 斜斩
  lock2: 0.375, //        4 顶点星锁
  a3: 0.41, b3: 0.575, // 5 下横扫
  da: 0.585, db: 0.695, // 6 俯冲
  ia: 0.695, ib: 1.14, // 7 点燃
  dur: 1.24,
};

export const meta = {
  name: "Z dragon slash",
  desc: "A four-hit dragon combo carved along one Z path: twin zigzag dragon-tooth slashes sweeping the top bar, a hex seal snapping shut on the vertex, a diagonal cut, a second seal, the bottom sweep, then a plunging strike through the middle of the Z that ignites two fireballs racing out along the path until they burst at both ends.",
  tags: ["dragon", "slash", "combo", "star-lock", "fireball", "one-shot"],
  size: [208, 168],
  origin: [104, 96],
  duration: T.dur,
  loop: false,
  bleed: true, // 俯冲刃从画面上方画外进入，允许内容出框
  fps: 24,
  options: { palette: PAL, seed: 5 },
  params: {
    palette: { type: "color[]", min: 11, max: 12, default: PAL },
    seed: { type: "int", min: 0, max: 2147483647, default: 5 },
  },
};

export function create(o = {}) {
  const ramp = (o.palette && o.palette.length >= 11 ? o.palette : PAL).map(hex);
  const C = (i) => ramp[clamp(i | 0, 0, ramp.length - 1)];
  const R = new Rng((o.seed ?? 5) * 2246822519 + 17);

  const dust = new Particles({
    seed: (o.seed ?? 5) + 41,
    ground: () => Infinity,
    sparks: [ramp[8], ramp[7], ramp[6], ramp[5]],
  });

  let t = 0;
  let acc = 0;
  let ended = false;
  let hitBurst = false;

  function headOf(a, b, prog) {
    const u = ease.outQuad(clamp(prog));
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  }

  function headsAt(time) {
    const e = ease.inOutQuad(seg(time, T.ia, T.ib));
    return [0.5 - 0.5 * e, 0.5 + 0.5 * e];
  }

  return {
    update(dt) {
      t += dt;

      // ---- 斩击飞屑：每 24ms 一把，跟着刃头走
      acc += dt;
      while (acc >= 0.024) {
        acc -= 0.024;
        if (t > T.a1 && t < T.b1) {
          const [x, y] = headOf(Q0, Q1, seg(t, T.a1, T.b1));
          for (let i = 0; i < 3; i++) {
            dust.spawn(P.SPARK, x, y, -R.range(60, 210), R.range(-90, 90), R.range(0.14, 0.3), 0, 1, 0, 0);
          }
          dust.spawn(P.MOTE, x, y + R.range(-5, 5), -R.range(30, 90), R.range(-50, 40), R.range(0.2, 0.4), ramp[7], R.range(0.7, 1.2), 0, 0);
        } else if (t > T.a2 && t < T.b2) {
          const [x, y] = headOf(Q1, Q2, seg(t, T.a2, T.b2));
          for (let i = 0; i < 3; i++) {
            dust.spawn(P.SPARK, x, y, R.range(40, 190), R.range(-110, 40), R.range(0.14, 0.3), 0, 1, 0, 0);
          }
          dust.spawn(P.MOTE, x, y, R.range(20, 80), R.range(-60, 20), R.range(0.2, 0.38), ramp[6], R.range(0.7, 1.1), 0, 0);
        } else if (t > T.a3 && t < T.b3) {
          const [x, y] = headOf(Q2, Q3, seg(t, T.a3, T.b3));
          for (let i = 0; i < 3; i++) {
            dust.spawn(P.SPARK, x, y, -R.range(60, 210), R.range(-90, 90), R.range(0.14, 0.3), 0, 1, 0, 0);
          }
        } else if (t > T.da && t < T.db) {
          const u = seg(t, T.da, T.db);
          const y = lerp(-90, HIT[1], ease.inCubic(u));
          dust.spawn(P.MOTE, R.range(-8, 8), y + R.range(-30, -4), R.range(-40, 40), -R.range(80, 190), R.range(0.16, 0.32), ramp[6], R.range(0.6, 1.1), 0, 0);
        } else if (t > T.db && t < T.ib + 0.06) {
          const [sA, sB] = headsAt(t);
          for (const [s, sign] of [[sA, 1], [sB, -1]]) {
            const [x, y] = pathAt(s);
            dust.spawn(P.MOTE, x + R.range(-3, 3), y + R.range(-3, 3), sign * R.range(10, 80), -R.range(10, 70),
              R.range(0.16, 0.38), ramp[R.chance(0.5) ? 7 : 6], R.range(0.8, 1.5), 0, 0);
            if (R.chance(0.6)) dust.spawn(P.SPARK, x, y, sign * R.range(30, 130), R.range(-80, 40), R.range(0.12, 0.26), 0, 1, 0, 0);
          }
        }
      }

      // ---- 俯冲命中：一圈火星 + 碎屑，否则只有一根白条没有重量
      if (!hitBurst && t >= T.db) {
        hitBurst = true;
        for (let i = 0; i < 16; i++) {
          const a = R.range(-Math.PI, Math.PI);
          const sp = R.range(90, 240);
          dust.spawn(P.SPARK, HIT[0], HIT[1], Math.cos(a) * sp, Math.sin(a) * sp, R.range(0.14, 0.32), 0, 1, 0, 0);
        }
        for (let i = 0; i < 7; i++) {
          dust.spawn(P.MOTE, HIT[0] + R.range(-4, 4), HIT[1] + R.range(-4, 4), R.range(-70, 70), -R.range(30, 100),
            R.range(0.2, 0.42), ramp[7], R.range(0.8, 1.4), 0, 0);
        }
      }

      // ---- 两端炸开
      if (!ended && t >= T.ib) {
        ended = true;
        for (const q of [Q0, Q3]) {
          for (let i = 0; i < 10; i++) {
            const a = R.range(-Math.PI, 0);
            dust.spawn(P.SPARK, q[0], q[1], Math.cos(a) * R.range(70, 210), Math.sin(a) * R.range(70, 210), R.range(0.16, 0.34), 0, 1, 0, 0);
          }
          for (let i = 0; i < 6; i++) {
            dust.spawn(P.MOTE, q[0] + R.range(-5, 5), q[1] + R.range(-4, 2), R.range(-60, 60), -R.range(30, 90), R.range(0.24, 0.5), ramp[7], R.range(0.9, 1.5), 0, 0);
          }
        }
      }

      dust.update(dt);
    },

    drawBack(p) {
      dust.draw(p, "back");
    },

    draw(p, time) {
      drawScar(p, time);

      // 1 上横扫（真·双刃：主刃在上，拖尾刃在下，错开半拍）
      if (time < T.b1 + 0.015) {
        const pr = seg(time, T.a1, T.b1);
        arcBlade(p, C, Q0, Q1, pr - 0.07, { body: 56, width: 1.9, bow: -9, thin: 0.9, offset: 6, alpha: 0.9 });
        arcBlade(p, C, Q0, Q1, pr, { body: 70, width: 2.9, bow: -13 });
      }
      // 3 斜斩
      if (time >= T.a2 - 0.005 && time < T.b2 + 0.015) {
        const pr = seg(time, T.a2, T.b2);
        arcBlade(p, C, Q1, Q2, pr - 0.07, { body: 54, width: 1.8, bow: 9, thin: 0.9, offset: -5, alpha: 0.9 });
        arcBlade(p, C, Q1, Q2, pr, { body: 66, width: 2.8, bow: 12 });
      }
      // 5 下横扫（双刃）
      if (time >= T.a3 - 0.005 && time < T.b3 + 0.015) {
        const pr = seg(time, T.a3, T.b3);
        arcBlade(p, C, Q2, Q3, pr - 0.07, { body: 56, width: 1.9, bow: -9, thin: 0.9, offset: 6, alpha: 0.9 });
        arcBlade(p, C, Q2, Q3, pr, { body: 70, width: 2.9, bow: -13 });
      }

      // 2 / 4 顶点星锁
      const dim = time < 0.98 ? 1 : lerp(1, 0.28, smooth(0.98, 1.2, time));
      if (time >= T.lock1) seal(p, C, Q1[0], Q1[1], time - T.lock1, dim);
      if (time >= T.lock2) seal(p, C, Q2[0], Q2[1], time - T.lock2, dim);

      drawDive(p, time);
      drawFire(p, time);

      dust.draw(p, "front");
    },
  };

  // ================================================================= 绘制

  // ---- 扫过之后残留的稀疏能量点：只做"路径曾经被切过"的暗示，
  //      不画连续线（连续线会让整张图像技术示意图），并且会自行淡掉
  function drawScar(p, time) {
    for (let i = 1; i < SAMPLES.length; i += 2) {
      const b = SAMPLES[i];
      const born = b.s <= CUM[1] ? T.b1 : b.s <= CUM[2] ? T.b2 : T.b3;
      const age = time - born;
      if (age < 0 || age > 0.42) continue;
      const a = 0.7 * (1 - age / 0.42);
      if (a < 0.15) continue;
      p.dot(b.x, b.y, C(3), a);
    }
  }

  // ---- 俯冲斩：加速下坠的竖向刃 → 命中炸成白刃 + 十字 + 扁椭圆环
  function drawDive(p, time) {
    if (time < T.da) return;
    if (time < T.db) {
      const u = seg(time, T.da, T.db);
      diveBlade(p, C, HIT[0], lerp(-74, HIT[1], ease.inCubic(u)));
      return;
    }
    const f = 1 - seg(time, T.db, T.db + 0.17);
    if (f <= 0) return;
    diveImpact(p, C, HIT[0], HIT[1], f);
  }

  // ---- 点燃：两枚火球沿 Z 对开，身后路径留余温
  function drawFire(p, time) {
    if (time < T.db) return;
    const [sA, sB] = headsAt(time);
    const cool = 0.42 + 0.58 * Math.exp(-(time - T.db) * 1.15);

    fireLine(p, C, SAMPLES, sA, sB, { cool, time });

    if (time < T.ib) {
      for (const [s, sign] of [[sA, 1], [sB, -1]]) {
        const [x, y] = pathAt(s);
        const pulse = 0.88 + 0.12 * Math.sin(time * 46 + s * 9);
        for (let i = 1; i <= 7; i++) {
          const [tx, ty] = pathAt(s + sign * i * 0.0075);
          p.disc(tx, ty, Math.max(0.6, 3.6 * (1 - i * 0.13)), C(i < 3 ? 5 : i < 5 ? 4 : 3), 0.95);
        }
        fireball(p, C, x, y, 5.4 * pulse);
      }
    } else {
      const f = 1 - seg(time, T.ib, T.ib + 0.4);
      if (f > 0) {
        for (const q of [Q0, Q3]) {
          p.disc(q[0], q[1], 1 + 3.2 * f, C(8), 1);
          p.ring(q[0], q[1], 5 + 28 * ease.outCubic(1 - f), 1, C(7), f * 0.85);
          for (let y = 0; y > -16 * f; y--) {
            p.dot(Math.round(q[0]), Math.round(q[1] + y), C(7), 0.9);
            if (f > 0.5) p.dot(Math.round(q[0] - 1), Math.round(q[1] + y), C(5), 0.8);
          }
        }
      }
    }
  }

}
