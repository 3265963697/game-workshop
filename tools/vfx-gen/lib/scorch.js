// 地面烧痕 —— 撞击点脚下的一摊焦黑 + 沿地平线的暗影
//
// 要点：深色在透明底上几乎看不见，所以烧痕必须压在地面色之上、
// 且比地面本身更暗一档，靠"比周围更黑"被读出来，不能靠纯黑。

/**
 * @param power 规模系数
 * @param opt.floorY 地面所在 y（默认 0）
 */
export function groundScorch(p, C, power = 1, opt = {}) {
  const fy = opt.floorY ?? 0;
  p.ellipse(0, fy + 2, 26 * power, 5.5 * power, C(0), 0.55);
  p.ellipse(0, fy + 2, 14 * power, 3.2 * power, C(2), 0.5 * (opt.heat ?? 1));
  const w = 40 * power;
  for (let x = -w; x <= w; x++) {
    const d = 1 - Math.abs(x) / w;
    if (d * d < 0.2) continue;
    p.dot(Math.round(x), Math.round(fy), C(0), 0.4 + 0.35 * d * d);
  }
}
