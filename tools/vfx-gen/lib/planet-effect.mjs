import { readFileSync } from "node:fs";
import { decodePng } from "../tools/png.mjs";
import { planetDuration, planetFps, planetSize, solarPlanets } from "./solar-planets.mjs";
import { createRotatingGlobe } from "./rotating-globe.mjs";
import { createSaturnRings } from "./saturn-rings.mjs";

const bounds = (min, max, value) => ({ type: "number", min, max, default: value });
const light = [-.384, .445, .809];
const pivot = planetSize / 2;
const maps = new Map();
const texture = id => {
  if (!maps.has(id)) maps.set(id, decodePng(readFileSync(new URL(`../fx/earth/assets/${id}.png`, import.meta.url))));
  return maps.get(id);
};

export function planetEffect(id) {
  const { label, feature, palette, radius, startLongitude, latitude, tilt, atmosphere, direction,
    polarRatio, ring, ambient, diffuse } = solarPlanets[id];
  const meta = {
    name: `${label} · 自转`,
    desc: `${feature}。固定镜头，${planetDuration} 秒转一圈。`,
    size: [planetSize, planetSize], origin: [pivot, pivot], duration: planetDuration, fps: planetFps,
    loop: true, audio: false, tags: [id, "planet", "rotation", "loop"],
    options: { palette, seed: 1, startLongitude, latitude, tilt, atmosphere },
    params: {
      palette: { type: "color[]", min: 3, default: palette },
      seed: { type: "int", min: 1, max: 1, default: 1 },
      startLongitude: bounds(-180, 180, startLongitude),
      latitude: ring ? bounds(16, 42, latitude) : bounds(-35, 35, latitude),
      tilt: bounds(-90, 90, tilt),
      atmosphere: bounds(0, 1.4, atmosphere),
    },
  };
  return {
    meta,
    create(o) {
      const rings = ring ? createSaturnRings(o, texture("saturn-ring-profile"), radius, light) : null;
      const globe = createRotatingGlobe(o, texture(`ssscope-${id}-view`), {
        duration: planetDuration, radius, light, ambient, diffuse, direction, polarRatio, shade: rings?.shade,
      });
      if (!rings) return globe;
      return {
        drawBack(p) { rings.drawBack(p); globe.drawBack(p); },
        draw(p, t) { globe.draw(p, t); rings.drawFront(p); },
      };
    },
  };
}
