import { drawPerson, ORIGIN, PERSON_PALETTE, personInks, SIZE } from "./plain-person-art.js";

const duration = 1.2;
const seed = 1;

export const meta = {
  name: "普通像素人物 · 待机",
  desc: "朝右侧视的像素人物自然站立，胸肩轻轻吸气、短停、呼气。双脚固定。",
  size: SIZE, origin: ORIGIN, duration, fps: 25, loop: true, audio: false,
  tags: ["character", "pixel-art", "idle", "loop"],
  options: { palette: PERSON_PALETTE, seed },
  params: {
    palette: { type: "color[]", min: PERSON_PALETTE.length, default: PERSON_PALETTE },
    seed: { type: "int", min: 1, max: 1, default: seed },
  },
};

// Time boundaries in seconds: settle, inhale in three small steps, hold, exhale, settle.
// The neutral hold straddles the wrap, so there is no extra duplicate pause at the seam.
const beats = [[0.12, 0], [0.24, 1], [0.36, 2], [0.60, 3], [0.76, 2], [0.96, 1]];

function idlePose(t) {
  const step = beats.find(([end]) => t < end - 1e-8)?.[1] ?? 0;
  return { breath: { fold: step >= 1, chest: step >= 2, shoulder: step >= 3 } };
}

export function create({ palette }) {
  const colors = personInks(palette);
  return { draw: (p, t) => drawPerson(p, colors, idlePose(t)) };
}
