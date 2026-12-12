import { buildSprite, prepareSprite } from "./sprite-pixels.js";

let source, prepared, lastPrep;
self.onmessage = ({ data: { type, id, options, image } }) => {
  if (type === "source") {
    source = image;
    prepared = lastPrep = null;
    return;
  }
  if (!source) return;
  try {
    const { background, matte, tolerance, crop } = options;
    const key = JSON.stringify([crop, background, matte, tolerance]);
    if (key !== lastPrep) {
      prepared = prepareSprite(source, { crop, background, matte, tolerance });
      lastPrep = key;
    }
    const result = buildSprite(prepared, options);
    const response = { id, result, matte: prepared.matte };
    if (result) self.postMessage(response, [result.indices.buffer]);
    else self.postMessage(response);
  } catch (error) {
    self.postMessage({ id, error: error.message });
  }
};
