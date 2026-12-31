// The departure board. Offline-first: render from the localStorage cache at
// once, refresh from the API in the background, and recompute only at the
// instants the screen can change (one setTimeout chain, re-checked on
// visibilitychange/focus). No per-second ticking. When the API can't be
// reached (or hasn't answered within two seconds) and the cache can't answer
// for today, the timetable bundled with the site (snapshot.ts) answers
// instead. Advisories (GET /alerts) are
// fetched on their own schedule, with or without realtime, and shown as one
// banner above the answer panel; they never change the answer.
//
// Which trip is on screen is the engine's `chooseTrip`
// (docs/domain/commute-model.md): a manual pick always wins, then the
// terminal the rider is closest to, then what this browser remembers and the
// time of day. With `Use my location` on, the in-memory location session
// (here-session.ts) gives the closest terminal and the engine's `here` for
// the answer, the rows and the footnote. It never changes a request or a
// URL; the only things it leaves behind are the trip memory and the pick
// (trips.ts), in this browser.

import {
  advisoryLabels,
  type AdvisoryGlyph,
  type AdvisoryItem,
  type AdvisorySelection,
  pairRouteIds,
  selectAdvisories,
} from "../engine/advisory";
import { computeAnswer, evaluateBoard, nextTextChange, untimedPlan, wayBack } from "../engine/answer";
import { buoyCaptionWidest, continuum, track } from "../engine/track";
import { connectionsNote } from "../engine/connections";
import { commutePlan, tripBoard } from "../engine/commute";
import { locationApplies, operatorAlerts } from "../engine/board";
import type { Located } from "../engine/near";
import {
  GETTING_THERE,
  type GettingThere,
  gettingThereFor,
  PACE,
  paceEffect,
  untimed,
  type Usual,
  usualMinutes,
} from "../engine/pace";
import {
  chooseTrip,
  type ChooseTripInput,
  defaultDestination,
  type Entry,
  forgetTrips,
  type Look,
  neverTowardsHere,
  pickTrip,
  recordLook,
  settlePick,
  tripAnnouncement,
  type TripBoard,
  type TripCatalog,
  type TripChoice,
  type TripFix,
  type TripPick,
} from "../engine/trip";
import { distanceUnits, youLine } from "../engine/journey";
import { alternativeLabel, type BoatLabel, boatLabel, dateLine, operatorLine, tableDay } from "../engine/labels";
import { alertLeaveBy, deliver, planReminder, reconcile } from "../engine/reminder";
import { fullTime, localDate, parseInstant } from "../engine/time";
import { tr, vehicle } from "../engine/i18n";
import type { Here, TravelTable } from "../engine/travel";
import { markSuspended } from "../engine/suspension";
import type { Answer, AnswerText, DepartureBoard, Plan, TerminalRef } from "../engine/types";
import { bootLiveBoats } from "./live-boats";
import { parseBoatLink } from "../engine/boat-share";
import { bootTheme } from "./theme";
import { API_BASE, APP_VERSION, CONNECTION_RULES, OPERATOR_ATTRIBUTION, OPERATOR_FALLBACK, REGION } from "../config";
import {
  alertFromPlan,
  alertWakeAt,
  applyDelivery,
  applyReconcile,
  type ArmedAlert,
  checkAlert,
  heldBoat,
  isLive,
  loadAlert,
  notifyIfGranted,
  playHorn,
  primeAudio,
  removalOffers,
  removalWakeAt,
  reworded,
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
  suspensionsFrom,
} from "./advisories";
import { apiUrl, getJSON } from "./api";
import { type Boat, type BoatsBody, createBoats } from "./boats";
import { busyCell, createBusy, drawBusy, isBusyDoc } from "./busy";
import { busyNote, busyText } from "../engine/busy";
import { createParking, drawParking, fillBar, isParkingDoc } from "./parking";
import { drivesToLot, parkingRows, type ParkingRows, parkingText, reachesLotAt } from "../engine/parking";
import {
  applyStatic,
  browserLanguages,
  LANG_KEY,
  type LangChoice,
  readLangChoice,
  resolveLang,
  saveLangChoice,
  setUiLang,
  ui,
  uiLang,
} from "./i18n";
import { ALERTS_CACHE_KEY, boardFromCache, type CacheView, DataCache, DEFAULT_TIME_ZONE, scheduleInUse } from "./cache";
import { type Manifest, realtimeLink, type TerminalCatalog } from "./contract";
import {
  $,
  bellIcon,
  capacityIcon,
  closeIcon,
  drawSaid,
  h,
  infoIcon,
  noServiceIcon,
  one,
  pieces,
  setText,
  show,
} from "./dom";
import { lineFor, usualParking } from "./driver-defaults";
import { HereSession, type TripHere } from "./here-session";
import { browserLocation } from "./location";
import {
  type ConnectionLine,
  dateOptions,
  type FootPart,
  footnoteParts,
  headlineLayout,
  canShow,
  headlineParts,
  nextChange,
  keepDots,
  type RowVM,
  departedRow,
  rowHeard,
  rowsFor,
  rowsOn,
  arrivingRows,
  sailingName,
  splitDot,
  keepLetter,
  statusLine,
  timetableAbout,
  timetableConnections,
  upcoming,
} from "./model";
import {
  loadMigrated,
  type Prefs,
  prefsFromOtherTab,
  PREFS_KEY,
  prefsFirst,
  resetPrefs,
  resolveClock,
  savePrefs,
  systemClock,
  type TerminalTime,
  terminalSide,
} from "./prefs";
import { createReminderSheet } from "./reminder-ui";
import {
  byName,
  defaultPair,
  loadLastRoute,
  parseShareParams,
  resolveSaved,
  type Route,
  saveLastRoute,
  shareUrl,
} from "./route";
import { createTrackFoot } from "./track-foot";
import {
  arriveByFor,
  type EndContext,
  type Ends,
  followingEnds,
  type FromEnd,
  fromEnd,
  onlyFor,
  openQuestions,
  ownMinutes,
  slowestEnd,
  type ToEnd,
  toEnd,
  withCredit,
  withFrom,
  withRoutes,
} from "./ends";
import { createEnds, endTime } from "./ends-ui";
import {
  EXACT_KEY,
  expired,
  forgetAnswers,
  type KeptAnswer,
  keepAnswer,
  loadAnswers,
  loadExact,
  saveExact,
  WAYS_KEY,
} from "./exact";
import { createRouter } from "./router";
import { type Arrive, computeArriving, firstTime, useInstead } from "../engine/arrive";
import { createLocationSheet } from "./location-sheet";
import { createMoves } from "./moves";
import { createSettings, locationInUse, locationOff, type SettingsDeps } from "./settings-ui";
import { loadTravelTable, travelPath } from "./travel-table";
import { directionsTarget } from "./directions-ui";
import { directionsHidden } from "../engine/directions";
import { cacheCoversToday, loadSnapshot, type Snapshot, snapshotPath, snapshotVersion, withSnapshot } from "./snapshot";
import { openStorage } from "./storage";
import { type Net, TimetableSync } from "./sync";
import { centerTarget, createTimetableScroll } from "./tt-scroll";
import { claimRouteEvent, forgetRouteLog, routeBatch, sendTelemetry, telemetryAllowed } from "./telemetry";
import {
  applyMigration,
  ASKED_KEY,
  dayHeading,
  entryWords,
  forgetDevice,
  HINT_KEY,
  hintShows,
  keepEstimates,
  loadAsked,
  loadHint,
  loadPick,
  loadTrips,
  markEstimates,
  PICK_KEY,
  pickWords,
  saveAsked,
  saveHint,
  savePick,
  saveTrips,
  type TripHint,
  TRIPS_KEY,
} from "./trips";

interface Term extends TerminalRef {
  url: string | null;
  destinations: string[];
  operator?: string;
  operators?: string[];
}
/** The FROM picker's first row: back to automatic (and, with location not in use, the one tap that asks). */
const CLOSEST = "__closest";
/** A look is recorded once the screen has shown one trip this long (commute-model.md, "Trip memory"). */
export const LOOK_AFTER_MS = 10_000;
/** The first frame's wait for the first fix before the caption shows (commute-model.md). */
export const FIRST_FRAME_MS = 1_000;
/** A boat tapped in the rows stays in the panel while the page is away for less than this (leave-time.md "A picked sailing"). */
export const BROWSE_AWAY_MS = 5 * 60_000;

/**
 * How long a sync may take before the timetable built into the site answers
 * meanwhile, when nothing cached covers today (a first visit, or a cache
 * that has run out). A healthy API answers well within it, so it never
 * downloads the bundled file; a slow or stalled one doesn't keep the rider
 * looking at "Getting the timetable…" until its 15 s timeout.
 */
const SNAPSHOT_GRACE_MS = 2_000;

export function boot() {
  const store = openStorage();
  forgetRouteLog(store); // no route counts in this build (TELEMETRY_AVAILABLE)
  const cache = new DataCache(store);
  // Preferences, through every migration. The step to the commute model reads
  // the last trip and the feed's retired ids, and has a device side (the
  // seeded trips, the record of the ask): done once, here, before anything
  // draws. A new visitor's preferences are written with the first thing of
  // theirs that is stored (`prefsFirst`), so "a last trip and no preferences"
  // keeps meaning a rider of the build before this one.
  const bootNow = Date.now();
  const migrated = loadMigrated(store, {
    lastRoute: loadLastRoute(store),
    replacedBy: Object.fromEntries(
      (cache.catalog?.body.retired ?? []).flatMap((r) => (r.replacedBy ? [[r.id, r.replacedBy]] : [])),
    ),
    today: localDate(bootNow, cache.manifest?.body.timeZone ?? DEFAULT_TIME_ZONE),
    // A stored `Walk or drive` becomes Drive at each terminal the memory shows the rider drove to.
    memory: loadTrips(store),
  });
  let prefs: Prefs = migrated.prefs;
  if (migrated.trip) {
    savePrefs(store, prefs);
    applyMigration(store, migrated.trip, bootNow);
  }
  const kv = prefsFirst(store, () => prefs);
  // The language (docs/localization.md, "App and page chrome"): the rider's pick,
  // else the browser's first supported language. Applied before anything draws.
  let langChoice: LangChoice = readLangChoice(kv);
  setUiLang(resolveLang(langChoice, browserLanguages()));
  applyStatic();
  // The device file (trips.ts): this browser only.
  let trips: Entry[] = loadTrips(kv);
  let pick: TripPick | null = loadPick(kv);
  let askedAt: number | null = loadAsked(kv);
  /** `Not your trip? Tap to change.`: its count, and the visit (`showSeq`) last counted. */
  let hint: TripHint = loadHint(kv);
  let hintVisit = -1;
  const sysClock = systemClock();
  const clock = () => resolveClock(prefs.clock, sysClock);
  const deviceTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  /** The journey line's units from the browser's region; there is no setting (open question J5). */
  const units = distanceUnits(browserRegion());
  // The bundled timetable, loaded only as the last fallback (see sync()).
  let snapshot: Snapshot | null = null;
  let snapshotTried: Promise<void> | null = null;
  const tz = () => cache.manifest?.body.timeZone ?? snapshot?.manifest.timeZone ?? DEFAULT_TIME_ZONE;
  // The Live boats tab: positions only, never an input to the answer. While it is
  // open the board is not on screen, so it records no look; back on the board, the
  // 10 seconds start again.
  bootTheme();
  const mapLocation = browserLocation(() => Date.now());
  /** The timetable is known to be real: never demo data, nor before it is known. */
  const realTimetable = () =>
    (cache.manifest?.body.schedule.synthetic ?? snapshot?.manifest.schedule.synthetic) === false;
  const selectTab = bootLiveBoats({
    waveMotion: () => prefs.waveMotion,
    mapLight: () => prefs.mapLight ?? "day",
    mapWeather: () => prefs.mapWeather === true,
    clock,
    timeZone: tz,
    place: {
      on: () => locationInUse(settingsLocation),
      granted: async () => (await mapLocation.access()) === "granted",
      recent: () => here.place(Date.now()),
      now: async () => {
        const got = await mapLocation.currentFix();
        return got.kind === "fix" ? { lat: got.fix.latE6 / 1e6, lon: got.fix.lonE6 / 1e6 } : null;
      },
    },
    positionsAllowed: realTimetable,
    onTab: (tab) => {
      // From the first change of tab on, the tab that opens fades in (moves.css).
      document.body.dataset.tabbed = "";
      if (tab === "live") {
        // The answer is off screen: its realtime poll stops (alerts keep their own timers).
        clearTimeout(pollTimer);
        boats.stop();
        parking.stop();
        busy.stop();
        return;
      }
      if (document.visibilityState === "visible") showAgain();
    },
  });
  const gpc = (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

  const boardEl = $("board");
  const fromSel = $("from", HTMLSelectElement);
  const toSel = $("to", HTMLSelectElement);
  const flipBtn = $("flip", HTMLButtonElement);
  const moves = createMoves(one(document, ".clock-col", HTMLElement));
  // The directions link (drawDirections): one element, moved between the journey line and the FROM name.
  const dirLink = $("directions", HTMLAnchorElement);
  const fromValue = $("from-value");
  /** The FROM terminal the link was last drawn for, and whether this page has asked for the table for it. */
  let dirFrom: string | null = null;
  /** A fresh fix with no estimate in the rider's way: no directions (engine `directionsHidden`). */
  let dirHidden = false;
  let dirAsked = false;
  const horn = $("horn", HTMLAudioElement);

  // The answer panel's foot: the track, the stable rail (docs/design/track-continuum.md).
  /** The sailing whose track caption shows: its row on the main screen gets a faint wash. */
  let echoId: string | null = null;
  const applyEcho = () => {
    for (const row of $("rows").querySelectorAll<HTMLElement>("tr[data-sailing-row]"))
      row.classList.toggle("echo", row.dataset.sailingRow === echoId);
  };
  const foot = createTrackFoot($("sea"), {
    now: () => Date.now(),
    waveMotion: () => prefs.waveMotion,
    echo: (id) => {
      echoId = id;
      applyEcho();
    },
  });
  // The full timetable beside the answer scrolls in place, the next boat centred (tt-scroll.ts).
  const ttScroll = createTimetableScroll($("tt-days"), $("tt-frame"));

  // ---------- the travel table (page memory only; docs/domain/travel-time.md) ----------
  // One load at a time, shared by the location session and the directions
  // link (docs/design/directions.md, "Web board"): the same file for
  // everyone, from the board's own origin, never chosen by position. Kept
  // once read; a failed load may be tried again by the next caller.
  let travel: TravelTable | null = null;
  let travelLoad: Promise<TravelTable | null> | null = null;
  const loadTravel = (): Promise<TravelTable | null> => {
    if (travel) return Promise.resolve(travel);
    travelLoad ??= loadTravelTable(travelPath(REGION), REGION).then((t) => {
      travelLoad = null;
      travel = t;
      // A new table drops the trip memory's old estimates, once (trips.ts `keepEstimates`).
      const kept = t ? keepEstimates(kv, t.version) : null;
      if (kept) trips = kept;
      // A saved place's minutes come from the table: the answer was drawn without them.
      if (t && prefs.ends.places.length > 0) render();
      return t;
    });
    return travelLoad;
  };

  // ---------- location (page memory only; docs/domain/travel-time.md) ----------
  const router = createRouter({ url: apiUrl(API_BASE, `/v1/regions/${REGION}/travel`), now: () => Date.now() });
  /** `More exact times`: the rider's answer (null before one), and what the router said. */
  let exact = loadExact(kv);
  let answers: readonly KeptAnswer[] = exact ? loadAnswers(kv, Date.now()) : [];
  /** The question was on screen this visit: it stays until it is answered. */
  let exactAsked = false;
  function setExact(on: boolean) {
    exact = on;
    saveExact(kv, on);
    if (!on) dropAnswers();
    render();
  }
  /** Goes up whenever the kept answers are deleted, so one still on its way then is dropped. */
  let deletions = 0;
  function dropAnswers() {
    answers = [];
    deletions++;
    forgetAnswers(kv);
  }
  const here = new HereSession({
    exact: {
      on: () => exact === true,
      startsHere: (trip) => startsHere(trip),
      answers: () => {
        if (expired(answers, Date.now())) answers = loadAnswers(kv, Date.now());
        return answers;
      },
      ask: (q) => {
        const { terminal, point } = q;
        const asked = deletions;
        const still = () => asked === deletions && exact === true && prefs.useLocation;
        void router.ask({ latE6: point[0], lonE6: point[1], terminal, leg: "to" }, still).then((routes) => {
          if (!routes || !still()) return;
          answers = keepAnswer(kv, answers, q, routes, Date.now());
          render();
        });
      },
    },
    provider: mapLocation,
    loadTable: loadTravel,
    now: () => Date.now(),
    // The rider's wish and the record of having been asked here: a restored wish alone never takes a fix.
    enabled: () => prefs.useLocation && askedAt !== null,
    visible: () => document.visibilityState === "visible",
    changed: () => {
      render();
      settings.locationChanged();
      locationSheet.locationChanged();
    },
  });
  /** The main screen's `here` and its route, as last drawn: only then can it set the reminder sheet's default. */
  let shownHere: { from: string; to: string; here: Here } | null = null;
  /**
   * The sailing the rider tapped in the rows, for this trip only and in page
   * memory only (leave-time.md "A picked sailing"). It goes with a change of
   * trip, once its boat has left, and after BROWSE_AWAY_MS out of sight.
   */
  let browsed: { route: string; id: string } | null = null;
  /** The sounded alert whose boat the rider left for the next one (its key): the panel no longer holds it. */
  let released: string | null = null;
  let hiddenAt: number | null = null;
  /** The boat the panel says when to leave for, if any. */
  let panelBoat: string | null = null;
  /** The trip as last drawn: its plan (the reminder sheet's default for that pair) and what location gave it. */
  let shownTrip: { from: string; to: string; plan: Plan; trip: TripHere } | null = null;
  /** What the answer on screen was worked out from: a new time to be there by starts from the same. */
  let shownInputs: Omit<Parameters<typeof firstTime>[0], "afterMinutes"> | null = null;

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

  // ---------- which trip (the engine's chooseTrip) ----------
  /** The page was opened from a share link: only then does the address bar follow the rider's picks. */
  let viaLink = false;
  /** Bumped by a show (load, the page coming back) and by a rider's tap: the two moments a clock rule may turn the trip. */
  let showSeq = 0;
  let tapSeq = 0;
  let chosen: {
    key: string;
    fix: TripFix | null;
    choice: TripChoice;
    show: number;
    tap: number;
    data: string;
  } | null = null;
  /**
   * The first frame of a show (commute-model.md "When fixes are taken"): with
   * location on and nothing located yet, the trip memory and the clock's
   * trip is drawn at once without its caption, until the first fix or
   * FIRST_FRAME_MS, so a glance never reads a blank screen or a caption the
   * fix is about to change.
   */
  let firstFrame = false;
  let firstFrameTimer: number | undefined;
  function startFirstFrame() {
    clearTimeout(firstFrameTimer);
    firstFrame = prefs.useLocation && here.supported && here.where() === null;
    if (!firstFrame) return;
    firstFrameTimer = window.setTimeout(() => {
      firstFrame = false;
      render();
    }, FIRST_FRAME_MS);
  }
  /** At most one spoken `Now showing …` per visit, and it waits while a dialog is open. */
  let announced = false;
  let pendingSay: { from: string; to: string; text: () => string | null } | null = null;
  /** This draw's `Now showing …`, until it is written to `#live` (with the answer, when the answer is said too). */
  let liveTrip: string | null = null;
  /** Stored terminal ids resolved to the catalog that answers now; an id it can't place is dropped for this draw. */
  const resolvedTrips = (): Entry[] =>
    trips.flatMap((e) => {
      const from = resolveId(e.from);
      const to = resolveId(e.to);
      return from && to && from !== to ? [{ ...e, from, to, near: e.near ? resolveId(e.near) : null }] : [];
    });
  const resolvedPair = (r: Route | null): Route | null => {
    const from = r && resolveId(r.from);
    const to = r && resolveId(r.to);
    return from && to && from !== to ? { from, to } : null;
  };
  const destinationsOf = (t: Term): string[] =>
    t.destinations.length ? t.destinations.filter((d) => terms.has(d)) : [...terms.keys()].filter((id) => id !== t.id);
  function catalog(): TripCatalog {
    return {
      terminals: [...terms.values()].map((t) => ({ id: t.id, name: t.name, shortName: t.shortName })),
      pairs: [...terms.values()].flatMap((t) => destinationsOf(t).map((to) => ({ from: t.id, to }))),
      replacedBy: Object.fromEntries(retired.flatMap((r) => (r.replacedBy ? [[r.id, r.replacedBy]] : []))),
    };
  }
  /** What the timetable in hand is, for the memo of the pairs' summaries: its versions and their dates. */
  const dataKey = () =>
    [...cacheView().versions].map(([v, d]) => `${v}:${d.length}:${d[0] ?? ""}`).join(";") + `|${terms.size}`;
  let boardsMemo: { key: string; boards: TripBoard[] } | null = null;
  /** Each pair's sailings and last departure per service date, from the saved timetable (realtime never moves a trip). */
  function tripBoards(now: number): TripBoard[] {
    const key = `${dataKey()}|${localDate(now, tz())}`;
    if (boardsMemo?.key !== key) {
      boardsMemo = {
        key,
        boards: hasData() ? catalog().pairs.map((p) => tripBoard(boardFor(ref(p.from), ref(p.to), now))) : [],
      };
    }
    return boardsMemo.boards;
  }
  const chooseInput = (now: number, located: Located | null, fix: TripFix | null = null): ChooseTripInput => ({
    catalog: catalog(),
    boards: tripBoards(now),
    timeZone: tz(),
    now,
    trip: null,
    pick,
    located,
    memory: resolvedTrips(),
    seed: resolvedPair(loadLastRoute(kv)),
    lang: uiLang(),
    fix,
  });

  /**
   * The trip on screen. `settlePick` runs first, on every draw (a lapsed
   * pick is erased, not only ignored). `chooseTrip` runs again only when the
   * page is shown, the rider taps, the located terminal changes, a new fix
   * turns the trip on screen round (rule 5) or a new timetable arrives:
   * nothing changes under the rider's thumb, and a rule that turns with the
   * clock applies the next time the page is shown.
   * Flow: docs/flows/trip.md#hold-the-trip-on-screen
   */
  function current(now: number): { route: Route | null; choice: TripChoice | null } {
    const located = here.where();
    const fix = here.tripFix();
    const settled = settlePick(pick, located, now);
    if (settled !== pick) {
      pick = settled;
      savePick(kv, pick);
    }
    const data = dataKey();
    const key = [showSeq, tapSeq, data, located ? JSON.stringify(located) : "", uiLang()].join("|");
    // A new fix, and nothing else: kept unless it turns the trip on screen round (the clock rules wait for a show).
    if (chosen?.key === key && chosen.fix !== fix) {
      if (neverTowardsHere(chooseInput(now, located, fix), chosen.choice) === chosen.choice) chosen.fix = fix;
      else chosen = { ...chosen, key: "" };
    }
    if (chosen?.key !== key) {
      const previous = chosen;
      const choice = chooseTrip(chooseInput(now, located, fix));
      // A visit that shows a pick renews it, once, when it first shows it (as on the apps).
      if (choice.source === "pick" && pick && previous?.show !== showSeq && pick.lastShownAt !== now) {
        pick = { ...pick, lastShownAt: now };
        savePick(kv, pick);
      }
      // Location alone moved the trip: said once, politely; focus stays where it is. A new timetable isn't announced.
      if (previous?.show === showSeq && previous.tap === tapSeq && previous.data === data && !announced) {
        // Worded when it is said, in the language of then: it can wait behind a dialog or Live boats.
        const was = previous.choice;
        // The engine knows a near-you trip by its caption, which is in the language of now.
        const near = choice.caption === tr(uiLang(), "trip.near.caption");
        const text = () => {
          const lang = uiLang();
          const now = near ? { ...choice, caption: tr(lang, "trip.near.caption") } : choice;
          return tripAnnouncement(was, now, catalog(), lang);
        };
        if (text() && choice.from && choice.to) {
          announced = true;
          pendingSay = { from: choice.from, to: choice.to, text };
        }
      }
      chosen = { key, fix, choice, show: showSeq, tap: tapSeq, data };
    }
    const c = chosen.choice;
    const trip = c.from && c.to && terms.has(c.from) && terms.has(c.to) ? { from: c.from, to: c.to } : null;
    // No trip yet: the region's default pair, as on the apps (never a pick, a caption or a look).
    return { route: trip ?? defaultPair([...terms.values()]), choice: trip ? c : null };
  }

  /** A look the rider's own action asks to be recorded at once, as a pick when the action chose the trip. */
  let actNow: { picked: boolean } | null = null;
  /** The unpicked entry this visit created, which a pick made in the same visit replaces. */
  let visitAuto: { near: string | null; from: string; to: string } | null = null;
  let look: { key: string; since: number; recorded: boolean } | null = null;

  /**
   * The rider chose a trip: a flip, a terminal picked, a shared link, an
   * alert's sailing opened. Always a pick, also when it is the trip already
   * shown. Null is `Closest to me`: back to automatic. `persist` remembers it
   * as the last trip; a notification tap shows the alert's sailing without
   * doing so.
   */
  function pickRoute(route: Route | null, persist = true) {
    const now = Date.now();
    const r = pickTrip(chooseInput(now, here.where()), route);
    pick = r.pick;
    savePick(kv, pick);
    tapSeq++;
    pendingSay = null;
    // The rider has used the picker: the hint has done its job and never returns.
    if (!hint.done) {
      hint = { ...hint, done: true };
      saveHint(kv, hint);
    }
    if (!route) return;
    closestTapped = false;
    actNow = { picked: true };
    const kept = onlyFor(storedEnds(), resolvedPair(route) ?? route);
    if (kept.arriveBy === null && prefs.ends.arriveBy !== null) {
      prefs = { ...prefs, ends: kept };
      savePrefs(kv, prefs);
    }
    if (persist) saveLastRoute(kv, route);
    // Only a page opened from a share link keeps its URL in step; otherwise
    // the address bar stays "/" so a trip location chose never reaches a URL.
    // A Live boats link keeps its view (`#live-boats/…`) through the rewrite.
    const live = location.hash.startsWith("#live-boats") ? location.hash : "";
    if (viaLink) history.replaceState(null, "", shareUrl(location.origin, route) + live);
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
    markSuspended(
      boardFromCache(cacheView(), terms.get(from.id) ?? from, terms.get(to.id) ?? to, now, REGION),
      suspensionsFrom(cache.alerts, REGION, now),
    );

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
  /**
   * The board is on screen again (the page became visible, or the rider came
   * back from Live boats): a show is a new visit, so the clock's rules may turn
   * the trip, and one announcement may be said again.
   */
  function showAgain() {
    showSeq++;
    visitAuto = null;
    announced = false;
    if (look) look = { ...look, since: Date.now(), recorded: false };
    here.shown(); // a show: the hold's 15-minute rule, then a fix if one is due
    startFirstFrame();
    render(); // also catches an alert deadline that passed while hidden
    if (timetable.fullDue()) void sync();
    else schedulePoll();
    boats.refresh();
    parking.refresh();
    busy.refresh();
  }

  function schedulePoll() {
    clearTimeout(pollTimer);
    // Realtime is polled only while the answer is on screen: not hidden, not behind Live boats.
    if (document.visibilityState !== "visible" || document.body.dataset.tab === "live") return;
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

  // ---------- likely boats: GET /boats, for the timetable's column only ----------
  const boats = createBoats({
    fetch: async () => {
      const r = await getJSON<BoatsBody>(apiUrl(API_BASE, `/v1/regions/${REGION}/boats`));
      return r.kind === "ok" ? r.body : null;
    },
    allowed: () =>
      document.visibilityState === "visible" &&
      document.body.dataset.tab !== "live" &&
      !$("settings", HTMLDialogElement).open &&
      realTimetable(),
    changed: () => {
      if (!syncing) render();
    },
  });

  // ---------- parking: GET /parking, where the service serves it ----------
  const parking = createParking({
    fetch: async () => {
      const link = cache.manifest?.body.links.parking;
      if (!link) return null;
      const r = await getJSON<unknown>(apiUrl(API_BASE, link), cache.parking?.etag ?? null);
      if (r.kind === "notModified") return "confirmed";
      if (r.kind === "missing") return "gone";
      if (r.kind !== "ok" || !isParkingDoc(r.body)) return null;
      cache.setParking(r.body, r.etag, Date.now());
      return r.body;
    },
    allowed: () =>
      document.visibilityState === "visible" &&
      document.body.dataset.tab !== "live" &&
      cache.manifest?.body.links.parking !== undefined,
    saved: () => cache.parking,
    changed: (answer) => {
      if (answer === "confirmed") cache.touchParking(Date.now());
      if (answer === "gone") cache.dropParking();
      if (!syncing) render();
    },
  });

  // ---------- how full each boat usually is: GET /busy, where the service serves it ----------
  const busyServed = () => cache.manifest?.body.links.busy !== undefined;
  const busy = createBusy({
    fetch: async (etag) => {
      const link = cache.manifest?.body.links.busy;
      if (!link) return null;
      const r = await getJSON<unknown>(apiUrl(API_BASE, link), etag);
      if (r.kind === "notModified") return "confirmed";
      if (r.kind === "missing") return "gone";
      return r.kind === "ok" && isBusyDoc(r.body) ? { body: r.body, etag: r.etag } : null;
    },
    allowed: () => document.visibilityState === "visible" && document.body.dataset.tab !== "live" && busyServed(),
    store: {
      get: () => cache.busy,
      set: (body, etag, at) => {
        cache.setBusy(body, etag, at);
      },
      drop: () => {
        cache.dropBusy();
      },
    },
    changed: () => {
      if (!syncing) render();
    },
  });

  /** How full the boat of one departure usually is, or null where the counts say nothing. */
  function busyFor(from: string, to: string, scheduled: number, boat: Boat | null) {
    const doc = busyServed() ? busy.doc() : null;
    return doc && busyText(doc, from, to, scheduled, boat, uiLang());
  }

  /** The ferry the section is about. */
  let busyShown = "";

  /**
   * How full the panel's ferry usually is, under the answer. Its past trips
   * start closed, for each ferry.
   *
   * Flow: docs/flows/how-full.md#show-it-under-the-answer
   */
  function drawBusySection(answer: Answer | null, from: string, to: string) {
    const s = answer?.primary?.sailing;
    const text = s ? busyFor(from, to, parseInstant(s.scheduledDeparture), boats.of(s)) : null;
    const section = $("busy", HTMLDetailsElement);
    const shown = [from, to, s?.scheduledDeparture].join("|");
    if (shown !== busyShown) section.open = false;
    busyShown = shown;
    drawBusy(section, text, ui("about.demo"));
  }

  /** The saved parking document, for a rider who drives to `from`, where the service serves it. */
  const parkingFor = (from: string) =>
    cache.manifest?.body.links.parking !== undefined && drivesTo(from) ? cache.parking : null;

  /** How full the lot usually is for each of one day's boats a tap can show, or null. */
  function parkingOn(
    day: ReturnType<typeof rowsFor>,
    marginMinutes: number,
    from: string,
    now: number,
  ): ParkingRows | null {
    const saved = parkingFor(from);
    if (!saved) return null;
    const ats = day.map((r) => (canShow(r) ? reachesLotAt(r.scheduled, marginMinutes, usualParking(from), now) : null));
    return parkingRows(saved.body, from, ats, { clock: clock(), lang: uiLang() });
  }

  /**
   * The parking line for a rider who drives to `from`, for the boat on the
   * panel. Returns when its words next change.
   *
   * Flow: docs/flows/parking.md#show-it-only-to-a-rider-who-drives
   */
  function drawParkingLine(answer: Answer | null, plan: Pick<Plan, "marginMinutes"> | null, from: string, now: number) {
    const saved = parkingFor(from);
    const boat = answer?.primary?.sailing;
    const text =
      saved && boat && plan
        ? parkingText(saved.body, from, {
            at: reachesLotAt(parseInstant(boat.scheduledDeparture), plan.marginMinutes, usualParking(from), now),
            now,
            fetchedAt: saved.savedAt,
            clock: clock(),
            lang: uiLang(),
          })
        : null;
    drawParking($("parking", HTMLDetailsElement), text, uiLang(), ui("about.demo"));
    return text?.nextChange ?? null;
  }

  // ---------- advisories: GET /alerts, whether or not realtime is on ----------
  let advTried = 0;
  let advTimer = 0;
  let advSyncing: Promise<void> | null = null;

  /**
   * One conditional GET of the region's list. A 200 with a valid document
   * replaces the cache, a 304 confirms it, and anything else (offline, 4xx,
   * 5xx, a malformed body) leaves it untouched. `force` skips the 60 s gap.
   * Flow: docs/flows/advisories.md#fetch-while-someone-is-looking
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
   * late). A removal notice that is over ends here too. Returns when the
   * alert next needs a look without new data: its alert instant, the moment
   * its boat goes, or a change to a removal notice.
   */
  function runAlert(now: number): number | null {
    followTerminals();
    const board = isLive(alert) ? boardFor(alert.from, alert.to, now) : null;
    if (isLive(alert)) {
      const prev = alert;
      const r = reconcile({ reminder: savedReminder(prev), board, now, clock: clock(), lang: uiLang() });
      const next = applyReconcile(prev, r, now);
      if (next.changed) {
        setAlert(next.alert);
        // The timer holds the new instant now; only then say so.
        if (next.announce) setText($("live"), next.announce);
        sheet.alertChanged(next.alert, next.announce, prev);
      }
    }
    const c = checkAlert(alert, now);
    if (c === "handled" && isLive(alert)) {
      const said = reworded(
        alert,
        deliver({ reminder: savedReminder(alert), board, now, clock: clock(), lang: uiLang() }),
      );
      if (said !== alert) setAlert(said);
    }
    if ((c === "fire" || c === "late") && alert) {
      const prev = alert;
      const d = deliver({ reminder: savedReminder(prev), board, now, clock: clock(), lang: uiLang() });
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
    if (alert?.state === "cancelled") {
      const wake = removalWakeAt(alert, boardFor(alert.from, alert.to, now), now);
      if (wake === null) setAlert(null);
      return wake;
    }
    return alertWakeAt(alert, board, now);
  }

  /** A notification tap: bring the page forward on the alert's route and day, without persisting it. */
  function showAlertSailing(a: ArmedAlert) {
    window.focus();
    // The sailing shows on the board, never behind Live boats; this is not a show that may take a fix.
    selectTab("next", { quiet: true });
    // A notification for a sailing is an explicit open of its pair: a pick, even of the trip already shown.
    pickRoute({ from: a.from.id, to: a.to.id }, false);
    browsed = { route: `${a.from.id}|${a.to.id}`, id: a.sailingId };
    released = null;
    selectedDate = a.serviceDate;
    // Not a location trigger (a hidden page brought forward is a show anyway).
    here.quiet();
    render();
    schedulePoll();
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
    const plan = planReminder({ board: b, sailingId, now, plan: minutes, sound, clock: clock(), lang: uiLang() });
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
      primed || prev.sound === "quiet" ? next.confirmation : ui("alert.noSound", { confirmation: next.confirmation }),
    );
    const remind = $("remind-answer");
    (!remind.hidden && remind.dataset.sailing === next.sailingId ? remind : $("armed-line")).focus();
  }

  function drawBanner(now: number) {
    const banner = $("alert-banner");
    const a = alert && alert.state !== "armed" ? alert : null;
    show(banner, !!a);
    // `Leave now` only from the leave time on; until then the alert's own title.
    document.title =
      !a || a.state === "cancelled"
        ? ui("page.title")
        : now >= alertLeaveBy(a)
          ? ui("alert.titleLeaveNow", { title: ui("page.title") })
          : `${a.title} · ${ui("page.title")}`;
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
      setText($("alert-sound"), late ? ui("alert.late") : ui("alert.blocked"));
      return;
    }
    show($("alert-sound"), false);
    const b = boardFor(a.from, a.to, now);
    const ck = clock();
    // Up to two later boats, as the engine offers them; recomputed at each
    // render, so one whose leave time passes drops out.
    const offered = removalOffers(a, b, now);
    const plan = planReminder({
      board: b,
      sailingId: a.sailingId,
      now,
      plan: a,
      sound: a.sound,
      clock: ck,
      lang: uiLang(),
    });
    setText($("alert-title"), a.message ?? plan.text.message ?? ui("alert.cancelled"));
    setText($("alert-body"), offered.length ? ui("alert.pickAnother") : ui("alert.noLater"));
    // The engine's label for each (`Use the 6:05 PM ferry`, `… tomorrow`); one tap arms it.
    for (const c of offered) {
      const btn = h(
        "button",
        { type: "button", class: "textbtn", "data-alt": c.sailing.id },
        alternativeLabel(c.scheduled, now, b.timeZone, ck, uiLang()),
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

  function syncPickers(route: Route | null, choice: TripChoice | null) {
    const order = byName([...terms.values()]);
    fillFrom(order, route?.from ?? fromSel.value);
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
      // The native picker still shows and speaks the full name.
      const name = t ? t.shortName || t.name : ui("board.chooseTerminal");
      const cut = name.lastIndexOf(" ");
      setText($(`${nameId}-text`), cut > 0 ? name.slice(0, cut) : "");
      setText($(`${nameId}-last`), cut > 0 ? name.slice(cut + 1) : name);
    }
    // The caption is part of the stop: a screen reader hears it lead the picker's name (`Near you. From`).
    const spoken = route && !firstFrame ? (choice?.spokenCaption ?? null) : null;
    if (spoken) fromSel.setAttribute("aria-label", ui("board.captionFrom", { caption: spoken }));
    else fromSel.removeAttribute("aria-label");
    flipBtn.disabled = !route;
  }

  const option = (t: Term) => h("option", { value: t.id, "data-short": t.shortName }, t.name);

  /**
   * The FROM picker: `Closest to me` first (where the browser has
   * location), then, while location has placed the rider, `Near you` (the
   * engine's `nearYou`: the closest terminals, quickest first, at most 4)
   * and `All terminals`, every one. Names only: never minutes or a distance
   * beside a terminal.
   */
  function fillFrom(list: Term[], value: string) {
    const near = here
      .nearYou(list.map((t) => t.id))
      .map((id) => terms.get(id))
      .filter((t): t is Term => t !== undefined);
    // The row's value, as on the apps: the located terminal's name, else `Not found yet`, else `Location is off`.
    const closestId = here.closest();
    const closestName = closestId ? (terms.get(closestId)?.name ?? null) : null;
    const closestValue = !here.granted() ? ui("board.locationOff") : (closestName ?? ui("board.notFoundYet"));
    const ids = `${uiLang()}|${here.supported ? `c:${closestValue}` : ""}|${near.map((t) => t.id).join(",")}|${list.map((t) => t.id).join("|")}`;
    if (fromSel.dataset.ids !== ids) {
      const first = [
        h("option", { value: "", disabled: true }, ui("board.chooseTerminal")),
        ...(here.supported ? [h("option", { value: CLOSEST }, ui("board.closest", { value: closestValue }))] : []),
      ];
      fromSel.replaceChildren(
        ...first,
        ...(near.length
          ? [
              h("optgroup", { label: ui("board.nearYou") }, ...near.map(option)),
              h("optgroup", { label: ui("board.allTerminals") }, ...list.map(option)),
            ]
          : list.map(option)),
      );
      fromSel.dataset.ids = ids;
    }
    fromSel.value = list.some((t) => t.id === value) ? value : "";
  }

  function fillSelect(sel: HTMLSelectElement, list: Term[], value: string) {
    const ids = [uiLang(), ...list.map((t) => t.id)].join("|");
    if (sel.dataset.ids !== ids) {
      const placeholder = h("option", { value: "", disabled: true }, ui("board.chooseTerminal"));
      sel.replaceChildren(placeholder, ...list.map(option));
      sel.dataset.ids = ids;
    }
    sel.value = list.some((t) => t.id === value) ? value : "";
  }

  /**
   * The engine's headline, word for word, laid out as the panel's three
   * levels: `Leave here in` (lead) and `12 min` (figure), or one 40 pt line.
   */
  function drawHeadline({ lead: over, headline: text }: Pick<AnswerText, "lead" | "headline">) {
    const key = `${over ?? ""}|${text}`;
    if (lastHeadline === key) return;
    const { lead, figure, line } = over ? { lead: over, figure: text, line: null } : headlineLayout(text, uiLang());
    // A number that changes rolls to the new one (board.css `.num`); the old one is drawn by CSS, so nothing reads it.
    const was = [...$("headline").querySelectorAll(".num")].map((n) => n.textContent);
    // Under a lead of its own (`Shuttle service`) the headline is a word, never a number that rolls.
    const parts = figure === null || over ? [] : headlineParts(figure);
    const numbers = parts.filter((p) => !p.unit).map((p) => p.text);
    const rolls = was.length === numbers.length;
    let n = 0;
    const number = (now: string) => {
      const old = was[n++];
      return h("span", { class: "num", "data-was": rolls && old !== now ? old : null }, now);
    };
    $("headline").replaceChildren(
      ...(lead !== null && figure !== null
        ? [
            h("span", { class: "lead" }, lead),
            " ",
            h(
              "span",
              { class: over ? "figure word" : "figure" },
              ...(over ? [text] : parts.map((p) => (p.unit ? h("span", { class: "unit" }, p.text) : number(p.text)))),
            ),
          ]
        : [h("span", { class: "hl-line" }, line ?? text)]),
    );
    lastHeadline = key;
  }

  /** Why no boat gets the rider there in time, and the soonest that does. */
  function drawCant(arrive: Arrive | null) {
    const problem = arrive?.problem ?? null;
    show($("cant"), problem !== null);
    drawSaid($("cant-title"), problem?.title);
    drawSaid($("cant-aboard"), problem?.aboard);
    drawSaid($("cant-soonest"), problem?.soonest);
  }

  /**
   * `boardingSpoken` is the track's boarding sentence (`The 5:20 PM ferry is
   * likely boarding`), or null: the track itself is decorative, so screen
   * readers get the engine's sentence as a visually hidden note, after the
   * notes and before the zone note, where `track.panelSpoken` puts it. Never
   * in `#live`: nothing is announced when boarding starts.
   */
  function drawAnswer(
    answer: Answer,
    board: DepartureBoard,
    extraNotes: string[],
    boardingSpoken: string | null,
    /** The lines for the time the rider set, or null without one. */
    arrive: Arrive | null,
    /** `Show 5:20 ferry`, while the panel shows a boat the rider tapped, or a sounded alert's, over that one. */
    back: ReturnType<typeof wayBack>,
  ) {
    drawHeadline(answer.text);
    drawPanelBoat(answer);
    const detail = $("detail");
    if (detail.dataset.text !== answer.text.detail) {
      const parts = splitDot(answer.text.detail).map(keepLetter);
      detail.replaceChildren(
        // A no-break space keeps the middle dot with the words before it when the line wraps.
        ...parts.flatMap((p, i) => (i === 0 ? [p] : ["\u00a0", h("span", { class: "dot" }, "·"), " ", p])),
      );
      detail.dataset.text = answer.text.detail;
    }
    drawSaid($("there"), arrive && !arrive.problem ? arrive.there : null);
    if (arrive) drawSaid($("next"), arrive.next);
    else setText($("next"), answer.text.next ?? "");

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
    // Never at the gate (`atTerminal`): the rider is already there, so there is no leaving to be reminded of.
    // Nor for a picked boat past its leave time. With no time to the terminal, the sheet's own minutes set it.
    const primaryId =
      (answer.state === "leave" || answer.state === "leaveNow" || answer.state === "untimed") &&
      answer.atTerminal !== true &&
      (answer.primary?.secondsRemaining ?? -1) >= 0
        ? (answer.primary?.sailingId ?? null)
        : null;
    const canRemind = primaryId !== null;
    show(remind, canRemind);
    drawSaid($("back-to-next"), back);
    const t = (ms: number) => fullTime(ms, board.timeZone, clock(), uiLang());
    // The answer's own button edits an alert on the answer's sailing.
    const onAnswer = canRemind && alert?.state === "armed" && alert.sailingId === primaryId;
    if (canRemind) {
      remind.dataset.sailing = primaryId;
      // Set: a filled bell plus "Reminder set · 5:00 PM".
      const label = onAnswer && alert ? ui("remind.set", { time: t(alert.fireAt) }) : ui("remind.button");
      if (remind.dataset.label !== label) {
        const bell = bellIcon(onAnswer);
        // Just set: the bell rings once.
        if (onAnswer && remind.dataset.label === ui("remind.button")) bell.classList.add("ring");
        remind.replaceChildren(bell, label);
        remind.dataset.label = label;
        if (onAnswer) remind.setAttribute("aria-description", ui("remind.editDescription"));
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
      const sailing = sailingName(
        Date.parse(elsewhere.scheduledDeparture),
        Date.parse(board.generatedAt),
        board.timeZone,
        clock(),
        uiLang(),
      );
      const text = sameRoute
        ? ui("remind.elsewhere", { time: t(elsewhere.fireAt), sailing })
        : ui("remind.elsewhereRoute", {
            time: t(elsewhere.fireAt),
            sailing,
            from: elsewhere.from.shortName,
            to: elsewhere.to.shortName,
          });
      if (armedLine.dataset.text !== text) {
        const edit = h(
          "button",
          { type: "button", class: "textbtn inline", "data-edit-alert": true, "aria-haspopup": "dialog" },
          ui("remind.edit"),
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
      // Another boat's number is no countdown: it rises in with its words instead of rolling.
      for (const n of box.querySelectorAll(".num")) n.removeAttribute("data-was");
      // A trip location just changed is said first, in the same sentence: two writes in one draw
      // would leave a polite region reading only the second, and the rider would never hear the new trip.
      const said = [answer.text.lead, answer.text.headline, answer.text.detail]
        .filter(Boolean)
        .join(tr(uiLang(), "punct.sentenceJoin"));
      // Behind Live boats the answer is not on screen, so it is not read out either.
      if (document.body.dataset.tab !== "live") setText($("live"), liveTrip ? `${liveTrip} ${said}` : said);
      liveTrip = null;
    }
    lastPrimary = id;
  }

  /** The boat the panel's button leads to. */
  let shownBoat: BoatLabel | null = null;
  /**
   * The boat likely to run the panel's ferry, as a button that opens Live
   * boats on it. Hidden while no boat is known.
   *
   * Flow: docs/flows/likely-boat.md#name-it-on-the-answer
   */
  function drawPanelBoat(answer: Answer) {
    const boat = answer.primary && boats.of(answer.primary.sailing);
    shownBoat = boat ? boatLabel(boat, uiLang()) : null;
    const button = $("panel-boat");
    show(button, shownBoat !== null);
    if (!shownBoat) return;
    setText($("panel-boat-text"), shownBoat.line);
    button.setAttribute("aria-description", tr(uiLang(), "boat.show"));
  }

  const isBrowsed = (r: { sailingId: string }) => browsed?.id === r.sailingId;

  /** The table's columns, the bell's included: the boat's only when a listed row has one. */
  const columns = (boat: boolean) => (boat ? 5 : 4);

  /** What the boat's column is headed for these rows: `Likely boat`, `How full`, or nothing. */
  type BoatHead = "boat" | "busy" | null;
  const boatHead = (rows: readonly RowVM[]): BoatHead =>
    rows.some((r) => r.boat !== null) ? "boat" : rows.some((r) => r.busy !== null) ? "busy" : null;

  /** The columns' widths (board.css): the table's layout is fixed, so every row group lines up. */
  const tableCols = (boat: boolean) =>
    h("colgroup", { class: boat ? "with-boat" : null }, ...Array.from({ length: columns(boat) }, () => h("col", {})));

  /**
   * The column heads, in time order: Leave, Departs, Arrives, and Likely boat
   * when a row has one. The words are the engine's. `named`: whether this
   * day has a boat to name (`boat`), or only how full its boats usually are
   * (`busy`); with neither its column keeps its width, unnamed.
   *
   * Flow: docs/flows/likely-boat.md#show-it-as-a-guess
   */
  function tableHead(boat: boolean, named: BoatHead, arrives = "table.arrives"): HTMLTableRowElement {
    const head = (cls: string, key: string) => h("th", { class: cls, scope: "col" }, tr(uiLang(), key));
    return h(
      "tr",
      { class: "heads" },
      head("l", "table.leave"),
      head("t", "table.departs"),
      head("a", arrives),
      boat ? (named ? head("boat", named === "boat" ? "table.boat" : "busy.head") : h("td", { class: "boat" })) : null,
      h("td", { class: "b" }),
    );
  }

  /** A shown time and how it is heard (`5:00`, `leave by 5:00 PM`); a dash when the row has none. */
  function timeCell(cls: string, shown: string | null, heard: string | null, ...sub: (string | HTMLElement | null)[]) {
    return h(
      "td",
      { class: cls },
      h("span", { "aria-hidden": "true" }, shown ?? "–"),
      shown !== null && heard !== null ? h("span", { class: "vh" }, heard) : null,
      ...sub.map((x) => (x === null ? null : h("span", { class: "sub" }, x))),
    );
  }

  /**
   * The likely boat's name, then how full it usually is, or its size where the counts say nothing.
   *
   * Flow: docs/flows/how-full.md#show-it-on-every-row
   */
  function boatCell(b: RowVM["boat"], full: RowVM["busy"], heard: string | null) {
    if (full)
      return h(
        "td",
        { class: "boat" },
        b && h("span", { class: "boat-name", "aria-hidden": "true" }, b.name),
        ...busyCell(full),
        heard === null ? null : h("span", { class: "vh" }, heard),
      );
    if (!b) return h("td", { class: "boat" });
    return h(
      "td",
      { class: "boat" },
      h("span", { class: "boat-name", "aria-hidden": "true" }, b.name),
      b.people !== null && b.bikes !== null
        ? h(
            "span",
            { class: "cap", "aria-hidden": "true" },
            h("span", {}, capacityIcon("people"), b.people),
            h("span", {}, capacityIcon("bikes"), b.bikes),
          )
        : null,
      heard === null ? null : h("span", { class: "vh" }, heard),
    );
  }

  /**
   * One sailing as its own row group: leave | departs | arrives | likely boat
   * | bell, then a line under the times for a row whose words aren't its
   * leave time (`cancelled`, `past leave time`), and in the full timetable its
   * connection line (connections.md, "How it looks"). A tap on any line is
   * the row's button's, which says the whole row; without a button each line
   * is read by itself.
   */
  function sailingRows(
    r: RowVM,
    opts: {
      /** When this boat gets the rider there, with a time set. */
      there?: Arrive["rows"][number] | undefined;
      boat: boolean;
      date?: string;
      connection?: ConnectionLine | null;
      parking?: ParkingRows["rows"][number];
    },
  ): HTMLTableSectionElement {
    const armed = alert?.state === "armed" && alert.sailingId === r.sailingId;
    const conn = opts.connection ?? null;
    const lot = opts.parking ?? null;
    const cls = [
      r.isAnswer && "sel",
      r.kind !== "catchable" && "off",
      (r.kind === "cancelled" || r.kind === "skipped") && "struck",
    ]
      .filter(Boolean)
      .join(" ");
    // A departure on another calendar day than its section (after midnight) says so, today's too.
    const day = opts.date !== undefined && r.depDate !== opts.date ? (r.day ?? tr(uiLang(), "day.today")) : null;
    const button = canShow(r);
    const tdB = h("td", { class: "b" });
    if (button) {
      // The whole row is the button; the bell shows only once a reminder is set, which the panel's link edits.
      // Heard with the engine's spoken row words (`leave by 5:00 PM`, `leave now, might make it`),
      // a fresh estimate, the arrival, the likely boat and the parking. Then, each its own sentence, how full
      // it usually is, the connection and what a tap does (docs/design/components.md "Rows").
      const set = armed && alert ? fullTime(alert.fireAt, tz(), clock(), uiLang()) : null;
      // `6:05 PM ferry, Gate G, leave by 5:45 PM, arrives at 6:30 PM, likely the Argo. Show this ferry`.
      const timed = rowHeard(r, vehicle(uiLang(), "ferry", "time", r.spoken.dep), uiLang(), opts.there?.spoken);
      const named = r.boat ? ui("row.withBoat", { said: timed, boat: r.boat.spoken }) : timed;
      const parked = lot ? ui("row.withBoat", { said: named, boat: lot.label }) : named;
      const said = r.busy ? ui("row.withConnection", { said: parked, connection: r.busy.spoken }) : parked;
      const full = conn ? ui("row.withConnection", { said, connection: conn.spoken }) : said;
      const label = set ? ui("row.showReminderSet", { said: full, time: set }) : ui("row.show", { said: full });
      const btn = h(
        "button",
        {
          type: "button",
          class: "row-btn",
          "data-sailing": r.sailingId,
          "data-armed": armed,
          "aria-label": label,
        },
        armed ? bellIcon(true) : null,
      );
      tdB.append(btn);
    } else if (armed && alert) {
      // Not a tap target: the line under the answer edits this reminder.
      tdB.append(
        bellIcon(true),
        h("span", { class: "vh" }, ui("remind.set", { time: fullTime(alert.fireAt, tz(), clock(), uiLang()) })),
      );
    }
    // A row with a button is heard once, as the button.
    const own = (heard: string | null) => (button ? null : heard);
    const gate = r.gate !== null && button ? h("span", { "aria-hidden": "true" }, r.gate) : r.gate;
    const under = (rowClass: string, text: HTMLElement | string, heard: string | null) =>
      h(
        "tr",
        { class: `${rowClass}${cls ? ` ${cls}` : ""}` },
        h(
          "td",
          { colspan: String(columns(opts.boat) - 1) },
          h("span", { "aria-hidden": heard === null ? null : "true" }, text),
          heard !== null && !button ? h("span", { class: "vh" }, heard) : null,
        ),
        h("td", { class: "b" }),
      );
    return h(
      "tbody",
      { class: conn ? "conn-row" : null },
      h(
        "tr",
        { class: cls || null, "data-sailing-row": r.sailingId },
        timeCell("l", r.cells.leave, own(r.spoken.label)),
        timeCell("t", r.dep, own(r.spoken.dep), day, r.estimate, gate),
        opts.there
          ? timeCell(`a there ${opts.there.kind}`, opts.there.time, own(opts.there.spoken), opts.there.diff)
          : timeCell("a", r.cells.arrives?.time ?? null, own(r.spoken.arrival), r.cells.arrives?.day ?? null),
        opts.boat
          ? boatCell(
              r.boat,
              r.busy,
              own([r.boat?.spoken, r.busy?.spoken].filter(Boolean).join(tr(uiLang(), "punct.sentenceJoin")) || null),
            )
          : null,
        tdB,
      ),
      r.cells.words !== null ? under("words", r.cells.words, r.spoken.label) : null,
      lot
        ? under("lot", h("span", { class: "lot-line" }, fillBar(lot.percent), h("span", {}, lot.label)), lot.label)
        : null,
      conn ? under("conn", h("span", { class: "conn-text" }, conn.label), conn.spoken) : null,
    );
  }

  /** `Lot usually full from 8:10 AM`, above the first boat it is full for. */
  const lotFull = (label: string, boat: boolean) =>
    h(
      "tbody",
      { class: "lot-full" },
      h("tr", {}, h("th", { colspan: String(columns(boat)), scope: "colgroup" }, label)),
    );

  /**
   * The main screen's table: the day over the rows that depart on it
   * (`Today`, `Tomorrow`), once, then the column heads and the sailings.
   */
  function mainRows(rows: ReturnType<typeof rowsFor>, now: number, arrive: Arrive | null = null): HTMLElement[] {
    // With a time set the arrival has its difference beside it, so the likely boat gives up its column.
    const named = arrive ? null : boatHead(rows);
    const boat = named !== null;
    const there = new Map(arrive?.rows.map((r) => [r.sailingId, r]));
    let day: string | null = null;
    $("rows").classList.toggle("arriving", arrive !== null);
    const groups = rows.flatMap((r) => {
      const next = tableDay(r.scheduled, now, tz(), uiLang());
      const row = sailingRows(r, { boat, there: there.get(r.sailingId) });
      if (next === day) return [row];
      const heading = h("tr", { class: "day" }, h("th", { colspan: String(columns(boat)), scope: "colgroup" }, next));
      const group =
        day === null
          ? h("thead", {}, heading, tableHead(boat, named, arrive ? "ends.column" : undefined))
          : h("tbody", { class: "day-group" }, heading);
      day = next;
      return [group, row];
    });
    return groups.length ? [tableCols(boat), ...groups] : [];
  }

  function replaceRows(list: HTMLElement, rows: HTMLElement[]) {
    // Keep focus on the same bell if the user is tabbing through rows.
    const active = document.activeElement;
    const focused = active instanceof HTMLElement && list.contains(active) ? active.dataset.sailing : undefined;
    list.replaceChildren(...rows);
    if (focused && !list.contains(document.activeElement))
      list.querySelector<HTMLElement>(`[data-sailing="${CSS.escape(focused)}"]`)?.focus();
  }

  function drawFoot(board: DepartureBoard, answer: Answer, now: number, footnote = answer.footnote) {
    const m = cacheView().manifest;
    const operators = m?.operators.length ? m.operators : null;
    // The one footnote line (docs/design/README.md): the engine's segments
    // (the plan, or with location the band label or `no estimate from
    // here`), the operator's words, then with a band label or a place's
    // minutes the OpenStreetMap attribution, and the location's demo markers.
    // Screen readers hear the engine's spoken segments (#foot-heard); the
    // shown words are aria-hidden, except the attribution link, which is
    // named by its spoken words.
    // The operator's words are the engine's on every board (`operatorLine`):
    // the pair's operator, `usual schedule` on a carried-forward date, and
    // `Demo timetable` alone for synthetic data, as in the apps. Only a
    // board with no timetable at all (no day file and no manifest) has none.
    const footDate = answer.primary?.sailing.serviceDate ?? localDate(now, board.timeZone);
    const words = board.schedule.version === "none" ? null : operatorLine(board, footDate, uiLang());
    const foot = footnoteParts(footnote, words, uiLang());
    // A no-break space keeps each "·" off the start of a wrapped line (layout only).
    setText($("assume"), keepDots(foot.lead));
    const after = drawFootAfter(foot.after);
    setText($("foot-heard"), [foot.leadSpoken, after].filter(Boolean).join(tr(uiLang(), "punct.sentenceJoin")));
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
            realtimeSupported: cache.manifest ? realtimeLink(cache.manifest.body) !== null : false,
          },
          now,
          clock(),
          uiLang(),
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
    parts.push(` ${ui("site.checkOperator")}`);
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
  const noDataLine = () => (net === "offline" ? ui("answer.offlineNoData") : ui("answer.unreachable"));

  /**
   * One section per service date (`dateOptions`: today and the next 7 days,
   * yesterday first while one of its boats is still listed), each headed
   * `TODAY · MON DEC 7`. A date with nothing to list carries the engine's
   * one line (`No boats on Sat`, `No verified timetable for Thu yet`), from
   * the board's per-pair status. For a pair with a connection rule (the
   * water shuttle towards Oakland), a connecting row carries the engine's
   * line under it, and the engine's note sits once above the first day
   * whenever any listed day has one.
   */
  function drawTimetable(
    board: DepartureBoard,
    rows: ReturnType<typeof rowsFor>,
    now: number,
    lines: ReadonlyMap<string, ConnectionLine>,
    /** The next boat, which the list keeps centred: a tap on a row never moves the list. */
    nextBoat: string | null,
    marginMinutes: number,
  ) {
    setText($("tt-sub"), `${board.from.shortName} → ${board.to.shortName}`);
    const days = $("tt-days");
    const today = localDate(now, board.timeZone);
    const options = dateOptions(board, now, uiLang(), rows).map((o) => ({ ...o, day: rowsOn(rows, o.date, today) }));
    const listed = options.flatMap((o) => o.day);
    drawConnectionsNote(listed.some((r) => lines.has(r.sailingId)));
    // One set of columns for every day, so they line up down the list.
    const boat = boatHead(listed) !== null;
    const sections = options.map((o) => {
      const day = o.day;
      const lot = parkingOn(day, marginMinutes, board.from.id, now);
      // Per-pair status: a service date always has a row for this pair.
      const note = dateLine(o.date, o.status, today, uiLang());
      const id = `tt-${o.date}`;
      return h(
        "section",
        { class: "tt-day", "aria-labelledby": id, "data-date": o.date },
        h("h3", { class: "tt-h", id, tabindex: "-1" }, o.label),
        day.some((r) => r.busy !== null)
          ? h(
              "p",
              { class: "tt-note tt-full" },
              busyNote(o.date, uiLang()),
              busy.doc()?.synthetic ? ` · ${ui("about.demo")}` : null,
            )
          : null,
        day.length
          ? h(
              "table",
              { class: "tt" },
              h(
                "caption",
                { class: "vh" },
                ui("tt.caption", { from: board.from.name, to: board.to.name, day: o.label }),
              ),
              tableCols(boat),
              h("thead", {}, tableHead(boat, boatHead(day))),
              ...day.flatMap((r, i) => {
                const row = sailingRows(r, {
                  boat,
                  date: o.date,
                  connection: lines.get(r.sailingId) ?? null,
                  parking: lot?.rows[i],
                });
                return lot?.divider?.index === i ? [lotFull(lot.divider.label, boat), row] : [row];
              }),
            )
          : null,
        lot?.demo ? h("p", { class: "tt-note" }, ui("about.demo")) : null,
        note ? h("p", { class: "tt-note" }, note) : null,
      );
    });
    replaceRows(days, sections);
    // Beside the answer, the list scrolls in place, keeping the next boat
    // centred until the rider scrolls it; a tick never moves it (tt-scroll.ts).
    // A notification tap asked for one day: its heading goes to the top of
    // the list once, and the list stays there; on a phone, the page scrolls
    // to it.
    const day = selectedDate;
    selectedDate = null;
    if (
      !ttScroll.update(
        `${board.from.id}|${board.to.id}`,
        centerTarget(rows.map((r) => ({ ...r, isAnswer: r.sailingId === nextBoat && r.kind !== "departed" }))),
        day,
      ) &&
      day
    )
      days.querySelector<HTMLElement>(`[data-date="${CSS.escape(day)}"] .tt-h`)?.scrollIntoView({ block: "start" });
  }

  /**
   * The engine's note, once at the top of the timetable list (under the
   * subtitle and any banner, before the first day), whenever a listed day
   * has a connection line. Plain text, read before the first day's heading.
   */
  function drawConnectionsNote(on: boolean) {
    const note = $("tt-conn-note");
    setText(note, on ? connectionsNote(uiLang()) : "");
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
  /** The banner whose header or `N other notices` opened the list: focus goes back to it. */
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
      lang: uiLang(),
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
    const svg = g === "noService" ? noServiceIcon(advisoryLabels(uiLang()).noServiceGlyph) : infoIcon();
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

  /** `Details`: the item's https URL, described by its own header. The answer stays in this tab. */
  const moreLink = (url: string, describedBy: string) =>
    h(
      "a",
      { class: "textbtn", href: url, target: "_blank", rel: "noopener noreferrer", "aria-describedby": describedBy },
      advisoryLabels(uiLang()).moreLink,
    );

  const dismissBtn = (key: string, describedBy: string) =>
    h(
      "button",
      {
        type: "button",
        class: "icon-btn dismiss",
        "data-adv-dismiss": key,
        "aria-label": advisoryLabels(uiLang()).dismiss,
        "aria-describedby": describedBy,
      },
      closeIcon(),
    );

  /**
   * One banner: glyph and the header verbatim (it opens the list), then
   * `Details` and `N other notices`, then the quiet attribution, with ✕ at the end.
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
    const key = b
      ? JSON.stringify([uiLang(), b.dismissKey, b.header, b.glyph, b.url, b.attribution, sel.moreLabel])
      : "";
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
    setText($("notices-title"), advisoryLabels(uiLang()).listTitle);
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
    drawHeadline({ headline: ui("answer.chooseRoute") });
    lastHeadline = "";
    setText($("detail"), ui("answer.chooseRouteDetail"));
    $("detail").dataset.text = "";
    setText($("next"), "");
    $("notes").replaceChildren();
    $("notes").dataset.text = "";
    show($("remind-answer"), false);
    show($("armed-line"), false);
    show($("status"), false);
    setText($("net"), "");
    $("rows").replaceChildren();
    $("tt-days").replaceChildren();
    setText($("tt-sub"), "");
    drawConnectionsNote(false);
    setText($("assume"), "");
    setText($("foot-heard"), "");
    drawFootAfter([]);
    $("share", HTMLButtonElement).disabled = true;
    // No route, nothing to share: the calm first screen shows no greyed action.
    show($("share"), false);
    foot.update(null, null);
  }

  /**
   * Draws the board, then an open reminder sheet from the same clock, data
   * and fix (travel-time.md, "The reminder sheet": the cannot line is
   * "worked out from the live clock and fix, never once when the sheet
   * opens"). The sheet reads `shownHere`, so it follows the board.
   */
  function render() {
    moves.around(draw);
    if (sheet.isOpen()) sheet.update();
  }

  /**
   * One draw, and then the `Now showing …` it owes, if the answer didn't
   * already say it with its own words (drawAnswer): `#live` is written once.
   */
  function draw() {
    liveTrip = null;
    drawBoard();
    // drawBoard may set it (say) and drawAnswer may have spent it.
    const owed = liveTrip as string | null;
    if (owed) setText($("live"), owed);
    liveTrip = null;
  }

  function drawBoard() {
    const now = Date.now();
    clearTimeout(renderTimer);
    boardEl.dataset.net = net;
    loadTerms(now);
    const { route, choice } = current(now);
    // The first fix ends the first frame (or FIRST_FRAME_MS does: startFirstFrame).
    if (here.where()) firstFrame = false;
    syncPickers(route, choice);
    const ck = clock();
    // The engine's caption verbatim (`NEAR YOU`, `YOUR WAY BACK`, `ON YOUR WAY`), or none; none on the first frame.
    setText($("caption-text"), route && !firstFrame ? (choice?.caption ?? "") : "");
    drawHint(route, choice);
    liveTrip = say(route);

    const alertWake = runAlert(now);
    drawBanner(now);
    // The advisory banner never feeds the answer: it is drawn beside it.
    const advisories = selectFor(route, now);
    drawAdvisory(advisories);
    // A rule that turns the trip with the clock (`choice.nextChange`) waits for the next show: no timer for it.
    const targets: (number | null | undefined)[] = [alertWake, advisories.nextChange];

    if (!route) {
      drawNoRoute();
      drawParkingLine(null, null, "", now);
      shownHere = null;
      shownTrip = null;
      here.forRoute(null);
      drawLocation();
      drawYou(null, null);
      drawModes(null);
      ends.draw(null);
      drawCant(null);
      here.settle();
      schedule(now, targets);
      return;
    }
    $("share", HTMLButtonElement).disabled = false;
    show($("share"), true);
    if (!hasData() && net === "loading") {
      // First visit, nothing saved yet: no wave, no skeleton, just the words.
      boardEl.dataset.state = "loading";
      drawHeadline({ headline: ui("answer.loading") });
      for (const id of ["detail", "next"]) setText($(id), "");
      $("detail").dataset.text = "";
      show($("status"), false);
      shownHere = null;
      shownTrip = null;
      here.forRoute(null);
      drawLocation();
      // No answer yet, but the FROM name shows: so does its directions link.
      drawYou(null, route.from);
      drawModes(null);
      ends.draw(null);
      drawCant(null);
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
    // The trip's plan: the usual time to this terminal and the buffer, and
    // with the switch on the engine's `here` and the commute model's basis
    // from page memory (no request, no fix here). A pair whose boats leave
    // from other gates than the travel table holds has no estimate, as a
    // terminal the rider reaches their own way.
    const trip = here.forRoute(tripView(route, board, now, from, to));
    if (!trip) return;
    // Where the rider leaves from (docs/design/arrive-by.md): a place they set has its own minutes, and
    // where they are now counts for nothing then.
    const origin = originOf(route);
    drawModes(route.from, origin);
    // Flow: docs/flows/time-to-terminal.md#know-when-there-is-no-time
    const noTime = origin.kind === "place" ? origin.minutes === null : origin.kind === "none" || isUntimed(route.from);
    const timed = origin.kind === "place" ? placePlan(origin, trip.plan) : trip.plan;
    const pc = { plan: noTime ? untimedPlan(trip.plan) : timed };
    const located = origin.kind === "place" || origin.kind === "none" ? null : trip.here;
    shownHere = located ? { from: route.from, to: route.to, here: located } : null;
    // A reminder for a start with no minutes begins at the usual ones.
    const elsewhere = origin.kind === "none" || (origin.kind === "place" && origin.minutes === null);
    shownTrip = { from: route.from, to: route.to, plan: elsewhere ? usualPlan(route.from) : timed, trip };
    // Where they go after the ferry, and the time they need to be there.
    const usualTo = usualFor(route.to, now);
    const learned = usualTo.source === "learned" ? usualTo.minutes : null;
    const goingTo = toEnd(tripEnds(), route.to, learned, endContext(route));
    const arriveBy = arriveByFor(tripEnds(), route, goingTo.minutes, now);
    const inputs = {
      board,
      now,
      plan: pc.plan,
      deviceTimeZone: deviceTz,
      clock: ck,
      here: located,
      lang: uiLang(),
    };
    shownInputs = inputs;
    const answering = (picked: string | null) => computeAnswer({ ...inputs, picked });
    // The panel answers for the boat the rider tapped, if any, and leads back to the next boat's answer.
    const nextAnswer = answering(null);
    const untapped = arriveBy ? computeArriving({ ...inputs, arriveBy, picked: null }) : null;
    const rowIds = [...nextAnswer.rows, ...(untapped?.arrive?.rows ?? [])];
    if (browsed && (browsed.route !== `${route.from}|${route.to}` || !rowIds.some(isBrowsed))) browsed = null;
    // Without a pick, the boat of a leave alert that has sounded. What `Arrive by` sets is about the time's boat, and
    // the tapped one is back when it closes with nothing set.
    const boat = (ends.draft() ? null : browsed?.id) ?? heldBoat(alert, route, released);
    const arriving = arriveBy && boat ? computeArriving({ ...inputs, arriveBy, picked: boat }) : untapped;
    const arrive = arriving?.arrive ?? null;
    const answer = arriving ? arriving.answer : boat ? answering(boat) : nextAnswer;
    panelBoat = ["leave", "leaveNow", "untimed"].includes(answer.state) ? (answer.primary?.sailingId ?? null) : null;
    const rows = rowsFor(
      board,
      now,
      pc.plan,
      ck,
      answer,
      located,
      uiLang(),
      boats.of,
      (at, boat) => busyFor(route.from, route.to, at, boat)?.row ?? null,
    );

    const extra: string[] = [];
    const fromT = terms.get(route.from);
    if (fromT?.destinations.length && !fromT.destinations.includes(route.to))
      extra.push(ui("answer.noDirect", { from: from.shortName, to: to.shortName }));
    // The boarding label and its sentence, from the same answer, board, plan, fix and instant.
    const progress = track({ answer, board, plan: pc.plan, now, clock: ck, here: located, lang: uiLang() });
    // The track, the stable rail: every boat at its own time, sized for every way the mode row offers.
    const ways =
      origin.kind === "place" || origin.kind === "none"
        ? { slowest: slowestFrom(origin, route), buoys: [] }
        : otherWays(route, board, now, from, to);
    const rail = continuum({
      answer,
      board,
      plan: pc.plan,
      now,
      clock: ck,
      here: located,
      lang: uiLang(),
      noun: "ferry",
      slowestMinutes: ways.slowest,
    });
    const back = wayBack(answer, untapped?.answer ?? nextAnswer, { now, clock: ck, lang: uiLang() });
    drawAnswer(answer, board, extra, progress.boarding?.spoken ?? null, arrive, back);
    drawCant(arrive);
    foot.update(
      {
        rail,
        now,
        routeKey: `${route.from}|${route.to}`,
        boarding: progress.boarding,
        // Every buoy this plan can show (so a line window or a two-digit estimate never grows the lane on a
        // minute step), the other ways' as a tap would set them, and this one's (spec §5).
        buoyCaptions: [
          ...buoyCaptionWidest(pc.plan, uiLang()),
          ...ways.buoys,
          ...rail.marks.filter((m) => m.id === "buoy"),
        ],
      },
      Math.min(nextTextChange(answer, now), progress.nextChange ?? Infinity, rail.nextChange ?? Infinity),
    );
    replaceRows(
      $("rows"),
      // The boat you're on, if any, one quiet row above the upcoming ones. A time's table starts at the boat before the answer's.
      mainRows(
        arrive?.listed.length
          ? arrivingRows(rows, arrive, answer.primary?.sailingId ?? null)
          : [departedRow(rows, answer), ...upcoming(rows)].filter((r) => r !== null),
        now,
        arrive?.listed.length ? arrive : null,
      ),
    );
    applyEcho();
    // Connection lines for the full timetable only, from ferry boards built
    // from the same saved day files (display only: never an input to the
    // answer, the rows' words or an alert).
    const lines = timetableConnections(
      board,
      CONNECTION_RULES,
      (f, t) => (terms.has(f) && terms.has(t) ? boardFor(ref(f), ref(t), now) : null),
      ck,
      uiLang(),
    );
    drawTimetable(board, rows, now, lines, nextAnswer.primary?.sailingId ?? null, pc.plan.marginMinutes);
    boats.refresh();
    parking.refresh();
    busy.refresh();
    targets.push(drawParkingLine(answer, pc.plan, route.from, now));
    drawBusySection(answer, route.from, route.to);
    drawFoot(board, answer, now, withCredit(answer.footnote, origin, goingTo, arrive !== null, uiLang()));
    drawLocation();
    // The sheet's box is about the time's boat, whichever boat the panel has.
    const forTime = untapped?.arrive ? { answer: untapped.answer, arrive: untapped.arrive } : null;
    ends.draw({
      route,
      names: { from: from.shortName, to: to.shortName },
      now,
      timeZone: board.timeZone,
      from: origin,
      to: goingTo,
      usual: learned,
      arriving: forTime,
    });
    askRouter(route, origin, goingTo);
    $("you").classList.remove("fixed");
    drawYou(origin.kind === "here" ? { trip, answer, from, settingFor: settingFor(route.from) } : null, route.from);
    const fromTime = fromWords(origin);
    if (fromTime !== null) drawFromTime(fromTime);
    if (arriveBy) targets.push(arriveBy.at);
    maybeTelemetry(route, board.timeZone, now);
    // The track's own instants too: boarding starts, a boat docks or sails off.
    targets.push(nextChange(answer, rows, now, board.timeZone), progress.nextChange, rail.nextChange);
    if (answer.picked || arrive) targets.push(nextChange(nextAnswer, rows, now, board.timeZone));
    // An at-the-terminal answer from a fix at the gate lasts as long as that fix is fresh.
    targets.push(trip.atTerminalUntil);
    // The journey line goes when the fix it measured from stops counting (never a countdown in between).
    if (trip.journey.until !== null) targets.push(trip.journey.until + 1);
    // And the moment this trip has been on screen long enough to be remembered.
    if (choice) targets.push(noteLook(now, route, choice, nextAnswer, trip));
    else actNow = null; // an action on the default pair never carries over to a later trip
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
      // Never whether location chose the trip.
      routeBatch(REGION, route.from, route.to, "browse", APP_VERSION),
    );
  }

  /**
   * A plan's boarding-line windows for a board from `from` ("Driver
   * defaults"): the bundled ones, so a typed drive has them with the location
   * switch off, beside the travel table's once it is loaded.
   */
  const planLine = (from: string) => lineFor(from, tz(), here.planLine(from, tz()));
  // ---------- the usual time, the trip memory and the location ask ----------
  /** Each terminal's own time under the id the catalog uses now. */
  const terminalTimes = (p: Prefs = prefs) =>
    Object.fromEntries(
      Object.entries(p.terminals).flatMap(([id, t]) => {
        const now = resolveId(id);
        return now ? [[now, t] as const] : [];
      }),
    );
  /** The typed time, `Getting there` and the line for a trip from `from` (prefs.ts `terminalSide`), under today's ids. */
  const sideFor = (from: string, p: Prefs = prefs) => terminalSide({ ...p, terminals: terminalTimes(p) }, from);
  /** A terminal's own time, else the browse time carried over for every terminal without one. */
  const timeFor = (id: string): TerminalTime | undefined => sideFor(id).time;
  /** The time to a terminal when there is no estimate from here: typed, the default 10, or learned (pace.ts), on today's date as recordLook dates a look. */
  const usualFor = (from: string, now: number, p: Prefs = prefs): Usual =>
    usualMinutes({
      terminal: from,
      settings: {
        locationOn: here.granted(),
        gettingThere: p.gettingThere,
        terminals: { ...terminalTimes(p), [from]: sideFor(from, p).time },
      },
      memory: resolvedTrips(),
      pace: p.pace,
      now,
      timeZone: tz(),
    });
  /** The preferences as the mode row's `way` sets them for `from`, never saved: its own way, its own time cleared unless `other`. */
  function withWay(from: string, way: GettingThere): Prefs {
    const clearOwn = way !== "other" && timeFor(from)?.ownTime === true;
    return {
      ...prefs,
      gettingThereAsked: true,
      terminals: terminalsWith(from, { gettingThere: way, ...(clearOwn ? { ownTime: false } : {}) }),
    };
  }
  /** What HereSession is given for the trip on screen, under `p` (the rider's preferences, or the mode row's other choices). */
  const tripView = (
    route: Route,
    board: DepartureBoard,
    now: number,
    from: TerminalRef,
    to: TerminalRef,
    p = prefs,
  ) => ({
    board,
    now,
    usual: usualFor(route.from, now, p),
    pace: p.pace,
    bufferMinutes: p.bufferMinutes,
    setting: sideFor(route.from, p).setting,
    drove: sideFor(route.from, p).time?.drove === true,
    line: planLine(route.from),
    applies: tableApplies(from.id, to.id),
  });

  /**
   * The track's window and lane across the mode row (docs/design/track-continuum.md §3.1, §5):
   * for every way the row offers, as a tap on it would set it (chooseMode's writes, never saved),
   * the plan's T_eff and the buoy's caption. The
   * slowest T_eff keeps the rail's window W the same in every mode, so a mode switch never
   * rescales it; the captions size the lane, so it never changes height. Nothing when the row
   * isn't shown.
   */
  function otherWays(route: Route, board: DepartureBoard, now: number, from: TerminalRef, to: TerminalRef) {
    const buoys: { title: string; status: string }[] = [];
    if (!locationInUse(settingsLocation)) return { slowest: null, buoys };
    let slowest = 0;
    for (const b of modeBtns) {
      const p = withWay(route.from, b.dataset.mode as GettingThere);
      const { plan, here: h } = here.wouldBe(tripView(route, board, now, from, to, p));
      const ck = clock();
      const answer = computeAnswer({ board, now, plan, deviceTimeZone: deviceTz, clock: ck, here: h, lang: uiLang() });
      const rail = continuum({ answer, board, plan, now, clock: ck, here: h, lang: uiLang(), noun: "ferry" });
      const buoy = rail.marks.find((m) => m.id === "buoy");
      if (buoy) buoys.push(buoy);
      const e = answer.primary
        ? evaluateBoard(board, now, plan, h).find((x) => x.sailing.id === answer.primary?.sailingId)
        : undefined;
      const plain = plan.accessMinutes + plan.marginMinutes;
      const teff = e ? Math.round((e.effectiveDeparture - e.leaveBy) / 60_000) : plain;
      slowest = Math.max(slowest, teff, plain);
    }
    return { slowest: slowest || null, buoys };
  }
  /** `Getting there`, or `other` for a terminal the rider reaches their own way. */
  const settingFor = (from: string): string => sideFor(from).setting;
  /** A typed time takes the boarding line when the rider drives, or when it was a migrated drive. */
  const drivesFrom = (from: string): boolean => sideFor(from).drives;

  /**
   * Records a look at the trip on screen (commute-model.md, "Trip
   * memory"): once it has been shown for 10 seconds, or at once when the
   * rider acts on it. Returns when to look again, or null.
   */
  function noteLook(now: number, route: Route, choice: TripChoice | null, answer: Answer, trip: TripHere) {
    const key = `${route.from}>${route.to}`;
    if (look?.key !== key) look = { key, since: now, recorded: false };
    if (document.visibilityState !== "visible" || document.body.dataset.tab === "live" || !hasData()) return null;
    if (look.recorded && !actNow) return null;
    if (!actNow && now < look.since + LOOK_AFTER_MS) return look.since + LOOK_AFTER_MS;
    const loc = here.where();
    const near = loc ? (loc.terminal ?? loc.candidates[0] ?? null) : null;
    // Only the rider's own act is a pick: an automatic look at a pick shown on a later visit isn't another one,
    // so a one-off pick can't become a habit across midnight (as on the apps).
    const picked = actNow?.picked === true;
    const boat = answer.primary?.sailing;
    const seen: Look = {
      near,
      from: route.from,
      to: route.to,
      picked,
      guessed: !picked && choice?.guessed === true,
      boatAt: boat ? parseInstant(boat.scheduledDeparture) : null,
      est: trip.est,
      replaces: picked ? visitAuto : null,
    };
    trips = recordLook(trips, seen, now, tz());
    saveTrips(kv, trips);
    if (seen.est && travel) markEstimates(kv, travel.version);
    visitAuto = picked ? null : { near, from: route.from, to: route.to };
    look.recorded = true;
    actNow = null;
    return null;
  }

  /**
   * The polite `Now showing …` this draw owes, or null: it waits while a
   * dialog is open, and is dropped once it is no longer true. draw() writes it.
   */
  function say(route: Route | null): string | null {
    // It waits while the board is covered: by a dialog, or by Live boats.
    if (!pendingSay || document.querySelector("dialog[open]") || document.body.dataset.tab === "live") return null;
    const { from, to, text } = pendingSay;
    pendingSay = null;
    return route?.from === from && route.to === to ? text() : null;
  }

  const askCard = $("ask");
  const useAction = $("use-location", HTMLButtonElement);
  const locNote = $("loc-note");
  const movedNote = $("moved-note");
  /** A tap on the quiet action asks the browser at once; otherwise it opens the location sheet. */
  let asksAtOnce = true;
  /** The rider tapped `Use my location` this visit: only then may a line say what came of it. */
  let tapped = false;
  /** The rider chose `Closest to me` and hasn't picked a terminal since: a browser's no gets one line. */
  let closestTapped = false;

  /**
   * The web board's ask (commute-model.md, "The web board"): the card, once
   * per browser, on a first visit with no shared link; otherwise one quiet
   * `Use my location` action while the rider hasn't been asked here, or has
   * said yes and the browser hasn't a grant to show for it. After `Not now`,
   * the switch going off or the browser's no, nothing asks by itself: the
   * action reads `Turn on location` and opens the location sheet.
   * Flow: docs/flows/time-to-terminal.md#invite-the-rider-to-turn-location-on
   */
  function drawLocation() {
    const st = here.status();
    const denied = st.access === "denied" || st.refused;
    const card = here.supported && askedAt === null && !viaLink;
    // One tap from the browser's own question, or by way of the sheet.
    asksAtOnce = !denied && (askedAt === null || prefs.useLocation);
    show(askCard, card);
    // The sheet behind `Set where you're leaving from` turns location on; this is for a page with no trip yet.
    show(useAction, !card && !st.attempting && locationOff(settingsLocation) && !current(Date.now()).route);
    setText(useAction, asksAtOnce ? ui("ask.use") : tr(uiLang(), "location.title"));
    if (asksAtOnce) useAction.removeAttribute("aria-haspopup");
    else useAction.setAttribute("aria-haspopup", "dialog");
    // What came of the rider's own tap, in the fallback's words. Never on its own, never about a refusal.
    let note = "";
    // `Closest to me` can't work while the browser blocks location for the site: say so, once, in Settings' words.
    if (closestTapped && denied) note = ui("loc.off");
    else if (tapped && prefs.useLocation && !denied) {
      // Also while a terminal waits for its confirming fix: the first fix between close terminals settles nothing.
      if ((st.attempting && !here.where()) || (st.confirming && here.closest() === null)) note = ui("loc.finding");
      else if (st.failed === "noFix") note = ui("loc.noFix");
      else if (st.failed === "fix" && st.far && !here.where()) note = ui("loc.far");
    }
    setText(locNote, note);
    show(movedNote, prefs.moved !== null && !card);
    drawExactAsk();
  }

  /**
   * `Want more exact times?`, until either button answers it: with location in
   * use, once there is something the router would be asked, and only while the
   * trip starts from where the rider is.
   * Flow: docs/flows/time-to-terminal.md#ask-for-a-more-exact-time
   */
  function drawExactAsk() {
    const may = exact === null && locationInUse(settingsLocation);
    exactAsked = may && (exactAsked || here.question() !== null);
    const r = current(Date.now()).route;
    show($("exact-ask"), exactAsked && r !== null && startsHere(r));
  }

  const modesEl = $("modes");
  const modeBtns = [...modesEl.querySelectorAll<HTMLButtonElement>("button[data-mode]")];
  /**
   * The mode row between the journey line and FROM (docs/design/mode-picker.md):
   * shown with a trip on screen in a browser that has location. The pressed
   * segment is the setting FROM uses: `other` where the rider reaches FROM
   * their own way, as the journey line and footnote say. With location off,
   * walk, bike and drive are greyed (a tap opens the location sheet), and
   * `other` is pressed once FROM has a time of the rider's own. One tab stop:
   * the focused segment while focus is in the row, else the pressed one, else
   * `other`.
   */
  function drawModes(from: string | null, origin: FromEnd | null = null) {
    const place = origin?.kind === "place" ? origin : null;
    // A saved place needs no location: its minutes come from the table.
    const off = !place && locationOff(settingsLocation);
    const on =
      from !== null && origin !== null && origin.kind !== "none" && (!!place || off || locationInUse(settingsLocation));
    show(modesEl, on);
    if (!on) return;
    const setting = settingFor(from);
    const typed = (timeFor(from)?.typedMinutes ?? null) !== null;
    const chosen = place ? place.mode : off ? (typed ? "other" : null) : setting;
    const focused = modeBtns.find((b) => b === document.activeElement);
    const before = modeBtns.find((b) => b.getAttribute("aria-pressed") === "true") ?? null;
    for (const b of modeBtns) {
      const pressed = b.dataset.mode === chosen;
      const needs = off && b.dataset.mode !== "other";
      if (needs) {
        b.setAttribute("aria-disabled", "true");
        b.setAttribute("aria-haspopup", "dialog");
        b.setAttribute("aria-description", tr(uiLang(), "location.needed"));
      } else for (const a of ["aria-disabled", "aria-haspopup", "aria-description"]) b.removeAttribute(a);
      b.setAttribute("aria-pressed", String(pressed));
      b.tabIndex = (focused ? focused === b : b.dataset.mode === (chosen ?? "other")) ? 0 : -1;
    }
    moves.slideMode(before, modeBtns.find((b) => b.dataset.mode === chosen) ?? null);
  }

  /**
   * A tap on the row: Settings' own writes, saved at once (`setPrefs`), for
   * the trip's FROM only (the way of getting there is per terminal). Away
   * from a terminal the rider reaches their own way it also clears that, as
   * Settings' `Use WhenBoat's estimate` does. `Custom time` has no
   * estimate, so every tap on it opens Settings on `Time to {FROM}`. With
   * location off no way is saved: the others open the location sheet.
   */
  function chooseMode(way: GettingThere) {
    const r = current(Date.now()).route;
    if (!r) return;
    const origin = originOf(r);
    if (origin.kind === "place") {
      // Custom time brings the rider's last minutes back, and the sheet to change them.
      const own = way === "other" ? ownMinutes(tripEnds(), origin.place.id, "to", r.from) : null;
      const mode = way === "other" ? origin.end.mode : way;
      if (way !== "other" || own !== null)
        setPrefs({ ends: withFrom(storedEnds(), r.from, { ...origin.end, mode, minutes: own }) });
      if (way === "other") ends.open("from", way);
      return;
    }
    if (locationOff(settingsLocation)) {
      if (way === "other") settings.open("time");
      else locationSheet.open();
      return;
    }
    if (way !== settingFor(r.from)) setWay(r.from, way, true);
    if (way === "other") settings.open("time");
  }

  /**
   * Sets the way of getting to `from` (Settings and the mode row): its own
   * choice, never the default. The mode row (`clearsOwnTime`) away from `Custom
   * time` also clears "my own way"; Settings keeps it, since there
   * that's `Use WhenBoat's estimate`'s job (as on Apple and Android). The
   * time stays the usual time.
   */
  function setWay(from: string, way: GettingThere, clearsOwnTime: boolean) {
    const own = timeFor(from);
    const clearOwn = clearsOwnTime && way !== "other" && own?.ownTime === true;
    setPrefs({
      gettingThereAsked: true,
      terminals: terminalsWith(from, { gettingThere: way, ...(clearOwn ? { ownTime: false } : {}) }),
    });
  }

  // ---------- both ends of the trip (docs/design/arrive-by.md) ----------
  /** What is stored, with every terminal as the catalog names it now. */
  const storedEnds = () => followingEnds(prefs.ends, (id) => resolveId(id) ?? id);
  /** What the board answers for: what is stored, and what the open `Arrive by` sheet has set. */
  const tripEnds = (): Ends => ({ ...storedEnds(), ...ends.draft() });
  /** Whether the table holds the gates at `terminal` that the boats between it and `other` use. */
  const tableApplies = (terminal: string, other: string) =>
    locationApplies(terms.get(terminal) ?? ref(terminal), terms.get(other) ?? ref(other));
  const endContext = (route: Route): EndContext => ({
    table: travel,
    applies: (terminal) => tableApplies(terminal, terminal === route.from ? route.to : route.from),
    pace: prefs.pace,
    // The rider's own parking never comes from a terminal's typed time: the table's applies.
    parking: () => null,
  });

  /** Nobody knows the time to `from` (leave-time.md "No time to the terminal"). */
  const isUntimed = (from: string) =>
    untimed({
      canLocate: here.supported,
      locationOn: !locationOff(settingsLocation),
      source: usualFor(from, Date.now()).source,
    });

  /** Where the rider leaves from for a trip out of `from`: a place, where they are, their own minutes, or nothing. */
  const originOf = ({ from, to }: Route): FromEnd => {
    const usual = usualFor(from, Date.now());
    // Custom time chosen and nothing typed yet stands on the default, as it does in Settings.
    const standIn = usual.source === "default" && !isUntimed(from) ? usual.minutes : null;
    return fromEnd(
      tripEnds(),
      from,
      {
        here: here.supported && !locationOff(settingsLocation) && settingFor(from) !== "other",
        typed: timeFor(from)?.typedMinutes ?? standIn,
        learned: usual.source === "learned" ? usual.minutes : null,
      },
      endContext({ from, to }),
    );
  };

  /** Whether the answer for a trip starts from where the rider is. */
  const startsHere = (route: Route) => originOf(route).kind === "here";

  /** `otherWays`' window for a place: its longest way there and the buffer. */
  function slowestFrom(origin: FromEnd, route: Route): number | null {
    if (origin.kind !== "place") return null;
    const most = slowestEnd(tripEnds(), origin.end, route.from, endContext(route));
    return most === null ? null : most + prefs.bufferMinutes;
  }

  /** The way of getting to `from` on the trip on screen, as the mode row shows it. */
  const wayTo = (from: string): string => placeWay(from) ?? settingFor(from);

  /** The way of getting to `from` from the saved place the trip on screen starts at, or null. */
  function placeWay(from: string): GettingThere | null {
    const r = current(Date.now()).route;
    const origin = r?.from === from ? originOf(r) : null;
    return origin?.kind === "place" ? origin.mode : null;
  }

  /** Whether the rider drives to `from` on the trip on screen, so its parking shows. */
  const drivesTo = (from: string): boolean =>
    drivesToLot({ place: placeWay(from), terminal: timeFor(from) ?? null, gettingThere: prefs.gettingThere });

  /** The usual time to `from` and the buffer, with nothing from where the rider is. */
  const usualPlan = (from: string): Plan =>
    commutePlan({
      from,
      usual: usualFor(from, Date.now()),
      pace: prefs.pace,
      bufferMinutes: prefs.bufferMinutes,
      accessTo: "terminal",
      line: planLine(from),
      mode: "none",
      near: false,
      held: null,
      hereBand: null,
      beyondWalkDrive: null,
      atTerminal: null,
      drives: drivesFrom(from),
    });

  /** The plan for a rider who leaves from a place they set: its minutes and the buffer, and nothing from a fix. */
  const placePlan = (origin: Extract<FromEnd, { kind: "place" }>, plan: Plan): Plan => ({
    accessMinutes: origin.minutes ?? 0,
    marginMinutes: prefs.bufferMinutes,
    placeLabel: origin.place.name || null,
    origin: true,
    mode: origin.mode,
    accessTo: "terminal",
    ...(plan.line && { line: plan.line }),
  });

  /** `12 min walk to the ferry`, for an end the journey line has no words for; null when nobody knows the minutes. */
  function fromWords(origin: FromEnd): string | null {
    if (origin.kind === "minutes" || origin.kind === "usual") return endTime("to", "other", origin.minutes);
    if (origin.kind !== "place") return null;
    return origin.minutes === null ? tr(uiLang(), "ends.setMinutes") : endTime("to", origin.mode, origin.minutes);
  }

  /** The line under the FROM end when the journey line has nothing to say, with the same dots into FROM. */
  function drawFromTime(text: string) {
    const youEl = $("you");
    const el = $("you-text");
    if (el.dataset.text !== text) {
      el.replaceChildren(text);
      el.dataset.text = text;
    }
    youEl.classList.remove("legless", "finding");
    youEl.classList.add("fixed");
    show(youEl, true);
    setText($("you-heard"), text);
    fromSel.setAttribute("aria-describedby", "you-heard");
    drawDirections(dirFrom);
  }

  /** Better minutes for the places on screen: the board draws again when they come. */
  function askRouter(route: Route, origin: FromEnd, goingTo: ToEnd) {
    for (const q of openQuestions(route, origin, goingTo))
      void router.ask(q).then((routes) => {
        if (routes) setPrefs({ ends: withRoutes(storedEnds(), q, routes) });
      });
  }

  const ends = createEnds({
    router,
    ends: tripEnds,
    stored: storedEnds,
    save: (next) => {
      setPrefs({ ends: next });
    },
    saveTime: (next) => {
      browsed = null;
      setPrefs({ ends: next });
    },
    redraw: render,
    ctx: endContext,
    table: loadTravel,
    clock,
    now: () => Date.now(),
    firstTime: (afterMinutes) => shownInputs && firstTime({ ...shownInputs, now: Date.now(), afterMinutes }),
    instead: (arriveBy) => shownInputs && useInstead({ ...shownInputs, now: Date.now(), arriveBy }),
    location: { supported: here.supported, on: () => !locationOff(settingsLocation) },
    useHere: () => {
      const r = current(Date.now()).route;
      // Their own time gives way to where they are.
      if (r && settingFor(r.from) === "other")
        setWay(r.from, prefs.gettingThere === "other" ? "walk" : prefs.gettingThere, true);
      if (locationOff(settingsLocation)) {
        const st = here.status();
        // The browser won't ask again for this site: the location sheet says how to allow it.
        if (st.access === "denied" || st.refused) locationSheet.open();
        else useLocationTap();
      }
    },
    way: settingFor,
    setWay: (terminal, way) => {
      setWay(terminal, way, true);
    },
    setMinutes: (terminal, minutes) => {
      const time = {
        typedMinutes: minutes,
        ...(locationOff(settingsLocation) ? {} : { gettingThere: "other" as const }),
      };
      setPrefs({ terminals: terminalsWith(terminal, time) });
    },
  });

  /**
   * The journey line above FROM (docs/domain/commute-model.md "The journey
   * line"; docs/platforms/web.md): the engine's `youLine` from the fix the
   * leave time used (`trip.journey`), the answer's own basis and
   * at-the-terminal test, and the browser's region for the units. The
   * words, the dot and the leg are `aria-hidden` (the directions link that
   * ends the line is not: drawDirections); a screen reader hears the
   * engine's spoken form on the FROM picker (`aria-describedby`). No line:
   * today's route exactly. The distance lives only in this element's text.
   */
  function drawJourney(o: { trip: TripHere; answer: Answer; from: TerminalRef; settingFor: string } | null) {
    const shown = o?.answer.travelBasis
      ? youLine(
          {
            location: o.trip.journey.location,
            atFrom: o.trip.plan.commute?.atFrom === true || o.answer.atTerminal === true,
            atTo: o.trip.journey.atTo,
            crowMm: o.trip.journey.crowMm,
            units,
            basis: o.answer.travelBasis,
            ownWay: o.settingFor === "other",
            hereBand: o.trip.journey.hereBand,
            // The browser gives one position per request, so none is an early one.
            early: false,
            accessTo: "terminal",
            from: o.from.name,
          },
          uiLang(),
        ).line
      : null;
    const youEl = $("you");
    const text = $("you-text");
    // The engine's line as it is, laid out in its ` · ` parts so a wrap falls
    // only between them; each part after the first carries its ` · ` in front
    // (board.css clips the one that starts a wrapped line, so no line ends in `·`).
    const parts = shown ? shown.text.split(" · ") : [];
    if (text.dataset.text !== (shown?.text ?? "")) {
      text.replaceChildren(
        h(
          "span",
          { class: "you-flow" },
          ...parts.map((p, i) =>
            i === 0
              ? h("span", { class: "you-part you-who" }, h("span", { "aria-hidden": "true" }, p))
              : h(
                  "span",
                  { class: "you-part" },
                  h("span", { "aria-hidden": "true" }, h("span", { class: "you-sep" }, " · "), p),
                ),
          ),
        ),
      );
      text.dataset.text = shown?.text ?? "";
    }
    youEl.classList.toggle("legless", shown !== null && shown.leg === null);
    youEl.classList.toggle("finding", shown?.distance === "");
    show(youEl, shown !== null);
    setText($("you-heard"), shown?.spoken ?? "");
    if (shown) fromSel.setAttribute("aria-describedby", "you-heard");
    else fromSel.removeAttribute("aria-describedby");
  }

  /**
   * The journey line, then the directions link after it (or after the FROM
   * name). A link that had the focus keeps it when the redraw moves it.
   */
  function drawYou(journey: Parameters<typeof drawJourney>[0], from: string | null) {
    const focused = document.activeElement === dirLink;
    drawJourney(journey);
    dirHidden =
      journey !== null &&
      directionsHidden(journey.settingFor, journey.trip.journey.location, journey.trip.journey.hereBand);
    drawDirections(from);
    if (focused && !dirLink.hidden && document.activeElement !== dirLink) dirLink.focus({ preventScroll: true });
  }

  /**
   * Directions to the FROM terminal (docs/design/directions.md, "Web board"):
   * the engine's link to the terminal's access point in the travel table, in
   * the way of getting to FROM the mode row shows (`wayTo`: a saved place's
   * way, else the terminal's own, else the default; `other`, so transit,
   * where the rider reaches it their own way), for the app Settings names (else Apple
   * Maps on Apple devices and Google Maps elsewhere, from the user agent,
   * read here and never sent). At the right end of the journey line while
   * it shows, else after the FROM name. The table is fetched once per page
   * load, when the first FROM name is drawn, whether or not location is on;
   * until it arrives, or if it fails, or for a terminal it doesn't hold,
   * there is no link and nothing says why. The click is the browser's own:
   * a new tab, no opener, no Referer.
   */
  function drawDirections(from: string | null) {
    dirFrom = from;
    if (from && !travel && !dirAsked) {
      dirAsked = true;
      void loadTravel().then((t) => {
        if (t) drawDirections(dirFrom);
      });
    }
    const target =
      from && !dirHidden
        ? directionsTarget({
            table: travel,
            from,
            name: ref(from).name,
            gettingThere: wayTo(from),
            saved: prefs.directionsApp,
            userAgent: navigator.userAgent,
            lang: uiLang(),
          })
        : null;
    // On the journey line; after the FROM name when that line is a place's or the rider's own minutes.
    const you = $("you");
    const home = you.hidden || you.classList.contains("fixed") ? fromValue : you;
    if (dirLink.parentElement !== home) home.append(dirLink);
    show(dirLink, target !== null);
    if (!target) {
      dirLink.removeAttribute("href");
      return;
    }
    dirLink.href = target.href;
    dirLink.target = target.target;
    dirLink.rel = target.rel;
    dirLink.dataset.app = target.app;
    dirLink.setAttribute("aria-label", target.label);
    setText($("directions-hint"), target.hint);
  }

  /**
   * `Not your trip? Tap to change.` under a trip the board picked itself
   * (trips.ts `hintShows`). A visit it shows on is counted once, at that
   * moment: a visit with no automatic trip writes nothing.
   */
  function drawHint(route: Route | null, choice: TripChoice | null) {
    // A visit already counted keeps it to its end, even when that count reached the limit.
    const counted = hintVisit === showSeq;
    const on =
      route !== null &&
      !(here.supported && askedAt === null && !viaLink) &&
      hintShows({
        source: choice?.source ?? null,
        memory: trips,
        hint: counted ? { ...hint, visits: hint.visits - 1 } : hint,
      });
    show($("trip-hint"), on);
    if (on && !counted) {
      hintVisit = showSeq;
      hint = { ...hint, visits: hint.visits + 1 };
      saveHint(kv, hint);
    }
  }

  /** `Use my location`, from the card, the quiet action or `Closest to me`: the one tap that may raise the browser's prompt. */
  function useLocationTap() {
    const now = Date.now();
    tapped = true;
    if (askedAt === null) {
      askedAt = now;
      saveAsked(kv, now);
    }
    if (!prefs.useLocation) {
      prefs = { ...prefs, useLocation: true };
      savePrefs(kv, prefs);
    }
    // Synchronously inside the tap: the browser may ask only now.
    here.toggle(true);
    render();
  }

  // ---------- dialogs ----------
  const sheet = createReminderSheet({
    board: boardFor,
    // The plan as the board drew it for the trip on screen; for any other pair, its usual time and the buffer.
    plan: (f, t) => (shownTrip?.from === f && shownTrip.to === t ? shownTrip.plan : usualPlan(f)),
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
      // An alert the rider sets on the trip on screen is a look that counts as a pick.
      // Never the default pair shown before any trip is known (`current`'s null choice): nobody chose it.
      const { route: r, choice } = current(Date.now());
      if (choice && r?.from === a.from.id && r.to === a.to.id) actNow = { picked: true };
      render();
    },
    cancel: () => {
      setAlert(null);
      render();
    },
    horn,
  });

  /**
   * Every terminal's own record with `id`'s changed by `change` (none when it
   * holds nothing), for Settings and the mode row. A migrated drive keeps its
   * boarding line when the rider picks another time (as on Android), and a
   * way of getting there stays when the time changes, and the other way round.
   */
  function terminalsWith(id: string, change: Partial<TerminalTime>): Prefs["terminals"] {
    const had = terminalTimes()[id];
    const next: TerminalTime = {
      typedMinutes: had?.typedMinutes ?? null,
      ownTime: had?.ownTime === true,
      ...(had?.drove ? { drove: true } : {}),
      ...(had?.gettingThere ? { gettingThere: had.gettingThere } : {}),
      ...change,
    };
    const clear = next.typedMinutes === null && !next.ownTime && next.gettingThere === undefined;
    return Object.fromEntries([
      ...Object.entries(terminalTimes()).filter(([t]) => t !== id),
      ...(clear ? [] : [[id, next] as const]),
    ]);
  }

  /** Saved at once, as every control in Settings is; the board follows. The trip on screen stays (`current`). */
  function setPrefs(patch: Partial<Prefs>) {
    prefs = { ...prefs, ...patch };
    savePrefs(kv, prefs);
    foot.refresh();
    render();
    selectTab.redraw();
  }
  const shortName = (id: string) => {
    const now = resolveId(id) ?? id;
    return terms.get(now)?.shortName ?? former(id)?.shortName ?? id;
  };
  /** The full name, as the apps' remembered-trip list prints it (commute-model.md, Trip memory). */
  const fullName = (id: string) => {
    const now = resolveId(id) ?? id;
    return terms.get(now)?.name ?? former(id)?.name ?? id;
  };

  /** A new language: the static words, the title and every drawn word follow at once, without a reload. */
  function applyLanguage() {
    setUiLang(resolveLang(langChoice, browserLanguages()));
    applyStatic();
    lastHeadline = "";
    render();
    selectTab.redraw();
  }
  addEventListener("languagechange", () => {
    if (langChoice === "auto") applyLanguage();
  });

  /** The in-memory location session, as Settings and the mode row read it. */
  const settingsLocation: SettingsDeps["location"] = {
    supported: here.supported,
    // The switch reads on only with the rider's wish, the ask answered here and no refusal from the browser.
    on: () => prefs.useLocation && askedAt !== null,
    // The switch acts at once: on asks inside this tap; off forgets what is in memory at once (the trip memory stays).
    toggle: (on) => {
      if (on) {
        useLocationTap();
        return;
      }
      tapped = false;
      here.toggle(false);
      dropAnswers();
      prefs = { ...prefs, useLocation: false };
      savePrefs(kv, prefs);
      tapSeq++;
      render();
    },
    useMyLocation: useLocationTap,
    status: () => here.status(),
    granted: () => here.granted(),
    exact: () => exact === true,
    setExact,
  };

  const settings = createSettings({
    prefs: () => prefs,
    language: {
      choice: () => langChoice,
      set: (choice) => {
        langChoice = choice;
        saveLangChoice(kv, choice);
        applyLanguage();
      },
    },
    set: setPrefs,
    reset: () => {
      here.clear();
      resetPrefs(kv);
      location.replace(location.pathname);
    },
    systemClock: sysClock,
    gpc,
    userAgent: navigator.userAgent,
    // The timetable that answers today (the bundled one's, when that's all there
    // is), never a newer version the manifest names whose day files didn't arrive.
    timetable: () => timetableAbout(scheduleInUse(cacheView(), localDate(Date.now(), tz())), uiLang()),
    // The terminal on screen, for `Time to the terminal`: one row, named by it.
    terminal: () => {
      const r = current(Date.now()).route;
      const t = r && terms.get(r.from);
      if (!t) return null;
      const own = timeFor(t.id);
      return {
        id: t.id,
        name: t.name,
        minutes: own?.typedMinutes ?? PACE.defaultMinutes,
        set: (own?.typedMinutes ?? null) !== null,
        ownTime: own?.ownTime === true,
        way: gettingThereFor({ ...prefs, terminals: terminalTimes() }, t.id),
      };
    },
    // Settings keeps "my own way" (that's `Use WhenBoat's estimate`); only the mode row clears it.
    setWay: (id, way) => {
      setWay(id, way, false);
    },
    name: shortName,
    setTerminal: (id, time) => {
      setPrefs({ terminals: terminalsWith(id, time) });
    },
    // What a pace does to the estimate in hand (the engine's words), or null with none.
    paceEffect: (pace) => {
      const band = shownTrip?.trip.est;
      return band ? paceEffect({ hiMinutes: band.hi, floorMinutes: band.floor }, pace, uiLang()) : null;
    },
    memory: () => {
      const ck = clock();
      const today = localDate(Date.now(), tz());
      const days = new Map<string, ReturnType<typeof entryWords>[]>();
      // The newest day first, and within a day the latest look first.
      for (const e of [...trips].sort((a, b) => (a.date === b.date ? b.lastAt - a.lastAt : a.date < b.date ? 1 : -1))) {
        const list = days.get(e.date) ?? [];
        list.push(entryWords(e, fullName, tz(), ck, uiLang()));
        days.set(e.date, list);
      }
      return {
        pick: pick ? pickWords(pick, fullName, tz(), ck, uiLang()) : null,
        days: [...days].map(([date, entries]) => ({ heading: dayHeading(date, today, tz(), uiLang()), entries })),
      };
    },
    forget: () => {
      trips = forgetTrips();
      pick = null;
      visitAuto = null;
      forgetDevice(kv);
      dropAnswers();
      tapSeq++;
      render();
    },
    location: settingsLocation,
  });

  const locationSheet = createLocationSheet({
    blocked: () => here.status().access === "denied" || here.status().refused,
    off: () => locationOff(settingsLocation),
    use: useLocationTap,
    custom: () => {
      settings.open("time");
    },
  });

  // ---------- events ----------
  function onPick(which: "from" | "to") {
    const { route } = current(Date.now());
    if (which === "from" && fromSel.value === CLOSEST) {
      // Back to automatic; with location not in use, this tap is the one that asks.
      pickRoute(null);
      closestTapped = true;
      const st = here.status();
      if (st.access === "denied" || st.refused) {
        // The browser has said no for this site: no fix can come, so nothing is asked and the wish
        // isn't stored; the one line under the route says where location is off.
        render();
        return;
      }
      if (here.granted()) {
        here.useMyLocation();
        render();
      } else useLocationTap();
      return;
    }
    let from = fromSel.value;
    let to = toSel.value;
    if (route && from === to) {
      if (which === "from") to = route.from;
      else from = route.to;
    }
    // A new FROM with no boat to the old TO: the engine's likely destination from there.
    const fromT = terms.get(from);
    if (which === "from" && fromT && to && !destinationsOf(fromT).includes(to)) to = "";
    if (from && to && from !== to) pickRoute({ from, to });
    else if (which === "from" && fromT) {
      const now = Date.now();
      const likely = defaultDestination(catalog(), tripBoards(now), from, now, tz());
      if (likely) pickRoute({ from, to: likely });
    }
    render();
  }
  fromSel.addEventListener("change", () => {
    onPick("from");
  });
  toSel.addEventListener("change", () => {
    onPick("to");
  });

  flipBtn.addEventListener("click", () => {
    const { route } = current(Date.now());
    if (route) pickRoute({ from: route.to, to: route.from });
    render();
    moves.flip();
  });

  // The ask: either button records that this browser was asked, and focus goes to the route.
  $("ask-use").addEventListener("click", () => {
    useLocationTap();
    fromSel.focus();
  });
  $("ask-not-now").addEventListener("click", () => {
    askedAt = Date.now();
    saveAsked(kv, askedAt);
    // A restored wish with no grant: `Not now` turns it off, so the switch and the stored wish agree.
    if (prefs.useLocation) {
      prefs = { ...prefs, useLocation: false };
      savePrefs(kv, prefs);
    }
    render();
    fromSel.focus();
  });
  for (const [id, on] of [
    ["exact-yes", true],
    ["exact-no", false],
  ] as const)
    $(id).addEventListener("click", () => {
      setExact(on);
      fromSel.focus();
    });
  useAction.addEventListener("click", () => {
    if (!asksAtOnce) {
      locationSheet.open();
      return;
    }
    useLocationTap();
    fromSel.focus();
  });
  modesEl.addEventListener("click", (e) => {
    const way = (e.target as HTMLElement).closest<HTMLButtonElement>("button[data-mode]")?.dataset.mode;
    const g = GETTING_THERE.find((x) => x.id === way);
    if (g) chooseMode(g.id);
  });
  // A toolbar: Left/Right (and Home/End) move focus along the row, in the
  // layout's direction, and never choose; Enter or Space (the button's own) chooses.
  modesEl.addEventListener("keydown", (e) => {
    const i = modeBtns.findIndex((b) => b === document.activeElement);
    if (i < 0) return;
    const back = getComputedStyle(modesEl).direction === "rtl" ? "ArrowRight" : "ArrowLeft";
    const last = modeBtns.length - 1;
    const to =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? last
          : e.key === back
            ? Math.max(0, i - 1)
            : e.key === "ArrowLeft" || e.key === "ArrowRight"
              ? Math.min(last, i + 1)
              : null;
    if (to === null) return;
    e.preventDefault();
    for (const b of modeBtns) b.tabIndex = -1;
    const target = modeBtns[to];
    if (!target) return;
    target.tabIndex = 0;
    target.focus();
  });
  $("moved-open").addEventListener("click", () => {
    settings.open("moved");
  });
  // Opening the timetable is the rider acting on the trip: the look is recorded at once.
  // On a phone it lands with the next boat in the middle of the window, not
  // on today's boats that have gone (tt-scroll.ts `reveal`).
  $("more").addEventListener("click", (e) => {
    actNow ??= { picked: false };
    render();
    if (ttScroll.reveal($("timetable"))) e.preventDefault();
  });
  // A dialog closing may let the held announcement through.
  for (const d of document.querySelectorAll("dialog"))
    d.addEventListener("close", () => {
      render();
    });

  /** Tapped in the rows or the timetable: the panel answers for that boat (`null`: the next one again). */
  const showSailing = (id: string | null) => {
    const r = current(Date.now()).route;
    if (id === null) released = alert?.key ?? null;
    // The boat already there stays, and is no pick of its own.
    if (id === null || id !== panelBoat) browsed = r && id ? { route: `${r.from}|${r.to}`, id } : null;
    render();
    // On a phone the timetable is under the answer: bring the panel back into view.
    const panel = $("answer");
    if (panel.getBoundingClientRect().top < 0)
      panel.scrollIntoView({
        block: "start",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      });
  };
  $("panel-boat").addEventListener("click", () => {
    if (shownBoat) selectTab.find(shownBoat);
  });
  $("back-to-next").addEventListener("click", () => {
    showSailing(null);
    // The link is gone: keep the keyboard in the panel, or at the terminal (no reminder there) on the first row.
    const remind = $("remind-answer");
    (remind.hidden ? $("rows").querySelector("button") : remind)?.focus({ preventScroll: true });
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
  // The whole row is the tap target: a sailing's row
  // group (its times, its words and its connection line). A
  // click on the row's button is the button's own; a click anywhere else on
  // the row is passed to it. Not a button stretched over the row with
  // ::after: WebKit doesn't position against a table row group, so the
  // stretch covered the page (board.css, "The row's button").
  const rowButton = (target: Element, list: HTMLElement): HTMLElement | null => {
    const own = target.closest<HTMLElement>("button, a, input, select, textarea, label, [tabindex]");
    // In the two-column layout the timetable list is itself focusable (tt-scroll.ts), so not the list.
    if (own && own !== list && list.contains(own)) return own.matches(".row-btn") ? own : null;
    // Selecting a row's words isn't a tap.
    if (getSelection()?.isCollapsed === false) return null;
    const group = target.closest("tbody");
    return group && list.contains(group) ? group.querySelector<HTMLElement>(".row-btn") : null;
  };
  // The ring around a row is the keyboard's. Where a tap focuses the row's
  // button (WebKit on Linux, Chromium), the redraw hands the focus to the
  // row's new button, and in WebKit that focus matches :focus-visible, so the
  // ring would stay after a tap. The last input says whose focus it is (board.css).
  const root = document.documentElement;
  document.addEventListener("pointerdown", () => (root.dataset.input = "pointer"), { capture: true, passive: true });
  document.addEventListener("keydown", () => (root.dataset.input = "key"), { capture: true });
  for (const id of ["rows", "tt-days"]) {
    const list = $(id);
    list.addEventListener("click", (e) => {
      const btn = e.target instanceof Element ? rowButton(e.target, list) : null;
      if (btn?.dataset.sailing) showSailing(btn.dataset.sailing);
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

  // A banner: ✕ dismisses; `Details` follows its link; anything else
  // (the header, `N other notices`, the banner itself) opens the list.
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
      setText(status, ui("foot.copied"));
    } catch {
      setText(status, url);
    }
  }
  $("share").addEventListener("click", () => {
    void share();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      // Back after a while, the first thing to see is the next boat.
      if (hiddenAt !== null && Date.now() - hiddenAt >= BROWSE_AWAY_MS) browsed = null;
      hiddenAt = null;
      // Behind Live boats the board isn't seen: no visit, only a render for alert deadlines.
      if (document.body.dataset.tab === "live") render();
      else showAgain();
      void syncAdvisories(); // if the last attempt was a minute or more ago
    } else {
      hiddenAt = Date.now();
      clearTimeout(pollTimer);
      clearTimeout(advTimer);
      boats.stop();
      parking.stop();
      busy.stop();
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
    showSeq++;
    visitAuto = null;
    announced = false;
    here.shown();
    startFirstFrame();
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
    if (e.key === PREFS_KEY || e.key === ASKED_KEY) {
      prefs = prefsFromOtherTab(kv, prefs);
      askedAt = loadAsked(kv);
      // Switched off (or Reset) in another tab: drop everything here too.
      if (!prefs.useLocation || askedAt === null) here.clear();
    } else if (e.key === EXACT_KEY || e.key === WAYS_KEY) {
      // Deleted in another tab.
      if (e.newValue === null) deletions++;
      exact = loadExact(kv);
      answers = exact ? loadAnswers(kv, Date.now()) : [];
    } else if (e.key === TRIPS_KEY) trips = loadTrips(kv);
    else if (e.key === PICK_KEY) pick = loadPick(kv);
    else if (e.key === HINT_KEY) hint = loadHint(kv);
    else if (e.key === "wb:alert") alert = loadAlert(kv);
    else if (e.key === LANG_KEY || (e.key === null && langChoice !== "auto")) {
      // Another tab picked a language (or Reset cleared it): this one follows.
      langChoice = readLangChoice(kv);
      setUiLang(resolveLang(langChoice, browserLanguages()));
      applyStatic();
      lastHeadline = "";
      selectTab.redraw();
    } else if (e.key !== DISMISSED_KEY && e.key !== ALERTS_CACHE_KEY) return;
    // Another tab's change is never a location trigger: this tab takes no fix
    // for it (the next show, tap or route change made here does).
    here.quiet();
    render();
    selectTab.redraw();
  });

  // A shared link, or a plain `?from&to`, is a pick.
  {
    const link = parseShareParams(location.search, (id) => resolveId(id) !== null);
    const linked = resolvedPair(link);
    if (linked) {
      viaLink = true;
      pickRoute(linked);
    }
    const boat = parseBoatLink(location.href, [location.origin]);
    if (boat) selectTab.openLink(boat);
  }

  here.start();
  startFirstFrame();
  render();
  void sync();
  void syncAdvisories(true);
}

/**
 * The region of the browser's language (`en-GB` → `GB`; a bare `de` is
 * filled in by `Intl.Locale#maximize`, → `DE`), or null when it can't be
 * read: journey.ts `distanceUnits` reads null as miles.
 */
function browserRegion(): string | null {
  try {
    return new Intl.Locale(navigator.language).maximize().region ?? null;
  } catch {
    return null;
  }
}
