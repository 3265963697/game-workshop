import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, "..");
export const actor = JSON.parse(fs.readFileSync(path.join(root, "assets/windscar2026/meta.json"), "utf8"));
export const frames = actor.frames.map(f => ({path:f.path, durationMs:f.duration}));
export const absoluteFrames = frames.map(f => ({...f, path:path.join(root,f.path)}));

export function effectFor(id, def) {
  const [kind, sub] = id.split("/");
  if (kind === "trail") {
    const skin = def.defaults.skin || sub;
    const params = {};
    for (const group of def.skins?.[skin] || []) {
      for (const s of group.specs || []) if (s.default !== undefined) params[s.key] = s.default;
    }
    return { ...def.defaults, kind, skin, keys:actor.keys.slice(12,21), dissolveMs:200, ...(def.skins?.[skin] ? {[skin]:params} : {}) };
  }
  if (kind === "afterimage") return { ...def.defaults, kind };
  const params = {};
  for (const s of def.parameters || []) if (s.default !== undefined) params[s.key] = s.default;
  return { kind:"layerfx", fxId:sub, params, from:0, to:null, reverse:false, hold:true };
}
