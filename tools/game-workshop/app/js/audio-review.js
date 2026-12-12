const $ = id => document.getElementById(id);
const preset = $("preset"), track = $("track"), canvas = $("preview");
const name = $("name"), status = $("status"), cues = $("cues");
const replay = $("replay"), edit = $("edit"), wav = $("wav");
const ctx = canvas.getContext("2d");
let catalog = [], labels = {}, active, pending, mediaUrl, raf, drawn = -1;

async function getJson(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.error || `请求失败（${response.status}）`);
  return response.json();
}

function draw() {
  if (!active) return;
  const ms = track.currentTime * 1000;
  const at = active.ends.findIndex(end => end > ms);
  const i = at < 0 ? active.frames.length - 1 : at;
  if (i === drawn) return;
  drawn = i;
  const { x, y, w, h } = active.frames[i];
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(active.sheet, x, y, w, h, 0, 0, canvas.width, canvas.height);
}

function tick() {
  draw();
  if (!track.paused) raf = requestAnimationFrame(tick);
}

track.addEventListener("play", () => { cancelAnimationFrame(raf); tick(); });
for (const event of ["loadedmetadata", "seeking", "seeked", "timeupdate", "pause", "ended"]) track.addEventListener(event, draw);
track.addEventListener("error", () => { if (active) status.textContent = "音效加载失败，请重新选择该特效。"; });
replay.onclick = () => {
  track.currentTime = 0;
  track.play().catch(() => { status.textContent = "无法播放音效，请使用播放器内的播放按钮。"; });
};

async function open(id) {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  track.pause();
  track.removeAttribute("src");
  track.load();
  if (mediaUrl) URL.revokeObjectURL(mediaUrl);
  mediaUrl = undefined;
  active = null;
  drawn = -1;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  cues.replaceChildren();
  for (const control of [track, replay, edit, wav]) control.hidden = true;
  const item = catalog.find(p => p.id === id);
  if (!item) return;
  name.textContent = item.nameZh;
  status.textContent = "正在准备动画和音效…";
  const url = new URL(location.href);
  url.searchParams.set("preset", id);
  history.replaceState(null, "", url);
  try {
    const render = await getJson("/api/render", {
      method: "POST", signal: controller.signal, headers: { "content-type": "application/json" },
      body: JSON.stringify({ presetId: id }),
    });
    if (!render.audio) throw new Error("这个特效没有可播放的音轨。");
    const sheet = new Image();
    sheet.src = render.url;
    // Blob media is seekable even when the local asset endpoint streams whole WAVs.
    const [blob] = await Promise.all([fetch(render.audio.url, { signal: controller.signal }).then(r => {
      if (!r.ok) throw new Error("音效加载失败，请重新选择该特效。");
      return r.blob();
    }), sheet.decode()]);
    if (controller.signal.aborted) return;
    const { audio, frames, frameW, frameH } = render;
    let time = 0;
    active = { sheet, frames, ends: frames.map(f => (time += f.duration)) };
    const scale = Math.min(3, 510 / frameW, 350 / frameH);
    canvas.width = Math.max(1, Math.round(frameW * scale));
    canvas.height = Math.max(1, Math.round(frameH * scale));
    track.loop = audio.loop === true;
    mediaUrl = URL.createObjectURL(blob);
    track.src = mediaUrl;
    edit.href = "/?demo=" + encodeURIComponent(id);
    wav.href = audio.url;
    wav.download = item.nameZh + ".wav";
    status.textContent = audio.designNote || "根据特效动作和材质生成。";
    for (const event of [...(audio.events ?? []), ...(audio.markers ?? [])]) {
      const button = document.createElement("button");
      button.type = "button";
      const key = event.soundId ?? event.action;
      button.textContent = `${(event.timeMs / 1000).toFixed(2)} 秒 · ${labels[key] ?? key}`;
      button.onclick = () => { track.currentTime = event.timeMs / 1000; draw(); };
      cues.append(button);
    }
    for (const control of [track, replay, edit, wav]) control.hidden = false;
    draw();
  } catch (error) {
    if (!controller.signal.aborted) status.textContent = error.message;
  }
}

try {
  const [items, visibility, cap] = await Promise.all([
    getJson("/api/catalog"), getJson("/api/original-visibility"), getJson("/api/capabilities"),
  ]);
  const hidden = new Set([...visibility.removed, ...visibility.cleared]);
  try {
    const legacy = JSON.parse(localStorage.getItem("game-workshop-removed-originals-v1"));
    for (const group of Array.isArray(legacy) ? [legacy] : [legacy?.removed, legacy?.cleared]) {
      if (Array.isArray(group)) for (const id of group) hidden.add(id);
    }
  } catch {}
  labels = cap.vfxAudio?.cueNames ?? {};
  catalog = items.filter(p => p.kind === "vfxgen" && !hidden.has(p.id));
  for (const item of catalog) preset.add(new Option(item.nameZh, item.id));
  if (!catalog.length) name.textContent = "没有可试听的原创特效";
  else {
    const requested = new URLSearchParams(location.search).get("preset");
    const preferred = requested ?? "vfxgen/flame-tiger-reference-pounce-no-slash";
    if (catalog.some(p => p.id === preferred)) preset.value = preferred;
    preset.disabled = false;
    preset.onchange = () => open(preset.value);
    await open(preset.value);
  }
} catch (error) {
  name.textContent = "原创特效加载失败";
  status.textContent = error.message;
}
