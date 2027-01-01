// The terminal picker's map (docs/flows/terminal-picker.md): a dot and a name
// for each ferry terminal, lines where the ferries go, and the rider's own dot,
// which is only ever drawn here. Loaded only when the sheet opens.

import * as maplibregl from "maplibre-gl";
import {
  type LatLon,
  PICKER_APART,
  type PickerArea,
  PICKER_AREAS,
  pickerGroups,
  pickerLabels,
  pickerLane,
} from "../engine/picker";
import { loadBasemapStyle, prepareBasemap } from "./basemap";
import { h, setText } from "./dom";
import { isDark } from "./theme";

export interface TerminalDot {
  id: string;
  lat: number;
  lon: number;
  short: string;
  /** A ferry goes there from FROM; always when FROM is being chosen. */
  reached: boolean;
}

export interface TerminalMapView {
  /** The ones to name first come first. */
  dots: readonly TerminalDot[];
  selected: string | null;
  /** FROM, while TO is being chosen. */
  from: string | null;
  /** The pairs to draw a line for. */
  lines: readonly (readonly [string, string])[];
  you: { lat: number; lon: number } | null;
}

export interface TerminalMap {
  draw(v: TerminalMapView): void;
  /** Shows these terminals, and the rider with `you`. */
  show(ids: readonly string[], you: boolean, moves: boolean): void;
  remove(): void;
}

interface Labels {
  you: string;
  two: (names: [string, string]) => string;
  area: (area: PickerArea) => string;
}

const LOAD_TIMEOUT_MS = 20_000;
/** Docks this close in degrees share one dot: no zoom takes them apart. */
const SAME_PLACE = 0.0005;
const NEAREST_ZOOM = 14;
/** From here in, the streets have names and the rider's dot has its label. */
const CLOSE_ZOOM = 12;
const DOT = 10;
const LABEL_H = 22;
const LABEL_PAD = 14;
const LINES = "terminal-lines";

const COLORS = {
  light: {
    water: "#c9def7",
    land: "#f6f8fb",
    green: "#dcebdf",
    block: "#e9edf3",
    road: "#ffffff",
    casing: "#dfe5ee",
    name: "#5b6b82",
  },
  dark: {
    water: "#0c2746",
    land: "#1a2c42",
    green: "#1b3a3c",
    block: "#203349",
    road: "#33475f",
    casing: "#1a2c42",
    name: "#93a6c0",
  },
};

/** The basemap in quiet colors: land and water, with no names of its own until the streets show. */
function quiet(style: maplibregl.StyleSpecification): maplibregl.StyleSpecification {
  const c = COLORS[isDark() ? "dark" : "light"];
  const layers = style.layers
    .filter((l) => !/^(boundaries|water_|buildings)/.test(l.id))
    .map((l): maplibregl.LayerSpecification => {
      if (l.type === "symbol")
        return {
          ...l,
          minzoom: Math.max(l.minzoom ?? 0, CLOSE_ZOOM + 1),
          paint: { ...l.paint, "text-color": c.name, "text-halo-color": c.land },
        };
      if (l.type === "background") return { ...l, paint: { "background-color": c.water } };
      if (l.type === "line")
        return { ...l, paint: { ...l.paint, "line-color": l.id.includes("casing") ? c.casing : c.road } };
      if (l.type !== "fill") return l;
      const color =
        l.id === "water"
          ? c.water
          : l.id === "earth"
            ? c.land
            : /park|green|landcover|zoo|beach/.test(l.id)
              ? c.green
              : c.block;
      return { ...l, paint: { ...l.paint, "fill-color": color } };
    });
  return { ...style, layers };
}

const apart = (a: TerminalDot, b: TerminalDot) => Math.max(Math.abs(a.lat - b.lat), Math.abs(a.lon - b.lon));

const areaOf = (id: string): PickerArea =>
  (Object.entries(PICKER_AREAS) as [PickerArea, readonly string[]][]).find(([, ids]) => ids.includes(id))?.[0] ??
  "more";

/** Throws when the browser can't draw maps; `failed` says the land couldn't be loaded. */
export function createTerminalMap(o: {
  host: HTMLElement;
  dots: HTMLElement;
  apiBase: string;
  labels: Labels;
  /** The terminals at the dot that was tapped. */
  onTap: (ids: string[]) => void;
  /** A dot of many places was tapped: the map goes to them. */
  onCloser: () => void;
  failed: () => void;
}): TerminalMap {
  prepareBasemap();
  const gone = new AbortController();
  const water = COLORS[isDark() ? "dark" : "light"].water;
  // The dots stand on open water until the land has loaded.
  const map = new maplibregl.Map({
    container: o.host,
    style: {
      version: 8,
      sources: {},
      layers: [{ id: "background", type: "background", paint: { "background-color": water } }],
    },
    center: [-122.35, 37.85],
    zoom: 9,
    minZoom: 8,
    maxZoom: 16,
    attributionControl: { compact: false },
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    keyboard: false,
  });
  map.touchZoomRotate.disableRotation();
  map.getCanvas().tabIndex = -1;

  let view: TerminalMapView = { dots: [], selected: null, from: null, lines: [], you: null };
  const at = (id: string) => view.dots.find((d) => d.id === id);

  const ruler = document.createElement("canvas").getContext("2d");
  const widths = new Map<string, number>();
  const width = (text: string) => {
    let w = widths.get(text);
    if (w === undefined) {
      if (ruler) ruler.font = `600 13px ${getComputedStyle(o.dots).fontFamily}`;
      w = (ruler?.measureText(text).width ?? text.length * 7) + LABEL_PAD;
      widths.set(text, w);
    }
    return w;
  };

  const marks = new Map<string, HTMLElement>();
  const youEl = h("div", { class: "terminal-you" }, h("span", {}, o.labels.you));

  /** Every dot and name in its place: on each frame the map moves. */
  function place() {
    const { clientWidth, clientHeight } = o.host;
    // One per place, before the distance on screen is looked at.
    const places: TerminalDot[][] = [];
    for (const d of view.dots) {
      const same = places.find(([first]) => first && apart(first, d) < SAME_PLACE);
      if (same) same.push(d);
      else places.push([d]);
    }
    const on = (d: { lat: number; lon: number }) => map.project([d.lon, d.lat]);
    const grouped = (some: TerminalDot[][]) =>
      pickerGroups(some.flatMap(([d]) => (d ? [{ id: d.id, ...xy(on(d)) }] : [])));
    // A terminal no ferry goes to never joins one that can be picked, and gives way to it.
    const open = (ds: TerminalDot[]) => ds.some((d) => d.reached || d.id === view.from || d.id === view.selected);
    const picks = grouped(places.filter(open));
    const groups = [
      ...picks,
      ...grouped(places.filter((p) => !open(p))).filter(
        (g) => !picks.some((p) => Math.hypot(p.x - g.x, p.y - g.y) < PICKER_APART),
      ),
    ];
    const drawn = groups.map((g) => {
      const here = places.filter(([d]) => d && g.ids.includes(d.id));
      const leads = here.flatMap(([d]) => (d ? [d] : []));
      const [a, b] = leads;
      const first = a?.short ?? "";
      const names =
        leads.length < 2
          ? [first]
          : leads.length === 2 && b
            ? [o.labels.two([first, b.short]), first]
            : [o.labels.area(areaOf(g.ids[0] ?? "")), first];
      return { ...g, all: here.flat(), many: leads.length > 1, names };
    });
    const size = { dot: DOT, gap: 3, width: clientWidth, height: clientHeight };
    // Names keep off the rider's dot too: it comes last, with no name of its own to place.
    const rider = view.you ? [{ ...xy(on(view.you)), w: 0, h: 0 }] : [];
    const long = pickerLabels(
      [...drawn.map((g) => ({ x: g.x, y: g.y, w: width(g.names[0] ?? ""), h: LABEL_H })), ...rider],
      size,
    );
    const sides = drawn.map((_, i) => ({ side: long[i] ?? null, name: 0 }));
    // A joined dot whose long name has no room goes by its first terminal's.
    if (drawn.some((g, i) => g.many && !long[i])) {
      const mixed = pickerLabels(
        [
          ...drawn.map((g, i) => ({
            x: g.x,
            y: g.y,
            w: width((g.many && !long[i] ? g.names[1] : g.names[0]) ?? ""),
            h: LABEL_H,
          })),
          ...rider,
        ],
        size,
      );
      for (const [i, s] of sides.entries()) {
        s.side = mixed[i] ?? null;
        s.name = drawn[i]?.many && !long[i] ? 1 : 0;
      }
    }
    const kept = new Set<string>();
    for (const [i, g] of drawn.entries()) {
      const key = g.ids.join("|");
      kept.add(key);
      let el = marks.get(key);
      if (!el) {
        el = h("button", { type: "button", class: "terminal-dot", tabindex: "-1" }, h("i"), h("span"));
        marks.set(key, el);
        o.dots.append(el);
      }
      const ids = g.all.map((d) => d.id);
      el.dataset.ids = ids.join(" ");
      const is = (id: string | null) => id !== null && ids.includes(id);
      el.classList.toggle("many", g.many);
      el.classList.toggle("on", !g.many && is(view.selected));
      el.classList.toggle("from", !g.many && is(view.from) && !is(view.selected));
      const out = !open(g.all);
      el.classList.toggle("out", out);
      el.style.transform = `translate(${g.x}px, ${g.y}px)`;
      const [dot, label] = el.children as unknown as [HTMLElement, HTMLElement];
      setText(dot, g.many && !out ? String(g.all.length) : "");
      const s = sides[i];
      setText(label, s?.side ? (g.names[s.name] ?? "") : "");
      label.dataset.side = s?.side ?? "";
    }
    for (const [key, el] of marks)
      if (!kept.has(key)) {
        el.remove();
        marks.delete(key);
      }
    if (view.you) {
      const { x, y } = on(view.you);
      youEl.style.transform = `translate(${x}px, ${y}px)`;
      youEl.classList.toggle("far", map.getZoom() < CLOSE_ZOOM);
      if (!youEl.isConnected) o.dots.append(youEl);
    } else youEl.remove();
  }
  const xy = ({ x, y }: { x: number; y: number }) => ({ x, y });

  function lines() {
    const src = map.getSource<maplibregl.GeoJSONSource>(LINES);
    if (!src) return;
    const seen = new Set<string>();
    void src.setData({
      type: "FeatureCollection",
      features: view.lines.flatMap(([a, b]) => {
        const [from, to] = [at(a), at(b)];
        const key = [a, b].sort().join("|");
        if (!from || !to || seen.has(key)) return [];
        seen.add(key);
        const way: LatLon[] = [[from.lat, from.lon], ...pickerLane(a, b), [to.lat, to.lon]];
        return [
          {
            type: "Feature" as const,
            properties: {},
            geometry: { type: "LineString" as const, coordinates: way.map(([lat, lon]) => [lon, lat]) },
          },
        ];
      }),
    });
  }

  map.on("style.load", () => {
    map.addSource(LINES, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    map.addLayer({
      id: LINES,
      type: "line",
      source: LINES,
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": getComputedStyle(o.dots).getPropertyValue("--blue").trim(),
        "line-width": 2.5,
        "line-dasharray": [2, 2.4],
      },
    });
    lines();
  });
  map.on("move", place);
  map.on("resize", place);
  // The credit's links stay out of the keyboard's way, as all of the map does. It is drawn again with each source.
  const unlink = () => {
    for (const a of o.host.querySelectorAll("a")) a.tabIndex = -1;
  };
  map.on("styledata", unlink);
  map.on("sourcedata", unlink);
  // The basemap's own file didn't load; a tile of it may fail without that.
  map.on("error", (e) => {
    if ("sourceId" in e && !("tile" in e) && !gone.signal.aborted) o.failed();
  });

  const noFocus = (e: Event) => {
    // The list keeps the focus: the map is hidden from assistive tech.
    e.preventDefault();
  };
  const tapped = (e: Event) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".terminal-dot");
    const ids = el?.dataset.ids?.split(" ") ?? [];
    if (!el || !ids.length) return;
    if (el.classList.contains("many")) {
      show(ids, false, true);
      o.onCloser();
    } else o.onTap(ids);
  };
  o.dots.addEventListener("mousedown", noFocus);
  o.dots.addEventListener("click", tapped);

  void loadBasemapStyle(o.apiBase, AbortSignal.any([gone.signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)])).then(
    (style) => {
      // Whole, not as a change to the first style, which would add no land.
      if (!gone.signal.aborted) map.setStyle(quiet(style), { diff: false });
    },
    () => {
      if (!gone.signal.aborted) o.failed();
    },
  );

  function show(ids: readonly string[], you: boolean, moves: boolean) {
    const box = new maplibregl.LngLatBounds();
    for (const id of ids) {
      const d = at(id);
      if (d) box.extend([d.lon, d.lat]);
    }
    if (you && view.you) box.extend([view.you.lon, view.you.lat]);
    if (box.isEmpty()) return;
    const room = Math.min(o.host.clientWidth, o.host.clientHeight);
    map.fitBounds(box, {
      // Less for the whole Bay, which is taller than the map is.
      padding: Math.min(ids.length > 9 ? 26 : 52, room / 5),
      maxZoom: NEAREST_ZOOM,
      animate: moves && !matchMedia("(prefers-reduced-motion: reduce)").matches,
      duration: 420,
    });
    place();
  }

  return {
    draw(v) {
      view = v;
      lines();
      place();
    },
    show,
    remove() {
      gone.abort();
      o.dots.removeEventListener("mousedown", noFocus);
      o.dots.removeEventListener("click", tapped);
      o.dots.replaceChildren();
      map.remove();
    },
  };
}
