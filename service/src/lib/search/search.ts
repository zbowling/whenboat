// Finds addresses, streets and places while a rider types
// (docs/domain/address-search.md). Pure: it reads the index through `read`.

import { readEntry, readHouses, type Entry, type House, type Parts, type Span } from "./index-format.ts";
import { couldBe, oneSlip, rawWords, shorten, SUFFIXES, words } from "./words.ts";

export interface Found {
  /** `address`: that house. `near`: the closest number on its street. `street`, `place`: as named. */
  kind: "address" | "near" | "street" | "place";
  name: string;
  detail: string;
  lat: number;
  lon: number;
}

export interface Index {
  parts: Parts;
  read: (span: Span) => Promise<string>;
}

/** The longest text that is read; the rest of a longer one is ignored. */
export const TEXT_MAX = 120;
export const RESULTS_MAX = 6;

interface Question {
  number: string | null;
  /** As typed, not shortened: "stre" may still become "street". */
  words: string[];
  /** The last word is still being typed. */
  open: boolean;
}

/** An apartment, suite or floor, which the index doesn't hold. */
const UNIT =
  /(?:^|[\s,])(?:#\s*[\w-]+|\d+(?:st|nd|rd|th)\s+(?:floor|fl)|(?:apt|apartment|unit|suites?|ste|rm|room|bldg|pmb|floor|fl)(?:\.?\s*#\s*|\.?\s+|\.?(?=\d))[\w-]{1,6})(?=$|[\s,])/gi;

export function readQuestion(text: string): Question {
  const clean = Array.from(text)
    .slice(0, TEXT_MAX)
    .join("")
    .replace(/(\S.*?)\b(?:usa|united states)\s*$/i, "$1")
    .replace(UNIT, " ");
  const open = !/[\s,]$/.test(text);
  let list = rawWords(clean);
  let number: string | null = null;
  const [head] = list;
  if (list.length > 1 && head && /^\d{1,6}[a-z]?$/.test(head)) {
    number = head.toUpperCase();
    list = list.slice(1);
  }
  // A ZIP code and the state say nothing the city doesn't.
  const zip = list.findIndex((w, i) => i > 0 && /^9[45]\d{3}$/.test(w));
  if (zip > 0) list = list.slice(0, zip);
  while (list.length > 1 && ["ca", "california"].includes(list.at(-1) ?? "")) list.pop();
  return { number, words: list, open };
}

interface Match {
  entry: Entry;
  score: number;
}

/** How well one name answers the words, or null where a word fits nothing. */
function matchName(name: string[], city: string[], street: boolean, q: Question, slips: boolean): number | null {
  let score = 0;
  let at = 0;
  const used = new Set<number>();
  const take = (k: number) => {
    used.add(k);
    at = k + 1;
  };
  for (const [i, w] of q.words.entries()) {
    const open = q.open && i === q.words.length - 1;
    const short = shorten(w);
    const fits = (word: string) => shorten(word) === short || (open && couldBe(w, word));
    const slipped = (word: string) => oneSlip(w, open ? word.slice(0, w.length) : word);
    const k = name.findIndex((word, j) => !used.has(j) && fits(word));
    if (k >= 0) {
      if (k === at) score += 4;
      if (shorten(name[k] ?? "") === short) score += 4;
      take(k);
      continue;
    }
    if (used.size > 0 && city.some(fits)) {
      score += 6;
      continue;
    }
    if (slips && w.length >= 4) {
      const s = name.findIndex((word, j) => !used.has(j) && slipped(word));
      if (s >= 0) {
        take(s);
        score -= 6;
        continue;
      }
      if (used.size > 0 && city.some(slipped)) continue;
    }
    // A suffix the rider added or got wrong: "Broadway St", "Lincoln Blvd".
    if (i > 0 && SUFFIXES.has(short)) {
      score -= 8;
      continue;
    }
    return null;
  }
  if (used.size === 0) return null;
  // The whole name beats a part of a longer one. A street's missing suffix costs nothing.
  const left = name.filter((word, j) => !used.has(j) && !(street && SUFFIXES.has(word))).length;
  return score + (left === 0 ? 14 : -3 * left);
}

function match(entry: Entry, q: Question, slips: boolean): Match | null {
  const street = entry.kind === "s";
  // A street's address field holds the other cities its mail is sent to.
  const city = [...words(entry.city), ...(street ? words(entry.address) : [])];
  const names = [entry.name, ...(entry.also ? entry.also.split(";") : [])];
  let best: number | null = null;
  for (const name of names) {
    const score = matchName(words(name), city, street, q, slips);
    if (score !== null && (best === null || score > best)) best = score;
  }
  return best === null ? null : { entry, score: entry.weight + best };
}

/** The parts that can answer: the first word's, since a street's name is typed first, and the two smallest others. */
function partsFor(q: Question, parts: Parts, slips: boolean): Span[] {
  const found = new Map<string, { span: Span; size: number }>();
  for (const [i, typed] of q.words.entries()) {
    const open = q.open && i === q.words.length - 1;
    for (const w of new Set([typed, shorten(typed)])) {
      // A slip is taken to be after the first letters.
      const letters = slips ? w.slice(0, Math.max(1, Math.min(3, w.length - 2))) : w;
      let key = "";
      for (let n = 1; n <= letters.length; n++) {
        const part = parts[letters.slice(0, n)];
        if (!part) break;
        key = letters.slice(0, n);
        if (part[2] > 0) break;
      }
      if (!slips && !open && parts[`=${w}`]) key = `=${w}`;
      const part = parts[key];
      if (!part) continue;
      const suffix = SUFFIXES.has(w) && q.words.length > 1;
      found.set(key, { span: [part[0], part[1]], size: suffix ? Infinity : Math.abs(part[2]) });
    }
  }
  const [first, ...others] = found.values();
  if (!first) return [];
  return [first, ...others.filter((p) => p.size < Infinity).sort((a, b) => a.size - b.size)]
    .slice(0, 3)
    .map((p) => p.span);
}

/** The house with a number, or the closest number within 200 of it. */
function house(houses: House[], number: string): { exact: boolean; at: House } | null {
  const want = parseInt(number, 10);
  // 10B isn't 10A: its closest number is.
  const exact = houses.find(([n]) => n === number);
  if (exact) return { exact: true, at: exact };
  let best: House | null = null;
  let gap = 200;
  for (const h of houses) {
    const n = parseInt(h[0], 10);
    // The other side of the street counts as a little farther.
    const d = Math.abs(n - want) + ((n - want) % 2 ? 1 : 0);
    if (d < gap) [best, gap] = [h, d];
  }
  return best && { exact: false, at: best };
}

const degrees = (v: number) => v / 1e5;

async function answer(index: Index, { entry: e, score }: Match, number: string) {
  const at = e.houses && house(readHouses(await index.read(e.houses), e), number);
  const found: Found = at
    ? {
        kind: at.exact ? "address" : "near",
        name: `${at.exact ? number : at.at[0]} ${e.name}`,
        detail: e.city,
        lat: degrees(at.at[1]),
        lon: degrees(at.at[2]),
      }
    : { kind: "street", name: e.name, detail: e.city, lat: degrees(e.lat), lon: degrees(e.lon) };
  return { found, score: score + (at?.exact ? 40 : at ? 10 : 0) };
}

const byScore = (a: { score: number }, b: { score: number }) => b.score - a.score;

async function ask(index: Index, q: Question): Promise<Found[]> {
  let matches: Match[] = [];
  for (const slips of [false, true]) {
    const texts = await Promise.all(partsFor(q, index.parts, slips).map((span) => index.read(span)));
    // A name can be in several parts.
    const lines = new Set(texts.flatMap((t) => t.split("\n")));
    matches = [...lines]
      .map(readEntry)
      .filter((e) => !q.number || e.kind === "s")
      .flatMap((e) => match(e, q, slips) ?? []);
    if (matches.length > 0) break;
  }
  matches.sort(byScore);
  const { number } = q;
  if (number) {
    const answers = await Promise.all(matches.slice(0, 12).map((m) => answer(index, m, number)));
    return answers
      .sort(byScore)
      .slice(0, RESULTS_MAX)
      .map((a) => a.found);
  }
  return matches.slice(0, RESULTS_MAX).map(({ entry: e }) => ({
    kind: e.kind === "s" ? "street" : "place",
    name: e.name,
    detail: [e.kind === "p" ? e.address : "", e.city].filter(Boolean).join(", "),
    lat: degrees(e.lat),
    lon: degrees(e.lon),
  }));
}

/** What the text could mean, best first. Nothing for fewer than two letters. */
export async function search(index: Index, text: string): Promise<Found[]> {
  const q = readQuestion(text);
  if (q.words.join("").length < 2) return [];
  const found = await ask(index, q);
  if (found.length > 0) return found;
  // A city the street isn't filed under, or something typed after the name.
  for (let n = q.words.length - 1; n >= Math.max(1, q.words.length - 3); n--) {
    const kept = q.words.slice(0, n);
    const [only = ""] = kept;
    if (n === 1 && (SUFFIXES.has(only) || only.length < 3)) break;
    const part = await ask(index, { ...q, words: kept, open: false });
    if (part.length > 0) return part;
  }
  if (!q.number) return [];
  // "1 Ferry Building", "24 Hour Fitness": the number is part of a name, or no help.
  const whole = await ask(index, { ...q, number: null, words: [q.number.toLowerCase(), ...q.words] });
  return whole.length > 0 ? whole : ask(index, { ...q, number: null });
}
