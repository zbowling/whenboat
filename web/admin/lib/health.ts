// What the overview says about the service: one line per part, and the
// sentence at the top. Plain functions of the API's answers.
// Rules: docs/platforms/admin.md, "Pages".
import type { Flags, Status } from "./api";
import { ago, at, day, dayBefore, daysUntil } from "./time";

export interface Line {
  part: string;
  /** What it is doing, in a few words. */
  says: string;
  detail: string;
  /** Someone should look at it. */
  attention: boolean;
}

/** The API's own `/health` warns this many days before a timetable ends. */
const COVERAGE_WARNING_DAYS = 7;

/** A switch publishes the app pack under a revision above this (service/src/lib/content/flags.ts). */
const SWITCHED = 1_000_000;

export function lines(s: Status, now: number): Line[] {
  const out: Line[] = [];
  /** The first day without a timetable. */
  const end = s.timetable?.coverageEnd ?? null;
  if (!s.timetable || !end) {
    out.push({
      part: "Timetable",
      says: "Nothing published",
      detail: "The apps use the copy they came with.",
      attention: true,
    });
  } else {
    const soon = s.timetable.operators.filter(
      (o) => o.coverageEnd !== null && daysUntil(o.coverageEnd, now, s.timeZone) <= COVERAGE_WARNING_DAYS,
    );
    const left = daysUntil(end, now, s.timeZone);
    out.push({
      part: "Timetable",
      says: left <= 0 ? `Ended ${day(end)}` : `Good through ${day(dayBefore(end))}`,
      detail: soon.length
        ? soon.map((o) => `${o.name} ends ${day(dayBefore(o.coverageEnd ?? ""))}`).join(", ")
        : `Published ${at(s.timetable.publishedAt, s.timeZone)}`,
      attention: left <= COVERAGE_WARNING_DAYS || soon.length > 0,
    });
  }
  const { consecutiveFailures: failures, lastFailureAt, lastError } = s.ingest;
  out.push({
    part: "Nightly import",
    says: failures > 0 ? `Failed ${failures} ${failures === 1 ? "time" : "times"} in a row` : "Working",
    detail:
      failures > 0
        ? (lastError ?? "No reason recorded")
        : lastFailureAt
          ? `Last failed ${ago(now - Date.parse(lastFailureAt))}`
          : "No failure recorded",
    attention: failures > 0,
  });
  const live = s.liveTimes;
  out.push({
    part: "Live times",
    says:
      !live || live.status === "none"
        ? "Off"
        : { fresh: "Up to date", stale: "Falling behind", unavailable: "Not available" }[live.status],
    detail: live?.observedAt ? `Last heard ${ago(now - Date.parse(live.observedAt))}` : "No feed is read here",
    attention: live?.status === "stale" || live?.status === "unavailable",
  });
  const { whenboat, woodstock } = s.routeAlerts.appleDevices;
  out.push({
    part: "Route alerts",
    says: s.routeAlerts.sendingOn ? "Sending" : "Sending is off",
    detail: `${whenboat} Apple devices with WhenBoat, ${woodstock} with Woodstock`,
    attention: false,
  });
  const names = { bay: "3D map", region: "Travel times", app: "Words and settings" };
  const published = s.packs.filter((p) => p.revision !== null);
  out.push({
    part: "App content",
    says: published.length ? `${published.length} of ${s.packs.length} published` : "None published",
    detail: published.length
      ? published
          .map((p) =>
            (p.revision ?? 0) > SWITCHED ? `${names[p.name]} with switches` : `${names[p.name]} revision ${p.revision}`,
          )
          .join(", ")
      : "The apps use the copies they came with",
    attention: false,
  });
  return out;
}

const list = (words: string[]) =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1] ?? ""}`;

/** The top of the overview: how the service is, when the API still answers, and how many features are off. */
export function headline(all: Line[], flags: Flags, answering: boolean): [string, string] {
  const bad = all.filter((l) => l.attention).map((l) => l.part.toLowerCase());
  const first = !answering
    ? "The API isn’t answering."
    : bad.length
      ? `${list(bad).replace(/^./, (c) => c.toUpperCase())} ${bad.length === 1 ? "needs" : "need"} a look.`
      : "Everything is running.";
  const off = flags.flags.filter((f) => f.value === false).length;
  return [first, off === 0 ? "Every feature is on." : `${off} ${off === 1 ? "feature is" : "features are"} off.`];
}
