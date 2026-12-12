import { hex } from "../../core/color.js";

// One original right-facing character. Parts use the same bind position for every clip.
export const SIZE = Object.freeze([48, 48]);
export const ORIGIN = Object.freeze([24, 44]); // Ground line is directly below the soles.

const inks = {
  "#": "#20222b", h: "#4b2f2a", m: "#714735", g: "#a16a49",
  s: "#a96146", n: "#d68f63", l: "#f3ba83",
  d: "#233e64", b: "#366291", B: "#4c81b1", H: "#6ca1c4",
  t: "#2c2e38", p: "#40424e", P: "#565a64",
  k: "#32313a", K: "#57545a", a: "#8b8380",
};
export const PERSON_PALETTE = Object.freeze(Object.values(inks));
const inkKeys = Object.keys(inks);

// [canvas x, canvas y, rows] in back-to-front order; dots are transparent.
const parts = {
  farArm: [25, 19, [
    ".#d#.", ".#db#", ".#db#", ".#dd#", ".##s#", ".#sn#",
    ".#sn#", "..#s#", "..#s#", "...#.",
  ]],
  farLeg: [23, 28, [
    ".###..", "#ttp#.", "#ttp#.", ".#tp#.", ".#tpp#", ".#ttp#", ".#ttp#",
    "..#tp#", "..#tp#", "..#tp#", "..#tp#", "..#tt#", "..####",
  ]],
  farShoe: [25, 40, [
    ".#kk#..", ".#kkK#.", ".#kkKK#", ".######",
  ]],
  nearLeg: [18, 27, [
    "..#####", ".#pppP#", ".#ppPP#", ".#PppP#", ".#Ppp#.", ".#Ppp#.", ".#Ppp#.",
    ".#ppP#.", ".#pPP#.", ".#ppp#.", ".#Ppp#.", ".#Ppp#.", ".#ppt#.", ".#####.",
  ]],
  nearShoe: [18, 40, [
    ".#kK#...", ".#kKK##.", ".#KKaKK#", ".#######",
  ]],
  neck: [22, 13, [
    "#sn#.", "#snl#", "#snn#", ".#sn#", ".#n#.",
  ]],
  shirt: [18, 16, [
    ".....#...#..", // Neckline overlaps the neck.
    "...##b##b#..",
    "..#dbbbBHb#.",
    ".#dbbbBHBB#.",
    ".#dbbBBBBb#.",
    ".#dbbBBbbb#.",
    ".#dbbbbbb#..",
    "..#dbbbBb#..",
    "..#dbbbBb#..",
    "..#dbdBbb#..",
    "..#dbbbbb#..",
    "..#ddbddb#..",
    "..########..",
  ]],
  nearArm: [19, 21, [
    ".###..", ".#sn#.", ".#sn#.", ".#sn#.", "..#sl#",
    "..#nl#", "..#nn#", "..#sn#", "...##.",
  ]],
  sleeve: [18, 17, [
    "...####.",
    "..#dBBb#",
    ".#dBHHb#",
    ".#bBBbd#",
    ".#dbbd#.",
    "..####..",
  ]],
  head: [19, 5, [
    "...#####....",
    "..#mmggm#...",
    ".#hmmgggm#..",
    "#hhmmmhhh#..",
    "#hmmhhhml#..",
    "#hmhhsnll#..",
    ".#hhnsnl##..",
    ".#hhnlnlll#.",
    "..#hsnlnll#.",
    "...#snnsn#..",
    "....#snn#...",
    ".....###....",
  ]],
};

// Three small, opaque clusters. Their order and timing belong to the clip, not the art.
// Each patch uses coordinates relative to its own part so it follows that part in a new pose.
const breathing = [
  ["fold", "shirt", 8, 3, ["BB", "HB", "BB"]],       // Upper fold lifts into the light.
  ["chest", "shirt", 10, 3, ["B#", "b#", "#."]],     // Chest extends a pixel at the front.
  ["shoulder", "sleeve", 2, -1, [".##.", "#BBb", "dHB."]], // Shoulder lifts into the neckline.
];

export function personInks(palette = PERSON_PALETTE) {
  return Object.fromEntries(inkKeys.map((key, i) => [key, hex(palette[i])]));
}

// A pose can supply local [dx, dy] offsets per named part; absent parts keep their bind position.
export function drawPerson(p, colors, { offsets = {}, breath = {} } = {}) {
  for (const [part, [x, y, rows]] of Object.entries(parts)) {
    const [dx, dy] = offsets[part] ?? [0, 0];
    const px = x - ORIGIN[0] + dx, py = y - ORIGIN[1] + dy;
    p.sprite(rows, colors, px, py);
    for (const [channel, key, bx, by, patch] of breathing)
      if (key === part && breath[channel]) p.sprite(patch, colors, px + bx, py + by);
  }
}
