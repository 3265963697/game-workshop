import { hex } from "../../core/color.js";

const inks = {
  X: "#241d30", d: "#39314a", m: "#563d55", l: "#79516a",
  s: "#a85650", n: "#d47859", p: "#ed9b6c", P: "#ffc489",
  o: "#8e4238", a: "#c26332", y: "#ed973d", Y: "#ffc45a", H: "#ffe18a",
  t: "#153d49", g: "#20656c", G: "#329591", T: "#67c4ae",
  b: "#30394e", B: "#464f69", L: "#5e6d81", w: "#b7a69f", W: "#e5d5bb",
};
const palette = Object.values(inks);
const fps = 3;
const size = [40, 40];
const origin = [20, 35];

export const meta = {
  name: "雨巷信使 · 四帧待机",
  desc: "琥珀色雨衣和青绿围巾的像素信使，原地呼吸，风吹动围巾。",
  size, origin, duration: 4 / fps, fps, loop: true, audio: false,
  tags: ["character", "pixel-art", "idle", "loop"],
  options: { palette, seed: 1 },
  params: {
    palette: { type: "color[]", min: palette.length, default: palette },
    seed: { type: "int", min: 1, max: 1, default: 1 },
  },
};

// y=34 is the common sole row. The body acts above the stationary legs and boots.
const stride = [
  [20, 25, [".XXXXXX", "XbbBBBX", "XbbBLBX", ".XbBLBX", ".XbBBX.", "..XbBX.", "..XbbX."]],
  [21, 31, [".XXXXX...", ".XbBBXX..", "XbbwWWwX.", "XXXXXXXX."]],
  [13, 25, ["..XXXXXXX", ".XBBLLBbX", ".XBBBLbX.", ".XbBBLbX.", ".XBBLbX..", ".XBBbbX..", ".XbbbX..."]],
  [12, 31, ["..XXXXXX..", ".XBBbBLXX.", "XbBWwWWWWX", "XXXXXXXXXX"]],
];

const farSleeve = [23, 19, [".XX....", "XayX...", "XayyX..", ".XayYX.", ".XaayX.", "..XayX.", "..XXXX.", "...XnX.", "...XpsX", "....XX."]];
const jacket = [12, 17, [
  "....XXXXXXX....", "..XXyyyyYYYXX..", ".XayYYYYYYYYyX.", "XayYYHYYYYHYyaX", "XayyYYYYoYYYYaX",
  "XayyYYYaXYYYyaX", "XayyyyYaoYYyyaX", "XayyyyYaXyyyyXX", "XoyyyaYaoyyyyX.", "XoayyaaaXyyyXX.",
  ".XoaayaaoyyyX..", ".XooaayaaayX...", "..XXXXXXXXXX...",
]];
const sleeve = [11, 20, [
  "..XXXXX.", ".XayYYHX", "XayYHHYX", "XayYYYYX", "XayyyaX.", "XoyyaX..", ".XaaX...", ".XXXX...", ".XspX...", ".XsnX...", "..XX....",
]];
const face = [13, 5, [
  ".....XXXXXXX....", "...XXmmmmllmXX..", "..XmmllllllmmmX.", ".XmmllllmmmmdmmX", "XmmllmmmddmdddXX",
  "XmlmmdddmmdXXpX.", "XmmddmdddXXpPPX.", "XddddddXXnppPPX.", ".XddddXppnpXpPX.", ".XddXXnPPppXpPPX",
  "..XdXpnPPpnppXX.", "..XdXnpppspppPX.", "...XXsnpnpsppX..", "....XsspnnnnX...", ".....XssnnXX....", ".....XXXXXX.....",
]];
const collar = [14, 17, [
  ".XXX....XXX.", "XGGGXXXXGTGX", "XTGGGGGTTGGX", "XgTTTGGGGgX.", ".XggggggXX..", "..XXXXXX....",
]];

// The loose scarf trails the chest's motion: it reaches out after the chest starts to settle.
const scarfEnds = [
  [7, 19, ["......XXXX.", "....XXGTGX.", "...XGTGGX..", "..XGTGgX...", ".XGTGgX....", "XGGggX.....", "XgXXX......", ".X........."]],
  [6, 19, [".......XXXX.", ".....XXGTGX.", "...XXGTGGX..", "..XGTGGgX...", ".XGTGggX....", "XGGggXX.....", "XgXXX.......", ".X.........."]],
  [5, 19, [".........XXXX", ".......XXGTGX", "....XXXGTGGX.", "..XXGTTGGgX..", "XXGTGGggXX...", "XGGggXXX.....", ".XXXX........"]],
  [5, 20, [".........XXXX", "..XXXXXXXGTGX", "XXGTTTTTGGgX.", "XGGGGGgggXX..", ".XXXXXXXX...."]],
];

const poses = [
  { chest: 0, headX: 0, headY: 0, elbowX: 0, elbowY: 0 },
  { chest: -1, headX: 0, headY: -1, elbowX: 0, elbowY: -1 },
  { chest: -1, headX: 1, headY: -1, elbowX: -1, elbowY: -1 },
  { chest: 0, headX: 0, headY: 0, elbowX: -1, elbowY: 0 },
];

export function create({ palette: selected = palette }) {
  const colors = Object.fromEntries(Object.keys(inks).map((key, i) => [key, hex(selected[i])]));
  return { draw(p, time) {
    const frame = Math.floor(time * fps + 1e-8) % poses.length;
    const { chest, headX, headY, elbowX, elbowY } = poses[frame];
    const paint = ([x, y, rows], dx = 0, dy = 0) => p.sprite(rows, colors, x + dx - origin[0], y + dy - origin[1]);
    for (const part of stride) paint(part);
    paint(farSleeve, 0, chest);
    paint(jacket, 0, chest);
    paint(sleeve, elbowX, elbowY);
    paint(scarfEnds[frame]);
    paint(face, headX, headY);
    paint(collar, 0, chest);
  } };
}
