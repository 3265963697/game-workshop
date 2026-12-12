// 陨石砸地 —— 完全由代码生成的效果（库里没有对应预设）
//
// 三拍：坠落 → 撞击 → 余波
//   坠落：加速下坠的燃烧石块，尾巴从白核褪到暗红
//   撞击：硬边星爆 + 向上撞击柱 + 贴地冲击波（上穹顶 + 地面亮条）+ 碎石弹跳
//   余波：裂纹逐段裂开并保持余温，碎石落地成渣，烟与残火上升
//
// 两条硬约束（导出透明图集时最容易翻车的地方）：
//   1) light 层在透明底上会变成一大团半透明柔光，所以这里 glow 半径 ≤12、强度 ≤0.35，
//      亮度全部靠实心像素承担，放大后仍是硬边。
//   2) 深色缝在透明底上几乎看不见，所以裂缝一律"炭黑缝 + 上方一道余温亮边"，
//      靠亮边被看见，而不是靠黑线。
//
// 坐标系：局部空间，原点在撞击点，y 向上为负；地面 y=0。
// 随机全部走 Rng(seed)，同 seed 必得同像素。

import { Rng, clamp, lerp, seg, smooth, ease } from "../../core/math.js";
import { hex, mix } from "../../core/color.js";
import { bolt, forks } from "../../core/shapes.js";
import { Particles, P, PF } from "../../core/sim.js";
import { dustWall } from "../../lib/wall.js";
import { groundCrack } from "../../lib/crack.js";
import { starburst, impactColumn } from "../../lib/burst.js";
import { groundScorch } from "../../lib/scorch.js";

const PAL = [
  "#0b0810", // 0 岩影/炭
  "#1c1219", // 1 岩暗
  "#3a2019", // 2 岩中
  "#6b3018", // 3 暗火
  "#a8491d", // 4 火
  "#e2732a", // 5 焰
  "#ffb64d", // 6 亮焰
  "#ffe9a8", // 7 高光
  "#ffffff", // 8 白热
];

const IMPACT = 0.3;
const START = [-44, -96];
const END = [0, -7];

export const meta = {
  name: "Meteor impact",
  desc: "A burning meteor drops from the sky and slams the ground: a hard-edged starburst and a rising column, a flat shockwave running along the floor, bouncing debris, dust, and ember-lined cracks that cool into char.",
  tags: ["earth", "meteor", "impact", "explosion", "aoe", "one-shot"],
  size: [192, 144],
  origin: [96, 116],
  duration: 0.85,
  loop: false,
  fps: 24,
  options: { palette: PAL, seed: 3, power: 1, debris: 12, cracks: 5 },
  params: {
    palette: { type: "color[]", min: 9, max: 12, default: PAL },
    seed: { type: "int", min: 0, max: 2147483647, default: 3 },
    power: { type: "number", min: 0.4, max: 2.5, default: 1 },
    debris: { type: "int", min: 0, max: 40, default: 12 },
    cracks: { type: "int", min: 0, max: 12, default: 5 },
  },
};

export function create(o = {}) {
  const ramp = (o.palette && o.palette.length >= 9 ? o.palette : PAL).map(hex);
  const C = (i) => ramp[clamp(i | 0, 0, ramp.length - 1)];
  const power = o.power ?? 1;
  const R = new Rng((o.seed ?? 3) * 2654435761 + 11);

  let t = 0;
  let hit = false;
  let emberT = 0;

  // 裂纹：主纹 + 分叉（forks 返回路径数组，逐条画）
  const cracks = [];
  const nCrack = o.cracks ?? 5;
  for (let i = 0; i < nCrack; i++) {
    const side = i % 2 ? 1 : -1;
    const rank = Math.floor(i / 2);
    const len = (32 + R.range(0, 22) - rank * 6) * power;
    const pts = bolt(R, 0, 1, side * len, 2 + R.range(0, 6), { jag: 0.34, depth: 4 });
    const branches = forks(R, pts, { count: 2, len: len * 0.3, jag: 0.5, spread: 0.75 });
    cracks.push({ pts, branches, delay: rank * 0.02 });
  }

  // 静态碎渣：撞击后留在地上的黑色小石子，防止末尾空掉
  const rubble = [];
  for (let i = 0; i < 16; i++) {
    const a = R.range(-Math.PI, 0);
    const d = R.range(10, 56) * power;
    rubble.push({ x: Math.cos(a) * d, y: Math.max(0, Math.sin(a) * d * 0.25), c: R.chance(0.3) ? 2 : 1, s: R.range(0.9, 1.8) });
  }

  const rocks = [];
  const dust = new Particles({
    seed: (o.seed ?? 3) + 17,
    ground: () => 0,
    haze: "#5a4038",
    sparks: [PAL[8], PAL[7], PAL[6], PAL[4]],
  });

  function burst() {
    const n = o.debris ?? 12;
    for (let i = 0; i < n; i++) {
      const a = R.range(-Math.PI * 0.92, -Math.PI * 0.08);
      const sp = R.range(90, 200) * power;
      rocks.push({
        x: R.range(-5, 5), y: R.range(-3, 0),
        vx: Math.cos(a) * sp * 0.55, vy: Math.sin(a) * sp,
        r: R.range(1.4, 3.2) * power,
        c: i % 4 === 0 ? 2 : i % 2 === 0 ? 1 : 0,
        life: R.range(0.55, 1.0), age: 0,
      });
    }
    for (let i = 0; i < 14; i++) {
      const dir = i % 2 ? 1 : -1;
      dust.spawn(P.DUST, R.range(-6, 6), R.range(-3, 1), dir * R.range(20, 90), -R.range(4, 26),
        R.range(0.45, 0.9), "#6d5348", R.range(1.6, 2.8), 0, 0);
    }
    for (let i = 0; i < 16; i++) {
      const a = R.range(-Math.PI, 0);
      const sp = R.range(110, 250) * power;
      dust.spawn(P.SPARK, R.range(-3, 3), R.range(-5, 0), Math.cos(a) * sp, Math.sin(a) * sp,
        R.range(0.2, 0.5), 0, 1, 0, 0);
    }
    for (let i = 0; i < 4; i++) {
      dust.spawn(P.FIRE, R.range(-5, 5), R.range(-8, -2), R.range(-26, 26), -R.range(16, 48),
        R.range(0.14, 0.26), 0, R.range(1.4, 2.4), 0, PF.SMOKES);
    }
    for (let i = 0; i < 8; i++) {
      dust.spawn(P.EMBER, R.range(-12, 12), R.range(-8, 0), R.range(-20, 20), -R.range(24, 70),
        R.range(0.5, 0.9), 0, 1, 0, 0);
    }
    for (let i = 0; i < 4; i++) {
      dust.spawn(P.SMOKE, R.range(-6, 6), R.range(-10, -3), R.range(-10, 10), -R.range(18, 34),
        R.range(0.6, 0.9), 0, R.range(2.4, 3.4), R.range(0.03, 0.1), PF.BIG);
    }
  }

  return {
    update(dt) {
      t += dt;
      if (!hit && t >= IMPACT) {
        hit = true;
        burst();
      }
      if (hit) {
        for (const r of rocks) {
          r.age += dt;
          r.vy += 600 * dt;
          r.x += r.vx * dt;
          r.y += r.vy * dt;
          if (r.y > 0 && r.vy > 0) {
            r.y = 0;
            r.vy *= -0.4;
            r.vx *= 0.55;
          }
        }
      }
      if (hit && t < 0.72) {
        emberT += dt;
        if (emberT >= 0.045) {
          emberT = 0;
          dust.spawn(P.EMBER, R.range(-14, 14), R.range(-6, 0), R.range(-14, 14), -R.range(26, 64),
            R.range(0.35, 0.65), 0, 1, 0, 0);
        }
      }
      dust.update(dt);
    },

    drawBack(p) {
      dust.draw(p, "back");
    },

    draw(p, time) {
      if (time < IMPACT) {
        drawFall(p, seg(time, 0, IMPACT));
        return;
      }

      const flash = time - IMPACT;
      const heat = Math.exp(-flash * 2.2);

      groundScorch(p, C, power, { heat });
      for (const r of rubble) if (flash > 0.06) p.disc(r.x, r.y, r.s, () => C(r.c), 0.95);

      // ---- 裂纹：先长出来，然后长时间保持余温
      const reveal = smooth(IMPACT + 0.01, IMPACT + 0.14, time);
      for (const cr of cracks) {
        const k = clamp((reveal - cr.delay) / (1 - cr.delay || 1));
        if (k <= 0) continue;
        groundCrack(p, C, cr.pts, k, heat, mix(C(3), C(6), heat));
        if (k > 0.5) {
          const hotB = mix(C(3), C(6), heat * 0.8);
          for (const b of cr.branches) groundCrack(p, C, b, clamp((k - 0.5) / 0.5), heat * 0.8, hotB);
        }
      }

      // ---- 冲击波：上穹顶 + 地面亮条（不能画成闭合椭圆，会读成气泡）
      const u1 = clamp(flash / 0.26);
      if (u1 < 0.78) {
        // 半径必须收住：涨幅过大时贴地弧会变成"拱桥"，反而看不出是冲击波
        const rx = (10 + 52 * ease.outCubic(u1 / 0.78)) * power;
        const ry = 3.5 + rx * 0.2;
        const a = Math.pow(1 - u1 / 0.78, 0.65);
        dustWall(p, rx, ry, u1 < 0.3 ? C(8) : C(7), u1 < 0.45 ? C(5) : C(4));
        if (u1 > 0.4) dustWall(p, rx * 0.92, ry * 0.9, C(3), C(2));
        const gx = rx * 0.94;
        p.line(-gx, 0, gx, 0, () => C(u1 < 0.34 ? 8 : u1 < 0.6 ? 6 : 4), 1);
        p.line(-gx, 1, gx, 1, () => C(3), 0.9);
        p.line(-gx * 0.97, -1, gx * 0.97, -1, () => C(u1 < 0.4 ? 6 : 4), 0.75);
      }

      // ---- 碎石
      for (const r of rocks) {
        if (r.age > r.life) continue;
        const fade = 1 - clamp((r.age - r.life * 0.8) / (r.life * 0.2));
        const rad = Math.max(0.7, r.r * (1 - r.age / (r.life * 1.8)));
        p.disc(r.x, r.y, rad, () => C(r.y >= -0.5 ? r.c : Math.max(1, r.c + 1)), fade);
        if (rad > 1.8) p.dot(r.x, r.y - rad - 0.3, C(4), fade * 0.7);
      }

      // ---- 硬边星爆（不是柔光球）
      if (flash < 0.12) {
        const f = 1 - flash / 0.12;
        const rad = (5 + 6 * f) * power;
        starburst(p, C, 0, -2, rad, f);
        // 撞击柱：向上抽起的实心白光，给"砸下来"的重量
        impactColumn(p, C, 0, -2, 30 * f * power);
        p.glow(0, -2, 11, C(6), 0.3 * f);
      }

      // ---- 余温火核：长时间保持一点呼吸感，避免末尾完全空
      if (flash < 0.95) {
        const f = Math.max(0, 1 - flash / 0.95);
        const breathe = 0.75 + 0.25 * Math.sin(flash * 26);
        p.disc(0, -1, 1 + 2.4 * f, () => C(f > 0.45 ? 8 : f > 0.2 ? 6 : 4), clamp(0.35 + f));
        p.dot(0, -3, C(5), 0.6 * f * breathe);
        p.glow(0, -1, 8, C(5), 0.22 * f);
      }

      dust.draw(p, "front");
    },
  };

  // ---------------- 局部工具

  function drawFall(p, u) {
    const e = ease.inQuad(u);
    const x = lerp(START[0], END[0], e), y = lerp(START[1], END[1], e);
    const heat = 0.62 + 0.38 * u;
    const near = smooth(0.35, 1, u);
    p.ellipse(0, 1, 6 + 14 * near, 1.5 + 2 * near, C(0), 0.24 * near);

    for (let i = 12; i >= 1; i--) {
      const b = pathAt(u - i * 0.026);
      const k = 1 - i / 13;
      p.disc(b[0], b[1], (0.6 + 2.5 * k) * heat, () => C(i > 8 ? 2 : i > 4 ? 4 : 6), k * 0.92);
      if (i === 4 || i === 8) p.dot(b[0] + 1, b[1] - 1, C(5), 0.55 * k);
    }
    // 石体：暗壳 → 内焰 → 白核，表面留两块热斑
    p.disc(x, y, 5.0 * heat, () => C(1), 1);
    p.disc(x - 0.6, y - 0.6, 4.2 * heat, () => C(3), 1);
    p.disc(x - 1.0, y - 1.2, 2.9 * heat, () => C(6), 1);
    p.disc(x - 1.4, y - 1.6, 1.7 * heat, () => C(8), 1);
    p.dot(x + 2.1, y + 1.5, C(4), 0.95);
    p.dot(x - 2.3, y + 2.1, C(5), 0.9);
    p.glow(x, y, 10, C(6), 0.28);
  }

  function pathAt(u) {
    const e = ease.inQuad(clamp(u));
    return [lerp(START[0], END[0], e), lerp(START[1], END[1], e)];
  }

}
