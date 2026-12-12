import { fit } from "../../core/color.js";
import { clamp, lerp, rng, smooth, TAU } from "../../core/math.js";

// 色阶：土 → 茎 → 叶（8 级绿），再跳到花心黄、花瓣深粉、花瓣高光。
// 植物和花瓣共用一条 12 级色板，绿色只走 1~8，花瓣走 9~11，这样整张图不会出现两种互不相干的调子。
const PAL = ["#0c1109", "#161f0d", "#222f10", "#2e4113", "#3b5417", "#4a691b",
  "#5b801f", "#6f9a26", "#88b62f", "#f0c65f", "#d98ba6", "#ffd6e1"];
const duration = 2.8;
const defaults = { palette: PAL, seed: 12, height: 1, petals: 6, sway: 1 };
const knob = (min, max) => ({ type: "number", min, max, default: 1 });

export const meta = {
  name: "小花生长 · 种子到绽放",
  desc: "种子落地裂壳，嫩芽顶土抽茎，两片叶子展开后结蕾开花，开完在风里摇摆。一次性播放。",
  size: [160, 160], origin: [80, 136], duration, fps: 30, loop: false,
  tags: ["plant", "flower", "grow", "bloom", "oneshot"],
  options: defaults,
  params: {
    palette: { type: "color[]", min: PAL.length, default: PAL },
    seed: { type: "int", min: 0, max: 2147483647, default: defaults.seed },
    height: knob(0.75, 1.25),
    petals: { type: "int", min: 5, max: 8, default: 6 },
    sway: knob(0, 1.6),
  },
};

// 时间轴（秒）：落地 → 裂壳 → 抽茎 → 展叶 → 结蕾 → 开花 → 摇摆
const LAND = 0.34, CRACK = 0.56, SPROUT = 0.62, STAND = 1.66, BUD = 1.5, BLOOM = 1.95, FULL = 2.38;
const STEM_H = 72;

// 生长量：先缓入缓出抽到满高，再叠一个很快衰减的回弹，顶到 1.06 再回来。
function growth(t) {
  if (t < SPROUT) return 0;
  const g = smooth(0, 1, clamp((t - SPROUT) / (STAND - SPROUT)));
  const d = Math.max(0, t - STAND);
  return clamp(0.05 + g * (1 + 0.06 * Math.exp(-5 * d) * Math.sin(17 * d)), 0, 1.08);
}

// 风力：抽茎时只有很轻的抖，花开了才吹得起来。
const wind = (t, o) => smooth(0, 1, clamp((t - BUD) / 0.9)) * o.sway;

// 茎上参数 u（0 根 / 1 顶）对应的位置。风摆乘 u^1.7，根部几乎不动。
function stemAt(u, g, t, o) {
  const bend = (Math.sin(TAU * t * 0.42) * 0.8 + Math.sin(TAU * t * 0.75 + 1.9) * 0.32) * 6 * wind(t, o)
    + (1 - g) * Math.sin(TAU * t * 2.4 + 0.7) * 1.5;
  return [
    bend * Math.pow(u, 1.7) + 2 * Math.pow(u, 2) * o.sway + 1.2 * Math.sin(u * 1.5) * g,
    -STEM_H * o.height * g * u,
  ];
}

// 叶子 / 花瓣通用的梭形填充：沿中轴采样，按 sin 曲线给半宽，逐点填垂直的一行。
function lens(p, x0, y0, ang, len, wid, color, alpha = () => 1) {
  const cx = Math.cos(ang), cy = Math.sin(ang), px = -cy, py = cx;
  const n = Math.max(2, Math.round(len * 1.6));
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const hw = wid * Math.pow(Math.sin(Math.PI * u), 0.7);
    const ax = x0 + cx * len * u, ay = y0 + cy * len * u;
    if (hw < 0.45) {
      p.dot(ax, ay, color(u, 0), alpha(u, 0));
      continue;
    }
    const steps = Math.max(2, Math.round(hw * 2));
    for (let j = 0; j <= steps; j++) {
      const k = -hw + 2 * hw * (j / steps), rel = Math.abs(k) / hw;
      p.dot(ax + px * k, ay + py * k, color(u, rel), alpha(u, rel));
    }
  }
}

// 地面：一小撮翻起来的土 + 碎石，阴影只压在茎根一圈。
function ground(p, C) {
  p.ellipse(0, 3.2, 20, 4.2, C(1));
  p.ellipse(-1, 2.2, 16, 3.4, C(2));
  p.ellipse(-3, 1.4, 9, 1.8, C(3), 0.5);
  p.ellipse(0, 1.2, 5, 1.4, C(0), 0.55);              // 根部的土缝
  for (let i = 0; i < 6; i++) {
    const a = Math.PI + (i / 6) * Math.PI;
    p.dot(Math.cos(a) * (14 + (i % 3) * 3), 2.4 + Math.sin(a) * 3.4, C(i % 2 ? 2 : 3));
  }
  p.dot(-8, 0.6, C(3));
  p.dot(9, 1.4, C(3));
}

// 种子：椭圆 + 侧面高光；落地时扬一小撮土。
function seed(p, C, t) {
  if (t > CRACK + 0.12) {                              // 壳裂开后留两瓣在土面上
    p.dot(-2.2, 0, C(2)); p.dot(-2.8, -0.4, C(3)); p.dot(-1.6, -0.6, C(1));
    p.dot(1.9, 0.2, C(2)); p.dot(2.5, -0.2, C(3));
    return;
  }
  const fall = clamp(t / LAND, 0, 1);
  const bounce = t > LAND ? Math.max(0, 5 * Math.sin(Math.PI * clamp((t - LAND) / 0.16))) : 0;
  const y = -95 * (1 - fall * fall) + 1 - bounce;
  const wig = t > CRACK - 0.1 ? Math.sin((t - CRACK) * 90) * 0.8 * (t < CRACK ? 1 : 0) : 0;  // 裂壳前抖两下
  if (t > LAND) {
    const s = 1 - (t - LAND) / 0.3;
    p.ellipse(0, 2.5, 7 * s, 2.4 * s, C(0), 0.45);
  } else {
    for (let i = 1; i <= 3; i++) p.dot(-0.2, y - 3.6 * i, C(2), 0.5 - i * 0.12);  // 下落拖影
  }
  p.ellipse(wig, y, 2.1, 2.9, C(1));
  p.ellipse(wig, y, 1.4, 2.2, C(0));
  p.dot(wig - 1.1, y - 1.2, C(4));
  p.dot(wig - 0.5, y - 2.1, C(3));
  p.dot(wig + 1.2, y + 0.6, C(2));
  if (t > CRACK) {                                     // 裂口
    p.dot(wig - 0.6, y - 2.4, C(4));
    p.dot(wig + 0.5, y - 2.8, C(5), 0.6);
  }
  if (t > LAND && t < LAND + 0.34) {
    const k = 1 - (t - LAND) / 0.34;
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (i / 6) * Math.PI, d = 3 + (1 - k) * 9;
      p.dot(Math.cos(a) * d, 1 + Math.sin(a) * d * 0.5, C(2), k);
    }
  }
}

function stem(p, C, g, t, o, axis = stemAt) {
  const H = STEM_H * o.height * g;
  if (H < 0.6) return;
  const young = 1 - smooth(0.12, 0.45, g);             // 嫩芽期整根偏亮，长成后转深
  for (let y = 0; y >= -H; y -= 1) {                   // 逐行取值，茎才不会断成一串点
    const u = clamp(-y / H, 0, 1);
    const x = Math.round(axis(u, g, t, o)[0]);
    const w = 2;                                       // 2px 通体，根部靠土堆收口
    const tip = u > 0.94;
    for (let k = 0; k < w; k++) {
      const dark = k === 0, lit = k === w - 1;
      const c = tip ? (lit ? 8 : 6) : dark ? (young > 0.5 ? 3 : 2) : (lit ? (young > 0.5 ? 7 : 5) : 4);
      p.dot(x + k, y, C(c));
    }
  }
}

// 一片叶子：随 open 从贴茎的芽尖卷开、翻到外面。side=-1 朝左，+1 朝右。
function leaf(p, C, g, t, o, uAt, side, open, axis = stemAt, turn = 0) {
  if (open <= 0.01 || g <= 0.02) return;
  const [bx, by] = axis(uAt, g, t, o);
  const out = side > 0 ? -0.85 : -Math.PI + 0.85;      // 朝上外张的角度
  const ang = lerp(-Math.PI / 2 + side * 0.18, out, open) + turn;
  const len = 19 * open * (0.85 + 0.15 * o.height), wid = 4 * open;
  lens(p, bx, by, ang, len, wid, (u, rel) => {
    if (u < 0.05) return C(4);
    return rel > 0.66 ? C(6) : C(7);
  }, (u) => (u > 0.95 ? 0.55 : 1));
  const cx = Math.cos(ang), cy = Math.sin(ang);        // 叶脉
  for (let i = 2; i < len - 2; i++) p.dot(bx + cx * i, by + cy * i, C(8), 0.5);
}

// 花瓣：内段压深一级，外缘提亮，尖端留高光；每片带一点相位差轻轻颤。
function petal(p, C, cx, cy, ang, len, wid, open) {
  if (open <= 0.01) return;
  lens(p, cx, cy, ang, len, wid, (u, rel) => {
    if (rel > 0.72) return C(10);
    if (u > 0.88) return C(11);
    return u < 0.2 ? C(10) : C(11);
  }, (u) => (u > 0.97 ? 0.6 : 1));
}

function flower(p, C, g, t, o, axis = stemAt) {
  if (g <= 0.05) return;
  const [tx, ty] = axis(1, g, t, o);
  const [bx, by] = axis(0.92, g, t, o);
  const tilt = Math.atan2(tx - bx, -(ty - by)) * 0.8;   // 花头跟茎的切线同向倾斜
  const open = smooth(0, 1, clamp((t - BLOOM) / (FULL - BLOOM)));
  const bud = smooth(0, 1, clamp((t - BUD) / 0.35));
  const hx = tx + Math.sin(tilt) * 2.5, hy = ty - Math.cos(tilt) * 2.5;

  if (open < 0.98) {                                    // 花苞：绿色水滴，顶上透出一点粉
    const k = (1 - open) * bud;
    const r = 2.8 + 1.8 * bud;
    p.ellipse(hx, hy - r * 0.6, r * 0.95, r * 1.5 * (1 - 0.35 * open), C(5));
    p.ellipse(hx + 0.6, hy - r * 0.9, r * 0.5, r * 0.9, C(6));
    p.dot(hx - 0.6, hy - r * 1.6, C(open > 0.25 ? 10 : 7), clamp(k + 0.4));
    p.dot(hx + 0.5, hy - r * 1.9, C(7), 0.5);
  }

  const ang0 = tilt;
  // 花萼：把花头接回茎上，别让花像浮空的棒棒糖
  p.ellipse(hx, hy + 2.2, 1.9, 1.3, C(4));
  p.dot(hx - 1.2, hy + 1.4, C(5));
  for (let i = 0; i < o.petals; i++) {
    const wob = Math.sin(TAU * (t * 0.9 + i * 0.37)) * 0.06 * wind(t, o);
    const a = ang0 + (i / o.petals) * TAU + Math.PI / 2 + wob;
    const len = (10.5 + (i % 2) * 1.3) * lerp(0.15, 1, open) * (0.9 + 0.1 * o.height);
    petal(p, C, hx, hy, a, len, 3.6 * lerp(0.4, 1, open), open);
  }

  if (open > 0.2) {                                     // 花心
    const r = 2.8 * smooth(0.2, 1, open) * (1 + 0.05 * Math.sin(TAU * t * 1.3));
    p.circle(hx, hy, r, C(10));
    p.circle(hx, hy, r - 1, C(9));
    p.dot(hx - 0.7, hy - 0.7, C(11));
    p.light(hx, hy, C(9), 0.1);
  }
}

// 开花那一下向外炸的亮屑，之后留几粒花粉在花周围飘。
function motes(p, C, t, g, o) {
  if (t < BLOOM) return;
  const k = clamp((t - BLOOM) / 0.6, 0, 1);
  const [tx, ty] = stemAt(1, g, t, o);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + 0.4, d = 4 + 16 * k * (0.7 + 0.3 * Math.sin(i * 2.1));
    p.dot(tx + Math.cos(a) * d, ty - 5 + Math.sin(a) * d, C(i % 3 ? 11 : 9), 1 - k);
  }
  for (let i = 0; i < 5; i++) {
    const ph = i * 0.73;
    const x = tx + Math.sin(TAU * (t * 0.35 + ph)) * (8 + i * 2);
    const y = ty - 6 - ((t * 5 + i * 7) % 26);
    const tw = 0.5 + 0.5 * Math.sin(TAU * (t * 1.7 + ph));
    if (tw < 0.4) continue;
    p.dot(x, y, tw > 0.8 ? C(11) : C(9), tw);
  }
}

export function create(o) {
  const colors = fit(o.palette, PAL.length);
  const C = (i) => colors[clamp(Math.round(i), 0, colors.length - 1)];
  const R = rng(o.seed, 5);
  const jitter = R.range(-0.03, 0.03);                  // 用种子轻微错开两片叶的节奏

  return {
    drawBack(p, t) {
      ground(p, C);
    },
    draw(p, t) {
      const g = growth(t);
      seed(p, C, t);
      stem(p, C, g, t, o);
      const leafA = smooth(0, 1, clamp((t - 0.98) / 0.34));
      const leafB = smooth(0, 1, clamp((t - 1.22 + jitter) / 0.34));
      leaf(p, C, g, t, o, 0.34, -1, leafA);
      leaf(p, C, g, t, o, 0.56, 1, leafB);
      flower(p, C, g, t, o);
      motes(p, C, t, g, o);
    },
  };
}

// Reuse the last sampled bloom pose without replaying detached pollen or growth.
export function createMatureFlower(palette) {
  const colors = fit(palette, PAL.length);
  const C = (i) => colors[i];
  const t = (Math.round(meta.duration * meta.fps) - 1) / meta.fps;
  const g = growth(t);
  return {
    drawBack(p) { ground(p, C); },
    draw(p, bend, turnA, turnB) {
      const axis = (u) => {
        const [x, y] = stemAt(u, g, t, defaults);
        return [x + bend * u ** 1.85, y];
      };
      seed(p, C, t);
      stem(p, C, g, t, defaults, axis);
      leaf(p, C, g, t, defaults, 0.34, -1, 1, axis, turnA);
      leaf(p, C, g, t, defaults, 0.56, 1, 1, axis, turnB);
      flower(p, C, g, t, defaults, axis);
    },
  };
}
