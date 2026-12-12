/* 入口：加载数据、绑定事件、编排各模块 */
import { S, $, el, bus, toast, busy, TABS, active, layerById, mountsOf, isMount } from "./state.js";
import { api } from "./api.js";
import { doRender, renderCarrier, scheduleRender } from "./render.js";
import { drawStage, fitZoom, setZoom, initLayerPositionDrag, initTrailHandles, initStageKeys, primeImages, layoutTrailHandles } from "./stage.js";
import { renderInspector, refreshGeneratedStatus, refreshLayerPosition, refreshEffectRange } from "./inspector.js";
import { refreshAudioPanel } from "./audio-panel.js";
import { renderLayers } from "./layers.js";
import { layoutTimeline, markCells, initTimeline, stopPlay } from "./timeline.js";
import { initPicker, openPicker, addLayer } from "./picker.js";
import { initSavePreset } from "./save-preset.js";
import { initImport, openImport } from "./importer.js";
import { initSpritePixels } from "./sprite-tool.js";
import { initExporter, openExport, bakeLayer, mergeMount } from "./exporter.js";
import { initProject } from "./project.js";
import { initWorkLibrary, openWorks } from "./work-library.js";
import { canvasOf, setCanvas, setAspect, resetCanvas, trimToContent, centerSquare, overflowLayers } from "./canvasmodel.js";

/* ---------------- 页签 ---------------- */
function renderTabs() {
  const nav = $("#tabs");
  nav.innerHTML = "";
  for (const tb of TABS) {
    const b = el("button", "tab" + (S.tab === tb.key ? " active" : ""), `<span class="ico" aria-hidden="true">${tb.icon}</span>${tb.label}`);
    b.onclick = () => {
      S.tab = tb.key;
      renderTabs();
      if (tb.key === "glow") { openPicker("glow"); return; }
      openPicker(tb.key);
    };
    nav.append(b);
  }
}

/* ---------------- 背景色板 ---------------- */
const BGS = [
  ["checker", "透明格子"], ["light", "浅灰"], ["gray", "灰色"], ["dark", "深色"], ["black", "黑色"],
];
function renderBg() {
  const box = $("#bgSwatches");
  box.innerHTML = "";
  for (const [k, title] of BGS) {
    const b = el("button", "bg-sw" + (S.stageBg === k ? " on" : ""));
    b.dataset.bg = k;
    b.title = title;
    b.onclick = () => { S.stageBg = k; renderBg(); drawStage(); };
    box.append(b);
  }
}

/* ---------------- 画布尺寸菜单 ---------------- */
const RATIOS = [["1:1", 1], ["4:3", 4 / 3], ["16:9", 16 / 9], ["3:2", 3 / 2]];

async function withBusy(fn) {
  busy(true);
  try { await fn(); } catch (e) { toast(String(e.message || e).slice(0, 120), "err"); }
  finally { busy(false); }
}

function toggleCanvasMenu() {
  const m = $("#canvasMenu");
  if (!m.hidden) { m.hidden = true; return; }
  renderCanvasMenu();
  const r = $("#btn-canvas-menu").getBoundingClientRect();
  m.style.left = Math.round(r.left) + "px";
  m.style.top = Math.round(r.bottom + 6) + "px";
  m.hidden = false;
}

function renderCanvasMenu() {
  const m = $("#canvasMenu");
  const cv = canvasOf();
  const base = S.project.base;
  m.innerHTML = "";

  m.append(el("div", "cm-head", `<b>画布尺寸</b><span>原始 ${base.w}×${base.h}</span>`));

  // 有图层比画布大：明确说清"会被裁掉"，并给一键放大
  const ov = overflowLayers();
  if (ov.length) {
    const warn = el("div", "cm-warn");
    warn.append(
      el("b", null, `有 ${ov.length} 个图层超出画布`),
      el("span", null, `${ov.map((x) => `${x.name} ${x.w}×${x.h}`).join("、")} 超出 ${ov[0].cw}×${ov[0].ch} 的部分导出时会被裁掉。`),
    );
    const fit = el("button", null, "贴合内容");
    fit.onclick = async (e) => {
      e.stopPropagation();
      m.hidden = true;
      await withBusy(async () => { await trimToContent(); drawStage(); });
    };
    warn.append(fit);
    m.append(warn);
  }

  const size = el("div", "cm-size");
  const wi = el("input"); wi.type = "number"; wi.min = 1; wi.max = 8192; wi.value = cv.w;
  const hi = el("input"); hi.type = "number"; hi.min = 1; hi.max = 8192; hi.value = cv.h;
  const apply = el("button", null, "应用");
  const doApply = () => {
    const w = Math.round(+wi.value), h = Math.round(+hi.value);
    if (!(w > 0 && h > 0)) return toast("宽高要大于 0", "err");
    const cx = cv.ox + cv.w / 2, cy = cv.oy + cv.h / 2;
    setCanvas(w, h, Math.round(cx - w / 2), Math.round(cy - h / 2));
    drawStage();
    renderCanvasMenu();
  };
  apply.onclick = (e) => { e.stopPropagation(); doApply(); };
  for (const inp of [wi, hi]) inp.onkeydown = (e) => { if (e.key === "Enter") { e.stopPropagation(); doApply(); } };
  size.append(wi, el("span", "x", "×"), hi, apply);
  m.append(size);

  const ratios = el("div", "cm-ratios");
  for (const [label, r] of RATIOS) {
    const b = el("button", null, label);
    b.onclick = (e) => { e.stopPropagation(); setAspect(r); drawStage(); renderCanvasMenu(); };
    ratios.append(b);
  }
  m.append(ratios, el("hr"));

  const item = (title, sub, fn) => {
    const b = el("button", null, `<span class="dd-t">${title}</span><span class="dd-s">${sub}</span>`);
    b.onclick = async (e) => {
      e.stopPropagation();
      m.hidden = true;
      await fn();
    };
    return b;
  };
  m.append(
    item("贴合内容", "画布裁到所有可见像素的包围盒", () => withBusy(async () => { await trimToContent(); drawStage(); })),
    item("居中裁成正方形", "以内容中心取正方形，游戏引擎常用", () => withBusy(async () => { await centerSquare(); drawStage(); })),
    item(`还原画布（${base.w}×${base.h}）`, "回到导入时的原始画布", async () => { resetCanvas(); drawStage(); toast(`画布还原为 ${base.w}×${base.h}`); }),
  );
  m.append(el("div", "cm-info", `裁剪原点 ${cv.ox}, ${cv.oy} · 当前 ${cv.w}×${cv.h}`));
}

/* ---------------- 图层操作 ---------------- */
function deleteLayer(layer) {
  const carrier = isMount(layer) ? layerById(layer.targetId) : null;
  const mounts = mountsOf(layer.id);
  const ids = new Set([layer.id, ...mounts.map((m) => m.id)]);
  S.project.layers = S.project.layers.filter((l) => !ids.has(l.id));
  if (ids.has(S.project.activeId)) S.project.activeId = S.project.layers[S.project.layers.length - 1]?.id || null;
  S.frame = 0;
  bus.emit("project:changed");
  if (carrier) scheduleRender(carrier, 0);
}

/* ---------------- 全量刷新 ---------------- */
let refreshTimer = null;
function refreshAll(soft) {
  renderLayers();
  if (!soft) renderInspector();
  layoutTimeline();
  drawStage();
}

/* ---------------- 启动 ---------------- */
async function init() {
  const [catalog, palettes, i18n, runtime, mountNames, labels, sword, paramValid, cap, swordSprites] = await Promise.all([
    api.catalog(), api.palettes(), api.i18n(),
    fetch("/data/runtime.json").then((r) => r.json()),
    fetch("/data/mount-names.json").then((r) => r.json()),
    fetch("/data/labels-zh.json").then((r) => r.json()),
    fetch("/data/sword.json").then((r) => r.json()),
    fetch("/data/param-valid.json").then((r) => r.json()).catch(() => ({})),
    api.capabilities(),
    api.listSwordAppearances().catch(() => []),
  ]);
  S.catalog = catalog;
  S.palettes = palettes;
  S.i18n = i18n;
  S.runtime = runtime;
  S.mountNames = mountNames;
  S.labels = labels;
  S.sword = sword;
  S.swordSprites = swordSprites;
  S.paramValid = paramValid;
  S.cap = cap;

  $("#projName").textContent = S.project.name;
  renderTabs();
  renderBg();
  initTimeline();
  initPicker();
  initSavePreset();
  initImport();
  initSpritePixels();
  initExporter();
  initProject();
  initWorkLibrary();
  initLayerPositionDrag();
  initTrailHandles();
  initStageKeys();

  /* 画布工具 */
  $("#btn-zoom-in").onclick = () => setZoom(S.zoom + 1);
  $("#btn-zoom-out").onclick = () => setZoom(S.zoom - 1);
  $("#btn-fit").onclick = fitZoom;
  $("#btn-trim").onclick = () => withBusy(async () => { await trimToContent(); drawStage(); });
  $("#btn-center").onclick = () => withBusy(async () => { await centerSquare(); drawStage(); });
  $("#btn-restore-canvas").onclick = () => {
    const b = resetCanvas();
    drawStage();
    toast(`画布还原为 ${b.w}×${b.h}`);
  };
  $("#btn-canvas-menu").onclick = (e) => { e.stopPropagation(); toggleCanvasMenu(); };
  $("#btn-import-2") && ($("#btn-import-2").onclick = () => bus.emit("import:open"));

  /* 事件总线 */
  bus.on("import:open", openImport);

  /* 点空白处收起画布菜单 */
  $("#canvasMenu").addEventListener("click", (e) => e.stopPropagation());
  document.addEventListener("click", () => { const m = $("#canvasMenu"); if (m && !m.hidden) m.hidden = true; });

  bus.on("project:changed", () => {
    renderLayers(); renderInspector(); layoutTimeline(); drawStage();
    primeImages().then(() => drawStage());
  });

  bus.on("project:restoring", stopPlay);
  bus.on("project:restored", () => {
    refreshAll();
    primeImages().then(() => { if (S.autoFit) fitZoom(); else drawStage(); });
  });

  bus.on("layer:selected", () => {
    renderInspector(); layoutTimeline();
    if (S.autoFit) fitZoom(); else drawStage();
  });

  bus.on("layer:rendered", (l) => {
    // 只更新列表/帧条/画布，不重建属性面板（避免打断滑杆拖动）
    renderLayers();
    refreshGeneratedStatus(l);
    if (l.type === "image") refreshAudioPanel(l);
    refreshEffectRange(l);
    layoutTimeline();
    primeImages().then(() => {
      if (S.autoFit) fitZoom(); else drawStage();
    });
  });

  bus.on("layer:pending", (l) => {
    renderLayers();
    refreshGeneratedStatus(l);
    if (l.type === "image") refreshAudioPanel(l);
  });
  bus.on("layer:position", refreshLayerPosition);

  bus.on("layer:delete", (l) => deleteLayer(l));
  bus.on("layer:bake", (l) => bakeLayer(l));
  bus.on("layer:merge", (l) => mergeMount(l));
  bus.on("layer:needRender", (l) => doRender(l));

  bus.on("frame:changed", () => {
    markCells();
    drawStage();
    layoutTrailHandles();
    if (active()?.type === "trail") renderInspector();
  });

  bus.on("play:toggle", () => $("#btn-play").click());

  bus.on("trail:committed", () => {
    if (active()?.type === "trail") renderInspector();
  });

  /* 尺寸变化 */
  window.addEventListener("resize", () => {
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => { drawStage(); }, 120);
  });

  /* 拖拽导入 */
  document.addEventListener("dragover", (e) => e.preventDefault());
  document.addEventListener("drop", (e) => {
    e.preventDefault();
    if (e.dataTransfer?.files?.length) {
      $("#importMask").hidden = false;
      const dt = new DataTransfer();
      for (const f of e.dataTransfer.files) dt.items.add(f);
      const inp = $("#fileInput");
      inp.files = dt.files;
      inp.dispatchEvent(new Event("change"));
    }
  });

  /* QA 入口 */
  const qs = new URLSearchParams(location.search);
  if (qs.get("demo")) {
    const p = S.catalog.find((x) => x.id === qs.get("demo"));
    if (p) addLayer(p);
  }
  if (qs.get("picker")) openPicker(qs.get("picker"));

  drawStage();
  if (qs.get("demo")) setTimeout(() => fitZoom(), 600);
  window.__VF = { S, bus, openExport, openWorks, renderInspector, drawStage, scheduleRender, renderCarrier };
  if (location.hash === "#works") openWorks();
}

init().catch((e) => {
  console.error(e);
  document.body.innerHTML = `<pre style="color:#f88;padding:24px;font:13px/1.6 monospace">初始化失败：${e.message}\n\n${e.stack || ""}</pre>`;
});
