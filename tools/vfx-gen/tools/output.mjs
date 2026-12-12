import {
  lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync,
  renameSync, rmSync, unlinkSync,
} from "node:fs";
import { basename, dirname, join } from "node:path";

const frameName = /^f(?:\d{3}|[1-9]\d{3})\.png$/;
const stagePrefix = ".vfx-render-";
const info = path => lstatSync(path, { throwIfNoEntry: false });

function previousAudioClips(outDir) {
  const file = join(outDir, "sheet.json");
  if (!info(file)?.isFile()) return [];
  try {
    const { meta } = JSON.parse(readFileSync(file, "utf8"));
    if (meta?.app !== "vfx-gen") return [];
    return Object.values(meta.vfxgen?.audio?.clips ?? {}).filter(name => (
      typeof name === "string" && /^sfx-[a-z0-9-]+\.wav$/.test(name)
    ));
  } catch (error) {
    if (!(error instanceof SyntaxError) && error.code !== "ENOENT") throw error;
    return [];
  }
}

/** Encode a complete run before publishing it. Only renderer-owned paths are replaced or pruned. */
export function publishRender(outDir, write, optionalFiles = ["preview.gif"]) {
  mkdirSync(dirname(outDir), { recursive: true });
  const parent = realpathSync(dirname(outDir));
  const stage = mkdtempSync(join(parent, stagePrefix));
  try {
    const stagedFrames = join(stage, "frames");
    mkdirSync(stagedFrames);
    write(stage, stagedFrames);
    const dest = info(outDir);
    if (!dest) {
      renameSync(stage, outDir);
      return;
    }
    if (!dest.isDirectory()) throw new Error(`输出路径不是普通目录：${outDir}`);
    const destFrames = join(outDir, "frames");
    const dirInfo = info(destFrames);
    if (dirInfo && !dirInfo.isDirectory()) throw new Error(`帧输出路径不是普通目录：${destFrames}`);

    const nextFrames = new Set(readdirSync(stagedFrames));
    const oldFrames = dirInfo ? readdirSync(destFrames, { withFileTypes: true }) : [];
    const present = optionalFiles.filter(name => info(join(stage, name)));
    const topFiles = ["sheet.png", "metrics.json", ...present, "sheet.json"];
    // Check for directory/file conflicts before replacing anything in an existing result.
    for (const target of [...topFiles.map(name => join(outDir, name)), ...[...nextFrames].map(name => join(destFrames, name))]) {
      if (info(target)?.isDirectory()) throw new Error(`生成文件的位置已被目录占用：${target}`);
    }
    if (!dirInfo) mkdirSync(destFrames);
    for (const name of nextFrames) renameSync(join(stagedFrames, name), join(destFrames, name));
    for (const entry of oldFrames) {
      if ((entry.isFile() || entry.isSymbolicLink()) && frameName.test(entry.name) && !nextFrames.has(entry.name)) {
        unlinkSync(join(destFrames, entry.name));
      }
    }
    for (const name of new Set([...optionalFiles, ...previousAudioClips(outDir)])) {
      if (present.includes(name)) continue;
      const target = join(outDir, name);
      const entry = info(target);
      if (entry?.isFile() || entry?.isSymbolicLink()) unlinkSync(target);
    }
    // The atlas metadata is the last file to become visible.
    for (const name of topFiles) renameSync(join(stage, name), join(outDir, name));
  } finally {
    if (info(stage)) {
      const actual = realpathSync(stage);
      if (dirname(actual) === parent && basename(actual).startsWith(stagePrefix)) rmSync(actual, { recursive: true, force: true });
    }
  }
}
