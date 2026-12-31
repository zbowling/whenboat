// Checks a feed's tables against each other. Any error rejects the whole
// import (docs/data-pipeline.md "Static import", step 3).

import type { Feed } from "./feed.ts";
import type { Issues } from "./issues.ts";

export function validateFeed(feed: Feed, timeZone: string, issues: Issues): void {
  const ok = (table: string) => !feed.unreadable.has(table);
  for (const a of feed.agencies) {
    if (a.timezone !== timeZone)
      issues.error("timezone", "agency.txt", `agency_timezone ${a.timezone} differs from region zone ${timeZone}`);
  }
  const agencyIds = new Set(feed.agencies.map((a) => a.id));
  for (const r of feed.routes.values()) {
    if (ok("agency.txt") && feed.agencies.length > 1 && !agencyIds.has(r.agencyId))
      issues.error(
        "foreign_key",
        "routes.txt",
        `route ${r.id} references unknown agency_id ${r.agencyId || "(empty)"}`,
      );
  }

  for (const s of feed.stops.values()) {
    if (s.parent !== null) {
      const p = feed.stops.get(s.parent);
      if (!p) issues.error("foreign_key", "stops.txt", `stop ${s.id} references unknown parent_station ${s.parent}`);
      else if (p.locationType !== (s.locationType === 4 ? 0 : 1))
        issues.error("bad_value", "stops.txt", `stop ${s.id} parent_station ${s.parent} has the wrong location_type`);
    }
    if (s.locationType < 0 || s.locationType > 4 || !Number.isInteger(s.locationType))
      issues.error("bad_value", "stops.txt", `stop ${s.id} has invalid location_type`);
  }

  const services = new Set<string>();
  for (const c of feed.calendar ?? []) services.add(c.serviceId);
  for (const c of feed.calendarDates) services.add(c.serviceId);

  for (const t of feed.trips.values()) {
    if (ok("routes.txt") && !feed.routes.has(t.routeId))
      issues.error("foreign_key", "trips.txt", `trip ${t.id} references unknown route_id ${t.routeId}`);
    if (ok("calendar.txt") && ok("calendar_dates.txt") && !services.has(t.serviceId))
      issues.error("foreign_key", "trips.txt", `trip ${t.id} references unknown service_id ${t.serviceId}`);
    if (ok("stop_times.txt") && !feed.stopTimes.has(t.id))
      issues.error("no_stop_times", "trips.txt", `trip ${t.id} has no stop_times`);
  }

  for (const [tripId, list] of feed.stopTimes) {
    if (!ok("trips.txt")) break;
    if (!feed.trips.has(tripId)) {
      issues.error("foreign_key", "stop_times.txt", `stop_time references unknown trip_id ${tripId}`, list[0]?.row);
      continue;
    }
    if (list.length < 2)
      issues.error(
        "too_few_stops",
        "stop_times.txt",
        `trip ${tripId} has ${list.length} stop time(s); at least 2 are required`,
        list[0]?.row,
      );
    let lastTime = -1;
    let lastSeq = -1;
    for (const st of list) {
      const stop = feed.stops.get(st.stopId);
      if (!stop && ok("stops.txt"))
        issues.error("foreign_key", "stop_times.txt", `trip ${tripId} references unknown stop_id ${st.stopId}`, st.row);
      else if (stop && stop.locationType !== 0)
        issues.error(
          "bad_value",
          "stop_times.txt",
          `trip ${tripId} stops at ${st.stopId}, which is not a stop/platform (location_type ${stop.locationType})`,
          st.row,
        );
      if (st.seq === lastSeq)
        issues.error("stop_order", "stop_times.txt", `trip ${tripId} repeats stop_sequence ${st.seq}`, st.row);
      lastSeq = st.seq;
      if (st.arr !== null && st.dep !== null && st.dep < st.arr)
        issues.error(
          "stop_order",
          "stop_times.txt",
          `trip ${tripId} departs stop_sequence ${st.seq} before arriving`,
          st.row,
        );
      if (st.arr !== null) {
        if (st.arr < lastTime)
          issues.error(
            "stop_order",
            "stop_times.txt",
            `trip ${tripId} goes back in time at stop_sequence ${st.seq}`,
            st.row,
          );
        lastTime = Math.max(lastTime, st.dep ?? st.arr);
      }
    }
    const first = list[0];
    const last = list[list.length - 1];
    if (first?.dep === null)
      issues.error("missing_value", "stop_times.txt", `trip ${tripId} first stop has no time`, first.row);
    if (last?.arr === null)
      issues.error("missing_value", "stop_times.txt", `trip ${tripId} last stop has no time`, last.row);
  }
}
