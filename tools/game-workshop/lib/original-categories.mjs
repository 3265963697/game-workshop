import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const nameKey = (name) => name.normalize("NFKC").toLowerCase();
const reserved = new Set(["全部", "未分类"]);

export function originalCategoryStore(dir) {
  const file = path.join(dir, "original-categories.json");
  let writes = Promise.resolve();

  async function read() {
    const stored = await fs.readFile(file, "utf8").catch((error) => {
      if (error.code === "ENOENT") return '{"categories":[],"assignments":{}}';
      throw error;
    });
    return JSON.parse(stored);
  }

  function change(update, validIds) {
    const result = writes.then(async () => {
      const state = await read();
      if (update?.action === "create") {
        const name = typeof update.name === "string" ? update.name.trim() : "";
        if (!name || [...name].length > 24 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u.test(name)) {
          throw new Error("请输入 1 到 24 个字符的分类名称");
        }
        const key = nameKey(name);
        if (reserved.has(key) || state.categories.some((category) => nameKey(category.name) === key)) {
          throw new Error("已有同名分类，请换一个名称");
        }
        state.categories.push({ id: randomUUID(), name });
      } else if (update?.action === "assign") {
        const { categoryId, ids } = update;
        if (categoryId !== null && !state.categories.some(({ id }) => id === categoryId)) {
          throw new Error("该分类不存在");
        }
        if (!Array.isArray(ids) || !ids.length || ids.length > validIds.size || !ids.every((id) => validIds.has(id))) {
          throw new Error("请选择可用的原创特效");
        }
        for (const id of ids) {
          if (categoryId === null) delete state.assignments[id];
          else state.assignments[id] = categoryId;
        }
      } else {
        throw new Error("分类操作无效");
      }

      await fs.mkdir(dir, { recursive: true });
      const temp = path.join(dir, `.original-categories-${randomUUID()}.tmp`);
      try {
        await fs.writeFile(temp, JSON.stringify(state, null, 2) + "\n", { flag: "wx" });
        await fs.rename(temp, file);
      } finally {
        await fs.rm(temp, { force: true }).catch(() => {});
      }
      return state;
    });
    writes = result.catch(() => {});
    return result;
  }

  return { list: read, change };
}
