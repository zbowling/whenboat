// What every content pack has in common (docs/domain/content-packs.md): files
// named by their hash, and a revision that only goes up.

/** A file is named by the hash of its bytes and stored as raw DEFLATE. */
export const contentFileKey = (sha256: string) => `content/files/${sha256}.deflate`;

const MAX_FILE_BYTES = 32 * 1024 * 1024;

export interface PackFile {
  sha256: string;
  /** Before compression. */
  bytes: number;
}
export interface ContentPack {
  revision: number;
  files: Record<string, PackFile>;
}

export type Fields = Record<string, unknown>;
export const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);
export const isText = (v: unknown): v is string => typeof v === "string" && v !== "";
export const isRevision = (v: unknown): v is number => Number.isInteger(v) && Number(v) > 0;

/** The files of an index, each with a plain name, a hash and a size, and every one of `needed` among them. */
export function areFiles(v: unknown, needed: readonly string[]): v is Record<string, PackFile> {
  return (
    isObject(v) &&
    Object.entries(v).every(([name, f]) => isFile(name, f)) &&
    needed.every((name) => Object.hasOwn(v, name))
  );
}

function isFile(name: string, v: unknown): boolean {
  return (
    /^[a-z0-9][a-z0-9-]*$/.test(name) &&
    isObject(v) &&
    typeof v.sha256 === "string" &&
    /^[0-9a-f]{64}$/.test(v.sha256) &&
    Number.isInteger(v.bytes) &&
    Number(v.bytes) > 0 &&
    Number(v.bytes) <= MAX_FILE_BYTES
  );
}

/** Whether a pack offered with this revision replaces the current one. */
export const isNewer = (current: number, offered: number) => offered > current;

/** The files to fetch for a pack, by hash: the ones not already held. */
export const neededFiles = (files: string[], held: ReadonlySet<string>) =>
  [...new Set(files)].filter((sha256) => !held.has(sha256));
