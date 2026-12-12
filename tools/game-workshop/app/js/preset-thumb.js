import { api } from "./api.js";
import { loadImage } from "./render.js";

const previews = new Map();
const queue = [];
let pending = 0;
function frameCanvas(atlas, size) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  return { canvas, draw({ x, y, w, h }) {
    const scale = (size - 8) / Math.max(w, h);
    const dw = Math.max(1, Math.round(w * scale)), dh = Math.max(1, Math.round(h * scale));
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(atlas, x, y, w, h, Math.floor((size - dw) / 2), Math.floor((size - dh) / 2), dw, dh);
  } };
}

export function playFrames(box, frames, draw, onHidden) {
  const start = performance.now();
  let total = 0, i = 0, raf;
  const endTimes = frames.map(({ duration }) => (total += (duration || 100)));
  draw(frames[0]);
  const tick = (now) => {
    if (!box.isConnected || box.closest("[hidden]")) { onHidden?.(); return; }
    const time = Math.max(0, now - start) % total;
    let next = time < endTimes[i - 1] ? 0 : i;
    while (time >= endTimes[next]) next++;
    if (next !== i) {
      i = next;
      draw(frames[i]);
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(raf);
}

function startNext() {
  while (pending < 2 && queue.length) {
    const { box, load } = queue.shift();
    if (!box.isConnected || box.closest("[hidden]")) continue;
    pending++;
    load().finally(() => { pending--; startNext(); });
  }
}

const lazyJobs = new WeakMap();
const observer = new IntersectionObserver((entries) => {
  for (const { target: box, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    observer.unobserve(box);
    queue.push({ box, load: lazyJobs.get(box) });
    lazyJobs.delete(box);
  }
  startNext();
});

function pickPoster(atlas, frames) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 32;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  let best = -1, poster = frames[Math.floor(frames.length / 2)];
  const stride = Math.max(1, Math.floor(frames.length / 20));
  for (let i = 0; i < frames.length; i += stride) {
    const f = frames[i];
    ctx.clearRect(0, 0, 32, 32);
    ctx.drawImage(atlas, f.x, f.y, f.w, f.h, 0, 0, 32, 32);
    const data = ctx.getImageData(0, 0, 32, 32).data;
    let ink = 0, white = 0;
    for (let j = 0; j < data.length; j += 4) {
      ink += data[j + 3];
      if (data[j + 3] >= 224 && Math.min(data[j], data[j + 1], data[j + 2]) >= 235) white++;
    }
    const score = ink * (white > 819 ? 0.01 : 1 - 0.35 * Math.abs(i / frames.length - 0.6));
    if (score > best) { best = score; poster = f; }
  }
  return poster;
}

function getPreview(id) {
  if (!previews.has(id)) {
    const job = (async () => {
      const data = await api.previewPreset(id);
      if (!data?.frames.length) throw new Error("预设没有预览帧");
      const atlas = await loadImage(data.url);
      return { atlas, frames: data.frames, poster: pickPoster(atlas, data.frames) };
    })().catch((error) => { previews.delete(id); throw error; });
    previews.set(id, job);
  }
  return previews.get(id);
}

export function showPresetThumb(box, record, lazy, fallback) {
  const status = document.createElement("small");
  status.textContent = "预览生成中…";
  box.append(status);
  let hovering = false, start = null, stop;
  box.addEventListener("mouseenter", () => { hovering = true; start?.(); });
  box.addEventListener("mouseleave", () => { hovering = false; stop?.(); });
  const load = async () => {
    try {
      const { atlas, frames, poster } = await getPreview(record.id);
      if (!box.isConnected) return;
      const { canvas, draw } = frameCanvas(atlas, lazy ? 84 : 190);
      canvas.className = "preset-thumb";
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `${record.name}的实际预览`);
      draw(poster);
      box.replaceChildren(canvas);
      box.addEventListener("mouseleave", () => draw(poster));
      start = () => {
        stop?.();
        if (frames.length > 1) stop = playFrames(box, frames, draw);
      };
      if (hovering) start();
    } catch {
      if (!box.isConnected) return;
      status.remove();
      box.title = "无法生成实际预览，显示原特效示例";
      fallback();
    }
  };
  queuePreview(box,lazy,load);
}

export function queuePreview(box,lazy,load) {
  if (lazy) {
    lazyJobs.set(box, load);
    observer.observe(box);
  } else {
    queueMicrotask(() => { queue.unshift({ box, load }); startNext(); });
  }
}
