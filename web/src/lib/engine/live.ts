// The Live Activity's content (docs/domain/live-activity.md, "The engine:
// liveContent"). Pure: (board, follow, now, settings, alert?, here?, memory?)
// → { status, content, follow, memory }. No I/O, no clock. One content object
// for both layers: the countdown with no location, and a trip the rider
// started with On my way, with or without location. Pinned by
// service/fixtures/live/cases.json; Swift (`LiveContent.make`) and Kotlin
// (`liveContent`) implement the same rules. `countdownAlert` picks whose
// countdown shows when several leave alerts are set (live/holder.json).
// Not called by the app: the web has no Live Activity. The fixtures are checked against this first.

import { evaluate, type Evaluated, FRESH_ESTIMATE_SECONDS } from "./answer";
import {
  afterGate,
  type Lang,
  nounOf,
  type Noun,
  said as saidIn,
  sentences,
  tr,
  vehicle,
  type VehicleForm,
} from "./i18n";
import { routeLine } from "./labels";
import { pacedMinutes } from "./pace";
import { alertLeaveBy } from "./reminder";
import {
  addDays,
  clockTime,
  dayLabel,
  dayTime,
  dayVehicle,
  fullTime,
  localDate,
  parseInstant,
  zonedInstant,
  zoneName,
} from "./time";
import { boardingLeadMinutes, trackWindowMinutes } from "./track";
import {
  bandUsable,
  HERE_HORIZON_MINUTES,
  LAST_BOAT_SLACK_MINUTES,
  type OffReason,
  TRAVEL_LIMITS,
  type TravelMode,
} from "./travel";
import type { Clock, DepartureBoard, Sailing } from "./types";

/** Pinned by live/cases.json `constants`. */
export const LIVE = {
  /** Last call is this long before the rider's own minutes would only just reach the boat. */
  lastCallMinutes: 1,
  /** The day's last boat needs the reach to miss it by more than this before it says "can't". */
  lastBoatSlackMinutes: LAST_BOAT_SLACK_MINUTES,
  /** A "can't" needs a second precise fix at least this much newer than the first. */
  cannotSpacingSeconds: 20,
  /** Location stops this long after On my way. Inclusive. */
  tripCapMinutes: 90,
  /** On my way is offered only for a boat departing within this many minutes. */
  hereHorizonMinutes: HERE_HORIZON_MINUTES,
  /** `That sailing is no longer in the timetable` is dismissed this long after it shows. */
  goneDismissMinutes: 10,
  estimateFreshSeconds: FRESH_ESTIMATE_SECONDS,
  maxAgeSeconds: {
    walk: TRAVEL_LIMITS.walk.maxAgeSeconds,
    drive: TRAVEL_LIMITS.drive.maxAgeSeconds,
    bike: TRAVEL_LIMITS.bike.maxAgeSeconds,
  },
} as const;

const MINUTE = 60_000;

// ─── Inputs ───

export type LiveVariant = "whenboat" | "woodstock";
export type RollReason = "lastCall" | "cannot" | "cancelled";
export type TripStopped = "arrived" | "lastBoat" | "cap";

export interface LiveSettings {
  plan: { accessMinutes: number; marginMinutes: number; mode: string };
  /** A step id of pace/cases.json `paces`: it scales the band's upper bound, never its reach. */
  pace: string;
  variant: LiveVariant;
  noun: string;
  deviceZone: string;
  clock: Clock;
  /** The language of every line (docs/localization.md); `en` when absent. */
  lang?: Lang;
}

export interface LiveRoll {
  from: string;
  to: string;
  reason: RollReason;
}

/** What the caller keeps with the activity and passes back each call. Instants are epoch ms. */
export interface LiveFollow {
  /** The boat the rider picked; never changes (except a re-key). */
  picked: string;
  /** The boat followed now. */
  sailingId: string;
  /** Every boat named so far: its timetable departure, and the earliest leave-by shown for it. */
  boats: Record<string, { scheduledDeparture: number; floor: number | null }>;
  /** Latched, in order. */
  rolls: LiveRoll[];
  /** The trip's one alert was sent. */
  alerted: boolean;
  trip: { startedAt: number; located: boolean; stopped: TripStopped | null } | null;
}

/** The armed alert, for the floor. */
export interface LiveAlert {
  sailingId: string;
  fireAt: number;
  /** How long before the leave time the alert sounds; absent: 0. */
  leadMinutes?: number;
  accessMinutes: number;
  marginMinutes: number;
}

/** travelBand's minutes plus `floorMinutes`, `precise` and `agrees`. */
export interface LiveBand {
  loMinutes: number;
  hiMinutes: number;
  reachMinutes: number;
  floorMinutes: number;
  observedAt: number;
  confident: boolean;
  precise: boolean;
  agrees: boolean;
}

/** travel-time.md's in-memory location state without the hold; a trip with location only. */
export interface LiveHere {
  mode: TravelMode;
  status: "pending" | "off" | "band";
  offReason: OffReason | null;
  band: LiveBand | null;
  other: LiveBand | null;
  demo: { table: boolean; location: boolean };
}

/** Process memory only; never in the activity's content. */
export interface LiveMemory {
  cannotSeen: { sailingId: string; observedAt: number } | null;
}

// ─── Output ───

/** An engine string in the settings' clock. A timed line is its lead before an OS timer; `plain` is its form where no in-line timer can be drawn. */
export interface LiveLine {
  text: string;
  spoken: string;
  timer?: { target: number };
  plain?: LiveLine;
}

export type LivePhase = "leave" | "leaveNow" | "pastLastCall" | "onTheWay" | "atTerminal" | "departing" | "ended";
export type LiveClaim = "none" | "onTrack" | "close" | "cannot" | "arrived";
export type LiveGlyph = "mark" | "buoy" | "dock";

export interface LiveFallback {
  layer: "countdown" | "trip";
  phase: LivePhase;
  claim: LiveClaim;
  sailingId: string;
  ferry: LiveLine;
  route: LiveLine;
  big: { headline: LiveLine } | { lead: LiveLine; target: number };
  arrival: { line: LiveLine; at: number } | null;
  lines: [LiveLine | null, LiveLine | null];
  boarding: LiveLine | null;
  compact: { glyph: LiveGlyph; timer: { start: number; target: number } | null; text: LiveLine | null } | null;
  short: LiveLine | null;
  tags: LiveLine[];
  offers: { onMyWay: boolean };
  spoken: string;
  leaveBy: number;
  lastCall: number;
  boardingFrom: number | null;
  beThereBy: number;
  departure: number;
  endAt: number;
  arrivalAt: number | null;
  progress: { start: number; end: number; marks: { kind: "leaveBy" | "beThereBy" | "next"; at: number }[] } | null;
  staleAt: number | null;
  nextChangeAt: number | null;
  dismissAt: number | null;
}

export interface LiveContent extends LiveFallback {
  fallback: LiveFallback | null;
  alert: { title: string; body: string } | null;
  stopLocation: boolean;
}

export interface LiveResult {
  /** keep: leave the activity as it is (content null). end: with content, end with it; with null, end at once. */
  status: "show" | "keep" | "end";
  content: LiveContent | null;
  follow: LiveFollow;
  memory: LiveMemory;
}

// ─── Whose countdown ───

/** An armed leave alert, as `countdownAlert` reads it. Instants are epoch ms. */
export interface CountdownAlert {
  key: string;
  leaveBy: number;
  /** When the alert sounds. */
  fireAt: number;
  /** Its own boat's departure, never one the countdown rolled on to. */
  departure: number;
}

/**
 * The key of the leave alert whose countdown may show, or null
 * (live-activity.md "One countdown at a time", pinned by
 * service/fixtures/live/holder.json). `showing` is the alert whose countdown
 * is up; `busyUntil` is the departure of the boat the rider's own countdown
 * is for, and while it is ahead no alert's shows. Then the soonest leave-by
 * wins, among the alerts still to sound and the one that is showing until its
 * boat leaves.
 * Flow: docs/flows/live-countdown.md#pick-one-alerts-countdown
 */
export function countdownAlert(
  alerts: readonly CountdownAlert[],
  showing: string | null,
  busyUntil: number | null,
  now: number,
): string | null {
  if (busyUntil !== null && busyUntil > now) return null;
  const sooner = (a: CountdownAlert, b: CountdownAlert) =>
    a.leaveBy - b.leaveBy || a.departure - b.departure || (a.key < b.key ? -1 : 1);
  const turns = alerts.filter((a) => a.fireAt > now || (a.key === showing && a.departure > now)).sort(sooner);
  return turns[0]?.key ?? null;
}

// ─── The followed boat's instants ───

interface Boat {
  sailing: Sailing;
  id: string;
  e: Evaluated;
  scheduled: number;
  usable: boolean;
  leaveBy: number;
  /** P: the departure the activity plans for. */
  departure: number;
  lastCall: number;
  boardingFrom: number | null;
  beThereBy: number;
  endAt: number;
  arrivalAt: number | null;
  /** A fresh later estimate: the timetable arrival would be early, and there is no boarding claim. */
  later: boolean;
  /** When that estimate stops being fresh. */
  laterExpiry: number | null;
}

const serviceDateOf = (sailingId: string) => sailingId.split(":")[1] ?? "";
const minOf = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.min(a, b));

interface Shown {
  content: LiveContent;
  status: "show" | "end";
}

class Live {
  readonly tz: string;
  readonly today: string;
  readonly T: number;
  readonly M: number;
  readonly n: string;
  /** The vehicle the phrases are built on (`ferry`, Woodstock's `shuttle`). */
  readonly noun: Noun;
  readonly lang: Lang;
  readonly clock: Clock;
  readonly woodstock: boolean;
  /** Every instant at which a field could change, collected while building. */
  readonly instants = new Set<number>();
  private readonly ordered: Evaluated[];
  /** Leave-bys this post shows, per sailing (the floor). */
  readonly shown = new Map<string, number | null>();

  constructor(
    readonly board: DepartureBoard,
    readonly follow: LiveFollow,
    readonly now: number,
    readonly settings: LiveSettings,
    readonly alert: LiveAlert | null,
    readonly here: LiveHere | null,
  ) {
    this.tz = board.timeZone;
    this.today = localDate(now, this.tz);
    this.T = settings.plan.accessMinutes;
    this.M = settings.plan.marginMinutes;
    this.n = settings.noun;
    this.noun = nounOf(settings.noun);
    this.lang = settings.lang ?? "en";
    this.clock = settings.clock;
    this.woodstock = settings.variant === "woodstock";
    this.ordered = board.sailings
      .map((s) => evaluate(s, now, { accessMinutes: this.T, marginMinutes: this.M }))
      .sort((a, b) => a.scheduled - b.scheduled || (a.sailing.id < b.sailing.id ? -1 : 1));
    this.instants.add(zonedInstant(addDays(this.today, 1), 0, 0, this.tz));
  }

  // ── Boats ──

  boat(s: Sailing): Boat {
    const e =
      this.ordered.find((x) => x.sailing.id === s.id) ??
      evaluate(s, this.now, { accessMinutes: this.T, marginMinutes: this.M });
    const plan = (this.T + this.M) * MINUTE;
    const saved = this.follow.boats[s.id]?.floor ?? null;
    const a = this.alert;
    const alertFloor =
      a?.sailingId === s.id && a.accessMinutes === this.T && a.marginMinutes === this.M ? alertLeaveBy(a) : null;
    const leaveBy = minOf(e.effectiveDeparture - plan, minOf(saved, alertFloor))!;
    const departure = leaveBy + plan;
    const lead = boardingLeadMinutes(s.routeId);
    const later = e.estimate === "fresh" && e.predicted !== null && e.predicted > e.scheduled;
    const b: Boat = {
      sailing: s,
      id: s.id,
      e,
      scheduled: e.scheduled,
      usable: e.usable,
      leaveBy,
      departure,
      lastCall: Math.max(leaveBy, departure - (this.T + LIVE.lastCallMinutes) * MINUTE),
      boardingFrom: lead === null ? null : departure - lead * MINUTE,
      beThereBy: departure - this.M * MINUTE,
      endAt: e.retainUntil,
      arrivalAt: s.scheduledArrival ? parseInstant(s.scheduledArrival) : null,
      later,
      laterExpiry: later ? parseInstant(s.predictionObservedAt!) + (FRESH_ESTIMATE_SECONDS + 1) * 1000 : null,
    };
    for (const t of [b.leaveBy, b.lastCall, b.boardingFrom, b.beThereBy, b.departure, b.endAt])
      if (t !== null) this.instants.add(t);
    this.instants.add(b.departure - LIVE.hereHorizonMinutes * MINUTE);
    return b;
  }

  byId(id: string): Boat | null {
    const s = this.board.sailings.find((x) => x.id === id);
    return s ? this.boat(s) : null;
  }

  /** The first usable sailing after `b` that departs on the same terminal-local date. */
  next(b: Boat): Boat | null {
    const date = localDate(b.scheduled, this.tz);
    const i = this.ordered.findIndex((x) => x.sailing.id === b.id);
    for (const x of this.ordered.slice(i + 1))
      if (x.usable && localDate(x.scheduled, this.tz) === date) return this.boat(x.sailing);
    return null;
  }

  /** The first usable sailing on a later terminal-local date. */
  nextDay(b: Boat): Boat | null {
    const date = localDate(b.scheduled, this.tz);
    const x = this.ordered.find((y) => y.usable && localDate(y.scheduled, this.tz) > date);
    return x ? this.boat(x.sailing) : null;
  }

  /** The boat departs on a later terminal-local date than now. */
  laterDate = (b: Boat) => localDate(b.scheduled, this.tz) > this.today;

  record(b: Boat, leaveBy: number | null) {
    const was = this.shown.has(b.id) ? this.shown.get(b.id)! : null;
    this.shown.set(b.id, minOf(was, leaveBy));
  }

  // ── Words (live-activity.md "Text") ──

  d = (ms: number) => clockTime(ms, this.tz, this.clock);
  s = (ms: number) => fullTime(ms, this.tz, this.clock, this.lang);
  day = (ms: number) => dayLabel(localDate(ms, this.tz), this.today, this.lang);
  line = (text: string, spoken: string = text): LiveLine => ({ text, spoken });
  /** A template in the post's language. */
  t = (key: string, params: Record<string, string | number | undefined> = {}) => tr(this.lang, key, params);
  /** `5:20 ferry` (shown), `the 5:20 PM ferry`, `The 5:20 PM ferry` (heard). */
  v = (form: VehicleForm, time: string) => vehicle(this.lang, this.noun, form, time);
  /** A line whose spoken form is its shown one with day periods and ` · ` as `, `. */
  said = (text: string) => saidIn(this.lang, text);
  /** A line about the boat, ending with its gate where the terminal has gates. */
  gated = (b: Boat, text: string, spoken: string): LiveLine =>
    this.line(afterGate(text, b.sailing.gate, this.lang), this.said(afterGate(spoken, b.sailing.gate, this.lang)));
  /** `tomorrow 7:00 AM ferry`: a boat on a later date, named with its day. */
  dayFerry = (ms: number) => dayVehicle(this.noun, this.s(ms), localDate(ms, this.tz), this.today, this.lang);
  /** Which `Can't …` a mode says; a way the catalog doesn't word reads as the walk. */
  way = (mode: string) => (mode === "drive" || mode === "bike" ? mode : "walk");

  ferry(b: Boat): LiveLine {
    const D = b.scheduled;
    if (this.laterDate(b)) {
      const t = cap(this.dayFerry(D));
      return this.line(t, t);
    }
    return this.plainFerry(b);
  }
  /** The boat's own line: `5:20 ferry` (Spanish `Inicio de viaje a las 5:20`), heard `The 5:20 PM ferry`. */
  plainFerry = (b: Boat) =>
    this.line(this.v("timeStart", this.d(b.scheduled)), this.v("theTimeStart", this.s(b.scheduled)));
  /** The boat's own line at the terminal, ending with its gate. */
  ferryHere = (b: Boat): LiveLine => {
    const l = this.plainFerry(b);
    return this.gated(b, l.text, l.spoken);
  };
  route = () => {
    const r = routeLine(this.board.from, this.board.to, this.lang);
    return this.line(r.text, r.spoken);
  };
  caption(b: Boat, dayWords: boolean): LiveLine {
    const [L, D] = [b.leaveBy, b.scheduled];
    if (dayWords && this.laterDate(b)) {
      const text = this.t("live.dayCaption", { ferry: cap(this.dayFerry(D)), leave: this.s(L) });
      return this.gated(b, text, text);
    }
    return this.gated(
      b,
      this.t("answer.detail.leaveBy", { leave: this.d(L), ferry: this.v("time", this.d(D)) }),
      this.t("answer.spoken.leaveBy", { leave: this.s(L), ferry: this.v("theTime", this.s(D)) }),
    );
  }
  /** The trip's caption: `Be there by 5:15 · 5:20 ferry`, or with no buffer `For the 5:20 ferry`. */
  beThere(b: Boat): LiveLine {
    const l = this.beThereNoGate(b);
    return this.gated(b, l.text, l.spoken);
  }
  /** The same caption for a boat the rider can't make, which never says its gate. */
  beThereNoGate(b: Boat): LiveLine {
    const [G, D] = [b.beThereBy, b.scheduled];
    if (G === b.departure) return this.about("live.for", b);
    return this.line(
      this.t("live.beThereByFerry", { time: this.d(G), ferry: this.v("time", this.d(D)) }),
      this.t("live.spoken.beThereByFerry", { time: this.s(G), ferry: this.v("theTime", this.s(D)) }),
    );
  }
  beThereShort = (b: Boat) =>
    b.beThereBy === b.departure
      ? null
      : this.line(
          this.t("live.beThereBy", { time: this.d(b.beThereBy) }),
          this.t("live.beThereBy", { time: this.s(b.beThereBy) }),
        );
  thenLeave(b: Boat, dayPeriods: boolean): LiveLine {
    const x = dayPeriods ? this.s : this.d;
    const [D, L] = [b.scheduled, b.leaveBy];
    return this.line(
      this.t("live.thenLeave", { ferry: this.v("time", x(D)), leave: x(L) }),
      this.t("live.spoken.thenLeave", { ferry: this.v("theTime", this.s(D)), leave: this.s(L) }),
    );
  }
  then = (b: Boat) =>
    this.line(
      this.t("gate.then", { ferry: this.v("time", this.d(b.scheduled)) }),
      this.t("live.spoken.then", { ferry: this.v("theTime", this.s(b.scheduled)) }),
    );
  thenArrives = (b: Boat, A: number) =>
    this.line(
      this.t("gate.thenArrives", { ferry: this.v("time", this.d(b.scheduled)), time: this.d(A) }),
      this.t("live.spoken.thenArrives", { ferry: this.v("theTime", this.s(b.scheduled)), time: this.s(A) }),
    );
  ifYouMiss = (b: Boat, A: number) =>
    this.line(
      this.t("live.ifYouMiss", { ferry: this.v("time", this.d(b.scheduled)), time: this.d(A) }),
      this.t("live.spoken.ifYouMiss", { ferry: this.v("theTime", this.s(b.scheduled)), time: this.s(A) }),
    );
  nextArrives = (b: Boat, A: number) =>
    this.line(
      this.t("live.nextArrives", { ferry: this.v("time", this.d(b.scheduled)), time: this.d(A) }),
      this.t("live.spoken.nextArrives", { ferry: this.v("theTime", this.s(b.scheduled)), time: this.s(A) }),
    );
  /** `Next: tomorrow 7:10 AM ferry · leave by 6:50 AM`: the next day's first boat. */
  nextDayLine(b: Boat): LiveLine | null {
    const x = this.nextDay(b);
    if (!x) return null;
    const depDay = localDate(x.scheduled, this.tz);
    const leaveDay = localDate(x.leaveBy, this.tz);
    const text = this.t("answer.nextDetail", {
      ferry: this.dayFerry(x.scheduled),
      leave: dayTime(this.s(x.leaveBy), leaveDay === depDay ? null : leaveDay, this.today, this.lang),
    });
    return this.line(text, this.said(text));
  }
  lastBoat = () => this.line(this.t("answer.lastBoat"));
  /** A line about one boat, `{ferry}` shown without and heard with day periods. */
  about = (key: string, b: Boat) =>
    this.line(
      this.t(key, { ferry: this.v("theTime", this.d(b.scheduled)) }),
      this.t(key, { ferry: this.v("theTime", this.s(b.scheduled)) }),
    );
  /** The same line, ending with the boat's gate. */
  aboutHere = (key: string, b: Boat) => {
    const l = this.about(key, b);
    return this.gated(b, l.text, l.spoken);
  };
  onTrack = (b: Boat) => this.aboutHere("live.onTrackFor", b);
  mightMake = (b: Boat) => this.aboutHere("live.mightMake", b);
  cannot = (b: Boat, mode: string) => this.about(`note.cannot.${this.way(mode)}`, b);
  atTerminal = (b: Boat) =>
    this.gated(
      b,
      this.t("live.atTerminal"),
      this.t("live.spoken.atTerminal", { ferry: this.v("theTime", this.s(b.scheduled)) }),
    );
  pastLeave = (b: Boat) => this.about("note.pastLeave", b);
  oldBoat = (b: Boat, plain: LiveLine): LiveLine => ({
    ...this.line(
      this.t("live.departsInFerry", { ferry: this.v("timeSubject", this.d(b.scheduled)) }),
      this.t("live.departsInFerry", { ferry: this.v("theTimeStart", this.s(b.scheduled)) }),
    ),
    timer: { target: b.departure },
    plain,
  });
  /** The note for a boat that won't sail from here to there. */
  note(b: Boat): LiveLine {
    const s = b.sailing;
    const [x, y] = [this.d(b.scheduled), this.s(b.scheduled)];
    if (s.status === "cancelled")
      return this.line(this.t(`${this.noun}.cancelled`, { time: x }), this.t(`${this.noun}.cancelled`, { time: y }));
    const both = (key: string, params: Record<string, string> = {}) => {
      const text = this.t(key, { ferry: this.v("timeSubject", x), ...params });
      return this.line(text, this.said(this.t(key, { ferry: this.v("timeSubject", y), ...params })));
    };
    if (s.status === "skipped") return both("note.skips");
    if (s.boarding === "none") return both("live.noBoarding");
    return both("live.noDropOff", { to: this.board.to.shortName });
  }
  boardingLine = (b: Boat) =>
    this.line(
      this.t("track.likelyBoarding"),
      this.t("track.spoken.likelyBoarding", { ferry: this.v("theTimeStart", this.s(b.scheduled)) }),
    );
  arrivalOf = (b: Boat) =>
    b.arrivalAt === null
      ? null
      : {
          line: this.line(
            this.t("arrival.line", { time: this.d(b.arrivalAt) }),
            this.t("arrival.spoken.line", { time: this.s(b.arrivalAt) }),
          ),
          at: b.arrivalAt,
        };
  leaveNow = (b: Boat) =>
    this.line(
      this.t("answer.leaveNow"),
      this.said(
        afterGate(
          this.t("live.spoken.leaveNow", { ferry: this.v("theTime", this.s(b.scheduled)) }),
          b.sailing.gate,
          this.lang,
        ),
      ),
    );
  departingNow = (b: Boat) =>
    this.line(
      this.t("gate.departingNow"),
      this.t("live.spoken.departingNow", { ferry: this.v("theTimeStart", this.s(b.scheduled)) }),
    );
  shortCannot = (b: Boat, mode: string) =>
    this.line(
      this.t(`live.shortCannot.${this.way(mode)}`, { time: this.d(b.scheduled) }),
      this.t(`note.cannot.${this.way(mode)}`, { ferry: this.v("theTime", this.s(b.scheduled)) }),
    );

  tags(claimShown: boolean): LiveLine[] {
    const out: LiveLine[] = [];
    if (this.board.schedule.synthetic) out.push(this.line(this.t("operator.demo")));
    if (claimShown && this.here?.demo.location) out.push(this.line(this.t("footnote.demoLocation")));
    if (claimShown && this.here?.demo.table) out.push(this.line(this.t("footnote.demoTravelTimes")));
    if (this.settings.deviceZone !== this.tz)
      out.push(this.line(this.t("answer.zoneNote", { zone: zoneName(this.tz, this.now, this.lang) })));
    return out;
  }

  // ── Shared pieces ──

  midnight = () => zonedInstant(addDays(this.today, 1), 0, 0, this.tz);

  /** The arrival, when its date is today (a time with no day label never describes another day's boat). */
  arrivalToday(b: Boat) {
    const a = this.arrivalOf(b);
    return a && localDate(a.at, this.tz) === this.today ? a : null;
  }

  boarding(b: Boat): LiveLine | null {
    return b.boardingFrom !== null && b.boardingFrom <= this.now && this.now < b.departure && !b.later
      ? this.boardingLine(b)
      : null;
  }

  countdownBar(b: Boat, now = this.now): NonNullable<LiveFallback["progress"]> {
    const end = b.boardingFrom ?? b.departure;
    const W = trackWindowMinutes(this.T + this.M) * MINUTE;
    const start = end - W;
    const marks: { kind: "leaveBy" | "beThereBy" | "next"; at: number }[] = [];
    if (start < b.leaveBy && b.leaveBy < end) marks.push({ kind: "leaveBy", at: b.leaveBy });
    if (this.woodstock) {
      const n = this.next(b);
      if (n) {
        const delta = (n.boardingFrom ?? n.departure) - end;
        const at = Math.max(start, now - delta);
        if (delta < W && start < at && at < end) marks.push({ kind: "next", at });
      }
    }
    return { start, end, marks: marks.sort((x, y) => x.at - y.at) };
  }

  tripBar(b: Boat, startedAt: number): NonNullable<LiveFallback["progress"]> {
    const marks: { kind: "leaveBy" | "beThereBy" | "next"; at: number }[] = [];
    if (startedAt < b.beThereBy && b.beThereBy < b.departure) marks.push({ kind: "beThereBy", at: b.beThereBy });
    return { start: startedAt, end: b.departure, marks };
  }

  /**
   * On my way: WhenBoat, no trip, a usable boat departing today within the horizon and still ahead.
   * Flow: docs/flows/live-countdown.md#start-a-trip
   */
  offer(b: Boat): boolean {
    return (
      !this.woodstock &&
      this.follow.trip === null &&
      b.usable &&
      localDate(b.departure, this.tz) === this.today &&
      this.now < b.departure &&
      b.departure - this.now <= LIVE.hereHorizonMinutes * MINUTE
    );
  }

  /** The latest rolled-from boat still before its endAt, and why it was left. */
  rolledFrom(): { from: Boat; reason: RollReason } | null {
    for (let i = this.follow.rolls.length - 1; i >= 0; i--) {
      const r = this.follow.rolls[i]!;
      const from = this.byId(r.from);
      if (from && this.now < from.endAt) return { from, reason: r.reason };
    }
    return null;
  }

  /** The default staleAt: endAt, or while a fresh later estimate holds it past P, that estimate's expiry. */
  endStale(b: Boat) {
    return b.later && b.endAt > b.departure ? Math.min(b.endAt, b.laterExpiry!) : b.endAt;
  }

  /** The spoken sentence (Pinned 7): headline, lines[0], the arrival after the first part naming the boat, lines[1], boarding, tags. */
  sentence(p: {
    headline: LiveLine | null;
    headlineNamesBoat: boolean;
    lines: [LiveLine | null, LiveLine | null];
    skipFirst?: boolean;
    arrival: LiveLine | null;
    arrivalInSecond?: boolean;
    boarding: LiveLine | null;
    tags: LiveLine[];
  }): string {
    const spoken = (l: LiveLine) => (l.plain ?? l).spoken;
    const parts: string[] = [];
    const arrival = p.arrivalInSecond ? null : p.arrival;
    if (p.headline) parts.push(p.headline.spoken);
    if (arrival && p.headline && p.headlineNamesBoat) parts.push(arrival.spoken);
    if (p.lines[0] && !p.skipFirst) parts.push(spoken(p.lines[0]));
    if (arrival && !(p.headline && p.headlineNamesBoat)) parts.push(arrival.spoken);
    if (p.lines[1]) parts.push(spoken(p.lines[1]));
    if (p.boarding) parts.push(p.boarding.spoken);
    for (const t of p.tags) parts.push(t.spoken);
    return sentences(this.lang, parts);
  }

  instantsOf(b: Boat) {
    return {
      leaveBy: b.leaveBy,
      lastCall: b.lastCall,
      boardingFrom: b.boardingFrom,
      beThereBy: b.beThereBy,
      departure: b.departure,
      endAt: b.endAt,
      arrivalAt: b.arrivalAt,
    };
  }

  /** A fallback: no arrival, claim, note, boarding or day word, and no staleAt of its own (Pinned 8). */
  fallback(p: {
    layer: "countdown" | "trip";
    phase: LivePhase;
    boat: Boat;
    big: LiveFallback["big"];
    lines: [LiveLine | null, LiveLine | null];
    compact?: LiveFallback["compact"];
    progress: LiveFallback["progress"];
    onMyWay: boolean;
  }): LiveFallback {
    const b = p.boat;
    const tags = this.tags(false);
    const headline = "headline" in p.big ? p.big.headline : null;
    return {
      layer: p.layer,
      phase: p.phase,
      claim: "none",
      sailingId: b.id,
      ferry: this.plainFerry(b),
      route: this.route(),
      big: p.big,
      arrival: null,
      lines: p.lines,
      boarding: null,
      compact:
        p.compact !== undefined
          ? p.compact
          : {
              glyph: "dock",
              timer: this.now < b.departure ? { start: this.now, target: b.departure } : null,
              text: null,
            },
      short: null,
      tags,
      offers: { onMyWay: p.onMyWay },
      spoken: this.sentence({
        headline,
        headlineNamesBoat: false,
        lines: p.lines,
        arrival: null,
        boarding: null,
        tags,
      }),
      ...this.instantsOf(b),
      progress: p.progress,
      staleAt: null,
      nextChangeAt: null,
      dismissAt: null,
    };
  }

  // ── The countdown (layer 1) ──

  /** Flow: docs/flows/live-countdown.md#count-down-to-the-leave-time */
  countdown(b: Boat): Shown {
    const now = this.now;
    const next = this.next(b);
    if (!b.usable) return this.cancelledLast(b);
    if (now >= b.endAt) return this.ended(b, null);
    const phase: LivePhase =
      now < b.leaveBy ? "leave" : now < b.lastCall ? "leaveNow" : now < b.departure ? "pastLastCall" : "departing";
    const later = this.laterDate(b);
    const onMyWay = this.offer(b);
    const bar = this.countdownBar(b);
    let lines: [LiveLine | null, LiveLine | null];
    let dayWord = later;
    if (phase === "leave" || phase === "leaveNow") {
      const rolled = this.rolledFrom();
      let second: LiveLine;
      if (rolled?.reason === "lastCall" && !this.woodstock)
        second = this.oldBoat(rolled.from, this.pastLeave(rolled.from));
      else if (rolled?.reason === "cancelled") second = this.note(rolled.from);
      else if (next) {
        second = this.thenLeave(next, later);
        this.record(next, next.leaveBy);
      } else second = this.lastBoat();
      lines = [this.caption(b, true), second];
      this.record(b, b.leaveBy);
    } else {
      const nd = this.nextDayLine(b);
      if (nd) dayWord = true;
      lines = [nd, this.woodstock ? null : this.oldBoat(b, this.pastLeave(b))];
    }
    const arrival = phase === "leave" || phase === "leaveNow" ? (b.later ? null : this.arrivalToday(b)) : null;
    const boarding = this.boarding(b);
    const big: LiveFallback["big"] =
      phase === "leave"
        ? { lead: this.line(this.t("live.leaveIn")), target: b.leaveBy }
        : phase === "leaveNow"
          ? { headline: this.leaveNow(b) }
          : phase === "pastLastCall"
            ? { headline: this.line(this.t("answer.noMoreToday")) }
            : { headline: this.departingNow(b) };
    const compact: LiveFallback["compact"] =
      phase === "leave"
        ? { glyph: "mark", timer: { start: now, target: b.leaveBy }, text: null }
        : phase === "leaveNow"
          ? { glyph: "mark", timer: null, text: this.line(this.t("live.now"), this.t("answer.leaveNow")) }
          : phase === "pastLastCall"
            ? { glyph: "dock", timer: { start: now, target: b.departure }, text: null }
            : { glyph: "dock", timer: null, text: null };
    const stale: number[] = [];
    if (phase === "leave") stale.push(b.leaveBy);
    if (phase === "leaveNow") stale.push(b.lastCall);
    if (dayWord) stale.push(this.midnight());
    const staleAt = stale.length ? Math.min(...stale) : this.endStale(b);

    // The fallback (Pinned 12): a post that goes stale at last call has the switch as its fallback.
    let fallback: LiveFallback;
    if (staleAt === b.lastCall && phase !== "pastLastCall" && next) {
      const after = this.next(next);
      fallback = this.fallback({
        layer: "countdown",
        phase,
        boat: next,
        big: { lead: this.line(this.t("live.departsIn")), target: next.departure },
        lines: [
          this.caption(next, false),
          this.woodstock ? (after ? this.then(after) : this.lastBoat()) : this.oldBoat(b, this.pastLeave(b)),
        ],
        progress: this.countdownBar(next),
        onMyWay,
      });
      this.record(next, next.leaveBy);
    } else {
      // In pastLastCall the boat's own timed line is left out (the big row counts to the same instant).
      const rolled = phase === "leave" || phase === "leaveNow" ? this.rolledFrom() : null;
      const second =
        rolled?.reason === "lastCall" && !this.woodstock
          ? this.oldBoat(rolled.from, this.pastLeave(rolled.from))
          : next && (phase === "leave" || phase === "leaveNow")
            ? this.then(next)
            : this.lastBoat();
      this.record(b, b.leaveBy);
      fallback = this.fallback({
        layer: "countdown",
        phase,
        boat: b,
        big: { lead: this.line(this.t("live.departsIn")), target: b.departure },
        lines: [this.caption(b, false), second],
        progress: bar,
        onMyWay,
      });
    }

    const tags = this.tags(false);
    const headline = "headline" in big ? big.headline : null;
    return {
      status: "show",
      content: {
        layer: "countdown",
        phase,
        claim: "none",
        sailingId: b.id,
        ferry: this.ferry(b),
        route: this.route(),
        big,
        arrival,
        lines,
        boarding,
        compact,
        short: null,
        tags,
        offers: { onMyWay },
        spoken: this.sentence({
          headline,
          headlineNamesBoat: phase === "leaveNow" || phase === "departing",
          lines,
          skipFirst: phase === "leaveNow",
          arrival: arrival?.line ?? null,
          boarding,
          tags,
        }),
        ...this.instantsOf(b),
        progress: bar,
        staleAt,
        nextChangeAt: null,
        dismissAt: null,
        fallback,
        alert: null,
        stopLocation: true,
      },
    };
  }

  /**
   * A followed boat that won't sail, with no next boat today (Pinned 11).
   * Flow: docs/flows/live-countdown.md#end-it
   */
  cancelledLast(b: Boat): Shown {
    if (this.now >= b.endAt) return this.ended(b, null);
    const nd = this.nextDayLine(b);
    const note = this.note(b);
    const lines: [LiveLine | null, LiveLine | null] = [nd, note];
    const tags = this.tags(false);
    const layer = this.follow.trip ? "trip" : "countdown";
    const big = { headline: this.line(this.t("answer.noMoreToday")) };
    this.record(b, null);
    return {
      status: "show",
      content: {
        layer,
        phase: "pastLastCall",
        claim: "none",
        sailingId: b.id,
        ferry: this.ferry(b),
        route: this.route(),
        big,
        arrival: null,
        lines,
        boarding: null,
        compact: { glyph: "mark", timer: null, text: null },
        short: null,
        tags,
        offers: { onMyWay: false },
        spoken: this.sentence({
          headline: big.headline,
          headlineNamesBoat: false,
          lines,
          arrival: null,
          boarding: null,
          tags,
        }),
        ...this.instantsOf(b),
        progress: null,
        staleAt: nd ? this.midnight() : this.endStale(b),
        nextChangeAt: null,
        dismissAt: null,
        fallback: this.fallback({
          layer,
          phase: "pastLastCall",
          boat: b,
          big: { headline: note },
          lines: [this.lastBoat(), null],
          compact: { glyph: "mark", timer: null, text: null },
          progress: null,
          onMyWay: false,
        }),
        alert: null,
        stopLocation: true,
      },
    };
  }

  /**
   * Final content once the followed boat can't roll and has reached its endAt.
   * Flow: docs/flows/live-countdown.md#end-it
   */
  ended(b: Boat, arrival: { line: LiveLine; at: number } | null): Shown {
    const next = b.usable ? this.next(b) : null;
    const last = this.follow.trip?.stopped === "lastBoat" || !next;
    const nd = last ? this.nextDayLine(b) : null;
    const headline = last ? this.line(this.t("answer.noMoreToday")) : this.ferry(b);
    const nextArrival = next?.arrivalAt ?? null;
    const lines: [LiveLine | null, LiveLine | null] = last
      ? [nd, null]
      : [nextArrival !== null ? this.thenArrives(next, nextArrival) : this.then(next), null];
    const shownArrival = last ? null : arrival;
    let dismissAt = b.usable ? (b.arrivalAt ?? b.endAt) : b.endAt;
    if (nd) dismissAt = Math.min(dismissAt, this.midnight());
    const tags = this.tags(false);
    return {
      status: "end",
      content: {
        layer: this.follow.trip ? "trip" : "countdown",
        phase: "ended",
        claim: "none",
        sailingId: b.id,
        ferry: this.ferry(b),
        route: this.route(),
        big: { headline },
        arrival: shownArrival,
        lines,
        boarding: null,
        compact: null,
        short: null,
        tags,
        offers: { onMyWay: false },
        spoken: this.sentence({
          headline,
          headlineNamesBoat: !last,
          lines,
          arrival: shownArrival?.line ?? null,
          boarding: null,
          tags,
        }),
        ...this.instantsOf(b),
        progress: null,
        staleAt: dismissAt,
        nextChangeAt: null,
        dismissAt,
        fallback: null,
        alert: null,
        stopLocation: true,
      },
    };
  }

  // ── The trip (layer 2) ──

  /** A usable band: status band, fresh enough for the mode, and not the other end. */
  usableBand(): LiveBand | null {
    const h = this.here;
    const trip = this.follow.trip;
    if (!h || !trip?.located || h.status !== "band" || !h.band) return null;
    if (!bandUsable(h.band, h.mode, this.now)) return null;
    // The other-end rule, as hereBasis applies it.
    if (h.other && bandUsable(h.other, h.mode, this.now) && h.other.hiMinutes < h.band.reachMinutes) return null;
    return h.band;
  }

  bandExpiry = (band: LiveBand) => band.observedAt + TRAVEL_LIMITS[this.here!.mode].maxAgeSeconds * 1000 + 1;

  /** Flow: docs/flows/live-countdown.md#judge-the-trip-from-a-fix */
  cannotRaw(b: Boat, band: LiveBand) {
    const slack = this.next(b) ? 0 : LIVE.lastBoatSlackMinutes * MINUTE;
    return band.observedAt + band.reachMinutes * MINUTE > b.endAt + slack;
  }

  /**
   * The claim for `b` from `band` (the order arrived, cannot, onTrack, close, none), and the memory after it.
   * Flow: docs/flows/live-countdown.md#judge-the-trip-from-a-fix
   */
  classify(b: Boat, band: LiveBand, memory: LiveMemory): { claim: LiveClaim; memory: LiveMemory } {
    const raw = this.cannotRaw(b, band);
    const firm = band.precise && band.agrees;
    // Walk at lo 0 only. Never a drive (parking and the walk are ahead), and never a bike: its
    // reach 0 is anything within about 500 m and may come from a cell across the water.
    if (firm && this.here!.mode === "walk" && band.loMinutes === 0)
      return { claim: "arrived", memory: { cannotSeen: null } };
    let next: LiveMemory = { cannotSeen: null };
    if (band.precise && raw) {
      const seen = memory.cannotSeen;
      if (
        band.agrees &&
        seen?.sailingId === b.id &&
        seen.observedAt <= band.observedAt - LIVE.cannotSpacingSeconds * 1000
      )
        return { claim: "cannot", memory: { cannotSeen: null } };
      next = { cannotSeen: seen?.sailingId === b.id ? seen : { sailingId: b.id, observedAt: band.observedAt } };
    }
    if (!band.confident) return { claim: "none", memory: next };
    const hi = pacedMinutes(band, this.settings.pace);
    if (band.observedAt + hi * MINUTE <= b.beThereBy) return { claim: "onTrack", memory: next };
    return { claim: "close", memory: next };
  }

  missLine(b: Boat): LiveLine {
    const n = this.next(b);
    if (!n) return this.lastBoat();
    return n.arrivalAt !== null ? this.ifYouMiss(n, n.arrivalAt) : this.then(n);
  }

  /** Flow: docs/flows/live-countdown.md#word-the-trip */
  tripContent(
    b: Boat,
    p: {
      claim: LiveClaim;
      /** The boat the cannot sentence names, after a move. */
      cannotFrom: Boat | null;
      /** The followed boat's own claim under the cannot sentence. */
      under: LiveClaim;
      band: LiveBand | null;
      pending: boolean;
      alert: LiveContent["alert"];
    },
  ): Shown {
    const now = this.now;
    const trip = this.follow.trip!;
    if (now >= b.endAt) {
      const reach = trip.startedAt < b.lastCall && trip.stopped !== "lastBoat";
      return this.ended(b, reach ? this.arrivalToday(b) : null);
    }
    const mode = this.here?.mode ?? this.settings.plan.mode;
    const phase: LivePhase = now >= b.departure ? "departing" : trip.stopped === "arrived" ? "atTerminal" : "onTheWay";
    const claim = phase === "departing" ? "none" : p.claim;
    const ownReach = trip.startedAt < b.lastCall;
    let lines: [LiveLine | null, LiveLine | null];
    let short: LiveLine | null = null;
    let dayWord = false;
    let arrivalClaim: LiveClaim = claim;
    let arrivalInSecond = false;
    const lastBoatCannot = claim === "cannot" && !p.cannotFrom;
    if (claim === "cannot" && p.cannotFrom) {
      const n = b.arrivalAt;
      const under = p.under === "close" ? this.mightMake(b) : n !== null ? this.nextArrives(b, n) : this.then(b);
      arrivalInSecond = p.under !== "close" && n !== null;
      lines = [this.cannot(p.cannotFrom, mode), under];
      short = this.shortCannot(p.cannotFrom, mode);
      arrivalClaim = p.under;
    } else if (lastBoatCannot) {
      const nd = this.nextDayLine(b);
      if (nd) dayWord = true;
      lines = [this.cannot(b, mode), nd];
      short = this.shortCannot(b, mode);
    } else if (claim === "onTrack") {
      lines = [this.onTrack(b), this.beThereShort(b)];
      short = this.line(this.t("live.onTrack"));
    } else if (claim === "close") {
      lines = [this.mightMake(b), this.missLine(b)];
      short = this.line(this.t("live.mightMakeIt"));
    } else if (claim === "arrived") {
      lines = [this.atTerminal(b), this.missLine(b)];
    } else if (phase === "atTerminal") {
      lines = [this.ferryHere(b), this.missLine(b)];
    } else if (trip.stopped === "lastBoat") {
      const nd = this.nextDayLine(b);
      if (nd) dayWord = true;
      lines = [this.beThere(b), nd];
    } else if (ownReach) {
      const rolled = this.rolledFrom();
      const second =
        rolled?.reason === "cannot"
          ? this.oldBoat(rolled.from, this.beThereNoGate(rolled.from))
          : rolled?.reason === "cancelled"
            ? this.note(rolled.from)
            : this.missLine(b);
      lines = [this.beThere(b), second];
    } else {
      lines = [this.missLine(b), this.beThere(b)];
    }

    // Whose arrival shows: the followed boat's, when it's reachable by the best evidence.
    const reachable =
      !b.later &&
      trip.stopped !== "lastBoat" &&
      !lastBoatCannot &&
      (arrivalClaim === "onTrack" ||
        arrivalClaim === "arrived" ||
        ((arrivalClaim === "none" || arrivalClaim === "close") && !p.pending && ownReach));
    const arrival = reachable ? this.arrivalToday(b) : null;

    const youHave = phase === "onTheWay" && trip.stopped !== "lastBoat" && !lastBoatCannot && now < b.beThereBy;
    const big: LiveFallback["big"] =
      phase === "departing"
        ? { headline: this.departingNow(b) }
        : youHave
          ? { lead: this.line(this.t("live.youHave")), target: b.beThereBy }
          : { lead: this.line(this.t("live.departsIn")), target: b.departure };
    const compact: LiveFallback["compact"] =
      phase === "departing"
        ? { glyph: "dock", timer: null, text: null }
        : youHave
          ? { glyph: "buoy", timer: { start: now, target: b.beThereBy }, text: null }
          : { glyph: "dock", timer: { start: now, target: b.departure }, text: null };
    const stale: number[] = [];
    if (youHave) stale.push(b.beThereBy);
    if (claim !== "none" && p.band) stale.push(this.bandExpiry(p.band));
    if (dayWord) stale.push(this.midnight());
    const staleAt = stale.length ? Math.min(...stale) : this.endStale(b);
    const bar = this.tripBar(b, trip.startedAt);

    const rolled = this.rolledFrom();
    const fbBig: LiveFallback["big"] =
      youHave && staleAt < b.beThereBy
        ? { lead: this.line(this.t("live.youHave")), target: b.beThereBy }
        : { lead: this.line(this.t("live.departsIn")), target: b.departure };
    const n = this.next(b);
    const fbSecond =
      rolled?.reason === "cannot"
        ? this.oldBoat(rolled.from, this.beThereNoGate(rolled.from))
        : n
          ? this.then(n)
          : this.lastBoat();
    const fallback = this.fallback({
      layer: "trip",
      phase,
      boat: b,
      big: fbBig,
      lines: [phase === "atTerminal" ? this.ferryHere(b) : this.beThere(b), fbSecond],
      compact:
        phase === "departing"
          ? { glyph: "dock", timer: null, text: null }
          : { glyph: "dock", timer: { start: now, target: b.departure }, text: null },
      progress: bar,
      onMyWay: false,
    });

    const boarding = this.boarding(b);
    const tags = this.tags(claim !== "none");
    const stopLocation =
      !trip.located ||
      trip.stopped !== null ||
      now >= b.departure ||
      now >= trip.startedAt + LIVE.tripCapMinutes * MINUTE;
    const headline = "headline" in big ? big.headline : null;
    return {
      status: "show",
      content: {
        layer: "trip",
        phase,
        claim,
        sailingId: b.id,
        ferry: this.ferry(b),
        route: this.route(),
        big,
        arrival,
        lines,
        boarding,
        compact,
        short,
        tags,
        offers: { onMyWay: false },
        spoken: this.sentence({
          headline,
          headlineNamesBoat: true,
          lines,
          arrival: arrival?.line ?? null,
          arrivalInSecond,
          boarding,
          tags,
        }),
        ...this.instantsOf(b),
        progress: bar,
        staleAt,
        nextChangeAt: null,
        dismissAt: null,
        fallback,
        alert: p.alert,
        stopLocation,
      },
    };
  }

  /**
   * `That sailing is no longer in the timetable`, from the saved departure (Pinned 20).
   * Flow: docs/flows/live-countdown.md#end-it
   */
  gone(id: string, scheduled: number): Shown {
    const plan = (this.T + this.M) * MINUTE;
    const saved = this.follow.boats[id]?.floor ?? null;
    const leaveBy = minOf(scheduled - plan, saved)!;
    const departure = leaveBy + plan;
    const lead = boardingLeadMinutes("");
    const dismissAt = this.now + LIVE.goneDismissMinutes * MINUTE;
    const ferry = this.line(this.v("timeStart", this.d(scheduled)), this.v("theTimeStart", this.s(scheduled)));
    const lines: [LiveLine | null, LiveLine | null] = [this.line(this.t("live.sailingGone")), null];
    const tags = this.tags(false);
    return {
      status: "end",
      content: {
        layer: this.follow.trip ? "trip" : "countdown",
        phase: "ended",
        claim: "none",
        sailingId: id,
        ferry,
        route: this.route(),
        big: { headline: ferry },
        arrival: null,
        lines,
        boarding: null,
        compact: null,
        short: null,
        tags,
        offers: { onMyWay: false },
        spoken: this.sentence({ headline: ferry, headlineNamesBoat: true, lines, arrival: null, boarding: null, tags }),
        leaveBy,
        lastCall: Math.max(leaveBy, departure - (this.T + LIVE.lastCallMinutes) * MINUTE),
        boardingFrom: lead === null ? null : departure - lead * MINUTE,
        beThereBy: departure - this.M * MINUTE,
        departure,
        endAt: scheduled,
        arrivalAt: null,
        progress: null,
        staleAt: dismissAt,
        nextChangeAt: null,
        dismissAt,
        fallback: null,
        alert: null,
        stopLocation: true,
      },
    };
  }
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const cloneFollow = (f: LiveFollow): LiveFollow => ({
  picked: f.picked,
  sailingId: f.sailingId,
  boats: Object.fromEntries(Object.entries(f.boats).map(([k, v]) => [k, { ...v }])),
  rolls: f.rolls.map((r) => ({ ...r })),
  alerted: f.alerted,
  trip: f.trip ? { ...f.trip } : null,
});

interface Built {
  result: LiveResult;
  instants: Set<number>;
}

function build(
  board: DepartureBoard | null,
  follow0: LiveFollow,
  now: number,
  settings: LiveSettings,
  alert: LiveAlert | null,
  here: LiveHere | null,
  memory0: LiveMemory,
): Built {
  const follow = cloneFollow(follow0);
  const none = (status: LiveResult["status"]): Built => ({
    result: { status, content: null, follow, memory: memory0 },
    instants: new Set(),
  });
  if (!board) return none("keep");

  // Flow: docs/flows/live-countdown.md#find-the-followed-boat
  // Find the followed sailing: by id, else the same boat under a new trip id on a date the board verifies.
  let sailing = board.sailings.find((x) => x.id === follow.sailingId) ?? null;
  if (!sailing) {
    const id = follow.sailingId;
    const saved = follow.boats[id] ?? null;
    const date = serviceDateOf(id);
    const status = board.dates.find((d) => d.date === date)?.status;
    const verified = status === "service" || status === "noService";
    if (saved && verified) {
      const same = board.sailings.filter(
        (x) => x.serviceDate === date && parseInstant(x.scheduledDeparture) === saved.scheduledDeparture,
      );
      if (same.length === 1) {
        sailing = same[0]!;
        rekey(follow, id, sailing.id);
      }
    }
    if (!sailing) {
      if (saved && now >= saved.scheduledDeparture) return none("end");
      if (!verified || !saved) return none("keep");
      const live = new Live(board, follow, now, settings, alert, here);
      const shown = live.gone(id, saved.scheduledDeparture);
      return {
        result: { status: shown.status, content: shown.content, follow, memory: memory0 },
        instants: live.instants,
      };
    }
  }

  const live = new Live(board, follow, now, settings, alert, here);
  const trip = follow.trip;
  let memory: LiveMemory = memory0;

  // Flow: docs/flows/live-countdown.md#go-back-to-the-first-boat
  // On my way undoes the lastCall rolls that assumed the rider hadn't left (Pinned 15).
  if (trip) {
    const i = follow.rolls.findIndex((r) => {
      if (r.reason !== "lastCall") return false;
      const from = live.byId(r.from);
      return from !== null && from.departure > trip.startedAt;
    });
    if (i >= 0) {
      follow.sailingId = follow.rolls[i]!.from;
      follow.rolls = follow.rolls.slice(0, i);
    }
    // The cap: location stops 90 minutes after On my way (inclusive).
    if (trip.located && trip.stopped === null && now >= trip.startedAt + LIVE.tripCapMinutes * MINUTE)
      trip.stopped = "cap";
    if (trip.located) live.instants.add(trip.startedAt + LIVE.tripCapMinutes * MINUTE);
  }
  let cur = live.byId(follow.sailingId) ?? live.boat(sailing);

  const band = trip ? live.usableBand() : null;
  if (band) live.instants.add(live.bandExpiry(band));
  if (here?.other) live.instants.add(here.other.observedAt + TRAVEL_LIMITS[here.mode].maxAgeSeconds * 1000 + 1);

  // Flow: docs/flows/live-countdown.md#go-back-to-the-first-boat
  // Back again: a newer usable, confident band for which the rolled-from boat is reachable undoes a cannot roll.
  if (trip && band && band.confident && trip.stopped === null) {
    const last = follow.rolls.at(-1);
    if (last?.reason === "cannot") {
      const from = live.byId(last.from);
      if (from && now < from.departure && !live.cannotRaw(from, band)) {
        follow.rolls.pop();
        follow.sailingId = from.id;
        cur = from;
      }
    }
  }

  // Flow: docs/flows/live-countdown.md#roll-to-the-next-boat
  // Rolls: a cancellation at once; with no trip, the next-boat switch at last call (exclusive), repeated.
  const roll = (from: { id: string }, to: { id: string }, reason: RollReason) => {
    follow.rolls.push({ from: from.id, to: to.id, reason });
    follow.sailingId = to.id;
  };
  for (;;) {
    const n = live.next(cur);
    if (!cur.usable && n) {
      roll(cur, n, "cancelled");
      cur = n;
      continue;
    }
    if (cur.usable && !trip && now >= cur.lastCall && n) {
      roll(cur, n, "lastCall");
      cur = n;
      continue;
    }
    break;
  }
  for (const r of follow.rolls) {
    const b = live.byId(r.from);
    if (b) live.record(b, null);
    const t = live.byId(r.to);
    if (t) live.record(t, null);
  }

  let shown: Shown;
  if (!trip) {
    shown = live.countdown(cur);
  } else if (!cur.usable) {
    shown = live.cancelledLast(cur);
  } else {
    let claim: LiveClaim = "none";
    let under: LiveClaim = "none";
    let cannotFrom: Boat | null = null;
    let out: LiveContent["alert"] = null;
    const mode = here?.mode ?? settings.plan.mode;
    const claimBand = band && now < cur.departure ? band : null;
    if (claimBand && trip.stopped === null && trip.located) {
      const c = live.classify(cur, claimBand, memory);
      memory = c.memory;
      claim = c.claim;
      if (claim === "cannot") {
        const n = live.next(cur);
        const alertNow = !follow.alerted;
        if (n) {
          roll(cur, n, "cannot");
          live.record(n, null);
          cannotFrom = cur;
          cur = n;
          const c2 = live.classify(cur, claimBand, { cannotSeen: null });
          memory = c2.memory;
          under = c2.claim;
          if (alertNow) {
            const A = cur.arrivalAt;
            const ferry = live.v("time", live.s(cur.scheduled));
            out = {
              title: live.t(`live.shortCannot.${live.way(mode)}`, { time: live.s(cannotFrom.scheduled) }),
              body:
                A !== null ? live.t("live.nextArrives", { ferry, time: live.s(A) }) : live.t("live.next", { ferry }),
            };
          }
        } else {
          trip.stopped = "lastBoat";
          if (alertNow) {
            out = {
              title: live.t(`live.shortCannot.${live.way(mode)}`, { time: live.s(cur.scheduled) }),
              body: live.nextDayLine(cur)?.text ?? live.lastBoat().text,
            };
          }
        }
        if (alertNow) follow.alerted = true;
      } else if (claim === "arrived") {
        trip.stopped = "arrived";
      } else {
        // A cannot roll made earlier keeps its sentence while the band still says can't for its from-boat.
        const last = follow.rolls.at(-1);
        const from = last?.reason === "cannot" ? live.byId(last.from) : null;
        if (from && live.cannotRaw(from, claimBand)) {
          under = claim;
          claim = "cannot";
          cannotFrom = from;
        }
      }
    } else if (claimBand && trip.located) {
      // Location has stopped: a claim that stopped it shows while its band is usable.
      if (trip.stopped === "arrived" && live.classify(cur, claimBand, memory).claim === "arrived") claim = "arrived";
      if (trip.stopped === "lastBoat" && live.cannotRaw(cur, claimBand)) claim = "cannot";
    }
    const pending = memory.cannotSeen?.sailingId === cur.id;
    shown = live.tripContent(cur, { claim, cannotFrom, under, band: claimBand, pending, alert: out });
  }

  // follow.boats: the followed boat, both boats of every roll, and every boat whose leave-by the post shows (Pinned 14).
  live.record(cur, null);
  for (const [id, floor] of live.shown) {
    const b = live.byId(id);
    if (!b) continue;
    const was = follow.boats[id];
    follow.boats[id] = { scheduledDeparture: b.scheduled, floor: minOf(was?.floor ?? null, floor) };
  }

  // A late relaunch after final content's dismissAt ends at once.
  if (shown.status === "end" && shown.content.dismissAt !== null && now > shown.content.dismissAt)
    return { result: { status: "end", content: null, follow, memory }, instants: live.instants };

  return { result: { status: shown.status, content: shown.content, follow, memory }, instants: live.instants };
}

function rekey(f: LiveFollow, from: string, to: string) {
  const swap = (id: string) => (id === from ? to : id);
  f.picked = swap(f.picked);
  f.sailingId = swap(f.sailingId);
  f.boats = Object.fromEntries(Object.entries(f.boats).map(([k, v]) => [swap(k), v]));
  f.rolls = f.rolls.map((r) => ({ ...r, from: swap(r.from), to: swap(r.to) }));
}

/**
 * Content with what changes on every post removed: the compact timer's start,
 * Woodstock's next-shuttle mark, nextChangeAt, and the one-time alert (sent
 * with the update that adds the trip's first cannot roll, never again).
 */
function comparable(r: LiveResult): string {
  const strip = (c: LiveFallback | null) =>
    c && {
      ...c,
      compact: c.compact && { ...c.compact, timer: c.compact.timer && { ...c.compact.timer, start: 0 } },
      progress: c.progress && { ...c.progress, marks: c.progress.marks.filter((m) => m.kind !== "next") },
      nextChangeAt: null,
    };
  const c = r.content;
  return JSON.stringify([r.status, c && { ...strip(c), fallback: strip(c.fallback), alert: null }]);
}

/** Fresh estimates on the board stop being fresh at `observedAt + 601 s`. */
function estimateExpiries(board: DepartureBoard, now: number): number[] {
  const out: number[] = [];
  for (const s of board.sailings) {
    if (!s.predictedDeparture || !s.predictionObservedAt) continue;
    const t = parseInstant(s.predictionObservedAt) + (FRESH_ESTIMATE_SECONDS + 1) * 1000;
    const age = Math.max(0, Math.floor((now - parseInstant(s.predictionObservedAt)) / 1000));
    if (age <= FRESH_ESTIMATE_SECONDS && t > now) out.push(t);
  }
  return out;
}

/**
 * The Live Activity's content for the followed sailing at `now`. Pure and
 * idempotent: passing back the `follow` and `memory` it returned gives the
 * same content, with no second roll and no second alert.
 */
export function liveContent(
  board: DepartureBoard | null,
  follow: LiveFollow,
  now: number,
  settings: LiveSettings,
  alert: LiveAlert | null = null,
  here: LiveHere | null = null,
  memory: LiveMemory = { cannotSeen: null },
): LiveResult {
  const { result, instants } = build(board, follow, now, settings, alert, here, memory);
  const c = result.content;
  if (!c || result.status !== "show" || !board) return result;
  // nextChangeAt: the earliest instant after now at which any field would differ.
  const base = comparable(result);
  let change: number | null = null;
  for (const t of [...instants].filter((x) => x > now).sort((a, b) => a - b)) {
    const later = build(board, result.follow, t, settings, alert, here, result.memory).result;
    if (comparable(later) !== base) {
      change = t;
      break;
    }
  }
  for (const t of estimateExpiries(board, now)) change = minOf(change, t);
  c.nextChangeAt = change;
  return result;
}
