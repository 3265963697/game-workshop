// 尘墙 —— 贴地冲出去的一波有厚度的尘/能量
//
// 为什么不是"椭圆弧 ring"：细弧在宽画布上会读成一座拱桥，完全看不出是冲击波。
// 有厚度（外缘高亮 + 内侧实心厚带）才读得出"一波冲出去的东西"。
//
// 为什么只画上半：闭合椭圆会读成气泡。y > 0.6 全部丢弃。
//
// 为什么 alpha 恒为 1：半透明结构会被 4×4 Bayer 抖成虚线，看着像画错了。
// 要"变淡"请换颜色，不要降 alpha。

/**
 * @param rx,ry  椭圆半径（ry 建议 3.5 + rx*0.2 的扁平比）
 * @param rim    外缘颜色（已解析的色值，不是下标）
 * @param body   内侧厚带颜色
 * @param opt.gap 内侧起点（默认 0.6，即半径 60% 处开始填）
 * @param opt.rimEdge 外缘起点（默认 0.9）
 */
export function dustWall(p, rx, ry, rim, body, opt = {}) {
  const gap = opt.gap ?? 0.6;
  const rimEdge = opt.rimEdge ?? 0.9;
  p.shade(-rx, -ry, rx, 0.6, (x, y, o) => {
    if (y > 0.6) return;
    const e = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2);
    if (e > 1) return;
    if (e > rimEdge) {
      o.c = rim;
      o.a = 1;
    } else if (e > gap) {
      o.c = body;
      o.a = 1;
    }
  });
}
