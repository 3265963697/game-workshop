/* 卡片悬停播放
 *
 * 每种预设都由 tools/build-thumbs-anim.mjs 预先拼成一条横向精灵条带
 * （app/thumbs/anim/<id>.png，挂载示例为 32 格 × 192px），index.json 记帧数与帧间隔。
 * 悬停时把条带当背景图，用 requestAnimationFrame 换 background-position，
 * 不需要重新渲染，也不会有 img.src 反复加载的闪烁。
 */
let index = null;
let loading = null;

/** 只拉一次索引；拉不到就当没有动画（静态缩略图照常工作） */
export function loadAnimIndex() {
  if (index) return Promise.resolve(index);
  if (!loading) {
    loading = fetch("/thumbs/anim/index.json")
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}))
      .then((j) => (index = j || {}));
  }
  return loading;
}

export function animEntry(id) {
  return (index && index[id]) || null;
}

export function hasAnim(id) {
  return !!animEntry(id);
}

/**
 * 在元素上播放某个预设的动画缩略图。
 * 元素需要明确高度和相对定位。
 * 返回 stop()；重复调用前应先 stop 上一个。
 */
export function playThumb(box, id) {
  const e = animEntry(id);
  if (!box || !e) return null;
  const url = `/thumbs/anim/${e.file}`;
  const dur = Math.max(40, Math.min(140, e.dur || 45));

  // 把条带画在独立的正方形内，宽卡片两边不会露出相邻帧。
  const viewport = document.createElement("div");
  viewport.style.cssText = "position:absolute;inset:0;margin:auto;height:100%;max-width:100%;aspect-ratio:1;pointer-events:none";
  viewport.style.background = `url("${url}") no-repeat 0 center / ${e.n * 100}% 100%`;
  const preload = new Image();
  let stopped = false, raf = 0, start, last = -1;
  function stop() {
    stopped = true;
    cancelAnimationFrame(raf);
    viewport.remove();
    box.classList.remove("playing");
  }
  function tick(t) {
    if (!box.isConnected || !box.clientHeight) return stop();
    start ??= t;
    const frame = Math.floor((t - start) / dur) % e.n;
    if (frame !== last) {
      viewport.style.backgroundPosition = `${100 * frame / Math.max(1, e.n - 1)}% center`;
      last = frame;
    }
    raf = requestAnimationFrame(tick);
  }
  preload.onload = () => {
    if (stopped || !box.isConnected) return;
    box.append(viewport);
    box.classList.add("playing");
    raf = requestAnimationFrame(tick);
  };
  preload.src = url;
  return stop;
}

/** 给一个元素接上「悬停才播」的行为。索引还没到时先不绑死，悬停那一刻再判断 */
export function hoverPlay(box, id, delay = 90) {
  if (!box) return () => {};
  let stop = null;
  let timer = 0;
  const on = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (hasAnim(id)) stop = playThumb(box, id);
    }, delay);
  };
  const off = () => {
    clearTimeout(timer);
    if (stop) { stop(); stop = null; }
  };
  box.addEventListener("mouseenter", on);
  box.addEventListener("mouseleave", off);
  return () => {
    off();
    box.removeEventListener("mouseenter", on);
    box.removeEventListener("mouseleave", off);
  };
}
