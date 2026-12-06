// Build-time configuration shared by pages and the board script.
import { version } from "../../package.json";

export const REGION = "sfbay";

/** WhenBoat public API base, from PUBLIC_API_BASE at build time. No trailing slash. */
const configured = import.meta.env.PUBLIC_API_BASE?.trim() ?? "";
export const API_BASE: string = (configured === "" ? "http://localhost:8787" : configured).replace(/\/+$/, "");

/** Sent as `appVersion` with telemetry. */
export const APP_VERSION: string = version;

/** Used only when neither the live manifest nor a terminal names an operator page. */
export const OPERATOR_FALLBACK = {
  name: "San Francisco Bay Ferry",
  url: "https://sanfranciscobayferry.com",
} as const;
