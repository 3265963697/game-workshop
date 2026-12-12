import { inflateSync } from "node:zlib";
import { clamp, lerp, smooth } from "../../core/math.js";
import art from "./assets/flame-tiger-reference.json" with { type: "json" };

const { width, height, palette } = art;
const pixels = inflateSync(Buffer.from(art.pixels, "base64"));
if (pixels.length !== width * height || pixels.some((i) => i > palette.length)) throw new Error("Invalid tiger palette map");
export { palette };

const pixel = (x, y) => x >= 0 && x < width && y >= 0 && y < height ? pixels[y * width + x] - 1 : -1;
const angle = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
const length = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
// The imported palette is ordered by value, not hue. Keep darkened limbs in
// the red/orange family instead of stepping through its isolated olive tones.
const limbRamp = [1, 5, 6, 8, 11, 14, 15, 17, 18, 21, 22, 23, 24, 25, 27, 29, 31];
const castShade = (index, depth) => {
  if (!depth) return index;
  const from = index - depth;
  return limbRamp.reduce((best, value) => Math.abs(value - from) < Math.abs(best - from) ? value : best);
};

export const landmarks = {
  mane: [[59, 16], [72, 11], [87, 8], [101, 12]],
  tail: [11, 26],
  hinge: [114, 29],
  upperLip: [133, 31],
  lowerLip: [126, 36],
};

// Source masks overlap at the shoulders and hips, so a swinging limb never pulls
// a strip of pixels out of the torso. Face, jaw and toes have separate silhouettes.
const masks = {
  trunk: [[26,25],[48,15],[67,17],[68,3],[94,0],[103,3],[111,10],[111,28],[107,37],[101,44],
    [91,49],[73,51],[63,46],[55,43],[43,46],[35,43],[30,34]],
  tail: [[0,5],[34,5],[32,22],[43,23],[40,32],[35,34],[24,39],[0,39]],
  skull: [[100,13],[108,5],[118,7],[126,11],[133,18],[137,23],[138,29],[133,33],[128,32],
    [126,30],[123,29],[120,31],[117,33],[113,34],[108,37],[102,34],[98,26]],
  jaw: [[113,29],[119,32],[121,35],[126,36],[128,35],[131,36],[129,41],[125,43],
    [120,42],[117,39],[114,36],[112,33]],
  nearFront: [[105,47],[114,47],[122,51],[127,58],[124,65],[113,68],[106,65],[102,57]],
  farFront: [[129,51],[136,50],[144,54],[146,60],[146,68],[138,68],[132,63],[127,57]],
  nearRear: [[15,52],[25,53],[26,59],[23,65],[17,68],[12,67],[11,61]],
  farRear: [[42,49],[52,49],[51,57],[47,62],[41,64],[38,61],[39,54]],
};

function inside(x, y, polygon) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = polygon[i], [c, d] = polygon[j];
    if ((b > y) !== (d > y) && x < (c - a) * (y - b) / (d - b) + a) hit = !hit;
  }
  return hit;
}

function bounds(points) {
  const x = points.map(p => p[0]), y = points.map(p => p[1]);
  return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)];
}

function texture(name) {
  const polygon = masks[name], [left, top, right, bottom] = bounds(polygon);
  const map = new Int8Array(width * height).fill(-1);
  for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
    if (inside(x + 0.5, y + 0.5, polygon)) map[y * width + x] = pixel(x, y);
  }
  return { left, top, right, bottom, map };
}
const textures = Object.fromEntries(Object.keys(masks).map(name => [name, texture(name)]));

function read({ map, left, top, right, bottom }, x, y) {
  const u = Math.floor(x), v = Math.floor(y);
  return u >= left && u < right && v >= top && v < bottom ? map[v * width + u] : -1;
}

const axis = (a, b) => [...Array.from({ length: Math.ceil((b - a) / 4) }, (_, i) => a + i * 4), b];
function grid(name) {
  const tex = textures[name];
  const xs = axis(tex.left, tex.right), ys = axis(tex.top, tex.bottom);
  const points = ys.flatMap(y => xs.map(x => [x, y]));
  const tris = ys.slice(1).flatMap((_, y) => xs.slice(1).flatMap((_, x) => {
    const a = y * xs.length + x, b = a + xs.length;
    return [[a, a + 1, b], [a + 1, b + 1, b]];
  }));
  return { tex, points, tris };
}
const grids = { tail: grid("tail"), trunk: grid("trunk") };

function mesh(p, name, project, paint) {
  const { points, tris, tex } = grids[name], verts = points.map(([x,y]) => project(x,y));
  for (const [a,b,c] of tris) {
    const orig = points[a], q = points[b], r = points[c];
    const [x,y] = verts[a], [ux,uy] = [verts[b][0]-x,verts[b][1]-y], [vx,vy] = [verts[c][0]-x,verts[c][1]-y];
    const det = ux * vy - uy * vx;
    if (det <= 1e-3) continue;
    p.each(...bounds([verts[a],verts[b],verts[c]]), (px,py,sx,sy) => {
      const dx = px - x, dy = py - y, u = (dx*vy-dy*vx)/det, v = (dy*ux-dx*uy)/det;
      if (u < -1e-6 || v < -1e-6 || u+v > 1.000001) return;
      const color = read(tex,orig[0]+(q[0]-orig[0])*u+(r[0]-orig[0])*v,orig[1]+(q[1]-orig[1])*u+(r[1]-orig[1])*v);
      if (color >= 0) paint(px,py,sx,sy,color);
    });
  }
}

function plug(source, target, radians, scale = 1) {
  const c = Math.cos(radians), s = Math.sin(radians);
  return {
    out(x,y) {
      const u = (x-source[0])*scale, v = (y-source[1])*scale;
      return [target[0]+c*u-s*v,target[1]+s*u+c*v];
    },
    in(x,y) {
      const u = (x-target[0])/scale, v = (y-target[1])/scale;
      return [source[0]+c*u+s*v,source[1]-s*u+c*v];
    },
  };
}

function patch(p,name,m,paint,shade=0) {
  const tex = textures[name], {left,top,right,bottom} = tex;
  p.each(...bounds([m.out(left,top),m.out(right,top),m.out(left,bottom),m.out(right,bottom)]),
    (x,y,sx,sy) => {
      const index = read(tex,...m.in(x,y));
      if (index >= 0) paint(x,y,sx,sy,castShade(index,shade));
    });
}

export function spinePoint(g,x,y) {
  const { hip, shoulder, arch } = g;
  const u = (x-42)/48, breadth = y - lerp(32,30,u);
  const rise = Math.sin(Math.PI*clamp(u))*arch;
  const a = angle(hip,shoulder), nx = -Math.sin(a), ny = Math.cos(a);
  return [lerp(hip[0],shoulder[0],u)+nx*breadth,
    lerp(hip[1],shoulder[1],u)+rise+ny*breadth];
}

function tailPoint(g,x,y) {
  const u = clamp((40-x)/39), flick = g.tail*u*u, base = spinePoint(g,36,28);
  return [base[0]+x-36+Math.sin(flick)*u*5, base[1]+y-28+Math.sin(flick)*u*18+(g.hip[1]-g.shoulder[1])*u*.22];
}

export function tigerPoint(pose,x,y) {
  return x < 34 && y < 38 ? tailPoint(pose,x,y) : spinePoint(pose,x,y);
}

const limbs = {
  nearFront: { nodes: [[88,34],[89,46],[109,52],[121,62]], radii: [10,8.5,5,4.5], dark: 0 },
  farFront: { nodes: [[102,40],[115,46],[131,55],[143,62]], radii: [6,5.1,4,3], dark: 4 },
  nearRear: { nodes: [[48,36],[35,48],[24,55],[17,64]], radii: [11,7,4.4,3.7], dark: 1 },
  farRear: { nodes: [[65,36],[56,47],[47,52],[43,61]], radii: [8.5,5.8,3.9,3.2], dark: 5 },
};

function limbSegment(p,paint,a,b,r0,r1,sa,sb,shade,segment) {
  const l = length(a,b), al = angle(a,b), c = Math.cos(al), s = Math.sin(al);
  const sampleAngle = angle(sa,sb), sc = Math.cos(sampleAngle), ss = Math.sin(sampleAngle), sl = length(sa,sb);
  const r = Math.max(r0,r1)+1, cap = r*.56;
  p.each(Math.min(a[0],b[0])-r,Math.min(a[1],b[1])-r,Math.max(a[0],b[0])+r,Math.max(a[1],b[1])+r,
    (x,y,sx,sy) => {
      const dx=x-a[0], dy=y-a[1], u=dx*c+dy*s, v=dy*c-dx*s;
      const k=clamp(u/Math.max(1,l)), w=lerp(r0,r1,k), end=Math.max(-u,u-l,0);
      const edge=Math.hypot(v/w,end/cap);
      if(edge>1) return;
      const sampleX=sa[0]+sc*sl*k-ss*v*.86, sampleY=sa[1]+ss*sl*k+sc*v*.86;
      const tex=pixel(Math.floor(sampleX),Math.floor(sampleY));
      const stripe=((Math.floor(k*13)+Math.floor(v*.32)+segment*3)%7+7)%7;
      const fill=tex>=0 ? tex : stripe<2 ? (v>0?8:12) : v>0 ? 17:23;
      const tone=edge>.9 && end>0.25 ? Math.min(fill,14) : fill;
      paint(x,y,sx,sy,castShade(tone,shade));
    });
}

function limb(p, name, joints, paint, flatPaw = 0) {
  const {nodes,radii,dark} = limbs[name];
  // Distal segments first; the broad textured shoulder/haunch blends over the elbow.
  for(let i=1;i>=0;i--) limbSegment(p,paint,joints[i],joints[i+1],radii[i],radii[i+1],
    nodes[i],nodes[i+1],dark,i);
  const rotation=angle(joints[2],joints[3])-angle(nodes[2],nodes[3]);
  const scale=clamp(length(joints[2],joints[3])/length(nodes[2],nodes[3]),.76,1.19);
  let paws=plug(nodes[2],joints[2],rotation,scale);
  if (flatPaw > 0) {
    const toe=paws.out(...nodes[3]).map((n,i)=>lerp(n,joints[3][i],flatPaw));
    paws=plug(nodes[3],toe,rotation-0.45*flatPaw,scale);
  }
  patch(p,name,paws,paint,dark);
}

function head(p,g,paint) {
  const neck = plug([107,22],g.head,g.nod);
  const hinge = landmarks.hinge;
  const pivot = neck.out(...hinge);
  const jaw = plug(hinge,pivot,g.nod+g.jaw);
  const upper = neck.out(...landmarks.upperLip), lower = jaw.out(...landmarks.lowerLip);
  const lip = neck.out(124,29), rear = neck.out(116,32);
  // Paint the dark interior before the two opaque jaws. No skin pixels ever
  // stretch across the mouth; the teeth on each jaw follow only its rotation.
  if (g.jaw > -0.56) {
    const cavity=[pivot,lip,upper,lower,jaw.out(122,37),rear];
    p.each(...bounds(cavity),(x,y,sx,sy)=>{
      if(inside(x,y,cavity)) paint(x,y,sx,sy,5);
    });
  }
  patch(p,"jaw",jaw,paint);
  patch(p,"skull",neck,paint);
  if (g.jaw <= -0.56) {
    // Closed profile: a one-pixel lip seam. Trim the edge pixels individually
    // so the line reaches the nose without creating a detached tooth.
    for(let x=121;x<=130;x++){
      const y=x<=124?31:x<=128?32:31;
      const [xx,yy]=neck.out(x+.5,y+.5);
      paint(xx,yy,p.cellX(xx,yy),p.cellY(xx,yy),x>127?5:8);
    }
  }
}

export function drawReferenceTiger(p,C,g,{reveal=1,dissolve=0,edgeColor=C}) {
  if(reveal<=0||dissolve>=1) return;
  const left=Math.min(g.hip[0]-48,g.tailTip[0]-8), right=g.head[0]+37;
  const cut=lerp(right+2,left-13,reveal)+(right-left+30)*dissolve;
  const eroding=reveal<1||dissolve>0;
  const paint=(x,y,sx,sy,i)=>{
    const d=eroding ? x-cut+Math.sin(y*.31+x*.045)*5+Math.sin(y*.97)*2 : Infinity;
    if(d>=0) p.put(sx,sy,d<2.5?edgeColor(d<1?6:4):C(i));
  };
  mesh(p,"tail",(x,y)=>tailPoint(g,x,y),paint);
  limb(p,"farRear",g.farRear,paint);
  limb(p,"farFront",g.farFront,paint,g.flatFrontPaws);
  mesh(p,"trunk",(x,y)=>spinePoint(g,x,y),paint);
  limb(p,"nearRear",g.nearRear,paint);
  limb(p,"nearFront",g.nearFront,paint,g.flatFrontPaws);
  // A textured collar follows the shoulder into the independent head turn.
  limbSegment(p,paint,g.shoulder,g.head,13,10,[91,30],[108,22],0,2);
  head(p,g,paint);
}
