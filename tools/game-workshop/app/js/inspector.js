/* 右侧属性面板：按图层类型分支 */
import { S, $, el, clamp, t, labelFor, toast, bus, active, mountsOf, carriers, layerById, isMount, isStandalone } from "./state.js";
import { defaultOptions, scheduleRender, scheduleCarrier, viewOf } from "./render.js";
import { currentTrailLayer, keyAt, ensureKey, layoutTrailHandles, drawStage, setLayerPosition, POSITION_LIMIT } from "./stage.js";
import { loadAnimIndex, hoverPlay } from "./animthumb.js";
import { swordName } from "./sword-picker.js";
import { generatedAudioGroup, refreshAudioPanel } from "./audio-panel.js";

const KIND_NAME = {
  pixelfx: "特效图层", sword: "飞剑图层", vfxgen: "自定义特效", image: "动画图层",
  trail: "攻击拖尾", afterimage: "残影", layerfx: "图层特效", glow: "发光",
};

/* ---------------- 标签 ---------------- */
export function paramLabel(layer, key, fallback) {
  const kind = layer.type;
  const skin = layer.presetId?.split("/")[1];
  const zh =
    (kind === "trail" && (labelFor("trail.param." + key, "trail." + key, "trail." + skin + "." + key))) ||
    (kind === "afterimage" && labelFor("afterimage.param." + key, "afterimage." + key)) ||
    ((kind === "layerfx" || kind === "glow") && labelFor("layerFx.param." + key)) ||
    S.labels?.[kind + ":" + key] ||
    null;
  return zh || fallback || key;
}

/* 挂载类预设的中文名：catalog 里 nameZh 常为 null，真实名字在 mount-names.json */
function presetLabel(p) {
  return p.nameZh || S.mountNames?.[p.id]?.name || p.nameEn || p.id.split("/")[1];
}

export function optionLabel(layer, key, value) {
  const kind = layer.type;
  const zh =
    (kind === "trail" && labelFor("trail." + key + "." + value)) ||
    /* 残影和拖尾共用一批像素化/风格词条，官方只把 pixelMode 放在 trail.* 下 */
    (kind === "afterimage" && (labelFor("afterimage.style." + key + "." + value) || labelFor("trail." + key + "." + value))) ||
    /* 剑体 9 组选项（轮廓/剑尖/护手/符文…）官方词条在 sword.option.* */
    (kind === "sword" && labelFor("sword.option." + key + "." + value)) ||
    ((kind === "layerfx" || kind === "glow") && labelFor("layerFx.option." + key + "." + value)) ||
    S.labels?.[kind + ":" + key + "." + value];
  return zh || value;
}

/* ---------------- 控件 ---------------- */
function sliderRow(label, value, min, max, step, unit, onInput, fmt) {
  const row = el("div", "srow");
  const head = el("div", "row");
  head.append(el("label", null, label));
  const val = el("span", "val");
  const show = () => (val.textContent = fmt ? fmt(value) : String(value) + (unit ? " " + unit : ""));
  show();
  head.append(val);
  const input = el("input", "slider");
  input.setAttribute("aria-label", label);
  input.type = "range"; input.min = min; input.max = max; input.step = step; input.value = value;
  const paint = () => input.style.setProperty("--fill", (((value - min) / (max - min || 1)) * 100).toFixed(1) + "%");
  paint();
  input.oninput = () => { value = Number(input.value); show(); paint(); onInput(value); };
  row.append(head, input);
  return row;
}

function selectRow(label, value, options, onChange, labelFn) {
  const row = el("div", "row");
  row.append(el("label", null, label));
  const sel = el("select");
  sel.setAttribute("aria-label", label);
  for (const o of options) {
    const op = el("option", null, labelFn ? labelFn(o) : o);
    op.value = o;
    sel.append(op);
  }
  sel.value = value;
  sel.onchange = () => onChange(sel.value);
  row.append(sel);
  return row;
}

function toggleRow(label, value, onChange) {
  const lab = el("label", "checkbox");
  const c = el("input"); c.type = "checkbox"; c.checked = !!value;
  c.onchange = () => onChange(c.checked);
  lab.append(c, document.createTextNode(label));
  return lab;
}

function colorRow(label, value, onChange) {
  const row = el("div", "row");
  row.append(el("label", null, label));
  const inp = el("input");
  inp.type = "color"; inp.value = value;
  inp.oninput = () => onChange(inp.value);
  row.append(inp);
  return row;
}

function paletteName(key) {
  return S.labels?.["palette:" + key] || labelFor("fx.paletteName." + key) || key;
}

function paletteRow(label, value, onChange, names) {
  const row = el("div", "row");
  row.append(el("label", null, label));
  const sel = el("select");
  const opt = el("option", null, "（默认）");
  opt.value = "";
  sel.append(opt);
  for (const k of names) {
    const o = el("option", null, paletteName(k));
    o.value = k;
    sel.append(o);
  }
  sel.value = value || "";
  sel.onchange = () => onChange(sel.value || null);
  row.append(sel);
  return row;
}

/** 通用参数行：spec 来自 catalog.params 或 runtime.parameters */
function paramRow(spec, value, layer, onChange) {
  const label = spec.zh || paramLabel(layer, spec.key, spec.key);
  if (spec.type === "range" || spec.type === "int") {
    const min = spec.min ?? 0;
    const max = spec.max ?? (spec.type === "int" ? 100 : 2);
    const step = spec.step ?? (spec.type === "int" ? 1 : 0.01);
    const fmt = spec.unit === "percent" ? (v) => (v * 100).toFixed(0) + "%"
      : spec.unit === "x" ? (v) => v.toFixed(2) + "x"
      : spec.unit === "deg" ? (v) => v.toFixed(0) + "°"
      : spec.unit === "px" ? (v) => v.toFixed(0) + "px"
      : spec.unit === "ms" ? (v) => v.toFixed(0) + "ms"
      : (v) => String(v);
    return sliderRow(label, value, min, max, step, "", onChange, fmt);
  }
  if (spec.type === "select") {
    return selectRow(label, value, spec.options || [], onChange, (o) => optionLabel(layer, spec.key, o));
  }
  if (spec.type === "toggle") return toggleRow(label, !!value, onChange);
  if (spec.type === "color") return colorRow(label, value || "#ffffff", onChange);
  if (spec.type === "palette") return paletteRow(label, value, onChange, Object.keys(S.palettes));
  return selectRow(label, value, [String(value)], onChange);
}

/* ---------------- 面板骨架 ---------------- */
export function renderInspector() {
  const box = $("#inspector");
  box.innerHTML = "";
  const l = active();
  if (!l) {
    box.append(el("div", "empty-hint", "选择左侧图层后在此调节参数<br><br>先导入一段动画，或点击「特效」"));
    return;
  }

  /* 头 */
  const head = el("div", "insp-head");
  const title = el("div", "insp-title insp-title-actions", "◧ " + (KIND_NAME[l.type] || l.type));
  if ((isStandalone(l) || isMount(l)) && S.catalog.some((p) => p.id === l.presetId)) {
    const save = el("button", "mini", "存为预设");
    save.onclick = () => bus.emit("preset:save", l);
    title.append(save);
  }
  head.append(title);
  const nm = el("div", "insp-name");
  nm.append(el("span", null, document.createTextNode(l.name)));
  if (l.presetId) {
    const chg = el("button", "mini", "更换");
    chg.onclick = () => bus.emit("picker:open", { kind: l.type, replace: l });
    nm.append(chg);
  }
  head.append(nm);
  box.append(head);

  if (!isMount(l)) box.append(positionGroup(l));

  /* 挂载层：跟随图层 */
  if (["trail", "afterimage", "layerfx", "glow"].includes(l.type)) {
    const m = el("div", "mount-target");
    m.append(el("span", null, "效果加到"));
    const sel = el("select");
    sel.setAttribute("aria-label", "效果加到");
    for (const c of carriers(l.type)) {
      const o = el("option", null, c.name);
      o.value = c.id;
      sel.append(o);
    }
    sel.value = l.targetId;
    sel.onchange = () => {
      const previous = layerById(l.targetId);
      if (l.type === "glow" && mountsOf(sel.value).some((m) => m !== l && m.type === "glow")) {
        sel.value = l.targetId;
        toast("这个图层已经有发光了");
        return;
      }
      l.targetId = sel.value;
      if (previous) scheduleRender(previous, 0);
      scheduleRender(l, 0);
      renderInspector();
    };
    m.append(sel);
    box.append(m);
  }

  const hint = el("div", "insp-hint", hintFor(l));
  box.append(hint);

  if (l.type === "image") renderImage(box, l);
  else if (l.type === "vfxgen") renderGenerated(box, l);
  else if (l.type === "pixelfx" || l.type === "sword") renderStandalone(box, l);
  else if (l.type === "trail") renderTrail(box, l);
  else if (l.type === "afterimage") renderAfterimage(box, l);
  else if (l.type === "layerfx" || l.type === "glow") renderLayerFx(box, l);

  /* 底 */
  const foot = el("div", "insp-foot");
  if (l.type === "image") {
    const b = el("button", null, "重新导入");
    b.onclick = () => bus.emit("import:open");
    foot.append(b);
  } else if (isStandalone(l) && l.type !== "vfxgen") {
    const b = el("button", null, "转为普通图层");
    b.onclick = () => bus.emit("layer:bake", l);
    foot.append(b);
  }
  const del = el("button", "danger", "删除图层");
  del.onclick = () => bus.emit("layer:delete", l);
  foot.append(del);
  box.append(foot);
}

function hintFor(l) {
  switch (l.type) {
    case "image": return "播放已经做好的画面。可调整位置和播放速度，也能给它加效果。";
    case "trail": return "切到挥砍的某一帧，在画布上从刀柄拖到刀尖画出刀身；至少画 2 帧，刀光会按帧顺序连成轨迹。";
    case "afterimage": return "残影跟在移动角色身后；默认画在角色下面。";
    case "layerfx": return "图层特效按顺序叠加，可调作用帧范围；发光永远最后执行。";
    case "glow": return "亮部按自身颜色发光，中心过曝更炽热。永远最后叠加，无额外参数。";
    case "vfxgen": return "参数改动会重新生成整段动画。可在下方时间轴逐帧查看。";
    default: return "参数改动会自动重渲染。";
  }
}

function positionGroup(layer) {
  const group = el("div", "group");
  const title = el("div", "group-title", "位置偏移（px）");
  const reset = el("button", "mini", "重置位置");
  reset.id = "layerPositionReset";
  reset.disabled = !(layer.position?.x || layer.position?.y);
  reset.onclick = () => setLayerPosition(layer, { x: 0, y: 0 });
  title.append(reset);

  const fields = el("div", "row position-fields");
  for (const axis of ["x", "y"]) {
    const name = axis.toUpperCase();
    const label = el("label", null, name);
    const input = el("input");
    input.id = `layerPosition${name}`;
    input.type = "number";
    input.min = -POSITION_LIMIT; input.max = POSITION_LIMIT; input.step = 1;
    input.value = layer.position?.[axis] ?? 0;
    input.setAttribute("aria-describedby", "layerPositionHint");
    input.onchange = () => {
      const value = input.valueAsNumber;
      if (Number.isFinite(value)) setLayerPosition(layer, { x: 0, y: 0, ...layer.position, [axis]: value });
      input.value = layer.position?.[axis] ?? 0;
    };
    input.onkeydown = (e) => {
      if (e.key === "Escape") input.value = layer.position?.[axis] ?? 0;
      if (["Enter", "Escape"].includes(e.key)) { e.preventDefault(); input.blur(); }
    };
    label.append(input);
    fields.append(label);
  }
  const hint = el("p", "hint", "拖动画布移动当前图层。X 向右，Y 向下。");
  hint.id = "layerPositionHint";
  group.append(title, fields, hint);
  return group;
}

export function refreshLayerPosition(layer) {
  if (active() !== layer || !$("#layerPositionReset")) return;
  $("#layerPositionX").value = layer.position?.x ?? 0;
  $("#layerPositionY").value = layer.position?.y ?? 0;
  $("#layerPositionReset").disabled = !(layer.position?.x || layer.position?.y);
}

/* ---------------- 载体动画 ---------------- */
function renderImage(box, l) {
  const g = el("div", "group");
  g.append(el("div", "group-title", "素材"));
  const frames = l.srcFrames || [];
  const total = frames.reduce((a, f) => a + (f.duration || 0), 0);
  g.append(infoRow("帧数", frames.length + " 帧"));
  g.append(infoRow("单元格", frames[0] ? `${frames[0].w}×${frames[0].h}` : "—"));
  g.append(infoRow("总时长", (total / 1000).toFixed(2) + " 秒"));
  g.append(infoRow("挂载特效", mountsOf(l.id).length + " 个"));
  g.append(toggleRow("循环播放", l.loop !== false, (value) => {
    if (value) delete l.loop;
    else l.loop = false;
    bus.emit("project:edited");
    if (l.options?.audioEdit?.asset) scheduleRender(l, 0);
  }));
  box.append(g);
  box.append(generatedAudioGroup());
  refreshAudioPanel(l);

  const g2 = el("div", "group");
  g2.append(el("div", "group-title", "统一帧时长"));
  let dur = frames[0]?.duration || 100;
  g2.append(sliderRow("每帧(ms)", dur, 10, 500, 1, "", (v) => {
    dur = v;
    for (const f of l.srcFrames) f.duration = v;
    scheduleRender(l, 60);
  }));
  box.append(g2);

  if (l.warn) {
    const w = el("div", "group");
    w.append(el("div", "group-title", "提示"));
    w.append(el("p", "hint", "⚠ " + l.warn));
    box.append(w);
  }
}

function infoRow(k, v) {
  const r = el("div", "row");
  r.append(el("label", null, k), el("span", "val", v));
  return r;
}

/* ---------------- vfx-gen ---------------- */
function generatedPaletteGroup(layer, preset, options) {
  const group = el("div", "group");
  const title = el("div", "group-title", "配色板");
  const current = el("span", "sub");
  current.setAttribute("aria-live", "polite");
  title.append(current);
  const swatches = el("div", "swatches generated-swatches");
  swatches.setAttribute("aria-label", "自定义特效配色板");
  swatches.setAttribute("role", "group");
  const edit = el("details", "generated-palette-edit");
  edit.open = !!S.generatedPaletteOpen;
  edit.ontoggle = () => { S.generatedPaletteOpen = edit.open; };
  const levels = el("div", "palette-levels");
  edit.append(el("summary", null, "编辑色阶"), levels);
  const actions = el("div", "palette-actions");
  const reset = el("button", "mini", "恢复预设原色");
  const clear = el("button", "mini", "还原当前色板");
  actions.append(reset, clear);
  group.append(title, swatches, edit, actions);

  const labelOf = (choice) => choice.label ?? paletteName(choice.key);
  const selected = () => preset.palettes.find((p) => p.id === (options.palette ?? preset.defaults.palette))
    ?? preset.palettes[0];
  const colorsOf = () => options.paletteColors ?? selected().colors;
  const gradient = (colors) => `linear-gradient(90deg,${colors.join(",")})`;
  const buttons = preset.palettes.map((choice) => {
    const button = el("button", "swatch");
    const name = (choice.key ? "工坊 · " : "") + labelOf(choice);
    button.title = name;
    button.setAttribute("aria-label", name);
    button.onclick = () => {
      if (choice.id === selected().id) return;
      options.palette = choice.id;
      delete options.paletteColors;
      refresh();
      scheduleRender(layer, 0);
    };
    swatches.append(button);
    return { button, choice };
  });
  const inputs = selected().colors.map((_, index) => {
    const item = el("label", "palette-level");
    const input = el("input");
    input.type = "color";
    input.setAttribute("aria-label", `第 ${index + 1} 阶颜色`);
    input.oninput = () => {
      const colors = [...colorsOf()];
      if (colors[index] === input.value) return;
      colors[index] = input.value;
      options.paletteColors = colors;
      refresh();
      scheduleRender(layer);
    };
    item.append(input, el("span", null, String(index + 1)));
    levels.append(item);
    return input;
  });
  function refresh() {
    const active = selected();
    const colors = colorsOf();
    current.textContent = labelOf(active) + (options.paletteColors ? " · 已微调" : "");
    for (const { button, choice } of buttons) {
      const activeChoice = choice.id === active.id;
      button.classList.toggle("on", activeChoice);
      button.setAttribute("aria-pressed", String(activeChoice));
      button.style.background = gradient(activeChoice ? colors : (S.palettes[choice.key] ?? choice.colors));
    }
    for (const [i, input] of inputs.entries()) {
      if (input.value !== colors[i]) input.value = colors[i];
      input.title = `第 ${i + 1} 阶 · ${colors[i]}`;
    }
    reset.disabled = active.id === preset.defaults.palette && !options.paletteColors;
    clear.disabled = !options.paletteColors;
  }
  reset.onclick = () => {
    options.palette = preset.defaults.palette;
    delete options.paletteColors;
    refresh();
    scheduleRender(layer, 0);
  };
  clear.onclick = () => {
    delete options.paletteColors;
    refresh();
    scheduleRender(layer, 0);
  };
  refresh();
  return group;
}

function renderGenerated(box, layer) {
  const preset = S.catalog.find((p) => p.id === layer.presetId);
  if (preset) layer.options ??= defaultOptions(preset);
  box.append(generatedAudioGroup());
  const group = el("div", "group");
  group.append(el("div", "group-title", "生成参数"));
  const status = el("p", "hint");
  status.id = "vfxgenStatus";
  status.setAttribute("role", "status");
  group.append(status);
  box.append(group);
  refreshGeneratedStatus(layer);
  if (!preset) return;

  const options = layer.options ??= defaultOptions(preset);
  const set = (key, value) => {
    options[key] = value;
    scheduleRender(layer);
  };
  if (preset.palettes.length) group.before(generatedPaletteGroup(layer, preset, options));
  for (const [title, specs, hint] of [
    ["外观组合", preset.appearance, "可独立混搭。切换外观会重绘特效，角色动作和命中停顿保持原样。"],
    ["声音组合", preset.sound, preset.soundHint],
  ]) {
    if (!specs?.length) continue;
    const section = el("div", "group");
    section.append(el("div", "group-title", title));
    for (const { label, key, default: fallback, choices } of specs) {
      section.append(selectRow(label, options[key] ?? fallback, choices.map(p => p.id),
        value => set(key, value), id => choices.find(p => p.id === id).label));
    }
    if (hint) section.append(el("p", "hint", hint));
    group.before(section);
  }
  for (const spec of preset.controls) {
    if (spec.min === spec.max) continue;
    const value = options[spec.key] ?? spec.default;
    if (spec.key === "seed") {
      const row = el("div", "row");
      const label = el("label", null, spec.label);
      const input = el("input");
      input.id = "vfxgenSeed";
      label.htmlFor = input.id;
      input.type = "number";
      input.min = spec.min; input.max = spec.max; input.step = 1; input.value = value;
      input.required = true;
      input.onchange = () => {
        if (!input.reportValidity()) { input.value = options.seed ?? spec.default; return; }
        set(spec.key, input.valueAsNumber);
      };
      row.append(label, input);
      group.append(row);
      continue;
    }
    const unit = spec.key.endsWith("Stop") || spec.key === "chargeFrames" ? "帧" : "";
    group.append(sliderRow(spec.label, value, spec.min, spec.max, spec.step, unit, (next) => set(spec.key, next)));
  }
}

export function refreshGeneratedStatus(layer) {
  if (layer?.type !== "vfxgen" || layer !== active()) return;
  refreshAudioPanel(layer);
  const status = $("#vfxgenStatus");
  if (!status) return;
  const v = viewOf(layer);
  status.textContent = layer.pending ? "正在生成预览…" : layer.error ? layer.error : v
    ? `${v.cell.w}×${v.cell.h} · ${v.frames.length} 帧 · ${v.totalMs} ms · ${v.loop ? "循环" : "单次播放"}`
    : "等待生成预览…";
}

export function refreshEffectRange(source) {
  const layer = active();
  if (layer?.type !== "layerfx" || layer.targetId !== source.id) return;
  const end = $('#inspector input[aria-label="结束帧"]');
  const max = (viewOf(source)?.frames.length || 1) - 1;
  if (end && Number(end.max) !== max) renderInspector();
}

/* ---------------- 独立特效 / 飞剑 ---------------- */
function renderStandalone(box, l) {
  const preset = S.catalog.find((p) => p.id === l.presetId);

  /* 配色 */
  const gPal = el("div", "group");
  gPal.append(el("div", "group-title", "配色"));
  const sw = el("div", "swatches");
  const names = Object.keys(S.palettes);
  const list = [null, ...(S.paletteOpen ? names : names.slice(0, 7))];
  for (const key of list) {
    const b = el("button", "swatch" + ((l.options.palette || null) === key ? " on" : ""));
    if (key === null) {
      b.style.background = "linear-gradient(90deg,#2a1150,#6f2cc0,#cfa6ff)";
      b.title = "原色（预设默认）";
    } else {
      const stops = S.palettes[key];
      b.style.background = `linear-gradient(90deg,${stops.map((c, i) => `${c} ${(i / (stops.length - 1)) * 100}%`).join(",")})`;
      b.title = paletteName(key);
    }
    b.setAttribute("aria-label", b.title);
    b.setAttribute("aria-pressed", String((l.options.palette || null) === key));
    b.onclick = () => { l.options.palette = key; renderInspector(); scheduleRender(l, 0); };
    sw.append(b);
  }
  gPal.append(sw);
  const more = el("button", "mini", S.paletteOpen ? "收起 ▴" : "更多 ▾");
  more.onclick = () => { S.paletteOpen = !S.paletteOpen; renderInspector(); };
  gPal.append(more);
  if (l.options.swordAppearance) gPal.append(el("p", "hint", "配色作用于飞剑特效，贴图剑体保留图片原色。"));
  box.append(gPal);

  /* 时间 */
  const gT = el("div", "group");
  gT.append(el("div", "group-title", "时间"));
  gT.append(sliderRow("帧数", l.options.frameCount, 1, 240, 1, "", (v) => { l.options.frameCount = v; scheduleRender(l); }));
  gT.append(sliderRow("每帧(ms)", l.options.frameMs, 10, 200, 1, "", (v) => { l.options.frameMs = v; scheduleRender(l); }));
  gT.append(infoRow("时长", (l.options.frameCount * l.options.frameMs / 1000).toFixed(2) + " 秒"));
  const tools = el("div", "row");
  const orig = el("button", "mini", "恢复原速");
  orig.onclick = () => {
    const d = defaultOptions(preset);
    l.options.frameCount = d.frameCount;
    l.options.frameMs = d.frameMs;
    renderInspector();
    scheduleRender(l, 0);
  };
  tools.append(orig);
  gT.append(tools);
  gT.append(toggleRow("循环播放", l.options.loop !== false, (v) => { l.options.loop = v; }));
  box.append(gT);

  /* 变换 */
  const gX = el("div", "group");
  gX.append(el("div", "group-title", "变换"));
  gX.append(sliderRow("缩放", l.options.scale, 1, 8, 1, "", (v) => { l.options.scale = v; scheduleRender(l); }, (v) => v + "x"));
  gX.append(sliderRow("角度", l.options.angle, -180, 180, 1, "", (v) => { l.options.angle = v; scheduleRender(l); }, (v) => v + "°"));
  gX.append(sliderRow("随机种子", l.options.seed, 0, 99, 1, "", (v) => { l.options.seed = v; scheduleRender(l); }));
  box.append(gX);

  /* 特效参数 */
  const gP = el("div", "group");
  gP.append(el("div", "group-title", "特效参数"));
  // 这套预设的绘制代码根本不会读的参数，不显示（否则调了没反应）
  const dead = new Set(S.paramValid?.[l.presetId] || []);
  for (const p of preset?.params || []) {
    if (dead.has(p.key)) continue;
    const v = l.options.params?.[p.key] ?? p.default;
    gP.append(paramRow(p, v, l, (nv) => { l.options.params[p.key] = nv; scheduleRender(l); }));
  }
  if (dead.size) {
    const names = (preset?.params || []).filter((p) => dead.has(p.key)).map((p) => p.zh || p.key);
    gP.append(el("p", "hint", `这套预设不使用 ${names.length} 个参数，已隐藏（${names.join("、")}）`));
  }
  gP.append(toggleRow("水平翻转", l.options.flip, (v) => { l.options.flip = v; scheduleRender(l); }));
  gP.append(sliderRow("光晕强度", l.options.light, 0, 2, 0.05, "", (v) => { l.options.light = v; scheduleRender(l); }, (v) => v.toFixed(2)));
  box.append(gP);

  if (l.type === "sword") renderSword(box, l);
}

/* ---------------- 飞剑 · 剑体外观 ---------------- */
function specKey(spec) {
  if (!spec) return "";
  return JSON.stringify(Object.keys(spec).sort().map((k) => [k, spec[k]]));
}

/* 剑体预设排序：9 款命名款按固定顺序在前，sword-N 按数字排后面 */
const BLADE_NAMED = ["spirit", "frost", "crimson", "bamboo", "dusk", "gold-rune", "disc", "ring-disc", "giant"];
function bladeOrder(id) {
  const m = /^sword-(\d+)$/.exec(id);
  if (m) return 1000 + Number(m[1]);
  const i = BLADE_NAMED.indexOf(id);
  return i >= 0 ? i : 500;
}

/* 随机一把：拿一款预设做底，再按参数表抖动。
 * 全字段纯随机出来的剑多半难看（剑身 8px、护手比剑还宽），所以是「有底座的随机」。 */
function rerollSword(l) {
  const sw = S.sword;
  const ids = Object.keys(sw.presets);
  const draw = () => sw.presets[ids[Math.floor(Math.random() * ids.length)]].spec;
  const spec = JSON.parse(JSON.stringify(draw()));
  const rnd = (a, b) => a + Math.random() * (b - a);
  const snap = (v, step) => Math.round(v / step) * step;

  for (const g of sw.groups) {
    for (const p of g.params) {
      const cur = spec[p.key];
      if (p.type === "range") {
        if (Math.random() < 0.45) continue;          // 一部分保留底值，整体不至于乱跳
        const step = p.step || 1;
        const base = Number(cur) || 0;
        const lo = Math.max(p.min ?? 0, base * 0.7);
        const hi = Math.min(p.max ?? (base * 2 + step), base * 1.35 + step);
        spec[p.key] = Number(snap(rnd(Math.min(lo, hi), Math.max(lo, hi)), step).toFixed(3));
      } else if (p.type === "select") {
        // 符文默认多是「无」，给它更低一点的重掷概率，摇出来的剑才有花纹
        if (Math.random() < (p.key === "runes" ? 0.6 : 0.5)) continue;
        const opts = (p.options || []).filter((o) => o !== "none");
        if (opts.length) spec[p.key] = opts[Math.floor(Math.random() * opts.length)];
      } else if (p.type === "color") {
        if (Math.random() < 0.5) continue;
        const d = draw();
        if (d && d[p.key]) spec[p.key] = d[p.key];
      } else if (p.type === "toggle") {
        if (Math.random() < 0.25) spec[p.key] = !spec[p.key];
      }
    }
  }
  // 两个硬约束：有符文必须开血槽；镂空只在圆盘护手下有意义
  if (spec.runes && spec.runes !== "none") spec.fuller = "channel";
  if (spec.guard !== "disc") spec.discRing = 0;

  l.options.sword = spec;
  const box2 = $("#inspector");
  const top = box2.scrollTop;
  renderInspector();
  box2.scrollTop = top;
  scheduleRender(l, 0);
  toast("换了一把随机剑体", "ok");
}

function renderSword(box, l) {
  const sw = S.sword;
  if (!sw?.groups) return;
  const openLooks = () => bus.emit("picker:open", { kind: "sword", replace: l });
  if (l.options.swordAppearance) {
    const group = el("div", "group");
    group.append(el("div", "group-title", "剑体外观"));
    const look = S.swordSprites?.find((a) => a.id === l.options.swordAppearance);
    const current = el("div", "sword-inspector-look");
    if (look) {
      const image = el("img");
      image.src = look.url;
      image.alt = "";
      current.append(image);
    }
    current.append(el("span", null, document.createTextNode(swordName(l.options.swordAppearance))));
    const edit = el("button", "mini", "更换剑体外观");
    edit.onclick = openLooks;
    group.append(current, edit);
    box.append(group);
    return;
  }
  const presetIds = Object.keys(sw.presets);
  const curKey = specKey(l.options.sword);
  const hit = presetIds.find((id) => specKey(sw.presets[id].spec) === curKey);

  const gS = el("div", "group");
  gS.append(el("div", "group-title", "剑体外观", el("span", "sub", `${presetIds.length} 款`)));

  // 19 格缩略图（图由 build-thumbs-mount.mjs 出到 /thumbs/blade__*.png，悬停播条带）
  const grid = el("div", "blade-grid");
  loadAnimIndex();
  for (const id of presetIds.slice().sort((a, b) => bladeOrder(a) - bladeOrder(b) || String(a).localeCompare(String(b)))) {
    const cell = el("button", "blade-cell" + (hit === id ? " on" : ""));
    cell.type = "button";
    const thumb = el("div", "blade-thumb");
    const img = el("img");
    img.src = `/thumbs/blade__${id}.png`;
    img.alt = "";
    img.loading = "lazy";
    thumb.append(img);
    cell.append(thumb, el("span", null, sw.presets[id].zh));
    hoverPlay(thumb, "blade/" + id);
    cell.onclick = () => {
      l.options.sword = JSON.parse(JSON.stringify(sw.presets[id].spec));
      const box2 = $("#inspector");
      const top = box2.scrollTop;
      renderInspector();
      box2.scrollTop = top;
      scheduleRender(l, 0);
    };
    grid.append(cell);
  }
  gS.append(grid);

  if (!hit && curKey) {
    gS.append(el("p", "hint", "当前剑体已被单独调整过。"));
  } else if (!hit) {
    gS.append(el("p", "hint", "这套飞剑效果用自己内置的剑。点一款剑体即可接管，之后能逐项微调。"));
  }

  const acts = el("div", "blade-acts");
  const edit = el("button", "mini", "选用或新增贴图外观");
  edit.onclick = openLooks;
  acts.append(edit);
  const rnd = el("button", "mini", "随机一把");
  rnd.title = "在 19 款剑体的基础上随机组合剑身、护手、符文和配色，每点一次换一把";
  rnd.onclick = () => rerollSword(l);
  acts.append(rnd);
  if (l.options.sword) {
    const clear = el("button", "mini", "用回自带的剑");
    clear.onclick = () => {
      l.options.sword = null;
      renderInspector();
      scheduleRender(l, 0);
    };
    acts.append(clear);
  }
  gS.append(acts);
  box.append(gS);

  const refSpec = l.options.sword || sw.presets[presetIds[0]].spec;
  const rows = [];
  const seed = () => {
    if (!l.options.sword) {
      l.options.sword = JSON.parse(JSON.stringify(refSpec));
      for (const r of rows) r.classList.remove("off");
    }
    return l.options.sword;
  };
  // 有些参数要先打开别的开关才生效（符文要血槽、圆盘镂空要圆盘护手…），灰掉并说明
  const COND = {
    channelWidth: (s) => s.fuller === "channel",
    channelEnd: (s) => s.fuller === "channel",
    runes: (s) => s.fuller === "channel",
    runeScale: (s) => s.fuller === "channel" && s.runes !== "none",
    runeGap: (s) => s.fuller === "channel" && s.runes !== "none",
    rune: (s) => s.fuller === "channel" && s.runes !== "none",
    runeGlow: (s) => s.fuller === "channel" && s.runes !== "none",
    seed: (s) => s.fuller === "channel" && s.runes !== "none",
    discRing: (s) => s.guard === "disc",
    collarHeight: (s) => (s.collarWidth ?? 0) > 0,
    collarShape: (s) => (s.collarWidth ?? 0) > 0,
    gemSize: (s) => s.gem !== false,
    gemShape: (s) => s.gem !== false,
    gemColor: (s) => s.gem !== false,
  };
  const WHY = {
    channelWidth: "先把「剑脊」设为血槽",
    channelEnd: "先把「剑脊」设为血槽",
    runes: "先把「剑脊」设为血槽",
    runeScale: "先把「剑脊」设为血槽，且符文不为「无」",
    runeGap: "先把「剑脊」设为血槽，且符文不为「无」",
    rune: "先把「剑脊」设为血槽，且符文不为「无」",
    runeGlow: "先把「剑脊」设为血槽，且符文不为「无」",
    seed: "先把「剑脊」设为血槽，且符文不为「无」",
    discRing: "先把「护手」样式设为圆盘",
    collarHeight: "先把「剑格」宽度调到 0 以上",
    collarShape: "先把「剑格」宽度调到 0 以上",
    gemSize: "先勾选「宝石 · 显示」",
    gemShape: "先勾选「宝石 · 显示」",
    gemColor: "先勾选「宝石 · 显示」",
  };
  const SWITCH = new Set(["fuller", "guard", "collarWidth", "gem", "runes"]);
  const curSpec = () => l.options.sword || refSpec;

  for (const g of sw.groups) {
    const gb = el("div", "group");
    gb.append(el("div", "group-title", g.zh));
    for (const p of g.params) {
      const v = curSpec()[p.key] ?? p.default;
      const rowEl = paramRow(p, v, l, (nv) => {
        seed()[p.key] = nv;
        // 这几个参数是开关，改了会让别的参数变有效/失效，重建面板刷新灰化
        if (SWITCH.has(p.key)) {
          const box2 = $("#inspector");
          const top = box2.scrollTop;
          renderInspector();
          box2.scrollTop = top;
        }
        scheduleRender(l);
      });
      // 未接管剑体 → 全部只读；有条件依赖且当前不满足 → 灰掉并说明
      const cond = COND[p.key];
      const off = !l.options.sword || (cond ? !cond(curSpec()) : false);
      if (off) {
        rowEl.classList.add("off");
        if (l.options.sword && WHY[p.key]) rowEl.title = WHY[p.key];
      }
      rows.push(rowEl);
      gb.append(rowEl);
    }
    box.append(gb);
  }
  if (Object.keys(WHY).length) {
    box.append(el("p", "hint", "灰掉的参数要先把对应的开关打开（剑脊 = 血槽、护手 = 圆盘、剑格宽度 > 0、宝石显示）。"));
  }
}

/* ---------------- 攻击拖尾 ---------------- */
const TRAIL_GROUPS = {
  "刀光形状": ["plane", "shape", "turn", "width", "taper", "fade", "squash", "tilt"],
  "长度与消散": ["lengthPx", "dissolveMs", "subdivisions"],
  "外观": ["opacity", "glow", "palette", "pixelMode", "seed"],
  "尾缘与粒子": ["particles", "sparkle", "core", "streaks", "tailPalette", "accentPalette"],
};

function renderTrail(box, l) {
  const preset = S.catalog.find((p) => p.id === l.presetId);
  const rt = S.runtime?.[l.presetId];
  const skin = l.presetId?.split("/")[1];

  /* 皮肤 */
  const gS = el("div", "group");
  gS.append(el("div", "group-title", "刀光皮肤"));
  const row = el("div", "row");
  row.append(el("label", null, "外观"));
  const sel = el("select");
  for (const p of S.catalog.filter((x) => x.kind === "trail")) {
    const o = el("option", null, p.nameZh || p.nameEn);
    o.value = p.id;
    sel.append(o);
  }
  sel.value = l.presetId;
  sel.onchange = () => {
    const np = S.catalog.find((x) => x.id === sel.value);
    const keys = l.options.keys;
    l.presetId = np.id;
    l.name = np.nameZh || np.nameEn;
    l.options = defaultOptions(np);
    l.options.keys = keys;
    renderInspector();
    scheduleCarrier(l, 0);
  };
  row.append(sel);
  gS.append(row);
  box.append(gS);

  /* 刀身标注 */
  const gK = el("div", "group");
  const keys = l.options.keys || [];
  gK.append(el("div", "group-title", "关键刀身", el("span", "sub", `${keys.length} 笔`)));
  const status = el("p", "hint",
    keys.length >= 2
      ? `已画 ${keys.length} 笔：${keys.map((k) => "#" + (k.index + 1)).join(" ")}`
      : "至少需要 2 笔。切到不同帧各画一笔，刀光会在帧间连成轨迹。");
  gK.append(status);

  const btnRow = el("div", "row");
  const editBtn = el("button", "mini" + (S.trailEdit ? " on" : ""), S.trailEdit ? "结束标注" : "开始标注");
  editBtn.onclick = () => {
    S.trailEdit = !S.trailEdit;
    if (S.trailEdit) {
      const carrier = layerById(l.targetId);
      const v = viewOf(carrier);
      ensureKey(l, S.frame, v?.cell.w || 64, v?.cell.h || 64);
    }
    renderInspector();
    drawStage();
    layoutTrailHandles();
  };
  btnRow.append(editBtn);

  const copyBtn = el("button", "mini", "复制上一笔");
  copyBtn.onclick = () => {
    const prev = [...keys].reverse().find((k) => k.index < S.frame) || keys[0];
    if (!prev) return toast("还没有任何一笔", "err");
    const k = ensureKey(l, S.frame, 64, 64);
    k.stick = { ...prev.stick };
    layoutTrailHandles();
    scheduleCarrier(l, 60);
    renderInspector();
  };
  btnRow.append(copyBtn);

  const delBtn = el("button", "mini", "删除本帧");
  delBtn.onclick = () => {
    l.options.keys = keys.filter((k) => k.index !== S.frame);
    layoutTrailHandles();
    scheduleCarrier(l, 60);
    renderInspector();
  };
  btnRow.append(delBtn);
  gK.append(btnRow);

  const k = keyAt(l, S.frame);
  if (k) {
    gK.append(infoRow("当前帧刀柄", `${k.stick.ax}, ${k.stick.ay}`));
    gK.append(infoRow("当前帧刀尖", `${k.stick.bx}, ${k.stick.by}`));
  }
  box.append(gK);

  /* 图层位置 */
  const gL = el("div", "group");
  gL.append(el("div", "group-title", "图层位置"));
  gL.append(selectRow("拖尾画在", l.options.behind === true ? "back" : "front",
    ["front", "back"], (v) => {
      l.options.behind = v === "back";
      scheduleCarrier(l, 0);
    }, (v) => (v === "back" ? "角色后面" : "角色前面")));
  gL.append(toggleRow("远侧半圈自动放到身后", !!l.options.splitDepth, (v) => {
    l.options.splitDepth = v;
    scheduleCarrier(l, 0);
  }));
  box.append(gL);

  /* 参数分组 */
  const params = rt?.parameters || [];
  const used = new Set();
  for (const [title, keysWant] of Object.entries(TRAIL_GROUPS)) {
    const specs = params.filter((p) => keysWant.includes(p.key));
    if (!specs.length) continue;
    const g = el("div", "group");
    g.append(el("div", "group-title", title));
    for (const sp of specs) {
      used.add(sp.key);
      const v = l.options[sp.key] ?? sp.default;
      g.append(paramRow(sp, v, l, (nv) => { l.options[sp.key] = nv; scheduleCarrier(l); }));
    }
    box.append(g);
  }
  const rest = params.filter((p) => !used.has(p.key) && p.type !== "array");
  if (rest.length) {
    const g = el("div", "group");
    g.append(el("div", "group-title", "其它"));
    for (const sp of rest) {
      const v = l.options[sp.key] ?? sp.default;
      g.append(paramRow(sp, v, l, (nv) => { l.options[sp.key] = nv; scheduleCarrier(l); }));
    }
    box.append(g);
  }

  /* 皮肤专属参数 */
  const skinGroups = rt?.skins?.[skin];
  const skinVals = l.options[skin] || (l.options[skin] = {});
  for (const sg of skinGroups || []) {
    const g = el("div", "group");
    const title = labelFor(`trail.${skin}Group.${sg.id}`) || sg.id;
    g.append(el("div", "group-title", `🎨 ${title}`));
    for (const sp of sg.specs || []) {
      const v = skinVals[sp.key] ?? sp.default;
      g.append(paramRow(sp, v, l, (nv) => { skinVals[sp.key] = nv; scheduleCarrier(l); }));
    }
    box.append(g);
  }
}

/* ---------------- 残影 ---------------- */
const AFTER_GROUPS = {
  "数量与位置": ["count", "spacing", "placement", "driftX", "driftY", "wrap"],
  "外观": ["colorMode", "color", "tint", "opacity", "palette", "form", "fadeCurve"],
  "风格": ["pixelMode", "dissolve", "smear", "scale", "glow"],
  "粒子": ["particles", "particleStyle", "particlePalette"],
  "其它": ["seed"],
};

function renderAfterimage(box, l) {
  const rt = S.runtime?.[l.presetId];
  const params = rt?.parameters || [];

  const list = S.catalog.filter((x) => x.kind === "afterimage");
  const gS = el("div", "group");
  gS.append(el("div", "group-title", "预设外观", el("span", "sub", `${list.length} 款`)));
  const grid = el("div", "af-grid");
  for (const p of list) {
    const cell = el("button", "af-cell" + (p.id === l.presetId ? " on" : ""));
    cell.type = "button";
    const img = el("img");
    img.src = `/thumbs/${p.id.replace(/\//g, "__")}.png`;
    img.alt = "";
    img.loading = "lazy";
    cell.append(img, el("span", null, presetLabel(p)));
    cell.onclick = () => {
      if (p.id === l.presetId) return;
      l.presetId = p.id;
      l.name = presetLabel(p);
      l.options = defaultOptions(p);
      renderInspector();
      scheduleCarrier(l, 0);
    };
    grid.append(cell);
  }
  gS.append(grid);
  const desc = S.mountNames?.[l.presetId]?.desc;
  if (desc) gS.append(el("p", "hint", desc));
  box.append(gS);

  const used = new Set();
  for (const [title, want] of Object.entries(AFTER_GROUPS)) {
    const specs = params.filter((p) => want.includes(p.key));
    if (!specs.length) continue;
    const g = el("div", "group");
    g.append(el("div", "group-title", title));
    for (const sp of specs) {
      used.add(sp.key);
      const v = l.options[sp.key] ?? sp.default;
      g.append(paramRow(sp, v, l, (nv) => { l.options[sp.key] = nv; scheduleCarrier(l); }));
    }
    box.append(g);
  }
  const rest = params.filter((p) => !used.has(p.key) && p.type !== "array");
  if (rest.length) {
    const g = el("div", "group");
    g.append(el("div", "group-title", "其它"));
    for (const sp of rest) {
      const v = l.options[sp.key] ?? sp.default;
      g.append(paramRow(sp, v, l, (nv) => { l.options[sp.key] = nv; scheduleCarrier(l); }));
    }
    box.append(g);
  }

  const gL = el("div", "group");
  gL.append(el("div", "group-title", "图层位置"));
  gL.append(selectRow("残影画在", l.options.behind === false ? "front" : "back",
    ["back", "front"], (v) => { l.options.behind = v === "back"; scheduleCarrier(l, 0); },
    (v) => (v === "back" ? "原画面后面" : "原画面前面")));
  box.append(gL);
}

/* ---------------- 图层特效 / 发光 ---------------- */
function renderLayerFx(box, l) {
  const rt = S.runtime?.[l.presetId || "layerfx/glow"];
  const carrier = layerById(l.targetId);
  const n = viewOf(carrier)?.frames.length || 1;

  const gR = el("div", "group");
  gR.append(el("div", "group-title", "作用范围", el("span", "sub", l.type === "glow" ? "整段" : "")));
  if (l.type !== "glow") {
    const from = clamp(l.options.from ?? 0, 0, n - 1);
    gR.append(sliderRow("起始帧", from, 0, Math.max(0, n - 1), 1, "", (v) => {
      l.options.from = v;
      if (l.options.to !== null && l.options.to < v) l.options.to = v;
      scheduleCarrier(l);
    }, (v) => `第 ${v + 1} 帧`));

    const toVal = clamp(l.options.to ?? n - 1, from, n - 1);
    gR.append(sliderRow("结束帧", toVal, 0, Math.max(0, n - 1), 1, "", (v) => {
      l.options.to = v;
      scheduleCarrier(l);
    }, (v) => `第 ${v + 1} 帧`));

    gR.append(infoRow("作用范围", `第 ${from + 1}–${toVal + 1} 帧 / 共 ${n} 帧`));
    gR.append(toggleRow("倒放（消失变出现）", !!l.options.reverse, (v) => { l.options.reverse = v; scheduleCarrier(l, 0); }));
    gR.append(toggleRow("结束后保持空白", l.options.hold !== false, (v) => { l.options.hold = v; scheduleCarrier(l, 0); }));
  }
  box.append(gR);

  const params = rt?.parameters || [];
  if (params.length) {
    const g = el("div", "group");
    g.append(el("div", "group-title", l.type === "glow" ? "发光参数" : "特效参数"));
    const vals = l.options.params || (l.options.params = {});
    for (const sp of params) {
      const v = vals[sp.key] ?? sp.default;
      g.append(paramRow(sp, v, l, (nv) => { vals[sp.key] = nv; scheduleCarrier(l); }));
    }
    box.append(g);
  }

  const descKey = (l.presetId || "layerfx/glow").replace("layerfx/", "");
  const desc = labelFor(`layerFx.item.${descKey}.desc`);
  if (desc) {
    const g = el("div", "group");
    g.append(el("p", "hint", desc));
    box.append(g);
  }

  if (l.type === "layerfx" && carrier?.type === "image") {
    const gB = el("div", "group");
    gB.append(el("div", "group-title", "合并"));
    const b = el("button", "mini", "合并到图层");
    b.onclick = () => bus.emit("layer:merge", l);
    gB.append(b);
    gB.append(el("p", "hint", "只烘焙当前特效，其余挂载保留。为保持叠加顺序，请从最先应用的特效开始合并。"));
    box.append(gB);
  }
}
