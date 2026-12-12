import { decodePng, encodePng } from "./png.mjs";
import { frameAt } from "../app/js/composition.js";

export const canvasFormats = new Set(["sheet", "cocos", "png-frames", "webp", "gif", "godot-baked"]);
const validSource = /^(?:\/cache\/(?:[\da-f]{16}|[\da-f]{24})\.png|\/assets\/[\w-]+\/\d{3,4}\.png)$/;
const maxSide = 8192;
const maxPixels = 24_000_000;

function integer(n, lo, hi) {
  return Number.isInteger(n) && n >= lo && n <= hi;
}

function blend(src, f, dst, stride, cx, cy, w, h) {
  const left = Math.max(0, -f.x), top = Math.max(0, -f.y);
  const right = Math.min(f.w, w - f.x), bottom = Math.min(f.h, h - f.y);
  for (let y = top; y < bottom; y++) {
    let s = ((f.sy + y) * src.w + f.sx + left) * 4;
    let d = ((cy + f.y + y) * stride + cx + f.x + left) * 4;
    for (let x = left; x < right; x++, s += 4, d += 4) {
      const sa = src.data[s + 3];
      if (!sa) continue;
      const da = dst[d + 3];
      if (sa === 255 || !da) {
        dst.writeUInt32LE(src.data.readUInt32LE(s), d);
      } else {
        const fromBack = da * (255 - sa), fromFront = sa * 255;
        const a = fromBack + fromFront;
        for (let c = 0; c < 3; c++) dst[d + c] = Math.round((src.data[s + c] * fromFront + dst[d + c] * fromBack) / a);
        dst[d + 3] = Math.round(a / 255);
      }
    }
  }
}

export async function compositeCanvas(plan, read) {
  const { w, h, tracks, durations, anchor, loop } = plan;
  if (!integer(w, 1, maxSide) || !integer(h, 1, maxSide)
    || !Array.isArray(tracks) || !integer(tracks.length, 1, 64)
    || !Array.isArray(durations) || !integer(durations.length, 1, 1200)
    || durations.some((d) => !integer(d, 1, 600_000))
    || !Number.isFinite(anchor?.x) || !Number.isFinite(anchor?.y)) {
    throw new Error("画布导出规格不正确");
  }
  const n = durations.length;
  let cols = 0, rows = 0, bestSide = Infinity, bestArea = Infinity;
  for (let c = 1; c <= n && c * w <= maxSide; c++) {
    const r = Math.ceil(n / c);
    const aw = c * w, ah = r * h, side = Math.max(aw, ah), area = aw * ah;
    if (ah <= maxSide && area <= maxPixels && (side < bestSide || (side === bestSide && area < bestArea))) {
      cols = c; rows = r; bestSide = side; bestArea = area;
    }
  }
  if (!cols) throw new Error("合成图集超出上限（单边 8192px / 2400 万像素），请减小画布或帧数");
  const sheetW = cols * w, sheetH = rows * h;
  const data = Buffer.alloc(sheetW * sheetH * 4);
  const images = new Map();
  let decodedPixels = 0;
  for (const track of tracks) {
    if (!Array.isArray(track) || !integer(track.length, 1, n)) throw new Error("画布轨道帧数不正确");
    for (const f of track) {
      if (typeof f?.source !== "string" || !validSource.test(f.source)
        || !integer(f.w, 1, maxSide) || !integer(f.h, 1, maxSide)
        || !integer(f.x, -maxSide * 4, maxSide * 4) || !integer(f.y, -maxSide * 4, maxSide * 4)) {
        throw new Error("画布帧来源或位置不正确");
      }
      if (!images.has(f.source)) {
        const png = await read(f.source);
        const pixels = png.readUInt32BE(16) * png.readUInt32BE(20);
        if (!pixels || (decodedPixels += pixels) > 64_000_000) throw new Error("画布素材过大，请减少可见图层");
        images.set(f.source, decodePng(png));
      }
      const img = images.get(f.source);
      if (!integer(f.sx, 0, img.w - f.w) || !integer(f.sy, 0, img.h - f.h)) throw new Error("画布帧超出素材边界");
    }
  }
  const frames = durations.map((duration, i) => {
    const x = (i % cols) * w, y = Math.floor(i / cols) * h;
    for (const track of tracks) {
      const f = frameAt({ frames: track }, i);
      blend(images.get(f.source), f, data, sheetW, x, y, w, h);
    }
    return { x, y, w, h, duration, rotated: false };
  });
  const pivot = { x: Math.max(0, Math.min(w, anchor.x)), y: Math.max(0, Math.min(h, anchor.y)) };
  const durationMs = durations.reduce((a, b) => a + b, 0);
  const meta = { frames, sheetW, sheetH, frameW: w, frameH: h, anchor: pivot, loop: loop !== false, durationMs };
  const json = {
    frames: frames.map(({ x, y, w, h, duration }, i) => ({
      filename: `frames/${String(i).padStart(3, "0")}.png`,
      frame: { x, y, w, h }, duration, rotated: false, trimmed: false,
      spriteSourceSize: { x: 0, y: 0, w, h }, sourceSize: { w, h },
    })),
    meta: { app: "Game Workshop", image: "sheet.png", format: "RGBA8888",
      size: { w: sheetW, h: sheetH }, scale: "1",
      frameTags: [{ name: "animation", from: 0, to: n - 1, direction: "forward" }],
      gameWorkshop: { anchor: pivot, loop: meta.loop, durationMs, sampling: "nearest" },
    },
  };
  return { meta, png: encodePng({ w: sheetW, h: sheetH, data }), json: Buffer.from(JSON.stringify(json)) };
}
