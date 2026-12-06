/// <reference types="astro/client" />

interface ImportMetaEnv {
  /** Origin (+ optional path) of the WhenBoat public API, e.g. https://api.whenboat.example. Build-time. */
  readonly PUBLIC_API_BASE?: string;
  /** Canonical site URL, used for absolute links. Build-time. */
  readonly PUBLIC_SITE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
