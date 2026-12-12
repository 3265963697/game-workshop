import { clamp, lerp, rng, seg, smooth, TAU, wrap } from "../core/math.js";

// Cylindrical coordinates about a stationary axis at the sprite origin.
// A downward screen tilt makes the near lip lower than the far lip.
function project(r, a, y) {
  const z = r * Math.sin(a);
  const k = 1 + z * 0.0018;
  return [r * Math.cos(a) * k, y + z * 0.265, z];
}

function basin(p, C, phase, o) {
  const radius = 35 * (0.72 + 0.28 * o.width), spin = phase * TAU * o.turns * o.sign;
  p.shade(-radius - 4, -12, radius + 4, 12, (x, y) => {
    const yy = y * 3.4, r = Math.hypot(x, yy) / radius;
    const a = Math.atan2(yy, x), drift = a - spin - o.sign * r * 5.7;
    const lobes = Math.sin(3 * drift) + 0.42 * Math.sin(7 * a - spin - o.sign * r * 18);
    const edge = 0.96 + 0.037 * Math.cos(5 * a - spin) + 0.028 * Math.cos(9 * a + 2 * spin);
    if (r > edge || (r > 0.81 && lobes < -0.48)) return;
    if (r > 0.72 && lobes > 0.8) return C(lobes > 1.14 && y > 0 ? 7 : 5);
    if (r > 0.29 && r < 0.81 && lobes > 0.42) return C(lobes > 1.07 ? 5 : 3);
    return C(r < 0.34 ? 0 : r < 0.74 ? 2 : 1);
  });
}

function depthWriter(p, zbuffer) {
  zbuffer.fill(-Infinity);
  function put(sx, sy, z, c) {
    const x = sx - p.ox, y = sy - p.oy;
    if (x < 0 || x >= p.w || y < 0 || y >= p.h) return;
    const index = y * p.w + x;
    if (z <= zbuffer[index]) return;
    zbuffer[index] = z;
    p.put(sx, sy, c);
  }
  function tri(a, b, c, color, lift) {
    const ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - a[0], vy = c[1] - a[1];
    const area = ux * vy - uy * vx;
    if (Math.abs(area) < 1e-4) return;
    p.each(Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]),
      Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), (x, y, sx, sy) => {
        const dx = x - a[0], dy = y - a[1];
        const u = (dx * vy - dy * vx) / area, v = (dy * ux - dx * uy) / area;
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1.000001) {
          put(sx, sy, a[2] + u * (b[2] - a[2]) + v * (c[2] - a[2]) + lift, color);
        }
      });
  }
  return {
    quad(a, b, c, d, color, lift = 0) {
      tri(a, b, c, color, lift);
      tri(a, c, d, color, lift);
    },
    dot([x,y,z], color) { put(p.cellX(x,y), p.cellY(x,y), z, color); },
  };
}

function strip(mesh, lo, hi, steps, at, shade, lift) {
  if (hi - lo < 0.0001) return;
  let a = at(lo, 0), b = at(lo, 1);
  for (let i = 1; i <= steps; i++) {
    const u = lerp(lo, hi, i / steps), mid = lerp(lo, hi, (i - 0.5) / steps);
    const c = at(u, 0), d = at(u, 1);
    mesh.quad(a, b, d, c, shade(mid, (a[2] + b[2] + c[2] + d[2]) * 0.25), lift);
    a = c; b = d;
  }
}

const envelope = (u, width) =>
  (12 + 15 * u + 27 * u ** 2.1 + 8 * smooth(0.76, 1, u)) * width;
const pitch = (u) => TAU * (1.38 * u + 0.18 * u * u);

function stream(id, phase, o) {
  const twist = o.sign * TAU * phase * o.turns;
  const inner = id >= 3;
  const bias = TAU * (inner ? (id - 3) / 2 + 0.16 : id / 3);
  function at(u, side, push = 0, lift = 0) {
    const surge = Math.sin(TAU * (u * 4.25 - phase * 2 + id * 0.27));
    const churn = Math.sin(TAU * (u * 9.1 - phase * 3 + id * 0.19));
    const base = envelope(u, o.width) * (inner ? 0.76 : 1);
    const pinch = (0.56 + 0.44 * smooth(0, 0.14, u)) * (1 - 0.4 * smooth(0.93, 1, u));
    const half = (inner ? 0.63 : 0.74 + 0.16 * surge + 0.07 * churn) * o.band * pinch;
    // At a stationary viewpoint, increasing twist must expose higher sections of the ribbon.
    const a = bias + twist + o.sign * (-pitch(u) + side * half);
    const rim = side * side * 2.3 * smooth(0.12, 0.97, u);
    const r = base + (1.65 * surge + 0.64 * churn) * smooth(0, 0.13, u) + rim + push;
    const y = -7 - u * 109 * o.height - side * (2.5 + 3.8 * u) - lift;
    return project(r, a, y);
  }
  return { at, inner, bias, twist };
}

function drawStream(mesh, C, s, phase, o, id) {
  const { at, inner } = s, shade = (z, far, near) => z > 13 ? near : z > -7 ? near - 1 : far;
  const from = inner ? 0.02 : 0, to = inner ? 0.91 : 1;
  const bands = inner ? [[-1,1,1,3]] : [
    [-1,-0.57,2,4], [-0.57,0.18,3,6], [0.18,0.65,4,7], [0.65,0.96,5,8], [0.96,1.10,3,6],
  ];
  for (const [a, b, far, near] of bands) {
    strip(mesh, from, to, 82, (u, v) => at(u, lerp(a,b,v)), (u,z) => {
      const d = shade(z,far,near);
      return C(d + (Math.sin(u * 35 - phase * TAU * 2 + id * 1.8) > 0.55 && near > 3 ? 1 : 0));
    });
  }
  if (inner || o.foam === 0) return;

  // Foam patches ride up the surface and disappear under the lip. Each cluster
  // has a rounded head and a hooked, split tail rather than a continuous stripe.
  for (let k = 0; k < 6; k++) {
    const head = wrap(k / 6 + phase * 0.5 + 0.061 * id, 1);
    const life = smooth(0.015,0.16,head) * (1 - smooth(0.84,1,head));
    const span = (k % 3 === 0 ? 0.17 : 0.108) * (0.64 + 0.36 * o.foam);
    const start = Math.max(0, head - span);
    if (life < 0.02 || head - start < 0.014) continue;
    for (let j = 0; j < 2; j++) {
      const end = j ? lerp(start,head,0.70) : head;
      strip(mesh,start,end,12,(u,v) => {
        const t = seg(u,start,head);
        const taper = Math.sin(Math.PI * t) ** 0.73;
        const lane = (k % 3 === 1 ? -0.34 : 0.61) + 0.29 * t * t - (j ? 0.22 : 0);
        return at(u, lane + v * (j ? 0.10 : 0.26) * life * taper * o.foam);
      },(u,z) => {
        const t = seg(u,start,head);
        return C(z > 11 ? (t > 0.46 && life > 0.44 ? 11 : 9) : z > -10 ? 8 : 6);
      },0.045 + 0.009 * j);
    }
  }
}

function rimCurl(mesh, C, phase, s, o, id) {
  const r = envelope(1, o.width);
  // A surface wave reaches the open crown and tips outward. Its inner edge
  // rolls back over the hollow before the crest tears into individual droplets.
  const a0 = s.bias + s.twist + o.sign * (-pitch(1) - 0.47);
  const wave = 0.64 + 0.36 * Math.sin(TAU * (phase * 2 + id / 3));
  const point = (u, v) => {
    const crest = Math.sin(Math.PI * u) ** 0.86;
    const a = a0 + o.sign * (1.65 * u + 0.06 * v * crest);
    const outer = r + (1.4 + 4.7 * wave) * crest;
    const radial = outer - v * (2 + (7.2 + 4.6 * wave) * crest) * (0.63 + 0.37 * o.band);
    return project(radial,a,-7 - 109 * o.height - (wave * 7.8 + 1) * crest * (1 - 0.52 * v));
  };
  for (const [a,b,near,far] of [[0,0.23,9,6],[0.23,0.49,7,4],[0.49,1,5,2]]) {
    strip(mesh,0,1,41,(u,v) => point(u,lerp(a,b,v)),(u,z) => {
      const bright = o.foam > 0 && u > 0.27 && u < 0.67 && wave > 0.27;
      return C(z > 0 ? near + (a === 0 && bright ? 2 : 0) : far + (bright && a === 0 ? 1 : 0));
    },0.08);
  }
}

function dropPlan(o) {
  return Array.from({ length: Math.round(72 * o.spray) }, (_, i) => {
    const r = rng(o.seed, i, 513);
    const crown = i % 4 !== 1, strand = i % 3;
    return { crown, at: (i * 0.61803399 + r.range(0,0.08)) % 1, life: r.range(0.11,0.26),
      strand, offset: crown ? r.range(0.35,0.87) : r.range(-0.38,0.38),
      h: crown ? r.range(0.94,1.01) : r.range(0.08,0.41),
      outward: crown ? r.range(6,22) : r.range(5,15), rise: crown ? r.range(6,18) : r.range(5,13),
      size: r.range(0.85,2.5), light: r.next() > 0.41 };
  });
}

function drawDrops(mesh, C, phase, o, drops) {
  for (const d of drops) {
    const age = wrap(phase - d.at, 1), u = age / d.life;
    if (u >= 1) continue;
    const a0 = TAU * d.strand / 3 + o.sign * (TAU * o.turns * d.at - pitch(d.h) + d.offset);
    const point = (t) => {
      const a = a0 + o.sign * (0.71 * t + 0.22 * t * t);
      const radius = envelope(Math.min(1,d.h),o.width) + d.outward * t;
      return project(radius,a,-7 - 109 * o.height * d.h - d.rise * (2.2 * t - 1.52 * t * t) + (d.crown ? 6 : 4) * t ** 2);
    };
    const head = point(u);
    const last = point(Math.max(0,u - 0.07 - d.size * 0.029));
    if (u < 0.78) mesh.dot(last,C(last[2] > 2 ? 6 : 4));
    if (u < 0.72 && d.size > 1.65) mesh.dot([head[0] - 1,head[1],head[2] - 0.006],C(7));
    mesh.dot(head,C(u > 0.72 ? 5 : head[2] > 4 && d.light ? 10 : 7));
  }
}

export function makeWaterVortex(o) {
  const drops = dropPlan(o);
  let depths;
  return (p, C, phase) => {
    const n = p.w * p.h;
    if (!depths || depths.length !== n) depths = new Float64Array(n);
    basin(p,C,phase,o);
    const mesh = depthWriter(p,depths);
    for (const i of [3,4,0,1,2]) {
      const s = stream(i,phase,o);
      drawStream(mesh,C,s,phase,o,i);
      if (!s.inner) rimCurl(mesh,C,phase,s,o,i);
    }
    drawDrops(mesh,C,phase,o,drops);
  };
}
