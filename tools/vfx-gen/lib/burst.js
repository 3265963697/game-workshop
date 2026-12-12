// 硬边星爆 + 向上撞击柱 —— 撞击瞬间的"重量"来源
//
// 两个反直觉的点：
//   1) 星爆必须是**硬边实心盘 + 尖刺**，不能是柔光球。柔光在透明 PNG 上
//      会变成一大团半透明糊块，放大后没有像素感。半径也要收（rad ≈ 11px 以内）。
//   2) 只有星爆没有撞击柱，读起来是"爆"不是"砸"。柱子是给"从上面砸下来"用的。
//
// 典型调用顺序（顺序会改变像素结果，别调换）：
//   starburst(p, C, ...) → impactColumn(p, C, ...) → p.glow(...)

/**
 * 星爆：两层实心盘 + 六向尖刺（尖刺是"外半段白、内半段亮"的双色）
 * @param f 剩余强度 0..1（1 = 刚发生）
 */
export function starburst(p, C, cx, cy, rad, f, opt = {}) {
  const iWhite = opt.white ?? 8;
  const iHot = opt.hot ?? 7;
  const spikes = opt.spikes ?? [[1, 0, 3.4], [-1, 0, 3.4], [0, -1, 4.2], [0.72, -0.72, 2.6], [-0.72, -0.72, 2.6], [0, 1, 1.3]];

  p.disc(cx, cy, rad, () => C(iWhite), 1);
  p.disc(cx, cy, rad * 0.5, () => C(iWhite), 1);
  for (const [dx, dy, k] of spikes) {
    const L = rad * k * (0.6 + 0.4 * f);
    p.line(cx, cy, cx + dx * L, cy + dy * L, C(iHot), 0.95);
    p.line(cx + dx * L * 0.55, cy + dy * L * 0.55, cx + dx * L, cy + dy * L, C(iWhite), 0.9);
  }
}

/**
 * 撞击柱：向上抽起的实心白光，上窄下宽
 * @param lim 柱高（px）
 */
export function impactColumn(p, C, cx, baseY, lim, opt = {}) {
  const iWhite = opt.white ?? 8;
  const iHot = opt.hot ?? 7;
  if (!(lim > 0)) return;
  for (let y = 0; y > -lim; y--) {
    const k = 1 - -y / lim;
    const w = Math.max(0, Math.round(k * 3.2));
    for (let x = -w; x <= w; x++) p.dot(Math.round(cx) + x, Math.round(baseY) + y, C(k > 0.4 ? iWhite : iHot), 1);
  }
}
