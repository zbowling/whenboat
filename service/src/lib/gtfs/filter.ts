// Route-type filter (docs/data-pipeline.md "Route filter"). A source whose feed
// also holds other modes (Golden Gate's ZIP is mostly bus) lists the GTFS
// route_type values it wants; everything else is dropped here, before
// parsing, validation, coverage and the version hash. So a bus stop never
// becomes a terminal, a bus trip past midnight or a bus calendar never counts,
// a frequency-based bus trip doesn't refuse the feed, and a bus-only edit
// gives the identical version.
//
// Only rows known to belong to a dropped route go. A trip whose route_id isn't
// in routes.txt, or a stop_time whose trip_id isn't in trips.txt, is kept, so
// validation still rejects the feed for it.

import { columns, CsvError, parseCsv, type CsvTable } from "./csv.ts";

function read(files: Map<string, string>, name: string, required: string[]): CsvTable | null {
  const text = files.get(name);
  if (text === undefined) return null;
  try {
    const t = parseCsv(text, name);
    return required.every((c) => t.header.includes(c)) ? t : null;
  } catch (e) {
    if (e instanceof CsvError) return null;
    throw e;
  }
}

const cell = (v: string): string => (/[",\r\n]/.test(v) || v !== v.trim() ? `"${v.replace(/"/g, '""')}"` : v);

/** Canonical text of a filtered table: LF line ends, fields quoted only when needed. Row order is the feed's. */
function write(t: CsvTable, keep: (row: string[]) => boolean): string {
  const lines = [t.header.map(cell).join(",")];
  for (const r of t.rows) if (keep(r)) lines.push(r.map(cell).join(","));
  return lines.join("\n") + "\n";
}

/**
 * The feed's tables with only the rows the wanted route types use. When
 * routes.txt, trips.txt or stop_times.txt can't be read, the tables come back
 * unchanged and the parser reports the problem.
 */
export function filterByRouteType(files: Map<string, string>, routeTypes: readonly number[]): Map<string, string> {
  const routesT = read(files, "routes.txt", ["route_id", "route_type"]);
  const tripsT = read(files, "trips.txt", ["route_id", "service_id", "trip_id"]);
  const stT = read(files, "stop_times.txt", ["trip_id", "stop_id"]);
  if (!routesT || !tripsT || !stT) return files;
  const wanted = new Set(routeTypes);
  const out = new Map(files);

  const routeCol = columns(routesT);
  const droppedRoutes = new Set<string>();
  for (const r of routesT.rows) {
    const type = routeCol(r, "route_type");
    if (!(/^\d+$/.test(type) && wanted.has(Number(type)))) droppedRoutes.add(routeCol(r, "route_id"));
  }
  out.set(
    "routes.txt",
    write(routesT, (r) => !droppedRoutes.has(routeCol(r, "route_id"))),
  );

  const tripCol = columns(tripsT);
  const droppedTrips = new Set<string>();
  const services = new Set<string>();
  for (const r of tripsT.rows) {
    if (droppedRoutes.has(tripCol(r, "route_id"))) droppedTrips.add(tripCol(r, "trip_id"));
    else services.add(tripCol(r, "service_id"));
  }
  out.set(
    "trips.txt",
    write(tripsT, (r) => !droppedTrips.has(tripCol(r, "trip_id"))),
  );

  const stCol = columns(stT);
  const stops = new Set<string>();
  for (const r of stT.rows) if (!droppedTrips.has(stCol(r, "trip_id"))) stops.add(stCol(r, "stop_id"));
  out.set(
    "stop_times.txt",
    write(stT, (r) => !droppedTrips.has(stCol(r, "trip_id"))),
  );

  const stopsT = read(files, "stops.txt", ["stop_id"]);
  if (stopsT) {
    const col = columns(stopsT);
    const parent = new Map(stopsT.rows.map((r) => [col(r, "stop_id"), col(r, "parent_station")] as const));
    for (const id of [...stops]) {
      // Parents of a kept stop, however deep; a cycle ends at the first repeat.
      for (let p = parent.get(id); p && !stops.has(p); p = parent.get(p)) stops.add(p);
    }
    out.set(
      "stops.txt",
      write(stopsT, (r) => stops.has(col(r, "stop_id"))),
    );
  }

  for (const name of ["calendar.txt", "calendar_dates.txt"]) {
    const t = read(files, name, ["service_id"]);
    if (!t) continue;
    const col = columns(t);
    out.set(
      name,
      write(t, (r) => services.has(col(r, "service_id"))),
    );
  }

  // The tables kept whole are rewritten too, so the version never depends on
  // the feed's line ends or quoting.
  for (const name of ["agency.txt", "feed_info.txt"]) {
    const t = read(files, name, []);
    if (t)
      out.set(
        name,
        write(t, () => true),
      );
  }

  const freqT = read(files, "frequencies.txt", ["trip_id"]);
  if (freqT) {
    const col = columns(freqT);
    out.set(
      "frequencies.txt",
      write(freqT, (r) => !droppedTrips.has(col(r, "trip_id"))),
    );
  }
  return out;
}
