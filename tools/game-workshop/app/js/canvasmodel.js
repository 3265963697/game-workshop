/* 画布模型：工程级画布尺寸 + 裁剪窗口
 *
 * project.base   = { w, h }              原始画布尺寸（还原用）
 * project.canvas = { w, h, ox, oy }      当前画布：从原始画布 (ox,oy) 起取 w×h
 *
 * 图层从原始画布的居中位置加上像素偏移，再减去裁剪原点，因此裁剪不改变相对位置。
 */
import { S, clamp, toast, displayLayer, layerById, bus } from "./state.js";
import { viewOf, cachedImage, frameImage } from "./render.js";
import { placeFrame } from "./composition.js";

/** 原始画布尺寸。
 *  有载体动画时**只按载体定**——飞剑 / 特效是叠在动画上的东西，不能反过来把画布撑大，
 *  否则给 66×82 的角色加一把飞剑，整段动画导出就变成 110×178、角色缩在中间一小块。
 *  纯特效工程（没有载体）才退回「取最大的那个特效」。
 */
function autoBase() {
  let w = 0, h = 0;
  const grow = (l) => {
    const v = viewOf(l);
    if (!v) return;
    if (v.cell.w > w) w = v.cell.w;
    if (v.cell.h > h) h = v.cell.h;
  };

  for (const l of S.project.layers) {
    if (l.type !== "image" || l.visible === false) continue;
    grow(l);
  }
  if (w && h) return { w, h };

  for (const l of S.project.layers) {
    if (l.visible === false) continue;
    // 挂载层的输出尺寸跟载体一致，不参与决定画布
    if (["trail", "afterimage", "layerfx", "glow"].includes(l.type)) continue;
    grow(l);
  }
  return w && h ? { w, h } : null;
}

/** 画布装不下的图层（cell 比**当前画布**大）——导出时超出部分会被裁掉，画布菜单里提示 */
export function overflowLayers() {
  const base = S.project.base;
  const cv = canvasOf();
  if (!base || !cv) return [];
  const out = [];
  for (const l of S.project.layers) {
    if (l.visible === false) continue;
    if (["trail", "afterimage", "layerfx", "glow"].includes(l.type)) continue;
    const v = viewOf(l);
    if (!v) continue;
    // 渲染出来的 cell 有透明边（天降巨剑 110×178 的实际内容只有 110×175），
    // 差两三像素不算超出，否则"贴合内容"之后警告还赖着不走
    const tol = Math.max(2, Math.round(Math.max(cv.w, cv.h) * 0.02));
    if (v.cell.w > cv.w + tol || v.cell.h > cv.h + tol) {
      out.push({ id: l.id, name: l.name || l.type, w: v.cell.w, h: v.cell.h, cw: cv.w, ch: cv.h });
    }
  }
  return out;
}

/** 取工程画布（没初始化就按图层内容推断；用户手动改过就不再自动跟随） */
export function canvasOf() {
  const p = S.project;
  const auto = autoBase();
  if (!p.base) {
    if (auto) p.base = auto;
  } else if (p.canvas?.auto && auto && (auto.w !== p.base.w || auto.h !== p.base.h)) {
    // 还没被手动改过：跟着内容走（例如挂载特效渲染完后包围盒变大）
    p.base = auto;
  }
  if (!p.base) return p.canvas || { w: 64, h: 64, ox: 0, oy: 0 };
  if (!p.canvas) p.canvas = { w: p.base.w, h: p.base.h, ox: 0, oy: 0, auto: true };
  if (p.canvas.auto) {
    p.canvas.w = p.base.w;
    p.canvas.h = p.base.h;
    p.canvas.ox = 0;
    p.canvas.oy = 0;
  }
  return p.canvas;
}

/** 主画布参照层：优先第一个载体，其次当前显示层 */
export function mainLayer() {
  const img = S.project.layers.find((l) => l.type === "image" && l.visible !== false);
  return img || displayLayer() || S.project.layers[0] || null;
}

/** 图层帧在舞台上的绘制位置（已扣除裁剪偏移） */
export function stageBox(f, cv, position) {
  return placeFrame(f, S.project.base || cv, cv, position);
}

/* ---------------- 尺寸变更 ---------------- */
export function setCanvas(w, h, ox, oy, { silent } = {}) {
  const p = S.project;
  const cv = canvasOf();
  p.canvas = {
    w: clamp(Math.round(w), 1, 8192),
    h: clamp(Math.round(h), 1, 8192),
    ox: Math.round(ox ?? cv.ox),
    oy: Math.round(oy ?? cv.oy),
    auto: false,
  };
  if (!silent) toast(`画布 ${p.canvas.w}×${p.canvas.h}`);
  bus.emit("project:edited");
  return p.canvas;
}

/** 按比例调整画布尺寸，保持当前视野中心不变 */
export function setAspect(ratio) {
  const cv = canvasOf();
  const cx = cv.ox + cv.w / 2, cy = cv.oy + cv.h / 2;
  let w = cv.w, h = Math.round(cv.w / ratio);
  if (h < cv.h) { h = cv.h; w = Math.round(cv.h * ratio); }
  return setCanvas(w, h, Math.round(cx - w / 2), Math.round(cy - h / 2));
}

export function resetCanvas() {
  const p = S.project;
  const auto = autoBase();
  if (auto) p.base = auto;
  const b = p.base || { w: 64, h: 64 };
  p.canvas = { w: b.w, h: b.h, ox: 0, oy: 0, auto: true };
  bus.emit("project:edited");
  return p.canvas;
}

/* ---------------- 内容包围盒 ---------------- */

/** 单帧不透明像素包围盒（帧图坐标系） */
function alphaBounds(img, f) {
  const c = document.createElement("canvas");
  c.width = f.w; c.height = f.h;
  const cx = c.getContext("2d", { willReadFrequently: true });
  cx.imageSmoothingEnabled = false;
  cx.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
  let d;
  try { d = cx.getImageData(0, 0, f.w, f.h).data; } catch { return null; }
  let minX = f.w, minY = f.h, maxX = -1, maxY = -1;
  for (let y = 0; y < f.h; y++) {
    const row = y * f.w * 4;
    for (let x = 0; x < f.w; x++) {
      if (d[row + x * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

/**
 * 所有可见图层、所有（采样）帧的不透明像素并集，坐标在「原始画布」空间。
 * 挂载层已经烘焙进载体合成帧，不重复统计。
 */
export async function contentBounds(maxSamples = 48) {
  const cv = canvasOf();
  const base = S.project.base || cv;
  const origin = { ox: 0, oy: 0 };
  let box = null;
  const consider = (b) => {
    if (!b) return;
    if (!box) box = { ...b };
    else {
      const x2 = Math.max(box.x + box.w, b.x + b.w);
      const y2 = Math.max(box.y + box.h, b.y + b.h);
      box.x = Math.min(box.x, b.x);
      box.y = Math.min(box.y, b.y);
      box.w = x2 - box.x;
      box.h = y2 - box.y;
    }
  };

  for (const layer of S.project.layers) {
    if (layer.visible === false) continue;
    if (["trail", "afterimage", "layerfx", "glow"].includes(layer.type)) continue;
    const v = viewOf(layer);
    if (!v) continue;
    const n = v.frames.length;
    const step = Math.max(1, Math.ceil(n / maxSamples));
    for (let i = 0; i < n; i += step) {
      const f = v.frames[i];
      const img = f.url ? cachedImage(f.url) : cachedImage(v.url);
      if (!img) continue;
      const b = alphaBounds(img, f);
      if (!b) continue;
      const o = placeFrame(f, base, origin, layer.position);
      consider({ x: b.x + o.x, y: b.y + o.y, w: b.w, h: b.h });
    }
  }
  return box;
}

/** 裁掉空白：画布贴合内容包围盒 */
export async function trimToContent() {
  const b = await contentBounds();
  if (!b) { toast("画布上没有任何可见像素", "err"); return null; }
  setCanvas(b.w, b.h, b.x, b.y, { silent: true });
  toast(`已裁到内容 ${b.w}×${b.h}`);
  return b;
}

/** 居中裁剪：以内容中心取正方形 */
export async function centerSquare() {
  const b = await contentBounds();
  if (!b) { toast("画布上没有任何可见像素", "err"); return null; }
  const side = Math.max(b.w, b.h);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  setCanvas(side, side, Math.round(cx - side / 2), Math.round(cy - side / 2), { silent: true });
  toast(`已居中裁成 ${side}×${side}`);
  return { x: 0, y: 0, w: side, h: side };
}

/** 当前画布对导出的描述：{ w, h, ox, oy } */
export function canvasPayload() {
  const cv = canvasOf();
  return { w: cv.w, h: cv.h, ox: cv.ox, oy: cv.oy };
}
