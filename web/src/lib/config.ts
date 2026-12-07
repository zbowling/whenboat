// Build-time configuration shared by pages and the board script.
import { version } from "../../package.json";
import { apiBase, devApiBase, site } from "../data/domains.json";
import type { ConnectionRule } from "./engine/connections";

export const REGION = "sfbay";

/**
 * Shuttle-to-ferry connection rules (docs/domain/connections.md), with the
 * spec's v1 defaults: towards Oakland only (towards Alameda is off, Q5),
 * T 7 and M 25, San Francisco and South San Francisco. The spec publishes
 * these six fields in the terminal catalog (`connections`, Build order step
 * 3), which isn't built yet; until it is, the board's full timetable uses
 * this copy, and `test/timetable-connections.test.ts` keeps it equal to the
 * fixtures' `config` (service/fixtures/connections/cases.json).
 */
export const CONNECTION_RULES: readonly ConnectionRule[] = [
  {
    kind: "toFerry",
    shown: { from: "alameda-bohol-circle", to: "jack-london-water-shuttle" },
    hub: "oakland",
    ferryTerminals: ["sf-ferry-building", "south-san-francisco"],
    transferMinutes: 7,
    maxWaitMinutes: 25,
  },
];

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

/** Shown in Settings → About (and sent as `appVersion` with route counts, when a build has them). */
export const APP_VERSION: string = version;

/**
 * The build-time flag for anonymous route counts (`POST /v1/telemetry`,
 * docs/privacy/telemetry.md). **Off in v1** (owner decision 2026-12-06: "No
 * telemetry in v1; opt-in later"). While it is false the board sends no
 * count and keeps no once-a-day log (it removes one an earlier build left),
 * and Settings has no switch or copy about route counts, whatever the stored
 * preferences say. A later version may turn it on, as opt-in only: off until
 * the rider turns it on (`Prefs.telemetry`, false by default), never while the
 * browser sends Global Privacy Control, and only after the privacy policy says
 * so.
 */
export const TELEMETRY_AVAILABLE = false as boolean;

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
