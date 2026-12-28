import type { GettingThere } from "../engine/pace";

// The mode row's glyphs (docs/design/mode-picker.md): Android's WhenBoatIcons
// line icons (Walk, Bike, Car, Sliders), the same paths and stroke
// widths on the 24 grid, as Apple's SF Symbols. A new `Getting there` choice
// fails `astro check` here until it has a glyph.
export const GLYPHS: Record<GettingThere, { width: number; paths: string[] }> = {
  walk: {
    width: 1.7,
    paths: [
      "M14.2 4.2a1.7 1.7 0 1 1-3.4 0a1.7 1.7 0 1 1 3.4 0Z",
      "M12 8.5l-1.6 6.2 3 2.8 1 4",
      "M10.4 14.7l-2.2 6.3",
      "M12 8.5l-3.2 2.4v3",
      "M12 8.5l2.2 2.8 3 .9",
    ],
  },
  bike: {
    width: 1.6,
    paths: [
      "M9.6 16a3.6 3.6 0 1 1-7.2 0a3.6 3.6 0 1 1 7.2 0Z",
      "M21.6 16a3.6 3.6 0 1 1-7.2 0a3.6 3.6 0 1 1 7.2 0Z",
      "M6 16l3.6-6.8h6.6L18 16",
      "M6 16h5.6l4.6-6.8",
      "M11.6 16L9 7.2",
      "M7.6 7.2h3",
      "M16.2 9.2l-.8-2.6h2.2",
    ],
  },
  drive: {
    width: 1.6,
    paths: ["M4.5 12.5l1.8-5h11.4l1.8 5", "M3.5 12.5h17v4.5h-17Z", "M6 17v2.5M18 17v2.5", "M6.8 14.8h1.2M16 14.8h1.2"],
  },
  other: {
    width: 1.6,
    paths: [
      "M3 6h9.8M17.2 6H21",
      "M17.2 6a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0Z",
      "M3 12h3.3M10.7 12H21",
      "M10.7 12a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0Z",
      "M3 18h8.3M15.7 18H21",
      "M15.7 18a2.2 2.2 0 1 1-4.4 0a2.2 2.2 0 1 1 4.4 0Z",
    ],
  },
};
