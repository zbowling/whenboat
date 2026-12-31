// Reads what a route answers from, once per request, and makes its JSON and
// ETag (docs/api.md "Caching and validators"). Production never serves
// synthetic data: its pointer reads as none (docs/api.md "Production guarantees").

import { etagFor } from "../lib/hash.ts";
import { keys } from "../lib/publish/layout.ts";
import type { Pointer } from "../lib/types.ts";
import type { ApiDeps } from "./app.ts";
import { unavailable, type Payload } from "./http.ts";

export const logger = (deps: ApiDeps) =>
  deps.log ??
  ((m: string) => {
    console.error(m);
  });

export const decoder = new TextDecoder();

/** Per-request memoized reads. */
export class Data {
  private readonly memo = new Map<string, Promise<unknown>>();
  readonly deps: ApiDeps;
  constructor(deps: ApiDeps) {
    this.deps = deps;
  }

  raw(key: string): Promise<{ body: Uint8Array; etag: string } | null> {
    let p = this.memo.get(`raw:${key}`) as Promise<{ body: Uint8Array; etag: string } | null> | undefined;
    if (!p) this.memo.set(`raw:${key}`, (p = this.deps.store.get(key)));
    return p;
  }

  async json<T>(key: string): Promise<T | null> {
    let p = this.memo.get(`json:${key}`) as Promise<T | null> | undefined;
    if (!p) {
      p = this.raw(key).then((o) => (o ? (JSON.parse(decoder.decode(o.body)) as T) : null));
      this.memo.set(`json:${key}`, p);
    }
    return p;
  }

  /** The pointer a client may be served; production never serves synthetic data. */
  async pointer(region: string): Promise<Pointer | null> {
    const p = await this.json<Pointer>(keys.pointer(region));
    if (p && p.current.synthetic && this.deps.env.ENVIRONMENT === "production") return null;
    return p;
  }

  async requirePointer(region: string): Promise<Pointer> {
    const p = await this.pointer(region);
    if (!p) throw unavailable(`no valid timetable has been published for ${region}`);
    return p;
  }
}

export const json = async (value: unknown, cacheControl: string): Promise<Payload> => {
  const body = JSON.stringify(value);
  return { body, etag: await etagFor(body), cacheControl };
};
