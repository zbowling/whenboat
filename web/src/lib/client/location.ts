// Where the rider is, once (docs/domain/travel-time.md, "Opt-in and
// permissions" and "Lookup: fix → band", Input). The board's only door to the
// browser's Geolocation API, behind an interface so tests inject their own.
// One-shot fixes only (`getCurrentPosition`, never `watchPosition`), and
// the browser's GeolocationPosition never leaves this file: the adapter turns
// it into the engine's Fix (integer microdegrees, stamped through the
// injected clock) and drops it. Nothing here stores, logs or sends anything.

import type { Fix } from "../engine/travel";

/**
 * The grant, as the Permissions API reports it: `unknown` without that API.
 * `prompt` doesn't prove a lapse (Safari says `prompt` until a page has used
 * the API), so only `granted` allows a fix the rider didn't tap for.
 */
export type Access = "granted" | "prompt" | "denied" | "unknown";

/** One fix's outcome: a fix, nothing usable (timeout, unavailable, no accuracy), or the browser said no. */
export type FixResult = { kind: "fix"; fix: Fix } | { kind: "noFix" } | { kind: "denied" };

export interface LocationProvider {
  /** A secure context with `navigator.geolocation`: without it the board has no location section. */
  readonly supported: boolean;
  /** The grant right now. Never prompts. */
  access(): Promise<Access>;
  /** Calls `onChange` whenever the grant changes (the Permissions API's `change`). */
  watchAccess(onChange: (a: Access) => void): void;
  /**
   * One fix. The browser asks for the permission only when this is called
   * synchronously inside a tap, so callers never await anything first. The
   * browser can't cancel it; a caller that no longer wants the answer drops it.
   */
  currentFix(): Promise<FixResult>;
}

/**
 * `{ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }`: a fresh,
 * precise fix within the 15 s timeout (waterfront Wi-Fi is sparse, and a
 * cell or IP fix would be `rough` exactly where barriers matter).
 */
export const FIX_OPTIONS: Readonly<PositionOptions> = Object.freeze({
  enableHighAccuracy: true,
  timeout: 15_000,
  maximumAge: 0,
});

/** `floor(deg × 1e6 + 0.5)`: degrees to the engine's integer microdegrees (negatives round half up too). */
export const toE6 = (degrees: number): number => Math.floor(degrees * 1e6 + 0.5);

/** The parts of a reading the adapter reads (a GeolocationPosition's coords and timestamp). */
export interface Reading {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  speed: number | null;
  /** Epoch ms, from the browser's clock. */
  timestamp: number;
}

/**
 * The adapter (travel-time.md, "Input"): a reading → the engine's Fix, or
 * null for `noFix` (no accuracy, or accuracy ≤ 0). The fix's age is measured
 * against the injected `now` (`now − timestamp`) and passed unclamped, so a
 * reading from the future gives a future `observedAt` and the engine
 * decides. Speed is null when unknown (null, NaN or negative).
 */
export function toFix(r: Reading, now: number): Fix | null {
  const accuracy = r.accuracy;
  if (accuracy === null || !Number.isFinite(accuracy) || accuracy <= 0) return null;
  if (!Number.isFinite(r.latitude) || !Number.isFinite(r.longitude) || !Number.isFinite(r.timestamp)) return null;
  const age = now - r.timestamp;
  const speed = r.speed;
  return {
    latE6: toE6(r.latitude),
    lonE6: toE6(r.longitude),
    accuracyMeters: accuracy,
    speedMps: speed !== null && Number.isFinite(speed) && speed >= 0 ? speed : null,
    observedAt: now - age,
    injected: false,
  };
}

const ACCESS: readonly Access[] = ["granted", "prompt", "denied"];
const asAccess = (s: string): Access => (ACCESS.includes(s as Access) ? (s as Access) : "unknown");

/**
 * The browser's Geolocation API. `now` is the clock provider: the board's
 * only clock, read once when a reading arrives.
 */
export function browserLocation(now: () => number): LocationProvider {
  const geo =
    typeof window !== "undefined" && window.isSecureContext && "geolocation" in navigator
      ? navigator.geolocation
      : null;
  const status = (): Promise<PermissionStatus | null> =>
    geo && "permissions" in navigator
      ? navigator.permissions.query({ name: "geolocation" }).catch(() => null)
      : Promise.resolve(null);
  return {
    supported: geo !== null,
    async access() {
      if (!geo) return "denied";
      const s = await status();
      return s ? asAccess(s.state) : "unknown";
    },
    watchAccess(onChange) {
      void status().then((s) => {
        s?.addEventListener("change", () => {
          onChange(asAccess(s.state));
        });
      });
    },
    currentFix() {
      return new Promise<FixResult>((resolve) => {
        if (!geo) {
          resolve({ kind: "denied" });
          return;
        }
        try {
          // Synchronous inside the caller's tap: the only call that may raise the prompt.
          geo.getCurrentPosition(
            (p) => {
              const fix = toFix(
                {
                  latitude: p.coords.latitude,
                  longitude: p.coords.longitude,
                  accuracy: p.coords.accuracy,
                  speed: p.coords.speed,
                  timestamp: p.timestamp,
                },
                now(),
              );
              resolve(fix ? { kind: "fix", fix } : { kind: "noFix" });
            },
            // PERMISSION_DENIED (1) is the browser's no, a policy block or an insecure context;
            // POSITION_UNAVAILABLE (2) and TIMEOUT (3) are no fix this time.
            (e) => {
              resolve(e.code === 1 ? { kind: "denied" } : { kind: "noFix" });
            },
            FIX_OPTIONS,
          );
        } catch {
          resolve({ kind: "noFix" });
        }
      });
    },
  };
}
