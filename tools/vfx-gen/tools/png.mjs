// 最小 PNG 编码器（RGBA8888，无外部依赖）。只做本工程需要的：不透明/透明、无损、逐行 filter 0。
import { deflateSync, inflateSync } from "node:zlib";

const crcTable = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** rgba: Uint8ClampedArray|Buffer, 长度 w*h*4 */
export function encodePng(w, h, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = w * 4;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** 最近邻整数倍放大，保证像素不被插值糊掉 */
export function upscale(w, h, rgba, k) {
  if (k === 1) return rgba;
  const W = w * k, H = h * k;
  const out = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) {
    const sy = (y / k) | 0;
    for (let x = 0; x < W; x++) {
      const si = (sy * w + ((x / k) | 0)) * 4;
      const di = (y * W + x) * 4;
      out[di] = rgba[si];
      out[di + 1] = rgba[si + 1];
      out[di + 2] = rgba[si + 2];
      out[di + 3] = rgba[si + 3];
    }
  }
  return out;
}

/** 把已编码的帧块拼成图集（都来自同一编码器的 raw buffer，这里拼像素而不是解 PNG） */export function packSheet(frames, fw, fh, cols, rows, gap = 0) {
  const W = cols * fw + (cols - 1) * gap;
  const H = rows * fh + (rows - 1) * gap;
  const out = new Uint8ClampedArray(W * H * 4);
  frames.forEach((f, i) => {
    const cx = (i % cols) * (fw + gap);
    const cy = ((i / cols) | 0) * (fh + gap);
    for (let y = 0; y < fh; y++) {
      const si = y * fw * 4;
      const di = ((cy + y) * W + cx) * 4;
      out.set(f.subarray(si, si + fw * 4), di);
    }
  });
  return { data: out, width: W, height: H };
}

/** 解回本工程自己产出的 PNG（8bit RGBA / filter 0）。不追求通用，只服务产物自检 */
export function decodePng(buf) {
  if (buf.length < 8 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error("不是 PNG 文件");
  let off = 8, w = 0, h = 0;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString("ascii", off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      if (data[8] !== 8) throw new Error(`只支持 8bit 色深，收到 ${data[8]}bit`);
      if (data[9] !== 6) throw new Error(`只支持 RGBA，收到 colorType ${data[9]}`);
    } else if (type === "IDAT") {
      idat.push(data);
    } else if (type === "IEND") {
      break;
    }
    off += 12 + len;
  }
  if (!w || !h) throw new Error("没读到 IHDR");

  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  if (raw.length < (stride + 1) * h) throw new Error("IDAT 数据不完整");

  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    if (f !== 0) throw new Error(`第 ${y} 行 filter=${f}，本工程产物应恒为 0`);
    out.set(raw.subarray(y * (stride + 1) + 1, y * (stride + 1) + 1 + stride), y * stride);
  }
  return { w, h, data: out };
}
