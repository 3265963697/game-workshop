import { ease, lerp, seg, smooth } from "../../core/math.js";
import { landmarks, tigerPoint } from "./flame-tiger-reference-art.js";

export const HIT = 22;
const make = (at, root, body, nearFront, farFront, nearRear, farRear) => ({
  at, root, body, nearFront, farFront, nearRear, farRear,
});

// The root values are [horizontal offset, fraction of reach, height].
// Body: hips, shoulders, head, spine arch, head pitch, jaw angle, tail lag.
// Each limb row is elbow/hock, wrist/ankle, toes; the root joint follows the trunk.
// The standing toes match the loaded pose in world space, so the body can
// lower and shift back without sliding the feet across the ground.
const standing = make(2, [-10,0,-67], [43,24,91,22,111,15,-1,-0.09,-0.64,0.22],
  [88,43,83,56,86,66], [100,40,102,55,105,64], [45,39,19,54,21,66], [58,38,41,53,42,64]);
const ready = make(3, [-18,0,-67], [44,31,84,38,101,34,3,0.14,-0.48,0.35],
  [80,48,82,61,94,66], [98,47,102,59,113,64], [56,48,39,55,29,66], [66,47,57,55,50,64]);
const loaded = make(9, [-17,0,-66], [45,35,80,41,98,38,5,0.16,-0.38,0.72],
  [74,53,82,59,93,65], [95,48,102,58,112,63], [59,51,40,58,28,65], [71,49,57,57,49,63]);
const launch = make(11, [-10,.06,-78], [37,42,82,27,104,19,-6,-0.20,-0.18,0.47],
  [77,40,80,46,92,47], [91,35,107,39,117,41], [30,53,20,64,9,75], [48,48,40,57,28,62]);
const gathered = make(14, [10,.25,-96], [43,34,86,26,106,18,-9,-0.10,0.09,-0.26],
  [76,42,83,46,95,40], [99,29,104,40,115,43], [57,45,48,51,37,44], [70,38,58,46,46,45]);
const reach = make(17, [25,.42,-96], [39,32,92,30,111,19,-2,-0.06,0.18,-0.61],
  [98,38,115,43,128,49], [111,37,127,41,139,45], [29,42,21,51,10,57], [54,43,41,50,30,50]);
const dive = make(20, [36,.68,-85], [45,27,95,37,116,29,0,0.16,0.23,-0.45],
  [104,45,117,55,129,63], [117,42,131,55,143,65], [42,37,34,49,22,52], [61,39,49,46,39,44]);
const contact = make(HIT, [42,.77,-66], [45,25,98,40,116,38,1,0.24,-0.65,0.10],
  [113,48,123,61,135,65], [124,44,137,56,147,60], [40,40,33,53,22,51], [63,36,53,46,42,44]);
const loadFront = make(24, [47,.77,-63], [47,28,103,49,119,44,-4,0.32,-0.49,0.86],
  [115,56,122,61,135,65], [124,49,134,56,147,60], [56,41,45,47,34,45], [70,40,62,48,50,50]);
const catchRear = make(27, [49,.77,-64], [53,37,105,47,123,41,2,0.18,-0.55,0.40],
  [112,55,122,61,135,65], [127,48,137,56,147,60], [72,49,57,57,48,63], [81,48,70,54,59,59]);
const recover = make(32, [51,.77,-67], [56,36,101,39,119,32,-4,0.03,-0.30,-0.27],
  [98,53,119,60,131,65], [124,45,136,56,147,60], [69,49,54,57,43,65], [82,46,72,53,59,62]);

const before = [ready, loaded, launch, gathered, reach, dive, contact];
const beforeStanding = [standing, ...before.slice(1)];
const after = [contact, loadFront, catchRear, recover];
const curves = [ease.inOutSine,ease.inQuad,ease.outQuad,ease.inOutSine,ease.inQuad,ease.inQuad];
const names = ["root","body","nearFront","farFront","nearRear","farRear"];
const blend = (a,b,t) => a.map((value,i)=>lerp(value,b[i],t));

function sample(keys, frame, easing) {
  for(let i=0;i<keys.length-1;i++){
    const a=keys[i], b=keys[i+1];
    if(frame>b.at) continue;
    const t=(easing[i] ?? ease.inOutSine)(seg(frame,a.at,b.at));
    return Object.fromEntries(names.map(name=>[name,blend(a[name],b[name],t)]));
  }
  return keys.at(-1);
}

const bodyTime = (frame, hold) => frame < HIT ? frame : Math.max(HIT,frame-hold);
const rootAt = (k, reach) => [k.root[0]+k.root[1]*reach,k.root[2]];

function plant(path, toe, strength, far=false, rear=false) {
  if(strength===0) return;
  const wrist=rear ? [toe[0]+(far?6:9),toe[1]-8] : [toe[0]-(far?9:11),toe[1]-(far?5:4)];
  path[2]=blend(path[2],wrist,strength);
  path[3]=blend(path[3],toe,strength);
}

export function articulatedPose(frame,{reach,hitStop,clawFlex,biteFlex,tailFlex}, { standingStart = false } = {}) {
  const clock=bodyTime(frame,hitStop);
  const k=clock<=HIT ? sample(standingStart ? beforeStanding : before,clock,curves) : sample(after,clock,[ease.outQuad,ease.inOutSine]);
  const [ox,oy]=rootAt(k,reach), v=(x,y)=>[ox+x,oy+y];
  const [hx,hy,sx,sy,fx,fy,arch,nod,jaw,tail]=k.body;
  const a=v(hx,hy), b=v(sx,sy);
  const assemble=(name,jx,jy)=>{
    const [ex,ey,wx,wy,tx,ty]=k[name];
    return [v(jx,jy),v(ex,ey),v(wx,wy),v(tx,ty)];
  };
  const g={hip:a,shoulder:b,head:v(fx,fy),arch,nod,jaw:lerp(-.27,jaw,biteFlex),tail:tail*tailFlex,
    nearFront:assemble("nearFront",sx-2,sy+2), farFront:assemble("farFront",sx+5,sy-1),
    nearRear:assemble("nearRear",hx+4,hy+2), farRear:assemble("farRear",hx+16,hy+1)};

  // Reach fades out at contact, where planted toes must stay at a fixed world
  // position even while the torso keeps travelling and compresses behind them.
  const probe=b[0]+21, amount=(clawFlex-1)*smooth(12,17,clock)*(1-smooth(19,HIT,clock));
  for(const arm of [g.nearFront,g.farFront]){
    for(let i=1;i<4;i++) arm[i][0]+=(arm[i][0]-probe)*amount*(i/3);
  }
  const [cx,cy]=rootAt(contact,reach);
  plant(g.farFront,[cx+147,cy+60],smooth(21,22,clock)*(1-smooth(28,32,clock)),true);
  plant(g.nearFront,[cx+135,cy+65],smooth(21.4,22,clock)*(1-smooth(28,32,clock)));
  const [rx,ry]=rootAt(loaded,reach);
  const loadRear = standingStart ? smooth(2,9,clock) : 1;
  if (loadRear < 1) g.flatFrontPaws = 1 - loadRear;
  plant(g.nearRear,[rx+28,ry+65],loadRear*(1-smooth(9.8,10.5,clock)),false,true);
  plant(g.farRear,[rx+49,ry+63],loadRear*(1-smooth(9.1,10,clock)),true,true);
  g.tailTip=tigerPoint(g,...landmarks.tail);
  return g;
}
