import { api } from "./api.js";
import { buildProject, viewOf, incompleteTrail } from "./render.js";
import { frameAt, compositionClock, placeFrame } from "./composition.js";
import { isMount } from "./state.js";
import { playFrames, queuePreview } from "./preset-thumb.js";

const cache = new Map();
const tile = 184;
const columns = 10;

async function previewViews(doc) {
  const layers = doc.layers.filter(l=>!isMount(l) && l.visible !== false);
  const views = [];
  for (const layer of layers) {
    const l = {...layer};
    if (l.type !== "image") l.render = await api.render(l.presetId,l.options);
    const mounts = doc.layers.filter(m=>isMount(m) && m.targetId===l.id && m.visible!==false && !incompleteTrail(m));
    if (mounts.length) l.composite = await api.apply(buildProject(l,mounts,doc.name),l.render?.key);
    const view = viewOf(l);
    if (view?.frames.length) views.push({...view,position:l.position,image:l.type==="image"});
  }
  return views;
}

// Favor the temporal midpoint. Discount blank frames, solid transitions
// and uniform flashes, then pick a nearby, legible moment when necessary.
export function posterIndex(frames) {
  const total = frames.reduce((n,f)=>n+f.duration,0);
  let elapsed = 0, middle = 0, best = 0, score = -1;
  frames.forEach((f,i)=>{
    if (elapsed <= total/2) middle = i;
    const distance = Math.abs((elapsed+f.duration/2)/total-0.5);
    const weighted = f.ink*(1-distance);
    if (weighted>score) { best=i; score=weighted; }
    elapsed += f.duration;
  });
  return frames[middle].ink >= frames[best].ink*0.48 ? middle : best;
}

function ink(ctx) {
  const data = ctx.getImageData(0,0,48,48).data;
  let light=0, coverage=0, low=255, high=0;
  for (let i=0;i<data.length;i+=4) {
    const a=data[i+3]/255;
    const value=Math.max(data[i],data[i+1],data[i+2])*a;
    coverage+=a;
    light+=value;
    low=Math.min(low,value);
    high=Math.max(high,value);
  }
  return (light+coverage*24)*(coverage>2150 && high-low<45 ? 0.03 : 1);
}

async function makePreview(doc) {
  const views = await previewViews(doc);
  const clock = compositionClock(views);
  if (!clock) throw new Error("没有可见画面");
  const images = views.filter(v=>v.image);
  const basis = images.length ? images : views;
  const base = doc.base || {w:Math.max(...basis.map(v=>v.cell.w)),h:Math.max(...basis.map(v=>v.cell.h))};
  const cv = doc.canvas || {...base,ox:0,oy:0};
  const scale = (tile-8)/Math.max(cv.w,cv.h);
  const count = Math.min(clock.frames.length,100);
  const sheet = document.createElement("canvas");
  sheet.width = columns*tile;
  sheet.height = Math.ceil(count/columns)*tile;
  const ctx = sheet.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const probe = document.createElement("canvas");
  probe.width=probe.height=48;
  const sample=probe.getContext("2d",{willReadFrequently:true});
  const frames = [];
  const atlases = new Map();
  for (let j=0;j<count;j++) {
    const i = Math.floor(j*clock.frames.length/count);
    const end = Math.floor((j+1)*clock.frames.length/count);
    const duration = clock.frames.slice(i,end).reduce((n,f)=>n+(f.duration || 33),0);
    const x = j%columns*tile, y = Math.floor(j/columns)*tile;
    ctx.save();
    ctx.translate(x+(tile-cv.w*scale)/2,y+(tile-cv.h*scale)/2);
    ctx.scale(scale,scale);
    ctx.beginPath();
    ctx.rect(0,0,cv.w,cv.h);
    ctx.clip();
    for (const view of views) {
      const f=frameAt(view,i), url=f.url || view.url;
      let img=atlases.get(url);
      if (!img) {
        img = new Image();
        img.src=url;
        await img.decode();
        if (view.url) atlases.set(url,img);
      }
      const pos=placeFrame(f,base,cv,view.position);
      ctx.drawImage(img,f.x,f.y,f.w,f.h,pos.x,pos.y,f.w,f.h);
    }
    ctx.restore();
    sample.clearRect(0,0,48,48);
    sample.drawImage(sheet,x,y,tile,tile,0,0,48,48);
    frames.push({x,y,duration,ink:ink(sample)});
  }
  const poster=frames[posterIndex(frames)];
  const still=document.createElement("canvas");
  still.width=still.height=tile;
  still.getContext("2d").drawImage(sheet,poster.x,poster.y,tile,tile,0,0,tile,tile);
  const blob=await new Promise(resolve=>sheet.toBlob(resolve));
  sheet.width=0;
  return {frames,blob,poster:still.toDataURL()};
}

// Keep only stills across reloads. Large animation sheets stay in the bounded
// session cache and are rebuilt on first hover after a reload.
async function storedPoster(work, poster) {
  if (!/^[a-f0-9]{64}$/.test(work.revision) || !globalThis.caches) return;
  try {
    const storage = await caches.open("workshop-posters-v1");
    const path = "/work-preview/" + work.revision;
    if (!poster) return (await storage.match(path))?.text();
    await storage.put(path,new Response(poster));
    const keys = await storage.keys();
    for (const old of keys.slice(0,Math.max(0,keys.length-120))) await storage.delete(old);
  } catch { /* Private browsing and quota errors still allow live previews. */ }
}

function getPreview(work) {
  const key = work.revision;
  if (!cache.has(key)) {
    const job=makePreview(work.doc).then(data=>{
      void storedPoster(work,data.poster);
      return data;
    }).catch(error=>{cache.delete(key);throw error;});
    cache.set(key,job);
    if (cache.size>80) cache.delete(cache.keys().next().value);
  }
  const job=cache.get(key);
  cache.delete(key);
  cache.set(key,job);
  return job;
}

export function showWorkPreview(box, work, trigger, lazy) {
  const img = new Image();
  img.alt = "";
  box.classList.add("work-preview");
  const loading = document.createElement("small");
  loading.textContent = "生成中…";
  box.replaceChildren(img,loading);
  let data, stop, visit=0, timer;
  function leave() {
    visit++;
    clearTimeout(timer);
    stop?.();
    stop=null;
    box.classList.remove("playing");
  }
  function enter() {
    leave();
    if (!img.src || data?.frames.length<2) return;
    const token=visit;
    timer=setTimeout(async()=>{
      data ??= await getPreview(work).catch(()=>null);
      if (!data?.blob || token!==visit || data.frames.length<2) return;
      const sheet=await createImageBitmap(data.blob).catch(()=>null);
      if (!sheet) return;
      if (token!==visit || !box.isConnected || box.closest("[hidden]")) { sheet.close(); return; }
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=tile;
      canvas.className="original-preview-frames";
      box.append(canvas);
      box.classList.add("playing");
      const ctx=canvas.getContext("2d");
      const cancel=playFrames(box,data.frames,f=>{
        ctx.clearRect(0,0,tile,tile);
        ctx.drawImage(sheet,f.x,f.y,tile,tile,0,0,tile,tile);
      },leave);
      stop=()=>{cancel();canvas.remove();sheet.close();};
    },100);
  }
  trigger.addEventListener("mouseenter",enter);
  trigger.addEventListener("mouseleave",leave);
  queuePreview(box,lazy,async()=>{
    try {
      const poster = !cache.has(work.revision) && await storedPoster(work);
      if (!poster) data=await getPreview(work);
      if (!box.isConnected) return;
      img.src=poster || data.poster;
      loading.remove();
      if (trigger.matches(":hover")) enter();
    } catch (e) {
      box.title="预览不可用 · "+e.message;
      const note=document.createElement("small");
      note.textContent="暂无预览";
      box.replaceChildren(note);
    }
  });
}
