import { TAU, clamp, ease, hex, lerp, rand, seg, smooth, wrap } from "../../../tools/vfx-gen/core/index.js";

// Native vfx-gen coordinates: (0, 0) maps to canvas pixel (96, 80).
const FPS = 25, CRUSH = 14, RELEASE = 18, EMPTY = 35, PITCH = .76;
export const meta = {
  name: "黑日反爆", size: [192, 160], origin: [96, 80], fps: FPS, duration: 36 / FPS, loop: false,
  options: { pass: "all", seed: 2718 },
  params: { pass: { type: "string", enum: ["all", "wave", "core", "debris"] } },
};

const [voidInk, violetBlack, rind, rock, indigo, plum, mulberry, orchid, magenta, rose, lilac, pearl,
  bronze, blushGold, paleGold, platinum] = [
  "#10071c", "#1d0b2e", "#2d1443", "#41224e", "#563279", "#6b285e", "#8f366f", "#a955ac",
  "#c34a89", "#e776a9", "#cba0eb", "#f2bcd7", "#a46777", "#da9c96", "#f9d7aa", "#fff5df",
].map(hex);

const xy = (r, a, pitch = PITCH) => [r * Math.cos(a), r * Math.sin(a) * pitch];
const grad = (ramp, u) => ramp[Math.min(ramp.length - 1, Math.floor(clamp(u) * ramp.length))];
const curve = (knots, t) => {
  const i = Math.min(knots.length - 2, Math.floor(clamp(t) * (knots.length - 1)));
  return lerp(knots[i], knots[i + 1], clamp(t) * (knots.length - 1) - i);
};
const coreSize = f => f >= CRUSH ? [14, 6, 2.7, 2.7][f - CRUSH] ?? 0
  : 4 + 19 * ease.outCubic(seg(f, 0, 7)) + 2 * Math.sin(f * .24);

function blackSun(p, f) {
  if (f >= RELEASE + 4) return;
  if (f >= 16) {
    const b = f - RELEASE;
    if (b < 0) {
      // The two identical frames are a deliberate hold, with the intake completely stopped.
      p.poly([[-6, 0], [-2, -1], [0, -4], [2, -1], [5, 0], [1, 1], [0, 3], [-2, 1]], mulberry);
      p.poly([[-3, 0], [0, -2.7], [2.8, 0], [0, 2.4]], rose);
      p.rect(-1, -1, 2, 2, pearl);
    } else if (b <= 1) {
      const a = -.42, length = b ? 15 : 12;
      const pt = (x, y) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
      p.poly([[-length, 1], [-5, -1], [-7, -5], [-2, -3], [0, -9], [2, -3], [6, -3],
        [length - 1, 0], [4, 2], [8, 5], [2, 4], [-1, 9], [-2, 4], [-8, 4]].map(q => pt(...q)), b ? magenta : blushGold);
      p.poly([[-7, 0], [-2, -1], [0, -5], [2, -1], [7, 0], [2, 1], [0, 5], [-2, 1]].map(q => pt(...q)),
        b ? paleGold : platinum);
    } else {
      p.poly([[-4, 1], [0, -2], [2, -1], [1, 0], [4, 2], [-1, 1]], b === 2 ? rose : plum);
      if (b === 2) p.px(1, -1, pearl);
    }
    return;
  }

  const r = coreSize(f);
  // The body is dense ink. All the light is cut into the rim and a few discrete corona barbs.
  const edge = a => r + (Math.sin(3 * a + f * .17) * .58 + Math.sin(7 * a - f * .20) * .53) * Math.min(1, r / 10);
  const twist = f * .13;
  p.shade(-r - 2, -r - 2, r + 2, r + 2, (x, y) => {
    const yy = y / .93, a = Math.atan2(yy, x), d = Math.hypot(x, yy), gap = edge(a) - d;
    if (gap < 0) return;
    const lit = Math.cos(a + 1.94) * .64 + Math.cos(a * 3 + twist) * .23;
    if (f <= 1 && gap < 1) return lit > .25 ? orchid : mulberry;
    if (gap < .95 + Math.max(0, lit) * 1.02) {
      if (f >= CRUSH) return lit > .10 ? pearl : rose;
      return lit > .51 ? lilac : lit > .15 ? orchid : lit < -.53 ? mulberry : magenta;
    }
    if (gap < 2.8 + Math.max(0, lit) * .7) return lit > .38 ? mulberry : lit > -.2 ? plum : rind;
    const current = a + twist - (gap / r) * 2.8;
    if (r > 12 && gap < 7 && Math.sin(current * 4) > .79 + gap / 55) return lit > -.04 ? rind : violetBlack;
    if (x - y * .52 < -r * .44 && gap < r * .45 && Math.cos(current * 2) > -.18) return violetBlack;
    return voidInk;
  });

  if (r < 10) return;
  const barbs = [[-2.96, .20, 6], [-2.45, .30, 3.6], [-1.50, .25, 5.8], [-.33, .14, 4.3],
    [.34, .37, 6.8], [1.53, .23, 4.5], [2.02, .29, 5.8]];
  for (const [i, [theta, width, lift]] of barbs.entries()) {
    const a = theta + f * .034, h = lift * smooth(1, 7, f) * (1 - .67 * smooth(12, 15, f));
    if (h < 1.1) continue;
    const point = (d, offset) => xy(edge(a + offset) + d, a + offset, .93);
    p.poly([point(-1, -width * .62), point(h * .62, -width * .33), point(h, -width * 1.27),
      point(h * .52, width * .45), point(.1, width), point(-1.2, width * .41)], i < 3 ? plum : mulberry);
    p.polyline([point(-.65, -width * .44), point(h * .37, -width * .22), point(h * .49, -width * .52)],
      i < 3 ? orchid : rose);
  }
}

// Crown sectors, in turns. Their staggered gaps, bevels and scallops are part of the silhouette.
const sectors = [
  [-.028, .083, 7.6, .7, .62], [.098, .222, 9.8, 1.7, .28], [.242, .324, 5.8, -.4, .54],
  [.351, .466, 8.9, .1, .72], [.482, .596, 7.0, -.6, .35], [.621, .684, 5.4, -2.2, .45],
  [.696, .820, 8.3, -.6, .30], [.851, .958, 7.7, 1.0, .65],
];
const radii = [12, 29, 46, 60, 69, 73, 76, 78, 80, 81.6, 83, 84, 85];
const waveRadius = b => curve(radii, b / (radii.length - 1));
const heat = [
  [plum, magenta, blushGold, paleGold, platinum], [plum, magenta, blushGold, paleGold, platinum],
  [plum, magenta, blushGold, paleGold, platinum], [plum, magenta, blushGold, paleGold, platinum],
  [rind, mulberry, rose, blushGold, platinum], [rind, mulberry, magenta, blushGold, paleGold],
  [violetBlack, plum, mulberry, magenta, rose], [violetBlack, rind, plum, mulberry, orchid],
  [violetBlack, rind, plum, mulberry, magenta], [violetBlack, rind, plum, mulberry, orchid],
  [violetBlack, rind, plum, indigo, mulberry], [violetBlack, rind, plum, indigo, mulberry],
  [violetBlack, rind, rind, indigo, indigo],
];

function crown(p, b, seed) {
  if (b < 0 || b >= radii.length) return;
  const r = waveRadius(b), palette = heat[b], size = r + 7;
  const decay = smooth(4, 12, b);
  const widthScale = lerp(b === 0 ? .81 : 1.16, .13, decay);
  // Polar rasterization keeps edges on the native grid without using stroked vector outlines.
  p.shade(-size, -size * PITCH, size, size * PITCH, (x, y) => {
    const yy = y / PITCH, d = Math.hypot(x, yy);
    if (d < r - 25 || d > size) return;
    const a = Math.atan2(yy, x);
    const turn = a / TAU - b * .0016;
    for (const [i, [from, to, mass, kick, tooth]] of sectors.entries()) {
      const u = wrap(turn - from, 1) / (to - from);
      const fray = decay * (.16 + rand(seed, i, 2) * .16);
      if (u < fray * .6 || u > 1 - fray || (b >= 10 && (i + b) % 4 === 0)) continue;
      const tip = i % 2 === 0 ? u : 1 - u;
      const crest = clamp(1 - Math.abs((tip - tooth) / (tip < tooth ? .22 : .08)));
      const notch = clamp(1 - Math.abs((tip - .79) / .093));
      const shelf = curve([-.8, 1.75, .45, 1.0, -1.9], tip);
      const silhouette = r + kick + (shelf + crest * 4.0 - notch * 1.1) * Math.min(1, r / 34);
      const back = silhouette - d;
      const taper = curve([.07, .64, .98, .57, .22], tip);
      const width = (mass * taper + crest * 3.2) * widthScale;
      if (back >= 0 && back < width) {
        // Cracks enter from the trailing edge, then remove whole chunks of the crest.
        const split = u + back / Math.max(1, width) * (i % 2 ? -.17 : .14);
        if (b >= 5 && u > .23 && (Math.abs(split - .55) < decay * .14 ||
          (b >= 8 && Math.abs(split - .76) < decay * .13))) return;
        const h = back / Math.max(.6, width);
        if (h < .43) return palette[h < .22 && (b < 4 || tip < .62) ? 4 : 3];
        if (h < .7) return palette[2];
        return palette[h < .9 || (i & 1) ? 1 : 0];
      }
      if (b > 0 && b < 10 && tip > .16 && tip < .79 && !(tip > .45 && tip < .50)) {
        const tongue = Math.sin((tip - .16) / .63 * Math.PI);
        const shed = width + 2.0 + tongue * (b < 4 ? 4.6 : 3.7 + decay * 3);
        if (back > shed && back < shed + (mass * .4 * tongue + crest) * (1 - decay)) {
          return palette[crest > .48 && b < 4 ? 3 : back - shed < 1.15 ? 2 : 1];
        }
      }
      return;
    }
  });

  // Short ejecta from the crest, spread over time instead of all coming from its center.
  for (let i = 0; i < 29; i++) {
    const birth = 1 + (i % 6), life = 2 + Math.floor(rand(seed, i, 27) * 4), age = b - birth;
    if (age < 0 || age >= life) continue;
    const a = (i + rand(seed, i, 25) * .84) / 29 * TAU;
    const d = Math.min(88, waveRadius(birth) - 2 + age * lerp(2, 11, rand(seed, i, 28)));
    const cur = xy(d, a + age * .016), end = xy(d - (age === 0 ? 3 : 2), a + age * .020);
    p.line(...end, ...cur, age === 0 && b < 5 ? paleGold : age < 2 ? rose : mulberry);
  }
}

// Three signature silhouettes (fork, cleaver, notch) plus supporting obsidian chips.
// Same contour and facets are carried through intake, crest contact, and the outward tumble.
const stones = [
  { outline: [[-5,-2],[-2,-3],[5,-2],[2,0],[5,2],[-2,3],[-5,1]], facet: [[-5,-2],[-2,-3],[5,-2],[1,0],[-2,1]],
    edge: [[-4,-2],[-2,-3],[4,-2]], scar: [[-2,1],[0,0],[2,0]], tint: magenta },
  { outline: [[-5,1],[-3,-3],[1,-4],[5,-1],[3,2],[-1,4]], facet: [[-3,-3],[1,-4],[5,-1],[0,1],[-2,-1]],
    edge: [[-3,-3],[1,-4],[4,-2]], scar: [[0,0],[0,2],[-2,2]], tint: lilac },
  { outline: [[-5,-1],[-1,-3],[1,-1],[4,-3],[5,1],[0,4],[-3,2]], facet: [[-5,-1],[-1,-3],[1,-1],[0,1],[-3,1]],
    edge: [[-4,-1],[-1,-3],[0,-2]], scar: [[1,-1],[2,0],[2,1]], tint: rose },
  { outline: [[-4,-2],[0,-3],[4,0],[1,3],[-3,1]], facet: [[-4,-2],[0,-3],[3,-.5],[-1,1]],
    edge: [[-3,-2],[0,-3],[2,-1.4]], scar: [[-1,1],[1,1]], tint: orchid },
  { outline: [[-5,0],[-2,-2],[4,-1],[2,2],[-1,2]], facet: [[-4,0],[-2,-2],[4,-1],[0,.5]],
    edge: [[-3,-1],[-1,-2],[3,-1]], scar: [[-1,1],[1,1]], tint: magenta },
];

const leads = [
  // Release heading, start radius, start offset, twist, capture radius, reach, turn speed, size, silhouette.
  [.36, 67, 0, 1.14, 11.0, 84, .21, 1.47, 0],
  [2.74, 71, 1, 1.44, 16.2, 87, -.23, 1.51, 1],
  [4.53, 61, 1, 1.37, 13.2, 80, -.22, 1.46, 2],
  [1.68, 73, 2, 1.05, 13.7, 79, .18, .90, 3],
  [3.72, 71, 1, 1.60, 10.3, 83, .27, .92, 4],
  [5.70, 76, 2, 1.55, 17.1, 85, .21, .83, 3],
  [2.12, 53, 3, 1.54, 12.0, 70, -.25, .76, 4],
];

function drawStone(p, data, x, y, scale, turn, stage, cold) {
  const s = Math.sin(turn), c = Math.cos(turn);
  const local = ([dx, dy]) => [x + (dx * c - dy * s) * scale, y + (dx * s + dy * c) * scale];
  p.poly(data.outline.map(local), cold >= 2 ? rind : cold ? rock : indigo);
  if (scale < .35) return;
  p.poly(data.facet.map(local), stage === 2 ? blushGold : stage === 1 ? bronze
    : cold > 1 ? indigo : cold ? plum : data.tint === lilac ? orchid : mulberry);
  p.polyline(data.edge.map(local), stage === 2 ? paleGold : stage === 1 ? pearl
    : cold > 1 ? mulberry : cold ? orchid : data.tint);
  if (scale > .65) p.polyline(data.scar.map(local), stage ? paleGold : cold ? rind : violetBlack);
}

function intake(q, f) {
  const [heading, start, delay, curl, clampRadius] = q;
  const t = seg(f, delay, 16);
  // Gentle drift speeds up into the well; both polar components are eased.
  const r = lerp(start, clampRadius, .22 * t + .78 * t ** 2.64);
  const a = heading - curl * (1 - (.18 * t + .82 * t ** 1.70));
  return { r, a, pos: xy(r, a) };
}

function debris(p, f, chips) {
  for (const [i, q] of chips.entries()) {
    const [heading, , delay, , arrest, reach, spin, size, style, ttl = 35] = q;
    const major = i < leads.length, data = stones[style];
    if (f < delay || f >= ttl) continue;
    if (f < 16) {
      const state = intake(q, f), sample = t => intake(q, t).pos;
      const face = (1 - .44 * smooth(12, 16, f)) * (.65 + .35 * smooth(delay, delay + 3, f));
      if (state.r < coreSize(f) + 2) continue;
      if (f > delay + 1) {
        const tail = major ? 2.1 + 1.35 * smooth(4, 13, f) : 1.3 + .85 * smooth(6, 14, f);
        const back = Math.max(delay, f - tail);
        const path = [sample(back), sample(lerp(back, f, .43)), sample(lerp(back, f, .72)), state.pos];
        if (major && f > 5) p.line(...path[2], ...path[3], grad([plum, mulberry, orchid], smooth(6, 14, f)));
        p.polyline(path.slice(0, major ? 3 : 4), major ? mulberry : plum);
        if (major && f >= 8 && i % 3 !== 2) {
          const [x, y] = sample(back - .8);
          p.px(x, y, magenta);
        }
      }
      if (major) drawStone(p, data, ...state.pos, size * face, state.a + .5 + spin * f * .46, 0, 0);
      else if (size > .47) p.poly([[state.pos[0]-1.5,state.pos[1]], [state.pos[0],state.pos[1]-1.3],
        [state.pos[0]+size*3,state.pos[1]], [state.pos[0],state.pos[1]+1.2]], i % 3 ? orchid : rose);
      else p.px(...state.pos, i % 2 ? mulberry : orchid);
      continue;
    }

    // At the pause the fragments have crossed the dark face. Each reappears on the frame
    // the expanding crown reaches its radius, using the same polar path endpoint and silhouette.
    const b = f - RELEASE;
    const hit = arrest <= radii[0] + 1 ? 0 : arrest <= radii[1] ? 1 : 2;
    const age = b - hit;
    if (age < 0) continue;
    const flight = [10.2, 13.1, 15.4, 10.9, 11.9, 14.7, 11.1][i] ?? 10.8;
    const distance = arrest + (reach - arrest) * ease.outCubic(clamp((age + .44) / flight));
    const a = heading + spin * .33 * smooth(0, 10, age);
    const [x, y] = xy(distance, a);
    const height = (age < 8 ? Math.sin(Math.PI * (age + .6) / 9) : 0) * (major ? 6 : 2.6);
    const position = [x, y - height];
    const hot = age < 1;
    if (age < 8) {
      const pull = xy(distance - lerp(11, 3, age / 8), a - spin * .18);
      const far = xy(distance - lerp(20, 8, age / 8), a - spin * .43);
      p.poly([far, [pull[0], pull[1]-1], position, [pull[0],pull[1]+1]], age < 3 ? plum : rind);
      p.line(...pull, ...position, hot ? blushGold : age < 3 ? magenta : mulberry);
    }
    if (major) {
      const t = smooth(ttl - 6, ttl - 1, f);
      const thinning = .92 + .08 * Math.cos(age * .86 + i);
      if (t > .91) {
        p.px(x, y, i === 1 ? orchid : mulberry);
        if (i === 0 || i === 1) p.px(x - 2, y + 1, rind);
      } else drawStone(p, data, ...position, size * thinning * (1 - .82 * t),
        heading + .5 + spin * (7.36 + age * 1.52), age === 0 ? 2 : age === 1 ? 1 : 0,
        t > .69 ? 2 : f >= 29 ? 1 : 0);
    } else if (size > .48 && age < 6) {
      p.poly([[x-1,y-height], [x,y-height-1.25], [x+2,y-height], [x+.8,y-height+1.25]], hot ? blushGold : age < 3 ? rose : orchid);
    } else p.px(...position, age < 3 ? rose : age < 8 ? mulberry : plum);
  }
}

export function create({ pass, seed }) {
  const chips = [...leads.map((q, i) => [...q, [35, 35, 34, 33, 32, 34, 31][i]]),
    ...Array.from({ length: 19 }, (_, i) => [
      (i + rand(seed, i, 3) * .82) / 19 * TAU, lerp(38, 79, rand(seed, i, 4)), 2 + i % 5,
      lerp(.8, 1.78, rand(seed, i, 5)), lerp(9, 26, rand(seed, i, 6)), lerp(58, 85, rand(seed, i, 7)),
      lerp(-.30, .29, rand(seed, i, 8)), lerp(.25, .62, rand(seed, i, 9)), i % stones.length, 26 + i % 5,
    ])];
  return {
    draw(p, t) {
      const f = Math.floor(t * FPS + 1e-6);
      if (f >= EMPTY) return;
      if (pass === "all" || pass === "wave") crown(p, f - RELEASE, seed);
      if (pass === "all" || pass === "core") blackSun(p, f);
      if (pass === "all" || pass === "debris") debris(p, f, chips);
    },
  };
}
