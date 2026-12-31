// Reads the CSV of GraphHopper 11.1's `/spt`, one row per shortest-path-tree
// label (docs/domain/travel-time.md "Steps"). With
// `reverse_flow=true` each row is a tree edge from `prev` (nearer the root, the
// access point) to `node`, and `time`/`distance` run from the node to the root.
// Columns confirmed against SPTResource 11.1 (its class names every one below).

/** The columns the precompute asks for, in this order. `time` is milliseconds, `distance` metres. */
export const SPT_COLUMNS = [
  "longitude",
  "latitude",
  "time",
  "distance",
  "prev_longitude",
  "prev_latitude",
  "prev_time",
  "prev_distance",
  "node_id",
  "prev_node_id",
  "edge_id",
  "prev_edge_id",
  "road_environment",
] as const;

export interface SptRow {
  lat: number;
  lon: number;
  timeMs: number;
  distanceM: number;
  /** Null on the root row (the snapped access point). */
  prevLat: number | null;
  prevLon: number | null;
  prevTimeMs: number;
  prevDistanceM: number;
  node: number;
  prevNode: number;
  edge: number;
  prevEdge: number;
  /** Lower-case GraphHopper RoadEnvironment of the edge ("road", "bridge", "ferry", …); empty on the root. */
  roadEnvironment: string;
}

const num = (s: string, line: string): number => {
  const v = Number(s);
  if (s === "" || !Number.isFinite(v)) throw new Error(`spt: bad number ${JSON.stringify(s)} in ${line}`);
  return v;
};

/** Parses one data line. */
export function parseSptLine(line: string): SptRow {
  const f = line.split(",");
  if (f.length !== SPT_COLUMNS.length) throw new Error(`spt: ${f.length} fields in ${line}`);
  const [lon, lat, time, distance, pLon, pLat, pTime, pDistance, node, pNode, edge, pEdge, env] = f as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const root = pLon === "null" || pLat === "null";
  return {
    lat: num(lat, line),
    lon: num(lon, line),
    timeMs: num(time, line),
    distanceM: num(distance, line),
    prevLat: root ? null : num(pLat, line),
    prevLon: root ? null : num(pLon, line),
    prevTimeMs: num(pTime, line),
    prevDistanceM: num(pDistance, line),
    node: num(node, line),
    prevNode: num(pNode, line),
    edge: num(edge, line),
    prevEdge: num(pEdge, line),
    roadEnvironment: env.trim().toLowerCase(),
  };
}

/** Incremental CSV reader: feed text chunks as they arrive, then `end()`. Checks the header. */
export class SptCsvReader {
  private rest = "";
  private header = false;
  private readonly onRow: (row: SptRow) => void;
  rows = 0;

  constructor(onRow: (row: SptRow) => void) {
    this.onRow = onRow;
  }

  push(chunk: string): void {
    const text = this.rest + chunk;
    let start = 0;
    for (;;) {
      const nl = text.indexOf("\n", start);
      if (nl < 0) break;
      this.line(text.slice(start, nl));
      start = nl + 1;
    }
    this.rest = text.slice(start);
  }

  end(): void {
    if (this.rest !== "") this.line(this.rest);
    this.rest = "";
    if (!this.header) throw new Error("spt: empty response");
    if (this.rows === 0) throw new Error("spt: no rows");
  }

  private line(raw: string): void {
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    if (line === "") return;
    if (!this.header) {
      if (line !== SPT_COLUMNS.join(",")) throw new Error(`spt: unexpected header ${line}`);
      this.header = true;
      return;
    }
    this.rows++;
    this.onRow(parseSptLine(line));
  }
}

/** Parses a whole CSV document (tests and small trees). */
export function parseSptCsv(csv: string): SptRow[] {
  const rows: SptRow[] = [];
  const reader = new SptCsvReader((r) => rows.push(r));
  reader.push(csv);
  reader.end();
  return rows;
}
