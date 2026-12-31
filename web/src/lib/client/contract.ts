// The API's response shapes that the engine types don't already cover.
// They come from service/contracts/openapi.yaml (DayFile and RealtimeDoc live in engine/board.ts).
// Rules: docs/api.md.

import type { ISODate, ScheduleOperator } from "../engine/types";

export interface Coverage {
  start: ISODate;
  end: ISODate; // exclusive
}

export interface Operator {
  id: string;
  name: string;
  url: string;
  attribution: string;
  license?: { name: string; url: string } | null;
}

export interface Manifest {
  apiVersion: number;
  region: string;
  name: string;
  timeZone: string;
  schedule: {
    version: string;
    synthetic: boolean;
    source: { id: string; name: string; feedVersion: string | null; url: string | null };
    coverage: Coverage | null;
    publishedAt?: string;
    /** Each operator's own range, with several operators or carried-forward dates. */
    operators?: ScheduleOperator[];
  };
  realtime: {
    supported: boolean;
    status: "none" | "fresh" | "stale" | "unavailable";
    observedAt: string | null;
    pollSeconds?: number;
  };
  operators: Operator[];
  /** `alerts` is absent on servers that predate advisories (use the default path then), `parking` and `busy` where they aren't served. */
  links: {
    terminals: string;
    day: string;
    realtime: string;
    trips?: string;
    alerts?: string;
    parking?: string;
    busy?: string;
  };
}

/** GET /v1/regions/{region}/alerts. Items are validated one by one by the engine (advisory.ts). */
export interface AlertsDoc {
  apiVersion: number;
  region: string;
  observedAt: string | null;
  alerts: unknown[];
  /** Checked by the engine (suspension.ts). Absent from older servers. */
  suspensions?: unknown;
}

export interface Terminal {
  id: string;
  name: string;
  shortName: string;
  operator?: string;
  /** Every operator serving the terminal (multi-operator versions). */
  operators?: string[];
  url?: string | null;
  wheelchairBoarding?: boolean | null;
  destinations?: string[];
}

export interface TerminalCatalog {
  apiVersion: number;
  region: string;
  scheduleVersion: string;
  terminals: Terminal[];
  retired: { id: string; replacedBy: string | null }[];
}

export interface TelemetryBatch {
  schema: 1;
  platform: "web";
  appVersion: string;
  events: { type: "route"; region: string; from: string; to: string; source?: "commute" | "browse" | "reminder" }[];
}

/**
 * Where the live delays and cancellations are: `links.trips`, for clients
 * that show their 511.org credit, else `links.realtime`; null without any.
 */
export const realtimeLink = (m: Manifest): string | null =>
  m.links.trips ?? (m.realtime.supported ? m.links.realtime : null);
