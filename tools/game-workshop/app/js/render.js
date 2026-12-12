/* 渲染调度：独立特效走 /api/render，挂载特效走 /api/apply */
import { api } from "./api.js";
import { S, bus, clamp, busy, mountsOf, isMount, layerById, toast } from "./state.js";
import { latestQueue } from "./latest.js";

/* ---------------- 图片缓存（按 URL） ---------------- */
const imgCache = new Map();

/** 已加载完成的图片（同步取用），没有则返回 null */
export function cachedImage(url) {
  if (!url) return null;
  const img = imgCache.get(url);
  return img && img.complete && img.naturalWidth ? img : null;
}

export function loadImage(url) {
  if (imgCache.has(url)) {
    const im = imgCache.get(url);
    return im.complete && im.naturalWidth ? Promise.resolve(im) : im._p;
  }
  const img = new Image();
  img.decoding = "async";
  const p = new Promise((res, rej) => {
    img.onload = () => res(img);
    img.onerror = () => {
      imgCache.delete(url);
      rej(new Error("图片加载失败：" + url));
    };
  });
  img.src = url;
  img._p = p;
  imgCache.set(url, img);
  return p;
}

/* ---------------- 默认参数 ---------------- */
export function defaultOptions(preset) {
  if (preset.kind === "vfxgen") return { ...preset.defaults };
  const rt = S.runtime?.[preset.id];
  if (preset.kind === "trail") {
    const d = JSON.parse(JSON.stringify(rt?.defaults || {}));
    delete d.kind;
    const skin = preset.id.split("/")[1];
    d.skin = d.skin || skin;
    d.keys = [];
    if (rt?.skins?.[skin]) d[skin] = skinDefaults(rt.skins[skin]);
    return d;
  }
  if (preset.kind === "afterimage") {
    const d = JSON.parse(JSON.stringify(rt?.defaults || {}));
    delete d.kind;
    return d;
  }
  if (preset.kind === "layerfx") {
    const fx = preset.id.split("/")[1];
    const params = {};
    for (const p of rt?.parameters || []) if (p.default !== undefined) params[p.key] = p.default;
    return { fxId: fx, params, from: 0, to: null, reverse: false, hold: true };
  }
  // pixelfx / flying-sword
  const fps = preset.fps || 30;
  const frameMs = Math.round(1000 / fps);
  const total = Math.round(((preset.duration || 2) * 1000) / frameMs);
  const params = {};
  for (const p of preset.params || []) if (p.default !== undefined) params[p.key] = p.default;
  return {
    frameCount: clamp(total, 1, 240), frameMs,
    scale: 1, flip: false, angle: 0, seed: 1, light: 1, palette: null, params,
  };
}

function skinDefaults(groups) {
  const o = {};
  for (const g of groups || []) for (const s of g.specs || []) if (s.default !== undefined) o[s.key] = s.default;
  return o;
}

/* ---------------- 组装 cli apply 的 project ---------------- */
export const incompleteTrail = (m) => m.type === "trail" && (m.options.keys?.length || 0) < 2;
export function renderableMounts(carrier) {
  return mountsOf(carrier.id).filter((m) => m.visible !== false && !incompleteTrail(m))
    .sort((a, b) => Number(a.type === "glow") - Number(b.type === "glow"));
}

export function buildProject(carrier, mounts = renderableMounts(carrier), name = S.project.name) {
  const effects = [];
  const glows = [];
  for (const m of mounts) {
    if (m.type === "trail") {
      const e = { kind: "trail", ...JSON.parse(JSON.stringify(m.options)) };
      effects.push(e);
    } else if (m.type === "afterimage") {
      effects.push({ kind: "afterimage", ...JSON.parse(JSON.stringify(m.options)) });
    } else if (m.type === "layerfx" || m.type === "glow") {
      const t = { kind: "layerfx", ...JSON.parse(JSON.stringify(m.options)) };
      if (m.type === "glow") glows.push(t); else effects.push(t);
    }
  }
  // 发光永远最后
  effects.push(...glows);
  return {
    name: name || "工程",
    frames: carrier.srcFrames?.map((f) => ({ path: f.path, durationMs: f.duration })),
    effects,
  };
}

/* ---------------- 渲染调度 ---------------- */
const enqueue = latestQueue(renderLatest, {
  idle: (l) => layerById(l.id) === l,
  queued: (l) => {
    if (l.pending) return;
    l.pending = true;
    bus.emit("layer:pending", l);
  },
});

export function scheduleRender(layer, delay = 200) {
  const target = isMount(layer) ? layerById(layer.targetId) : layer;
  if (target && layerById(target.id) === target) return enqueue(target, delay);
}

/** 挂载层变了 → 重算它绑定的载体 */
export function scheduleCarrier(mountLayer, delay = 200) {
  const c = layerById(mountLayer?.targetId);
  if (c) scheduleRender(c, delay);
}

export const doRender = (layer) => scheduleRender(layer, 0);
export const renderCarrier = doRender;

async function renderLatest(layer, current) {
  busy(true);
  try {
    const carrier = layer.type === "image";
    if (carrier) {
      const warning = mountsOf(layer.id).some((m) => m.visible !== false && incompleteTrail(m));
      layer.warn = warning ? "拖尾需要至少 2 个关键刀身" : null;
    } else {
      const opt = { ...layer.options };
      if (!opt.palette) delete opt.palette;
      const signature = JSON.stringify([layer.presetId, opt]);
      if (!layer.render || layer.renderSignature !== signature) {
        const res = await api.render(layer.presetId, opt);
        if (!current()) return;
        await loadImage(res.url);
        if (!current()) return;
        layer.render = res;
        layer.renderSignature = signature;
        const adjusted = [];
        if (res.shrink) adjusted.push(`${res.shrink.from} → ${res.shrink.to} 帧`);
        if (res.scaleLimit) adjusted.push(`输出缩放 ${res.scaleLimit.output}×、特效缩放 ${res.scaleLimit.effect}×`);
        if (adjusted.length) toast(`「${layer.name}」图集过大，预览和烘焙导出使用 ${adjusted.join("；")}`);
      }
    }
    const project = buildProject(layer);
    if (project.effects.length) {
      const res = await api.apply(project, carrier ? undefined : layer.render.key);
      if (!current()) return;
      await loadImage(res.url);
      if (!current()) return;
      layer.composite = res;
    } else layer.composite = null;
    if (carrier) {
      const edit = layer.options?.audioEdit;
      const durations = (layer.composite?.frames ?? layer.srcFrames ?? []).map(frame => frame.duration || 33);
      const audio = edit?.asset && durations.length ? await api.renderImageAudio(edit, durations, layer.loop !== false) : null;
      if (!current()) return;
      layer.imageAudio = audio;
    }
    if (!current()) return;
    layer.error = null;
  } catch (e) {
    if (!current()) return;
    layer.error = String(e.message || e);
    console.error("[render]", layer.name, e);
    toast(`「${layer.name}」渲染失败：${layer.error.slice(0, 120)}`, "err");
  } finally {
    if (current()) {
      layer.pending = false;
      bus.emit("layer:rendered", layer);
    }
    busy(false);
  }
}

/* ---------------- 统一帧视图 ---------------- */
/** 返回 { frames:[{x,y,w,h,duration,url?}], url?, cell:{w,h} } */
export function viewOf(layer, { uncomposed = false } = {}) {
  if (!layer) return null;
  const result = (!uncomposed && layer.composite) || layer.render;
  if (result) return {
    url: result.url,
    frames: result.frames,
    cell: { w: result.frameW, h: result.frameH },
    anchor: result.anchor,
    composed: result === layer.composite,
    totalMs: result.durationMs,
    loop: result.loop,
    audio: layer.imageAudio ?? result.audio,
  };
  if (layer.type === "image") {
    if (!layer.srcFrames?.length) return null;
    return {
      perFrame: true,
      frames: layer.srcFrames.map((f) => ({ x: 0, y: 0, w: f.w, h: f.h, duration: f.duration, url: f.url })),
      cell: { w: layer.srcFrames[0].w, h: layer.srcFrames[0].h },
      anchor: { x: layer.srcFrames[0].w / 2, y: layer.srcFrames[0].h },
      audio: layer.imageAudio,
    };
  }
  return null;
}

export function frameCount(layer) {
  const v = viewOf(layer);
  return v?.frames?.length || 1;
}

/** 取某一帧的图片元素 */
export async function frameImage(layer, i) {
  const v = viewOf(layer);
  if (!v) return null;
  const f = v.frames[clamp(i, 0, v.frames.length - 1)];
  if (!f) return null;
  const url = f.url || v.url;
  return loadImage(url);
}
