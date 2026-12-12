// At most one job in flight per target. Superseding edits invalidate it
// immediately, even while the next job is still in its debounce window.
export function latestQueue(run, { idle, queued } = {}) {
  const states = new WeakMap();
  function start(target, state) {
    if (state.running || state.timer !== null || !state.waiting) return;
    const job = state.waiting;
    state.waiting = null;
    state.running = true;
    const current = () => state.token === job.token && (!idle || idle(target));
    Promise.resolve().then(() => {
      if (current()) return run(target, current);
    }).finally(() => {
      state.running = false;
      job.done();
      start(target, state);
    }).catch((error) => console.error("[queue]", error));
  }
  return (target, delay = 0) => {
    let state = states.get(target);
    if (!state) states.set(target, state = { token: 0, timer: null, running: false, waiting: null });
    if (state.timer !== null) clearTimeout(state.timer);
    state.timer = null;
    state.waiting?.done();
    const token = ++state.token;
    return new Promise((done) => {
      state.waiting = { token, done };
      if (delay > 0) {
        state.timer = setTimeout(() => { state.timer = null; start(target, state); }, delay);
      }
      queued?.(target);
      start(target, state);
    });
  };
}
