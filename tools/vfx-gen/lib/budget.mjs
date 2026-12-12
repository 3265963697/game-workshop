// Budgets are checked on the transparent output, before any render files are written.
const limits = {
  maxInkPct: [9.65, 0, 100],
  maxLightPct: [5.36, 0, 100],
  minEdgePx: [1, 0, Infinity, true],
  maxColors: [532, 1, 16777216, true],
};

export function resolveBudget(input, { bleed }) {
  for (const key of Object.keys(input)) if (!Object.hasOwn(limits, key)) throw new Error(`未知预算字段：${key}`);
  return Object.fromEntries(Object.entries(limits).map(([key, [fallback, min, max, integer]]) => {
    const value = Object.hasOwn(input, key) ? input[key] : key === "minEdgePx" && bleed ? 0 : fallback;
    if (!Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
      throw new Error(`预算 ${key} 必须是 ${min}～${max} 之间的${integer ? "整数" : "数值"}`);
    }
    return [key, value];
  }));
}

export function auditBudget(limits, stats) {
  const extreme = (key, test, initial = stats[0]) => stats.reduce((a, b) => test(b[key], a[key]) ? b : a, initial);
  const high = (a, b) => a > b, low = (a, b) => a < b;
  const tests = [
    ["maxInkPct", "inkRaw", "峰值墨量", high, "%"],
    ["maxLightPct", "lightRaw", "峰值发光覆盖率", high, "%"],
    ["minEdgePx", "edge", "最小边距", low, "px"],
    ["maxColors", "colors", "单帧最多可见 RGB 颜色", high, " 色"],
  ];
  const errors = [], measured = {};
  for (const [key, metric, label, cmp, unit] of tests) {
    const frame = extreme(metric, cmp), value = frame[metric], limit = limits[key];
    measured[key] = { value: Number.isFinite(value) ? +value.toFixed(4) : null, frame: Number.isFinite(value) ? frame.i : null };
    if (cmp(value, limit)) errors.push(`${label}：帧 ${frame.i} 实测 ${+value.toFixed(4)}${unit}，限值 ${limit}${unit}`);
  }
  return { limits, measured, errors };
}

