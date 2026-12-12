import { hex, smooth, TAU, rng, clamp, lerp } from "../../core/index.js";
import { materialNames, elementNames } from "../../lib/sound.mjs";

const HIT = 26 / 30, DROP = 20 / 30;
const palette = ["#132253","#2259bf","#149fe7","#51e8ff","#c1faff","#fffcf1",
  "#713549","#cb7130","#ffb937","#ffe692","#fff7c5"];
export const meta = {
  name: "Dawn Sanctum", desc: "A stellar blade descends, breaks the seal and unfurls six luminous wings.",
  tags: ["holy","sword","magic","one-shot"], size: [416,336], origin: [208,269],
  fps: 30, duration: 2.4, loop: false,
  options: { palette, seed: 72, span: 1, intensity: 1, sealSize: 1, soundMaterial: "steel", soundElement: "holy" },
  params: {
    palette: {type:"color[]",min:palette.length,max:palette.length,default:palette},
    seed: {type:"int",min:0,max:2147483647,default:72},
    span: {type:"number",min:.72,max:1.05,default:1},
    intensity: {type:"number",min:.5,max:1.4,default:1},
    sealSize: {type:"number",min:.7,max:1.15,default:1},
    soundMaterial: {type:"string",enum:Object.keys(materialNames),labels:materialNames,default:"steel"},
    soundElement: {type:"string",enum:Object.keys(elementNames),labels:elementNames,default:"holy"}
  }
};

const out = u => 1-(1-clamp(u))**3;
const plunge = t => clamp((t-DROP)/(HIT-DROP))**2.7;
const tipAt = t => (-77-21*smooth(.33,DROP,t))*(1-plunge(t));
export function buildSound(o) {
  return {material:o.soundMaterial, element:o.soundElement, cues:[
    {t:0,soundId:"radiant-chime",gain:.54},
    {t:.4,soundId:"ice-crack",gain:.3},
    {t:DROP,soundId:"blade-dive",gain:.93,motion:d=>d+DROP<=HIT+1e-8?[0,tipAt(d+DROP)]:null},
    {t:HIT,soundId:"verdict-impact",gain:1.14,amp:5,debris:.25},
    {t:HIT+.033,soundId:"ground-hit",gain:.48,amp:3,debris:.15},
    {t:HIT+.133,soundId:"blade-return",gain:.45},
    {t:HIT+.3,soundId:"radiant-chime",gain:.74},
    {t:1.8,soundId:"shear-chips",gain:.27}
  ]};
}

function star(p,x,y,r,c,a,aspect=1.45) {
  if(a<.01 || r<.4) return;
  p.glow(x,y,r*2.3,c,a*.68);
  const w=r*.16;
  p.poly([[x-r,y],[x-w,y-w],[x,y-r*aspect],[x+w,y-w],[x+r,y],[x+w,y+w],[x,y+r*aspect],[x-w,y+w]],c,a);
  p.line(x-r*.5,y,x+r*.5,y,c,a);
}
function arc(p,x,y,r,h,b,end,c,a,w=1) {
  const n=Math.ceil(Math.abs(end-b)*r/5);
  if(!n || a<.01) return;
  let last;
  for(let i=0;i<=n;i++){
    const t=lerp(b,end,i/n), pt=[x+r*Math.cos(t),y+h*Math.sin(t)];
    if(last) {
      if(w===1) p.line(...last,...pt,c,a);
      else p.beam(...last,...pt,w,c,a);
    }
    last=pt;
  }
}

// The ring stays in one ground plane through the anticipation and the blast.
function ground(p,c,t,scale) {
  const d=t-HIT, a=smooth(0,.25,t)*(1-smooth(.61,1.21,d));
  if(a<=0) return;
  const r=(22+66*out(t/.5)-23*smooth(.5,.86,t)+66*out(d/.34))*scale;
  const point=(b,k)=>[Math.cos(b)*r*k,Math.sin(b)*r*k*.264];
  arc(p,0,0,r,r*.264,0,TAU,c[9],a*.9);
  arc(p,0,0,r*.68,r*.18,0,TAU,c[3],a*.78);
  for(let i=0;i<12;i++){
    const b=i*TAU/12+.78*t;
    arc(p,0,0,r*.93,r*.246,b+.04,b+.43,c[8],a,2);
    const pts=[point(b,.47),point(b-.18,.77),point(b,1.08),point(b+.18,.77)];
    p.polyline([...pts,pts[0]],c[9],a*.83);
    if(i%3===0) star(p,...pts[2],5,c[10],a);
  }
  if(d<0 || d>.62) return;
  const w=14+179*out(d/.62), power=1-smooth(.1,.62,d);
  for(let j=0;j<8;j++){
    const b=j*TAU/8;
    arc(p,0,0,w,w*.264,b,b+.78-.28*(1-power),c[4],power,1+4*power);
    arc(p,0,0,w*.92,w*.243,b+.18,b+.7,c[3],power);
  }
  for(let s of [-1,1]) p.glow(s*w,0,14,c[3],power);
}

function aureole(p,c,t) {
  const d=t-HIT;
  const v=smooth(.02,.34,t)*(1-smooth(1.41,2.07,t));
  if(v<.01) return;
  const y=-174+36*smooth(.64,.99,t);
  const r=12+47*out(t/.43)-26*smooth(.51,.86,t)+53*out(d/.41);
  const axis=(b,k)=>[Math.sin(b)*k*r,y-Math.cos(b)*k*r];
  p.glowRing(0,y,r,15,c[8],.43*v);
  p.disc(0,y,r,c[0],u=>v*(.46-.28*u));
  for(const k of [.73,.96,1]) p.ring(0,y,r*k,k===1?2:1,k===.73?c[3]:c[9],v*.9);
  for(let i=0;i<24;i++){
    const b=i*TAU/24, long=i%3===0;
    const tip=axis(b,long?1.29:1.09);
    p.poly([axis(b-.034,.97),tip,axis(b+.034,.97),axis(b,.86)],long?c[10]:c[8],v);
    if(long) {
      p.line(...axis(b,.5),...tip,c[9],v*.68);
      star(p,...tip,4,c[10],v);
    }
    const f=b+t*.44;
    p.line(...axis(f,.79),...axis(f,.89),c[9],v*.8);
    if(i%3===0) p.arc(0,y,r*.83,1,f-.24,f+.24,c[9],v);
  }
}

// Articulated plume fans. Each feather bends from a common shoulder to a separate tip.
function seraph(p,c,d,span) {
  for(const side of [-1,1]) for(let j=2;j>=0;j--){
    const age=d-j*.043, unfold=out((age+.018)/.34);
    if(unfold<.015 || age>1.17)continue;
    const root=-137+j*11;
    for(let i=5;i>=0;i--){
      const u=i/5, open=out((age+.018-u*.043)/.35);
      const shed=smooth(.68+.16*u,1.06+.11*u,age);
      if(open<.01 || shed>=1) continue;
      const a=open*(1-shed);
      const reach=([153,177,135][j]-[64,69,68][j]*u)*span;
      const dy=[-103,-28,27][j]+[80,43,30][j]*u;
      const drift=Math.sin(age*6.7-u*.6)*7;
      const x=reach*open, y=dy*open+44*(1-open)+drift-13*shed;
      const pt=(k,h)=>[side*(10+k*x),root+k*y+open*(h+Math.sin(k*Math.PI)*[29,15,0][j])];
      const cut=shed*.82;
      const shape=(arr,color,opacity=1)=>p.poly(arr.map(([k,h])=>pt(cut+k*(1-cut),h*(1-shed))),color,a*opacity);
      shape([[0,0],[.34,-13],[.69,-7],[1,0],[.83,9],[.6,12],[.32,9]],c[1]);
      shape([[0,0],[.32,-11],[.7,-6],[1,0],[.75,8],[.48,10]],c[2]);
      shape([[.12,0],[.41,-9],[.76,-4],[1,0],[.72,5],[.47,7]],c[3]);
      shape([[.1,0],[.38,-8],[.66,-5],[1,0],[.64,6],[.43,5]],c[3]);
      shape([[.11,0],[.38,-8],[.71,-5],[1,0],[.63,2]],i===0?c[10]:c[4]);
      shape([[.22,-3],[.43,-8],[.72,-4],[1,0],[.65,-1]],c[5]);
      if(i>0) p.polyline([pt(.2,2),pt(.48,9),pt(.76,6),pt(1,0)],c[4],a*(1-shed)*.8);
      if(!i){
        p.polyline([pt(.13,0),pt(.36,-13),pt(.7,-7),pt(1,0)],c[9],a);
        p.glowLine(...pt(.67,-5),...pt(1,0),13,c[3],.52*a);
        star(p,...pt(1,0),4,c[5],a);
      }
    }
  }
}

function blade(p,c,t) {
  const d=t-HIT, tip=tipAt(t), fall=plunge(t);
  const k=.72+.28*fall, sy=y=>tip+k*y;
  const forge=smooth(.04,.46,t), end=smooth(.75,1.26,d);
  const a=smooth(.03,.22,t)*(1-smooth(.84,1,end));
  if(a<=.001) return;
  const jewel=(y,w,h,col,opacity=a)=>p.poly([[0,sy(y-h)],[k*w,sy(y)],[0,sy(y+h)],[-k*w,sy(y)]],col,opacity);
  const split=70*(1-forge)**2;
  const edge=-205+211*out((t-.1)/.43)-225*end;
  for(const side of [-1,1]){
    const facet=(pts,color)=>{
      const poly=pts.map(([x,y])=>[side*(k*x+split*(1+y/240)),sy(y)]);
      p.poly(poly,(x,y)=>y<sy(edge+Math.sin(x*.57)*end*6)?color:0,a);
    };
    facet([[0,-204],[8,-190],[5,-146],[0,-142]],c[6]);
    facet([[0,-202],[5,-190],[3,-146],[0,-146]],c[9]);
    facet([[0,-184],[3,-182],[3,-148],[0,-146]],c[0]);
    for(let i=0;i<5;i++) facet([[0,-183+7*i],[4,-180+7*i],[0,-178+7*i]],c[8]);
    facet([[0,-148],[23,-134],[15,-110],[18,-99],[11,-28],[0,1]],c[0]);
    facet([[0,-144],[20,-134],[13,-109],[16,-99],[9,-30],[0,0]],c[8]);
    facet([[0,-143],[17,-132],[11,-109],[14,-99],[7,-30],[0,0]],c[10]);
    facet([[0,-141],[14,-131],[9,-109],[12,-99],[5,-32],[0,-3]],side<0?c[5]:c[4]);
    facet([[0,-140],[9,-113],[6,-87],[0,-9]],side<0?c[3]:c[2]);
    facet([[0,-130],[6,-111],[0,-34]],c[0]);
    facet([[0,-124],[3,-110],[0,-61]],c[4]);
    facet([[0,-150],[24,-154],[62,-183],[53,-155],[30,-141],[59,-146],[45,-131],[20,-128],[0,-106]],c[6]);
    facet([[0,-149],[25,-153],[60,-180],[51,-156],[25,-140],[56,-144],[44,-133],[18,-130],[0,-108]],c[8]);
    facet([[2,-146],[27,-153],[60,-180],[44,-157],[17,-142]],c[10]);
    facet([[14,-144],[29,-152],[55,-175],[37,-155]],c[5]);
    facet([[17,-146],[27,-176],[31,-156]],c[9]);
    facet([[13,-139],[54,-143],[29,-136],[10,-125]],c[10]);
    facet([[0,-127],[14,-137],[0,-109]],c[7]);
    facet([[11,-131],[34,-132],[17,-124],[13,-108]],c[9]);
  }
  const lock=smooth(.23,.45,t)*(1-smooth(.51,.69,end));
  jewel(-191,8,16,c[8],a*(1-smooth(.77,.88,end)));
  jewel(-191,5,11,c[3],a*(1-smooth(.77,.88,end)));
  jewel(-191,2,8,c[5],a*(1-smooth(.77,.88,end)));
  for(const [w,h,color] of [[20,33,6],[18,30,9],[15,25,0],[11,21,2],[8,16,3],[4,12,5]]){
    jewel(-142,w,h,c[color],lock);
  }
  for(let i=0;i<3;i++) jewel(-57+i*11,2,4,c[5],lock*(1-smooth(.1,.2,end)));
  star(p,0,sy(-142),7+18*Math.exp(-(((t-.49)*20)**2)),c[5],lock);
  p.glow(0,sy(-142),32,c[3],lock*.65);
  if(edge<0) star(p,0,sy(edge),11,c[10],a);
}

function impact(p,c,d) {
  if(d<-.13 || d>=.46) return;
  const f=smooth(-.13,0,d)*(1-smooth(0,.31,d));
  const h=tipAt(d+HIT);
  p.glowLine(0,-214,0,h,46,c[3],f);
  for(const s of [-1,1]){
    for(let j=0;j<4;j++){
      const x=s*(17+j*11), y=-244+j*24;
      const y2=h-13-j*9;
      p.tri(x,y,x+s*2*f,lerp(y,y2,.64),x*.74,y2,c[j%2?9:4],.77*f);
      p.glowLine(x,y,x*.74,y2,7,c[3],.32*f);
    }
  }
  if(d<0) return;
  const power=1-smooth(.035,.33,d);
  p.glowLine(-104,0,104,0,31,c[8],power*1.7);
  p.glow(0,0,59,c[10],power*2);
  p.poly([[-193,0],[0,-14*power],[193,0],[0,9*power]],c[5],power);
  for(let s of [-1,1]){
    for(let i=0;i<7;i++){
      const b=.22+i*.183, r=(i%2?102:165)*(.55+.45*out(d/.21));
      const pt=(v,z)=>[s*Math.cos(b+z)*r*v,-Math.sin(b+z)*r*v];
      const m=smooth(.03,.33,d);
      p.poly([pt(m,0),pt(.44+.56*m,.062*power),pt(1,0),pt(.32+.68*m,-.035*power)],c[i%2?4:10],power);
    }
  }
  star(p,0,0,37,c[5],power);
}

export function create(o) {
  const c=o.palette.map(hex), rnd=rng(o.seed);
  const motes=Array.from({length:108},(_,i)=>({
    s:i%2?1:-1, b:rnd.range(.08,1.48), r:rnd.range(49,187), delay:rnd.range(0,.135),
    life:rnd.range(.43,1.29), phase:rnd.range(0,TAU), z:rnd.range(1.3,5.2)
  }));
  return {draw(base,t){
    // Use continuous alpha so thin feather edges remain intact during fades.
    const p=Object.create(base);
    p.put=p.blendPx;
    p.lightK*=o.intensity;
    const d=t-HIT+1e-8;
    ground(p,c,t,o.sealSize);
    aureole(p,c,t);
    seraph(p,c,d,o.span);
    blade(p,c,t);
    impact(p,c,d);
    const ember=smooth(0,.14,d)*(1-smooth(.73,.95,d));
    p.glowLine(-27,0,27,0,11,c[8],ember*.79);
    star(p,0,0,8,c[10],ember);
    for(const [i,m] of motes.entries()){
      const color=c[i%3?9:3];
      if(d<0){
        const q=clamp((t-m.delay)/.65);
        if(i>=50 || q===0 || q===1) continue;
        const angle=m.phase+q*1.32;
        const x=Math.cos(angle)*m.r*(1-q), y=lerp(-14-85*Math.sin(m.b),-195,q)+Math.sin(angle)*27*(1-q);
        star(p,x,y,m.z*.72,color,Math.sin(q*Math.PI));
      }else{
        const u=(d-m.delay)/m.life;
        if(u<=0 || u>=1) continue;
        const fly=v=>[m.s*Math.cos(m.b)*m.r*v*(2-v),-Math.sin(m.b)*m.r*v*(2-v)+39*v*v];
        const [x,y]=fly(u);
        p.beam(...fly(Math.max(0,u-.11*(1-u))),x,y,1.7,color,(1-u)**2);
        if(i%3===0) star(p,x,y,m.z,color,1-u);
      }
    }
    if(d<.54) return;
    for(const [i,m] of motes.entries()){
      if(i>=64) break;
      const color=c[i%3?9:3];
      const v=(d-.78-.3*m.delay-.22*Math.cos(m.phase))/.69;
      if(v<=0 || v>=1) continue;
      const x=m.s*(16+Math.cos(m.b)*m.r*.71+v*18), y=-60-104*Math.sin(m.b)-v*64;
      star(p,x,y,m.z,color,Math.sin(v*Math.PI)*(1-smooth(1.25,1.49,d)));
    }
  }};
}
