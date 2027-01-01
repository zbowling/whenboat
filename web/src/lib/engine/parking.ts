// What a rider reads about parking at a terminal (docs/domain/parking.md
// "What a rider reads"). Pure; pinned by service/fixtures/parking/cases.json
// `text`. Swift and Kotlin build the same text. Parking never changes an
// answer, a row or a leave alert.

import { type Lang, listOf, said, tr } from "./i18n";
import { knownGettingThere } from "./pace";
import {
  absoluteDate,
  clockTime,
  dayKind,
  dayLabel,
  daysBetween,
  fullTime,
  isoWeekday,
  localDate,
  localParts,
  pad2,
  parseInstant,
  zonedInstant,
} from "./time";
import type { Clock } from "./types";

export interface PaidHours {
  days: number[];
  start: string;
  end: string;
  hourlyCents: number;
  dailyCents: number;
  mobileFeeCents: number;
}
export interface ParkingRule {
  from: string;
  until: string | null;
  paid: PaidHours[];
  exempt?: string[];
  unknownOn: string[];
}
export interface ParkingPay {
  machine: boolean;
  app: string | null;
  text: { word: string; to: string; zone: string } | null;
}
export interface ParkingLot {
  id: string;
  terminal: string;
  spaces: { cars: number; ev: number | null; ada: number | null; motorcycles: number | null };
  rules: ParkingRule[];
  pay?: ParkingPay;
  source: { name: string; url: string; checked: string };
}
/** A garage that validates a rider's parking ticket at the dock or on the boat. */
export interface ParkingGarage {
  id: string;
  terminal: string;
  address: string;
  freeHours: number;
  overnight: boolean;
  source: ParkingLot["source"];
}
export interface ParkingReading {
  lot: string;
  spaceType: string;
  countType: string;
  value: number;
  effectiveCapacity: number | null;
  interval: { start: string; end: string };
  liveUntil: string;
}
/** How full a lot usually is on the weekdays that were counted. */
export interface ParkingUsual {
  lot: string;
  days: number[];
  from: string;
  to: string;
  daysCounted: number;
  notOn: string[];
  start: string;
  stepMinutes: number;
  levels: number[];
}
/** `GET /parking` (service/contracts/openapi.yaml `Parking`), the fields the text reads. */
export interface ParkingDoc {
  timeZone: string;
  lots: ParkingLot[];
  /** Absent on servers that predate it. */
  garages?: ParkingGarage[];
  live: { status: string; synthetic: boolean; readings: ParkingReading[] };
  /** Absent on servers that predate it. */
  usual?: { synthetic: boolean; profiles: ParkingUsual[] };
}

/** The details' lines by heading; one with none has no heading. */
export interface ParkingFacts {
  price: string[];
  /** Empty where the ways to pay aren't known or there is nothing to pay. */
  pay: string[];
  spaces: string[];
  full: string[];
  /** How a garage validates the ticket; empty for a lot. */
  validate: string[];
  source: string[];
  sourceUrl: string;
}
export type ParkingBand = "room" | "half" | "almost" | "full";
/** The bar: how much of the lot is taken when the rider gets there. */
export interface ParkingFill {
  percent: number;
  band: ParkingBand;
  /** A live count; else the usual level. */
  live: boolean;
}
/** One hour of the chart: the fullest the lot usually is in it. */
export interface ParkingHour {
  /** `6:00`, every third hour. */
  label: string | null;
  percent: number;
  band: ParkingBand;
  /** The rider gets there in this hour. */
  here: boolean;
  spoken: string;
}
export interface ParkingText {
  /** `live`: the line is a live count. `usual`: how full the lot usually is then. `rules`: its price and size. */
  kind: "live" | "usual" | "rules";
  title: string;
  detail: string | null;
  spoken: string;
  /** Null where how full the lot is isn't known: never an empty bar, which would look like room. */
  fill: ParkingFill | null;
  /** The usual day, hour by hour; empty where it isn't known. */
  hours: ParkingHour[];
  facts: ParkingFacts;
  /** An invented reading or level is shown: mark it Demo. */
  demo: boolean;
  /** When the words next change by themselves; null when they don't. */
  nextChange: number | null;
}

const MINUTE = 60_000;
const DAY = 86_400_000;
/** A saved copy older than this says no price. */
const COPY_MAX_MS = 14 * DAY;
/** Nor does a lot whose source was last checked longer ago than this. */
const CHECKED_MAX_DAYS = 90;
const LIVE_MAX_MS = 20 * MINUTE;
/** A live count is the line only for a lot reached this soon. */
const LIVE_AHEAD_MS = 60 * MINUTE;
const CLOCK_SLACK_MS = MINUTE;
/** Usual levels are dropped this many days after the last count. */
const USUAL_MAX_DAYS = 180;
/** The least percent taken for each band. */
const HALF = 50;
const ALMOST = 80;
const FULL = 95;

/** `$3`, `$0.75`. */
const dollars = (cents: number) =>
  cents % 100 === 0 ? `$${cents / 100}` : `$${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;

/** `Tue to Thu`, `Mon to Wed and Fri`: three days or more in a row are a range. */
function dayList(days: readonly number[], lang: Lang): string {
  const name = (d: number) => tr(lang, `weekday.${d}`);
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length;) {
    let j = i;
    while (sorted[j + 1] === sorted[j]! + 1) j++;
    if (j - i >= 2) {
      parts.push(tr(lang, "parking.dayRange", { first: name(sorted[i]!), last: name(sorted[j]!) }));
      i = j + 1;
    } else parts.push(name(sorted[i++]!));
  }
  return listOf(lang, parts);
}

function waysToPay(pay: ParkingPay | undefined, lang: Lang): string[] {
  if (!pay) return [];
  return [
    ...(pay.machine ? [tr(lang, "parking.payMachine")] : []),
    ...(pay.app ? [tr(lang, "parking.payApp", { app: pay.app })] : []),
    ...(pay.text ? [tr(lang, "parking.payText", { ...pay.text })] : []),
  ];
}

interface LiveCount {
  /** Open spaces that aren't held for anyone. */
  open: number;
  total: number | null;
  observed: number;
  until: number;
}

/**
 * The open spaces of one kind, from the newest reading still live by the
 * device's clock. Taken spaces count only when the number in use is known.
 *
 * Flow: docs/flows/parking.md#drop-a-count-that-is-too-old
 */
function liveCount(doc: ParkingDoc, lot: string, spaceType: string, now: number): LiveCount | null {
  if (doc.live.status !== "live") return null;
  let best: LiveCount | null = null;
  for (const r of doc.live.readings) {
    if (r.lot !== lot || r.spaceType !== spaceType) continue;
    const total = r.effectiveCapacity;
    let open: number;
    if (r.countType === "openSpaces") open = r.value;
    else if (r.countType === "occupiedSpaces" && total !== null) open = Math.max(0, total - r.value);
    else continue;
    const observed = parseInstant(r.interval.end);
    const until = Math.min(parseInstant(r.liveUntil), observed + LIVE_MAX_MS);
    if (observed > now + CLOCK_SLACK_MS || now >= until) continue;
    if (!best || observed > best.observed) best = { open, total, observed, until };
  }
  return best;
}

/** A saved copy or a source too old to go by. */
const isOld = (source: ParkingLot["source"], now: number, fetchedAt: number, today: string) =>
  now - fetchedAt > COPY_MAX_MS || daysBetween(source.checked, today) > CHECKED_MAX_DAYS;

/** The rule that holds on `date`, or null: then the price is unknown, never free. */
function ruleOn(lot: ParkingLot, date: string, now: number, fetchedAt: number, today: string): ParkingRule | null {
  if (isOld(lot.source, now, fetchedAt, today)) return null;
  const rule = lot.rules.find((r) => r.from <= date && (!r.until || date < r.until));
  return rule && !rule.unknownOn.includes(date) ? rule : null;
}

export const minuteOf = (hm: string) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
const hmOf = (minute: number) => `${pad2(Math.floor(minute / 60))}:${pad2(minute % 60)}`;
const bandOf = (percent: number): ParkingBand =>
  percent >= FULL ? "full" : percent >= ALMOST ? "almost" : percent >= HALF ? "half" : "room";
const BAND_KEY = { room: "Room", half: "Half", almost: "Almost", full: "Full" } as const;

interface UsualDay {
  profile: ParkingUsual;
  /** Percent taken at a local minute of the day, or null outside the hours counted. */
  level: (minute: number) => number | null;
  /** The stretch the lot is full for at a minute, else the next one: from (rounded down to 10 minutes) and until. */
  fullAt: (minute: number) => { from: number; until: number } | null;
}

/**
 * How full a lot usually is on `date`, or null: a weekday that wasn't counted,
 * a holiday, or a date too long after the counts (`notOn` has no holidays past
 * it). Between two levels it rises evenly and rounds
 * up, toward full.
 *
 * Flow: docs/flows/parking.md#say-how-full-it-usually-is
 */
function usualOn(doc: ParkingDoc, lot: string, date: string): UsualDay | null {
  const profile = doc.usual?.profiles.find((p) => p.lot === lot && p.days.includes(isoWeekday(date)));
  if (!profile || profile.notOn.includes(date) || daysBetween(profile.to, date) > USUAL_MAX_DAYS) return null;
  const { levels, stepMinutes: step } = profile;
  const start = minuteOf(profile.start);
  const end = start + (levels.length - 1) * step;
  const counted = (minute: number): number | null => {
    if (minute < start || minute > end) return null;
    const i = Math.floor((minute - start) / step);
    const past = (minute - start) % step;
    return Math.ceil((levels[i]! * (step - past) + (levels[i + 1] ?? 0) * past) / step);
  };
  const full: { from: number; crossing: number; until: number }[] = [];
  for (let minute = start; minute <= end; minute++) {
    if (counted(minute)! < FULL) continue;
    const crossing = minute;
    while (minute <= end && counted(minute)! >= FULL) minute++;
    full.push({ from: Math.max(full.at(-1)?.until ?? start, crossing - (crossing % 10)), crossing, until: minute });
  }
  const fullAt = (minute: number) => full.find((f) => minute < f.until) ?? null;
  const level = (minute: number) => {
    const f = fullAt(minute);
    return f && minute >= f.from && minute < f.crossing ? FULL : counted(minute);
  };
  return { profile, level, fullAt };
}

const minuteIn = (instant: number, zone: string) => {
  const p = localParts(instant, zone);
  return p.hour * 60 + p.minute;
};

const instantOn = (date: string, hm: string, timeZone: string) =>
  zonedInstant(date, Number(hm.slice(0, 2)), Number(hm.slice(3, 5)), timeZone);

/** The paid hours still ahead on `date` for a car left at `at`: before they begin counts, after they end doesn't. */
const paidAhead = (rule: ParkingRule, date: string, at: number, zone: string) =>
  rule.paid.find((p) => p.days.includes(isoWeekday(date)) && at < instantOn(date, p.end, zone));

/**
 * Whether a car left at `terminal` at `at` has to be paid for that day. False
 * when the price isn't known: never a reminder on a guess.
 *
 * Flow: docs/flows/trip-check.md#add-the-parking-reminder
 */
export function parkingCosts(
  doc: ParkingDoc,
  terminal: string,
  opts: { at: number; now: number; fetchedAt: number },
): boolean {
  const lot = doc.lots.find((l) => l.terminal === terminal);
  if (!lot) return false;
  const date = localDate(opts.at, doc.timeZone);
  const rule = ruleOn(lot, date, opts.now, opts.fetchedAt, localDate(opts.now, doc.timeZone));
  return rule !== null && paidAhead(rule, date, opts.at, doc.timeZone) !== undefined;
}

const checkedLine = ({ name, checked }: ParkingLot["source"], lang: Lang) =>
  tr(lang, "parking.checked", { name, date: absoluteDate(checked, lang), year: checked.slice(0, 4) });

/**
 * The line for a garage that validates the ticket: where it is and where to
 * validate. Null once what is saved is too old to send a car there.
 *
 * Flow: docs/flows/parking.md#say-where-to-validate
 */
function garageText(
  doc: ParkingDoc,
  terminal: string,
  { now, fetchedAt, lang = "en" }: { now: number; fetchedAt: number; lang?: Lang },
): ParkingText | null {
  const garage = doc.garages?.find((g) => g.terminal === terminal);
  if (!garage || isOld(garage.source, now, fetchedAt, localDate(now, doc.timeZone))) return null;
  const title = tr(lang, "parking.garage", { address: garage.address });
  const detail = tr(lang, "parking.validate");
  return {
    kind: "rules",
    title,
    detail,
    spoken: said(lang, `${title} · ${detail}`),
    fill: null,
    hours: [],
    facts: {
      price: [
        tr(lang, "parking.freeValidated", { n: garage.freeHours }),
        ...(garage.overnight ? [] : [tr(lang, "parking.noOvernight")]),
      ],
      pay: [],
      spaces: [],
      full: [],
      validate: [tr(lang, "parking.takeTicket")],
      source: [checkedLine(garage.source, lang)],
      sourceUrl: garage.source.url,
    },
    demo: false,
    nextChange: null,
  };
}

/**
 * The parking line for a terminal and its details, or null where no lot or garage is
 * listed. A live count comes first, then the price when the rider gets there.
 *
 * Flow: docs/flows/parking.md#say-the-strongest-thing-that-is-known
 */
export function parkingText(
  doc: ParkingDoc,
  terminal: string,
  opts: {
    /** When the rider reaches the lot. */
    at: number;
    now: number;
    /** When this device got `doc`. */
    fetchedAt: number;
    clock: Clock;
    lang?: Lang;
  },
): ParkingText | null {
  const lot = doc.lots.find((l) => l.terminal === terminal);
  if (!lot) return garageText(doc, terminal, opts);
  const { now, clock, lang = "en" } = opts;
  const zone = doc.timeZone;
  const date = localDate(opts.at, zone);
  const today = localDate(now, zone);
  const { cars, ev, motorcycles } = lot.spaces;
  const spaces = tr(lang, "parking.spaces", { n: cars });
  const evs = ev === null ? null : tr(lang, "parking.ev", { n: ev });

  const rule = ruleOn(lot, date, now, opts.fetchedAt, today);
  const time = (hm: string) => fullTime(instantOn(date, hm, zone), zone, clock, lang);
  const general = liveCount(doc, lot.id, "general", now);
  const ageOf = (observed: number) => Math.max(0, Math.floor((now - observed) / MINUTE));
  const updatedAt = (observed: number) => {
    const n = ageOf(observed);
    return n === 0 ? tr(lang, "parking.liveNow") : tr(lang, "parking.liveMinutes", { n });
  };

  const line = (title: string, details: (string | null)[]) => {
    const detail = details.filter((d) => d !== null).join(" · ") || null;
    return { title, detail, spoken: said(lang, detail === null ? title : `${title} · ${detail}`) };
  };
  const price = () => {
    if (!rule) return line(tr(lang, "parking.noPrice", { n: cars }), []);
    const kind = dayKind(date, today);
    const which = kind === "today" ? "Today" : kind === "tomorrow" ? "Tomorrow" : "On";
    const day = which === "On" ? { day: dayLabel(date, today, lang) } : {};
    const first = rule.paid[0];
    if (!first) return line(tr(lang, `parking.free${which}`, day), [spaces, evs]);
    const windows = rule.paid.filter((p) => p.days.includes(isoWeekday(date)));
    const next = paidAhead(rule, date, opts.at, zone);
    if (next)
      return line(tr(lang, `parking.paid${which}`, { price: dollars(next.dailyCents), ...day }), [
        spaces,
        tr(lang, "parking.paidDaysUntil", { days: dayList(next.days, lang), time: time(next.end) }),
      ]);
    const over = windows.at(-1);
    return line(
      over ? tr(lang, "parking.freeAfter", { time: time(over.end) }) : tr(lang, `parking.free${which}`, day),
      [spaces, tr(lang, "parking.paidDays", { days: dayList(first.days, lang) })],
    );
  };

  /** What the rider pays then, short; null when the price isn't known. */
  const cost = () => {
    if (!rule) return null;
    const windows = rule.paid.filter((p) => p.days.includes(isoWeekday(date)));
    const next = windows.find((p) => opts.at < instantOn(date, p.end, zone));
    if (next) return tr(lang, "parking.costDay", { price: dollars(next.dailyCents) });
    const over = windows.at(-1);
    return over ? tr(lang, "parking.costFreeAfter", { time: time(over.end) }) : tr(lang, "parking.costFree");
  };

  const day = usualOn(doc, lot.id, date);
  const there = minuteIn(opts.at, zone);
  const level = day?.level(there) ?? null;
  const usual = day !== null && level !== null ? { ...day, percent: level, band: bandOf(level) } : null;
  // Said until the lot starts to empty.
  const filled = usual?.fullAt(there);
  const fullFrom = filled ? tr(lang, "parking.fullFrom", { time: time(hmOf(filled.from)) }) : null;

  const live = general !== null && opts.at - now <= LIVE_AHEAD_MS;
  let shown = usual ? line(tr(lang, `parking.usual${BAND_KEY[usual.band]}`), [fullFrom ?? spaces, cost()]) : price();
  if (live) {
    const age = ageOf(general.observed);
    shown = line(general.open === 0 ? tr(lang, "parking.openNone") : tr(lang, "parking.open", { n: general.open }), [
      updatedAt(general.observed),
    ]);
    if (age > 0) shown.spoken = said(lang, `${shown.title} · ${tr(lang, "parking.liveMinutesSpoken", { n: age })}`);
  }

  // Without a general count, how full the lot is isn't known, so no other kind is listed.
  const counts = general
    ? [
        {
          ...general,
          words:
            general.total === null
              ? tr(lang, "parking.openPlain", { n: general.open })
              : tr(lang, "parking.openOf", { n: general.open, total: general.total }),
        },
        ...(["ev", "ada"] as const).flatMap((k) => {
          const c = liveCount(doc, lot.id, k, now);
          return c ? [{ ...c, words: tr(lang, k === "ev" ? "parking.openEv" : "parking.openAda", { n: c.open }) }] : [];
        }),
      ]
    : [];
  // Counts of the same age share one line for it.
  const full = counts.flatMap((c, i) => {
    const updated = updatedAt(c.observed);
    const next = counts[i + 1];
    return next && updatedAt(next.observed) === updated ? [c.words] : [c.words, updated];
  });
  if (usual) {
    const { profile } = usual;
    full.push(
      tr(lang, "parking.arrive", { time: fullTime(opts.at, zone, clock, lang) }),
      ...(fullFrom === null ? [] : [fullFrom]),
      tr(lang, "parking.counted", {
        n: profile.daysCounted,
        days: dayList(profile.days, lang),
        first: absoluteDate(profile.from, lang),
        last: absoluteDate(profile.to, lang),
        year: profile.to.slice(0, 4),
      }),
    );
  }
  const taken =
    live && general.total !== null && general.total > 0
      ? Math.max(0, Math.floor(((general.total - general.open) * 100) / general.total))
      : null;
  const changes = [
    ...counts.flatMap((c) => [c.until, c.observed + (ageOf(c.observed) + 1) * MINUTE]),
    // A rider due there now is due there a minute later in a minute.
    ...(usual && opts.at <= now ? [(Math.floor(now / MINUTE) + 1) * MINUTE] : []),
  ];
  return {
    kind: live ? "live" : usual ? "usual" : "rules",
    ...shown,
    fill: live
      ? taken === null
        ? null
        : { percent: taken, band: bandOf(taken), live: true }
      : usual && { percent: usual.percent, band: usual.band, live: false },
    hours: usual ? hoursOf(usual, date, there, zone, clock, lang) : [],
    facts: {
      price: !rule
        ? [tr(lang, "parking.priceUnknown")]
        : rule.paid.length === 0
          ? [tr(lang, "parking.free")]
          : [
              ...rule.paid.flatMap((p) => [
                tr(lang, "parking.rate", {
                  hourly: dollars(p.hourlyCents),
                  daily: dollars(p.dailyCents),
                  days: dayList(p.days, lang),
                  start: time(p.start),
                  end: time(p.end),
                }),
                ...(p.mobileFeeCents > 0 ? [tr(lang, "parking.mobileFee", { fee: dollars(p.mobileFeeCents) })] : []),
              ]),
              ...(rule.exempt?.includes("adaEv") ? [tr(lang, "parking.exemptAdaEv")] : []),
            ],
      pay: rule?.paid.length ? waysToPay(lot.pay, lang) : [],
      spaces: [
        spaces,
        ...(evs === null ? [] : [evs]),
        ...(motorcycles === null ? [] : [tr(lang, "parking.motorcycles", { n: motorcycles })]),
      ],
      full: full.length ? full : [tr(lang, "parking.noData")],
      validate: [],
      source: [checkedLine(lot.source, lang)],
      sourceUrl: lot.source.url,
    },
    demo: (general !== null && doc.live.synthetic) || (usual !== null && doc.usual?.synthetic === true),
    nextChange: changes.length ? Math.min(...changes) : null,
  };
}

/** The usual day by the clock hour, each at the fullest it gets. */
function hoursOf(usual: UsualDay, date: string, there: number, zone: string, clock: Clock, lang: Lang): ParkingHour[] {
  const hours: ParkingHour[] = [];
  for (let hour = 0; hour < 24; hour++) {
    let percent: number | null = null;
    for (let m = hour * 60; m < (hour + 1) * 60; m++) {
      const n = usual.level(m);
      if (n !== null && (percent === null || n > percent)) percent = n;
    }
    if (percent === null) continue;
    const band = bandOf(percent);
    const instant = instantOn(date, hmOf(hour * 60), zone);
    hours.push({
      label: hour % 3 === 0 ? clockTime(instant, zone, clock) : null,
      percent,
      band,
      here: Math.floor(there / 60) === hour,
      spoken: said(lang, `${fullTime(instant, zone, clock, lang)} · ${tr(lang, `parking.band${BAND_KEY[band]}`)}`),
    });
  }
  return hours;
}

export interface ParkingRows {
  /** For each boat, how full the lot usually is when the rider gets there; null where it isn't known. */
  rows: ({ percent: number; band: ParkingBand; label: string } | null)[];
  /** `Lot usually full from 8:10 AM`, above the row at `index`; null unless a boat before it finds room. */
  divider: { index: number; label: string } | null;
  demo: boolean;
}

/**
 * Whether the rider drives to the terminal, so its parking shows. `place`: the
 * way from the saved place the trip starts at, which alone counts then, or
 * null. `terminal`: the terminal's own record; `drove` marks minutes carried
 * over from a drive. `gettingThere`: the way for every other terminal.
 *
 * Flow: docs/flows/parking.md#show-it-only-to-a-rider-who-drives
 */
export function drivesToLot(args: {
  place: string | null;
  terminal: { gettingThere?: string | null; ownTime?: boolean; drove?: boolean } | null;
  gettingThere: string;
}): boolean {
  const { place, terminal } = args;
  if (place !== null) return place === "drive";
  const own = terminal?.gettingThere ?? null;
  const way = knownGettingThere(own ?? args.gettingThere);
  if (own !== null && (way === "walk" || way === "bike")) return false;
  if (terminal?.drove === true) return true;
  return terminal?.ownTime !== true && way === "drive";
}

/**
 * When a rider who drives reaches the lot: before the scheduled departure by
 * the margin and the park-and-walk minutes (null: none known), and never in
 * the past. `now` is null once the trip is over.
 */
export function reachesLotAt(
  scheduledDeparture: number,
  marginMinutes: number,
  parkAndWalkMinutes: number | null,
  now: number | null,
): number {
  const at = scheduledDeparture - (marginMinutes + (parkAndWalkMinutes ?? 0)) * MINUTE;
  return now === null ? at : Math.max(now, at);
}

/**
 * The usual level for each boat of one day of the timetable. `ats`: when the
 * rider reaches the lot for each, in order; null for a boat they can't take.
 *
 * Flow: docs/flows/parking.md#show-it-on-the-timetable
 */
export function parkingRows(
  doc: ParkingDoc,
  terminal: string,
  ats: readonly (number | null)[],
  opts: { clock: Clock; lang?: Lang },
): ParkingRows {
  const none: ParkingRows = { rows: ats.map(() => null), divider: null, demo: false };
  const lot = doc.lots.find((l) => l.terminal === terminal);
  if (!lot) return none;
  const { clock, lang = "en" } = opts;
  const zone = doc.timeZone;
  let divider: ParkingRows["divider"] = null;
  let room = false;
  const rows = ats.map((instant, index) => {
    if (instant === null) return null;
    const date = localDate(instant, zone);
    const day = usualOn(doc, lot.id, date);
    const minute = minuteIn(instant, zone);
    const percent = day?.level(minute) ?? null;
    const full = day?.fullAt(minute);
    if (!day || percent === null) return null;
    const band = bandOf(percent);
    if (band !== "full") room = true;
    else if (room && !divider && full)
      divider = {
        index,
        label: tr(lang, "parking.lotFullFrom", {
          time: fullTime(instantOn(date, hmOf(full.from), zone), zone, clock, lang),
        }),
      };
    return { percent, band, label: tr(lang, `parking.usual${BAND_KEY[band]}`) };
  });
  return { rows, divider, demo: rows.some((r) => r !== null) && doc.usual?.synthetic === true };
}

/** The headings of the details, in order. */
export const parkingLabels = (lang: Lang = "en") => ({
  price: tr(lang, "parking.labelPrice"),
  pay: tr(lang, "parking.labelPay"),
  spaces: tr(lang, "parking.labelSpaces"),
  full: tr(lang, "parking.labelFull"),
  validate: tr(lang, "parking.labelValidate"),
  source: tr(lang, "parking.labelSource"),
});
