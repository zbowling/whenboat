// The `whenboat` command shows ferry leave times in a terminal, for people and for agents
// with a shell. `whenboat mcp` runs the same tools as a local MCP server
// over stdio. Answers come from the live WhenBoat API; when it can't be
// reached, from the timetable bundled with the package (no realtime, no
// notices), and the output says so.
// Rules: docs/platforms/agents.md.

import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { inflateRawSync } from "node:zlib";
import { LANGUAGES, isLang } from "../../src/lib/engine/i18n";
import { nextTimeOfDay } from "../../src/lib/engine/arrive";
import { DEFAULT_TIME_ZONE } from "../../src/lib/client/cache";
import { parseSnapshot } from "../../src/lib/client/snapshot";
import { systemNow } from "./clock";
import {
  dayTrip,
  readInstant,
  REGION,
  serviceNotices,
  terminalInfo,
  terminals,
  timetable,
  UsageError,
  whenToLeave,
  type AskOptions,
} from "./core";
import { handle } from "./mcp";
import { renderDayTrip, renderLeave, renderNotices, renderTerminal, renderTerminals, renderTimetable } from "./render";
import { liveSource, snapshotSource, SourceError, withFallback, type Asker, type Source } from "./source";
import { VERSION } from "./version";

const HELP = `whenboat ${VERSION}: when to leave for the ferry (San Francisco Bay)

Usage
  whenboat <from> <to>               when to leave for the next boat you can catch
  whenboat <from> <to> --by <time>   which boat gets you there by a time
  whenboat trip <from> <to> --by <time> --back <time>
                                     a day out: the boat there and the boats back
  whenboat timetable <from> <to>     every sailing on a day
  whenboat notices [terminal]        closures, holidays and other ferry news
  whenboat terminal <name>           one terminal: its boats, access and parking
  whenboat terminals [name]          terminals and where each goes
  whenboat mcp                       run as a local MCP server (stdio)

Terminals are ids or names: oakland, "main street alameda", sf, larkspur.
A time is HH:MM on the ferry's clock, the next one to come (18:30), or an
instant (2026-12-21T08:00-08:00).

Options
  -m, --minutes <n>   minutes to reach the terminal (default 10)
      --margin <n>    spare minutes at the terminal (default 5)
      --at <time>     answer as of this time instead of now
      --by <time>     when you need to be there
      --after <n>     minutes from the ferry to where you're going (default 0)
      --back <time>   when you're ready to head back (trip)
      --date <date>   timetable date, YYYY-MM-DD (default today)
      --lang <code>   ${LANGUAGES.join(", ")} (default en)
      --24h           24-hour times
      --json          machine-readable output
  -o, --open          open the route on whenboat.app too
      --offline       use only the bundled timetable
      --api <url>     WhenBoat API base (default https://api.whenboat.com)
  -h, --help          this help
  -v, --version       the version

More: https://whenboat.app`;

interface Args {
  positional: string[];
  flags: Map<string, string | true>;
}

const VALUED = new Set(["minutes", "margin", "at", "by", "after", "back", "date", "lang", "api"]);
const SHORT: Record<string, string> = { m: "minutes", o: "open", h: "help", v: "version" };

export function parseArgs(argv: readonly string[]): Args {
  const positional: string[] = [];
  const flags = new Map<string, string | true>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    if (a === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    const long = /^--([a-z0-9-]+)(?:=(.*))?$/.exec(a);
    const short = /^-([a-z])$/.exec(a);
    const name = long?.[1] ?? (short?.[1] ? SHORT[short[1]] : undefined);
    if (!name) {
      if (a.startsWith("-") && !/^-\d/.test(a)) throw new UsageError(`unknown option ${a}`);
      positional.push(a);
      continue;
    }
    if (VALUED.has(name)) {
      const v = long?.[2] ?? argv[++i];
      if (v === undefined) throw new UsageError(`--${name} needs a value`);
      flags.set(name, v);
    } else if (["help", "version", "json", "offline", "open", "24h"].includes(name)) flags.set(name, true);
    else throw new UsageError(`unknown option ${a}`);
  }
  return { positional, flags };
}

function intFlag(f: Args["flags"], name: string): number | undefined {
  const v = f.get(name);
  if (v === undefined) return undefined;
  if (typeof v !== "string" || !/^\d+$/.test(v)) throw new UsageError(`--${name} must be a whole number`);
  return Number(v);
}

/**
 * A typed time: `18:30` is the next time the ferry's clock reads it after
 * `from`; anything else is an instant with an offset.
 */
export function timeFlag(f: Args["flags"], name: string, from: number): number | undefined {
  const v = f.get(name);
  if (typeof v !== "string") return undefined;
  const hm = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(v);
  if (hm) return nextTimeOfDay(Number(hm[1]), Number(hm[2]), from, DEFAULT_TIME_ZONE);
  const t = readInstant(v);
  if (t === null) throw new UsageError(`--${name} must be HH:MM or an instant, e.g. 2026-12-21T08:00-08:00`);
  return t;
}

/** Opens a whenboat.app page in the person's browser. Without one, the printed link is enough. */
function openLink(url: string) {
  const [cmd, args]: [string, string[]] =
    process.platform === "darwin"
      ? ["open", [url]]
      : process.platform === "win32"
        ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
        : ["xdg-open", [url]];
  const child = spawn(cmd, args, { stdio: "ignore", detached: true });
  child.on("error", () => undefined);
  child.unref();
}

function bundled(): Source | null {
  try {
    const file = new URL(`./${REGION}-snapshot.deflate`, import.meta.url);
    const s = parseSnapshot(JSON.parse(inflateRawSync(readFileSync(file)).toString("utf8")), REGION);
    return s ? snapshotSource(s) : null;
  } catch {
    return null;
  }
}

function serveStdio(ask: Asker) {
  const rl = createInterface({ input: process.stdin });
  const ctx = { ask, now: systemNow };
  rl.on("line", (line) => {
    if (!line.trim()) return;
    let msg: unknown;
    try {
      msg = JSON.parse(line);
    } catch {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`,
      );
      return;
    }
    void handle(msg, ctx).then((reply) => {
      if (reply) process.stdout.write(`${JSON.stringify(reply)}\n`);
    });
  });
  return new Promise<void>((resolve) => rl.on("close", resolve));
}

export async function main(
  argv: readonly string[],
  out = (s: string) => process.stdout.write(`${s}\n`),
): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (err) {
    process.stderr.write(`whenboat: ${(err as Error).message}\n`);
    return 2;
  }
  const f = args.flags;
  if (f.has("help")) return (out(HELP), 0);
  if (f.has("version")) return (out(VERSION), 0);

  const api = f.get("api");
  const live = liveSource({
    region: REGION,
    ...(typeof api === "string" ? { apiBase: api } : {}),
    userAgent: `whenboat-cli/${VERSION}`,
    now: systemNow,
  });
  const offline = f.has("offline");
  const noBundle = () => {
    throw new SourceError("no bundled timetable in this package", true);
  };
  // Each ask runs whole on one source, which its result names.
  const run: Asker = offline ? (ask) => ask(bundled() ?? noBundle()) : withFallback(live, bundled);
  const asJson = f.has("json");
  const [command = "", ...rest] = args.positional;

  try {
    if (command === "mcp") {
      await serveStdio(run);
      return 0;
    }
    if (command === "terminals") {
      const r = await run((s) => terminals(s, rest.join(" ") || undefined));
      out(asJson ? JSON.stringify(r, null, 2) : renderTerminals(r));
      return r.terminals.length ? 0 : 1;
    }
    const lang = (f.get("lang") ?? "en") as string;
    if (!isLang(lang)) throw new UsageError(`--lang must be one of ${LANGUAGES.join(", ")}`);
    const clock = f.has("24h") ? "h24" : "h12";
    const realNow = systemNow();
    const now = timeFlag(f, "at", realNow) ?? realNow;
    /** Prints an answer, and opens its page when asked. */
    const show = <T>(r: T, text: (r: T) => string, link: string): number => {
      out(asJson ? JSON.stringify(r, null, 2) : text(r));
      if (f.has("open")) openLink(link);
      return 0;
    };
    if (command === "notices") {
      const terminal = rest.join(" ");
      const r = await run((source) => serviceNotices({ source, now, lang, clock, ...(terminal ? { terminal } : {}) }));
      return show(r, renderNotices, r.link);
    }
    if (command === "terminal" && rest.length) {
      const terminal = rest.join(" ");
      const r = await run((source) => terminalInfo({ source, now, realNow, lang, clock, terminal }));
      return show(r, renderTerminal, r.link);
    }
    const isTimetable = command === "timetable";
    const isTrip = command === "trip";
    const pair = isTimetable || isTrip ? rest : args.positional;
    if (pair.length !== 2) {
      out(HELP);
      return 2;
    }
    const minutes = intFlag(f, "minutes");
    const margin = intFlag(f, "margin");
    const ask = (source: Source): AskOptions => ({
      source,
      from: pair[0] ?? "",
      to: pair[1] ?? "",
      now,
      lang: lang,
      clock,
      deviceTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...(minutes !== undefined ? { minutesToTerminal: minutes } : {}),
      ...(margin !== undefined ? { marginMinutes: margin } : {}),
    });
    if (isTimetable) {
      const date = f.get("date");
      const r = await run((s) => timetable({ ...ask(s), ...(typeof date === "string" ? { date } : {}) }));
      return show(r, renderTimetable, r.link);
    }
    const at = timeFlag(f, "by", now);
    const after = intFlag(f, "after");
    if (at !== undefined && at <= now) throw new UsageError("--by must be a time still to come");
    const by = at === undefined ? undefined : { at, ...(after !== undefined ? { afterMinutes: after } : {}) };
    if (isTrip) {
      const backAfter = by && timeFlag(f, "back", by.at);
      if (!by || backAfter === undefined) throw new UsageError("trip needs --by <time> and --back <time>");
      const r = await run((s) =>
        dayTrip({ ...ask(s), by, backAfter, ...(after !== undefined ? { minutesBack: after } : {}) }),
      );
      return show(r, renderDayTrip, r.out.link);
    }
    const r = await run((s) => whenToLeave({ ...ask(s), ...(by ? { by } : {}) }));
    return show(r, renderLeave, r.link);
  } catch (err) {
    if (err instanceof UsageError) {
      process.stderr.write(`whenboat: ${err.message}\n`);
      if (err.candidates.length)
        process.stderr.write(`${err.candidates.map((t) => `  ${t.id.padEnd(28)} ${t.name}`).join("\n")}\n`);
      return 2;
    }
    if (err instanceof SourceError) {
      process.stderr.write(`whenboat: ${err.message}\n`);
      return 3;
    }
    throw err;
  }
}
