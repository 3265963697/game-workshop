import { clamp, lerp, smooth } from "../../core/math.js";
import { articulatedPose, HIT } from "./flame-tiger-reference-motion.js";

// This mesh lives in the 87×46 sprite. Its neutral pose is the original
// artwork, so diving out of that pose does not swap the face, coat or legs.
const columns = [0, 8, 15, 23, 31, 41, 48, 55, 61, 67, 73, 78, 83, 87];
const rows = [0, 6, 12, 17, 20, 24, 27, 30, 34, 38, 42, 46];
const vertices = rows.flatMap(y => columns.map(x => [x,y]));
const triangles = [];
for (let y=1;y<rows.length;y++) for (let x=1;x<columns.length;x++) {
  const d=y*columns.length+x, c=d-1, b=d-columns.length, a=b-1;
  triangles.push([a,b,c],[c,b,d]);
}

function arc(a,b,t,slope) {
  return lerp(a,b,t*t*(3-2*t))+slope*t*(1-t)*(1-t);
}

function sourceWithJaw(pixels,width,raise,jaw) {
  if (!raise) return pixels;
  jaw.set(pixels);
  for (let y=19;y<25;y++) for (let x=67;x<=76;x++) {
    if (y===19 && x>=75) continue;
    jaw[y*width+x]=0;
  }
  // The source lower jaw moves as one piece. Leave the upper muzzle and
  // its teeth in their own silhouette, so neither is dragged into a stripe.
  for (let y=19;y<25;y++) for (let x=67;x<=76;x++) {
    if (y===19 && x>=75) continue;
    const color=pixels[y*width+x];
    const dst=Math.max(17,y-raise)*width+x;
    if (color && !jaw[dst]) jaw[dst]=color;
  }
  // Fill the dark hinge below the whiskers instead of exposing an alpha gap.
  for (let y=17;y<22-raise*.5;y++) for (let x=66;x<=70;x++) {
    if (!jaw[y*width+x]) jaw[y*width+x]=2;
  }
  return jaw;
}

function rasterize(p,C,source,width,height,points,cut,edgeColor) {
  for (const [ia,ib,ic] of triangles) {
    const [ax,ay]=points[ia], [bx,by]=points[ib], [cx,cy]=points[ic];
    const ux=bx-ax, uy=by-ay, vx=cx-ax, vy=cy-ay, det=ux*vy-uy*vx;
    if (det<=1e-4) continue;
    const [sx,sy]=vertices[ia], [tx,ty]=vertices[ib], [rx,ry]=vertices[ic];
    p.each(Math.min(ax,bx,cx),Math.min(ay,by,cy),Math.max(ax,bx,cx),Math.max(ay,by,cy),
      (x,y,px,py)=>{
        const u=((x-ax)*vy-(y-ay)*vx)/det, v=(ux*(y-ay)-uy*(x-ax))/det;
        if (u< -1e-6 || v< -1e-6 || u+v>1.000001) return;
        const xx=Math.floor(sx+(tx-sx)*u+(rx-sx)*v);
        const yy=Math.floor(sy+(ty-sy)*u+(ry-sy)*v);
        if (xx<0 || xx>=width || yy<0 || yy>=height) return;
        const ink=source[yy*width+xx];
        if (!ink) return;
        const edge=x-cut+Math.sin(y*.64+x*.12)*2.8;
        if (edge>=0) p.put(px,py,edge<1.4 ? edgeColor(3) : C(ink-1));
      });
  }
}

export function createWorkshopLanding({width,height,pixels,unit,sourceFrame},options) {
  const release=sourceFrame+1;
  const poseAt=(frame)=>articulatedPose(frame,options,{standingStart:true});
  const origin=(g)=>[g.shoulder[0]*unit-48,g.shoulder[1]*unit-14];
  const from=origin(poseAt(release)), previous=origin(poseAt(release-1));
  const contact=poseAt(HIT), [landX,landY]=origin(contact);
  const to=[landX,landY-5];
  const jaw=new Uint8Array(pixels.length);
  const near=contact.nearFront[3].map(n=>n*unit);
  const far=contact.farFront[3].map(n=>n*unit);
  const claw=(options.clawFlex-1)*2.4;
  // Two fixed world positions. The slightly staggered far foot leaves a
  // readable gap at contact and stays attached when the shoulder dips.
  near[0]-=1;
  near[1]+=2;
  far[0]+=5;
  far[1]+=3;
  return (p,C,g,frame,{dissolve,edgeColor})=>{
    if (dissolve>=1) return;
    const t=clamp((frame-release)/(HIT-release));
    const approach=smooth(release,HIT,frame);
    const anatomyFrame=Math.max(HIT,frame-options.hitStop);
    const settle=smooth(HIT,HIT+2.7,anatomyFrame)*(1-smooth(HIT+5,HIT+10,anatomyFrame));
    const recover=smooth(HIT+3,HIT+9,anatomyFrame);
    const current=origin(g);
    const x=frame<HIT ? arc(from[0],to[0],t,(from[0]-previous[0])*(HIT-release)) : current[0];
    const y=frame<HIT ? arc(from[1],to[1],t,(from[1]-previous[1])*(HIT-release))
      : to[1]+clamp((current[1]-landY)*.40,-2.5,2.6);
    const raise=Math.round(clamp((-g.jaw+.04)*1.36)*5*approach);
    const baseX=Math.round(x), baseY=Math.round(y);
    // Travel distance moves the whole sprite. Extension is local until the
    // toes land, so a longer dash does not stretch the front legs farther.
    const pawOrigin=frame<HIT ? landX : baseX;
    const extension=(4+claw)*Math.sin(Math.PI*t);
    const nearX=(near[0]-pawOrigin-64)*approach+extension;
    const nearY=(near[1]-baseY-36)*approach;
    const farX=(far[0]-pawOrigin-83)*approach+extension;
    const farY=(far[1]-baseY-36)*approach;
    const pitch=.19*approach+.12*settle-.10*recover;
    const cos=Math.cos(pitch), sin=Math.sin(pitch);
    const points=vertices.map(([px,py])=>{
      const head=smooth(49,62,px)*(1-smooth(23,32,py));
      const fore=smooth(43,57,px)*smooth(25,35,py);
      const distant=smooth(67,78,px);
      const hind=(1-smooth(27,41,px))*smooth(21,36,py);
      const hip=smooth(14,32,px)*(1-smooth(35,52,px))*(1-smooth(24,33,py));
      const tail=(1-smooth(4,22,px))*(1-smooth(15,24,py));
      const hx=px-58, hy=py-12;
      const dx=head*(hx*(cos-1)-hy*sin+.6*approach+1.4*settle)+fore*lerp(nearX,farX,distant)
        +hind*(2*approach+4*settle+7*recover);
      const dy=head*(hx*sin+hy*(cos-1)+2.2*approach+1.3*settle-2*recover)+fore*lerp(nearY,farY,distant)
        +hind*(-3.5*approach-3*settle+6*recover)+hip*(-1.8*approach-2.2*settle)
        +tail*(g.tail+.61*options.tailFlex)*approach*4;
      return [baseX+px+dx,baseY+py+dy];
    });
    const cut=dissolve>0 ? x-10+98*dissolve : -Infinity;
    rasterize(p,C,sourceWithJaw(pixels,width,raise,jaw),width,height,points,cut,edgeColor);
  };
}
