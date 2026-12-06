// Pre-cuts the Woodstock aside's image from the chosen early design (study D,
// "Harbor night", docs/design/studies/woodstock/d-harbor-night-2.png):
// below its status bar to the end of its answer panel, source rows 125–1195
// of 1688 (study A's crop). Writes site/assets/woodstock-early-design.png;
// the page then serves it as AVIF/WebP at its displayed sizes (astro:assets).
//   cd web && node site/scripts/crop-woodstock.mjs
import sharp from "sharp";
import { fileURLToPath } from "node:url";

const src = fileURLToPath(new URL("../../../docs/design/studies/woodstock/d-harbor-night-2.png", import.meta.url));
const out = fileURLToPath(new URL("../assets/woodstock-early-design.png", import.meta.url));
const TOP = 125;
const BOTTOM = 1195;

const info = await sharp(src)
  .extract({ left: 0, top: TOP, width: 780, height: BOTTOM - TOP })
  .png({ compressionLevel: 9 })
  .toFile(out);
console.log(`wrote ${out} (${info.width}×${info.height}, ${(info.size / 1024).toFixed(0)} KB)`);
