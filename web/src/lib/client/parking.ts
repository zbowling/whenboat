// The parking line under the answer (docs/flows/parking.md): when `/parking`
// is asked for, and the line with its details. Parking never changes an
// answer, a row or a reminder, so a failed request just leaves the saved copy.

import { minuteOf, type ParkingDoc, type ParkingHour, parkingLabels, type ParkingText } from "../engine/parking";
import { type Lang, tr } from "../engine/i18n";
import { h, one, setText, show } from "./dom";
import { isRecord } from "./storage";

/** Rules change a few times a year. */
export const PARKING_RULES_MS = 6 * 60 * 60_000;
/** With a source of live counts. */
export const PARKING_LIVE_MS = 2 * 60_000;
const RETRY_MS = 5 * 60_000;

const list = (x: unknown, ok: (v: Record<string, unknown>) => boolean) =>
  Array.isArray(x) && x.every((v) => isRecord(v) && ok(v));
const num = (x: unknown) => typeof x === "number" && Number.isFinite(x);
const numOrNull = (x: unknown) => x === null || num(x);
const str = (x: unknown) => typeof x === "string";
const time = (x: unknown) => typeof x === "string" && !Number.isNaN(Date.parse(x));
const date = (x: unknown) => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);
const hm = (x: unknown) => typeof x === "string" && /^\d{2}:\d{2}$/.test(x);

const whole = (x: unknown, least: number, most: number) =>
  Number.isInteger(x) && Number(x) >= least && Number(x) <= most;

const isDays = (x: unknown) =>
  Array.isArray(x) && x.length > 0 && x.every((d) => Number.isInteger(d) && Number(d) >= 1 && Number(d) <= 7);

const isPay = (x: unknown) =>
  isRecord(x) &&
  typeof x.machine === "boolean" &&
  (x.app === null || str(x.app)) &&
  (x.text === null || (isRecord(x.text) && [x.text.word, x.text.to, x.text.zone].every(str)));

const isUsual = (u: Record<string, unknown>) =>
  str(u.lot) &&
  isDays(u.days) &&
  date(u.from) &&
  date(u.to) &&
  num(u.daysCounted) &&
  Array.isArray(u.notOn) &&
  hm(u.start) &&
  whole(u.stepMinutes, 5, 60) &&
  Array.isArray(u.levels) &&
  u.levels.length > 1 &&
  u.levels.every((l) => whole(l, 0, 100)) &&
  minuteOf(String(u.start)) + (u.levels.length - 1) * Number(u.stepMinutes) < 24 * 60;

/** Every field the engine reads, so a malformed copy can't stop the board drawing. */
export const isParkingDoc = (x: unknown): x is ParkingDoc =>
  isRecord(x) &&
  str(x.timeZone) &&
  list(
    x.lots,
    (l) =>
      str(l.id) &&
      str(l.terminal) &&
      isRecord(l.spaces) &&
      num(l.spaces.cars) &&
      (l.pay === undefined || isPay(l.pay)) &&
      [l.spaces.ev, l.spaces.ada, l.spaces.motorcycles].every(numOrNull) &&
      isRecord(l.source) &&
      str(l.source.name) &&
      String(l.source.url).startsWith("https://") &&
      date(l.source.checked) &&
      list(
        l.rules,
        (r) =>
          date(r.from) &&
          (r.until === null || date(r.until)) &&
          Array.isArray(r.unknownOn) &&
          (r.exempt === undefined || Array.isArray(r.exempt)) &&
          list(
            r.paid,
            (p) =>
              isDays(p.days) && hm(p.start) && hm(p.end) && [p.hourlyCents, p.dailyCents, p.mobileFeeCents].every(num),
          ),
      ),
  ) &&
  isRecord(x.live) &&
  str(x.live.status) &&
  typeof x.live.synthetic === "boolean" &&
  list(
    x.live.readings,
    (r) =>
      str(r.lot) &&
      str(r.spaceType) &&
      str(r.countType) &&
      num(r.value) &&
      numOrNull(r.effectiveCapacity) &&
      isRecord(r.interval) &&
      time(r.interval.end) &&
      time(r.liveUntil),
  ) &&
  (x.usual === undefined ||
    (isRecord(x.usual) && typeof x.usual.synthetic === "boolean" && list(x.usual.profiles, isUsual)));

export interface ParkingDeps {
  /** One GET of `/parking`: `confirmed` for a 304, `gone` where it isn't served, null when it failed. */
  fetch: () => Promise<ParkingDoc | "confirmed" | "gone" | null>;
  /** The board is on screen, and the manifest lists `/parking`. Never whether the rider drives, or from where. */
  allowed: () => boolean;
  /** The saved copy, and when it was last confirmed. */
  saved: () => { body: ParkingDoc; savedAt: number } | null;
  /** The answer is saved: draw the line again. */
  changed: (doc: ParkingDoc | "confirmed" | "gone") => void;
  now?: () => number;
}

export function createParking(deps: ParkingDeps) {
  const now = deps.now ?? Date.now;
  let triedAt = -Infinity;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let inFlight = false;

  /** When the next request is due. */
  function due(): number {
    const saved = deps.saved();
    const every = saved && saved.body.live.status !== "off" ? PARKING_LIVE_MS : PARKING_RULES_MS;
    // A copy from the future (the device's clock moved back) is asked for again.
    const next = saved && saved.savedAt <= now() ? saved.savedAt + every : -Infinity;
    return Math.max(next, triedAt + Math.min(every, RETRY_MS));
  }

  /**
   * Asks when a request is due and the board is on screen, then waits for the next.
   *
   * Flow: docs/flows/parking.md#ask-for-the-whole-region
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
      .fetch()
      .catch(() => null)
      .then((answer) => {
        inFlight = false;
        if (answer) deps.changed(answer);
        refresh();
      });
  }

  return {
    refresh,
    stop: () => {
      clearTimeout(timer);
    },
  };
}

/**
 * When a rider who drives reaches the lot: before the boat by the margin and
 * the park-and-walk minutes, and never in the past.
 */
export const reachesLotAt = (departure: number, marginMinutes: number, parkAndWalkMinutes: number, now: number) =>
  Math.max(now, departure - (marginMinutes + parkAndWalkMinutes) * 60_000);

/** The bar. The words beside it say the same, so it is hidden from a screen reader. */
export function fillBar(percent: number): HTMLElement {
  const bar = h("span", { class: "fill", "aria-hidden": "true" });
  bar.style.setProperty("--full", String(percent));
  return bar;
}

/** The usual day, one column an hour, the rider's hour outlined; heard as a list. */
function hourChart(hours: readonly ParkingHour[]): HTMLElement {
  // Every other label steps aside where large text leaves no room (board.css).
  const labels = hours.flatMap((x, i) => (x.label === null ? [] : [i]));
  return h(
    "ul",
    { class: "hours", role: "list" },
    ...hours.map((x, i) => {
      const column = h("span", { class: "hour-bar", "aria-hidden": "true" });
      column.style.setProperty("--full", String(x.percent));
      return h(
        "li",
        { class: x.here ? "here" : null },
        h("span", { class: "vh" }, x.spoken),
        column,
        x.label === null
          ? null
          : h(
              "span",
              { class: labels.indexOf(i) % 2 === 1 ? "hour-label minor" : "hour-label", "aria-hidden": "true" },
              x.label,
            ),
      );
    }),
  );
}

/** Draws the line and its details into `<details id="parking">`, or hides it. Whether it is open is the rider's. */
export function drawParking(el: HTMLDetailsElement, text: ParkingText | null, lang: Lang, demo: string) {
  show(el, text !== null);
  if (!text) {
    el.open = false;
    return;
  }
  const part = (name: string) => one(el, `[data-parking="${name}"]`, HTMLElement);
  setText(part("title"), text.title);
  setText(part("detail"), text.detail ?? "");
  show(part("detail"), text.detail !== null);
  setText(part("spoken"), text.demo ? `${text.spoken}${tr(lang, "punct.spokenSeparator")}${demo}` : text.spoken);
  setText(part("demo"), demo);
  show(part("demo"), text.demo);
  const fill = part("fill");
  show(fill, text.fill !== null);
  if (text.fill) fill.style.setProperty("--full", String(text.fill.percent));
  const facts = JSON.stringify([lang, text.facts, text.hours]);
  const box = part("facts");
  // Redrawn only when it changed, so a link in it keeps the focus.
  if (box.dataset.facts === facts) return;
  box.dataset.facts = facts;
  const labels = parkingLabels(lang);
  const { price, pay, spaces, full, source, sourceUrl } = text.facts;
  const row = (label: string, lines: (Node | string)[]) =>
    h("div", {}, h("dt", {}, label), ...lines.map((l) => h("dd", {}, l)));
  box.replaceChildren(
    row(labels.price, price),
    ...(pay.length ? [row(labels.pay, pay)] : []),
    row(labels.spaces, spaces),
    row(labels.full, [...(text.hours.length ? [hourChart(text.hours)] : []), ...full]),
    row(
      labels.source,
      source.map((s) => h("a", { href: sourceUrl, target: "_blank", rel: "noopener noreferrer" }, s)),
    ),
  );
}
