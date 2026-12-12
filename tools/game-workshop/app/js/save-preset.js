import { S, $, bus, toast, isMount, layerById } from "./state.js";
import { api } from "./api.js";
import { defaultOptions } from "./render.js";
import { projectSnapshot } from "./history.js";

export function initSavePreset() {
  const mask = $("#savePresetMask");
  const input = $("#savePresetName");
  const submit = $("#savePresetSubmit");
  const message = $("#savePresetError");
  const includeSource = $("#savePresetSource");
  const hint = $("#savePresetHint");
  let draft = null;
  let opener = null;

  function close() {
    if (submit.disabled) return;
    mask.hidden = true;
    draft = null;
    opener?.focus();
  }
  $("#savePresetClose").onclick = close;
  $("#savePresetCancel").onclick = close;
  mask.onclick = (e) => { if (e.target === mask) close(); };
  mask.onkeydown = (e) => {
    if (e.key === "Escape") { e.preventDefault(); close(); }
  };
  includeSource.onchange = () => {
    hint.textContent = includeSource.checked
      ? `会一起保存「${draft.source.name}」和这项效果，下次可直接添加。`
      : "只保存特效参数，下次需要选一个图层来应用。";
  };

  bus.on("preset:save", (layer) => {
    const base = S.catalog.find((p) => p.id === layer.presetId);
    if (!base) return;
    const defaults = defaultOptions(base);
    const options = { ...defaults, ...layer.options };
    if (defaults.params) options.params = { ...defaults.params, ...layer.options?.params };
    const carrier = isMount(layer) ? layerById(layer.targetId) : null;
    const canKeepSource = carrier && (layer.type !== "trail" || options.keys?.length >= 2);
    const source = canKeepSource ? projectSnapshot({ layers: [carrier] }).layers[0] : undefined;
    draft = { presetId: layer.presetId, options: structuredClone(options), source };
    $("#savePresetSourceRow").hidden = !source;
    includeSource.checked = !!source;
    if (isMount(layer)) includeSource.onchange();
    else hint.textContent = "保存这个图层的参数，下次可直接添加到画布。";
    if (carrier && !canKeepSource) hint.textContent += " 标好至少两个刀身关键帧后，可以连同来源图层一起存。";
    opener = document.activeElement;
    input.value = String(layer.name || base.nameZh || "特效").slice(0, 60);
    message.textContent = "";
    mask.hidden = false;
    input.select();
    input.focus();
  });

  $("#savePresetForm").onsubmit = async (e) => {
    e.preventDefault();
    if (!draft || submit.disabled) return;
    const name = input.value.trim();
    if (!name) { message.textContent = "请输入预设名称"; input.focus(); return; }
    submit.disabled = true;
    message.textContent = "";
    try {
      const { source, ...preset } = draft;
      const saved = await api.savePreset({ ...preset, name, source: includeSource.checked ? source : undefined });
      submit.disabled = false;
      close();
      toast(`「${saved.name}」已存到「特效 → 我存的预设」`, "ok");
    } catch (error) {
      message.textContent = error.message || "保存失败，请重试";
      submit.disabled = false;
    }
  };
}
