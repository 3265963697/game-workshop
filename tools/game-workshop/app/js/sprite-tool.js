import { $ } from "./state.js";
import { addImageLayer } from "./importer.js";
import { MAX_GRID } from "./sprite-pixels.js";

export function initSpritePixels() {
  const get = (name) => $("#sprite" + name);
  const dialog = $("#spritePixels"), sourceView = get("SourceView"), source = get("Source");
  const sourceCrop = get("SourceCrop");
  const output = get("Output"), outputView = get("OutputView"), resultView = get("Result");
  const outline = get("Outline"), fileInput = get("File"), bg = get("Bg"), status = get("Status");
  const cropInputs = ["X", "Y", "W", "H"].map((k) => get("Crop" + k));
  let worker, loading = false, adding = false, waiting = false, fileSeq = 0, renderSeq = 0, timer = 0;
  let image = null, crop = null, drag = null, mode = "", result = null, outputSize = null;
  let native = false, grid = false;
  const edits = new Map();

  const setStatus = (msg, error = false) => {
    status.textContent = msg;
    status.dataset.error = error;
  };
  const pressed = (key, flag) => get(key).setAttribute("aria-pressed", flag);
  const refreshActions = () => {
    get("Add").disabled = get("Download").disabled = !result || waiting || loading || adding;
    get("CropToggle").disabled = get("Pick").disabled = !image || loading;
    get("Native").disabled = get("Grid").disabled = !result;
  };
  const sizeView = (view, w, h) => {
    view.style.setProperty("--image-w", w);
    view.style.setProperty("--image-h", h);
  };

  function setMode(next) {
    mode = next;
    sourceView.dataset.mode = mode;
    get("CropValues").hidden = mode !== "crop";
    pressed("CropToggle", mode === "crop");
    pressed("Pick", mode === "pick");
    drawCrop();
  }

  function drawCrop() {
    const rect = drag?.preview ?? crop;
    get("CropReset").hidden = !crop;
    get("CropToggle").textContent = mode === "crop" && crop ? "完成裁剪" : "框选裁剪";
    if (!image) return;
    const { w, h } = image;
    const zoomed = !mode && !!crop;
    const preview = zoomed ? crop : { x: 0, y: 0, w, h };
    sizeView(sourceView, preview.w, preview.h);
    source.hidden = zoomed;
    sourceCrop.hidden = !zoomed;
    sourceCrop.width = zoomed ? preview.w : 0;
    sourceCrop.height = zoomed ? preview.h : 0;
    if (zoomed) sourceCrop.getContext("2d").drawImage(source, preview.x, preview.y, preview.w, preview.h, 0, 0, preview.w, preview.h);
    outline.hidden = !rect || zoomed;
    const area = rect || { x: 0, y: 0, w, h };
    const ints = [area.x, area.y, area.w, area.h];
    [w - 1, h - 1, w - area.x, h - area.y].forEach((max, i) => { cropInputs[i].max = max; });
    if (!drag) ints.forEach((value, i) => { cropInputs[i].value = value; });
    if (rect) {
      outline.style.left = `${100 * rect.x / w}%`;
      outline.style.top = `${100 * rect.y / h}%`;
      outline.style.width = `${100 * rect.w / w}%`;
      outline.style.height = `${100 * rect.h / h}%`;
    }
  }

  function updateFit() {
    if (!result || !outputSize) return;
    const { w, h } = result;
    const scale = Math.floor(Math.min(outputSize.width / w, outputSize.height / h));
    outputView.dataset.native = native;
    resultView.style.setProperty("--max-image-w", `${w * (native ? 1 : Math.max(1, scale))}px`);
    get("GridOverlay").hidden = !grid || native || scale < 4;
  }
  new ResizeObserver(([entry]) => { outputSize = entry.contentRect; updateFit(); }).observe(outputView);

  function paint() {
    const palette = result.palette.map((color) => {
      const n = parseInt((edits.get(color) || color).slice(1), 16);
      return [n >> 16, (n >> 8) & 255, n & 255, 255];
    });
    const ctx = output.getContext("2d"), rgba = ctx.createImageData(result.w, result.h);
    result.indices.forEach((id, i) => { if (id !== 255) rgba.data.set(palette[id], i * 4); });
    ctx.putImageData(rgba, 0, 0);
    const count = new Set(palette.map((color) => color.join())).size;
    const alpha = result.indices.length === result.visible ? "不透明" : "含透明像素";
    get("OutputInfo").textContent = `${result.w} × ${result.h} px · ${count} 色 · ${alpha}`;
    get("PaletteReset").hidden = !result.palette.some((color) => edits.has(color));
  }

  function showResult(next) {
    result = next;
    get("OutputEmpty").hidden = !!result;
    resultView.hidden = !result;
    get("Palette").replaceChildren();
    if (!result) {
      get("OutputInfo").textContent = image ? "暂无结果" : "等待生成";
      get("PaletteHint").textContent = "生成后可点色块替换颜色。";
      get("PaletteReset").hidden = true;
      refreshActions();
      return;
    }
    output.width = result.w;
    output.height = result.h;
    sizeView(resultView, result.w, result.h);
    for (const [index, color] of result.palette.entries()) {
      const field = document.createElement("input");
      field.type = "color";
      field.setAttribute("aria-label", `颜色 ${index + 1}（${color}）`);
      field.value = field.title = edits.get(color) || color;
      field.oninput = () => {
        if (field.value === color) edits.delete(color);
        else edits.set(color, field.value);
        field.title = field.value;
        paint();
      };
      get("Palette").append(field);
    }
    get("PaletteHint").textContent = "选择色块可替换图中所有同色像素。";
    paint();
    refreshActions();
    updateFit();
  }

  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker(new URL("./sprite-worker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: { id, error, result: next, matte } }) => {
      if (id !== renderSeq) return;
      waiting = false;
      showResult(error ? null : next);
      if (error) setStatus("生成失败：" + error, true);
      else if (!next) setStatus("没有可见像素。试试保留背景，或降低轮廓阈值。", true);
      else if (bg.value === "auto" && matte === 2) setStatus("已识别棋盘背景并转为透明。");
      else if (bg.value === "auto" && matte === 1) setStatus("已识别纯色背景并转为透明。");
      else if (bg.value === "auto" && next.visible === next.w * next.h) {
        setStatus(crop ? "未识别到纯色或棋盘背景，可改用原图取色。"
          : "未检测到透明背景。若原图包含多个角色或说明文字，请先框选。");
      }
      else setStatus("可导出原始像素尺寸的 PNG，或直接加入工坊。");
    };
    worker.onerror = () => {
      waiting = false;
      image = null;
      sourceView.hidden = true;
      get("Empty").hidden = false;
      get("SourceInfo").textContent = "等待导入";
      worker?.terminate();
      worker = null;
      showResult(null);
      setStatus("像素处理未能启动，请重新选择图片。", true);
    };
    return worker;
  }

  function schedule(immediate = false) {
    if (!image || loading) return;
    clearTimeout(timer);
    const id = ++renderSeq;
    waiting = true;
    refreshActions();
    setStatus("正在生成像素图…");
    const send = () => {
      const value = (key) => get(key).valueAsNumber;
      const width = value("Width"), height = value("Height"), colors = value("Colors");
      if ((!Number.isNaN(width) && (!Number.isInteger(width) || width < 1 || width > MAX_GRID))
        || !Number.isInteger(height) || height < 1 || height > MAX_GRID
        || !Number.isInteger(colors) || colors < 2 || colors > 64) {
        waiting = false;
        showResult(null);
        setStatus("像素宽高须为 1–256，颜色上限须为 2–64；宽度可留空。", true);
        return;
      }
      ensureWorker().postMessage({ type: "render", id, options: {
        crop, width, height, colors, sampling: get("Sampling").value,
        background: bg.value, matte: get("Matte").value,
        tolerance: value("Tolerance"), alpha: value("Alpha"), trim: get("Trim").checked,
      } });
    };
    if (immediate) send();
    else timer = setTimeout(send, 100);
  }

  async function readFile(file) {
    if (!file) return;
    const seq = ++fileSeq;
    ++renderSeq;
    clearTimeout(timer);
    loading = true;
    waiting = false;
    refreshActions();
    setStatus("正在读取图片…");
    try {
      if (!/^image\/(png|jpeg|webp|bmp|avif|x-ms-bmp)$/.test(file.type)
        && !/\.(png|jpe?g|webp|bmp|avif)$/i.test(file.name)) throw new Error("请选择 PNG、JPG、WebP、BMP 或 AVIF 图片。");
      if (file.size > 28 * 1024 * 1024) throw new Error("图片文件请控制在 28 MB 以内。");
      const bitmap = await createImageBitmap(file);
      try {
        if (seq !== fileSeq) return;
        const { width: w, height: h } = bitmap;
        if (!w || !h || w * h > 12_000_000 || Math.max(w, h) > 8192) {
          throw new Error("原图需要小于 1200 万像素，且单边不超过 8192 px。");
        }
        source.width = w;
        source.height = h;
        const ctx = source.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bitmap, 0, 0);
        const { data } = ctx.getImageData(0, 0, w, h);
        ensureWorker().postMessage({ type: "source", image: { w, h, data } }, [data.buffer]);
        image = { w, h, name: file.name.replace(/\.[^.]+$/, "") || "像素精灵" };
        crop = drag = null;
        edits.clear();
        setMode("");
        get("Empty").hidden = true;
        sourceView.hidden = false;
        get("SourceInfo").textContent = `${w} × ${h} px`;
        get("SourceInfo").title = file.name;
        showResult(null);
        loading = false;
        schedule(true);
      } finally { bitmap.close(); }
    } catch (error) {
      if (seq === fileSeq) {
        loading = false;
        if (image && !result) schedule(true);
        refreshActions();
        setStatus("无法读取图片：" + (error.name === "InvalidStateError" ? "文件损坏或格式不受支持。" : error.message), true);
      }
    }
  }

  function coordinates(e) {
    const rect = sourceView.getBoundingClientRect();
    return {
      x: Math.min(image.w - 1, Math.max(0, Math.floor((e.clientX - rect.left) / rect.width * image.w))),
      y: Math.min(image.h - 1, Math.max(0, Math.floor((e.clientY - rect.top) / rect.height * image.h))),
    };
  }
  function updateDrag(e) {
    const { x, y } = coordinates(e), start = drag.start;
    drag.preview = { x: Math.min(x, start.x), y: Math.min(y, start.y), w: Math.abs(x - start.x) + 1, h: Math.abs(y - start.y) + 1 };
    drawCrop();
  }
  sourceView.onpointerdown = (e) => {
    if (!image || loading || !mode || e.button !== 0 || !e.isPrimary) return;
    e.preventDefault();
    if (mode === "pick") {
      const { x, y } = coordinates(e);
      const { data } = source.getContext("2d").getImageData(x, y, 1, 1);
      if (!data[3]) { setStatus("这里是透明像素，请选择有颜色的背景。", true); return; }
      get("Matte").value = "#" + Array.from(data.slice(0, 3), (v) => v.toString(16).padStart(2, "0")).join("");
      setMode("");
      schedule(true);
      return;
    }
    drag = { id: e.pointerId, start: coordinates(e) };
    sourceView.setPointerCapture(e.pointerId);
    updateDrag(e);
  };
  sourceView.onpointermove = (e) => { if (drag?.id === e.pointerId) updateDrag(e); };
  sourceView.onpointerup = (e) => {
    if (drag?.id !== e.pointerId) return;
    updateDrag(e);
    if (drag.preview.w >= 2 && drag.preview.h >= 2) crop = drag.preview;
    drag = null;
    drawCrop();
    schedule(true);
  };
  sourceView.onlostpointercapture = () => { if (drag) { drag = null; drawCrop(); } };
  for (const field of cropInputs) field.onchange = () => {
    if (!image) return;
    const [x, y, w, h] = cropInputs.map((f) => Math.round(f.valueAsNumber || 0));
    const cap = (value, min, max) => Math.max(min, Math.min(max, value));
    const cx = cap(x, 0, image.w - 1), cy = cap(y, 0, image.h - 1);
    crop = { x: cx, y: cy, w: cap(w, 1, image.w - cx), h: cap(h, 1, image.h - cy) };
    drawCrop();
    schedule(true);
  };

  function optionsChanged() {
    const w = get("Width").value, h = get("Height").value, colors = get("Colors").value;
    pressed("Fine", !w && h === "68" && colors === "32");
    pressed("Coarse", !w && h === "46" && colors === "24");
    get("MatteRow").hidden = bg.value !== "color";
    get("Tolerance").disabled = bg.value === "keep";
    get("ToleranceValue").value = get("Tolerance").value;
    get("AlphaValue").value = get("Alpha").value + "%";
    if (mode === "pick" && bg.value !== "color") setMode("");
    schedule();
  }
  const preset = (height, colors) => {
    get("Width").value = "";
    get("Height").value = height;
    get("Colors").value = colors;
    optionsChanged();
  };
  const fileName = () => `${image.name}-${result.w}x${result.h}`;
  const ignoreKeys = (e) => {
    if (dialog.open && ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key))) e.stopPropagation();
  };
  dialog.addEventListener("keydown", ignoreKeys);
  get("Close").onclick = () => dialog.close();
  get("Upload").onclick = () => fileInput.click();
  fileInput.onchange = () => { readFile(fileInput.files[0]); fileInput.value = ""; };
  dialog.addEventListener("paste", (e) => {
    const file = [...e.clipboardData.files].find((item) => item.type.startsWith("image/"));
    if (file) { e.preventDefault(); readFile(file); }
  });
  const drop = get("Drop");
  drop.ondragover = (e) => { e.preventDefault(); drop.classList.add("over"); };
  drop.ondragleave = (e) => { if (!drop.contains(e.relatedTarget)) drop.classList.remove("over"); };
  drop.ondrop = (e) => {
    e.preventDefault();
    drop.classList.remove("over");
    readFile(e.dataTransfer.files[0]);
  };
  get("CropToggle").onclick = () => {
    setMode(mode === "crop" ? "" : "crop");
    if (mode) setStatus("在原图上拖动框选，四周留少量背景。也可输入坐标和尺寸。");
    else if (crop && result && !waiting) setStatus("现在可对照裁剪后的原图和像素结果。");
  };
  get("CropReset").onclick = () => { crop = null; drawCrop(); schedule(true); };
  get("Pick").onclick = () => {
    setMode(mode === "pick" ? "" : "pick");
    if (mode) setStatus("点击原图边缘的背景取色。");
  };
  get("Fine").onclick = () => preset(68, 32);
  get("Coarse").onclick = () => preset(46, 24);
  for (const name of ["Width", "Height", "Colors", "Sampling", "Bg", "Matte", "Tolerance", "Alpha", "Trim"]) {
    get(name).addEventListener("input", optionsChanged);
  }
  get("Native").onclick = () => { native = !native; pressed("Native", native); updateFit(); };
  get("Grid").onclick = () => {
    grid = !grid;
    if (grid && native) { native = false; pressed("Native", false); }
    pressed("Grid", grid);
    updateFit();
  };
  get("PaletteReset").onclick = () => {
    edits.clear();
    showResult(result);
    get("Palette").firstElementChild?.focus();
  };
  get("Download").onclick = () => {
    const name = fileName();
    output.toBlob((blob) => {
      if (!blob) { setStatus("无法导出 PNG，请重试。", true); return; }
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url;
      a.download = name + ".png";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  };
  get("Add").onclick = async () => {
    adding = true;
    refreshActions();
    try {
      const layer = await addImageLayer(fileName(), [{ dataUrl: output.toDataURL("image/png"), duration: 100 }]);
      if (layer && dialog.open) dialog.close();
    } catch (error) { setStatus("加入图层失败：" + error.message, true); }
    finally { adding = false; refreshActions(); }
  };
  const entry = $("#btn-sprite-pixels");
  entry.onclick = () => dialog.showModal();
  entry.disabled = false;
}
