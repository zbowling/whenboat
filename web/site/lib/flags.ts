// Build flags for whenboat.com (set in astro.site.config.mjs from the
// environment at build time).
// Rules: docs/marketing/site.md, "Flags and hosting".
declare const __WB_SHOW_OSS__: boolean;
declare const __WB_SOURCE_URL__: string;

/**
 * The "Open source" block and the footer's "Source code" link to SOURCE_URL,
 * the public repository. On by default; SHOW_OSS=false hides them.
 */
export const SHOW_OSS: boolean = __WB_SHOW_OSS__;
export const SOURCE_URL: string = __WB_SOURCE_URL__;
