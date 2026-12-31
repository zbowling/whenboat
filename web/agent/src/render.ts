// Writes a result as plain text for a terminal or a chat, in the engine's words and the board's
// order. What is added is layout (line breaks, the board's ` · ` join, a marker on the
// answer's row) and, in English, the labels of facts that have no engine words.
// Rules: docs/platforms/agents.md, "Rules".

import { tr } from "../../src/lib/engine/i18n";
import type {
  DayTripResult,
  LeaveResult,
  NoticesResult,
  NoticeView,
  Result,
  RowView,
  TerminalResult,
  TerminalsResult,
  TimetableResult,
} from "./core";
import { uiIn } from "../../src/lib/client/i18n";
import { linksOf } from "./links";

const row = (r: RowView) => {
  const words = [r.status, r.there ? `${r.there.time} (${r.there.diff})` : r.arrival, r.estimate, r.gate]
    .filter(Boolean)
    .join(" · ");
  const day = r.day ? ` ${r.day}` : "";
  return `${r.isAnswer ? "▸" : " "} ${`${r.departs}${day}`.padEnd(14)} ${words}`;
};

const notice = (n: NoticeView) =>
  [`${n.label}: ${n.header}`, n.description, n.url].filter((x): x is string => typeof x === "string" && x !== "");

/** The one line of the CLI's own: said whenever the API couldn't be reached. */
export const BUNDLED_NOTE = "Offline: the timetable bundled with whenboat, without live times or notices.";

const tail = (r: Result) => [
  ...(r.source === "bundled" ? [BUNDLED_NOTE] : []),
  r.footnote.join(" · "),
  r.link,
  `${uiIn(r.lang, "live.title")}: ${linksOf(r.link).live}`,
];

export function renderLeave(r: LeaveResult): string {
  const lines = [r.route, "", r.headline, ...(r.detail ? [r.detail] : [])];
  // Without a boat to name, the reason can be the headline itself.
  if (r.arrive) lines.splice(1, 0, r.arrive.by, ...r.arrive.problem.filter((p) => p !== r.headline));
  if (r.arrive?.there) lines.push(r.arrive.there);
  if (r.next) lines.push(r.next);
  lines.push(...r.notes);
  if (r.zoneNote) lines.push(r.zoneNote);
  if (r.notices.length) lines.push("", ...r.notices.flatMap(notice));
  if (r.rows.length) lines.push("", ...r.rows.map(row));
  lines.push("", ...tail(r));
  return lines.join("\n");
}

export function renderTimetable(r: TimetableResult): string {
  const lines = [`${r.route} · ${r.dateLabel}`];
  if (r.dateNote) lines.push("", r.dateNote);
  if (r.notices.length) lines.push("", ...r.notices.flatMap(notice));
  if (r.rows.length) lines.push("", ...r.rows.map(row));
  if (r.lastBoat) lines.push("", lastBoat(r.lastBoat, r.lang));
  lines.push("", ...tail(r));
  return lines.join("\n");
}

const lastBoat = (r: RowView, lang: Result["lang"]) =>
  [r.departs, tr(lang, "answer.lastBoat"), r.arrival].filter(Boolean).join(" · ");

export function renderDayTrip(r: DayTripResult): string {
  const { back } = r;
  const lines = [renderLeave(r.out), "", back.route, ""];
  // The way back is hours off, so its countdown would mislead: the boats say when.
  if (back.rows.some((x) => x.kind === "catchable")) lines.push(...back.rows.map(row));
  else lines.push(back.headline, ...(back.detail ? [back.detail] : []));
  if (r.lastBoatBack) lines.push("", lastBoat(r.lastBoatBack, r.lang));
  if (back.notices.length) lines.push("", ...back.notices.flatMap(notice));
  lines.push("", back.link);
  return lines.join("\n");
}

export function renderNotices(r: NoticesResult): string {
  const lines = r.notices.flatMap((n) => [
    ...notice(n),
    ...(n.terminals.length ? [`Terminals: ${n.terminals.map((t) => t.name).join(", ")}`] : []),
    "",
  ]);
  if (!r.known) lines.push("Notices could not be read, so there may be some.", "");
  else if (r.notices.length === 0) lines.push("No notices in effect.", "");
  return [...lines, r.link].join("\n");
}

export function renderTerminal(r: TerminalResult): string {
  const { terminal: t, parking: p } = r;
  const lines = [`${t.name} (${t.id})`, `Boats to: ${t.destinations.map((d) => d.name).join(", ")}`];
  if (r.wheelchairBoarding !== null) lines.push(`Wheelchair boarding: ${r.wheelchairBoarding ? "yes" : "no"}`);
  if (r.url) lines.push(r.url);
  if (p) {
    const { price, pay, spaces, full, validate, source, sourceUrl } = p.facts;
    lines.push(
      "",
      [p.title, p.detail].filter(Boolean).join(" · "),
      ...price,
      ...pay,
      ...spaces,
      ...full,
      ...validate,
      ...source,
      sourceUrl,
    );
    if (p.demo) lines.push("Demo");
  } else lines.push("", "Parking: WhenBoat has nothing listed here.");
  return [...lines, "", r.link].join("\n");
}

export function renderTerminals(r: TerminalsResult): string {
  const lines = r.terminals.map((t) => {
    const to = t.destinations.map((d) => d.id).join(", ");
    return `${t.id.padEnd(28)} ${t.name}${to ? `\n${"".padEnd(28)} → ${to}` : ""}`;
  });
  if (lines.length === 0) lines.push("No terminal matches.");
  return [...lines, ...(r.source === "bundled" ? ["", BUNDLED_NOTE] : [])].join("\n");
}
