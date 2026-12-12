/* 作品库只显示本机保存的工程，不维护第二份存档。 */
import { initStorage, showVersions } from "./storage-ui.js";
import { S, $, el, toast, isStandalone } from "./state.js";
import { api } from "./api.js";
import { readWorks } from "./work-source.js";
import { showWorkPreview } from "./work-preview.js";
import { copyWork, openWorkDocument } from "./project.js";

let entries = [];
let revision = 0;
const collator = new Intl.Collator("zh-CN", { numeric: true });

function reusableLayer(doc, catalog) {
  if (doc.layers.length !== 1) return null;
  const layer = doc.layers[0];
  if (!layer || layer.visible === false || layer.targetId) return null;
  if (layer.type === "image" && layer.assetId && Array.isArray(layer.srcFrames) && layer.srcFrames.length) return layer;
  if (isStandalone(layer) && catalog.has(layer.presetId)) return layer;
  return null;
}

function collectWorks(saved) {
  const catalog = new Map(S.catalog.map((p) => [p.id, p]));
  const works = saved.map(({ file, doc, revision, originalId }) => {
    const name = (typeof doc.name === "string" && doc.name.trim()) || file.replace(/\.json$/i, "");
    const copy = reusableLayer(doc, catalog);
    const preset = catalog.get(copy?.presetId);
    const animation = copy?.type === "image";
    return {
      name, file, revision, originalId, doc: { ...doc, name }, copy,
      kind: animation ? "动画素材" : copy ? "独立特效" : "工程",
      info: animation ? `${copy.srcFrames.length} 帧 · 保留原动画时长` : copy ? "保留保存时的参数"
        : doc.layers.length ? `${doc.layers.length} 个图层 · 打开后继续编辑` : "空画布",
      aliases: [file, copy?.name, preset?.nameZh, preset?.nameEn, preset?.id],
      savedAt: Date.parse(doc.savedAt) || 0,
    };
  });
  works.sort((a, b) => b.savedAt - a.savedAt || collator.compare(a.name, b.name));
  return works;
}

function closeWorks() {
  revision++;
  const mask = $("#workMask");
  mask.hidden = true;
  $("#btn-works").focus();
  if (location.hash === "#works") history.replaceState(history.state, "", location.pathname + location.search);
}

function renderWorks() {
  const query = $("#workSearch").value.trim().toLowerCase();
  const shown = entries.filter((work) => [work.name, ...work.aliases]
    .some((s) => typeof s === "string" && s.toLowerCase().includes(query)));
  $("#workCount").textContent = query ? `${shown.length} / ${entries.length}` : `${entries.length} 件作品`;
  const box = $("#workList");
  box.replaceChildren();
  if (!shown.length) box.append(el("div", "empty-hint", query ? "没有匹配的作品" : "还没有可用作品"));

  for (const work of shown) {
    const card = el("article", "work-card");
    const head = el("div", "work-heading");
    const badge = el("div", "work-mark");
    badge.setAttribute("aria-hidden", "true");
    showWorkPreview(badge,work,card,true);
    const title = el("h3", "work-name");
    title.textContent = work.name;
    title.title = work.name;
    const info = el("p", "work-info");
    info.textContent = `${work.kind} · ${work.info}`;
    const meta = el("div", "work-meta");
    meta.append(title, info);
    head.append(badge, meta);
    if (work.file) {
      const remove = el("button", "work-remove", "删除");
      remove.type = "button";
      remove.setAttribute("aria-label", `删除作品「${work.name}」`);
      remove.onclick = async () => {
        if (!window.confirm(`删除已保存的「${work.name}」？`)) return;
        remove.disabled = true;
        try {
          await api.deleteProject(work.file,work.revision);
          if (!$("#workMask").hidden) await refreshWorks();
        } catch (e) {
          remove.disabled = false;
          toast("删除失败：" + e.message, "err");
        }
      };
      head.append(remove);
    }
    const actions = el("div", "work-actions");
    const open = el("button", work.copy ? "ghost" : "primary", "打开编辑");
    open.onclick = () => { if (openWorkDocument(work.doc,work)) closeWorks(); };
    const versions = el("button","ghost","历史");
    versions.onclick = () => showVersions(work,closeWorks);
    actions.append(versions,open);
    if (work.doc.layers.length) {
      const add = el("button", "primary", "添加到当前工程");
      add.onclick = () => { if (copyWork(work.doc)) closeWorks(); };
      actions.append(add);
    }
    card.append(head, actions);
    box.append(card);
  }
}

async function refreshWorks() {
  const version = ++revision;
  const status = $("#workStatus");
  const list = $("#workList");
  $("#workCount").textContent = "";
  $("#workSearch").disabled = true;
  status.textContent = "正在读取作品…";
  list.replaceChildren();
  let saved = [], warning = "";
  try {
    const result = await readWorks();
    saved = result.saved;
    if (result.failed) warning = `有 ${result.failed} 份工程无法读取。`;
  } catch {
    warning = "暂时无法读取已保存的工程。重新打开作品库可重试。";
  }
  if (version !== revision) return;
  entries = collectWorks(saved);
  status.textContent = warning;
  $("#workSearch").disabled = false;
  renderWorks();
}

export function openWorks() {
  $("#workMask").hidden = false;
  $("#workSearch").value = "";
  $("#workClose").focus();
  return refreshWorks();
}

export function initWorkLibrary() {
  initStorage(closeWorks);
  $("#btn-works").onclick = openWorks;
  $("#btn-works").disabled = false;
  $("#workClose").onclick = closeWorks;
  $("#workSearch").oninput = renderWorks;
  $("#workMask").onclick = (e) => { if (e.target === e.currentTarget) closeWorks(); };
  document.addEventListener("keydown", (e) => {
    if (!$("#workDialog").open && e.key === "Escape" && !$("#workMask").hidden) {
      e.preventDefault();
      closeWorks();
    }
  });
}
