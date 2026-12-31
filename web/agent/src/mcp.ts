// WhenBoat as a Model Context Protocol server: read-only tools over
// core.ts and one interactive MCP Apps view (ui.ts). Transport-neutral: `handle` takes
// one JSON-RPC message and returns the reply, or null for a notification.
// The hosted Worker (worker.ts) serves it over Streamable HTTP and the CLI
// (`whenboat mcp`) over stdio.
//
// Stateless by design: no sessions, no stored questions, nothing about the
// asker kept between calls (AGENTS.md invariant 5). It speaks the
// handshake-based revisions (initialize) and the stateless 2026-07-28 one
// (server/discover, per-request `_meta`) with the same tool set.
// Rules: docs/platforms/agents.md, "The MCP server".

import { LANGUAGES, isLang } from "../../src/lib/engine/i18n";
import {
  dayTrip,
  LIMITS,
  MAX_DAYS_AHEAD,
  readInstant,
  serviceNotices,
  terminalInfo,
  terminals,
  timetable,
  UsageError,
  whenToLeave,
  type AskOptions,
} from "./core";
import type { Now } from "./clock";
import { renderDayTrip, renderLeave, renderNotices, renderTerminal, renderTerminals, renderTimetable } from "./render";
import { SourceError, type Asker, type Source } from "./source";
import { UI_HTML, UI_MIME, UI_URI, UI_URI_FIRST } from "./ui";
import { VERSION } from "./version";

export const PROTOCOL_VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"] as const;
const HANDSHAKE_LATEST = "2025-11-25";
const UI_EXTENSION = "io.modelcontextprotocol/ui";
const SERVER_INFO = { name: "whenboat", title: "WhenBoat", version: VERSION, websiteUrl: "https://whenboat.app" };

export const INSTRUCTIONS = [
  "WhenBoat helps San Francisco Bay ferry riders plan around the boat: when to leave for the next one they can catch, which one gets them somewhere by a time, and which one brings them back.",
  "Use find_terminals to turn a place into a terminal id, when_to_leave for the next boat, arrive_by when they must be somewhere at a time, plan_day_trip for there and back, and ferry_timetable for a whole day's sailings.",
  "Use service_notices for closures, holidays and other news, and terminal_info for parking and access. When planning a day around a ferry, check service_notices too.",
  "Quote the headline and detail as given (`Leave here in 12 min`, `Leave by 5:00 · 5:20 ferry`): they are already rounded down toward leaving early, and every time is in the terminal's time zone.",
  "minutes_to_terminal is how long the rider takes to reach the terminal; ask or use what you know about them, and say which number you used.",
  "A notice labelled `WhenBoat advisory` is the WhenBoat team's own banner, not the operator's words.",
  "Each result has a link to the WhenBoat board for that route; offer it for a reminder to leave, or to see more. Live boat positions are only on whenboat.app: offer the live boats link when they ask where a boat is.",
].join(" ");

export interface Context {
  /** Runs one whole tool call on one Source, so an answer never mixes two. */
  ask: Asker;
  now: Now;
}

type Id = string | number | null;
interface Request {
  jsonrpc: "2.0";
  id?: Id;
  method: string;
  params?: Record<string, unknown>;
}
export type Reply =
  | { jsonrpc: "2.0"; id: Id; result: unknown }
  | { jsonrpc: "2.0"; id: Id; error: { code: number; message: string; data?: unknown } };

const ANNOTATIONS = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

const terminalArg = (role: string) => ({
  type: "string",
  description: `The ${role} terminal: an id from find_terminals (\`oakland\`) or a name (\`Oakland\`, \`SF Ferry Building\`).`,
  minLength: 1,
  maxLength: 80,
});

const instantArg = (description: string) => ({ type: "string", format: "date-time", description });

const wordArgs = {
  lang: { type: "string", enum: [...LANGUAGES], description: "Language of every answer string. Default en." },
  clock: { type: "string", enum: ["12h", "24h"], description: "Time format. Default 12h." },
};

const planArgs = {
  minutes_to_terminal: {
    type: "integer",
    minimum: LIMITS.minutesToTerminal[0],
    maximum: LIMITS.minutesToTerminal[1],
    description: "Minutes the rider needs to reach the terminal. Default 10, the WhenBoat board's default.",
  },
  margin_minutes: {
    type: "integer",
    minimum: LIMITS.marginMinutes[0],
    maximum: LIMITS.marginMinutes[1],
    description: "Spare minutes to arrive before the boat leaves. Default 5.",
  },
  ...wordArgs,
  time_zone: {
    type: "string",
    description:
      "The rider's IANA time zone, when it differs from the terminal's: the answer then says which zone its times are in.",
  },
};

const atArg = {
  at: instantArg(
    "Answer as of this instant (RFC 3339 with offset), up to 7 days ahead, to plan a later trip: `when should I leave tomorrow morning`. Default: now.",
  ),
};

const boatArg = {
  boat: {
    type: "string",
    maxLength: 200,
    description: "Answer about this boat instead of the next one: a row's id from an earlier result.",
  },
};

const afterArg = {
  minutes_after_ferry: {
    type: "integer",
    minimum: LIMITS.minutesToTerminal[0],
    maximum: LIMITS.minutesToTerminal[1],
    description:
      "Minutes from the arrival terminal to where the rider is really going. Default 0: the terminal itself.",
  },
};

/** The card, for a host that shows MCP Apps. The flat key is the one older hosts read. */
const CARD = { ui: { resourceUri: UI_URI }, "ui/resourceUri": UI_URI };

export const TOOLS = [
  {
    name: "find_terminals",
    title: "Find ferry terminals",
    description:
      "List WhenBoat's ferry terminals in the San Francisco Bay, or those matching a place name, with the terminals each has a direct boat to.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: 80, description: "A place or terminal name. Omit to list every terminal." },
      },
      additionalProperties: false,
    },
    annotations: { title: "Find ferry terminals", ...ANNOTATIONS },
  },
  {
    name: "when_to_leave",
    title: "When to leave for the ferry",
    description:
      "When to leave for the next ferry the rider can catch between two terminals, with the boats after it, their arrival times and any service notices. Includes live delays and cancellations when the operator publishes them.",
    inputSchema: {
      type: "object",
      properties: { from: terminalArg("departure"), to: terminalArg("arrival"), ...planArgs, ...atArg, ...boatArg },
      required: ["from", "to"],
      additionalProperties: false,
    },
    annotations: { title: "When to leave for the ferry", ...ANNOTATIONS },
    _meta: CARD,
  },
  {
    name: "arrive_by",
    title: "Ferry to arrive by a time",
    description:
      "Which ferry gets the rider somewhere by a time, when to leave for it, how early it gets them there, and what happens if they miss it. Use it for a meeting, a reservation or a show. Says so when no boat is in time, with the soonest one.",
    inputSchema: {
      type: "object",
      properties: {
        from: terminalArg("departure"),
        to: terminalArg("arrival"),
        there_by: instantArg("When the rider must be there (RFC 3339 with offset), up to six days ahead."),
        ...afterArg,
        ...planArgs,
        ...boatArg,
      },
      required: ["from", "to", "there_by"],
      additionalProperties: false,
    },
    annotations: { title: "Ferry to arrive by a time", ...ANNOTATIONS },
    _meta: CARD,
  },
  {
    name: "plan_day_trip",
    title: "Plan a day trip by ferry",
    description:
      "A day out by ferry: the boat that gets the rider there by a time, the boats back from another time, and the last boat back that day.",
    inputSchema: {
      type: "object",
      properties: {
        from: terminalArg("departure"),
        to: terminalArg("arrival"),
        there_by: instantArg("When the rider wants to be there (RFC 3339 with offset), up to six days ahead."),
        back_after: instantArg("When the rider is ready to head back (RFC 3339 with offset), after there_by."),
        ...afterArg,
        minutes_back_to_terminal: {
          type: "integer",
          minimum: LIMITS.minutesToTerminal[0],
          maximum: LIMITS.minutesToTerminal[1],
          description:
            "Minutes from where they are back to the arrival terminal. Default: minutes_after_ferry, else 10.",
        },
        ...planArgs,
      },
      required: ["from", "to", "there_by", "back_after"],
      additionalProperties: false,
    },
    annotations: { title: "Plan a day trip by ferry", ...ANNOTATIONS },
    _meta: CARD,
  },
  {
    name: "ferry_timetable",
    title: "Ferry timetable for a day",
    description:
      "Every sailing between two terminals on one service date (yesterday to six days ahead), each with its leave time for the rider and its arrival, and the day's last boat.",
    inputSchema: {
      type: "object",
      properties: {
        from: terminalArg("departure"),
        to: terminalArg("arrival"),
        date: {
          type: "string",
          format: "date",
          description: "Service date, YYYY-MM-DD, from yesterday to six days ahead. Default: today at the terminal.",
        },
        ...planArgs,
        ...atArg,
      },
      required: ["from", "to"],
      additionalProperties: false,
    },
    annotations: { title: "Ferry timetable for a day", ...ANNOTATIONS },
    _meta: CARD,
  },
  {
    name: "service_notices",
    title: "Ferry service notices",
    description:
      "Ferry news in effect across the San Francisco Bay, or at one terminal: closures, holiday schedules, suspended service and other notices from the operators and WhenBoat, with the terminals each is about.",
    inputSchema: {
      type: "object",
      properties: {
        terminal: {
          ...terminalArg("one"),
          description: "Only notices for this terminal: an id or a name. Omit for all.",
        },
        at: instantArg("Notices in effect at this instant (RFC 3339 with offset), up to 7 days ahead. Default: now."),
        ...wordArgs,
      },
      additionalProperties: false,
    },
    annotations: { title: "Ferry service notices", ...ANNOTATIONS },
  },
  {
    name: "terminal_info",
    title: "Ferry terminal details",
    description:
      "One ferry terminal: where its boats go, wheelchair boarding, the operator's page, and parking where a lot or garage is known (price when the rider gets there, spaces, how to pay or validate).",
    inputSchema: {
      type: "object",
      properties: {
        terminal: terminalArg("ferry"),
        at: instantArg("When the rider gets there (RFC 3339 with offset), up to 7 days ahead. Default: now."),
        ...wordArgs,
      },
      required: ["terminal"],
      additionalProperties: false,
    },
    annotations: { title: "Ferry terminal details", ...ANNOTATIONS },
  },
];

const UI_RESOURCE = {
  uri: UI_URI,
  name: "board",
  title: "WhenBoat card",
  description: "The answer, the boats around it, the timetable and any notices, with controls to change the trip.",
  mimeType: UI_MIME,
};
const UI_META = { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } } };

const ok = (id: Id, result: unknown): Reply => ({ jsonrpc: "2.0", id, result });
const fail = (id: Id, code: number, message: string, data?: unknown): Reply => ({
  jsonrpc: "2.0",
  id,
  error: { code, message, ...(data !== undefined ? { data } : {}) },
});

/** The key in a request's `_meta` that names its protocol version (2026-07-28). */
const META_VERSION = "io.modelcontextprotocol/protocolVersion";
/** The JSON-RPC code of UnsupportedProtocolVersionError. Over HTTP its status is 400. */
export const UNSUPPORTED_VERSION = -32022;
export const isSupported = (version: string) => (PROTOCOL_VERSIONS as readonly string[]).includes(version);
/** The protocol's UnsupportedProtocolVersionError: a client picks a version from `supported` and asks again. */
export const unsupportedVersion = (id: Id, requested: string): Reply =>
  fail(id, UNSUPPORTED_VERSION, "Unsupported protocol version", { supported: [...PROTOCOL_VERSIONS], requested });

function str(args: Record<string, unknown>, key: string): string | undefined {
  const v = args[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") throw new UsageError(`${key} must be a string`);
  return v;
}
function int(args: Record<string, unknown>, key: string): number | undefined {
  const v = args[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "number" || !Number.isInteger(v)) throw new UsageError(`${key} must be a whole number`);
  return v;
}

/** An RFC 3339 instant with an offset, from a day ago to `days` ahead. */
function instant(args: Record<string, unknown>, key: string, now: number, days: number): number | undefined {
  const v = str(args, key);
  if (v === undefined) return undefined;
  const t = readInstant(v);
  if (t === null) throw new UsageError(`${key} must be an RFC 3339 instant with an offset`);
  if (t < now - 86_400_000 || t > now + days * 86_400_000)
    throw new UsageError(`${key} must be within a day ago and ${days} days ahead`);
  return t;
}
/** A time still ahead, inside the days the timetable answers. */
function ahead(args: Record<string, unknown>, key: string, now: number): number {
  const t = instant(args, key, now, MAX_DAYS_AHEAD);
  if (t === undefined) throw new UsageError(`${key} is required`);
  if (t <= now) throw new UsageError(`${key} must be later than now`);
  return t;
}

function words(args: Record<string, unknown>) {
  const lang = str(args, "lang") ?? "en";
  if (!isLang(lang)) throw new UsageError(`lang must be one of ${LANGUAGES.join(", ")}`);
  const clock = str(args, "clock") ?? "12h";
  if (clock !== "12h" && clock !== "24h") throw new UsageError("clock must be 12h or 24h");
  return { lang, clock: clock === "24h" ? ("h24" as const) : ("h12" as const) };
}

function askOptions(args: Record<string, unknown>, ctx: Context, source: Source): AskOptions {
  const from = str(args, "from");
  const to = str(args, "to");
  if (!from || !to) throw new UsageError("from and to are required");
  const now = ctx.now();
  const said = words(args);
  const tz = str(args, "time_zone");
  if (tz !== undefined) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
    } catch {
      throw new UsageError("time_zone must be an IANA zone such as America/Los_Angeles");
    }
  }
  const minutes = int(args, "minutes_to_terminal");
  const margin = int(args, "margin_minutes");
  const boat = str(args, "boat");
  return {
    source,
    from,
    to,
    now: instant(args, "at", now, 7) ?? now,
    ...said,
    ...(minutes !== undefined ? { minutesToTerminal: minutes } : {}),
    ...(margin !== undefined ? { marginMinutes: margin } : {}),
    ...(tz !== undefined ? { deviceTimeZone: tz } : {}),
    ...(boat !== undefined ? { boat } : {}),
  };
}

/** `there_by` and the minutes after the ferry. `at` never moves the clock of a question with a time of its own. */
function arriveOptions(args: Record<string, unknown>, ctx: Context, source: Source) {
  const after = int(args, "minutes_after_ferry");
  return {
    ...askOptions({ ...args, at: undefined }, ctx, source),
    by: { at: ahead(args, "there_by", ctx.now()), ...(after !== undefined ? { afterMinutes: after } : {}) },
  };
}

const textResult = (text: string, structured?: unknown, isError = false) => ({
  content: [{ type: "text", text }],
  ...(structured !== undefined ? { structuredContent: structured } : {}),
  ...(isError ? { isError: true } : {}),
});

/** Refuses an argument the tool doesn't take: dropped in silence, a wrong name would answer another question. */
function checkNames(name: string, args: Record<string, unknown>) {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return;
  const takes = Object.keys(tool.inputSchema.properties);
  const extra = Object.keys(args).filter((k) => args[k] !== undefined && args[k] !== null && !takes.includes(k));
  if (extra.length) throw new UsageError(`${name} doesn't take ${extra.join(", ")}. It takes ${takes.join(", ")}`);
}

async function callTool(name: string, args: Record<string, unknown>, ctx: Context) {
  try {
    checkNames(name, args);
    switch (name) {
      case "find_terminals": {
        const query = str(args, "query");
        const r = await ctx.ask((s) => terminals(s, query));
        return textResult(renderTerminals(r), r);
      }
      case "when_to_leave": {
        const r = await ctx.ask((s) => whenToLeave(askOptions(args, ctx, s)));
        return textResult(renderLeave(r), r);
      }
      case "ferry_timetable": {
        const date = str(args, "date");
        const r = await ctx.ask((s) =>
          timetable({ ...askOptions(args, ctx, s), ...(date !== undefined ? { date } : {}) }),
        );
        return textResult(renderTimetable(r), r);
      }
      case "arrive_by": {
        const r = await ctx.ask((s) => whenToLeave(arriveOptions(args, ctx, s)));
        return textResult(renderLeave(r), r);
      }
      case "plan_day_trip": {
        const back = int(args, "minutes_back_to_terminal") ?? int(args, "minutes_after_ferry");
        const r = await ctx.ask((s) =>
          dayTrip({
            ...arriveOptions(args, ctx, s),
            backAfter: ahead(args, "back_after", ctx.now()),
            ...(back !== undefined ? { minutesBack: back } : {}),
          }),
        );
        return textResult(renderDayTrip(r), r);
      }
      case "service_notices": {
        const terminal = str(args, "terminal");
        const now = instant(args, "at", ctx.now(), 7) ?? ctx.now();
        const r = await ctx.ask((source) =>
          serviceNotices({ source, now, ...words(args), ...(terminal !== undefined ? { terminal } : {}) }),
        );
        return textResult(renderNotices(r), r);
      }
      case "terminal_info": {
        const terminal = str(args, "terminal");
        if (!terminal) throw new UsageError("terminal is required");
        const realNow = ctx.now();
        const now = instant(args, "at", realNow, 7) ?? realNow;
        const r = await ctx.ask((source) => terminalInfo({ source, now, realNow, terminal, ...words(args) }));
        return textResult(renderTerminal(r), r);
      }
      default:
        return null;
    }
  } catch (err) {
    if (err instanceof UsageError) {
      const options = err.candidates.map((t) => `${t.id} (${t.name})`).join(", ");
      return textResult(options ? `${err.message}. Terminals: ${options}` : err.message, undefined, true);
    }
    if (err instanceof SourceError) return textResult(`WhenBoat could not answer: ${err.message}`, undefined, true);
    throw err;
  }
}

function capabilities() {
  return {
    tools: { listChanged: false },
    resources: { listChanged: false, subscribe: false },
    extensions: { [UI_EXTENSION]: { mimeTypes: [UI_MIME] } },
  };
}

/** Result fields every revision accepts; 2026-07-28 requires them. */
const complete = (r: Record<string, unknown>) => ({ resultType: "complete", ...r });
const cacheable = (r: Record<string, unknown>, ttlMs: number) => complete({ ...r, ttlMs, cacheScope: "public" });

function isRequest(x: unknown): x is Request {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return (
    r.jsonrpc === "2.0" &&
    typeof r.method === "string" &&
    (r.params === undefined || (typeof r.params === "object" && r.params !== null))
  );
}

/** One JSON-RPC message in, its reply out (null for a notification or a stray response). */
export async function handle(message: unknown, ctx: Context): Promise<Reply | null> {
  if (!isRequest(message)) {
    const id = (message as { id?: Id } | null)?.id ?? null;
    // A response to something we never sent (we send no requests): ignore it.
    if (typeof message === "object" && message !== null && ("result" in message || "error" in message)) return null;
    return fail(id, -32600, "Invalid Request");
  }
  const isNotification = !("id" in message) || message.id === undefined;
  if (isNotification) return null;
  const id = message.id ?? null;
  const params = message.params ?? {};
  const version = (params._meta as Record<string, unknown> | null | undefined)?.[META_VERSION];
  if (typeof version === "string" && !isSupported(version)) return unsupportedVersion(id, version);
  try {
    switch (message.method) {
      case "initialize": {
        const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : HANDSHAKE_LATEST;
        const protocolVersion = isSupported(asked) && asked !== "2026-07-28" ? asked : HANDSHAKE_LATEST;
        return ok(id, {
          protocolVersion,
          capabilities: capabilities(),
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS,
        });
      }
      case "server/discover":
        return ok(
          id,
          cacheable(
            {
              supportedVersions: [...PROTOCOL_VERSIONS],
              capabilities: capabilities(),
              instructions: INSTRUCTIONS,
              _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO },
            },
            3_600_000,
          ),
        );
      case "ping":
        return ok(id, complete({}));
      case "tools/list":
        return ok(id, cacheable({ tools: TOOLS }, 3_600_000));
      case "tools/call": {
        const name = typeof params.name === "string" ? params.name : "";
        const args = (
          typeof params.arguments === "object" && params.arguments !== null ? params.arguments : {}
        ) as Record<string, unknown>;
        const result = await callTool(name, args, ctx);
        if (!result) return fail(id, -32602, `Unknown tool: ${name}`);
        return ok(id, complete(result));
      }
      case "resources/list":
        return ok(id, cacheable({ resources: [{ ...UI_RESOURCE, _meta: UI_META }] }, 3_600_000));
      case "resources/templates/list":
        return ok(id, cacheable({ resourceTemplates: [] }, 3_600_000));
      case "resources/read": {
        const uri = params.uri;
        if (uri !== UI_URI && uri !== UI_URI_FIRST) return fail(id, -32602, "Resource not found", { uri });
        return ok(id, cacheable({ contents: [{ uri, mimeType: UI_MIME, text: UI_HTML, _meta: UI_META }] }, 3_600_000));
      }
      case "prompts/list":
        return ok(id, cacheable({ prompts: [] }, 3_600_000));
      default:
        return fail(id, -32601, `Method not found: ${message.method}`);
    }
  } catch (err) {
    return fail(id, -32603, err instanceof Error ? err.message : "Internal error");
  }
}
