/* 素材导入：浏览器解码 GIF / 动图 WebP / APNG / 视频 / PNG 序列 */
import { S, $, el, uid, toast, bus, busy } from "./state.js";
import { api } from "./api.js";
import { loadImage, scheduleRender } from "./render.js";

const MAX_FRAMES = 240;
const VIDEO_FPS = 12;

let pending = null;   // { frames:[{dataUrl,w,h,duration}], name }

export function initImport() {
  $("#btn-import").onclick = openImport;
  $("#btn-import-2") && ($("#btn-import-2").onclick = openImport);
  $("#btn-add-carrier").onclick = openImport;
  $("#importClose").onclick = closeImport;
  $("#importCancel").onclick = closeImport;

  const dz = $("#dropzone");
  const inp = $("#fileInput");
  inp.onchange = () => handleFiles([...inp.files]);
  dz.addEventListener("dragover", (e) => { e.preventDefault(); dz.classList.add("over"); });
  dz.addEventListener("dragleave", () => dz.classList.remove("over"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.classList.remove("over");
    handleFiles([...e.dataTransfer.files]);
  });
  $("#importConfirm").onclick = confirmImport;
}

export function openImport() {
  pending = null;
  $("#importMask").hidden = false;
  $("#importPreview").innerHTML = "";
  $("#importConfirm").disabled = true;
  $("#fileInput").value = "";
}

function closeImport() {
  $("#importMask").hidden = true;
  pending = null;
}

async function handleFiles(files) {
  if (!files.length) return;
  busy(true);
  try {
    let frames = [];
    let name = "导入图层";

    const videos = files.filter((f) => /^video\//.test(f.type) || /\.(mp4|mov|webm|m4v)$/i.test(f.name));
    const images = files.filter((f) => !videos.includes(f));
    const multi = images.find((f) => /gif|webp|apng|avif/i.test(f.type) || /\.(gif|webp|avif)$/i.test(f.name));

    if (videos.length) {
      name = cleanName(videos[0].name);
      for (const v of videos) frames.push(...(await decodeVideo(v)));
    } else if (multi && images.length === 1) {
      name = cleanName(multi.name);
      frames = await decodeAnimated(multi);
    } else {
      name = cleanName(images[0].name);
      // PNG/JPG 序列：按文件名自然排序
      images.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      const per = Math.max(40, Math.min(200, Math.round(1000 / 24)));
      for (const f of images) frames.push({ dataUrl: await fileToDataUrl(f), duration: per, _w: await sizeOf(f) });
    }

    if (!frames.length) { toast("没有解析出任何帧", "err"); return; }
    if (frames.length > MAX_FRAMES) {
      toast(`帧数 ${frames.length} 超过上限 ${MAX_FRAMES}，已按比例抽帧`, "err");
      frames = thin(frames, MAX_FRAMES);
    }

    // 统一尺寸
    frames = await normalizeSize(frames);
    pending = { frames, name };
    renderPreview(frames);
    $("#importConfirm").disabled = false;
  } catch (e) {
    console.error(e);
    toast("解析失败：" + String(e.message || e).slice(0, 140), "err");
  } finally {
    busy(false);
  }
}

function cleanName(fname) {
  const base = String(fname || "").replace(/\.[^.]+$/, "");
  if (!base || /^\d+$/.test(base) || base.length < 2) return "角色动画";
  return base;
}

function thin(arr, max) {
  const step = arr.length / max;
  return Array.from({ length: max }, (_, i) => arr[Math.floor(i * step)]);
}

async function sizeOf(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    return { w: img.naturalWidth, h: img.naturalHeight };
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function fileToDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(new Error("读取失败"));
    r.readAsDataURL(file);
  });
}

/* ---------------- 动图解码 ---------------- */
async function decodeAnimated(file) {
  const buf = await file.arrayBuffer();
  const type = file.type || (file.name.endsWith(".gif") ? "image/gif" : "image/webp");

  if (typeof ImageDecoder === "undefined") {
    // 退化：取第一帧
    const url = URL.createObjectURL(file);
    const img = await loadImage(url);
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext("2d").drawImage(img, 0, 0);
    URL.revokeObjectURL(url);
    return [{ dataUrl: c.toDataURL("image/png"), duration: 100 }];
  }

  const dec = new ImageDecoder({ data: buf, type });
  await dec.tracks.ready;
  const track = dec.tracks.selectedTrack;
  const count = Math.min(track?.frameCount || 1, 600);
  const out = [];
  for (let i = 0; i < count; i++) {
    const { image } = await dec.decode({ frameIndex: i });
    const c = document.createElement("canvas");
    c.width = image.displayWidth;
    c.height = image.displayHeight;
    c.getContext("2d").drawImage(image, 0, 0);
    const dur = image.duration ? Math.round(image.duration / 1000) : 100;
    out.push({ dataUrl: c.toDataURL("image/png"), duration: Math.max(20, dur) });
    image.close();
    if (i > 600) break;
  }
  dec.close();
  return out;
}

/* ---------------- 视频抽帧 ---------------- */
async function decodeVideo(file) {
  const url = URL.createObjectURL(file);
  const v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  await new Promise((res, rej) => {
    v.onloadedmetadata = res;
    v.onerror = () => rej(new Error("视频无法解析"));
  });
  const dur = v.duration || 0;
  const fps = VIDEO_FPS;
  const total = Math.min(Math.max(1, Math.round(dur * fps)), 240);
  const c = document.createElement("canvas");
  c.width = v.videoWidth; c.height = v.videoHeight;
  const cx = c.getContext("2d");
  const out = [];
  for (let i = 0; i < total; i++) {
    const t = (i / fps);
    v.currentTime = Math.min(t, Math.max(0, dur - 0.02));
    await new Promise((res) => { v.onseeked = () => res(); });
    cx.drawImage(v, 0, 0);
    out.push({ dataUrl: c.toDataURL("image/png"), duration: Math.round(1000 / fps) });
  }
  URL.revokeObjectURL(url);
  return out;
}

/* ---------------- 尺寸归一 ---------------- */
async function normalizeSize(frames) {
  const sizes = await Promise.all(frames.map(async (f) => {
    if (f._w) return f._w;
    const img = await loadImage(f.dataUrl);
    return { w: img.naturalWidth, h: img.naturalHeight };
  }));
  const W = Math.max(...sizes.map((s) => s.w));
  const H = Math.max(...sizes.map((s) => s.h));
  const same = sizes.every((s) => s.w === W && s.h === H);
  if (same) {
    return frames.map((f) => ({ dataUrl: f.dataUrl, duration: f.duration, w: W, h: H }));
  }
  const out = [];
  for (let i = 0; i < frames.length; i++) {
    const img = await loadImage(frames[i].dataUrl);
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const cx = c.getContext("2d");
    cx.imageSmoothingEnabled = false;
    cx.drawImage(img, Math.floor((W - sizes[i].w) / 2), Math.floor((H - sizes[i].h) / 2));
    out.push({ dataUrl: c.toDataURL("image/png"), duration: frames[i].duration, w: W, h: H });
  }
  return out;
}

/* ---------------- 预览 ---------------- */
function renderPreview(frames) {
  const box = $("#importPreview");
  box.innerHTML = "";
  const show = frames.slice(0, 24);
  for (const f of show) {
    const img = el("img", "pv");
    img.src = f.dataUrl;
    box.append(img);
  }
  if (frames.length > show.length) {
    box.append(el("span", "dz-sub", `…共 ${frames.length} 帧`));
  } else {
    box.append(el("span", "dz-sub", `共 ${frames.length} 帧 · ${frames[0].w}×${frames[0].h}`));
  }
}

/* ---------------- 确认导入 ---------------- */
async function confirmImport() {
  if (!pending) return;
  const project = S.project;
  const material = pending;
  pending = null;
  busy(true);
  try {
    if (await addImageLayer(material.name, material.frames)) closeImport();
  } catch (e) {
    if (S.project === project && !pending) pending = material;
    toast("导入失败：" + String(e.message || e).slice(0, 140), "err");
  } finally {
    busy(false);
  }
}

export async function addImageLayer(name, frames) {
  const project = S.project;
  const res = await api.uploadAsset(name, frames.map(({ dataUrl, duration }) => ({ dataUrl, duration })));
  if (S.project !== project) return null;
  const layer = {
    id: uid("C"),
    type: "image",
    name: name || "导入动画",
    assetId: res.id,
    srcFrames: res.frames.map((f) => ({
      path: f.path, url: "/" + f.path, w: f.w, h: f.h, duration: f.duration,
    })),
    visible: true,
    composite: null,
  };
  S.project.layers.push(layer);
  S.project.activeId = layer.id;
  S.frame = 0;
  S.trailEdit = false;
  bus.emit("project:changed");
  toast(`已导入「${layer.name}」${res.frames.length} 帧`, "ok");
  return layer;
}
