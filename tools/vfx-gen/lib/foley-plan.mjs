import { clamp } from "../core/math.js";

const profiles = {
  earth: { material: "gravity", element: "none", movement: "air-move", contact: "ground-hit" },
  plant: { material: "air", element: "none", movement: "leaf-unfurl", contact: "seed-tap" },
  water: { material: "air", element: "none", movement: "water-sweep", contact: "water-splash", bed: "water-bed" },
  poison: { material: "air", element: "venom", movement: "air-move", contact: "bubble-rise", bed: "poison-bed" },
  fire: { material: "flame", element: "fire", movement: "fire-rush", contact: "ground-hit", bed: "fire-bed" },
  thunder: { material: "arc", element: "thunder", movement: "electric-dash", contact: "electric-crack" },
  ice: { material: "glass", element: "ice", movement: "air-move", contact: "ice-crack" },
  holy: { material: "glass", element: "holy", movement: "radiant-chime", contact: "verdict-impact" },
  slash: { material: "steel", element: "none", movement: "blade-sweep", contact: "blade-hit" },
  air: { material: "air", element: "none", movement: "air-move", bed: "wind-bed" },
};

function guessProfile(meta, id, category) {
  if (Object.hasOwn(profiles, meta.foley)) return meta.foley;
  const label = [id, category, meta.name, ...(meta.tags ?? [])].join(" ").toLowerCase();
  if (/plant|flower|bloom|sprout|花|生长/.test(label)) return "plant";
  if (/poison|venom|acid|毒/.test(label)) return "poison";
  if (/water|splash|rain|水|海浪/.test(label)) return "water";
  if (/thunder|lightning|electric|雷|电/.test(label)) return "thunder";
  if (/ice|frost|snow|冰|霜/.test(label)) return "ice";
  if (/meteor|quake|earth|rock|ground|陨石|落石|地裂/.test(label)) return "earth";
  if (/holy|radiant|heal|圣光|治愈/.test(label)) return "holy";
  if (/fire|flame|tiger|ember|火|炎/.test(label)) return "fire";
  if (/sword|slash|blade|刀|剑/.test(label)) return "slash";
  if (/explos|impact|爆炸|冲击/.test(label)) return "earth";
  return "air";
}

const event = (t, soundId, gain = 1, extra = {}) => ({ t, soundId, gain, ...extra });
const approved = {
  "meteor-quake": { file: "approved-meteor", markers: [{ timeMs: 500, action: "ground-hit" }] },
  "flower-bloom": { file: "approved-flower", markers: [
    { timeMs: 367, action: "seed-tap" }, { timeMs: 567, action: "seed-crack" }, { timeMs: 1967, action: "leaf-unfurl" },
  ] },
  "water-tornado": { file: "approved-tornado", markers: [{ timeMs: 0, action: "water-bed" }] },
};

export function foleyPlan(meta, fxId, options) {
  const parts = fxId.split(/[\\/]/);
  const id = parts.at(-1).replace(/\.m?js$/, "");
  const profile = guessProfile(meta, id, parts.at(-3) === "fx" ? parts.at(-2) : "");
  const basic = { effect: id, profile, ...profiles[profile], master: Object.hasOwn(approved, id) ? approved[id] : undefined };
  const energy = clamp(options.intensity ?? options.power ?? 1, .45, 1.45);
  const tiger = (start, release, hit, strength = 1, sweep = true) => [
    ...(sweep ? [event(start, "fire-rush", .68 * energy)] : []),
    event(release, "air-move", .86 * energy, { soundX: 19, durationMs: Math.round((hit - release) * 1000) }),
    event(hit, "paw-impact", strength * energy, { soundX: 59, amp: 3.7 * strength, debris: 1 }),
  ];
  let cues;
  switch (id) {
    case "meteor-impact":
      cues = [event(0, "air-move", .62, { soundX: -44 }), event(.30, "ground-hit", .93 * energy, { amp: 4.5, debris: 1 })];
      break;
    case "flame-breath-triple-slash":
      cues = [event(.10, "fire-rush", .8 * energy), event(.397, "blade-return", .71 * energy, { soundX: -28 }),
        event(.75, "fire-rush", .9 * energy, { soundX: 20 }), event(1, "ground-hit", .76 * energy, { amp: 4.4 })];
      break;
    case "flame-breath-flame-tiger":
      cues = tiger(.14, .35, .76, .9);
      break;
    case "flame-breath-flame-tiger-flow":
      cues = tiger(.065, .27, .76, .95);
      break;
    case "flame-breath-flame-tiger-keyframe":
      cues = tiger(.082, .24, .76, 1.02);
      break;
    case "flame-breath-flame-tiger-pounce":
      cues = tiger(.074, 9 / 30, 22 / 30, 1.09);
      break;
    case "flame-tiger-reference-pounce":
    case "flame-tiger-reference-pounce-no-slash":
      cues = tiger(8 / 30, 11 / 30, 22 / 30, .91, !id.endsWith("no-slash"));
      if (id.endsWith("no-slash")) cues.unshift(event(6 / 30, "paw-step", .61 * energy, { soundX: -25 }));
      break;
    case "water-breath-water-wheel":
    case "water-breath-water-wheel-3d":
      cues = [event(id.endsWith("3d") ? .09 : .10, "water-sweep", 1),
        event(id.endsWith("3d") ? .69 : .65, "water-splash", clamp(options.spray ?? 1, .35, 1.4), { soundX: 32 })];
      break;
    case "sunflower-bloom":
      cues = [event(.37, "seed-tap", .83), event(.44, "seed-crack", 1.21), event(.69, "leaf-unfurl", .86, { soundX: -16 }),
        event(2.11, "leaf-unfurl", 1.46, { soundX: 8 }), event(2.73, "leaf-unfurl", .69)];
      break;
    default:
      break;
  }
  return { ...basic, cues };
}

/** Sample the unshaken foreground, not an opaque preview backdrop or camera shake. */
export function foleySignal(width, height) {
  const stride = Math.max(2, Math.ceil(Math.sqrt(width * height / 2500)));
  const cols = Math.ceil(width / stride), rows = Math.ceil(height / stride);
  const prior = new Uint32Array(cols * rows);
  const readings = [];
  return {
    readings,
    observe({ color, light }) {
      let count = 0, xSum = 0, lit = 0, changes = 0, i = 0;
      for (let y = 0; y < height; y += stride) {
        for (let x = 0; x < width; x += stride, i++) {
          const p = y * width + x;
          const pixel = color[p], glow = light[p] & 0xffffff;
          const value = (pixel ^ glow) >>> 0;
          if (pixel || glow) { count++; xSum += x; }
          if (glow) lit++;
          if (value !== prior[i]) changes++;
          prior[i] = value;
        }
      }
      const last = readings.at(-1);
      readings.push({ count, x: count ? xSum / count : width / 2,
        drive: changes + Math.max(0, count - (last?.count ?? 0)) * .45 + Math.max(0, lit - (last?.lit ?? 0)) * .5, lit });
    },
  };
}

export function addAutomaticCues(recorder, plan, readings, { fps, frameBoundaryMs, frames, loop, originX, flip }) {
  const span = frameBoundaryMs(frames);
  const nearestFrame = t => Math.max(0, Math.ceil(t * fps - 1e-7));
  // The sampled centroid is already in output coordinates, including any mirroring.
  const soundX = frame => ((readings[frame]?.x ?? originX) - originX) * (flip ? -1 : 1);
  const first = Math.max(0, readings.findIndex(r => r.count > 0));
  const last = readings.findLastIndex(r => r.count > 0);
  const visible = readings.filter(r => r.count > 0);
  const widest = Math.max(1, ...visible.map(r => r.count));
  const drive = Math.max(1, ...visible.map(r => r.drive));
  const traitsAt = frame => {
    const a = readings[frame];
    if (!a?.count) return {};
    const before = readings[Math.max(first, frame - 3)] ?? a;
    const after = readings[Math.min(last, frame + 3)] ?? a;
    return { acoustic: {
      mass: clamp(Math.sqrt((a.count + widest * .4) / 1250)),
      spark: clamp((a.lit + after.lit) / Math.max(1, a.count + after.count)),
      snap: clamp(a.drive / widest * .58 + a.drive / drive * .36),
      travel: clamp((after.x - before.x) / Math.max(1, originX * 1.3), -.7, .7),
    } };
  };
  function add(cue, frame = nearestFrame(cue.t)) {
    if (frame < frames) recorder.cue(cue, frameBoundaryMs(frame));
  }
  for (const cue of plan.cues ?? []) add(cue);
  if (recorder.hasCues()) return;

  if (loop && plan.bed) {
    add(event(0, plan.bed, 1, { durationMs: span, ...traitsAt(Math.floor((first + Math.max(first, last)) / 2)) }), 0);
    return;
  }

  let strongest = first;
  for (let i = first + 1; i <= last; i++) {
    if (readings[i].drive > readings[strongest].drive) strongest = i;
  }
  const lead = Math.max(first, strongest - Math.round(fps * .10));
  const movable = plan.profile !== "plant" || strongest > first;
  const entry = movable ? lead : first;
  add(event(0, plan.movement, plan.profile === "air" ? .65 : .79, { soundX: soundX(entry), ...traitsAt(entry) }), entry);
  if (plan.contact && strongest - lead >= 2 && plan.profile !== "plant") {
    add(event(0, plan.contact, .64, { soundX: soundX(strongest), ...traitsAt(strongest) }), strongest);
  }
}
