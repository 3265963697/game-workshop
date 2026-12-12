import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const fail = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };
const absent = e => { if (e.code !== "ENOENT") throw e; return null; };
const names = dir => fs.readdir(dir).catch(absent).then(list => list || []);
const versionName = /^\d{13}-[\da-f-]{36}\.json$/;

export function projectFile(input) {
  const name = input.replace(/\.json$/, "");
  if (!name.trim() || name.length > 150) fail("作品名称请使用 1 至 150 个字符");
  if (/^[\w.\-\u4e00-\u9fa5]+$/.test(name) && !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) return name + ".json";
  return "work-" + hash(name).slice(0,32) + ".json";
}

export function projects(dir, state) {
  const versions = file => path.join(state, "history", hash(process.platform === "win32" ? file.toLowerCase() : file));
  const list = async file => (await names(versions(file))).filter(f => versionName.test(f)).sort().reverse();
  const read = (file, version) => {
    if (version && !versionName.test(version)) fail("无效的历史版本");
    return fs.readFile(version ? path.join(versions(file), version) : path.join(dir,file)).catch(absent);
  };
  async function backup(file, data) {
    if (!data) return;
    await fs.mkdir(versions(file), { recursive:true });
    await fs.writeFile(path.join(versions(file), Date.now()+"-"+randomUUID()+".json"), data, { flag:"wx" });
    for (const old of (await list(file)).slice(10)) await fs.unlink(path.join(versions(file),old));
  }
  // Serialize the read/compare/backup/replace sequence, including deletes.
  let queue = Promise.resolve();
  function change(file, doc, expected) {
    const result = queue.then(async () => {
      const target = path.join(dir,file);
      const old = await read(file);
      if (doc && !Array.isArray(doc.layers)) fail("工程文件缺少图层列表");
      if (expected !== undefined && expected !== (old ? hash(old) : "")) fail("作品已更新，请重新打开或另存为新名称",409);
      if (old && expected === undefined) fail("请先读取当前版本，再确认覆盖或删除",409);
      if (!doc) {
        await backup(file,old);
        await fs.rm(target,{force:true});
        return {ok:true};
      }
      const data = Buffer.from(JSON.stringify(doc));
      const temp = path.join(dir,".save-"+randomUUID()+".tmp");
      try {
        await fs.writeFile(temp,data,{flag:"wx"});
        await backup(file,old);
        await fs.rename(temp,target);
      } finally { await fs.rm(temp,{force:true}); }
      return {ok:true,file,revision:hash(data)};
    });
    queue = result.catch(()=>{});
    return result;
  }
  return { read, list, change, revision:hash };
}
