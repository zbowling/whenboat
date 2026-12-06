import { unzipSync } from "fflate";

export interface UnzipLimits {
  /** Largest single uncompressed table. */
  maxEntryBytes: number;
  /** Sum of uncompressed sizes of the tables we extract. */
  maxTotalBytes: number;
}

export const DEFAULT_UNZIP_LIMITS: UnzipLimits = { maxEntryBytes: 64 * 1024 * 1024, maxTotalBytes: 96 * 1024 * 1024 };

export class ZipError extends Error {}

/**
 * Extracts only the wanted GTFS tables (matched by basename, so feeds zipped
 * inside a folder still work). Sizes are checked from the central directory
 * before anything is inflated; fflate never inflates past the declared size.
 */
export function unzipTables(
  bytes: Uint8Array,
  wanted: ReadonlySet<string>,
  limits = DEFAULT_UNZIP_LIMITS,
): { files: Map<string, string>; names: string[] } {
  const names: string[] = [];
  const seen = new Set<string>();
  let total = 0;
  let raw: Record<string, Uint8Array>;
  try {
    raw = unzipSync(bytes, {
      filter(file) {
        const base = file.name.split("/").pop() ?? file.name;
        if (file.name.endsWith("/") || base.startsWith(".")) return false;
        names.push(file.name);
        if (!wanted.has(base)) return false;
        if (seen.has(base)) throw new ZipError(`duplicate table in archive: ${base}`);
        seen.add(base);
        if (file.originalSize > limits.maxEntryBytes)
          throw new ZipError(`${base} is ${file.originalSize} bytes uncompressed (limit ${limits.maxEntryBytes})`);
        total += file.originalSize;
        if (total > limits.maxTotalBytes)
          throw new ZipError(`archive tables exceed ${limits.maxTotalBytes} bytes uncompressed`);
        return true;
      },
    });
  } catch (e) {
    if (e instanceof ZipError) throw e;
    throw new ZipError(`not a readable ZIP archive: ${(e as Error).message}`);
  }
  const decoder = new TextDecoder("utf-8");
  const files = new Map<string, string>();
  for (const [name, data] of Object.entries(raw)) {
    files.set(name.split("/").pop() ?? name, decoder.decode(data));
  }
  return { files, names };
}
