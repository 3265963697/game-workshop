import { fit, mix } from "../../core/color.js";
import { bump, clamp, ease, lerp, rng, seg, smooth, TAU } from "../../core/math.js";

const PAL = ["#151226", "#282039", "#42304c", "#60405c", "#805263", "#a96f74", "#d69687",
  "#711d4a", "#b4294a", "#e83d46", "#ff663f", "#ffac53", "#ffda7f", "#fff5db"];
const HIT = 0.50;

export const meta = {
  name: "陨石坠落 · 地裂震击",
  desc: "火焰绕过黑岩，短闪照亮触地点，地皮由近至远错层隆起并落回深坑。",
  tags: ["earth", "fire", "meteor", "impact", "quake"],
  size: [384, 288], origin: [192, 209], duration: 1.60, fps: 30, loop: false,
  options: { palette: PAL, seed: 71, shakeStrength: 1, debris: 29, fractures: 11 },
  params: {
    palette: { type: "color[]", min: PAL.length, default: PAL },
    seed: { type: "int", min: 0, max: 2147483647, default: 71 },
    shakeStrength: { type: "number", min: 0, max: 1, default: 1 },
    debris: { type: "int", min: 0, max: 42, default: 29 },
    fractures: { type: "int", min: 8, max: 15, default: 11 },
  },
};

function hash(x,y,s) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695171);
  h = Math.imul(h ^ h >>> 13, 1274126177);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}

function noise(x,y,s) {
  const ix=Math.floor(x), iy=Math.floor(y), dx=x-ix, dy=y-iy;
  const u=dx*dx*(3-2*dx), v=dy*dy*(3-2*dy);
  return lerp(lerp(hash(ix,iy,s),hash(ix+1,iy,s),u),lerp(hash(ix,iy+1,s),hash(ix+1,iy+1,s),u),v);
}

function grain(x,y,s) {
  return 0.57*noise(x,y,s)+0.28*noise(2.27*x+8,2.27*y-3,s+17)+0.15*noise(5.3*x,5.3*y,s+31);
}

const stoneRamp = [0,1,2,3,4,5,6], fireRamp = [7,8,9,10,11,12,13];
const steps=(colors,ids,num)=>Array.from({length:num},(_,i)=>{
  const a=i*(ids.length-1)/(num-1), k=Math.min(ids.length-2,Math.floor(a));
  return mix(colors[ids[k]],colors[ids[k+1]],a-k);
});
const pick = (r,v)=>r[Math.round(clamp(v)*(r.length-1))];
const alpha = v=>Math.round(clamp(v)*22)/22;

function insidePolygon(p,pts,draw) {
  const xs=pts.map(o=>o[0]), ys=pts.map(o=>o[1]);
  p.each(Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys),(x,y,sx,sy)=>{
    let inside=false;
    for(let a=0,b=pts.length-1;a<pts.length;b=a++){
      const [ax,ay]=pts[a],[bx,by]=pts[b];
      if((ay>y)!==(by>y) && x<(bx-ax)*(y-ay)/(by-ay)+ax) inside=!inside;
    }
    if(inside) draw(x,y,sx,sy);
  });
}

function inkShape(p,pts,c,opacity) {
  if(opacity>=1) p.poly(pts,c);
  else insidePolygon(p,pts,(_x,_y,sx,sy)=>p.blendPx(sx,sy,c,opacity));
}

// The rock keeps its carved masses and lit chips as it turns.
function stone(p,P,x,y,r,rot,heat,seed,flash=0) {
  const cs=Math.cos(rot), sn=Math.sin(rot), isSmall=r<5;
  const relief=(u,v)=>{
    const large=noise(u*2.8+5,v*3.0-3,seed);
    const m=noise(u*4.5+v*2.3,v*4.1,seed+62);
    return .64*large+.36*m;
  };
  p.each(x-r*1.38,y-r*1.34,x+r*1.38,y+r*1.34,(px,py,sx,sy)=>{
    const ax=(px-x)/r, ay=(py-y)/r;
    const u=ax*cs+ay*sn, v=(ay*cs-ax*sn)*1.09;
    const a=Math.atan2(v,u), rad=Math.hypot(u,v);
    const rim=.97+.115*Math.sin(a*3+.9)+.077*Math.cos(a*5-1.8)
      +.049*Math.sin(a*9+seed)+.03*Math.cos(a*17+1.6)-.078*smooth(.53,.95,Math.cos(a-2.15));
    if(rad>rim+.022) return;
    const z=Math.sqrt(Math.max(.008,1-(rad/rim)**2));
    const h=relief(u,v), e=.052;
    const nx=ax*.65+(h-relief(u+cs*e,v-sn*e))*2.9;
    const ny=ay*.65+(h-relief(u+sn*e,v+cs*e))*2.9;
    const key=clamp(.53*nx+.69*ny+.26*z);
    const blue=clamp(-.57*nx-.72*ny+.25*z);
    const contour=smooth(.66,.99,rad/rim)*smooth(.20,.85,ax*.58+ay*.81);
    const shelf=.67+.33*smooth(.31,.66,h);
    const occl=smooth(.25,.54,h);
    const base=.11+.44*blue+.13*z+.29*key*(.38+.62*heat)+.14*occl;
    let c=pick(P.rock,base*shelf+.34*flash*key);
    const vein= Math.abs(noise(u*3.6+noise(u*7,v*7,seed+9)*.65,v*3.7,seed+83)-.55);
    const fleck=noise(u*7+3,v*8,seed+19);
    const ember=heat*Math.max(contour*(.51+.49*fleck),
      isSmall?0:(1-smooth(.012,.034,vein))*smooth(.55,.79,fleck)*smooth(-.09,.81,ax*.63+ay*.8)*.86);
    const cleavage=(1-smooth(.013,.029,Math.abs(h-.61)))*smooth(.50,.72,blue)*smooth(.29,.67,fleck);
    if(cleavage>.19) c=pick(P.rock,base*shelf+.24*cleavage);
    if(ember>.07) c=mix(c,pick(P.fire,.18+.64*ember+.14*flash),Math.round(clamp(ember*1.5)*5)/5);
    p.blendPx(sx,sy,c,alpha((rim-rad)*r*1.25+.60));
  });
}

// Curved tapered brush marks, using the same directional idea as the Water
// Wheel's traveling crests: broad underlay, narrow leading accent, broken tip.
const strokes=[
  {lo:-.14,hi:.85,y:-.71,b:.20,a:.25,k:.99,hot:.70},
  {lo:-.04,hi:.69,y:.40,b:.23,a:-.17,k:.87,hot:.84},
  {lo:.09,hi:1.05,y:-.26,b:.15,a:.19,k:.58,hot:.79},
  {lo:.14,hi:.83,y:.13,b:.10,a:-.23,k:.46,hot:.69},
  {lo:.24,hi:.98,y:.58,b:.13,a:-.09,k:.54,hot:.56},
  {lo:.34,hi:.97,y:-.56,b:.075,a:.13,k:.65,hot:.55},
];

function flameInk(p,P,at,L,W,t,residue) {
  const fade=1-smooth(.012,.09,residue);
  if(fade<.06) return;
  for(const [i,q] of strokes.entries()){
    const start=q.lo+(residue?residue*5.8:0), end=q.hi+.034*Math.sin(t*19+i);
    if(end<=start) continue;
    const curve=(k,j,offset=0)=>{
      const d=lerp(start,end,k), taper=Math.sin(Math.PI*k)**(.62+i*.045);
      const swing=Math.sin(Math.PI*k*1.70-.67)*q.a;
      const roll=.085*Math.sin(k*8.8-t*24+i*.89)+.035*Math.sin(k*20.4-t*26+i);
      const bend=(q.y+swing+roll)*(1-q.k*k*.75);
      return at(d*L,W*(bend+(j+offset)*q.b*taper));
    };
    const draw=(a,b,lo,hi,c,opacity)=>{
      const low=[],high=[];
      for(let j=0;j<=25;j++){
        const k=lerp(a,b,j/25);low.push(curve(k,lo));high.push(curve(k,hi));
      }
      inkShape(p,low.concat(high.reverse()),c,opacity);
    };
    draw(0,1,-1,1,pick(P.fire,.31+q.hot*.43),fade);
    draw(.035,.82,-.53,.13,pick(P.fire,q.hot),fade);
    if(i<4){
      draw(.08,.54,-.42,-.19,pick(P.fire,q.hot+.19),fade);
      draw(.62,.82,-.30,-.06,pick(P.fire,q.hot+.065),fade);
    }
  }
}

function comet(p,P,t,seed,residue=0) {
  const u=seg(t,0,HIT), f=.19*u+.81*u**2.37, x=lerp(-100,0,f), y=lerp(-137,-24,f), r=lerp(17,29,u);
  const L=lerp(42,121,u**1.13), W=r*.96;
  const at=(d,w)=>[x-.64*d+.77*w,y-.77*d-.64*w];
  const wake=1-smooth(0,.11,residue);
  if(u>.64 && !residue) {
    const pull=smooth(.64,1,u);
    const w=lerp(35,23,pull),h=lerp(8,4,pull);
    p.each(-w,2-h,w,2+h,(x,y,sx,sy)=>{
      const d=Math.hypot(x/w,(y-2)/h);
      if(d<1) p.blendPx(sx,sy,P.C(4),alpha((1-d)*.27*pull));
    });
  }
  const corners=[at(-r*.66,-W*1.48),at(-r*.66,W*1.48),at(L*1.23,-W*1.48),at(L*1.23,W*1.48)];
  p.each(Math.min(...corners.map(a=>a[0])),Math.min(...corners.map(a=>a[1])),
    Math.max(...corners.map(a=>a[0])),Math.max(...corners.map(a=>a[1])),(px,py,sx,sy)=>{
    const d=((x-px)*.64+(y-py)*.77)/L, v=((px-x)*.77+(y-py)*.64)/W;
    if(d<-.12||d>1.20) return;
    const drift=d*2.2-t*7.3;
    const fold=noise(d*3.1-t*7.8,v*1.7,seed+7);
    const a=v-.12*Math.sin(d*9.1-t*9)-.29*(fold-.5);
    const broad=1.08*Math.max(0,1-d*.83)**.68*(.88+.27*noise(d*6.7-t*8.5,2.4*a,seed+5));
    const edge=broad-Math.abs(a);
    const spiral=grain(drift*2.15,a*3.8+Math.sin(d*9.2-t*14)*.44,seed+55);
    const fold2=grain(drift*.9+2,a*6.2,seed+34);
    const sliver=(.5+.5*Math.cos(a*19+spiral*6+d*4-t*11))**5;
    const rag=(spiral-.50)*.84+(fold2-.48)*.36;
    const tip=1-smooth(.73,1.14,d+(fold-.55)*.39);
    const side=smooth(-.36,.05,edge+rag);
    if(tip*side<.055) return;
    p.blendPx(sx,sy,P.C(7),alpha(.54*tip*side*wake));
    const body=smooth(-.19,.19,edge+rag-.07)*smokeFade(d,spiral);
    if(body<.02) return;
    const core=Math.max(0,1-Math.abs(a*1.01))*smooth(-.06,.16,edge)*(.40+.60*sliver);
    const heat=clamp(.14+.14*spiral+.43*core+.49*sliver*smooth(.06,.53,edge)
      -.50*smooth(.30,1.06,d)+.12*(fold2-.5));
    const burned=residue?smooth(.10,.50,d)*(1-smooth(0,.081,residue)):1;
    p.blendPx(sx,sy,pick(P.fire,.12+heat*.49*wake),alpha(tip*body*burned));
  });
  flameInk(p,P,at,L,W,t,residue);
  for(let i=0;i<19;i++){
    const q=rng(seed,641,i), k=(q.next()+t*q.range(1.1,2.6))%1;
    const d=L*(.10+1.06*k), side=q.range(-1,1);
    const w=side*W*(.43+1.12*k)+4*Math.sin(k*8+i), len=(1-k*.67)*q.range(3,11);
    const [ax,ay]=at(d,w), [bx,by]=at(d+len,w+side*2);
    p.beam(ax,ay,bx,by,q.range(.65,1.45),pick(P.fire,.63-.38*k+q.range(0,.18)),wake);
  }
  if(residue) return;
  stone(p,P,x,y,r,.29+f*.91,1,seed);
  // A hot shear on the near shoulder breaks into threadlike streaks down the wake.
  const a0=-.27+.15*Math.sin(t*18), phase=t*23;
  for(let i=0;i<3;i++){
    const path=[];
    for(let j=0;j<18;j++){
      const k=j/17, d=lerp(-.50,1.17+i*.20,k)*r, w=r*(.76+.105*i+(.25-.055*i)*Math.sin(k*Math.PI)
        -.23*k*k+.031*Math.sin(k*12+phase+i));
      path.push(at(d,w));
    }
    for(let j=1;j<path.length;j++){
      const k=j/(path.length-1), bend=Math.sin(k*Math.PI)**.66;
      if(k>.68&&Math.sin(k*23+phase+i)<a0) continue;
      p.beam(...path[j-1],...path[j],(.70+(1.16-i*.20)*bend)*Math.max(.6,1-k*.40),
        pick(P.fire,clamp(.95-i*.17-.33*k+(.10*Math.sin(k*9+phase+i)))));
    }
  }
}
const smokeFade=(d,n)=>1-smooth(.59,1.10,d+(.49-n)*.63);

// Near ledge and far wall use the same lip so the foreground can hide the bottom of the crater.
function crater(p,P,age,seed,near) {
  const opening=smooth(0,.15,age), heat=1-smooth(.025,.48,age), fade=smooth(0,.105,age);
  p.each(-121,near?0:-36,121,near?59:11,(x,y,sx,sy)=>{
    const n=noise(x*.053,y*.071,seed+204), k=noise(x*.023+2,y*.035,seed+129);
    const dy=y-(2.8*Math.sin(x*.055)-1.8);
    if((dy>5.0)!==near) return;
    const a=Math.atan2(dy/1.02,x*.45), r=Math.hypot(x/(104+21*(k-.5)),dy/(dy>0?41:26));
    const edge=1+.22*Math.sin(a*3)+.16*Math.cos(a*5+.7)+.58*(n-.5);
    if(r>edge+.045) return;
    const mouth=Math.hypot((x+2)/(37+9*opening), (y+4)/(y>0?15:18));
    const rim=mouth+(n-.51)*.63+.08*Math.sin(x*.19);
    const inner=1-smooth(.63,1.08,rim);
    const crumbs=noise(x*.21,y*.28,seed+179), layers=noise(x*.095+y*.115,y*.235,seed+17);
    const slope=smooth(.54,.83,layers*.67+n*.55)+(crumbs-.5)*.25;
    const focal=1-smooth(.12,1.03,mouth);
    let v=.23+.24*n+.17*slope-.39*inner+.13*(dy<5?1:0)*inner;
    v-=.11*smooth(.7,1.13,r);
    const light=heat*(.30*focal+.45*(1-smooth(.15,.43,Math.abs(rim-1.02))))*(.53+.47*n);
    let c=pick(P.rock,v);
    if(light>.10) c=mix(c,pick(P.fire,.18+.53*light), Math.round(clamp(light*1.60)*10)/10);
    const edgeMask=smooth(edge+.025,edge-.080,r);
    const coverage=alpha(edgeMask*(.18+.82*fade)*(.51+.49*smooth(.07,.37,edge-r)));
    p.blendPx(sx,sy,c,coverage);
  });
}

// Hand-placed shapes define the major tear. Each plate leaves a dark step under
// its exposed top as the impact travels outward, then falls only partway back.
const plates=[
  {p:[[-103,1],[-86,-12],[-65,-18],[-54,-12],[-62,-5],[-78,4],[-91,7]], lag:.106,h:5,k:.37,front:false},
  {p:[[-67,-10],[-57,-21],[-32,-26],[-17,-22],[-25,-15],[-49,-11],[-57,-4]], lag:.040,h:11,k:.42,front:false},
  {p:[[-30,-15],[-17,-28],[12,-27],[24,-20],[13,-17],[-4,-15],[-19,-11]], lag:.024,h:10,k:.38,front:false},
  {p:[[16,-17],[32,-25],[53,-21],[64,-17],[58,-9],[42,-6],[32,-11]], lag:.051,h:13,k:.46,front:false},
  {p:[[53,-10],[74,-15],[92,-10],[104,-2],[96,4],[73,3],[61,0]], lag:.133,h:7,k:.35,front:false},
  {p:[[-99,15],[-86,7],[-65,7],[-55,13],[-56,21],[-78,27],[-96,22]], lag:.145,h:9,k:.38,front:true},
  {p:[[-68,16],[-60,9],[-49,6],[-34,12],[-30,16],[-40,25],[-56,28],[-66,24]], lag:.078,h:17,k:.44,front:true},
  {p:[[-43,28],[-30,18],[-14,15],[-2,17],[4,22],[-9,30],[-20,32],[-36,36]], lag:.041,h:13,k:.43,front:true},
  {p:[[5,23],[17,14],[32,10],[44,9],[48,15],[42,21],[27,26],[17,32]], lag:.061,h:16,k:.47,front:true},
  {p:[[35,31],[44,21],[56,17],[67,12],[77,16],[69,28],[58,34],[46,37]], lag:.125,h:12,k:.41,front:true},
  {p:[[69,33],[79,23],[95,17],[113,18],[121,24],[109,30],[97,33],[88,38]], lag:.185,h:9,k:.35,front:true},
];

function stratum(p,P,poly,seed,v,heat,top) {
  insidePolygon(p,poly,(x,y,sx,sy)=>{
    const g=noise(x*.11-y*.07,y*.14,seed);
    const lines=noise(x*.24,y*(top?.23:.61)-x*.14,seed+25);
    const notch=smooth(.56,.66,lines*.40+g*.66)-.34;
    const key=1-smooth(12,98,Math.hypot(x,y))* .49;
    let c=pick(P.rock,v+g*.15+notch*.18+(top?.10*key:0));
    if(heat>0) c=mix(c,pick(P.fire,.22+heat*key*.55),Math.round(heat*key*(.35+g*.65)*9)/9);
    p.blendPx(sx,sy,c,top?1:.96);
  });
}

function upheave(p,P,age,seed,near) {
  for(const [i,q] of plates.entries()){
    if(near!==q.front) continue;
    const u=age-q.lag;
    if(u<0) continue;
    const push=smooth(0,.085,u);
    const lift=bump(u,0,.235)*q.h+push*(near?2.8:1.9);
    const drift=push*Math.sign(q.p[0][0])*2.4;
    const top=q.p.map(([x,y],j)=>[x+drift+j*.06,y-lift*(1-(j%3)*.20)]);
    const lip=(near?4.3:2.8)+lift*.41;
    const bottom=top.map(([x,y],j)=>[x+(j===3?1.6:-.6),y+lip*(1-(j%3)*.20)]);
    const light=(1-smooth(.039,.27,age))*(near?.58:.46);
    for(let j=0;j<top.length;j++){
      const k=(j+1)%top.length;
      if(top[j][0]<=top[k][0]) continue;
      stratum(p,P,[top[j],top[k],bottom[k],bottom[j]],seed+i*13,.10+(j%3)*.039,light*.16,false);
    }
    stratum(p,P,top,seed+i*13,q.k,light,true);
    for(let j=0;j<top.length;j++){
      const k=(j+1)%top.length, [x,y]=top[j], [xx,yy]=top[k];
      if(j%3!==1 || (near && j===7)) continue;
      const a=lerp(x,xx,.09), b=lerp(y,yy,.09), c=lerp(x,xx,.76), d=lerp(y,yy,.76);
      p.line(a,b,c,d,light>.10?pick(P.fire,.19+light*.60):pick(P.rock,q.k+.25),.76);
    }
  }
}

function cracks(seed,count) {
  return Array.from({length:count},(_,i)=>{
    const g=rng(seed,95,i), a=TAU*(i+g.range(-.33,.37))/count;
    const k=Math.sin(a)>0, l=g.range(k?68:42,k?150:110), w=g.range(k?2.8:1.3,k?7:4);
    const form=(j,frac)=>{ const r=lerp(14,l,frac), s=g.range(-8,8)*frac;
      return [Math.cos(a)*r-Math.sin(a)*s, Math.sin(a)*r*(k?.36:.27)+Math.cos(a)*s*.80]; };
    return { pts:Array.from({length:10},(_,j)=>form(j,j/9)), w, delay:g.range(.016,.099), side:k, lean:g.range(-1,1) };
  });
}

function fracture(p,P,list,t,near) {
  for(const q of list) {
    if(q.side!==near) continue;
    const progress=ease.outCubic(seg(t,q.delay,q.delay+.36))*9;
    for(let i=0;i<Math.min(9,progress);i++){
      const [x,y]=q.pts[i], [xx,yy]=q.pts[i+1], u=clamp(progress-i), a=lerp(x,xx,u), b=lerp(y,yy,u);
      const w=q.w*(1-i*.087), l=Math.hypot(xx-x,yy-y)||1, ox=(yy-y)/l, oy=(x-xx)/l;
      const step=bump(t,q.delay+i*.025,q.delay+i*.025+.19)*w*.94;
      const hot=(1-smooth(.05,.42,t))*(1-i*.071);
      p.beam(x,y,a,b,w,P.C(0));
      p.beam(x+ox*w*.44,y+oy*w*.44-step,a+ox*w*.39,b+oy*w*.39-step,w*.54,pick(P.rock,.46+.20*hot));
      if(hot>.1 && i%3!==2) p.line(x-ox*w*.16,y-oy*w*.16,a-ox*w*.15,b-oy*w*.15,pick(P.fire,.07+.46*hot));
      if(i%4===2) p.beam(x,y,x+10*ox*q.lean,y+9*oy*q.lean,w*.32,P.C(2));
    }
  }
}

function makeDebris(seed,num) {
  return Array.from({length:num+34},(_,i)=>{
    const q=rng(seed,204,i), stone=i<num, large=i<Math.min(9,num);
    const a=TAU*(i+q.next())/2.618, side=Math.sin(a), busy=q.next();
    const floorX=Math.cos(a)*q.range(63,large?138:165), floorY=side*q.range(14,56);
    return {stone,large,floorX,floorY, a, s:seed+i*133, flick:q.next(),
      size:large?q.range(7.1,15.6):stone?q.range(1.8,5.7):q.range(.6,1.35),
      born:large?q.range(.018,.091):q.range(.025,.183)+.025*busy,
      flight:q.range(large?.41:.21,large?.86:.65), lift:q.range(large?30:16,large?83:73),
      spin:q.range(-6.3,6.4)};
  });
}

function debris(p,P,items,t,near) {
  for(const o of items) {
    if((o.floorY>1)!==near) continue;
    const a=t-o.born;
    if(a<=0) continue;
    const u=clamp(a/o.flight), rest=a-o.flight;
    const x=o.floorX*(.11+.89*u), y=o.floorY*(.17+.83*u)-4*o.lift*u*(1-u);
    if(o.stone) {
      const bounce=rest>0?o.size*.55*bump(rest,0,.17):0, live=1-smooth(0,.22,rest)*.36;
      if(!o.large && rest>.15+o.flick*.15) continue;
      stone(p,P,x,y-bounce,o.size*live,o.a+o.spin*Math.min(a,o.flight+.04),1-smooth(.045,.37,a),o.s,
        (1-smooth(.018,.10,t))*.8);
    } else if(u<1) {
      const trail=1.5+6.2*(1-u), dy=(1-2*u)*trail*1.1;
      p.beam(x-Math.sign(o.floorX)*trail,y+dy,x,y,o.size,pick(P.fire,.27+.63*(1-u)));
    }
  }
}

function flash(p,P,t,seed) {
  const cut=1-smooth(.024,.063,t);
  if(cut<=0) return;
  const stretch=lerp(21,40,smooth(0,.054,t)), rise=lerp(10,17,smooth(0,.04,t));
  p.each(-stretch*2,-rise*2,stretch*2,rise*2,(x,y,sx,sy)=>{
    const a=x/stretch, b=(y+2)/rise, n=noise(x*.12+t*18,y*.15,seed+44);
    const d=Math.hypot(a*.74,b)+.18*Math.sin(x*.24+y*.35)+.42*(n-.52);
    if(d>1.7) return;
    p.blendPx(sx,sy,pick(P.fire,clamp(.95-d*.46)),alpha((1-smooth(.24,1.56,d))*cut*.60));
    const f=(1-smooth(.40,.61,d))*cut;
    if(f>.03) p.blendPx(sx,sy,P.C(13),alpha(f));
  });
  for(let i=0;i<5;i++){
    const r=rng(seed,51,i), y=r.range(-10,8)+i*.31, x=r.range(-19,16), s=i%2?1:-1;
    p.beam(x,y,x+s*r.range(13,31),y-r.range(1,8),.68+r.next()*.65,P.C(i===1?13:11),cut);
  }
}

function ejecta(p,P,t) {
  if(t>.24) return;
  const curves=[
    {x:-77,y:0,bend:18,lo:.006,life:.164,w:10},
    {x:63,y:-18,bend:16,lo:.026,life:.173,w:8},
    {x:-39,y:-46,bend:13,lo:.014,life:.125,w:8},
    {x:23,y:-28,bend:11,lo:.036,life:.156,w:5},
  ];
  for(const [i,o] of curves.entries()){
    const u=seg(t,o.lo,o.lo+o.life);
    if(u<=0||u>=1) continue;
    const reach=ease.outCubic(u), tail=reach*smooth(.13,.97,u);
    const edge=(v,w)=>{
      const k=lerp(tail,reach,v), n=Math.sin(Math.PI*v)**.70;
      const x=o.x*k, y=o.y*k-(.54*k+.46*Math.sin(k*Math.PI))*o.bend-1;
      return [x,y+o.w*w*n*(1-.53*u)+1.1*Math.sin(13*v+i)];
    };
    const mark=(a,b,lo,hi,color,opacity)=>{
      const l=[],r=[];
      for(let j=0;j<=21;j++){const k=lerp(a,b,j/21);l.push(edge(k,lo));r.push(edge(k,hi));}
      inkShape(p,l.concat(r.reverse()),color,opacity);
    };
    const fade=1-smooth(.55,1,u);
    mark(0,1,-.75,.82,pick(P.fire,.59-.37*u),fade*.93);
    mark(.19,.97,-.61,-.09,pick(P.fire,.93-.34*u),fade);
    if(i<2) mark(.33,.65,-.95,-.67,P.C(12),fade);
  }
}

function clouds(seed) {
  const clouds=Array.from({length:17},(_,i)=>{
    const r=rng(seed,51,i), a=TAU*(i+r.range(-.5,.5))/17, near=Math.sin(a)>0;
    return {x:Math.cos(a), y:Math.sin(a), near, born:r.range(.026,.115), reach:r.range(61,134),
      rise:r.range(6,near?27:38), w:r.range(11,24), h:r.range(7,17), life:r.range(.36,.78), s:seed+15*i };
  });
  for(let i=0;i<4;i++){
    const r=rng(seed,381,i);
    clouds.push({x:r.range(-.43,.36),y:r.range(-1.0,-.22),near:i%3===0,born:.02+i*.012,reach:r.range(17,48),
      rise:r.range(18,43),w:r.range(12,25),h:r.range(12,21),life:r.range(.38,.68),s:seed+70+i});
  }
  return clouds;
}

function smoke(p,P,list,t,near) {
  for(const q of list) {
    if(q.near!==near) continue;
    const u=(t-q.born)/q.life;
    if(u<=0||u>=1) continue;
    const d=ease.outCubic(u), x=q.x*(12+q.reach*d), y=q.y*(4+q.reach*d*.26)-q.rise*(.22+.78*d);
    const w=q.w*(.44+1.19*d), h=q.h*(.45+1.06*d), dens=smooth(0,.15,u)*(1-smooth(.31,1,u));
    p.each(x-w*1.3,y-h*1.3,x+w*1.3,y+h*1.3,(px,py,sx,sy)=>{
      const a=(px-x)/w, b=(py-y)/h;
      const n=noise(a*1.9+b*.49+u*.45,b*1.8+u*.55,q.s);
      const theta=Math.atan2(b,a), curl=Math.sin(4*theta+q.s+u*1.7);
      const r=Math.hypot(a,b)+.24*(n-.48)+.12*curl+.052*Math.sin(8*theta+q.s);
      if(r>1.018) return;
      const edge=(1-smooth(.89,1.018,r))*dens;
      const rim=smooth(.53,.82,r+.08*curl)*smooth(-.40,.80,-b+.39*a*Math.sign(-x));
      const light=(1-smooth(.031,.31,t))*rim*(1-smooth(23,102,Math.hypot(x,y)));
      const v=.23+.09*n+.26*rim+.13*(near?0:1);
      const c=light>.13?mix(pick(P.rock,v),pick(P.fire,.25+light*.55),Math.round(light*6)/6):pick(P.rock,v);
      p.blendPx(sx,sy,c,alpha(edge*(near?.60:.83)));
    });
  }
}

export function create(o) {
  const colors=fit(o.palette,PAL.length), P={C:i=>colors[i],rock:steps(colors,stoneRamp,10),fire:steps(colors,fireRamp,16)};
  const shale=makeDebris(o.seed,o.debris), haze=clouds(o.seed), breaks=cracks(o.seed,o.fractures);
  return {
    update(){},
    draw(p,t) {
      const age=t-HIT;
      if(age<-.000001) {comet(p,P,t,o.seed); return;}
      const a=Math.max(age,0), ox=p.tx, oy=p.ty;
      const kick=Math.exp(-a*12)*(1-smooth(.22,.52,a))*o.shakeStrength;
      p.tx+=Math.round(Math.sin(a*73+.48)*5*kick);
      p.ty+=Math.round(Math.cos(a*98)*7*kick);
      try {
        fracture(p,P,breaks,a,false);
        crater(p,P,a,o.seed,false);
        upheave(p,P,a,o.seed,false);
        if(a<.11) comet(p,P,HIT-.0001,o.seed,Math.max(a,.001)*1.30);
        smoke(p,P,haze,a,false);
        debris(p,P,shale,a,false);
        if(a<.078) stone(p,P,0,-24+a*161,29*(1-.54*smooth(.007,.078,a)),1.2+a*8,1,o.seed,1-smooth(.02,.07,a));
        flash(p,P,a,o.seed);
        crater(p,P,a,o.seed,true);
        fracture(p,P,breaks,a,true);
        upheave(p,P,a,o.seed,true);
        ejecta(p,P,a);
        debris(p,P,shale,a,true);
        smoke(p,P,haze,a,true);
      } finally {p.tx=ox;p.ty=oy;}
    },
  };
}
