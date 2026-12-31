// RFC 4180 CSV as GTFS uses it: optional UTF-8 BOM, CRLF or LF, quoted fields
// with doubled quotes, header names trimmed. Blank lines are skipped.
// Part of the static import (docs/data-pipeline.md "Static import").

export interface CsvTable {
  header: string[];
  rows: string[][];
}

export class CsvError extends Error {}

const QUOTE = 34;
const COMMA = 44;
const CR = 13;
const LF = 10;

export function parseCsv(text: string, name: string): CsvTable {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const n = text.length;
  const rows: string[][] = [];
  let row: string[] = [];
  let i = 0;

  while (i < n) {
    let value: string;
    if (text.charCodeAt(i) === QUOTE) {
      // Quoted field: collect slices between doubled quotes.
      let out = "";
      let start = ++i;
      for (;;) {
        const q = text.indexOf('"', i);
        if (q === -1) throw new CsvError(`${name}: unterminated quoted field in row ${rows.length + 1}`);
        if (text.charCodeAt(q + 1) === QUOTE) {
          out += text.slice(start, q + 1);
          i = start = q + 2;
          continue;
        }
        out += text.slice(start, q);
        i = q + 1;
        break;
      }
      // Tolerate stray characters between the closing quote and the delimiter.
      while (i < n) {
        const c = text.charCodeAt(i);
        if (c === COMMA || c === LF || c === CR) break;
        out += text.charAt(i++);
      }
      value = out;
    } else {
      const start = i;
      while (i < n) {
        const c = text.charCodeAt(i);
        if (c === COMMA || c === LF || c === CR) break;
        i++;
      }
      value = text.slice(start, i);
    }
    row.push(value);

    const c = text.charCodeAt(i);
    if (c === COMMA) {
      i++;
      if (i === n) row.push("");
      continue;
    }
    if (c === CR) i++;
    if (text.charCodeAt(i) === LF) i++;
    if (!(row.length === 1 && row[0] === "")) rows.push(row);
    row = [];
  }
  if (row.length > 0 && !(row.length === 1 && row[0] === "")) rows.push(row);

  const header = (rows.shift() ?? []).map((h) => h.trim());
  return { header, rows };
}

/** Column accessor by name; missing columns read as "". */
export function columns(table: CsvTable): (row: string[], name: string) => string {
  const index = new Map(table.header.map((h, i) => [h, i] as const));
  return (row, name) => {
    const i = index.get(name);
    return i === undefined ? "" : (row[i] ?? "").trim();
  };
}
