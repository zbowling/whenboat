// Writes /sitemap.xml with every indexed page of whenboat.com. The home page lists its
// copies in each language (hreflang, as its head does); the legal, support
// and AI-assistant pages are English only. robots.txt points here.
// Rules: docs/marketing/site.md, "Search and link previews".
import type { APIRoute } from "astro";
import { LEGAL_PAGES } from "../../src/lib/config";
import { LANGS, LOCALES, pathIn } from "../i18n/locales";
import { sitemap } from "../../src/lib/build/sitemap";
import { ASSISTANTS_PAGE } from "../lib/assistants";

export const GET: APIRoute = ({ site }) => {
  const base = site ?? new URL("https://whenboat.com");
  const homes = LANGS.map((lang) => ({ hreflang: LOCALES[lang].tag, href: new URL(pathIn(lang, "/"), base).href }));
  const alternates = [...homes, { hreflang: "x-default", href: new URL("/", base).href }];
  const legal = [...LEGAL_PAGES, ASSISTANTS_PAGE].map((p) => ({ loc: new URL(p, base).href }));
  return new Response(sitemap([...homes.map((h) => ({ loc: h.href, alternates })), ...legal]), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
