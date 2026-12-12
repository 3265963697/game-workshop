/* 预设选择弹窗 + 图层创建 */
import { S, $, el, uid, toast, bus, GROUP_ZH, LAYERFX_GROUP, carriers, active, isMount } from "./state.js";
import { api } from "./api.js";
import { defaultOptions, scheduleRender, viewOf } from "./render.js";
import { loadAnimIndex, hoverPlay, playThumb } from "./animthumb.js";
import { readWorks } from "./work-source.js";
import { showWorkPreview } from "./work-preview.js";
import { showPresetThumb } from "./preset-thumb.js";
import { addPresetWithSource, copyWork } from "./project.js";
import { buildSwordShelf, currentSword, isSpriteSword, showSwordPreview, swordName, useSword } from "./sword-picker.js";
import { chooseOriginalsForCategory, createOriginalCategory, UNCATEGORIZED } from "./original-categories.js";

const PICKER_KIND = {
  vfxgen: { title: "添加工坊原创特效", kinds: ["vfxgen"], hint: "按分类浏览原创特效，选中特效后可添加到画布。" },
  pixelfx: { title: "添加特效", kinds: ["pixelfx"], hint: "从工坊提供的现成特效开始，添加后可调整参数。" },
  trail: { title: "选择刀光外观", kinds: ["trail"], hint: "刀光沿武器挥砍轨迹绘制。先选一段攻击动画，挑好外观，再到工坊里标出刀身。" },
  sword: { title: "选择飞剑", kinds: ["flying-sword"], hint: "先选剑体，再搭配飞行招式。右侧会播放组合后的效果。" },
  afterimage: { title: "选择残影外观", kinds: ["afterimage"], hint: "选一个图层，让它之前的画面留下残影。" },
  layerfx: { title: "添加图层特效", kinds: ["layerfx"], hint: "把消散、出现或变色等效果加到选中的图层。" },
  glow: { title: "发光", kinds: ["layerfx"], hint: "亮部按自身颜色发光，中心过曝更炽热。" },
};

const legacyOriginalsKey = "game-workshop-removed-originals-v1";
const legacyIds = (list) => Array.isArray(list) ? list.filter((id) => typeof id === "string" && /^vfxgen\/[a-z0-9-]{1,120}$/.test(id)) : [];
let originalVisibility = { removed: new Set(), cleared: new Set() };
let originalRequests = Promise.resolve();
let clearingOriginals = false;
const pendingDeletes = new Set();

function readLegacyOriginals() {
  try {
    const raw = localStorage.getItem(legacyOriginalsKey);
    const data = JSON.parse(raw);
    const removed = legacyIds(Array.isArray(data) ? data : data?.removed);
    const cleared = legacyIds(data?.cleared);
    if (removed.length || cleared.length) return { raw, change: { action: "migrate", removed, cleared } };
  } catch {}
  return null;
}

function requestOriginalVisibility(change) {
  const request = originalRequests.then(async () => {
    const legacy = change ? null : readLegacyOriginals();
    const update = change || legacy?.change;
    const result = await (update ? api.changeOriginalVisibility(update) : api.originalVisibility());
    if (!Array.isArray(result?.removed) || !Array.isArray(result?.cleared)) throw new Error("原创特效删除记录无效");
    originalVisibility = { removed: new Set(result.removed), cleared: new Set(result.cleared) };
    if (legacy) {
      try {
        if (localStorage.getItem(legacyOriginalsKey) === legacy.raw) localStorage.removeItem(legacyOriginalsKey);
      } catch {}
    }
  });
  originalRequests = request.catch(() => {});
  return request;
}

const browsingOriginals = () => S.picker.kind === "vfxgen" && S.picker.source === "factory";
const editableOriginals = () => browsingOriginals() && !S.picker.replace;
const canOrganizeOriginals = () => editableOriginals() && S.picker.originalsStatus === "ready" && Boolean(S.picker.categories);
const selectedCategory = (group = S.picker.group) => S.picker.categories?.categories.find(({ id }) => id === group);
const openOriginals = (picker) => S.picker === picker && !$("#pickerMask").hidden && browsingOriginals();
const categoryHints = {
  loading: "正在读取分类…",
  unsupported: "当前地址运行的是旧版工坊服务。请重新运行「启动游戏工坊.bat」打开新版。",
  error: "分类加载失败，仍可浏览和添加特效。可点击「重试分类」。",
};
const inOriginalTrash = (p) => p.kind === "vfxgen" && originalVisibility.removed.has(p.id);
const originalList = () => S.picker?.originals || S.catalog;
const originalTrash = () => originalList().filter(inOriginalTrash);
const activeOriginals = () => originalList().filter((p) => p.kind === "vfxgen" && !inOriginalTrash(p) && !originalVisibility.cleared.has(p.id));

function updatePickerSources() {
  const { source, kind } = S.picker;
  $("#pickerFactory").textContent = kind === "sword" ? "外观与招式" : kind === "vfxgen" ? "工坊原创" : "工坊特效";
  $("#pickerFactory").setAttribute("aria-pressed", String(source === "factory"));
  $("#pickerAudioReview").hidden = !browsingOriginals();
  $("#pickerPersonal").setAttribute("aria-pressed", String(source === "personal"));
  $("#pickerCreateCategory").hidden = !editableOriginals();
  $("#pickerAddToCategory").hidden = !editableOriginals() || !selectedCategory();
  $("#pickerCreateCategory").disabled = $("#pickerAddToCategory").disabled = !canOrganizeOriginals() || !!S.picker.categorySaving;
  $("#pickerRetryCategories").hidden = !browsingOriginals() || S.picker.categoryStatus !== "error";
  const removed = $("#pickerRemoved");
  const count = S.picker.originalsStatus === "ready" ? originalTrash().length : 0;
  removed.hidden = count === 0 && source !== "removed";
  removed.textContent = `已删除原创（${count}）`;
  removed.setAttribute("aria-pressed", String(source === "removed"));
  const clear = $("#pickerClearRemoved");
  clear.hidden = source !== "removed" || count === 0;
  clear.disabled = clearingOriginals;
}

export function initPicker() {
  $("#pickerClose").onclick = () => ($("#pickerMask").hidden = true);
  $("#pickerMask").onclick = (e) => { if (e.target.id === "pickerMask") $("#pickerMask").hidden = true; };
  $("#pickerSearch").oninput = () => buildPicker();
  $("#pickerFactory").onclick = () => selectSource("factory");
  $("#pickerPersonal").onclick = () => selectSource("personal");
  $("#pickerRemoved").onclick = () => selectSource("removed");
  $("#pickerClearRemoved").onclick = clearRemovedOriginals;
  $("#pickerCreateCategory").onclick = () => {
    const picker = S.picker;
    createOriginalCategory((name) => saveCategories(picker, { action: "create", name }), (data) => {
      if (!openOriginals(picker)) return;
      $("#pickerSearch").value = "";
      selectGroup(data.categories.at(-1).id);
      $("#pickerAddToCategory").focus();
    });
  };
  $("#pickerAddToCategory").onclick = () => {
    const picker = S.picker;
    const category = selectedCategory();
    const candidates = activeOriginals().flatMap((p) => {
      const group = groupOf(p);
      return group === category.id ? [] : [{ id: p.id, name: labelOf(p), keywords: searchText(p), group: groupLabel(group) }];
    });
    chooseOriginalsForCategory(category, candidates,
      (ids) => saveCategories(picker, { action: "assign", categoryId: category.id, ids }), (_, ids) => {
        if (!openOriginals(picker)) return;
        $("#pickerSearch").value = "";
        buildPicker({ refreshSelection: true });
        toast(`已将 ${ids.length} 个特效加入「${category.name}」`, "ok");
      });
  };
  $("#pickerRetryCategories").onclick = async () => {
    const picker = S.picker;
    await fetchOriginalCategories(picker);
    if (!openOriginals(picker)) return;
    const next = picker.categories && !picker.replace ? "#pickerCreateCategory" : "#pickerSearch";
    $(picker.categoryStatus === "error" ? "#pickerRetryCategories" : next).focus();
  };
  if (readLegacyOriginals()) requestOriginalVisibility().catch(() => {});
  $("#btn-new-fx").onclick = () => openPicker("pixelfx");
  $("#btn-new-fx-2") && ($("#btn-new-fx-2").onclick = () => openPicker("pixelfx"));

  // 载体行：上传 / 从画布选择
  const toImport = () => { $("#pickerMask").hidden = true; bus.emit("import:open"); };
  $("#pickerCarrierAdd").onclick = toImport;
  $("#pickerCarrierUpload").onclick = toImport;
  $("#pickerCarrierPick").onclick = () => {
    const list = $("#pickerCarrierList");
    if (!list.hidden) { list.hidden = true; return; }
    fillCarrierList();
    list.hidden = false;
  };

  bus.on("picker:open", ({ kind, replace }) => openPicker(kind, replace));
  bus.on("project:changed", () => { if (!$("#pickerMask").hidden) refreshCarrier(); });
  bus.on("layer:rendered", (layer) => {
    if (!$("#pickerMask").hidden && curCarrier() === layer) refreshCarrier();
  });
}

const attachedKinds = ["trail", "afterimage", "layerfx", "glow"];
const needsTarget = (kind) => attachedKinds.includes(kind);
const targetKind = () => S.picker?.kind === "pixelfx" ? S.picker.selectedKind : S.picker?.kind;

function selectedTarget(kind) {
  const l = active();
  return carriers(kind).find((c) => c.id === (isMount(l) ? l.targetId : l?.id)) || null;
}

function curCarrier(kind = targetKind()) {
  const list = carriers(kind);
  return list.find((c) => c.id === S.picker?.targetId) || selectedTarget(kind)
    || (list.length === 1 ? list[0] : null);
}

function fillCarrierList() {
  const list = $("#pickerCarrierList");
  list.innerHTML = "";
  const arr = carriers(targetKind());
  if (!arr.length) {
    list.append(el("div", "carrier-empty", "画布里还没有可用的图层。"));
    return;
  }
  const cur = curCarrier();
  for (const c of arr) {
    const n = viewOf(c)?.frames.length;
    const it = el("button", "side-item" + (cur && c.id === cur.id ? " on" : ""));
    it.append(
      el("span", null, document.createTextNode(c.name || "动画图层")),
      el("span", "n", n ? `${n} 帧` : "生成中"),
    );
    it.onclick = () => {
      S.picker.targetId = c.id;
      $("#pickerCarrierList").hidden = true;
      refreshCarrier();
      toast(`效果将加到「${c.name || "动画图层"}」`, "ok");
    };
    list.append(it);
  }
}

/** 刷新载体行动态部分 */
function refreshCarrier() {
  const bar = $("#pickerCarrier");
  const kind = targetKind();
  const attachToExisting = !S.picker?.selectedHasSource || carriers(kind).length > 0;
  const mount = !S.picker?.replace && needsTarget(kind) && attachToExisting;
  bar.hidden = !mount;
  $("#pickerHint").textContent = S.picker?.source === "removed"
    ? "点「恢复」可将特效放回工坊原创。已有的图层和作品仍可正常使用。"
    : S.picker?.source === "personal"
    ? "添加时使用你保存的参数，之后可以继续调整。"
    : S.picker?.originalsStatus === "error" ? "无法读取原创特效删除记录。关闭后重新打开可重试。"
    : categoryHints[S.picker?.categoryStatus] || PICKER_KIND[S.picker?.kind]?.hint || "";
  if (!mount) return;

  const c = curCarrier();
  const nameEl = $("#pickerCarrierName");
  const subEl = $("#pickerCarrierSub");
  if (c) {
    const v = viewOf(c);
    const n = v?.frames.length || 1;
    nameEl.textContent = `：${c.name || "动画图层"}${v ? `（${n} 帧）` : ""}`;
    subEl.textContent = "效果会随这个图层一起预览和导出。";
  } else {
    nameEl.textContent = "：尚未选择";
    subEl.textContent = carriers(kind).length ? "从画布选择一个图层。" : kind === "trail"
      ? "先导入一段可逐帧标记刀身的动画。" : "先添加或上传一段动画。";
  }
}

export function openPicker(kind, replace) {
  if (kind === "glow" && !replace) {
    const list = carriers(kind);
    const target = selectedTarget(kind) || (list.length === 1 ? list[0] : null);
    if (target) { addGlowLayer(undefined, target); return; }
  }
  const def = PICKER_KIND[kind];
  if (!def) return;

  // 挂载类需要载体：允许先浏览，添加时再拦（载体行里能直接上传）
  const picker = S.picker = { kind, replace, selected: null, group: "all", source: "factory" };
  if (kind === "vfxgen") picker.originalsStatus = picker.categoryStatus = "loading";
  if (kind === "sword") {
    S.picker.swordChoice = replace ? currentSword(replace.options) : S.swordSprites?.[0]?.id ?? "spirit";
    S.picker.swordTab = isSpriteSword(S.picker.swordChoice) ? "sprite" : "model";
  }
  $("#pickerMask .modal").classList.toggle("sword-picker", kind === "sword");
  $("#pickerMask .modal").classList.toggle("original-picker", kind === "vfxgen");
  $("#pickerTitle").textContent = replace ? "更换" + (PICKER_KIND[kind]?.title.replace(/^(新建|选择|添加)/, "") || "") : def.title;
  $("#pickerSearch").value = "";
  $("#pickerSearch").placeholder = kind === "pixelfx"
    ? "搜索：暗影之火 / 爆炸 / fire"
    : kind === "sword" ? "搜索飞剑特效" : kind === "vfxgen" ? "搜索原创特效" : "搜索名称或 id";
  $("#pickerCarrierList").hidden = true;
  $("#pickerMask").hidden = false;
  selectSource("factory");
  if (kind === "vfxgen") {
    fetchOriginalVisibility(picker);
    fetchOriginalCategories(picker);
  }
  loadAnimIndex(); // 预热悬停播放用的条带索引（悬停时再判断有没有）
}

async function fetchOriginalCategories(picker) {
  if (picker.categoryStatus !== "loading") {
    picker.categoryStatus = "loading";
    updatePickerSources();
    refreshCarrier();
  }
  try {
    const data = await api.originalCategories();
    if (!Array.isArray(data?.categories) || !data.assignments) throw new Error("分类数据无效");
    picker.categories = data;
    picker.categoryStatus = "ready";
  } catch (error) {
    picker.categoryStatus = error.status === 404 ? "unsupported" : "error";
  }
  if (!openOriginals(picker) || picker.originalsStatus === "loading") return;
  buildPicker({ refreshSelection: true });
  refreshCarrier();
}

async function saveCategories(picker, change) {
  const data = await api.changeOriginalCategories(change);
  picker.categories = data;
  return data;
}

async function fetchOriginalVisibility(picker) {
  try {
    const [,index] = await Promise.all([requestOriginalVisibility(),readWorks()]);
    picker.originals = picker.replace ? S.catalog : index.originals;
    if (index.failed) toast("有 " + index.failed + " 个作品读取失败", "err");
    picker.originalsStatus = "ready";
  } catch {
    picker.originalsStatus = "error";
  }
  if (S.picker === picker) refreshOriginalVisibility();
}

function refreshOriginalVisibility() {
  if (!S.picker || $("#pickerMask").hidden) return;
  if (S.picker.source === "personal") updatePickerSources();
  else if (S.picker.source === "removed" && !originalTrash().length) {
    selectSource("factory");
    $("#pickerFactory").focus();
  } else {
    buildPicker();
    refreshCarrier();
  }
}

async function selectSource(source) {
  const picker = S.picker;
  picker.source = source;
  picker.group = "all";
  picker.selected = null;
  picker.selectedKind = null;
  picker.selectedHasSource = false;
  $("#pickerGroups").scrollTop = 0;
  $("#pickerCarrierList").hidden = true;
  refreshCarrier();
  if (source !== "personal") { buildPicker(); return; }
  await fetchPersonal(picker);
}

async function fetchPersonal(picker) {
  const request = (picker.request ?? 0) + 1;
  picker.request = request;
  picker.saved = null;
  picker.error = "";
  buildPicker();
  try {
    const result = await api.listPresets();
    if (S.picker !== picker || request !== picker.request || picker.source !== "personal") return;
    if (!Array.isArray(result)) throw new Error("无法读取预设列表");
    picker.saved = result;
  } catch {
    if (S.picker !== picker || request !== picker.request || picker.source !== "personal") return;
    picker.saved = [];
    picker.error = "无法读取预设。切回「工坊特效」再试一次。";
  }
  if (!$("#pickerMask").hidden) buildPicker();
}

function visiblePresets() {
  const { kind, source, replace, saved } = S.picker;
  const allEffects = kind === "pixelfx" && !replace;
  const kinds = PICKER_KIND[kind].kinds;
  if (source === "removed") {
    return originalTrash();
  }
  if (source === "factory") {
    if (kind === "vfxgen") return S.picker.originalsStatus === "ready" ? activeOriginals() : [];
    return S.catalog.filter((p) => kind === "glow" ? p.id === "layerfx/glow" : kinds.includes(p.kind));
  }
  const bases = new Map(S.catalog.map((p) => [p.id, p]));
  return (saved || []).flatMap((record) => {
    const p = bases.get(record.presetId);
    if (!p || (!allEffects && !kinds.includes(p.kind))) return [];
    if ((kind === "glow" && p.id !== "layerfx/glow") || (replace && p.id === "layerfx/glow" && kind !== "glow")) return [];
    return [{ ...p, personal: record }];
  });
}

function groupOf(p) {
  if (p.personal) {
    if (S.picker.kind !== "pixelfx" || S.picker.replace) return "personal";
    return needsTarget(p.kind) && !p.personal.source ? "personal-attached" : "personal-standalone";
  }
  if (S.picker.kind === "layerfx") {
    const g = S.mountNames?.[p.id]?.group || "其它";
    // 原版没有「风格化」这一栏，这类效果并入「状态」
    return g === "风格化" ? "状态" : g;
  }
  if (S.picker.kind === "trail") return "刀光皮肤";
  if (S.picker.kind === "afterimage") return "残影外观";
  if (S.picker.kind === "sword") return "飞剑";
  if (browsingOriginals()) return S.picker.categories ? S.picker.categories.assignments[p.id] ?? UNCATEGORIZED : "all";
  return p.id.split("/")[0];
}

function labelOf(p) {
  return p.personal?.name || p.nameZh || S.mountNames?.[p.id]?.name || p.nameEn || p.id.split("/")[1];
}

const itemKey = (p) => p.personal?.id || p.id;
const personalGroups = {
  "personal-standalone": "直接添加到画布",
  "personal-attached": "应用到现有图层",
  personal: "我存的预设",
};
const groupLabel = (g) => browsingOriginals() ? g === "all" ? "全部" : selectedCategory(g)?.name ?? "未分类"
  : personalGroups[g] || GROUP_ZH[g] || LAYERFX_GROUP[g] || g;
const searchText = (p) => [labelOf(p), S.mountNames?.[p.id]?.name, p.nameEn, p.id, ...(p.tags || [])].join("\n").toLowerCase();
const optionsFor = (p) => p.personal ? { ...defaultOptions(p), ...structuredClone(p.personal.options) } : defaultOptions(p);

async function changeOriginalVisibility(p, restore) {
  await requestOriginalVisibility({ action: restore ? "restore" : "remove", id: p.id });
  refreshOriginalVisibility();
  if (originalVisibility.cleared.has(p.id)) {
    toast(restore ? "该特效已被清空，无法恢复" : "该特效已从列表永久移除", restore ? "err" : "ok");
    return;
  }
  toast(restore ? "已恢复到工坊原创" : "已从工坊原创移除，可在「已删除原创」恢复", "ok");
}

async function clearRemovedOriginals() {
  if (S.picker.source !== "removed" || clearingOriginals) return;
  const ids = originalTrash().map((p) => p.id);
  if (!ids.length || !window.confirm(`彻底清空「已删除原创」中的 ${ids.length} 个特效？清空后无法恢复，包括搜索未显示的项。已有作品不会受影响。`)) return;
  clearingOriginals = true;
  updatePickerSources();
  try {
    await requestOriginalVisibility({ action: "clear", ids });
    refreshOriginalVisibility();
    toast("已清空回收区", "ok");
  } catch (error) {
    toast(error.message || "清空失败，请重试", "err");
  } finally {
    clearingOriginals = false;
    updatePickerSources();
  }
}

function itemAction(p, compact = false) {
  if (!p.personal && p.kind !== "vfxgen") return null;
  const restore = S.picker.source === "removed";
  const label = restore ? "恢复" : p.personal ? "删除预设" : "删除原创";
  const name = labelOf(p);
  const button = el("button", "mini picker-item-action" + (restore ? "" : " remove"), compact && !restore ? "删除" : label);
  button.type = "button";
  button.setAttribute("aria-label", `${label}「${name}」`);
  button.title = label;
  button.ondblclick = (e) => e.stopPropagation();
  button.onclick = async (e) => {
    e.stopPropagation();
    const id = itemKey(p);
    if (pendingDeletes.has(id)) return;
    const prompt = p.personal ? "已经添加的图层不会受影响。" : "已有图层和作品不会受影响，可在「已删除原创」恢复。";
    if (!restore && !window.confirm(`删除「${name}」？${prompt}`)) return;
    const picker = S.picker;
    button.disabled = true;
    pendingDeletes.add(id);
    try {
      if (p.personal) {
        await api.deletePreset(p.personal.id);
        if (S.picker.source === "personal" && !$("#pickerMask").hidden) {
          if (picker === S.picker && Array.isArray(picker.saved)) {
            picker.saved = picker.saved.filter((record) => record.id !== id);
            buildPicker();
          } else await fetchPersonal(S.picker);
        }
        toast("已删除预设", "ok");
      } else await changeOriginalVisibility(p, restore);
    } catch (error) {
      toast(error.message || "操作失败，请重试", "err");
    } finally {
      button.disabled = false;
      pendingDeletes.delete(id);
    }
  };
  return button;
}

function selectGroup(group, focus = false) {
  S.picker.group = group;
  $("#pickerGroups").scrollTop = 0;
  buildPicker();
  if (focus) $("#pickerSide [aria-pressed='true']")?.focus({ preventScroll: true });
}

function buildPicker({ refreshSelection = false } = {}) {
  updatePickerSources();
  const search = $("#pickerSearch");
  const q = search.value.trim().toLowerCase();
  const personal = S.picker.source === "personal";
  const flying = S.picker.kind === "sword" && !personal;
  const originals = browsingOriginals();
  let list = visiblePresets();
  if (q) list = list.filter((p) => searchText(p).includes(q));

  // 原创的搜索框跟随当前分类；其他现有面板保持跨分组搜索。
  if (q && !originals) S.picker.group = "all";

  // 左侧分类
  const side = $("#pickerSide");
  side.replaceChildren();
  const groups = Object.create(null);
  for (const p of list) {
    const g = groupOf(p);
    (groups[g] = groups[g] || []).push(p);
  }
  const categories = originals && S.picker.categories?.categories;
  const order = originals ? categories ? [UNCATEGORIZED, ...categories.map(({ id }) => id)] : ["all"]
    : personal ? Object.keys(personalGroups)
    : S.picker.kind === "layerfx" ? ["状态", "消失", "出现", "其它"] : Object.keys(groups);
  const shownOrder = order.filter((g) => groups[g]);
  const sideOrder = originals ? order : shownOrder;
  if (S.picker.group !== "all" && !sideOrder.includes(S.picker.group)) {
    S.picker.group = "all";
    updatePickerSources();
  }
  if (originals) search.placeholder = S.picker.group === "all" ? "搜索原创特效" : "搜索当前分类";
  side.hidden = originals ? S.picker.originalsStatus !== "ready" || !categories : shownOrder.length <= 1;
  if (!side.hidden) {
    const appendGroup = (g, name, count) => {
      const current = S.picker.group === g;
      const button = el("button", "side-item" + (current ? " on" : ""));
      button.type = "button";
      button.setAttribute("aria-pressed", String(current));
      const n = el("span", "n", String(count));
      n.setAttribute("aria-hidden", "true");
      button.append(el("span", null, document.createTextNode(name)), n);
      button.onclick = () => selectGroup(g, true);
      side.append(button);
    };
    appendGroup("all", "全部", list.length);
    for (const g of sideOrder) {
      appendGroup(g, groupLabel(g), groups[g]?.length ?? 0);
    }
  }

  // 卡片
  const box = $("#pickerGroups");
  const previousScroll = box.scrollTop;
  box.innerHTML = "";
  const showGroups = S.picker.group === "all" ? shownOrder : [S.picker.group].filter((g) => groups[g]);
  const shown = showGroups.flatMap((g) => groups[g] || []);
  $("#pickerCount").textContent = `${shown.length} 个${personal ? "预设" : "特效"}`;
  const existingChoice = shown.find((p) => itemKey(p) === S.picker.selected);
  const preferred = flying && S.picker.replace ? shown.find((p) => p.id === S.picker.replace.presetId) : null;
  const selection = existingChoice || preferred || shown[0];
  const refreshPreview = selection && (!existingChoice || flying || refreshSelection);
  if (selection) S.picker.selected = itemKey(selection);
  if (flying) {
    const picker = S.picker;
    box.append(buildSwordShelf(picker, () => {
      const choice = shown.find((p) => itemKey(p) === picker.selected);
      if (choice && S.picker === picker) preview(choice);
    }, picker.replace?.options));
  }
  for (const g of showGroups) {
    const sec = el("div", "picker-sec");
    sec.append(el("h4", null, flying ? "<b>02</b> 飞剑特效 <span>选择飞行招式</span>" : document.createTextNode("◆ " + groupLabel(g))));
    const grid = el("div", "grid");
    for (const p of groups[g]) {
      const key = itemKey(p);
      const card = el(flying ? "button" : "div", "card" + (S.picker.selected === key ? " on" : ""));
      if (flying) {
        card.type = "button";
        card.setAttribute("aria-pressed", String(S.picker.selected === key));
      }
      card.dataset.pid = key;
      if (p.work) card.title = labelOf(p);
      const thumb = el("div", "thumb");
      addArtwork(thumb, p, true, card);
      card.append(thumb, el("span", null, document.createTextNode(labelOf(p))));
      const action = itemAction(p, true);
      if (action) card.append(action);
      card.onclick = () => {
        const prev = box.querySelector(".card.on");
        prev?.classList.remove("on");
        if (flying) {
          prev?.setAttribute("aria-pressed", "false");
          card.setAttribute("aria-pressed", "true");
        }
        card.classList.add("on");
        S.picker.selected = key;
        preview(p);
      };
      card.ondblclick = () => commit(p);
      grid.append(card);
    }
    sec.append(grid);
    box.append(sec);
  }
  box.scrollTop = previousScroll;
  if (!shown.length) {
    const empty = personal && !S.picker.saved ? "正在读取预设…" : (personal && S.picker.error) ||
      (originals && S.picker.originalsStatus === "loading" && "正在读取原创特效…") ||
      (q ? "没有匹配的特效" : personal ? "还没有可用的预设。选中一个特效图层，在右侧点「存为预设」。"
        : S.picker.source === "removed" ? "没有已删除的原创特效"
        : originals && selectedCategory() ? canOrganizeOriginals() ? "这个分类还没有特效。点上方「添加特效到分类」开始整理。" : "这个分类还没有特效。"
        : originals && S.picker.group === UNCATEGORIZED ? "没有未分类的原创特效" : "没有可用的特效");
    box.append(el("div", "empty-hint", empty));
  }

  // 当前选中项不在「当前分组可见结果」里（首次打开 / 切分类 / 搜索过滤）→ 落到第一张可见卡
  $("#pickerHoverTip").hidden = !shown.length;
  if (!shown.length) {
    S.picker.selected = null;
    S.picker.selectedKind = null;
    S.picker.selectedHasSource = false;
    refreshCarrier();
    $("#pickerPreview").replaceChildren();
  } else if (refreshPreview) preview(selection);
}

function originalCategoryControl(p) {
  const picker = S.picker;
  const label = el("label", "original-category-control", "所属分类");
  const select = el("select", "search");
  for (const { id, name } of [{ id: "", name: "未分类" }, ...picker.categories.categories]) {
    select.add(new Option(name, id));
  }
  const current = picker.categories.assignments[p.id] ?? "";
  select.value = current;
  select.onchange = async () => {
    const categoryId = select.value || null;
    if (picker.categorySaving) { select.value = current; return; }
    picker.categorySaving = true;
    updatePickerSources();
    select.disabled = true;
    try {
      await saveCategories(picker, { action: "assign", categoryId, ids: [p.id] });
      if (!openOriginals(picker)) return;
      buildPicker({ refreshSelection: true });
      if (picker.selected === p.id) $(".original-category-control select")?.focus({ preventScroll: true });
      else $("#pickerSide [aria-pressed='true']")?.focus({ preventScroll: true });
      toast(categoryId ? `已移到「${groupLabel(categoryId)}」` : "已移回「未分类」", "ok");
    } catch (error) {
      select.value = current;
      toast(error.message || "分类保存失败，请重试", "err");
    } finally {
      picker.categorySaving = false;
      if (S.picker === picker) updatePickerSources();
      select.disabled = false;
    }
  };
  label.append(select);
  return label;
}

function addArtwork(box, p, lazy = false, hoverTarget = box) {
  if (p.personal && (p.personal.source || !needsTarget(p.kind))) {
    showPresetThumb(box, p.personal, lazy, () => addFactoryArtwork(box, p, lazy, hoverTarget));
  } else {
    addFactoryArtwork(box, p, lazy, hoverTarget);
  }
}

function addFactoryArtwork(box, p, lazy, hoverTarget) {
  if (p.kind === "vfxgen") {
    const work = p.work || {revision:"factory:"+p.id,doc:{name:p.nameZh,layers:[{type:"vfxgen",id:"preview",presetId:p.id}]}};
    showWorkPreview(box,work,hoverTarget,lazy);
    return;
  }
  const img = el("img");
  img.alt = lazy ? "" : labelOf({ ...p, personal: null });
  if (lazy) img.loading = "lazy";
  img.src = "/thumbs/" + p.id.replaceAll("/", "__") + ".png";
  box.append(img);
  if (!lazy && needsTarget(p.kind) && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    loadAnimIndex().then(() => { if (box.isConnected) playThumb(box, p.id); });
  } else {
    hoverPlay(box, p.id, lazy ? 90 : 0);
  }
}

const swordDescriptions = {
  "eightfold-prison": "八剑依次锁定，齐退半剑，停顿后分两批交错贯穿。",
  "sky-sword": "法阵亮起，巨剑从天而降，落地激起冲击波。",
  "sword-rain": "多把剑接连落下，在地面打出一连串冲击。",
  "giant-slash": "巨剑扫过，挥出宽阔的弧形剑光。",
  "flying-sword": "单剑从侧面高速穿过，留下一道剑光。",
  "sword-volley": "多把飞剑从侧面密集射出。",
  "sword-gate": "飞剑依次穿出法阵，向前飞掠。",
  "sword-rise": "数把剑从地面破土升起。",
  "sword-orbit": "飞剑围绕中心列阵，循环盘旋。",
};

const customSwordPicker = (p) => p.kind === "flying-sword" && S.picker.kind === "sword" && !p.personal;
function selectedOptions(p) {
  if (!customSwordPicker(p)) return optionsFor(p);
  const previous = S.picker.replace;
  const base = previous?.presetId === p.id ? previous.options : optionsFor(p);
  return useSword(base, S.picker.swordChoice, previous?.options);
}

function preview(p) {
  S.picker.selectedKind = p.kind;
  S.picker.selectedHasSource = !!p.personal?.source;
  $("#pickerCarrierList").hidden = true;
  refreshCarrier();
  const pane = $("#pickerPreview");
  pane.innerHTML = "";
  const combo = customSwordPicker(p);

  const big = el("div", "big");
  const frame = el("div", "pv-thumb");
  if (!combo) addArtwork(frame, p);
  big.append(frame);
  if (combo) pane.append(el("p", "sword-preview-kicker", "组合预览"));
  pane.append(big);

  pane.append(el("div", "pv-name", document.createTextNode(labelOf(p))));
  if (S.picker.source === "removed") {
    pane.append(el("p", "pv-meta", "已从工坊原创列表移除。"), itemAction(p));
    return;
  }
  const replacing = !!S.picker.replace;
  const mount = needsTarget(p.kind);
  const withSource = !!p.personal?.source;
  const bindOnly = mount && !withSource;
  const btn = el("button", "primary", replacing ? "应用到当前图层" : bindOnly ? "应用到所选图层" : "添加到画布");
  const tip = el("p", "pv-tip", replacing ? "双击卡片也能直接更换。"
    : bindOnly ? "选好目标图层后，也可双击卡片应用。" : "双击卡片也能直接添加到画布。");
  btn.onclick = () => commit(p);
  if (combo) {
    const tags = el("div", "sword-preview-choices");
    tags.append(el("span", null, "剑体"), el("strong", null, document.createTextNode(swordName(S.picker.swordChoice))));
    const controls = el("div", "sword-preview-controls");
    const desc = swordDescriptions[p.id.split("/")[1]];
    pane.append(tags);
    if (desc) pane.append(el("p", "pv-desc", document.createTextNode(desc)));
    pane.append(controls, btn);
    showSwordPreview(frame, controls, p, selectedOptions(p));
    return;
  }
  if (p.personal) {
    const baseName = labelOf({ ...p, personal: null });
    pane.append(el("p", "pv-desc", document.createTextNode(`基于「${baseName}」。添加后会从保存的参数开始，仍可继续调整。`)));
    if (bindOnly) pane.append(el("p", "pv-meta", "只保存了参数，预览显示原特效示例。"));
    if (!replacing) {
      const detail = withSource ? `会一起添加「${p.personal.source.layer.name}」和这项效果。`
        : bindOnly ? "需要一个现有图层作为目标。" : "会在画布中新建独立图层。";
      pane.append(el("p", "pv-meta", document.createTextNode(detail)));
    }
    pane.append(btn);
    if (withSource && !replacing && carriers(p.kind).length) {
      const apply = el("button", "ghost", "应用到所选图层");
      apply.onclick = () => commit(p, true);
      pane.append(apply);
    }
    pane.append(tip, itemAction(p));
    return;
  }

  const desc = p.desc || S.mountNames?.[p.id]?.desc;
  if (desc) pane.append(el("p", "pv-desc", desc));

  // 说明行：画布 / 时长 / fps；挂载类没有自己的画布，就写挂在哪段动画上
  const facts = [];
  if (p.work) facts.push("我的作品 · " + p.work.doc.layers.length + " 个图层");
  else if (p.size) facts.push(`画布 ${p.size[0]}×${p.size[1]}`);
  if (!p.work && p.duration) facts.push(`时长 ${p.duration}s`);
  if (!p.work && p.fps) facts.push(`${p.fps}fps`);
  pane.append(el("p", "pv-meta", facts.join(" · ")));

  pane.append(btn, tip);
  if (canOrganizeOriginals() && p.kind === "vfxgen" && S.picker.categories.categories.length) pane.append(originalCategoryControl(p));
  const action = itemAction(p);
  if (action) pane.append(action);
}

function commit(p, useExisting = false) {
  if (S.picker.source === "removed" || pendingDeletes.has(itemKey(p))) return;
  const replace = S.picker.replace;
  if (!replace && p.work) {
    if (copyWork(p.work.doc)) $("#pickerMask").hidden = true;
    return;
  }
  if (!replace && p.personal?.source && !useExisting) {
    const type = p.id === "layerfx/glow" ? "glow" : p.kind;
    if (addPresetWithSource(p.personal, type)) $("#pickerMask").hidden = true;
    return;
  }
  const mount = !replace && needsTarget(p.kind);
  const target = mount ? curCarrier(p.kind) : null;
  if (mount && !target) {
    toast("请先在上方选择要加效果的图层", "err");
    $("#pickerCarrierPick").focus();
    return;
  }
  $("#pickerMask").hidden = true;
  if (replace) {
    const options = selectedOptions(p);
    const sameSwordEffect = customSwordPicker(p) && replace.presetId === p.id;
    replace.presetId = p.id;
    if (!sameSwordEffect) replace.name = p.personal?.name || p.layerName || labelOf(p);
    const keepKeys = replace.type === "trail" ? replace.options.keys : null;
    replace.options = options;
    if (replace.type === "vfxgen") S.frame = 0;
    if (keepKeys) replace.options.keys = keepKeys;
    if (replace.type === "trail" && (!replace.options.keys || !replace.options.keys.length)) {
      seedTrailKeys(replace);
    }
    bus.emit("project:changed");
    scheduleRender(replace, 0);
    return;
  }
  addLayer(p, target, selectedOptions(p));
}

/* ---------------- 建层 ---------------- */
export function addLayer(preset, target = selectedTarget(preset.kind), options = optionsFor(preset)) {
  const kind = preset.kind;
  if (preset.id === "layerfx/glow") return addGlowLayer(preset, target);
  if (kind === "trail" || kind === "afterimage" || kind === "layerfx") {
    return addMount(preset, target);
  }
  const layer = {
    id: uid(kind === "flying-sword" ? "S" : "F"),
    type: kind === "flying-sword" ? "sword" : kind === "vfxgen" ? "vfxgen" : "pixelfx",
    presetId: preset.id,
    name: preset.personal?.name || preset.layerName || labelOf(preset),
    options,
    visible: true,
  };
  S.project.layers.push(layer);
  S.project.activeId = layer.id;
  S.frame = 0;
  bus.emit("project:changed");
  scheduleRender(layer, 0);
  return layer;
}

function addMount(preset, carrier) {
  if (!carrier) return null;
  const typeMap = { trail: "trail", afterimage: "afterimage", layerfx: "layerfx" };
  const layer = {
    id: uid("M"),
    type: typeMap[preset.kind],
    presetId: preset.id,
    name: labelOf(preset),
    targetId: carrier.id,
    options: optionsFor(preset),
    visible: true,
  };
  if (layer.type === "trail") seedTrailKeys(layer, carrier);
  S.project.layers.push(layer);
  S.project.activeId = layer.id;
  if (layer.type === "trail") { S.trailEdit = true; S.frame = 0; }
  bus.emit("project:changed");
  scheduleRender(carrier, 0);
  return layer;
}

function addGlowLayer(preset = S.catalog.find((p) => p.id === "layerfx/glow"), carrier) {
  if (!preset || !carrier) return;
  const exists = S.project.layers.find((l) => l.type === "glow" && l.targetId === carrier.id);
  if (exists) { toast("这段动画已经有发光了"); return; }
  const layer = {
    id: uid("G"),
    type: "glow",
    presetId: "layerfx/glow",
    name: preset.personal?.name || "发光",
    targetId: carrier.id,
    options: optionsFor(preset),
    visible: true,
  };
  S.project.layers.push(layer);
  S.project.activeId = layer.id;
  bus.emit("project:changed");
  scheduleRender(carrier, 0);
  toast("已添加发光（永远最后叠加）", "ok");
}

/** 给拖尾预置两笔关键刀身，避免一开始渲染失败 */
export function seedTrailKeys(layer, carrier) {
  const c = carrier || S.project.layers.find((l) => l.id === layer.targetId);
  const v = viewOf(c);
  const w = v?.cell.w || 64, h = v?.cell.h || 64;
  const n = v?.frames.length || 8;
  layer.options.keys = [
    { index: 0, stick: { ax: Math.round(w * 0.42), ay: Math.round(h * 0.72), bx: Math.round(w * 0.80), by: Math.round(h * 0.36) } },
    { index: Math.min(n - 1, Math.floor(n * 0.6)), stick: { ax: Math.round(w * 0.46), ay: Math.round(h * 0.72), bx: Math.round(w * 0.86), by: Math.round(h * 0.64) } },
  ];
}
