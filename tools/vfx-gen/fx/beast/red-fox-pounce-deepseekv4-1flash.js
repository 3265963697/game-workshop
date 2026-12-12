// 赤狐短扑 —— 只用通用绘制原语画的四足角色动作（自建像素栅格，无外部素材、无生图）
//
// 侧视固定镜头，红褐毛 + 奶白胸口/腹/尾尖的狐狸朝右做一次短扑：
// 压低蓄力 → 后腿蹬地 → 身体腾空伸展 → 前爪先落地、肩部顺势下沉 → 后腿收进来 → 站稳。
// 画布 128×96，地面基准 y=74（不画地面），25 fps × 30 帧 = 1.2 秒，一次性不循环。
//
// 做法：先算姿势（前向运动学 + 两段 IK），按姿势摆出躯干/头/腿/尾巴的轮廓多边形，写进自己的
// 像素栅格；再按“上亮下暗”四个明暗台阶上色，最后描一圈 1px 硬边。踩实的爪子给定固定世界
// 坐标，因此落地后逐帧像素完全不动。

import { hex } from "../../core/color.js";

const DEG = Math.PI / 180;
const W = 128, H = 96, GROUND = 74;
const FPS = 25, LAST = 29;
const OX = 64, OY = GROUND; // 画布原点：地面中点

// ---- 材质
const BODY = 1, CREAM = 2, SOCK = 3, EYE = 4, NOSE = 5, INNER = 6, SEAM = 7;

// ---- 16 色：4 档明度 × 4 组材质
const PAL = [
  "#F0A868", "#D57A3C", "#B0551F", "#7E3A16", // 0-3  红褐毛
  "#FFF6E4", "#F2E4C8", "#DCC8A5", "#B79E7E", // 4-7  奶白
  "#7C5545", "#5C3E31", "#402B21", "#2A1A15", // 8-11 深色（袜子 / 耳背）
  "#180C07",                                  // 12   眼
  "#1F0F0A",                                  // 13   鼻
  "#C9A98C",                                  // 14   耳内
  "#2A1710",                                  // 15   描边
];
const RAMP = { [BODY]: 0, [CREAM]: 4, [SOCK]: 8, [SEAM]: 15, [EYE]: 12, [NOSE]: 13, [INNER]: 14 };
const ONE = { [SEAM]: 1, [EYE]: 1, [NOSE]: 1, [INNER]: 1 };

// ---- 骨架（像素）：肩高 22，腿长 18~20
const G = {
  spine: 13.0,             // 髋 → 肩
  neck: 6.5,               // 肩 → 头心
  frontArm: [8.8, 10.0],   // 肩 → 肘 → 腕
  hindLeg: [10.6, 8.6],    // 髋 → 膝 → 跗
  meta: 5.2,               // 跗 → 爪
  tailSeg: [6.6, 6.2, 5.6],
  tailR: [2.6, 4.2, 4.2, 2.4],
};

// 躯干轮廓：脊线以上的厚度 / 以下的厚度（沿脊线 10 个采样点，索引 0 = 髋、9 = 肩）
// 胸最深、腰收进去、臀中等 —— 这样侧面才不是一块长方形板
const TORSO_TOP = [2.8, 3.3, 3.6, 3.6, 3.4, 3.3, 3.4, 3.6, 3.4, 2.8];
const TORSO_BOT = [3.3, 3.8, 4.1, 3.9, 3.7, 3.9, 4.5, 5.0, 5.2, 4.8];

// 头部侧面轮廓（局部坐标：u 向前、v 向下，原点在头心）
const HEAD_POLY = [
  [-4.7, -1.1], [-3.8, -4.3], [-1.3, -5.6], [1.3, -5.1], [2.9, -3.6],
  [4.7, -2.5], [6.7, -1.3], [7.4, 0.2], [6.3, 1.6], [3.8, 2.2],
  [1.6, 2.9], [-0.9, 3.4], [-3.6, 2.7], [-4.9, 0.7],
];
const HEAD_BRIDGE = [[2.7, -3.6], [4.7, -2.5], [6.7, -1.3], [6.6, -0.1], [4.5, -1.1], [2.5, -2.5]];
const HEAD_MUZZLE = [[2.5, -0.2], [4.9, -1.1], [6.9, -0.2], [6.3, 1.1], [3.8, 1.8], [1.8, 2.2]];
const EAR_NEAR = [[-0.9, -5.6], [-5.8, -4.0], [-3.6, -14.1]];
const EAR_TIP = [[-2.7, -10.1], [-5.4, -9.0], [-3.6, -14.1]];
const EAR_IN = [[-2.0, -6.3], [-4.7, -4.9], [-3.5, -11.6]];

// ---- 站稳时四只爪子踩实的点（落地后逐帧不变）
const REST_HIP = [32.0, 52.0];
const REST_FRONT_TOE = 49.4;
const REST_HIND_TOE = 31.7;

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (t) => t * t * (3 - 2 * t);
const EASE = { s: smooth, l: (t) => t, i: (t) => t * t, o: (t) => 1 - (1 - t) * (1 - t) };

function track(keys) {
  return (f) => {
    if (f <= keys[0][0]) return { ...keys[0][1] };
    for (let i = 1; i < keys.length; i++) {
      const [f1, b] = keys[i];
      if (f <= f1) {
        const [f0, a] = keys[i - 1], u = (f - f0) / (f1 - f0), e = (EASE[b.e] ?? smooth)(u), out = {};
        for (const k in a) out[k] = a[k] + (b[k] - a[k]) * e;
        return out;
      }
    }
    return { ...keys[keys.length - 1][1] };
  };
}

// xs：位移占行程比例；y：髋高；sp：脊线角；len：脊长；arch：塌背/拱背
// ha：口鼻绝对俯仰（负=上仰）；nk：脖子绝对朝向（负=抬起）；ear：耳压
const BODY_KF = track([
  [0,  { xs: 0,      y: 52.0, sp: -6,  len: 13.0, arch: 0.3,  ha: -8,  nk: -40, ear: 0 }],
  [2,  { xs: -0.012, y: 53.2, sp: -9,  len: 12.9, arch: 0.8,  ha: -5,  nk: -38, ear: 0.2 }],
  [4,  { xs: -0.062, y: 56.4, sp: -3,  len: 12.5, arch: 1.8,  ha: 6,   nk: -22, ear: 0.9 }],
  [5,  { xs: -0.046, y: 55.4, sp: -4,  len: 12.6, arch: 1.9,  ha: 8,   nk: -20, ear: 0.9 }],
  [6,  { xs: 0.036,  y: 49.2, sp: -15, len: 13.6, arch: -0.5, ha: -6,  nk: -34, ear: 0.3, e: "i" }],
  [7,  { xs: 0.145,  y: 43.6, sp: -20, len: 14.1, arch: -1.5, ha: -12, nk: -26, ear: -0.4 }],
  [8,  { xs: 0.255,  y: 39.2, sp: -22, len: 14.3, arch: -1.7, ha: -15, nk: -18, ear: -0.6 }],
  [9,  { xs: 0.365,  y: 37.0, sp: -21, len: 14.1, arch: -1.4, ha: -14, nk: -14, ear: -0.6 }],
  [10, { xs: 0.475,  y: 36.6, sp: -17, len: 13.8, arch: -0.8, ha: -10, nk: -12, ear: -0.4 }],
  [11, { xs: 0.582,  y: 39.2, sp: -13, len: 13.5, arch: 0.0,  ha: -4,  nk: -16, ear: 0 }],
  [12, { xs: 0.679,  y: 43.4, sp: -9,  len: 13.2, arch: 0.8,  ha: 6,   nk: -24, ear: 0.4 }],
  [13, { xs: 0.774,  y: 48.0, sp: -5,  len: 13.0, arch: 1.4,  ha: 15,  nk: -32, ear: 0.7 }],
  [14, { xs: 0.868,  y: 52.0, sp: -3,  len: 12.8, arch: 1.8,  ha: 22,  nk: -36, ear: 0.9, e: "i" }],
  [15, { xs: 0.898,  y: 55.0, sp: -1,  len: 12.6, arch: 2.2,  ha: 24,  nk: -44, ear: 1.0 }],
  [16, { xs: 0.918,  y: 56.8, sp: 1,   len: 12.5, arch: 2.5,  ha: 20,  nk: -46, ear: 0.8 }],
  [18, { xs: 0.960,  y: 55.2, sp: -3,  len: 12.6, arch: 2.0,  ha: 14,  nk: -42, ear: 0.5 }],
  [20, { xs: 0.988,  y: 53.8, sp: -7,  len: 12.8, arch: 1.5,  ha: 4,   nk: -40, ear: 0.2 }],
  [22, { xs: 1,      y: 52.8, sp: -7,  len: 12.9, arch: 0.8,  ha: -4,  nk: -40, ear: 0 }],
  [24, { xs: 1,      y: 52.2, sp: -7,  len: 13.0, arch: 0.5,  ha: -7,  nk: -40, ear: -0.1 }],
  [26, { xs: 1,      y: 52.0, sp: -6,  len: 13.0, arch: 0.3,  ha: -8,  nk: -40, ear: 0 }],
  [LAST, { xs: 1,    y: 52.0, sp: -6,  len: 13.0, arch: 0.3,  ha: -8,  nk: -40, ear: 0 }],
]);

// ta：尾根朝向（屏幕 y 向下：180 正后，<180 下垂，>180 上翘）；curl：每节追加弯曲（正为上扬）
const TAIL_KF = track([
  [0,  { ta: 142, curl: 14 }],
  [3,  { ta: 138, curl: 13 }],
  [5,  { ta: 134, curl: 12 }],
  [7,  { ta: 160, curl: 10 }],
  [9,  { ta: 178, curl: 6 }],
  [11, { ta: 186, curl: 2 }],
  [13, { ta: 172, curl: 8 }],
  [15, { ta: 190, curl: 18 }],
  [17, { ta: 184, curl: 16 }],
  [19, { ta: 158, curl: 15 }],
  [21, { ta: 138, curl: 13 }],
  [23, { ta: 146, curl: 14 }],
  [26, { ta: 142, curl: 14 }],
  [LAST, { ta: 142, curl: 14 }],
]);

// 前腿：air=1 自由摆动（angle 相对肩，90 = 正下方，变大=向后）；air=0 踩在固定点
// 离地后先收到胸下，落地前再向前探出去
const FRONT_KF = track([
  [0,  { air: 0, angle: 92, ext: 0.95 }],
  [6,  { air: 0, angle: 92, ext: 0.95 }],
  [7,  { air: 1, angle: 104, ext: 0.86 }],
  [8,  { air: 1, angle: 100, ext: 0.64 }],
  [9,  { air: 1, angle: 94,  ext: 0.55 }],
  [10, { air: 1, angle: 90,  ext: 0.56 }],
  [11, { air: 1, angle: 88,  ext: 0.66 }],
  [12, { air: 1, angle: 78,  ext: 0.86 }],
  [13, { air: 1, angle: 66,  ext: 1.0 }],
  [14, { air: 0, angle: 62,  ext: 0.95, e: "i" }],
  [LAST, { air: 0, angle: 62, ext: 0.95 }],
]);

// 后腿：角度相对髋，180 = 正后方；ext <1 表示蜷起来
const HIND_KF = track([
  [0,  { air: 0, angle: 100, ext: 0.95 }],
  [6,  { air: 0, angle: 100, ext: 0.95 }],
  [7,  { air: 1, angle: 110, ext: 1.0 }],
  [8,  { air: 1, angle: 130, ext: 0.90 }],
  [9,  { air: 1, angle: 148, ext: 0.76 }],
  [10, { air: 1, angle: 160, ext: 0.64 }],
  [11, { air: 1, angle: 166, ext: 0.55 }],
  [12, { air: 1, angle: 168, ext: 0.52 }],
  [13, { air: 1, angle: 160, ext: 0.54 }],
  [14, { air: 1, angle: 148, ext: 0.60 }],
  [15, { air: 1, angle: 134, ext: 0.64 }],
  [16, { air: 1, angle: 120, ext: 0.62 }],
  [17, { air: 1, angle: 106, ext: 0.58 }],
  [18, { air: 1, angle: 94,  ext: 0.58 }],
  [19, { air: 1, angle: 88,  ext: 0.60 }],
  [20, { air: 0, angle: 102, ext: 0.95, e: "i" }],
  [LAST, { air: 0, angle: 102, ext: 0.95 }],
]);

const travelOf = (o) => Math.max(20, Math.min(58, o.reach));
const depthOf = (o) => Math.max(0.4, Math.min(1.6, o.depth));
const flexOf = (o) => Math.max(0.2, Math.min(1.8, o.tailFlex));

/** 身体姿势（纯函数；尾巴按时间延迟采样它）。 */
function bodyAt(f, o) {
  const k = BODY_KF(f), d = depthOf(o), travel = travelOf(o);
  const hip = [REST_HIP[0] + k.xs * travel, REST_HIP[1] + (k.y - REST_HIP[1]) * d];
  const sp = k.sp * DEG, dirx = Math.cos(sp), diry = Math.sin(sp);
  const neck = [hip[0] + dirx * k.len, hip[1] + diry * k.len];
  let nx = diry, ny = -dirx;
  if (ny < 0) { nx = -nx; ny = -ny; }
  const arch = k.arch * d;
  const ctrl = [(hip[0] + neck[0]) / 2 + nx * arch * 2, (hip[1] + neck[1]) / 2 + ny * arch * 2];
  const ha = k.ha * DEG;
  const na = k.nk * DEG;                           // 脖子绝对朝向（与口鼻解耦）
  const head = [neck[0] + Math.cos(na) * G.neck, neck[1] + Math.sin(na) * G.neck];
  return { hip, neck, ctrl, head, ha, na, ear: k.ear, travel };
}

/** 脊线上的点与朝下法向。 */
function spineFrame(B, t) {
  const u = 1 - t;
  const p = [
    u * u * B.hip[0] + 2 * u * t * B.ctrl[0] + t * t * B.neck[0],
    u * u * B.hip[1] + 2 * u * t * B.ctrl[1] + t * t * B.neck[1],
  ];
  const tx = 2 * u * (B.ctrl[0] - B.hip[0]) + 2 * t * (B.neck[0] - B.ctrl[0]);
  const ty = 2 * u * (B.ctrl[1] - B.hip[1]) + 2 * t * (B.neck[1] - B.ctrl[1]);
  const L = Math.hypot(tx, ty) || 1;
  let nx = -ty / L, ny = tx / L;
  if (ny < 0) { nx = -nx; ny = -ny; }
  return { p, n: [nx, ny] };
}

function ik2(ax, ay, tx, ty, L1, L2, poleSign) {
  const dx = tx - ax, dy = ty - ay;
  let d = Math.hypot(dx, dy);
  const maxd = (L1 + L2) * 0.9985;
  const ux = d > 1e-6 ? dx / d : 0, uy = d > 1e-6 ? dy / d : 1;
  if (d > maxd) d = maxd;
  const ex = ax + ux * d, ey = ay + uy * d;
  const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d || 1);
  const h = Math.sqrt(Math.max(0, L1 * L1 - along * along));
  return { kx: ax + ux * along - uy * poleSign * h, ky: ay + uy * along + ux * poleSign * h, ex, ey };
}

// ------------------------------------------------------------------ 栅格
function newRaster() {
  return { w: W, h: H, m: new Uint8Array(W * H), dim: new Uint8Array(W * H) };
}

function putPx(R, x, y, mat, dim) {
  if (x < 0 || y < 0 || x >= R.w || y >= R.h) return;
  const i = y * R.w + x;
  R.m[i] = mat;
  R.dim[i] = dim ? 1 : 0;
}

function capsule(R, a, b, ra, rb, matFn, dim) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = Math.max(1e-6, dx * dx + dy * dy);
  let nx = -dy, ny = dx;
  const nl = Math.hypot(nx, ny) || 1;
  nx /= nl; ny /= nl;
  if (ny < 0) { nx = -nx; ny = -ny; }
  const rm = Math.max(ra, rb);
  const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0]) - rm - 1)), x1 = Math.min(R.w - 1, Math.ceil(Math.max(a[0], b[0]) + rm + 1));
  const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1]) - rm - 1)), y1 = Math.min(R.h - 1, Math.ceil(Math.max(a[1], b[1]) + rm + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const u = clamp01(((px - a[0]) * dx + (py - a[1]) * dy) / L2);
      const r = ra + (rb - ra) * u;
      if (r <= 0) continue;
      const vx = px - (a[0] + dx * u), vy = py - (a[1] + dy * u);
      if (vx * vx + vy * vy > r * r) continue;
      const mat = matFn(u, (vx * nx + vy * ny) / r);
      if (mat) putPx(R, x, y, mat, dim);
    }
  }
}

function ellip(R, c, rx, ry, ang, matFn, dim) {
  const ca = Math.cos(ang), sa = Math.sin(ang), rr = Math.max(rx, ry);
  const x0 = Math.max(0, Math.floor(c[0] - rr - 1)), x1 = Math.min(R.w - 1, Math.ceil(c[0] + rr + 1));
  const y0 = Math.max(0, Math.floor(c[1] - rr - 1)), y1 = Math.min(R.h - 1, Math.ceil(c[1] + rr + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - c[0], dy = y + 0.5 - c[1];
      const u = (dx * ca + dy * sa) / rx, v = (-dx * sa + dy * ca) / ry;
      if (u * u + v * v > 1) continue;
      const mat = matFn(u, v);
      if (mat) putPx(R, x, y, mat, dim);
    }
  }
}

function poly(R, pts, matFn, dim) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
  x1 = Math.min(R.w - 1, Math.ceil(x1)); y1 = Math.min(R.h - 1, Math.ceil(y1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (!inside) continue;
      const mat = matFn(px, py);
      if (mat) putPx(R, x, y, mat, dim);
    }
  }
}

/** 把一个部件叠在已有像素上，并在它与已有实心像素的交界压 1px 墨线（尾巴从臀部断开）。 */
function outlined(R, drawFn) {
  const tmp = newRaster();
  drawFn(tmp);
  const cut = [];
  for (let y = 0; y < R.h; y++) {
    for (let x = 0; x < R.w; x++) {
      const i = y * R.w + x;
      if (tmp.m[i] || !R.m[i]) continue;
      const adj = (x > 0 && tmp.m[i - 1]) || (x < R.w - 1 && tmp.m[i + 1])
        || (y > 0 && tmp.m[i - R.w]) || (y < R.h - 1 && tmp.m[i + R.w]);
      if (adj) cut.push(i);
    }
  }
  for (let i = 0; i < tmp.m.length; i++) if (tmp.m[i]) { R.m[i] = tmp.m[i]; R.dim[i] = tmp.dim[i]; }
  for (const i of cut) R.m[i] = SEAM;
}

// ------------------------------------------------------------------ 画一只狐狸
function drawFox(f, o) {
  const R = newRaster();
  const B = bodyAt(f, o);
  const travel = B.travel;
  const flex = flexOf(o);
  const { hip, neck, head, ha } = B;
  const frontStart = REST_FRONT_TOE, frontEnd = REST_FRONT_TOE + travel;
  const hindStart = REST_HIND_TOE, hindEnd = REST_HIND_TOE + travel;
  const front = FRONT_KF(f), hind = HIND_KF(f);

  // ---- 四条腿
  const legOf = (isFront, far) => {
    const root = isFront
      ? [neck[0] - Math.cos(ha) * 1.0 - (far ? 1.6 : 0), neck[1] - Math.sin(ha) * 1.0 + 1.8 - (far ? 1.0 : 0)]
      : [hip[0] - (far ? 2.6 : 0), hip[1] + (far ? 1.2 : 0) - 0.4];
    const kf = isFront ? front : hind, air = kf.air;
    let end, knee, foot;
    if (isFront) {
      if (air < 0.5) {
        const toeX = (f <= 6 ? frontStart : frontEnd) + (far ? -3.0 : 0);
        const J = ik2(root[0], root[1], toeX - 2.4, 69.5, G.frontArm[0], G.frontArm[1], 1);
        knee = [J.kx, J.ky]; end = [J.ex, J.ey];
        foot = [end[0] + 2.4, end[1] + 2.2];
      } else {
        const L = (G.frontArm[0] + G.frontArm[1]) * (kf.ext ?? 0.95);
        const a = kf.angle * DEG, off = far ? 1.4 : 0;
        const tgt = [root[0] + Math.cos(a) * (L - off), root[1] + Math.sin(a) * (L - off)];
        const J = ik2(root[0], root[1], tgt[0], Math.min(tgt[1], 68.2), G.frontArm[0], G.frontArm[1], 1);
        knee = [J.kx, J.ky]; end = [J.ex, J.ey];
        const bl = Math.hypot(end[0] - root[0], end[1] - root[1]) || 1;
        foot = [end[0] + ((end[0] - root[0]) / bl) * 1.9 + 0.6, end[1] + ((end[1] - root[1]) / bl) * 1.9 + 0.6];
      }
      return { root, knee, end, foot, air };
    }
    if (air < 0.5) {
      const toeX = (f <= 6 ? hindStart : hindEnd) + (far ? -2.8 : 0);
      const J = ik2(root[0], root[1], toeX - 0.7, 66.4, G.hindLeg[0], G.hindLeg[1], -1);
      knee = [J.kx, J.ky]; end = [J.ex, J.ey];
      foot = [end[0] + 0.7, end[1] + G.meta * 1.02];
    } else {
      const L = (G.hindLeg[0] + G.hindLeg[1]) * (kf.ext ?? 0.9);
      const a = kf.angle * DEG, off = far ? 1.6 : 0;
      const tgt = [root[0] + Math.cos(a) * (L - off), root[1] + Math.sin(a) * (L - off)];
      const J = ik2(root[0], root[1], tgt[0], Math.min(tgt[1], 65.2), G.hindLeg[0], G.hindLeg[1], -1);
      knee = [J.kx, J.ky]; end = [J.ex, J.ey];
      const bl = Math.hypot(end[0] - root[0], end[1] - root[1]) || 1;
      foot = [end[0] + ((end[0] - root[0]) / bl) * G.meta, Math.min(71.7, end[1] + ((end[1] - root[1]) / bl) * G.meta)];
    }
    return { root, knee, end, foot, air };
  };

  const L = {
    ff: legOf(true, true), fn: legOf(true, false),
    hf: legOf(false, true), hn: legOf(false, false),
  };

  const drawLeg = (Lg, isFront, dim) => {
    const k = dim ? 0.78 : 1; // 远侧腿细一圈，藏在近侧腿后面
    if (isFront) {
      capsule(R, Lg.root, Lg.knee, 2.2 * k, 1.5 * k, () => BODY, dim);
      capsule(R, Lg.knee, Lg.end, 1.55 * k, 1.30 * k, (u) => (u < 0.72 ? BODY : SOCK), dim);
      capsule(R, Lg.end, Lg.foot, 1.30 * k, 1.25 * k, () => SOCK, dim);
    } else {
      capsule(R, Lg.root, Lg.knee, 3.2 * k, 2.1 * k, (u, v) => (v > 0.3 && u > 0.15 && !dim ? CREAM : BODY), dim);
      capsule(R, Lg.knee, Lg.end, 1.60 * k, 1.35 * k, (u) => (u < 0.76 ? BODY : SOCK), dim);
      capsule(R, Lg.end, Lg.foot, 1.35 * k, 1.30 * k, () => SOCK, dim);
    }
  };

  // ---- 尾巴点列（从臀上部发出，不要长在座位底下，否则和臀部连成一块）
  const tp = [[hip[0] - 2.2, hip[1] + 1.2]];
  {
    const sway = tailSway(f) * flex;
    let ang = (TAIL_KF(f).ta + sway) * DEG;
    for (let i = 0; i < G.tailSeg.length; i++) {
      const lagTa = TAIL_KF(Math.max(0, f - i * 0.72)).ta;
      const curl = (TAIL_KF(f).curl * flex) * DEG;
      const a = (lagTa + sway * (1 - i * 0.12)) * DEG + curl * (i + 1) * 0.55;
      ang = i === 0 ? a : ang * 0.3 + a * 0.7;
      tp.push([tp[i][0] + Math.cos(ang) * G.tailSeg[i], tp[i][1] + Math.sin(ang) * G.tailSeg[i]]);
    }
  }

  // ---- 远侧腿 → 尾 → 躯干 → 近侧腿 → 脖子 → 头
  drawLeg(L.hf, false, 1);
  drawLeg(L.ff, true, 1);

  // 躯干：沿脊线生成轮廓多边形（上缘 + 下缘）
  const N = 10;
  const topPts = [], botPts = [], creamPts = [];
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1), F = spineFrame(B, t);
    const tOff = TORSO_TOP[i], bOff = TORSO_BOT[i];
    topPts.push([F.p[0] - F.n[0] * tOff, F.p[1] - F.n[1] * tOff]);
    botPts.push([F.p[0] + F.n[0] * bOff, F.p[1] + F.n[1] * bOff]);
    const mid = bOff - 1.5;
    creamPts.push([F.p[0] + F.n[0] * mid, F.p[1] + F.n[1] * mid]);
  }
  poly(R, [...topPts, ...botPts.slice().reverse()], () => BODY, 0);
  ellip(R, [hip[0] - 0.2, hip[1] + 0.4], 3.6, 3.4, 0, (u, v) => (v > 0.3 ? CREAM : BODY), 0);
  ellip(R, [neck[0] - 2.0, neck[1] + 2.1], 3.6, 4.0, 0, (u, v) => (v > 0.05 ? CREAM : BODY), 0);
  poly(R, [...creamPts, ...botPts.slice().reverse()], () => CREAM, 0);

  outlined(R, (T) => {
    for (let i = 0; i < G.tailSeg.length; i++) {
      const r0 = G.tailR[i], r1 = G.tailR[i + 1] ?? 2.0;
      const last = i === G.tailSeg.length - 1;
      capsule(T, tp[i], tp[i + 1], r0, r1, (u) => (last && u > 0.45 ? CREAM : BODY), 0);
    }
  });

  drawLeg(L.hn, false, 0);
  drawLeg(L.fn, true, 0);

  // ---- 脖子
  capsule(R, [neck[0] - 1.0, neck[1] + 0.6], [head[0] - Math.cos(B.na) * 2.2, head[1] - Math.sin(B.na) * 2.2],
    2.9, 2.6, (u, v) => (v > 0.2 ? CREAM : BODY), 0);

  // ---- 头（局部坐标 u 向前、v 向下）
  const ca = Math.cos(ha), sa = Math.sin(ha);
  const loc = (u, v) => [head[0] + u * ca - v * sa, head[1] + u * sa + v * ca];
  const lp = (pts) => pts.map(([u, v]) => loc(u, v));

  // 远耳
  const farShift = (pts) => lp(pts.map(([u, v]) => [u + 2.7, v + 1.5]));
  poly(R, farShift(EAR_NEAR), () => BODY, 1);
  poly(R, farShift(EAR_IN), () => INNER, 1);

  // 头骨与口鼻轮廓
  poly(R, lp(HEAD_POLY), (x, y) => {
    const u = (x - head[0]) * ca + (y - head[1]) * sa;
    const v = -(x - head[0]) * sa + (y - head[1]) * ca;
    return v > 0.6 || u > 2.6 ? CREAM : BODY;
  }, 0);
  // 鼻梁上的一道红褐
  poly(R, lp(HEAD_BRIDGE), () => BODY, 0);
  // 口鼻下部奶白
  poly(R, lp(HEAD_MUZZLE), () => CREAM, 0);
  // 鼻头
  poly(R, lp([[6.5, -0.4], [7.5, -0.2], [7.4, 0.9], [6.3, 0.8]]), () => NOSE, 0);
  // 嘴线
  capsule(R, loc(3.8, 1.40), loc(6.4, 0.85), 0.45, 0.45, () => SOCK, 0);
  // 眼
  poly(R, lp([[0.9, -2.7], [2.5, -2.5], [2.5, -1.1], [0.9, -1.3]]), () => EYE, 0);

  // 近耳
  poly(R, lp(EAR_NEAR), () => BODY, 0);
  poly(R, lp(EAR_TIP), () => SOCK, 0);
  poly(R, lp(EAR_IN), () => INNER, 0);

  return { R };
}

/** 落地站稳之后尾巴还在摆，最后几帧才停。 */
function tailSway(f) {
  const t = (f - 21) / FPS;
  if (t <= 0) return 0;
  // 阻尼摆：到最后一帧振幅已衰减到亚像素，尾巴自然停住（不用硬截断）
  return 12 * Math.exp(-t * 7.0) * Math.sin(t * 19);
}

// ------------------------------------------------------------------ 上色
function toneOf(R, x, y) {
  let dT = 0;
  for (let k = y - 1; k >= 0 && R.m[k * R.w + x] && dT < 4; k--) dT++;
  let dB = 0;
  for (let k = y + 1; k < R.h && R.m[k * R.w + x] && dB < 4; k++) dB++;
  let t = 2;
  if (dT === 0) t = 0;
  else if (dT === 1) t = 1;
  if (dB === 0) t = 3;
  else if (dB === 1 && dT >= 2) t = 3;
  return t;
}

function paint(p, R, pal) {
  const ink = pal[15];
  const px = (x, y, c) => p.px(x - OX, y - OY, c);
  for (let y = 0; y < R.h; y++) {
    for (let x = 0; x < R.w; x++) {
      const i = y * R.w + x, mat = R.m[i];
      if (!mat) continue;
      const base = RAMP[mat];
      let c;
      if (ONE[mat] !== undefined) c = pal[base];
      else {
        let t = toneOf(R, x, y);
        if (R.dim[i]) t = Math.min(3, t + 2);
        c = pal[base + t];
      }
      px(x, y, c);
    }
  }
  for (let y = 0; y < R.h; y++) {
    for (let x = 0; x < R.w; x++) {
      const i = y * R.w + x;
      if (R.m[i]) continue;
      const up = y > 0 && R.m[i - R.w], dn = y < R.h - 1 && R.m[i + R.w];
      const lf = x > 0 && R.m[i - 1], rt = x < R.w - 1 && R.m[i + 1];
      if (up || dn || lf || rt) px(x, y, ink);
    }
  }
}

// ------------------------------------------------------------------ 模块
export const meta = {
  name: "赤狐短扑_deepseekv4.1flash",
  desc: "侧视像素红狐的一次短扑：压低蓄力、后腿蹬地、腾空伸展、前爪先落地压肩，后腿收进来再站稳，尾巴滞后收势。",
  tags: ["兽", "赤狐", "扑击", "角色", "像素"],
  size: [W, H],
  origin: [OX, OY],
  duration: (LAST + 1) / FPS,
  loop: false,
  fps: FPS,
  params: {
    seed: { type: "int", min: 0, max: 2147483647, default: 7 },
    palette: { type: "color[]", min: 16, default: PAL },
    reach: { type: "number", min: 20, max: 58, default: 55 },
    depth: { type: "number", min: 0.4, max: 1.6, default: 1 },
    tailFlex: { type: "number", min: 0.2, max: 1.8, default: 1 },
  },
  options: { seed: 7, palette: PAL, reach: 55, depth: 1, tailFlex: 1 },
};

export function create(o = {}) {
  const pal = (o.palette ?? PAL).map((c) => hex(c) >>> 0);
  return {
    draw(p, t) {
      const f = Math.max(0, Math.min(LAST, t * FPS));
      paint(p, drawFox(f, o).R, pal);
    },
  };
}
