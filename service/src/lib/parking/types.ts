// Terminal parking (docs/domain/parking.md): the City's rules, and readings of
// how full a lot is. A reading's method decides what may be said from it, so
// paid sessions and past counts are never served as a live number.

import type { ISODate, ISODateTime } from "../types.ts";

export const SPACE_TYPES = ["general", "ada", "ev", "adaEv", "motorcycle", "reserved"] as const;
export type SpaceType = (typeof SPACE_TYPES)[number];

export const COUNT_TYPES = [
  "occupiedSpaces",
  "openSpaces",
  "arrivals",
  "departures",
  "activePaidSessions",
  "sessionStarts",
] as const;
export type CountType = (typeof COUNT_TYPES)[number];

/** How a count was made, and the only kinds of count it can make. */
export const METHOD_COUNTS = {
  sensor: ["occupiedSpaces", "openSpaces"],
  gateCount: ["occupiedSpaces", "openSpaces", "arrivals", "departures"],
  manualCount: ["occupiedSpaces", "openSpaces", "arrivals", "departures"],
  payments: ["activePaidSessions", "sessionStarts"],
} as const satisfies Record<string, readonly CountType[]>;
export type Method = keyof typeof METHOD_COUNTS;

/** `suspect`: outside what the lot can hold; kept, never served. `withdrawn`: takes back the record it supersedes. */
export type Quality = "ok" | "suspect" | "withdrawn";

export interface ParkingRecord {
  id: string;
  synthetic: boolean;
  lot: string;
  spaceType: SpaceType;
  countType: CountType;
  /** Null only when withdrawn. */
  value: number | null;
  /** Spaces of this type in use that day, so a closure never rewrites older readings. Null: unknown. */
  effectiveCapacity: number | null;
  /** When the count was true. */
  interval: { start: ISODateTime; end: ISODateTime };
  /** When the source recorded it. */
  collectedAt: ISODateTime;
  /** When WhenBoat received it. */
  ingestedAt: ISODateTime;
  source: { id: string; version: string };
  method: Method;
  quality: Quality;
  /** The part of the lot and interval the count saw, 0 to 1. */
  coverage: number;
  /** The record this one corrects. */
  supersedes: string | null;
}

export interface PaidHours {
  /** ISO weekdays, Monday = 1. */
  days: number[];
  /** Lot-local HH:MM; `start` is included and `end` is not. */
  start: string;
  end: string;
  hourlyCents: number;
  dailyCents: number;
  /** Added to each payment made by phone. */
  mobileFeeCents: number;
}

export interface ParkingRule {
  /** The first date the rule is known to hold. No rule for a date means the price is unknown, never free. */
  from: ISODate;
  /** The first date it no longer holds. Null: open. */
  until: ISODate | null;
  /** Empty: free at all times. */
  paid: PaidHours[];
  /** Kinds of space that are free during paid hours too. */
  exempt?: SpaceType[];
  /** Dates on which the price is unknown: holidays the source says nothing about. */
  unknownOn: ISODate[];
}

/** The ways to pay the source or the lot's own signs give. */
export interface ParkingPay {
  machine: boolean;
  app: string | null;
  /** Text `word` to `to`, then give `zone`. */
  text: { word: string; to: string; zone: string } | null;
}

export interface ParkingLot {
  id: string;
  /** Terminal slug. */
  terminal: string;
  /** Car spaces, `ev` among them. Null: the source gives no number. */
  spaces: { cars: number; ev: number | null; ada: number | null; motorcycles: number | null };
  rules: ParkingRule[];
  /** Absent: not known, or always free. */
  pay?: ParkingPay;
  source: { name: string; url: string; checked: ISODate };
}

/** A garage beside the terminal where a ferry rider's parking ticket is validated, at the dock or on the boat. */
export interface ParkingGarage {
  id: string;
  /** Terminal slug. */
  terminal: string;
  /** As on its sign: number and street. */
  address: string;
  /** Hours a validated ticket parks free. */
  freeHours: number;
  /** Whether a car may stay the night. */
  overnight: boolean;
  source: ParkingLot["source"];
}

/** A lot in the region config. `evidence` notes what was read, and isn't published. */
export type LotConfig = ParkingLot & { evidence?: string };

export interface ParkingConfig {
  /** Deployments (`ENVIRONMENT`) that serve parking. */
  enabledIn: string[];
  lots: LotConfig[];
  garages: ParkingGarage[];
}

/** How full one lot usually is on some weekdays, from past counts. */
export interface UsualLevels {
  lot: string;
  /** ISO weekdays that were counted, Monday = 1. No other day has a level. */
  days: number[];
  /** The first and last date counted. */
  from: ISODate;
  to: ISODate;
  daysCounted: number;
  /** Holidays: a counted weekday says nothing about them. */
  notOn: ISODate[];
  /** Lot-local HH:MM of the first level. */
  start: string;
  stepMinutes: number;
  /** Percent of the spaces taken, one for each step. */
  levels: number[];
}

/** `keys.parkingUsual`: read by the API. */
export interface StoredUsual {
  schema: 1;
  synthetic: boolean;
  profiles: UsualLevels[];
}

/** `keys.parkingLive`: written by `refreshParking`, read by the API. */
export interface StoredParking {
  schema: 1;
  synthetic: boolean;
  source: string;
  /** Seconds between the source's own updates. */
  refreshSeconds: number;
  checkedAt: ISODateTime;
  records: ParkingRecord[];
}

export type ParkingReading = Omit<ParkingRecord, "synthetic" | "supersedes" | "value" | "quality"> & {
  value: number;
  /** The reading may be called live before this instant, and never from it on. */
  liveUntil: ISODateTime;
};

export interface ParkingDoc {
  apiVersion: 1;
  region: string;
  timeZone: string;
  lots: ParkingLot[];
  /** Apart from `lots`, which older apps show a size and an unconditional price for. */
  garages: ParkingGarage[];
  live: {
    /** `off`: no source. `unavailable`: a source with no reading fresh enough. */
    status: "off" | "live" | "unavailable";
    synthetic: boolean;
    checkedAt: ISODateTime | null;
    readings: ParkingReading[];
  };
  /** Empty where no lot has been counted. */
  usual: { synthetic: boolean; profiles: UsualLevels[] };
}
