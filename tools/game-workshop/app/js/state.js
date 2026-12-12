/* 状态与工具：全局单例，其他模块只读引用 */
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) {
    if (html instanceof Node) n.append(html);
    else n.innerHTML = html;
  }
  return n;
};
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const uid = (p = "L") => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 4);
export const round = (v, n = 2) => Number(Number(v).toFixed(n));

/* ---------------- 事件总线：解耦渲染与 UI ---------------- */
const handlers = new Map();
export const bus = {
  on(evt, fn) {
    if (!handlers.has(evt)) handlers.set(evt, new Set());
    handlers.get(evt).add(fn);
    return () => handlers.get(evt)?.delete(fn);
  },
  emit(evt, payload) {
    for (const fn of handlers.get(evt) || []) {
      try { fn(payload); } catch (e) { console.error("[bus]", evt, e); }
    }
  },
};

/* ---------------- 页签 ---------------- */
export const TABS = [
  { key: "pixelfx", label: "特效", icon: "✦", kinds: ["pixelfx"], mount: false },
  { key: "vfxgen", label: "工坊原创", icon: "◇", kinds: ["vfxgen"], mount: false },
  { key: "trail", label: "攻击拖尾", icon: "⟋", kinds: ["trail"], mount: true },
  { key: "sword", label: "飞剑", icon: "◆", kinds: ["flying-sword"], mount: false },
  { key: "afterimage", label: "残影", icon: "≡", kinds: ["afterimage"], mount: true },
  { key: "layerfx", label: "图层特效", icon: "◫", kinds: ["layerfx"], mount: true },
  { key: "glow", label: "发光", icon: "☀", kinds: [], mount: true },
];

export const GROUP_ZH = {
  melee: "近战", impacts: "命中", groundhits: "地面冲击", explosions: "爆炸", fire: "火焰",
  ice: "冰霜", lightning: "雷电", holy: "神圣", shadow: "暗影", arcane: "奥术",
  projectiles: "远程投掷", nature: "自然", spawn: "出生/消失", emerge: "出现", water: "水",
  status: "状态", scifi: "科幻", weather: "天气", pickups: "拾取物", critters: "小生物",
  ui: "界面", transitions: "转场", moves: "连招", swords: "飞剑", blade: "剑体",
  trail: "刀光皮肤", afterimage: "残影", layerfx: "图层特效",
  vfxgen: "工坊原创",
  vanish: "消失", appear: "出现", stylize: "风格化", state: "状态",
};

/* 图层特效分组中文名 */
export const LAYERFX_GROUP = { vanish: "消失", appear: "出现", state: "状态", stylize: "风格化" };

/* ---------------- 全局状态 ---------------- */
export const S = {
  catalog: [],            // 326 个预设（含中文名、参数定义）
  palettes: {},           // 27 组色阶
  i18n: {},               // frameWorkshop.* 中英词条
  runtime: null,          // 55 个挂载类预设的参数规格
  mountNames: null,       // 挂载类中文名
  labels: null,           // 补译词条
  sword: null,            // 剑体规格 + 19 套剑体预设
  paramValid: null,       // 每个预设有哪几个参数是死的（绘制代码不读），不显示
  cap: { ffmpeg: false },

  tab: "pixelfx",
  project: { name: "未命名工程", layers: [], activeId: null },
  frame: 0,
  zoom: 8,
  autoFit: true,
  onion: false,
  playing: false,
  selection: new Set(),   // 多选帧
  selAnchor: 0,           // Shift 范围选的起点
  trackMode: false,       // 帧条 / 轨道视图
  refFrame: 0,
  stageBg: "checker",
  trailEdit: false,       // 拖尾标注模式
  trailKeyFrame: 0,

  images: new Map(),      // layerId -> HTMLImageElement（用于 drawImage）
  busy: 0,
};

export const active = () => S.project.layers.find((l) => l.id === S.project.activeId) || null;
export const layerById = (id) => S.project.layers.find((l) => l.id === id) || null;

/** 舞台/帧条该显示的图层：挂载层显示它绑定的载体 */
export function displayLayer() {
  const l = active();
  if (!l) return S.project.layers.find((x) => x.visible !== false) || null;
  if (["trail", "afterimage", "layerfx", "glow"].includes(l.type)) return layerById(l.targetId) || l;
  return l;
}
export const mountsOf = (carrierId) =>
  S.project.layers.filter((l) => isMount(l) && l.targetId === carrierId);

export const isMount = (l) => !!l && ["trail", "afterimage", "layerfx", "glow"].includes(l.type);
export const isStandalone = (l) => !!l && ["pixelfx", "sword", "vfxgen"].includes(l.type);
export const carriers = (kind) => S.project.layers.filter((l) => l.type === "image" || (kind !== "trail" && isStandalone(l)));

/* 帧数据：载体用原始帧，有挂载合成则用合成帧 */
export function framesOf(layer) {
  if (!layer) return null;
  return layer.composite || (layer.type === "image" ? layer : layer.render) || null;
}

export function totalFrames() {
  const l = active();
  const f = framesOf(l);
  return f?.frames?.length || 1;
}

/* ---------------- 文案 ---------------- */
export const t = (key, fallback) => S.i18n["frameWorkshop." + key]?.zh || fallback || key;

/* 词条查找：带皮肤/特效 id 的分层级回退 */
export function labelFor(...keys) {
  for (const k of keys) {
    const v = S.i18n["frameWorkshop." + k]?.zh;
    if (v) return v;
  }
  return null;
}

/* ---------------- 提示 ---------------- */
let toastTimer = null;
export function toast(msg, kind = "") {
  const box = $("#toast");
  if (!box) return;
  box.textContent = msg;
  box.className = "toast show " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (box.className = "toast"), 2600);
}

export function busy(on) {
  S.busy += on ? 1 : -1;
  if (S.busy < 0) S.busy = 0;
  const b = $("#busy");
  if (b) b.hidden = S.busy === 0;
}
