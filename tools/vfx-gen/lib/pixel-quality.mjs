const windowSize = 24;
const windowStep = 12;
const minWindowInterior = 100;

// Inspect the unscaled, transparent frame. Fully surrounded pixels are the
// texture sample; the silhouette, detached sparks and thin flames are exempt.
// A fragment disagrees strongly with most neighbors and has almost no support
// from a similar color, unlike a contiguous stripe or a stepped outline.
export function inspectPixelClusters(rgba, width, height) {
  const stride = width + 1;
  const covered = new Uint32Array(stride * (height + 1));
  const fragmented = new Uint32Array(covered.length);
  let left = width, right = 0, top = height, bottom = 0;
  const neighbors = [-width-1, -width, -width+1, -1, 1, width-1, width, width+1].map(n => n * 4);
  for (let y = 0; y < height; y++) {
    let rowCovered = 0, rowFragmented = 0;
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (x > 0 && x < width-1 && y > 0 && y < height-1 && rgba[i+3] === 255
        && neighbors.every(n => rgba[i+n+3] === 255)) {
        rowCovered++;
        left = Math.min(left, x); right = Math.max(right, x + 1);
        top = Math.min(top, y); bottom = Math.max(bottom, y + 1);
        let similar = 0, contrast = 0;
        for (const n of neighbors) {
          const delta = Math.max(Math.abs(rgba[i]-rgba[i+n]),
            Math.abs(rgba[i+1]-rgba[i+n+1]), Math.abs(rgba[i+2]-rgba[i+n+2]));
          if (delta <= 20) similar++;
          if (delta >= 50) contrast++;
        }
        if (similar <= 1 && contrast >= 5) rowFragmented++;
      }
      const j = y * stride + x + 1;
      covered[j + stride] = covered[j] + rowCovered;
      fragmented[j + stride] = fragmented[j] + rowFragmented;
    }
  }

  const interior = covered.at(-1);
  const ratio = interior ? fragmented.at(-1) / interior : 0;
  let worst = null;
  for (let y = top - windowStep; y < bottom; y += windowStep) {
    for (let x = left - windowStep; x < right; x += windowStep) {
      const x0 = Math.max(0, x), x1 = Math.min(width, x + windowSize);
      const y0 = Math.max(0, y), y1 = Math.min(height, y + windowSize);
      const sum = (table) => table[y1 * stride + x1] + table[y0 * stride + x0]
        - table[y1 * stride + x0] - table[y0 * stride + x1];
      const count = sum(covered);
      if (count < minWindowInterior) continue;
      const local = sum(fragmented) / count;
      if (worst === null || local > worst.ratio) {
        worst = { ratio: local, bounds: [x0, y0, x1-x0, y1-y0], interior: count };
      }
    }
  }
  return { interior, ratio, worst };
}

// Match a sparse, palette-indexed set of pixels at any integer translation.
// This allows movement and recoloring without letting the approved features
// be redrawn by filtering or independently bending their pixels.
function hasReferencePatch(rgba, width, height, patch, colors) {
  const samples = patch.map(([x,y,index]) => {
    const color = colors[index];
    return { offset: (y * width + x) * 4, r: color & 255, g: (color >>> 8) & 255, b: (color >>> 16) & 255 };
  });
  const maxX = width - Math.max(...patch.map(([x])=>x));
  const maxY = height - Math.max(...patch.map(([,y])=>y));
  for (let y=0; y<maxY; y++) for (let x=0; x<maxX; x++) {
    const i = (y*width + x)*4;
    if (samples.every(({ offset, r, g, b }) => rgba[i+offset+3] === 255
      && rgba[i+offset] === r && rgba[i+offset+1] === g && rgba[i+offset+2] === b)) return true;
  }
  return false;
}

export function checkPixelClusters(pixels, width, height, limits, frame, colors) {
  const measured = inspectPixelClusters(pixels, width, height);
  const { interior, ratio, worst } = measured;
  const pct = (n) => (n * 100).toFixed(1) + "%";
  const label = `帧 ${frame + 1}`;
  const referenceMatched = limits.requiredPatch?.length ? hasReferencePatch(pixels, width, height, limits.requiredPatch, colors) : null;
  let error = null;
  if (interior < limits.minInterior) {
    error = `${label}：主体像素不足（${interior}，至少 ${limits.minInterior}）`;
  } else if ((worst?.ratio ?? 0) > limits.maxWindowFragmented) {
    const [x, y, w, h] = worst.bounds;
    error = `${label}：局部像素碎裂（x=${x}, y=${y}, ${w}×${h}，${pct(worst.ratio)}，上限 ${pct(limits.maxWindowFragmented)}）`;
  } else if (ratio > limits.maxFragmented) {
    error = `${label}：主体像素碎裂（${pct(ratio)}，上限 ${pct(limits.maxFragmented)}）`;
  } else if (referenceMatched === false) {
    error = `${label}：找不到完整的参考色块，可能被重采样或拉变形`;
  }
  return { error, frame, referenceMatched, ...measured };
}
