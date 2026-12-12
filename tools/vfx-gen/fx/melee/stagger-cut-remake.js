import { hex } from "../../core/color.js";

const fps = 30;
const origin = [48, 32];
const tips = [[28,14],[44,16],[65,27],[80,45]];
const palette = ["#14313a", "#21525b", "#34777d", "#56a29e", "#a2e3d3", "#f0fff6", "#ffb46a"];
const [shade, deep, teal, jade, pale, white, amber] = palette.map((_, i) => i);

export const meta = {
  name: "错层断斩 · 重制版",
  desc: "向右下的一次折面重斩。锋口熄灭后，残刃沿长轴剥开，上下薄板先后崩解。",
  tags: ["melee", "slash", "pixel-art", "one-shot"],
  size: [96, 64], origin, duration: 15 / fps, fps, loop: false,
  options: { palette, seed: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
  },
};

export function buildSound() {
  return { material: "steel", element: "none", cues: [
    { t: 0, soundId: "blade-sweep", gain: 1, motion(age) {
      const pt = tips[Math.round(age*fps)];
      return pt ? [pt[0]-origin[0],pt[1]-origin[1]] : null;
    } },
    { t: 5/fps, soundId: "shear-snap", gain: .9, soundX: 4 },
    { t: 7/fps, soundId: "shear-chips", gain: .65, soundX: 2 },
  ] };
}

// Each moving pose has its own tail silhouette, two planes, and a short
// advancing cutting lip. No stored bright pixels from earlier poses survive.
const poses = [
  [
    [shade, [[4,18],[12,16],[18,12],[23,11],[27,13],[25,18],[19,21],[13,21]]],
    [teal,  [[10,18],[18,13],[23,11],[28,14],[24,18],[19,19],[15,19]]],
    [pale,  [[17,16],[22,12],[25,12],[28,14],[25,17],[20,18],[22,15]]],
    [white, [[24,12],[26,12],[29,14],[25,16],[26,14]]],
  ], [
    [shade, [[15,21],[22,18],[26,14],[36,10],[42,10],[45,16],[40,21],[33,25],[26,25],[22,23]]],
    [deep,  [[20,21],[27,15],[34,11],[42,10],[45,16],[36,23],[30,24],[26,21]]],
    [jade,  [[26,18],[30,14],[36,11],[42,10],[45,16],[36,22],[31,22],[34,17]]],
    [pale,  [[32,15],[37,12],[42,11],[45,16],[38,20],[35,21],[38,16]]],
    [white, [[39,11],[43,10],[45,16],[42,18],[41,14],[38,13]]],
  ], [
    [shade, [[26,12],[33,13],[42,17],[48,17],[57,20],[63,23],[66,27],[57,34],[51,38],[44,34],[40,25],[33,20]]],
    [deep,  [[31,15],[42,18],[47,19],[54,18],[63,22],[66,27],[58,32],[51,36],[46,33],[43,26]]],
    [jade,  [[37,17],[49,19],[54,18],[62,22],[66,27],[57,31],[51,34],[52,27],[47,23]]],
    [pale,  [[48,20],[55,20],[62,22],[66,27],[57,31],[53,32],[58,27],[55,23]]],
    [white, [[57,20],[63,22],[66,27],[61,30],[57,31],[62,26],[60,23],[56,22]]],
  ], [
    [shade, [[39,16],[49,19],[56,23],[61,24],[71,30],[78,37],[81,46],[73,45],[63,43],[54,37],[50,29],[46,25]]],
    [deep,  [[45,20],[54,23],[59,26],[65,26],[73,32],[79,39],[81,46],[69,44],[62,41],[55,35],[56,30]]],
    [jade,  [[52,23],[60,27],[65,26],[73,32],[79,39],[81,46],[71,43],[64,41],[63,35],[59,29]]],
    [pale,  [[62,29],[67,28],[74,33],[79,39],[81,46],[75,44],[68,41],[72,38],[69,34]]],
    [white, [[70,31],[75,33],[79,39],[81,46],[76,44],[76,40],[73,36],[70,34]]],
  ],
];

// Residue coordinates: u along (2,1), v along (1,-2). Rows give the lower
// and upper outline, including the hinge-like broad middle and two thin tips.
const width = [
  [-31,1.75,3.5],[-28,1.2,5.6],[-23,.45,5.8],[-21,-.45,7.7],[-15,-3.2,8.8],
  [-12,-4.3,8.6],[-9,-5.65,8.45],[-7,-6.3,6.9],[0,-7.4,6.8],[6,-8.7,5.8],
  [11,-7.9,5.25],[15,-7.8,4.7],[20,-7.3,2.55],[23,-5.25,.2],[29,-4.8,-1.3],[33,-3.5,-2],
];
const slope = Math.sqrt(5);
const axis = (x, y) => [(2*(x-52)+(y-30))/slope, ((x-52)-2*(y-30))/slope];
const screen = (u, v) => [52+(2*u+v)/slope, 30+(u-2*v)/slope];
const fault = u => u < -19 ? .5 : u < -13 ? -.6 : u < -5 ? -1.65 : u < .5 ? -.8 : u < 8 ? 1.55 : u < 13 ? .65 : u < 18 ? 1.7 : .3;
const pixels = [];
for (let y = 4; y < 61; y++) for (let x = 4; x < 92; x++) {
  const [u, v] = axis(x, y);
  const i = width.findIndex(([at]) => at >= u);
  if (i <= 0) continue;
  const [a, l0, h0] = width[i-1], [b, l1, h1] = width[i];
  const t = (u-a)/(b-a), lo = l0+(l1-l0)*t, hi = h0+(h1-h0)*t;
  if (v < lo || v > hi) continue;
  pixels.push({x, y, u, v, lo, hi, d: v-fault(u)});
}

const paleFold = (u,v) => u > -21 && u < 18 && v > 2.5 - .06*u;
const slabInk = ({u,v,lo,hi,d}, opened) => {
  if (hi-v < .9 || v-lo < .9) return d > 0 ? deep : shade;
  if (!opened) {
    if (paleFold(u,v)) return jade;
    if (d > .4) return teal;
    return d > -2.1 ? teal : deep;
  }
  // The upper sheet catches light on its broad heel; the lower sheet
  // catches it on the opposite shoulder. The bevels meet the broken faces.
  if (d > 0) {
    if (d < 1.55 || (u > -20 && u < -5 && v > 4 + .10*(u+16))) return jade;
    return u < 12 || paleFold(u,v) ? teal : deep;
  }
  if (d > -1.6) return teal;
  if (u > -6 && u < 21 && v > lo + 2.2 + .085*(u-7)) return teal;
  return deep;
};

// Independent bites follow the local broken edge. Wide columns of the upper
// face fail first; some outer corners stay put until their support disappears.
const bite = [0, 1.8, 3.6, 5.1, 6.8, 9, 12];
const upperDelay = [2, 1, 0, 1, 0, 0, 1, 2];
const lowerDelay = [2, 1, 1, 0, 1, 0, 1, 2];

// frame, u/v at release, outward travel, length and lifetime. Strokes stay
// aligned with the foil grain; envelope changes happen in whole pixels.
const chips = [
  [5,-17,15.2,-.30,1.60,4,4], [5,8,13.8,.55,1.24,5,6],
  [5,-8,-10.8,-.7,-1.35,4,5], [5,19,-12.6,.50,-1.45,5,7],
  [7,-6,9.2,-.35,2.3,5,5], [7,16,10.9,.80,2.15,4,4],
  [8,-23,10.1,-.4,1.55,4,5], [8,2,-9.8,.18,-2.1,5,5],
  [9,-12,-9.9,-.6,-2.15,4,5], [9,22,-9.5,.48,-2.25,4,4],
  [10,10,-10.4,.65,-2.1,5,4],
];

export function create(options) {
  const colors = options.palette.map(hex);
  return { draw(p, t) {
    const f = Math.floor(t*fps+1e-8);
    if (f >= 14) return;
    const put = (x,y,c) => p.px(x-origin[0],y-origin[1],colors[c]);
    if (f < 4) {
      for (const [c, vertices] of poses[f]) {
        p.poly(vertices.map(([x,y]) => [x-origin[0],y-origin[1]]),colors[c]);
      }
      // The last point of each lip is a single physical cell, not a glow.
      put(...tips[f],white);
      return;
    }
    for (const px of pixels) {
      const {x,y,u,d} = px;
      if (f === 4) { put(x,y,slabInk(px,false)); continue; }
      const up = d >= 0, abs = Math.abs(d);
      if (abs < .7) continue;
      const age = f-(up ? 6 : 7), bin = Math.max(0,Math.min(7,Math.floor((u+31)/8)));
      const teeth = (Math.floor(u+36) & 3) === 1 ? .60 : 0;
      const depth = bite[Math.max(0,Math.min(bite.length-1, age-(up ? upperDelay : lowerDelay)[bin]))];
      if (depth && abs < depth+.7+teeth) continue;
      const hot = f === 5 && abs < 1.60 && (up ? (u > -10 && u < -.2) : (u > 1.5 && u < 11));
      let ink = hot ? amber : slabInk(px,true);
      if (depth && abs < depth+1.65 && ink < teal) ink = ink+1;
      if (f >= 10 && !up && ink > deep) ink = deep;
      if (f >= 11 && up && ink > deep) ink = deep;
      put(x+(up ? 2 : -1),y+(up ? -4 : 2),ink);
    }
    for (const [start,u,v,du,dv,len,life] of chips) {
      const age = f-start;
      if (age < 0 || age >= life) continue;
      const l = Math.max(1,len-Math.floor(age*len/life)), dark = age >= life-2;
      for (let k=0; k<l; k++) {
        const [x,y] = screen(u+du*age+k, v+dv*age);
        put(Math.round(x),Math.round(y), dark ? shade : age === 0 && k === 1 ? jade : teal);
      }
    }
  } };
}
