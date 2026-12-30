// `More exact times` (docs/domain/travel-time.md "More exact times"): the
// rider's yes or no, and the router's answers for the rounded points it was
// asked about. Both live in this browser's storage and nowhere else; the
// answers go when the switch, or location, is turned off.

import type { RoutedPaths } from "../engine/arrive";
import type { PointE6 } from "../engine/exact";
import { readRoutes, type Routes } from "./ends";
import { isRecord, type KV, readJSON, writeJSON } from "./storage";

export const EXACT_KEY = "wb:exact";
export const WAYS_KEY = "wb:ways";
export const KEPT = { answers: 40, days: 30 } as const;

/** The router's answer from one rounded point to one terminal. */
export interface KeptAnswer {
  terminal: string;
  point: PointE6;
  routes: Record<"walk" | "bike" | "drive", RoutedPaths | null>;
  at: number;
}

/** The rider's answer to the question, or null before they gave one. */
export function loadExact(kv: KV): boolean | null {
  const x = readJSON(kv, EXACT_KEY);
  return isRecord(x) && typeof x.on === "boolean" ? x.on : null;
}
export const saveExact = (kv: KV, on: boolean): boolean => writeJSON(kv, EXACT_KEY, { on });

const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
const e6 = (x: unknown, most: number): x is number => Number.isInteger(x) && Math.abs(x as number) <= most;

function readKept(x: unknown): KeptAnswer | null {
  if (!isRecord(x) || typeof x.terminal !== "string" || !SLUG.test(x.terminal)) return null;
  const [lat, lon] = Array.isArray(x.point) ? (x.point as unknown[]) : [];
  const routes = readRoutes(x.routes);
  if (!e6(lat, 90_000_000) || !e6(lon, 180_000_000) || !routes || typeof x.at !== "number") return null;
  return { terminal: x.terminal, point: [lat, lon], routes, at: x.at };
}

const counts = (a: KeptAnswer, now: number) => a.at <= now && now - a.at < KEPT.days * 86_400_000;

/** Whether any is too old to use: load them again, which also deletes it from storage. */
export const expired = (kept: readonly KeptAnswer[], now: number): boolean => kept.some((a) => !counts(a, now));

export function loadAnswers(kv: KV, now: number): KeptAnswer[] {
  const raw = readJSON(kv, WAYS_KEY);
  if (!Array.isArray(raw)) return [];
  const kept = raw
    .map(readKept)
    .filter((a): a is KeptAnswer => a !== null && counts(a, now))
    .slice(-KEPT.answers);
  if (kept.length < raw.length) writeAnswers(kv, kept);
  return kept;
}

function writeAnswers(kv: KV, kept: readonly KeptAnswer[]) {
  if (kept.length > 0) writeJSON(kv, WAYS_KEY, kept);
  else forgetAnswers(kv);
}

/** One more answer: it replaces the one for the same point, then the oldest. */
export function keepAnswer(
  kv: KV,
  answers: readonly KeptAnswer[],
  q: { terminal: string; point: PointE6 },
  routes: Routes,
  now: number,
): KeptAnswer[] {
  const same = (a: KeptAnswer) => a.terminal === q.terminal && a.point[0] === q.point[0] && a.point[1] === q.point[1];
  const kept = [
    ...answers.filter((a) => !same(a) && counts(a, now)),
    { terminal: q.terminal, point: q.point, routes, at: now },
  ].slice(-KEPT.answers);
  writeAnswers(kv, kept);
  return kept;
}

/** Written first: with nothing kept, removing the key alone tells the other tabs nothing. */
export const forgetAnswers = (kv: KV): void => {
  writeJSON(kv, WAYS_KEY, []);
  kv.removeItem(WAYS_KEY);
};
