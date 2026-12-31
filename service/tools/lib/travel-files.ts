// Writes, copies and checks the travel table's three files. Rules:
// docs/domain/travel-time.md "Format", "Where it ships" and "CI (no routing)".
//   {region}-travel.deflate     raw DEFLATE (RFC 1951) of the UTF-8 table JSON; apps and both websites
//   {region}-travel.json        sidecar: version, checksums, provenance, license, decoding note, validation
//   {region}-travel-table.json  the same JSON, inflated; websites only (the plain copy)
// Everything here is local file work; nothing routes.

import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { constants, deflateRawSync, inflateRawSync } from "node:zlib";
import {
  FEED_CREDITS,
  GTFS_CREDIT,
  SIZE_BUDGET_BYTES,
  SNAP_MAX_M,
  TRAVEL_API_VERSION,
  TRAVEL_ATTRIBUTION,
  TRAVEL_ATTRIBUTION_URL,
  TRAVEL_CREDITS,
  TRAVEL_LICENSE,
  TRAVEL_NOTICE,
  travelAttribution,
  travelCredits,
  VALIDATION,
} from "../../src/lib/travel/constants.ts";
import { checkTable, isNoEstimateLayer, tableJson, type TravelTable } from "../../src/lib/travel/format.ts";
import { bikeShoreProblems, type GraphCheck, type PointFailure, type ValidationReport } from "./travel-validate.ts";

/** Repo-relative folders that receive the table; only the websites get the plain inflated copy. */
export const TRAVEL_DESTINATIONS = [
  // WhenBoat on iPhone, iPad and Mac (the Mac app carries it unread) and Woodstock (iOS).
  { dir: "apple/WhenBoat/Resources/Travel", plainTable: false },
  // Both Android flavors (WhenBoat and Woodstock).
  { dir: "android/app/src/main/assets/travel", plainTable: false },
  // whenboat.app serves web/public/ as-is; whenboat.com copies these through SHARED.
  { dir: "web/public/data", plainTable: true },
] as const;

/** Where `npm run travel -- build` writes by default (git-ignored). */
export const DEFAULT_OUT_DIR = ".data/travel";

export const travelFileName = (region: string): string => `${region}-travel.deflate`;
export const travelSidecarName = (region: string): string => `${region}-travel.json`;
export const travelTableName = (region: string): string => `${region}-travel-table.json`;

/** The public, unrestricted copies on whenboat.com. */
export const TRAVEL_OFFER_BASE = "https://whenboat.com/data/";
export const travelOfferUrls = (region: string): string[] =>
  [travelTableName(region), travelFileName(region), travelSidecarName(region)].map((f) => TRAVEL_OFFER_BASE + f);

export const TRAVEL_FORMAT_NOTE =
  "raw DEFLATE (RFC 1951, no zlib or gzip header) of UTF-8 JSON {apiVersion, region, version, synthetic, license, attribution, attributionUrl, notice, terminals}; inflate, then parse the JSON. Layer lo/hi are base64 byte arrays, one byte per cell, index = row × cols + col, row 0 southernmost; 0–253 data, 254 no estimate, 255 no network. The plain copy is the same JSON, inflated.";

export interface EncodedTravel {
  json: string;
  raw: Uint8Array;
  deflated: Uint8Array;
}

export function encodeTravel(table: TravelTable): EncodedTravel {
  const json = tableJson(table);
  const raw = new Uint8Array(Buffer.from(json, "utf8"));
  const d = deflateRawSync(raw, { level: constants.Z_BEST_COMPRESSION, memLevel: 9 });
  return { json, raw, deflated: new Uint8Array(d.buffer, d.byteOffset, d.byteLength) };
}

export function decodeTravel(bytes: Uint8Array): TravelTable {
  return JSON.parse(inflateRawSync(bytes).toString("utf8")) as TravelTable;
}

export const sha256 = (data: Uint8Array | string): string => createHash("sha256").update(data).digest("hex");

export interface SnapRecord {
  terminal: string;
  /** "walk Gate E" or "drive". */
  point: string;
  source: string;
  ref: string;
  e6: [number, number];
  profile: string;
  /** `/route`'s snap of the point (the check), and the tree root `/spt` actually used. */
  routeSnapE6: [number, number] | null;
  routeSnapM: number | null;
  sptRootE6: [number, number] | null;
  sptRootM: number | null;
  /** `/nearest`, logged beside it (no profile, no snap preventions). */
  nearestE6: [number, number] | null;
  nearestM: number | null;
  ok: boolean;
}

/**
 * One walk gate's walk from where its `foot` tree starts to where riders board
 * (tools/lib/travel-build.ts `gateWalk`). `metres` is added to the gate's `hi`.
 */
export interface GateWalk {
  terminal: string;
  /** "walk Gate E" or "walk #1". */
  point: string;
  /** The `foot` tree's root (where routing starts). */
  fromE6: [number, number];
  /** Where riders board: the gate's platform stop, or the access point itself. */
  boardE6: [number, number];
  boardSource: string;
  boardRef: string;
  straightM: number;
  /** `foot_lo` route plus both snap offsets; null when the root is the boarding point. */
  routeM: number | null;
  /** max(straight, route), rounded up: what the gate's `hi` adds. */
  metres: number;
}

/**
 * One graph-consistency sample accepted as failing, with the reason
 * (`service/travel/graph-exceptions.json`). It matches a recorded failure only
 * exactly: the same terminal, mode, kind and point. A toll-bridge failure is
 * never excepted.
 */
export interface GraphException {
  terminal: string;
  mode: "walk" | "drive" | "bike";
  kind: "hi" | "lo" | "reach";
  point: [number, number];
  reason: string;
  /** YYYY-MM-DD. */
  date: string;
  approvedBy: string;
}

export interface GraphExceptionsFile {
  exceptions: GraphException[];
}

/**
 * Recorded by `ship --field-checks-open` (docs/data-pipeline.md "Travel-time
 * table"): the table shipped as a beta with every automated check passed
 * (format, size, checksums, ferry, snaps, gate walks, graph consistency at
 * every terminal and mode, apart from the samples in `graphExceptions`)
 * while the field checks are still open. It names exactly what is open and
 * what is excepted; CI accepts the build only while both match this record
 * and nothing else failed.
 */
export interface FieldChecksOpen {
  mode: "field-checks-open";
  note: string;
  /** The graph-consistency samples accepted as failing, copied from `service/travel/graph-exceptions.json`. */
  graphExceptions: GraphException[];
  groundTruth: {
    walks: number;
    drives: number;
    rides: number;
    drivesAtPeak: number;
    needWalks: number;
    needDrives: number;
    needRides: number;
    uncoveredTerminals: string[];
  };
  landmarks: {
    /** Landmarks not placed yet. */
    unplaced: string[];
    /** Placed landmarks whose expectation isn't set yet, with what the table gives today. */
    unset: { id: string; problem: string | null }[];
  };
}

const FIELD_CHECKS_OPEN_NOTE =
  "The field checks are not complete: the timed walks, drives and rides (groundTruth) and the landmark checks listed here have not all been done, so the validation result above stays passed: false until they are.";

const COUNT_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];

/** The published note: what passed, which route samples are excepted, and what is open. */
export function fieldChecksNote(excepted: readonly GraphException[]): string {
  if (excepted.length === 0) return `Beta. Every automated check passed. ${FIELD_CHECKS_OPEN_NOTE}`;
  const modes = [...new Set(excepted.map((e) => e.mode))].sort();
  const parts = modes.map((m) => {
    const n = excepted.filter((e) => e.mode === m).length;
    return `${COUNT_WORDS[n] ?? n} ${m}-route sample${n === 1 ? "" : "s"}`;
  });
  return `Beta. Every automated check passed except ${parts.join(" and ")}, recorded with ${excepted.length === 1 ? "its reason" : "their reasons"} in service/travel/graph-exceptions.json. ${FIELD_CHECKS_OPEN_NOTE}`;
}

export interface TravelSidecar {
  apiVersion: number;
  region: string;
  version: string;
  file: string;
  plainFile: string;
  format: string;
  synthetic: boolean;
  /** Built for some terminals only (`--terminal`): a smoke build, never shipped. */
  partial: boolean;
  terminals: string[];
  license: { name: string; url: string };
  attribution: string[];
  attributionUrl: string;
  notice: string;
  offer: string[];
  files: { deflate: { sha256: string; bytes: number }; table: { sha256: string; bytes: number } };
  provenance: Record<string, unknown>;
  checks: {
    ferryRows: number;
    maxSnapM: number;
    snapLimitM: number;
    ok: boolean;
    snaps: SnapRecord[];
    /**
     * Per walk gate, the walk past the routed point to where riders board
     * (added to hi). Absent in builds from before gate walks (TRAVEL_VERSION
     * 2), which CI refuses.
     */
    gateWalks?: GateWalk[];
  };
  validation: ValidationReport | null;
  /** Present only when shipped with `--field-checks-open`; see FieldChecksOpen. */
  fieldChecksOpen?: FieldChecksOpen;
}

export function sidecarFor(
  table: TravelTable,
  encoded: EncodedTravel,
  opts: {
    partial: boolean;
    gtfsPoints: boolean;
    /** Other sources whose GTFS gave an access point (AccessPoint.feed). */
    gtfsFeeds?: readonly string[];
    provenance: Record<string, unknown>;
    snaps: SnapRecord[];
    gateWalks: GateWalk[];
    ferryRows: number;
    validation: ValidationReport | null;
  },
): TravelSidecar {
  const maxSnapM = Math.max(0, ...opts.snaps.flatMap((s) => [s.routeSnapM ?? 0, s.sptRootM ?? 0]));
  return {
    apiVersion: TRAVEL_API_VERSION,
    region: table.region,
    version: table.version,
    file: travelFileName(table.region),
    plainFile: travelTableName(table.region),
    format: TRAVEL_FORMAT_NOTE,
    synthetic: table.synthetic,
    partial: opts.partial,
    terminals: Object.keys(table.terminals).sort(),
    license: { ...TRAVEL_LICENSE },
    // The same credits as the table's own attribution, joined: OpenStreetMap's, then
    // "Terminal locations: <operator>" for each operator feed a point came from.
    attribution: travelCredits(opts.gtfsPoints, opts.gtfsFeeds ?? []),
    attributionUrl: TRAVEL_ATTRIBUTION_URL,
    notice: TRAVEL_NOTICE,
    offer: travelOfferUrls(table.region),
    files: {
      deflate: { sha256: sha256(encoded.deflated), bytes: encoded.deflated.length },
      table: { sha256: sha256(encoded.raw), bytes: encoded.raw.length },
    },
    provenance: opts.provenance,
    checks: {
      ferryRows: opts.ferryRows,
      maxSnapM: Math.round(maxSnapM * 10) / 10,
      snapLimitM: SNAP_MAX_M,
      ok: opts.ferryRows === 0 && opts.snaps.every((s) => s.ok) && gateWalkProblems(opts.gateWalks).length === 0,
      snaps: opts.snaps.map((s) => ({ ...s })),
      gateWalks: opts.gateWalks.map((w) => ({ ...w })),
    },
    validation: opts.validation,
  };
}

export const sidecarText = (s: TravelSidecar): string => `${JSON.stringify(s, null, 2)}\n`;

/**
 * The checks CI runs on one folder (no routing): the deflate inflates to a
 * sound table that matches the sidecar's checksums and sizes, synthetic is
 * false, the format is known, the size is within budget, the sidecar shows no
 * ferry edge and every snap within 25 m, and the build validated. With
 * `plainTable`, `{region}-travel-table.json` must equal the inflated JSON.
 */
export function checkTravelDir(dir: string, region: string, opts: { plainTable: boolean }): string[] {
  const problems: string[] = [];
  const at = (f: string) => join(dir, f);
  const deflatePath = at(travelFileName(region));
  const sidecarPath = at(travelSidecarName(region));
  if (!existsSync(deflatePath) || !existsSync(sidecarPath)) return [`${dir}: missing .deflate or .json`];
  const deflated = new Uint8Array(readFileSync(deflatePath));
  const sidecar = JSON.parse(readFileSync(sidecarPath, "utf8")) as TravelSidecar;
  let raw: Uint8Array;
  let table: TravelTable;
  try {
    raw = new Uint8Array(inflateRawSync(deflated));
    table = JSON.parse(Buffer.from(raw).toString("utf8")) as TravelTable;
  } catch (e) {
    return [`${dir}: does not inflate to JSON (${(e as Error).message})`];
  }
  problems.push(...checkTable(table).map((p) => `${dir}: ${p}`));
  if (table.synthetic) problems.push(`${dir}: synthetic is true`);
  if (table.region !== region) problems.push(`${dir}: region ${table.region}`);
  if (deflated.length > SIZE_BUDGET_BYTES)
    problems.push(`${dir}: ${deflated.length} B over the ${SIZE_BUDGET_BYTES} B budget`);
  if (Buffer.from(raw).toString("utf8") !== tableJson(table)) problems.push(`${dir}: JSON is not in canonical form`);
  if (table.license.name !== TRAVEL_LICENSE.name) problems.push(`${dir}: license ${table.license.name}`);
  problems.push(...attributionProblems(table, sidecar).map((p) => `${dir}: ${p}`));
  if (sidecar.version !== table.version || sidecar.apiVersion !== table.apiVersion)
    problems.push(`${dir}: sidecar is for ${sidecar.version}`);
  if (sidecar.files.deflate.sha256 !== sha256(deflated) || sidecar.files.deflate.bytes !== deflated.length)
    problems.push(`${dir}: sidecar deflate sha256/bytes do not match`);
  if (sidecar.files.table.sha256 !== sha256(raw) || sidecar.files.table.bytes !== raw.length)
    problems.push(`${dir}: sidecar table sha256/bytes do not match`);
  if (sidecar.partial) problems.push(`${dir}: partial (smoke) build`);
  if (sidecar.checks.ferryRows !== 0) problems.push(`${dir}: ${sidecar.checks.ferryRows} ferry rows`);
  if (!sidecar.checks.ok || sidecar.checks.snaps.some((s) => !s.ok) || sidecar.checks.maxSnapM > SNAP_MAX_M)
    problems.push(`${dir}: a snap moved more than ${SNAP_MAX_M} m`);
  problems.push(...gateWalkProblems(sidecar.checks.gateWalks ?? [], table).map((p) => `${dir}: ${p}`));
  problems.push(...bikeShoreProblems(table).map((p) => `${dir}: ${p}`));
  problems.push(...validationProblems(sidecar, table).map((p) => `${dir}: ${p}`));
  if (opts.plainTable) {
    const plainPath = at(travelTableName(region));
    if (!existsSync(plainPath)) problems.push(`${dir}: missing ${travelTableName(region)}`);
    else if (!Buffer.from(readFileSync(plainPath)).equals(Buffer.from(raw)))
      problems.push(`${dir}: ${travelTableName(region)} differs from the inflated .deflate`);
  }
  return problems;
}

/** Every copy under `root`: the checks above per folder, plus byte-identical copies. */
export function checkTravelCopies(root: string, region: string): string[] {
  const problems: string[] = [];
  const bytes = new Map<string, string>();
  for (const d of TRAVEL_DESTINATIONS) {
    const dir = join(root, d.dir);
    problems.push(...checkTravelDir(dir, region, { plainTable: d.plainTable }));
    for (const f of [travelFileName(region), travelSidecarName(region)]) {
      const p = join(dir, f);
      if (!existsSync(p)) continue;
      const h = sha256(new Uint8Array(readFileSync(p)));
      const seen = bytes.get(f);
      if (seen === undefined) bytes.set(f, h);
      else if (seen !== h) problems.push(`${d.dir}/${f} differs from the other copies`);
    }
  }
  return problems;
}

/** Repo-relative paths of every shipped copy (for CI path filters and the notices test). */
export function travelShippedPaths(region: string): string[] {
  return TRAVEL_DESTINATIONS.flatMap((d) => [
    `${d.dir}/${travelFileName(region)}`,
    `${d.dir}/${travelSidecarName(region)}`,
    ...(d.plainTable ? [`${d.dir}/${travelTableName(region)}`] : []),
  ]);
}

/**
 * The table's attribution is the sidecar's credits joined, OpenStreetMap's
 * first, only known credits, and the operator's whenever an access point (or
 * boarding point) in the recorded provenance came from its GTFS.
 */
function attributionProblems(table: TravelTable, sidecar: TravelSidecar): string[] {
  const credits = sidecar.attribution;
  const out: string[] = [];
  const known = TRAVEL_CREDITS;
  if (!Array.isArray(credits) || credits[0] !== TRAVEL_ATTRIBUTION || credits.some((c) => !known.includes(c)))
    out.push(`sidecar attribution ${JSON.stringify(credits)}`);
  else if (table.attribution !== travelAttribution(credits))
    out.push(`table attribution ${JSON.stringify(table.attribution)} is not the sidecar's credits`);
  for (const credit of gtfsCreditsOf(recordedAccess(sidecar)))
    if (!credits.includes(credit)) out.push(`attribution lacks "${credit}"`);
  return out;
}

interface RecordedPoint {
  source?: string;
  feed?: string;
  board?: RecordedPoint;
}
type RecordedAccess = Record<
  string,
  { walk?: RecordedPoint[]; drive?: RecordedPoint | null; bike?: RecordedPoint[] | null } | null
>;

/** The access points the build recorded in its provenance, by table key. */
const recordedAccess = (sidecar: TravelSidecar): RecordedAccess =>
  (sidecar.provenance as { access?: RecordedAccess }).access ?? {};

/** The credit each recorded GTFS point (or boarding point) calls for; an unknown feed's is named as such. */
function gtfsCreditsOf(access: RecordedAccess): string[] {
  const out = new Set<string>();
  for (const a of Object.values(access)) {
    const points = [...(a?.walk ?? []), ...(a?.drive ? [a.drive] : []), ...(a?.bike ?? [])];
    for (const p of [...points, ...points.flatMap((x) => (x.board ? [x.board] : []))])
      if (p.source === "gtfs")
        out.add(p.feed === undefined ? GTFS_CREDIT : (FEED_CREDITS[p.feed] ?? `a credit for feed ${p.feed}`));
  }
  return [...out];
}

/**
 * Gate walks are sound (finite, at least the straight line and the route),
 * and, with `table`, every walk gate of every terminal has one.
 */
export function gateWalkProblems(walks: readonly GateWalk[], table?: TravelTable): string[] {
  const out: string[] = [];
  for (const w of walks)
    if (
      !Number.isSafeInteger(w.metres) ||
      w.metres < 0 ||
      w.metres < w.straightM ||
      (w.routeM !== null && w.metres < w.routeM)
    )
      out.push(`gate walk ${w.terminal} ${w.point}: ${w.metres} m`);
  if (table)
    for (const [slug, term] of Object.entries(table.terminals)) {
      const n = walks.filter((w) => w.terminal === slug).length;
      if (n !== term.walk.pointsE6.length)
        out.push(`${slug}: ${n} gate walks for ${term.walk.pointsE6.length} walk gates (built before gate walks?)`);
    }
  return out;
}

const sameException = (e: GraphException, g: GraphCheck, f: PointFailure): boolean =>
  e.terminal === g.terminal &&
  e.mode === g.mode &&
  e.kind === f.kind &&
  e.point[0] === f.point[0] &&
  e.point[1] === f.point[1];

/**
 * Whether a failed graph check passes once the excepted samples count as
 * passing. At least one exception must match one of its failures. The rates
 * are recomputed from `compared` and the failures, and must agree with the
 * recorded ones; a toll-bridge failure never passes.
 */
function passesWithExceptions(g: GraphCheck, excepted: readonly GraphException[]): boolean {
  if (g.compared === 0 || g.failures.some((f) => f.kind === "bridge")) return false;
  if (!g.failures.some((f) => excepted.some((e) => sameException(e, g, f)))) return false;
  const rate = (kind: PointFailure["kind"], recorded: number, target: number): boolean => {
    const failed = g.failures.filter((f) => f.kind === kind);
    if (Math.abs((g.compared - failed.length) / g.compared - recorded) > 1e-9) return false;
    const left = failed.filter((f) => !excepted.some((e) => sameException(e, g, f))).length;
    return (g.compared - left) / g.compared >= target;
  };
  return (
    rate("hi", g.hiRate, VALIDATION.targetHi) &&
    rate("lo", g.loRate, VALIDATION.targetLo) &&
    rate("reach", g.reachRate, VALIDATION.targetReach)
  );
}

/**
 * Problems with recorded graph exceptions: each is well-formed and matches
 * exactly one recorded failure. An entry that matches nothing is stale.
 */
export function graphExceptionProblems(excepted: readonly GraphException[], v: ValidationReport): string[] {
  const out: string[] = [];
  for (const e of excepted) {
    // Read from a hand-edited file: check every field's shape before trusting the type.
    const raw = e as Partial<Record<keyof GraphException, unknown>>;
    const name = `graph exception ${String(raw.terminal)} ${String(raw.mode)} ${String(raw.kind)} ${JSON.stringify(raw.point)}`;
    const text = (x: unknown): boolean => typeof x === "string" && x.trim() !== "";
    if (
      !text(raw.terminal) ||
      !["walk", "drive", "bike"].includes(raw.mode as string) ||
      !["hi", "lo", "reach"].includes(raw.kind as string) ||
      !Array.isArray(raw.point) ||
      raw.point.length !== 2 ||
      !raw.point.every((x) => Number.isSafeInteger(x)) ||
      !text(raw.reason) ||
      !text(raw.approvedBy) ||
      typeof raw.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(raw.date)
    ) {
      out.push(`${name}: needs a mode, a kind of hi, lo or reach, an integer point, a reason, a date and an approver`);
      continue;
    }
    const matches = v.graph.flatMap((g) => g.failures.filter((f) => sameException(e, g, f)));
    if (matches.length !== 1) out.push(`${name}: matches ${matches.length} recorded failures, not exactly one`);
  }
  return out;
}

/**
 * Graph consistency ran and passed for every terminal and mode in the table
 * (bike wherever the terminal has a bike layer), counting only the samples
 * in `excepted` as passing. The one exception is the
 * drive layer of a walk-only terminal: the build recorded `drive: null` for
 * it (no road reaches it) and the layer is 254 in every cell, so there is no
 * estimate to compare. A layer that is all 254 without that record, or a
 * recorded walk-only terminal with drive data, fails.
 */
function graphProblems(
  v: ValidationReport,
  table: TravelTable,
  access: RecordedAccess,
  excepted: readonly GraphException[],
): string[] {
  const out: string[] = [];
  for (const slug of Object.keys(table.terminals).sort())
    for (const mode of ["walk", "drive", "bike"] as const) {
      const g = v.graph.find((x) => x.terminal === slug && x.mode === mode);
      const term = table.terminals[slug];
      if (mode === "bike" && !term?.bike) {
        if (g) out.push(`${slug}: a bike graph-consistency check, but no bike layer`);
        continue;
      }
      // As walk-only's drive: a terminal recorded with no bike points (`bike: []`) has a bike
      // layer of 254 in every cell and nothing to compare; anything else is checked.
      if (mode === "bike" && term?.bike) {
        const recorded = access[slug]?.bike;
        const noBike = Array.isArray(recorded) && recorded.length === 0;
        const empty = isNoEstimateLayer(term.bike);
        if (noBike !== empty) {
          out.push(
            noBike
              ? `${slug}: recorded with no bike points, but its bike layer has estimates`
              : `${slug}: its bike layer gives no estimate anywhere, and the build doesn't record it as having no bike points`,
          );
          continue;
        }
        if (noBike) {
          if (g) out.push(`${slug}: a bike graph-consistency check for a terminal no bike reaches`);
          continue;
        }
      }
      if (mode === "drive" && term) {
        const walkOnly = access[slug]?.drive === null;
        const empty = isNoEstimateLayer(term.drive);
        if (walkOnly !== empty) {
          out.push(
            walkOnly
              ? `${slug}: recorded as walk-only, but its drive layer has estimates`
              : `${slug}: its drive layer gives no estimate anywhere, and the build doesn't record it as walk-only`,
          );
          continue;
        }
        if (walkOnly) {
          if (g) out.push(`${slug}: a drive graph-consistency check for a walk-only terminal`);
          continue;
        }
      }
      if (!g) out.push(`no graph-consistency check for ${slug} ${mode}`);
      else if (g.compared === 0 || (!g.passed && !passesWithExceptions(g, excepted)))
        out.push(
          `graph consistency failed for ${slug} ${mode} (hi ${g.hiRate}, lo ${g.loRate}, reach ${g.reachRate}, ${g.failures.length} failures)`,
        );
    }
  return out;
}

/** The field-checks-open record a validation implies (which field checks are open, which samples are excepted). */
export function fieldChecksRecord(v: ValidationReport, excepted: readonly GraphException[] = []): FieldChecksOpen {
  return {
    mode: "field-checks-open",
    note: fieldChecksNote(excepted),
    graphExceptions: excepted.map((e) => ({ ...e, point: [e.point[0], e.point[1]] })),
    groundTruth: {
      walks: v.groundTruth.walks,
      drives: v.groundTruth.drives,
      rides: v.groundTruth.rides,
      drivesAtPeak: v.groundTruth.drivesAtPeak,
      needWalks: VALIDATION.groundTruthWalks,
      needDrives: VALIDATION.groundTruthDrives,
      needRides: VALIDATION.groundTruthRides,
      uncoveredTerminals: [...v.groundTruth.uncoveredTerminals].sort(),
    },
    landmarks: {
      unplaced: [...v.landmarks.pending].sort(),
      unset: [...v.landmarks.unset].sort((a, b) => a.id.localeCompare(b.id)),
    },
  };
}

/** Whether the validation leaves any field check open (incomplete ground truth, unplaced or unset landmarks). */
export const fieldChecksOutstanding = (v: ValidationReport): boolean =>
  !v.groundTruth.complete || v.landmarks.pending.length > 0 || v.landmarks.unset.length > 0;

/**
 * The validation part of the CI checks. A validated build passes. A build
 * shipped with `--field-checks-open` passes only when every automated check
 * passed (graph consistency at every terminal and mode, apart from the
 * samples its record excepts, each matching one recorded failure exactly),
 * no ground-truth entry fails without a recorded exception, no placed
 * landmark with a set expectation fails, some field check really is open,
 * and the record says exactly what that is. Anything else is damage.
 */
export function validationProblems(sidecar: TravelSidecar, table: TravelTable): string[] {
  const v = sidecar.validation;
  if (!v) return ["validation did not pass (not validated)"];
  const rec = sidecar.fieldChecksOpen;
  const excepted = rec?.graphExceptions ?? [];
  const out = [...graphExceptionProblems(excepted, v), ...graphProblems(v, table, recordedAccess(sidecar), excepted)];
  if (v.passed) {
    if (rec) out.push("records field checks as pending, but validation passed");
    return out;
  }
  if (!rec) return [...out, "validation did not pass"];
  if ((rec.mode as string) !== "field-checks-open") out.push(`unknown ship mode ${rec.mode}`);
  for (const f of v.groundTruth.failures)
    if (f.excepted === null) out.push(`ground truth ${f.id}: ${f.problem} (no exception recorded)`);
  for (const f of v.landmarks.failures) out.push(`landmark ${f.id}: ${f.problem}`);
  if (!fieldChecksOutstanding(v)) out.push("validation did not pass, and no field check is open");
  const want = fieldChecksRecord(v, excepted);
  const open = (r: FieldChecksOpen) =>
    JSON.stringify({ note: r.note, groundTruth: r.groundTruth, landmarks: r.landmarks });
  if (open(rec) !== open(want))
    out.push("the field-checks-open record does not match the validation (re-run ship --field-checks-open)");
  return out;
}
