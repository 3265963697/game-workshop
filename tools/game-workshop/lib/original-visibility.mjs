import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";

const isOriginalId = (id) => typeof id === "string" && /^vfxgen\/[a-z0-9-]{1,120}$/.test(id);
const isIdList = (ids) => Array.isArray(ids) && ids.every(isOriginalId);

export function isOriginalVisibilityAction(body) {
  switch (body?.action) {
    case "remove":
    case "restore":
      return isOriginalId(body.id);
    case "clear":
      return isIdList(body.ids);
    case "migrate":
      return isIdList(body.removed) && isIdList(body.cleared);
    default:
      return false;
  }
}

function snapshot(statuses) {
  const state = { removed: [], cleared: [] };
  for (const [id, status] of statuses) {
    if (status !== "restored") state[status].push(id);
  }
  return state;
}

export function originalVisibilityStore(dir) {
  const file = path.join(dir, "original-visibility.json");
  let writes = Promise.resolve();

  async function read() {
    const stored = await fs.readFile(file, "utf8").catch((error) => {
      if (error.code === "ENOENT") return "{}";
      throw error;
    });
    return new Map(Object.entries(JSON.parse(stored)));
  }

  function change({ action, id, ids, removed, cleared }) {
    // Read, update and commit in order when several browsers edit the same list.
    const result = writes.then(async () => {
      const statuses = await read();
      let dirty = false;
      const mark = (key, status) => { statuses.set(key, status); dirty = true; };
      if (action === "remove" && !["removed", "cleared"].includes(statuses.get(id))) mark(id, "removed");
      if (action === "restore" && statuses.get(id) === "removed") mark(id, "restored");
      if (action === "clear") {
        for (const key of ids) if (statuses.get(key) === "removed") mark(key, "cleared");
      }
      if (action === "migrate") {
        // Keep a restored entry so another browser's old cache cannot hide it again.
        for (const key of cleared) {
          if (!statuses.has(key) || statuses.get(key) === "removed") mark(key, "cleared");
        }
        for (const key of removed) if (!statuses.has(key)) mark(key, "removed");
      }

      if (dirty) {
        await fs.mkdir(dir, { recursive: true });
        const temp = path.join(dir, `.original-visibility-${randomUUID()}.tmp`);
        try {
          await fs.writeFile(temp, JSON.stringify(Object.fromEntries(statuses), null, 2) + "\n", { flag: "wx" });
          await fs.rename(temp, file);
        } finally {
          await fs.rm(temp, { force: true }).catch(() => {});
        }
      }
      return snapshot(statuses);
    });
    writes = result.catch(() => {});
    return result;
  }

  return { list: async () => snapshot(await read()), change };
}
