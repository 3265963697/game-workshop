import test from "node:test";
import assert from "node:assert/strict";
import { buildSprite, prepareSprite } from "../app/js/sprite-pixels.js";

function image(w, h, colorAt) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(colorAt(x, y), (y * w + x) * 4);
  return { w, h, data };
}

test("a baked checkerboard clears the exterior and an enclosed gap without tinting the sprite", () => {
  const raw = image(32, 32, (x, y) => {
    const bg = ((x >> 2) + (y >> 2)) % 2 ? [42, 47, 64, 255] : [34, 38, 52, 255];
    if (x < 8 || x >= 24 || y < 8 || y >= 24 || (x >= 12 && x < 20 && y >= 12 && y < 20)) return bg;
    return x === 8 || y === 8 ? [15, 8, 16, 255] : [254, 39, 25, 255];
  });
  const clean = prepareSprite(raw);
  assert.equal(clean.matte, 2);
  const out = buildSprite(clean, { height: 8, colors: 2 });
  assert.deepEqual([out.w, out.h, out.visible], [8, 8, 48]);
  assert.equal(out.indices[4 * out.w + 4], 255);
  assert.deepEqual(out.palette, ["#fe2719", "#0f0810"]);
  assert.equal(raw.data[3], 255);
});

test("existing alpha takes priority; custom dimensions and color limits stay deterministic", () => {
  const raw = image(24, 16, (x, y) => {
    if (x < 4 || x >= 20 || y < 4 || y >= 12) return [255, 255, 255, 0];
    return [255 - x * 8, y * 12, x * 9, 255];
  });
  const clean = prepareSprite(raw);
  assert.equal(clean.matte, 0);
  const options = { width: 8, height: 5, colors: 4 };
  const out = buildSprite(clean, options);
  assert.deepEqual([out.w, out.h, out.visible, out.palette.length], [8, 5, 40, 4]);
  assert.deepEqual(buildSprite(clean, options), out);
  const wide = buildSprite(clean, { height: 200, colors: 4 });
  assert.deepEqual([wide.w, wide.h], [256, 128]);
});
