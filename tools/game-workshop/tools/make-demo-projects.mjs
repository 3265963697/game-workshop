// 从工坊自带的逐风剑客生成演示工程。
import { actor as asset, effectFor } from "./demo-carrier.mjs";
import fs from "node:fs";
import path from "node:path";

const BASE = "http://localhost:8770";
const ROOT = path.resolve(import.meta.dirname, "..");
const j = async (url, opt) => {
  const r = await fetch(BASE + url, opt);
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || r.statusText);
  return d;
};

const runtime = JSON.parse(fs.readFileSync(path.join(ROOT, "app/data/runtime.json"), "utf8"));

const srcFrames = asset.frames.map((f) => ({ path: f.path, url: "/" + f.path, w: f.w, h: f.h, duration: f.duration }));

function carrier(id, name) {
  return { id, type: "image", name, visible: true, assetId: asset.id, srcFrames };
}

function trailOptions(presetId) {
  const {kind, ...options} = effectFor(presetId, runtime[presetId]);
  return options;
}

function afterOptions(presetId) {
  const d = JSON.parse(JSON.stringify(runtime[presetId].defaults));
  delete d.kind;
  return d;
}

function fxOptions(presetId, extra = {}) {
  const rt = runtime[presetId];
  const params = {};
  for (const p of rt.parameters || []) if (p.default !== undefined) params[p.key] = p.default;
  return { fxId: presetId.split("/")[1], params: { ...params, ...extra }, from: 0, to: null, reverse: false, hold: true };
}

const projects = {
  "演示-挥剑拖尾": {
    layers: [
      carrier("C1", "挥剑角色"),
      { id: "M1", type: "trail", name: "月牙斩", visible: true, presetId: "trail/moon", targetId: "C1", options: trailOptions("trail/moon") },
    ],
    activeId: "M1",
  },
  "演示-血月拖尾": {
    layers: [
      carrier("C1", "挥剑角色"),
      { id: "M1", type: "trail", name: "血月斩", visible: true, presetId: "trail/bloodMoon", targetId: "C1", options: trailOptions("trail/bloodMoon") },
    ],
    activeId: "M1",
  },
  "演示-残影": {
    layers: [
      carrier("C1", "挥剑角色"),
      { id: "M1", type: "afterimage", name: "寒霜回响", visible: true, presetId: "afterimage/frost", targetId: "C1", options: { ...afterOptions("afterimage/frost"), count: 4, opacity: 0.7 } },
    ],
    activeId: "M1",
  },
  "演示-图层特效": {
    layers: [
      carrier("C1", "挥剑角色"),
      { id: "M1", type: "layerfx", name: "溶解", visible: true, presetId: "layerfx/dissolve", targetId: "C1", options: fxOptions("layerfx/dissolve") },
    ],
    activeId: "M1",
  },
  "演示-发光": {
    layers: [
      carrier("C1", "挥剑角色"),
      { id: "M1", type: "glow", name: "发光", visible: true, presetId: "layerfx/glow", targetId: "C1", options: { ...fxOptions("layerfx/glow"), fxId: "glow" } },
    ],
    activeId: "M1",
  },
  "演示-全套组合": {
    layers: [
      carrier("C1", "挥剑角色"),
      { id: "M1", type: "trail", name: "月牙斩", visible: true, presetId: "trail/moon", targetId: "C1", options: trailOptions("trail/moon") },
      { id: "M2", type: "afterimage", name: "寒霜回响", visible: true, presetId: "afterimage/frost", targetId: "C1", options: afterOptions("afterimage/frost") },
      { id: "M3", type: "glow", name: "发光", visible: true, presetId: "layerfx/glow", targetId: "C1", options: { ...fxOptions("layerfx/glow"), fxId: "glow" } },
    ],
    activeId: "M1",
  },
};

for (const [name, p] of Object.entries(projects)) {
  const data = { app: "game-workshop-local", version: 2, name, ...p, savedAt: new Date().toISOString() };
  await j("/api/projects/" + encodeURIComponent(name) + ".json", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(data),
  });
  console.log("工程:", name, "|", p.layers.length, "层");
}
