import { clamp, lerp } from "../core/math.js";
import { flow, flecks, struck, membrane } from "./acoustic-textures.mjs";

const mic = (name, db, opts = {}) => ({ kind: "mic", name, db, ...opts });
const cue = (ms, ...layers) => ({ ms, layers });
const trim = (ms, at = 0, low = 60, high = 8500, speed = 1) => ({ ms, at, low, high, speed });
const room = (db, ms, low, high, at = 14) => flow(db, ms, low, high, { at, attack: 11, release: ms * .7, fall: .62, weight: .8 });
const earthBody = (db, ms, hz, at = 0) => struck(db, ms,
  [[hz, 1, 35], [hz * 1.57, .5, 22], [hz * 2.78, .19, 12]], { at, excite: 6, release: ms * .36 });
const splinters = (db, ms, { at = 0, low = 570, high = 3900, count = 15, decay = 2, grain } = {}) =>
  flecks(db, ms, low, high, { at, count, grain, ramp: decay, strike: true, release: ms * .23 });

const descriptions = {
  dragonFire: "紫焰从刀身掠过，命中有短促纤维断裂，最后一刀才带地面闷震和余火。",
  dragonIce: "刀口更薄、更脆，命中伴随冰壳崩裂，俯冲落地后留一阵细碎冰粒。",
  "thunder-breath-first-form": "稀疏静电逐步积累，接一记极短的突进，然后是一声从近爆到远滚的雷。",
  "celestial-verdict": "起阵是缓慢聚拢的金属共振；铸成、坠剑和触地各有自己的起音与余振。",
  "meteor-impact": "短促的下坠压力、石片先撞、砂屑再滚。尺度比地裂版更近、更小。",
  "flame-breath-triple-slash": "第一刀点火、第二刀擦回、第三刀下劈。三次起音和重量各不相同。",
  "teal-cross-slash": "第一刀轻掠，留一拍空隙；反挑更重，交点白闪时叠一声短促的金属脆响。",
  "stagger-cut": "一声干净的刀风，留一帧静拍；残痕错位时脆裂，最后只剩几声细碎的薄片剥落。",
  "stagger-cut-remake": "一记向右下压的重刀风，锋口熄灭后薄板掰裂；上片和下片先后剥落为短促的碎响。",
  "flame-breath-flame-tiger": "先有火头抬起，再是厚实的向前推进，冲撞时火团散开。",
  "flame-breath-flame-tiger-flow": "火势连续铺开，气流由薄变厚；着点以滚开的焰浪收尾。",
  "flame-breath-flame-tiger-keyframe": "瞬间点燃，有短促的火星和停连，落点收紧成一记干脆的破裂。",
  "flame-breath-flame-tiger-pounce": "蹬出的爆气、俯扑时的兽息、合颚与硬落点相互分开。",
  "flame-tiger-reference-pounce": "保留开场火刃，让离地、吐息、前爪触地和后续沙土更像一只在动的兽。",
  "flame-tiger-reference-pounce-no-slash": "安静起步、低身蓄力、扑咬、前爪着地。没有刀锋掠过声。",
  "water-breath-water-wheel": "水沿窄面快速扫过，刀弧末端破成一片薄泼水与细水滴。",
  "water-breath-water-wheel-3d": "水从侧后绕到前方，近处更重，转开后留下厚泼水和落珠。",
  "poison-fog": "贴地的湿汽与稀疏的破泡。每声破泡跟随画面里的实际气泡。",
  "sunflower-bloom": "薄种壳先裂，嫩叶干涩舒展，花瓣分层展开时混入细小叶响。",
  "meteor-quake": "保留定稿：土面重击、石块破裂和地面余波。",
  "flower-bloom": "保留定稿：种子落地、干枝破壳、叶片展开。",
  "water-tornado": "保留定稿：近距离流水与桶水回旋的连续循环。",
};

export function designNote(effect, element) {
  if (effect?.startsWith("z-dragon-slash")) return element === "ice" ? descriptions.dragonIce : descriptions.dragonFire;
  return descriptions[effect];
}

function dragon(action, o) {
  const ice = o.element === "ice", fire = o.element === "fire";
  const steel = o.material === "steel", glass = o.material === "glass";
  const material = ice ? "ice-close" : steel ? "blade-draw" : glass ? "ice-fine" : "blade-pass";
  const ord = o.ordinal;
  const debris = o.debris !== 0;
  switch (action) {
    case "blade-sweep":
    case "blade-return":
    case "blade-dive": {
      const dive = action === "blade-dive", reverse = action === "blade-return";
      const ms = dive ? 294 : reverse ? 246 : 300 - Math.min(ord - 1, 2) * 34;
      return cue(ms, mic(reverse ? "blade-edge" : "blade-pass", dive ? -13 : -11, {
        ...trim(ms * .72, 0, ice ? 330 : 140, ice ? 6200 : 4700, reverse ? 1.24 : dive ? .84 : .97 + ord * .06),
        ...(!dive && !reverse && ord > 1 ? { take: 1 } : {}),
      }), flow(dive ? -13 : -17, ms * .91, ice ? 420 : 175, ice ? 4400 : 2050,
        { attack: dive ? 80 : 34, release: ms * .63, fall: dive ? .48 : .84 }),
      mic(material, ice ? -20 : -25, trim(ms * .51, dive ? 124 : 23, 560, 5700, ice ? 1.3 : 1.13)),
      ...(fire ? [splinters(-25, ms * .7, { at: ms * .27, low: 1050, high: 4200, count: 8, decay: .86 })] : []));
    }
    case "blade-hit":
      return cue(ice ? 255 : 199,
        mic(ice ? (ord === 1 ? "ice-close" : "ice-fine") : (ord === 1 ? "wood-split" : "wood-press"), ice ? -14 : -15,
          trim(167, 0, ice ? 125 : 175, ice ? 6900 : 4700, ord === 1 ? .96 : 1.15)),
        earthBody(-18 + o.force, 102, ord === 1 ? 178 : 142),
        ...(ice ? [splinters(-22, 203, { at: 13, low: 1450, high: 6700, count: 16 })] : [mic("blade-draw", -23, trim(120, 9, 630, 5300))]));
    case "ground-hit":
      return cue(705, earthBody(-8.5 + o.force, 210, ice ? 79 : 63),
        mic(ice ? "ice-heave" : "dirt-landing", -11, trim(295, 0, 78, 5400, .93)),
        ...(debris ? [mic(ice ? "ice-fine" : "rock-drag", -16, trim(380, 57, ice ? 200 : 85, ice ? 6000 : 3800, .91)),
          splinters(-22, 470, { at: 94, low: ice ? 1200 : 330, high: ice ? 6800 : 3600, count: 23, decay: 1.4 })] : []),
        ...(fire ? [mic("forge-flare", -21, trim(560, 79, 170, 3200, .85))] : []),
        room(-26, 638, 50, 490, 20));
    default:
      return null;
  }
}

function crossSlash(action) {
  switch (action) {
    case "blade-sweep":
      return cue(144,
        mic("blade-edge", -13, { ...trim(117, 0, 400, 6800, 1.23), fadeOut: 35 }),
        flow(-19, 138, 480, 4450, { attack: 12, release: 82, fall: .91, weight: .35 }));
    case "blade-return":
      return cue(196,
        mic("blade-pass", -10, { ...trim(169, 0, 170, 5500, 1.10), fadeOut: 60 }),
        mic("blade-pass-2", -19, trim(108, 5, 520, 6900, 1.34)),
        flow(-13, 185, 220, 4800, { attack: 15, release: 109, fall: .72, weight: .7 }));
    case "blade-hit":
      return cue(200,
        mic("anvil-point", -11, { ...trim(88, 0, 900, 8200, 1.18), fadeIn: .7, fadeOut: 32 }),
        struck(-15, 172, [[1640, .57, 28], [2610, 1, 26], [3880, .28, 19], [5850, .17, 10]],
          { attack: .7, excite: 3, release: 82 }),
        flecks(-25, 110, 2900, 7800, { at: 11, count: 5, grain: [1, 4], ramp: 2.2, release: 48 }));
    default:
      return null;
  }
}

function shear(action) {
  switch (action) {
    case "blade-sweep":
      return cue(123,
        mic("blade-edge", -10, { ...trim(92, 5, 460, 7200, 1.30), fadeIn: 12, fadeOut: 36 }),
        flow(-10, 123, 315, 5600, { attack: 26, release: 74, fall: 1.2, weight: .42, flutter: .30 }));
    case "shear-snap":
      return cue(57,
        mic("wood-split", -10, { ...trim(43, 0, 690, 7400, 1.3), fadeIn: .5, fadeOut: 23 }),
        struck(-11, 54, [[940, .51, 10], [1790, 1, 7], [3180, .45, 5], [5330, .19, 4]],
          { attack: .4, excite: 2.2, release: 28 }));
    case "shear-chips":
      return cue(146,
        ...[[0, -16, 2830], [38, -20, 3420], [84, -24, 3950]].map(([at, db, hz]) =>
          struck(db, 24, [[hz, 1, 4], [hz * 1.63, .28, 3]], { at, attack: .5, excite: 1.5, release: 14 })));
    default:
      return null;
  }
}

function foldedShear(action) {
  switch (action) {
    case "blade-sweep":
      return cue(131,
        mic("blade-pass", -8, { ...trim(111, 7, 250, 6800, 1.28), fadeIn: 18, fadeOut: 56 }),
        flow(-9, 130, 195, 4400, { attack: 38, release: 68, fall: 1.23, weight: .64, flutter: .27 }));
    case "shear-snap":
      return cue(56,
        mic("wood-split", -11, { ...trim(48, 0, 600, 7400, 1.28), fadeIn: .5, fadeOut: 28 }),
        struck(-9, 55, [[1120, .72, 10], [2170, 1, 8], [3700, .54, 5], [5680, .23, 3]],
          { attack: .4, excite: 1.6, release: 29 }));
    case "shear-chips":
      return cue(169,
        ...[[0,-16,3910], [13,-21,3260], [34,-17,2310], [67,-23,2740], [113,-27,3380]].map(([at, db, hz]) =>
          struck(db, 23, [[hz, 1, 4], [hz * 1.8, .19, 3]], { at, attack: .45, excite: 1.3, release: 14 })));
    default:
      return null;
  }
}

function lightning(action, o) {
  const bright = o.element === "ice" ? 1.21 : o.element === "fire" ? .68 : 1;
  switch (action) {
    case "electric-charge": {
      const ms = o.motionEnd ? clamp(o.motionEnd, 155, 530) : 270;
      return cue(ms, flow(-22, ms, 940 * bright, 4750 * bright, { attack: ms * .48, release: 27, fall: 1.38, flutter: .72 }),
        splinters(-16, ms * .84, { at: ms * .13, low: 1300 * bright, high: 7800 * bright, count: 12, decay: .53, grain: [1.3, 10] }),
        ...(o.material === "glass" ? [mic("ice-fine", -22, trim(120, ms * .43, 640, 6200, 1.6))] : []));
    }
    case "electric-dash":
      return cue(187, flow(-11, 143, 820 * bright, 8600 * bright, { attack: 8, release: 95, fall: .40, flutter: .7 }),
        splinters(-14, 91, { low: 1650 * bright, high: 8300 * bright, count: 8, grain: [1.5, 7], decay: 2.8 }),
        mic("blade-edge", -21, trim(107, 7, 640, 5600, 1.28)));
    case "electric-crack":
      return cue(697, mic("thunder-close", -9 + o.force, trim(667, 7, 59, 5000, .96)),
        splinters(-12, 112, { low: 770 * bright, high: 7670 * bright, count: 10, grain: [1.2, 13], decay: 3.6 }),
        earthBody(-15, 154, 86, 5), room(-21, 530, 51, 510, 39));
    default:
      return null;
  }
}

function verdict(action, o) {
  const softened = o.material === "air";
  switch (action) {
    case "radiant-chime": {
      const forge = o.ordinal > 1;
      const carriers = forge
        ? [[286, .57, 165], [520, 1, 137], [791, .49, 99], [1128, .19, 73], [1845, .11, 32]]
        : [[221, .7, 241], [331, 1, 164], [594, .33, 106], [984, .14, 161], [1451, .08, 80]];
      return cue(forge ? 641 : 724, struck(softened ? -24 : forge ? -14 : -19, forge ? 525 : 706, carriers,
        { at: forge ? 17 : 66, attack: forge ? 19 : 109, release: 179, excite: 32 }),
        flow(forge ? -17 : -18, forge ? 354 : 680, forge ? 440 : 225, forge ? 4800 : 2430,
          { attack: forge ? 21 : 189, release: forge ? 242 : 220, fall: forge ? .53 : 1.22 }),
        ...(forge ? [mic("blade-draw", -16, trim(208, 0, 450, 6080, .87)), splinters(-24, 251, { at: 47, low: 2200, high: 6900, count: 9 })] : []));
    }
    case "blade-dive":
      return cue(236, flow(-13, 196, 190, 3900, { attack: 29, release: 92, fall: .45, weight: .73 }),
        mic("blade-pass", -17, trim(166, 0, 210, 4600, .85)));
    case "verdict-impact":
      return cue(1030, earthBody(-11 + o.force, 215, 68),
        mic("anvil-point", -13, trim(184, 6, 150, 6200, .91)),
        struck(-18, 852, [[184, .65, 225], [318, .39, 162], [508, 1, 143], [971, .21, 105], [1574, .1, 70]],
          { at: 17, attack: 10, excite: 13, release: 271 }),
        room(-20, 806, 74, 980, 11),
        splinters(-28, 611, { at: 102, low: 1550, high: 6720, count: 21, decay: .9 }));
    default:
      return null;
  }
}

function meteor(action, o) {
  if (action === "air-move") return cue(314,
    flow(-10, 307, 145, 2400, { attack: 97, release: 53, fall: 1.32, weight: .65, flutter: .59 }),
    splinters(-25, 193, { at: 82, low: 525, high: 4780, count: 24, decay: .65 }),
    mic("rock-drag", -24, trim(213, 61, 210, 3300, 1.27)));
  if (action === "ground-hit") return cue(505,
    mic("rock-point", -8.6 + o.force, trim(183, 0, 95, 6600)),
    earthBody(-10, 148, 96), mic("sand-toe", -16, trim(337, 35, 200, 4400, 1.04)),
    splinters(-19, 398, { at: 31, low: 680, high: 4900, count: 29, decay: 2.9 }),
    room(-25, 385, 84, 650, 26));
  return null;
}

const fireCharacter = {
  "flame-breath-flame-tiger": { form: "roaring", low: 170, high: 2520, size: 69, bed: "forge-flare", foot: "rock-point" },
  "flame-breath-flame-tiger-flow": { form: "rolling", low: 140, high: 1880, size: 61, bed: "fire-draft", foot: "dirt-landing" },
  "flame-breath-flame-tiger-keyframe": { form: "sharp", low: 300, high: 4810, size: 97, bed: "flint-ignition", foot: "rock-point" },
  "flame-breath-flame-tiger-pounce": { form: "fang", low: 158, high: 3270, size: 87, bed: "cat-huff", foot: "rock-point" },
  "flame-tiger-reference-pounce": { form: "paw", low: 180, high: 2040, size: 106, bed: "cat-rush", foot: "dirt-landing" },
  "flame-tiger-reference-pounce-no-slash": { form: "stalk", low: 115, high: 1440, size: 77, bed: "cat-huff", foot: "sand-toe" },
};

function tiger(action, o, type) {
  const { form, low, high, size, bed, foot } = type;
  const grounded = ["paw", "stalk"].includes(form);
  const fang = ["fang", "paw", "stalk"].includes(form);
  switch (action) {
    case "fire-rush":
      return cue(form === "rolling" ? 360 : 275,
        mic(form === "sharp" ? "flint-ignition" : grounded ? "flame-skim" : "forge-flare", grounded ? -16 : -13,
          trim(form === "rolling" ? 333 : 212, 1, low, high * 1.3, form === "sharp" ? 1.22 : .91)),
        flow(-13, form === "rolling" ? 350 : 235, low, high,
          { attack: form === "rolling" ? 87 : 24, release: 113, fall: form === "sharp" ? .68 : .92, flutter: .63 }),
        splinters(form === "sharp" ? -16 : -24, form === "rolling" ? 328 : 198, { at: 16, low: 870, high: 5000, count: form === "sharp" ? 23 : 10 }));
    case "paw-step":
      return cue(230, mic(form === "stalk" ? "sand-toe" : "dirt-step-dry", -15, trim(182, 0, 95, 4120, 1.03)),
        earthBody(-17, 134, 184), splinters(-24, 170, { at: 13, low: 650, high: 3400, count: 8, decay: 3.2 }));
    case "air-move":
      return cue(o.durationMs ?? 405,
        flow(form === "stalk" ? -18 : -11, o.durationMs ?? 365, low, high,
          { attack: form === "rolling" ? 91 : form === "stalk" ? 54 : 38, release: fang ? 80 : 106, fall: fang ? .66 : .81, weight: .66, flutter: .66 }),
        mic(bed, fang ? -11 : -15, { ...trim(o.durationMs ?? 364, fang ? 73 : 0, fang ? 115 : low, high * 1.28,
          form === "fang" ? .68 : form === "stalk" ? .81 : form === "paw" ? .89 : .93), fadeIn: fang ? 21 : 25 }),
        ...(form === "rolling" ? [flow(-15, 425, 68, 775, { attack: 140, release: 170, fall: 1.45, weight: .88 })] : []));
    case "paw-impact":
      return cue(grounded ? 466 : 555,
        mic(foot, -11 + o.force, trim(255, 0, 95, grounded ? 4200 : 6000, form === "rolling" ? .84 : form === "sharp" ? 1.16 : 1)),
        earthBody(grounded ? -13 : -9, 178, size),
        ...(fang ? [mic(form === "stalk" ? "wood-press" : "wood-split", -18, trim(152, 29, 390, 4300, 1.1))] : []),
        mic(grounded ? "sand-toe" : form === "sharp" ? "fire-sparks" : "fire-draft", grounded ? -17 : -16,
          trim(grounded ? 344 : 476, 47, low, high * 1.4, .93)),
        splinters(grounded ? -22 : -19, grounded ? 337 : 471, { at: 27, low: 430, high: grounded ? 3900 : 5500,
          count: grounded ? 17 : 28, decay: form === "sharp" ? 3.3 : 1.6 }));
    default:
      return null;
  }
}

function triple(action, o) {
  if (action === "fire-rush") {
    const last = o.ordinal > 1;
    return cue(last ? 382 : 291,
      mic(last ? "forge-flare" : "flint-ignition", last ? -10 : -12, trim(last ? 361 : 238, 0, 165, last ? 4600 : 6200, last ? .94 : 1.15)),
      flow(last ? -13 : -17, last ? 370 : 252, last ? 165 : 370, last ? 3050 : 3340,
        { attack: last ? 29 : 15, release: last ? 169 : 126, fall: last ? .55 : 1.2 }),
      splinters(-19, last ? 291 : 153, { at: 22, low: 960, high: 5870, count: last ? 20 : 8 }));
  }
  if (action === "blade-return") return cue(205,
    mic("blade-edge", -13, trim(164, 0, 370, 7100, 1.29)),
    mic("flame-skim", -18, trim(192, 9, 540, 5250, 1.37)),
    flow(-17, 181, 630, 7000, { attack: 12, release: 112, fall: .58 }));
  if (action === "ground-hit") return cue(595,
    earthBody(-9.5 + o.force, 206, 75), mic("dirt-landing", -15, trim(217, 5, 136, 5600, .96)),
    mic("fire-sparks", -18, trim(557, 26, 360, 4500, .96)),
    splinters(-18, 463, { at: 48, low: 560, high: 4550, count: 38, decay: 2.1 }), room(-23, 502, 55, 655));
  return null;
}

function wheel(action, o, deep) {
  switch (action) {
    case "water-sweep":
      return cue(deep ? 628 : 553,
        mic(deep ? "water-churn" : "water-sheet", deep ? -10 : -12, { ...trim(deep ? 544 : 454, deep ? 62 : 7, deep ? 115 : 240, 6120, deep ? .84 : 1.13),
          fadeIn: deep ? 100 : 31, fadeOut: 156, sweep: deep ? [-.72, .32, .61, .05] : [-.54, .47] }),
        flow(deep ? -14 : -13, deep ? 584 : 466, deep ? 123 : 480, deep ? 3100 : 6120,
          { attack: deep ? 155 : 55, release: 203, fall: deep ? 1.14 : .67, sweep: deep ? [-.46, .63, -.19] : [-.48, .64], flutter: .72 }),
        splinters(-24, 324, { at: deep ? 231 : 100, low: 670, high: 4800, count: deep ? 22 : 15, decay: .74, grain: [3, 20] }));
    case "water-splash":
      return cue(deep ? 515 : 407,
        mic(deep ? "water-collapse" : "water-slap", deep ? -9.5 : -12, trim(deep ? 430 : 347, 2, deep ? 113 : 267, 6800, deep ? .91 : 1.21)),
        ...(deep ? [membrane(-23, 102, 176, { at: 28, life: 26, pan: -.18 }), room(-19, 382, 120, 1360, 20)] : []),
        splinters(-19, deep ? 423 : 349, { at: 29, low: deep ? 460 : 920, high: 6800, count: deep ? 24 : 18, decay: 1.4 }),
        membrane(-24, 71, deep ? 570 : 765, { at: deep ? 225 : 145, life: 14, pan: -.25 }));
    default:
      return null;
  }
}

function vegetation(action, o) {
  const seq = o.ordinal;
  if (action === "seed-tap") return cue(143,
    mic("sand-toe", -23, trim(126, 6, 410, 5900, 1.45)),
    earthBody(-19, 66, 296), splinters(-24, 104, { low: 1440, high: 6450, count: 4, decay: 3.6 }));
  if (action === "seed-crack") return cue(221,
    mic("wood-press", -19, trim(179, 0, 430, 7200, 1.49)),
    splinters(-23, 169, { low: 1060, high: 6550, count: 7, decay: 2.8 }));
  if (action === "leaf-unfurl") return cue(seq === 2 ? 739 : 455,
    mic(seq === 1 ? "leaf-lift" : seq === 2 ? "leaf-brush" : "leaf-flick", seq === 2 ? -14 : -20,
      { ...trim(seq === 2 ? 682 : 398, 0, 390, seq === 1 ? 4550 : 6700, seq === 2 ? .93 : 1.13), fadeIn: 32, fadeOut: 153 }),
    flow(seq === 2 ? -21 : -27, seq === 2 ? 649 : 346, 540, 4030, { attack: seq === 2 ? 109 : 54, release: 151, flutter: .85 }),
    splinters(seq === 2 ? -21 : -26, seq === 2 ? 519 : 333, { at: 53, low: 927, high: 5530, count: seq === 2 ? 22 : 14, decay: .8 }));
  return null;
}

function poison(action, o) {
  if (action === "poison-bed") return cue(o.durationMs ?? 2400,
    mic("steam-ground", -23, { ...trim(o.durationMs ?? 2400, 0, 240, 3080, .98), loop: true }),
    flow(-25, o.durationMs ?? 2400, 112, 1200, { loop: true, flutter: .75, weight: .66 }),
    flow(-31, o.durationMs ?? 2400, 1120, 4400, { loop: true, flutter: .61, weight: .18 }));
  if (action === "bubble-rise") {
    const hz = o.character?.radius ? 990 / o.character.radius : 333 + o.ordinal * 77;
    return cue(156,
      membrane(-17, 111, hz, { drift: .4, life: 24, release: 37 }),
      ...(o.ordinal % 3 === 1 ? [mic("mud-blip", -23, trim(120, 0, 195, 5200, clamp(hz / 440, .77, 1.43)))] : []),
      membrane(-26, 78, hz * 1.65, { at: 32, life: 12, drift: .31, pan: .13 }),
      flow(-26, 103, 810, 3510, { at: 7, attack: 3, release: 73 }),
      splinters(-27, 124, { at: 9, low: 690, high: 4310, count: 6, grain: [2, 11] }));
  }
  return null;
}

const traits = o => ({
  size: clamp(o.acoustic?.mass ?? .5),
  brightness: clamp(o.acoustic?.spark ?? .4),
  snap: clamp(o.acoustic?.snap ?? .43),
  direction: clamp(o.acoustic?.travel ?? 0, -.7, .7),
});

/** Built-in cue families remain editable. New effects shape these layers from their own motion. */
function generic(action, o) {
  const { size, brightness, snap, direction } = traits(o);
  const br = lerp(.69, 1.48, brightness);
  const ms = o.durationMs ?? Math.round(lerp(240, 517, size) * lerp(1.11, .70, snap));
  const airy = (db = -14) => flow(db, ms, 210 * br, 3870 * br, {
    attack: ms * lerp(.42, .12, snap), release: ms * lerp(.43, .76, snap), fall: lerp(.94, .62, size),
    weight: lerp(.21, .82, size), flutter: lerp(.29, .72, snap), sweep: [-direction * .32, direction * .64],
  });
  if (action === "wind-bed" || action === "water-bed" || action === "fire-bed") {
    const duration = o.durationMs ?? 675;
    const kind = action.split("-")[0];
    return cue(duration, flow(-18, duration, (kind === "water" ? 225 : kind === "fire" ? 171 : 84) * br,
      (kind === "water" ? 2990 : kind === "fire" ? 4740 : 1860) * br,
      { loop: true, flutter: .69, weight: .6, grainCount: kind === "fire" ? 33 : 0 }),
      ...(kind === "water" ? [mic("water-sheet", -21, { ...trim(duration, 0, 100, 5120), loop: true })]
        : kind === "fire" ? [mic("fire-draft", -23, { ...trim(duration, 0, 140, 3900), loop: true })] : []));
  }
  if (action === "air-move") return cue(ms, airy(), splinters(-25, ms * .73, { at: 19, low: 320 * br, high: 3540 * br, count: 9, decay: .85 }));
  if (action === "shear-snap" || action === "shear-chips") return shear(action);
  if (action === "fire-rush") return cue(ms, airy(), mic("flame-skim", -15, trim(ms * .83, 6, 190 * br, 5100 * br, 1.07)),
    splinters(-19, ms * .82, { at: 21, low: 760, high: 5250 * br, count: 22, decay: 1.7 }));
  if (action === "ice-crack") return cue(395, mic("ice-close", -12, trim(260, 0, 140, 7850 * br)),
    splinters(-16, 349, { at: 11, low: 1380, high: 7400 * br, count: 27, decay: 2.5 }), earthBody(-22, 99, 193));
  if (action === "soft-impact" || action === "rock-fall" || action === "paw-step") return cue(326,
    mic(action === "rock-fall" ? "rock-drag" : "sand-toe", -15, trim(297, 2, 140, 5300 * br, .95)),
    earthBody(-20, 117, lerp(205, 96, size)), splinters(-23, 242, { at: 13, low: 570, high: 4690, count: 14, decay: 2.1 }));
  if (action === "ground-hit" || action === "paw-impact") return meteor("ground-hit", o);
  if (action.startsWith("electric-")) return lightning(action, o);
  if (["radiant-chime", "verdict-impact"].includes(action)) return verdict(action, o);
  if (action.startsWith("blade-")) return dragon(action, o);
  if (action.startsWith("water-")) return wheel(action, o, size > .6);
  if (action.startsWith("seed-") || action === "leaf-unfurl") return vegetation(action, o);
  if (action === "poison-bed" || action === "bubble-rise") return poison(action, o);
  return cue(ms, airy());
}

// Inference chooses a material family, then fits that score to the actual pictures.
// This also differentiates same-material effects that lack authored cues.
function fittedGeneric(action, o) {
  const score = generic(action, o);
  if (!o.acoustic || action === "air-move") return score;
  const { size, brightness, snap, direction } = traits(o);
  const bed = action.endsWith("-bed");
  const time = bed ? 1 : lerp(.80, 1.20, size) * lerp(1.13, .87, snap);
  const tint = lerp(.84, 1.19, brightness);
  return cue(Math.round(score.ms * time), ...score.layers.map(layer => {
    const scale = t => t === undefined ? t : t * time;
    const sweep = !bed && Math.abs(direction) > .05
      ? (layer.sweep ?? [-.28, .52]).map(x => x * Math.abs(direction) + direction * .37) : layer.sweep;
    return { ...layer, at: scale(layer.at), ms: scale(layer.ms), attack: scale(layer.attack), release: scale(layer.release),
      low: layer.low === undefined ? undefined : layer.low * tint,
      high: layer.high === undefined ? undefined : layer.high * tint,
      speed: (layer.speed ?? 1) * lerp(1.12, .90, size), sweep,
      modes: layer.modes?.map(([hz, gain, life]) => [hz * lerp(1.21, .83, size), gain, life * time]),
    };
  }));
}

export function acousticCue(action, o) {
  const effect = o.effect;
  if (effect === "teal-cross-slash") return crossSlash(action) ?? generic(action, o);
  if (effect === "stagger-cut") return shear(action) ?? generic(action, o);
  if (effect === "stagger-cut-remake") return foldedShear(action) ?? generic(action, o);
  if (effect === "meteor-impact") return meteor(action, o) ?? generic(action, o);
  if (effect === "flame-breath-triple-slash") return triple(action, o) ?? generic(action, o);
  if (Object.hasOwn(fireCharacter, effect)) return tiger(action, o, fireCharacter[effect]) ?? generic(action, o);
  if (effect === "sunflower-bloom") return vegetation(action, o) ?? generic(action, o);
  if (effect === "celestial-verdict") return verdict(action, o) ?? generic(action, o);
  if (effect === "thunder-breath-first-form") return lightning(action, o) ?? generic(action, o);
  if (effect?.startsWith("z-dragon-slash")) return dragon(action, o) ?? generic(action, o);
  if (effect?.startsWith("water-breath-water-wheel")) return wheel(action, o, effect.endsWith("3d")) ?? generic(action, o);
  if (effect === "poison-fog") return poison(action, o) ?? generic(action, o);
  return fittedGeneric(action, o);
}
