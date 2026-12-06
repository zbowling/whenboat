import { zipSync } from "fflate";

const encoder = new TextEncoder();

/** Deterministic ZIP of a feed's tables (fixed mtime so equal input → equal bytes). */
export function zipFeed(files: Record<string, string>): Uint8Array {
  const entries: Record<string, [Uint8Array, { mtime: Date }]> = {};
  for (const [name, text] of Object.entries(files).sort(([a], [b]) => (a < b ? -1 : 1)))
    entries[name] = [encoder.encode(text), { mtime: new Date("2026-01-01T00:00:00Z") }];
  return zipSync(entries, { level: 6 });
}

/** Returns a copy of a feed with one table transformed line by line (header kept). */
export function editTable(
  files: Record<string, string>,
  table: string,
  keep: (line: string) => boolean | string,
): Record<string, string> {
  const [header, ...lines] = (files[table] ?? "").trimEnd().split("\n");
  const out: string[] = [header!];
  for (const l of lines) {
    const r = keep(l);
    if (r === true) out.push(l);
    else if (typeof r === "string") out.push(r);
  }
  return { ...files, [table]: out.join("\n") + "\n" };
}
