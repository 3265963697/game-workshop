// Legacy files have no UUID. Keep a deterministic identity until their next save.
export function workId(file, doc) {
  if (/^vfxgen\/[a-z0-9-]{1,120}$/.test(doc.originalId)) return doc.originalId;
  if (/^[a-f0-9-]{36}$/.test(doc.projectId)) return "vfxgen/work-" + doc.projectId;
  let a = 2166136261, b = 5381;
  for (const ch of new TextEncoder().encode(file)) {
    a = Math.imul(a ^ ch, 16777619);
    b = Math.imul(b, 33) ^ ch;
  }
  return "vfxgen/work-" + (a>>>0).toString(16) + "-" + (b>>>0).toString(16);
}

export function workIndex(saved, catalog) {
  const originals = new Map(catalog.filter(p=>p.kind==="vfxgen").map(p=>[p.id,p]));
  const presets = new Map(originals);
  const claimed = new Set();
  const entries = saved.slice().sort((a,b)=>Number(!!b.doc.originalId)-Number(!!a.doc.originalId) || a.file.localeCompare(b.file,"en"));
  for (const work of entries) {
    const {doc,file} = work;
    const layer = doc.layers.length === 1 ? doc.layers[0] : null;
    const base = layer?.type === "vfxgen" && presets.get(layer.presetId);
    const name = (typeof doc.name === "string" && doc.name.trim()) || file.replace(/\.json$/i,"");
    const id = !doc.originalId && base && !claimed.has(base.id) ? base.id : workId(file,doc);
    if (claimed.has(id)) continue;
    claimed.add(id);
    work.originalId = id;
    if (!doc.layers.length) continue;
    originals.set(id,{
      ...(base || {}), kind:"vfxgen", id, nameZh:name, work,
      tags:[...(base?.tags || []),base?.nameZh,base?.id,...doc.layers.map(l=>l?.name)].filter(Boolean),
      desc:base?.desc || (layer?.type==="image" ? "保存的动画素材，保留逐帧时长和音轨。" : "保存的作品，添加后可继续编辑各图层。"),
    });
  }
  return [...originals.values()];
}
