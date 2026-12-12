import { S, el, toast } from "./state.js";
import { api } from "./api.js";
import { loadImage } from "./render.js";

export const isSpriteSword = (id) => /^(pixel-|custom-)/.test(id || "");
const shelfResize = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    if (target.isConnected) target.onscroll?.();
    else shelfResize.unobserve(target);
  }
});
export function currentSword(options) {
  if (options?.swordAppearance) return options.swordAppearance;
  if (!options?.sword) return "original";
  const key = (spec) => JSON.stringify(Object.entries(spec).sort(([a], [b]) => a.localeCompare(b)));
  return Object.entries(S.sword?.presets || {}).find(([, p]) => key(p.spec) === key(options.sword))?.[0] || "adjusted";
}

export function useSword(options, id, originalOptions) {
  const next = { ...options };
  delete next.sword;
  delete next.swordAppearance;
  if (isSpriteSword(id)) next.swordAppearance = id;
  else {
    const spec = id === "adjusted" ? originalOptions?.sword : S.sword?.presets[id]?.spec;
    if (spec) next.sword = structuredClone(spec);
  }
  return next;
}

export function swordName(id) {
  return S.swordSprites?.find((sprite) => sprite.id === id)?.name || S.sword?.presets[id]?.zh
    || (id === "adjusted" ? "当前自调剑体" : id === "original" ? "特效原配" : "贴图剑体");
}

function button(cls, text, click) {
  const node = el("button", cls, text);
  node.type = "button";
  node.onclick = click;
  return node;
}

export function buildSwordShelf(picker, changed, existing) {
  const shelf = el("section", "sword-shelf");
  shelf.setAttribute("aria-label", "飞剑外观");
  const summary = el("div", "sword-shelf-head");
  const title = el("h4", null, "<b>01</b> 飞剑外观");
  const add = button("mini sword-new", "＋ 新增飞剑外观", () => uploadSword(add, (sprite) => {
    S.swordSprites = [sprite, ...(S.swordSprites || []).filter((a) => a.id !== sprite.id)];
    picker.swordTab = "sprite";
    picker.swordChoice = sprite.id;
    draw();
    cards.querySelector('[aria-pressed="true"]')?.focus();
    changed();
  }));
  summary.append(title, add);
  const tabs = el("div", "sword-tabs");
  const cards = el("div", "sword-shelf-cards");
  cards.setAttribute("role", "group");
  const message = el("p", "sword-shelf-help");
  shelf.append(summary, tabs, cards, message);
  const groups = [
    ["sprite", "贴图剑体", () => (S.swordSprites || []).map((a) => ({ ...a, art: a.url }))],
    ["model", "参数剑体", () => [
      ...(currentSword(existing) === "adjusted" ? [{ id: "adjusted", name: "当前自调剑体" }] : []),
      { id: "original", name: "特效原配" },
      ...Object.entries(S.sword?.presets || {}).sort(([a], [b]) => {
        const key = (id) => /^sword-\d+$/.test(id) ? 100 + Number(id.slice(6)) : 0;
        return key(a) - key(b);
      }).map(([id, p]) => ({ id, name: p.zh, art: `/thumbs/blade__${id}.png` })),
    ]],
  ];

  function draw() {
    tabs.replaceChildren();
    cards.replaceChildren();
    for (const [key, label, choices] of groups) {
      const list = choices();
      const tab = button("mini", `${label} · ${list.length}`, () => {
        picker.swordTab = key;
        draw();
        tabs.querySelector('[aria-pressed="true"]')?.focus();
      });
      tab.setAttribute("aria-pressed", String(picker.swordTab === key));
      tabs.append(tab);
      if (picker.swordTab !== key) continue;
      cards.setAttribute("aria-label", label);
      for (const { id, art, name } of list) {
        const card = button("sword-look", null, () => {
          picker.swordChoice = id;
          for (const target of cards.children) target.setAttribute("aria-pressed", String(target === card));
          message.textContent = `已选：${name} · 可搭配下方任意飞剑特效`;
          changed();
        });
        card.dataset.appearance = id;
        card.title = name;
        card.setAttribute("aria-pressed", String(picker.swordChoice === id));
        const thumb = el("span", "sword-look-art");
        if (art) {
          const img = el("img");
          img.alt = "";
          img.src = art;
          thumb.append(img);
        } else thumb.textContent = id === "original" ? "◇" : "✧";
        card.append(thumb, el("span", "sword-look-name", document.createTextNode(name)));
        cards.append(card);
      }
      if (!list.length) cards.append(el("p", "sword-shelf-help", "还没有贴图剑体。可上传透明 PNG，或切到参数剑体。"));
    }
    const scroll = el("div", "sword-scroll");
    const move = (direction) => cards.scrollBy({ left: direction * Math.max(100, cards.clientWidth * 0.8) });
    const prev = button("mini", "‹", () => move(-1)), next = button("mini", "›", () => move(1));
    prev.setAttribute("aria-label", "查看前面的剑体");
    next.setAttribute("aria-label", "查看后面的剑体");
    scroll.append(prev, next);
    tabs.append(scroll);
    const syncScroll = () => {
      prev.disabled = cards.scrollLeft <= 1;
      next.disabled = cards.scrollLeft + cards.clientWidth >= cards.scrollWidth - 1;
    };
    cards.onscroll = syncScroll;
    requestAnimationFrame(() => {
      if (!cards.isConnected || cards.onscroll !== syncScroll) return;
      const selected = cards.querySelector('[aria-pressed="true"]');
      if (selected) cards.scrollLeft = Math.max(0, selected.offsetLeft - cards.offsetLeft - cards.clientWidth + selected.offsetWidth + 8);
      syncScroll();
    });
    message.textContent = `已选：${swordName(picker.swordChoice)} · 可搭配下方任意飞剑特效`;
  }
  draw();
  shelfResize.observe(cards);
  return shelf;
}

function uploadSword(trigger, onSave) {
  const dialog = el("dialog", "modal compact-modal sword-upload");
  dialog.setAttribute("aria-label", "新增飞剑外观");
  const form = el("form", "sword-upload-form");
  form.append(el("h3", null, "新增飞剑外观"), el("p", null, "上传透明 PNG，画面只放一把剑。剑尖朝上，剑柄朝下。"));
  const file = el("input");
  file.type = "file";
  file.accept = "image/png,.png";
  file.required = true;
  const name = el("input", "search");
  name.maxLength = 32;
  name.required = true;
  name.placeholder = "例如：寒月剑";
  const error = el("p", "preset-error");
  error.setAttribute("role", "alert");
  const close = button("mini", "取消", () => dialog.close());
  const save = el("button", "primary", "新增并选用");
  save.type = "submit";
  const field = (label, control) => { const node = el("label", null, label); node.append(control); return node; };
  form.append(field("剑体 PNG", file), field("外观名称", name), error, el("div", "sword-upload-actions"));
  form.lastChild.append(close, save);
  dialog.append(form);
  document.body.append(dialog);
  file.onchange = () => { if (!name.value && file.files[0]) name.value = file.files[0].name.replace(/\.png$/i, "").slice(0, 32); };
  let pending = false, saved = false;
  dialog.oncancel = (event) => { if (pending) event.preventDefault(); };
  dialog.onclose = () => { dialog.remove(); if (!saved) trigger.focus(); };
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (pending || !file.files[0]) return;
    pending = close.disabled = save.disabled = true;
    error.textContent = "";
    try {
      const dataUrl = await pngForUpload(file.files[0]);
      const sprite = await api.addSwordAppearance(name.value, dataUrl);
      saved = true;
      dialog.close();
      onSave(sprite);
      toast("飞剑外观已加入外观库", "ok");
    } catch (err) { error.textContent = err.message || "无法新增外观"; }
    finally { pending = close.disabled = save.disabled = false; }
  };
  dialog.showModal();
  file.focus();
}

async function pngForUpload(file) {
  const head = new DataView(await file.slice(0, 24).arrayBuffer());
  if (head.byteLength < 24 || head.getUint32(0) !== 0x89504e47 || head.getUint32(4) !== 0x0d0a1a0a) throw new Error("请选择 PNG 图片");
  const w = head.getUint32(16), h = head.getUint32(20);
  if (!w || !h || w > 512 || h > 512) throw new Error("剑体图片长宽不能超过 512 像素");
  if (file.size > 2 * 1024 * 1024) throw new Error("剑体图片文件不能超过 2 MB");
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("PNG 图片无法读取"); });
  const canvas = el("canvas");
  canvas.width = w; canvas.height = h;
  canvas.getContext("2d").drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  return canvas.toDataURL("image/png");
}

let previewQueue = Promise.resolve();
export function showSwordPreview(box, controls, p, options) {
  const status = el("span", "sword-preview-status", "正在生成组合预览…");
  status.setAttribute("role", "status");
  box.append(status);
  const current = () => box.isConnected && !box.closest("[hidden]");
  previewQueue = previewQueue.then(async () => {
    if (!current()) return;
    try {
      const { url, frames, scaleLimit, shrink } = await api.render(p.id, options);
      if (!current()) return;
      const image = await loadImage(url);
      if (!current()) return;
      const canvas = el("canvas", "sword-preview-canvas");
      canvas.width = frames[0].w;
      canvas.height = frames[0].h;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", "所选外观的飞剑特效预览");
      const ctx = canvas.getContext("2d");
      const draw = (i) => {
        const { x, y, w, h } = frames[i];
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(image, x, y, w, h, 0, 0, w, h);
      };
      box.replaceChildren(canvas);
      let playing = false, raf, index = Math.floor(frames.length * 0.43);
      const toggle = button("mini", "播放预览", () => playing ? stop() : play());
      const stop = () => { playing = false; cancelAnimationFrame(raf); toggle.textContent = "播放预览"; };
      const play = () => {
        index = 0; draw(index);
        playing = true; toggle.textContent = "暂停预览";
        let then = performance.now();
        const tick = (now) => {
          if (!current()) return stop();
          if (now - then >= frames[index].duration) {
            then = now; index = (index + 1) % frames.length; draw(index);
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      };
      draw(index);
      controls.append(toggle);
      if (scaleLimit || shrink) controls.append(el("span", "sword-preview-status", "已适配图集尺寸"));
      if (frames.length > 1 && !matchMedia("(prefers-reduced-motion: reduce)").matches) play();
    } catch {
      if (current()) {
        status.textContent = "预览失败";
        controls.append(button("mini", "重试", () => { box.replaceChildren(); controls.replaceChildren(); showSwordPreview(box, controls, p, options); }));
      }
    }
  });
}
