// Build-time configuration shared by pages and the board script.
import { version } from "../../package.json";
import { apiBase, devApiBase, site } from "../data/domains.json";

export const REGION = "sfbay";

/**
 * WhenBoat public API base, from PUBLIC_API_BASE at build time; otherwise
 * https://api.whenboat.com in production builds and the local service in
 * `astro dev`. No trailing slash.
 */
const configured = import.meta.env.PUBLIC_API_BASE?.trim() ?? "";
const fallbackBase = import.meta.env.PROD ? apiBase : devApiBase;
export const API_BASE: string = (configured === "" ? fallbackBase : configured).replace(/\/+$/, "");

/**
 * Where the privacy, terms, licenses and support pages live: whenboat.com
 * (domains.json `site`, the marketing site) in production builds, this
 * build's own copies in `astro dev`. PUBLIC_LEGAL_BASE overrides it. The
 * board itself is whenboat.app (domains.json `board`).
 */
const legalConfigured = import.meta.env.PUBLIC_LEGAL_BASE?.trim() ?? "";
export const LEGAL_BASE: string = (
  legalConfigured === "" ? (import.meta.env.PROD ? site : "") : legalConfigured
).replace(/\/+$/, "");

/** The pages the marketing site hosts; the board links there in production. */
export const LEGAL_PAGES = ["/privacy", "/terms", "/licenses", "/support"] as const;
export type LegalPage = (typeof LEGAL_PAGES)[number];
export const legalUrl = (page: LegalPage): string => `${LEGAL_BASE}${page}`;

/** Sent as `appVersion` with telemetry. */
export const APP_VERSION: string = version;

/** Used only when neither the live manifest nor a terminal names an operator page. */
export const OPERATOR_FALLBACK = {
  name: "San Francisco Bay Ferry",
  url: "https://sanfranciscobayferry.com",
} as const;

/**
 * The operator's attribution before any manifest is known: the same words
 * the service's manifest uses (service/src/regions/sfbay.ts), so the board
 * never words it two ways.
 */
export const OPERATOR_ATTRIBUTION = "Timetable data from San Francisco Bay Ferry.";
