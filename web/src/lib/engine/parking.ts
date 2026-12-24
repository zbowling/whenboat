// What a rider reads about parking at a terminal (docs/domain/parking.md
// "What a rider reads"). Pure; pinned by service/fixtures/parking/cases.json
// `text`. Swift and Kotlin build the same text. Parking never changes an
// answer, a row or a leave alert.

import { type Lang, listOf, said, tr } from "./i18n";
import {
  absoluteDate,
  dayKind,
  dayLabel,
  daysBetween,
  fullTime,
  isoWeekday,
  localDate,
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
export interface ParkingReading {
  lot: string;
  spaceType: string;
  countType: string;
  value: number;
  effectiveCapacity: number | null;
  interval: { start: string; end: string };
  liveUntil: string;
}
/** `GET /parking` (service/contracts/openapi.yaml `Parking`), the fields the text reads. */
export interface ParkingDoc {
  timeZone: string;
  lots: ParkingLot[];
  live: { status: string; synthetic: boolean; readings: ParkingReading[] };
}

export interface ParkingFacts {
  price: string[];
  /** Empty where the ways to pay aren't known or there is nothing to pay. */
  pay: string[];
  spaces: string[];
  full: string[];
  source: string[];
  sourceUrl: string;
}
export interface ParkingText {
  /** `live`: the line is a live count. `rules`: it is the lot's price and size. */
  kind: "live" | "rules";
  title: string;
  detail: string | null;
  spoken: string;
  facts: ParkingFacts;
  /** An invented reading is shown: mark it Demo. */
  demo: boolean;
  /** When a live reading's words next change; null without one. */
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

/** The rule that holds on `date`, or null: then the price is unknown, never free. */
function ruleOn(lot: ParkingLot, date: string, now: number, fetchedAt: number, today: string): ParkingRule | null {
  if (now - fetchedAt > COPY_MAX_MS || daysBetween(lot.source.checked, today) > CHECKED_MAX_DAYS) return null;
  const rule = lot.rules.find((r) => r.from <= date && (r.until === null || date < r.until));
  return rule && !rule.unknownOn.includes(date) ? rule : null;
}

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

/**
 * The parking line for a terminal and its details, or null where no lot is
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
  if (!lot) return null;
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

  const live = general !== null && opts.at - now <= LIVE_AHEAD_MS;
  let shown = price();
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
  return {
    kind: live ? "live" : "rules",
    ...shown,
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
      full: general ? full : [tr(lang, "parking.noData")],
      source: [
        tr(lang, "parking.checked", {
          name: lot.source.name,
          date: absoluteDate(lot.source.checked, lang),
          year: lot.source.checked.slice(0, 4),
        }),
      ],
      sourceUrl: lot.source.url,
    },
    demo: general !== null && doc.live.synthetic,
    nextChange: general
      ? Math.min(...counts.flatMap((c) => [c.until, c.observed + (ageOf(c.observed) + 1) * MINUTE]))
      : null,
  };
}

/** The headings of the details, in order. */
export const parkingLabels = (lang: Lang = "en") => ({
  price: tr(lang, "parking.labelPrice"),
  pay: tr(lang, "parking.labelPay"),
  spaces: tr(lang, "parking.labelSpaces"),
  full: tr(lang, "parking.labelFull"),
  source: tr(lang, "parking.labelSource"),
});
