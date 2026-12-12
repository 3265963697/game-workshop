// Moves: several effects played as one. A cue says which effect, when, where and for how long; a projectile is just an
// effect whose x is a function of time. It's an ordinary effect from the outside: it plays, recolors and exports.

import { createFx } from "./fx.js";

/**
 * create(o) for a list of cues: { fx (an effect module), t (when it starts), until (cut it off here), x, y (numbers, or
 * functions of the move's time, local space), flip, ...any of that effect's options }.
 */
export function chain(cues) {
  return (o) => {
    const list = cues.map(({ fx, t, until, x, y, flip, ...opts }, i) => ({ fx, t: t ?? 0, until: until ?? Infinity, x: x ?? 0, y: y ?? 0, flip: !!flip, opts: { ...opts, seed: (o.seed ?? 1) + i }, inst: null, over: false }));
    let t = 0;
    for (const c of list) if (c.t <= 0 && c.until > 0) c.inst = createFx(c.fx, c.opts);
    const at = (v) => (typeof v === "function" ? v(t) : v);
    const each = (p, layer) => {
      const { frame, tx, ty, fx: sign, cs, sn, fade, lightK } = p;
      for (const c of list) {
        if (!c.inst || c.over) continue;
        const x = at(c.x) * sign, y = at(c.y);
        c.inst.options.x = tx + x * cs - y * sn;
        c.inst.options.y = ty + x * sn + y * cs;
        c.inst.options.flip = sign < 0 !== c.flip;
        c.inst.options.angle = Math.atan2(sn, cs) + sign * (c.opts.angle ?? 0);
        c.inst.options.light = lightK * (c.opts.light ?? 1);
        c.inst.draw(frame, layer);
      }
      // each one places the painter for itself: put it back for whoever draws next
      Object.assign(p, { tx, ty, fx: sign, cs, sn, fade, lightK });
    };
    return {
      update(dt) {
        const from = t;
        t += dt;
        for (const c of list) {
          if (c.over || t + 1e-9 < c.t) continue;
          if (!c.inst) c.inst = createFx(c.fx, c.opts);
          const elapsed = t - Math.max(from, c.t);
          if (elapsed > 1e-9) c.inst.update(elapsed);
          if (t >= c.until || (c.inst.done() && !c.fx.meta?.loop)) c.over = true;
        }
      },
      drawBack: (p) => each(p, "back"),
      draw: (p) => each(p, "front"),
    };
  };
}

/** Reuse an act's keys in a longer move: later by dt, moved along by dx, with anything else laid over each pose. */
export const shiftKeys = (keys, dt, { dx = 0, ...over } = {}) => keys.map(([t, pose, how]) => [t + dt, { ...pose, ...over, x: (pose.x ?? 0) + dx }, how]);
/** The same for hits. */
export const shiftHits = (hits, dt) => hits.map((h) => ({ ...h, t: h.t + dt }));
