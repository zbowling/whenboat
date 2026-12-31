// Draws the parked cars of the ferry lots (docs/design/studies/bay/lots.md) into cars.json: `node web/brand/bay/cars.mjs`.
// Every platform builds its cars from that file. x is along the car toward its front, y up and z to its right, in
// centimetres from the middle of its place on the ground.
import { writeFileSync } from "node:fs";

/** The paints every car shares. Paint 0 is the car's own color. */
const PAINTS = ["", "243442", "20262c", "c3c9cd", "fbf6df", "c23b30", "4a535b", "5d7486"];
const [OWN, GLASS, TYRE, HUB, LAMP, TAIL, TRIM, SHINE] = PAINTS.keys();

/**
 * `body`: from back to front, where along the car, half its width, and the heights of its foot, its shoulder and its
 * top there. `cab`: the windows' foot at the back and the front, then the roof's, its height, half its width and how
 * wide the roof is of that. `posts`: the painted posts between the side windows, along the car.
 */
const CARS = [
  {
    name: "sedan",
    share: 30,
    wheels: [-138, 140, 32],
    body: [
      [-236, 74, 42, 66, 90], [-226, 85, 32, 70, 101], [-170, 91, 24, 72, 104], [0, 92, 22, 72, 96],
      [120, 91, 24, 70, 91], [196, 86, 28, 66, 80], [228, 76, 34, 60, 70], [238, 62, 42, 56, 62],
    ],
    cab: { foot: [-182, 92], roof: [-112, 14], top: 145, half: 84, narrow: 0.76, posts: [-46] },
  },
  {
    name: "crossover",
    share: 38,
    wheels: [-136, 140, 36],
    body: [
      [-232, 78, 48, 76, 104], [-222, 89, 38, 80, 112], [-150, 94, 30, 82, 110], [0, 95, 28, 82, 107],
      [118, 94, 30, 80, 105], [190, 90, 34, 76, 97], [222, 80, 40, 70, 86], [232, 66, 48, 64, 76],
    ],
    cab: { foot: [-226, 100], roof: [-192, 28], top: 169, half: 88, narrow: 0.8, posts: [-128, -38], rails: true },
  },
  {
    name: "hatch",
    share: 17,
    wheels: [-124, 126, 32],
    body: [
      [-204, 74, 44, 70, 98], [-194, 85, 34, 74, 106], [-130, 88, 26, 76, 103], [0, 89, 24, 76, 99],
      [104, 88, 26, 74, 96], [170, 83, 30, 70, 86], [198, 73, 36, 64, 76], [206, 60, 44, 58, 66],
    ],
    cab: { foot: [-200, 100], roof: [-158, 24], top: 150, half: 82, narrow: 0.78, posts: [-104, -30] },
  },
  {
    name: "pickup",
    share: 9,
    wheels: [-176, 172, 40],
    body: [
      [-284, 90, 58, 84, 118], [-278, 97, 50, 86, 120], [-160, 99, 42, 88, 120], [0, 99, 38, 88, 120],
      [130, 98, 40, 88, 119], [236, 95, 44, 84, 112], [268, 87, 50, 78, 104], [278, 76, 56, 74, 94],
    ],
    cab: { foot: [-78, 128], roof: [-62, 62], top: 186, half: 91, narrow: 0.82, posts: [0] },
    bed: [-272, -92, 84, 78],
  },
  {
    name: "van",
    share: 6,
    wheels: [-152, 156, 35],
    body: [
      [-254, 82, 44, 76, 108], [-244, 94, 34, 80, 112], [-150, 98, 26, 82, 110], [0, 99, 24, 82, 106],
      [130, 97, 26, 80, 102], [214, 91, 30, 74, 90], [244, 80, 36, 66, 76], [253, 64, 44, 60, 68],
    ],
    cab: { foot: [-250, 164], roof: [-226, 62], top: 174, half: 92, narrow: 0.84, posts: [-140, -30] },
  },
];

const mix = (a, b, t) => a + (b - a) * t;

function build({ wheels, body, cab, bed }) {
  /** Corners as x, y, z, and four-sided faces as four corners and a paint. */
  const points = [];
  const faces = [];
  const corner = (p) => points.push(p.map((v) => Math.round(v))) - 1;
  const face = (paint, a, b, c, d = c) => faces.push([corner(a), corner(b), corner(c), corner(d), paint]);
  /** A face and its mirror image on the car's other side. */
  const both = (paint, ...at) => {
    face(paint, ...at);
    face(paint, ...at.map(([x, y, z]) => [x, y, -z]).reverse());
  };
  // The dark under the car, so it stands on the ground.
  const [back, front] = [body[0][0] + 12, body.at(-1)[0] - 12];
  face(TYRE, [back, 3, 80], [front, 3, 80], [front, 3, -80], [back, 3, -80]);
  // The body: a skirt, a shoulder that leans in, and the top.
  for (let i = 0; i + 1 < body.length; i++) {
    const [[x, w, foot, side, top], [X, W, Foot, Side, Top]] = [body[i], body[i + 1]];
    both(OWN, [x, foot, w * 0.95], [X, Foot, W * 0.95], [X, Side, W], [x, side, w]);
    both(OWN, [x, side, w], [X, Side, W], [X, Top, W * 0.9], [x, top, w * 0.9]);
    const inBed = bed && x >= bed[0] - 12 && X <= bed[1] + 95;
    if (!inBed) face(OWN, [x, top, w * 0.9], [X, Top, W * 0.9], [X, Top, -W * 0.9], [x, top, -w * 0.9]);
  }
  const end = (at, way) => {
    const [x, w, foot, side, top] = at;
    const low = [[x, foot, w * 0.95], [x, side, w], [x, side, -w], [x, foot, -w * 0.95]];
    const high = [[x, side, w], [x, top, w * 0.9], [x, top, -w * 0.9], [x, side, -w]];
    face(TRIM, ...(way > 0 ? low.reverse() : low));
    face(OWN, ...(way > 0 ? high.reverse() : high));
  };
  end(body[0], -1);
  end(body.at(-1), 1);
  // Lamps, a little out from the corners they wrap around.
  const lamp = (paint, [a, b], low, high) => {
    const o = 1.5;
    both(paint,
      [a[0], mix(a[3], a[4], low), a[1] * mix(1, 0.9, low) + o], [b[0], mix(b[3], b[4], low), b[1] * mix(1, 0.9, low) + o],
      [b[0], mix(b[3], b[4], high), b[1] * mix(1, 0.9, high) + o], [a[0], mix(a[3], a[4], high), a[1] * mix(1, 0.9, high) + o]);
  };
  lamp(LAMP, [body.at(-3), body.at(-2)], 0.25, 0.85);
  lamp(TAIL, [body[0], body[1]], 0.2, 0.9);
  const x = body[0][0] - 1.5, w = body[0][1], [, , , side, top] = body[0];
  both(TAIL, [x, mix(side, top, 0.2), w * 0.98], [x, mix(side, top, 0.9), w * 0.92], [x, mix(side, top, 0.9), w * 0.55], [x, mix(side, top, 0.2), w * 0.55]);
  // The cab. Its glass meets the body's top, and the posts are painted over it.
  const topAt = (at) => {
    const i = Math.max(0, body.findIndex(([x]) => x >= at) - 1);
    const [a, b] = [body[i], body[i + 1]];
    return mix(a[4], b[4], (at - a[0]) / (b[0] - a[0]));
  };
  const { foot: [f0, f1], roof: [r0, r1], top: high, half, narrow, posts, rails } = cab;
  const roof = half * narrow;
  const at = (x, up, out = 0) => {
    // A place on the cab's side: how far along its foot and its roof x is.
    const low = topAt(x) - 2;
    return [x, mix(low, high, up), mix(half, roof, up) + out];
  };
  const ends = [[f0, r0], [f1, r1]].map(([f, r]) => (up) => at(mix(f, r, up), up));
  const slope = (n) => (up, out = 0) => { const [x, , z] = ends[n](up); return [x, mix(topAt(n ? f1 : f0) - 2, high, up), z + out]; };
  const [rear, wind] = [slope(0), slope(1)];
  const line = 0.88;
  both(GLASS, rear(0), wind(0), wind(line), rear(line));
  both(OWN, rear(line), wind(line), wind(1), rear(1));
  const mirror = ([x, y, z]) => [x, y, -z];
  for (const [e, front] of [[rear, false], [wind, true]]) {
    const pane = [e(0), e(line), mirror(e(line)), mirror(e(0))], head = [e(line), e(1), mirror(e(1)), mirror(e(line))];
    face(GLASS, ...(front ? pane.reverse() : pane));
    face(OWN, ...(front ? head.reverse() : head));
    // A lighter band where the sky shows in the glass, and the posts at its sides.
    const out = front ? 1.2 : -1.2;
    const on = (up, k) => { const [x, y, z] = e(up); return [x + out, y + 0.8, z * k]; };
    const band = [on(0.5, 0.86), on(0.72, 0.86), on(0.72, -0.86), on(0.5, -0.86)];
    face(SHINE, ...(front ? band.reverse() : band));
    const thick = front ? -9 : 11;
    const post = [e(0), e(line), [e(line)[0] + thick, e(line)[1], e(line)[2]], [e(0)[0] + thick, e(0)[1], e(0)[2]]].map(([x, y, z]) => [x, y, z + 1.2]);
    both(OWN, ...(front ? post.reverse() : post));
  }
  for (const p of posts) both(OWN, at(p - 5, 0, 1.2), at(p + 5, 0, 1.2), at(p + 4, line, 1.2), at(p - 6, line, 1.2));
  // The roof is a little rounder than flat: its middle is higher than its sides.
  const crown = high + 5;
  both(OWN, [r0, high, roof], [r1, high, roof], [r1 - 14, crown, roof * 0.55], [r0 + 14, crown, roof * 0.55]);
  face(OWN, [r0 + 14, crown, roof * 0.55], [r1 - 14, crown, roof * 0.55], [r1 - 14, crown, -roof * 0.55], [r0 + 14, crown, -roof * 0.55]);
  face(OWN, [r1, high, roof], [r1, high, -roof], [r1 - 14, crown, -roof * 0.55], [r1 - 14, crown, roof * 0.55]);
  face(OWN, [r0, high, -roof], [r0, high, roof], [r0 + 14, crown, roof * 0.55], [r0 + 14, crown, -roof * 0.55]);
  if (rails) both(TRIM, [r0 + 16, crown + 4, roof * 0.86], [r1 - 20, crown + 4, roof * 0.86], [r1 - 20, crown + 4, roof * 0.76], [r0 + 16, crown + 4, roof * 0.76]);
  if (bed) {
    // A pickup's open bed: its floor and the inside of its walls, and the rim around them.
    const [a, b, wide, deep] = bed, rim = body[2][4];
    face(TRIM, [a, rim - 45, wide], [b, rim - 45, wide], [b, rim - 45, -wide], [a, rim - 45, -wide]);
    both(TRIM, [b, rim - 45, wide], [a, rim - 45, wide], [a, rim, wide], [b, rim, wide]);
    face(TRIM, [a, rim - 45, -wide], [a, rim - 45, wide], [a, rim, wide], [a, rim, -wide]);
    face(TRIM, [b, rim - 45, wide], [b, rim - 45, -wide], [b, rim, -wide], [b, rim, wide]);
    both(OWN, [body[0][0], rim - 1, 88], [0, rim, 89], [0, rim, wide], [body[0][0], rim - 1, wide]);
    face(OWN, [body[0][0], rim - 1, wide], [a, rim, wide], [a, rim, -wide], [body[0][0], rim - 1, -wide]);
    face(OWN, [b, rim, wide], [0, rim, wide], [0, rim, -wide], [b, rim, -wide]);
  }
  // Mirrors.
  const m = f1 - 22, up = topAt(m) + 8;
  both(OWN, [m - 8, up, half + 4], [m + 6, up, half + 4], [m + 6, up + 6, half + 20], [m - 8, up + 6, half + 20]);
  both(TRIM, [m - 8, up - 4, half + 20], [m + 6, up - 4, half + 20], [m + 6, up + 6, half + 20], [m - 8, up + 6, half + 20]);
  // Wheels: a dark arch, the tyre and its hub, each a little farther out.
  const [backWheel, frontWheel, r] = wheels;
  const wide = body[3][1] + 1;
  const disc = (paint, x, y, radius, out, sides, cut = -1) => {
    const ring = Array.from({ length: sides }, (_, k) => {
      const t = (2 * Math.PI * (k + 0.5)) / sides;
      return [x + radius * Math.cos(t), Math.max(cut, y + radius * Math.sin(t)), out];
    });
    for (let k = 1; k + 1 < sides; k += 2) both(paint, ring[0], ring[k + 1 < sides ? Math.min(k + 2, sides - 1) : k + 1], ring[k + 1], ring[k]);
  };
  for (const x of [backWheel, frontWheel]) {
    disc(TYRE, x, r, r + 7, wide, 10, body[3][2]);
    disc(TYRE, x, r, r, wide + 1.5, 10);
    disc(HUB, x, r, r * 0.6, wide + 3, 6);
  }
  // Every face looks outward from the car's middle line.
  return { points: points.flat(), faces: faces.flat() };
}

/** What people paint them, by how many of a hundred. */
const COATS = [
  ["eef0ef", 24],
  ["22272d", 19],
  ["596169", 17],
  ["b9c0c5", 14],
  ["2f5688", 9],
  ["9c3a34", 6],
  ["1d3350", 4],
  ["6d8fa8", 3],
  ["4d6354", 2],
  ["c9b99a", 1],
  ["c98a48", 0.4],
];
const coats = COATS.map(([paint, share]) => ({ paint, share }));

const cars = CARS.map((c) => ({ name: c.name, share: c.share, ...build(c) }));
writeFileSync(new URL("cars.json", import.meta.url), JSON.stringify({ paints: PAINTS, coats, cars }) + "\n");
for (const c of cars) console.log(c.name, c.faces.length / 5, "faces");
