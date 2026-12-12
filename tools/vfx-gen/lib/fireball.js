// 火球 —— 五层同心圆从暗到白，加两撮朝上的火舌
//
// 要点：五层半径比 1.35 / 1.0 / 0.78 / 0.46 / 0.22 是经验值。
// 层数少于 4 会读成"一个圆点"，多于 5 模糊后就是糊块。
// 火舌不能省：没有它，静态帧里就是个球，看不出在燃烧。

/**
 * @param C  色阶取色函数
 * @param x,y 球心（局部坐标）
 * @param r  半径
 * @param opt.glow 外晕半径（默认 10，超过 12 会在透明底上糊成一片）
 * @param opt.glowA 外晕强度（默认 0.22）
 * @param opt.tongue 是否画火舌（默认 true）
 */
export function fireball(p, C, x, y, r, opt = {}) {
  p.disc(x, y + 0.5, r * 1.35, C(2), 1);
  p.disc(x, y, r, C(4), 1);
  p.disc(x, y, r * 0.78, C(6), 1);
  p.disc(x - 0.4, y - 0.5, r * 0.46, C(7), 1);
  p.disc(x - 0.6, y - 0.8, r * 0.22, C(8), 1);
  if (opt.tongue !== false) {
    p.line(x - 1, y - r - 1, x - 1, y - r - 3, C(7), 0.9);
    p.line(x + 1, y - r, x + 2, y - r - 2, C(6), 0.8);
  }
  p.glow(x, y, opt.glow ?? 10, C(6), opt.glowA ?? 0.22);
}
