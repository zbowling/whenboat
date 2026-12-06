// Minimal object-store interface over R2 (Workers binding), R2's S3 API, a
// local directory, or memory. Etags are opaque, unquoted strings.

export interface ObjectInfo {
  etag: string;
  /** Upload time, epoch ms. */
  uploaded: number;
}

export interface StoredObject extends ObjectInfo {
  body: Uint8Array;
}

export interface PutOptions {
  contentType?: string;
  /** Write only if the current object's etag matches (compare-and-swap). */
  ifMatch?: string;
  /** Write only if no object exists. */
  ifNoneMatch?: "*";
}

export interface ObjectStore {
  get(key: string): Promise<StoredObject | null>;
  head(key: string): Promise<ObjectInfo | null>;
  /** Returns the new etag, or null when a precondition failed. */
  put(key: string, body: string | Uint8Array, opts?: PutOptions): Promise<string | null>;
  delete(keys: string[]): Promise<void>;
  list(prefix: string): Promise<(ObjectInfo & { key: string })[]>;
}

const decoder = new TextDecoder();

// The type parameter is an unchecked cast at the storage boundary: objects are
// only ever written by this codebase with the matching type.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export async function getJSON<T>(store: ObjectStore, key: string): Promise<{ value: T; etag: string } | null> {
  const obj = await store.get(key);
  if (!obj) return null;
  return { value: JSON.parse(decoder.decode(obj.body)) as T, etag: obj.etag };
}

export function putJSON(
  store: ObjectStore,
  key: string,
  value: unknown,
  opts: PutOptions = {},
): Promise<string | null> {
  return store.put(key, JSON.stringify(value), { contentType: "application/json", ...opts });
}

/** Wraps a store and counts mutating calls (puts and deleted keys). */
export function countingStore(
  inner: ObjectStore,
): ObjectStore & { writes: number; deletes: number; reads: number; keysWritten: string[] } {
  const s = {
    writes: 0,
    deletes: 0,
    reads: 0,
    keysWritten: [] as string[],
    get: (k: string) => {
      s.reads++;
      return inner.get(k);
    },
    head: (k: string) => {
      s.reads++;
      return inner.head(k);
    },
    put: async (k: string, b: string | Uint8Array, o?: PutOptions) => {
      s.writes++;
      s.keysWritten.push(k);
      return inner.put(k, b, o);
    },
    delete: async (keys: string[]) => {
      s.deletes += keys.length;
      return inner.delete(keys);
    },
    list: (p: string) => {
      s.reads++;
      return inner.list(p);
    },
  };
  return s;
}
