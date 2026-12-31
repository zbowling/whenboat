// Invented parking counts for development and tests: the same instant always
// gives the same counts. Every lot holds 100 spaces here, unlike any real lot.
// Production refuses them (docs/domain/parking.md "Live counts").

import type { ParkingProvider } from "./provider.ts";
import type { LotConfig } from "./types.ts";

const REFRESH_SECONDS = 300;
const CAPACITY = 100;

export const syntheticParking: ParkingProvider = {
  id: "synthetic",
  synthetic: true,
  refreshSeconds: REFRESH_SECONDS,
  fetch({ lots, now }) {
    const step = REFRESH_SECONDS * 1000;
    const slot = Math.floor(now / step);
    const iso = (n: number) => new Date(n * step).toISOString();
    return Promise.resolve(
      lots.map((lot, i) => ({
        id: `synthetic-${lot.id}-${slot}`,
        lot: lot.id,
        spaceType: "general",
        countType: "occupiedSpaces",
        value: 40 + ((slot + i * 13) % 60),
        effectiveCapacity: CAPACITY,
        interval: { start: iso(slot - 1), end: iso(slot) },
        collectedAt: iso(slot),
        source: { id: "synthetic", version: "1" },
        method: "sensor",
        quality: "ok",
        coverage: 1,
        supersedes: null,
      })),
    );
  },
};

/** Invented usual levels, Tuesday to Thursday, for `readUsuals`: each lot fills a little later than the one before it. */
export const syntheticUsual = (lots: readonly Pick<LotConfig, "id">[]) =>
  lots.map((lot, i) => ({
    lot: lot.id,
    days: [2, 3, 4],
    from: "2026-10-06",
    to: "2026-11-19",
    daysCounted: 12,
    start: "05:30",
    stepMinutes: 30,
    levels: [10, 20, 35, 55, 80, 90, 100, 100, 100, 100, 100, 95, 80, 60, 40, 25].map((n) => Math.max(0, n - i * 15)),
  }));
