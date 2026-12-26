// The water's ripples: a small tile of waves that repeats without a seam. Each texel holds the slope of the
// surface east and south, and the square of its steepness, all from 0 to 1. The square averages into the smaller
// mips, so ripples too small to see still spread the sun's glint.

/** Texels along a side. */
export const WAVES = 256;
/** The steepest slope the tile can hold. */
export const STEEPEST = 0.6;

/** Whole cycles across the tile east and south, the steepness each adds, and where it starts. */
const TRAINS = Array.from({ length: 28 }, (_, i) => {
  // Spread around the wind, longer waves first. The golden angle keeps any two trains from lining up.
  const way = 0.5 + 1.25 * Math.sin(i * 2.39996);
  const cycles = 2 + i * 0.85;
  return {
    x: Math.round(cycles * Math.cos(way)),
    z: Math.round(cycles * Math.sin(way)),
    steep: 0.075 / (1 + i * 0.045),
    start: (i * 2.39996 * 7) % (2 * Math.PI),
  };
});

export function waveTile(): Uint8Array {
  const out = new Uint8Array(WAVES * WAVES * 4);
  const byte = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)));
  for (let j = 0; j < WAVES; j++)
    for (let i = 0; i < WAVES; i++) {
      let east = 0,
        south = 0;
      for (const { x, z, steep, start } of TRAINS) {
        const slope = steep * Math.cos((2 * Math.PI * (x * i + z * j)) / WAVES + start);
        const long = Math.hypot(x, z) || 1;
        east += (slope * x) / long;
        south += (slope * z) / long;
      }
      const at = (j * WAVES + i) * 4;
      out[at] = byte(east / STEEPEST / 2 + 0.5);
      out[at + 1] = byte(south / STEEPEST / 2 + 0.5);
      out[at + 2] = byte((east * east + south * south) / (STEEPEST * STEEPEST));
      out[at + 3] = 255;
    }
  return out;
}
