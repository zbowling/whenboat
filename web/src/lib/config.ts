// Build-time configuration shared by pages and the board script.
import { version } from "../../package.json";
import { apiBase, devApiBase } from "../data/domains.json";

export const REGION = "sfbay";

/**
 * WhenBoat public API base, from PUBLIC_API_BASE at build time; otherwise
 * https://api.whenboat.com in production builds and the local service in
 * `astro dev`. No trailing slash.
 */
const configured = import.meta.env.PUBLIC_API_BASE?.trim() ?? "";
const fallbackBase = import.meta.env.PROD ? apiBase : devApiBase;
export const API_BASE: string = (configured === "" ? fallbackBase : configured).replace(/\/+$/, "");

/** Sent as `appVersion` with telemetry. */
export const APP_VERSION: string = version;

/** Used only when neither the live manifest nor a terminal names an operator page. */
export const OPERATOR_FALLBACK = {
  name: "San Francisco Bay Ferry",
  url: "https://sanfranciscobayferry.com",
} as const;
