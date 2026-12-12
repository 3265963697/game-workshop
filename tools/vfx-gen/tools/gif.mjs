// 零依赖 GIF89a 编码器（LZW）。只做本工程需要的：不透明帧、全局调色板、整屏覆盖、可循环。
//
// 为什么需要：静态图集看不出节奏。"这 30 帧连起来是快是慢、有没有突然卡住"，
// 只有播起来才知道。GIF 是最省事的形式 —— 能直接在对话里预览，不需要额外播放器。
//
// 为什么不支持透明：本工程合成后的帧有上百种中间 alpha（发光层是累加出来的），
// 而 GIF 的透明是二值的。硬压成透明会让光晕出现白边。判断节奏必须有实底，
// 所以这里一律合成到给定底色上。

const clamp255 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

/** LZW 压缩。返回未分块的字节流
 *
 * 位宽增长的时机是这里唯一容易错的地方：
 * GIF 解码器读到第 n 个码、把条目加进字典后，若字典长度达到 2^codeSize 就用更宽的码读下一个。
 * 解码器第一个码只出字面、不建表，所以它比编码器晚一步。
 * 结论：增宽判断必须放在"写完当前码之后、分配新条目之前"，用尚未递增的 next。
 * 放在 next++ 之后会提前一位，导致整条流从第 3 个码起全部错位。 */
function lzw(minCodeSize, indices) {
  const CLEAR = 1 << minCodeSize;
  const EOI = CLEAR + 1;
  const out = [];
  let dict = new Map();
  let codeSize = minCodeSize + 1;
  let next = EOI + 1;
  let acc = 0, accBits = 0;

  const write = (code) => {
    acc |= code << accBits;
    accBits += codeSize;
    while (accBits >= 8) {
      out.push(acc & 0xff);
      acc >>>= 8;
      accBits -= 8;
    }
    // 写完当前码后再判断：此时 next 尚未分配新条目，与解码器的进度对齐
    if (next > (1 << codeSize) - 1 && codeSize < 12) codeSize++;
  };

  write(CLEAR);
  if (!indices.length) { write(EOI); if (accBits > 0) out.push(acc & 0xff); return out; }

  let prefix = indices[0];
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i];
    const key = (prefix << 8) | k;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    write(prefix);
    if (next < 4096) {
      dict.set(key, next++);
    } else {
      write(CLEAR);
      dict = new Map();
      next = EOI + 1;
      codeSize = minCodeSize + 1;
    }
    prefix = k;
  }
  write(prefix);
  write(EOI);
  if (accBits > 0) out.push(acc & 0xff);
  return out;
}

/** LZW 解压：与上面的编码器严格对称，用于自检 */
function unlzw(minCodeSize, data, pixelCount) {
  const CLEAR = 1 << minCodeSize;
  const EOI = CLEAR + 1;
  const out = [];
  let codeSize, next, dict, prev;

  const reset = () => {
    dict = [];
    for (let i = 0; i < CLEAR; i++) dict.push([i]);
    dict.push(null, null);
    codeSize = minCodeSize + 1;
    next = EOI + 1;
    prev = null;
  };
  reset();

  let bitPos = 0;
  const read = () => {
    let code = 0;
    for (let i = 0; i < codeSize; i++) {
      const bp = bitPos >> 3;
      if (bp >= data.length) return -1;
      code |= ((data[bp] >> (bitPos & 7)) & 1) << i;
      bitPos++;
    }
    return code;
  };

  while (out.length < pixelCount) {
    const code = read();
    if (code < 0 || code === EOI) break;
    if (code === CLEAR) { reset(); continue; }

    let entry;
    if (code < dict.length && dict[code]) entry = dict[code];
    else if (code === dict.length && prev) entry = [...prev, prev[0]];
    else throw new Error(`LZW 坏码 ${code}（字典长度 ${dict.length}）`);

    for (const v of entry) out.push(v);
    if (prev) {
      dict.push([...prev, entry[0]]);
      if (dict.length > (1 << codeSize) - 1 && codeSize < 12) codeSize++;
    }
    prev = entry;
  }
  return out;
}

/** 把字节流切成 GIF 的子块（每块 ≤255 字节，末尾 0x00） */
function subBlocks(bytes) {
  const parts = [];
  for (let i = 0; i < bytes.length; i += 255) {
    const slice = bytes.slice(i, i + 255);
    parts.push(slice.length, ...slice);
  }
  parts.push(0);
  return parts;
}

/** 中位切分量化：把任意多的颜色压到 n 色以内 */
function medianCut(colors, n) {
  // colors: [{r,g,b,count}]
  let boxes = [colors];
  while (boxes.length < n) {
    // 选"像素数最多且颜色跨度最大"的盒子来切
    let bestIdx = -1, bestScore = -1;
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (b.length < 2) continue;
      let rmin = 255, rmax = 0, gmin = 255, gmax = 0, bmin = 255, bmax = 0, total = 0;
      for (const c of b) {
        if (c.r < rmin) rmin = c.r; if (c.r > rmax) rmax = c.r;
        if (c.g < gmin) gmin = c.g; if (c.g > gmax) gmax = c.g;
        if (c.b < bmin) bmin = c.b; if (c.b > bmax) bmax = c.b;
        total += c.count;
      }
      const span = Math.max(rmax - rmin, gmax - gmin, bmax - bmin);
      const score = span * Math.log2(1 + total);
      if (score > bestScore) { bestScore = score; bestIdx = i; }
    }
    if (bestIdx < 0) break;

    const box = boxes[bestIdx];
    let rmin = 255, rmax = 0, gmin = 255, gmax = 0, bmin = 255, bmax = 0;
    for (const c of box) {
      if (c.r < rmin) rmin = c.r; if (c.r > rmax) rmax = c.r;
      if (c.g < gmin) gmin = c.g; if (c.g > gmax) gmax = c.g;
      if (c.b < bmin) bmin = c.b; if (c.b > bmax) bmax = c.b;
    }
    const dr = rmax - rmin, dg = gmax - gmin, db = bmax - bmin;
    const axis = dr >= dg && dr >= db ? "r" : dg >= db ? "g" : "b";
    box.sort((a, b) => a[axis] - b[axis]);

    let total = 0;
    for (const c of box) total += c.count;
    let acc = 0, cut = 1;
    for (let i = 0; i < box.length - 1; i++) {
      acc += box[i].count;
      if (acc >= total / 2) { cut = i + 1; break; }
      cut = i + 2;
    }
    if (cut <= 0 || cut >= box.length) cut = Math.max(1, Math.floor(box.length / 2));
    boxes.splice(bestIdx, 1, box.slice(0, cut), box.slice(cut));
  }

  // 每个盒子取加权平均色
  return boxes.filter((b) => b.length).map((b) => {
    let r = 0, g = 0, bl = 0, t = 0;
    for (const c of b) { r += c.r * c.count; g += c.g * c.count; bl += c.b * c.count; t += c.count; }
    return { r: Math.round(r / t), g: Math.round(g / t), b: Math.round(bl / t) };
  });
}

/**
 * @param frames  Uint8ClampedArray[]，每帧 w*h*4，**必须已是不透明**
 * @param w,h     尺寸
 * @param opt.fps 帧率
 * @param opt.loop 循环次数（0 = 无限）
 * @param opt.maxColors 调色板上限（默认 256）
 */
export function encodeGif(frames, w, h, opt = {}) {
  const fps = opt.fps ?? 24;
  const loop = opt.loop ?? 0;
  const maxColors = Math.min(256, opt.maxColors ?? 256);

  // ---- 1. 统计颜色频次
  const freq = new Map();
  for (const px of frames) {
    for (let i = 0; i < px.length; i += 4) {
      const k = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
      freq.set(k, (freq.get(k) || 0) + 1);
    }
  }

  let palette;
  const lut = new Map();
  if (freq.size <= maxColors) {
    palette = [...freq.keys()].map((k) => ({ r: (k >> 16) & 255, g: (k >> 8) & 255, b: k & 255 }));
    [...freq.keys()].forEach((k, i) => lut.set(k, i));
  } else {
    const all = [...freq.entries()].map(([k, count]) => ({ r: (k >> 16) & 255, g: (k >> 8) & 255, b: k & 255, count }));
    palette = medianCut(all, maxColors);
    // 每个唯一色映射到最近调色板色
    for (const k of freq.keys()) {
      const r = (k >> 16) & 255, g = (k >> 8) & 255, b = k & 255;
      let bi = 0, bd = Infinity;
      for (let i = 0; i < palette.length; i++) {
        const p = palette[i];
        const dr = r - p.r, dg = g - p.g, db = b - p.b;
        const d = dr * dr + dg * dg + db * db;
        if (d < bd) { bd = d; bi = i; }
      }
      lut.set(k, bi);
    }
  }

  // GCT 大小必须是 2 的幂且 ≥2
  let bits = 1;
  while ((1 << bits) < palette.length) bits++;
  const tableSize = 1 << bits;
  const minCodeSize = Math.max(2, bits);

  // ---- 2. 头 + 逻辑屏幕描述符
  const bytes = [];
  bytes.push(...Buffer.from("GIF89a", "ascii"));
  bytes.push(w & 255, (w >> 8) & 255, h & 255, (h >> 8) & 255);
  bytes.push(0x80 | ((bits - 1) << 4) | (bits - 1), 0, 0); // GCT 存在 + 色深 + GCT 大小

  // ---- 3. 全局调色板（补足到 2^bits）
  for (let i = 0; i < tableSize; i++) {
    const p = palette[i] ?? { r: 0, g: 0, b: 0 };
    bytes.push(clamp255(p.r), clamp255(p.g), clamp255(p.b));
  }

  // ---- 4. 循环扩展（Netscape 2.0）
  bytes.push(0x21, 0xff, 0x0b, ...Buffer.from("NETSCAPE2.0", "ascii"), 0x03, 0x01, loop & 255, (loop >> 8) & 255, 0x00);

  // ---- 5. 逐帧
  const delay = Math.max(2, Math.round(100 / fps)); // 单位 1/100 秒
  const indices = new Uint8Array(w * h);

  const tailHold = opt.tailHold ?? 1;
  for (let fi = 0; fi < frames.length; fi++) {
    const px = frames[fi];
    for (let i = 0, p = 0; p < w * h; p++, i += 4) {
      const k = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
      indices[p] = lut.get(k) ?? 0;
    }

    // 图形控制扩展：不处置、无透明。最后一帧按 tailHold 加长停留，方便看清收尾
    const d = fi === frames.length - 1 ? Math.max(2, Math.round(delay * tailHold)) : delay;
    bytes.push(0x21, 0xf9, 0x04, 0x04, d & 255, (d >> 8) & 255, 0x00, 0x00);

    // 图像描述符：整屏覆盖、无局部色表、不隔行
    bytes.push(0x2c, 0, 0, 0, 0, w & 255, (w >> 8) & 255, h & 255, (h >> 8) & 255, 0x00);

    bytes.push(minCodeSize);
    bytes.push(...subBlocks(lzw(minCodeSize, indices)));
  }

  bytes.push(0x3b);
  return Buffer.from(bytes);
}

/** 结构自检：扫一遍块，确认长度自洽。编码写错时能早一步发现，比肉眼看花屏可靠 */
export function verifyGif(buf) {
  const problems = [];
  if (buf.toString("ascii", 0, 6) !== "GIF89a") problems.push("头部不是 GIF89a");
  const w = buf.readUInt16LE(6), h = buf.readUInt16LE(8);
  const packed = buf[10];
  const gct = !!(packed & 0x80);
  const gctSize = gct ? 3 * (1 << ((packed & 7) + 1)) : 0;

  let off = 13 + gctSize;
  let frames = 0;
  while (off < buf.length) {
    const b = buf[off];
    if (b === 0x3b) { off++; break; }
    if (b === 0x21) {
      off += 2; // 0x21 + label
      // 跳过子块
      while (off < buf.length) {
        const len = buf[off++];
        if (len === 0) break;
        off += len;
      }
    } else if (b === 0x2c) {
      off += 10;
      const lp = buf[off - 1];
      if (lp & 0x80) off += 3 * (1 << ((lp & 7) + 1));
      off++; // minCodeSize
      while (off < buf.length) {
        const len = buf[off++];
        if (len === 0) break;
        off += len;
      }
      frames++;
    } else {
      problems.push(`偏移 ${off} 处出现无法识别的块 0x${b.toString(16)}`);
      break;
    }
  }
  if (off !== buf.length) problems.push(`块链结束于 ${off}，文件长 ${buf.length}`);
  return { ok: problems.length === 0, problems, w, h, frames, gctSize, bytes: buf.length };
}

/** 解回本工程自己产出的 GIF（单帧 → RGBA）。用于验证编码是否真的正确，不追求通用 */
export function decodeGif(buf, which = 0) {
  if (buf.toString("ascii", 0, 6) !== "GIF89a") throw new Error("不是 GIF89a");
  const w = buf.readUInt16LE(6), h = buf.readUInt16LE(8);
  const packed = buf[10];
  const gctSize = packed & 0x80 ? 1 << ((packed & 7) + 1) : 0;
  let off = 13;
  const gct = [];
  for (let i = 0; i < gctSize; i++) gct.push([buf[off + i * 3], buf[off + i * 3 + 1], buf[off + i * 3 + 2]]);
  off += gctSize * 3;

  let seen = 0;
  while (off < buf.length) {
    const b = buf[off];
    if (b === 0x3b) break;
    if (b === 0x21) {
      off += 2;
      while (off < buf.length && buf[off] !== 0) off += buf[off] + 1;
      off++;
    } else if (b === 0x2c) {
      off += 10;
      const lp = buf[off - 1];
      let lct = null;
      if (lp & 0x80) {
        const n = 1 << ((lp & 7) + 1);
        lct = [];
        for (let i = 0; i < n; i++) lct.push([buf[off + i * 3], buf[off + i * 3 + 1], buf[off + i * 3 + 2]]);
        off += n * 3;
      }
      const minCodeSize = buf[off++];
      const chunks = [];
      while (off < buf.length && buf[off] !== 0) {
        const len = buf[off++];
        chunks.push(buf.subarray(off, off + len));
        off += len;
      }
      off++;
      if (seen++ !== which) continue;

      const data = Buffer.concat(chunks);
      const idx = unlzw(minCodeSize, data, w * h);
      const table = lct ?? gct;
      const out = new Uint8ClampedArray(w * h * 4);
      for (let p = 0; p < w * h; p++) {
        const c = table[idx[p]] ?? [0, 0, 0];
        out[p * 4] = c[0];
        out[p * 4 + 1] = c[1];
        out[p * 4 + 2] = c[2];
        out[p * 4 + 3] = 255;
      }
      return { w, h, data: out, paletteSize: table.length };
    } else {
      break;
    }
  }
  throw new Error(`没找到第 ${which} 帧`);
}
