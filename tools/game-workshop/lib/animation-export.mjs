import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

function skipBlocks(buf, start) {
  let i = start;
  while (i < buf.length) {
    const size = buf[i++];
    if (!size) return i;
    i += size;
  }
  throw new Error("GIF 数据块不完整");
}

// FFmpeg provides the palette and image data. The GIF control blocks carry the
// real frame timings (centiseconds), including the final frame.
export function setGifDurations(buf, durations) {
  if (!/^GIF8[79]a$/.test(buf.toString("ascii", 0, 6))) throw new Error("无效的 GIF");
  const tableSize = (flags) => flags & 128 ? 3 * (2 << (flags & 7)) : 0;
  const globalTableSize = tableSize(buf[10]);
  let i = 13 + globalTableSize, count = 0, control = null, elapsed = 0, elapsedCs = 0;
  const controls = [];
  let hasTransparency = false;
  while (i < buf.length && buf[i] !== 0x3b) {
    if (buf[i] === 0x21) {
      if (buf[i + 1] === 0xf9 && buf[i + 2] === 4) control = i + 4;
      i = skipBlocks(buf, i + 2);
    } else if (buf[i] === 0x2c && i + 10 < buf.length) {
      if (control === null || count >= durations.length) throw new Error("GIF 帧数与源动画不一致");
      elapsed += durations[count++];
      const delay = Math.max(1, Math.round(elapsed / 10) - elapsedCs);
      if (delay > 65_535) throw new Error("单帧时长超出 GIF 上限");
      buf.writeUInt16LE(delay, control);
      const localTableSize = tableSize(buf[i + 9]);
      if (buf[control - 1] & 1) hasTransparency = true;
      controls.push({ at: control, localTableSize });
      elapsedCs += delay;
      control = null;
      i = skipBlocks(buf, i + 11 + localTableSize);
    } else throw new Error("无法识别的 GIF 数据块");
  }
  if (count !== durations.length || buf[i] !== 0x3b) throw new Error("GIF 帧数与源动画不一致");
  if (hasTransparency) {
    for (const { at, localTableSize } of controls) {
      const flags = buf[at - 1];
      // Older FFmpeg versions can write a compact local palette for the
      // first frame. Keep that frame's own transparency index.
      if (!(flags & 1)) {
        // An opaque frame using the shared palette can still clear to the
        // reserved transparent background before the next frame.
        if (localTableSize || !globalTableSize) throw new Error("GIF 帧缺少可用的透明色索引");
        buf[at + 2] = buf[11];
      }
      buf[at - 1] = (flags & ~0x1c) | 0x09;
    }
  }
  return buf;
}

function chunk(tag, data) {
  const header = Buffer.alloc(8);
  header.write(tag, "ascii");
  header.writeUInt32LE(data.length, 4);
  return data.length % 2 ? Buffer.concat([header, data, Buffer.alloc(1)]) : Buffer.concat([header, data]);
}

function losslessPayload(buf) {
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WEBP") throw new Error("无效的 WebP 帧");
  for (let i = 12; i + 8 <= buf.length;) {
    const size = buf.readUInt32LE(i + 4);
    const next = i + 8 + size + (size & 1);
    if (next > buf.length) break;
    if (buf.toString("ascii", i, i + 4) === "VP8L") return buf.subarray(i, next);
    i = next;
  }
  throw new Error("WebP 帧缺少无损像素块");
}

// Assemble independently encoded VP8L frames so equal frames aren't merged,
// and each duration (including 1ms and the final frame) survives exactly.
export function muxWebp(frames, { w, h, durations, loop }) {
  const header = Buffer.alloc(10);
  header[0] = 0x12; // alpha + animation
  header.writeUIntLE(w - 1, 4, 3);
  header.writeUIntLE(h - 1, 7, 3);
  const anim = Buffer.alloc(6);
  anim.writeUInt16LE(loop === false ? 1 : 0, 4);
  const chunks = [Buffer.from("WEBP"), chunk("VP8X", header), chunk("ANIM", anim)];
  frames.forEach((buf, i) => {
    const f = Buffer.alloc(16);
    f.writeUIntLE(w - 1, 6, 3);
    f.writeUIntLE(h - 1, 9, 3);
    f.writeUIntLE(durations[i], 12, 3);
    f[15] = 2; // replace, so transparent pixels erase the previous frame
    chunks.push(chunk("ANMF", Buffer.concat([f, losslessPayload(buf)])));
  });
  return chunk("RIFF", Buffer.concat(chunks));
}

export async function writeAnimation(kind, frames, meta, dir, outFile, ffmpeg) {
  const file = (i, ext) => path.join(dir, `f${String(i).padStart(4, "0")}.${ext}`);
  for (let i = 0; i < frames.length; i++) await writeFile(file(i, "png"), frames[i]);
  const input = ["-y", "-v", "error", "-framerate", "25", "-start_number", "0", "-i", path.join(dir, "f%04d.png")];
  const durations = meta.frames.map((f) => Math.max(1, Math.round(f.duration || 33)));
  if (kind === "gif") {
    await ffmpeg([...input, "-filter_complex",
      "[0:v]split[a][b];[a]palettegen=reserve_transparent=1:stats_mode=full[p];[b][p]paletteuse=alpha_threshold=128",
      "-gifflags", "-offsetting-transdiff", "-loop", meta.loop === false ? "-1" : "0", outFile]);
    await writeFile(outFile, setGifDurations(await readFile(outFile), durations));
  } else {
    await ffmpeg([...input, "-c:v", "libwebp", "-lossless", "1", "-pix_fmt", "bgra", "-start_number", "0", path.join(dir, "f%04d.webp")]);
    const encoded = await Promise.all(frames.map((_, i) => readFile(file(i, "webp"))));
    await writeFile(outFile, muxWebp(encoded, { w: meta.frameW, h: meta.frameH, durations, loop: meta.loop }));
  }
}
