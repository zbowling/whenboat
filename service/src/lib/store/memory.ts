// An object store in memory, for tests, tools and the bundled timetable's
// in-memory publish (docs/data-pipeline.md "Publishing").

import { sha256Hex } from "../hash.ts";
import type {
  DeleteOptions,
  ListedObject,
  ObjectInfo,
  ObjectStore,
  PutOptions,
  RangedObject,
  StoredObject,
} from "./types.ts";

const encoder = new TextEncoder();

/**
 * In-memory store with R2's conditional-write semantics. Every precondition
 * is checked in the same synchronous step as the write or delete it guards,
 * so overlapping conditional puts on one etag can't both win.
 */
export class MemoryStore implements ObjectStore {
  readonly objects = new Map<string, StoredObject>();
  now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  get(key: string): Promise<StoredObject | null> {
    return Promise.resolve(this.objects.get(key) ?? null);
  }

  getRange(key: string, range?: { offset: number; length?: number }): Promise<RangedObject | null> {
    const o = this.objects.get(key);
    if (!o) return Promise.resolve(null);
    const body = range
      ? o.body.slice(range.offset, range.length === undefined ? undefined : range.offset + range.length)
      : o.body;
    return Promise.resolve({ ...o, body, size: o.body.length });
  }

  head(key: string): Promise<ObjectInfo | null> {
    const o = this.objects.get(key);
    return Promise.resolve(o ? { etag: o.etag, uploaded: o.uploaded } : null);
  }

  async put(key: string, body: string | Uint8Array, opts: PutOptions = {}): Promise<string | null> {
    const bytes = typeof body === "string" ? encoder.encode(body) : body;
    // Content-derived like R2's MD5 etag for single-part uploads. Computed before the
    // check: nothing may await between the check and the write.
    const etag = (await sha256Hex(bytes)).slice(0, 32);
    const existing = this.objects.get(key);
    if (opts.ifNoneMatch === "*" && existing) return null;
    if (opts.ifMatch !== undefined && existing?.etag !== opts.ifMatch) return null;
    this.objects.set(key, { body: bytes, etag, uploaded: this.now() });
    return etag;
  }

  delete(keys: string[], opts: DeleteOptions = {}): Promise<void> {
    for (const k of keys) {
      if (opts.proceed && !opts.proceed()) break;
      this.objects.delete(k);
    }
    return Promise.resolve();
  }

  /** Atomic per object, like R2's conditional put. */
  deleteIfUnchanged(objects: ListedObject[], opts: DeleteOptions = {}): Promise<void> {
    for (const { key, etag, uploaded } of objects) {
      if (opts.proceed && !opts.proceed()) break;
      const o = this.objects.get(key);
      if (o?.etag === etag && o.uploaded === uploaded) this.objects.delete(key);
    }
    return Promise.resolve();
  }

  list(prefix: string): Promise<(ObjectInfo & { key: string })[]> {
    return Promise.resolve(
      [...this.objects.entries()]
        .filter(([k]) => k.startsWith(prefix))
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([key, o]) => ({ key, etag: o.etag, uploaded: o.uploaded })),
    );
  }
}
