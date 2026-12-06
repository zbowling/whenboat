/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Origin (+ optional path) of the WhenBoat public API. Build-time; defaults to https://api.whenboat.com in production builds and http://localhost:8787 in `astro dev`. */
  readonly PUBLIC_API_BASE?: string;
  /** Canonical site URL, used for absolute links. Build-time; defaults to https://whenboat.com. */
  readonly PUBLIC_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
