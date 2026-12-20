// Plain text for a terminal or a chat: the engine's words laid out as the
// board lays them out. The only things added are layout: line breaks, the
// board's ` · ` join, and a marker on the answer's row.

import type { LeaveResult, NoticeView, Result, RowView, TerminalsResult, TimetableResult } from "./core";

const row = (r: RowView) => {
  const words = [r.status, r.arrival, r.estimate].filter(Boolean).join(" · ");
  const day = r.day ? ` ${r.day}` : "";
  return `${r.isAnswer ? "▸" : " "} ${`${r.departs}${day}`.padEnd(14)} ${words}`;
};

const notice = (n: NoticeView) =>
  [`${n.label}: ${n.header}`, n.description, n.url].filter((x): x is string => typeof x === "string" && x !== "");

/** The one line of the CLI's own: said whenever the API couldn't be reached. */
export const BUNDLED_NOTE = "Offline: the timetable bundled with whenboat, without live times or notices.";

const tail = (r: Result) => [...(r.source === "bundled" ? [BUNDLED_NOTE] : []), r.footnote.join(" · "), r.link];

export function renderLeave(r: LeaveResult): string {
  const lines = [r.route, "", r.headline, r.detail];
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
  lines.push("", ...tail(r));
  return lines.join("\n");
}

export function renderTerminals(r: TerminalsResult): string {
  const lines = r.terminals.map((t) => {
    const to = t.destinations.map((d) => d.id).join(", ");
    return `${t.id.padEnd(28)} ${t.name}${to ? `\n${"".padEnd(28)} → ${to}` : ""}`;
  });
  if (lines.length === 0) lines.push("No terminal matches.");
  return [...lines, ...(r.source === "bundled" ? ["", BUNDLED_NOTE] : [])].join("\n");
}
