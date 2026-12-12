import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { makeZip } from "./zip.mjs";
import { crc32, decodePng } from "./png.mjs";
import { projectSnapshot } from "../app/js/history.js";
import { readImportedWav } from "../../vfx-gen/lib/audio-edit.mjs";

const hash = data => createHash("sha256").update(data).digest("hex");
const check = (ok, message = "工程包损坏或版本不受支持") => { if (!ok) throw new Error(message); };
export const packageLimit = 128 * 1024 * 1024;

// Only accept the stored ZIP layout emitted by makeZip. Entry names are
// lookup keys, never output paths. Verify both directories before writing.
function unpack(buf) {
  const end = buf.length - 22;
  check(end > 0 && buf.readUInt32LE(end) === 0x06054b50);
  const count = buf.readUInt16LE(end+10);
  let central = buf.readUInt32LE(end+16), offset = 0;
  const files = new Map();
  check(count && central + buf.readUInt32LE(end+12) === end);
  for (let i=0; i<count; i++) {
    check(buf.readUInt32LE(offset) === 0x04034b50 && buf.readUInt32LE(central) === 0x02014b50);
    check(buf.readUInt16LE(offset+8) === 0 && buf.readUInt32LE(central+42) === offset);
    const length = buf.readUInt16LE(offset+26), size = buf.readUInt32LE(offset+18);
    const name = buf.toString("utf8",offset+30,offset+30+length);
    check(name === buf.toString("utf8",central+46,central+46+length) && !files.has(name));
    const start = offset+30+length, data = buf.subarray(start,start+size);
    check(data.length === size && crc32(data) === buf.readUInt32LE(offset+14));
    files.set(name,data);
    offset = start+size;
    central += 46+length;
  }
  check(central === end && offset === buf.readUInt32LE(end+16));
  return files;
}

function dependencies(doc) {
  const frames = new Map(), sounds = new Set(), sprites = new Set();
  const ids = new Set();
  for (const l of doc.layers) {
    check(typeof l.id === "string" && !ids.has(l.id) && ["image","sword","pixelfx","vfxgen","layerfx","trail","afterimage","glow"].includes(l.type),"工程图层无效");
    ids.add(l.id);
    if (l.type === "image") {
      check(/^[\w-]+$/.test(l.assetId) && l.srcFrames?.length,"动画缺少素材");
      for (const f of l.srcFrames) {
        check(/^assets\/[\w-]+\/\d{1,6}\.png$/.test(f.path) && f.path.split("/")[1] === l.assetId,"动画素材路径无效");
        frames.set(f.path,l.name);
      }
    }
    const audio = l.options?.audioEdit?.asset;
    if (audio) { check(/^[a-f0-9]{64}$/.test(audio.id)); sounds.add(audio.id); }
    const sprite = l.options?.swordAppearance;
    if (sprite?.startsWith("custom-")) { check(/^custom-[a-f0-9]{24}$/.test(sprite)); sprites.add(sprite); }
  }
  return { frames, sounds, sprites };
}

export function projectPackages(root) {
  const state = path.join(root,".workshop-state");
  const read = async file => fs.readFile(path.join(root,file)).catch(() => { throw new Error("缺少工程素材 " + file); });
  async function pack({project,preview}) {
    const doc = projectSnapshot(project);
    const {frames,sounds,sprites} = dependencies(doc);
    const files = [];
    let total = 22;
    function add(name,data) {
      total += data.length+76+2*Buffer.byteLength(name);
      check(total <= packageLimit && files.length < 65534,"工程包超过 128 MB 或文件数量过多");
      files.push({name,data});
    }
    add("project.json",Buffer.from(JSON.stringify({format:"gwork-1",project:doc})));
    if (preview) add("preview.png",Buffer.from(preview,"base64"));
    for (const file of frames.keys()) add(file,await read(file));
    for (const id of sounds) {
      const file = "audio/"+id+".wav";
      const wav = await read(".workshop-state/"+file).catch(()=>read("assets/"+file));
      check(hash(wav) === id,"音轨内容与工程记录不一致");
      add(file,wav);
    }
    for (const id of sprites) for (const ext of [".png",".json"]) {
      const file = "sword-appearances/"+id+ext;
      add(file,await read(file));
    }
    return makeZip(files);
  }

  async function restore(buf) {
    const files = unpack(buf);
    const get = name => { check(files.has(name),"工程包缺少 "+name); return files.get(name); };
    const manifest = JSON.parse(get("project.json"));
    check(manifest.format === "gwork-1" && typeof manifest.project?.name === "string");
    const doc = projectSnapshot(manifest.project);
    const {frames,sounds,sprites} = dependencies(doc);
    const assets = new Map(), staged = new Map();
    for (const id of sounds) {
      const wav = get("audio/"+id+".wav");
      check(hash(wav) === id);
      readImportedWav(wav);
      staged.set(path.join(state,"audio",id+".wav"),wav);
    }
    for (const id of sprites) {
      const base = "sword-appearances/"+id;
      const {name} = JSON.parse(get(base+".json")), png = get(base+".png");
      check(typeof name === "string" && name.length <= 64 && id === "custom-"+createHash("sha256").update(name).update("\0").update(png).digest("hex").slice(0,24));
      decodePng(png,512*512*4+512);
      staged.set(path.join(root,base+".png"),png);
      staged.set(path.join(root,base+".json"),Buffer.from(JSON.stringify({name})));
    }
    // Allocate fresh IDs to avoid overwriting unrelated local assets.
    for (const l of doc.layers.filter(l=>l.type==="image")) {
      const old = l.assetId;
      if (!assets.has(old)) assets.set(old,{id:"a"+randomUUID().replaceAll("-",""),name:l.name,frames:new Map()});
      const asset = assets.get(old);
      for (const f of l.srcFrames) {
        if (!asset.frames.has(f.path)) {
          const data = get(f.path);
          check(data.readUInt32BE(16)*data.readUInt32BE(20) <= 24000000);
          const {w,h} = decodePng(data,100000000);
          const file = "assets/"+asset.id+"/"+String(asset.frames.size).padStart(3,"0")+".png";
          staged.set(path.join(root,file),data);
          asset.frames.set(f.path,{path:file,w,h,duration:f.duration});
        }
        const frame = asset.frames.get(f.path);
        Object.assign(f,frame,{duration:f.duration,url:"/"+frame.path});
      }
      l.assetId = asset.id;
    }
    for (const {id,name,frames} of assets.values()) {
      const meta = {id,name,count:frames.size,frames:[...frames.values()],savedAt:new Date().toISOString()};
      staged.set(path.join(root,"assets",id,"meta.json"),Buffer.from(JSON.stringify(meta)));
    }
    const created = [];
    try {
      for (const [file,data] of staged) {
        await fs.mkdir(path.dirname(file),{recursive:true});
        try { await fs.writeFile(file,data,{flag:"wx"}); created.push(file); }
        catch (e) { if (e.code !== "EEXIST" || !(await fs.readFile(file)).equals(data)) throw e; }
      }
    } catch (e) {
      for (const file of created) await fs.unlink(file).catch(()=>{});
      for (const {id} of assets.values()) await fs.rmdir(path.join(root,"assets",id)).catch(()=>{});
      throw e;
    }
    return doc;
  }
  return {pack,restore};
}
