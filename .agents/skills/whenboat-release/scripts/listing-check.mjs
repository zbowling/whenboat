#!/usr/bin/env node
// Check the store listing files in docs/release/store-listing against the
// stores' limits. No dependencies, no network.
//
//   node listing-check.mjs [dir]                     check every file; exit 1 on any problem
//   node listing-check.mjs --play-notes <app> [dir]  print Play release notes in Play
//                                                    Console's <locale> tag form
//
// Lengths are Unicode characters (code points), as both stores count them,
// except Apple keywords: 100 UTF-8 bytes, so a CJK character costs 3 and a
// Vietnamese letter with marks 2 or 3. The words, in every language: no
// `Walk or drive`; no terminal the app doesn't have (the bundled timetable's
// catalog: never Pier 41); WhenBoat's descriptions name all four operators
// twice (Which ferries and the not-affiliated line); Woodstock's name San
// Francisco Bay Ferry and no other operator.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
let notesApp = null;
if (args[0] === '--play-notes') {
  notesApp = args[1];
  args.splice(0, 2);
  if (!notesApp) {
    console.error('usage: listing-check.mjs --play-notes <whenboat|woodstock> [dir]');
    process.exit(2);
  }
}
const dir = path.resolve(args[0] || path.join(here, '../../../../docs/release/store-listing'));

const NAMES = { whenboat: 'WhenBoat', woodstock: 'Woodstock by WhenBoat' };
const LOCALES = {
  apple: ['en-US', 'es-MX', 'es-ES', 'zh-Hant', 'zh-Hans', 'vi'],
  play: ['en-US', 'es-419', 'es-ES', 'zh-TW', 'zh-CN', 'vi', 'fil'],
};
const PLATFORMS = { whenboat: ['ios', 'macos'], woodstock: ['ios'] };
const APPLE_APP = { name: 30, subtitle: 30 };
const APPLE_VERSION = { promotionalText: 170, description: 4000, keywords: 100, whatsNew: 4000 };
const PLAY_LISTING = { title: 30, shortDescription: 80, fullDescription: 4000 };
const PLAY_NOTES = 500;

// The operators a listing names (never translated). WhenBoat's descriptions
// name all four twice: in "Which ferries" and in the not-affiliated line.
// Woodstock's copy names San Francisco Bay Ferry only (it publishes the
// shuttle's timetable), never the other three.
const OPERATORS = ['San Francisco Bay Ferry', 'Golden Gate Ferry', 'Angel Island Tiburon Ferry', 'Treasure Island Ferry'];
// `Walk or drive` was removed in 1.1: never in a listing, in any language
// (the app's old label in each catalog, and the free-text forms of it).
const WALK_OR_DRIVE = [
  /walk or drive/i,
  /a pie o en (auto|coche|carro)/i,
  /caminando o (en auto|en coche|manejando|conduciendo)/i,
  /步行或(開車|开车|駕車|驾车)/,
  /lakad o (drive|magmaneho)/i,
  /đi bộ hoặc lái xe/i,
];

// Terminals: a listing names only terminals the app has, the ones in the
// bundled timetable's catalog (apple/WhenBoat/Resources/Timetable, the same
// file as Android's). The names to look for are every terminal the region
// knows (web/src/data/sfbay-terminals.json, the curated catalog) and a few
// more on the bay: any of them the bundled catalog lacks (Pier 41, Pier 48:
// no boat calls there) fails, and so does any `Pier <n>` or `<name> Ferry
// Terminal/Landing` the bundled catalog doesn't have.
const repo = path.resolve(here, '../../../..');
const OTHER_BAY_TERMINALS = ['Pier 39', 'Pier 1', 'Pier 15', 'Mission Bay', 'Chase Center', 'Berkeley', 'Redwood City', 'Hercules', 'Martinez', 'Antioch', 'Oyster Point'];
function terminalRules() {
  const file = path.join(repo, 'apple/WhenBoat/Resources/Timetable/sfbay-snapshot.deflate');
  const curated = JSON.parse(fs.readFileSync(path.join(repo, 'web/src/data/sfbay-terminals.json'), 'utf8')).terminals;
  const bundled = JSON.parse(zlib.inflateRawSync(fs.readFileSync(file)).toString('utf8')).terminals.terminals;
  const ids = new Set(bundled.map((t) => t.id));
  if (!ids.size) throw new Error(`no terminals in ${file}`);
  // A terminal's names: its name, short name and the place without `Ferry Terminal`, `Ferry Landing`, `Dock`.
  const namesOf = (t) => [t.name, t.shortName, t.name.replace(/\s+(Ferry Terminal|Ferry Landing|Water Shuttle Dock|Dock)$/, '')];
  const allowed = new Set(bundled.flatMap(namesOf));
  const missing = [...new Set(curated.filter((t) => !ids.has(t.id)).flatMap(namesOf).concat(OTHER_BAY_TERMINALS))]
    .filter((n) => ![...allowed].some((a) => a === n));
  return { allowed, missing };
}
let TERMINALS;
try {
  TERMINALS = terminalRules();
} catch (e) {
  console.error(`listing-check: can't read the terminal catalogs: ${e.message}`);
  process.exit(2);
}
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The first terminal `value` names that the app doesn't have, or null. */
function unknownTerminal(value) {
  for (const n of TERMINALS.missing) if (new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(n)}(?![\\p{L}\\p{N}])`, 'u').test(value)) return n;
  for (const m of value.matchAll(/\bPier\s*\d+\b|\b(?:[A-Z][\p{L}.']*\s+){1,4}Ferry (?:Terminal|Landing)\b/gu)) {
    // `the Larkspur Ferry Terminal`, `Visit Larkspur Ferry Terminal`: the name is the match's end.
    const words = m[0].split(/\s+/);
    if (!words.some((_, i) => TERMINALS.allowed.has(words.slice(i).join(' ')))) return m[0];
  }
  return null;
}

const chars = (s) => [...s].length;
const bytes = (s) => Buffer.byteLength(s, 'utf8');

const problems = [];
const rows = [];
const fail = (file, msg) => problems.push(`${file}: ${msg}`);

function measure(file, label, value, limit, unit = 'chars') {
  if (typeof value !== 'string' || value.trim() === '') return fail(file, `${label} is missing or empty`);
  const n = unit === 'bytes' ? bytes(value) : chars(value);
  rows.push([file, label, `${n}/${limit}${unit === 'bytes' ? ' B' : ''}`]);
  if (n > limit) fail(file, `${label} is ${n} ${unit}, over the limit of ${limit}`);
  if (value !== value.trim()) fail(file, `${label} has leading or trailing whitespace`);
  if (/[<>]/.test(value)) fail(file, `${label} contains < or > (both stores reject markup)`);
}

function keywords(file, label, value, app) {
  measure(file, label, value, APPLE_VERSION.keywords, 'bytes');
  if (typeof value !== 'string') return;
  if (/,\s|\s,/.test(value)) fail(file, `${label}: no spaces around commas (they cost bytes)`);
  const terms = value.split(',');
  if (terms.some((t) => t.trim() === '')) fail(file, `${label}: empty term`);
  const seen = new Set();
  for (const t of terms) {
    const k = t.toLowerCase();
    if (seen.has(k)) fail(file, `${label}: "${t}" twice`);
    seen.add(k);
  }
  for (const word of new Set([...NAMES[app].split(' '), 'WhenBoat'])) {
    if (word.length > 2 && value.toLowerCase().includes(word.toLowerCase())) fail(file, `${label}: repeats the app name word "${word}" (Apple indexes the name already)`);
  }
}

const count = (text, word) => text.split(word).length - 1;

/** Every text field: never `Walk or drive`; the operator rule for the app's descriptions. */
function words(file, app, fields, descriptions) {
  for (const [label, value] of Object.entries(fields)) {
    if (typeof value !== 'string') continue;
    for (const re of WALK_OR_DRIVE) if (re.test(value)) fail(file, `${label} says "${value.match(re)[0]}": Walk or drive was removed in 1.1`);
    const terminal = unknownTerminal(value);
    if (terminal) fail(file, `${label} names "${terminal}": the app has no such terminal (not in the bundled catalog)`);
    if (app === 'woodstock') {
      for (const op of OPERATORS.slice(1)) if (value.includes(op)) fail(file, `${label} names ${op}: Woodstock names San Francisco Bay Ferry only`);
    }
  }
  for (const [label, value] of Object.entries(descriptions)) {
    if (typeof value !== 'string') continue;
    if (app === 'whenboat') {
      for (const op of OPERATORS) {
        if (count(value, op) < 2) fail(file, `${label} names ${op} ${count(value, op)} time(s): WhenBoat names all four operators in Which ferries and in the not-affiliated line`);
      }
    } else if (!value.includes(OPERATORS[0])) {
      fail(file, `${label} doesn't name ${OPERATORS[0]} (the not-affiliated line)`);
    }
  }
}

function read(file) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  } catch (e) {
    fail(file, `unreadable: ${e.message}`);
    return null;
  }
}

function checkApple(file, app, locale, j) {
  if (j.store !== 'app-store') fail(file, `store should be "app-store"`);
  measure(file, 'appInfo.name', j.appInfo?.name, APPLE_APP.name);
  if (j.appInfo?.name !== NAMES[app]) fail(file, `appInfo.name must be exactly "${NAMES[app]}"`);
  measure(file, 'appInfo.subtitle', j.appInfo?.subtitle, APPLE_APP.subtitle);
  for (const p of PLATFORMS[app]) {
    const v = j.versions?.[p];
    if (!v) {
      fail(file, `versions.${p} is missing`);
      continue;
    }
    for (const [f, limit] of Object.entries(APPLE_VERSION)) {
      if (f === 'keywords') keywords(file, `${p}.keywords`, v.keywords, app);
      else measure(file, `${p}.${f}`, v[f], limit);
    }
  }
  for (const p of Object.keys(j.versions || {})) if (!PLATFORMS[app].includes(p)) fail(file, `unexpected platform ${p}`);
  const fields = { 'appInfo.subtitle': j.appInfo?.subtitle };
  const descriptions = {};
  for (const p of PLATFORMS[app]) {
    for (const f of Object.keys(APPLE_VERSION)) fields[`${p}.${f}`] = j.versions?.[p]?.[f];
    descriptions[`${p}.description`] = j.versions?.[p]?.description;
  }
  words(file, app, fields, descriptions);
}

function checkPlay(file, app, locale, j) {
  if (j.store !== 'google-play') fail(file, `store should be "google-play"`);
  for (const [f, limit] of Object.entries(PLAY_LISTING)) measure(file, `listing.${f}`, j.listing?.[f], limit);
  if (j.listing?.title !== NAMES[app]) fail(file, `listing.title must be exactly "${NAMES[app]}"`);
  measure(file, 'releaseNotes', j.releaseNotes, PLAY_NOTES);
  words(
    file,
    app,
    { 'listing.shortDescription': j.listing?.shortDescription, 'listing.fullDescription': j.listing?.fullDescription, releaseNotes: j.releaseNotes },
    { 'listing.fullDescription': j.listing?.fullDescription },
  );
}

if (notesApp) {
  for (const locale of LOCALES.play) {
    const j = read(path.join('play', notesApp, `${locale}.json`));
    if (j) console.log(`<${locale}>\n${j.releaseNotes}\n</${locale}>`);
  }
  if (problems.length) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  process.exit(0);
}

if (!fs.existsSync(dir)) {
  console.error(`listing-check: no folder ${dir}`);
  process.exit(2);
}
for (const store of ['apple', 'play']) {
  for (const app of Object.keys(NAMES)) {
    const folder = path.join(store, app);
    const present = fs.existsSync(path.join(dir, folder)) ? fs.readdirSync(path.join(dir, folder)).filter((f) => f.endsWith('.json')) : [];
    for (const locale of LOCALES[store]) if (!present.includes(`${locale}.json`)) fail(folder, `missing ${locale}.json`);
    for (const f of present.sort()) {
      const locale = f.replace(/\.json$/, '');
      const file = path.join(folder, f);
      if (!LOCALES[store].includes(locale)) fail(file, `locale ${locale} isn't one this store gets (${LOCALES[store].join(', ')})`);
      const j = read(file);
      if (!j) continue;
      if (j.app !== app) fail(file, `app should be "${app}"`);
      if (j.locale !== locale) fail(file, `locale field "${j.locale}" differs from the file name`);
      if (!j.review?.status) fail(file, 'review.status is missing');
      (store === 'apple' ? checkApple : checkPlay)(file, app, locale, j);
    }
  }
}

const w = Math.max(...rows.map((r) => r[0].length));
const v = Math.max(...rows.map((r) => r[1].length));
for (const [f, label, n] of rows) console.log(`${f.padEnd(w)}  ${label.padEnd(v)}  ${n}`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log(`\nok: ${rows.length} fields in ${dir.split(path.sep).slice(-3).join('/')} within the limits, the operators named, only the app's terminals, no Walk or drive`);
