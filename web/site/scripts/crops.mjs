// @ts-check
// Cuts the home page's crops of app screenshots at build time. They come from the files
// in docs/screenshots/ and are never copied into git. astro.site.config.mjs runs
// cropScreens() before Astro starts (build, dev and check), and the page
// imports the results from site/assets/crops/ (gitignored); Astro's image
// pipeline then makes the AVIF and WebP from them like any other picture.
//
// Each crop keeps only the app's own pixels, so no system chrome ships:
// - the Live Activity is cut out of its Lock Screen shot, and its rounded
//   corners are made transparent, so none of the wallpaper (Apple imagery)
//   is in the files at all;
// - the iPad shots stop under their last timetable rule, above iPadOS's
//   window-resize handle in the bottom-right corner;
// - the watch shot stops under "Next option", above the wave the watch
//   cuts off at its bottom edge.
// The source files are pinned by hash in site/e2e/screens.spec.ts: a
// recapture fails that test until someone re-checks these rectangles and
// the page's alt text and captions.
// Rules: docs/marketing/site.md, "Screenshots on the home page".
import sharp from "sharp";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const SHOTS = join(here, "../../../docs/screenshots");
export const OUT = join(here, "../assets/crops");

/**
 * @typedef {{ left: number, top: number, width: number, height: number }} Rect
 * @type {Record<string, { from: string, rect: Rect, radius?: number }>}
 */
export const CROPS = {
  // 1206 × 568: the activity's body is 1118 × 480 from (44, 44), corner 66.
  "live-activity.png": {
    from: "ios/live-activity-lock-screen.png",
    rect: { left: 44, top: 44, width: 1118, height: 480 },
    radius: 66,
  },
  // 2064 × 2672: the last rule is rows 2594–2595, the handle starts at 2616.
  "ipad-light.png": { from: "ipad/main-light.png", rect: { left: 0, top: 0, width: 2064, height: 2608 } },
  "ipad-dark.png": { from: "ipad/main-dark.png", rect: { left: 0, top: 0, width: 2064, height: 2608 } },
  // 416 × 496: "Next option" ends at row 465, the wave's crests start at 490.
  "watch.png": { from: "watch/app.png", rect: { left: 0, top: 0, width: 416, height: 478 } },
};

/** Writes every crop into `out` (lossless PNG; Astro makes the web formats). */
export async function cropScreens(out = OUT) {
  mkdirSync(out, { recursive: true });
  await Promise.all(
    Object.entries(CROPS).map(async ([name, { from, rect, radius }]) => {
      let img = sharp(join(SHOTS, from)).extract(rect);
      if (radius) {
        const mask = Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${rect.width}" height="${rect.height}">` +
            `<rect width="${rect.width}" height="${rect.height}" rx="${radius}" ry="${radius}"/></svg>`,
        );
        img = sharp(await img.ensureAlpha().png().toBuffer()).composite([{ input: mask, blend: "dest-in" }]);
      }
      await img.png({ compressionLevel: 9 }).toFile(join(out, name));
    }),
  );
  return Object.keys(CROPS);
}
