import fs from "node:fs/promises";
import path from "node:path";
import {randomUUID} from "node:crypto";

const day = 86400000;
const mb = 1024*1024;
export function cacheManager(dir,state) {
  const config = path.join(state,"cache-limit.json");
  const used = new Map();
  let queue = Promise.resolve();
  function touch(key) { if (key) used.set(key,Date.now()); }
  async function run({action,limit,keep=[]}={}) {
    if (action === "limit") {
      if (!Number.isInteger(limit) || limit<64 || limit>32768) throw new Error("缓存上限应为 64 至 32768 MB");
      await fs.mkdir(state,{recursive:true});
      const temp = config+"."+randomUUID();
      try { await fs.writeFile(temp,JSON.stringify(limit)); await fs.rename(temp,config); }
      finally { await fs.rm(temp,{force:true}); }
    } else limit = await fs.readFile(config,"utf8").then(JSON.parse).catch(()=>1024);
    const groups = new Map();
    const now = Date.now();
    for (const entry of await fs.readdir(dir,{withFileTypes:true})) {
      const match = entry.isDirectory() ? /^(?:sheet|apply)-([a-f0-9]{16})$/.exec(entry.name)
        : entry.isFile() && /^([a-f0-9]{16}|[a-f0-9]{24})\.[\w.-]*(?:json|png|wav)$/.exec(entry.name);
      if (!match) continue;
      const key = match[1], location = path.join(dir,entry.name);
      const g = groups.get(key) || {key,files:[],dirs:[],bytes:0,time:0};
      groups.set(key,g);
      const files = entry.isDirectory() ? (await fs.readdir(location,{withFileTypes:true})).filter(f=>f.isFile() && /^sheet\.(json|png)$/.test(f.name)).map(f=>path.join(location,f.name)) : [location];
      if (entry.isDirectory()) g.dirs.push(location);
      await Promise.all(files.map(async file=>{
        const stat = await fs.lstat(file).catch(()=>null);
        if (!stat?.isFile()) return;
        g.files.push(file);
        g.time = Math.max(g.time,stat.mtimeMs);
        g.bytes += stat.size;
      }));
    }
    const ordered = [...groups.values()].sort((a,b)=>a.time-b.time);
    let bytes = ordered.reduce((n,g)=>n+g.bytes,0), removed=0, stale=0;
    const protectedKeys = new Set(keep);
    for (const g of ordered) {
      if (protectedKeys.has(g.key) || now-(used.get(g.key)||0)<3600000) continue;
      const age = now-g.time;
      if (action==="clear" || (action==="expired" && age>30*day) ||
        (["auto","limit"].includes(action) && age>day && bytes>limit*mb)) {
        for (const file of g.files) await fs.rm(file,{force:true});
        for (const folder of g.dirs) await fs.rmdir(folder).catch(()=>{});
        bytes -= g.bytes;
        removed += g.bytes;
        used.delete(g.key);
      } else if (age>30*day) stale+=g.bytes;
    }
    return {bytes,removed,stale,limit};
  }
  return {touch,manage(options) {
    const result = queue.then(()=>run(options));
    queue = result.catch(()=>{});
    return result;
  }};
}
