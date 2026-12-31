// GTFS-Realtime FeedMessage decoder for the fields WhenBoat uses
// (gtfs-realtime.proto). 511's feeds say `gtfs_realtime_version` "1.0"; the
// fields read here are the same in 1.0 and 2.0. Unknown fields are skipped.
// Which feeds they are: docs/data-pipeline.md "511 requests".

import { Reader, WIRE } from "./protobuf.ts";

export const TripRelationship = {
  SCHEDULED: 0,
  ADDED: 1,
  UNSCHEDULED: 2,
  CANCELED: 3,
  REPLACEMENT: 5,
  DUPLICATED: 6,
  DELETED: 7,
} as const;
export const StopRelationship = { SCHEDULED: 0, SKIPPED: 1, NO_DATA: 2, UNSCHEDULED: 3 } as const;

export const EFFECTS: Record<number, string> = {
  1: "NO_SERVICE",
  2: "REDUCED_SERVICE",
  3: "SIGNIFICANT_DELAYS",
  4: "DETOUR",
  5: "ADDITIONAL_SERVICE",
  6: "MODIFIED_SERVICE",
  7: "OTHER_EFFECT",
  8: "UNKNOWN_EFFECT",
  9: "STOP_MOVED",
  10: "NO_EFFECT",
  11: "ACCESSIBILITY_ISSUE",
};

export interface RtTripDescriptor {
  tripId: string | null;
  routeId: string | null;
  startDate: string | null;
  startTime: string | null;
  relationship: number;
}

export interface RtStopTimeEvent {
  delay: number | null;
  time: number | null;
}

export interface RtStopTimeUpdate {
  stopSequence: number | null;
  stopId: string | null;
  arrival: RtStopTimeEvent | null;
  departure: RtStopTimeEvent | null;
  relationship: number;
}

export interface RtTripUpdate {
  trip: RtTripDescriptor;
  stopTimeUpdates: RtStopTimeUpdate[];
  timestamp: number | null;
  delay: number | null;
}

export interface RtTranslation {
  text: string;
  language: string | null;
}

export interface RtEntitySelector {
  agencyId: string | null;
  routeId: string | null;
  stopId: string | null;
  trip: RtTripDescriptor | null;
}

export interface RtAlert {
  activePeriods: { start: number | null; end: number | null }[];
  informed: RtEntitySelector[];
  effect: number | null;
  url: RtTranslation[];
  header: RtTranslation[];
  description: RtTranslation[];
}

export interface RtEntity {
  id: string;
  isDeleted: boolean;
  tripUpdate: RtTripUpdate | null;
  alert: RtAlert | null;
}

export interface RtFeed {
  version: string | null;
  incrementality: number;
  /** Upstream observation time, POSIX seconds. */
  timestamp: number | null;
  entities: RtEntity[];
}

function tripDescriptor(r: Reader): RtTripDescriptor {
  const t: RtTripDescriptor = { tripId: null, routeId: null, startDate: null, startTime: null, relationship: 0 };
  while (!r.done) {
    const { field, wire } = r.tag();
    if (field === 1 && wire === WIRE.LEN) t.tripId = r.string();
    else if (field === 2 && wire === WIRE.LEN) t.startTime = r.string();
    else if (field === 3 && wire === WIRE.LEN) t.startDate = r.string();
    else if (field === 4 && wire === WIRE.VARINT) t.relationship = r.varint();
    else if (field === 5 && wire === WIRE.LEN) t.routeId = r.string();
    else r.skip(wire);
  }
  return t;
}

function stopTimeEvent(r: Reader): RtStopTimeEvent {
  const e: RtStopTimeEvent = { delay: null, time: null };
  while (!r.done) {
    const { field, wire } = r.tag();
    if (field === 1 && wire === WIRE.VARINT) e.delay = r.int32();
    else if (field === 2 && wire === WIRE.VARINT) e.time = r.varint();
    else r.skip(wire);
  }
  return e;
}

function stopTimeUpdate(r: Reader): RtStopTimeUpdate {
  const u: RtStopTimeUpdate = { stopSequence: null, stopId: null, arrival: null, departure: null, relationship: 0 };
  while (!r.done) {
    const { field, wire } = r.tag();
    if (field === 1 && wire === WIRE.VARINT) u.stopSequence = r.varint();
    else if (field === 2 && wire === WIRE.LEN) u.arrival = stopTimeEvent(r.message());
    else if (field === 3 && wire === WIRE.LEN) u.departure = stopTimeEvent(r.message());
    else if (field === 4 && wire === WIRE.LEN) u.stopId = r.string();
    else if (field === 5 && wire === WIRE.VARINT) u.relationship = r.varint();
    else r.skip(wire);
  }
  return u;
}

function tripUpdate(r: Reader): RtTripUpdate {
  const u: RtTripUpdate = {
    trip: { tripId: null, routeId: null, startDate: null, startTime: null, relationship: 0 },
    stopTimeUpdates: [],
    timestamp: null,
    delay: null,
  };
  while (!r.done) {
    const { field, wire } = r.tag();
    if (field === 1 && wire === WIRE.LEN) u.trip = tripDescriptor(r.message());
    else if (field === 2 && wire === WIRE.LEN) u.stopTimeUpdates.push(stopTimeUpdate(r.message()));
    else if (field === 4 && wire === WIRE.VARINT) u.timestamp = r.varint();
    else if (field === 5 && wire === WIRE.VARINT) u.delay = r.int32();
    else r.skip(wire);
  }
  return u;
}

function translated(r: Reader): RtTranslation[] {
  const out: RtTranslation[] = [];
  while (!r.done) {
    const { field, wire } = r.tag();
    if (field === 1 && wire === WIRE.LEN) {
      const t = r.message();
      const tr: RtTranslation = { text: "", language: null };
      while (!t.done) {
        const tag = t.tag();
        if (tag.field === 1 && tag.wire === WIRE.LEN) tr.text = t.string();
        else if (tag.field === 2 && tag.wire === WIRE.LEN) tr.language = t.string();
        else t.skip(tag.wire);
      }
      out.push(tr);
    } else r.skip(wire);
  }
  return out;
}

function entitySelector(r: Reader): RtEntitySelector {
  const s: RtEntitySelector = { agencyId: null, routeId: null, stopId: null, trip: null };
  while (!r.done) {
    const { field, wire } = r.tag();
    if (field === 1 && wire === WIRE.LEN) s.agencyId = r.string();
    else if (field === 2 && wire === WIRE.LEN) s.routeId = r.string();
    else if (field === 4 && wire === WIRE.LEN) s.trip = tripDescriptor(r.message());
    else if (field === 5 && wire === WIRE.LEN) s.stopId = r.string();
    else r.skip(wire);
  }
  return s;
}

function alert(r: Reader): RtAlert {
  const a: RtAlert = { activePeriods: [], informed: [], effect: null, url: [], header: [], description: [] };
  while (!r.done) {
    const { field, wire } = r.tag();
    if (field === 1 && wire === WIRE.LEN) {
      const p = r.message();
      const period = { start: null as number | null, end: null as number | null };
      while (!p.done) {
        const tag = p.tag();
        if (tag.field === 1 && tag.wire === WIRE.VARINT) period.start = p.varint();
        else if (tag.field === 2 && tag.wire === WIRE.VARINT) period.end = p.varint();
        else p.skip(tag.wire);
      }
      a.activePeriods.push(period);
    } else if (field === 5 && wire === WIRE.LEN) a.informed.push(entitySelector(r.message()));
    else if (field === 7 && wire === WIRE.VARINT) a.effect = r.varint();
    else if (field === 8 && wire === WIRE.LEN) a.url = translated(r.message());
    else if (field === 10 && wire === WIRE.LEN) a.header = translated(r.message());
    else if (field === 11 && wire === WIRE.LEN) a.description = translated(r.message());
    else r.skip(wire);
  }
  return a;
}

export function decodeFeed(bytes: Uint8Array): RtFeed {
  const r = new Reader(bytes);
  const feed: RtFeed = { version: null, incrementality: 0, timestamp: null, entities: [] };
  while (!r.done) {
    const { field, wire } = r.tag();
    if (field === 1 && wire === WIRE.LEN) {
      const h = r.message();
      while (!h.done) {
        const tag = h.tag();
        if (tag.field === 1 && tag.wire === WIRE.LEN) feed.version = h.string();
        else if (tag.field === 2 && tag.wire === WIRE.VARINT) feed.incrementality = h.varint();
        else if (tag.field === 3 && tag.wire === WIRE.VARINT) feed.timestamp = h.varint();
        else h.skip(tag.wire);
      }
    } else if (field === 2 && wire === WIRE.LEN) {
      const e = r.message();
      const ent: RtEntity = { id: "", isDeleted: false, tripUpdate: null, alert: null };
      while (!e.done) {
        const tag = e.tag();
        if (tag.field === 1 && tag.wire === WIRE.LEN) ent.id = e.string();
        else if (tag.field === 2 && tag.wire === WIRE.VARINT) ent.isDeleted = e.varint() !== 0;
        else if (tag.field === 3 && tag.wire === WIRE.LEN) ent.tripUpdate = tripUpdate(e.message());
        else if (tag.field === 5 && tag.wire === WIRE.LEN) ent.alert = alert(e.message());
        else e.skip(tag.wire);
      }
      feed.entities.push(ent);
    } else r.skip(wire);
  }
  return feed;
}
