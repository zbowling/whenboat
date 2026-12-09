// The board's directions link (docs/design/directions.md, "Web board"): one
// quiet glyph that opens Apple Maps or Google Maps with a route preview to
// the FROM terminal, in the rider's way of getting there. Everything here is
// the engine's (directions.ts): the point, the link, the app and the words.
// The page reads the user agent itself; nothing is sent or stored, except
// the rider's own pick in Settings (`directionsApp` in `wb:prefs`).

import {
  directionsAppName,
  directionsLink,
  directionsPoint,
  type DirectionsLayers,
  webDirectionsApp,
} from "../engine/directions";
import { type Lang, tr } from "../engine/i18n";
import type { TravelTable } from "../engine/travel";

/** What Settings stores: the rider's pick, or nothing (Automatic). */
export type WebDirectionsChoice = "appleMaps" | "googleMaps";

export const isDirectionsChoice = (x: unknown): x is WebDirectionsChoice => x === "appleMaps" || x === "googleMaps";

/** `noopener` (no `window.opener`) and `noreferrer` (whenboat.app is never sent as a Referer). */
export const DIRECTIONS_REL = "noopener noreferrer";

/** The link as the board draws it. */
export interface DirectionsTarget {
  app: "appleMapsWeb" | "googleMaps";
  href: string;
  target: "_blank";
  rel: typeof DIRECTIONS_REL;
  /** `aria-label`: `Directions to {terminal}`. */
  label: string;
  /** The visually hidden hint: `Opens {app} in a new tab`. */
  hint: string;
}

/**
 * A terminal's access points from the travel table: the slug's own entry
 * (never a `slug@source` one), each layer's `pointsE6`. Null: none.
 */
export function directionsLayers(table: TravelTable | null | undefined, terminal: string): DirectionsLayers | null {
  const t = table && Object.hasOwn(table.terminals, terminal) ? table.terminals[terminal] : undefined;
  if (!t) return null;
  return { walk: t.walk.pointsE6, drive: t.drive.pointsE6, bike: t.bike?.pointsE6 };
}

/**
 * The link for the FROM terminal, or null (no button): no table yet, or a
 * terminal the table doesn't hold. `name` is the terminal's full name.
 */
export function directionsTarget(o: {
  table: TravelTable | null | undefined;
  from: string;
  name: string;
  /** The way of getting to FROM, as the mode row shows it (main.ts `settingFor`; an id this build doesn't know walks). */
  gettingThere: string;
  saved: WebDirectionsChoice | null | undefined;
  userAgent: string;
  lang: Lang;
}): DirectionsTarget | null {
  const point = directionsPoint(directionsLayers(o.table, o.from), o.gettingThere);
  if (!point) return null;
  const app = webDirectionsApp(o.saved, o.userAgent);
  const link = directionsLink(app, o.gettingThere, point, o.name);
  if (!link?.url) return null;
  return {
    app,
    href: link.url,
    target: "_blank",
    rel: DIRECTIONS_REL,
    label: tr(o.lang, "directions.label", { terminal: o.name }),
    hint: tr(o.lang, "directions.hint.opensNewTab", { app: directionsAppName(app, o.lang) ?? "" }),
  };
}

/** Settings' `Automatic ({app})`: the app Automatic opens in this browser. */
export const automaticDirectionsApp = (userAgent: string, lang: Lang): string =>
  directionsAppName(webDirectionsApp(null, userAgent), lang) ?? "";
