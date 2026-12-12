import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { crop, decodePng, encodePng } from "./png.mjs";

const names = ["寒月", "朱雀", "沧玉", "雷印", "玄渊", "白莲", "金阳", "青龙", "云鹤", "星河"];
const idPattern = /^(?:pixel-[a-z-]+|custom-[a-f0-9]{24})$/;
export const isSwordEffect = (id) => typeof id === "string" && id.startsWith("swords/");

function loadSprite(bytes, requireTransparency = false) {
  if (bytes.length < 33 || bytes.readBigUInt64BE() !== 0x89504e470d0a1a0an || bytes.toString("ascii", 12, 16) !== "IHDR") {
    throw new Error("请选择一张透明 PNG 图片");
  }
  const w = bytes.readUInt32BE(16), h = bytes.readUInt32BE(20);
  if (w < 1 || h < 1 || w > 512 || h > 512) throw new Error("剑体图片长宽不能超过 512 像素");
  const src = decodePng(bytes, w * h * 4 + h);
  let left = w, right = -1, top = h, bottom = -1, transparent = false;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!src.data[(y * w + x) * 4 + 3]) { transparent = true; continue; }
    left = Math.min(x, left); right = Math.max(x, right);
    top = Math.min(y, top); bottom = Math.max(y, bottom);
  }
  if (right < 0 || (requireTransparency && !transparent)) throw new Error("图片需要同时包含剑体和透明背景");
  return { image: crop(src, left, top, right - left + 1, bottom - top + 1), left };
}

export function swordAppearances(root, cache) {
  const uploads = path.join(root, "sword-appearances");
  const pixels = path.resolve(root, "../../assets/sprites/xianxia-longswords-pixel");
  const urlOf = (id) => `/api/sword-appearances/${id}.png`;
  const staging = new Map();
  let originals;
  const builtins = () => originals ??= fs.readFile(path.join(pixels, "manifest.json"), "utf8").then(JSON.parse).then(({ assets }) => assets
    .filter((a) => /^[a-z-]+$/.test(a.id) && /^swords\/\d{2}-[a-z-]+\.png$/.test(a.path))
    .map((a, i) => ({ id: `pixel-${a.id}`, name: names[i] || a.id, anchorX: a.anchor_px?.[0], file: path.join(pixels, a.path) })))
    .catch((error) => { if (error.code === "ENOENT") return []; throw error; });

  async function find(id) {
    if (!idPattern.test(id ?? "")) return null;
    if (id.startsWith("pixel-")) return (await builtins()).find((a) => a.id === id) ?? null;
    const info = await fs.readFile(path.join(uploads, `${id}.json`), "utf8").then(JSON.parse)
      .catch((error) => { if (error.code === "ENOENT") return null; throw error; });
    return info && { id, name: info.name, file: path.join(uploads, `${id}.png`) };
  }

  const publicInfo = ({ id, name }) => ({ id, name, url: urlOf(id) });
  return {
    async list() {
      const files = await fs.readdir(uploads).catch((error) => { if (error.code === "ENOENT") return []; throw error; });
      const custom = await Promise.all(files.filter((f) => f.startsWith("custom-") && f.endsWith(".json")).map((f) => find(f.slice(0, -5))));
      return [...custom.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name, "zh")), ...await builtins()].map(publicInfo);
    },
    async add(name, dataUrl) {
      name = typeof name === "string" ? name.trim() : "";
      if (!name || Array.from(name).length > 32 || /[\u0000-\u001f]/.test(name)) throw new Error("请输入 1–32 个字符的外观名称");
      const payload = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl ?? "")?.[1];
      if (!payload) throw new Error("请选择一张透明 PNG 图片");
      let image;
      try { ({ image } = loadSprite(Buffer.from(payload, "base64"), true)); }
      catch (error) { throw new Error(error instanceof RangeError || error.code ? "PNG 图片无法读取" : error.message); }
      if (image.h < 3 || image.w >= image.h * 2) throw new Error("请用竖排的单把剑，剑尖朝上、剑柄朝下");
      const png = encodePng(image);
      const id = "custom-" + createHash("sha256").update(name).update("\0").update(png).digest("hex").slice(0, 24);
      await fs.mkdir(uploads, { recursive: true });
      await fs.writeFile(path.join(uploads, `${id}.png`), png);
      await fs.writeFile(path.join(uploads, `${id}.json`), JSON.stringify({ name }));
      return publicInfo({ id, name });
    },
    async png(id) {
      const item = await find(id);
      return item ? fs.readFile(item.file) : null;
    },
    async rendererInput(id) {
      const item = await find(id);
      if (!item) throw new Error("找不到所选的飞剑外观，请重新选择");
      const { image, left } = loadSprite(await fs.readFile(item.file));
      const { w, h, data } = image;
      // The engine places swords by the tip, with rows going from hilt to tip.
      // For uploads, infer the axis from the top visible row; the built-in art has a grip axis.
      let min = w, max = -1;
      for (let x = 0; x < w; x++) if (data[x * 4 + 3]) { min = Math.min(min, x); max = x; }
      const axis = Math.max(0, Math.min(w - 1, item.anchorX == null ? Math.round((min + max) / 2) : item.anchorX - left));
      const head = Buffer.alloc(6);
      [w, h, axis].forEach((v, i) => head.writeUInt16LE(v, i * 2));
      const packed = Buffer.concat([head, data]);
      return { packed, hash: createHash("sha256").update(packed).digest("hex") };
    },
    stageInput({ packed, hash }) {
      if (staging.has(hash)) return staging.get(hash);
      const job = (async () => {
        const file = path.join(cache, `sword-sprite-${hash}.rgba`);
        try { await fs.access(file); return file; } catch (error) { if (error.code !== "ENOENT") throw error; }
        const temp = await fs.mkdtemp(path.join(cache, "sword-sprite-"));
        const staged = path.join(temp, "sprite.rgba");
        try {
          await fs.writeFile(staged, packed);
          // Publish a fully written file; another workshop instance may have already published it.
          await fs.link(staged, file).catch((error) => { if (error.code !== "EEXIST") throw error; });
          return file;
        } finally {
          await fs.rm(staged, { force: true });
          await fs.rmdir(temp);
        }
      })().finally(() => staging.delete(hash));
      staging.set(hash, job);
      return job;
    },
  };
}
