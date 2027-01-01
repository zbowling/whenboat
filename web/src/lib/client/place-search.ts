// The address field over the pin's map (docs/domain/arrive-by.md, "Finding an
// address"). It asks the service what the text could mean while the rider
// types. A question holds the text and nothing about the rider, and nothing
// typed is kept here either: only the place they use is.

import { tr } from "../engine/i18n";
import { h, setText, show } from "./dom";
import { cutName } from "./ends";
import { uiLang } from "./i18n";

/** The service's answer to a text, one of up to six. */
export interface FoundPlace {
  /** `near`: the closest number on that street. `street`: a point on it. */
  kind: "address" | "near" | "street" | "place";
  name: string;
  detail: string;
  lat: number;
  lon: number;
}

export interface FoundPlaces {
  places: FoundPlace[];
  attribution: string;
}

/** `none`: the service has no address search here. `down`: not now. */
export type SearchAnswer = FoundPlaces | "none" | "down";

/** Shorter texts aren't asked about. */
export const SEARCH_MIN = 3;
const SEARCH_MAX = 120;
/** The typing has to pause this long. */
export const PAUSE_MS = 200;
const TIMEOUT_MS = 8000;

const KINDS = ["address", "near", "street", "place"] as const;

function readFound(x: unknown): FoundPlace | null {
  if (typeof x !== "object" || x === null) return null;
  const r = x as Record<string, unknown>;
  const kind = KINDS.find((k) => k === r.kind);
  const { name, detail, lat, lon } = r;
  const ok = typeof lat === "number" && typeof lon === "number" && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  if (!kind || typeof name !== "string" || !name || typeof detail !== "string" || !ok) return null;
  return { kind, name, detail, lat, lon };
}

/**
 * What a place found this way is called until the rider names it: as many
 * whole words as fit. The nearest number is another address, so it gives none.
 */
export function foundName(p: FoundPlace, longest: number): string {
  if (p.kind === "near") return "";
  const whole = cutName(p.name, longest);
  if (whole === p.name) return p.name;
  const cut = cutName(p.name, longest + 1);
  return (cut.includes(" ") ? cut.slice(0, cut.lastIndexOf(" ")) : whole).trimEnd();
}

/** Asks the service once. Flow: docs/flows/arrive-by.md#find-an-address */
export async function findPlaces(url: string, text: string, signal: AbortSignal): Promise<SearchAnswer> {
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ text: Array.from(text).slice(0, SEARCH_MAX).join("") }),
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (res.status === 404) return "none";
    if (!res.ok) return "down";
    const body = (await res.json()) as { results?: unknown; attribution?: unknown } | null;
    if (!Array.isArray(body?.results)) return "down";
    return {
      places: body.results.map(readFound).filter((p) => p !== null),
      attribution: typeof body.attribution === "string" ? body.attribution : "",
    };
  } catch {
    return "down";
  }
}

/** The field, its list and its line of help: a combobox. */
export function createPlaceSearch(o: {
  url: string;
  /** False on demo data, which asks nothing. */
  allowed: () => boolean;
  field: HTMLInputElement;
  /** Holds the field and everything under it. */
  box: HTMLElement;
  list: HTMLElement;
  panel: HTMLElement;
  note: HTMLElement;
  credit: HTMLElement;
  onPick: (p: FoundPlace) => void;
}) {
  const { field, list, panel } = o;
  const t = (key: string) => tr(uiLang(), key);
  let places: FoundPlace[] = [];
  let active = -1;
  /** The list answers the text before the last letter: a tap may take from it, Enter alone may not. */
  let stale = false;
  let asking: AbortController | null = null;
  let pause: ReturnType<typeof setTimeout> | undefined;
  /** False once the service said it has no address search. */
  let offered = true;

  function stop() {
    clearTimeout(pause);
    asking?.abort();
    asking = null;
  }

  function mark(i: number) {
    active = i;
    for (const [j, el] of [...list.children].entries()) el.setAttribute("aria-selected", String(j === i));
    const el = list.children[i];
    if (el) field.setAttribute("aria-activedescendant", el.id);
    else field.removeAttribute("aria-activedescendant");
    el?.scrollIntoView({ block: "nearest" });
  }

  /** The list, or one line in its place. */
  function draw(found: FoundPlaces | null, note = "") {
    places = found?.places ?? [];
    stale = false;
    list.replaceChildren(
      ...places.map((p, i) => {
        const sub = [p.kind === "near" ? t("ends.nearest") : "", p.detail].filter(Boolean).join(" · ");
        const el = h(
          "div",
          { role: "option", id: `pin-found-${i}`, "aria-selected": "false" },
          h("span", { class: "place-name" }, p.name),
          sub ? h("span", { class: "place-sub" }, sub) : null,
        );
        el.addEventListener("click", () => {
          pick(p);
        });
        return el;
      }),
    );
    mark(-1);
    show(list, places.length > 0);
    setText(o.note, note);
    show(o.note, note !== "");
    setText(o.credit, places.length > 0 ? (found?.attribution ?? "") : "");
    show(panel, places.length > 0 || note !== "");
    field.setAttribute("aria-expanded", String(places.length > 0));
  }

  function pick(p: FoundPlace) {
    stop();
    field.value = p.name;
    draw(null);
    // The keyboard goes, so that the map and the pin show.
    field.blur();
    o.onPick(p);
  }

  const usable = () => offered && o.allowed();

  function offer() {
    show(o.box, usable() && navigator.onLine);
  }

  async function ask(text: string) {
    const mine = new AbortController();
    asking = mine;
    const found = await findPlaces(o.url, text, mine.signal);
    // Typed on, picked or closed meanwhile.
    if (mine.signal.aborted) return;
    asking = null;
    if (found === "none") {
      offered = false;
      draw(null);
      offer();
    } else if (found === "down") draw(null, t("ends.searchDown"));
    else draw(found, found.places.length > 0 ? "" : t("ends.noMatch"));
  }

  field.addEventListener("input", (e) => {
    stop();
    mark(-1);
    stale = true;
    const text = field.value.trimStart();
    if (text.trim().length < SEARCH_MIN) {
      draw(null);
      return;
    }
    // A word is still being put together (Chinese, Vietnamese): its letters aren't what the rider means.
    if ((e as InputEvent).isComposing) return;
    pause = setTimeout(() => void ask(text), PAUSE_MS);
  });
  field.addEventListener("compositionend", () => {
    field.dispatchEvent(new InputEvent("input"));
  });
  field.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Escape" && !panel.hidden) {
      stop();
      draw(null);
    } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && places.length > 0) {
      const by = e.key === "ArrowDown" ? 1 : -1;
      mark(active < 0 ? (by > 0 ? 0 : places.length - 1) : (active + by + places.length) % places.length);
    } else if (e.key === "Enter") {
      const p = places[stale ? active : Math.max(active, 0)];
      if (p) pick(p);
    } else return;
    e.preventDefault();
  });
  // A tap on the list must not take the field's focus first.
  panel.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse") e.preventDefault();
  });
  for (const event of ["online", "offline"])
    addEventListener(event, () => {
      if (!navigator.onLine) {
        stop();
        draw(null);
      }
      offer();
    });

  return {
    /** There is an address search to offer, with a connection. */
    usable,
    /** Empty again: the map opened or closed, or the rider moved the pin themselves. */
    clear(text = "") {
      stop();
      field.value = text;
      draw(null);
      offer();
    },
    close() {
      stop();
      draw(null);
    },
  };
}
export type PlaceSearch = ReturnType<typeof createPlaceSearch>;
