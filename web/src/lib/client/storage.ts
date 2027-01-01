// Reads and writes the board's localStorage. Every key WhenBoat writes starts with "wb:" so Reset
// can remove exactly ours. Storage can be missing (privacy modes) or full;
// callers always get a value back and the page keeps working in memory.
// Rules: docs/privacy/inventory.md (what each key holds).

export interface KV {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const NS = "wb:";

/** In-memory stand-in when localStorage is unavailable (and for unit tests). */
export class MemoryKV implements KV {
  private m = new Map<string, string>();
  get length() {
    return this.m.size;
  }
  key(i: number) {
    return [...this.m.keys()][i] ?? null;
  }
  getItem(k: string) {
    return this.m.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, v);
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
}

/**
 * The browser's storage, or the page's memory where there is none. Storage
 * that is only full is still the rider's: it is read, and what they delete
 * goes. One that takes no write and holds nothing counts as none.
 */
export function openStorage(): KV {
  try {
    const s = window.localStorage;
    const probe = `${NS}probe`;
    try {
      s.setItem(probe, "1");
      s.removeItem(probe);
    } catch (e) {
      if (s.length === 0) throw e;
    }
    return s;
  } catch {
    return new MemoryKV();
  }
}

/** Parsed JSON, or null. Untyped on purpose: callers validate what they read. */
export function readJSON(kv: KV, key: string): unknown {
  try {
    const raw = kv.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);

/** A terminal's id, as stored or in a shared link. */
export const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;

/** A `YYYY-MM-DD` date. */
export const isDate = (x: unknown): x is string => typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x);

/** False when the write failed (quota, disabled storage). Never throws. */
export function writeJSON(kv: KV, key: string, value: unknown): boolean {
  try {
    kv.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function keysWithPrefix(kv: KV, prefix: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < kv.length; i++) {
    const k = kv.key(i);
    if (k?.startsWith(prefix)) out.push(k);
  }
  return out;
}

/** Remove every WhenBoat key (preferences, cache, alert, telemetry log). */
export function clearAll(kv: KV): void {
  for (const k of keysWithPrefix(kv, NS)) kv.removeItem(k);
}
