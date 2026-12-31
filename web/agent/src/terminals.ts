// Turns what a person or an assistant typed into one terminal of the catalog ("oakland", "Main Street",
// "sf ferry building", "SF"). Ids win, then whole names, then names that contain every word typed.
// More than one match is never guessed: the caller gets the candidates to offer.
// Rules: docs/platforms/agents.md, "Rules".

import type { TerminalEntry } from "./source";
import { UsageError } from "./errors";

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Words people use for a place that the catalog's names spell out. */
const ALIASES: Record<string, string> = {
  sf: "san francisco",
  ssf: "south san francisco",
  st: "street",
  jls: "jack london",
};

// "S.F." normalizes to two letters: join them before the words are looked up.
const expand = (s: string) =>
  norm(s)
    .replace(/(^| )s f(?= |$)/g, "$1sf")
    .split(" ")
    .map((w) => ALIASES[w] ?? w)
    .join(" ");

const words = (s: string) => expand(s).split(" ").filter(Boolean);

export interface ResolveOptions {
  /** Retired ids and their replacements: an old id still answers. */
  retired?: readonly { id: string; replacedBy: string | null }[];
}

/** Every terminal the query could mean, best matches first; empty when none. */
export function matchTerminals(all: readonly TerminalEntry[], query: string, o: ResolveOptions = {}): TerminalEntry[] {
  const q = query.trim().toLowerCase();
  const replaced = o.retired?.find((r) => r.id === q)?.replacedBy ?? null;
  const byId = all.find((t) => t.id === q || t.id === replaced);
  if (byId) return [byId];
  const n = expand(query);
  if (!n) return [];
  const whole = all.filter((t) => expand(t.name) === n || expand(t.shortName) === n || expand(t.id) === n);
  if (whole.length > 0) return whole;
  const want = words(query);
  return all.filter((t) => {
    const hay = ` ${expand(t.name)} ${expand(t.shortName)} ${expand(t.id)} `;
    return want.every((w) => hay.includes(` ${w}`));
  });
}

/** Exactly one terminal, or a UsageError that lists what to choose from. */
export function resolveTerminal(all: readonly TerminalEntry[], query: string, o: ResolveOptions = {}): TerminalEntry {
  const found = matchTerminals(all, query, o);
  if (found.length === 1 && found[0]) return found[0];
  if (found.length === 0) throw new UsageError(`no terminal matches "${query}"`, [...all]);
  throw new UsageError(`"${query}" matches more than one terminal`, found);
}
