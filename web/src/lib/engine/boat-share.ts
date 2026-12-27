// What a rider shares from Live boats: the words on the picture, the message
// and the link, and what that link says later. Pure; pinned by
// service/fixtures/boat-share/cases.json. A link names a boat and, for an
// arrival, a stop and the timetable's time there: nothing about the rider.

import { type Lang, tr } from "./i18n";
import {
  absoluteDate,
  addDays,
  clockTime,
  fullTime,
  localDate,
  localParts,
  pad2,
  parseInstant,
  zonedInstant,
} from "./time";
import type { Clock } from "./types";

export interface SharedBoat {
  name: string;
  /** When it was last seen. */
  seen: string;
  /** The place it is docked at. */
  dock: string | null;
  /** Its next stop while it is on its way there, and the timetable's time. */
  arrival: { id: string; place: string; due: string } | null;
}

export type ShareKind = "arrival" | "boat";

export interface ShareCard {
  lead: string;
  /** Large: a time or a boat's name. */
  value: string;
  period: string | null;
  detail: string;
  /** An email's subject line. */
  subject: string;
  /** The caption until the rider edits it; the link follows it. */
  text: string;
  url: string;
}

export interface BoatLink {
  boat: string;
  to: string | null;
  /** Local time at the stop, `2026-12-26T1125`. */
  due: string | null;
}

/** A boat's name in a link: `MV Mare Island` is `mare-island`. */
export const boatSlug = (name: string): string =>
  name
    .trim()
    .toLowerCase()
    .replace(/^mv /, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/**
 * The picture's words, the message and the link. An arrival the boat doesn't have falls back to the boat.
 * Flow: docs/flows/share-a-boat.md#say-it-on-the-card
 */
export function shareCard(
  boat: SharedBoat,
  kind: ShareKind,
  timeZone: string,
  clock: Clock,
  origin: string,
  lang: Lang = "en",
): ShareCard {
  const link = `${origin}/boat/${boatSlug(boat.name)}`;
  const { arrival, dock, name } = boat;
  if (kind === "arrival" && arrival) {
    const due = parseInstant(arrival.due);
    const { hour, minute } = localParts(due, timeZone);
    const date = localDate(due, timeZone);
    const time = fullTime(due, timeZone, clock, lang);
    return {
      lead: tr(lang, "share.due", { place: arrival.place }),
      value: clockTime(due, timeZone, clock),
      period: clock === "h24" ? null : tr(lang, hour < 12 ? "time.am" : "time.pm"),
      detail: `${name} · ${absoluteDate(date, lang)}`,
      subject: tr(lang, "share.dueAt", { place: arrival.place, time }),
      text: tr(lang, "share.textArrival", { place: arrival.place, time, boat: name }),
      url: `${link}?to=${arrival.id}&due=${date}T${pad2(hour)}${pad2(minute)}`,
    };
  }
  const seen = parseInstant(boat.seen);
  const lead = dock ? tr(lang, "share.docked", { place: dock }) : tr(lang, "share.out");
  return {
    lead,
    value: name,
    period: null,
    detail: `${absoluteDate(localDate(seen, timeZone), lang)} · ${fullTime(seen, timeZone, clock, lang)}`,
    subject: `${name} · ${lead}`,
    text: dock ? tr(lang, "share.textDocked", { boat: name, place: dock }) : tr(lang, "share.textOut", { boat: name }),
    url: link,
  };
}

/**
 * What another app is given: the rider's caption, then the link.
 * Flow: docs/flows/share-a-boat.md#write-a-caption
 */
export const shareMessage = (caption: string, url: string): string => `${caption.trim()} ${url}`.trim();

const DUE = /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3])([0-5]\d)$/;
const realDate = (date: string) => addDays(date, 0) === date;

/**
 * The boat a link names, read by hand so that every platform reads it alike; null for any other address.
 * Flow: docs/flows/share-a-boat.md#open-the-link
 */
export function parseBoatLink(url: string, origins: readonly string[]): BoatLink | null {
  const origin = origins.find((o) => url.startsWith(`${o}/boat/`));
  if (origin === undefined) return null;
  const [address = ""] = url.slice(origin.length + "/boat/".length).split("#");
  const [path = "", ...rest] = address.split("?");
  const boat = path.replace(/\/$/, "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(boat)) return null;
  const query = rest.join("?").split("&");
  const value = (key: string) => query.find((p) => p.startsWith(`${key}=`))?.slice(key.length + 1) ?? "";
  const to = value("to");
  const due = value("due");
  const date = DUE.exec(due)?.[1];
  const trip = /^[a-z0-9][a-z0-9-]{0,62}$/.test(to) && date !== undefined && realDate(date);
  return { boat, to: trip ? to : null, due: trip ? due : null };
}

/**
 * What a shared arrival says now: due, was due, or the day it was.
 * Flow: docs/flows/share-a-boat.md#never-show-an-old-time-as-one-to-come
 */
export function sharedTrip(
  due: string,
  place: string,
  now: number,
  timeZone: string,
  clock: Clock,
  lang: Lang = "en",
): string | null {
  const [, date, hour, minute] = DUE.exec(due) ?? [];
  if (date === undefined) return null;
  const at = zonedInstant(date, Number(hour), Number(minute), timeZone);
  if (now >= at && localDate(now, timeZone) !== date)
    return tr(lang, "share.tripOver", { date: absoluteDate(date, lang) });
  return tr(lang, now < at ? "share.dueAt" : "share.wasDue", { place, time: fullTime(at, timeZone, clock, lang) });
}
