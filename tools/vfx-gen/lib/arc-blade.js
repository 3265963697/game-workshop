// 弧形刃身 —— 一道扫过去的能量弧（龙斩、剑气、风刃、撕裂痕都靠它）
//
// 三个决定成败的细节，改之前先读（都是反复返工才定下来的）：
//   1) width 是**半宽**，实际厚度约 2×width。宽厚比要 1:9 以上，否则读成毛虫。
//   2) 锯齿轮廓与"龙牙"必须在同一侧（凸面 sg）。分在两侧会读成一把梳子。
//   3) 刃体不能偏到脊线一侧：齿尖外扩 1.95、内缘 0.85 交替，主体才居中，
//      2px 白芯才不会贴到底边去。
//
// 参数：
//   a, b     刃的起止点（局部坐标，[x, y]）
//   prog     扫过的进度 0..1
//   opt.body   刃身长度（px，默认 54）
//   opt.width  ｜半宽｜（默认 4.6，实际厚度 ≈ 2×）
//   opt.bow    弯曲幅度，正负决定凸面朝向（默认 -6）
//   opt.thin   厚度系数（默认 1；拖尾刃用 0.9）
//   opt.alpha  整体透明度（默认 1）
//   opt.offset 垂直平移（默认 0；双刃用 ±6 错开）
//   opt.white  白芯取色下标（默认 8）
//   opt.core   主体取色区间 [暗, 中, 亮]（默认 [5, 6, 7]）

import { clamp, lerp, ease } from "../core/math.js";

export function arcBlade(p, C, a, b, prog, opt = {}) {
  const [ax, ay] = a, [bx, by] = b;
  const L = Math.hypot(bx - ax, by - ay);
  if (!(L > 0.01)) return;
  const ux = (bx - ax) / L, uy = (by - ay) / L;
  const nx = -uy, ny = ux;
  const u = clamp(prog);
  if (u < 0.004) return;

  const bodyLen = opt.body ?? 54;
  const maxW = opt.width ?? 4.6;
  const bow = opt.bow ?? -6;
  const thin = opt.thin ?? 1;
  const aMul = opt.alpha ?? 1;
  const shift = opt.offset ?? 0;
  const iWhite = opt.white ?? 8;
  const [iDark, iMid, iHot] = opt.core ?? [5, 6, 7];

  const head = L * ease.outQuad(u);
  const tail = Math.max(0, head - bodyLen);
  if (head - tail < 3) return;

  const N = 20;
  const sp = [];
  for (let i = 0; i <= N; i++) {
    const tt = i / N;
    const d = lerp(tail, head, tt);
    const off = bow * Math.sin(Math.PI * (0.12 + 0.88 * tt)) + shift;
    sp.push({
      x: ax + ux * d + nx * off,
      y: ay + uy * d + ny * off,
      tt,
      w: Math.max(0.5, maxW * thin * Math.sin(Math.PI * Math.pow(tt, 0.56))),
    });
  }

  const sg = bow < 0 ? -1 : 1; // 凸面（弯出去的那一侧）
  const outer = sp.map((s, i) => [s.x + nx * sg * s.w * (i % 2 ? 1.95 : 1.0), s.y + ny * sg * s.w * (i % 2 ? 1.95 : 1.0)]);
  const inner = sp.map((s) => [s.x - nx * sg * s.w * 0.85, s.y - ny * sg * s.w * 0.85]);
  const fin = (pts) => pts.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y));

  if (fin(outer) && fin(inner)) {
    const back = inner.slice().reverse();
    p.poly([...outer, ...back], C(iDark), aMul);
    const f1 = Math.floor(N * 0.42), f2 = Math.floor(N * 0.7);
    p.poly([...outer.slice(f1), ...inner.slice(f1).reverse()], C(iMid), aMul);
    p.poly([...outer.slice(f2), ...inner.slice(f2).reverse()], C(iHot), aMul);
    p.polyline(inner, C(3), aMul);   // 凹面暗边，把刃从背景里切出来
    p.polyline(outer, C(iHot), aMul); // 凸面亮边
  }

  // 白芯：2px 实心，只画后半段（全白就不是刃了）
  const hot = sp.filter((s) => s.tt > 0.4);
  if (hot.length > 1) {
    p.polyline(hot.map((s) => [s.x, s.y - 0.45]), C(iWhite), aMul);
    p.polyline(hot.map((s) => [s.x, s.y + 0.45]), C(iWhite), aMul);
    const cold = sp.filter((s) => s.tt > 0.18 && s.tt <= 0.4);
    if (cold.length > 1) p.polyline(cold.map((s) => [s.x, s.y]), C(iHot), aMul);
  }

  // 锯齿尖端的亮点：让"牙"一眼能数出来
  for (let i = 3; i < N - 1; i += 2) {
    if (i % 2 === 0) continue;
    const [tx, ty] = outer[i];
    if (Number.isFinite(tx + ty) && sp[i].tt > 0.3) p.dot(tx, ty, C(iWhite), aMul);
  }

  // 刃头：白点 + 四向尖刺
  const hx = sp[N].x, hy = sp[N].y;
  if (Number.isFinite(hx + hy)) {
    p.disc(hx, hy, 2.2 * Math.max(0.7, thin), C(iWhite), aMul);
    p.disc(hx, hy, 4.2 * Math.max(0.7, thin), C(iHot), 0.4 * aMul);
    for (const [dx, dy, l] of [[ux, uy, 8], [-ux, -uy, 3], [nx, ny, 5], [-nx, -ny, 5]]) {
      p.line(hx, hy, hx + dx * l * thin, hy + dy * l * thin, C(iWhite), 0.95 * aMul);
    }
    p.glowLine(sp[0].x, sp[0].y, hx, hy, 5, C(iDark), 0.14 * aMul);
  }
}
