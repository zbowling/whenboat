// Study A's working clock, on the REAL engine. Not production code.
//
// It imports web/src/lib/engine (board.ts, answer.ts, time.ts) and the
// board's view model (web/src/lib/client/model.ts) unchanged, so every
// string the clock shows is the engine's own, exactly as whenboat.app would
// show it for the same board, plan and instant. Only the timetable differs:
// demo-data.json is a two-week slice of the bundled SF Bay Ferry snapshot,
// pre-flattened per terminal pair, which this file turns back into the
// region-wide day files buildBoard() expects.
//
// build-a-quiet-billboard.mjs bundles this file (esbuild, IIFE, global
// `WBClock`) into a-quiet-billboard.clock.js, and also runs it in Node to
// pre-render the pinned answer into the page, the way the Astro page would
// server-render the React island. The browser then hydrates from the
// instant baked into `data-pin`, so first paint and hydration agree.

import { computeAnswer } from "../../../src/lib/engine/answer";
import { buildBoard, type DayFile, type DayTrip } from "../../../src/lib/engine/board";
import { addDays, fullTime, isoWeekday, localDate, localParts } from "../../../src/lib/engine/time";
import type { Answer, DepartureBoard, Plan } from "../../../src/lib/engine/types";
import {
  assumptions,
  caption,
  headlineLayout,
  headlineParts,
  nextChange,
  rowsFor,
  splitDot,
  upcoming,
} from "../../../src/lib/client/model";

export interface DemoData {
  timeZone: string;
  terminals: Record<string, { name: string; shortName: string }>;
  /** "from>to" → service date → ISO departure instants. */
  departures: Record<string, Record<string, string[]>>;
}

export interface ClockState {
  from: string;
  to: string;
  access: number;
  margin: number;
}

const REGION = "sfbay";
const OPERATOR = "San Francisco Bay Ferry";
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const DEFAULT_STATE: ClockState = { from: "sf-ferry-building", to: "alameda-seaplane", access: 15, margin: 5 };

// ─── Data → day files (what the snapshot already is in production) ───

export interface Prepared {
  data: DemoData;
  dates: string[];
  coverage: { start: string; end: string };
  days: Record<string, DayFile>;
}

export function prepare(data: DemoData): Prepared {
  const dates = [...new Set(Object.values(data.departures).flatMap((d) => Object.keys(d)))].sort();
  const coverage = { start: dates[0]!, end: addDays(dates[dates.length - 1]!, 1) };
  const schedule: DepartureBoard["schedule"] = {
    version: "marketing-slice",
    synthetic: false,
    source: { id: "sfbay-gtfs", name: OPERATOR, feedVersion: null, url: null },
    coverage,
  };
  const days: Record<string, DayFile> = {};
  for (const date of dates) {
    const trips: DayTrip[] = [];
    for (const [key, byDate] of Object.entries(data.departures)) {
      const [from, to] = key.split(">") as [string, string];
      (byDate[date] ?? []).forEach((iso, i) =>
        trips.push({
          tripId: `${key}#${i}`,
          routeId: key,
          stops: [
            { terminal: from, stopId: from, arrival: null, departure: iso, pickup: "normal", dropOff: "none" },
            { terminal: to, stopId: to, arrival: null, departure: null, pickup: "none", dropOff: "normal" },
          ],
        }),
      );
    }
    // A date's status is the region's, as in the real day files: the
    // operator runs that day even if this pair has no direct boat.
    days[date] = {
      apiVersion: 1,
      region: REGION,
      date,
      status: trips.length ? "service" : "noService",
      timeZone: data.timeZone,
      schedule,
      trips,
    };
  }
  return { data, dates, coverage, days };
}

const ref = (p: Prepared, id: string) => ({
  id,
  name: p.data.terminals[id]?.name ?? id,
  shortName: p.data.terminals[id]?.shortName ?? id,
});

export function boardFor(p: Prepared, from: string, to: string, now: number): DepartureBoard {
  const today = localDate(now, p.data.timeZone);
  return buildBoard({
    region: REGION,
    timeZone: p.data.timeZone,
    from: ref(p, from),
    to: ref(p, to),
    feedCoverage: p.coverage,
    cached: p.coverage,
    days: p.days,
    // The board's own window (lib/client/cache.ts): yesterday + 8 days.
    window: { start: addDays(today, -1), days: 9 },
    realtime: null,
    now,
  });
}

/**
 * The "Show a weekday" instant, derived from the data rather than hard-coded:
 * on the first Monday–Friday in coverage (from `today` on, if today is
 * inside it), the first sailing after 5 PM on the default route whose
 * "Leave in 12 min" moment comes after the previous boat has left. So the
 * pinned answer always reads "Leave in 12 min" and no row is mid-miss.
 */
export function pickPin(p: Prepared, today: string | null, state: ClockState = DEFAULT_STATE): number | null {
  const tz = p.data.timeZone;
  const byDate = p.data.departures[`${state.from}>${state.to}`] ?? {};
  const inCoverage = today !== null && today >= p.coverage.start && today < p.coverage.end;
  const candidates = p.dates.filter((d) => isoWeekday(d) <= 5 && (!inCoverage || d >= today!));
  const travel = (state.access + state.margin) * 60_000;
  for (const date of candidates) {
    const deps = (byDate[date] ?? []).map((iso) => Date.parse(iso)).sort((a, b) => a - b);
    for (let i = 1; i < deps.length; i++) {
      if (localParts(deps[i]!, tz).hour < 17) continue;
      const pin = deps[i]! - travel - 12 * 60_000;
      if (pin > deps[i - 1]!) return pin;
    }
  }
  return null;
}

// ─── View: everything the clock shows, as HTML strings ───

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export const MARK =
  '<svg viewBox="0 30 100 50" aria-hidden="true" focusable="false"><path fill="currentColor" fill-rule="evenodd" d="M26 42h39q2 0 3 2l7 12q-13 6-47 8 35 1 51-7 7-3 16-3L82 73q-2 4-7 4H26l3-7H13l4-11h6l5-12h-5z M34 48v8h8v-8z M47 48v8h8v-8z M60 48v8h8l-4-8z"/><path fill="currentColor" d="M42 32h11l5 8H47z"/><path fill="var(--blue)" d="M7 74h17l-2 3H5z"/></svg>';
const CHEV =
  '<svg class="chev" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2.5 4.5 6 8l3.5-3.5"/></svg>';
const INFO =
  '<svg class="info" viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><circle cx="10" cy="10" r="8.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 9v5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="10" cy="6.2" r="1.1" fill="currentColor"/></svg>';
const WAVE = "M0 22 C 40 22, 60 14, 100 14 S 160 22, 200 22 S 260 14, 300 14 S 360 22, 390 22";

export interface View {
  answer: Answer;
  /** Stable while the answer's sailing stays the same (drives the fade). */
  sailingKey: string;
  nextAt: number;
  html: Record<string, string>;
  /** Plain text for the polite live region. */
  spoken: string;
}

function nameHTML(name: string): string {
  // Keep the chevron on the line with the name's last word.
  const words = name.split(" ");
  const last = words.pop()!;
  return `${words.length ? `${esc(words.join(" "))} ` : ""}<span class="tail">${esc(last)}${CHEV}</span>`;
}

function headlineHTML(text: string): string {
  const { lead, figure, line } = headlineLayout(text);
  if (lead && figure) {
    const parts = headlineParts(figure)
      .map((p) => (p.unit ? `<span class="unit">${esc(p.text)}</span>` : esc(p.text)))
      .join("");
    return `<span class="lead">${esc(lead)}</span><span class="figure">${parts}</span>`;
  }
  return `<span class="hl-line">${esc(line ?? text)}</span>`;
}

function detailHTML(text: string): string {
  // As the board draws it: a no-break space keeps the accent dot with the words before it.
  return splitDot(text)
    .map((p, i) => (i === 0 ? esc(p) : `&nbsp;<span class="dot">·</span> ${esc(p)}`))
    .join("");
}

export function optionsHTML(p: Prepared, ids: string[], selected: string): string {
  return ids
    .map((id) => `<option value="${esc(id)}"${id === selected ? " selected" : ""}>${esc(ref(p, id).name)}</option>`)
    .join("");
}

export const pairs = (p: Prepared) => Object.keys(p.data.departures).map((k) => k.split(">") as [string, string]);
export const origins = (p: Prepared) => [...new Set(pairs(p).map(([f]) => f))];
export const destinations = (p: Prepared, from: string) => pairs(p).filter(([f]) => f === from).map(([, t]) => t);

export function view(p: Prepared, state: ClockState, now: number, deviceTimeZone: string): View {
  const tz = p.data.timeZone;
  const board = boardFor(p, state.from, state.to, now);
  const plan: Plan = { accessMinutes: state.access, marginMinutes: state.margin, placeLabel: null };
  const answer = computeAnswer({ board, now, plan, deviceTimeZone, clock: "h12" });
  const all = rowsFor(board, now, plan, "h12", answer);
  const rows = upcoming(all, answer);
  const { headline, detail, next, notes, zoneNote } = answer.text;

  const rowsHTML = rows
    .map((r) => {
      const cls = r.isAnswer ? "sel" : r.kind === "catchable" ? "" : "off";
      const day = r.day ? `<span class="sub">${esc(r.day)}</span>` : "";
      return `<li${cls ? ` class="${cls}"` : ""}><b>${esc(r.dep)}${day}</b><span>${esc(r.label)}</span></li>`;
    })
    .join("");
  const notesHTML = [
    ...notes.map((t) => `<li>${INFO}<span>${esc(t)}</span></li>`),
    ...(zoneNote ? [`<li class="zone">${esc(zoneNote)}</li>`] : []),
  ].join("");
  const today = localDate(now, tz);

  return {
    answer,
    sailingKey: `${state.from}>${state.to}|${answer.primary?.sailingId ?? answer.state}`,
    nextAt: nextChange(answer, all, now, tz),
    spoken: [headline, detail.replaceAll(" · ", ", "), next].filter(Boolean).join(". ") + ".",
    html: {
      cap: esc(caption(null, tz, "h12")),
      "from-name": nameHTML(ref(p, state.from).name),
      "to-name": nameHTML(ref(p, state.to).name),
      headline: headlineHTML(headline),
      detail: detailHTML(detail),
      next: esc(next ?? ""),
      notes: notesHTML,
      rows: rowsHTML,
      foot: esc(assumptions({ mode: null, plan, operator: OPERATOR })),
      "demo-now": `${WEEKDAYS[isoWeekday(today) - 1]} ${esc(fullTime(now, tz, "h12"))}`,
      access: String(state.access),
      margin: String(state.margin),
    },
  };
}

export const moreHref = (s: ClockState) =>
  `https://whenboat.app/?${new URLSearchParams({ from: s.from, to: s.to }).toString()}`;

/** The whole clock, server-rendered at the pinned instant. */
export function markup(data: DemoData, today: string | null): string {
  const p = prepare(data);
  const s = DEFAULT_STATE;
  const pin = pickPin(p, today, s)!;
  const v = view(p, s, pin, data.timeZone);
  const h = v.html;
  const pinLabel = `Show a weekday at ${fullTime(pin, data.timeZone, "h12")}`;
  return `<figure class="clock" id="clock" data-pin="${pin}" aria-labelledby="try-cap">
        <div class="clock-top">
          <figcaption id="try-cap">Try it. Pick your boat.</figcaption>
          <p class="num"><span class="vh">The clock this demo uses: </span><span id="demo-now">${h["demo-now"]}</span></p>
        </div>
        <div class="app" id="app">
          <div class="route" role="group" aria-label="Route">
            <span class="line" aria-hidden="true"><span class="dot from"></span><span class="dot to"></span></span>
            <div class="stop">
              <label class="lbl" for="from"><span id="cap">${h.cap}</span> · From</label>
              <span class="name" aria-hidden="true" id="from-name">${h["from-name"]}</span>
              <select id="from">${optionsHTML(p, origins(p), s.from)}</select>
            </div>
            <div class="stop">
              <label class="lbl" for="to">To</label>
              <span class="name" aria-hidden="true" id="to-name">${h["to-name"]}</span>
              <select id="to">${optionsHTML(p, destinations(p, s.from), s.to)}</select>
            </div>
            <button type="button" class="flip" id="flip" aria-label="Switch direction">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v15M3.5 15.5 7 19l3.5-3.5M17 20V5M13.5 8.5 17 5l3.5 3.5"/></svg>
            </button>
          </div>
          <section class="answer" aria-label="When to leave">
            <div class="body" id="answer-body">
              <p class="headline" id="headline">${h.headline}</p>
              <p class="detail" id="detail">${h.detail}</p>
              <p class="next" id="next">${h.next}</p>
              <ul class="notes" id="notes">${h.notes}</ul>
            </div>
            <div class="wave" aria-hidden="true">
              <svg class="sea" viewBox="0 0 390 34" preserveAspectRatio="none"><path d="${WAVE}" fill="none" stroke="var(--blue)" stroke-width="2" stroke-linecap="round" opacity=".7" vector-effect="non-scaling-stroke"/></svg>
              <span class="boat">${MARK}</span>
            </div>
          </section>
          <ol class="rows" id="rows" aria-label="Next sailings">${h.rows}</ol>
          <a class="more" id="more" href="${esc(moreHref(s))}">Full timetable</a>
          <p class="foot" id="foot">${h.foot}</p>
        </div>
        <div class="controls">
          <div class="steppers">
            <div>
              <p id="lbl-access" class="ctl-lbl">Minutes to the terminal</p>
              <div class="stepper" role="group" aria-labelledby="lbl-access">
                <button type="button" data-step="access" data-d="-1" aria-label="One minute less">−</button>
                <output id="access">${h.access}</output>
                <button type="button" data-step="access" data-d="1" aria-label="One minute more">+</button>
              </div>
            </div>
            <div>
              <p id="lbl-margin" class="ctl-lbl">Margin</p>
              <div class="stepper" role="group" aria-labelledby="lbl-margin">
                <button type="button" data-step="margin" data-d="-1" aria-label="One minute less">−</button>
                <output id="margin">${h.margin}</output>
                <button type="button" data-step="margin" data-d="1" aria-label="One minute more">+</button>
              </div>
            </div>
          </div>
          <div class="pin">
            <button type="button" class="switch" id="pin" role="switch" aria-checked="true" aria-labelledby="pin-lbl" aria-describedby="pin-hint"></button>
            <p><span id="pin-lbl">${esc(pinLabel)}</span><br><span id="pin-hint">Off uses the real time.</span></p>
          </div>
        </div>
        <p class="vh" id="announce" aria-live="polite"></p>
      </figure>`;
}

// ─── Browser: hydrate the server-rendered clock ───

export function mount(data: DemoData, root: HTMLElement): void {
  const p = prepare(data);
  const state: ClockState = { ...DEFAULT_STATE };
  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;

  // The clock provider: the only place that reads the system clock (invariant 3).
  // Pinned, it starts at the server-rendered instant and moves in whole minutes,
  // so "Leave in 12 min" stays 12 until a real minute has passed.
  const pinAt = Number(root.dataset.pin);
  const clock = {
    pinned: Number.isFinite(pinAt),
    base: Date.now(),
    now(): number {
      return this.pinned ? pinAt + Math.floor((Date.now() - this.base) / 60_000) * 60_000 : Date.now();
    },
    msToNextStep(): number {
      return 60_000 - ((Date.now() - this.base) % 60_000) + 5;
    },
  };

  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fromSel = $<HTMLSelectElement>("from");
  const toSel = $<HTMLSelectElement>("to");
  const shown: Record<string, string> = {};
  // Hydration: what the server rendered counts as already painted.
  for (const id of ["cap", "from-name", "to-name", "headline", "detail", "next", "notes", "rows", "foot", "demo-now", "access", "margin"])
    shown[id] = $(id).innerHTML;
  let lastSailing: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function fillTo() {
    const ids = destinations(p, state.from);
    if (!ids.includes(state.to)) state.to = ids[0]!;
    toSel.innerHTML = optionsHTML(p, ids, state.to);
    toSel.value = state.to;
  }

  function render(said?: string) {
    const now = clock.now();
    const v = view(p, state, now, deviceTz);
    const paint = (ids: string[]) => {
      for (const id of ids) {
        const html = v.html[id]!;
        if (shown[id] !== html) {
          $(id).innerHTML = html;
          shown[id] = html;
        }
      }
    };
    const answerIds = ["headline", "detail", "next", "notes", "rows"];
    paint(["cap", "from-name", "to-name", "foot", "demo-now", "access", "margin"]);
    if (lastSailing !== null && lastSailing !== v.sailingKey && !reduceMotion) {
      const body = $("answer-body");
      body.classList.add("fading");
      setTimeout(() => {
        paint(answerIds);
        body.classList.remove("fading");
      }, 200);
    } else paint(answerIds);
    lastSailing = v.sailingKey;
    $<HTMLAnchorElement>("more").href = moreHref(state);

    // Announce only after the visitor changed something, never on a tick.
    if (said !== undefined) {
      const live = $("announce");
      live.textContent = "";
      setTimeout(() => (live.textContent = `${said}${v.spoken}`), 60);
    }

    // One timer, set for the next moment anything on screen can change.
    clearTimeout(timer);
    const wait = clock.pinned ? clock.msToNextStep() : Math.min(60_000, Math.max(250, v.nextAt - now + 5));
    timer = setTimeout(() => render(), wait);
  }

  fromSel.addEventListener("change", () => {
    state.from = fromSel.value;
    fillTo();
    render("");
  });
  toSel.addEventListener("change", () => {
    state.to = toSel.value;
    render("");
  });
  $("flip").addEventListener("click", () => {
    if (!destinations(p, state.to).includes(state.from)) return;
    [state.from, state.to] = [state.to, state.from];
    fromSel.value = state.from;
    fillTo();
    render("Switched direction. ");
  });
  root.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) =>
    b.addEventListener("click", () => {
      const k = b.dataset.step as "access" | "margin";
      const max = k === "access" ? 120 : 30;
      state[k] = Math.min(max, Math.max(0, state[k] + Number(b.dataset.d)));
      render(k === "access" ? `${state.access} min to the terminal. ` : `${state.margin} min margin. `);
    }),
  );
  const pinBtn = $("pin");
  pinBtn.addEventListener("click", () => {
    if (!Number.isFinite(pinAt)) return;
    clock.pinned = !clock.pinned;
    clock.base = Date.now();
    pinBtn.setAttribute("aria-checked", String(clock.pinned));
    render(clock.pinned ? "Showing a weekday. " : "Showing the real time. ");
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") render();
  });

  render();
  document.documentElement.dataset.ready = "1";
}
