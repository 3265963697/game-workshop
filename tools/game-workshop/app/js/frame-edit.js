// Each output frame points back to its original index. Keep the original
// occurrence for bookmarks and audio, and duplicate keyed poses on copies.
export function editFrames(carrier, mounts, selected, copy, reference) {
  const frames = carrier.srcFrames, drop = new Set(selected);
  const at = selected.at(-1) + 1;
  const order = frames.map((_, i) => i).filter(i => copy || !drop.has(i));
  if (copy) order.splice(at, 0, ...selected);
  const relocate = index => {
    const i = order.findIndex(old => old >= index);
    return i < 0 ? order.length - 1 : i;
  };
  for (const layer of mounts) {
    const o = layer.options;
    if (!o) continue;
    if (Array.isArray(o.keys)) {
      const keys = new Map(o.keys.map(k => [k.index, k]));
      o.keys = order.flatMap((old,index) => keys.has(old) ? [{...structuredClone(keys.get(old)), index}] : []);
    }
    if (o.frameDepths) {
      const depths = Array.isArray(o.frameDepths) ? [] : {};
      order.forEach((old,i) => { if (Object.hasOwn(o.frameDepths,old)) depths[i] = o.frameDepths[old]; });
      o.frameDepths = depths;
    }
    if (o.from != null || o.to != null) {
      const from = o.from ?? 0, to = o.to ?? frames.length-1;
      const hits = order.flatMap((old,i) => old >= from && old <= to ? [i] : []);
      o.from = hits[0] ?? relocate(from);
      if (o.to != null) o.to = hits.at(-1) ?? o.from;
    }
  }
  const audio = carrier.options?.audioEdit;
  if (audio?.asset && audio.offsetMs > 0) {
    const duration = i => frames[i].duration || 33;
    let time = audio.offsetMs, i = 0;
    while (i < frames.length && time >= duration(i)) time -= duration(i++);
    const start = i === frames.length ? order.length : relocate(i);
    audio.offsetMs = Math.min(30000, order.slice(0,start).reduce((t,j) => t + duration(j), drop.has(i) && !copy ? 0 : time));
  }
  carrier.srcFrames = order.map(i => ({...frames[i]}));
  return relocate(reference);
}
