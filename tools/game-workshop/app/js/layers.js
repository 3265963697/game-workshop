/* 左侧图层栈 */
import { S, $, el, bus, active, layerById, mountsOf, isMount } from "./state.js";
import { viewOf, frameImage, scheduleCarrier } from "./render.js";

const TYPE_LABEL = {
  image: "动画", pixelfx: "特效", sword: "飞剑", vfxgen: "自定义特效",
  trail: "拖尾", afterimage: "残影", layerfx: "图层特效", glow: "发光",
};

export function renderLayers() {
  const box = $("#layerList");
  box.innerHTML = "";

  // 顺序：载体在上（视觉上），挂载层缩进挂在载体下面，独立特效单独排
  const list = [...S.project.layers].reverse();

  for (const l of list) {
    const isMountLayer = isMount(l);
    const row = el("div", "layer" + (l.id === S.project.activeId ? " active" : "") + (isMountLayer ? " mount" : ""));

    const th = el("canvas", "thumb");
    th.width = 26; th.height = 26;
    paintThumb(th, l);

    const meta = el("div", "meta");
    const nm = el("div", "nm");
    nm.append(document.createTextNode(l.name));
    if (isMountLayer) {
      const b = el("span", "badge", TYPE_LABEL[l.type] || l.type);
      b.style.marginLeft = "5px";
      nm.append(b);
    }
    meta.append(nm);

    const v = viewOf(l);
    const sub = el("div", "sub");
    if (isMountLayer) {
      const c = layerById(l.targetId);
      const cv = viewOf(c);
      sub.textContent = `挂在「${c ? c.name : "?"}」· ${cv ? cv.frames.length : 0} 帧`;
    } else {
      sub.textContent = !v ? "渲染中…" : `${TYPE_LABEL[l.type] || l.type} · ${v.frames.length} 帧`;
      if (l.composite) sub.textContent += " · 含叠加效果";
    }
    if (l.pending) sub.textContent = "渲染中…";
    if (l.error) { sub.textContent = "⚠ 出错"; sub.style.color = "#f2645a"; }
    meta.append(sub);

    const eye = el("button", "eye" + (l.visible === false ? " off" : ""));
    eye.textContent = l.visible === false ? "◌" : "◉";
    eye.title = "显示/隐藏";
    eye.onclick = (e) => {
      e.stopPropagation();
      l.visible = l.visible === false ? true : false;
      bus.emit("project:edited");
      if (isMountLayer) scheduleCarrier(l, 0);
      bus.emit("layer:rendered", l);
    };

    const act = el("button", "act", "✕");
    act.onclick = (e) => { e.stopPropagation(); bus.emit("layer:delete", l); };

    row.append(th, meta, eye, act);
    row.onclick = () => {
      S.project.activeId = l.id;
      S.frame = 0;
      if (l.type !== "trail") S.trailEdit = false;
      renderLayers();
      bus.emit("layer:selected", l);
    };
    box.append(row);
  }

  if (!S.project.layers.length) {
    box.append(el("div", "empty-hint", "暂无图层<br>点「导入图层」放一段角色动画"));
  }
}

async function paintThumb(canvas, layer) {
  const v = viewOf(layer);
  const cx = canvas.getContext("2d");
  cx.imageSmoothingEnabled = false;
  if (!v) return;
  const f = v.frames[0];
  try {
    const img = await frameImage(layer, 0);
    if (img) cx.drawImage(img, f.x, f.y, f.w, f.h, 0, 0, 26, 26);
  } catch {}
}
