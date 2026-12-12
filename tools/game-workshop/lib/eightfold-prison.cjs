"use strict";

// The timeline uses 72 normalized poses so changing the export frame count
// resamples the whole attack. The shared renderer draws the actual sword art.
const { PI, sin, cos, min, max, abs } = Math;
const sat = v => min(1, max(0, v));
const smooth = v => (v = sat(v), v*v*(3-2*v));
const out = v => 1 - (1-sat(v))**3;
const red = ["#240f26","#62142e","#ad1832","#e82b34","#ff5736","#ff9960","#ffe1ac","#fffcdf"];
const order = [0,4,2,6,1,5,3,7];

function spark(p,C,x,y,r) {
  if (r < .5) return;
  p.glow(x,y,r*3,C[4],.92);
  const w = max(.6,r*.16);
  p.poly([[x-r,y],[x-w,y-w],[x,y-r*1.45],[x+w,y-w],[x+r,y],
    [x+w,y+w],[x,y+r*1.45],[x-w,y+w]],C[7]);
  p.px(x,y,C[7]);
}

// Short silk pennants stream from the pommels during the lock.
function silk(p,C,at,phase,len) {
  for (const side of [-1,1]) {
    let prev = at(0,0);
    for(let j=1;j<=15;j++){
      const u=j/15, bend=u*(side*6+8*sin(phase+3*u));
      const q=at(len*u,bend);
      p.beam(...prev,...q,(side<0?3:1.6)*(1-u*.85),C[side<0?2:4]);
      if(side<0)p.line(prev[0],prev[1]-1,q[0],q[1]-1,C[4]);
      prev=q;
    }
  }
}

// A thread runs between neighbouring guards. The pull makes it taut,
// then the two broken ends snap back to their owners on release.
function bind(p,C,poses,length,f,charge) {
  const byId=new Map(poses.map(q=>[q.b.id,q]));
  for(const q of poses){
    const next=byId.get((q.b.id+1)%8);
    if(!next)continue;
    const v=smooth((min(q.age,next.age)-6)/7);
    const snap=smooth((f-37)/4);
    if(!v||snap>=1)continue;
    const [x,y]=q.at(length*.72), [a,b]=next.at(length*.72);
    const d=Math.hypot(a-x,b-y)||1, nx=(y-b)/d, ny=(a-x)/d;
    const point=(u,w=0)=>{
      const bend=sin(u*PI)*((1-charge)*13+snap*20)+w;
      return [x+(a-x)*u+nx*bend,y+(b-y)*u+ny*bend];
    };
    for(const side of [0,1]){
      const step=(side?-1:1)*v*(1-snap)/24;
      for(let i=1;i<=12;i++){
        const u=side+i*step;
        p.line(...point(u-step),...point(u),C[charge>.65?4:2]);
        if(i<8)p.line(...point(u-step,2),...point(u,2),C[3]);
        if(i%3===0)p.glow(...point(u),10,C[3],.16+charge*.22);
      }
    }
    if(v>.98&&!snap){
      p.poly([point(.39),point(.5,4),point(.61),point(.5,-4)],C[3]);
      p.poly([point(.43),point(.5,2),point(.57),point(.5,-2)],C[6]);
      p.glow(...point(.5),14,C[4],.5+.3*charge);
    }
  }
}

function focus(p,C,f) {
  const close=smooth((f-11)/17), burn=smooth((f-29)/7);
  const v=smooth((f+.6)/7)*(1-smooth((f-38)/4));
  if (!v) return;
  const radius=(43-25*close-10*burn)*v;
  for(let i=0;i<4;i++){
    const a=i*PI/2+.75*(1-close), x=cos(a),y=sin(a);
    const at=(r,w)=>[x*r-y*w,x*w+y*r];
    const h=radius*.33;
    p.polyline([at(radius+h,-h),at(radius,0),at(radius+h,h)],C[5],v);
    p.line(...at(radius*1.35,0),...at(radius*1.7,0),C[3],v);
    p.glow(...at(radius,0),12,C[3],v*(.45+burn*.4));
  }
  p.glow(0,0,18,C[3],.58*v);
  spark(p,C,0,0,(1.1+burn*3)*v);
}

// The two banks leave independent pairs of cuts. The second hit re-lights the first.
function strike(p,C,t,bank,phase,echo) {
  if(t<0 || t>20)return;
  const hot=max(1-smooth(t/6),echo*.56);
  const fade=1-smooth((t-4)/16);
  for(let j=0;j<2;j++){
    const a=phase+bank*PI/4+j*PI/2, x=cos(a),y=sin(a);
    const reach=(50+92*out(t/4))*fade;
    for(const side of [-1,1]){
      const at=(d,w)=>[x*d-y*w,y*d+x*w];
      const w=(1.8+hot*5)*fade;
      const pt=at(reach*side,0);
      p.glowLine(0,0,...pt,13,C[3],.48*fade);
      p.poly([at(-side*12*fade,0),at(side*19*fade,w),pt,at(side*11*fade,-w*.62)],C[3]);
      p.poly([at(0,-w*.45),at(0,w*.55),pt],C[hot>.27?7:5]);
      if(fade>.55)p.line(...at(15*side,w+3),...at(reach*side*.72,2),C[5]);
    }
  }
  p.glow(0,0,64,C[3],fade);
  p.glow(0,0,34,C[6],hot*1.5);
  spark(p,C,0,0,hot*14);
}

module.exports = (entry,{sizedSword,drawSword,fit,bladeLength}) => {
  const {params, ...base}=entry;
  const defaults=Object.fromEntries(params.map(p=>[p.key,p.default]));
  const ranges=Object.fromEntries(params.map(p=>[p.key,[p.min,p.max,p.step]]));
  function layout(o){
    const body=sizedSword(o.sword,bladeLength(o.sword,.89*o.scale));
    const length=body.tip[1]+1;
    const radius=38*o.radius, pull=length*.46*o.pull;
    const extent=max(radius+pull+length+27, radius+length+42);
    const half=max(176,Math.ceil(Math.hypot(extent,body.w)+3));
    return {body,length,radius,pull,canvas:{size:[half*2,half*2],origin:[half,half]}};
  }
  const meta={...base,name:entry.nameEn,options:{palette:null,sword:null,seed:1,...defaults},
    ranges,canvas:o=>layout(o).canvas};

  function create(o){
    const C=fit(o.palette||red,8);
    const {body,length,radius,pull}=layout(o);
    let seed=o.seed>>>0;
    const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const phase=-PI/2+.16;
    const blades=order.map((id,i)=>({
      id, start:i*1.62, a:phase+id*PI/4, skew:(i%2?-1:1)*(.45+rnd()*.32),
      wave:rnd()*2*PI, drift:rnd()*13
    }));
    const particles=Array.from({length:o.embers},(_,i)=>({
      a:PI*2*rnd(),radius:36+96*rnd(),size:1+3*rnd(),bank:i%2,delay:rnd()*3,life:10+10*rnd()
    }));
    return {draw(p,elapsed){
      const f=71*elapsed/meta.duration;
      const squeeze=smooth((f-25)/3), charge=smooth((f-28)/6);
      const poses=[];
      for(const b of blades){
        const age=f-b.start;
        if(age<.2)continue;
        const bank=b.id%2, fly=f-38-bank*o.delay;
        const entry=out(age/10), lock=smooth((age-6)/8);
        const hover=(1-charge)*sin(f*.25+b.wave);
        const a=b.a+b.skew*(1-entry)+.034*hover;
        const twist=a+b.skew*(1-lock)-.08*sin(PI*lock);
        const x=cos(a),y=sin(a),dx=cos(twist),dy=sin(twist);
        const v=sat(fly/9);
        // Opposite tips pass on separate lanes to keep all four blades readable.
        const lane=6*smooth(fly/3);
        const travel=v*v*(3-2*v);
        const r=radius+(1-entry)*(19+b.drift)+hover*2-5*squeeze+pull*charge;
        const dist=r-(r+119)*travel;
        const tx=x*dist-lane*y,ty=y*dist+lane*x;
        const at=(d,w=0)=>[tx+dx*d-dy*w,ty+dy*d+dx*w];
        const visible=smooth((age+.3)/5)*(1-smooth((fly-6)/4));
        if(!visible)continue;
        const gleam=max(0,1-abs(age-14)/3);
        const power=charge*(1-smooth(fly/4));
        poses.push({tx,ty,dx,dy,at,visible,power,gleam,fly,age,b});
        if(fly<3){
          const taut=lock*(1-smooth((fly+1)/4));
          if(taut>0){
            p.line(tx,ty,x*6,y*6,C[3],taut*(.35+charge*.52));
            p.glowLine(tx,ty,x*6,y*6,5,C[3],taut*.38);
          }
          silk(p,C,(d,w)=>at(length+d-3,w),b.wave-f*.27,(16+6*hover)*visible);
          p.glowLine(...at(0),...at(length*.73),14,C[3],(.26+.23*power)*visible);
          if(age<10)p.glow(...at(length*(1-entry)),21,C[4],(1-entry)*visible);
        }
        if(fly>0){
          const speed=sin(v*PI), trail=length*.38+speed*32;
          const tail=at(length*.58+trail);
          p.glowLine(...at(0),...tail,14,C[3],.55*visible);
          for(const side of [-1,1]){
            p.poly([at(0),at(length*.38,side*6*speed),tail],C[3],visible);
            p.line(...at(7,side*3),...at(length+trail*.23,side*5),C[5],speed*visible);
          }
          p.line(...at(0),...tail,C[7],visible);
        }
      }
      bind(p,C,poses,length,f,charge);
      focus(p,C,f);
      for(const {tx,ty,dx,dy,at,visible,power,gleam,fly,age,b} of poses){
        drawSword(p,body,tx,ty,-dx,-dy,{white:gleam*.18+smooth(fly/4)*.16,
          seed:o.seed+b.id,glow:1,cut:1-visible});
        const sweep=sat((age-5)/9);
        if(sweep>0&&sweep<1)p.glow(...at(length*(1-sweep)),9,C[6],.9);
        spark(p,C,tx,ty,(1.7+gleam*4+power*3.4)*visible);
      }
      const hit=f-41.6, second=hit-o.delay;
      strike(p,C,hit,0,phase,second<0?0:1-smooth(second/4));
      strike(p,C,second,1,phase,0);
      if(second>0)p.glow(0,0,21,C[3],.77*(1-smooth(second/19)));
      // A single cooling cinder outlives both strikes.
      if(f>54)p.glow(0,-(f-54)*.9,7,C[4],.65*(1-smooth((f-54)/18)));
      for(const m of particles){
        const inward=(f-m.delay*3-3)/29;
        if(inward>0&&inward<1){
          const x=cos(m.a),y=sin(m.a), r=m.radius+30-57*inward*inward;
          const l=m.size*sin(inward*PI);
          p.beam(x*r,y*r,x*(r+2*l),y*(r+2*l),l*.52,C[l>2.3?5:3]);
          p.glow(x*r,y*r,l*2,C[3],.48);
        }
        const start=41.6+m.bank*o.delay+m.delay;
        const u=(f-start)/min(m.life,70-start);
        if(u<0||u>=1)continue;
        const x=cos(m.a),y=sin(m.a),d=out(u)*m.radius, size=m.size*(1-u);
        const px=x*d,py=y*d+19*u*u;
        p.beam(px,py,px-x*size*3,py-y*size*3,size*.65,C[size>1.6?6:4]);
        p.glow(px,py,size*3,C[4],.72);
      }
    }};
  }
  return {meta,create};
};

