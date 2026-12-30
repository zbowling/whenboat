// How addresses and names are cut into words (docs/domain/address-search.md):
// the index and a question use the same words, so "Santa Clara Avenue",
// "SANTA CLARA AV" and "santa clara ave" are one street.

const SHORT = new Map(
  Object.entries({
    street: "st",
    avenue: "ave",
    av: "ave",
    boulevard: "blvd",
    bl: "blvd",
    drive: "dr",
    road: "rd",
    court: "ct",
    place: "pl",
    lane: "ln",
    terrace: "ter",
    terr: "ter",
    circle: "cir",
    parkway: "pkwy",
    highway: "hwy",
    square: "sq",
    plaza: "plz",
    alley: "aly",
    wy: "way",
    saint: "st",
    mount: "mt",
    north: "n",
    south: "s",
    east: "e",
    west: "w",
    first: "1st",
    second: "2nd",
    third: "3rd",
    fourth: "4th",
    fifth: "5th",
    sixth: "6th",
    seventh: "7th",
    eighth: "8th",
    ninth: "9th",
    tenth: "10th",
  }),
);
const LONG = [...SHORT];
export const shorten = (word: string): string => SHORT.get(word) ?? word;
export const SUFFIXES = new Set("st ave blvd dr rd ct pl ln ter cir pkwy hwy sq plz aly way".split(" "));

export function rawWords(text: string): string[] {
  return (
    text
      .normalize("NFD")
      .replace(/[\u0300-\u036f'’.]/g, "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

const ORDINAL = /^\d/;

/** A name's words, shortened. One that a suffix follows is the street's own name and stays: "West Court", "Terrace Avenue". */
export function words(text: string): string[] {
  const raw = rawWords(text);
  return raw.map((w, i) => {
    const short = shorten(w);
    const next = raw[i + 1];
    return next !== undefined && SUFFIXES.has(shorten(next)) && !ORDINAL.test(short) ? w : short;
  });
}

/** Whether a word still being typed could be `word`: "stre" is on its way to "st". */
export function couldBe(typed: string, word: string): boolean {
  return word.startsWith(typed) || LONG.some(([long, short]) => short === word && long.startsWith(typed));
}

/** Whether two words are one slip apart: one letter wrong, missing, extra, or two swapped. */
export function oneSlip(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  let x = a.length - 1;
  let y = b.length - 1;
  while (x >= i && y >= i && a[x] === b[y]) {
    x--;
    y--;
  }
  if (x - i <= 0 && y - i <= 0) return true;
  return x - i === 1 && y - i === 1 && a[i] === b[y] && a[x] === b[i];
}
