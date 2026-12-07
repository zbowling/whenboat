// Writes index.html, a static study for docs/domain/live-activity.md (revision 4).
//   node web/brand/studies/live-activity/build.mjs
// Every word in a frame is copied from that page's "Text" section (or is a UI label:
// On my way, Stop, Towards Oakland). Only the timer digits and the bar geometry are
// computed here, from each frame's instant, as the system would draw them.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

// ---- time ---------------------------------------------------------------
const T = (s) => { const [h, m, x = 0] = s.split(":").map(Number); return h * 3600 + m * 60 + x; };
// iOS Text(timerInterval:) rounds up to the second (live-activity.md, "Rounding").
const mmss = (secs) => {
  const t = Math.max(0, Math.ceil(secs)), h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = String(t % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
};
const h12 = (s) => { const h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60; return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}`; };
const left = (target, now) => mmss(T(target) - T(now));

// ---- the owner's mark (as in the v3 and Woodstock studies) ---------------
const MARK = `<path fill="currentColor" fill-rule="evenodd" d="M26 42h39q2 0 3 2l7 12q-13 6-47 8 35 1 51-7 7-3 16-3L82 73q-2 4-7 4H26l3-7H13l4-11h6l5-12h-5z M34 48v8h8v-8z M47 48v8h8v-8z M60 48v8h8l-4-8z"/><path fill="currentColor" d="M42 32h11l5 8H47z"/><path fill="var(--dash)" d="M7 74h17l-2 3H5z"/>`;
// The compact glyph says what the number counts to: the mark (leave-by), the buoy
// (be there by), the dock (departure). Proposed brand assets (make assets); drawn here as sketches.
function glyph(kind, w, color = "var(--boat)") {
  const h = w / 2;
  if (kind === "buoy") return `<svg class="gl" width="${w}" height="${h}" viewBox="0 0 40 20" aria-hidden="true"><circle cx="20" cy="10" r="6.2" fill="none" stroke="${color}" stroke-width="2.6"/></svg>`;
  if (kind === "dock") return `<svg class="gl" width="${w}" height="${h}" viewBox="0 0 40 20" aria-hidden="true"><g stroke="${color}" stroke-width="2.6" stroke-linecap="round" fill="none"><path d="M9 5 H31"/><path d="M13 5 V17"/><path d="M27 5 V17"/></g></svg>`;
  return `<svg class="gl" width="${w}" height="${h}" viewBox="0 30 100 50" aria-hidden="true" style="color:${color}">${MARK}</svg>`;
}

// ---- the token wave (tokens.md), sampled so marks can ride it ------------
const SEGS = [[[0, 22], [40, 22], [60, 14], [100, 14]], [[100, 14], [140, 14], [160, 22], [200, 22]],
  [[200, 22], [240, 22], [260, 14], [300, 14]], [[300, 14], [340, 14], [360, 22], [390, 22]]];
const WAVE = [];
for (const [a, b, c, d] of SEGS) for (let i = 0; i <= 48; i++) {
  const t = i / 48, u = 1 - t, k = (p) => u * u * u * a[p] + 3 * u * u * t * b[p] + 3 * u * t * t * c[p] + t * t * t * d[p];
  WAVE.push([k(0), k(1)]);
}
const waveY = (bx) => { for (let i = 1; i < WAVE.length; i++) if (WAVE[i][0] >= bx) { const [x0, y0] = WAVE[i - 1], [x1, y1] = WAVE[i]; return y0 + (y1 - y0) * ((bx - x0) / (x1 - x0 || 1)); } return 22; };
const inside = (t, start, end) => t && T(t) > T(start) && T(t) < T(end);

// The bar (live-activity.md "The bar"): a straight time axis start → end, the dock at the end.
// Countdown: end = boarding starts; the boat rides the fill; the hollow buoy is your leave-by.
// Trip: end = departure; the boat waits at the dock (the destination); the buoy is "be there by".
// Woodstock: the next shuttle is a fainter boat behind. Marks outside (start, end) are dropped.
function bar({ W, start, end, now, buoy, next, boarding, rest, trip }) {
  const H = 46, top = 8, sx = 390 / W, y = (x) => top + waveY(x * sx);
  const xs = 24, xe = W - 46, at = (t) => xs + Math.min(1, Math.max(0, (T(t) - T(start)) / (T(end) - T(start)))) * (xe - xs);
  const path = (x0, x1) => { let d = ""; for (let x = x0; x <= x1 + 0.01; x += 3) d += `${d ? "L" : "M"}${x.toFixed(1)} ${y(x).toFixed(2)} `; return d; };
  const boat = (bx, op = 1) => `<svg x="${(bx - 20).toFixed(1)}" y="${(y(bx) - 17.3).toFixed(1)}" width="40" height="20" viewBox="0 30 100 50" style="color:var(--boat)" opacity="${op}">${MARK}</svg>`;
  let s = `<svg class="bar" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">`;
  if (rest) {
    s += `<path d="${path(0, W)}" fill="none" stroke="var(--sea)" stroke-width="2" stroke-linecap="round" opacity=".7"/>` + boat(W - 72);
    return s + "</svg>";
  }
  const fx = at(now);
  s += `<path d="${path(0, W)}" fill="none" stroke="var(--sea)" stroke-width="2" stroke-linecap="round" opacity=".28"/>`;
  s += `<path d="${path(0, fx)}" fill="none" stroke="var(--sea)" stroke-width="2" stroke-linecap="round" opacity=".85"/>`;
  // The dock: the motion draft's small pier, ahead of the bow.
  s += `<g stroke="var(--ink2)" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M${xe + 22} 19 H${xe + 40}"/><path d="M${xe + 25} 19 V35"/><path d="M${xe + 37} 19 V35"/></g>`;
  // The motion draft hides the buoy within 24 pt of the dock, where the dock is the mark.
  if (inside(buoy, start, end) && xe - at(buoy) >= 24) { const x = at(buoy); s += `<circle cx="${x.toFixed(1)}" cy="${y(x).toFixed(2)}" r="3.6" fill="var(--panel)" stroke="var(--ink2)" stroke-width="1.75"/>`; }
  if (next && T(next) > T(start)) s += boat(at(next), 0.42);
  s += boat(trip ? xe : fx);
  if (boarding) s += `<text x="${(xe + 16).toFixed(1)}" y="${H - 3}" text-anchor="end" font-size="11.5" font-weight="500" fill="var(--ink2)">Likely boarding</text>`;
  return s + "</svg>";
}

// Android ProgressStyle (system-drawn; a mock). Segments in minutes between sorted marks;
// points strictly inside; the mark as tracker on a countdown, no tracker on a trip; the dock as end icon.
function prog({ W, start, end, points, now, trip }) {
  const total = (T(end) - T(start)) / 60, L = W - 30, x = (m) => 2 + (m / total) * L, nowM = Math.min(total, (T(now) - T(start)) / 60);
  const pts = points.filter((p) => inside(p, start, end)).map((p) => (T(p) - T(start)) / 60).sort((a, b) => a - b);
  const edges = [0, ...pts, total];
  let s = `<svg class="prog" width="${W}" height="30" viewBox="0 0 ${W} 30" aria-hidden="true">`;
  for (let i = 0; i < edges.length - 1; i++) {
    const a = x(edges[i]) + (i ? 2 : 0), b = x(edges[i + 1]) - (i < edges.length - 2 ? 2 : 0);
    s += `<rect x="${a.toFixed(1)}" y="19" width="${Math.max(2, b - a).toFixed(1)}" height="6" rx="3" fill="var(--a-seg)" opacity=".3"/>`;
    const fb = Math.min(b, x(nowM));
    if (fb > a) s += `<rect x="${a.toFixed(1)}" y="19" width="${(fb - a).toFixed(1)}" height="6" rx="3" fill="var(--a-seg)"/>`;
  }
  for (const p of pts) s += `<circle cx="${x(p).toFixed(1)}" cy="22" r="3.6" fill="var(--a-bg)" stroke="var(--a-ink2)" stroke-width="1.6"/>`;
  if (!trip) s += `<svg x="${(x(nowM) - 13).toFixed(1)}" y="3" width="26" height="13" viewBox="0 30 100 50" style="color:var(--a-ink)">${MARK}</svg>`;
  s += `<g stroke="var(--a-ink2)" stroke-width="1.6" stroke-linecap="round" fill="none"><path d="M${W - 22} 14 H${W - 4}"/><path d="M${W - 19} 14 V29"/><path d="M${W - 7} 14 V29"/></g>`;
  return s + "</svg>";
}

// The minimal presentation: the glyph inside a system ring (ProgressView(timerInterval:)), or `Now`.
function minimal(f, cText) {
  if (f.compact?.text) return `<div class="min"><span class="mt">${f.compact.text}</span></div>`;
  const c = f.compact, a = T(c.ringStart), b = T(c.target), frac = Math.min(1, Math.max(0, (T(f.now) - a) / (b - a)));
  const r = 15.5, C = 2 * Math.PI * r;
  return `<div class="min"><svg class="ring" width="37" height="37" viewBox="0 0 37 37" aria-hidden="true"><circle cx="18.5" cy="18.5" r="${r}" fill="none" stroke="var(--sea)" stroke-width="2.6" opacity=".3"/><circle cx="18.5" cy="18.5" r="${r}" fill="none" stroke="var(--sea)" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="${(frac * C).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 18.5 18.5)"/></svg><span class="mg">${glyph(c.glyph, 22)}</span></div>`;
}

// ---- one state, every surface -------------------------------------------
// f: { name, when, note, route, btn, prominent, tags, now, lead, target | headline, arrives,
//      l0, l0claim, l1, l1timed: { text, target }, l1bold, compact: { glyph, target, ringStart } | { text },
//      watch2, android: { lead, target, chip, glyph, title, text, action, prog }, bar }
function row(f, v) {
  const remain = f.target ? left(f.target, f.now) : null;
  const big = f.headline
    ? `<span class="hl${f.hlSmall ? " small" : ""}">${f.headline}</span>`
    : `<span class="lead">${f.lead}</span><span class="tm">${remain}</span>`;
  const arr = f.arrives ? `<div class="arr">Arrives<b>${f.arrives}</b></div>` : "";
  const btn = f.btn ? `<span class="btn${f.prominent ? " pr" : ""}">${f.btn}</span>` : "";
  // Too long for one line: wrap at the separator and hide the dot (as d-harbor-night.html does).
  const l0 = f.l0wrap ? f.l0.split(" · ").map((p) => `<span class="part">${p}</span>`).join("") : f.l0;
  const l1 = f.l1timed ? `${f.l1timed.text} <span class="tm2">${left(f.l1timed.target, f.now)}</span>` : f.l1;
  const tagsOn = f.tags && v.lockOnly;
  const lines = (withBtn) => `<div class="l0${f.l0claim ? " claim" : ""}${f.l0wrap ? " wrap" : ""}">${l0}</div>${l1 ? `<div class="l1${f.l1bold ? " bold" : ""}${withBtn ? " wb" : ""}"><span>${l1}</span>${withBtn ? btn : ""}</div>` : ""}`;
  const lock = `<div class="ls ${v.theme}"><div class="in">
      <div class="r1"><span class="rt">${f.route}</span>${tagsOn ? `<span class="tags">${f.tags}</span>` : btn}</div>
      <div class="r2"><div class="big">${big}</div>${arr}</div>${lines(tagsOn)}
    </div>${f.noBar ? "" : bar({ W: 360, ...f.bar })}</div>`;
  if (v.lockOnly) return lock;

  const cText = f.compact?.text ?? left(f.compact.target, f.now);
  const cGlyph = f.compact?.text ? "mark" : f.compact.glyph;
  const island = `<div class="isl ${v.island}">
      <div class="pair"><div class="cmp">${glyph(cGlyph, 26)}<span class="t">${cText}</span></div>${minimal(f, cText)}</div>
      <div class="exp"><div class="et">${glyph(cGlyph, 30)}${f.arrives ? `<span>Arrives ${f.arrives}</span>` : ""}</div>
        <div class="r2"><div class="big">${big}</div>${btn}</div>${lines(false)}
        ${bar({ W: 328, ...f.bar })}</div></div>`;

  const watch = `<div class="wt ${v.watch}">${glyph(cGlyph, 22)}
      <div class="w1">${f.headline ? `<span class="wh">${f.headline}</span>` : `<span class="lead">${f.lead}</span> <span class="tm">${remain}</span>`}</div>
      <div class="w2">${f.watch2}</div></div>`;

  const a = f.android, aRemain = a.target ? left(a.target, f.now) : null;
  const hd = [v.app, a.lead, aRemain].filter(Boolean).join(" · ");
  const android = `<div class="ad ${v.android}">
      <div class="sb"><span class="clk">${h12(T(f.now))}</span><span class="chip">${glyph(a.glyph, 18, "var(--a-chipink)")}<b>${a.chip ?? aRemain}</b></span></div>
      <div class="nt"><div class="hd">${glyph(a.glyph, 18, "var(--a-ink)")}<span>${hd}</span></div>
        <div class="tt">${a.title}</div><div class="tx">${a.text}</div>
        ${prog({ W: 328, ...a.prog, now: f.now })}
        ${a.action ? `<div class="ac">${a.action}</div>` : ""}</div></div>`;

  return `<div class="state"><div class="lab"><b>${f.name}</b><span class="when">${f.when}</span>${f.note ? `<span class="why">${f.note}</span>` : ""}</div>
    <figure>${lock}</figure><figure>${island}</figure><figure>${watch}</figure><figure>${android}</figure></div>`;
}

// ---- WhenBoat: SF → Alameda Seaplane, Mon Dec 7. The 5:20 (arrives 5:45), plan 15 + 5 walk, B 10.
// Countdown bar 16:10 → 17:10 (boarding starts), buoy 17:00. Trip bar 17:00 → 17:20, buoy 17:15.
const WB = { theme: "wb-l", island: "i-wb", watch: "w-wb", android: "a-light", app: "WhenBoat" };
const sf = "San Francisco → Alameda Seaplane";
const cd520 = { start: "16:10", end: "17:10", buoy: "17:00" };
const cdProg520 = { start: "16:10", end: "17:10", points: ["17:00"] };
const trip520 = { start: "17:00", end: "17:20", buoy: "17:15", trip: true };
const tripProg520 = { start: "17:00", end: "17:20", points: ["17:15"], trip: true };
const wb = [
  { name: "Countdown", when: "Mon 4:48 PM", note: "Before you leave, the big number is the leave countdown. The arrival is for whoever picks you up. The fill reaches the dock when boarding usually starts.",
    route: sf, btn: "On my way", now: "16:48:00", lead: "Leave in", target: "17:00", arrives: "5:45",
    l0: "Leave by 5:00 · 5:20 ferry", l1: "Then 6:05 ferry · leave by 5:45", watch2: "5:20 ferry",
    compact: { glyph: "mark", target: "17:00", ringStart: "16:10" }, bar: { ...cd520, now: "16:48" },
    android: { lead: "Leave in", target: "17:00", glyph: "mark", title: "Leave by 5:00 · 5:20 ferry", text: "Arrives 5:45 · Then 6:05 ferry · leave by 5:45", action: "On my way", prog: cdProg520 } },
  { name: "Leave now", when: "5:01 PM", note: "From leave-by until last call at 5:04, a minute before your own 15 minutes would only just make it. On my way is the main button now.",
    route: sf, btn: "On my way", prominent: true, now: "17:01:00", headline: "Leave now", arrives: "5:45",
    l0: "Leave by 5:00 · 5:20 ferry", l1: "Then 6:05 ferry · leave by 5:45", watch2: "5:20 ferry",
    compact: { text: "Now" }, bar: { ...cd520, now: "17:01" },
    android: { glyph: "mark", chip: "Now", title: "Leave now", text: "Arrives 5:45 · Leave by 5:00 · 5:20 ferry", action: "On my way", prog: cdProg520 } },
  { name: "On the way · on track", when: "5:03 PM · On my way at 5:00", note: "Now it's the time you have to get there. Stay before the buoy (be there by 5:15) and you're on track. The boat waits at the dock: the timetable, never a position.",
    route: sf, btn: "Stop", now: "17:03:00", lead: "You have", target: "17:15", arrives: "5:45",
    l0: "On track for the 5:20 ferry", l0claim: true, l1: "Be there by 5:15", watch2: "5:20 ferry · On track",
    compact: { glyph: "buoy", target: "17:15", ringStart: "17:00" }, bar: { ...trip520, now: "17:03" },
    android: { lead: "You have", target: "17:15", glyph: "buoy", title: "On track for the 5:20 ferry", text: "Arrives 5:45 · Be there by 5:15", action: "Stop", prog: tripProg520 } },
  { name: "On the way · cutting it close", when: "5:08 PM", note: "Behind the estimate, not a can't. Both arrivals are on screen for the call home.",
    route: sf, btn: "Stop", now: "17:08:00", lead: "You have", target: "17:15", arrives: "5:45",
    l0: "Might make the 5:20 ferry", l0claim: true, l1: "If you miss it: 6:05 ferry · arrives 6:30", watch2: "5:20 ferry · Might make it",
    compact: { glyph: "buoy", target: "17:15", ringStart: "17:00" }, bar: { ...trip520, now: "17:08" },
    android: { lead: "You have", target: "17:15", glyph: "buoy", title: "Might make the 5:20 ferry", text: "Arrives 5:45 · If you miss it: 6:05 ferry · arrives 6:30", action: "Stop", prog: tripProg520 } },
  { name: "Likely boarding", when: "5:12 PM", note: "Boarding usually starts about 10 min before. A hedge from the timetable, never the boat's position.",
    route: sf, btn: "Stop", now: "17:12:00", lead: "You have", target: "17:15", arrives: "5:45",
    l0: "On track for the 5:20 ferry", l0claim: true, l1: "Be there by 5:15", watch2: "5:20 ferry · On track",
    compact: { glyph: "buoy", target: "17:15", ringStart: "17:00" }, bar: { ...trip520, now: "17:12", boarding: true },
    android: { lead: "You have", target: "17:15", glyph: "buoy", title: "On track for the 5:20 ferry", text: "Arrives 5:45 · Be there by 5:15", action: "Stop", prog: tripProg520 } },
  { name: "Missed → next boat, still at work", when: "5:06 PM · no On my way by 5:04", note: "Past last call it follows the 6:05: leave by 5:45, home 6:30. The 5:20 keeps its own timer until it leaves, for anyone already walking.",
    route: sf, btn: "On my way", prominent: true, now: "17:06:00", lead: "Leave in", target: "17:45", arrives: "6:30",
    l0: "Leave by 5:45 · 6:05 ferry", l1timed: { text: "5:20 ferry departs in", target: "17:20" }, watch2: "6:05 ferry",
    compact: { glyph: "mark", target: "17:45", ringStart: "16:55" }, bar: { start: "16:55", end: "17:55", buoy: "17:45", now: "17:06" },
    android: { lead: "Leave in", target: "17:45", glyph: "mark", title: "Leave by 5:45 · 6:05 ferry", text: "Arrives 6:30 · Past your leave time for the 5:20 ferry", action: "On my way",
      prog: { start: "16:55", end: "17:55", points: ["17:45"] } } },
  { name: "Can't make it → next boat, on the way", when: "5:14:30 PM · two fixes agree", note: "Only two precise fixes that agree say can't. The words take the bold line, with the next boat and its arrival under them. One alert, shown on the watch: “Can't walk to the 5:20 PM” / “Next: 6:05 PM ferry · arrives 6:30 PM”.",
    route: sf, btn: "Stop", now: "17:14:30", lead: "You have", target: "18:00", arrives: "6:30",
    l0: "Can't walk to the 5:20 ferry in time", l0claim: true, l1: "Next: 6:05 ferry · arrives 6:30", l1bold: true, watch2: "6:05 ferry · Can't walk to the 5:20",
    compact: { glyph: "buoy", target: "18:00", ringStart: "17:00" }, bar: { start: "17:00", end: "18:05", buoy: "18:00", now: "17:14:30", trip: true },
    android: { lead: "You have", target: "18:00", glyph: "buoy", title: "Can't walk to the 5:20 ferry in time", text: "Next: 6:05 ferry · arrives 6:30", action: "Stop",
      prog: { start: "17:00", end: "18:05", points: ["18:00"], trip: true } } },
];

// ---- Woodstock: Towards Oakland, Tue Dec 8. 5:26 (arrives 5:33), 5:48 (5:55), 6:10; 8 + 2 walk; B 4 (proposed).
// Countdown only (decision 13a). The next shuttle rides behind, fainter, 22 min back.
const WS = { theme: "ws", island: "i-ws", watch: "w-ws", android: "a-dark", app: "Woodstock" };
const tw = "Towards Oakland";
const ws = [
  { name: "Countdown: the next shuttle and the one after", when: "Tue 5:10 PM", note: "“Do I wrap up quickly?” Leave by 5:16 for this one, or by 5:38 for the next, already on the track behind.",
    route: tw, now: "17:10:00", lead: "Leave in", target: "17:16", arrives: "5:33",
    l0: "Leave by 5:16 · 5:26 ferry", l1: "Then 5:48 ferry · leave by 5:38", watch2: "5:26 ferry",
    compact: { glyph: "mark", target: "17:16", ringStart: "16:22" }, bar: { start: "16:22", end: "17:22", buoy: "17:16", next: "16:48", now: "17:10" },
    android: { lead: "Leave in", target: "17:16", glyph: "mark", title: "Leave by 5:16 · 5:26 ferry", text: "Arrives 5:33 · Then 5:48 ferry · leave by 5:38",
      prog: { start: "16:22", end: "17:22", points: ["16:48", "17:16"] } } },
  { name: "Leave now", when: "5:16:30 PM", note: "Half a minute to last call (5:17). The one after stays on the line below.",
    route: tw, now: "17:16:30", headline: "Leave now", arrives: "5:33",
    l0: "Leave by 5:16 · 5:26 ferry", l1: "Then 5:48 ferry · leave by 5:38", watch2: "5:26 ferry",
    compact: { text: "Now" }, bar: { start: "16:22", end: "17:22", buoy: "17:16", next: "16:54:30", now: "17:16:30" },
    android: { glyph: "mark", chip: "Now", title: "Leave now", text: "Arrives 5:33 · Leave by 5:16 · 5:26 ferry",
      prog: { start: "16:22", end: "17:22", points: ["16:54:30", "17:16"] } } },
  { name: "Missed → the next shuttle", when: "5:18 PM · past last call", note: "No note, no alert, no old timer. It simply follows the 5:48, and the 6:10 is behind it.",
    route: tw, now: "17:18:00", lead: "Leave in", target: "17:38", arrives: "5:55",
    l0: "Leave by 5:38 · 5:48 ferry", l1: "Then 6:10 ferry · leave by 6:00", watch2: "5:48 ferry",
    compact: { glyph: "mark", target: "17:38", ringStart: "16:44" }, bar: { start: "16:44", end: "17:44", buoy: "17:38", next: "16:56", now: "17:18" },
    android: { lead: "Leave in", target: "17:38", glyph: "mark", title: "Leave by 5:38 · 5:48 ferry", text: "Arrives 5:55 · Then 6:10 ferry · leave by 6:00",
      prog: { start: "16:44", end: "17:44", points: ["16:56", "17:38"] } } },
  { name: "Before the midday break", when: "Tue 8:30 AM", note: "The next shuttle after this one is 98 min away, so no boat behind; the line below names it.",
    route: tw, now: "08:30:00", lead: "Leave in", target: "08:38", arrives: "8:55",
    l0: "Leave by 8:38 · 8:48 ferry", l1: "Then 10:26 ferry · leave by 10:16", watch2: "8:48 ferry",
    compact: { glyph: "mark", target: "08:38", ringStart: "07:44" }, bar: { start: "07:44", end: "08:44", buoy: "08:38", now: "08:30" },
    android: { lead: "Leave in", target: "08:38", glyph: "mark", title: "Leave by 8:38 · 8:48 ferry", text: "Arrives 8:55 · Then 10:26 ferry · leave by 10:16",
      prog: { start: "07:44", end: "08:44", points: ["08:38"] } } },
];

// ---- also specified (Lock Screen only, WhenBoat dark) ----------------------
const XD = { theme: "wb-d", lockOnly: true };
const extras = [
  { cap: "If the app doesn't run again · 5:10 PM", why: "The 4:48 post's fallback, switched by iOS at 5:00. Only a departure timer, no arrival, no leave-by for the next boat: true however long it stays up.",
    route: sf, btn: "On my way", now: "17:10:00", lead: "Departs in", target: "17:20",
    l0: "Leave by 5:00 · 5:20 ferry", l1: "Then 6:05 ferry", bar: { ...cd520, now: "17:10" } },
  { cap: "The switch with no app run · 5:06 PM", why: "Posted as Leave now at 5:01 (the rider opened the alert); at last call iOS switches to this fallback by itself: the 6:05 and the 5:20's own timer.",
    route: sf, btn: "On my way", now: "17:06:00", lead: "Departs in", target: "18:05",
    l0: "Leave by 5:45 · 6:05 ferry", l1timed: { text: "5:20 ferry departs in", target: "17:20" }, bar: { start: "16:55", end: "17:55", buoy: "17:45", now: "17:06" } },
  { cap: "Fix gone stale · 5:08 PM", why: "No usable fix for 2 min: the claim goes by itself. The trip's own timer stays, so the number doesn't jump; it never keeps saying “on track”.",
    route: sf, btn: "Stop", now: "17:08:00", lead: "You have", target: "17:15",
    l0: "Be there by 5:15 · 5:20 ferry", l1: "Then 6:05 ferry", bar: { ...trip520, now: "17:08" } },
  { cap: "At the terminal · 5:12 PM", why: "Walk only, two precise fixes. “You're”, so it can't read as the boat. Location stops; the next boat stays in case you miss it.",
    route: sf, btn: "Stop", now: "17:12:00", lead: "Departs in", target: "17:20", arrives: "5:45",
    l0: "You're at the terminal", l0claim: true, l1: "If you miss it: 6:05 ferry · arrives 6:30", bar: { ...trip520, now: "17:12", boarding: true } },
  { cap: "Departed · 5:20 PM, kept until 5:45", why: "Ended. The arrival stays for the ride, and the next boat always shows: reaching the gate doesn't prove you boarded.",
    route: sf, now: "17:20:00", headline: "5:20 ferry", arrives: "5:45",
    l0: "Then 6:05 ferry · arrives 6:30", bar: { rest: true } },
  { cap: "Last boat, past last call · 7:56 PM", why: "No next boat: the main screen's own words, and the 8:10's own timer for anyone already walking. The bar is the first thing dropped when text needs the room.",
    route: sf, btn: "On my way", now: "19:56:00", headline: "No more boats today", hlSmall: true, noBar: true, l0wrap: true,
    l0: "Next: tomorrow 7:10 AM ferry · leave by 6:50 AM", l1timed: { text: "8:10 ferry departs in", target: "20:10" } },
  { cap: "Demo data · 4:48 PM", why: "Synthetic data is always marked: the tag takes the route row's trailing side and the button moves down a row.",
    route: sf, btn: "On my way", tags: "Demo timetable", now: "16:48:00", lead: "Leave in", target: "17:00", arrives: "5:45",
    l0: "Leave by 5:00 · 5:20 ferry", l1: "Then 6:05 ferry · leave by 5:45", bar: { ...cd520, now: "16:48" } },
];

const head = `<div class="state heads"><div class="lab"></div>
  <div class="ch">iPhone Lock Screen</div><div class="ch">Dynamic Island: compact, minimal, expanded</div>
  <div class="ch">Apple Watch Smart Stack (<code>.small</code>)</div><div class="ch">Android 16 Live Update: status-bar chip and promoted notification</div></div>`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Live Activity study</title>
<style>
  /* Generated by build.mjs from docs/domain/live-activity.md (DRAFT, revision 4, not approved).
     Calm v3 "Sky panel" for WhenBoat, "Harbor night" (always the dark set) for Woodstock,
     Helvetica only, one accent. Static: one instant per frame, nothing moves. */
  :root { --page: #5F6B7A; }
  body { margin: 0; padding: 32px; background: var(--page); color: #fff; font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; }
  h1 { margin: 0 0 6px; font-size: 22px; letter-spacing: -0.2px; }
  .sub { margin: 0; max-width: 1080px; font-size: 14px; line-height: 1.5; opacity: .92; }
  h2 { margin: 40px 0 4px; font-size: 18px; }
  .scn { margin: 0 0 14px; font-size: 13.5px; opacity: .88; }
  code { font-family: inherit; font-weight: 600; }
  .num, .tm, .tm2, .arr b, .w1, .sb, .hd { font-variant-numeric: tabular-nums; }
  .state { display: flex; gap: 22px; align-items: flex-start; flex-wrap: wrap; margin-bottom: 26px; }
  .state > figure { margin: 0; }
  .lab { width: 172px; flex: none; font-size: 13px; line-height: 1.4; }
  .lab b { display: block; font-size: 15px; line-height: 1.3; margin-bottom: 3px; }
  .lab .when { display: block; font-weight: 600; opacity: .95; }
  .lab .why { display: block; margin-top: 6px; opacity: .85; }
  .heads { margin-bottom: 10px; }
  .ch { font-size: 12.5px; font-weight: 600; opacity: .85; width: 360px; }
  .ch:nth-child(4) { width: 184px; }
  .gl { display: block; flex: none; }

  /* Themes: tokens.md (WhenBoat) and studies/woodstock/d-harbor-night.html. */
  .wb-l { --panel: #F3F8FE; --ink: #0B2545; --ink2: #5B6B82; --lead: #1B6CD8; --btn: #1B6CD8; --btnink: #fff; --sea: #1B6CD8; --num: #0B2545; --boat: #0B2545; --dash: #1B6CD8; }
  .wb-d { --panel: #0D2038; --ink: #EAF2FF; --ink2: #93A6C0; --lead: #6EAEFF; --btn: #6EAEFF; --btnink: #0D2038; --sea: #6EAEFF; --num: #EAF2FF; --boat: #EAF2FF; --dash: #6EAEFF; }
  .ws   { --panel: #13243B; --ink: #F3EEE3; --ink2: #9DAABD; --lead: #9DAABD; --btn: #F3EEE3; --btnink: #13243B; --sea: #5E8DCC; --num: #FFC93C; --boat: #FFC93C; --dash: #5E8DCC; }
  .i-wb, .w-wb { --panel: #000; --ink: #EAF2FF; --ink2: #93A6C0; --lead: #6EAEFF; --btn: #6EAEFF; --btnink: #000; --sea: #6EAEFF; --num: #FFFFFF; --boat: #EAF2FF; --dash: #6EAEFF; }
  .i-ws, .w-ws { --panel: #000; --ink: #F3EEE3; --ink2: #9DAABD; --lead: #9DAABD; --btn: #F3EEE3; --btnink: #000; --sea: #5E8DCC; --num: #FFC93C; --boat: #FFC93C; --dash: #5E8DCC; }
  .w-wb { --panel: #0D2038; } .w-ws { --panel: #13243B; }

  /* iPhone Lock Screen: 360 wide, 160 tall (Apple's limit), the wave on the bottom edge. */
  .ls { position: relative; width: 360px; height: 160px; box-sizing: border-box; border-radius: 22px; overflow: hidden; background: var(--panel); color: var(--ink); }
  .ls .in { padding: 12px 18px 0; }
  .r1 { display: flex; justify-content: space-between; gap: 10px; font-size: 14px; line-height: 17px; font-weight: 500; color: var(--ink2); white-space: nowrap; }
  .r1 .rt { overflow: hidden; text-overflow: ellipsis; }
  .tags { font-size: 12px; font-weight: 600; color: var(--ink2); }
  .btn { font-size: 13px; font-weight: 600; color: var(--btn); white-space: nowrap; }
  .btn.pr { background: var(--btn); color: var(--btnink); border-radius: 9px; padding: 0 5px; font-size: 12.5px; }
  .r2 { display: flex; justify-content: space-between; align-items: flex-end; gap: 10px; margin-top: 3px; height: 46px; }
  .big { display: flex; align-items: baseline; gap: 8px; white-space: nowrap; }
  .lead { font-size: 17px; font-weight: 500; color: var(--lead); }
  .tm { font-size: 40px; line-height: 44px; font-weight: 700; letter-spacing: -0.8px; color: var(--num); }
  .tm2 { font-weight: 700; color: var(--ink); }
  .hl { font-size: 36px; line-height: 44px; font-weight: 700; letter-spacing: -0.7px; color: var(--num); }
  .hl.small { font-size: 29px; color: var(--ink); }
  .arr { text-align: right; font-size: 12px; line-height: 14px; color: var(--ink2); padding-bottom: 5px; white-space: nowrap; }
  .arr b { display: block; font-size: 20px; line-height: 22px; color: var(--ink); }
  .l0 { margin-top: 2px; font-size: 15px; line-height: 19px; font-weight: 500; white-space: nowrap; }
  .l0.claim { font-weight: 700; }
  .l1 { font-size: 14px; line-height: 18px; color: var(--ink2); white-space: nowrap; }
  .l1.bold { font-weight: 700; color: var(--ink); }
  .l1.wb { display: flex; justify-content: space-between; gap: 10px; }
  .ls .bar { position: absolute; left: 0; bottom: 0; }
  .l0.wrap .part { display: block; }

  /* Dynamic Island. */
  .isl { width: 360px; }
  .pair { display: flex; gap: 12px; align-items: center; margin-bottom: 10px; }
  .cmp { width: 250px; height: 37px; box-sizing: border-box; border-radius: 19px; background: #000; display: flex; align-items: center; justify-content: space-between; padding: 0 15px 0 11px; }
  .cmp .t { font-size: 15px; font-weight: 700; color: var(--num); font-variant-numeric: tabular-nums; }
  .min { position: relative; width: 37px; height: 37px; border-radius: 50%; background: #000; display: grid; place-items: center; }
  .min .ring { position: absolute; inset: 0; }
  .min .mg { position: relative; display: grid; place-items: center; }
  .min .mt { font-size: 11px; font-weight: 700; color: var(--num); }
  .exp { position: relative; width: 360px; height: 160px; box-sizing: border-box; border-radius: 44px; background: #000; color: var(--ink); padding: 14px 22px 0; overflow: hidden; }
  .exp .et { display: flex; justify-content: space-between; align-items: center; font-size: 14px; line-height: 18px; font-weight: 500; color: var(--ink2); font-variant-numeric: tabular-nums; }
  .exp .r2 { height: 38px; margin-top: 2px; align-items: baseline; }
  .exp .lead { font-size: 15px; } .exp .tm { font-size: 32px; line-height: 38px; } .exp .hl { font-size: 30px; line-height: 38px; }
  .exp .l0 { font-size: 14px; line-height: 18px; margin-top: 0; } .exp .l1 { font-size: 13px; line-height: 17px; }
  .exp .bar { position: absolute; left: 16px; bottom: 2px; }

  /* Apple Watch Smart Stack, .small (proposed). */
  .wt { width: 184px; box-sizing: border-box; border-radius: 22px; background: var(--panel); color: var(--ink); padding: 11px 13px 12px; }
  .w1 { margin-top: 6px; white-space: nowrap; display: flex; align-items: baseline; gap: 5px; }
  .w1 .lead { font-size: 13px; } .w1 .tm { font-size: 24px; line-height: 26px; letter-spacing: -0.4px; } .w1 .wh { font-size: 21px; line-height: 26px; font-weight: 700; color: var(--num); }
  .w2 { margin-top: 2px; font-size: 12.5px; line-height: 16px; color: var(--ink2); }

  /* Android: system-drawn (a mock). Colors, fonts and the chip are the system's (UNVERIFIED). */
  .a-light { --a-bg: #F4F4F6; --a-ink: #1B1B1F; --a-ink2: #46464F; --a-seg: #1B6CD8; --a-chip: #1B6CD8; --a-chipink: #fff; --boat: #1B1B1F; --dash: #1B6CD8; }
  .a-dark  { --a-bg: #26272B; --a-ink: #E6E1E5; --a-ink2: #C4C6CF; --a-seg: #5E8DCC; --a-chip: #FFC93C; --a-chipink: #0B1626; --boat: #E6E1E5; --dash: #5E8DCC; }
  .ad { width: 360px; }
  .sb { display: flex; align-items: center; gap: 10px; height: 30px; padding: 0 12px; margin-bottom: 8px; border-radius: 15px; background: #000; color: #fff; font-size: 13px; font-weight: 600; box-sizing: border-box; }
  .chip { display: inline-flex; align-items: center; gap: 6px; height: 22px; padding: 0 9px 0 7px; border-radius: 11px; background: var(--a-chip); color: var(--a-chipink); --boat: var(--a-chipink); --dash: var(--a-chipink); }
  .chip b { font-size: 12.5px; }
  .nt { background: var(--a-bg); color: var(--a-ink); border-radius: 24px; padding: 13px 16px 12px; }
  .hd { display: flex; align-items: center; gap: 7px; font-size: 12px; color: var(--a-ink2); --boat: var(--a-ink); }
  .tt { margin-top: 7px; font-size: 15px; line-height: 19px; font-weight: 700; }
  .tx { margin-top: 2px; font-size: 13.5px; line-height: 18px; color: var(--a-ink2); }
  .prog { display: block; margin-top: 6px; }
  .ac { margin-top: 6px; font-size: 13.5px; font-weight: 700; color: var(--a-ink); }

  .extras { display: flex; flex-wrap: wrap; gap: 22px; }
  .extras figure { margin: 0; width: 360px; }
  .extras figcaption { margin-top: 8px; font-size: 13px; line-height: 1.4; }
  .extras figcaption b { display: block; font-size: 14px; }

  .notes { margin-top: 40px; max-width: 1080px; font-size: 14px; line-height: 1.5; }
  .notes ul { padding-left: 18px; margin: 6px 0 0; }
  .notes li + li { margin-top: 4px; }

  @media (max-width: 720px) {
    body { padding: 24px 16px; }
    .heads { display: none; }
    .lab { width: 100%; }
    .ls, .exp, .isl, .ad, .extras figure { max-width: 100%; }
    .cmp { width: 220px; }
  }
</style>
</head>
<body>
<h1>Live Activity: countdown and On my way</h1>
<p class="sub">A study for <code>docs/domain/live-activity.md</code> (draft, revision 4, not approved). Each row is one instant on every surface. Every word is an engine string from that page except the UI labels <code>On my way</code>, <code>Stop</code> and <code>Towards Oakland</code>. The system draws the ticking digits (shown here as they'd read at that instant) and the fills. Before you leave, the bar is the timetable counting down to boarding, with the hollow buoy at your leave-by. On the way, the boat waits at the dock (departure, the red line) and the buoy marks be-there-by (the green line); there is no “you” marker. The small glyph in the island and the Android chip says what the number counts to: the boat mark (leave by), the buoy (be there by) or the dock (departs).</p>

<h2>WhenBoat · Sky panel (light)</h2>
<p class="scn">San Francisco → Alameda Seaplane, the 5:20 (arrives 5:45), walk 15 + 5 min margin, then the 6:05 (arrives 6:30). Location is read only during a trip started with On my way.</p>
${head}
${wb.map((f) => row(f, WB)).join("\n")}

<h2>Woodstock · Harbor night (always dark)</h2>
<p class="scn">Towards Oakland, the 5:26 (arrives 5:33), then the 5:48 (5:55) and the 6:10; 8 min to the dock + 2. Not a commuter app: the countdown always shows the next shuttle and the one after, and no trips with location in v1 (decision 13b). Noun “ferry” until the owner picks.</p>
${head}
${ws.map((f) => row(f, WS)).join("\n")}

<h2>Also specified · WhenBoat Lock Screen (dark)</h2>
<div class="extras">
${extras.map((f) => `<figure>${row(f, XD)}<figcaption><b>${f.cap}</b>${f.why}</figcaption></figure>`).join("\n")}
</div>

<div class="notes">
  <b>Still the owner's call (live-activity.md, Open owner decisions):</b>
  <ul>
    <li><b>2 · On-the-way wording.</b> Proposed <code>You have</code> + timer to be-there-by, then <code>Departs in</code>. Revision 3's <code>Be there in</code> read like a navigation ETA. Alternatives: <code>Get there within</code> + timer; the timer first, <code>12:00 to get there</code>; <code>Departs in</code> the whole way; or <code>Be there by 5:15</code> with no timer. Before you leave it stays <code>Leave in</code>.</li>
    <li><b>3 · Claims.</b> Proposed <code>On track for</code> / <code>Might make</code> / <code>Can't walk to … in time</code> (words WhenBoat already uses). Alternatives: <code>Ahead of the estimate</code> / <code>Behind the estimate</code>, <code>You're on track for</code>, or <code>On track · 5 min to spare</code>. Never <code>You'll make it</code>.</li>
    <li><b>4 · The bar.</b> On a trip the boat waits at the dock and the buoy marks be-there-by; no “you” marker and no green or red in v1. The words carry the claim.</li>
    <li><b>5 · The switch.</b> At last call, a minute before your own minutes run out, keeping the old boat's own timer until it leaves.</li>
    <li><b>12 · Can't.</b> Two precise fixes that agree, undone if a newer fix finds the first boat reachable, one alert per trip.</li>
    <li><b>13 · Woodstock.</b> 13a the countdown (shown here); 13b trips with location, later. And its noun.</li>
    <li><b>17 · Timers.</b> A glyph per target in the island and the chip; what long countdowns (hours ahead) show.</li>
  </ul>
  <b style="display:block;margin-top:14px">Not checked (UNVERIFIED):</b>
  <ul>
    <li>Nothing here ran on a device. Android's notification, chip and progress bar, the watch card and the island are drawn by the system; their colors, fonts and the chip's look are guesses, and so are the buoy and dock glyphs (they'd be generated from <code>web/brand/</code>). On device the system font replaces Helvetica in Android's notification.</li>
    <li>That iOS switches to the fallback at the stale date with the app suspended or killed (probe P12), which the “no app run” frames assume.</li>
    <li>The Lock Screen and expanded frames are held to 160 pt at the default text size; larger sizes follow the drop order (the bar, then a caption or Then line, then the arrival column), and the can't line with its next-boat line is never dropped. The island's own height limit is unverified.</li>
    <li>Whether the boat can ride the system fill inside a Live Activity (probe P8). If not, the countdown's fill moves and the boat waits at the dock, as it does on a trip. Whether the location indicator pushes a trip into the minimal view (probe P14).</li>
  </ul>
</div>
</body>
</html>
`;

writeFileSync(join(here, "index.html"), html);
console.log("wrote", join(here, "index.html"));
