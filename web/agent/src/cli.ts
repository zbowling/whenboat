// `whenboat`: ferry leave times in a terminal, for people and for agents
// with a shell. `whenboat mcp` runs the same tools as a local MCP server
// over stdio. Answers come from the live WhenBoat API; when it can't be
// reached, from the timetable bundled with the package (no realtime, no
// notices), and the output says so.

import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { inflateRawSync } from "node:zlib";
import { LANGUAGES, isLang } from "../../src/lib/engine/i18n";
import { parseSnapshot } from "../../src/lib/client/snapshot";
import { systemNow } from "./clock";
import { REGION, terminals, timetable, UsageError, whenToLeave, type AskOptions } from "./core";
import { handle } from "./mcp";
import { renderLeave, renderTerminals, renderTimetable } from "./render";
import { liveSource, snapshotSource, SourceError, withFallback, type Source } from "./source";
import { VERSION } from "./version";

const HELP = `whenboat ${VERSION}: when to leave for the ferry (San Francisco Bay)

Usage
  whenboat <from> <to>               when to leave for the next boat you can catch
  whenboat timetable <from> <to>     every sailing on a day
  whenboat terminals [name]          terminals and where each goes
  whenboat mcp                       run as a local MCP server (stdio)

Terminals are ids or names: oakland, "main street alameda", sf, larkspur.

Options
  -m, --minutes <n>   minutes to reach the terminal (default 10)
      --margin <n>    spare minutes at the terminal (default 5)
      --at <time>     answer as of this instant, e.g. 2026-12-21T08:00-08:00
      --date <date>   timetable date, YYYY-MM-DD (default today)
      --lang <code>   ${LANGUAGES.join(", ")} (default en)
      --24h           24-hour times
      --json          machine-readable output
      --offline       use only the bundled timetable
      --api <url>     WhenBoat API base (default https://api.whenboat.com)
  -h, --help          this help
  -v, --version       the version

More: https://whenboat.app`;

interface Args {
  positional: string[];
  flags: Map<string, string | true>;
}

const VALUED = new Set(["minutes", "margin", "at", "date", "lang", "api"]);
const SHORT: Record<string, string> = { m: "minutes", h: "help", v: "version" };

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
    } else if (["help", "version", "json", "offline", "24h"].includes(name)) flags.set(name, true);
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

function bundled(): Source | null {
  try {
    const file = new URL(`./${REGION}-snapshot.deflate`, import.meta.url);
    const s = parseSnapshot(JSON.parse(inflateRawSync(readFileSync(file)).toString("utf8")), REGION);
    return s ? snapshotSource(s) : null;
  } catch {
    return null;
  }
}

type Asker = <T>(ask: (s: Source) => Promise<T>) => Promise<T>;

/** A Source whose every call goes through `run`, so the MCP tools fall back like the commands do. */
function routed(run: Asker, offline: () => boolean): Source {
  return {
    get kind() {
      return offline() ? "bundled" : "live";
    },
    terminals: () => run((s) => s.terminals()),
    retired: () => run((s) => s.retired()),
    board: (a, b, now) => run((s) => s.board(a, b, now)),
    alerts: () => run((s) => s.alerts()),
  };
}

function serveStdio(source: Source) {
  const rl = createInterface({ input: process.stdin });
  const ctx = { source, now: systemNow };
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
  let fellBack = false;
  const fallback = () => {
    fellBack = true;
    return bundled();
  };
  const viaLive = withFallback(live, fallback);
  const run: Asker = offline
    ? (ask) => ask(bundled() ?? noBundle())
    : (ask) => {
        fellBack = false;
        return viaLive(ask);
      };
  const asJson = f.has("json");
  const [command = "", ...rest] = args.positional;

  try {
    if (command === "mcp") {
      await serveStdio(offline ? (bundled() ?? noBundle()) : routed(run, () => fellBack));
      return 0;
    }
    if (command === "terminals") {
      const list = await run((s) => terminals(s, rest.join(" ") || undefined));
      out(asJson ? JSON.stringify({ terminals: list }, null, 2) : renderTerminals(list));
      return list.length ? 0 : 1;
    }
    const isTimetable = command === "timetable";
    const pair = isTimetable ? rest : args.positional;
    if (pair.length !== 2) {
      out(HELP);
      return 2;
    }
    const lang = (f.get("lang") ?? "en") as string;
    if (!isLang(lang)) throw new UsageError(`--lang must be one of ${LANGUAGES.join(", ")}`);
    const at = f.get("at");
    let now = systemNow();
    if (typeof at === "string") {
      now = Date.parse(at);
      if (!Number.isFinite(now)) throw new UsageError("--at must be a date and time, e.g. 2026-12-21T08:00-08:00");
    }
    const minutes = intFlag(f, "minutes");
    const margin = intFlag(f, "margin");
    const ask = (source: Source): AskOptions => ({
      source,
      from: pair[0] ?? "",
      to: pair[1] ?? "",
      now,
      lang: lang,
      clock: f.has("24h") ? "h24" : "h12",
      deviceTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      ...(minutes !== undefined ? { minutesToTerminal: minutes } : {}),
      ...(margin !== undefined ? { marginMinutes: margin } : {}),
    });
    if (isTimetable) {
      const date = f.get("date");
      const r = await run((s) => timetable({ ...ask(s), ...(typeof date === "string" ? { date } : {}) }));
      out(asJson ? JSON.stringify(r, null, 2) : renderTimetable(r));
    } else {
      const r = await run((s) => whenToLeave(ask(s)));
      out(asJson ? JSON.stringify(r, null, 2) : renderLeave(r));
    }
    return 0;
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
