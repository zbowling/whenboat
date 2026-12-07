// The departure board. Offline-first: render from the localStorage cache at
// once, refresh from the API in the background, and recompute only at the
// instants the screen can change (one setTimeout chain, re-checked on
// visibilitychange/focus). No per-second ticking. When the API can't be
// reached (or hasn't answered within two seconds) and the cache can't answer
// for today, the timetable bundled with the site (snapshot.ts) answers
// instead. Advisories (GET /alerts) are
// fetched on their own schedule, with or without realtime, and shown as one
// banner above the answer panel; they never change the answer. With
// `Estimate from my location` on, the in-memory location session
// (here-session.ts) adds the engine's `here` to the answer, the rows and the
// footnote; it never changes a request, a stored value or a URL.

import {
  ADVISORY_LABELS,
  type AdvisoryGlyph,
  type AdvisoryItem,
  type AdvisorySelection,
  pairRouteIds,
  selectAdvisories,
} from "../engine/advisory";
import { computeAnswer, nextTextChange } from "../engine/answer";
import { track } from "../engine/track";
import { CONNECTIONS_NOTE } from "../engine/connections";
import { chooseDirection, type DirectionChoice } from "../engine/direction";
import { locationApplies, operatorAlerts } from "../engine/board";
import { alternativeLabel, dateLine, operatorLine } from "../engine/labels";
import { alternativesAfter, deliver, planReminder, reconcile } from "../engine/reminder";
import { clockTime, fullTime, localDate } from "../engine/time";
import { type Here, pairHere } from "../engine/travel";
import type { Answer, DepartureBoard, TerminalRef } from "../engine/types";
import { API_BASE, APP_VERSION, CONNECTION_RULES, OPERATOR_ATTRIBUTION, OPERATOR_FALLBACK, REGION } from "../config";
import {
  alertFromPlan,
  alertWakeAt,
  applyDelivery,
  applyReconcile,
  type ArmedAlert,
  checkAlert,
  isLive,
  loadAlert,
  notifyIfGranted,
  playHorn,
  primeAudio,
  saveAlert,
  savedReminder,
} from "./alert";
import {
  ADVISORY_MIN_GAP_MS,
  ADVISORY_POLL_MS,
  addDismissed,
  advisoryFeed,
  alertsPath,
  DISMISSED_KEY,
  isAlertsDoc,
  loadDismissed,
  operatorName,
  pruneDismissed,
} from "./advisories";
import { apiUrl, getJSON } from "./api";
import { ALERTS_CACHE_KEY, boardFromCache, type CacheView, DataCache, DEFAULT_TIME_ZONE, scheduleInUse } from "./cache";
import type { Manifest, TerminalCatalog } from "./contract";
import { $, bellIcon, closeIcon, h, infoIcon, noServiceIcon, pieces, setText, show } from "./dom";
import { lineFor } from "./driver-defaults";
import { HereSession } from "./here-session";
import { browserLocation } from "./location";
import {
  caption,
  type ConnectionLine,
  dateOptions,
  type FootPart,
  footnoteParts,
  headlineLayout,
  headlineParts,
  nextChange,
  keepDots,
  type RowVM,
  departedRow,
  rowsFor,
  sailingName,
  splitDot,
  statusLine,
  timetableAbout,
  timetableConnections,
  upcoming,
} from "./model";
import {
  loadPrefs,
  planFor,
  type Prefs,
  resetPrefs,
  resolveClock,
  savePrefs,
  systemClock,
  toEngineCommute,
} from "./prefs";
import { createReminderSheet } from "./reminder-ui";
import {
  byName,
  loadLastRoute,
  loadOverride,
  parseShareParams,
  resolveSaved,
  type Route,
  saveLastRoute,
  saveOverride,
  shareUrl,
} from "./route";
import { createTrackFoot } from "./track-foot";
import { createSettings } from "./settings-ui";
import { loadTravelTable, travelPath } from "./travel-table";
import { cacheCoversToday, loadSnapshot, type Snapshot, snapshotPath, snapshotVersion, withSnapshot } from "./snapshot";
import { openStorage } from "./storage";
import { type Net, TimetableSync } from "./sync";
import { claimRouteEvent, forgetRouteLog, routeBatch, sendTelemetry, telemetryAllowed } from "./telemetry";

interface Term extends TerminalRef {
  url: string | null;
  destinations: string[];
  operator?: string;
  operators?: string[];
}
type View = { kind: "commute"; id: string } | { kind: "browse"; route: Route; viaLink: boolean } | { kind: "none" };

/**
 * How long a sync may take before the timetable built into the site answers
 * meanwhile, when nothing cached covers today (a first visit, or a cache
 * that has run out). A healthy API answers well within it, so it never
 * downloads the bundled file; a slow or stalled one doesn't keep the rider
 * looking at "Getting the timetable…" until its 15 s timeout.
 */
const SNAPSHOT_GRACE_MS = 2_000;
const BASE_TITLE = document.title;

export function boot() {
  const kv = openStorage();
  forgetRouteLog(kv); // no route counts in this build (TELEMETRY_AVAILABLE)
  const cache = new DataCache(kv);
  let prefs: Prefs = loadPrefs(kv);
  const sysClock = systemClock();
  const clock = () => resolveClock(prefs.clock, sysClock);
  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  // The bundled timetable, loaded only as the last fallback (see sync()).
  let snapshot: Snapshot | null = null;
  let snapshotTried: Promise<void> | null = null;
  const tz = () => cache.manifest?.body.timeZone ?? snapshot?.manifest.timeZone ?? DEFAULT_TIME_ZONE;
  const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

  const boardEl = $("board");
  const fromSel = $("from", HTMLSelectElement);
  const toSel = $("to", HTMLSelectElement);
  const flipBtn = $("flip", HTMLButtonElement);
  const horn = $("horn", HTMLAudioElement);

  // The answer panel's foot: the track (docs/design/studies/motion/spec-draft.md).
  const foot = createTrackFoot($("sea"), { now: () => Date.now(), waveMotion: () => prefs.waveMotion });

  // ---------- location (page memory only; docs/domain/travel-time.md) ----------
  const here = new HereSession({
    provider: browserLocation(() => Date.now()),
    loadTable: () => loadTravelTable(travelPath(REGION), REGION),
    now: () => Date.now(),
    enabled: () => prefs.estimateFromLocation,
    visible: () => document.visibilityState === "visible",
    changed: () => {
      render();
      settings.locationChanged();
    },
  });
  /** The main screen's `here` and its route, as last drawn: only then can it set the reminder sheet's default. */
  let shownHere: { from: string; to: string; here: Here } | null = null;

  // ---------- terminals ----------
  const buildTerms: Term[] = [...fromSel.options]
    .filter((o) => o.value)
    .map((o) => ({ id: o.value, name: o.text, shortName: o.dataset.short ?? o.text, url: null, destinations: [] }));
  let terms = new Map<string, Term>();
  let retired: TerminalCatalog["retired"] = [];
  /**
   * The terminals of the timetable that answers today (DataCache.activeCatalog):
   * a new catalog waits, like its day files, until its version has today's
   * file. Read again before every render, since a sync, the bundled
   * timetable or the date can change which version answers. A render passes
   * its own `now`, so the whole render works from one reading of the clock.
   */
  function loadTerms(now: number = Date.now()) {
    const cat = cache.activeCatalog(cacheView(), localDate(now, tz()), snapshot?.terminals ?? null);
    const list: Term[] = cat?.terminals.length
      ? cat.terminals.map((t) => ({
          id: t.id,
          name: t.name,
          shortName: t.shortName,
          url: t.url ?? null,
          destinations: t.destinations ?? [],
          ...(t.operator !== undefined ? { operator: t.operator } : {}),
          ...(t.operators ? { operators: t.operators } : {}),
        }))
      : buildTerms;
    terms = new Map(list.map((t) => [t.id, t]));
    retired = cat?.retired ?? [];
  }
  loadTerms();
  /**
   * A saved id as the active catalog names it: forward through its
   * `retired` list, or (an id newer than it) back through the newest
   * cached catalog's (route.ts resolveSaved).
   */
  const resolveId = (id: string): string | null =>
    resolveSaved(id, (x) => terms.has(x), retired, cache.catalog?.body.retired ?? [], terms.keys());
  /** A terminal's names from any catalog this page knows, for one the active catalog no longer lists. */
  const former = (id: string): { name: string; shortName: string } | null => {
    const lists = [
      cache.catalog?.body.terminals,
      ...[...cache.versions().keys()].map((v) => cache.catalogOf(v)?.body.terminals),
      snapshot?.terminals.terminals,
      buildTerms,
    ];
    for (const l of lists) {
      const t = l?.find((x) => x.id === id);
      if (t) return { name: t.name, shortName: t.shortName };
    }
    return null;
  };
  const ref = (id: string): TerminalRef => {
    const t = terms.get(id);
    if (!t) throw new Error(`unknown terminal ${id}`);
    return { id: t.id, name: t.name, shortName: t.shortName };
  };

  // ---------- which route ----------
  function initialView(): View {
    const link = parseShareParams(location.search, (id) => resolveId(id) !== null);
    const linkFrom = link && resolveId(link.from);
    const linkTo = link && resolveId(link.to);
    if (linkFrom && linkTo) return { kind: "browse", route: { from: linkFrom, to: linkTo }, viaLink: true };
    if (prefs.defaultCommuteId && prefs.commutes.some((c) => c.id === prefs.defaultCommuteId))
      return { kind: "commute", id: prefs.defaultCommuteId };
    const last = loadLastRoute(kv);
    return last ? { kind: "browse", route: last, viaLink: false } : { kind: "none" };
  }
  let view: View = initialView();

  function current(now: number): { route: Route | null; choice: DirectionChoice | null } {
    if (view.kind === "commute") {
      const id = view.id;
      const c = prefs.commutes.find((x) => x.id === id);
      const home = c && resolveId(c.home);
      const work = c && resolveId(c.work);
      if (c && home && work && home !== work) {
        const ov = loadOverride(kv);
        const choice = chooseDirection(
          toEngineCommute({ ...c, home, work }, tz()),
          now,
          ov?.commuteId === c.id ? { direction: ov.direction, setAt: ov.setAt } : null,
        );
        return { route: { from: choice.from, to: choice.to }, choice };
      }
      // A commute this timetable can't place (a terminal retired with no
      // replacement) asks the rider to choose, but stays the view: a later
      // timetable that has it again shows it without a reload. A deleted one goes.
      if (c) return { route: null, choice: null };
      view = { kind: "none" };
    }
    if (view.kind === "browse") {
      const from = resolveId(view.route.from);
      const to = resolveId(view.route.to);
      if (from && to && from !== to) return { route: { from, to }, choice: null };
    }
    return { route: null, choice: null };
  }

  /**
   * Show a route. `persist` remembers it as the last route; a notification
   * tap shows the alert's sailing without persisting browsing mode, so the
   * next visit still opens on the commute.
   */
  function setRoute(route: Route, persist = true) {
    const viaLink = view.kind === "browse" && view.viaLink;
    view = { kind: "browse", route, viaLink };
    if (persist) saveLastRoute(kv, route);
    // Only a page opened from a share link keeps its URL in step; otherwise
    // the address bar stays "/" so a saved commute never leaks into a URL.
    if (viaLink) history.replaceState(null, "", shareUrl(location.origin, route));
  }

  // ---------- data ----------
  let net: Net = "loading";
  /** With net "error": the API answered, but day files its manifest covers are missing (sync.ts). */
  let incomplete = false;
  // A declaration (hoisted): loadTerms() reads it before this line runs.
  function cacheView(): CacheView {
    return withSnapshot(
      {
        manifest: cache.manifest?.body ?? null,
        versions: cache.versions(),
        getDay: (v: string, d: string) => cache.getDay(v, d),
        realtime: cache.realtime,
      },
      snapshot,
    );
  }
  const hasData = () => cache.manifest !== null || cache.versions().size > 0 || snapshot !== null;
  /** Whether the board's answer comes from the bundled timetable rather than the cache. */
  const onSnapshot = (board: DepartureBoard) =>
    snapshot !== null &&
    board.schedule.version === snapshotVersion(snapshot) &&
    !cache.versions().has(snapshotVersion(snapshot));

  /**
   * The last fallback: the API failed (or hasn't answered within
   * SNAPSHOT_GRACE_MS) and nothing cached covers today, so read the
   * timetable bundled with the site. Tried once per failure streak.
   */
  function useSnapshotIfNeeded(now: number): Promise<void> {
    if (snapshot || cacheCoversToday(cache.versions(), localDate(now, tz()))) return Promise.resolve();
    snapshotTried ??= loadSnapshot(snapshotPath(REGION), REGION).then((s) => {
      snapshot = s;
      if (!s)
        snapshotTried = null; // a later failure may try again
      else loadTerms();
    });
    return snapshotTried;
  }
  // The catalog's entries, when it has them: they name the pair's operators
  // (a saved alert keeps plain references).
  const boardFor = (from: TerminalRef, to: TerminalRef, now: number) =>
    boardFromCache(cacheView(), terms.get(from.id) ?? from, terms.get(to.id) ?? to, now, REGION);

  let syncing: Promise<void> | null = null;
  // Which files to ask for, what each answer means and when to sync again
  // (sync.ts); this page only runs it and draws the result.
  const timetable = new TimetableSync({
    region: REGION,
    cache,
    get: (link, etag) => getJSON(apiUrl(API_BASE, link), etag ?? null),
    now: () => Date.now(),
    online: () => navigator.onLine,
    onCatalog: () => {
      loadTerms();
    },
  });

  let graceTimer = 0;
  function sync(): Promise<void> {
    syncing ??= (async () => {
      const started = Date.now();
      clearTimeout(graceTimer);
      if (!snapshot && !cacheCoversToday(cache.versions(), localDate(started, tz())))
        graceTimer = window.setTimeout(() => {
          if (!syncing) return; // it answered (or failed, which loads the snapshot itself)
          void useSnapshotIfNeeded(Date.now()).then(() => {
            // Nothing cached covers today, so the half-done sync can't
            // change today's answer: show the bundled timetable now.
            if (snapshot) render();
          });
        }, SNAPSHOT_GRACE_MS);
      try {
        const r = await timetable.run();
        ({ net, incomplete } = r);
        if (r.fallback) await useSnapshotIfNeeded(started);
      } finally {
        clearTimeout(graceTimer);
        syncing = null;
        render();
        schedulePoll();
      }
    })();
    return syncing;
  }

  let pollTimer = 0;
  function schedulePoll() {
    clearTimeout(pollTimer);
    if (document.visibilityState !== "visible") return;
    pollTimer = window.setTimeout(() => void poll(), timetable.pollDelay());
  }

  async function poll() {
    if (timetable.fullDue()) {
      await sync();
      return;
    }
    // Realtime only; "error" stays until a full sync completes.
    ({ net, incomplete } = await timetable.refresh());
    render();
    schedulePoll();
  }

  // ---------- advisories: GET /alerts, whether or not realtime is on ----------
  let advTried = 0;
  let advTimer = 0;
  let advSyncing: Promise<void> | null = null;

  /**
   * One conditional GET of the region's list. A 200 with a valid document
   * replaces the cache, a 304 confirms it, and anything else (offline, 4xx,
   * 5xx, a malformed body) leaves it untouched. `force` skips the 60 s gap.
   */
  function syncAdvisories(force = false): Promise<void> {
    if (!force && Date.now() - advTried < ADVISORY_MIN_GAP_MS) {
      scheduleAdvisories();
      return Promise.resolve();
    }
    advSyncing ??= (async () => {
      advTried = Date.now();
      try {
        const prev = cache.alerts;
        const link = cache.manifest?.body.links.alerts ?? alertsPath(REGION);
        const r = await getJSON<unknown>(apiUrl(API_BASE, link), prev?.etag ?? null);
        if (r.kind === "ok" && isAlertsDoc(r.body, REGION)) {
          cache.setAlerts(r.body, r.etag, Date.now());
          pruneDismissed(kv, r.body.alerts);
        } else if (r.kind === "notModified") cache.touchAlerts(Date.now());
      } catch {
        // Offline or unreadable: keep the last good list.
      } finally {
        advSyncing = null;
        // A timetable sync in flight renders when it's done; drawing now
        // would show its half-written cache.
        if (!syncing) render();
        scheduleAdvisories();
      }
    })();
    return advSyncing;
  }

  /** Every 5 minutes while the page is visible; nothing in the background. */
  function scheduleAdvisories() {
    clearTimeout(advTimer);
    if (document.visibilityState !== "visible") return;
    const wait = Math.max(ADVISORY_MIN_GAP_MS, advTried + ADVISORY_POLL_MS - Date.now());
    advTimer = window.setTimeout(() => void syncAdvisories(), wait);
  }

  // ---------- alert ----------
  let alert: ArmedAlert | null = loadAlert(kv);
  if (alert && alert.state !== "armed" && Date.now() - (alert.handledAt ?? 0) > 3_600_000) {
    alert = null;
    saveAlert(kv, null);
  }
  const setAlert = (a: ArmedAlert | null) => {
    alert = a;
    saveAlert(kv, a);
  };
  // After a reload the arming click is gone; re-unlock audio on the next interaction.
  if (alert?.state === "armed") {
    const unlock = () => void primeAudio(horn);
    addEventListener("pointerdown", unlock, { once: true, capture: true });
    addEventListener("keydown", unlock, { once: true, capture: true });
  }

  /**
   * The alert's terminals as the active catalog names them (`resolveId`,
   * like every other saved id): a new timetable that renames a terminal
   * keeps the alert on its boat, under the new id, where reconcile then
   * finds the sailing by its day and departure and re-keys it silently.
   * Without this the board for the old id is empty and the alert is removed
   * as "no longer in the timetable". A terminal retired for good stays as
   * saved (its sailings really are gone).
   */
  function followTerminals() {
    if (!alert) return;
    const from = resolveId(alert.from.id);
    const to = resolveId(alert.to.id);
    if (!from || !to || from === to || (from === alert.from.id && to === alert.to.id)) return;
    setAlert({ ...alert, from: ref(from), to: ref(to) });
  }

  /**
   * Reconcile, then deliver. Every render follows new data (a sync, a
   * realtime poll, the cache on load) or a timer, so the alert is reconciled
   * with the board the data now gives for its own pair, with its saved
   * minutes and sound (the engine's reconcile(), the same rules as the apps):
   * a renamed trip re-keys it silently, a fresh earlier estimate moves it
   * earlier, a deadline pulled into the past sounds it now, a cancelled or
   * vanished sailing removes it, a boat that has gone ends it silently (a
   * sounded or late notice too: never "Leave now" for a boat that has gone).
   * Never later, never twice: the same data again changes nothing. When the
   * alert is due, the engine's deliver() decides what it shows, however late
   * the timer ran: nothing once the boat has gone, the removal notice, or the
   * alert's own title and body (no horn when it is more than two minutes
   * late). Returns when the alert next needs a look without new data: its
   * alert instant, or the moment its boat goes.
   */
  function runAlert(now: number): number | null {
    followTerminals();
    const board = isLive(alert) ? boardFor(alert.from, alert.to, now) : null;
    if (isLive(alert)) {
      const prev = alert;
      const r = reconcile({ reminder: savedReminder(prev), board, now, clock: clock() });
      const next = applyReconcile(prev, r, now);
      if (next.changed) {
        setAlert(next.alert);
        // The timer holds the new instant now; only then say so.
        if (next.announce) setText($("live"), next.announce);
        sheet.alertChanged(next.alert, next.announce, prev);
      }
    }
    const c = checkAlert(alert, now);
    if ((c === "fire" || c === "late") && alert) {
      const prev = alert;
      const d = deliver({ reminder: savedReminder(prev), board, now, clock: clock() });
      const shown = applyDelivery(prev, d, now, c === "late");
      setAlert(shown);
      // The alert's own sheet, when open, stops saying it is set (shown, removed or over).
      sheet.alertChanged(shown, null, prev);
      if (shown && (shown.state === "fired" || shown.state === "late")) {
        // A notification the browser shows now carries the delivery instant as its time.
        notifyIfGranted(shown, shown.title, shown.body, () => {
          showAlertSailing(shown);
        });
        // On time only, and never for Quiet; the banner (and notification) still show.
        if (shown.state === "fired" && shown.sound === "horn")
          void playHorn(horn).then((ok) => {
            if (alert?.key === shown.key) {
              setAlert({ ...alert, played: ok });
              drawBanner(Date.now());
            }
          });
      }
    }
    return alertWakeAt(alert, board, now);
  }

  /** A notification tap: bring the page forward on the alert's route and day, without persisting it. */
  function showAlertSailing(a: ArmedAlert) {
    window.focus();
    const now = Date.now();
    const shown = current(now).route;
    if (shown?.from !== a.from.id || shown.to !== a.to.id) setRoute({ from: a.from.id, to: a.to.id }, false);
    selectedDate = a.serviceDate;
    // Not a location trigger (a hidden page brought forward is a show anyway).
    here.quiet();
    render();
  }

  /**
   * One tap on an alternative in the banner arms it with the same travel
   * time and margin, inside this click (which also unlocks the horn).
   */
  async function armAlternative(sailingId: string) {
    const prev = alert;
    if (!prev) return;
    // Keep the rider's sound choice; a horn needs this click to unlock audio.
    const primed = prev.sound === "horn" ? await primeAudio(horn) : false;
    const now = Date.now();
    const b = boardFor(prev.from, prev.to, now);
    const sound = primed ? "horn" : "quiet";
    const minutes = { accessMinutes: prev.accessMinutes, marginMinutes: prev.marginMinutes };
    const plan = planReminder({ board: b, sailingId, now, plan: minutes, sound, clock: clock() });
    const sailing = b.sailings.find((x) => x.id === sailingId);
    const next =
      sailing && alertFromPlan({ plan, sailing, region: b.region, from: prev.from, to: prev.to, ...minutes, sound });
    if (!next) {
      render(); // e.g. its leave time passed meanwhile: the banner offers what's left
      return;
    }
    setAlert(next);
    render();
    // Confirm only after the timer is armed, then keep focus near it: the
    // answer's "Reminder set" action when it's for the answer's sailing.
    setText(
      $("live"),
      primed || prev.sound === "quiet"
        ? next.confirmation
        : `${next.confirmation}. This browser didn’t allow sound, so the alert will be visual only.`,
    );
    const remind = $("remind-answer");
    (!remind.hidden && remind.dataset.sailing === next.sailingId ? remind : $("armed-line")).focus();
  }

  function drawBanner(now: number) {
    const banner = $("alert-banner");
    const a = alert && alert.state !== "armed" ? alert : null;
    show(banner, !!a);
    document.title = a && a.state !== "cancelled" ? `Leave now · ${BASE_TITLE}` : BASE_TITLE;
    if (!a) return;
    const alts = $("alert-alts");
    alts.replaceChildren();
    if (a.state === "fired" || a.state === "late") {
      // The engine's title and body as deliver() gave them, on time or late:
      // a late alert says the same thing, it just never plays the horn.
      setText($("alert-title"), a.title);
      setText($("alert-body"), a.body);
      const late = a.state === "late";
      show($("alert-sound"), late ? a.sound === "horn" : a.played === false);
      setText(
        $("alert-sound"),
        late
          ? "This page was in the background or closed when this alert was due, so no horn played."
          : "The browser blocked the horn, so this alert is silent.",
      );
      return;
    }
    show($("alert-sound"), false);
    const b = boardFor(a.from, a.to, now);
    const ck = clock();
    // Up to two later boats, as the engine offers them; recomputed at each
    // render, so one whose leave time passes drops out.
    const offered = alternativesAfter(b, now, a, { id: a.sailingId, scheduled: Date.parse(a.scheduledDeparture) });
    const plan = planReminder({ board: b, sailingId: a.sailingId, now, plan: a, sound: a.sound, clock: ck });
    setText($("alert-title"), a.message ?? plan.text.message ?? "Your ferry was cancelled");
    setText(
      $("alert-body"),
      offered.length
        ? "Pick another sailing for a new alert with the same travel time. Nothing is re-armed automatically."
        : "There’s no later sailing to offer. Nothing is re-armed automatically.",
    );
    // The engine's label for each (`Use the 6:05 PM ferry`, `… tomorrow`); one tap arms it.
    for (const c of offered) {
      const btn = h(
        "button",
        { type: "button", class: "textbtn", "data-alt": c.sailing.id },
        alternativeLabel(c.scheduled, now, b.timeZone, ck),
      );
      alts.append(h("li", {}, btn));
    }
  }

  // ---------- rendering ----------
  let lastPrimary: string | null | undefined;
  let lastHeadline = "";
  let renderTimer = 0;
  let selectedDate: string | null = null;
  const sentThisSession = new Set<string>();

  function syncPickers(route: Route | null) {
    const order = byName([...terms.values()]);
    fillSelect(fromSel, order, route?.from ?? fromSel.value);
    const from = terms.get(route?.from ?? fromSel.value);
    const dests = from?.destinations.length
      ? order.filter((t) => from.destinations.includes(t.id) || t.id === route?.to)
      : order.filter((t) => t.id !== from?.id);
    fillSelect(toSel, dests, route?.to ?? toSel.value);
    for (const [sel, nameId] of [
      [fromSel, "from-name"],
      [toSel, "to-name"],
    ] as const) {
      const t = terms.get(sel.value);
      const el = $(nameId);
      el.classList.toggle("placeholder", !t);
      // The full name wraps freely, except that its last word stays with the
      // chevron (so the TO dot lines up with a word, not a lone chevron).
      const name = t ? t.name : "Choose a terminal";
      const cut = name.lastIndexOf(" ");
      setText($(`${nameId}-text`), cut > 0 ? name.slice(0, cut) : "");
      setText($(`${nameId}-last`), cut > 0 ? name.slice(cut + 1) : name);
    }
    flipBtn.disabled = !route;
  }

  function fillSelect(sel: HTMLSelectElement, list: Term[], value: string) {
    const ids = list.map((t) => t.id).join("|");
    if (sel.dataset.ids !== ids) {
      const placeholder = h("option", { value: "", disabled: true }, "Choose a terminal");
      sel.replaceChildren(
        placeholder,
        ...list.map((t) => h("option", { value: t.id, "data-short": t.shortName }, t.name)),
      );
      sel.dataset.ids = ids;
    }
    sel.value = list.some((t) => t.id === value) ? value : "";
  }

  /**
   * The engine's headline, word for word, laid out as the panel's three
   * levels: `Leave in` (lead) and `12 min` (figure), or one 40 pt line.
   */
  function drawHeadline(text: string) {
    if (lastHeadline === text) return;
    const { lead, figure, line } = headlineLayout(text);
    $("headline").replaceChildren(
      ...(lead !== null && figure !== null
        ? [
            h("span", { class: "lead" }, lead),
            " ",
            h(
              "span",
              { class: "figure" },
              ...headlineParts(figure).map((p) => (p.unit ? h("span", { class: "unit" }, p.text) : p.text)),
            ),
          ]
        : [h("span", { class: "hl-line" }, line ?? text)]),
    );
    lastHeadline = text;
  }

  /**
   * `boardingSpoken` is the track's boarding sentence (`The 5:20 PM ferry is
   * likely boarding`), or null: the track itself is decorative, so screen
   * readers get the engine's sentence as a visually hidden note, after the
   * notes and before the zone note, where `track.panelSpoken` puts it. Never
   * in `#live`: nothing is announced when boarding starts.
   */
  function drawAnswer(answer: Answer, board: DepartureBoard, extraNotes: string[], boardingSpoken: string | null) {
    drawHeadline(answer.text.headline);
    const detail = $("detail");
    if (detail.dataset.text !== answer.text.detail) {
      const parts = splitDot(answer.text.detail);
      detail.replaceChildren(
        // A no-break space keeps the middle dot with the words before it when the line wraps.
        ...parts.flatMap((p, i) => (i === 0 ? [p] : ["\u00a0", h("span", { class: "dot" }, "·"), " ", p])),
      );
      detail.dataset.text = answer.text.detail;
    }
    setText($("next"), answer.text.next ?? "");

    const notes = [...answer.text.notes.map((t) => ({ t, c: "" })), ...extraNotes.map((t) => ({ t, c: "notice" }))];
    if (boardingSpoken !== null) notes.push({ t: boardingSpoken, c: "vh" });
    if (answer.text.zoneNote) notes.push({ t: answer.text.zoneNote, c: "zone" });
    // Operator alerts (board.alerts) reach riders only through the advisory
    // banner above the panel, so nothing is shown twice.
    const ul = $("notes");
    const key = notes.map((n) => n.t).join("\n");
    if (ul.dataset.text !== key) {
      // Notes carry a leading ⓘ in blue; the zone note is a quiet line.
      ul.replaceChildren(
        ...notes.map((n) =>
          n.c === "zone" || n.c === "vh"
            ? h("li", { class: n.c }, n.t)
            : h("li", { class: n.c || null }, infoIcon(), h("span", {}, n.t)),
        ),
      );
      ul.dataset.text = key;
    }

    // Reminder entry point and the armed line.
    const remind = $("remind-answer", HTMLButtonElement);
    const primaryId =
      answer.state === "leave" || answer.state === "leaveNow" ? (answer.primary?.sailingId ?? null) : null;
    const canRemind = primaryId !== null;
    show(remind, canRemind);
    const t = (ms: number) => fullTime(ms, board.timeZone, clock());
    // The answer's own button edits an alert on the answer's sailing.
    const onAnswer = canRemind && alert?.state === "armed" && alert.sailingId === primaryId;
    if (canRemind) {
      remind.dataset.sailing = primaryId;
      // Set: a filled bell plus "Reminder set · 5:00 PM".
      const label = onAnswer && alert ? `Reminder set · ${t(alert.fireAt)}` : "Remind me to leave";
      if (remind.dataset.label !== label) {
        remind.replaceChildren(bellIcon(onAnswer), label);
        remind.dataset.label = label;
        if (onAnswer) remind.setAttribute("aria-description", "Edit or remove the leave alert");
        else remind.removeAttribute("aria-description");
      }
    }
    // On the answer's sailing the action already reads "Reminder set · 5:00 PM"
    // (the reminder sheet says it works while the page is open), so the panel
    // adds nothing. Only an alert on another sailing or route gets a quiet line.
    const armedLine = $("armed-line");
    const elsewhere = alert?.state === "armed" && !onAnswer ? alert : null;
    show(armedLine, elsewhere !== null);
    if (elsewhere) {
      const sameRoute = elsewhere.from.id === board.from.id && elsewhere.to.id === board.to.id;
      const where = sameRoute ? "" : ` from ${elsewhere.from.shortName} to ${elsewhere.to.shortName}`;
      const sailing = sailingName(
        Date.parse(elsewhere.scheduledDeparture),
        Date.parse(board.generatedAt),
        board.timeZone,
        clock(),
      );
      const text = `Alert at ${t(elsewhere.fireAt)} for ${sailing}${where}.`;
      if (armedLine.dataset.text !== text) {
        const edit = h(
          "button",
          { type: "button", class: "textbtn inline", "data-edit-alert": true, "aria-haspopup": "dialog" },
          "Edit alert",
        );
        armedLine.replaceChildren(h("span", {}, text), " ", edit);
        armedLine.dataset.text = text;
      }
    } else armedLine.dataset.text = "";

    // One 200 ms fade when the answer moves to a different sailing. A sailing
    // is its boat (pair, service date, timetable time), so a new timetable
    // that only renames its trip (reconcile's re-key) is no move.
    const p = answer.primary?.sailing;
    const id = p ? `${board.from.id}|${board.to.id}|${p.serviceDate}|${p.scheduledDeparture}` : null;
    if (lastPrimary !== undefined && id !== lastPrimary) {
      const box = $("answer");
      box.classList.remove("fade");
      box.getBoundingClientRect(); // restart the animation
      box.classList.add("fade");
      setText($("live"), [answer.text.headline, answer.text.detail].join(". "));
    }
    lastPrimary = id;
  }

  /**
   * One row: time | row words | bell. In the full timetable `connection` is
   * the row's connection line (timetables only, never the main rows): a row
   * with a button hears it in the button's label, after the row words and
   * before the reminder state; a row without one hears it from a visually
   * hidden span (the shown line, drawn by timetableSailing, is aria-hidden).
   */
  function rowEl(
    r: RowVM,
    opts: { timetable: boolean; date?: string; connection?: ConnectionLine | null },
  ): HTMLTableRowElement {
    const armed = alert?.state === "armed" && alert.sailingId === r.sailingId;
    const conn = opts.timetable ? (opts.connection ?? null) : null;
    const cls = [
      r.isAnswer && "sel",
      r.kind !== "catchable" && "off",
      (r.kind === "cancelled" || r.kind === "skipped") && "struck",
    ]
      .filter(Boolean)
      .join(" ");
    // A departure on another calendar day than its section (after midnight) says so.
    const day = opts.timetable ? (r.depDate !== opts.date ? r.day : null) : r.day;
    const tdT = h("td", { class: "t" }, r.dep, day ? h("span", { class: "sub" }, day) : null);
    const button = r.canRemind || armed;
    // The arrival follows the row words (`leave 5:00 · arrives 5:45`; the join is
    // layout). Where the row is too narrow it wraps whole to a second line and its
    // dot is clipped there (board.css "the arrival"). The shown one is aria-hidden:
    // it's heard in the engine's spoken form (`arrives at 5:45 PM`), in the
    // button's label or, in a row without one, from a hidden span straight
    // after the words; the connection's heard line has its own, last.
    const arr = r.arrival !== null && r.spoken.arrival !== null ? r.spoken.arrival : null;
    const words = arr
      ? h(
          "span",
          { class: "lw" },
          h(
            "span",
            { class: "lw-in" },
            h("span", { class: "w" }, r.label),
            h(
              "span",
              { class: "arr", "aria-hidden": "true" },
              h("span", { class: "dot" }, " · "),
              h("span", { class: "arr-t" }, r.arrival),
            ),
          ),
        )
      : r.label;
    const tdL = h(
      "td",
      { class: "l" },
      words,
      // Heard in the order shown, as in a button's label: the row words, the
      // arrival straight after them, then the estimate, then the connection
      // (never `past leave time est. 5:28, arrives at 5:45 PM`).
      arr && !button ? h("span", { class: "vh" }, `, ${arr}`) : null,
      r.estimate ? h("span", { class: "sub" }, r.estimate) : null,
      conn && !button ? h("span", { class: "vh" }, `. ${conn.spoken}`) : null,
    );
    const tdB = h("td", { class: "b" });
    if (button) {
      // The whole row is the button (→ reminder sheet); the bell shows only once set.
      // Heard with the engine's spoken row words (`leave by 5:00 PM`, `leave now, might make it`),
      // then in the timetable the connection's heard line, then the reminder state.
      const set = armed && alert ? fullTime(alert.fireAt, tz(), clock()) : null;
      // `5:20 PM ferry, leave by 5:00 PM, arrives at 5:45 PM. Remind me to leave`.
      const said = `${r.spoken.dep} ferry, ${r.spoken.label}${arr ? `, ${arr}` : ""}`;
      const label = conn
        ? `${said}. ${conn.spoken}. ${set ? `Reminder set for ${set}. Edit or remove` : "Remind me to leave"}`
        : set
          ? `${said}, reminder set for ${set}. Edit or remove`
          : `${said}. Remind me to leave`;
      const btn = h(
        "button",
        {
          type: "button",
          class: "row-btn",
          "data-sailing": r.sailingId,
          "data-armed": armed,
          "aria-label": label,
          "aria-haspopup": "dialog",
        },
        armed ? bellIcon(true) : null,
      );
      tdB.append(btn);
    }
    return h("tr", { class: cls || null, "data-sailing-row": r.sailingId }, tdT, tdL, tdB);
  }

  /**
   * A full-timetable sailing as its own row group: the row, then with a
   * connection the engine's line under it, spanning the time and the row
   * words up to the bell column (connections.md, "How it looks"). The group
   * is positioned, so the row's button covers both lines; the shown line is
   * aria-hidden (rowEl says it in words a screen reader reads with AM/PM).
   */
  function timetableSailing(r: RowVM, date: string, conn: ConnectionLine | null): HTMLTableSectionElement {
    return h(
      "tbody",
      { class: conn ? "conn-row" : null },
      rowEl(r, { timetable: true, date, connection: conn }),
      conn
        ? h(
            "tr",
            { class: "conn", "aria-hidden": "true" },
            h("td", { colspan: "2" }, h("span", { class: "conn-text" }, conn.label)),
            h("td", { class: "b" }),
          )
        : null,
    );
  }

  function replaceRows(tbody: HTMLElement, rows: HTMLElement[]) {
    // Keep focus on the same bell if the user is tabbing through rows.
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && tbody.contains(active) ? active.dataset.sailing : undefined;
    tbody.replaceChildren(...rows);
    if (focused && !tbody.contains(document.activeElement))
      tbody.querySelector<HTMLElement>(`[data-sailing="${CSS.escape(focused)}"]`)?.focus();
  }

  function drawFoot(board: DepartureBoard, answer: Answer, now: number) {
    const m = cacheView().manifest;
    const operators = m?.operators.length ? m.operators : null;
    // The one footnote line (docs/design/README.md): the engine's segments
    // (the plan, or with location the band label or `no estimate from
    // here`), the operator's words, then with a band label the
    // OpenStreetMap attribution and the location's demo markers.
    // Screen readers hear the engine's spoken segments (#foot-heard); the
    // shown words are aria-hidden, except the attribution link, which is
    // named by its spoken words.
    // The operator's words are the engine's on every board (`operatorLine`):
    // the pair's operator, `usual schedule` on a carried-forward date, and
    // `Demo timetable` alone for synthetic data, as in the apps. Only a
    // board with no timetable at all (no day file and no manifest) has none.
    const footDate = answer.primary?.sailing.serviceDate ?? localDate(now, board.timeZone);
    const words = board.schedule.version === "none" ? null : operatorLine(board, footDate);
    const foot = footnoteParts(answer.footnote, words);
    // A no-break space keeps each "·" off the start of a wrapped line (layout only).
    setText($("assume"), keepDots(foot.lead));
    const after = drawFootAfter(foot.after);
    setText($("foot-heard"), [foot.leadSpoken, after].filter(Boolean).join(". "));
    drawSource(operators);
    // Where the timetable came from, only when something is degraded
    // (offline, unreachable, the built-in timetable, delayed live updates).
    const noData = !hasData() && net !== "loading";
    const status = noData
      ? null
      : statusLine(
          board,
          {
            net,
            bundledAt: snapshot && onSnapshot(board) ? Date.parse(snapshot.generatedAt) : null,
            savedAt: cache.manifest?.savedAt ?? null,
            incomplete: net === "error" && incomplete,
            // A manifest alone is no saved timetable to name.
            nothingSaved: cache.versions().size === 0,
            // Live updates come from the live manifest only (the bundled one says none).
            realtimeSupported: cache.manifest?.body.realtime.supported ?? false,
          },
          now,
          clock(),
        );
    // Text only, never `hidden`: the live region stays in the accessibility
    // tree so the first sentence is announced (an empty line takes no space).
    setText($("net"), status ?? "");
    show($("status"), noData);
    setText($("status-text"), noData ? noDataLine() : "");
  }

  /**
   * The footnote after the operator: `© OpenStreetMap contributors` (a link
   * named `Copyright OpenStreetMap contributors`, opening in a new tab) and
   * demo markers, each after `·`. Returns what a screen reader hears for any
   * pieces before the link (none, in the engine's order).
   */
  function drawFootAfter(parts: FootPart[]): string {
    const el = $("here-foot");
    const drawn = pieces(parts, true);
    const key = JSON.stringify(parts);
    show(el, parts.length > 0);
    if (el.dataset.key !== key) {
      el.replaceChildren(...drawn.shown);
      el.dataset.key = key;
    }
    return drawn.heard;
  }

  /**
   * The operator attribution, in the site footer (not the board's footnote):
   * the manifest's own words linked to the operator, its license when the
   * service names one, and a reminder to check the operator. The static HTML
   * says the same before any manifest is known.
   */
  function drawSource(operators: Manifest["operators"] | null) {
    const src = $("source");
    const parts: (Node | string)[] = [];
    for (const op of operators ?? [{ ...OPERATOR_FALLBACK, attribution: OPERATOR_ATTRIBUTION, license: null }]) {
      if (parts.length) parts.push(" ");
      parts.push(h("a", { href: op.url, rel: "noreferrer" }, op.attribution.replace(/\.\s*$/, "")));
      if (op.license)
        parts.push(" (", h("a", { href: op.license.url, rel: "license noreferrer" }, op.license.name), ")");
      parts.push(".");
    }
    parts.push(" Always check the operator for service notices.");
    // Settings → About credits the same operators, in the same words.
    setText(
      $("s-credit"),
      (operators ?? [{ attribution: OPERATOR_ATTRIBUTION }])
        .map((op) => op.attribution.replace(/\.?\s*$/, "."))
        .join(" "),
    );
    const key = parts.map((p) => (typeof p === "string" ? p : (p as HTMLElement).outerHTML)).join("");
    if (src.dataset.text !== key) {
      src.replaceChildren(...parts);
      src.dataset.text = key;
    }
  }

  /** The honest sentence when there is nothing at all to answer from. */
  const noDataLine = () =>
    net === "offline"
      ? "You’re offline and no timetable is saved in this browser yet."
      : "Can’t reach the WhenBoat timetable service right now.";

  /**
   * One section per service date (today and the next week), each headed
   * `TODAY · MON DEC 7`. A date with nothing to list carries the engine's
   * one line (`No boats on Sat`, `No verified timetable for Thu yet`), from
   * the board's per-pair status. For a pair with a connection rule (the
   * water shuttle towards Oakland), a connecting row carries the engine's
   * line under it, and the engine's note sits once above the first day
   * whenever any listed day has one.
   */
  function drawTimetable(
    board: DepartureBoard,
    rows: RowVM[],
    now: number,
    lines: ReadonlyMap<string, ConnectionLine>,
  ) {
    setText($("tt-sub"), `${board.from.shortName} → ${board.to.shortName}`);
    const days = $("tt-days");
    const today = localDate(now, board.timeZone);
    const options = dateOptions(board, now);
    const listed = new Set(options.map((o) => o.date));
    drawConnectionsNote(rows.some((r) => listed.has(r.serviceDate) && lines.has(r.sailingId)));
    const sections = options.map((o) => {
      const day = rows.filter((r) => r.serviceDate === o.date);
      // Per-pair status: a service date always has a row for this pair.
      const note = dateLine(o.date, o.status, today);
      const id = `tt-${o.date}`;
      return h(
        "section",
        { class: "tt-day", "aria-labelledby": id, "data-date": o.date },
        h("h3", { class: "tt-h", id, tabindex: "-1" }, o.label),
        day.length
          ? h(
              "table",
              { class: "tt" },
              h("caption", { class: "vh" }, `Sailings from ${board.from.name} to ${board.to.name}, ${o.label}`),
              ...day.map((r) => timetableSailing(r, o.date, lines.get(r.sailingId) ?? null)),
            )
          : null,
        note ? h("p", { class: "tt-note" }, note) : null,
      );
    });
    replaceRows(days, sections);
    // A notification tap asked for one day: bring its section into view once.
    if (selectedDate) {
      const target = days.querySelector<HTMLElement>(`[data-date="${CSS.escape(selectedDate)}"] .tt-h`);
      selectedDate = null;
      target?.scrollIntoView({ block: "start" });
    }
  }

  /**
   * The engine's note, once at the top of the timetable list (under the
   * subtitle and any banner, before the first day), whenever a listed day
   * has a connection line. Plain text, read before the first day's heading.
   */
  function drawConnectionsNote(on: boolean) {
    const note = $("tt-conn-note");
    setText(note, on ? CONNECTIONS_NOTE : "");
    show(note, on);
  }

  // ---------- the advisory banner and "Notices for this route" ----------
  const advEl = $("advisory");
  // The same banner above the timetable list. CSS shows it only where the
  // timetable sits below the answer; from 720 px the timetable is beside the
  // answer and the banner above the answer serves both.
  const ttAdvEl = $("tt-advisory");
  const banners: readonly [HTMLElement, string][] = [
    [advEl, "adv"],
    [ttAdvEl, "tt-adv"],
  ];
  const noticesDlg = $("notices", HTMLDialogElement);
  const noticesList = $("notices-list");
  const NO_ADVISORIES: AdvisorySelection = { list: [], banner: null, more: 0, moreLabel: null, nextChange: null };
  let advisorySel = NO_ADVISORIES;
  /** The banner whose header or `+N more` opened the list: focus goes back to it. */
  let noticesFrom: HTMLElement = advEl;
  let routeIdsKey = "";
  let routeIds: string[] = [];

  /** Route ids of the pair from every cached day file (not just today's board). */
  function routeIdsFor(route: Route): string[] {
    const c = cacheView();
    const key = `${route.from}>${route.to}|${[...c.versions].map(([v, d]) => `${v}:${d.join(",")}`).join(";")}`;
    if (key !== routeIdsKey) {
      routeIds = pairRouteIds(
        [...c.versions].flatMap(([v, dates]) => dates.map((d) => c.getDay(v, d))),
        route.from,
        route.to,
      );
      routeIdsKey = key;
    }
    return routeIds;
  }

  function selectFor(route: Route | null, now: number): AdvisorySelection {
    if (!route) return NO_ADVISORIES;
    const feed = advisoryFeed(cache.alerts, REGION);
    // Operator alerts belong to the operator with realtime: off on a pair
    // that has none, and labelled with that operator's name.
    const theirs =
      terms.has(route.from) && terms.has(route.to)
        ? operatorAlerts(boardFor(ref(route.from), ref(route.to), now))
        : { show: true, name: null };
    return selectAdvisories({
      now,
      timeZone: tz(),
      clock: clock(),
      operatorName: theirs.name ?? operatorName(cacheView().manifest),
      view: {
        region: REGION,
        from: route.from,
        to: route.to,
        routeIds: routeIdsFor(route),
        operatorAlerts: theirs.show,
      },
      fetchedAt: feed.fetchedAt,
      alerts: feed.alerts,
      dismissed: loadDismissed(kv),
    });
  }

  const glyph = (g: AdvisoryGlyph, id: string) => {
    const svg = g === "noService" ? noServiceIcon(ADVISORY_LABELS.noServiceGlyph) : infoIcon();
    svg.setAttribute("id", id);
    return svg;
  };

  /**
   * What a header is described by for assistive tech: the `No service`
   * glyph (when it's that one; ⓘ is decorative) and the attribution, so a
   * screen reader tabbing to it hears who wrote it, not only the words.
   */
  const describers = (it: AdvisoryItem, glyphId: string, attrId: string) =>
    it.glyph === "noService" ? `${glyphId} ${attrId}` : attrId;

  /** `More`: the item's https URL, described by its own header. */
  const moreLink = (url: string, describedBy: string) =>
    h(
      "a",
      { class: "textbtn", href: url, rel: "noreferrer", "aria-describedby": describedBy },
      ADVISORY_LABELS.moreLink,
    );

  const dismissBtn = (key: string, describedBy: string) =>
    h(
      "button",
      {
        type: "button",
        class: "icon-btn dismiss",
        "data-adv-dismiss": key,
        "aria-label": ADVISORY_LABELS.dismiss,
        "aria-describedby": describedBy,
      },
      closeIcon(),
    );

  /**
   * One banner: glyph and the header verbatim (it opens the list), then
   * `More` and `+N more`, then the quiet attribution, with ✕ at the end.
   * `p` prefixes the ids, so the copy above the timetable has its own.
   */
  function bannerContent(sel: AdvisorySelection, b: AdvisoryItem, p: string) {
    const hid = `${p}-header`;
    const gid = `${p}-glyph`;
    const aid = `${p}-attr`;
    return [
      glyph(b.glyph, gid),
      h(
        "div",
        { class: "adv-body" },
        h(
          "button",
          {
            type: "button",
            class: "adv-header",
            id: hid,
            "data-adv-open": true,
            "aria-haspopup": "dialog",
            "aria-describedby": describers(b, gid, aid),
          },
          b.header,
        ),
        b.url || sel.moreLabel
          ? h(
              "p",
              { class: "adv-actions" },
              b.url ? moreLink(b.url, hid) : null,
              sel.moreLabel
                ? h(
                    "button",
                    { type: "button", class: "textbtn", "data-adv-open": true, "aria-haspopup": "dialog" },
                    sel.moreLabel,
                  )
                : null,
            )
          : null,
        h("p", { class: "adv-attr", id: aid }, b.attribution),
      ),
      dismissBtn(b.dismissKey, hid),
    ];
  }

  function drawAdvisory(sel: AdvisorySelection) {
    advisorySel = sel;
    const b = sel.banner;
    const key = b ? JSON.stringify([b.dismissKey, b.header, b.glyph, b.url, b.attribution, sel.moreLabel]) : "";
    for (const [el, prefix] of banners) {
      show(el, b !== null);
      if (el.dataset.key === key) continue;
      const focused = el.contains(document.activeElement);
      el.replaceChildren(...(b ? bannerContent(sel, b, prefix) : []));
      el.dataset.key = key;
      // A new banner replaced the focused one (e.g. after a refresh): keep focus in it.
      if (focused && b) el.querySelector<HTMLElement>(".adv-header")?.focus();
    }
    if (noticesDlg.open) {
      if (sel.list.length) drawNotices(sel);
      else noticesDlg.close(); // everything in it ended meanwhile; the close handler places focus
    }
  }

  /** Every visible item, in order, each with its description, link, attribution and ✕. */
  function drawNotices(sel: AdvisorySelection) {
    const r = current(Date.now()).route;
    const f = r && terms.get(r.from);
    const t = r && terms.get(r.to);
    setText($("notices-title"), ADVISORY_LABELS.listTitle);
    setText($("notices-route"), f && t ? `${f.shortName} → ${t.shortName}` : "");
    const key = JSON.stringify(sel.list);
    if (noticesList.dataset.key === key) return;
    noticesList.replaceChildren(
      ...sel.list.map((it: AdvisoryItem, i) => {
        const hid = `notice-h-${i}`;
        const gid = `notice-g-${i}`;
        const aid = `notice-a-${i}`;
        return h(
          "li",
          { class: "adv-item", "data-key": it.dismissKey },
          glyph(it.glyph, gid),
          h(
            "div",
            { class: "adv-body" },
            h("p", { class: "adv-title", id: hid, "aria-describedby": describers(it, gid, aid) }, it.header),
            it.description ? h("p", { class: "adv-desc" }, it.description) : null,
            it.url ? h("p", { class: "adv-actions" }, moreLink(it.url, hid)) : null,
            h("p", { class: "adv-attr", id: aid }, it.attribution),
          ),
          // ✕ says which notice it dismisses, and whose it is.
          dismissBtn(it.dismissKey, `${hid} ${describers(it, gid, aid)}`),
        );
      }),
    );
    noticesList.dataset.key = key;
  }

  function openNotices(from: HTMLElement) {
    if (!advisorySel.list.length) return;
    noticesFrom = from;
    drawNotices(advisorySel);
    if (!noticesDlg.open) noticesDlg.showModal();
  }

  /** On screen: not hidden, and not switched off by the layout (the timetable copy from 720 px). */
  const showing = (el: HTMLElement) => !el.hidden && el.getClientRects().length > 0;

  /** That banner's header if it still shows one, else the main banner's, else the answer's headline. */
  function returnFocus(from: HTMLElement) {
    const header = [from, advEl]
      .map((el) => (showing(el) ? el.querySelector<HTMLElement>(".adv-header") : null))
      .find((x) => x !== null);
    (header ?? $("headline")).focus();
  }

  /** Dismissed on this device only; the next visible item, if any, takes the banner. */
  function dismissAdvisory(key: string, inList: boolean, from: HTMLElement = noticesFrom) {
    const items = advisorySel.list;
    const at = items.findIndex((x) => x.dismissKey === key);
    addDismissed(kv, key);
    render();
    if (inList && noticesDlg.open) {
      if (!advisorySel.list.length) {
        noticesDlg.close();
        returnFocus(noticesFrom);
        return;
      }
      // Focus the ✕ of the item that took this one's place (or the new last one).
      const btns = noticesList.querySelectorAll<HTMLElement>("[data-adv-dismiss]");
      btns[Math.min(Math.max(at, 0), btns.length - 1)]?.focus();
      return;
    }
    returnFocus(from);
  }

  function drawNoRoute() {
    boardEl.dataset.state = "empty";
    drawHeadline("Choose your route");
    lastHeadline = "";
    setText($("detail"), "Pick where you’re leaving from and where you’re going.");
    $("detail").dataset.text = "";
    setText($("next"), "");
    $("notes").replaceChildren();
    $("notes").dataset.text = "";
    show($("remind-answer"), false);
    show($("armed-line"), false);
    show($("status"), false);
    setText($("net"), "");
    $("rows-body").replaceChildren();
    $("tt-days").replaceChildren();
    setText($("tt-sub"), "");
    drawConnectionsNote(false);
    setText($("assume"), "");
    setText($("foot-heard"), "");
    drawFootAfter([]);
    $("share", HTMLButtonElement).disabled = true;
    foot.update(null, null);
  }

  /**
   * Draws the board, then an open reminder sheet from the same clock, data
   * and fix (travel-time.md, "The reminder sheet": the cannot line is
   * "worked out from the live clock and fix, never once when the sheet
   * opens"). The sheet reads `shownHere`, so it follows the board.
   */
  function render() {
    draw();
    if (sheet.isOpen()) sheet.update();
  }

  function draw() {
    const now = Date.now();
    clearTimeout(renderTimer);
    boardEl.dataset.net = net;
    loadTerms(now);
    const { route, choice } = current(now);
    syncPickers(route);
    const ck = clock();
    // The engine's caption verbatim; a no-break space keeps each "·" off the start of a line.
    setText($("caption-text"), route ? keepDots(caption(view.kind === "commute" ? choice : null, tz(), ck)) : "");
    const defaultId = prefs.defaultCommuteId;
    show(
      $("back-to-commute"),
      view.kind !== "commute" && !!defaultId && prefs.commutes.some((c) => c.id === defaultId),
    );

    const alertWake = runAlert(now);
    drawBanner(now);
    // The advisory banner never feeds the answer: it is drawn beside it.
    const advisories = selectFor(route, now);
    drawAdvisory(advisories);
    const targets: (number | null | undefined)[] = [
      alertWake,
      choice?.nextAutoChange,
      choice?.overrideExpiresAt,
      advisories.nextChange,
    ];

    if (!route) {
      drawNoRoute();
      shownHere = null;
      here.forRoute(null);
      here.settle();
      schedule(now, targets);
      return;
    }
    $("share", HTMLButtonElement).disabled = false;
    if (!hasData() && net === "loading") {
      // First visit, nothing saved yet: no wave, no skeleton, just the words.
      boardEl.dataset.state = "loading";
      drawHeadline("Getting the timetable…");
      for (const id of ["detail", "next"]) setText($(id), "");
      $("detail").dataset.text = "";
      show($("status"), false);
      shownHere = null;
      here.forRoute(null);
      here.settle();
      schedule(now, targets);
      return;
    }
    // "nodata": no cache, no API and no bundled timetable. The engine still
    // answers honestly ("Timetable unverified"); the panel adds Try again.
    boardEl.dataset.state = hasData() ? "ready" : "nodata";

    const from = ref(route.from);
    const to = ref(route.to);
    const board = boardFor(from, to, now);
    // A commute saved under a terminal's old id is found under its new one.
    const pc = planFor(prefs, route.from, route.to, resolveId, planLine);
    // With the switch on: the engine's `here` from page memory (no request, no fix here).
    // A pair whose boats leave from other gates than the travel table holds
    // has no table (`pairHere`): the typed plan answers and, near departure,
    // the footnote reads `no estimate from here`, as for any such terminal.
    const located = pairHere(
      here.forRoute({ board, now, plan: pc.plan, travel: pc.travel }),
      locationApplies(terms.get(from.id) ?? from, terms.get(to.id) ?? to),
    );
    shownHere = located ? { from: route.from, to: route.to, here: located } : null;
    const answer = computeAnswer({ board, now, plan: pc.plan, deviceTimeZone: deviceTz, clock: ck, here: located });
    const rows = rowsFor(board, now, pc.plan, ck, answer, located);

    const extra: string[] = [];
    const fromT = terms.get(route.from);
    if (fromT?.destinations.length && !fromT.destinations.includes(route.to))
      extra.push(`No direct ferry from ${from.shortName} to ${to.shortName} in the current timetable.`);
    // Boat progress on the panel's foot, from the same answer, board, plan, fix and instant.
    const progress = track({ answer, board, plan: pc.plan, now, clock: ck, here: located });
    drawAnswer(answer, board, extra, progress.boarding?.spoken ?? null);
    foot.update(
      { track: progress, now, routeKey: `${route.from}|${route.to}`, variant: "whenboat" },
      Math.min(nextTextChange(answer, now), progress.nextChange ?? Infinity),
    );
    replaceRows(
      $("rows-body"),
      // The boat you're on, if any, one quiet row above the upcoming ones.
      [departedRow(rows, answer), ...upcoming(rows, answer)].flatMap((r) =>
        r ? [rowEl(r, { timetable: false })] : [],
      ),
    );
    // Connection lines for the full timetable only, from ferry boards built
    // from the same saved day files (display only: never an input to the
    // answer, the rows' words or an alert).
    const lines = timetableConnections(
      board,
      CONNECTION_RULES,
      (f, t) => (terms.has(f) && terms.has(t) ? boardFor(ref(f), ref(t), now) : null),
      ck,
    );
    drawTimetable(board, rows, now, lines);
    drawFoot(board, answer, now);
    maybeTelemetry(route, board.timeZone, now);
    // The track's own instants too: boarding starts, a boat docks or sails off.
    targets.push(nextChange(answer, rows, now, board.timeZone), progress.nextChange);
    schedule(now, targets);
    // Only now, after drawing: a fix for a new trigger, and the one re-fix timer.
    here.settle();
  }

  function schedule(now: number, targets: (number | null | undefined)[]) {
    clearTimeout(renderTimer);
    const next = Math.min(...targets.filter((t): t is number => typeof t === "number" && t > now));
    // The wait is measured from this moment, not from the render's `now`: a
    // timer counts from when it is set, so the time the render took would
    // otherwise make every refresh that much late.
    if (Number.isFinite(next))
      renderTimer = window.setTimeout(render, Math.min(Math.max(0, next - Date.now()), 2_000_000_000));
  }

  function maybeTelemetry(route: Route, timeZone: string, now: number) {
    if (net === "loading" || !cache.manifest || !telemetryAllowed(prefs.telemetry, gpc)) return;
    const date = localDate(now, timeZone);
    const key = `${date}|${route.from}|${route.to}`;
    if (sentThisSession.has(key)) return;
    sentThisSession.add(key);
    if (!claimRouteEvent(kv, date, route.from, route.to)) return;
    sendTelemetry(
      apiUrl(API_BASE, "/v1/telemetry"),
      routeBatch(REGION, route.from, route.to, view.kind === "commute" ? "commute" : "browse", APP_VERSION),
    );
  }

  /**
   * A plan's boarding-line windows for a board from `from` ("Driver
   * defaults"): the bundled ones, so a typed drive has them with the location
   * switch off, beside the travel table's once it is loaded.
   */
  const planLine = (from: string) => lineFor(from, tz(), here.planLine(from, tz()));
  /**
   * The terminal the rider browses from, for Settings' usual parking: the
   * route on screen when browsing, else the last route browsed, else the
   * first terminal the pickers offer (so a commuter can see and set it too).
   */
  function browseFrom(): string | null {
    const shown = view.kind === "browse" ? current(Date.now()).route : null;
    const last = loadLastRoute(kv);
    return (
      shown?.from ?? (last ? resolveId(last.from) : null) ?? [...fromSel.options].find((o) => o.value)?.value ?? null
    );
  }

  // ---------- dialogs ----------
  const sheet = createReminderSheet({
    board: boardFor,
    plan: (f, t) => planFor(prefs, f, t, resolveId, planLine).plan,
    resolve: (id) => {
      const now = resolveId(id);
      return now === null ? null : ref(now);
    },
    // Only the route the main screen shows may move the sheet's default earlier.
    here: (f, t) => (shownHere?.from === f && shownHere.to === t ? shownHere.here : null),
    clock,
    alert: () => alert,
    arm: (a) => {
      setAlert(a);
      render();
    },
    cancel: () => {
      setAlert(null);
      render();
    },
    horn,
  });

  const settings = createSettings({
    prefs: () => prefs,
    save: (p) => {
      const hadDefault = prefs.defaultCommuteId;
      prefs = p;
      savePrefs(kv, p);
      if (
        p.defaultCommuteId &&
        (view.kind !== "browse" || !view.viaLink) &&
        (view.kind !== "commute" || hadDefault !== p.defaultCommuteId)
      ) {
        view = { kind: "commute", id: p.defaultCommuteId };
      }
      render();
    },
    reset: () => {
      here.clear();
      resetPrefs(kv);
      location.replace(location.pathname);
    },
    terminals: () => [...terms.values()],
    resolve: resolveId,
    formerShortName: (id) => former(id)?.shortName ?? null,
    formerName: (id) => former(id)?.name ?? null,
    suggest: () => {
      const r = current(Date.now()).route;
      if (!r) return null;
      // Evening views run work → home; morning views home → work.
      const evening = Number(clockTime(Date.now(), tz(), "h24").slice(0, 2)) >= 12;
      return evening ? { home: r.to, work: r.from } : { home: r.from, work: r.to };
    },
    systemClock: sysClock,
    gpc,
    // The timetable that answers today (the bundled one's, when that's all there
    // is), never a newer version the manifest names whose day files didn't arrive.
    timetable: () => timetableAbout(scheduleInUse(cacheView(), localDate(Date.now(), tz()))),
    waveMotion: (on) => {
      prefs = { ...prefs, waveMotion: on };
      savePrefs(kv, prefs);
      foot.refresh();
    },
    location: {
      supported: here.supported,
      // The switch acts and is saved at once, as in the apps (the rest of the
      // dialog waits for Save): on asks inside this tap; off forgets at once.
      toggle: (on) => {
        here.toggle(on);
        prefs = { ...prefs, estimateFromLocation: on };
        savePrefs(kv, prefs);
        render();
      },
      useMyLocation: () => {
        here.useMyLocation();
      },
      status: () => here.status(),
      usualParking: () => here.usualParking(browseFrom()),
    },
  });

  // ---------- events ----------
  function onPick(which: "from" | "to") {
    const { route } = current(Date.now());
    let from = fromSel.value;
    let to = toSel.value;
    if (route && from === to) {
      if (which === "from") to = route.from;
      else from = route.to;
    }
    if (from && to && from !== to) setRoute({ from, to });
    else if (view.kind === "commute") view = { kind: "none" };
    render();
  }
  fromSel.addEventListener("change", () => {
    onPick("from");
  });
  toSel.addEventListener("change", () => {
    onPick("to");
  });

  flipBtn.addEventListener("click", () => {
    const now = Date.now();
    const { route, choice } = current(now);
    if (view.kind === "commute" && choice) {
      saveOverride(kv, {
        commuteId: view.id,
        direction: choice.direction === "morning" ? "evening" : "morning",
        setAt: now,
      });
    } else if (route) setRoute({ from: route.to, to: route.from });
    render();
  });

  $("back-to-commute").addEventListener("click", () => {
    if (prefs.defaultCommuteId) view = { kind: "commute", id: prefs.defaultCommuteId };
    render();
  });

  const openSheetFor = (sailingId: string, from?: TerminalRef, to?: TerminalRef) => {
    const r = current(Date.now()).route;
    const f = from ?? (r ? ref(r.from) : null);
    const t = to ?? (r ? ref(r.to) : null);
    if (f && t) sheet.open(f, t, sailingId);
  };
  $("remind-answer").addEventListener("click", (e) => {
    const id = (e.currentTarget as HTMLElement).dataset.sailing;
    if (id) openSheetFor(id);
  });
  for (const id of ["rows", "tt-days"]) {
    $(id).addEventListener("click", (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>("[data-sailing]");
      if (!btn?.dataset.sailing) return;
      // The armed bell always edits the armed alert, whatever route is shown.
      if (alert?.state === "armed" && alert.sailingId === btn.dataset.sailing)
        openSheetFor(alert.sailingId, alert.from, alert.to);
      else openSheetFor(btn.dataset.sailing);
    });
  }
  $("armed-line").addEventListener("click", (e) => {
    if (alert && (e.target as HTMLElement).closest("[data-edit-alert]"))
      openSheetFor(alert.sailingId, alert.from, alert.to);
  });
  $("alert-alts").addEventListener("click", (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-alt]")?.dataset.alt;
    if (id && alert) void armAlternative(id);
  });
  $("alert-dismiss").addEventListener("click", () => {
    setAlert(null);
    render();
  });

  $("retry").addEventListener("click", () => {
    net = "loading";
    render();
    void sync();
    void syncAdvisories(true);
  });

  // A banner: ✕ dismisses; `More` follows its link; anything else
  // (the header, `+N more`, the banner itself) opens the list.
  for (const [el] of banners)
    el.addEventListener("click", (e) => {
      const target = e.target as HTMLElement;
      const dismiss = target.closest<HTMLElement>("[data-adv-dismiss]")?.dataset.advDismiss;
      if (dismiss) dismissAdvisory(dismiss, false, el);
      else if (!target.closest("a") && !getSelection()?.toString()) openNotices(el);
    });
  noticesList.addEventListener("click", (e) => {
    const dismiss = (e.target as HTMLElement).closest<HTMLElement>("[data-adv-dismiss]")?.dataset.advDismiss;
    if (dismiss) dismissAdvisory(dismiss, true);
  });
  for (const b of noticesDlg.querySelectorAll("[data-close]")) {
    b.addEventListener("click", () => {
      noticesDlg.close();
    });
  }
  // The dialog returns focus to the control that opened it. A dismissal in
  // the list can redraw the banner and remove that control; then focus would
  // stay on a hidden ✕ inside the closed dialog. Put it on the banner (or
  // the answer) instead.
  noticesDlg.addEventListener("close", () => {
    const a = document.activeElement;
    if (a instanceof HTMLElement && a !== document.body && a.isConnected && !noticesDlg.contains(a)) return;
    returnFocus(noticesFrom);
  });

  $("open-settings").addEventListener("click", () => {
    settings.open();
  });

  async function share() {
    const r = current(Date.now()).route;
    if (!r) return;
    const url = shareUrl(location.origin, r);
    const status = $("share-status");
    try {
      await navigator.clipboard.writeText(url);
      setText(status, "Link copied.");
    } catch {
      setText(status, url);
    }
  }
  $("share").addEventListener("click", () => {
    void share();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      here.shown(); // a show: the hold's 15-minute rule, then a fix if one is due
      render(); // also catches an alert deadline that passed while hidden
      if (timetable.fullDue()) void sync();
      else schedulePoll();
      void syncAdvisories(); // if the last attempt was a minute or more ago
    } else {
      clearTimeout(pollTimer);
      clearTimeout(advTimer);
      here.hidden(); // a pending fix's answer is dropped; no re-fix timer while hidden
    }
    // After the render: the wave resumes beside a fresh answer, and settles while hidden.
    foot.refresh();
  });
  addEventListener("focus", () => {
    render();
  });
  addEventListener("pageshow", (e) => {
    if (!e.persisted) return;
    here.shown();
    render();
    void sync();
    void syncAdvisories();
  });
  addEventListener("online", () => {
    void sync();
    void syncAdvisories();
  });
  addEventListener("offline", () => {
    net = "offline";
    render();
  });
  addEventListener("storage", (e) => {
    if (e.key === "wb:prefs") {
      prefs = loadPrefs(kv);
      // Switched off (or Reset) in another tab: drop everything here too.
      if (!prefs.estimateFromLocation) here.clear();
    } else if (e.key === "wb:alert") alert = loadAlert(kv);
    else if (e.key !== DISMISSED_KEY && e.key !== ALERTS_CACHE_KEY) return;
    // Another tab's change is never a location trigger: this tab takes no fix
    // for it (the next show, tap or route change made here does).
    here.quiet();
    render();
  });

  here.start();
  render();
  void sync();
  void syncAdvisories(true);
}
