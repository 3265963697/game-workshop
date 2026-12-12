import { ease, lerp, rng, seg, smooth } from "../../core/math.js";
import { fit } from "../../core/color.js";
import { flameCurl, flameRibbon, flameSweep } from "../../lib/flame-ribbon.js";
import { starburst } from "../../lib/burst.js";

const PAL = ["#260d1c", "#641426", "#a81f28", "#e33524", "#f94c1e",
  "#ff7220", "#ff9b24", "#ffc84a", "#ffec86", "#fff9d2"];
const slashAt = 0.14, releaseAt = 0.35, impactAt = 0.76, end = 1.50;
const hitX = 190, hitY = -66;
const arc = flameSweep({ x: -9, y: -49, rx: 68, ry: 39, tilt: -0.21, from: 2.73, to: 5.96 });
const below = flameSweep({ x: 57, y: -48, rx: 100, ry: 34, tilt: -0.12, from: 2.62, to: 0.16 });

export const meta = {
  name: "炎之呼吸 · 伍之型 炎虎",
  desc: "白热刀弧卷出焰虎，虎头张口扑击，命中后裂成四散余烬。",
  tags: ["fire", "slash", "tiger", "anime"],
  size: [384, 216],
  origin: [124, 174],
  fps: 30,
  duration: end,
  loop: false,
  options: { palette: PAL, seed: 52, intensity: 1, embers: 1 },
  params: {
    palette: { type: "color[]", min: PAL.length, default: PAL },
    seed: { type: "int", min: 0, max: 2147483647, default: 52 },
    intensity: { type: "number", min: 0.8, max: 1.2, default: 1 },
    embers: { type: "number", min: 0.25, max: 1.25, default: 1 },
  },
};

function pose(t) {
  const u = seg(t, releaseAt, impactAt);
  const travel = 0.28 * ease.outCubic(u) + 0.72 * ease.inQuad(u);
  return {
    x: lerp(26, 126, travel),
    y: -73 - 13 * Math.sin(Math.PI * u) + 7 * u,
    sx: lerp(0.58, 1, smooth(0, 0.38, u)) * lerp(1, 1.10, u),
    sy: lerp(0.52, 1, smooth(0, 0.38, u)) * lerp(1, 0.91, u),
    jaw: 9 * smooth(0.05, 0.75, u),
  };
}

// Thin trailing tip to broad root. Three nested flame bands leave open gaps in the wake.
function stream(p, C, tail, bend, root, width, heat, phase, seed) {
  const sections = Array.from({ length: 17 }, (_, i) => {
    const u = i / 16, v = 1 - u;
    const dx = 2 * (v * (bend[0] - tail[0]) + u * (root[0] - bend[0]));
    const dy = 2 * (v * (bend[1] - tail[1]) + u * (root[1] - bend[1]));
    const norm = Math.hypot(dx, dy) || 1;
    const nx = -dy / norm, ny = dx / norm;
    const wave = (Math.sin(u * 13 + phase + seed) + 0.23 * Math.sin(u * 28 - phase * 0.7 + seed)) * Math.sin(u * Math.PI) * (width * 0.27);
    const x = v * v * tail[0] + 2 * v * u * bend[0] + u * u * root[0] + nx * wave;
    const y = v * v * tail[1] + 2 * v * u * bend[1] + u * u * root[1] + ny * wave;
    const span = Math.sin(Math.PI * u) ** 0.62 * width * (0.44 + u * 0.68);
    return { x, y, nx, ny, span };
  });
  const heatDrop = Math.round((1 - heat) * 4);
  const opacity = smooth(0.025, 0.33, heat);
  for (const [band, spread, shift, start] of [[3, 1.2, 0, 0], [5, 0.81, -0.13, 2], [7, 0.38, -0.30, 5], [9, 0.115, -0.40, 8]]) {
    const edge = (s, sign) => {
      const d = s.span * (shift + sign * spread);
      return [s.x + s.nx * d, s.y + s.ny * d];
    };
    const run = sections.slice(start);
    p.poly([...run.map(s => edge(s, 1)), ...run.map(s => edge(s, -1)).reverse()],
      C(Math.max(1, band - heatDrop)), opacity);
  }
}

// Near ear, striped forehead, broad muzzle and hinged lower jaw are separate color plates.
const face = [
  [2, [[-55,26],[-44,6],[-34,-10],[-32,-24],[-29,-33],[-30,-47],[-26,-54],[-17,-55],[-8,-50],[-4,-39],[9,-41],[23,-39],[37,-47],[43,-45],[43,-36],[39,-28],[47,-20],[47,-14],[56,-12],[65,-7],[67,0],[62,9],[53,14],[39,17],[25,24],[13,32],[-8,38],[-26,33],[-46,37],[-34,26]]],
  [4, [[-48,27],[-32,7],[-27,-23],[-23,-33],[-25,-45],[-23,-50],[-15,-50],[-9,-44],[-8,-35],[9,-37],[25,-34],[36,-40],[39,-39],[35,-28],[42,-22],[44,-14],[51,-10],[62,-5],[63,2],[58,8],[50,11],[36,14],[24,22],[4,29],[-16,31],[-35,30]]],
  [5, [[-38,23],[-25,3],[-24,-17],[-18,-25],[-7,-32],[12,-34],[27,-30],[36,-24],[37,-17],[43,-9],[56,-6],[60,1],[55,6],[42,7],[26,16],[12,22],[-6,26],[-22,21],[-33,26]]],
  [7, [[-28,16],[-16,1],[-17,-13],[-8,-23],[7,-31],[22,-28],[36,-23],[40,-13],[50,-8],[58,-4],[62,1],[57,6],[45,8],[34,13],[22,14],[9,22],[-7,22],[-18,15]]],
  [8, [[4,-24],[19,-26],[32,-23],[38,-15],[43,-12],[53,-10],[60,-5],[54,-2],[43,-3],[34,-9],[20,-8],[8,-11]]],
  [8, [[21,1],[33,-4],[46,-1],[58,1],[55,7],[47,10],[39,9],[34,13],[21,15],[12,10]]],
  [6, [[-18,-28],[-23,-39],[-21,-46],[-15,-46],[-11,-41],[-11,-34]]],
  [1, [[-18,-32],[-20,-39],[-18,-43],[-14,-41],[-12,-36]]],
  [7, [[-26,-34],[-28,-44],[-26,-50],[-22,-52],[-18,-52],[-22,-48],[-24,-44],[-23,-38]]],
  [6, [[32,-31],[37,-40],[41,-43],[40,-37],[36,-31]]],
  [3, [[-9,-30],[7,-35],[18,-32],[27,-28],[16,-28],[10,-26],[19,-22],[5,-24],[-2,-22]]],
  [2, [[-26,-17],[-16,-23],[-7,-24],[-11,-18],[-12,-14],[-4,-10],[-18,-12],[-25,-8]]],
  [3, [[-29,0],[-18,-7],[-9,-5],[-14,-2],[0,1],[-16,1],[-26,7],[-37,20]]],
  [3, [[-8,9],[0,5],[16,3],[12,8],[2,10],[-5,17],[-14,18]]],
  [2, [[13,-14],[19,-20],[31,-18],[38,-15],[33,-11],[27,-9],[21,-11]]],
  [9, [[17,-14],[23,-15],[31,-15],[34,-14],[28,-12],[24,-12]]],
  [1, [[27,-16],[29,-15],[28,-12],[26,-12]]],
  [9, [[19,-20],[26,-22],[34,-20],[31,-19],[25,-19]]],
  [1, [[52,-7],[60,-8],[65,-5],[66,0],[62,3],[56,0]]],
  [8, [[56,-7],[62,-6],[64,-4],[57,-4]]],
  [5, [[35,1],[42,-1],[44,0],[42,2],[37,3]]],
  [5, [[39,5],[46,3],[49,4],[46,6],[42,7]]],
];

function drawTiger(p, C, t, o, trails) {
  const materialize = smooth(releaseAt, 0.48, t);
  const rupture = smooth(impactAt + 0.03, 0.97, t);
  const heat = materialize * (1 - rupture);
  if (heat <= 0.025) return;
  const s = pose(t), phase = t * 23;
  const shift = rupture * 7;
  const P = ([x, y]) => [s.x + x * s.sx * (1 - rupture * 0.22) + shift, s.y + y * s.sy * (1 - rupture * 0.34)];
  const drop = Math.round((1 - heat) * 4);
  const a = smooth(0.03, 0.59, heat);
  const poly = (pts, band) => p.poly(pts.map(P), C(Math.max(0, band - drop)), a);
  for (const [i, fl] of trails.entries()) {
    const sway = Math.sin(phase + fl.phase);
    const r = fl.root, b = fl.bend, tip = fl.tail;
    const reach = (0.65 + 0.35 * materialize) * (1 + rupture * 0.09);
    stream(p, C, P([tip[0] * reach, tip[1] + sway * 8]), P([b[0], b[1] + sway * 4]),
      P([r[0], r[1]]), fl.width * o.intensity * (0.65 + 0.35 * materialize) * (1 - 0.35 * rupture),
      heat * fl.heat * (1 - rupture * (i % 3) * 0.22), phase, i * 1.7);
  }

  // Two forepaws extend below the face, keeping the luminous silhouette open between them.
  const reach = 16 * smooth(0.48, impactAt, t);
  stream(p, C, P([-107, 39]), P([-55, 19]), P([16 + reach, 47]), 11 * o.intensity, heat * 0.73, phase, 8);
  poly([[-41,43],[-21,38],[1,32],[17+reach,37],[23+reach,42],[23+reach,49],[16+reach,52],[6+reach,47],[-12,46],[-31,51]], 4);
  poly([[-25,44],[-10,39],[10+reach,39],[19+reach,43],[19+reach,47],[10+reach,45],[-2+reach,45],[-18,47]], 7);
  poly([[15+reach,43],[22+reach,43],[24+reach,48],[21+reach,49]], 8);

  stream(p, C, P([-144, 51]), P([-97, 29]), P([-33, 57]), 12 * o.intensity, heat * 0.68, phase, 9);
  poly([[-73,46],[-54,42],[-33,42],[-20,46],[-4+reach,57],[5+reach,59],[9+reach,63],[7+reach,67],[-7+reach,66],[-21,62],[-43,57],[-69,56],[-86,60]], 3);
  poly([[-67,49],[-47,45],[-30,46],[-17,51],[-3+reach,57],[5+reach,60],[5+reach,63],[-4+reach,63],[-24,56],[-43,52]], 6);
  poly([[-6+reach,58],[3+reach,59],[8+reach,63],[6+reach,64],[1+reach,62]], 8);

  const j = s.jaw;
  poly([[13,15],[26,13],[31,18+j*0.64],[43,19+j],[50,17+j],[53,20+j],[50,25+j],[44,28+j],[28,31+j*0.66],[15,33],[-2,32]], 2);
  poly([[18,19],[28,20+j*0.48],[42,24+j*0.8],[51,20+j],[47,27+j],[34,29+j*0.75],[23,28+j*0.46],[12,30]], 6);
  poly([[29,23+j*0.62],[43,25+j*0.88],[49,23+j],[44,28+j],[34,28+j*0.82]], 8);
  for (const [band, pts] of face) poly(pts, band);
  // Keep the mouth's dark gap open, with two pale fangs growing out of its edges.
  poly([[29,11],[44,10],[60,7],[55,12],[47,14],[43,18+j],[33,17+j*0.58],[25,17]], 0);
  poly([[46,10],[53,9],[51,15+j*0.39],[48,17+j*0.25]], 9);
  poly([[36,13],[40,12],[40,17+j*0.28],[37,16+j*0.28]], 8);
  poly([[43,22+j*0.74],[44,18+j*0.63],[48,21+j*0.78]], 8);
  if (heat > 0.60) {
    const [x, y] = P([26,-14]);
    p.glow(x, y, 8, C(8), heat * 0.28);
  }
}

function drawSlashes(p, C, t, o) {
  for (const [i, [sweep, at, travel, width, decay]] of [
    [arc, slashAt, 0.24, 0.235, 0.26], [below, 0.28, 0.30, 0.16, 0.31],
  ].entries()) {
    if (t <= at || t >= at + travel + decay) continue;
    const head = ease.outQuad(seg(t, at, at + travel));
    const spent = seg(t, at + travel, at + travel + decay);
    const tail = Math.max(0, head - 0.88) + 0.78 * ease.inQuad(spent);
    const w = width * o.intensity;
    const heat = (1 - spent) ** 0.75 * (i ? 0.83 : 1);
    for (let k = 0; k < 6; k++) {
      const r = rng(o.seed, i, k), u = 0.24 + k * 0.126;
      if (u >= head || u < tail + 0.07) continue;
      flameCurl(p, C, sweep, { u, r: 1 + w * r.range(0.93, 1.66) + spent * 0.17,
        length: r.range(0.08, 0.16), flare: r.range(0.1, 0.25), width: w * 0.22, heat: heat * 0.82 });
    }
    flameRibbon(p, C, sweep, { tail, head, width: w, heat, drift: spent * 0.11, seed: o.seed + i * 11, time: t - at });
  }
}

function buildEmbers(o) {
  const items = [];
  for (const [i, [path, at, dt]] of [[arc, slashAt, 0.24], [below, 0.28, 0.30]].entries()) {
    for (let k = 0; k < Math.round(27 * o.embers); k++) {
      const r = rng(o.seed, 20 + i, k), u = r.range(0.07, 0.99);
      const [x, y] = path.point(u, r.range(0.98, 1.21));
      items.push({ x, y, at: at + dt * ease.inQuad(u) + r.range(0.01, 0.09),
        vx: r.range(8, 66), vy: r.range(-65, 30), life: r.range(0.15, 0.38), size: r.range(0.6, 1.9) });
    }
  }
  for (let k = 0; k < Math.round(38 * o.embers); k++) {
    const r = rng(o.seed, 92, k), at = r.range(0.40, 0.76), s = pose(at);
    items.push({ x: s.x + r.range(-87, 27), y: s.y + r.range(-51, 48), at,
      vx: r.range(-118, -12), vy: r.range(-70, 37), life: r.range(0.19, 0.46), size: r.range(0.6, 2.1) });
  }
  for (let k = 0; k < Math.round(63 * o.embers); k++) {
    const r = rng(o.seed, 144, k), bias = r.next();
    items.push({ x: hitX - r.range(0, 28), y: hitY + r.range(-13, 15), at: impactAt + r.range(0, 0.12),
      vx: bias < 0.48 ? r.range(-165, -35) : r.range(-15, 77),
      vy: r.range(-133, 92), life: r.range(0.23, 0.65), size: r.range(0.65, 2.55) });
  }
  return items;
}

function drawEmbers(p, C, t, items) {
  for (const m of items) {
    const age = t - m.at, u = age / m.life;
    if (u <= 0 || u >= 1) continue;
    const k = (1 - u) ** 0.72, drift = age * (1 - u * 0.37);
    const x = m.x + drift * m.vx, y = m.y + drift * m.vy + 38 * age * age;
    const dx = m.vx * 0.025 * k, dy = m.vy * 0.025 * k;
    if (m.size > 1.3 && k > 0.35) p.line(x - dx, y - dy, x, y, C(Math.floor(2 + k * 4)), k);
    p.circle(x, y, m.size * (0.35 + 0.65 * k), C(Math.floor(2 + k * (m.size > 1.3 ? 7 : 5))), Math.min(1, k * 2.4));
  }
}

function drawImpact(p, C, t, o) {
  if (t < impactAt || t >= impactAt + 0.54) return;
  const age = t - impactAt, u = seg(age, 0, 0.54), fade = 1 - u;
  if (age < 0.082) {
    const pop = 1 - age / 0.082;
    starburst(p, C, hitX, hitY, (2.4 + pop * 9) * o.intensity, pop, {
      white: 9, hot: 7, spikes: [[1, -0.2, 3.2], [-1, 0.15, 6.2], [-0.48, -0.85, 3.8], [0.28, -0.96, 3.3], [0.44, 0.84, 3.5], [-0.59, 0.74, 3.8]],
    });
    p.glow(hitX, hitY, 12, C(7), pop * 0.33);
  }
  const spread = ease.outCubic(u);
  // Three curved tears flare away from the bite, then give way to free embers.
  for (let i = 0; i < 3; i++) {
    const life = seg(age, i * 0.018, 0.34 + i * 0.038);
    if (age < i * 0.018 || life >= 1) continue;
    const ray = ease.outCubic(life), spreadY = (i - 1) * (10 + 29 * ray);
    const root = [hitX + 30 + ray * 28, hitY + spreadY - 7];
    stream(p, C, [hitX - 16 + ray * 44, hitY + spreadY + 17], [hitX + 25, hitY + spreadY + 11],
      root, (4.5 - i * 0.6) * o.intensity * (1 - life * 0.64), (1 - life) * 0.91, t * 27, i * 2);
  }
  for (let i = 0; i < 10; i++) {
    const r = rng(o.seed, 170, i), dir = r.range(-2.15, 2.65);
    const dx = Math.cos(dir), dy = Math.sin(dir);
    const reach = r.range(23, dx > 0 ? 46 : 75) * spread;
    const w = r.range(2.4, 7.1) * o.intensity * Math.sin(Math.PI * (0.10 + u * 0.87));
    const x = hitX + dx * reach, y = hitY + dy * reach * 0.8;
    stream(p, C, [x - dx * (17 + spread * 9), y - dy * 15],
      [x - dx * 5 - dy * 7, y - dy * 4 + dx * 7], [x + dx * 4, y + dy * 5],
      w, fade * r.range(0.63, 0.94), t * 17, i);
  }
}

const wake = [
  { tail: [-137,4], bend: [-100,-8], root: [-25,-3], width: 15, heat: 0.76 },
  { tail: [-131,-21], bend: [-78,-51], root: [-26,-21], width: 14, heat: 0.88 },
  { tail: [-110,-48], bend: [-52,-66], root: [-13,-42], width: 11, heat: 0.91 },
  { tail: [-73,-65], bend: [-49,-77], root: [17,-32], width: 9, heat: 0.74 },
  { tail: [-122,24], bend: [-83,1], root: [-20,23], width: 18, heat: 0.86 },
  { tail: [-156,37], bend: [-113,56], root: [-40,29], width: 11, heat: 0.73 },
  { tail: [-96,65], bend: [-60,62], root: [4,21], width: 11, heat: 0.77 },
  { tail: [-121,-40], bend: [-93,-47], root: [-68,-37], width: 4.5, heat: 0.82 },
  { tail: [-166,11], bend: [-142,7], root: [-111,1], width: 4, heat: 0.65 },
];

export function create(o) {
  const colors = fit(o.palette, PAL.length), C = (i) => colors[i];
  const items = buildEmbers(o);
  const trails = wake.map((s, i) => ({ ...s, phase: rng(o.seed, 199, i).range(0, 2 * Math.PI) }));
  return {
    update() {},
    draw(p, t) {
      const q = smooth(0.015, 0.11, t) * (1 - smooth(slashAt, 0.21, t));
      if (q > 0) {
        const [x, y] = arc.point(0);
        p.poly([[x - 17 * q,y + 7 * q],[x - 3 * q,y],[x,y - 6 * q],[x + 2 * q,y - q],
          [x + 12 * q,y - 4 * q],[x + 3 * q,y + 3 * q],[x,y + 7 * q],[x - 2 * q,y + 3 * q]], C(q > 0.8 ? 9 : 6), q);
        p.glow(x, y, 9, C(6), q * 0.28);
      }
      drawSlashes(p, C, t, o);
      drawTiger(p, C, t, o, trails);
      drawImpact(p, C, t, o);
      drawEmbers(p, C, t, items);
    },
  };
}
