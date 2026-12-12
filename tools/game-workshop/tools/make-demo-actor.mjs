// 原创像素剑客。每帧由同一组姿势生成图像和刀光坐标。
import fs from "node:fs";
import path from "node:path";
import { encodePng } from "../lib/png.mjs";

const size = 244, count = 32;
const id = "windscar2026";
const out = process.argv[2] || path.resolve(import.meta.dirname, "../assets", id);
// 帧、髋、上身倾角、前脚位置和抬高量、持剑手、剑角、披巾上扬量
const poses = [
  [0, 79,149,12,108,0, 111,126,-46, 0],
  [3, 76,151, 8,108,0, 110,119,-57, 2],
  [6, 70,155, 0,105,4,  94, 95,-95, 5],
  [9, 66,157,-7,101,9,  65, 78,-137, 1],
  [11,67,157,-6,104,10, 63, 78,-143,-4],
  [13,76,153,12,123,8,  84, 74,-133,-2],
  [14,85,151,23,136,4, 105, 76,-111, 6],
  [15,94,152,33,144,0, 130, 82,-78,12],
  [16,99,156,42,144,0, 153, 97,-37,19],
  [17,101,161,49,144,0,169,127,  3,24],
  [18,102,164,52,144,0,166,151, 27,26],
  [20,102,165,53,144,0,156,162, 39,20],
  [22,101,164,51,144,0,154,163, 40,12],
  [25,97,158,36,143,1, 145,153, 26, 0],
  [28,85,150,18,124,7, 119,135,-11,-5],
  [30,80,149,13,110,2, 112,128,-38,-2],
  [32,79,149,12,108,0, 111,126,-46, 0],
];

// Monotone cubic tangents avoid overshoot at every planted foot and hold.
function sample(t) {
  const i = poses.findIndex(row => row[0] > t) - 1;
  const a = poses[i], b = poses[i + 1], dt = b[0] - a[0], u = (t - a[0]) / dt;
  return a.map((v, j) => {
    const slope = (x, y) => (y[j] - x[j]) / (y[0] - x[0]);
    const tangent = (p, q) => p * q > 0 ? 2 * p * q / (p + q) : 0;
    const m = slope(a,b);
    const l = i ? tangent(slope(poses[i-1], a), m) : 0;
    const r = poses[i+2] ? tangent(m, slope(b, poses[i+2])) : 0;
    return v + (b[j]-v)*u*u*(3-2*u) + dt*u*(1-u)*((1-u)*l-u*r);
  });
}

const ink=0x100f21, black=0x1b1932, navy=0x2c2b50, blue=0x414779, sky=0x687ec0,
  rim=0x97b8f3, white=0xfff9e8, ice=0xc8dffa, gold=0xffbf57, bronze=0xad5535,
  wine=0x691733, red=0xce2340, vermilion=0xff4b39, coral=0xff9061, cyan=0x57ffff;
const rad = a => a * Math.PI / 180;
function frame(t) {
  const data = Buffer.alloc(size*size*4);
  const [,x,y,lean,foot,lift,hx,hy,angle,wind] = sample(t);
  const sn=Math.sin(rad(lean)), cs=Math.cos(rad(lean));
  const sx=x+sn*38, sy=y-cs*38;
  // Local coordinates for the torso, head, sleeves and blade. Rasterize once at native size.
  function local(ox,oy,c=1,s=0) {
    return (color,...xy) => {
      const xs=[], ys=[];
      for (let i=0;i<xy.length;i+=2) {
        xs.push(ox+c*xy[i]-s*xy[i+1]);
        ys.push(oy+s*xy[i]+c*xy[i+1]);
      }
      for (let row=Math.ceil(Math.min(...ys)); row<Math.max(...ys); row++) {
        const hits=[];
        for (let j=0,k=ys.length-1;j<ys.length;k=j++) {
          if ((ys[j]>row)!==(ys[k]>row)) hits.push(xs[j]+(row-ys[j])*(xs[k]-xs[j])/(ys[k]-ys[j]));
        }
        hits.sort((a,b)=>a-b);
        for(let j=0;j<hits.length;j+=2) {
          for(let col=Math.ceil(hits[j]);col<hits[j+1];col++) {
            if(col<1||row<1||col>=size-1||row>=size-1) throw Error("Clipped pose "+t);
            data.writeUInt32BE(color*256+255,(row*size+col)*4);
          }
        }
      }
    };
  }
  const p=local(0,0);
  function limb(ax,ay,bx,by,w,h,tone,lit) {
    const d=Math.hypot(bx-ax,by-ay), q=local(ax,ay,(bx-ax)/d,(by-ay)/d);
    q(ink,-4,-w,d+3,-h,d+4,h,-3,w);
    q(tone,-2,2-w,d+2,2-h,d+2,h-2,0,w-1);
    q(lit,0,2-w,d+2,2-h,d*.64,5-h,2,0);
    q(black,d*.3,w*.5,d*.84,-1,d+2,h-2,0,w-1);
  }

  function leg(front,kx,ky,fx,fy) {
    limb(x,y,kx,ky,14,10,front?navy:black,front?blue:navy);
    limb(kx,ky,fx,fy,9,6,black,front?sky:blue);
    const boot=local(fx,fy);
    boot(ink,-7,-5,5,-5,9,1,16,4,17,9,-8,9);
    boot(navy,-5,-4,4,-4,8,2,14,4,13,6,-6,6);
    boot(front?rim:blue,4,-3,9,1,14,4,7,3);
    boot(bronze,-6,5,15,5,15,7,-6,7);
    const knee=local(kx,ky);
    knee(ink,-10,-3,4,-9,10,-5,7,7,-6,8);
    knee(front?blue:navy,-8,-2,4,-7,8,-4,5,3,-6,6);
    knee(front?gold:bronze,-8,-2,4,-7,8,-4,4,-4,-8,0);
  }
  leg(false,(x+39)/2-4,(y+192)/2+3,38,192);
  leg(true,foot+4-lift*.5,y+10-lift,foot,192-lift);

  // Split coat tails open as the hips travel forward.
  const drift=(x-66)*.54;
  p(ink,x-10,y-6,x+9,y,x+1,y+26,x-12,y+21,x-27-drift,y+31,x-22-drift,y+21,x-42-drift,y+22);
  p(blue,x-9,y-4,x+4,y+6,x-24-drift,y+27,x-17-drift,y+18,x-37-drift,y+20);
  p(navy,x-4,y+1,x+3,y+9,x-24-drift,y+27,x-17-drift,y+18);
  p(gold,x-32-drift,y+17,x-14,y+4,x-28-drift,y+17);
  // Off-hand counterbalances the striking shoulder.
  const ex=sx-20, ey=sy+6, reach=lean*.61;
  limb(sx,sy,ex,ey,10,8,navy,blue);
  limb(ex,ey,ex+7-reach,ey+17-reach,8,6,black,blue);
  const fist=local(ex+7-reach,ey+17-reach);
  fist(ink,-6,-6,5,-4,6,5,-4,6);
  fist(bronze,-5,-4,4,-3,2,0,-4,0);
  const body=local(x,y,cs,sn);
  body(ink,-14,-42,8,-44,16,-31,11,-14,14,6,-11,9,-18,-27);
  body(navy,-13,-40,7,-41,14,-31,9,-14,11,4,-10,6,-16,-28);
  body(blue,-12,-36,12,-33,8,-16,-8,-10);
  body(black,-12,-39,-3,-17,11,-10,-10,-9,-16,-26);
  body(sky,10,-37,14,-30,-4,-12,-9,-13);
  body(ice,12,-34,13,-31,1,-19);
  body(ink,-14,-11,12,-9,13,1,-13,3);
  body(red,-13,-9,12,-7,12,-2,-12,1);
  body(gold,2,-9,10,-8,10,-1,2,0);
  body(bronze,4,-7,8,-6,8,-3,4,-2);

  const neckX=sx+sn*5, neckY=sy-cs*5;
  // Scarf wakes propagate from the knot toward two separately tapered ends.
  const scarf=local(neckX-5,neckY);
  const length=Math.min(neckX-10,50+drift);
  for (const lower of [1,0]) {
    const curve=(u)=>u*(16+lower*19-wind*1.6)+u*9*Math.sin(8*u-t*Math.PI/8+lower);
    for(let j=0;j<24;j++) {
      const u=j/24,v=(j+1)/24, a=-u*length,b=-v*length;
      const m=curve(u),n=curve(v),w=(lower?8:13)*(1-u*u);
      scarf(lower?wine:red,a,m,b,n,b,n+w,a,m+w);
      scarf(lower?red:vermilion,a,m,b,n,b,n+w*.38,a,m+w*.38);
    }
  }
  const nod=rad(lean*.34-5);
  const head=local(neckX+sn*5+1,neckY-12,Math.cos(nod),Math.sin(nod));
  head(ink,-14,-9,8,-14,15,-6,15,3,17,6,11,15,-10,12,-16,1);
  head(black,-8,-5,12,-8,13,3,15,6,10,13,-8,10);
  head(0xffb582,1,-6,13,-6,13,3,4,5,-3,1);
  head(ink,1,-3,14,0,9,4,5,4);
  head(cyan,5,0,12,1,9,3,6,3);
  head(blue,1,6,14,4,12,7,7,9);
  head(ink,-14,10,-22,4,-17,2,-25,-8,-15,-7,-21,-17,-8,-14,-9,-21,3,-16,13,-18,10,-14,21,-11,14,-6,16,0,8,-4,2,4,1,0,-6,9,-8,4);
  head(sky,-13,8,-19,4,-13,3,-22,-6,-10,-6,-18,-15,-5,-11,-7,-18,3,-14,11,-16,7,-12,18,-11,12,-6,14,-2,8,-6,3,2,2,-4,-5,6,-6,0);
  head(ice,-16,1,-9,-3,-19,-5,-8,-5,-16,-13,-3,-10,-6,-17,3,-13,9,-15,6,-11,17,-10,10,-7,13,-3,7,-7,3,0,2,-7,-4,2,-3,-5);
  head(white,-13,-12,-1,-9,-4,-15,4,-11,12,-10,5,-8,0,-8,-5,-4,-3,-8);
  const collar=local(neckX,neckY);
  collar(wine,-15,-6,14,-2,12,7,3,12,-13,6);
  collar(red,-14,-6,14,-2,10,5,2,8,-11,3);
  collar(vermilion,-13,-5,14,-2,12,1,3,3);
  collar(coral,-8,-4,12,-2,6,0);

  // Solve the near elbow from the animated wrist and shoulder.
  const ax=sx-5,ay=sy+2,dx=hx-ax,dy=hy-ay,d=Math.hypot(dx,dy);
  const bend=Math.sqrt(Math.max(0,22**2-d*d/4));
  const elbowX=ax+dx*.5-dy/d*bend, elbowY=ay+dy*.5+dx/d*bend;
  limb(ax,ay,elbowX,elbowY,11,8,blue,sky);
  const pad=local(ax,ay,cs,sn);
  pad(ink,-14,5,-10,-7,-3,-10,9,-7,12,1,6,10,-8,10);
  pad(blue,-12,5,-9,-5,-3,-8,8,-5,10,0,5,7,-7,8);
  pad(sky,-12,4,-8,-5,-3,-8,8,-5,2,-2);
  pad(rim,-9,-4,-3,-8,7,-5,-3,-5);
  pad(gold,-12,4,2,1,9,-1,9,2,-11,7);
  limb(elbowX,elbowY,hx,hy,8,6,black,sky);
  const cuff=local(hx,hy,(hx-elbowX)/Math.hypot(hx-elbowX,hy-elbowY),(hy-elbowY)/Math.hypot(hx-elbowX,hy-elbowY));
  cuff(gold,-11,-7,-7,-6,-6,6,-10,6);
  cuff(bronze,-11,-1,-7,-1,-6,6,-10,6);

  const c=Math.cos(rad(angle)),s=Math.sin(rad(angle));
  const blade=local(hx,hy,c,s);
  blade(ink,-17,-3,11,-4,63,-3,70,-1,62,3,10,4,-17,3);
  blade(gold,-16,-2,-12,-2,-12,2,-16,2);
  blade(sky,9,-3,61,-2,69,-1,60,2,9,3);
  blade(white,10,0,68,-1,60,2,10,3);
  blade(ice,12,-3,62,-2,13,-1);
  blade(ink,5,-10,11,-7,11,8,6,11);
  blade(gold,6,-9,10,-6,10,7,7,9);
  blade(bronze,7,1,10,1,10,6,7,9);
  blade(ink,-6,-6,4,-7,6,-3,5,5,0,7,-6,4);
  blade(navy,-5,-4,3,-5,5,-2,3,4,-4,3);
  blade(rim,-4,-4,3,-5,3,-2,-4,-2);
  const point = r => [Math.round(hx+c*r),Math.round(hy+s*r)];
  const [a,b]=point(10), [u,v]=point(68);
  return { image:{w:size,h:size,data}, stick:{ax:a,ay:b,bx:u,by:v} };
}

fs.mkdirSync(out,{recursive:true});
const frames=[], keys=[];
for(let index=0;index<count;index++){
  const {image,stick}=frame(index);
  const file=String(index).padStart(3,"0")+".png";
  fs.writeFileSync(path.join(out,file),encodePng(image));
  frames.push({path:"assets/"+id+"/"+file,w:size,h:size,duration:40});
  keys.push({index,stick});
}
fs.writeFileSync(path.join(out,"meta.json"),JSON.stringify({id,name:"逐风 · 挥剑",frames,count,keys},null,1));
