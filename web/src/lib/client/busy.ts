// How full each boat usually is (docs/flows/how-full.md): when `/busy` is
// asked for, and how it is drawn. Past counts never change an answer, a row's
// words or a reminder, so a failed request just leaves the saved copy.

import { type BusyDoc, type BusyPast, type BusyRow, type BusyText } from "../engine/busy";
import { h, one, setText, show } from "./dom";
import { isRecord } from "./storage";

/** The counts change a few times a year. */
export const BUSY_POLL_MS = 6 * 60 * 60_000;
const RETRY_MS = 5 * 60_000;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (x: unknown): x is string => typeof x === "string";
const date = (x: unknown) => str(x) && DATE.test(x);
const count = (x: unknown) => Number.isInteger(x) && Number(x) >= 0;
const all = (x: unknown, ok: (v: unknown) => boolean): x is unknown[] => Array.isArray(x) && x.every(ok);

const isTrip = (t: unknown) =>
  isRecord(t) &&
  str(t.from) &&
  all(t.to, str) &&
  str(t.departs) &&
  count(t.day) &&
  all(t.on, date) &&
  all(t.people, count) &&
  all(t.bikes, count) &&
  t.people.length === t.on.length &&
  t.bikes.length === t.on.length &&
  isRecord(t.usualBoat) &&
  count(t.usualBoat.people) &&
  Number(t.usualBoat.people) > 0 &&
  count(t.usualBoat.bikes);

const zone = (x: unknown) => {
  if (!str(x)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: x });
    return true;
  } catch {
    return false;
  }
};

/** Every field the engine reads, so a malformed copy can't stop the board drawing. */
export const isBusyDoc = (x: unknown): x is BusyDoc =>
  isRecord(x) &&
  zone(x.timeZone) &&
  typeof x.synthetic === "boolean" &&
  str(x.source) &&
  date(x.from) &&
  date(x.to) &&
  all(x.notOn, date) &&
  all(x.trips, isTrip);

export interface BusyDeps {
  /** One GET of `/busy`, with the `etag` of the copy in page memory: `confirmed` for a 304, `gone` where it isn't served, null when it failed. */
  fetch: (etag: string | null) => Promise<{ body: BusyDoc; etag: string | null } | "confirmed" | "gone" | null>;
  /** The board is on screen, and the manifest lists `/busy`. */
  allowed: () => boolean;
  /** The saved copy: read once, then kept in page memory. */
  store: {
    get: () => { body: BusyDoc; etag: string | null; savedAt: number } | null;
    set: (body: BusyDoc, etag: string | null, now: number) => void;
    drop: () => void;
  };
  changed: () => void;
  now?: () => number;
}

export function createBusy(deps: BusyDeps) {
  const now = deps.now ?? Date.now;
  let saved = deps.store.get();
  let triedAt = -Infinity;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;

  /** When the next request is due. A copy from the future (the device's clock moved back) is asked for again. */
  const due = () =>
    Math.max(
      saved && saved.savedAt <= now() ? saved.savedAt + BUSY_POLL_MS : -Infinity,
      triedAt + (failed ? RETRY_MS : BUSY_POLL_MS),
    );

  /**
   * Asks when a request is due and the board is on screen, then waits for the next.
   *
   * Flow: docs/flows/how-full.md#ask-for-the-whole-region
   */
  function refresh() {
    clearTimeout(timer);
    if (inFlight || !deps.allowed()) return;
    const wait = due() - now();
    if (wait > 0) {
      timer = setTimeout(refresh, wait);
      return;
    }
    inFlight = true;
    triedAt = now();
    void deps
      .fetch(saved?.etag ?? null)
      .catch(() => null)
      .then((answer) => {
        inFlight = false;
        failed = answer === null;
        if (answer === "confirmed") {
          if (saved) {
            saved = { ...saved, savedAt: now() };
            // The whole copy: another tab may have stored a different one.
            deps.store.set(saved.body, saved.etag, saved.savedAt);
          }
        } else if (answer === "gone") {
          deps.store.drop();
          saved = null;
        } else if (answer) {
          deps.store.set(answer.body, answer.etag, now());
          saved = { ...answer, savedAt: now() };
        }
        if (answer && answer !== "confirmed") deps.changed();
        refresh();
      });
  }

  return {
    refresh,
    stop: () => {
      clearTimeout(timer);
    },
    doc: (): BusyDoc | null => saved?.body ?? null,
  };
}

/** `filled` of `of` people. The words beside them say the same, so they are hidden from a screen reader. */
export function crowd(percent: number, filled: number, of: number): HTMLElement {
  const el = h(
    "span",
    { class: "crowd", "aria-hidden": "true" },
    ...Array.from({ length: of }, (_, i) => h("i", { class: i < filled ? "on" : null })),
  );
  el.style.setProperty("--full", String(percent));
  return el;
}

/** A timetable row's people, then its words, only where the boat is busier or its bike spots often fill. */
export function busyCell(row: BusyRow): HTMLElement[] {
  return [
    h(
      "span",
      { class: "busy-row", "aria-hidden": "true" },
      crowd(row.percent, row.icons, 5),
      row.label === null ? null : h("strong", {}, row.label),
    ),
    ...(row.bikes === null ? [] : [h("span", { class: "busy-bikes", "aria-hidden": "true" }, row.bikes)]),
  ];
}

/** One column a trip, with the boat's size as a line across them. */
function chart(past: BusyPast, what: "people" | "bikes"): HTMLElement {
  const { title, limit, of } = past[what];
  const top = Math.max(of, 1, ...past.trips.map((t) => t[what]));
  const columns = h(
    "div",
    { class: "past", "aria-hidden": "true" },
    ...past.trips.map((t) => {
      const over = what === "bikes" && of > 0 && t.bikes >= of;
      const column = h(
        "span",
        {},
        h("b", {}, h("span", {}, String(t[what]))),
        h("i", { class: over ? "over" : null }),
        h("small", {}, t.day),
      );
      column.style.setProperty("--of", String((100 * t[what]) / top));
      return column;
    }),
  );
  columns.style.setProperty("--limit", String((100 * of) / top));
  return h(
    "div",
    { class: "past-box" },
    h("p", { class: "past-head" }, h("strong", {}, title), h("span", {}, limit)),
    columns,
  );
}

/** Draws the section and its details into `<details id="busy">`, or hides it. Whether it is open is the rider's. */
export function drawBusy(el: HTMLDetailsElement, text: BusyText | null, demo: string) {
  show(el, text !== null);
  if (!text) {
    el.open = false;
    return;
  }
  const part = (name: string) => one(el, `[data-busy="${name}"]`, HTMLElement);
  setText(part("eyebrow"), text.demo ? `${text.eyebrow} · ${demo}` : text.eyebrow);
  setText(part("title"), text.title);
  setText(part("detail"), text.detail);
  show(part("bikes"), text.bikes !== null);
  setText(part("bikes-title"), text.bikes?.title ?? "");
  setText(part("bikes-detail"), text.bikes?.detail ?? "");
  const key = JSON.stringify([text.percent, text.past]);
  const past = part("past");
  if (past.dataset.key === key) return;
  past.dataset.key = key;
  part("people").replaceChildren(crowd(text.percent, text.icons, 10));
  past.replaceChildren(
    h("ul", { class: "vh" }, ...text.past.trips.map((t) => h("li", {}, t.spoken))),
    chart(text.past, "people"),
    chart(text.past, "bikes"),
    h("p", {}, text.past.how),
    h("p", { class: "past-source" }, text.past.source),
  );
}
