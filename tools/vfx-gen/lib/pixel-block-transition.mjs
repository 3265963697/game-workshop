// Device-pixel grid, with a symmetric overscan when the viewport isn't tile-aligned.
const inward = (i, count, mid) => mid ? Math.min(i, count - 1 - i) / mid : 1;

export function buildBlockGrid(width, height, tilePx = 10) {
  if (![width, height, tilePx].every(n => Number.isInteger(n) && n > 0)) {
    throw new RangeError("Viewport and block size must be positive integers");
  }
  const cols = Math.ceil(width / tilePx), rows = Math.ceil(height / tilePx);
  const midX = Math.floor((cols - 1) / 2), midY = Math.floor((rows - 1) / 2);
  const rings = Math.min(midX || Infinity, midY || Infinity);
  const last = Number.isFinite(rings) ? rings : 0;
  const scores = new Float32Array(cols * rows);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const distance = Math.min(inward(x, cols, midX), inward(y, rows, midY));
    const ring = Math.floor(distance * last + 1e-9);
    // Stagger adjacent tiles only within their own ring. Distant tiles still
    // obey the same outside-to-center order; reveal uses the reverse order.
    let hash = Math.imul(x + 1, 1597334677) ^ Math.imul(y + 1, 3812015801);
    hash = Math.imul(hash ^ (hash >>> 16), 2246822519);
    const shuffle = ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
    scores[y * cols + x] = (ring + 0.12 + 0.76 * shuffle) / (last + 1);
  }
  return { width, height, tilePx, cols, rows, scores,
    left: -Math.floor((cols * tilePx - width) / 2), top: -Math.floor((rows * tilePx - height) / 2) };
}

// Neighboring filled tiles can be drawn as one span without changing their pixels.
export function paintBlockMask(grid, amount, rect) {
  if (amount <= 0) return;
  const { width, height, tilePx, cols, rows, scores, left, top } = grid;
  if (amount >= 1) { rect(0, 0, width, height); return; }
  for (let y = 0; y < rows; y++) {
    let start = -1;
    for (let x = 0; x <= cols; x++) {
      if (x < cols && scores[y * cols + x] <= amount) {
        if (start < 0) start = x;
      } else if (start >= 0) {
        rect(left + start * tilePx, top + y * tilePx, (x - start) * tilePx, tilePx);
        start = -1;
      }
    }
  }
}

export function createBlockTransition({
  tilePx = 10, color = "#15141d", phaseMs = 300, onCovered, onRevealed,
} = {}) {
  if (!Number.isInteger(tilePx) || tilePx < 1 || !Number.isFinite(phaseMs) || phaseMs <= 0
      || !/^#[a-f\d]{6}$/i.test(color)) throw new RangeError("Invalid opaque block transition settings");
  let phase = "idle", since = 0, ready = false, grid;
  const now = () => performance.now();
  return {
    get phase() { return phase; },
    start(time = now()) {
      if (!Number.isFinite(time) || phase !== "idle") return false;
      phase = "covering"; since = time; ready = false;
      return true;
    },
    signalReady() {
      if (phase !== "covering" && phase !== "covered") return false;
      ready = true;
      return true;
    },
    // Call after drawing the current scene, using the same clock as start().
    draw(ctx, time = now()) {
      if (phase === "idle" || !Number.isFinite(time)) return;
      const { width, height } = ctx.canvas;
      if (!width || !height) return;
      let coveredNow = false;
      if (phase === "covering" && time - since >= phaseMs) {
        phase = "covered";
        coveredNow = true;
      }
      if (phase === "covered" && ready && !coveredNow) {
        phase = "revealing"; since = time;
      }
      let amount = 1;
      if (phase === "covering") amount = Math.max(0, (time - since) / phaseMs);
      if (phase === "revealing") {
        amount = Math.min(1, 1 - (time - since) / phaseMs);
        if (amount <= 0) {
          phase = "idle"; ready = false;
          onRevealed?.();
          return;
        }
      }
      if (grid?.width !== width || grid?.height !== height) grid = buildBlockGrid(width, height, tilePx);
      ctx.save();
      ctx.resetTransform();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.filter = "none";
      ctx.shadowColor = "transparent";
      ctx.fillStyle = color;
      paintBlockMask(grid, amount, (x, y, w, h) => ctx.fillRect(x, y, w, h));
      ctx.restore();
      if (coveredNow) onCovered?.();
    },
  };
}
