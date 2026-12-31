// Directions to the terminal (docs/design/directions.md): the point, the
// link each map app opens, which app a tap opens, and the words. Pure: no
// clock, no network, no locale. Pinned by service/fixtures/directions/cases.json.

import { type Lang, tr } from "./i18n";

/** [latE6, lonE6]: integer microdegrees, as in the travel table. */
export type PointE6 = readonly [number, number];

/** A terminal's access points from the travel table (`terminals[slug]`), any layer missing or empty. */
export interface DirectionsLayers {
  walk?: readonly PointE6[];
  drive?: readonly PointE6[];
  bike?: readonly PointE6[];
}

export type DirectionsApp = "appleMaps" | "appleMapsWeb" | "googleMaps" | "waze" | "geo";
export type DirectionsMode = "walking" | "cycling" | "driving" | "transit";

export interface DirectionsLink {
  app: DirectionsApp;
  /** Null for `geo`: a pin carries no way of getting there. */
  mode: DirectionsMode | null;
  /** `37.795090,-122.279760`. */
  coordinate: string;
  /** Null for `appleMaps` (the apps open an MKMapItem). */
  url: string | null;
  /** The Apple Maps item's name; null for every other app. */
  name: string | null;
}

/**
 * The neutral mode for a stored `gettingThere` id; a leftover `auto` or anything unknown walks.
 * Flow: docs/flows/directions.md#turn-the-way-into-a-travel-mode
 */
export function directionsMode(gettingThere: string): DirectionsMode {
  if (gettingThere === "drive") return "driving";
  if (gettingThere === "bike") return "cycling";
  if (gettingThere === "other") return "transit";
  return "walking";
}

/**
 * The destination: the first point of the first non-empty layer, in the way's order. Null: no button.
 * Flow: docs/flows/directions.md#pick-the-gate
 */
export function directionsPoint(layers: DirectionsLayers | null, gettingThere: string): PointE6 | null {
  if (!layers) return null;
  const order: (keyof DirectionsLayers)[] =
    gettingThere === "drive"
      ? ["drive", "walk", "bike"]
      : gettingThere === "bike"
        ? ["bike", "walk", "drive"]
        : ["walk", "bike", "drive"];
  for (const key of order) {
    const first = layers[key]?.[0];
    if (first) return [first[0], first[1]];
  }
  return null;
}

const degrees = (e6: number): string => {
  const v = Math.trunc(e6);
  const a = Math.abs(v);
  const frac = String(a % 1_000_000).padStart(6, "0");
  return `${v < 0 ? "-" : ""}${Math.floor(a / 1_000_000)}.${frac}`;
};

/** `{lat},{lon}` with exactly six decimals and an ASCII point, from integer arithmetic. */
export function directionsCoordinate(latE6: number, lonE6: number): string {
  return `${degrees(latE6)},${degrees(lonE6)}`;
}

const UNRESERVED = /[A-Za-z0-9\-._~]/;

/** UTF-8 percent-encoding leaving only A–Z a–z 0–9 - . _ ~ (uppercase hex; a space is %20). */
export function percentEncode(s: string): string {
  let out = "";
  for (const byte of new TextEncoder().encode(s)) {
    const ch = String.fromCharCode(byte);
    out += byte < 0x80 && UNRESERVED.test(ch) ? ch : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return out;
}

const GOOGLE_MODE: Record<DirectionsMode, string> = {
  walking: "walking",
  cycling: "bicycling",
  driving: "driving",
  transit: "transit",
};

/**
 * What a tap opens in `app`, or null when the app can't route that way (Waze off Drive).
 * Flow: docs/flows/directions.md#build-the-link
 */
export function directionsLink(
  app: DirectionsApp,
  gettingThere: string,
  point: PointE6,
  name: string,
): DirectionsLink | null {
  const mode = directionsMode(gettingThere);
  const coordinate = directionsCoordinate(point[0], point[1]);
  const encoded = `${degrees(point[0])}%2C${degrees(point[1])}`;
  switch (app) {
    case "appleMaps":
      return { app, mode, coordinate, url: null, name };
    case "appleMapsWeb":
      return {
        app,
        mode,
        coordinate,
        url: `https://maps.apple.com/directions?destination=${encoded}&mode=${mode}`,
        name: null,
      };
    case "googleMaps":
      return {
        app,
        mode,
        coordinate,
        url: `https://www.google.com/maps/dir/?api=1&destination=${encoded}&travelmode=${GOOGLE_MODE[mode]}`,
        name: null,
      };
    case "waze":
      return mode === "driving"
        ? { app, mode, coordinate, url: `https://waze.com/ul?ll=${encoded}&navigate=yes`, name: null }
        : null;
    case "geo":
      return { app, mode: null, coordinate, url: `geo:0,0?q=${coordinate}(${percentEncode(name)})`, name: null };
  }
}

/** The web board's app: the rider's pick in `wb:prefs`, else Apple Maps on Apple devices and Google Maps elsewhere. */
export function webDirectionsApp(saved: string | null | undefined, userAgent: string): "appleMapsWeb" | "googleMaps" {
  if (saved === "appleMaps") return "appleMapsWeb";
  if (saved === "googleMaps") return "googleMaps";
  return /iPhone|iPad|iPod|Macintosh/.test(userAgent) ? "appleMapsWeb" : "googleMaps";
}

/** The app's name in `lang`; null for a `geo` pin (whatever map app the system picks). */
export function directionsAppName(app: DirectionsApp, lang: Lang = "en"): string | null {
  switch (app) {
    case "appleMaps":
    case "appleMapsWeb":
      return tr(lang, "directions.app.appleMaps");
    case "googleMaps":
      return tr(lang, "directions.app.googleMaps");
    case "waze":
      return tr(lang, "directions.app.waze");
    case "geo":
      return null;
  }
}

/**
 * The button's accessibility label and hint: `Directions to {terminal}`, `Opens {app}` or `Choose a map app`.
 * Not called by the app: its link says that it opens a new tab (directions-ui.ts).
 */
export function directionsWords(
  terminalName: string,
  app: DirectionsApp | null,
  lang: Lang = "en",
): { label: string; hint: string } {
  const appName = app ? directionsAppName(app, lang) : null;
  return {
    label: tr(lang, "directions.label", { terminal: terminalName }),
    hint: appName ? tr(lang, "directions.hint.opens", { app: appName }) : tr(lang, "directions.hint.choose"),
  };
}

/**
 * Whether the main screen leaves the directions button out although the
 * table has FROM (directions/cases.json `hidden`; docs/design/directions.md
 * "When there's no button"): the fix is fresh, it gave no band to FROM in the
 * way the answer uses, and that way is walk, bike or drive (an unknown id is
 * walk). Nothing then says the rider can get there that way from here. Bus or
 * another way keeps the button: it never has an estimate.
 * Flow: docs/flows/directions.md#hide-it-when-theres-no-way
 */
export function directionsHidden(gettingThere: string, location: string, hereBand: boolean): boolean {
  const way = gettingThere === "bike" || gettingThere === "drive" || gettingThere === "other" ? gettingThere : "walk";
  return location === "fresh" && !hereBand && way !== "other";
}
