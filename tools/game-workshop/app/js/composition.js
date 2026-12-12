// Shared by the stage and the canvas export planner. Short tracks hold their last frame.
export function frameAt(view, index) {
  return view?.frames[Math.max(0, Math.min(index, view.frames.length - 1))];
}

export function placeFrame(frame, base, canvas, position) {
  return {
    x: Math.round((base.w - frame.w) / 2) + (position?.x ?? 0) - canvas.ox,
    y: Math.round((base.h - frame.h) / 2) + (position?.y ?? 0) - canvas.oy,
    w: frame.w, h: frame.h,
  };
}

export function compositionClock(views) {
  return views.reduce((best, view) => view.frames.length > (best?.frames.length || 0) ? view : best, null);
}

export function compositionImageAudio(views, clock) {
  const audible = views.filter(view => view.audio);
  if (audible.length !== 1) return null;
  const [source] = audible;
  if (!source.audio.imageKey || source.frames.length !== clock.frames.length
    || (source.loop !== false) !== (clock.loop !== false)
    || !source.frames.every((frame, i) => (frame.duration || 33) === (clock.frames[i].duration || 33))) return null;
  return source.audio;
}

export function planComposition(views, base, canvas) {
  const clock = compositionClock(views);
  if (!clock) return null;
  const ref = clock.frames[0];
  const pos = placeFrame(ref, base, canvas, clock.position);
  const pivot = clock.anchor || { x: ref.w / 2, y: ref.h };
  const source = (view, frame) => frame.url || view.url;
  const audio = compositionImageAudio(views, clock);
  return {
    w: canvas.w, h: canvas.h,
    anchor: {
      x: Math.max(0, Math.min(canvas.w, pos.x + pivot.x)),
      y: Math.max(0, Math.min(canvas.h, pos.y + pivot.y)),
    },
    loop: clock.loop !== false,
    durations: clock.frames.map((f) => f.duration || 33),
    ...(audio ? { audioKey: audio.imageKey } : {}),
    tracks: views.map((view) => view.frames.map((f) => ({
      source: source(view, f), sx: f.x, sy: f.y, ...placeFrame(f, base, canvas, view.position),
    }))),
  };
}
