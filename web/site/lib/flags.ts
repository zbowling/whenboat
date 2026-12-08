// Build flags for whenboat.com (set in astro.site.config.mjs from the
// environment at build time).
declare const __WB_SHOW_OSS__: boolean;
declare const __WB_SOURCE_URL__: string;
declare const __WB_SHOW_PLAY__: boolean;

/**
 * SHOW_OSS=true renders the "Open source" block and a footer "Source code"
 * link to SOURCE_URL. Off by default: the code is Apache-2.0, but the
 * repository stays private until the owner publishes it
 * (docs/release/open-source.md).
 */
export const SHOW_OSS: boolean = __WB_SHOW_OSS__;
export const SOURCE_URL: string = __WB_SOURCE_URL__;

/**
 * SHOW_PLAY=true links both apps' Google Play listings (lib/stores.ts). Off by
 * default: until Google approves them the listings answer 404, so Android
 * reads "coming soon to Google Play" with no link. Flip it, rebuild and
 * redeploy once both are live (docs/marketing/site.md, "Flags and hosting").
 */
export const SHOW_PLAY: boolean = __WB_SHOW_PLAY__;
