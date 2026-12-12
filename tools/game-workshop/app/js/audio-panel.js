import { S, $, el, active, bus, layerById, toast } from "./state.js";
import { api } from "./api.js";
import { scheduleRender, viewOf } from "./render.js";
import { frameForAudioTime, jumpToAudioCue, stopPlay } from "./timeline.js";

const title = text => document.createTextNode(text);
const labelForCue = id => id === "imported-start" ? "替换音轨开始" : S.cap.vfxAudio?.cueNames?.[id] ?? id;
const settings = layer => layer.options?.audioEdit ?? {};
let context, preview;

function stopPreview() {
  if (!preview) return;
  const stopped = preview;
  preview = null;
  stopped.source?.stop();
  stopped.button.textContent = stopped.label;
  stopped.button.setAttribute("aria-pressed", "false");
}

for (const event of ["audio:preview-stop", "layer:selected", "project:restoring", "project:changed"]) bus.on(event, stopPreview);
bus.on("layer:pending", layer => { if (preview?.layer === layer) stopPreview(); });

function previewButton(layer, label, url, gain = 1) {
  const button = el("button", "mini", label);
  button.dataset.audioMedia = "";
  button.setAttribute("aria-pressed", "false");
  button.onclick = async () => {
    if (preview?.button === button) return stopPreview();
    stopPlay();
    stopPreview();
    const next = { layer, label, button };
    preview = next;
    button.textContent = "停止";
    button.setAttribute("aria-pressed", "true");
    try {
      context ??= new AudioContext();
      const playing = context.resume();
      const loading = fetch(url).then(response => {
        if (!response.ok) throw new Error("音效文件暂时无法读取");
        return response.arrayBuffer();
      });
      const [, bytes] = await Promise.all([playing, loading]);
      const wave = await context.decodeAudioData(bytes);
      if (preview !== next || !button.isConnected) return;
      const volume = context.createGain();
      volume.gain.value = gain;
      const source = context.createBufferSource();
      source.buffer = wave;
      source.connect(volume).connect(context.destination);
      next.source = source;
      source.onended = () => {
        source.disconnect();
        volume.disconnect();
        next.source = null;
        if (preview === next) stopPreview();
      };
      source.start();
    } catch (error) {
      if (preview !== next) return;
      stopPreview();
      toast(error.message || "无法试听音效", "err");
    }
  };
  return button;
}

function update(layer, edit) {
  layer.options ??= {};
  if (Object.keys(edit).length) layer.options.audioEdit = edit;
  else delete layer.options.audioEdit;
  bus.emit("project:edited", layer);
  scheduleRender(layer, 0);
}

function setTrack(layer, key, value) {
  const edit = { ...settings(layer) };
  if (value === undefined) delete edit[key];
  else edit[key] = value;
  update(layer, edit);
}

function setCue(layer, id, key, value) {
  const edit = { ...settings(layer) };
  const cues = { ...edit.cues }, item = { ...cues[id] };
  if (value === undefined) delete item[key];
  else item[key] = value;
  if (Object.keys(item).length) cues[id] = item;
  else delete cues[id];
  setTrack(layer, "cues", Object.keys(cues).length ? cues : undefined);
}

function numberField(label, value, min, max, id, onChange) {
  const row = el("label", "row audio-number");
  const input = el("input");
  input.type = "number"; input.value = value; input.min = min; input.max = max; input.step = 1; input.required = true;
  input.dataset.audioFocus = id;
  input.onchange = () => {
    if (input.reportValidity()) onChange(input.valueAsNumber);
    else input.value = value;
  };
  input.onkeydown = e => { if (e.key === "Enter") input.blur(); };
  row.append(title(label), input);
  return row;
}

/** Decode in the browser and store a small, normalized PCM WAV alongside the local project data. */
async function pcmWave(file) {
  if (!/\.wav$/i.test(file.name) || file.size > 48 * 1024 * 1024) throw new Error("请选择 30 秒以内的 WAV 文件");
  const rate = 44100, channelCount = 2;
  const decoder = new OfflineAudioContext(channelCount, 1, rate);
  const audio = await decoder.decodeAudioData(await file.arrayBuffer()).catch(() => { throw new Error("无法读取这个 WAV 文件"); });
  if (!audio.length || audio.duration * 1000 > (S.cap.vfxAudio?.maxImportMs ?? 30000)) throw new Error("请选择 30 秒以内的 WAV 文件");
  const size = audio.length * channelCount * 2;
  const wave = new DataView(new ArrayBuffer(44 + size));
  const tag = (offset, text) => [...text].forEach((char, i) => wave.setUint8(offset + i, char.charCodeAt(0)));
  tag(0, "RIFF"); wave.setUint32(4, 36 + size, true); tag(8, "WAVEfmt ");
  wave.setUint32(16, 16, true); wave.setUint16(20, 1, true); wave.setUint16(22, channelCount, true);
  wave.setUint32(24, rate, true); wave.setUint32(28, rate * 4, true); wave.setUint16(32, 4, true);
  wave.setUint16(34, 16, true); tag(36, "data"); wave.setUint32(40, size, true);
  const left = audio.getChannelData(0), right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : left;
  for (let i = 0; i < audio.length; i++) {
    wave.setInt16(44 + i * 4, Math.max(-32768, Math.min(32767, Math.round(left[i] * 32768))), true);
    wave.setInt16(46 + i * 4, Math.max(-32768, Math.min(32767, Math.round(right[i] * 32768))), true);
  }
  return wave.buffer;
}

function importControl(layer) {
  const label = layer.type === "image" && !settings(layer).asset ? "导入 WAV" : "导入 WAV 替换";
  const button = el("button", "mini", label);
  const input = el("input");
  input.type = "file"; input.accept = ".wav,audio/wav"; input.hidden = true; input.className = "audio-file";
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    button.disabled = true;
    button.textContent = "正在导入…";
    const presetId = layer.presetId;
    try {
      const { id } = await api.addVfxAudio(await pcmWave(file));
      if (layerById(layer.id) !== layer || layer.presetId !== presetId) return;
      const asset = { id, name: file.name.replace(/[\x00-\x1f]/g, "").slice(0, 100).trim() || "自定义.wav" };
      update(layer, { ...settings(layer), asset });
    } catch (error) {
      toast(error.message || "无法导入 WAV", "err");
    } finally {
      button.disabled = false;
      button.textContent = label;
      input.value = "";
    }
  };
  button.onclick = () => input.click();
  return [button, input];
}

function cueRow(layer, view, event, open) {
  const { audio, frames } = view;
  const card = el("div", "audio-cue");
  const head = el("div", "audio-cue-head");
  const time = el("button", "mini audio-cue-time", `第 ${frameForAudioTime(frames, event.timeMs) + 1} 帧 · ${event.timeMs} ms`);
  time.title = "定位到这一帧";
  time.onclick = () => jumpToAudioCue(layer, event.timeMs);
  const label = labelForCue(event.soundId ?? event.action);
  head.append(el("strong", null, title(label)), time);
  const file = audio.clips?.[event.clipId];
  if (file) {
    const url = audio.url.replace(/sfx\.wav$/, encodeURIComponent(file));
    const button = previewButton(layer, "试听", url, event.gain);
    button.setAttribute("aria-label", `试听${label}`);
    head.append(button);
  }
  card.append(head);
  if (!event.clipId) return card;

  const tweak = settings(layer).cues?.[event.clipId] ?? {};
  const details = el("details", "audio-cue-edit");
  details.dataset.cue = event.clipId;
  details.open = open.has(event.clipId);
  const id = event.clipId;
  const summary = el("summary", null, title(event.gain === 0 ? "此片段已静音 · 调整"
    : event.replacement ? `已换成${labelForCue(event.replacement)} · 调整` : "调整片段"));
  summary.dataset.audioFocus = id + ":settings";
  details.append(summary);
  const selectLabel = el("label", "row");
  const select = el("select");
  select.dataset.audioFocus = id + ":replace";
  const isBed = audio.loop && event.soundId.endsWith("-bed");
  for (const sound of ["", ...Object.keys(S.cap.vfxAudio?.cueNames ?? {}).filter(key => key !== event.soundId && key.endsWith("-bed") === !!isBed)]) {
    const opt = el("option", null, title(sound ? labelForCue(sound) : "默认声音"));
    opt.value = sound;
    select.append(opt);
  }
  select.value = tweak.replacement ?? "";
  select.onchange = () => setCue(layer, id, "replacement", select.value || undefined);
  selectLabel.append(title(`替换${label}`), select);
  details.append(selectLabel, numberField(`${label}音量 (%)`, Math.round((tweak.gain ?? 1) * 100), 0, 200, id + ":gain",
    value => setCue(layer, id, "gain", value === 100 ? undefined : value / 100)));
  if (!isBed) {
    const base = event.originalTimeMs ?? event.timeMs;
    details.append(numberField(`${label}偏移 (ms)`, tweak.offsetMs ?? 0, -Math.min(base, 30000), Math.min(audio.durationMs - base - 1, 30000),
      id + ":offset", value => setCue(layer, id, "offsetMs", value || undefined)));
  }
  card.append(details);
  return card;
}

export function generatedAudioGroup() {
  const panel = el("section", "group audio-panel");
  panel.id = "vfx-audio-panel";
  panel.tabIndex = -1;
  panel.setAttribute("aria-labelledby", "vfx-audio-title");
  const head = el("div", "audio-panel-head");
  const heading = el("h2", null, "图层音效");
  heading.id = "vfx-audio-title";
  const status = el("span", "audio-state");
  status.setAttribute("role", "status");
  head.append(heading, status);
  panel.append(head, el("div", "audio-panel-body"));
  return panel;
}

export function refreshAudioPanel(layer) {
  const panel = $("#vfx-audio-panel");
  if (!panel || active() !== layer) return;
  const body = $(".audio-panel-body", panel);
  const view = viewOf(layer);
  const audio = layer.error ? null : view?.audio;
  const events = audio ? [...(audio.events ?? []), ...(audio.markers ?? [])] : [];
  $(".audio-state", panel).textContent = layer.pending ? "正在更新…"
    : layer.error ? "生成失败" : audio ? `${audio.durationMs} ms${events.length ? ` · ${events.length} 个触发点` : ""}`
      : layer.type === "image" ? "未添加音轨" : "等待生成…";
  const signature = audio?.url ?? (layer.error ? "error" : "waiting");
  if (body.dataset.version !== signature) {
    const open = new Set([...body.querySelectorAll("details[open]")].map(node => node.dataset.cue));
    const focused = body.contains(document.activeElement) ? document.activeElement.dataset.audioFocus : null;
    stopPreview();
    body.dataset.version = signature;
    body.replaceChildren();
    const actions = el("div", "audio-actions");
    if (audio) {
      const download = el("a", "mini audio-download", "下载 WAV");
      download.href = audio.url;
      download.download = `${layer.name.replace(/[<>:"/\\|?*]/g, "_")}-音效.wav`;
      download.dataset.audioMedia = "";
      actions.append(previewButton(layer, "试听整段", audio.url), download);
    }
    if (audio || layer.error || layer.type === "image") actions.append(...importControl(layer));
    if (audio || Object.keys(settings(layer)).length) {
      const reset = el("button", "mini", layer.type === "image" ? "移除音轨" : settings(layer).asset ? "恢复自动音轨" : "恢复默认音效");
      reset.onclick = () => {
        if (layer.type === "image") return update(layer, {});
        if (settings(layer).asset) return setTrack(layer, "asset", undefined);
        update(layer, {});
        body.dataset.version = "";
      };
      actions.append(reset);
    }
    body.append(actions);
    if (!audio) return;
    if (audio.source === "imported") body.append(el("p", "hint audio-file-name", title(`替换音轨：${audio.name}`)));
    else if (audio.designNote) body.append(el("p", "hint", audio.designNote));
    else if (audio.master) body.append(el("p", "hint", "整段混音；下方标记用于定位动作。"));
    body.append(numberField("整段音量 (%)", Math.round((settings(layer).gain ?? 1) * 100), 0, 200, "mix-gain",
      value => setTrack(layer, "gain", value === 100 ? undefined : value / 100)));
    if (audio.master) {
      const limit = Math.min(audio.durationMs - 1, 30000);
      body.append(numberField("整段偏移 (ms)", settings(layer).offsetMs ?? 0, -limit, limit, "mix-offset",
        value => setTrack(layer, "offsetMs", value || undefined)));
    }
    if (events.length) {
      const cues = el("div", "audio-cues");
      for (const event of events) cues.append(cueRow(layer, view, event, open));
      body.append(cues);
    }
    body.append(el("p", "hint", "音量填 0 可静音；正偏移延后，负偏移提前。选中图层导出 PNG、Cocos 或 Godot 烘焙包时会附带当前 WAV。"));
    if (focused) [...body.querySelectorAll("[data-audio-focus]")].find(node => node.dataset.audioFocus === focused)?.focus({ preventScroll: true });
  }
  for (const control of body.querySelectorAll("[data-audio-media]")) {
    if (control.tagName === "BUTTON") control.disabled = !!layer.pending;
    else if (layer.pending) {
      control.removeAttribute("href");
      control.setAttribute("aria-disabled", "true");
    } else {
      control.href = audio.url;
      control.removeAttribute("aria-disabled");
    }
  }
}
