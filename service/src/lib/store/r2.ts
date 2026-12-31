// Adapter for an R2 bucket binding (Workers, or getPlatformProxy in Node).
// Structural types keep this file free of Workers-only type imports.
// What is stored, and how writes are ordered: docs/data-pipeline.md "Publishing".

import type { DeleteOptions, ObjectInfo, ObjectStore, PutOptions, RangedObject, StoredObject } from "./types.ts";

interface R2ObjectLike {
  key: string;
  etag: string;
  uploaded: Date;
}

interface R2ObjectBodyLike extends R2ObjectLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2BucketLike {
  get(
    key: string,
    options?: { range?: { offset: number; length?: number } },
  ): Promise<(R2ObjectBodyLike & { size: number }) | null>;
  head(key: string): Promise<R2ObjectLike | null>;
  put(
    key: string,
    value: string | Uint8Array,
    options?: { httpMetadata?: { contentType?: string }; onlyIf?: { etagMatches?: string; etagDoesNotMatch?: string } },
  ): Promise<R2ObjectLike | null>;
  delete(keys: string | string[]): Promise<void>;
  list(options?: {
    prefix?: string;
    cursor?: string;
    limit?: number;
  }): Promise<{ objects: R2ObjectLike[]; truncated: boolean; cursor?: string }>;
}

export class R2Store implements ObjectStore {
  readonly bucket: R2BucketLike;

  constructor(bucket: R2BucketLike) {
    this.bucket = bucket;
  }

  async get(key: string): Promise<StoredObject | null> {
    const o = await this.bucket.get(key);
    if (!o) return null;
    return { body: new Uint8Array(await o.arrayBuffer()), etag: o.etag, uploaded: o.uploaded.getTime() };
  }

  async getRange(key: string, range?: { offset: number; length?: number }): Promise<RangedObject | null> {
    const o = await this.bucket.get(key, range ? { range } : undefined);
    if (!o) return null;
    return { body: new Uint8Array(await o.arrayBuffer()), etag: o.etag, uploaded: o.uploaded.getTime(), size: o.size };
  }

  async head(key: string): Promise<ObjectInfo | null> {
    const o = await this.bucket.head(key);
    return o ? { etag: o.etag, uploaded: o.uploaded.getTime() } : null;
  }

  async put(key: string, body: string | Uint8Array, opts: PutOptions = {}): Promise<string | null> {
    const onlyIf =
      opts.ifMatch !== undefined
        ? { etagMatches: opts.ifMatch }
        : opts.ifNoneMatch === "*"
          ? { etagDoesNotMatch: "*" }
          : undefined;
    const res = await this.bucket.put(key, body, {
      httpMetadata: opts.contentType ? { contentType: opts.contentType } : {},
      ...(onlyIf ? { onlyIf } : {}),
    });
    return res ? res.etag : null;
  }

  /** Unconditional: the binding's delete takes no `onlyIf`, so this store has no deleteIfUnchanged. */
  async delete(keys: string[], opts: DeleteOptions = {}): Promise<void> {
    for (let i = 0; i < keys.length; i += 1000) {
      if (opts.proceed && !opts.proceed()) return;
      await this.bucket.delete(keys.slice(i, i + 1000));
    }
  }

  async list(prefix: string): Promise<(ObjectInfo & { key: string })[]> {
    const out: (ObjectInfo & { key: string })[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.bucket.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
      for (const o of page.objects) out.push({ key: o.key, etag: o.etag, uploaded: o.uploaded.getTime() });
      cursor = page.truncated ? page.cursor : undefined;
    } while (cursor);
    return out;
  }
}
