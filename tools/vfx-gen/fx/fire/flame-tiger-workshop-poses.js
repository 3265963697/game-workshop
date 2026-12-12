// Standing shapes drawn on the same 1px grid and using the same indexed
// colors as the workshop sprite. A letter maps to one of its 24 colors.
const pixelPose = (x, y, rows) => rows.flatMap((row, j) =>
  [...row].flatMap((c, i) => c === "." ? [] : [[x + i, y + j, c.charCodeAt(0) - 65]]));

const soles = {
  nearFront: pixelPose(-5, -6, [
    "..JOPK.....",
    "..KOQK.....",
    "..KOQRK....",
    ".BJOQRSTJ..",
    ".BJOPQRRUB.",
    "..BJKJTBTWB",
    "...BBBB.BB.",
  ]),
  farFront: pixelPose(-4, -5, [
    "..GJK....",
    ".BIJL....",
    ".BJKLOJ..",
    ".BIJKLQG.",
    "..BJLBQSB",
    "...BBB.B.",
  ]),
  nearRear: pixelPose(-5, -5, [
    "..KLO.....",
    ".BKLOK....",
    "BJKLOJK...",
    "BJKLOOPK..",
    ".BJKLOJPRB",
    "..BBBB.BB.",
  ]),
  farRear: pixelPose(-4, -4, [
    ".GJL....",
    ".BJKJ...",
    ".BIKLO..",
    "..BJLJOK",
    "...BBB.B",
  ]),
};

// One compact curled shape per side; its toes face the direction of the
// pounce. In the extended poses the production renderer uses the original
// claws, positioned progressively along the reach.
const tucked = {
  nearFront: pixelPose(-4, -4, [
    "BJOPQK...",
    ".BJOQRSJ.",
    "..BJOQTUB",
    "...BJTVWB",
    "....BBB..",
  ]),
  farFront: pixelPose(-4, -3, [
    "BJKLO....",
    ".BIJLOJ..",
    "..BIJKOPB",
    "...BJLBQB",
    "....BBBB.",
  ]),
  nearRear: pixelPose(-5, -3, [
    "..BJLOJ..",
    ".BJLOJK..",
    "BJKLOKB..",
    ".BLOJBB..",
    "..BB.....",
  ]),
  farRear: pixelPose(-4, -3, [
    "..BIJK..",
    ".BIJKG..",
    "BIJKJB..",
    ".BJKBB..",
    "..BB....",
  ]),
};

function paintPixelPose(p, C, art, x, y) {
  x = Math.round(x);
  y = Math.round(y);
  for (const [dx,dy,color] of art) p.px(x+dx,y+dy,C(color));
}

export function drawWindupLeg(p, C, key, path, grounded, reaches, stampOriginal) {
  const [[jx,jy],[kx,ky],[wx,wy],[tx,ty]] = path;
  const front = key.endsWith("Front"), far = key.startsWith("far");
  // Draw the wrist into the heel and keep both soles fixed at the rig's toes.
  const ax = wx * (1-grounded*.86) + (tx-3.1) * grounded*.86;
  const ay = wy * (1-grounded*.86) + (ty-(front?5.8:4.7)) * grounded*.86;
  const n = far ? .79 : 1;
  const j = (x,y) => [jx+x*n,jy+y*n], k = (x,y) => [kx+x*n,ky+y*n];
  const a = (x,y) => [ax+x*n,ay+y*n];
  const fill = (near, shade, ...points) => p.poly(points, C(far?shade:near));
  if (front) {
    fill(1,1,j(-7,-6),j(4,-8),j(8,-4),j(7,3),k(5,4),a(3,2),a(2,5),a(-3,4),k(-5,3),j(-7,3));
    fill(9,5,j(-6,-5),j(4,-7),j(6,-3),j(5,3),k(4,3),a(2,2),a(1,4),a(-2,2),k(-4,2),j(-5,2));
    fill(14,9,j(-5,-5),j(4,-5),j(4,1),k(2,2),k(-2,3),j(-4,1));
    fill(17,10,j(-4,-5),j(2,-6),j(3,-3),k(0,-1),k(-2,0),j(-4,-1));
    fill(5,3,k(-4,0),k(0,1),k(3,0),k(3,2),k(-1,4),k(-4,3));
    fill(14,9,k(-1,4),k(3,3),a(2,0),a(1,3),a(-2,2));
    fill(16,10,k(1,4),k(3,3),a(1,0),a(0,3),a(-1,2));
  } else {
    // Thick hip and thigh narrow at the hock. The far leg retains volume
    // behind the flank, with a darker red surface to keep the sides apart.
    fill(1,1,j(-9,-3),j(-4,-7),j(2,-8),j(9,-6),j(10,-1),k(7,4),k(3,7),
      a(4,2),a(2,5),a(-4,4),a(-5,0),k(-7,3),j(-10,3));
    fill(10,5,j(-8,-3),j(-3,-6),j(2,-7),j(7,-5),j(8,0),k(6,3),k(2,6),
      a(3,1),a(1,4),a(-3,2),a(-3,0),k(-6,2),j(-8,3));
    fill(14,9,j(-7,-3),j(-2,-6),j(2,-6),j(6,-3),j(6,1),k(5,3),k(1,5),k(-4,2),j(-7,2));
    fill(17,10,j(-6,-3),j(0,-6),j(3,-4),j(3,-1),k(-1,2),k(-4,1),j(-7,-1));
    fill(5,3,j(-5,-3),j(-2,-2),j(-2,1),k(2,4),k(0,5),k(-4,2),j(-5,0));
    fill(6,3,k(2,2),k(6,1),k(6,4),k(2,6),a(2,0),a(-1,1),k(-1,5));
    fill(14,9,k(-5,3),k(-2,4),a(0,0),a(2,1),a(1,3),a(-3,2),a(-3,0));
    fill(17,10,k(-4,3),k(-2,4),a(-1,0),a(0,2),a(-2,2));
  }
  if (reaches) stampOriginal(p,C,key,tx,ty);
  else paintPixelPose(p,C,grounded ? soles[key] : tucked[key],tx,ty);
}
