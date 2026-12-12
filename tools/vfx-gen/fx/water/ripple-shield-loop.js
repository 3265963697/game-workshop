import { hex } from "../../core/color.js";

const fps = 30, period = 48, origin = [48, 48];
const rx = 36, ry = 41;
const palette = ["#19374f", "#254f6d", "#367b94", "#5fb4c4", "#8dd8dc", "#b5eeee"];

export const meta = {
  name: "水纹护盾 · 持续循环",
  desc: "固定的竖向椭圆水幕；两道贴在弧面上的水纹每隔 0.8 秒从左下向右上掠过。",
  tags: ["water", "shield", "pixel-art", "loop"],
  size: [96, 96], origin, fps, duration: period / fps, loop: true, audio: false,
  options: { palette, seed: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
  },
};

// The boundary is a raster mask, shared by the fixed rim and both ripples.
// Center-of-pixel sampling gives exactly 72 by 82 visible pixels at its axes.
const inside = (x,y) => ((x+.5)/rx)**2 + ((y+.5)/ry)**2 <= 1;
const rimCell = (x,y) => inside(x,y) && (!inside(x-1,y) || !inside(x+1,y) || !inside(x,y-1) || !inside(x,y+1));
const angleDistance = (a,b) => Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)));
const rim = [], reflections = [];
for (let y=-ry; y<ry; y++) for (let x=-rx; x<rx; x++) {
  if (!inside(x,y)) continue;
  const a = Math.atan2((y+.5)/ry,(x+.5)/rx);
  const nw = angleDistance(a,-2.18), se = angleDistance(a,.83);
  if (rimCell(x,y)) {
    const ink = nw < .13 ? 5 : nw < .23 || se < .16 ? 4 : nw < .34 || se < .29 ? 3
      : nw < .45 || se < .38 ? 2 : 1;
    rim.push([x,y,ink]);
  } else {
    // A narrow, static reflected edge, and only under the two rim glints.
    const nextRim = rimCell(x-1,y) || rimCell(x+1,y) || rimCell(x,y-1) || rimCell(x,y+1);
    if (nextRim && (nw < .10 || se < .105)) reflections.push([x,y,2]);
  }
}

// Keyposes in projected membrane space: along travel, half span, forward
// bow, strength. The visible chord grows, folds around the shoulder of the
// ellipse, and is clipped there. The two instances share the same closed phase.
const profile = [
  [0,-.935,.026,.010,0], [3,-.886,.112,.024,.28], [9,-.714,.255,.057,.66],
  [17,-.389,.445,.105,.96], [24,-.078,.551,.143,1], [30,.220,.585,.176,.91],
  [36,.509,.469,.199,.55], [41,.716,.327,.211,.30], [45,.858,.205,.149,.13],
  [47,.939,.123,.079,.04], [48,.957,.088,.064,0],
];
function pose(age) {
  const i = profile.findIndex(([f]) => f > age);
  const [a,...left] = profile[i-1], [b,...right] = profile[i];
  return left.map((v,k) => v+(right[k]-v)*(age-a)/(b-a));
}

function trace(x0,y0,x1,y1,pixel) {
  const dx=Math.abs(x1-x0), sx=x0<x1?1:-1, dy=-Math.abs(y1-y0), sy=y0<y1?1:-1;
  let err=dx+dy;
  for (;;) {
    pixel(x0,y0);
    if (x0===x1 && y0===y1) break;
    const twice=2*err;
    if (twice>=dy) { err+=dy; x0+=sx; }
    if (twice<=dx) { err+=dx; y0+=sy; }
  }
}

function ripple(age, variant) {
  const [u, span, bulge, strength] = pose(age);
  if (!strength) return [];
  // One of the swells is a little tighter at mid-shield, so the two passes
  // don't make the 48-frame strip secretly repeat halfway through.
  const swell = variant ? Math.sin(Math.PI*age/period)**2 : 0;
  const width=span*(1-.13*swell), bow=bulge+.035*swell;
  const ax=.71, ay=-Math.sqrt(1-ax*ax), bx=-ay, by=ax;
  const point = s => {
    const d=u+bow*(1-s*s)+.052*width*s;
    const across=width*s+.029*swell;
    return [rx*(ax*d+bx*across),ry*(ay*d+by*across)];
  };
  const crest=new Map(), wake=new Map();
  const segments=Math.max(3,Math.ceil(width*16));
  for (let i=0; i<segments; i++) {
    const a=2*i/segments-1,b=2*(i+1)/segments-1,s=(a+b)/2;
    const [x0,y0]=point(a), [x1,y1]=point(b);
    const power=strength*(.30+.70*Math.pow(1-s*s,.64));
    if (power < .072) continue;
    const shade=power>.70 ? 4 : power>.40 ? 3 : power>.17 ? 2 : 1;
    const [tx,ty]=Math.abs(y1-y0)>Math.abs(x1-x0) ? [-1,0] : [0,1];
    trace(Math.floor(x0),Math.floor(y0),Math.floor(x1),Math.floor(y1),(x,y)=>{
      if (!inside(x,y)) return;
      const k=96*(y+48)+(x+48);
      // Endpoints lose contrast as they meet the rim. Leave its color fixed.
      if (!rimCell(x,y)) {
        const soft=age>=38 && (rimCell(x-1,y) || rimCell(x,y-1) || rimCell(x+1,y) || rimCell(x,y+1));
        crest.set(k,Math.max(crest.get(k) ?? 0,soft ? Math.min(2,shade) : shade));
      }
      const qx=x+tx,qy=y+ty;
      if (inside(qx,qy) && !rimCell(qx,qy) && power>.16) wake.set(96*(qy+48)+(qx+48),power>.62 ? 1 : 0);
    });
  }
  for (const k of crest.keys()) wake.delete(k);
  return [...wake,...crest].map(([k,i])=>[k%96-48,Math.floor(k/96)-48,i]);
}

const phases=[false,true].map(variant=>Array.from({length:period},(_,f)=>ripple(f,variant)));

export function create(options) {
  const colors=options.palette.map(hex);
  return { draw(p,t) {
    const f=((Math.floor(t*fps+1e-8)%period)+period)%period;
    const put=([x,y,i])=>p.px(x,y,colors[i]);
    for (const px of phases[0][f]) put(px);
    for (const px of phases[1][(f+24)%period]) put(px);
    for (const px of reflections) put(px);
    for (const px of rim) put(px);
  } };
}
