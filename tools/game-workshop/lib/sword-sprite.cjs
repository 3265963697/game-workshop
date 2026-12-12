// Adapter for the bundled renderer's shared sized-sword function (Xn).
// Every flying sword effect still supplies the timing, direction and masks.
const { readFileSync } = require("node:fs");

module.exports = (sizedSword, file) => {
  const sprite = readFileSync(file);
  const width = sprite.readUInt16LE(0), height = sprite.readUInt16LE(2), axis = sprite.readUInt16LE(4);
  const cache = new Map();
  return (spec, length) => {
    const key = JSON.stringify([spec, Math.round(length)]);
    if (cache.has(key)) return cache.get(key);
    const ref = sizedSword(spec, length);
    const h = ref.tip[1] + 1;
    const scale = h / height;
    const w = Math.max(1, Math.round(width * scale));
    const color = new Uint32Array(w * h);
    const emit = new Float32Array(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.floor((x + 0.5) * width / w));
      const sy = Math.min(height - 1, Math.floor((h - y - 0.5) * height / h));
      const pixel = sprite.readUInt32LE(6 + (sy * width + sx) * 4);
      if (pixel >>> 24) color[y * w + x] = pixel;
    }
    const x = Math.min(w - 1, Math.floor((axis + 0.5) * w / width));
    const result = { w, h, color, emit, tip: [x, h - 1], hilt: [x, ref.hilt[1]], spec: ref.spec, zoom: ref.zoom };
    if (cache.size >= 64) cache.delete(cache.keys().next().value);
    cache.set(key, result);
    return result;
  };
};
