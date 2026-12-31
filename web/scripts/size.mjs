#!/usr/bin/env node
// Reports what the built site sends to browsers: client JS and CSS, raw /
// gzip / brotli. Run after `npm run build`.
// Rules: docs/platforms/web.md, "Size and first paint".
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

const dir = new URL("../dist/_astro/", import.meta.url);
const kb = (n) => `${(n / 1024).toFixed(1)} KB`;
const rows = readdirSync(dir)
  .filter((f) => /\.(js|css)$/.test(f))
  .map((f) => {
    const buf = readFileSync(join(dir.pathname, f));
    return {
      f,
      raw: statSync(join(dir.pathname, f)).size,
      gz: gzipSync(buf, { level: 9 }).length,
      br: brotliCompressSync(buf).length,
    };
  });
for (const kind of ["js", "css"]) {
  const list = rows.filter((r) => r.f.endsWith(`.${kind}`));
  for (const r of list)
    console.log(
      `${kind.padEnd(4)}${r.f.padEnd(64)} ${kb(r.raw).padStart(9)} raw ${kb(r.gz).padStart(8)} gzip ${kb(r.br).padStart(8)} br`,
    );
  const sum = (k) => list.reduce((a, r) => a + r[k], 0);
  console.log(`${kind.toUpperCase()} total: ${kb(sum("raw"))} raw, ${kb(sum("gz"))} gzip, ${kb(sum("br"))} brotli\n`);
}
