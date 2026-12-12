// 封印环 —— 一圈收紧的封环 + 一枚尖长的四芒星 + 四角卡榫
//
// 为什么不做成"六边形 + 双星"：r≈9 这个尺寸放不下那么多细节，
// 六边形会在 4×4 网格上糊成齿轮。只留最强的两个符号（环 + 四芒星）才读得出"封印"。
//
// 为什么四芒星要"尖长腰窄"（8.6 : 2.1）：腰一宽就变成雪花，而不是星。

import { clamp, lerp, ease } from "../core/math.js";

/**
 * @param cx,cy 中心
 * @param k     已经过的时间（秒），驱动收紧动画
 * @param dim   整体亮度（1 = 满亮，用于收尾淡出）
 * @param opt.ring 环色下标（默认 10）
 * @param opt.star 星色下标（默认 10）
 * @param opt.fill 环填充下标（默认 9）
 * @param opt.hot  中心白点下标（默认 8）
 * @param opt.r    基准半径（默认 1.0 倍，即环 r≈9）
 */
export function seal(p, C, cx, cy, k, dim = 1, opt = {}) {
  const iRing = opt.ring ?? 10;
  const iStar = opt.star ?? 10;
  const iFill = opt.fill ?? 9;
  const iHot = opt.hot ?? 8;
  const K = opt.r ?? 1;

  const s = (k < 0.10 ? lerp(1.8, 1, ease.outCubic(clamp(k / 0.10))) : 1) * K;
  const rot = -Math.PI / 2 + k * 0.5;
  const a = dim;

  // 封环：从大圈收紧
  if (k < 0.13) {
    const q = k / 0.13;
    p.ring(cx, cy, (9 + 13 * ease.outCubic(q)) * K, 1, C(iRing), (1 - q) * 0.95);
  }
  p.ring(cx, cy, 8.8 * s, 1, C(iFill), a * 0.5);

  // 四芒星：尖长、腰窄
  const st = [];
  for (let i = 0; i < 8; i++) {
    const ang = rot + (i * Math.PI) / 4;
    const r = (i % 2 ? 2.1 : 8.6) * s;
    st.push([cx + Math.cos(ang) * r, cy + Math.sin(ang) * r]);
  }
  p.polyline([...st, st[0]], C(iStar), a);

  // 四角卡榫：向内收，收完消失 —— 这一拍才读得出"锁死"
  if (k < 0.26) {
    const q = clamp(k / 0.26);
    for (let i = 0; i < 4; i++) {
      const ang = rot + Math.PI / 4 + (i * Math.PI) / 2;
      const r1 = 12.8 - 3 * q;
      p.line(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1, cx + Math.cos(ang) * (r1 + 4), cy + Math.sin(ang) * (r1 + 4), C(iRing), 1);
    }
  }

  p.disc(cx, cy, 1.2 * K, C(iRing), a);
  p.glow(cx, cy, 7 * K, C(iFill), 0.12 * a);
  if (k < 0.06) p.disc(cx, cy, (1 + 2.4 * (1 - k / 0.06)) * K, C(iHot), 1);
}
