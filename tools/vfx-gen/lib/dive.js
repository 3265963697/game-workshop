// 俯冲斩 —— 自上而下砸下来的竖向刃 + 命中后的落地冲击
//
// 静态帧里"下坠"是最难表达的：只有一根竖条，读者看不出它在动。
// 两个补足手段：
//   1) 刃身**上宽下尖**（w 随 k 增大），尖端最窄才像刃；反过来读成一根针。
//   2) 侧向速度线（每隔 6 段抽一条，长度错开），是静态帧里唯一能表达"高速下坠"的东西。
//
// 命中后的冲击环**不能画成正圆**：正圆环读成靶心。必须扁椭圆（y 压到 0.46）
// 再配放射尖刺，才有落地透视。

import { ease } from "../core/math.js";

/**
 * 下坠中的刃（不含命中）
 * @param cx   水平位置
 * @param tipY 刃尖当前位置
 * @param opt.segs  段数（默认 26，越多越长）
 * @param opt.step  段距（默认 1.25）
 */
export function diveBlade(p, C, cx, tipY, opt = {}) {
  const segs = opt.segs ?? 26;
  const step = opt.step ?? 1.25;
  const X = Math.round(cx);

  for (let i = 0; i < segs; i++) {
    const yy = tipY - i * step;
    const k = i / segs; // 0 在刃尖，1 在尾端
    const w = Math.round(0.8 + 2.6 * Math.pow(k, 0.5));
    const c = k < 0.35 ? C(8) : k < 0.68 ? C(7) : C(4);
    const Y = Math.round(yy);
    for (let x = -w; x <= w; x++) p.dot(X + x, Y, c, 1);
    if (k > 0.3 && k < 0.75) { p.dot(X - w - 1, Y, C(5), 1); p.dot(X + w + 1, Y, C(5), 1); }
    // 侧向速度线：静态帧里唯一能表达"正在高速下坠"的东西
    if (i % 6 === 3 && i > 8) {
      const L = 2 + (i % 12) / 4;
      for (let d = 1; d <= L; d++) {
        p.dot(X - w - 2 - d, Y, C(4), 1);
        p.dot(X + w + 2 + d, Y, C(3), 1);
      }
    }
  }

  p.disc(cx, tipY, 3.0, C(8), 1);
  p.line(cx - 9, tipY, cx + 9, tipY, C(7), 0.9);
  p.line(cx - 5, tipY - 2, cx + 5, tipY - 2, C(8), 0.8);
  p.glowLine(cx, tipY - 24, cx, tipY, 6, C(6), 0.28);
}

/**
 * 命中冲击：竖向白刃 + 横向十字 + 扁椭圆环 + 放射尖刺 + 外晕
 * @param f 剩余强度 0..1（1 = 刚命中）
 * @param opt.height 竖向白刃高度（默认 58）
 * @param opt.cross  横向十字半宽（默认 34）
 * @param opt.spread 白刃最大半宽（默认 4.0）
 */
export function diveImpact(p, C, cx, cy, f, opt = {}) {
  if (!(f > 0)) return;
  const height = opt.height ?? 58;
  const cross = opt.cross ?? 34;
  const spread = opt.spread ?? 4.0;

  // 竖向白刃：中间粗两头细
  const lim = height * f;
  for (let y = 0; y > -lim; y--) {
    const k = -y / (lim || 1);
    const w = Math.max(0, Math.round(Math.sin(Math.PI * Math.pow(k, 0.6)) * spread));
    for (let x = -w; x <= w; x++) p.dot(Math.round(cx) + x, Math.round(cy) + y, C(k > 0.35 ? 8 : 7), 1);
  }

  // 横向十字
  const cw = cross * f;
  p.line(cx - cw, cy, cx + cw, cy, C(8), 1);
  p.line(cx - cw, cy + 1, cx + cw, cy + 1, C(7), 1);
  p.line(cx - cw * 0.6, cy - 2, cx + cw * 0.6, cy - 2, C(7), 0.9);

  // 扁椭圆环：正圆会读成靶心，扁平才有落地透视
  const rr = 6 + 34 * ease.outCubic(1 - f);
  p.shade(cx - rr, cy - rr * 0.5, cx + rr, cy + rr * 0.5, (x, y, o) => {
    const e = Math.sqrt(((x - cx) ** 2) / (rr * rr) + ((y - cy) ** 2) / ((rr * 0.46) ** 2));
    if (e > 1 || e < 0.86) return;
    o.c = f > 0.45 ? C(8) : C(6);
    o.a = 1;
  });

  // 放射尖刺：长短交替，打破环的规整感
  for (let i = 0; i < 12; i++) {
    const ang = (i * Math.PI) / 6 + 0.16;
    const r0 = rr * 0.5, r1 = rr * (0.92 + 0.1 * (i % 2));
    p.line(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0 * 0.46, cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1 * 0.46, i % 2 ? C(7) : C(8), 1);
  }

  p.glow(cx, cy, 12, C(6), 0.3 * f);
}
