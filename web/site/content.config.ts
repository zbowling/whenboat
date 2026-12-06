// The legal and support pages are one source of truth: the board's Markdown
// in src/pages (whenboat.app/privacy, …). whenboat.com renders the same files
// through this collection, so neither site keeps a copy. Loading them here,
// rather than importing the .md modules, keeps the board's Legal layout (and
// its CSS) out of this build.
import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const legal = defineCollection({
  loader: glob({ pattern: ["privacy.md", "terms.md", "licenses.md", "support.md"], base: "./src/pages" }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    lastUpdated: z.string().optional(),
    // The board's own page layout; not used on whenboat.com.
    layout: z.string().optional(),
  }),
});

export const collections = { legal };
