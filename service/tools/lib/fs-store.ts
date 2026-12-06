// ObjectStore over a local directory (CLI `--out`, tests). Writes are atomic
// (temp file + rename); conditional writes compare content-derived etags.

import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import type { ObjectInfo, ObjectStore, PutOptions, StoredObject } from "../../src/lib/store/types.ts";

const etagOf = (b: Uint8Array) => createHash("sha256").update(b).digest("hex").slice(0, 32);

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
    const current = opts.ifMatch !== undefined || opts.ifNoneMatch ? await this.head(key) : null;
    if (opts.ifNoneMatch === "*" && current) return null;
    if (opts.ifMatch !== undefined && current?.etag !== opts.ifMatch) return null;
    const p = this.path(key);
    const bytes = typeof body === "string" ? new TextEncoder().encode(body) : body;
    await mkdir(dirname(p), { recursive: true });
    const tmp = `${p}.${process.pid}.${Date.now()}.tmp`;
    await writeFile(tmp, bytes);
    await rename(tmp, p);
    return etagOf(bytes);
  }

  async delete(keys: string[]): Promise<void> {
    for (const k of keys) await rm(this.path(k), { force: true });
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
