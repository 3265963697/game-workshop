import { readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";

const isObject = v => v !== null && typeof v === "object" && !Array.isArray(v);
const fields = new Set(["version", "extends", "fx", "opts", "render", "budget", "vars"]);
const sections = ["opts", "render", "budget", "vars"];
function jsonValue(v) {
  if (v === null || typeof v === "string" || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every(jsonValue);
  return isObject(v) && Object.getPrototypeOf(v) === Object.prototype && Object.values(v).every(jsonValue);
}

// Effects without a schema still get their JSON defaults pinned alongside explicit overrides.
export function snapshotOptions(meta, opts, seed) {
  const defaults = meta.params ? {} : Object.fromEntries(Object.entries(meta.options ?? {})
    .filter(([, value]) => jsonValue(value)));
  return safeKeys({ ...defaults, ...opts, seed });
}

const unsafe = new Set(["__proto__", "prototype", "constructor"]);

function safeKeys(v) {
  if (typeof v === "number" && !Number.isFinite(v)) throw new Error("配方数值必须有限");
  if (v !== null && typeof v === "object") for (const [key, child] of Object.entries(v)) {
    if (unsafe.has(key)) throw new Error(`不支持的字段 "${key}"`);
    safeKeys(child);
  }
  return v;
}

export function jsonObject(value, label) {
  let parsed;
  try { parsed = JSON.parse(value); }
  catch (e) { throw new Error(`${label} 不是合法 JSON：${e.message}`); }
  if (!isObject(parsed)) throw new Error(`${label} 必须是 JSON 对象`);
  return safeKeys(parsed);
}

function readLayer(path, stack = []) {
  const file = realpathSync(path);
  if (stack.includes(file)) throw new Error(`配方继承循环：${[...stack, file].join(" → ")}`);
  if (stack.length >= 32) throw new Error("配方继承超过 32 层");
  const cur = jsonObject(readFileSync(file, "utf8").replace(/^\uFEFF/, ""), file);
  for (const key of Object.keys(cur)) if (!fields.has(key)) throw new Error(`未知配方字段：${key}`);
  if (cur.version !== undefined && cur.version !== 1) throw new Error(`不支持的配方版本：${cur.version}`);
  if (cur.extends !== undefined && (typeof cur.extends !== "string" || !cur.extends.trim())) {
    throw new Error("extends 必须是父配方文件路径");
  }
  for (const key of sections) {
    if (cur[key] !== undefined && !isObject(cur[key])) throw new Error(`配方 ${key} 必须是对象`);
  }
  const parent = cur.extends ? readLayer(resolve(dirname(file), cur.extends), [...stack, file]) : {};
  const merged = { ...parent, ...cur };
  for (const key of sections) {
    if (parent[key] !== undefined || cur[key] !== undefined) merged[key] = { ...parent[key], ...cur[key] };
  }
  return merged;
}

const token = /\{\{\s*([A-Za-z_][\w-]*)\s*\}\}/g;
const whole = /^\{\{\s*([A-Za-z_][\w-]*)\s*\}\}$/;

export function loadRecipe(path, overrides = {}) {
  const { fx, opts = {}, render = {}, budget, vars = {} } = readLayer(path);
  for (const key of Object.keys(overrides)) {
    if (!Object.hasOwn(vars, key)) throw new Error(`未声明的配方变量：${key}`);
  }
  const values = { ...vars, ...overrides };
  function lookup(key, stack) {
    if (!Object.hasOwn(values, key)) throw new Error(`未提供配方变量：${key}`);
    if (stack.includes(key)) throw new Error(`配方变量循环：${[...stack, key].join(" → ")}`);
    return expand(values[key], [...stack, key]);
  }
  function expand(value, stack = []) {
    if (Array.isArray(value)) return value.map(v => expand(v, stack));
    if (isObject(value)) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, expand(v, stack)]));
    if (typeof value !== "string") return value;
    const match = whole.exec(value);
    if (match) return lookup(match[1], stack);
    return value.replace(token, (_, key) => {
      const v = lookup(key, stack);
      if (v === null || typeof v === "object") throw new Error(`变量 ${key} 只能作为完整值使用`);
      return String(v);
    });
  }
  const result = expand({ fx, opts, render, budget });
  if (typeof result.fx !== "string" || !result.fx.trim()) throw new Error("配方缺少 fx 路径");
  return safeKeys(result);
}

// Recipes reference local project effects; canonical paths keep saved files portable between checkouts.
export function recipeEffect(root, fx) {
  const requested = resolve(root, fx);
  const file = realpathSync(requested);
  const dir = realpathSync(resolve(root, "fx"));
  const rel = relative(dir, file);
  if (!rel || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel) || !/\.(m?js)$/i.test(rel)) {
    throw new Error("配方 fx 必须指向本项目 fx/ 下的 .js 或 .mjs 模块");
  }
  return { path: file, id: "fx/" + rel.split(sep).join("/") };
}

export function saveRecipe(path, { fx, opts, render, budget }) {
  writeFileSync(path, JSON.stringify({ version: 1, fx, opts, render, ...(budget ? { budget } : {}) }, null, 2) + "\n", { flag: "wx" });
}

