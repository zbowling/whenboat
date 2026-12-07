// Study A, "Quiet tide": fills the page's engine data from the REAL engine.
// Run from web/:   node brand/studies/motion/build-a-quiet-tide.mjs
//
// The page never composes rider-facing words of its own. Every headline,
// detail, next line, note, zone note, row and spoken summary in it comes from
// web/src/lib/engine (computeAnswer, unchanged), evaluated here once per
// second over the study's ranges and stored as runs. The result is inlined
// between the <script id="engine" type="application/json"> tags of
// a-quiet-tide.html, so the page stays one self-contained file that opens
// from disk.
//
// What the engine does NOT have yet (proposed in spec-draft.md §4 and §10,
// revised by this study, round 2): the track (positions, phases, roles) and
// the boarding strings `5:20 likely boarding` / `The 5:20 PM ferry is likely
// boarding.` The page computes those from the formulas and marks them
// PROPOSED. Their inputs come from here: each sailing's times (the engine's
// clockTime() and fullTime()), and per answer the boats in port past their
// leave time (the same set the engine's rows come from: usable, leaveBy <
// now < retainUntil, departure order, with each row's reach class).
//
// Timelines (each evaluated over two ranges: the scrubber's 4:05–5:45 PM,
// and around that day's last boat, from 15 min before to 25 min after it):
//   wb-a        WhenBoat, SF Ferry Building → Alameda Seaplane, Mon Dec 7 2026:
//               the canonical fixture board (evening-12-min) WITHOUT its 4:35,
//               so the scrubber follows the 5:20 (synthetic: "Demo timetable").
//   wb-b        WhenBoat flipped: Alameda Seaplane → SF, synthetic, this study
//               only (morning plan: walk 10 + 5 from home).
//   wb-a-close  wb-a plus a 5:35: two boats in port at once (track-close-headway).
//   wb-a-long   The full canonical board (with its 4:35), drive 60 + 10, so
//               W = 90 (track-long-trip-window).
//   wb-a-short  wb-a, walk 3 + 2: T < B, a boat you can still catch is the
//               one likely boarding (boarding-short-walk-primary).
//   wb-a-zone   wb-a with the device in New York, so the engine adds the zone
//               note `Times in Pacific Time` (spoken order check).
//   ws-a, ws-b  Woodstock, Tue Dec 8 2026 (no Monday service), the bundled
//               snapshot, route 77075, 8 / 6 min to the dock + 2.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import zlib from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, "../../..");
const repo = resolve(web, "..");
const page = join(here, "a-quiet-tide.html");

// ---- Bundle the engine (unchanged sources) and load it in a sandbox. ----
const bundled = await build({
  stdin: {
    contents: `
      export { computeAnswer, evaluate, footnotePlan } from "${web}/src/lib/engine/answer";
      export { buildBoard } from "${web}/src/lib/engine/board";
      export { rowDay } from "${web}/src/lib/engine/labels";
      export { clockTime, fullTime, parseInstant, zonedInstant } from "${web}/src/lib/engine/time";
    `,
    resolveDir: here,
    loader: "ts",
  },
  bundle: true,
  format: "iife",
  globalName: "E",
  target: "es2022",
  write: false,
  logLevel: "warning",
});
const sandbox = { Intl, Date, Math, console };
vm.runInNewContext(`${bundled.outputFiles[0].text}\nthis.E = E;`, sandbox);
const E = sandbox.E;

const TZ = "America/Los_Angeles";
const fixture = (id) => JSON.parse(readFileSync(join(repo, "service/fixtures/scenarios", `${id}.json`), "utf8"));
const snap = JSON.parse(zlib.inflateRawSync(readFileSync(join(web, "public/data/sfbay-snapshot.deflate"))).toString());
const manifest = JSON.parse(readFileSync(join(web, "public/data/sfbay-snapshot.json"), "utf8"));
const terminal = (id) => {
  const t = snap.terminals.terminals.find((x) => x.id === id);
  return { id: t.id, name: t.name, shortName: t.shortName };
};

// ---- Boards and plans ----
const canon = fixture("evening-12-min");
const wbPlanEvening = canon.plan; // walk 15 + 5 from work (T = 20)
const wbBoardA = structuredClone(canon.board);
wbBoardA.sailings = wbBoardA.sailings.filter((s) => !s.id.includes(":T1635:"));
const sailingLike = (base, hhmm) => {
  const s = structuredClone(base);
  const [h, m] = hhmm.split(":");
  s.id = s.id.replace(/T\d{4}/, `T${h}${m}`);
  s.tripId = `T${h}${m}`;
  s.scheduledDeparture = s.scheduledDeparture.replace(/T\d\d:\d\d/, `T${hhmm}`);
  const a = Number(h) * 60 + Number(m) + 20;
  s.scheduledArrival = s.scheduledArrival?.replace(/T\d\d:\d\d/, `T${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`) ?? null;
  return s;
};
const wbBoardClose = structuredClone(wbBoardA);
{
  const i = wbBoardClose.sailings.findIndex((s) => s.id.includes(":T1720:"));
  wbBoardClose.sailings.splice(i + 1, 0, sailingLike(wbBoardClose.sailings[i], "17:35"));
}
const wbBoardFull = structuredClone(canon.board); // with its 4:35, for the long drive
const planDrive = { accessMinutes: 60, marginMinutes: 10, placeLabel: "home", mode: "drive", parkingMinutes: null, ownMinutes: true, accessTo: "terminal" };
const planShort = { ...wbPlanEvening, accessMinutes: 3, marginMinutes: 2 };

const wbPlanMorning = { accessMinutes: 10, marginMinutes: 5, placeLabel: "home", mode: "walk", parkingMinutes: null, ownMinutes: true, accessTo: "terminal" };
const flipSailing = (date, hhmm) => {
  const [h, m] = hhmm.split(":");
  const dep = `${date}T${hhmm}:00-08:00`;
  const a = Number(h) * 60 + Number(m) + 25; // a 25-minute crossing
  const arrIso = `${date}T${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}:00-08:00`;
  return {
    id: `fx:${date}:T${h}${m}R:alameda-seaplane:sf-ferry-building`,
    serviceDate: date, tripId: `T${h}${m}R`, routeId: "FX",
    scheduledDeparture: dep, scheduledArrival: arrIso,
    predictedDeparture: null, predictionObservedAt: null,
    status: "scheduled", boarding: "normal", alighting: "normal", alertIds: [],
  };
};
const wbBoardB = {
  ...structuredClone(canon.board),
  from: canon.board.to,
  to: canon.board.from,
  sailings: [
    ...["16:25", "17:25", "18:15", "19:10", "20:05"].map((t) => flipSailing("2026-12-07", t)),
    ...["06:30", "07:25"].map((t) => flipSailing("2026-12-08", t)),
  ],
};

const wsPlan = (minutes) => ({ accessMinutes: minutes, marginMinutes: 2, placeLabel: null, mode: null, parkingMinutes: null, ownMinutes: true, accessTo: "dock" });
const wsBoard = (fromId, toId, now, feedCoverage = manifest.feedCoverage, cached = manifest.coverage) =>
  E.buildBoard({
    region: "sfbay",
    timeZone: TZ,
    from: terminal(fromId),
    to: terminal(toId),
    feedCoverage,
    cached,
    days: snap.days,
    window: { start: "2026-12-08", days: 2 },
    realtime: null,
    now,
  });

// ---- Evaluate ----
const midnight = (date) => E.zonedInstant(date, 0, 0, TZ);
const at = (h, m, s = 0) => h * 3600 + m * 60 + s;
const SCRUB = [at(16, 5), at(17, 45)]; // 4:05 – 5:45 PM

function timeline(key, { date, board, plan, routeId, deviceTimeZone = TZ, rest }) {
  const base = midnight(date);
  const sailings = {};
  const sid = (s) => {
    if (!s) return null;
    const short = `${s.serviceDate.slice(5)} ${s.scheduledDeparture.slice(11, 16)}`;
    if (!sailings[short]) {
      const dep = E.parseInstant(s.scheduledDeparture);
      sailings[short] = {
        dep: (dep - base) / 1000,
        leaveBy: (dep - base) / 1000 - (plan.accessMinutes + plan.marginMinutes) * 60,
        routeId: s.routeId,
        serviceDate: s.serviceDate,
        clock: E.clockTime(dep, TZ, "h12"), // "5:20", as rows and the detail line write it
        full: E.fullTime(dep, TZ, "h12"), //  "5:20 PM", as the spoken summary says it
      };
    }
    return short;
  };
  const answers = [];
  const index = new Map();
  const compact = (b, p, nowMs) => {
    const a = E.computeAnswer({ board: b, now: nowMs, plan: p, deviceTimeZone, clock: "h12" });
    const byId = new Map(b.sailings.map((s) => [s.id, s]));
    const reachOf = new Map(a.rows.map((r) => [r.sailingId, r.reach ?? null]));
    // In port, past leave time: the set the rows' `past leave time` comes from.
    const inPort = b.sailings
      .map((s) => E.evaluate(s, nowMs, p))
      .filter((e) => e.usable && e.leaveBy < nowMs && e.retainUntil > nowMs)
      .sort((x, y) => x.effectiveDeparture - y.effectiveDeparture || x.scheduled - y.scheduled)
      .map((e) => [sid(e.sailing), reachOf.get(e.sailing.id) ?? null]);
    const rows = a.rows.slice(0, 3).map((r) => {
      const s = byId.get(r.sailingId);
      return {
        s: sid(s),
        time: E.clockTime(E.parseInstant(s.scheduledDeparture), TZ, "h12"),
        day: E.rowDay(E.parseInstant(s.scheduledDeparture), nowMs, TZ),
        status: r.status,
        sel: a.primary?.sailingId === r.sailingId,
      };
    });
    const o = {
      state: a.state,
      headline: a.text.headline,
      detail: a.text.detail,
      next: a.text.next,
      notes: a.text.notes,
      zoneNote: a.text.zoneNote,
      spoken: a.spoken,
      primary: sid(a.primary?.sailing),
      nx: sid(a.next?.sailing),
      noted: sid(a.missed?.sailing), // rule 2's sailing: the one the note names
      inPort,
      rows,
    };
    const k = JSON.stringify(o);
    if (!index.has(k)) {
      index.set(k, answers.length);
      answers.push(o);
    }
    return index.get(k);
  };

  // That day's last boat, for the second range and the last-boat moments.
  const noon = base + at(12, 0) * 1000;
  const lastDep = Math.max(
    ...board(noon).sailings.filter((s) => s.serviceDate === date && s.status === "scheduled").map((s) => (E.parseInstant(s.scheduledDeparture) - base) / 1000),
  );
  const ranges = [SCRUB, [lastDep - 15 * 60, lastDep + 25 * 60]];
  const runs = [];
  for (const [a0, a1] of ranges) {
    for (let s = a0; s <= a1; s++) {
      const i = compact(board(base + s * 1000), plan, base + s * 1000);
      const last = runs.at(-1);
      if (last && last[2] === i && last[1] === s - 1) last[1] = s;
      else runs.push([s, s, i]);
    }
  }
  const scenes = { lastboat: { at: lastDep - 5 * 60 }, nomore: { at: lastDep + 20 * 60 } };
  for (const [name, sc] of Object.entries(rest ?? {})) {
    const nowMs = base + sc.at * 1000;
    scenes[name] = { at: sc.at, answer: compact(sc.board(nowMs), plan, nowMs) };
  }
  const synthetic = board(base + SCRUB[0] * 1000).schedule.synthetic;
  return {
    key, date, routeId, T: plan.accessMinutes + plan.marginMinutes,
    footnote: E.footnotePlan(plan).text, synthetic, from: board(base).from.name, to: board(base).to.name,
    lastDep, ranges, sailings, answers, runs, scenes,
  };
}

const expiredWB = fixture("expired-coverage").board;
const unknownWB = fixture("unknown-coverage").board;
const wbRest = (b) => ({
  expired: { at: at(16, 48), board: () => ({ ...expiredWB, from: b.from, to: b.to }) },
  unverified: { at: at(16, 48), board: () => ({ ...unknownWB, from: b.from, to: b.to }) },
});
const wsRest = (from, to) => ({
  expired: { at: at(16, 48), board: (now) => wsBoard(from, to, now, { start: "2026-11-02", end: "2026-12-08" }) },
  unverified: { at: at(16, 48), board: (now) => wsBoard(from, to, now, null) },
});
const WB = "2026-12-07", WS = "2026-12-08";
const AL = "alameda-bohol-circle", JL = "jack-london-water-shuttle";

const data = {
  generatedBy: "web/brand/studies/motion/build-a-quiet-tide.mjs (web/src/lib/engine, unchanged)",
  range: { start: SCRUB[0], end: SCRUB[1] },
  timelines: {
    "wb-a": timeline("wb-a", { date: WB, board: () => wbBoardA, plan: wbPlanEvening, routeId: "FX", rest: wbRest(wbBoardA) }),
    "wb-b": timeline("wb-b", { date: WB, board: () => wbBoardB, plan: wbPlanMorning, routeId: "FX", rest: wbRest(wbBoardB) }),
    "wb-a-close": timeline("wb-a-close", { date: WB, board: () => wbBoardClose, plan: wbPlanEvening, routeId: "FX", rest: wbRest(wbBoardA) }),
    "wb-a-long": timeline("wb-a-long", { date: WB, board: () => wbBoardFull, plan: planDrive, routeId: "FX", rest: wbRest(wbBoardA) }),
    "wb-a-short": timeline("wb-a-short", { date: WB, board: () => wbBoardA, plan: planShort, routeId: "FX", rest: wbRest(wbBoardA) }),
    "wb-a-zone": timeline("wb-a-zone", { date: WB, board: () => wbBoardA, plan: wbPlanEvening, routeId: "FX", deviceTimeZone: "America/New_York", rest: wbRest(wbBoardA) }),
    "ws-a": timeline("ws-a", { date: WS, board: (now) => wsBoard(AL, JL, now), plan: wsPlan(8), routeId: "77075", rest: wsRest(AL, JL) }),
    "ws-b": timeline("ws-b", { date: WS, board: (now) => wsBoard(JL, AL, now), plan: wsPlan(6), routeId: "77075", rest: wsRest(JL, AL) }),
  },
};

let html = readFileSync(page, "utf8");
const re = /(<script id="engine" type="application\/json">)[\s\S]*?(<\/script>)/;
if (!re.test(html)) throw new Error('<script id="engine" type="application/json"> not found in a-quiet-tide.html');
const json = JSON.stringify(data).replaceAll("</", "<\\/");
html = html.replace(re, (_, open, close) => `${open}${json}${close}`);
writeFileSync(page, html);
for (const [k, t] of Object.entries(data.timelines)) {
  const h = (s) => `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}`;
  console.log(k.padEnd(11), `${t.runs.length} runs, ${t.answers.length} answers, ${Object.keys(t.sailings).length} sailings, last boat ${h(t.lastDep)}`);
}
console.log(`wrote ${(json.length / 1024).toFixed(0)} KB of engine data into`, page);
