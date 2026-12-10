// The travel table's files and the CI checks that need no router
// (docs/domain/travel-time.md "CI (no routing)"): a synthetic build written to
// a temporary folder passes and each kind of damage fails; the committed copies
// in the app and web folders pass once they ship; the landmarks and
// ground truth are well-formed and evaluate as pure lookups.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { NO_ESTIMATE, NO_NETWORK, SIZE_BUDGET_BYTES, VALIDATION } from "../../src/lib/travel/constants.ts";
import { decodeLayer, type TravelTable } from "../../src/lib/travel/format.ts";
import { toE6, type E6 } from "../../src/lib/travel/grid.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import {
  checkTravelCopies,
  checkTravelDir,
  decodeTravel,
  encodeTravel,
  fieldChecksNote,
  fieldChecksRecord,
  sidecarFor,
  sidecarText,
  TRAVEL_DESTINATIONS,
  TRAVEL_OFFER_BASE,
  travelFileName,
  travelShippedPaths,
  travelSidecarName,
  travelTableName,
  type GateWalk,
  type GraphException,
  type GraphExceptionsFile,
  type SnapRecord,
  type TravelSidecar,
} from "../../tools/lib/travel-files.ts";
import {
  bikeShoreProblems,
  checkGroundTruth,
  checkLandmarks,
  nearMask,
  prng,
  samplePoints,
  type GraphCheck,
  type GroundTruthFile,
  type LandmarksFile,
  type ValidationReport,
} from "../../tools/lib/travel-validate.ts";
import { SERVICE_ROOT } from "./feeds.ts";
import { fakeTable, fakeTerminal, noise, type Fill } from "./travel-helpers.ts";

const REPO = join(SERVICE_ROOT, "..");
const tmp = mkdtempSync(join(tmpdir(), "whenboat-travel-"));
afterAll(() => {
  rmSync(tmp, { recursive: true, force: true });
});

const GATE: E6 = [37_794_170, -122_277_730];
const graphCheck = (mode: "walk" | "drive" | "bike"): GraphCheck => ({
  terminal: "jack-london-water-shuttle",
  mode,
  points: 1000,
  dropped: 0,
  off: {},
  compared: 900,
  hiRate: 1,
  loRate: 1,
  reachRate: 1,
  passed: true,
  failures: [],
  hiWithSnapRate: 1,
  hiWithSnapMisses: [],
});
const PASSED: ValidationReport = {
  passed: true,
  graph: [graphCheck("walk"), graphCheck("drive")],
  groundTruth: {
    walks: 30,
    drives: 10,
    rides: 10,
    drivesAtPeak: 5,
    uncoveredTerminals: [],
    complete: true,
    failures: [],
    passed: true,
  },
  landmarks: { checked: 0, pending: [], unset: [], skipped: [], failures: [], passed: true },
};
/** Field checks open: no ground truth, one landmark unplaced and one placeholder range. */
const FIELD_CHECKS_LEFT: ValidationReport = {
  passed: false,
  graph: [graphCheck("walk"), graphCheck("drive")],
  groundTruth: {
    walks: 0,
    drives: 0,
    rides: 0,
    drivesAtPeak: 0,
    uncoveredTerminals: ["jack-london-water-shuttle"],
    complete: false,
    failures: [],
    passed: false,
  },
  landmarks: {
    checked: 1,
    pending: ["unplaced"],
    unset: [{ id: "placeholder", problem: "reach 2 min outside 3–10" }],
    skipped: [],
    failures: [],
    passed: false,
  },
};
const FAILURE: GraphCheck["failures"][number] = {
  point: [37_833_315, -122_229_009],
  kind: "hi",
  loC: 23,
  hiC: 53,
  reach: 23,
  trueLo: 1_597_305,
  trueHi: Infinity,
  snapM: 0,
};
const EXCEPTION: GraphException = {
  terminal: "jack-london-water-shuttle",
  mode: "bike",
  kind: "hi",
  point: [37_833_315, -122_229_009],
  reason: "No bike route from where the point snaps.",
  date: "2026-12-09",
  approvedBy: "owner",
};
const GATE_WALK: GateWalk = {
  terminal: "jack-london-water-shuttle",
  point: "walk #1",
  fromE6: GATE,
  boardE6: GATE,
  boardSource: "gtfs",
  boardRef: "stop",
  straightM: 0,
  routeM: null,
  metres: 0,
};
const SNAP: SnapRecord = {
  terminal: "t",
  point: "walk #1",
  source: "gtfs",
  ref: "stop",
  e6: GATE,
  profile: "foot",
  routeSnapE6: GATE,
  routeSnapM: 1.5,
  sptRootE6: GATE,
  sptRootM: 1.5,
  nearestE6: GATE,
  nearestM: 1,
  ok: true,
};

/** Walk: water south of row 20, a fence east of col 50, paths of 20–30 units elsewhere. */
const walkFill = (r: number, c: number): [number, number] =>
  r < 20 ? [NO_NETWORK, NO_NETWORK] : c > 50 ? [NO_ESTIMATE, NO_ESTIMATE] : [20, 30];

function writeBuild(dir: string, table: TravelTable, edit: (s: TravelSidecar) => void = () => undefined): void {
  mkdirSync(dir, { recursive: true });
  const enc = encodeTravel(table);
  const sidecar = sidecarFor(table, enc, {
    partial: false,
    gtfsPoints: true,
    provenance: {},
    snaps: [SNAP],
    gateWalks: [GATE_WALK],
    ferryRows: 0,
    // A copy: the damage cases below edit the sidecar's validation in place.
    validation: structuredClone(PASSED),
  });
  edit(sidecar);
  writeFileSync(join(dir, travelFileName("sfbay")), enc.deflated);
  writeFileSync(join(dir, travelSidecarName("sfbay")), sidecarText(sidecar));
  writeFileSync(join(dir, travelTableName("sfbay")), enc.raw);
}

const table = fakeTable({ "jack-london-water-shuttle": fakeTerminal(GATE, walkFill, () => [5, 20]) });
let n = 0;
const fresh = (t: TravelTable = table, edit?: (s: TravelSidecar) => void): string => {
  const dir = join(tmp, `build-${n++}`);
  writeBuild(dir, t, edit);
  return dir;
};

describe("the three files", () => {
  it("deflate to exactly the canonical JSON, with the sidecar naming license, offer and decoding", () => {
    const enc = encodeTravel(table);
    expect(decodeTravel(enc.deflated)).toEqual(JSON.parse(enc.json));
    expect(Buffer.from(enc.raw).toString("utf8")).toBe(enc.json);
    const s = sidecarFor(table, enc, {
      partial: false,
      gtfsPoints: true,
      provenance: {},
      snaps: [SNAP],
      gateWalks: [GATE_WALK],
      ferryRows: 0,
      validation: null,
    });
    expect(s.license).toEqual({ name: "ODbL-1.0", url: "https://opendatacommons.org/licenses/odbl/1-0/" });
    expect(s.attribution).toEqual(["© OpenStreetMap contributors", "Terminal locations: San Francisco Bay Ferry"]);
    expect(s.offer).toEqual([
      "https://whenboat.com/data/sfbay-travel-table.json",
      "https://whenboat.com/data/sfbay-travel.deflate",
      "https://whenboat.com/data/sfbay-travel.json",
    ]);
    expect(s.format).toMatch(/raw DEFLATE.*no zlib or gzip header/);
    // Same table, same bytes.
    expect(encodeTravel(structuredClone(table)).deflated).toEqual(enc.deflated);
  });

  it("offers the plain copies on the production site host", () => {
    const domains = JSON.parse(readFileSync(join(REPO, "web/src/data/domains.json"), "utf8")) as { site: string };
    expect(TRAVEL_OFFER_BASE).toBe(`${domains.site}/data/`);
  });
});

describe("CI checks on one folder", () => {
  it("pass a sound, validated, complete build", () => {
    expect(checkTravelDir(fresh(), "sfbay", { plainTable: true })).toEqual([]);
  });

  it("name each kind of damage", () => {
    const problems = (dir: string, plainTable = true) => checkTravelDir(dir, "sfbay", { plainTable }).join("; ");
    const corrupt = fresh();
    const bytes = readFileSync(join(corrupt, travelFileName("sfbay")));
    bytes[10] = (bytes[10] ?? 0) ^ 0xff;
    writeFileSync(join(corrupt, travelFileName("sfbay")), bytes);
    expect(problems(corrupt)).toMatch(/inflate|sha256/);

    const plain = fresh();
    writeFileSync(join(plain, travelTableName("sfbay")), "{}");
    expect(problems(plain)).toMatch(/differs from the inflated/);
    rmSync(join(plain, travelTableName("sfbay")));
    expect(problems(plain)).toMatch(/missing sfbay-travel-table.json/);
    expect(problems(plain, false)).not.toMatch(/table.json/);

    expect(problems(fresh({ ...table, synthetic: true }))).toMatch(/synthetic is true/);
    expect(problems(fresh({ ...table, apiVersion: 2 }))).toMatch(/apiVersion 2/);
    expect(problems(fresh(table, (s) => (s.files.deflate.bytes += 1)))).toMatch(/deflate sha256\/bytes/);
    expect(problems(fresh(table, (s) => (s.version = "tt-261205-ffffffff")))).toMatch(/sidecar is for/);
    expect(problems(fresh(table, (s) => (s.partial = true)))).toMatch(/partial/);
    expect(problems(fresh(table, (s) => (s.checks.ferryRows = 3)))).toMatch(/3 ferry rows/);
    expect(problems(fresh(table, (s) => (s.checks.snaps[0]!.ok = false)))).toMatch(/snap moved more than 25 m/);
    expect(problems(fresh(table, (s) => (s.checks.maxSnapM = 25.1)))).toMatch(/snap moved/);
    expect(problems(fresh(table, (s) => (s.validation = null)))).toMatch(/validation did not pass/);
    // The table's own attribution carries the sidecar's credits (OpenStreetMap, then the operator's GTFS).
    expect(problems(fresh({ ...table, attribution: "© OpenStreetMap contributors" }))).toMatch(/table attribution/);
    expect(problems(fresh(table, (s) => (s.attribution = ["Terminal locations: San Francisco Bay Ferry"])))).toMatch(
      /sidecar attribution/,
    );
    const osmOnly = { ...table, attribution: "© OpenStreetMap contributors" };
    expect(
      problems(
        fresh(osmOnly, (s) => {
          s.attribution = ["© OpenStreetMap contributors"];
          s.provenance = { access: { t: { walk: [{ source: "gtfs" }] } } };
        }),
      ),
    ).toMatch(/lacks "Terminal locations: San Francisco Bay Ferry"/);
    expect(
      problems(fresh(osmOnly, (s) => (s.attribution = ["© OpenStreetMap contributors"]))),
      "an OSM-only build needs no operator credit",
    ).toBe("");
    // A point from another operator's feed calls for that operator's credit (a boarding point too),
    // and a feed nobody wrote a credit for can't pass.
    const ggPoint = { source: "gtfs", feed: "goldengateferry" };
    expect(problems(fresh(table, (s) => (s.provenance = { access: { t: { walk: [ggPoint] } } })))).toMatch(
      /lacks "Terminal locations: Golden Gate Ferry"/,
    );
    expect(
      problems(
        fresh(
          table,
          (s) => (s.provenance = { access: { t: { walk: [{ source: "osm", board: ggPoint }], drive: null } } }),
        ),
      ),
    ).toMatch(/lacks "Terminal locations: Golden Gate Ferry"/);
    expect(
      problems(fresh(table, (s) => (s.provenance = { access: { t: { walk: [{ source: "gtfs", feed: "x" }] } } }))),
    ).toMatch(/lacks "a credit for feed x"/);
    const both = {
      ...table,
      attribution:
        "© OpenStreetMap contributors; Terminal locations: San Francisco Bay Ferry; Terminal locations: Golden Gate Ferry",
    };
    const bothCredits = (s: TravelSidecar): void => {
      s.attribution = [
        "© OpenStreetMap contributors",
        "Terminal locations: San Francisco Bay Ferry",
        "Terminal locations: Golden Gate Ferry",
      ];
      s.provenance = { access: { t: { walk: [{ source: "gtfs" }, ggPoint] } } };
    };
    expect(problems(fresh(both, bothCredits)), "both operators' stops, both credits").toBe("");
    // Gate walks: every walk gate has one, and none is shorter than its straight line or route.
    expect(problems(fresh(table, (s) => (s.checks.gateWalks = [])))).toMatch(/0 gate walks for 1 walk gates/);
    expect(problems(fresh(table, (s) => (s.checks.gateWalks![0]!.routeM = 12)))).toMatch(/gate walk .*: 0 m/);
    // Graph consistency must have run and passed for every terminal and mode.
    expect(problems(fresh(table, (s) => s.validation!.graph.pop()))).toMatch(/no graph-consistency check for .* drive/);
    expect(problems(fresh(table, (s) => (s.validation!.graph[0]!.passed = false)))).toMatch(/graph consistency failed/);
  });

  it("accept a walk-only terminal's empty drive layer only as the build recorded it", () => {
    const problems = (dir: string) => checkTravelDir(dir, "sfbay", { plainTable: true }).join("; ");
    const SLUG = "jack-london-water-shuttle";
    const island = fakeTable({ [SLUG]: fakeTerminal(GATE, walkFill, () => [NO_ESTIMATE, NO_ESTIMATE]) });
    const walkOnly = (s: TravelSidecar): void => {
      s.provenance = { access: { [SLUG]: { walk: [{ source: "osm" }], drive: null } } };
      s.validation!.graph = [graphCheck("walk")];
    };
    // Recorded as walk-only, drive all 254, and no drive comparison: sound.
    expect(problems(fresh(island, walkOnly))).toBe("");
    // The walk layer is still checked like any other.
    expect(
      problems(
        fresh(island, (s) => {
          walkOnly(s);
          s.validation!.graph = [];
        }),
      ),
    ).toMatch(/no graph-consistency check for .* walk/);
    // An empty drive layer the build doesn't explain is damage, not a walk-only terminal.
    expect(problems(fresh(island, (s) => (s.validation!.graph = [graphCheck("walk")])))).toMatch(
      /drive layer gives no estimate anywhere, and the build doesn't record it as walk-only/,
    );
    // Recorded as walk-only, yet the table has drive estimates.
    expect(
      problems(
        fresh(table, (s) => (s.provenance = { access: { [SLUG]: { walk: [{ source: "osm" }], drive: null } } })),
      ),
    ).toMatch(/recorded as walk-only, but its drive layer has estimates/);
    // A drive comparison for a terminal with nothing to compare.
    expect(
      problems(
        fresh(island, (s) => {
          walkOnly(s);
          s.validation!.graph.push(graphCheck("drive"));
        }),
      ),
    ).toMatch(/a drive graph-consistency check for a walk-only terminal/);
  });

  it("want a bike graph-consistency check wherever the table has a bike layer, and none where it hasn't", () => {
    const biked = fakeTable({
      "jack-london-water-shuttle": fakeTerminal(
        GATE,
        walkFill,
        () => [5, 20],
        [GATE],
        () => [4, 9],
      ),
    });
    const problems = (dir: string) => checkTravelDir(dir, "sfbay", { plainTable: true }).join("; ");
    const withBike = (s: TravelSidecar) => s.validation!.graph.push(graphCheck("bike"));
    expect(problems(fresh(biked, withBike))).toBe("");
    expect(problems(fresh(biked))).toMatch(/no graph-consistency check for jack-london-water-shuttle bike/);
    expect(
      problems(
        fresh(biked, (s) => {
          withBike(s);
          s.validation!.graph[2]!.passed = false;
        }),
      ),
    ).toMatch(/graph consistency failed for jack-london-water-shuttle bike/);
    // A table built before bike (no layer) needs none, and a bike check there is damage.
    expect(problems(fresh(table))).toBe("");
    expect(problems(fresh(table, withBike))).toMatch(/a bike graph-consistency check, but no bike layer/);
    // A terminal no bike reaches: recorded `bike: []`, its layer 254 everywhere, no comparison.
    const noBike = fakeTable({
      "jack-london-water-shuttle": fakeTerminal(
        GATE,
        walkFill,
        () => [5, 20],
        [GATE],
        () => [NO_ESTIMATE, NO_ESTIMATE],
      ),
    });
    const recorded = (s: TravelSidecar) =>
      (s.provenance = { access: { "jack-london-water-shuttle": { walk: [{ source: "osm" }], bike: [] } } });
    expect(problems(fresh(noBike, recorded))).toBe("");
    expect(problems(fresh(noBike))).toMatch(/bike layer gives no estimate anywhere, and the build doesn't record it/);
    expect(problems(fresh(biked, recorded))).toMatch(/recorded with no bike points, but its bike layer has estimates/);
    expect(
      problems(
        fresh(noBike, (s) => {
          recorded(s);
          withBike(s);
        }),
      ),
    ).toMatch(/a bike graph-consistency check for a terminal no bike reaches/);
  });

  it("fail a table over the 200 KB budget", () => {
    const terminals: Record<string, ReturnType<typeof fakeTerminal>> = {};
    for (let k = 0; k < 11; k++) {
      const next = noise(k + 1);
      const fill = (): [number, number] => {
        const lo = next() % 200;
        return [lo, lo + (next() % 50)];
      };
      terminals[`t${k}`] = fakeTerminal([GATE[0] + k * 10_000, GATE[1]], fill, fill);
    }
    const big = fakeTable(terminals);
    expect(encodeTravel(big).deflated.length).toBeGreaterThan(SIZE_BUDGET_BYTES);
    expect(checkTravelDir(fresh(big), "sfbay", { plainTable: true }).join("; ")).toMatch(/over the 200000 B budget/);
  });
});

describe("field-checks-open (beta) builds", () => {
  const pending = (edit: (s: TravelSidecar) => void = () => undefined) =>
    fresh(table, (s) => {
      s.validation = structuredClone(FIELD_CHECKS_LEFT);
      s.fieldChecksOpen = fieldChecksRecord(s.validation);
      edit(s);
    });
  const problems = (dir: string) => checkTravelDir(dir, "sfbay", { plainTable: true }).join("; ");

  it("pass when only the ground truth and landmarks are open, exactly as recorded", () => {
    expect(problems(pending())).toBe("");
    const rec = fieldChecksRecord(FIELD_CHECKS_LEFT);
    expect(rec.groundTruth).toEqual({
      walks: 0,
      drives: 0,
      rides: 0,
      drivesAtPeak: 0,
      needWalks: 30,
      needDrives: 10,
      needRides: 10,
      uncoveredTerminals: ["jack-london-water-shuttle"],
    });
    expect(rec.landmarks).toEqual({
      unplaced: ["unplaced"],
      unset: [{ id: "placeholder", problem: "reach 2 min outside 3–10" }],
    });
    expect(rec.graphExceptions).toEqual([]);
    // The note is published (whenboat.com/data, linked from /licenses): what is
    // and isn't done, in a reader's words, with no build command or to-do in it.
    expect(rec.note).toMatch(
      /^Beta\. Every automated check passed\. The field checks are not complete: .*passed: false/,
    );
    expect(rec.note).not.toMatch(/to-?do|npm run|--/i);
    const one = fieldChecksRecord(FIELD_CHECKS_LEFT, [EXCEPTION]).note;
    expect(one).toBe(
      "Beta. Every automated check passed except one bike-route sample, recorded with its reason in service/travel/graph-exceptions.json. The field checks are not complete: the timed walks, drives and rides (groundTruth) and the landmark checks listed here have not all been done, so the validation result above stays passed: false until they are.",
    );
    expect(one).not.toMatch(/to-?do|npm run|--/i);
    expect(fieldChecksNote([EXCEPTION, { ...EXCEPTION, kind: "lo" }, { ...EXCEPTION, mode: "walk" }])).toMatch(
      /^Beta\. Every automated check passed except two bike-route samples and one walk-route sample, recorded with their reasons in /,
    );
  });

  it("accept a failed graph check only through exceptions that match its failures exactly", () => {
    // 300 compared, one hi failure: hi 0.99667, under the 0.999 target.
    const failing = (failures: GraphCheck["failures"]): GraphCheck => ({
      ...graphCheck("bike"),
      compared: 300,
      hiRate: (300 - failures.filter((f) => f.kind === "hi").length) / 300,
      loRate: (300 - failures.filter((f) => f.kind === "lo").length) / 300,
      reachRate: (300 - failures.filter((f) => f.kind === "reach").length) / 300,
      passed: false,
      failures,
    });
    const biked = fakeTable({
      "jack-london-water-shuttle": fakeTerminal(
        GATE,
        walkFill,
        () => [5, 20],
        [GATE],
        () => [4, 9],
      ),
    });
    const build = (failures: GraphCheck["failures"], excepted: GraphException[]) =>
      fresh(biked, (s) => {
        s.validation = structuredClone(FIELD_CHECKS_LEFT);
        s.validation.graph.push(failing(failures));
        s.fieldChecksOpen = fieldChecksRecord(s.validation, excepted);
      });
    const listed = FAILURE;
    // The listed failure passes.
    expect(problems(build([listed], [EXCEPTION]))).toBe("");
    // Without the exception it fails.
    expect(problems(build([listed], []))).toMatch(/graph consistency failed for jack-london-water-shuttle bike/);
    // An unlisted failure beside the listed one still fails (two hi failures: 0.9933 even with one excepted).
    const unlisted = { ...FAILURE, point: [37_800_000, -122_270_000] as E6 };
    expect(problems(build([listed, unlisted], [EXCEPTION]))).toMatch(
      /graph consistency failed for jack-london-water-shuttle bike/,
    );
    // An unlisted failure of another kind fails the reach target (1.0) even with the hi one excepted.
    expect(problems(build([listed, { ...FAILURE, kind: "reach" }], [EXCEPTION]))).toMatch(/graph consistency failed/);
    // Only exact matches count: another point (one microdegree off), kind, mode or terminal.
    for (const near of [
      { ...EXCEPTION, point: [EXCEPTION.point[0] + 1, EXCEPTION.point[1]] as [number, number] },
      { ...EXCEPTION, kind: "lo" as const },
      { ...EXCEPTION, mode: "drive" as const },
      { ...EXCEPTION, terminal: "oakland" },
    ])
      expect(problems(build([listed], [near]))).toMatch(/matches 0 recorded failures.*graph consistency failed/);
    // A toll-bridge failure is never excepted.
    expect(problems(build([listed, { ...FAILURE, kind: "bridge" }], [EXCEPTION]))).toMatch(/graph consistency failed/);
    // An entry without a reason, date or approver is refused.
    expect(problems(build([listed], [{ ...EXCEPTION, reason: " " }]))).toMatch(/needs a mode, a kind/);
    expect(problems(build([listed], [{ ...EXCEPTION, date: "Dec 9" }]))).toMatch(/needs a mode, a kind/);
    expect(problems(build([listed], [{ ...EXCEPTION, approvedBy: "" }]))).toMatch(/needs a mode, a kind/);
    // A record whose note doesn't name the exception no longer says what was excepted.
    expect(
      problems(
        fresh(biked, (s) => {
          s.validation = structuredClone(FIELD_CHECKS_LEFT);
          s.validation.graph.push(failing([listed]));
          s.fieldChecksOpen = { ...fieldChecksRecord(s.validation, [EXCEPTION]), note: fieldChecksNote([]) };
        }),
      ),
    ).toMatch(/record does not match/);
    // Rates that disagree with the failures listed are damage.
    expect(
      problems(
        fresh(biked, (s) => {
          s.validation = structuredClone(FIELD_CHECKS_LEFT);
          s.validation.graph.push({ ...failing([listed]), hiRate: 0.99 });
          s.fieldChecksOpen = fieldChecksRecord(s.validation, [EXCEPTION]);
        }),
      ),
    ).toMatch(/graph consistency failed/);
  });

  it("still fail on any other damage", () => {
    // Without the record it's an ordinary failed validation.
    expect(problems(pending((s) => delete s.fieldChecksOpen))).toMatch(/validation did not pass$/);
    // An automated check failing.
    expect(problems(pending((s) => (s.validation!.graph[1]!.passed = false)))).toMatch(/graph consistency failed/);
    expect(problems(pending((s) => (s.checks.ferryRows = 1)))).toMatch(/1 ferry rows/);
    expect(problems(pending((s) => (s.checks.snaps[0]!.ok = false)))).toMatch(/snap moved/);
    expect(problems(pending((s) => (s.partial = true)))).toMatch(/partial/);
    // A placed landmark with a set expectation failing, or a timed trip failing without an exception.
    expect(
      problems(pending((s) => s.validation!.landmarks.failures.push({ id: "treasure", problem: "expected off" }))),
    ).toMatch(/landmark treasure: expected off/);
    expect(
      problems(
        pending((s) => s.validation!.groundTruth.failures.push({ id: "w1", problem: "hi 20 < 25", excepted: null })),
      ),
    ).toMatch(/ground truth w1: hi 20 < 25 \(no exception recorded\)/);
    // A record that no longer says what is open.
    expect(problems(pending((s) => (s.fieldChecksOpen!.landmarks.unplaced = [])))).toMatch(/record does not match/);
    expect(problems(pending((s) => (s.fieldChecksOpen!.groundTruth.walks = 3)))).toMatch(/record does not match/);
    // No field check open, yet validation failed.
    expect(
      problems(
        pending((s) => {
          s.validation!.groundTruth = { ...PASSED.groundTruth };
          s.validation!.landmarks = { ...PASSED.landmarks };
          s.fieldChecksOpen = fieldChecksRecord(s.validation!);
        }),
      ),
    ).toMatch(/no field check is open/);
    // A fully validated build carries no field-checks-open record.
    expect(problems(fresh(table, (s) => (s.fieldChecksOpen = fieldChecksRecord(FIELD_CHECKS_LEFT))))).toMatch(
      /records field checks as pending, but validation passed/,
    );
  });
});

describe("CI checks across copies", () => {
  it("want every destination, byte-identical, with the plain table only on the web", () => {
    const root = join(tmp, "repo");
    for (const d of TRAVEL_DESTINATIONS) {
      writeBuild(join(root, d.dir), table);
      if (!d.plainTable) rmSync(join(root, d.dir, travelTableName("sfbay")));
    }
    expect(checkTravelCopies(root, "sfbay")).toEqual([]);
    const other = fakeTable({ "jack-london-water-shuttle": fakeTerminal(GATE, walkFill, () => [6, 21]) });
    writeBuild(join(root, TRAVEL_DESTINATIONS[1].dir), other);
    expect(checkTravelCopies(root, "sfbay").join("; ")).toMatch(/differs from the other copies/);
  });

  it("names every shipped path (the CI path filters and the notices test read these)", () => {
    expect(travelShippedPaths("sfbay")).toEqual([
      "apple/WhenBoat/Resources/Travel/sfbay-travel.deflate",
      "apple/WhenBoat/Resources/Travel/sfbay-travel.json",
      "android/app/src/main/assets/travel/sfbay-travel.deflate",
      "android/app/src/main/assets/travel/sfbay-travel.json",
      "web/public/data/sfbay-travel.deflate",
      "web/public/data/sfbay-travel.json",
      "web/public/data/sfbay-travel-table.json",
    ]);
  });
});

const landmarks = JSON.parse(readFileSync(join(SERVICE_ROOT, "travel", "landmarks.json"), "utf8")) as LandmarksFile;
const graphExceptions = JSON.parse(
  readFileSync(join(SERVICE_ROOT, "travel", "graph-exceptions.json"), "utf8"),
) as GraphExceptionsFile;
const groundTruth = JSON.parse(
  readFileSync(join(SERVICE_ROOT, "travel", "ground-truth.json"), "utf8"),
) as GroundTruthFile;

describe("landmarks and ground truth", () => {
  it("are well-formed: unique ids, known terminals and modes, points from allowed sources", () => {
    const ids = landmarks.landmarks.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of landmarks.landmarks) {
      expect(Object.keys(sfbay.access ?? {}), l.id).toContain(l.terminal);
      expect(["walk", "drive", "bike"], l.id).toContain(l.mode);
      expect(["osm", "survey", "gtfs"], l.id).toContain(l.source);
      if (l.point !== null)
        expect(
          l.point.every((v) => Number.isSafeInteger(v)),
          l.id,
        ).toBe(true);
      // One expectation; journeyAtMost and journeyBelow only qualify hiMinutesAtMost.
      expect(Object.keys(l.expect).filter((k) => k !== "journeyAtMost" && k !== "journeyBelow").length, l.id).toBe(1);
    }
    for (const e of groundTruth.entries) {
      expect(Object.keys(sfbay.access ?? {}), e.id).toContain(e.terminal);
      expect(
        e.start.every((v) => Math.round(v * 1e4) === v * 1e4),
        `${e.id}: 4 decimals`,
      ).toBe(true);
    }
  });

  const shore = fakeTable({
    "jack-london-water-shuttle": fakeTerminal(
      GATE,
      walkFill,
      (r) => (r < 10 ? [NO_ESTIMATE, NO_ESTIMATE] : [5, 12]),
      [GATE],
      // Bike: water south of row 20, rides of 4–9 min elsewhere.
      (r) => (r < 20 ? [NO_NETWORK, NO_NETWORK] : [4, 9]),
    ),
  });
  const walk = decodeLayer(shore.terminals["jack-london-water-shuttle"]!.walk);
  const inCell = (row: number, col: number): E6 => [
    walk.originE6[0] + Math.floor((row + 0.5) * walk.stepE6[0]),
    walk.originE6[1] + Math.floor((col + 0.5) * walk.stepE6[1]),
  ];

  it("landmarks evaluate as pure lookups at accuracy 10 m: band bounds, off reasons, pending and skipped", () => {
    const file: LandmarksFile = {
      landmarks: [
        {
          id: "band",
          terminal: "jack-london-water-shuttle",
          mode: "walk",
          point: inCell(40, 20),
          source: "osm",
          ref: "",
          expect: { pathMetres: [1000, 1500] },
          why: "",
        },
        {
          id: "too-far",
          terminal: "jack-london-water-shuttle",
          mode: "walk",
          point: inCell(40, 20),
          source: "osm",
          ref: "",
          expect: { hiMetresAtMost: 1000 },
          why: "",
        },
        {
          id: "fence",
          terminal: "jack-london-water-shuttle",
          mode: "walk",
          point: inCell(40, 60),
          source: "osm",
          ref: "",
          expect: { off: "noRoute" },
          why: "",
        },
        {
          id: "water",
          terminal: "jack-london-water-shuttle",
          mode: "walk",
          point: inCell(5, 20),
          source: "osm",
          ref: "",
          expect: { off: "noNetwork" },
          why: "",
        },
        {
          id: "reach",
          terminal: "jack-london-water-shuttle",
          mode: "drive",
          point: GATE,
          source: "gtfs",
          ref: "",
          expect: { reachMinutes: [3, 10] },
          why: "",
        },
        {
          // Bike cell (36, 26): reach max(4, floor(1,787 m / 500)) = 4 min, hi 9 min.
          id: "bike-reach",
          terminal: "jack-london-water-shuttle",
          mode: "bike",
          point: inCell(40, 20),
          source: "osm",
          ref: "",
          expect: { reachMinutesAtLeast: 5 },
          why: "",
        },
        {
          id: "bike-reach-or-off-over-water",
          terminal: "jack-london-water-shuttle",
          mode: "bike",
          point: inCell(5, 20),
          source: "osm",
          ref: "",
          expect: { reachMinutesAtLeastOrOff: 5 },
          why: "No estimate passes.",
        },
        {
          id: "bike-reach-or-off-band",
          terminal: "jack-london-water-shuttle",
          mode: "bike",
          point: inCell(40, 20),
          source: "osm",
          ref: "",
          expect: { reachMinutesAtLeastOrOff: 5 },
          why: "A band must still reach 5 min.",
        },
        {
          id: "bike-hi",
          terminal: "jack-london-water-shuttle",
          mode: "bike",
          point: inCell(40, 20),
          source: "osm",
          ref: "",
          expect: { hiMinutesAtMost: 9 },
          why: "",
        },
        {
          // Drive hi 12 + parking 10 + approach 1 + age pad 3 = 26 at the journey line.
          id: "drive-journey-over",
          terminal: "jack-london-water-shuttle",
          mode: "drive",
          point: inCell(40, 20),
          source: "osm",
          ref: "",
          expect: { hiMinutesAtMost: 12, journeyAtMost: 20 },
          why: "",
        },
        {
          // Bike there: hi 9 + boarding 1 + crossing 2 + age pad 3 = 15, so the drive's 26 isn't below it.
          id: "drive-journey-below-bike",
          terminal: "jack-london-water-shuttle",
          mode: "drive",
          point: inCell(40, 20),
          source: "osm",
          ref: "",
          expect: { hiMinutesAtMost: 12, journeyAtMost: 26, journeyBelow: "bike" },
          why: "",
        },
        {
          id: "pending",
          terminal: "jack-london-water-shuttle",
          mode: "walk",
          point: null,
          source: "survey",
          ref: "",
          expect: { band: true },
          why: "",
        },
        {
          id: "elsewhere",
          terminal: "oakland",
          mode: "walk",
          point: GATE,
          source: "gtfs",
          ref: "",
          expect: { band: true },
          why: "",
        },
      ],
    };
    const r = checkLandmarks(shore, file);
    expect(r.checked).toBe(11);
    expect(r.pending).toEqual(["pending"]);
    expect(r.skipped).toEqual(["elsewhere"]);
    expect(r.failures).toEqual([
      { id: "too-far", problem: "hi 1500 m > 1000 m" },
      { id: "bike-reach", problem: "reach 4 min < 5" },
      { id: "bike-reach-or-off-band", problem: "reach 4 min < 5" },
      { id: "drive-journey-over", problem: "journey 26 min > 20 min" },
      { id: "drive-journey-below-bike", problem: "journey 26 min ≥ bike 15 min" },
    ]);
    expect(r.passed).toBe(false);
  });

  it("bikeShoreProblems: a bike cell at lo 0 with a long hi over a walk cell 1.5 km away is a cell across the water", () => {
    // Bike cell (32, 32) holds walk cells (32..33, 32..33); walk (33, 33) is the far shore (2,000 m).
    const walkFar: Fill = (r, c) => (r === 33 && c === 33 ? [40, 50] : [2, 10]);
    const table = (bike: Fill) =>
      fakeTable({ "jack-london-water-shuttle": fakeTerminal(GATE, walkFar, () => [5, 12], [GATE], bike) });
    const straddle: Fill = (r, c) => (r === 32 && c === 32 ? [0, 20] : [4, 9]);
    expect(bikeShoreProblems(table(straddle))).toEqual([
      "jack-london-water-shuttle: bike cell (32,32) is 0–20 min, and a walk cell in it needs 2000 m (a bike cell across the water)",
    ]);
    // A short hi there is a bike-only link a walker can't use, not a straddle; nor is lo 1.
    expect(bikeShoreProblems(table((r, c) => (r === 32 && c === 32 ? [0, 8] : [4, 9])))).toEqual([]);
    expect(bikeShoreProblems(table((r, c) => (r === 32 && c === 32 ? [1, 20] : [4, 9])))).toEqual([]);
    // The build left it 254: nothing to report.
    expect(bikeShoreProblems(table((r, c) => (r === 32 && c === 32 ? [NO_ESTIMATE, NO_ESTIMATE] : [4, 9])))).toEqual(
      [],
    );
  });

  it("ground truth needs 30 walks, 10 drives (half at peak) and 10 rides over every terminal, and fails a bound unless excepted", () => {
    const start = (p: E6): [number, number] => [Number((p[0] / 1e6).toFixed(4)), Number((p[1] / 1e6).toFixed(4))];
    const at = start(inCell(33, 33));
    expect(toE6(at[0])).toBeGreaterThan(0);
    const walks = Array.from({ length: 30 }, (_, i) => ({
      id: `w${i}`,
      terminal: "jack-london-water-shuttle",
      mode: "walk" as const,
      start: at,
      // loC 20 → lo 10 min, reach 6; hiC 30 → 23 + crossing delay 2 = 25.
      minutes: 15,
      date: "2026-12-10",
    }));
    const drives = Array.from({ length: 10 }, (_, i) => ({
      id: `d${i}`,
      terminal: "jack-london-water-shuttle",
      mode: "drive" as const,
      start: at,
      minutes: 9,
      date: "2026-12-10",
      peak: i < 5,
    }));
    const rides = Array.from({ length: 10 }, (_, i) => ({
      id: `r${i}`,
      terminal: "jack-london-water-shuttle",
      mode: "bike" as const,
      start: at,
      // Timed to where the bike boards: loC 4 → reach 4, lo 4 + boarding 1 = 5; hiC 9 + boarding 1 + crossing 2 = 12.
      minutes: 8,
      date: "2026-12-10",
    }));
    const ok = checkGroundTruth(shore, sfbay, { entries: [...walks, ...drives, ...rides], exceptions: [] });
    expect(ok).toMatchObject({
      walks: 30,
      drives: 10,
      rides: 10,
      drivesAtPeak: 5,
      complete: true,
      failures: [],
      passed: true,
    });
    expect(checkGroundTruth(shore, sfbay, { entries: walks, exceptions: [] }).complete).toBe(false);
    expect(checkGroundTruth(shore, sfbay, { entries: [...walks, ...drives], exceptions: [] }).complete).toBe(false);
    const slow = { ...walks[0]!, id: "slow", minutes: 40 };
    const fast = { ...walks[0]!, id: "fast", minutes: 5 };
    const uphill = { ...rides[0]!, id: "uphill", minutes: 13 };
    const quick = { ...rides[0]!, id: "quick", minutes: 4 };
    const r = checkGroundTruth(shore, sfbay, {
      entries: [...walks, ...drives, ...rides, slow, fast, uphill, quick],
      exceptions: [{ id: "slow", reason: "carried a bike" }],
    });
    expect(r.failures).toEqual([
      { id: "slow", problem: "hi 25 < 40", excepted: "carried a bike" },
      { id: "fast", problem: "reach 6 > 5", excepted: null },
      { id: "fast", problem: "lo 10 > 5", excepted: null },
      { id: "uphill", problem: "hi 12 < 13", excepted: null },
      { id: "quick", problem: "lo 5 > 4", excepted: null },
    ]);
    expect(r.passed).toBe(false);
  });

  it("graph-consistency sampling is deterministic and splits near and far points", () => {
    const term = shore.terminals["jack-london-water-shuttle"]!;
    const mask = nearMask(walk, term.e6PerKm, 125);
    const a = samplePoints(walk, mask, prng("v|t|walk"), VALIDATION.nearPoints, VALIDATION.farPoints);
    const b = samplePoints(walk, mask, prng("v|t|walk"), VALIDATION.nearPoints, VALIDATION.farPoints);
    expect(a).toEqual(b);
    expect(a).toHaveLength(1000);
    // The 254/255 boundaries (row 20, col 50) and the gate's surroundings are near.
    expect(mask[20 * 64 + 10]).toBe(1);
    expect(mask[40 * 64 + 50]).toBe(1);
    expect(mask[63 * 64 + 5]).toBe(0);
  });
});

// The committed copies don't exist until a full, validated build ships
// (`npm run travel -- ship`); from then on every check applies.
const shipped = TRAVEL_DESTINATIONS.some((d) => existsSync(join(REPO, d.dir, travelFileName("sfbay"))));

describe.skipIf(!shipped)("the committed travel table", () => {
  const web = join(REPO, TRAVEL_DESTINATIONS[2].dir);
  const committed = () => decodeTravel(new Uint8Array(readFileSync(join(web, travelFileName("sfbay")))));
  const sidecar = () => JSON.parse(readFileSync(join(web, travelSidecarName("sfbay")), "utf8")) as TravelSidecar;

  it("passes every CI check in every app and web folder", () => {
    expect(checkTravelCopies(REPO, "sfbay")).toEqual([]);
  });

  // `build` refreshes the committed provenance before anything ships, so it
  // may describe a newer build; for the shipped version it is the shipped sidecar.
  it("matches the committed provenance record when that describes the same build", () => {
    const provenance = readFileSync(join(SERVICE_ROOT, "travel", travelSidecarName("sfbay")), "utf8");
    const shippedText = readFileSync(join(web, travelSidecarName("sfbay")), "utf8");
    if ((JSON.parse(provenance) as TravelSidecar).version === sidecar().version) expect(provenance).toBe(shippedText);
  });

  // The landmarks and timed trips, re-run on the committed files. A
  // beta shipped with --field-checks-open may leave open only what its sidecar
  // records (items may close without re-shipping); any failure fails.
  it("passes every landmark; any unplaced or unset one is recorded as pending", () => {
    const r = checkLandmarks(committed(), landmarks);
    expect(r.failures).toEqual([]);
    const rec = sidecar().fieldChecksOpen;
    const open = [...r.pending, ...r.unset.map((u) => u.id)];
    const recorded = rec ? [...rec.landmarks.unplaced, ...rec.landmarks.unset.map((u) => u.id)] : [];
    expect(open.filter((id) => !recorded.includes(id))).toEqual([]);
  });

  // The samples excepted are exactly those in service/travel/graph-exceptions.json, and the note names them.
  it("carries the pipeline's own note and the recorded graph exceptions, word for word, in every committed copy", () => {
    const rec = sidecar().fieldChecksOpen;
    if (!rec) return;
    expect(rec.graphExceptions).toEqual(graphExceptions.exceptions);
    expect(rec.note).toBe(fieldChecksNote(graphExceptions.exceptions));
  });

  it("holds every timed trip, and is complete unless recorded as pending", () => {
    const r = checkGroundTruth(committed(), sfbay, groundTruth);
    expect(r.failures.filter((f) => f.excepted === null)).toEqual([]);
    if (!r.complete) expect(sidecar().fieldChecksOpen?.mode).toBe("field-checks-open");
  });
});

describe.skipIf(shipped)("before the travel table ships", () => {
  it("no app or web folder holds part of it", () => {
    expect(travelShippedPaths("sfbay").filter((p) => existsSync(join(REPO, p)))).toEqual([]);
  });
});
