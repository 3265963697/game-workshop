import { hex, smooth, TAU, rng } from "../../core/index.js";
import { meta as base, createVerdict } from "./celestial-verdict.js";
export { buildSound } from "./celestial-verdict.js";

const HIT = 35 / 30;
export const meta = {
  ...base, name: "Seraph Verdict", size: [320, 240], origin: [160, 185],
  desc: "Six wings unfold behind a falling sword and scatter into starlight.",
  options: { ...base.options, span: 1 },
  params: { ...base.params, span: { type: "number", min: 0.65, max: 1.05, default: 1 } }
};
const [deep, blue, cyan, ice, white] = ["#1a398a","#257cf7","#40dfff","#bdfaff","#ffffff"].map(hex);

function flare(p,x,y,r,c,a) {
  p.glow(x,y,r*2,c,a*.7);
  p.poly([[x-r,y],[x-1,y-1],[x,y-r*1.45],[x+1,y-1],[x+r,y],[x+1,y+1],[x,y+r*1.45],[x-1,y+1]],white,a);
}

function crown(p,y,r,t,a,gold) {
  if (a < .01) return;
  p.glowRing(0,y,r,9,blue,a*.45);
  p.ring(0,y,r,1,cyan,a);
  p.ring(0,y,r-6,1,gold,a*.8);
  for(let i=0;i<12;i++){
    const b=i*TAU/12+t*.75, x=Math.cos(b), z=Math.sin(b);
    p.arc(0,y,r+3,2,b+.06,b+.35,ice,a*.85);
    p.line(x*(r-9),y+z*(r-9),x*(r+5),y+z*(r+5),gold,a);
    if(i%3===0) flare(p,x*r,y+z*r,5,cyan,a);
  }
}

// Each tier folds at its own hinge. The long primary feathers open first.
function wings(p,age,span,gold,pale) {
  for(const side of [-1,1]) for(let row=2;row>=0;row--){
    const dt=age-row*.033;
    const open=1-(1-smooth(-.055,.31,dt))**2;
    if(open<.01) continue;
    for(let i=4;i>=0;i--){
      const u=i/4, fade=1-smooth(.36+.14*u,.73+.14*u,dt);
      if(fade<.01) continue;
      const a=fade*open, lift=8*Math.sin(dt*8)-4*(1-fade);
      const root=-85+row*10;
      const reach=[119,134,99][row]-u*[36,52,49][row];
      const tip=[-73,-21,19][row]+u*[53,31,24][row]+lift;
      const x=reach*open*span, h=tip*open+30*(1-open);
      const point=(k,v)=>[side*(7+x*k),root+k*h+v*open+Math.sin(k*Math.PI)*(row===0?19:10)*open];
      const face=(pts,color,alpha)=>p.poly(pts.map(([k,v])=>point(k,v)),color,alpha*a);
      face([[0,0],[.41,-10],[.73,-6],[1,0],[.79,9],[.4,12]],deep,.95);
      face([[0,0],[.4,-9],[.72,-5],[1,0],[.73,7],[.46,10]],blue,.95);
      face([[.12,0],[.47,-7],[.78,-4],[1,0],[.67,5]],cyan,.95);
      face([[.18,0],[.49,-6],[.76,-4],[1,0],[.56,1]],i===0?pale:ice,1);
      p.polyline([point(.08,0),point(.44,-8),point(.74,-5),point(1,0)],i===0?gold:white,a);
      if(i===0) p.glowLine(...point(.52,-6),...point(1,0),9,cyan,a*.42);
      if(i===0) flare(p,...point(1,0),3+2*(1-u),gold,a);
    }
  }
}

function crystalSword(facet,c) {
  const gem=(y,w,h,color)=>facet([[0,y-h],[w,y],[0,y+h],[-w,y]],color);
  facet([[-4,-100],[4,-100],[4,-76],[-4,-76]],c[1]);
  facet([[-2,-100],[2,-100],[2,-76],[-2,-76]],deep);
  for(const y of [-96,-91,-86]) gem(y,4,2,c[3]);
  gem(-101,6,9,c[3]);
  gem(-101,3,6,ice);
  for(const s of [-1,1]){
    const half=(pts,color)=>facet(pts.map(([x,y])=>[x*s,y]),color);
    half([[0,-80],[15,-73],[11,-58],[12,-54],[8,-21],[0,1]],c[0]);
    half([[0,-78],[13,-73],[9,-58],[11,-54],[7,-21],[0,0]],c[3]);
    half([[0,-78],[11,-71],[7,-58],[9,-54],[5,-21],[0,-2]],s<0?white:c[4]);
    half([[0,-69],[6,-58],[0,-11]],s<0?ice:cyan);
    half([[0,-80],[15,-85],[33,-96],[26,-81],[17,-77],[31,-75],[19,-69],[10,-70],[0,-60]],c[0]);
    half([[0,-79],[16,-84],[31,-94],[24,-82],[12,-76],[28,-74],[18,-71],[10,-72],[0,-62]],c[3]);
    half([[2,-79],[17,-83],[31,-94],[21,-82],[8,-76]],white);
    half([[5,-75],[24,-74],[12,-73],[0,-63]],c[5]);
    half([[7,-75],[18,-93],[16,-83]],c[4]);
  }
  gem(-55,3,15,deep);
  gem(-55,1.6,10,white);
  for(const y of [-36,-29,-23]) gem(y,1.5,3,blue);
  gem(-77,10,14,c[1]);
  gem(-77,8,12,c[4]);
  gem(-77,6,10,deep);
  gem(-77,4,8,cyan);
  gem(-78,2,5,white);
}

export function create(o) {
  const sword=createVerdict(o,crystalSword), [, ,amber,gold,pale]=o.palette.map(hex);
  const random=rng(o.seed);
  const sparks=Array.from({length:76},(_,i)=>({
    angle:random.range(.1,1.52), distance:random.range(43,147),
    life:random.range(.36,1), delay:random.range(0,.07), side:i%2?1:-1
  }));
  return {draw(p,t){
    const age=t-HIT, power=o.intensity;
    const charge=smooth(.29,.71,t)*(1-smooth(1.02,HIT,t));
    crown(p,-105,26+16*charge,t,charge*.85,gold);
    const burst=smooth(-.04,.14,age)*(1-smooth(.42,.84,age));
    crown(p,-95,42+18*smooth(0,.66,age),-t,burst,gold);
    wings(p,age,o.span,gold,pale);
    if(age>=0){
      const wave=1-(1-Math.min(1,age/.52))**3;
      const r=29+117*wave, alpha=1-smooth(.14,.52,age);
      for(const offset of [0,-7]){
        const pts=Array.from({length:121},(_,i)=>{
          const b=TAU*i/120;
          return [(r+offset)*Math.cos(b),.235*(r+offset)*Math.sin(b)];
        });
        p.polyline(pts,offset?gold:ice,alpha);
        if(!offset) for(let i=0;i<120;i+=4)
          p.glowLine(...pts[i],...pts[i+4],6,cyan,alpha*.55);
      }
      for(const [i,s] of sparks.entries()){
        const u=(age-s.delay)/s.life;
        if(u<=0||u>=1) continue;
        const pos=v=>[s.side*Math.cos(s.angle)*s.distance*v*(2-v),-Math.sin(s.angle)*s.distance*v*(2-v)+34*v*v];
        const [x,y]=pos(u), color=i%3?gold:cyan;
        p.beam(...pos(Math.max(0,u-.115*(1-u))),x,y,1.6,color,1-u);
        if(i%4===0) flare(p,x,y,4*(1-u),color,1-u);
      }
    }
    sword.draw(p,t);
    if(age>=0 && age<.32){
      const f=(1-age/.32)**2;
      p.glowLine(0,-147,0,0,40,amber,f*.8*power);
      p.poly([[-26*f,-177],[26*f,-177],[8*f,0],[-8*f,0]],pale,f*.68);
      p.glowLine(-90,0,90,0,14,gold,f*power);
      p.poly([[-149,0],[0,-7*f],[149,0],[0,6*f]],white,f);
      flare(p,0,-2,29*f,gold,f);
    }
  }};
}
