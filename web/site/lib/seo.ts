// Writes what search engines and link previews read about whenboat.com: the author,
// the social card and the home page's structured data (schema.org JSON-LD).
// Rules: docs/marketing/site.md, "Search and link previews".
import domains from "../../src/data/domains.json";
import { AUTHOR } from "../../src/lib/author";
import { APP_STORE, GOOGLE_PLAY } from "./stores";

const person = { "@type": "Person", "@id": `${AUTHOR.url}/#person`, name: AUTHOR.name, url: AUTHOR.url };

/**
 * The home page's JSON-LD: the site, its author, and the two apps with their
 * store listings and the web board. Names and URLs only: no prices, ratings
 * or claims the listings don't make.
 */
export function homeStructuredData(o: { url: string; inLanguage: string; description: string }) {
  const app = (name: string, url: string, sameAs: string[], operatingSystem: string) => ({
    "@type": "MobileApplication",
    name,
    url,
    sameAs,
    operatingSystem,
    applicationCategory: "TravelApplication",
    author: { "@id": person["@id"] },
  });
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${domains.site}/#website`,
        url: o.url,
        name: "WhenBoat",
        inLanguage: o.inLanguage,
        description: o.description,
        author: { "@id": person["@id"] },
      },
      person,
      app(
        "WhenBoat",
        domains.site,
        [APP_STORE.whenboat, GOOGLE_PLAY.whenboat, domains.board],
        "iOS, iPadOS, macOS, watchOS, Android",
      ),
      app(
        "Woodstock by WhenBoat",
        `${domains.site}/#woodstock`,
        [APP_STORE.woodstock, GOOGLE_PLAY.woodstock],
        "iOS, iPadOS, Android",
      ),
      {
        "@type": "WebApplication",
        name: "WhenBoat departure board",
        url: domains.board,
        browserRequirements: "Requires JavaScript",
        applicationCategory: "TravelApplication",
        operatingSystem: "Any",
        author: { "@id": person["@id"] },
      },
    ],
  };
}

/** JSON for a `<script type="application/ld+json">`, safe inside HTML. */
export const jsonLd = (data: unknown) => JSON.stringify(data).replace(/</g, "\\u003c");
