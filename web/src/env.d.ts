/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Origin (+ optional path) of the WhenBoat public API. Build-time; defaults to https://api.whenboat.com in production builds and http://localhost:8787 in `astro dev`. */
  readonly PUBLIC_API_BASE?: string;
  /** The board's canonical URL (this build). Build-time; defaults to https://whenboat.app. */
  readonly PUBLIC_SITE_URL?: string;
  /** Where the legal and support pages live. Build-time; defaults to https://whenboat.com in production builds and this build's own pages in `astro dev`. */
  readonly PUBLIC_LEGAL_BASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
