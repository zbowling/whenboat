// Build flags for whenboat.com (set in astro.site.config.mjs from the
// environment at build time).
declare const __WB_SHOW_OSS__: boolean;
declare const __WB_SOURCE_URL__: string;

/**
 * SHOW_OSS=true renders the "Open source" block and a footer "Source code"
 * link to SOURCE_URL. Off by default: LICENSE is all rights reserved until
 * the owner publishes the code under an open-source license.
 */
export const SHOW_OSS: boolean = __WB_SHOW_OSS__;
export const SOURCE_URL: string = __WB_SOURCE_URL__;
