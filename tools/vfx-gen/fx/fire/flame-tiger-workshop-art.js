import { inflateSync } from "node:zlib";
import { clamp, lerp, smooth } from "../../core/math.js";
import source from "./assets/flame-tiger-workshop-87x46.json" with { type: "json" };
import { drawWindupLeg } from "./flame-tiger-workshop-poses.js";
import { createWorkshopLanding } from "./flame-tiger-workshop-landing.js";

const { width, height, palette } = source;
const pixels = inflateSync(Buffer.from(source.pixels, "base64"));
if (pixels.length !== width * height || pixels.some(i => i > palette.length)) throw new Error("Invalid workshop tiger");
export { palette };
export const UNIT = 0.6;
export const heatSlots = [3,6,9,12,14,16,17,18,20,23];
export const SOURCE_FRAME = 17;
export const createLanding = options => createWorkshopLanding({width,height,pixels,unit:UNIT,sourceFrame:SOURCE_FRAME},options);

const trunk = [[18,13],[29,9],[39,9],[39,1],[62,0],[65,10],[62,17],[65,22],[63,25],
  [55,28],[49,27],[41,29],[37,26],[29,28],[20,24],[18,20]];
const tail = [[0,2],[19,2],[19,10],[26,12],[25,17],[21,20],[14,25],[0,25]];
const head = [[58,4],[70,3],[80,8],[84,17],[81,21],[78,21],[78,27],[67,27],[64,24],
  [60,22],[59,17],[58,12],[56,8]];
const cheek = [[55,8],[60,5],[63,8],[62,17],[66,22],[66,24],[61,24],[56,19]];
const shoulder = [[40,6],[54,4],[63,8],[60,15],[62,23],[59,26],[49,26],[43,22],[40,18]];

function inside(x,y,points) {
  let hit = false;
  for (let i=0,j=points.length-1; i<points.length; j=i++) {
    const [a,b] = points[i], [c,d] = points[j];
    if ((b>y)!==(d>y) && x<(c-a)*(y-b)/(d-b)+a) hit = !hit;
  }
  return hit;
}

const select = polygon => [...pixels.entries()].flatMap(([i,index]) => {
  const x=i%width, y=Math.floor(i/width);
  return index && (!polygon || inside(x+.5,y+.5,polygon)) ? [[x,y,index-1]] : [];
});
const whole = select(), bodyPixels = select(trunk), tailPixels = select(tail);
const headPixels = select(head), cheekPixels = select(cheek), shoulderPixels = select(shoulder);
// The source has a few pressed-in foreleg pixels right under the cheek.
// Exclude those from the moving head; in a standing pose they hang alone.
const windupHead = headPixels.filter(([x,y])=>x>=68 || y<24);
const mouthTop = windupHead.filter(([x,y])=>y<=17 || x<67 || (x>=75 && y<=19));
const lowerMouth = windupHead.filter(([x,y])=>x>=67 && y>=19 && !(x>=75 && y<=19));
const paws = {
  nearRear: {
    bones: [[28,23],[22,26],[15,32],[11,36]],
    art: select([[7,33],[14,29],[17,32],[16,36],[14,39],[7,39],[6,36]]),
  },
  farRear: {
    bones: [[35,22],[31,26],[27,30],[24,34]],
    art: select([[21,31],[24,28],[29,28],[29,31],[27,36],[21,36]]),
  },
  nearFront: {
    bones: [[49,18],[47,25],[55,29],[64,34]],
    art: select([[54,28],[62,26],[67,28],[69,31],[70,34],[69,38],[62,39],[60,36],[57,36],[56,31]]),
  },
  farFront: {
    bones: [[57,19],[63,25],[74,31],[80,35]],
    art: select([[72,29],[77,28],[84,33],[84,38],[78,38],[75,35],[71,33]]),
  },
};
// The approved eye, brow and muzzle are a rigid 12 x 8 patch. The renderer
// can reject remapped/filtered copies even when the sprite itself is detailed.
export const facePatch = headPixels.filter(([x,y])=>x>=62 && x<74 && y>=8 && y<16)
  .map(([x,y,i])=>[x-62,y-8,i]);

const unit = ([x,y]) => [x*UNIT,y*UNIT];
function stamp(p,C,pts,x,y,shift) {
  const dx=Math.round(x), dy=Math.round(y);
  for (const [sx,sy,i] of pts) p.px(dx+sx,dy+sy+(shift?.(sx,sy) ?? 0),C(i));
}

function stampReachPaw(p,C,key,tx,ty) {
  const {art,bones}=paws[key], [px,py]=bones.at(-1);
  stamp(p,C,art,tx-px,ty-py);
}

function drawSourceHead(p,C,x,y,raise) {
  stamp(p,C,cheekPixels,x,y);
  if (!raise) {
    stamp(p,C,windupHead,x,y);
    return;
  }
  // Use the source jaw at rest with a smaller opening. Fill the hinge behind
  // it; shifting the jaw must never leave an empty slit or a floating fang.
  const xx=Math.round(x), yy=Math.round(y);
  p.poly([[65,16],[72,16],[75,18],[74,21-raise],[71,23-raise],[66,22-raise]]
    .map(([u,v])=>[xx+u,yy+v]),C(1));
  stamp(p,C,lowerMouth,x,y-raise,(px,py)=>Math.max(0,16-(py-raise)));
  stamp(p,C,mouthTop,x,y);
}

function drawExtendedLeg(p, C, key, path) {
  const [[jx,jy],[kx,ky],[ax,ay],[tx,ty]] = path;
  const front=key.endsWith("Front"), far=key.startsWith("far");
  const n=far ? .74 : 1;
  const j=(x,y)=>[jx+x*n,jy+y*n], k=(x,y)=>[kx+x*n,ky+y*n];
  const a=(x,y)=>[ax+x*n,ay+y*n];
  const joint=[lerp(ax,tx,.64),lerp(ay,ty,.64)];
  const t=(x,y)=>[joint[0]+x*n,joint[1]+y*n];
  const fill=(near,shade,...pts)=>p.poly(pts,C(far?shade:near));
  const w=front?6:8;
  fill(1,1,j(-w,-6),j(w-1,-7),j(w,1),k(5,2),a(3,1),t(2,-1),t(1,2),
    t(-2,2),a(-3,1),k(-5,2),j(-w-1,1));
  fill(10,5,j(-w+1,-5),j(w-2,-6),j(w-1,1),k(4,2),a(2,0),t(1,-1),
    t(1,1),t(-2,0),a(-2,0),k(-4,1),j(-w,1));
  fill(14,9,j(-w+1,-5),j(3,-5),j(4,0),k(3,0),k(-2,1),j(-4,1),j(-w+1,0));
  fill(17,10,j(-w+2,-5),j(2,-5),j(1,-2),k(0,-2),j(-3,-1),j(-w+2,-2));
  fill(5,3,j(-w,0),j(-4,0),k(0,0),k(3,1),k(1,3),k(-2,2),j(-3,2));
  fill(14,9,k(0,2),k(3,1),a(2,0),t(1,-1),t(1,1),t(-2,0),a(-2,0));
  fill(16,10,k(-1,2),k(1,2),a(1,-1),a(0,1),a(-2,0));
  stampReachPaw(p,C,key,tx,ty);
}

// Retarget the last frames of the reach to the claws in the supplied drawing.
// Without this offset the old rig tucks its paws much higher, then they pop
// into a different position as soon as the exact source frame is shown.
function trackPaw(g,key,x0,y0,blend,footShift=0) {
  return g[key].map((point,i)=>{
    const [x,y]=unit(point);
    const [px,py]=paws[key].bones[i];
    return [lerp(x,x0+px,blend)+(i>=2 ? footShift : 0),lerp(y,y0+py,blend)];
  });
}

export function drawWorkshopOpening(p,C,g,frame,options) {
  const [sx,sy] = unit(g.shoulder);
  const [,hy] = unit(g.hip);
  const [fx,fy] = unit(g.head);
  const x=sx-48,y=sy-14;
  // Hold the supplied pixel drawing through the extension, moving it only by
  // whole pixels. The attack key makes no substitutions to the sprite.
  if (frame>=SOURCE_FRAME-1 && frame<=SOURCE_FRAME+1
    && options.clawFlex===1 && options.tailFlex===1 && options.biteFlex===1) {
    stamp(p,C,whole,x,y);
    return;
  }

  const lift=(px)=>Math.round((hy-sy-2)*(1-clamp((px-25)/23)));
  const tailShift=(px)=>lift(px)+Math.round((g.tail+.61)*Math.max(0,21-px)*.23);
  const plant=1-smooth(9,12,frame);
  const groundFront=1-smooth(9,11,frame);
  const reach=smooth(12,16,frame)*(1-smooth(18,22,frame));
  const foreReach=reach*(1-Math.abs(options.clawFlex-1)*.6);
  const nearRear=trackPaw(g,"nearRear",x,y,reach,3*plant);
  const farRear=trackPaw(g,"farRear",x,y,reach,2*plant);
  const nearFront=trackPaw(g,"nearFront",x,y,foreReach), farFront=trackPaw(g,"farFront",x,y,foreReach);
  const hips=1-reach;
  nearRear[0]=[lerp(nearRear[0][0],x+28,.8*hips),lerp(nearRear[0][1],y+21+lift(28),.8*hips)];
  farRear[0]=[lerp(farRear[0][0],x+35,.6*hips),lerp(farRear[0][1],y+19+lift(35),.6*hips)];
  stamp(p,C,tailPixels,x,y,tailShift);
  const opening=frame<SOURCE_FRAME-1;
  const drawLeg=(key,path,grounded)=>{
    if (opening) drawWindupLeg(p,C,key,path,grounded>.5,frame>=14,stampReachPaw);
    else drawExtendedLeg(p,C,key,path);
  };
  drawLeg("farRear",farRear,plant);
  drawLeg("farFront",farFront,groundFront);
  drawLeg("nearRear",nearRear,plant);
  stamp(p,C,bodyPixels,x,y,lift);
  drawLeg("nearFront",nearFront,groundFront);
  stamp(p,C,shoulderPixels,x,y);
  const frontX=fx-60, frontY=fy-8;
  if (opening) {
    drawSourceHead(p,C,lerp(frontX,x,reach),lerp(frontY,y,reach),Math.round(2*(1-smooth(6,13,frame))));
  } else {
    stamp(p,C,cheekPixels,frontX,frontY);
    stamp(p,C,headPixels,frontX,frontY);
  }
}
