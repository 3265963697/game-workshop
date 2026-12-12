/* 舞台：合成绘制 + 缩放 + 拖尾刀身标注 */
import { S, $, clamp, bus, active, displayLayer, isMount } from "./state.js";
import { viewOf, loadImage, scheduleCarrier, cachedImage } from "./render.js";
import { canvasOf, stageBox, overflowLayers } from "./canvasmodel.js";
import { frameAt } from "./composition.js";

const STAGE_BG = {
  checker: ["#1c222c", "#151a22"],
  light: ["#e8ecf2"],
  gray: ["#6b7484"],
  dark: ["#232a35"],
  black: ["#000000"],
};

/* ---------------- 主绘制 ---------------- */
export function drawStage() {
  const cv = $("#stage-canvas");
  const wrap = $("#stageWrap");
  const empty = $("#stageEmpty");
  const l = displayLayer();
  const visible = S.project.layers.filter((x) => x.visible !== false);
  cv.classList.toggle("can-move-layer", Boolean(movableLayer()));

  const ref = viewOf(l) ? l : visible.find((layer) => viewOf(layer));
  const v = viewOf(ref);

  if (!ref || !v) {
    cv.width = 1; cv.height = 1;
    cv.style.width = "0px"; cv.style.height = "0px";
    wrap.style.display = "none";
    if (!S.project.layers.length) empty.hidden = false;
    $("#outSize").textContent = "—";
    return;
  }
  empty.hidden = true;
  wrap.style.display = "block";

  const cvm = canvasOf();
  const cw = cvm.w, ch = cvm.h;
  const z = S.zoom;
  const W = Math.max(1, Math.round(cw * z)), H = Math.max(1, Math.round(ch * z));
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  cv.style.width = W + "px"; cv.style.height = H + "px";

  const ctx = cv.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, W, H);

  // 背景
  const [c1, c2] = STAGE_BG[S.stageBg] || STAGE_BG.checker;
  if (S.stageBg === "checker") {
    const s = 8;
    for (let y = 0; y < H; y += s) {
      for (let x = 0; x < W; x += s) {
        ctx.fillStyle = ((x / s + y / s) % 2 === 0) ? c1 : c2;
        ctx.fillRect(x, y, s, s);
      }
    }
  } else {
    ctx.fillStyle = c1;
    ctx.fillRect(0, 0, W, H);
  }

  // 逐层绘制（数组顺序 = 从下到上）
  for (const layer of S.project.layers) {
    if (layer.visible === false) continue;
    // 挂载层不单独画（已烘焙进载体）
    if (["trail", "afterimage", "layerfx", "glow"].includes(layer.type)) continue;
    drawLayer(ctx, layer, cvm, z);
  }

  // 洋葱皮：上一帧残影
  if (S.onion && ref) {
    const vv = viewOf(ref);
    const idx = S.frame - 1;
    if (vv && idx >= 0 && vv.frames[idx]) {
      const f = vv.frames[idx];
      const img = f.url ? imageOrNull(f.url) : imageOrNull(vv.url);
      if (img) {
        ctx.globalAlpha = 0.34;
        const box = stageBox(f, cvm, previewPosition(ref));
        ctx.drawImage(img, f.x, f.y, f.w, f.h, box.x * z, box.y * z, f.w * z, f.h * z);
        ctx.globalAlpha = 1;
      }
    }
  }

  const ov = overflowLayers();
  const outEl = $("#outSize");
  outEl.textContent = `${cw}×${ch}${ov.length ? " ⚠" : ""}`;
  outEl.classList.toggle("warn", ov.length > 0);
  outEl.title = ov.length
    ? `有 ${ov.length} 个图层比画布大（${ov.map((x) => `${x.name} ${x.w}×${x.h}`).join("、")}），` +
      `超出部分导出时会被裁掉。画布菜单里点「贴合内容」可放大画布。`
    : "";
  layoutTrailHandles();
}

const imageOrNull = (url) => cachedImage(url);

function drawLayer(ctx, layer, cvm, z) {
  const v = viewOf(layer);
  if (!v) return;
  const f = frameAt(v, S.frame);
  if (!f) return;
  const img = f.url ? imageOrNull(f.url) : imageOrNull(v.url);
  if (!img) {
    // 未加载完 → 加载后重绘（同一帧只排一次）
    const url = f.url || v.url;
    if (S._waiting !== url) {
      S._waiting = url;
      loadImage(url).then(() => {
        S._waiting = null;
        requestAnimationFrame(() => drawStage());
      }).catch(() => { S._waiting = null; });
    }
    return;
  }
  const box = stageBox(f, cvm, previewPosition(layer));
  ctx.drawImage(img, f.x, f.y, f.w, f.h, box.x * z, box.y * z, f.w * z, f.h * z);
}

/* 预加载所有图层的帧图片，保证同步绘制时有图可用 */
export function primeImages() {
  const jobs = [];
  for (const layer of S.project.layers) {
    const v = viewOf(layer);
    if (!v) continue;
    if (v.perFrame) {
      for (const f of v.frames) jobs.push(loadImage(f.url).catch(() => {}));
    } else if (v.url) {
      jobs.push(loadImage(v.url).catch(() => {}));
    }
  }
  return Promise.all(jobs);
}

/* ---------------- 缩放 ---------------- */
export function setZoom(z, silent) {
  S.zoom = clamp(Math.round(z), 1, 24);
  S.autoFit = false;
  $("#zoomLabel").textContent = S.zoom * 100 + "%";
  drawStage();
}

export function fitZoom() {
  const v = viewOf(displayLayer() || S.project.layers.find((l) => l.visible !== false));
  if (!v) return;
  const vp = $("#viewport").getBoundingClientRect();
  const cvm = canvasOf();
  const cw = cvm.w, ch = cvm.h;
  const availW = Math.max(80, vp.width - 96);
  const availH = Math.max(80, vp.height - 96);
  const z = Math.floor(Math.min(availW / cw, availH / ch));
  S.zoom = clamp(z || 1, 1, 24);
  $("#zoomLabel").textContent = S.zoom * 100 + "%";
  drawStage();
}

/* ---------------- 图层位置 ---------------- */
export const POSITION_LIMIT = 8192;
let positionDrag = null;

function movableLayer() {
  const layer = active();
  return layer && !isMount(layer) && layer.visible !== false && viewOf(layer) ? layer : null;
}

function previewPosition(layer) {
  return positionDrag?.layer === layer && positionDrag.project === S.project && active() === layer
    ? positionDrag.position : layer?.position;
}

function pixelOffset(value) {
  return clamp(Math.round(value), -POSITION_LIMIT, POSITION_LIMIT);
}

export function setLayerPosition(layer, position) {
  const x = pixelOffset(position.x);
  const y = pixelOffset(position.y);
  if (x === (layer.position?.x ?? 0) && y === (layer.position?.y ?? 0)) return false;
  layer.position = x || y ? { x, y } : undefined;
  bus.emit("project:edited");
  bus.emit("layer:position", layer);
  drawStage();
  return true;
}

export function initLayerPositionDrag() {
  const canvas = $("#stage-canvas");
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || positionDrag) return;
    const layer = movableLayer();
    if (!layer) return;
    document.activeElement?.blur();
    const position = layer.position ?? { x: 0, y: 0 };
    positionDrag = {
      layer, project: S.project, pointerId: e.pointerId,
      startX: e.clientX, startY: e.clientY, zoom: S.zoom, origin: position, position,
    };
    canvas.setPointerCapture(e.pointerId);
  });

  const positionAt = (e, drag) => ({
    x: pixelOffset(drag.origin.x + (e.clientX - drag.startX) / drag.zoom),
    y: pixelOffset(drag.origin.y + (e.clientY - drag.startY) / drag.zoom),
  });
  canvas.addEventListener("pointermove", (e) => {
    const drag = positionDrag;
    if (e.pointerId !== drag?.pointerId) return;
    const next = positionAt(e, drag);
    if (next.x === drag.position.x && next.y === drag.position.y) return;
    drag.position = next;
    drawStage();
  });
  const finish = (e) => {
    const drag = positionDrag;
    if (e.pointerId !== drag?.pointerId) return;
    positionDrag = null;
    if (e.type === "pointerup" && drag.project === S.project && movableLayer() === drag.layer) {
      if (setLayerPosition(drag.layer, positionAt(e, drag))) return;
    }
    drawStage();
  };
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) canvas.addEventListener(type, finish);
}

/* ---------------- 拖尾标注 ---------------- */
export function currentTrailLayer() {
  const l = active();
  if (l?.type === "trail") return l;
  const mounts = S.project.layers.filter((x) => x.type === "trail");
  return mounts.find((m) => m.id === S.project.activeId) || mounts[0] || null;
}

/** 当前帧对应的 key（精确命中或最近的一个） */
export function keyAt(trailLayer, index) {
  const keys = trailLayer?.options.keys || [];
  const exact = keys.find((k) => k.index === index);
  if (exact) return exact;
  let best = null;
  for (const k of keys) if (!best || Math.abs(k.index - index) < Math.abs(best.index - index)) best = k;
  return best;
}

export function ensureKey(trailLayer, index, stageW, stageH) {
  trailLayer.options.keys = trailLayer.options.keys || [];
  let k = trailLayer.options.keys.find((x) => x.index === index);
  if (k) return k;
  const last = keyAt(trailLayer, index);
  k = last
    ? { index, stick: { ...last.stick } }
    : { index, stick: { ax: stageW * 0.45, ay: stageH * 0.7, bx: stageW * 0.8, by: stageH * 0.35 } };
  trailLayer.options.keys.push(k);
  trailLayer.options.keys.sort((a, b) => a.index - b.index);
  return k;
}

export function layoutTrailHandles() {
  const box = $("#trailLayer");
  const l = currentTrailLayer();
  const show = !!l && S.trailEdit && ["trail", "image"].includes(active()?.type);
  if (!show) { box.hidden = true; return; }
  box.hidden = false;

  const v = viewOf(displayLayer());
  if (!v) { box.hidden = true; return; }
  const k = keyAt(l, S.frame);
  if (!k) { box.hidden = true; return; }

  const z = S.zoom;
  const cvm = canvasOf();
  const { x = 0, y = 0 } = previewPosition(displayLayer()) ?? {};
  const a = $("#dotA"), b = $("#dotB"), line = $("#stickLine");
  const ax = (k.stick.ax + x - cvm.ox) * z, ay = (k.stick.ay + y - cvm.oy) * z;
  const bx = (k.stick.bx + x - cvm.ox) * z, by = (k.stick.by + y - cvm.oy) * z;
  a.style.left = ax + "px"; a.style.top = ay + "px";
  b.style.left = bx + "px"; b.style.top = by + "px";
  const len = Math.hypot(bx - ax, by - ay);
  const ang = Math.atan2(by - ay, bx - ax) * 180 / Math.PI;
  line.style.left = ax + "px"; line.style.top = ay + "px";
  line.style.width = len + "px";
  line.style.transform = `rotate(${ang}deg)`;
}

let drag = null;
export function initTrailHandles() {
  const wrap = $("#stageWrap");
  const start = (which) => (e) => {
    e.preventDefault();
    const l = currentTrailLayer();
    if (!l) return;
    const v = viewOf(S.project.layers.find((x) => x.type === "image"));
    const k = ensureKey(l, S.frame, v?.cell.w || 64, v?.cell.h || 64);
    drag = { which, layer: l, key: k };
  };
  $("#dotA").addEventListener("pointerdown", start("a"));
  $("#dotB").addEventListener("pointerdown", start("b"));

  window.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const r = wrap.getBoundingClientRect();
    const cvm0 = canvasOf();
    const pos = displayLayer()?.position;
    const x = (e.clientX - r.left) / S.zoom + cvm0.ox - (pos?.x ?? 0);
    const y = (e.clientY - r.top) / S.zoom + cvm0.oy - (pos?.y ?? 0);
    const v = viewOf(S.project.layers.find((x) => x.type === "image"));
    const cw = v?.cell.w || 64, ch = v?.cell.h || 64;
    const cx = clamp(Math.round(x), -8, cw + 8);
    const cy = clamp(Math.round(y), -8, ch + 8);
    if (drag.which === "a") { drag.key.stick.ax = cx; drag.key.stick.ay = cy; }
    else { drag.key.stick.bx = cx; drag.key.stick.by = cy; }
    layoutTrailHandles();
    bus.emit("trail:changed", drag.layer);
  });

  const finishDrag = () => {
    if (!drag) return;
    const l = drag.layer;
    drag = null;
    if (!S.project.layers.includes(l)) return;
    scheduleCarrier(l, 120);
    bus.emit("project:edited");
    bus.emit("trail:committed", l);
  };
  window.addEventListener("pointerup", finishDrag);
  window.addEventListener("pointercancel", finishDrag);
}

/* ---------------- 键盘 ---------------- */
export function initStageKeys() {
  window.addEventListener("keydown", (e) => {
    if (e.target.closest?.("input,select,textarea,button,[contenteditable=true]") || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "ArrowLeft") { $("#btn-prev").click(); e.preventDefault(); }
    else if (e.key === "ArrowRight") { $("#btn-next").click(); e.preventDefault(); }
    else if (e.key === " ") { bus.emit("play:toggle"); e.preventDefault(); }
  });
}
