// 路径火线 —— 沿一串采样点烧过去的一条火，身后留余温
//
// 三个关键点：
//   1) 厚度必须**不均匀**。每点都画 3px 会读成霓虹灯管；靠稳定伪随机让边缘时厚时薄才像燃烧。
//   2) 伪随机必须**只依赖 index**（不依赖时间），否则同一位置的边缘会逐帧闪。
//   3) 火焰舌只在少数位置长出来（rr > 0.9）。均匀长舌就是一圈毛刺。
//
// samples 是 [{x, y, s}]，s 是 0..1 的路径参数；sFrom/sTo 是要点亮的区间。

import { clamp } from "../core/math.js";

export function fireLine(p, C, samples, sFrom, sTo, opt = {}) {
  const cool = opt.cool ?? 1;
  const time = opt.time ?? 0;
  const span = opt.span ?? 0.055;
  const floor = opt.floor ?? 0.5;

  // 稳定的 0..1 伪随机（同一 index 每帧一致，否则边缘会闪）
  const rnd = (i) => {
    const v = Math.sin(i * 12.9898) * 43758.5453;
    return v - Math.floor(v);
  };

  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i];
    if (b.s < sFrom || b.s > sTo) continue;
    const d = Math.min(Math.abs(b.s - sFrom), Math.abs(b.s - sTo));
    const heat = clamp(Math.max(1 - d / span, floor) * cool);
    const core = heat > 0.82 ? C(8) : heat > 0.5 ? C(7) : heat > 0.3 ? C(6) : C(4);
    const mid = heat > 0.5 ? C(6) : heat > 0.3 ? C(5) : C(3);

    // 主火线：2~4px，边缘故意不齐
    const rr = rnd(i);
    p.line(a.x, a.y - 1, b.x, b.y - 1, core, 1);
    p.line(a.x, a.y, b.x, b.y, core, 1);
    p.line(a.x, a.y + 1, b.x, b.y + 1, mid, 1);
    if (rr > 0.35) p.line(a.x, a.y - 2, b.x, b.y - 2, mid, 1);
    if (rr > 0.72) p.line(a.x, a.y + 2, b.x, b.y + 2, C(3), 1);
    if (rr > 0.9) p.line(a.x, a.y - 3, b.x, b.y - 3, C(5), 1);

    // 零星火舌：只有少数位置长出来，才像火不像毛刺
    if (rr > 0.9) {
      const fl = 0.5 + 0.5 * Math.sin(time * 30 + i * 2.3);
      const h = 1 + Math.round(2.5 * heat * (0.5 + 0.5 * fl));
      for (let k = 1; k <= h; k++) p.dot(Math.round(b.x), Math.round(b.y) - 3 - k, k >= h ? C(8) : C(7), 1);
    }
    if (rr < 0.08) p.dot(b.x + 1, b.y + 3, C(6), 0.8);
  }
}

/** 在任意路径中按弧长参数取点（配合 fireLine 的 samples 用） */
export function samplePath(pathAt, n = 132) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n;
    const [x, y] = pathAt(s);
    out.push({ x, y, s });
  }
  return out;
}
