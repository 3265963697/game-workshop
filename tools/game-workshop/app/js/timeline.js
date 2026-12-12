/* 底部帧条与播放控制 */
import { editFrames } from "./frame-edit.js";
import { mountsOf, S, $, el, clamp, bus, toast, active, displayLayer, layerById, isMount } from "./state.js";
import { viewOf, frameImage, scheduleRender } from "./render.js";
import { drawStage, layoutTrailHandles } from "./stage.js";
import { compositionClock, compositionImageAudio } from "./composition.js";

export function layoutTimeline() {
  syncSoundSource(playbackView());
  const strip = $("#strip");
  strip.innerHTML = "";
  if (S.trackMode) { renderTrack(); renderMeters(); return; }
  strip.classList.remove("track");
  const l = displayLayer();
  const v = viewOf(l);
  if (!v) { $("#frameLabel").textContent = "01 / 01"; renderMeters(); return; }

  const n = v.frames.length;
  const soundFrames = new Map();
  for (const event of [...(v.audio?.events ?? []), ...(v.audio?.markers ?? [])]) {
    const i = frameForAudioTime(v.frames, event.timeMs);
    const name = event.action === "imported-start" ? "替换音轨开始" : S.cap.vfxAudio?.cueNames[event.soundId ?? event.action] ?? "音效";
    soundFrames.set(i, [...(soundFrames.get(i) ?? []), name]);
  }
  S.frame = clamp(S.frame, 0, n - 1);
  if (!S.selection.size) S.selection = new Set([S.frame]);
  for (const i of [...S.selection]) if (i >= n) S.selection.delete(i);

  v.frames.forEach((f, i) => {
    const cell = el("div", "cell" + (i === S.frame ? " on" : "") + (S.selection.has(i) ? " sel" : ""));
    const c = el("canvas");
    c.width = f.w; c.height = f.h;
    const cx = c.getContext("2d");
    cx.imageSmoothingEnabled = false;
    frameImage(l, i).then((img) => {
      if (img) cx.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
    }).catch(() => {});
    cell.append(c, el("span", "no", String(i + 1).padStart(2, "0")), el("span", "dur", f.duration));
    if (soundFrames.has(i)) {
      const marker = el("span", "sound-cue-marker", "♪");
      marker.title = soundFrames.get(i).join("、");
      marker.setAttribute("aria-label", marker.title);
      cell.append(marker);
    }
    if (i === S.refFrame) cell.append(el("span", "ref", "★"));
    cell.onclick = (e) => pickFrame(i, e);
    strip.append(cell);
  });

  renderMeters();
  scrollToFrame();
}

/* ---------------- 帧选择 ---------------- */
/** 单击=单选并跳帧；Shift=范围选；Ctrl/Cmd=点选累加 */
function pickFrame(i, e = {}) {
  if (e.shiftKey) {
    const a = Math.min(S.selAnchor ?? S.frame, i);
    const b = Math.max(S.selAnchor ?? S.frame, i);
    S.selection = new Set();
    for (let k = a; k <= b; k++) S.selection.add(k);
  } else if (e.ctrlKey || e.metaKey) {
    if (S.selection.has(i)) S.selection.delete(i);
    else S.selection.add(i);
    S.selAnchor = i;
    if (!S.selection.size) S.selection.add(i);
  } else {
    S.selection = new Set([i]);
    S.selAnchor = i;
  }
  S.frame = i;
  bus.emit("frame:changed");
}

export function frameForAudioTime(frames, ms) {
  let end = 0;
  const index = frames.findIndex(frame => (end += frame.duration || 33) > ms);
  return index < 0 ? Math.max(0, frames.length - 1) : index;
}

export function jumpToAudioCue(layer, ms) {
  const view = viewOf(layer);
  if (active() !== layer || !view?.frames.length) return;
  stopPlay();
  if (S.trackMode) $("#btn-frame-mode").click();
  pickFrame(frameForAudioTime(view.frames, ms));
  scrollToFrame();
}

/** 当前操作针对的载体层（挂载层取它的载体） */
function targetCarrier() {
  const l = active();
  const source = isMount(l) ? layerById(l.targetId) : l;
  return source?.type === "image" ? source : null;
}

async function dupFrames() {
  const car = targetCarrier();
  if (!car) return toast("只能复制现成动画的帧。生成类图层请在右侧调整动画参数。", "err");
  const sel = [...S.selection].filter((i) => i < car.srcFrames.length).sort((a, b) => a - b);
  if (!sel.length) return toast("先选中要复制的帧", "err");
  const at = sel[sel.length - 1];
  const limit = car.options?.audioEdit?.asset ? 400 : 1200;
  if (car.srcFrames.length + sel.length > limit) return toast("复制后超过 " + limit + " 帧，请减少选中帧数", "err");
  S.refFrame = editFrames(car, mountsOf(car.id), sel, true, S.refFrame);
  // 复制出来的帧原来在 at+1..，选中它们
  S.selection = new Set(sel.map((_, k) => at + 1 + k));
  S.frame = at + 1;
  await refreshCarrierFrames(car);
  toast(`已复制 ${sel.length} 帧`, "ok");
}

async function delFrames() {
  const car = targetCarrier();
  if (!car) return toast("只能删除现成动画的帧。生成类图层请在右侧调整动画参数。", "err");
  const sel = [...S.selection].filter((i) => i < car.srcFrames.length).sort((a, b) => a - b);
  if (!sel.length) return toast("先选中要删除的帧", "err");
  if (car.srcFrames.length - sel.length < 1) return toast("不能把帧删光，至少留 1 帧", "err");
  S.refFrame = editFrames(car, mountsOf(car.id), sel, false, S.refFrame);
  S.selection = new Set([Math.min(sel[0], car.srcFrames.length - 1)]);
  S.frame = Math.min(sel[0], car.srcFrames.length - 1);
  await refreshCarrierFrames(car);
  toast(`已删除 ${sel.length} 帧`, "ok");
}

/** 帧数变了：让合成结果失效并重渲染 */
async function refreshCarrierFrames(car) {
  S.selAnchor = S.frame;
  car.composite = null;
  bus.emit("project:changed");
  await scheduleRender(car, 0);
}

/* ---------------- 轨道视图 ---------------- */
const TYPE_ZH = { image: "动画", trail: "拖尾", afterimage: "残影", layerfx: "图层", glow: "发光", pixelfx: "特效", sword: "飞剑", vfxgen: "生成" };

const carrierOf = (l) =>
  ["trail", "afterimage", "layerfx", "glow"].includes(l.type) ? layerById(l.targetId) || l : l;

/** 图层特效 / 发光：作用帧范围之外的时间段变暗 */
function outsideRange(layer, i, n) {
  if (layer.type !== "layerfx" && layer.type !== "glow") return false;
  const o = layer.options || {};
  const from = o.from ?? 0;
  const to = o.to == null ? n - 1 : o.to;
  return i < from || i > to;
}

function renderTrack() {
  const strip = $("#strip");
  strip.classList.add("track");
  strip.innerHTML = "";
  const layers = S.project.layers;
  if (!layers.length) {
    strip.append(el("div", "tr-empty", "还没有图层"));
    return;
  }
  const maxFrames = Math.max(1, ...layers.map((l) => viewOf(carrierOf(l))?.frames.length || 1));
  const laneW = Math.max(240, (strip.clientWidth || 900) - 146);
  const cw = Math.max(3, Math.min(64, Math.floor((laneW - (maxFrames - 1) * 2) / maxFrames)));
  const showNo = cw >= 20;

  for (const layer of layers) {
    const car = carrierOf(layer);
    const v = viewOf(car);
    const n = v?.frames.length || 1;
    const row = el("div", "tr-row" + (layer.id === S.project.activeId ? " on" : ""));

    const head = el("div", "tr-head");
    head.append(
      el("span", "tr-tag " + layer.type, TYPE_ZH[layer.type] || layer.type),
      el("span", "tr-name", layer.name),
    );
    head.title = layer.name;
    head.onclick = () => { S.project.activeId = layer.id; bus.emit("layer:selected"); layoutTimeline(); };

    const lane = el("div", "tr-lane");
    for (let i = 0; i < n; i++) {
      const c = el("div", "tr-cell");
      c.style.width = cw + "px";
      if (showNo) c.textContent = i + 1;
      const f = v?.frames[i];
      c.title = `${layer.name} · 第 ${i + 1} 帧${f ? " · " + f.duration + "ms" : ""}`;
      if (i === S.frame) c.classList.add("on");
      if (layer.visible === false || outsideRange(layer, i, n)) c.classList.add("hid");
      c.onclick = () => {
        S.project.activeId = layer.id;
        S.frame = i;
        bus.emit("layer:selected");
        bus.emit("frame:changed");
        layoutTimeline();
      };
      lane.append(c);
    }
    row.append(head, lane);
    strip.append(row);
  }
}

function renderMeters() {
  const l = displayLayer();
  const v = playbackView();
  const n = v?.frames.length || 1;
  $("#frameLabel").textContent = `${String(S.frame + 1).padStart(2, "0")} / ${String(n).padStart(2, "0")}`;
  const dur = v?.frames[S.frame]?.duration || l?.options?.frameMs || 33;
  $("#frameMsLabel").textContent = dur;
  $("#fpsLabel").textContent = Math.round(1000 / dur);
  $("#selLabel").textContent = `已选 ${S.selection.size || 1} 帧`;}

export function scrollToFrame() {
  const cells = $("#strip").querySelectorAll(".cell");
  const c = cells[S.frame];
  if (c) c.scrollIntoView({ block: "nearest", inline: "center" });
}

export function markCells() {
  const strip = $("#strip");
  if (S.trackMode) {
    strip.querySelectorAll(".tr-row").forEach((row, r) => {
      row.classList.toggle("on", S.project.layers[r]?.id === S.project.activeId);
      row.querySelectorAll(".tr-cell").forEach((c, i) => c.classList.toggle("on", i === S.frame));
    });
    renderMeters();
    return;
  }
  const cells = strip.querySelectorAll(".cell");
  cells.forEach((c, i) => {
    c.classList.toggle("on", i === S.frame);
    c.classList.toggle("sel", S.selection.has(i));
  });
  renderMeters();
  scrollToFrame();
}

/* ---------------- 播放 ---------------- */
let token = 0;
let soundEnabled = true;
let audioPlaying = false;
let pausedAudio = null;

function layerPlaybackView(layer) {
  const view = viewOf(layer);
  return view && layer.type === "image" && layer.loop === false ? { ...view, loop: false } : view;
}

export function playbackView() {
  const selected = layerPlaybackView(displayLayer());
  if (!S.trackMode && (!selected || selected.audio)) return selected;
  const views = S.project.layers.filter(l => l.visible !== false && !isMount(l)).map(layerPlaybackView).filter(Boolean);
  const clock = S.trackMode ? compositionClock(views) : selected;
  if (S.trackMode && views.length <= 1) return clock;
  const audio = compositionImageAudio(views, clock);
  return audio !== (clock.audio ?? null) ? { ...clock, audio } : clock;
}

function syncSoundSource(view) {
  const media = $("#vfx-audio");
  const url = view?.audio?.url;
  $("#btn-sound").hidden = !url;
  $("#btn-sound-edit").hidden = !["image", "vfxgen"].includes(active()?.type);
  if (media.getAttribute("src") === (url || null)) return;
  if (audioPlaying || pausedAudio) stopPlay();
  if (url) media.src = url;
  else media.removeAttribute("src");
  media.load();
}

function showPlaying(playing) {
  S.playing = playing;
  const button = $("#btn-play");
  button.textContent = playing ? "⏸" : "▶";
  button.setAttribute("aria-label", playing ? "暂停" : "播放");
}

export function togglePlay() {
  bus.emit("audio:preview-stop");
  const view = playbackView();
  if (S.playing) {
    const bookmark = audioPlaying ? { url: view?.audio?.url, frame: S.frame } : null;
    stopPlay();
    pausedAudio = bookmark;
    return;
  }
  if (!view || view.frames.length < 2) return;
  if (S.frame >= view.frames.length || (view.loop === false && S.frame >= view.frames.length - 1)) {
    S.frame = 0;
    bus.emit("frame:changed");
  }
  const resume = pausedAudio?.url === view.audio?.url && pausedAudio?.frame === S.frame;
  syncSoundSource(view);
  pausedAudio = null;
  showPlaying(true);
  if (view.audio?.url) runSoundPlay(view, resume);
  else runPlay();
}

function paintPlaybackFrame(frame) {
  S.frame = frame;
  drawStage();
  markCells();
  layoutTrailHandles();
}

function runSoundPlay(view, resume) {
  const media = $("#vfx-audio");
  const my = ++token;
  let duration = 0;
  const frameEnds = view.frames.map(frame => (duration += frame.duration || 33));
  audioPlaying = true;
  media.loop = view.loop !== false;
  media.muted = !soundEnabled;
  if (!resume) media.currentTime = (frameEnds[S.frame - 1] || 0) / 1000;

  const fallback = () => {
    if (my !== token) return;
    audioPlaying = false;
    media.pause();
    if (soundEnabled) toast("音效暂时无法播放，画面将继续预览");
    runPlay();
  };
  const advance = () => {
    if (my !== token || !S.playing) return;
    if (playbackView()?.audio?.url !== view.audio.url) return stopPlay();
    if (media.error) return fallback();
    const next = frameEnds.findIndex(end => end > media.currentTime * 1000);
    const frame = media.ended || next < 0 ? view.frames.length - 1 : next;
    if (frame !== S.frame) paintPlaybackFrame(frame);
    if (media.ended) stopPlay();
    else requestAnimationFrame(advance);
  };
  media.play().then(() => requestAnimationFrame(advance), fallback);
}

async function runPlay() {
  const my = ++token;
  let deadline = performance.now();
  while (S.playing && my === token) {
    const l = displayLayer();
    const v = playbackView();
    const trackMode = S.trackMode;
    if (!v || v.frames.length < 2) { stopPlay(); break; }
    const d = v.frames[S.frame]?.duration || 33;
    // Use the frame clock for silent loops too, so repaint work doesn't slow every cycle.
    deadline += d;
    await new Promise((r) => setTimeout(r, Math.max(0, deadline - performance.now())));
    if (!S.playing || my !== token) break;
    if (trackMode !== S.trackMode || (!trackMode && (l !== displayLayer()
      || (l?.type === "vfxgen" && v.frames !== viewOf(l)?.frames)))) {
      deadline = performance.now();
      continue;
    }
    if (v.loop === false && S.frame >= v.frames.length - 1) { stopPlay(); break; }
    // A suspended tab can wake up well after the deadline. Don't rush through its backlog.
    if (v.loop !== false && performance.now() - deadline > d) deadline = performance.now();
    paintPlaybackFrame((S.frame + 1) % v.frames.length);
  }
}

export function stopPlay() {
  token++;
  if (audioPlaying) $("#vfx-audio").pause();
  audioPlaying = false;
  pausedAudio = null;
  showPlaying(false);
}

/* ---------------- 初始化 ---------------- */
export function initTimeline() {
  $("#btn-play").onclick = togglePlay;
  $("#btn-sound").onclick = ({ currentTarget }) => {
    soundEnabled = !soundEnabled;
    $("#vfx-audio").muted = !soundEnabled;
    currentTarget.classList.toggle("on", soundEnabled);
    currentTarget.setAttribute("aria-pressed", String(soundEnabled));
    currentTarget.textContent = soundEnabled ? "静音预览" : "取消静音";
  };
  $("#btn-sound-edit").onclick = () => {
    const panel = $("#vfx-audio-panel");
    panel?.scrollIntoView({ block: "start" });
    panel?.focus({ preventScroll: true });
  };
  const stopSound = () => { if (audioPlaying || pausedAudio) stopPlay(); };
  bus.on("frame:changed", stopSound);
  bus.on("layer:selected", stopSound);
  bus.on("layer:pending", (layer) => { if (layer === displayLayer()) stopSound(); });
  $("#btn-prev").onclick = () => {
    const v = playbackView();
    if (!v) return;
    S.frame = (S.frame - 1 + v.frames.length) % v.frames.length;
    bus.emit("frame:changed");
  };
  $("#btn-next").onclick = () => {
    const v = playbackView();
    if (!v) return;
    S.frame = (S.frame + 1) % v.frames.length;
    bus.emit("frame:changed");
  };
  $("#btn-onion").onclick = (e) => {
    S.onion = !S.onion;
    e.currentTarget.classList.toggle("on", S.onion);
    drawStage();
  };
  $("#btn-ref-frame").onclick = () => {
    S.refFrame = S.frame;
    layoutTimeline();
  };
  $("#btn-select-all").onclick = () => {
    const v = viewOf(displayLayer());
    S.selection = new Set(v ? v.frames.map((_, i) => i) : []);
    S.selAnchor = 0;
    markCells();
  };
  $("#btn-dup-frame").onclick = () => dupFrames();
  $("#btn-del-frame").onclick = () => delFrames();
  $("#btn-reset-view").onclick = () => {
    S.frame = 0;
    S.selection = new Set([0]);
    bus.emit("frame:changed");
  };
  $("#btn-frame-mode").onclick = (e) => {
    if (S.trackMode) stopSound();
    S.trackMode = false;
    e.currentTarget.classList.add("on");
    $("#btn-track-mode").classList.remove("on");
    $("#strip").style.display = "";
    layoutTimeline();
  };
  $("#btn-track-mode").onclick = (e) => {
    if (!S.trackMode) stopSound();
    S.trackMode = true;
    e.currentTarget.classList.add("on");
    $("#btn-frame-mode").classList.remove("on");
    $("#strip").style.display = "";
    layoutTimeline();
  };
}
