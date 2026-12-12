export const cueNames = {
  "blade-sweep": "刀锋挥扫", "blade-return": "回旋刀风", "blade-dive": "俯冲刀风", "blade-hit": "刀刃命中",
  "shear-snap": "断口脆裂", "shear-chips": "薄片碎屑",
  "ground-hit": "重击落地", "electric-charge": "电弧蓄势", "electric-dash": "闪电突进", "electric-crack": "落点雷鸣",
  "radiant-chime": "清亮钟响", "verdict-impact": "圣剑落地", "fire-rush": "火焰掠过", "paw-step": "兽爪轻踏", "paw-impact": "兽爪着地",
  "rock-fall": "碎石滚落", "seed-tap": "种子落地", "seed-crack": "种子破壳", "leaf-unfurl": "枝叶舒展",
  "water-sweep": "水流卷动", "water-splash": "水花拍击", "bubble-rise": "气泡破开", "air-move": "移动气流",
  "soft-impact": "轻碰", "ice-crack": "冰层脆裂", "water-bed": "水流底声", "wind-bed": "风声循环",
  "poison-bed": "雾气底声", "fire-bed": "火焰底声",
};

export const maxImportMs = 30_000;
export const maxImportBytes = 44 + 44100 * 4 * maxImportMs / 1000;
export const audioAssetId = /^[0-9a-f]{64}$/;
const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
const reject = () => { throw new Error("无效的音效设置"); };
const check = (value, keys) => {
  if (!isRecord(value) || Object.keys(value).some(key => !keys.includes(key))) reject();
};
const gain = value => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 2;
const offset = value => Number.isInteger(value) && Math.abs(value) <= maxImportMs;

export function normalizeAudioEdit(value) {
  if (value === undefined) return undefined;
  check(value, ["gain", "offsetMs", "cues", "asset"]);
  const result = {};
  if (Object.hasOwn(value, "gain")) {
    if (!gain(value.gain)) reject();
    if (value.gain !== 1) result.gain = value.gain;
  }
  if (Object.hasOwn(value, "offsetMs")) {
    if (!offset(value.offsetMs)) reject();
    if (value.offsetMs) result.offsetMs = value.offsetMs;
  }
  if (Object.hasOwn(value, "cues")) {
    if (!isRecord(value.cues) || Object.keys(value.cues).length > 40) reject();
    const cues = {};
    for (const id of Object.keys(value.cues).sort()) {
      if (!Object.keys(cueNames).some(cue => cue === id || id.startsWith(cue + "-") && /^\d{1,3}$/.test(id.slice(cue.length + 1)))) reject();
      const cue = value.cues[id];
      check(cue, ["gain", "offsetMs", "replacement"]);
      const entry = {};
      if (Object.hasOwn(cue, "gain")) {
        if (!gain(cue.gain)) reject();
        if (cue.gain !== 1) entry.gain = cue.gain;
      }
      if (Object.hasOwn(cue, "offsetMs")) {
        if (!offset(cue.offsetMs)) reject();
        if (cue.offsetMs) entry.offsetMs = cue.offsetMs;
      }
      if (Object.hasOwn(cue, "replacement")) {
        if (typeof cue.replacement !== "string" || !Object.hasOwn(cueNames, cue.replacement)) reject();
        entry.replacement = cue.replacement;
      }
      if (Object.keys(entry).length) cues[id] = entry;
    }
    if (Object.keys(cues).length) result.cues = cues;
  }
  if (Object.hasOwn(value, "asset")) {
    const asset = value.asset;
    check(asset, ["id", "name"]);
    if (typeof asset.id !== "string" || !audioAssetId.test(asset.id) || typeof asset.name !== "string"
      || !asset.name.trim() || asset.name.length > 100 || /[\x00-\x1f]/.test(asset.name)) reject();
    result.asset = { id: asset.id, name: asset.name };
  }
  return Object.keys(result).length ? result : undefined;
}

/** Browser imports are decoded and converted to this fixed 16-bit stereo layout. */
export function readImportedWav(wav) {
  const text = (a, b) => wav.toString("ascii", a, b);
  if (wav.length <= 44 || wav.length > maxImportBytes || (wav.length - 44) % 4
    || text(0, 4) !== "RIFF" || wav.readUInt32LE(4) !== wav.length - 8
    || text(8, 16) !== "WAVEfmt " || wav.readUInt32LE(16) !== 16
    || wav.readUInt16LE(20) !== 1 || wav.readUInt16LE(22) !== 2
    || wav.readUInt32LE(24) !== 44100 || wav.readUInt32LE(28) !== 176400
    || wav.readUInt16LE(32) !== 4 || wav.readUInt16LE(34) !== 16
    || text(36, 40) !== "data" || wav.readUInt32LE(40) !== wav.length - 44) {
    throw new Error("需要长度不超过 30 秒的 44.1 kHz 16 位立体声 WAV");
  }
  return wav.subarray(44);
}
