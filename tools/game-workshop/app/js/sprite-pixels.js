/* Deterministic image-to-sprite conversion. No DOM, canvas filtering or network. */
export const MAX_GRID = 256;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const rgb = (p) => [p >> 16, (p >> 8) & 255, p & 255];
const pack = (r, g, b) => (r << 16) | (g << 8) | b;
const hex = (p) => "#" + p.toString(16).padStart(6, "0");

function colorDistance(data, i, color) {
  return (data[i] - color[0]) ** 2 + (data[i + 1] - color[1]) ** 2 + (data[i + 2] - color[2]) ** 2;
}

function findMatte(data, w, h) {
  // Inspect all four edges. A two-color matte must alternate repeatedly, like a checkerboard.
  const sides = [[], [], [], []], counts = new Map();
  let transparent = 0, total = 0;
  for (const [side, length, index] of [
    [0, w, (k) => k], [1, w, (k) => (h - 1) * w + k],
    [2, h, (k) => k * w], [3, h, (k) => k * w + w - 1],
  ]) {
    const step = Math.max(1, Math.floor(length / 512));
    for (let k = 0; k < length; k += step) {
      const i = index(k) * 4;
      total++;
      if (data[i + 3] < 248) { transparent++; sides[side].push(-1); continue; }
      sides[side].push(i);
      const p = pack(data[i], data[i + 1], data[i + 2]);
      counts.set(p, (counts.get(p) || 0) + 1);
    }
  }
  if (transparent > total * 0.04 || !counts.size) return [];
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const first = rgb(ranked[0][0]);
  const second = ranked.map(([p]) => rgb(p)).find((p) => {
    const d = colorDistance(p, 0, first);
    return d >= 144 && d <= 5184;
  });
  const votes = [0, 0], sideVotes = [], alternating = [];
  for (const side of sides) {
    const perSide = [0, 0], runs = [];
    for (const i of side) {
      const d = i < 0 ? Infinity : colorDistance(data, i, first);
      const d2 = i < 0 || !second ? Infinity : colorDistance(data, i, second);
      const next = Math.min(d, d2) > 81 ? -1 : (d <= d2 ? 0 : 1);
      if (next !== -1) { votes[next]++; perSide[next]++; }
      if (runs.at(-1)?.[0] === next) runs.at(-1)[1]++;
      else runs.push([next, 1]);
    }
    sideVotes.push(perSide[0] / side.length);
    alternating.push(runs.filter(([id, n]) => id !== -1 && n >= 2).length >= 4);
  }
  if (votes[0] >= total * 0.8 && sideVotes.filter((v) => v >= 0.55).length >= 3) return [first];
  if (second && Math.min(...votes) >= total * 0.18 && votes[0] + votes[1] >= total * 0.84
      && alternating.filter(Boolean).length >= 3) return [first, second];
  return [];
}

function removeMatte(data, w, h, colors, tolerance) {
  const [first, second] = colors, limit = tolerance ** 2;
  const tags = new Uint8Array(w * h);
  for (let p = 0, i = 0; p < tags.length; p++, i += 4) {
    const d = colorDistance(data, i, first);
    const d2 = second ? colorDistance(data, i, second) : Infinity;
    if (Math.min(d, d2) <= limit) tags[p] = d <= d2 ? 1 : 2;
  }
  const queue = new Int32Array(tags.length);
  let n = 0, countA = 0, countB = 0;
  const add = (p) => {
    if (!tags[p]) return;
    if (tags[p] === 1) countA++;
    else countB++;
    tags[p] = 0;
    queue[n++] = p;
  };
  const expand = () => {
    for (let q = 0; q < n; q++) {
      const p = queue[q], x = p % w;
      if (x > 0) add(p - 1);
      if (x < w - 1) add(p + 1);
      if (p >= w) add(p - w);
      if (p + w < tags.length) add(p + w);
    }
  };
  const clear = () => { for (let q = 0; q < n; q++) data[queue[q] * 4 + 3] = 0; };
  for (let x = 0; x < w; x++) { add(x); add((h - 1) * w + x); }
  for (let y = 1; y < h - 1; y++) { add(y * w); add(y * w + w - 1); }
  expand();
  clear();
  // Also clear enclosed checkerboard holes when both tile colors are present.
  if (second) for (let p = 0; p < tags.length; p++) {
    if (!tags[p]) continue;
    n = countA = countB = 0;
    add(p);
    expand();
    if (n >= 8 && Math.min(countA, countB) >= 2) clear();
  }
}

export function prepareSprite(source, { crop, background = "auto", matte = "#ffffff", tolerance = 12 } = {}) {
  const x = clamp(Math.round(crop?.x || 0), 0, source.w - 1);
  const y = clamp(Math.round(crop?.y || 0), 0, source.h - 1);
  const w = clamp(Math.round(crop?.w || source.w), 1, source.w - x);
  const h = clamp(Math.round(crop?.h || source.h), 1, source.h - y);
  const data = new Uint8ClampedArray(w * h * 4);
  for (let row = 0; row < h; row++) {
    const start = ((y + row) * source.w + x) * 4;
    data.set(source.data.subarray(start, start + w * 4), row * w * 4);
  }
  const colors = background === "auto" ? findMatte(data, w, h)
    : background === "color" ? [rgb(parseInt(matte.slice(1), 16))] : [];
  if (colors.length) removeMatte(data, w, h, colors, tolerance);
  return { w, h, data, matte: colors.length };
}

function boundsOf({ data, w, h }, threshold) {
  let left = w, top = h, right = -1, bottom = -1;
  for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    if (data[i] < threshold) continue;
    if (x < left) left = x;
    if (y < top) top = y;
    if (x > right) right = x;
    if (y > bottom) bottom = y;
  }
  return right >= 0 ? { x: left, y: top, w: right - left + 1, h: bottom - top + 1 } : null;
}

function sample({ w: stride, data }, box, w, h, threshold, nearest) {
  const pixels = new Int32Array(w * h).fill(-1);
  const dx = box.w / w, dy = box.h / h;
  // Buckets group near-identical source colors, so halos don't blend unrelated clusters.
  const weight = new Float64Array(32768);
  const chosen = new Int32Array(32768);
  const best = new Float64Array(32768);
  const used = [];
  for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
    const l = box.x + x * dx, r = Math.min(box.x + box.w, l + dx);
    const t = box.y + y * dy, b = Math.min(box.y + box.h, t + dy);
    const cx = (l + r) / 2, cy = (t + b) / 2;
    const center = (Math.floor(cy) * stride + Math.floor(cx)) * 4;
    if (nearest || (dx <= 1 && dy <= 1)) {
      if (data[center + 3] >= threshold) pixels[p] = pack(data[center], data[center + 1], data[center + 2]);
      continue;
    }
    // Exact cell coverage keeps the silhouette clean. The center gets extra weight
    // when choosing a color, which preserves small facial highlights and outlines.
    let coverage = 0;
    for (let sy = Math.floor(t); sy < b; sy++) for (let sx = Math.floor(l); sx < r; sx++) {
      const i = (sy * stride + sx) * 4;
      if (!data[i + 3]) continue;
      const area = (Math.min(b, sy + 1) - Math.max(t, sy)) * (Math.min(r, sx + 1) - Math.max(l, sx));
      const amount = area * data[i + 3] / 255;
      coverage += amount;
      const distance = ((sx + 0.5 - cx) / Math.max(1, dx)) ** 2 + ((sy + 0.5 - cy) / Math.max(1, dy)) ** 2;
      const score = amount / (0.16 + distance);
      const rr = data[i], gg = data[i + 1], bb = data[i + 2];
      const key = ((rr >> 3) << 10) | ((gg >> 3) << 5) | (bb >> 3);
      if (!weight[key]) used.push(key);
      weight[key] += score;
      if (score > best[key]) { best[key] = score; chosen[key] = pack(rr, gg, bb); }
    }
    let highest = 0;
    const visible = coverage >= dx * dy * threshold / 255;
    for (const key of used) {
      if (visible && weight[key] > highest) { highest = weight[key]; pixels[p] = chosen[key]; }
      weight[key] = best[key] = 0;
    }
    used.length = 0;
  }
  return pixels;
}

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => {
  const v = i / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

function lab(color) {
  const [r, g, b] = rgb(color).map((v) => LINEAR[v]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

const difference = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;

function reduceColors(counts, limit) {
  if (counts.size <= limit) return [...counts.keys()];
  const entries = [...counts].map(([color, n]) => ({ color, n, lab: lab(color), weight: Math.sqrt(n) }));
  const palette = [];
  // Pick distinct perceptual colors first, then refine by choosing real sampled
  // colors close to each cluster center. Frequent colors matter without drowning out highlights.
  const errors = new Float64Array(entries.length).fill(Infinity);
  for (let p = 0; p < limit; p++) {
    let best = -1, far = 0;
    for (let i = 0; i < entries.length; i++) {
      if (p) errors[i] = Math.min(errors[i], difference(entries[i].lab, palette[p - 1].lab));
      const score = p ? errors[i] * entries[i].weight : entries[i].n;
      if (score > far) { far = score; best = i; }
    }
    if (best < 0) break;
    palette.push(entries[best]);
  }
  const owner = new Uint8Array(entries.length);
  for (let pass = 0; pass < 3; pass++) {
    const sums = palette.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < entries.length; i++) {
      const item = entries[i];
      let best = 0, dist = Infinity;
      for (let p = 0; p < palette.length; p++) {
        const d = difference(item.lab, palette[p].lab);
        if (d < dist) { best = p; dist = d; }
      }
      owner[i] = best;
      const sum = sums[best];
      for (let k = 0; k < 3; k++) sum[k] += item.lab[k] * item.weight;
      sum[3] += item.weight;
    }
    const centers = sums.map((s) => s.slice(0, 3).map((v) => v / s[3]));
    const closest = new Float64Array(palette.length).fill(Infinity);
    for (let i = 0; i < entries.length; i++) {
      const id = owner[i], d = difference(entries[i].lab, centers[id]);
      if (d < closest[id]) { closest[id] = d; palette[id] = entries[i]; }
    }
  }
  return palette.map(({ color }) => color);
}

export function buildSprite(source, { width, height = 68, colors = 32, trim = true, alpha = 45, sampling } = {}) {
  const threshold = Math.round(clamp(alpha, 1, 100) * 255 / 100);
  const box = trim ? boundsOf(source, threshold) : { x: 0, y: 0, w: source.w, h: source.h };
  if (!box) return null;
  const size = (value) => clamp(Math.round(value), 1, MAX_GRID);
  let h = size(height);
  const automaticWidth = box.w * h / box.h;
  const w = size(width || automaticWidth);
  if (!width && automaticWidth > MAX_GRID) h = size(MAX_GRID * box.h / box.w);
  const pixels = sample(source, box, w, h, threshold, sampling === "nearest");
  const counts = new Map();
  for (const p of pixels) if (p !== -1) counts.set(p, (counts.get(p) || 0) + 1);
  if (!counts.size) return null;
  const colorsUsed = reduceColors(counts, clamp(Math.round(colors), 2, 64));
  const palette = colorsUsed.map(lab), mapped = new Map(), usage = palette.map(() => 0);
  for (const [p, n] of counts) {
    const point = lab(p);
    let closest = 0, distance = Infinity;
    for (let k = 0; k < palette.length; k++) {
      const d = difference(point, palette[k]);
      if (d < distance) { closest = k; distance = d; }
      if (d === 0) break;
    }
    mapped.set(p, closest);
    usage[closest] += n;
  }
  const order = usage.map((_, i) => i).sort((a, b) => usage[b] - usage[a]);
  const remap = [];
  order.forEach((index, i) => { remap[index] = i; });
  const indices = Uint8Array.from(pixels, (p) => p === -1 ? 255 : remap[mapped.get(p)]);
  return { w, h, indices, palette: order.map((i) => hex(colorsUsed[i])), visible: usage.reduce((a, b) => a + b, 0) };
}
