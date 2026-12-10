#!/usr/bin/env node
// Builds the travel-time table (docs/domain/travel-time.md "Precompute
// pipeline") from a local GraphHopper 11.1. Run by hand, never in CI
// or a Worker; it refuses any GraphHopper not on this machine.
//
//   npm run travel -- build    [--terminal SLUG]… [--out DIR] [--skip-validate]
//   npm run travel -- validate [--dir DIR]
//   npm run travel -- snaps    [--terminal SLUG]…
//   npm run travel -- check    [--dir DIR]
//   npm run travel -- ship     [--dir DIR] [--field-checks-open]
//
//   common: [--region sfbay] [--gh http://localhost:8989] [--routing DIR] [--concurrency 8]
//
// build    snap check, trees, ferry check, samples, presence, fill, cells (walk, drive, bike), validation;
//          writes {region}-travel.deflate, .json (sidecar) and -travel-table.json into
//          --out (default service/.data/travel, git-ignored). A complete build also
//          writes the sidecar to service/travel/{region}-travel.json, the committed
//          provenance record published with the method. Exits 1 when validation
//          fails; the sidecar lists every failure. --terminal builds a partial (smoke)
//          table that `ship` refuses.
// validate re-runs validation on a built table and rewrites its sidecar (and the
//          committed provenance copy when the build is complete).
// snaps    prints every access point's snaps (step 3) without building.
// check    the CI checks on one folder (no routing).
// ship     copies a checked, validated, complete build into the app and web folders. It first
//          re-runs the field checks that need no router (ground truth, landmarks) against the
//          committed files. --field-checks-open ships a build whose validation fails only because
//          the ground truth or landmarks are still open: every automated check (format,
//          size, checksums, ferry, snaps, gate walks, graph consistency at every terminal and
//          mode) must pass, no ground-truth entry may fail without a recorded exception and no
//          placed, set landmark may fail. A graph-consistency sample listed in
//          service/travel/graph-exceptions.json counts as passing only when it matches one
//          recorded failure exactly (terminal, mode, kind, point). It records what is open and
//          what is excepted in the sidecar and in the committed provenance (`fieldChecksOpen`);
//          CI accepts exactly that record and nothing else.
//
// Start GraphHopper first, from service/.data/routing:
//   java -Xmx8g -jar graphhopper/graphhopper-web-11.1.jar server ../../travel/graphhopper.yml

import { copyFileSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parseArgs } from "node:util";
import { checkTable, isNoEstimateLayer, type TravelTable, type TravelTerminal } from "../src/lib/travel/format.ts";
import { BIKE, DRIVE, PIPELINE_CONSTANTS, travelCredits, VALIDATION, WALK } from "../src/lib/travel/constants.ts";
import { e6PerKm } from "../src/lib/travel/grid.ts";
import { SPT_COLUMNS } from "../src/lib/travel/spt.ts";
import { regionById } from "../src/regions/index.ts";
import type { RegionConfig } from "../src/regions/types.ts";
import { SERVICE_ROOT } from "./lib/paths.ts";
import {
  assembleTable,
  bridgeBoxes,
  buildTerminal,
  gtfsFeeds,
  PROFILES,
  readInputs,
  snapCheck,
  travelVersion,
  usesGtfs,
  type BuildContext,
  type RoutingPaths,
  type TerminalReport,
} from "./lib/travel-build.ts";
import {
  checkTravelDir,
  DEFAULT_OUT_DIR,
  decodeTravel,
  encodeTravel,
  sha256,
  sidecarFor,
  sidecarText,
  TRAVEL_DESTINATIONS,
  travelFileName,
  travelSidecarName,
  travelTableName,
  fieldChecksRecord,
  fieldChecksOutstanding,
  graphExceptionProblems,
  validationProblems,
  type GateWalk,
  type GraphExceptionsFile,
  type SnapRecord,
  type TravelSidecar,
} from "./lib/travel-files.ts";
import { GraphHopper } from "./lib/travel-gh.ts";
import {
  checkGroundTruth,
  checkLandmarks,
  graphConsistency,
  readJson,
  type GroundTruthFile,
  type LandmarksFile,
  type ValidationReport,
} from "./lib/travel-validate.ts";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    region: { type: "string", default: "sfbay" },
    terminal: { type: "string", multiple: true },
    out: { type: "string" },
    dir: { type: "string" },
    gh: { type: "string", default: "http://localhost:8989" },
    routing: { type: "string" },
    concurrency: { type: "string", default: "8" },
    "skip-validate": { type: "boolean", default: false },
    "field-checks-open": { type: "boolean", default: false },
  },
});

function fail(message: string): never {
  console.error(`error: ${message}`);
  process.exit(1);
}

const log = (m: string): void => {
  console.error(m);
};

const region: RegionConfig = regionById(values.region) ?? fail(`unknown region ${values.region}`);
const concurrency = Number(values.concurrency);
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 32) fail("--concurrency must be 1–32");
const paths: RoutingPaths = {
  routingDir: values.routing ?? join(SERVICE_ROOT, ".data", "routing"),
  configDir: join(SERVICE_ROOT, "travel"),
  serviceRoot: SERVICE_ROOT,
};
const jar = join(paths.routingDir, "graphhopper", "graphhopper-web-11.1.jar");

function slugs(): string[] {
  const all = Object.keys(region.access ?? {}).sort();
  if (all.length === 0) fail(`${region.id} has no access points`);
  const picked = values.terminal ?? all;
  for (const s of picked) if (!all.includes(s)) fail(`no access entry for ${s} (have: ${all.join(", ")})`);
  return [...picked].sort();
}

/** The committed provenance record: the sidecar of the last complete build. */
const provenancePath = (): string => join(paths.configDir, travelSidecarName(region.id));

function writeAtomic(path: string, data: string | Uint8Array): void {
  const tmp = `${path}.tmp-${process.pid}`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

/** sha256 of the pipeline's own source, for the sidecar (the method is published). */
function scriptHashes(): Record<string, string> {
  const files = [
    "tools/travel-table.ts",
    ...readdirSync(join(SERVICE_ROOT, "tools", "lib"))
      .filter((f) => f.startsWith("travel-"))
      .map((f) => `tools/lib/${f}`),
    ...readdirSync(join(SERVICE_ROOT, "src", "lib", "travel")).map((f) => `src/lib/travel/${f}`),
  ].sort();
  return Object.fromEntries(files.map((f) => [f, sha256(readFileSync(join(SERVICE_ROOT, f)))]));
}

async function connect(): Promise<GraphHopper> {
  const gh = new GraphHopper(values.gh);
  let info;
  try {
    info = await gh.info();
  } catch (e) {
    fail(
      `no GraphHopper at ${values.gh} (${(e as Error).message}). Start it from service/.data/routing:\n  java -Xmx8g -jar graphhopper/graphhopper-web-11.1.jar server ../../travel/graphhopper.yml`,
    );
  }
  if (info.version !== "11.1") fail(`GraphHopper ${info.version}, expected 11.1`);
  const names = info.profiles.map((p) => p.name);
  const missing = [...PROFILES.walk, ...PROFILES.drive, ...PROFILES.bike].filter((p) => !names.includes(p));
  if (missing.length > 0)
    fail(`the server has no ${missing.join(", ")} profile: start it with service/travel/graphhopper.yml`);
  return gh;
}

/** Each terminal's gate walks in walk-gate order (what each gate's hi adds), for validation. */
function boardMetres(walks: readonly GateWalk[]): Map<string, number[]> {
  const out = new Map<string, number[]>();
  for (const w of walks) out.set(w.terminal, [...(out.get(w.terminal) ?? []), w.metres]);
  return out;
}

/** The field checks that need no router, against the committed ground truth and landmarks. */
function fieldChecks(table: TravelTable): Pick<ValidationReport, "groundTruth" | "landmarks"> {
  return {
    groundTruth: checkGroundTruth(
      table,
      region,
      readJson(join(paths.configDir, "ground-truth.json")) as GroundTruthFile,
    ),
    landmarks: checkLandmarks(table, readJson(join(paths.configDir, "landmarks.json")) as LandmarksFile),
  };
}

async function validate(gh: GraphHopper, table: TravelTable, walks: readonly GateWalk[]): Promise<ValidationReport> {
  const graph = [];
  const board = boardMetres(walks);
  for (const slug of Object.keys(table.terminals).sort())
    for (const mode of ["walk", "drive", "bike"] as const) {
      // A walk-only terminal has no drive estimate to compare: its drive layer is 254 everywhere.
      const term = table.terminals[slug];
      if (mode === "bike" && !term?.bike) continue;
      // A terminal no bike reaches (`bike: []`) has no bike estimate to compare either.
      if (mode === "bike" && term?.bike && isNoEstimateLayer(term.bike)) {
        log(`validate ${slug} bike: no bike reaches it, nothing to compare`);
        continue;
      }
      if (mode === "drive" && term && isNoEstimateLayer(term.drive)) {
        log(`validate ${slug} drive: walk-only (no road reaches it), nothing to compare`);
        continue;
      }
      const r = await graphConsistency(gh, table, slug, mode, bridgeBoxes(region), concurrency, board.get(slug) ?? []);
      log(
        `validate ${slug} ${mode}: ${r.compared} compared (${r.dropped} dropped, off ${JSON.stringify(r.off)}), hi ${(r.hiRate * 100).toFixed(2)}%, lo ${(r.loRate * 100).toFixed(2)}%, reach ${(r.reachRate * 100).toFixed(2)}%${r.passed ? "" : " FAIL"} (hi with the snap offset ${(r.hiWithSnapRate * 100).toFixed(2)}%)`,
      );
      graph.push(r);
    }
  const { groundTruth, landmarks } = fieldChecks(table);
  return {
    passed: graph.every((g) => g.passed) && groundTruth.passed && landmarks.passed,
    graph,
    groundTruth,
    landmarks,
  };
}

function summary(sidecar: TravelSidecar, written: string): Record<string, unknown> {
  const v = sidecar.validation;
  return {
    region: sidecar.region,
    version: sidecar.version,
    terminals: sidecar.terminals,
    partial: sidecar.partial,
    bytes: { deflate: sidecar.files.deflate.bytes, json: sidecar.files.table.bytes },
    checks: { ferryRows: sidecar.checks.ferryRows, maxSnapM: sidecar.checks.maxSnapM, ok: sidecar.checks.ok },
    validation: v && {
      passed: v.passed,
      graph: v.graph.map((g) => ({
        terminal: g.terminal,
        mode: g.mode,
        compared: g.compared,
        hi: g.hiRate,
        lo: g.loRate,
        reach: g.reachRate,
        failures: g.failures.length,
        passed: g.passed,
        hiWithSnap: g.hiWithSnapRate,
      })),
      groundTruth: {
        walks: v.groundTruth.walks,
        drives: v.groundTruth.drives,
        rides: v.groundTruth.rides,
        complete: v.groundTruth.complete,
        failures: v.groundTruth.failures.length,
      },
      landmarks: {
        checked: v.landmarks.checked,
        pending: v.landmarks.pending.length,
        unset: v.landmarks.unset,
        failures: v.landmarks.failures,
      },
    },
    gateWalks: (sidecar.checks.gateWalks ?? []).map((w) => `${w.terminal} ${w.point}: ${w.metres} m to ${w.boardRef}`),
    fieldChecksOpen: sidecar.fieldChecksOpen ?? null,
    written,
  };
}

async function build(): Promise<void> {
  const picked = slugs();
  const partial = picked.length !== Object.keys(region.access ?? {}).length;
  log(`inputs: hashing ${relative(SERVICE_ROOT, paths.routingDir)} …`);
  const inputs = await readInputs(paths, jar);
  const gh = await connect();
  const info = await gh.info();
  if (typeof info.road_data_timestamp === "string" && info.road_data_timestamp !== inputs.extract.dataDate)
    fail(`the server's data date ${info.road_data_timestamp} is not the graph's ${inputs.extract.dataDate}`);
  const version = await travelVersion(inputs, region, picked);
  log(`version ${version} (extract md5 ${inputs.extract.md5}, data date ${inputs.extract.dataDate})`);
  const ctx: BuildContext = { gh, region, bridges: bridgeBoxes(region), concurrency, log };
  const terminals: Record<string, TravelTerminal> = {};
  const reports: TerminalReport[] = [];
  const snaps: SnapRecord[] = [];
  const gateWalks: GateWalk[] = [];
  let ferryRows = 0;
  for (const slug of picked) {
    const access = region.access?.[slug];
    if (!access) fail(`no access entry for ${slug}`);
    const started = Date.now();
    const t = await buildTerminal(ctx, slug, access);
    terminals[slug] = t.terminal;
    reports.push(t.report);
    snaps.push(...t.snaps);
    gateWalks.push(...t.gateWalks);
    ferryRows += t.ferryRows;
    log(
      `${slug}: walk ${JSON.stringify(t.report.cells.walk)}, drive ${JSON.stringify(t.report.cells.drive)}, bike ${JSON.stringify(t.report.cells.bike)} in ${((Date.now() - started) / 1000).toFixed(0)} s`,
    );
  }
  const pickedAccess = picked.flatMap((s) => (region.access?.[s] ? [region.access[s]] : []));
  const gtfsPoints = usesGtfs(pickedAccess);
  const feeds = gtfsFeeds(pickedAccess);
  const table = assembleTable(region.id, version, terminals, travelCredits(gtfsPoints, feeds));
  const problems = checkTable(table);
  if (problems.length > 0) fail(`table: ${problems.join("; ")}`);
  const validation = values["skip-validate"] ? null : await validate(gh, table, gateWalks);
  const encoded = encodeTravel(table);
  if (JSON.stringify(decodeTravel(encoded.deflated)) !== encoded.json) fail("round trip changed the table");
  const sidecar = sidecarFor(table, encoded, {
    partial,
    gtfsPoints,
    gtfsFeeds: feeds,
    snaps,
    gateWalks,
    ferryRows,
    validation,
    provenance: {
      extract: inputs.extract,
      graphhopper: {
        ...inputs.graphhopper,
        builtInModels: inputs.builtInModels,
        spt: {
          reverseFlow: true,
          columns: SPT_COLUMNS,
          walkDistanceLimitM: WALK.distanceLimitM,
          driveTimeLimitS: DRIVE.timeLimitS,
          bikeTimeLimitS: BIKE.timeLimitS,
          // SPTResource 11.1 traverses edge-based when the profile has turn costs (car does).
          traversal: {
            foot: "node-based",
            foot_lo: "node-based",
            car: "edge-based (turn costs)",
            car_lo: "node-based",
            bike: "node-based",
            bike_lo: "node-based",
          },
        },
      },
      config: inputs.config,
      script: scriptHashes(),
      constants: PIPELINE_CONSTANTS,
      access: Object.fromEntries(picked.map((s) => [s, region.access?.[s]])),
      bridges: region.bridges ?? [],
      terminals: reports,
      calls: gh.calls,
    },
  });
  const out = values.out ?? join(SERVICE_ROOT, DEFAULT_OUT_DIR);
  mkdirSync(out, { recursive: true });
  writeAtomic(join(out, travelFileName(region.id)), encoded.deflated);
  writeAtomic(join(out, travelTableName(region.id)), encoded.raw);
  writeAtomic(join(out, travelSidecarName(region.id)), sidecarText(sidecar));
  if (!partial) writeAtomic(provenancePath(), sidecarText(sidecar));
  console.log(JSON.stringify(summary(sidecar, relative(process.cwd(), out) || "."), null, 2));
  if (validation && !validation.passed) fail("validation did not pass (every failure is in the sidecar)");
}

function readBuild(dir: string): { table: TravelTable; sidecar: TravelSidecar } {
  const table = decodeTravel(new Uint8Array(readFileSync(join(dir, travelFileName(region.id)))));
  const sidecar = JSON.parse(readFileSync(join(dir, travelSidecarName(region.id)), "utf8")) as TravelSidecar;
  return { table, sidecar };
}

async function revalidate(): Promise<void> {
  const dir = values.dir ?? join(SERVICE_ROOT, DEFAULT_OUT_DIR);
  const { table, sidecar } = readBuild(dir);
  const gh = await connect();
  sidecar.validation = await validate(gh, table, sidecar.checks.gateWalks ?? []);
  // Shipping decides whether a build goes out with field checks open; a new validation clears that.
  delete sidecar.fieldChecksOpen;
  writeAtomic(join(dir, travelSidecarName(region.id)), sidecarText(sidecar));
  if (!sidecar.partial) writeAtomic(provenancePath(), sidecarText(sidecar));
  console.log(JSON.stringify(summary(sidecar, dir), null, 2));
  if (!sidecar.validation.passed) fail("validation did not pass (every failure is in the sidecar)");
}

async function snapsOnly(): Promise<void> {
  const gh = await connect();
  const ctx: BuildContext = { gh, region, bridges: bridgeBoxes(region), concurrency, log };
  const out: SnapRecord[] = [];
  for (const slug of slugs()) {
    const a = region.access?.[slug];
    if (!a) continue;
    const at = a.drive?.e6[0] ?? a.walk[0]?.e6[0] ?? 0;
    const perKm = e6PerKm(at - 200_000, at + 200_000);
    for (const [i, p] of a.walk.entries())
      for (const profile of PROFILES.walk) out.push(await snapCheck(ctx, slug, "walk", p, i, profile, perKm));
    if (a.drive)
      for (const profile of PROFILES.drive) out.push(await snapCheck(ctx, slug, "drive", a.drive, 0, profile, perKm));
    for (const [i, p] of (a.bike ?? a.walk).entries())
      for (const profile of PROFILES.bike) out.push(await snapCheck(ctx, slug, "bike", p, i, profile, perKm));
  }
  console.log(JSON.stringify(out, null, 2));
  if (out.some((s) => !s.ok)) fail("a snap moved more than the limit");
}

function check(): void {
  const dir = values.dir ?? join(SERVICE_ROOT, DEFAULT_OUT_DIR);
  const problems = checkTravelDir(dir, region.id, { plainTable: true });
  if (problems.length > 0) fail(`\n  ${problems.join("\n  ")}`);
  console.log(`${dir}: ok`);
}

function ship(): void {
  const dir = values.dir ?? join(SERVICE_ROOT, DEFAULT_OUT_DIR);
  const { table, sidecar } = readBuild(dir);
  const v = sidecar.validation;
  if (!v) fail("refusing to ship: the build was not validated (run npm run travel -- validate)");
  // The ground truth and landmark files may have changed since the build: re-run their pure checks.
  const field = fieldChecks(table);
  v.groundTruth = field.groundTruth;
  v.landmarks = field.landmarks;
  v.passed = v.graph.every((g) => g.passed) && field.groundTruth.passed && field.landmarks.passed;
  delete sidecar.fieldChecksOpen;
  if (!v.passed && values["field-checks-open"]) {
    if (!fieldChecksOutstanding(v)) fail("refusing to ship: validation failed, and no field check is open");
    const { exceptions } = readJson(join(paths.configDir, "graph-exceptions.json")) as GraphExceptionsFile;
    const stale = graphExceptionProblems(exceptions, v);
    if (stale.length > 0) fail(`refusing to ship (service/travel/graph-exceptions.json):\n  ${stale.join("\n  ")}`);
    sidecar.fieldChecksOpen = fieldChecksRecord(v, exceptions);
  }
  const blocking = validationProblems(sidecar, table);
  if (blocking.length > 0)
    fail(
      `refusing to ship:\n  ${blocking.join("\n  ")}${values["field-checks-open"] || v.passed ? "" : "\n(--field-checks-open ships a beta while only the ground truth and landmarks are open)"}`,
    );
  writeAtomic(join(dir, travelSidecarName(region.id)), sidecarText(sidecar));
  const problems = checkTravelDir(dir, region.id, { plainTable: true });
  if (problems.length > 0) fail(`refusing to ship:\n  ${problems.join("\n  ")}`);
  if (!sidecar.partial) writeAtomic(provenancePath(), sidecarText(sidecar));
  for (const e of sidecar.fieldChecksOpen?.graphExceptions ?? [])
    log(`excepted graph-consistency sample: ${e.terminal} ${e.mode} ${e.kind} [${e.point.join(", ")}] (${e.reason})`);
  if (sidecar.fieldChecksOpen)
    log(
      `shipping with field checks open: ground truth ${v.groundTruth.walks}/${VALIDATION.groundTruthWalks} walks, ${v.groundTruth.drives}/${VALIDATION.groundTruthDrives} drives, ${v.groundTruth.rides}/${VALIDATION.groundTruthRides} rides; landmarks unplaced ${sidecar.fieldChecksOpen.landmarks.unplaced.join(", ") || "none"}; unset ${sidecar.fieldChecksOpen.landmarks.unset.map((u) => u.id).join(", ") || "none"}`,
    );
  const root = join(SERVICE_ROOT, "..");
  for (const d of TRAVEL_DESTINATIONS) {
    const to = join(root, d.dir);
    mkdirSync(to, { recursive: true });
    const files = [
      travelFileName(region.id),
      travelSidecarName(region.id),
      ...(d.plainTable ? [travelTableName(region.id)] : []),
    ];
    for (const f of files) copyFileSync(join(dir, f), join(to, f));
    log(`${d.dir}: ${files.join(", ")}`);
  }
}

const command = positionals[0];
try {
  if (command === "build") await build();
  else if (command === "validate") await revalidate();
  else if (command === "snaps") await snapsOnly();
  else if (command === "check") check();
  else if (command === "ship") ship();
  else fail("usage: npm run travel -- <build|validate|snaps|check|ship> [options] (see tools/travel-table.ts)");
} catch (e) {
  fail((e as Error).message);
}
