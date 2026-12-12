// 参数校验 —— 把"传错字段静默通过"变成"启动即报错"
//
// 为什么必须做（实测证据）：
//   --opts '{"huamn":3,"width":999}'  → 完全静默，输出与默认一模一样
//   --opts '{"palette":["#f00","#0f0","#00f"]}'  → 静默回退成默认配色，无任何提示
// 两种情况下调参的人都以为生效了，问题要到游戏里才暴露。
//
// 效果侧声明 meta.params 即可启用校验；未声明则退化为"提醒但不拦"。

// createFx 内置支持的通用字段，无需每个效果重复声明
const UNIVERSAL = {
  x: { type: "number" },
  y: { type: "number" },
  flip: { type: "boolean" },
  angle: { type: "number", min: -360, max: 360 },
  light: { type: "number", min: 0, max: 4 },
  seed: { type: "int", min: 0, max: 2147483647 },
};

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

function typeName(v) {
  if (Array.isArray(v)) return "array";
  if (v === null) return "null";
  return typeof v;
}

function checkOne(name, spec, value, errors, warnings) {
  const t = spec.type;
  const where = `参数 "${name}"`;

  if (t === "color") {
    if (typeof value !== "string" || !HEX.test(value)) {
      errors.push(`${where} 必须是 "#rrggbb" 形式的字符串，收到 ${JSON.stringify(value)}`);
      return value;
    }
    return value;
  }

  if (t === "color[]") {
    if (!Array.isArray(value)) {
      errors.push(`${where} 必须是颜色数组，收到 ${typeName(value)}`);
      return value;
    }
    const bad = value.findIndex((c) => typeof c !== "string" || !HEX.test(c));
    if (bad >= 0) {
      errors.push(`${where} 第 ${bad} 项不是合法颜色：${JSON.stringify(value[bad])}`);
      return value;
    }
    // 长度不足是最危险的情况：原逻辑会静默回退成默认色阶，看起来"生效了"其实没有
    if (spec.min != null && value.length < spec.min) {
      errors.push(
        `${where} 至少需要 ${spec.min} 色（收到 ${value.length} 色）。` +
        `少于此数会被静默替换成默认配色 —— 不是报错，是"看起来换了其实没换"。`
      );
      return value;
    }
    if (spec.max != null && value.length > spec.max) {
      warnings.push(`${where} 有 ${value.length} 色，超过建议上限 ${spec.max}，多余档位不会用到`);
    }
    return value;
  }

  if (t === "number" || t === "int") {
    if (typeof value !== "number" || !Number.isFinite(value)) {
      errors.push(`${where} 必须是数字，收到 ${typeName(value)} ${JSON.stringify(value)}`);
      return value;
    }
    if (t === "int" && !Number.isInteger(value)) {
      errors.push(`${where} 必须是整数，收到 ${value}`);
      return value;
    }
    if (spec.min != null && value < spec.min) {
      warnings.push(`${where} = ${value} 低于下限 ${spec.min}，已按 ${spec.min} 处理`);
      return spec.min;
    }
    if (spec.max != null && value > spec.max) {
      warnings.push(`${where} = ${value} 高于上限 ${spec.max}，已按 ${spec.max} 处理`);
      return spec.max;
    }
    return value;
  }

  if (t === "boolean") {
    if (typeof value !== "boolean") {
      errors.push(`${where} 必须是 true/false，收到 ${typeName(value)}`);
      return value;
    }
    return value;
  }

  if (t === "string") {
    if (typeof value !== "string") {
      errors.push(`${where} 必须是字符串，收到 ${typeName(value)}`);
      return value;
    }
    if (spec.enum && !spec.enum.includes(value)) {
      errors.push(`${where} 只能是 ${spec.enum.join(" / ")}，收到 "${value}"`);
    }
    return value;
  }

  errors.push(`${where} 声明了未知类型 "${t}"（支持 number/int/boolean/string/color/color[]）`);
  return value;
}

/**
 * @param meta  效果模块的 meta（读 meta.params 与 meta.options）
 * @param input 命令行传进来的 --opts
 * @returns {{ errors: string[], warnings: string[], resolved: object }}
 */
export function checkParams(meta, input = {}) {
  const errors = [];
  const warnings = [];
  const declared = meta?.params;

  if (!declared) {
    const keys = Object.keys(input);
    if (keys.length) {
      warnings.push(
        `该效果未声明 meta.params，${keys.join(", ")} 未做校验。` +
        `若要拦截拼写错误与越界值，请在效果里补上 params。`
      );
    }
    return { errors, warnings, resolved: { ...input } };
  }

  const known = { ...UNIVERSAL, ...declared };

  // 未知字段：这是拼写错误的主要来源，必须拦
  for (const k of Object.keys(input)) {
    if (!Object.hasOwn(known, k)) {
      const near = Object.keys(known).find((c) => c.toLowerCase() === k.toLowerCase());
      errors.push(
        `未知参数 "${k}"。` +
        (near ? ` 是不是想写 "${near}"？` : ` 可用参数：${Object.keys(declared).join(", ")}`)
      );
    }
  }

  const resolved = {};
  for (const [name, spec] of Object.entries(known)) {
    const has = Object.prototype.hasOwnProperty.call(input, name);
    let value;
    if (has) {
      value = input[name];
    } else if (spec.default !== undefined) {
      value = spec.default;
    } else if (meta.options && Object.hasOwn(meta.options, name)) {
      value = meta.options[name];
    } else if (UNIVERSAL[name]) {
      continue; // 通用字段没传就不注入，交给 createFx 的默认行为
    } else if (spec.required) {
      errors.push(`缺少必填参数 "${name}"`);
      continue;
    } else {
      continue;
    }
    resolved[name] = checkOne(name, spec, value, errors, warnings);
  }

  return { errors, warnings, resolved };
}

/** 给 CLI 打印用的格式化摘要 */
export function describeParams(meta) {
  const declared = meta?.params ?? {};
  const rows = Object.entries(declared);
  if (!rows.length) return "（该效果未声明 params）";
  return rows
    .map(([k, s]) => {
      const range = s.type === "color[]"
        ? `颜色数组 ≥${s.min ?? 1} 色`
        : [s.min != null ? `min ${s.min}` : "", s.max != null ? `max ${s.max}` : ""].filter(Boolean).join(" ");
      const def = s.default === undefined ? "" : `默认 ${JSON.stringify(s.default)}`;
      return `  ${k.padEnd(10)} ${String(s.type).padEnd(8)} ${(range + " " + def).trim()}`;
    })
    .join("\n");
}
