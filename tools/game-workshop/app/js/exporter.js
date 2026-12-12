/* 导出：7 种格式 + 烘焙成普通图层 */
import { S, $, el, toast, busy, bus, active, layerById, isMount, mountsOf } from "./state.js";
import { api } from "./api.js";
import { viewOf, loadImage, buildProject, scheduleRender, renderableMounts } from "./render.js";
import { canvasOf } from "./canvasmodel.js";
import { compositionClock, compositionImageAudio, placeFrame, planComposition } from "./composition.js";

const ITEMS = [
  { kind: "sheet", t: "序列帧（图集 + JSON）", s: "图集、逐帧 PNG、时长和锚点", k: "通用" },
  { kind: "cocos", t: "Cocos（.plist + 播放脚本）", s: "TexturePacker 图集、逐帧时长、锚点和 TS 播放组件", k: "Cocos" },
  { kind: "png-frames", t: "拆分为图片", s: "合成后的每一帧拆成 PNG 打包", k: "通用" },
  { kind: "webp", t: "WebP 动画（无损）", s: "所有可见图层合成一个动画文件", k: "动图" },
  { kind: "gif", t: "GIF 动画", s: "所有可见图层合成一个动画文件", k: "动图" },
  { kind: "godot-code", t: "Godot（代码驱动特效）", s: "角色帧 + 特效配置，Godot 用代码实时绘制", k: "Godot" },
  { kind: "godot-baked", t: "Godot（烘焙帧）", s: "下载 SpriteFrames 资源包", k: "Godot" },
];
const isGodotCode = (kind) => kind === "godot-code";
const formatsFor = (target) => ITEMS.filter((it) => !isGodotCode(it.kind)
  || (target.layer && target.layer.type !== "vfxgen" && target.layer.presetId !== "swords/eightfold-prison"
      && !target.layer.options?.swordAppearance && !target.usePreview));
let scope = "canvas";
let exporting = false;

export function initExporter() {
  $("#btn-export").onclick = (e) => {
    e.stopPropagation();
    const menu = $("#exportMenu");
    menu.hidden = !menu.hidden;
    if (!menu.hidden) renderMenu();
  };
  document.addEventListener("click", () => ($("#exportMenu").hidden = true));
  $("#exportClose").onclick = () => ($("#exportMask").hidden = true);
  $("#exportMask").onclick = (e) => { if (e.target.id === "exportMask") $("#exportMask").hidden = true; };
  $("#exportScope").onchange = (e) => { if (!exporting) { scope = e.target.value; refreshExport(); } };
  $("#exportList").onclick = (e) => {
    const b = e.target.closest(".export-item");
    if (b) runExport(b.dataset.kind);
  };
}

function renderMenu() {
  const m = $("#exportMenu");
  m.innerHTML = "";
  for (const [id, title, sub] of [
    ["canvas", "导出整个画布", "合成所有可见图层"],
    ["layer", "导出选中图层", "包含叠加在该图层上的可见效果"],
  ]) {
    const b = el("button", null, `<span class="dd-t">${title}</span><span class="dd-s">${sub}</span>`);
    b.onclick = (e) => { e.stopPropagation(); m.hidden = true; openExport(id); };
    m.append(b);
  }
}

export function openExport(requestedScope = "canvas") {
  if (exporting) return;
  scope = requestedScope;
  $("#exportMask").hidden = false;
  $("#exportScope").value = scope;
  refreshExport();
}

function refreshExport() {
  const target = scope === "canvas" ? canvasTarget() : exportTarget();
  $("#exportSub").textContent = target?.label ?? "";
  $("#exportOut").textContent = target ? "选择一种格式开始导出" : "没有可导出的图层";
  const list = $("#exportList");
  list.replaceChildren();
  if (!target) return;
  if (target.layer?.options?.swordAppearance) $("#exportOut").textContent = "贴图剑体可用 Godot（烘焙帧）或其他图像格式导出";
  const views = exportViews(target.layers);
  const anySound = views.some(view => view.audio);
  const hasSound = target.layers.length === 1 ? anySound
    : views.length === target.layers.length && !!compositionImageAudio(views, compositionClock(views));
  if (anySound && !hasSound) $("#exportOut").textContent = "如需带上音效，请选择「导出选中图层」。";
  for (const it of formatsFor(target)) {
    const animatedImage = ["gif", "webp"].includes(it.kind);
    const audioHint = !hasSound || isGodotCode(it.kind) ? "" : animatedImage ? " · 动图无声，WAV 可在图层音效单独下载" : " · 含当前 WAV 和音效时序";
    const b = el("button", "export-item", `<span class="k">${it.k}</span><span class="t">${it.t}</span><span class="s">${it.s}${audioHint}</span>`);
    b.dataset.kind = it.kind;
    if (animatedImage && !S.cap.ffmpeg) {
      b.disabled = true;
      b.title = "请先安装 FFmpeg 后重启工坊";
    }
    list.append(b);
  }
}

export function visibleLayers() {
  return S.project.layers.filter((l) => l.visible !== false && !isMount(l));
}

function canvasTarget() {
  const layers = visibleLayers();
  return layers.length ? { layers, label: `${layers.length} 个可见图层`, name: S.project.name } : null;
}

/** 选中的挂载层随对应载体一起导出。 */
function exportTarget() {
  const selected = active();
  const l = isMount(selected) ? layerById(selected.targetId) : selected;
  if (!l) return null;
  if (l.type === "image") {
    const project = buildProject(l);
    if (l.loop === false) project.loop = false;
    const count = project.effects.length;
    return {
      label: `${l.name}${count ? `（含 ${count} 个特效）` : ""}`,
      project: count ? project : { ...project, effects: [{ kind: "layerfx", fxId: "glow", params: { intensity: 0 } }] },
      raw: !count, layer: l, layers: [l], name: l.name,
    };
  }
  const count = renderableMounts(l).length;
  return {
    label: `${l.name}${count ? `（含 ${count} 个特效）` : ""}`,
    project: { presetId: l.presetId, options: l.options },
    layer: l, layers: [l], name: l.name, usePreview: !!count,
  };
}

/**
 * 把工程画布窗口换算到「导出目标自己那一帧的坐标系」。
 * 按图层在画布中的绘制位置换算裁剪原点。
 * 返回 null 表示画布与该目标完全一致，不需要额外裁剪。
 */
function canvasFor(layer) {
  const cv = canvasOf();
  const base = S.project.base || cv;
  const v = viewOf(layer);
  const cell = v?.cell || { w: base.w, h: base.h };
  const { x, y } = placeFrame(cell, base, cv, layer.position);
  const ox = -x, oy = -y;
  if (ox === 0 && oy === 0 && cv.w === cell.w && cv.h === cell.h) return null;
  return { w: cv.w, h: cv.h, ox, oy };
}

async function runExport(kind) {
  if (exporting) return;
  const target = scope === "canvas" ? canvasTarget() : exportTarget();
  if (!target || !formatsFor(target).some((item) => item.kind === kind)) return;
  const broken = target.layers.find((l) => l.error);
  if (broken) return toast(`「${broken.name}」渲染失败，请修正后导出`, "err");
  if (target.layers.some((l) => l.pending || !viewOf(l))) return toast("请等画布预览更新后再导出");
  const imageWithAudio = target.layer?.type === "image" && viewOf(target.layer)?.audio;
  if (!target.layer || target.usePreview || ((target.raw || imageWithAudio) && !isGodotCode(kind))) {
    const cv = canvasOf();
    const views = exportViews(target.layers);
    target.project = { composition: planComposition(views, S.project.base || cv, cv) };
  } else {
    const crop = canvasFor(target.layer);
    if (crop) target.project.canvas = crop;
  }
  const out = $("#exportOut");
  out.innerHTML = "导出中…";
  exporting = true;
  $("#exportScope").disabled = true;
  busy(true);
  try {
    const res = await api.export(kind, target.project, safeName(target.name));
    const sizeKb = res.bytes ? (res.bytes / 1024).toFixed(1) + " KB" : "";
    const sizeTxt = res.canvas
      ? `${res.canvas.w}×${res.canvas.h} · 已按画布裁剪`
      : (res.meta ? `${res.meta.frameW}×${res.meta.frameH}` : "");
    out.innerHTML = `
      <div>✔ 已生成 <b>${res.files.length}</b> 个文件 ${sizeKb ? "· " + sizeKb : ""} · 耗时 ${res.exportMs}ms</div>
      ${sizeTxt ? `<div style="margin-top:4px;font-size:11.5px;color:#8b95a7">${sizeTxt}</div>` : ""}
      ${res.note ? `<div style="margin-top:4px;font-size:11.5px;color:#f5a623">${res.note}</div>` : ""}
      <div style="margin-top:6px"><a href="${res.zip}" download>⤓ 点击下载 ${decodeURIComponent(res.zip.split("/").pop())}</a></div>
      <div style="margin-top:8px;font-size:11px;color:#5c6678">文件已存到 tools/game-workshop/projects/ 目录</div>`;
    if (kind === "webp" || kind === "gif") {
      out.innerHTML += `<div style="margin-top:8px"><img src="${res.zip}" style="max-width:100%;border:1px solid #1e2532;border-radius:6px"></div>`;
    }
  } catch (e) {
    const msg = el("span", "err");
    msg.textContent = `✖ 导出失败：${String(e.message || e).slice(0, 200)}`;
    out.replaceChildren(msg);
    console.error(e);
  } finally {
    exporting = false;
    $("#exportScope").disabled = false;
    busy(false);
  }
}

function safeName(s) {
  return String(s || "vfx").replace(/[^\w\u4e00-\u9fa5-]/g, "_").slice(0, 30);
}

function exportViews(layers) {
  return layers.flatMap(layer => {
    const view = viewOf(layer);
    if (!view) return [];
    return [{ ...view, position: layer.position, ...(layer.type === "image" && layer.loop === false ? { loop: false } : {}) }];
  });
}

/* ---------------- 烘焙成普通图层 ---------------- */
export async function bakeLayer(layer) {
  const v = viewOf(layer, { uncomposed: true });
  if (!v || layer.pending || layer.error) return toast("请等预览生成成功后再烘焙", "err");
  const project = S.project;
  const preview = layer.render;
  busy(true);
  try {
    const frames = await sliceFrames(v);
    const res = await api.uploadAsset(layer.name + "-烘焙", frames);
    if (S.project !== project || layerById(layer.id) !== layer || layer.pending || layer.render !== preview) return;
    // 原地转换：保留图层 id 与名字，把特效层变成普通图片层
    const name = layer.name.replace(/（烘焙）$/, "");
    layer.type = "image";
    layer.name = name;
    layer.assetId = res.id;
    layer.srcFrames = res.frames.map((f) => ({ path: f.path, url: "/" + f.path, w: f.w, h: f.h, duration: f.duration }));
    layer.composite = null;
    delete layer.presetId;
    delete layer.options;
    delete layer.render;
    delete layer.renderSignature;
    delete layer.error;
    S.project.activeId = layer.id;
    S.frame = 0;
    bus.emit("project:changed");
    if (mountsOf(layer.id).length) scheduleRender(layer, 0);
    toast(`已转为普通图层（${frames.length} 帧）`, "ok");
  } catch (e) {
    toast("转换失败：" + String(e.message || e).slice(0, 120), "err");
  } finally {
    busy(false);
  }
}

/** 把挂载特效的合成结果写回载体帧，并移除这个特效 */
export async function mergeMount(mount) {
  const carrier = layerById(mount.targetId);
  if (carrier?.type !== "image") return;
  if (!carrier?.composite || carrier.pending || carrier.error) return toast("合成还没完成，稍等一下再合并", "err");
  if (renderableMounts(carrier)[0] !== mount) return toast("为保留叠加顺序，请先合并或隐藏更早生效的特效", "err");
  const project = S.project;
  const preview = carrier.composite;
  busy(true);
  try {
    const merged = await api.apply(buildProject(carrier, [mount]));
    const frames = await sliceFrames({ frames: merged.frames, url: merged.url });
    const res = await api.uploadAsset(carrier.name + "-合并", frames);
    if (S.project !== project || layerById(carrier.id) !== carrier || layerById(mount.id) !== mount
      || carrier.pending || carrier.composite !== preview || renderableMounts(carrier)[0] !== mount) return;
    carrier.assetId = res.id;
    carrier.srcFrames = res.frames.map((f) => ({ path: f.path, url: "/" + f.path, w: f.w, h: f.h, duration: f.duration }));
    carrier.composite = null;
    const i = S.project.layers.findIndex((x) => x.id === mount.id);
    if (i >= 0) S.project.layers.splice(i, 1);
    S.project.activeId = carrier.id;
    bus.emit("project:changed");
    scheduleRender(carrier, 0);
    toast(`已合并进「${carrier.name}」`, "ok");
  } catch (e) {
    toast("合并失败：" + String(e.message || e).slice(0, 120), "err");
  } finally {
    busy(false);
  }
}

/** 把图集里的每一帧裁出来，返回上传用的 dataUrl 列表 */
async function sliceFrames(v) {
  const out = [];
  for (let i = 0; i < v.frames.length; i++) {
    const f = v.frames[i];
    const img = await loadImage(f.url || v.url);
    const c = document.createElement("canvas");
    c.width = f.w; c.height = f.h;
    const cx = c.getContext("2d");
    cx.imageSmoothingEnabled = false;
    cx.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    out.push({ dataUrl: c.toDataURL("image/png"), duration: f.duration });
  }
  return out;
}
