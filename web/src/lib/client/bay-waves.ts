// Makes the 3D Bay's ripples: a small tile of waves that repeats without a seam. Each texel holds the slope of the
// surface east and south, the square of its steepness, and how gusty it is there, all from 0 to 1. The square
// averages into the smaller mips, so ripples too small to see still spread the sun's glint. The apps read the
// same tile from web/brand/bay/waves.bin, which web/brand/bay/waves.mjs writes.
// Rules: docs/design/studies/bay/README.md, "Light, water and clouds on the web".

/** Texels along a side. */
export const WAVES = 256;
/** The steepest slope the tile can hold. */
export const STEEPEST = 0.35;

/** Which way the wind blows, in radians from east toward south. */
const WIND = 0.38;
/** Whole cycles across the tile east and south, the steepness each adds, and where it starts. */
const TRAINS = Array.from({ length: 14 }, (_, i) => {
  // Close to the wind, longer waves first. The golden angle keeps any two trains from lining up.
  const way = WIND + 0.7 * Math.sin(i * 2.39996);
  const cycles = 3 + i * 0.9;
  return {
    x: Math.round(cycles * Math.cos(way)),
    z: Math.round(cycles * Math.sin(way)),
    // Long swells carry the shape. Short waves as steep as they are look like cloth.
    steep: 0.075 * (3 / cycles) ** 0.9,
    start: (i * 2.39996 * 7) % (2 * Math.PI),
  };
});
/** The slow patches of the gusts: cycles east and south, and where each starts. */
const GUSTS = [
  [1, 0, 0.3],
  [0, 1, 2.1],
  [1, 1, 4.0],
  [2, -1, 1.2],
  [1, -2, 5.1],
  [2, 2, 0.7],
] as const;

export function waveTile(): Uint8Array {
  const out = new Uint8Array(WAVES * WAVES * 4);
  const byte = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
  for (let j = 0; j < WAVES; j++)
    for (let i = 0; i < WAVES; i++) {
      let east = 0,
        south = 0,
        gust = 0;
      for (const { x, z, steep, start } of TRAINS) {
        const slope = steep * Math.cos((2 * Math.PI * (x * i + z * j)) / WAVES + start);
        const long = Math.hypot(x, z) || 1;
        east += (slope * x) / long;
        south += (slope * z) / long;
      }
      for (const [x, z, start] of GUSTS) gust += Math.cos((2 * Math.PI * (x * i + z * j)) / WAVES + start);
      const at = (j * WAVES + i) * 4;
      out[at] = byte(east / STEEPEST / 2 + 0.5);
      out[at + 1] = byte(south / STEEPEST / 2 + 0.5);
      out[at + 2] = byte((east * east + south * south) / (STEEPEST * STEEPEST));
      out[at + 3] = byte(0.5 + gust / 7);
    }
  return out;
}
