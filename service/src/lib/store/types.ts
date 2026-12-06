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
   * R2's Workers binding has no conditional delete, and whether R2's S3 API
   * honors one is UNVERIFIED, so those stores leave it out and callers fall back
   * to `delete`.
   */
  deleteIfUnchanged?(objects: ListedObject[], opts?: DeleteOptions): Promise<void>;
  list(prefix: string): Promise<ListedObject[]>;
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
