// THIRD_PARTY_NOTICES.md is the source for the attribution riders see. Anything
// WhenBoat redistributes must be listed there, with every place it ships, and
// in the words the redistributed files use themselves.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { BUNDLE_DESTINATIONS, bundleFileName } from "../../tools/lib/bundle.ts";
import {
  TRAVEL_DESTINATIONS,
  travelFileName,
  travelOfferUrls,
  travelSidecarName,
  travelTableName,
} from "../../tools/lib/travel-files.ts";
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

// The travel-time table is built from OpenStreetMap data
// (docs/domain/travel-time.md "License and attribution"). The notices file and
// the /licenses page name it once it ships (`npm run travel -- ship`), so the
// riders who see the estimates can find it.
const travelShipped = TRAVEL_DESTINATIONS.some((d) => existsSync(join(REPO, d.dir, travelFileName("sfbay"))));

describe.skipIf(!travelShipped)("the OpenStreetMap travel-time table", () => {
  const domains = JSON.parse(read("web/src/data/domains.json")) as { board: string; site: string };
  const everywhere = [
    "sfbay-travel",
    ...travelOfferUrls("sfbay"),
    "© OpenStreetMap contributors",
    // WhenBoat on iPhone, iPad and Mac (carried, never read), Woodstock, both Android flavors, both sites.
    "iPhone",
    "iPad",
    "Mac",
    "Woodstock",
    "Android",
    new URL(domains.board).host,
    `${new URL(domains.site).host}/data/`,
  ];

  it("THIRD_PARTY_NOTICES.md names it, ODbL 1.0, the offer and every folder and site that ships it", () => {
    const shipped = TRAVEL_DESTINATIONS.map((d) => `\`${d.dir}/\``);
    expect(notices).toMatch(/ODbL[ -]1\.0/);
    expect([...everywhere, ...shipped].filter((s) => !notices.includes(s))).toEqual([]);
  });

  it("/licenses#travel states the same offer to riders", () => {
    const licenses = read("web/src/pages/licenses.md");
    expect(licenses).toMatch(/ODbL[ -]1\.0/);
    const offer = ['id="travel"', "© OpenStreetMap contributors", ...travelOfferUrls("sfbay")];
    expect(offer.filter((s) => !licenses.includes(s))).toEqual([]);
  });

  it("whenboat.com copies all three files through SHARED", () => {
    const config = read("web/astro.site.config.mjs");
    const files = [travelFileName, travelSidecarName, travelTableName].map((f) => `"data/${f("sfbay")}"`);
    expect(files.filter((f) => !config.includes(f))).toEqual([]);
  });
});
