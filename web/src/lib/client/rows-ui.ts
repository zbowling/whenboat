// The rows of the main screen's table and of the full timetable: a sailing's
// view model (model.ts) as table rows, with their column heads. Every word is
// the engine's or ui-strings.ts's. main.ts decides which rows are listed.

import type { Arrive } from "../engine/arrive";
import { tr, vehicle } from "../engine/i18n";
import { tableDay } from "../engine/labels";
import type { ParkingRows } from "../engine/parking";
import { fullTime } from "../engine/time";
import type { Clock } from "../engine/types";
import { busyCell } from "./busy";
import { bellIcon, capacityIcon, h } from "./dom";
import { ui, uiLang } from "./i18n";
import { canShow, type ConnectionLine, rowHeard, type rowsFor, type RowVM } from "./model";
import { fillBar } from "./parking";

/** What the rows show besides their view models, read again at each draw. */
export interface RowContext {
  /** The sailing with a reminder set, and when it alerts. */
  armed: { sailingId: string; fireAt: number } | null;
  timeZone: string;
  clock: Clock;
}

/** The table's columns, the bell's included: the boat's only when a listed row has one. */
const columns = (boat: boolean) => (boat ? 5 : 4);

/** What the boat's column is headed for these rows: `Likely boat`, `How full`, or nothing. */
type BoatHead = "boat" | "busy" | null;
export const boatHead = (rows: readonly RowVM[]): BoatHead =>
  rows.some((r) => r.boat !== null) ? "boat" : rows.some((r) => r.busy !== null) ? "busy" : null;

/** The columns' widths (board.css): the table's layout is fixed, so every row group lines up. */
export const tableCols = (boat: boolean) =>
  h("colgroup", { class: boat ? "with-boat" : null }, ...Array.from({ length: columns(boat) }, () => h("col", {})));

/**
 * The column heads, in time order: Leave, Departs, Arrives, and Likely boat
 * when a row has one. The words are the engine's. `named`: whether this
 * day has a boat to name (`boat`), or only how full its boats usually are
 * (`busy`); with neither its column keeps its width, unnamed.
 *
 * Flow: docs/flows/likely-boat.md#show-it-as-a-guess
 */
export function tableHead(boat: boolean, named: BoatHead, arrives = "table.arrives"): HTMLTableRowElement {
  const head = (cls: string, key: string) => h("th", { class: cls, scope: "col" }, tr(uiLang(), key));
  return h(
    "tr",
    { class: "heads" },
    head("l", "table.leave"),
    head("t", "table.departs"),
    head("a", arrives),
    boat ? (named ? head("boat", named === "boat" ? "table.boat" : "busy.head") : h("td", { class: "boat" })) : null,
    h("td", { class: "b" }),
  );
}

/** A time with its day period smaller than its digits, on whichever side the language writes it (`5:00 PM`, `下午5:00`). */
const withPeriod = (time: string) =>
  time
    .split(/([\d:]+)/)
    .filter((part) => part !== "")
    .map((part) => (/^[\d:]+$/.test(part) ? part : h("span", { class: "period" }, part)));

/** A shown time and how it is heard (`5:00 PM`, `leave by 5:00 PM`); a dash when the row has none. */
function timeCell(cls: string, shown: string | null, heard: string | null, ...sub: (string | HTMLElement | null)[]) {
  return h(
    "td",
    { class: cls },
    h("span", { "aria-hidden": "true" }, ...(shown === null ? ["–"] : withPeriod(shown))),
    shown !== null && heard !== null ? h("span", { class: "vh" }, heard) : null,
    ...sub.map((x) => (x === null ? null : h("span", { class: "sub" }, x))),
  );
}

/**
 * The likely boat's name, then how full it usually is, or its size where the counts say nothing.
 *
 * Flow: docs/flows/how-full.md#show-it-on-every-row
 */
function boatCell(b: RowVM["boat"], full: RowVM["busy"], heard: string | null) {
  if (full)
    return h(
      "td",
      { class: "boat" },
      b && h("span", { class: "boat-name", "aria-hidden": "true" }, b.name),
      ...busyCell(full),
      heard === null ? null : h("span", { class: "vh" }, heard),
    );
  if (!b) return h("td", { class: "boat" });
  return h(
    "td",
    { class: "boat" },
    h("span", { class: "boat-name", "aria-hidden": "true" }, b.name),
    b.people !== null && b.bikes !== null
      ? h(
          "span",
          { class: "cap", "aria-hidden": "true" },
          h("span", {}, capacityIcon("people"), b.people),
          h("span", {}, capacityIcon("bikes"), b.bikes),
        )
      : null,
    heard === null ? null : h("span", { class: "vh" }, heard),
  );
}

/**
 * One sailing as its own row group: leave | departs | arrives | likely boat
 * | bell, then a line under the times for a row whose words aren't its
 * leave time (`cancelled`, `past leave time`), and in the full timetable its
 * connection line (connections.md, "How it looks"). A tap on any line is
 * the row's button's, which says the whole row; without a button each line
 * is read by itself.
 */
export function sailingRows(
  r: RowVM,
  opts: {
    /** When this boat gets the rider there, with a time set. */
    there?: Arrive["rows"][number] | undefined;
    boat: boolean;
    date?: string;
    connection?: ConnectionLine | null;
    parking?: ParkingRows["rows"][number];
  },
  ctx: RowContext,
): HTMLTableSectionElement {
  const fireAt = ctx.armed?.sailingId === r.sailingId ? ctx.armed.fireAt : null;
  const armed = fireAt !== null;
  const conn = opts.connection ?? null;
  const lot = opts.parking ?? null;
  const cls = [
    r.isAnswer && "sel",
    r.kind !== "catchable" && "off",
    (r.kind === "cancelled" || r.kind === "skipped") && "struck",
  ]
    .filter(Boolean)
    .join(" ");
  // A departure on another calendar day than its section (after midnight) says so, today's too.
  const day = opts.date !== undefined && r.depDate !== opts.date ? (r.day ?? tr(uiLang(), "day.today")) : null;
  const button = canShow(r);
  const tdB = h("td", { class: "b" });
  if (button) {
    // The whole row is the button; the bell shows only once a reminder is set, which the panel's link edits.
    // Heard with the engine's spoken row words (`leave by 5:00 PM`, `leave now, might make it`),
    // a fresh estimate, the arrival, the likely boat and the parking. Then, each its own sentence, how full
    // it usually is, the connection and what a tap does (docs/design/components.md "Rows").
    const set = armed ? fullTime(fireAt, ctx.timeZone, ctx.clock, uiLang()) : null;
    // `6:05 PM ferry, Gate G, leave by 5:45 PM, arrives at 6:30 PM, likely the Argo. Show this ferry`.
    const timed = rowHeard(r, vehicle(uiLang(), "ferry", "time", r.spoken.dep), uiLang(), opts.there?.spoken);
    const named = r.boat ? ui("row.withBoat", { said: timed, boat: r.boat.spoken }) : timed;
    const parked = lot ? ui("row.withBoat", { said: named, boat: lot.label }) : named;
    const said = r.busy ? ui("row.withConnection", { said: parked, connection: r.busy.spoken }) : parked;
    const full = conn ? ui("row.withConnection", { said, connection: conn.spoken }) : said;
    const label = set ? ui("row.showReminderSet", { said: full, time: set }) : ui("row.show", { said: full });
    const btn = h(
      "button",
      {
        type: "button",
        class: "row-btn",
        "data-sailing": r.sailingId,
        "data-armed": armed,
        "aria-label": label,
      },
      armed ? bellIcon(true) : null,
    );
    tdB.append(btn);
  } else if (armed) {
    // Not a tap target: the line under the answer edits this reminder.
    tdB.append(
      bellIcon(true),
      h("span", { class: "vh" }, ui("remind.set", { time: fullTime(fireAt, ctx.timeZone, ctx.clock, uiLang()) })),
    );
  }
  // A row with a button is heard once, as the button.
  const own = (heard: string | null) => (button ? null : heard);
  const gate = r.gate !== null && button ? h("span", { "aria-hidden": "true" }, r.gate) : r.gate;
  const under = (rowClass: string, text: HTMLElement | string, heard: string | null) =>
    h(
      "tr",
      { class: `${rowClass}${cls ? ` ${cls}` : ""}` },
      h(
        "td",
        { colspan: String(columns(opts.boat) - 1) },
        h("span", { "aria-hidden": heard === null ? null : "true" }, text),
        heard !== null && !button ? h("span", { class: "vh" }, heard) : null,
      ),
      h("td", { class: "b" }),
    );
  return h(
    "tbody",
    { class: conn ? "conn-row" : null },
    h(
      "tr",
      { class: cls || null, "data-sailing-row": r.sailingId },
      timeCell("l", r.cells.leave, own(r.spoken.label)),
      timeCell("t", r.cells.departs, own(r.spoken.dep), day, r.estimate, gate),
      opts.there
        ? timeCell(`a there ${opts.there.kind}`, opts.there.time, own(opts.there.spoken), opts.there.diff)
        : timeCell("a", r.cells.arrives?.time ?? null, own(r.spoken.arrival), r.cells.arrives?.day ?? null),
      opts.boat
        ? boatCell(
            r.boat,
            r.busy,
            own([r.boat?.spoken, r.busy?.spoken].filter(Boolean).join(tr(uiLang(), "punct.sentenceJoin")) || null),
          )
        : null,
      tdB,
    ),
    r.cells.words !== null ? under("words", r.cells.words, r.spoken.label) : null,
    lot
      ? under("lot", h("span", { class: "lot-line" }, fillBar(lot.percent), h("span", {}, lot.label)), lot.label)
      : null,
    conn ? under("conn", h("span", { class: "conn-text" }, conn.label), conn.spoken) : null,
  );
}

/** `Lot usually full from 8:10 AM`, above the first boat it is full for. */
export const lotFull = (label: string, boat: boolean) =>
  h("tbody", { class: "lot-full" }, h("tr", {}, h("th", { colspan: String(columns(boat)), scope: "colgroup" }, label)));

/**
 * The main screen's table: the day over the rows that depart on it
 * (`Today`, `Tomorrow`), once, then the column heads and the sailings.
 */
export function mainRows(
  rows: ReturnType<typeof rowsFor>,
  now: number,
  arrive: Arrive | null,
  ctx: RowContext,
): HTMLElement[] {
  // With a time set the arrival has its difference beside it, so the likely boat gives up its column.
  const named = arrive ? null : boatHead(rows);
  const boat = named !== null;
  const there = new Map(arrive?.rows.map((r) => [r.sailingId, r]));
  let day: string | null = null;
  const groups = rows.flatMap((r) => {
    const next = tableDay(r.scheduled, now, ctx.timeZone, uiLang());
    const row = sailingRows(r, { boat, there: there.get(r.sailingId) }, ctx);
    if (next === day) return [row];
    const heading = h("tr", { class: "day" }, h("th", { colspan: String(columns(boat)), scope: "colgroup" }, next));
    const group =
      day === null
        ? h("thead", {}, heading, tableHead(boat, named, arrive ? "ends.column" : undefined))
        : h("tbody", { class: "day-group" }, heading);
    day = next;
    return [group, row];
  });
  return groups.length ? [tableCols(boat), ...groups] : [];
}

export function replaceRows(list: HTMLElement, rows: HTMLElement[]) {
  // Keep focus on the same bell if the user is tabbing through rows.
  const active = document.activeElement;
  const focused = active instanceof HTMLElement && list.contains(active) ? active.dataset.sailing : undefined;
  list.replaceChildren(...rows);
  if (focused && !list.contains(document.activeElement))
    list.querySelector<HTMLElement>(`[data-sailing="${CSS.escape(focused)}"]`)?.focus();
}
