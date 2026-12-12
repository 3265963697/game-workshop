/* Project persistence, reversible edits and a browser-local draft. */
import { S, $, uid, toast, bus, isStandalone, isMount } from "./state.js";
import { readWorks } from "./work-source.js";
import { api } from "./api.js";
import { createHistory, projectSignature, projectSnapshot } from "./history.js";

const draftKey = "game-workshop-draft-v1";
const legacyDraftKey = "meowa-workshop-draft-v1";
const history = createHistory(projectSnapshot(S.project));
let source;
let draftTimer, offeredDraft, saving = false;

export const serialize = () => ({ ...projectSnapshot(S.project), savedAt: new Date().toISOString() });

function reflect() {
  $("#projName").textContent = S.project.name + (history.dirty ? " •" : "");
  $("#projName").title = history.dirty ? "有未保存的修改" : S.project.name;
  $("#btn-undo").disabled = !history.canUndo;
  $("#btn-redo").disabled = !history.canRedo;
}

function hideOffer() {
  offeredDraft = null;
  $("#draftNotice").hidden = true;
}

function readDraft(key) {
  try {
    const draft = JSON.parse(localStorage.getItem(key));
    if (Array.isArray(draft?.project?.layers) && typeof draft.saved === "string") return draft;
  } catch {}
  return null;
}

function loadDraft() {
  const current = readDraft(draftKey);
  if (current) return current;
  const legacy = readDraft(legacyDraftKey);
  if (!legacy) return null;

  let project;
  try { project = projectSnapshot(legacy.project); } catch { return null; }
  let saved = legacy.saved;
  try { saved = projectSignature(projectSnapshot(JSON.parse(saved))); } catch {}
  const migrated = { project, saved };
  try {
    localStorage.setItem(draftKey, JSON.stringify(migrated));
    localStorage.removeItem(legacyDraftKey);
  } catch {}
  return migrated;
}

function flushDraft() {
  clearTimeout(draftTimer);
  try {
    if (history.dirty) localStorage.setItem(draftKey, JSON.stringify({ project: projectSnapshot(S.project), saved: history.saved }));
    else localStorage.removeItem(draftKey);
    localStorage.removeItem(legacyDraftKey);
  } catch (e) {
    if (!flushDraft.warned) {
      flushDraft.warned = true;
      toast("无法写入本地草稿，请手动保存工程", "err");
    }
  }
}

function updateDraft() {
  clearTimeout(draftTimer);
  draftTimer = setTimeout(flushDraft, 300);
}

function record(key) {
  if (!history.record(projectSnapshot(S.project), key)) return;
  hideOffer();
  reflect();
  updateDraft();
}

function mountSignature(doc, id) {
  return JSON.stringify(doc.layers.filter((l) => isMount(l) && l.targetId === id && l.visible !== false));
}

function restore(doc, reuse = false) {
  const previous = projectSnapshot(S.project);
  const oldDocs = new Map(previous.layers.map((l) => [l.id, l]));
  const oldLayers = new Map(S.project.layers.map((l) => [l.id, l]));
  const fresh = structuredClone(doc);
  const rerender = [];
  const layers = fresh.layers.map((descriptor) => {
    const prior = oldDocs.get(descriptor.id);
    if (reuse && prior && JSON.stringify({ ...prior, position: undefined }) === JSON.stringify({ ...descriptor, position: undefined })
      && (isMount(descriptor) || mountSignature(previous, descriptor.id) === mountSignature(doc, descriptor.id))) {
      const layer = oldLayers.get(descriptor.id);
      layer.position = descriptor.position;
      return layer;
    }
    if (descriptor.type === "image" || isStandalone(descriptor)) rerender.push(descriptor);
    return descriptor;
  });
  bus.emit("project:restoring");
  S.project = {
    name: fresh.name || "未命名工程", layers,
    activeId: layers.some((l) => l.id === fresh.activeId) ? fresh.activeId : layers[0]?.id ?? null,
    canvas: fresh.canvas || undefined, base: fresh.base || undefined,
  };
  S.frame = 0;
  S.selection = new Set();
  S.selAnchor = 0;
  S.trailEdit = false;
  reflect();
  bus.emit("project:restored");
  for (const layer of rerender) bus.emit("layer:needRender", layer);
}

function step(direction) {
  const doc = history[direction]();
  if (!doc) return;
  restore(doc, true);
  updateDraft();
}

export function initProject() {
  $("#btn-save").onclick = openSave;
  $("#btn-save").disabled = false;
  $("#btn-undo").onclick = () => step("undo");
  $("#btn-redo").onclick = () => step("redo");
  $("#projectClose").onclick = () => ($("#projectMask").hidden = true);
  $("#projectMask").onclick = (e) => { if (e.target.id === "projectMask") $("#projectMask").hidden = true; };
  $("#projSave").onclick = () => saveCurrent(false);
  $("#projCopy").onclick = () => saveCurrent(true);

  bus.on("project:changed", () => record());
  bus.on("project:edited", () => record());
  const inspector = $("#inspector");
  for (const type of ["click", "input", "change"]) {
    inspector.addEventListener(type, (e) => {
      if (type === "click" && !e.target.closest("button")) return;
      record(e.target.matches('input[type="range"], input[type="color"]') ? e.target : null);
    });
  }
  window.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.target.closest?.("input:not([type=range]), textarea, [contenteditable=true]")) return;
    const key = e.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    e.preventDefault();
    step(key === "y" || e.shiftKey ? "redo" : "undo");
  });
  window.addEventListener("beforeunload", (e) => {
    if (!history.dirty) return;
    flushDraft();
    e.preventDefault();
    e.returnValue = true;
  });
  window.addEventListener("pagehide", () => { if (history.dirty) flushDraft(); });

  offeredDraft = loadDraft();
  if (offeredDraft) {
    $("#draftNoticeText").textContent = `发现「${offeredDraft.project.name || "未命名工程"}」的未保存草稿`;
    $("#draftNotice").hidden = false;
  }
  $("#draftRestore").onclick = () => {
    if (!offeredDraft) return;
    const { project, saved } = offeredDraft;
    hideOffer();
    history.reset(project, saved);
    restore(project);
    reflect();
    toast("已恢复本地草稿");
  };
  $("#draftDiscard").onclick = () => { hideOffer(); flushDraft(); };
  reflect();
}

function openSave() {
  $("#projectMask").hidden = false;
  const input = $("#projInput");
  input.value = S.project.name === "未命名工程" ? "" : S.project.name;
  input.focus();
}

async function saveCurrent(copy) {
  const name = $("#projInput").value.trim();
  if (!name) return toast("请输入工程名", "err");
  if (saving) return;
  saving = true;
  $("#projSave").disabled = true;
  const project = S.project;
  $("#projCopy").disabled = true;
  try {
    const same = source?.name === name;
    const info = await api.projectInfo(same ? source.file : name + ".json");
    if (copy && info.doc) return toast("该名称已存在，请输入新的作品名", "err");
    if (!info.file) return toast("请重启工坊服务后再保存", "err");
    if (same && source.revision !== info.revision) return toast("作品已被更新或删除，请另存为新名称", "err");
    if (info.doc && !confirm("覆盖「" + info.doc.name + "」？当前存档会保留在历史版本中。")) return;
    const doc = { ...serialize(), name };
    const projectId = info.doc?.projectId || crypto.randomUUID();
    const originalId = info.doc ? (same && source.originalId || info.doc.originalId ||
      (await readWorks()).saved.find(w=>w.file===info.file)?.originalId) : "vfxgen/work-" + projectId;
    const result = await api.saveProject(info.file, { ...doc, projectId, originalId },info.revision);
    const { savedAt, ...snapshot } = doc;
    if (S.project === project) {
      source = { ...result, name, originalId };
      project.name = name;
      record();
      history.markSaved(snapshot);
      hideOffer();
      reflect();
      flushDraft();
    }
    $("#projectMask").hidden = true;
    toast(`「${name}」已保存到我的作品`, "ok");
  } catch (e) {
    toast("保存失败：" + String(e.message || e).slice(0, 120), "err");
  } finally {
    saving = false;
    $("#projCopy").disabled = false;
    $("#projSave").disabled = false;
  }
}

export const currentSnapshot = () => history.current;
export function confirmProjectSwitch() {
  return !history.dirty || window.confirm("当前工程有未保存的修改。放弃修改并打开所选作品？");
}

export function openWorkDocument(data, origin, recovered = false, approvedSnapshot) {
  if (saving) { toast("请等保存完成后再打开其他作品"); return false; }
  if (approvedSnapshot !== history.current && !confirmProjectSwitch()) return false;
  const doc = projectSnapshot(data);
  source = origin;
  history.reset(doc, recovered ? "" : undefined);
  if (!offeredDraft) flushDraft();
  restore(doc);
  if (recovered) updateDraft();
  toast(`已打开「${S.project.name}」`, "ok");
  return true;
}

export function copyWork(doc) {
  if (saving) { toast("请等保存完成后再添加作品"); return false; }
  const {layers} = projectSnapshot(doc);
  const ids = new Map(layers.map(l=>[l.id, uid(l.type === "image" ? "C" : isMount(l) ? "M" : "F")]));
  if (!layers.length || ids.size !== layers.length || layers.some(l=>isMount(l) && !ids.has(l.targetId))) {
    toast("工程为空或缺少挂载目标，无法添加", "err");
    return false;
  }
  for (const layer of layers) {
    layer.id = ids.get(layer.id);
    if (isMount(layer)) layer.targetId = ids.get(layer.targetId);
  }
  if (!S.project.layers.length && !S.project.canvas && doc.canvas) {
    S.project.canvas = structuredClone(doc.canvas);
    S.project.base = structuredClone(doc.base);
  }
  S.project.layers.push(...layers);
  S.project.activeId = ids.get(doc.activeId) || layers[0].id;
  S.frame = S.selAnchor = 0;
  S.selection = new Set();
  S.trailEdit = false;
  bus.emit("project:changed");
  for (const layer of layers) if (!isMount(layer)) bus.emit("layer:needRender", layer);
  toast("已将「" + doc.name + "」添加到当前工程", "ok");
  return true;
}

export function addPresetWithSource(record, type) {
  if (saving) { toast("请等保存完成后再添加预设"); return false; }
  const carrier = { ...structuredClone(record.source.layer), id: uid("C"), visible: true };
  const effect = {
    id: uid("M"), type, targetId: carrier.id, presetId: record.presetId, name: record.name,
    options: structuredClone(record.source.options), visible: true,
  };
  S.project.layers.push(carrier, effect);
  S.project.activeId = effect.id;
  S.frame = 0;
  S.selection = new Set();
  S.selAnchor = 0;
  S.trailEdit = false;
  bus.emit("project:changed");
  bus.emit("layer:needRender", carrier);
  return true;
}
