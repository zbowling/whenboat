// Minimal object-store interface over R2 (Workers binding), R2's S3 API, a
// local directory, or memory. Etags are opaque, unquoted strings.
// Publishing depends on its conditional writes (docs/data-pipeline.md "Publishing").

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

export type ListedObject = ObjectInfo & { key: string };

export interface DeleteOptions {
  /**
   * Asked before each request the call sends (each key, or each chunk of
   * keys). Once it returns false the call deletes nothing more and resolves.
   */
  proceed?: () => boolean;
}

export interface ObjectStore {
  get(key: string): Promise<StoredObject | null>;
  head(key: string): Promise<ObjectInfo | null>;
  /**
   * Returns the new etag, or null when a precondition failed. A conditional
   * put is atomic: of several racing on the same etag, exactly one wins.
   */
  put(key: string, body: string | Uint8Array, opts?: PutOptions): Promise<string | null>;
  delete(keys: string[], opts?: DeleteOptions): Promise<void>;
  /**
   * Conditional delete: removes each object only while its etag and upload
   * time are still the listed ones, so an object rewritten since it was listed
   * (even with identical bytes) stays. Missing objects are skipped. Optional:
   * R2's Workers binding has no conditional delete, and R2's S3 API isn't
   * relied on to honor one, so those stores leave it out and callers fall back
   * to `delete`.
   */
  deleteIfUnchanged?(objects: ListedObject[], opts?: DeleteOptions): Promise<void>;
  list(prefix: string): Promise<ListedObject[]>;
  /**
   * Part of an object (or all of it without `range`), with the object's full
   * size: the basemap's HTTP range reads. Optional: only stores the API reads
   * have it.
   */
  getRange?(key: string, range?: { offset: number; length?: number }): Promise<RangedObject | null>;
}

export interface RangedObject extends StoredObject {
  /** The whole object's size in bytes. */
  size: number;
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
    delete: async (keys: string[], o?: DeleteOptions) => {
      s.deletes += keys.length;
      return inner.delete(keys, o);
    },
    list: (p: string) => {
      s.reads++;
      return inner.list(p);
    },
  };
  const conditional = inner.deleteIfUnchanged?.bind(inner);
  if (!conditional) return s;
  return Object.assign(s, {
    deleteIfUnchanged: async (objects: ListedObject[], o?: DeleteOptions) => {
      s.deletes += objects.length;
      return conditional(objects, o);
    },
  });
}
