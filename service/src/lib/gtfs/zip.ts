// Unzips a feed's tables within size limits and checks each one's CRC-32, so a
// damaged ZIP is refused and never cut short (docs/data-pipeline.md "Static
// import", step 2).

import { unzipSync } from "fflate";

export interface UnzipLimits {
  /** Largest single uncompressed table. */
  maxEntryBytes: number;
  /** Sum of uncompressed sizes of the tables we extract. */
  maxTotalBytes: number;
}

export const DEFAULT_UNZIP_LIMITS: UnzipLimits = { maxEntryBytes: 64 * 1024 * 1024, maxTotalBytes: 96 * 1024 * 1024 };

export class ZipError extends Error {}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

/** CRC-32 (ISO 3309 / ZIP), as stored in ZIP headers. */
export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of data) c = (CRC_TABLE[(c ^ b) & 0xff] ?? 0) ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/**
 * The stored CRC-32 of every central-directory entry, in directory order.
 * Walks the directory exactly as fflate's unzipSync does (EOCD, then ZIP64
 * EOCD when present), so index i here is the i-th file fflate reports.
 */
function centralCrcs(bytes: Uint8Array): number[] {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let e = bytes.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) {
    if (bytes.length - e > 65558) throw new ZipError("not a readable ZIP archive: no end of central directory");
    e--;
  }
  if (e < 0) throw new ZipError("not a readable ZIP archive: no end of central directory");
  let count = v.getUint16(e + 8, true);
  let offset = v.getUint32(e + 16, true);
  if (e >= 20 && v.getUint32(e - 20, true) === 0x07064b50) {
    const z = v.getUint32(e - 12, true);
    if (v.getUint32(z, true) === 0x06064b50) {
      count = v.getUint32(z + 32, true);
      offset = v.getUint32(z + 48, true);
    }
  }
  const crcs: number[] = [];
  for (let i = 0; i < count; i++) {
    if (v.getUint32(offset, true) !== 0x02014b50)
      throw new ZipError("not a readable ZIP archive: bad central directory");
    crcs.push(v.getUint32(offset + 16, true));
    offset += 46 + v.getUint16(offset + 28, true) + v.getUint16(offset + 30, true) + v.getUint16(offset + 32, true);
  }
  return crcs;
}

/**
 * Extracts only the wanted GTFS tables (matched by basename, so feeds zipped
 * inside a folder still work). Sizes are checked from the central directory
 * before anything is inflated; fflate never inflates past the declared size,
 * so an understated size would silently cut a table short. Every extracted
 * table is therefore checked against its stored CRC-32.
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
  const expected = new Map<string, number>();
  try {
    const crcs = centralCrcs(bytes);
    let index = 0;
    raw = unzipSync(bytes, {
      filter(file) {
        const crc = crcs[index++];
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
        if (crc === undefined) throw new ZipError("not a readable ZIP archive: bad central directory");
        expected.set(file.name, crc);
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
    const base = name.split("/").pop() ?? name;
    if (crc32(data) !== expected.get(name))
      throw new ZipError(`${base} fails its CRC-32 check: the archive is corrupt or its sizes are wrong`);
    files.set(base, decoder.decode(data));
  }
  return { files, names };
}
