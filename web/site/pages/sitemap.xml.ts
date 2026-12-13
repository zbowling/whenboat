// /sitemap.xml: every indexed page of whenboat.com. The home page lists its
// copies in each language (hreflang, as its head does); the legal and support
// pages are English only. robots.txt points here.
import type { APIRoute } from "astro";
import { getCollection } from "astro:content";
import { LANGS, LOCALES, pathIn } from "../i18n/locales";
import { sitemap } from "../../src/lib/build/sitemap";

export const GET: APIRoute = async ({ site }) => {
  const base = site ?? new URL("https://whenboat.com");
  const homes = LANGS.map((lang) => ({ hreflang: LOCALES[lang].tag, href: new URL(pathIn(lang, "/"), base).href }));
  const alternates = [...homes, { hreflang: "x-default", href: new URL("/", base).href }];
  const legal = (await getCollection("legal")).map((page) => ({ loc: new URL(`/${page.id}`, base).href }));
  return new Response(sitemap([...homes.map((h) => ({ loc: h.href, alternates })), ...legal]), {
    headers: { "Content-Type": "application/xml; charset=utf-8" },
  });
};
