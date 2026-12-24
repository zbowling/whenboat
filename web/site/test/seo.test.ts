// What search engines and link previews read: the home page's structured
// data, the sitemaps and the shared icons.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AUTHOR } from "../../src/lib/author";
import { homeStructuredData, jsonLd } from "../lib/seo";
import { APP_STORE, GOOGLE_PLAY } from "../lib/stores";
import { sitemap } from "../../src/lib/build/sitemap";

describe("home structured data", () => {
  const data = homeStructuredData({ url: "https://whenboat.com/es", inLanguage: "es", description: "d" });
  const graph = data["@graph"] as Record<string, unknown>[];
  const byType = (t: string) => graph.filter((n) => n["@type"] === t);

  it("names the author and links their site", () => {
    expect(byType("Person")).toEqual([expect.objectContaining({ name: AUTHOR.name, url: "https://zacbowling.com" })]);
  });

  it("lists both apps with their store listings, and nothing the listings don't say", () => {
    const apps = byType("MobileApplication");
    expect(apps.map((a) => a.name)).toEqual(["WhenBoat", "Woodstock by WhenBoat"]);
    expect(apps[0]!.sameAs).toEqual(expect.arrayContaining([APP_STORE.whenboat, GOOGLE_PLAY.whenboat]));
    expect(apps[1]!.sameAs).toEqual(expect.arrayContaining([APP_STORE.woodstock, GOOGLE_PLAY.woodstock]));
    for (const a of apps) {
      expect(a).not.toHaveProperty("offers");
      expect(a).not.toHaveProperty("aggregateRating");
    }
  });

  it("is safe inside a script element", () => {
    expect(jsonLd({ x: "</script><b>" })).not.toContain("</");
    expect(JSON.parse(jsonLd({ x: "</script>" }))).toEqual({ x: "</script>" });
  });
});

describe("sitemap", () => {
  it("lists each page once, with its language copies", () => {
    const xml = sitemap([
      { loc: "https://whenboat.com/", alternates: [{ hreflang: "es", href: "https://whenboat.com/es" }] },
      { loc: "https://whenboat.com/privacy?a=1&b=2" },
    ]);
    expect(xml).toContain("<loc>https://whenboat.com/</loc>");
    expect(xml).toContain('<xhtml:link rel="alternate" hreflang="es" href="https://whenboat.com/es"/>');
    expect(xml).toContain("<loc>https://whenboat.com/privacy?a=1&amp;b=2</loc>");
  });

  it("is named in each site's robots.txt", () => {
    const robots = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
    expect(robots("../public/robots.txt")).toContain("Sitemap: https://whenboat.com/sitemap.xml");
    expect(robots("../../public/robots.txt")).toContain("Sitemap: https://whenboat.app/sitemap.xml");
  });
});

describe("icons", () => {
  it("favicon.ico holds the 16, 32 and 48 px boat", () => {
    const ico = readFileSync(new URL("../../public/favicon.ico", import.meta.url));
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(3);
    expect([0, 1, 2].map((i) => ico.readUInt8(6 + 16 * i))).toEqual([16, 32, 48]);
  });

  it("both manifests offer a maskable icon", () => {
    for (const p of ["../public/manifest.webmanifest", "../../public/manifest.webmanifest"]) {
      const m = JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8")) as { icons: { purpose?: string }[] };
      expect(m.icons.some((i) => i.purpose === "maskable")).toBe(true);
    }
  });
});
