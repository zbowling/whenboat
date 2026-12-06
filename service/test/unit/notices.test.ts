// THIRD_PARTY_NOTICES.md is the source for the attribution riders see. Anything
// WhenBoat redistributes must be listed there, with every place it ships, and
// in the words the redistributed files use themselves.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUNDLE_DESTINATIONS, bundleFileName } from "../../tools/lib/bundle.ts";
import { SERVICE_ROOT } from "./feeds.ts";

const REPO = join(SERVICE_ROOT, "..");
const read = (rel: string) => readFileSync(join(REPO, rel), "utf8");
const notices = read("THIRD_PARTY_NOTICES.md");
/** The notices table row that mentions `needle`. */
const row = (needle: string) => notices.split("\n").find((l) => l.startsWith("|") && l.includes(needle)) ?? "";

/** A TrueType/OpenType font's Windows en-US name record (0 = copyright notice). */
function fontName(font: Buffer, nameId: number): string | undefined {
  const tables = font.readUInt16BE(4);
  for (let i = 0; i < tables; i++) {
    const rec = 12 + 16 * i;
    if (font.toString("latin1", rec, rec + 4) !== "name") continue;
    const at = font.readUInt32BE(rec + 8);
    const strings = at + font.readUInt16BE(at + 4);
    for (let j = 0; j < font.readUInt16BE(at + 2); j++) {
      const r = at + 6 + 12 * j;
      const [platform, encoding, language, id, length = 0, offset = 0] = [0, 2, 4, 6, 8, 10].map((k) =>
        font.readUInt16BE(r + k),
      );
      if (platform === 3 && encoding === 1 && language === 0x409 && id === nameId)
        return Buffer.from(font.subarray(strings + offset, strings + offset + length))
          .swap16()
          .toString("utf16le");
    }
  }
  return undefined;
}

describe("THIRD_PARTY_NOTICES.md", () => {
  it("names every app folder and every website that ships the derived SF Bay Ferry timetable", () => {
    const sfbay = row("San Francisco Bay Ferry GTFS");
    const domains = JSON.parse(read("web/src/data/domains.json")) as { board: string; site: string };
    const shipped = BUNDLE_DESTINATIONS.map((d) => `\`${d}/\``);
    // The board serves web/public/ as-is. The marketing site copies the
    // snapshot out of it (its SHARED list) for the hero clock.
    shipped.push(new URL(domains.board).host);
    if (read("web/astro.site.config.mjs").includes(`"data/${bundleFileName("sfbay")}"`))
      shipped.push(new URL(domains.site).host);
    expect(shipped.filter((s) => !sfbay.includes(s))).toEqual([]);
  });

  it("lists every bundled font with its path and the copyright notice the font file itself carries", () => {
    const fonts = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
      cwd: REPO,
      encoding: "utf8",
    })
      .split("\n")
      .filter((f) => /\.(ttf|otf|woff2?)$/i.test(f));
    expect(fonts.length).toBeGreaterThan(0);
    const missing = fonts.flatMap((f) => {
      const copyright = fontName(readFileSync(join(REPO, f)), 0);
      const r = row(`\`${f}\``);
      return copyright !== undefined && r.includes(copyright) ? [] : [{ font: f, copyright, row: r || "(no row)" }];
    });
    expect(missing).toEqual([]);
  });
});
