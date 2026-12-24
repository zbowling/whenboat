// Invented parking counts for development and tests: the same instant always
// gives the same counts. Every lot holds 100 spaces here, unlike any real lot.

import type { ParkingProvider } from "./provider.ts";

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
