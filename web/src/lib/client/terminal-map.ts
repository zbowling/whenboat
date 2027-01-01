// The terminal picker's map (docs/flows/terminal-picker.md): a dot and a name
// for each ferry terminal, lines where the ferries go, and the rider's own dot,
// which is only ever drawn here. Loaded only when the sheet opens.

import * as maplibregl from "maplibre-gl";
import { type LatLon, type PickerDot, pickerDots, pickerLane } from "../engine/picker";
import { type Lang, tr } from "../engine/i18n";
import { loadBasemapStyle, prepareBasemap } from "./basemap";
import { h, setText } from "./dom";
import { isDark, THEME_EVENT } from "./theme";

export interface TerminalMapView {
  /** The ones to name first come first. */
  dots: readonly PickerDot[];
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

const LOAD_TIMEOUT_MS = 20_000;
/** Out to here the whole Bay fits the lowest map the sheet shows. */
const FARTHEST_ZOOM = 6.5;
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

/** Throws when the browser can't draw maps; `failed` says the land couldn't be loaded. */
export function createTerminalMap(o: {
  host: HTMLElement;
  dots: HTMLElement;
  apiBase: string;
  lang: () => Lang;
  /** The terminals at the dot that was tapped. */
  onTap: (ids: string[]) => void;
  /** A dot of many places was tapped: the map goes to them. */
  onCloser: () => void;
  failed: () => void;
  /** A style loaded: takes back an earlier `failed`. */
  landed: () => void;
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
    minZoom: FARTHEST_ZOOM,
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
  const youName = h("span", {});
  const youEl = h("div", { class: "terminal-you" }, youName);

  /** Every dot and name in its place: on each frame the map moves. */
  function place() {
    const at = (d: { lat: number; lon: number }) => {
      const { x, y } = map.project([d.lon, d.lat]);
      return { x, y };
    };
    const drawn = pickerDots(
      o.lang(),
      view,
      {
        dot: DOT,
        gap: 3,
        width: o.host.clientWidth,
        height: o.host.clientHeight,
        textHeight: LABEL_H,
        at,
        textWidth: width,
      },
      view.you,
    );
    const kept = new Set<string>();
    for (const d of drawn) {
      const key = d.ids.join("|");
      kept.add(key);
      let el = marks.get(key);
      if (!el) {
        el = h("button", { type: "button", class: "terminal-dot", tabindex: "-1" }, h("i"), h("span"));
        marks.set(key, el);
        o.dots.append(el);
      }
      el.dataset.ids = d.ids.join(" ");
      const is = (id: string | null) => id !== null && d.ids.includes(id);
      el.classList.toggle("many", d.many);
      el.classList.toggle("on", !d.many && is(view.selected));
      el.classList.toggle("from", !d.many && is(view.from) && !is(view.selected));
      el.classList.toggle("out", !d.open);
      el.style.transform = `translate(${d.x}px, ${d.y}px)`;
      const [dot, label] = el.children as unknown as [HTMLElement, HTMLElement];
      setText(dot, d.many && d.open ? String(d.ids.length) : "");
      setText(label, d.side ? d.name : "");
      label.dataset.side = d.side ?? "";
    }
    for (const [key, el] of marks)
      if (!kept.has(key)) {
        el.remove();
        marks.delete(key);
      }
    if (view.you) {
      const { x, y } = at(view.you);
      setText(youName, tr(o.lang(), "picker.you"));
      youEl.style.transform = `translate(${x}px, ${y}px)`;
      youEl.classList.toggle("far", map.getZoom() < CLOSE_ZOOM);
      if (!youEl.isConnected) o.dots.append(youEl);
    } else youEl.remove();
  }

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

  /** Again when the theme changes while the map is up. */
  let styleSeq = 0;
  let landed = false;
  const restyle = () => {
    const seq = ++styleSeq;
    const late = () => gone.signal.aborted || seq !== styleSeq;
    loadBasemapStyle(o.apiBase, AbortSignal.any([gone.signal, AbortSignal.timeout(LOAD_TIMEOUT_MS)])).then(
      (style) => {
        // Whole, not as a change to the first style, which would add no land.
        if (late()) return;
        landed = true;
        o.landed();
        map.setStyle(quiet(style), { diff: false });
      },
      () => {
        // A map with its land up keeps the colors it has.
        if (!late() && !landed) o.failed();
      },
    );
  };
  document.addEventListener(THEME_EVENT, restyle, { signal: gone.signal });
  restyle();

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
