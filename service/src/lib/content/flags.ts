// The app pack's settings as feature flags the admin API can switch
// (docs/domain/content-packs.md "Switching a setting"). A switch is kept in
// the published index itself, beside the settings of the pack it was laid
// over, so one write changes both and a later publish keeps the switches.
import { isObject } from "../json.ts";
import { isRevision, type Fields } from "./pack.ts";

export type FlagValue = boolean | number;

export interface Flag {
  name: string;
  title: string;
  /** What it does, in a sentence. */
  what: string;
  /** The value in the apps. */
  builtIn: FlagValue;
  /** The apps' own limits for a number. */
  min?: number;
  max?: number;
}

/** Every setting the apps know (`FeatureSettings` in Swift and Kotlin; service/fixtures/content/app.json). */
export const FLAGS: readonly Flag[] = [
  { name: "bay3d", title: "3D map", what: "The 3D map in Live boats. Off leaves the 2D map.", builtIn: true },
  { name: "likelyBoat", title: "Likely boat", what: "The boat likely to run a ferry.", builtIn: true },
  {
    name: "parking",
    title: "Parking",
    what: "The parking line, the lots in the timetable and the reminder to pay.",
    builtIn: true,
  },
  { name: "tripCheck", title: "Trip question", what: "The question after a trip.", builtIn: true },
  { name: "rating", title: "Store rating", what: "The ask for a store rating.", builtIn: true },
  {
    name: "ratingDays",
    title: "Days before the rating ask",
    what: "Days of use before the ask for a store rating.",
    builtIn: 5,
    min: 1,
    max: 60,
  },
  {
    name: "ratingAlerts",
    title: "Alerts before the rating ask",
    what: "Leave alerts set before the ask for a store rating.",
    builtIn: 3,
    min: 1,
    max: 50,
  },
];

export const flagNamed = (name: string): Flag | undefined => FLAGS.find((f) => f.name === name);

/** Whether the apps would use this value. */
export function allows(flag: Flag, value: unknown): value is FlagValue {
  if (typeof flag.builtIn === "boolean") return typeof value === "boolean";
  return Number.isInteger(value) && Number(value) >= (flag.min ?? 0) && Number(value) <= (flag.max ?? Infinity);
}

/**
 * The first revision a switch publishes. Committed packs count up from 1, so
 * no app build ever bundles a higher one and drops a switch that is on.
 */
const SWITCHED = 1_000_000;

/** The pack that was published, without the switches laid over it. */
export interface Base {
  revision: number;
  settings: Fields;
}
export function baseOf(index: Fields): Base {
  const { base, revision, settings } = index;
  if (isObject(base) && isRevision(base.revision) && isObject(base.settings))
    return { revision: base.revision, settings: base.settings };
  return { revision: Number(revision), settings: isObject(settings) ? settings : {} };
}

/** The switches laid over the published pack, or null when none was ever set. */
export const switchesOf = (index: Fields): Fields | null => (isObject(index.switches) ? index.switches : null);

const lay = (index: Fields, base: Base, switches: Fields, revision: number): Fields => ({
  ...index,
  revision,
  settings: { ...base.settings, ...switches },
  base,
  switches,
});

/** The published index with one switch set, or taken off with null. Null when that changes nothing. */
export function withSwitch(index: Fields, name: string, value: FlagValue | null): Fields | null {
  const { [name]: before, ...others } = switchesOf(index) ?? {};
  if ((before ?? null) === value) return null;
  const switches = value === null ? others : { ...others, [name]: value };
  return lay(index, baseOf(index), switches, Math.max(Number(index.revision), SWITCHED) + 1);
}

/** A committed index as it is published over `live`: with the switches `live` has, under a higher revision. */
export function keepSwitches(committed: Fields, live: Fields): Fields {
  const switches = switchesOf(live);
  if (!switches) return committed;
  const base = baseOf(committed);
  return lay(committed, base, switches, Math.max(Number(live.revision) + 1, base.revision));
}

export interface FlagState extends Flag {
  /** What an app that has the published pack uses. */
  value: FlagValue;
  /** Where the value comes from: the app itself, the pack as committed, or a switch. */
  setBy: "app" | "pack" | "admin";
}

/** Every flag as the apps read it from this index. An unusable value is left out, as the apps do. */
export function flagStates(index: Fields | null): FlagState[] {
  const switches = (index && switchesOf(index)) ?? {};
  const settings = index ? baseOf(index).settings : {};
  return FLAGS.map((flag): FlagState => {
    const switched = switches[flag.name];
    if (allows(flag, switched)) return { ...flag, value: switched, setBy: "admin" };
    const packed = settings[flag.name];
    if (allows(flag, packed)) return { ...flag, value: packed, setBy: "pack" };
    return { ...flag, value: flag.builtIn, setBy: "app" };
  });
}
