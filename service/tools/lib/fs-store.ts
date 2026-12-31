// ObjectStore over a local directory (CLI `--out`, tests). Writes are atomic
// (temp file + rename); conditional writes compare content-derived etags.
// Publishing depends on them (docs/data-pipeline.md "Publishing").

import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import type {
  DeleteOptions,
  ListedObject,
  ObjectInfo,
  ObjectStore,
  PutOptions,
  StoredObject,
} from "../../src/lib/store/types.ts";

const etagOf = (b: Uint8Array) => createHash("sha256").update(b).digest("hex").slice(0, 32);

/**
 * One queue per file, shared by every FsStore in this process: a conditional
 * put's check and rename, and a conditional delete's check and removal, run
 * with nothing else writing or deleting that file in between, so of several
 * racing on one etag exactly one wins. Processes don't coordinate: two
 * processes writing one directory at the same moment could both win. The CLI
 * (`--out`) and the tests use one process per directory.
 */
const queues = new Map<string, Promise<void>>();
function exclusive<T>(path: string, run: () => Promise<T>): Promise<T> {
  const result = (queues.get(path) ?? Promise.resolve()).then(run);
  const settled = result.then(
    () => undefined,
    () => undefined,
  );
  queues.set(path, settled);
  void settled.then(() => {
    if (queues.get(path) === settled) queues.delete(path);
  });
  return result;
}
let tmpSeq = 0;

export class FsStore implements ObjectStore {
  readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  private path(key: string): string {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error(`key escapes store root: ${key}`);
    return p;
  }

  async get(key: string): Promise<StoredObject | null> {
    try {
      const p = this.path(key);
      const [body, st] = await Promise.all([readFile(p), stat(p)]);
      return { body: new Uint8Array(body), etag: etagOf(body), uploaded: st.mtimeMs };
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }

  async head(key: string): Promise<ObjectInfo | null> {
    const o = await this.get(key);
    return o ? { etag: o.etag, uploaded: o.uploaded } : null;
  }

  async put(key: string, body: string | Uint8Array, opts: PutOptions = {}): Promise<string | null> {
    const p = this.path(key);
    return exclusive(p, async () => {
      if (opts.ifMatch !== undefined || opts.ifNoneMatch) {
        const current = await this.head(key);
        if (opts.ifNoneMatch === "*" && current) return null;
        if (opts.ifMatch !== undefined && current?.etag !== opts.ifMatch) return null;
      }
      const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
      await mkdir(dirname(p), { recursive: true });
      const tmp = `${p}.${process.pid}.${++tmpSeq}.tmp`;
      await writeFile(tmp, bytes);
      await rename(tmp, p);
      return etagOf(bytes);
    });
  }

  async delete(keys: string[], opts: DeleteOptions = {}): Promise<void> {
    for (const k of keys) {
      if (opts.proceed && !opts.proceed()) return;
      const p = this.path(k);
      await exclusive(p, () => rm(p, { force: true }));
    }
  }

  /** Check and removal run in the file's queue (see `exclusive`), like R2's conditional put. */
  async deleteIfUnchanged(objects: ListedObject[], opts: DeleteOptions = {}): Promise<void> {
    for (const { key, etag, uploaded } of objects) {
      if (opts.proceed && !opts.proceed()) return;
      const p = this.path(key);
      await exclusive(p, async () => {
        const now = await this.head(key);
        if (now?.etag === etag && now.uploaded === uploaded) await rm(p, { force: true });
      });
    }
  }

  async list(prefix: string): Promise<(ObjectInfo & { key: string })[]> {
    const out: (ObjectInfo & { key: string })[] = [];
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = join(dir, e.name);
        if (e.isDirectory()) await walk(full);
        else if (!e.name.endsWith(".tmp")) {
          const key = relative(this.root, full).split(sep).join("/");
          if (key.startsWith(prefix)) {
            const body = await readFile(full);
            out.push({ key, etag: etagOf(body), uploaded: (await stat(full)).mtimeMs });
          }
        }
      }
    };
    await walk(this.root);
    return out.sort((a, b) => (a.key < b.key ? -1 : 1));
  }
}
