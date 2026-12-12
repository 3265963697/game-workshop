import { fit } from "../../core/color.js";

const palette = ["#101731","#17335a","#115775","#078888","#19bca4","#67ebc6","#ceffe2",
  "#88373a","#d26a25","#ffaa33","#ffdd68","#fff4b2","#fffef0","#d73740"];
export const meta = {
  name:"龙翔九天", desc:"云潮托起青龙，金鬃逆风，昂首吐珠，九芒破空。", tags:["dragon","pixel-art","one-shot"],
  size:[288,400], origin:[144,360], duration:3.2, fps:30, loop:false, audio:false,
  options:{palette,seed:19,wind:1,sparks:72,intensity:1},
  params:{
    palette:{type:"color[]",min:14,default:palette}, seed:{type:"int",min:0,max:9999,default:19},
    intensity:{type:"number",min:0,max:1.4,default:1},
    wind:{type:"number",min:0,max:1.4,default:1}, sparks:{type:"int",min:0,max:120,default:72}
  }
};
const {sin,cos,PI,hypot,atan2}=Math, tau=2*PI;
const sat=x=>Math.max(0,Math.min(1,x));
function ease(x){x=sat(x);return x*x*(3-2*x)}
function curve(nodes,u){
  const i=Math.min(nodes.length-2,Math.floor(u)),s=u-i;
  return nodes[i].map((b,j)=>{
    const a=nodes[Math.max(0,i-1)][j],c=nodes[i+1][j],d=nodes[Math.min(nodes.length-1,i+2)][j];
    return b+.5*s*((c-a)+s*((2*a-5*b+4*c-d)+s*(3*(b-c)+d-a)));
  });
}
// Resample the spine by distance so the scales keep their spacing around bends.
function spine(t){
  const w=sin(5*t), h=ease((t-1.42)/.65);
  const nodes=[[0,0],[20,-29],[65+5*w,-64],[52,-104],[-49,-147],
    [-68+5*w,-187],[-35,-223],[6,-234-5*w],[30+5*w,-240-10*h],[43,-265-5*h]];
  const points=[nodes[0]];
  let last=nodes[0],d=0;
  for(let k=1;k<=450;k++){
    const p=curve(nodes,k/50),len=hypot(p[0]-last[0],p[1]-last[1]);
    for(;d<len;d++)points.push(last.map((v,j)=>v+(p[j]-v)*d/len));
    d-=len;last=p;
  }
  return points;
}
function brush(p,C,x,y,angle,scale){
  const u=cos(angle)*scale,v=sin(angle)*scale;
  const at=(a,b)=>[x+a*u-b*v,y+b*u+a*v];
  function shape(c,...xy){
    const pts=[];
    for(let i=0;i<xy.length;i+=2)pts.push(at(xy[i],xy[i+1]));
    p.poly(pts,C[c]);
  }
  function stroke(c,r,pts){
    for(let i=1;i<pts.length;i++)p.beam(...at(...pts[i-1]),...at(...pts[i]),r*scale,C[c]);
  }
  return [shape,stroke,at];
}
// A curved, tapered brush with a coloured core and a sharpened rim.
function ribbon(p,C,points,width,colors){
  if(width<.4)return;
  const pts=Array.from({length:23},(_,j)=>curve(points,j*(points.length-1)/22));
  function edge(f){
    return pts.map(([x,y],j)=>{
      const a=pts[Math.max(0,j-1)],b=pts[Math.min(22,j+1)];
      const dx=b[0]-a[0],dy=b[1]-a[1];
      const w=f*width*(1-(j/22)**1.4)/(hypot(dx,dy)||1);
      return [x+dy*w,y-dx*w];
    });
  }
  const top=edge(-1);
  for(const [i,f] of [1,.39,-.28].entries()){
    p.poly([...top,...edge(f).reverse()],C[colors[i]]);
  }
  p.polyline(edge(-.83),C[colors[3]]);
}
function head(p,C,q,a,k,t,wind,roar){
  const [s,l,at]=brush(p,C,...q,a,k);
  // Long locks share the neck's shadow, with fine light along the leading edge.
  for(let i=0;i<6;i++){
    const y=-15+i*6, bend=(i-2)*3+wind*4*sin(8*t+i*.8);
    const tip=-55+Math.abs(2-i)*5+4*cos(i*3);
    const locks=[[-1,y+3],[-15,y],[-33,y+bend*.6],[tip,y+bend-5]];
    ribbon(p,C,locks.map(v=>at(...v)),(10-i*.55)*k,[7,8,9,11]);
  }
  for(const off of [9,0]){
    const horn=[[-6+off,-9],[-16+off,-24],[-30+off,-28],[-43+off,-40]];
    l(7,5,horn);l(9,4,horn);l(11,2,horn);
    s(10,-31+off,-27,-28+off,-43,-26+off,-27);
    s(11,-20+off,-25,-21+off,-38,-16+off,-23);
    s(12,-44+off,-39,-49+off,-47,-41+off,-40);
    p.glow(...at(-28+off,-30),17*k,C[9],.45);
  }
  const g=roar*9;
  s(0,-15,-9,0,-17,15,-11,21,-4,33,-9,38,-5,36,3,14,6,33,9+g,28,15+g,7,15,-12,20,-7,12,-23,10);
  s(7,4,2,31,0,22,5,30,10+g,10,10+g);
  s(13,10,8,19,6,29,10+g,15,10+g);
  s(11,3,10,25,10+g,33,7+g,30,13+g,13,14+g,1,13);
  s(12,23,11+g,25,6+g,27,11+g);
  s(3,-15,-7,-2,-15,12,-9,20,-2,29,-5,31,1,12,4,5,12,-9,16,-3,8,-19,8,-11,2,-23,-2);
  s(5,-15,-6,0,-13,15,-6,17,-2,7,1,-8,0);
  s(4,-14,6,0,2,12,2,1,9,-6,11,0,6);
  s(6,-15,2,3,1,-7,5,-3,2);
  s(0,-3,-8,12,-6,15,-1,6,1);
  s(12,1,-6,11,-5,10,-2,6,-2);
  s(10,7,-5,12,-5,10,-2,8,-2);
  p.glow(...at(8,-4),10*k,C[9],.8);
  p.glow(...at(8,-4),4*k,C[12],.9);
  p.glow(...at(30,4),22*k,C[9],roar*.54);
  s(9,-21,-17,-3,-14,12,-8,15,-4,0,-8,-13,-8,-8,-11);
  s(11,-17,-16,-3,-13,12,-7,0,-10);
  s(10,13,-6,22,-5,30,-10,36,-7,36,0,26,2,10,4,16,0);
  s(11,17,-4,26,-5,31,-9,36,-7,31,-6,24,-2);
  s(0,29,-4,34,-6,32,-2);
  for(const x of [17,23,30])s(12,x,2,x+4,1,x+1,x===30?9:6);
  s(10,10,13,18,14+g,8,24+g,9,18,-3,26,3,14);
  // Whiskers trail with a travelling wave.
  for(let j=0;j<2;j++){
    const knots=[[32,0],[41,4],[39,14+j*8],[21,23+j*11],[-8,26+j*9],[-29,34+j*7],[-48,28+j*10]];
    let prev=knots[0];
    for(let i=1;i<=60;i++){
      const r=curve(knots,i/10);
      r[1]+=wind*i*.14*sin(i*.14-t*10+j);
      p.line(...at(...prev),...at(...r),C[j?5:11]);
      if(i%3===0)p.glow(...at(...r),6*k,C[j?4:9],.38);
      prev=r;
    }
  }
}
function dragon(p,C,t,wind){
  const path=spine(t),n=path.length-1;
  // The final surge follows the nose, with the tail lifting last.
  const lift=ease((t-2.07)/.36);
  if(lift)for(let i=0;i<=n;i++){
    const f=lift*(i/n)**3;
    path[i][0]+=36*f;
    path[i][1]-=33*f;
  }
  const rise=ease((t-.25)/1.18), roar=ease((t-1.68)/.37);
  const end=Math.round(n*(.91*rise+.09*roar));
  const start=Math.round(n*ease((t-1.86)/.56));
  const k=ease((t-.25)/.34)*(1-ease((t-2.1)/.34));
  if(k<.03||end<=start)return;
  const angle=i=>{
    const [x,y]=path[Math.max(0,i-6)],r=path[Math.min(n,i+6)];
    return atan2(r[1]-y,r[0]-x);
  };
  const radius=i=>k*(3+11*ease((i-start)/175)+2*sin((i-start)/n*PI))*ease((i-start)/28);
  const arms=side=>{
    for(const offset of [78,270]){
      const i=end-offset-side*12;
      if(i<=start+22)continue;
      const f=sin(t*6+offset)*3,scale=k*ease((i-start-22)/60);
      const [s,l,at]=brush(p,C,...path[i],angle(i),scale);
      const pts=[[0,side*6],[-7,side*20],[-3+f,side*25],[9+f,side*29]];
      ribbon(p,C,pts.map(v=>at(...v)),7*scale,[1,2,3,5]);
      l(3,5,pts);l(5,1.6,pts);
      s(4,-4,side*17,-22,side*25,-11,side*24,-15,side*30,0,side*23);
      s(6,-5,side*18,-21,side*25,-6,side*22);
      for(let j=-1;j<=1;j++){
        const x=8+f,y=side*29+j*5;
        l(9,3,[[x,side*29],[x+7,y],[x+11,y+1]]);
        s(11,x+8,y-1,x+14,y,x+15,y+5,x+11,y+2);
      }
      p.glow(...at(15+f,side*29),13*scale,C[9],.6);
    }
  };
  arms(-1);
  for(let i=end-16;i>start;i-=12){
    const r=radius(i);
    if(r<2)continue;
    const [,,at]=brush(p,C,...path[i],angle(i),r/15);
    const h=-24+wind*3*sin(t*9+i*.06);
    ribbon(p,C,[[5,-9],[-4,-17],[-15,h+3],[-27,h]].map(v=>at(...v)),r*.39,[7,8,9,10]);
    p.glow(...at(-9,-17),r*1.5,C[9],.22);
  }
  // Nearest spine sample supplies local UVs for the overlapping scale rows.
  const field=new Map();
  for(let i=start;i<=end;i++){
    const [x,y]=path[i],a=angle(i),u=cos(a),v=sin(a),r=radius(i);
    for(let b=Math.floor(y-r);b<=y+r;b++)for(let m=Math.floor(x-r);m<=x+r;m++){
      const dx=m-x,dy=b-y,d=dx*dx+dy*dy;
      if(d>r*r)continue;
      const key=m+512*b;
      if((field.get(key)?.d??Infinity)<=d)continue;
      field.set(key,{d,m,b,r,z:(dy*u-dx*v)/r,s:i+dx*u+dy*v-end});
    }
  }
  for(const {d,m,b,r,z,s} of field.values()){
    const row=Math.floor(z*3),v=z*3-row;
    const u=(s+600+5*(row%2)+3*sin(v*PI))%10;
    let c=z<-.78?6:z<-.58?5:z<-.32?4:z<-.05?3:z<.36?2:1;
    if(u<1.4 && z>-.58 && z<.36)c++;
    if(z>.42)c=z>.87?8:z>.69?9:z>.52?10:8;
    if(z>.47 && z<.54)c=11;
    if(z>.58 && (s+606+5*z)%9<1.1)c=8;
    if(d>(r-1.1)**2)c=z<0?5:7;
    p.dot(m,b,C[c]);
  }
  // A crest of light travels from the tail towards the pearl.
  for(let i=start;i<end;i+=6){
    const r=radius(i),a=angle(i),[x,y]=path[i];
    const wave=Math.exp(-Math.pow(((end-i)-n*(2.04-t)*1.52)/47,2));
    p.glow(x+sin(a)*r*.68,y-cos(a)*r*.68,r*2.45,C[3],.072+.16*wave);
    if(wave>.01)p.glow(x,y,r*1.4,C[5],wave*.28);
  }
  arms(1);
  const a=angle(end);
  head(p,C,path[end],Math.max(-2.44,a)+.31*roar,k,t,wind,roar);
}

function star(p,C,x,y,r,c=10){
  if(r<.55)return;
  const w=r*.21;
  p.glow(x,y,Math.min(28,r*2.65),C[c],.79);
  p.poly([[x-r,y],[x-w,y-w],[x,y-r*1.5],[x+w,y-w],[x+r,y],[x+w,y+w],[x,y+r*1.5],[x-w,y+w]],C[12]);
  p.dot(x,y,C[12]);
}

// Three nested curls share a wind-swept base. Only the upper edges catch light.
function cloud(p,C,x,y,k,side){
  if(k<.08)return;
  const at=(a,b)=>[x+side*a*k,y+b*k];
  const lobes=[[-17,1,9],[-3,-5,15],[13,-1,10],[25,3,6]];
  for(const [a,b,r] of lobes){
    p.disc(...at(a,b),r*k,(d,ang)=>C[d>.87&&sin(ang)<-.14?5:d>.75?3:2],.94);
  }
  p.poly([at(-53,9),at(-22,2),at(29,4),at(48,7),at(11,10),at(-17,11)],C[2]);
  for(const [a,b,r] of lobes.slice(0,3)){
    let prev=at(a,b);
    for(let i=1;i<=34;i++){
      const u=i/34,theta=u*8.4,q=at(a+r*u*.84*cos(theta),b-r*u*.84*sin(theta));
      p.line(...prev,...q,C[u>.63?4:3]);prev=q;
    }
  }
  p.line(...at(-44,8),...at(12,8),C[4]);
  p.line(...at(-11,12),...at(31,10),C[3]);
  p.glow(...at(-4,-14),21*k,C[4],.41);
}

function tide(p,C,t){
  const power=ease((t+.06)/.33)*(1-ease((t-.34)/.5));
  const v=ease(t/.48)*(1-ease((t-1.48)/.78));
  p.glow(0,-9,43,C[9],power*.96);
  star(p,C,0,-8,15*power);
  for(const side of [-1,1]){
    cloud(p,C,side*(26+55*v),-12+side*6,v,side);
    cloud(p,C,side*(69+12*t),-97-30*t-side*44,.65*ease((t-.62)/.63)*(1-ease((t-1.7)/.62)),side);
    for(let j=0;j<2;j++){
      let prev;
      for(let i=0;i<=65;i++){
        const u=i/65,a=u*2.68+t*3.3+j*.61,r=v*(91-21*j);
        const q=[side*r*cos(a),side*.18*r*sin(a)-4*j-22*u*u*v];
        if(prev&&v>.06){
          p.beam(...prev,...q,v*(1.2+j)*sin(PI*u),C[j?5:4]);
          if(i%5===0)p.glow(...q,12,C[4],.27*v*sin(PI*u));
        }
        prev=q;
      }
    }
  }
}

// The pearl stays above the muzzle. Nine curling trails break into falling flecks.
function pearl(p,C,t,dust){
  const u=sat((t-2.23)/.925),x=81,y=-302;
  const charge=ease((t-1.76)/.46)*(1-ease((t-2.31)/.45));
  if(charge>0){
    const r=11*charge;
    p.glow(x,y,47,C[9],.95*charge);
    p.disc(x,y,r,d=>C[d>.83?9:d>.62?10:11],1);
    star(p,C,x,y,16*charge);
  }
  if(!u||u>=1)return;
  const pulse=sin(PI*sat(u/.38));
  p.glow(x,y,55,C[11],pulse*1.18);
  for(let j=0;j<9;j++){
    const angle=.78+j*.385;
    const distance=[57,91,139,172,158,190,170,132,74][j];
    const tip=1-(1-u)**3,base=ease((u-.13)/.87);
    const at=v=>{
      const a=angle+.35*(1-v);
      return [x+distance*v*cos(a),y+distance*v*sin(a)+v*v*35];
    };
    const width=(j%2?2.4:4)*sin(PI*Math.sqrt(u));
    let prev=at(base);
    for(let i=1;i<=22;i++){
      const v=i/22,q=at(base+(tip-base)*v),w=width*sin(PI*v);
      p.beam(...prev,...q,w,C[j%3?9:4]);
      if(w>.6)p.line(...prev,...q,C[j%3?11:6]);
      if(i%2===0)p.glow(...q,10,C[j%3?9:4],w*.21);
      prev=q;
    }
    star(p,C,...prev,width*1.3);
  }
  for(const [a,b,c,d] of dust){
    const v=sat((u-.18*a)/.82),angle=1.27+2.17*b;
    const reach=(26+173*c)*(1-(1-v)**3);
    const px=x+reach*cos(angle)*.86,py=y+reach*sin(angle)+99*v*v;
    const size=sin(PI*v)*(1+3*d);
    if(d>.42)star(p,C,px,py,size,a>.32?9:4);
    else p.beam(px,py,px+size,py-2*size,1.5*sin(PI*v),C[10]);
  }
}

export function create({palette:ramp=palette,seed=19,wind=1,sparks=72,intensity=1}){
  const C=fit(ramp,14);
  const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const dust=Array.from({length:sparks},()=>[rnd(),rnd(),rnd(),rnd()]);
  return {draw(p,t){
    p.lightK*=intensity;
    tide(p,C,t);
    for(const [a,b,c,d] of dust){
      const u=(t-.06-1.81*a)/1.06;
      if(u<0||u>1)continue;
      const x=(b-.5)*(70+150*ease(u*2))+7*sin(t*6+c*15),y=-u*(87+221*c);
      const size=sin(PI*u);
      if(d>.39)star(p,C,x,y,(1+d*2.6)*size,c>.45?10:4);
      else {
        p.glowLine(x,y,x,y+14*size,4,C[4],size*.5);
        p.beam(x,y,x,y+11*size,1.3*size,C[5]);
      }
    }
    dragon(p,C,t,wind);
    cloud(p,C,-14,3,.84*ease(t/.46)*(1-ease((t-1.52)/.7)),-1);
    pearl(p,C,t,dust);
  }};
}

