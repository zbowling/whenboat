// Writes the water's wave tile for the apps: 256 x 256 texels of four bytes, the first row north.
// Run after changing bay-waves.ts: node web/brand/bay/waves.mjs
import { writeFileSync } from "node:fs";
import { waveTile } from "../../src/lib/client/bay-waves.ts";

writeFileSync(new URL("waves.bin", import.meta.url), waveTile());
