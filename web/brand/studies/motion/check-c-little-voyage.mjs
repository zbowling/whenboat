// Study C, "Little voyage": checks the page's engine mock.
// Run from web/:   node brand/studies/motion/check-c-little-voyage.mjs
//
// c-little-voyage.html keeps a small engine mock in <script id="engine"> so the
// page stays one self-contained file that opens from disk and can be scrubbed
// to any second. This script runs that block in Node and checks three things.
//
// 1. Strings. For every second of the scrubber (4:10–5:25 PM), plus the
//    scenes (8:30 PM, 8:05 PM, the last boat's switch, expired), and over the
//    edge boards' ranges, the mock's headline, detail, next, notes, spoken
//    summary and first three rows are identical to computeAnswer in
//    web/src/lib/engine (unchanged). `answer.spoken` is compared whole: the
//    boarding sentence is its own field now, so nothing is excluded. One
//    PROPOSED engine change is allowed for: Woodstock's rule-2 note drops
//    "usual" (`Past your leave time for the 5:04 ferry`, the engine's existing
//    location wording), so for Woodstock boards the engine's
//    `Past your usual leave time` is read as `Past your leave time`.
// 2. Fixtures. The location stills (here-tight, here-cannot) match the
//    fixtures' expected h12 text, spoken summary and row statuses.
// 3. The track (PROPOSED, no engine yet), every second from 6 AM to midnight
//    on every scrubbable board, with the shuttle's boarding lead pending and
//    at 4: the in-port boats are exactly the rows' `past leave time` set; a
//    boat leaves the track only at its departure; no boat for another day;
//    one label at most, never without a boarding phase, never in No more
//    boats today without a reach class, never for the shuttle while its lead
//    is pending; boats step only in the second the number changes; the
//    answer and the track hold until `validUntil`; and the review's named
//    instants (close headway, last boat, long trip).
//
// Boards (as study A's, so the studies compare like for like):
//   wbE  WhenBoat, the fixture board evening-12-min (Mon Dec 7) without its 4:35
//   wbM  WhenBoat flipped: a synthetic Alameda Seaplane → SF board
//   wsO  Woodstock towards Oakland, the bundled snapshot for Tue Dec 8 (77075)
//   wsA  Woodstock towards Alameda, the same snapshot
//   wbH  wbE plus a 5:35 (close headway)      wbS  wbE, 3 + 2 while browsing
//   wbL  the full evening board, drive 60 + 10 (long trip)
import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import zlib from "node:zlib";

const here = dirname(fileURLToPath(import.meta.url));
const web = resolve(here, "../../..");
const repo = resolve(web, "..");

// ---- The real engine ----
const bundled = await build({
  stdin: {
    contents: `
      export { computeAnswer } from "${web}/src/lib/engine/answer";
      export { buildBoard } from "${web}/src/lib/engine/board";
      export { rowDay } from "${web}/src/lib/engine/labels";
      export { clockTime, parseInstant, zonedInstant } from "${web}/src/lib/engine/time";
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

// ---- The page's mock ----
const html = readFileSync(join(here, "c-little-voyage.html"), "utf8");
const src = html.match(/^<script id="engine">$([\s\S]*?)^<\/script>$/m)?.[1];
if (!src) throw new Error('<script id="engine"> not found in c-little-voyage.html');
const mockBox = { module: { exports: null } };
vm.runInNewContext(src, mockBox);
const M = mockBox.module.exports;
const H = M.H;

// ---- Boards ----
const TZ = "America/Los_Angeles";
const fixture = (id) => JSON.parse(readFileSync(join(repo, "service/fixtures/scenarios", `${id}.json`), "utf8"));
const snap = JSON.parse(zlib.inflateRawSync(readFileSync(join(web, "public/data/sfbay-snapshot.deflate"))).toString());
const manifest = JSON.parse(readFileSync(join(web, "public/data/sfbay-snapshot.json"), "utf8"));
const terminal = (id) => {
  const t = snap.terminals.terminals.find((x) => x.id === id);
  return { id: t.id, name: t.name, shortName: t.shortName };
};

const canon = fixture("evening-12-min");
const wbBoardE = structuredClone(canon.board);
wbBoardE.sailings = wbBoardE.sailings.filter((s) => !s.id.includes(":T1635:"));
const at = (date, hhmm, plus = 0) => {
  const [h, m] = hhmm.split(":").map(Number);
  const a = h * 60 + m + plus;
  return `${date}T${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}:00-08:00`;
};
const flipSailing = (date, hhmm) => {
  const [h, m] = hhmm.split(":");
  return {
    id: `fx:${date}:T${h}${m}R:alameda-seaplane:sf-ferry-building`,
    serviceDate: date, tripId: `T${h}${m}R`, routeId: "FX",
    scheduledDeparture: at(date, hhmm), scheduledArrival: at(date, hhmm, 25),
    predictedDeparture: null, predictionObservedAt: null,
    status: "scheduled", boarding: "normal", alighting: "normal", alertIds: [],
  };
};
const wbBoardM = {
  ...structuredClone(canon.board),
  from: canon.board.to,
  to: canon.board.from,
  sailings: [
    ...["16:25", "17:25", "18:15", "19:10", "20:05"].map((t) => flipSailing("2026-12-07", t)),
    ...["06:30", "07:25"].map((t) => flipSailing("2026-12-08", t)),
  ],
};
// Close headway: a 5:35 added to wbE, shaped like the 5:20.
const wbBoardH = structuredClone(wbBoardE);
{
  const base = wbBoardH.sailings.find((s) => s.id.includes(":T1720:"));
  const extra = { ...structuredClone(base), id: base.id.replace("T1720", "T1735"), tripId: "T1735",
                  scheduledDeparture: at("2026-12-07", "17:35"), scheduledArrival: at("2026-12-07", "17:35", 25) };
  wbBoardH.sailings.splice(wbBoardH.sailings.indexOf(base) + 1, 0, extra);
}
const expiredWB = fixture("expired-coverage").board;
const wsBoard = (fromId, toId, now, feedCoverage = manifest.feedCoverage) =>
  E.buildBoard({
    region: "sfbay", timeZone: TZ, from: terminal(fromId), to: terminal(toId),
    feedCoverage, cached: manifest.coverage, days: snap.days,
    window: { start: "2026-12-08", days: 2 }, realtime: null, now,
  });
const expiredCoverage = { start: "2026-11-02", end: "2026-12-08" };

const plan = (access, margin, place, mode = "walk") => ({ accessMinutes: access, marginMinutes: margin, placeLabel: place, mode: place ? mode : null, parkingMinutes: null, ownMinutes: !!place, accessTo: "terminal" });
const wsPlan = (access) => ({ accessMinutes: access, marginMinutes: 2, placeLabel: null, mode: null, parkingMinutes: null, ownMinutes: true, accessTo: "dock" });
const CASES = {
  wbE: { board: () => wbBoardE, expired: () => expiredWB, plan: plan(15, 5, "work"), ranges: [[H(16, 10), H(17, 25)]],
         extra: [H(20, 30), H(20, 5), H(20, 0) + 0.001, H(19, 50) + 0.001, H(19, 50)] },
  wbM: { board: () => wbBoardM, expired: () => ({ ...expiredWB, from: wbBoardM.from, to: wbBoardM.to }), plan: plan(10, 5, "home"), ranges: [[H(16, 10), H(17, 25)]], extra: [H(20, 30)] },
  wsO: { board: (n) => wsBoard("alameda-bohol-circle", "jack-london-water-shuttle", n), expired: (n) => wsBoard("alameda-bohol-circle", "jack-london-water-shuttle", n, expiredCoverage), plan: wsPlan(8), ranges: [[H(16, 10), H(17, 25)]], extra: [H(20, 30)] },
  wsA: { board: (n) => wsBoard("jack-london-water-shuttle", "alameda-bohol-circle", n), expired: (n) => wsBoard("jack-london-water-shuttle", "alameda-bohol-circle", n, expiredCoverage), plan: wsPlan(6), ranges: [[H(16, 10), H(17, 25)]], extra: [H(20, 30)] },
  wbH: { board: () => wbBoardH, plan: plan(15, 5, "work"), ranges: [[H(17, 0), H(17, 40)]], extra: [H(17, 15) + 0.001] },
  wbS: { board: () => wbBoardE, plan: plan(3, 2, null), ranges: [[H(17, 0), H(17, 25)]], extra: [] },
  wbL: { board: () => canon.board, plan: plan(60, 10, "work", "drive"), ranges: [[H(15, 20), H(16, 40)]], extra: [H(16, 10) + 0.001] },
};

// ---- 1. Strings ----
const usual = (key, s) => (key.startsWith("ws") ? s.replaceAll("Past your usual leave time", "Past your leave time") : s);
const real = (key, board, p, now) => {
  const a = E.computeAnswer({ board, now, plan: p, deviceTimeZone: TZ, clock: "h12" });
  const byId = new Map(board.sailings.map((s) => [s.id, s]));
  return {
    state: a.state,
    headline: a.text.headline,
    detail: a.text.detail,
    next: a.text.next ?? null,
    notes: a.text.notes.map((n) => usual(key, n)),
    spoken: usual(key, a.spoken),
    rows: a.rows.slice(0, 3).map((r) => {
      const dep = E.parseInstant(byId.get(r.sailingId).scheduledDeparture);
      return `${E.clockTime(dep, TZ, "h12")}|${E.rowDay(dep, now, TZ) ?? ""}|${r.status}`;
    }),
  };
};
const mock = (route, t, expired) => {
  const a = M.evaluate(route, t, { expired });
  return {
    state: a.state,
    headline: a.headline,
    detail: a.detail.join(" · "),
    next: a.next ?? null,
    notes: a.notes,
    spoken: a.spoken,
    rows: a.rows.map((r) => `${r.time}|${r.day ?? ""}|${r.mid}`),
  };
};

let checked = 0;
const failures = [];
const fail = (msg) => { if (failures.length < 16) failures.push(msg); };
for (const [key, c] of Object.entries(CASES)) {
  const route = M.ROUTES[key];
  const base = E.zonedInstant(route.date, 0, 0, TZ);
  const one = (t, expired = false) => {
    const now = Math.round(base + t * 1000);
    const r = real(key, expired ? c.expired(now) : c.board(now), c.plan, now);
    const m = mock(route, t, expired);
    checked++;
    const a = JSON.stringify(r), b = JSON.stringify(m);
    if (a !== b) fail(`${key} ${M.hmsP(t)}${t % 1 ? " +1 ms" : ""}${expired ? " expired" : ""}\n  engine: ${a}\n  mock:   ${b}`);
  };
  for (const [from, to] of c.ranges) for (let t = from; t <= to; t++) one(t);
  for (const t of c.extra) one(t);
  if (c.expired) one(H(16, 48), true);
}

// ---- 2. Fixtures (the location stills) ----
for (const key of ["wbT", "wbC"]) {
  const route = M.ROUTES[key];
  const fx = fixture(route.fixture);
  const a = M.evaluate(route, route.at);
  const want = fx.expect.text.h12;
  const got = { headline: a.headline, detail: a.detail.join(" · "), next: a.next, notes: a.notes };
  const exp = { headline: want.headline, detail: want.detail, next: want.next, notes: want.notes };
  checked++;
  if (JSON.stringify(got) !== JSON.stringify(exp)) fail(`${key} (${route.fixture}) text\n  fixture: ${JSON.stringify(exp)}\n  mock:    ${JSON.stringify(got)}`);
  if (a.spoken !== fx.expect.spoken.h12) fail(`${key} (${route.fixture}) spoken\n  fixture: ${fx.expect.spoken.h12}\n  mock:    ${a.spoken}`);
  const rows = fx.expect.rows.h12.slice(0, 3).map((r) => r.status);
  if (JSON.stringify(rows) !== JSON.stringify(a.rows.map((r) => r.mid))) fail(`${key} (${route.fixture}) rows\n  fixture: ${rows}\n  mock:    ${a.rows.map((r) => r.mid)}`);
}

// ---- 3. The track ----
let trackChecked = 0;
const check = (cond, msg) => { trackChecked++; if (!cond) fail(msg); };
const sig = (a) => JSON.stringify({ h: a.headline, d: a.detail, n: a.next, notes: a.notes, ps: a.panelSpoken,
  boats: a.track.boats.map((b) => [b.sailingId, b.role, b.minutesToDock, b.phase, b.noted]), lm: a.track.leaveMarkMinutes, b: a.track.boarding?.label ?? null });
for (const key of ["wbE", "wbM", "wsO", "wsA", "wbH", "wbS", "wbL"]) {
  for (const shuttleLead of key.startsWith("ws") ? [null, 4] : [undefined]) {
    const route = M.ROUTES[key];
    const ev = (t) => M.evaluate(route, t, { shuttleLead });
    const tag = `${key}${shuttleLead === undefined ? "" : ` B=${shuttleLead}`}`;
    let prev = null;
    for (let t = H(6, 0); t < H(24, 0); t++) {
      const a = ev(t);
      const tr = a.track;
      const leaving = a.state === "leave" || a.state === "leaveNow";
      const deps = [...route.deps];
      const inPort = deps.filter((d) => d - (route.access + route.margin) * 60 < t && t < d).map((d) => `${key}:${d}`);
      const past = tr.boats.filter((b) => b.role === "pastLeave").map((b) => b.sailingId);
      check(JSON.stringify(past) === JSON.stringify(inPort), `${tag} ${M.hmsP(t)}: in-port boats ${past} ≠ rows' set ${inPort}`);
      check(leaving || tr.boats.every((b) => b.role === "pastLeave"), `${tag} ${M.hmsP(t)}: a boat for another day under ${a.headline}`);
      check(tr.boats.filter((b) => b.role === "primary").length === (leaving ? 1 : 0), `${tag} ${M.hmsP(t)}: primary count`);
      check(tr.leaveMarkMinutes == null || (tr.leaveMarkMinutes >= 0 && tr.leaveMarkMinutes < tr.windowMinutes), `${tag} ${M.hmsP(t)}: leave mark outside the window`);
      check(tr.boats.every((b) => b.minutesToDock >= 0 && b.minutesToDock <= tr.windowMinutes), `${tag} ${M.hmsP(t)}: minutesToDock out of range`);
      check(!a.spoken.includes("likely boarding"), `${tag} ${M.hmsP(t)}: answer.spoken carries the boarding sentence`);
      if (tr.boarding) {
        const bb = tr.boats.find((b) => b.sailingId === tr.boarding.sailingId);
        check(bb && bb.phase === "boarding" && bb.minutesToDock === 0, `${tag} ${M.hmsP(t)}: label on a boat that isn't boarding at the dock`);
        check(/^\d{1,2}:\d{2} likely boarding$/.test(tr.boarding.label), `${tag} ${M.hmsP(t)}: label "${tr.boarding.label}"`);
        check(leaving || bb.reach != null, `${tag} ${M.hmsP(t)}: label under ${a.headline} without a reach class`);
        check(a.panelSpoken.endsWith(`${tr.boarding.spoken}.`), `${tag} ${M.hmsP(t)}: panel label lacks the sentence`);
        check(!(route.routeId === "77075" && shuttleLead == null), `${tag} ${M.hmsP(t)}: a shuttle label while its lead is pending`);
      } else check(a.panelSpoken === a.spoken, `${tag} ${M.hmsP(t)}: panel label differs with no label`);
      if (prev) {
        const ids = new Set(tr.boats.map((b) => b.sailingId));
        for (const b of prev.track.boats) {
          if (!ids.has(b.sailingId)) check(t >= b.departsAt, `${tag} ${M.hmsP(t)}: ${M.hm(b.dep)} left the track ${Math.round((b.departsAt - t) / 60)} min before departing`);
        }
        // Boats step only in the second the number changes (whole-minute timetables).
        const prevMtd = new Map(prev.track.boats.map((b) => [b.sailingId, b.minutesToDock]));
        const stepped = tr.boats.some((b) => prevMtd.has(b.sailingId) && prevMtd.get(b.sailingId) !== b.minutesToDock);
        if (stepped && leaving && (prev.state === "leave" || prev.state === "leaveNow")) check(prev.headline !== a.headline || prev.key !== a.key, `${tag} ${M.hmsP(t)}: a boat stepped while the number stayed ${a.headline}`);
      }
      // The answer and the track hold until validUntil (instants are whole milliseconds, as in the engine).
      if (t % 97 === 0 && a.validUntil != null && a.validUntil - t < 7200) {
        const last = Math.round((a.validUntil - 0.001) * 1000) / 1000;
        check(sig(a) === sig(ev(last)), `${tag} ${M.hmsP(t)}: changed before validUntil ${M.hmsP(a.validUntil)}`);
        if (a.validUntil < M.DAY) check(sig(a) !== sig(ev(a.validUntil)), `${tag} ${M.hmsP(t)}: nothing changed at validUntil ${M.hmsP(a.validUntil)}`);   // the mock doesn't roll over midnight
      }
      prev = a;
    }
  }
}

// The review's named instants.
const named = [
  ["wbH", H(17, 15) + 0.001, (a) => a.track.boats.some((b) => b.dep === H(17, 20) && b.role === "pastLeave" && b.phase === "boarding" && !b.noted)
    && a.track.boats.some((b) => b.dep === H(17, 35) && b.noted) && a.track.boarding?.label === "5:20 likely boarding", "close headway 5:15:00.001: the 5:20 stays boarding, the 5:35 is noted"],
  ["wbH", H(17, 16), (a) => a.track.boats.some((b) => b.dep === H(17, 20) && b.phase === "boarding"), "close headway 5:16: the 5:20 still on the track"],
  ["wbE", H(20, 0) + 0.001, (a) => a.state === "noMoreToday" && a.track.boats.length === 1 && a.track.boats[0].dep === H(20, 10) && a.track.boarding === null, "last boat 8:00:00.001: the 8:10 on the track, no label"],
  ["wbE", H(20, 5), (a) => a.track.boats.length === 1 && a.track.boats[0].phase === "boarding" && a.track.boarding === null && !a.panelSpoken.includes("likely"), "last boat 8:05: boarding at the dock, no label, nothing spoken"],
  ["wbL", H(16, 10) + 0.001, (a) => a.track.windowMinutes === 90 && a.track.boats.some((b) => b.dep === H(16, 35) && b.role === "pastLeave") && a.track.boats.some((b) => b.dep === H(17, 20) && b.noted), "long trip 4:10:00.001: the 4:35 stays on the track"],
  ["wbE", H(20, 30), (a) => a.track.boats.length === 0, "no more boats today: no boat for tomorrow"],
  ["wsO", H(17, 1), (a) => a.track.boarding === null, "Woodstock, lead pending: no label"],
];
for (const [key, t, ok, what] of named) check(ok(M.evaluate(M.ROUTES[key], t)), `named: ${what}`);
check(M.evaluate(M.ROUTES.wsO, H(17, 1), { shuttleLead: 4 }).track.boarding?.label === "5:04 likely boarding", "named: Woodstock with B = 4 labels the 5:04");
check(M.evaluate(M.ROUTES.wbE, H(16, 48), { expired: true }).track.boats.length === 0, "named: expired is rest");

if (failures.length) {
  console.error(failures.join("\n"));
  console.error(`FAIL (${checked} string instants, ${trackChecked} track checks).`);
  process.exit(1);
}
console.log(`ok: ${checked} instants, every string identical to web/src/lib/engine and the fixtures (Woodstock's rule-2 note read without "usual": PROPOSED).`);
console.log(`ok: ${trackChecked} track checks (in-port set, exits only at departure, labels, steps in sync with the number, validUntil, named instants).`);
