export const projectSignature = ({ activeId, ...doc }) => JSON.stringify(doc);

export function projectSnapshot(project) {
  return JSON.parse(JSON.stringify({
    app: "game-workshop-local", version: 2, name: project.name,
    layers: project.layers.map((l) => {
      const base = { id: l.id, type: l.type, name: l.name, visible: l.visible !== false, position: l.position };
      return l.type === "image" ? { ...base, assetId: l.assetId, srcFrames: l.srcFrames,
        ...(l.options?.audioEdit?.asset ? { options: { audioEdit: l.options.audioEdit } } : {}),
        ...(l.loop === false ? { loop: false } : {}) }
        : { ...base, presetId: l.presetId, targetId: l.targetId, options: l.options };
    }),
    activeId: project.activeId ?? null,
    // Derived auto canvas data is recreated from layers; it isn't an edit.
    canvas: project.canvas && !project.canvas.auto ? project.canvas : null,
    base: project.canvas && !project.canvas.auto ? project.base ?? null : null,
  }));
}

export function createHistory(initial, { limit = 50, now = Date.now } = {}) {
  let past = [], future = [], current = initial, saved = projectSignature(initial), group = null, last = 0;
  return {
    get current() { return current; },
    get saved() { return saved; },
    get dirty() { return projectSignature(current) !== saved; },
    get canUndo() { return past.length > 0; },
    get canRedo() { return future.length > 0; },
    record(next, key = null, before = current) {
      if (projectSignature(next) === projectSignature(current)) return false;
      const time = now();
      if (!key || key !== group || time - last > 500 || future.length) {
        past.push(before);
        if (past.length > limit) past.shift();
      }
      future = [];
      current = next;
      group = key;
      last = time;
      return true;
    },
    undo() {
      if (!past.length) return null;
      future.push(current);
      group = null;
      return current = past.pop();
    },
    redo() {
      if (!future.length) return null;
      past.push(current);
      group = null;
      return current = future.pop();
    },
    markSaved(doc = current) { saved = projectSignature(doc); group = null; },
    reset(doc, savedSignature = projectSignature(doc)) {
      past = []; future = []; group = null; current = doc; saved = savedSignature;
    },
  };
}
