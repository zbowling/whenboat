import { sha256Hex } from "../hash.ts";
import type { ObjectInfo, ObjectStore, PutOptions, StoredObject } from "./types.ts";

const encoder = new TextEncoder();

/** In-memory store with the same conditional-write semantics as R2. */
export class MemoryStore implements ObjectStore {
  readonly objects = new Map<string, StoredObject>();
  now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  get(key: string): Promise<StoredObject | null> {
    return Promise.resolve(this.objects.get(key) ?? null);
  }

  head(key: string): Promise<ObjectInfo | null> {
    const o = this.objects.get(key);
    return Promise.resolve(o ? { etag: o.etag, uploaded: o.uploaded } : null);
  }

  async put(key: string, body: string | Uint8Array, opts: PutOptions = {}): Promise<string | null> {
    const existing = this.objects.get(key);
    if (opts.ifNoneMatch === "*" && existing) return null;
    if (opts.ifMatch !== undefined && existing?.etag !== opts.ifMatch) return null;
    const bytes = typeof body === "string" ? encoder.encode(body) : body;
    // Content-derived like R2's MD5 etag for single-part uploads.
    const etag = (await sha256Hex(bytes)).slice(0, 32);
    this.objects.set(key, { body: bytes, etag, uploaded: this.now() });
    return etag;
  }

  delete(keys: string[]): Promise<void> {
    for (const k of keys) this.objects.delete(k);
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
