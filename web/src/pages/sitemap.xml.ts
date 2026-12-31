// Writes /sitemap.xml with the board's own indexed pages. Its legal and support pages
// are whenboat.com's (their canonical is there), so they are in that site's
// sitemap instead. robots.txt points here.
// Rules: docs/platforms/web.md, "Pages".
import type { APIRoute } from "astro";
import domains from "../data/domains.json";
import { sitemap } from "../lib/build/sitemap";

export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL(domains.board);
  return new Response(sitemap(["/", "/apps"].map((p) => ({ loc: new URL(p, base).href }))), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
