// 地面裂纹 —— 炭黑缝 + 一道余温亮边，随 k 逐段"长"出来
//
// 核心洞察：深色缝在透明底上几乎看不见。所以裂缝不能靠黑线被看见，
// 必须靠"黑缝上方那一道发热的亮边"被看见。亮边才是主体。
//
// 坐标必须是有限数：NaN 会进 Bresenham 的 for(;;) 死循环，整个渲染卡死。
// 这里在入口做了防御，调用方不必重复检查。

import { clamp } from "../core/math.js";

/**
 * @param pts  折线点集 [[x,y], ...]（来自 core/shapes.js 的 bolt/forks）
 * @param k    生长进度 0..1
 * @param heat 余温 0..1（1 = 刚裂开，0 = 完全冷却）
 * @param hot  亮边颜色（已解析色值；典型是 mix(C(3), C(6), heat)）
 * @param opt.dark 缝色下标（默认 0）
 * @param opt.edge 缝下沿色下标（默认 1）
 * @param opt.ember 余烬点下标（默认 7）
 */
export function groundCrack(p, C, pts, k, heat, hot, opt = {}) {
  const iDark = opt.dark ?? 0;
  const iEdge = opt.edge ?? 1;
  const iEmber = opt.ember ?? 7;

  const n = Math.max(2, Math.ceil(pts.length * k));
  const seg = pts.slice(0, n);

  for (let i = 1; i < seg.length; i++) {
    const [x0, y0] = seg[i - 1], [x1, y1] = seg[i];
    if (![x0, y0, x1, y1].every(Number.isFinite) || (x0 === x1 && y0 === y1)) continue;
    p.line(x0, y0, x1, y1, C(iDark), 1);
    p.line(x0, y0 + 1, x1, y1 + 1, C(iEdge), 0.9);
    p.line(x0, y0 - 1, x1, y1 - 1, hot, clamp(0.25 + heat * 0.75));
  }

  if (heat > 0.4) {
    for (let i = 2; i < seg.length; i += 3) {
      const [x, y] = seg[i];
      if (Number.isFinite(x) && Number.isFinite(y)) p.dot(x, y - 2, C(iEmber), (heat - 0.4) * 0.8);
    }
  }
}
