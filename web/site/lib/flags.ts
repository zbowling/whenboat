// Build flags for whenboat.com (set in astro.site.config.mjs from the
// environment at build time).
declare const __WB_SHOW_OSS__: boolean;
declare const __WB_SOURCE_URL__: string;

/**
 * SHOW_OSS=true renders the "Open source" block and a footer "Source code"
 * link to SOURCE_URL. Off by default: the code is Apache-2.0, but the
 * repository stays private until the owner publishes it
 * (docs/release/open-source.md).
 */
export const SHOW_OSS: boolean = __WB_SHOW_OSS__;
export const SOURCE_URL: string = __WB_SOURCE_URL__;
