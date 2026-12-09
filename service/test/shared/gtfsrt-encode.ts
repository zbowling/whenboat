// Test-only GTFS-Realtime encoder: turns the JSON fixtures in
// fixtures/realtime/*.json into protobuf bytes (the fields our decoder reads).

const TRIP_REL: Record<string, number> = {
  SCHEDULED: 0,
  ADDED: 1,
  UNSCHEDULED: 2,
  CANCELED: 3,
  DUPLICATED: 6,
  DELETED: 7,
};
const STOP_REL: Record<string, number> = { SCHEDULED: 0, SKIPPED: 1, NO_DATA: 2 };
const EFFECT: Record<string, number> = {
  NO_SERVICE: 1,
  REDUCED_SERVICE: 2,
  SIGNIFICANT_DELAYS: 3,
  DETOUR: 4,
  OTHER_EFFECT: 7,
  ACCESSIBILITY_ISSUE: 11,
};

export interface FixtureTrip {
  tripId?: string;
  routeId?: string;
  startDate?: string;
  scheduleRelationship?: keyof typeof TRIP_REL;
}

export interface FixtureEntity {
  id: string;
  isDeleted?: boolean;
  tripUpdate?: {
    trip: FixtureTrip;
    timestamp?: number;
    delay?: number;
    /** VehicleDescriptor id: a length-delimited field the decoder skips. */
    vehicleId?: string;
    stopTimeUpdates?: {
      stopSequence?: number;
      stopId?: string;
      arrival?: { delay?: number; time?: number };
      departure?: { delay?: number; time?: number };
      scheduleRelationship?: keyof typeof STOP_REL;
    }[];
  };
  alert?: {
    activePeriods?: { start?: number; end?: number }[];
    informedEntities?: { agencyId?: string; routeId?: string; stopId?: string; trip?: FixtureTrip }[];
    effect?: keyof typeof EFFECT;
    url?: { text: string; language?: string }[];
    headerText?: { text: string; language?: string }[];
    descriptionText?: { text: string; language?: string }[];
    /** Fields the decoder skips (511 sends them after the description). */
    ttsHeaderText?: { text: string; language?: string }[];
    ttsDescriptionText?: { text: string; language?: string }[];
  };
}

export interface FixtureFeed {
  description?: string;
  header: { timestamp?: number; incrementality?: number };
  entities: FixtureEntity[];
}

const encoder = new TextEncoder();

class Writer {
  readonly out: number[] = [];

  varint(n: number | bigint): void {
    let v = typeof n === "bigint" ? n : BigInt(Math.trunc(n));
    if (v < 0n) v = BigInt.asUintN(64, v);
    do {
      let b = Number(v & 0x7fn);
      v >>= 7n;
      if (v > 0n) b |= 0x80;
      this.out.push(b);
    } while (v > 0n);
  }

  tag(field: number, wire: number): void {
    this.varint(field * 8 + wire);
  }

  uint(field: number, n: number | undefined): void {
    if (n === undefined) return;
    this.tag(field, 0);
    this.varint(n);
  }

  string(field: number, s: string | undefined): void {
    if (s === undefined) return;
    const b = encoder.encode(s);
    this.tag(field, 2);
    this.varint(b.length);
    this.out.push(...b);
  }

  message(field: number, build: (w: Writer) => void): void {
    const w = new Writer();
    build(w);
    this.tag(field, 2);
    this.varint(w.out.length);
    this.out.push(...w.out);
  }
}

function trip(w: Writer, t: FixtureTrip): void {
  w.string(1, t.tripId);
  w.string(3, t.startDate);
  if (t.scheduleRelationship) w.uint(4, TRIP_REL[t.scheduleRelationship]);
  w.string(5, t.routeId);
}

function translated(w: Writer, field: number, list: { text: string; language?: string }[] | undefined): void {
  if (!list) return;
  w.message(field, (m) => {
    for (const t of list)
      m.message(1, (x) => {
        x.string(1, t.text);
        x.string(2, t.language);
      });
  });
}

export function encodeFeed(feed: FixtureFeed): Uint8Array {
  const w = new Writer();
  w.message(1, (h) => {
    h.string(1, "2.0");
    h.uint(2, feed.header.incrementality ?? 0);
    h.uint(3, feed.header.timestamp);
  });
  for (const e of feed.entities) {
    w.message(2, (m) => {
      m.string(1, e.id);
      if (e.isDeleted) m.uint(2, 1);
      if (e.tripUpdate) {
        const u = e.tripUpdate;
        m.message(3, (tu) => {
          tu.message(1, (t) => {
            trip(t, u.trip);
          });
          if (u.vehicleId !== undefined) {
            const id = u.vehicleId;
            tu.message(3, (v) => {
              v.string(1, id);
            });
          }
          for (const s of u.stopTimeUpdates ?? []) {
            tu.message(2, (st) => {
              st.uint(1, s.stopSequence);
              for (const [field, ev] of [
                [2, s.arrival],
                [3, s.departure],
              ] as const) {
                if (ev)
                  st.message(field, (x) => {
                    if (ev.delay !== undefined) {
                      x.tag(1, 0);
                      x.varint(ev.delay);
                    }
                    x.uint(2, ev.time);
                  });
              }
              st.string(4, s.stopId);
              if (s.scheduleRelationship) st.uint(5, STOP_REL[s.scheduleRelationship]);
            });
          }
          tu.uint(4, u.timestamp);
          if (u.delay !== undefined) {
            tu.tag(5, 0);
            tu.varint(u.delay);
          }
        });
      }
      if (e.alert) {
        const a = e.alert;
        m.message(5, (al) => {
          for (const p of a.activePeriods ?? [])
            al.message(1, (x) => {
              x.uint(1, p.start);
              x.uint(2, p.end);
            });
          for (const ie of a.informedEntities ?? []) {
            al.message(5, (x) => {
              x.string(1, ie.agencyId);
              x.string(2, ie.routeId);
              const sel = ie.trip;
              if (sel) {
                x.message(4, (t) => {
                  trip(t, sel);
                });
              }
              x.string(5, ie.stopId);
            });
          }
          if (a.effect) al.uint(7, EFFECT[a.effect]);
          translated(al, 8, a.url);
          translated(al, 10, a.headerText);
          translated(al, 11, a.descriptionText);
          translated(al, 12, a.ttsHeaderText);
          translated(al, 13, a.ttsDescriptionText);
        });
      }
    });
  }
  return new Uint8Array(w.out);
}
