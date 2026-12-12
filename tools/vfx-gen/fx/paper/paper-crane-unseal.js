import { ramp } from "../../core/color.js";

// Ink, undersides, faces and cut edges, from cool seal paper to warm crane paper.
const palette = ["#17404d", "#257879", "#43b7ac", "#a0edce", "#543044",
  "#965031", "#d8853b", "#f5b650", "#ffda79", "#fff0b1"];

export const meta = {
  name: "纸鹤解封",
  desc: "青色封纸束拢，折为暖金纸鹤，向右上掠出并碎散。",
  tags: ["paper", "seal", "one-shot"],
  size: [160, 128], origin: [80, 98], duration: 1.2, fps: 25, loop: false,
  options: { palette },
  params: { palette: { type: "color[]", min: palette.length, default: palette } },
};

const lerp = (a, b, t) => a + (b - a) * t;
const vlerp = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const sample = (a, b, c, t) => vlerp(vlerp(a, b, t), vlerp(b, c, t), t);

// Separate trajectories keep the shreds legible as paper pieces even while converging.
// Start, bend, receipt at the bundle, rotation, and length.
const incoming = [
  [[-28, -16], [-18, -27], [-4, -1], -0.33, 9],
  [[-16,   9], [-26,   0], [-5,  1],  0.69, 7],
  [[ -4, -28], [  6, -21], [ 0, -3],  1.12, 8],
  [[ 24, -17], [ 14, -24], [ 4, -2], -0.65, 9],
  [[ 25,   3], [ 19,   9], [ 5,  1],  0.22, 7],
  [[  7,  14], [  0,  15], [ 1,  2], -1.1,  6],
];

// Each table entry is a 40 ms drawing, with positions relative to the seal origin.
const release = [
  [0, -4, -0.86], [-1, -13, -1.43], [-2, -23, -2.05], [-1, -31, -1.02],
];
// Body position, pitch, neck fold, tail fold, far wing opening, near wing opening.
const flight = [
  [ 0, -37, -0.12, 0.30, .52, .10, .07], // bundle resolves into bent neck and tucked panels
  [ 1, -41, -0.02, 0.82, .90, .13, .09],
  [ 2, -44,  0.04, 1.00, 1.0, .17, .14], // recognizable folded crane, before opening
  [ 3, -45,  0.02, 1.00, 1.0, .20, .17],
  [ 5, -46, -0.02, 1.00, 1.0, .61, .47],
  [ 8, -48, -0.07, 1.00, 1.0, .96, .91], // wing snap
  [13, -50, -0.13, 1.00, 1.0, 1.0, 1.0],
  [19, -53, -0.19, 1.00, 1.0, .89, .96],
  [27, -58, -0.24, 1.00, 1.0, .75, .77],
  [36, -64, -0.30, 1.00, 1.0, .84, .68],
];

// Wing vertices: leading root, tip, rear kink, trailing corner, trailing root, crease hub.
const farTucked = [[-4,-4],[-11,-7],[-12,-6],[-10,-1],[1,-1],[-5,-3]];
const farOpen = [[-4,-4],[-29,-24],[-27,-13],[-21,-7],[1,1],[-15,-12]];
const nearTucked = [[5,0],[-6,10],[-12,7],[-11,4],[-4,1],[-5,5]];
const nearOpen = [[5,0],[-1,27],[-7,21],[-15,12],[-7,3],[-5,11]];
const neckTucked = [[3,0],[8,-3],[8,-8],[10,-11],[15,-11],[17,-8],[14,-8],[12,-7],[12,-2],[9,3]];
const neckOpen = [[3,-1],[9,-7],[9,-16],[13,-21],[19,-21],[24,-16],[18,-17],[15,-15],[15,-6],[11,3]];

// Start from the individual folds of the final flying pose; the lifetime of each piece is independent.
// x, y, vx, vy, length, depth, spin, angle, lifetime, face
const outgoing = [
  [ 15, -20, 5.3, -2.7,  9, 3,  .38,  -.44, 5, 8],
  [  0,  -2, 4.4, -3.5, 10, 4, -.71,  -.52, 7, 8],
  [ -9,  12, 3.6,  1.6, 12, 4,  .56, -1.12, 5, 7],
  [-17, -13, 2.2, -3.6, 12, 4, -.63,   .52, 6, 8],
  [-24,   8, 1.6,  2.3,  7, 3,  .52,  -.49, 4, 7],
  [  4,   8, 6.1,  1.1,  5, 2,  .91,   .14, 4, 6],
  [-11,  -2, 1.9,  -.7,  4, 2, -.38,  -.84, 3, 6],
];

export function create({ palette }) {
  const C = ramp(palette);

  // All visible geometry is filled/outlined with vfx-gen's hard-edged polygon and line primitives.
  const fill = (p, pts, color) => p.poly(pts, C[color]);
  const path = (p, pts, color) => p.polyline(pts, C[color]);
  const edge = (p, pts, color) => path(p, [...pts, pts[0]], color);

  function fragment(p, x, y, length, width, angle, face) {
    if (length < 2) {
      p.px(x, y, C[face]);
      return;
    }
    const gold = face >= 6;
    p.place(x, y, false, angle);
    const points = [[-length * .52, -width * .22], [.2, -width * .55],
      [length * .48, -width * .23], [length * .17, width * .53], [-length * .32, width * .35]];
    const [a, b, c, d, e] = points;
    fill(p, points, face);
    if (length > 3.5) {
      fill(p, [a, c, d, e], gold ? 6 : 1);
      path(p, [vlerp(a, c, .25), vlerp(a, c, .75)], gold ? face + 1 : 3);
      // A single dark edge legible on pale terrain, with a bright upper facet on dark terrain.
      path(p, [d, e], gold ? 5 : 0);
    }
    p.place(0, 0);
  }

  function clasp(p, f) {
    // A broken lozenge marks the fixed anchor; it folds shut rather than expanding as a flash.
    if (f > 7) return;
    const w = [8, 8, 7, 7, 6, 5, 4, 3][f];
    const h = [4, 4, 4, 3, 3, 2, 1, 1][f];
    path(p, [[-2,-h],[-w,0],[-2,h]], f < 5 ? 1 : 2);
    path(p, [[2,h],[w,0],[2,-h]], f < 3 ? 2 : 3);
    p.px(0, 0, C[f < 6 ? 3 : 9]);
  }

  function gather(p, f) {
    clasp(p, f);
    for (let i = 0; i < incoming.length; i++) {
      const [a, b, c, angle, length] = incoming[i];
      const u = [0, .12, .27, .46, .68, .88, 1][Math.min(f, 6)];
      if (f >= 6 || (f === 5 && i % 2 === 1)) continue;
      const [x, y] = sample(a, b, c, u);
      if (f >= 2 && f <= 4 && i % 2 === f % 2) {
        const [tx, ty] = sample(a, b, c, Math.max(0, u - .15));
        p.px(tx, ty, C[2]);
      }
      fragment(p, x, y, length * (1 - u * .30), 3.4, lerp(angle, i % 2 ? .16 : -.28, u), 2);
    }
    if (f >= 5) {
      const w = f === 5 ? 7.5 : f === 6 ? 9 : 7.5;
      const pts = [[-w,-1],[-w+3,-4],[w-3,-3],[w,0],[w-4,3],[-w+2,2]];
      fill(p, pts, f === 7 ? 7 : 1);
      fill(p, [pts[1],pts[2],pts[3],[-w+3,0]], f === 7 ? 8 : 2);
      edge(p, pts, f === 7 ? 4 : 0);
      path(p, [[-w+3,0],[0,0],[w-3,-2]], f === 7 ? 9 : 3);
      path(p, [[-1,-2],[1,0],[0,2]], f === 7 ? 5 : 0);
    }
  }

  function ribbon(p, f) {
    const [x, y, angle] = release[f - 8];
    p.place(x, y, false, angle);
    // Pairs across a paper strip. The returning edge swings past the earlier fold while rising.
    const poses = [
      [[-9,-1],[-5,-1],[0,0],[6,0],[10,-2]],
      [[-13,0],[-7,-1],[-2,2],[5,3],[12,-1]],
      [[-12,-4],[-6,-2],[0,3],[8,3],[9,-4]],
      [[-13,4],[-7,1],[0,2],[5,-4],[1,-10]],
    ];
    const row = poses[f - 8];
    for (let i = 0; i < row.length - 1; i++) {
      const [a, b] = row.slice(i, i + 2);
      const n = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const h = [1.8, 2.5, 3.0, 2.1][i];
      const dx = -(b[1] - a[1]) / n * h, dy = (b[0] - a[0]) / n * h;
      const q = [[a[0]+dx,a[1]+dy],[b[0]+dx,b[1]+dy],[b[0]-dx,b[1]-dy],[a[0]-dx,a[1]-dy]];
      const cool = (f < 10 && i < 2) || (f === 10 && i === 0);
      fill(p, q, cool ? 2 : (i % 2 ? 8 : 6));
      if (Math.abs(cross(q[0], q[1], q[3])) > 12) fill(p, [q[0], q[1], q[3]], cool ? 1 : 7);
      edge(p, q, cool ? 0 : 4);
      path(p, [vlerp(q[3], q[2], .18), vlerp(q[3], q[2], .80)], cool ? 3 : 9);
    }
    p.place(0, 0);
  }

  function wing(p, tucked, open, u, near) {
    const w = tucked.map((pt, i) => vlerp(pt, open[i], u));
    const [a,b,c,d,e,g] = w;
    fill(p, [a,b,c,d,e], near ? 7 : 6);
    fill(p, [a,b,g,e], 8);
    fill(p, [b,c,d,g], near ? 6 : 7);
    fill(p, [g,d,e], near ? 7 : 5);
    edge(p, [a,b,c,d,e], 4);
    if (u > .33) {
      path(p, [vlerp(a,b,.18), vlerp(a,b,.86)], 9);
      path(p, [vlerp(b,g,.28),g,vlerp(g,e,.78)], near ? 9 : 7);
    }
  }

  function crane(p, f) {
    const [x,y,pitch,neck,tail,far,near] = flight[f - 12];
    p.place(x, y, false, pitch);
    const tip = vlerp([-12,3], [-24,9], tail);
    const tailFold = [tip, [-9,-1], [-5,3], [-10,5]];
    fill(p, tailFold, 7);
    fill(p, [tip, [-9,-1], [-10,3]], 8);
    edge(p, tailFold, 4);
    wing(p, farTucked, farOpen, far, false);

    const n = neckTucked.map((pt, i) => vlerp(pt, neckOpen[i], neck));
    fill(p, n, 7);
    fill(p, [n[1],n[2],n[3],n[4],n[6],n[7],n[8]], 8);
    fill(p, [n[3],n[4],n[5],n[6]], 9);
    fill(p, [n[0],n[1],n[8],n[9]], 6);
    edge(p, n, 4);
    if (neck > .8) p.px(n[3][0]+2, n[3][1]+2, C[4]);

    const body = [[-12,2],[-6,-4],[3,-5],[10,-1],[7,5],[-3,7]];
    fill(p, body, 6);
    fill(p, [body[0],body[1],body[2],[1,1]], 9);
    fill(p, [body[2],body[3],body[4],[1,1]], 8);
    fill(p, [body[0],[1,1],body[4],body[5]], 7);
    edge(p, body, 4);
    wing(p, nearTucked, nearOpen, near, true);
    path(p, [[-5,-3],[1,-3],[4,-2]], 9);
    p.place(0, 0);
  }

  function scatter(p, f) {
    const age = f - 22;
    // On the split drawing the large shards still echo the head, tail and two wings.
    const split = age === 0;
    for (const [x,y,vx,vy,l,d,spin,angle,life,face] of outgoing) {
      if (age >= life) continue;
      const u = age / (life - 1);
      const speed = age * (1 - .055 * age);
      const [dx, dy] = split ? [0, 0] : [vx * speed, vy * speed + age * age * .24];
      fragment(p, 42 + x + dx, -68 + y + dy,
        split ? l * 1.43 : lerp(l, 1, u), split ? d * 1.4 : lerp(d, 1, u), angle + spin * age, face);
    }
  }

  return {
    draw(p, t) {
      const f = Math.round(t * meta.fps);
      if (f < 8) gather(p, f);
      else if (f < 12) ribbon(p, f);
      else if (f < 22) crane(p, f);
      else if (f < 29) scatter(p, f);
      // Frame 30 is deliberately empty. No background, additive light, audio cues or shake.
    },
  };
}
