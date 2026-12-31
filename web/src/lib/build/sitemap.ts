// Writes a sitemap for either site (src/pages/sitemap.xml.ts, site/pages/sitemap.xml.ts).
// Rules: docs/marketing/site.md, "Search and link previews".

export interface SitemapEntry {
  loc: string;
  /** The page's copies in other languages, itself included. */
  alternates?: { hreflang: string; href: string }[];
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** A sitemaps.org urlset, with hreflang alternates where a page has them. */
export function sitemap(entries: SitemapEntry[]): string {
  const urls = entries.map((e) => {
    const alts = (e.alternates ?? []).map(
      (a) => `\n    <xhtml:link rel="alternate" hreflang="${esc(a.hreflang)}" href="${esc(a.href)}"/>`,
    );
    return `  <url>\n    <loc>${esc(e.loc)}</loc>${alts.join("")}\n  </url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls.join("\n")}
</urlset>
`;
}
