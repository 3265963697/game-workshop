// Optional Canvas 2D implementation. Give scratch a dedicated 64×64 canvas.
// badge and textMask are aligned to the same full frame as the effect layers.
export function drawBadgeShine(ctx, scratch, {
  badge, textMask, band, stars, frames, elapsedMs, x = 0, y = 0,
}) {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return;
  let remaining = elapsedMs;
  const current = frames.find(({ duration }) => (remaining -= duration) < 0);
  if (!current) return; // Start once after the badge settles; never wrap time.
  const { x: sx, y: sy, w, h } = current.frame;
  const g = scratch.getContext("2d");
  g.save();
  g.resetTransform();
  g.globalAlpha = 1;
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, w, h);
  g.globalCompositeOperation = "source-over";
  g.drawImage(band, sx, sy, w, h, 0, 0, w, h);
  g.globalCompositeOperation = "destination-in";
  g.drawImage(badge, 0, 0, w, h);
  g.globalCompositeOperation = "source-over";
  g.drawImage(stars, sx, sy, w, h, 0, 0, w, h);
  if (textMask) {
    g.globalCompositeOperation = "destination-out";
    g.drawImage(textMask, 0, 0, w, h);
  }
  g.restore();
  ctx.drawImage(scratch, 0, 0, w, h, x, y, w, h);
}
