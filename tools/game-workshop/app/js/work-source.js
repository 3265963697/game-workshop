import { api } from "./api.js";
import { S } from "./state.js";
import { workIndex } from "./work-index.js";

export async function readWorks() {
  const files = await api.listProjects();
  const results = await Promise.allSettled(files.map(async file=>{
    const {doc,revision} = await api.projectInfo(file);
    if (!Array.isArray(doc?.layers)) throw new Error("工程格式不正确");
    return {file,doc,revision};
  }));
  const saved = results.filter(r=>r.status==="fulfilled").map(r=>r.value);
  return {saved, originals:workIndex(saved,S.catalog), failed:files.length-saved.length};
}
