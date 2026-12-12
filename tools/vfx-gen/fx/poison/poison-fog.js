import { fit } from "../../core/color.js";
import { clamp, lerp, rng, smooth, TAU, tileFbm, wrap } from "../../core/math.js";

// 毒雾色阶：暗沼绿 → 酸绿 → 黄绿高光。12 级，雾体按级数分层，不靠降 alpha 做渐变。
const PAL = ["#0a1207", "#0e1d0a", "#142a0e", "#1b3b12", "#234e16", "#2c621a",
  "#37781f", "#448f25", "#54a72c", "#68bf36", "#8edb52", "#c2f68a"];
const duration = 2.4;
const popAt = 0.78;
const defaults = { palette: PAL, seed: 7, density: 1, bubbles: 1, rise: 1 };
const knob = (min, max) => ({ type: "number", min, max, default: 1 });

export const meta = {
  name: "毒雾 · 地面翻涌",
  desc: "贴地毒雾分层翻涌，雾顶抽出毒气丝、雾中冒泡炸成酸绿飞沫，孢子光点漂浮。原地不动，首尾无缝循环。",
  size: [224, 144], origin: [112, 120], duration, fps: 30, loop: true,
  tags: ["poison", "fog", "mist", "loop", "area"],
  options: defaults,
  params: {
    palette: { type: "color[]", min: PAL.length, default: PAL },
    seed: { type: "int", min: 0, max: 2147483647, default: defaults.seed },
    density: knob(0.55, 1.35),
    bubbles: knob(0, 1.5),
    rise: knob(0.65, 1.30),
  },
};

// 雾堆包络：中间略高、向外摊平再收口，轮廓才是"一摊雾"而不是一座绿山。
const mound = (x) => 46 * Math.pow(Math.cos(clamp(Math.abs(x) / 88, 0, 1) * Math.PI * 0.5), 0.9);

function plan(seed, o) {
  const R = rng(seed, 3);
  const billows = [], crest = [], low = [];
  for (let i = 0, n = Math.round(9 * o.density); i < n; i++) {
    const x = R.range(-78, 78);
    billows.push({
      x, y: -mound(x) * R.range(0.3, 0.62) * o.rise - 8, r: R.range(7, 12) * lerp(1, o.rise, 0.5),
      tone: R.int(7, 8),
      sway: R.range(1.6, 5), bob: R.range(0.8, 2.4), ph: R.next(), ph2: R.next(), freq: R.int(1, 2), salt: R.range(0, 12),
    });
  }
  // 雾顶的亮团：压低到包络线以下，免得硬边戳出轮廓变成"菜叶"
  for (let i = 0, n = Math.round(7 * o.density); i < n; i++) {
    const x = R.range(-64, 64);
    crest.push({
      x, y: -mound(x) * R.range(0.5, 0.72) * o.rise - 4, r: R.range(4, 7) * lerp(1, o.rise, 0.5),
      tone: 9, flat: 1.6,
      sway: R.range(1.2, 3.4), bob: R.range(0.8, 2.2), ph: R.next(), ph2: R.next(), freq: R.int(1, 2), salt: R.range(0, 12),
    });
  }
  for (let i = 0, n = Math.round(5 * o.density); i < n; i++) {
    const x = R.range(-58, 58);
    low.push({
      x, y: R.range(-13, -9), r: R.range(4, 6.5) * lerp(1, o.rise, 0.5), tone: 6,
      sway: R.range(2, 6), bob: R.range(0.6, 1.6), ph: R.next(), ph2: R.next(), freq: R.int(1, 2), salt: R.range(0, 12),
    });
  }

  const bubbles = [];
  for (let i = 0, n = Math.round(10 * o.bubbles); i < n; i++) {
    bubbles.push({
      x: R.range(-62, 62), r: R.range(1.4, 3.1), top: R.range(9, 30) * lerp(1, o.rise, 0.5),
      at: R.next(), life: R.range(0.34, 0.58), ph: R.next(),
    });
  }

  const spores = [];
  for (let i = 0; i < 30; i++) {
    spores.push({
      x: R.range(-92, 92), y0: R.range(0, 42), span: R.range(26, 42),
      amp: R.range(1, 3.5), freq: R.int(1, 2), ph: R.next(),
    });
  }

  const wisps = [];
  for (let i = 0; i < 6; i++) {
    const x = R.range(-74, 74);
    wisps.push({
      x, y: -mound(x) * R.range(0.75, 0.98) * o.rise, len: R.range(7, 16),
      amp: R.range(2, 5.5), tilt: R.range(-6, 6), ph: R.next(), freq: R.int(1, 2),
    });
  }
  return { billows, crest, low, bubbles, spores, wisps };
}

// 雾体：贴地一条会起伏的雾带。两路 tileFbm（横向压扁）分别管内部层次和两端收口，
// 时间上按整周期平移噪声，所以相位 1 能无缝接回相位 0。上缘用 alpha 渐隐，让它散开而不是切平。
function body(p, C, phase, o) {
  const seed = 21 + (o.seed % 97);
  p.shade(-98, -68, 98, 8, (lx, ly, out) => {
    const n = tileFbm(lx * 0.05, ly * 0.08 + phase * 9, 0, 9, seed, 3);
    const cut = tileFbm(lx * 0.09, ly * 0.11 + phase * 6, 0, 6, seed + 5, 2);
    const top = -mound(lx + 5 * cut) * o.rise * (0.55 + 0.45 * (0.5 + 0.5 * n));
    const bottom = 0.8 + 5.5 * Math.cos(clamp(Math.abs(lx) / 96, 0, 1) * Math.PI * 0.5) + 2 * cut;
    if (ly < top || ly > bottom) return;
    const depth = clamp((ly - top) / Math.max(9, -top + 4));
    // 细噪声打散色阶交界，否则会读成一圈圈台地
    const thin = tileFbm(lx * 0.13, ly * 0.17 + phase * 11, 0, 11, seed + 7, 2);
    const t = depth + 0.3 * n + 0.1 * thin;
    out.c = C(t < 0.07 ? 10 : t < 0.2 ? 9 : t < 0.45 ? 8 : t < 0.74 ? 6 : 5);
    // 只在顶缘 9px 和两端渐稀：雾体内部保持实心，靠色阶分层出体积；底边直接落在接地弧线上
    out.a = smooth(0, 9, ly - top) * smooth(0, 16, -top);
  });
}

// 外圈挥发的雾粒：雾顶上方 12px 内只有噪声高的位置散着零星颗粒。
// 这里不能用低 alpha 铺满，否则整片会变成规则网点。
function vapor(p, C, phase, o) {
  const seed = 21 + (o.seed % 97);
  p.shade(-98, -80, 98, 6, (lx, ly, out) => {
    const n = tileFbm(lx * 0.05, ly * 0.08 + phase * 9, 0, 9, seed, 3);
    const crest = -mound(lx) * o.rise * (0.55 + 0.45 * (0.5 + 0.5 * n));
    const top = crest - 12;
    if (ly < top || ly > crest || mound(lx) * o.rise < 6) return;   // 只在雾顶那一条里散
    const grain = tileFbm(lx * 0.21, ly * 0.23 + phase * 13, 0, 13, seed + 11, 2);
    if (grain < 0.3) return;
    out.c = C(smooth(0, 12, ly - top) < 0.45 ? 5 : 6);
    out.a = grain > 0.52 ? 1 : 0.6;
  });
}

// 翻涌的雾团：横向拉扁的椭圆，上缘浅一级；轮廓靠角度抖动起伏，边缘不压暗（压暗会读成灌木）。
function puff(p, q, C, phase) {
  const x = q.x + q.sway * Math.sin(TAU * (phase * q.freq + q.ph));
  const y = q.y + q.bob * Math.sin(TAU * (phase * q.freq + q.ph2));
  const r = q.r * (1 + 0.09 * Math.sin(TAU * (phase + q.ph2)));
  const rx = r * (q.flat ?? 1.35), ry = r * 0.8, E = rx * 1.3;
  p.shade(Math.floor(x - E), Math.floor(y - ry * 1.4), Math.ceil(x + E), Math.ceil(y + ry * 1.4), (lx, ly, o) => {
    const d = Math.hypot((lx - x) / rx, (ly - y) / ry);
    const ang = Math.atan2((ly - y) / ry, (lx - x) / rx);
    const wob = 1 + 0.15 * Math.sin(3 * ang + q.salt + phase * TAU)
      + 0.08 * Math.sin(5 * ang - q.salt * 2 - phase * TAU * 2);
    if (d > wob) return;
    const up = clamp(0.5 - ((ly - y) / ry) * 0.6);      // 1 = 顶部，0 = 底部
    o.c = C(clamp(q.tone + (up > 0.58 ? 1 : 0), 0, PAL.length - 1));
    o.a = 1;
  });
}

// 上升的丝状毒气：从雾顶抽出去，越往上越淡越细；摆动按整数频率走，相位 1 时接回相位 0。
function wisp(p, w, C, phase) {
  const sway = Math.sin(TAU * (phase * w.freq + w.ph));
  for (let k = 0; k <= w.len; k += 1) {
    const u = k / w.len;
    const x = w.x + w.tilt * u * u + w.amp * sway * Math.sin(Math.PI * Math.min(1, u * 1.15));
    const y = w.y - k;
    const a = (1 - u) * 0.8;
    if (a <= 0.1) continue;
    p.dot(x, y, C(u < 0.35 ? 7 : u < 0.7 ? 9 : 10), a);
  }
}

function bubble(p, b, C, phase) {
  const k = wrap(phase - b.at, 1) / b.life;
  if (k >= 1) return;
  const x = b.x + Math.sin(TAU * (phase * 2 + b.ph)) * 1.4;
  if (k < popAt) {
    const u = k / popAt, y = -b.top * u, r = b.r * (0.5 + 0.5 * u);
    if (r < 1.1) p.px(x, y, C(7));
    else {
      p.ring(x, y, r, 1, C(5));
      p.dot(x - r * 0.45, y - r * 0.55, C(10));
      p.dot(x + r * 0.4, y + r * 0.35, C(7));
    }
    p.glow(x, y, 3, C(8), 0.14);
    return;
  }
  const u = (k - popAt) / (1 - popAt);                 // 破泡：酸绿飞沫四散变淡
  const y = -b.top;
  for (let j = 0; j < 6; j++) {
    const a = TAU * (j / 6) + b.ph * TAU, d = 1.5 + 8 * u;
    p.dot(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.72, j % 2 ? C(9) : C(7), (1 - u) * 0.95);
  }
}

export function buildSound(o) {
  const fps = o.fps ?? meta.fps;
  const { bubbles } = plan(o.seed, o);
  return { cues: [
    { t: 0, soundId: "poison-bed", gain: .67 + .29 * o.density, durationMs: duration * 1000 },
    ...bubbles.map(b => {
      const phase = wrap(b.at + b.life * popAt, 1);
      const frame = Math.ceil(phase * duration * fps - 1e-9) % Math.round(duration * fps);
      return { t: frame / fps, soundId: "bubble-rise", gain: .30 + b.r * .15,
        soundX: b.x + Math.sin(TAU * (phase * 2 + b.ph)) * 1.4, character: { radius: b.r } };
    }),
  ] };
}

export function create(o) {
  const colors = fit(o.palette, PAL.length);
  const C = (i) => colors[clamp(Math.round(i), 0, colors.length - 1)];
  const { billows, crest, low, bubbles, spores, wisps } = plan(o.seed, o);

  return {
    drawBack(p, t) {
      const phase = wrap(t / duration, 1);
      vapor(p, C, phase, o);
      body(p, C, phase, o);
      for (const q of billows) puff(p, q, C, phase);
    },
    draw(p, t) {
      const phase = wrap(t / duration, 1);
      for (const q of low) puff(p, q, C, phase);
      for (const q of crest) puff(p, q, C, phase);
      for (const w of wisps) wisp(p, w, C, phase);
      for (const b of bubbles) bubble(p, b, C, phase);
      for (const s of spores) {
        const tw = 0.5 + 0.5 * Math.sin(TAU * (phase * 3 + s.ph * 2));
        if (tw < 0.28) continue;
        const y = -2 - wrap(s.y0 + phase * s.span, s.span);
        const x = s.x + s.amp * Math.sin(TAU * (phase * s.freq + s.ph));
        p.dot(x, y, tw > 0.78 ? C(11) : C(9), tw);
        if (tw > 0.86) p.glow(x, y, 3, C(9), 0.16);
      }
    },
  };
}
