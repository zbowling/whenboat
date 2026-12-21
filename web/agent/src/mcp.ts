// WhenBoat as a Model Context Protocol server: three read-only tools over
// core.ts and one MCP Apps view (ui.ts). Transport-neutral: `handle` takes
// one JSON-RPC message and returns the reply, or null for a notification.
// The hosted Worker (worker.ts) serves it over Streamable HTTP and the CLI
// (`whenboat mcp`) over stdio.
//
// Stateless by design: no sessions, no stored questions, nothing about the
// asker kept between calls (AGENTS.md invariant 5). It speaks the
// handshake-based revisions (initialize) and the stateless 2026-07-28 one
// (server/discover, per-request `_meta`) with the same tool set.

import { LANGUAGES, isLang } from "../../src/lib/engine/i18n";
import { LIMITS, terminals, timetable, UsageError, whenToLeave, type AskOptions } from "./core";
import type { Now } from "./clock";
import { renderLeave, renderTerminals, renderTimetable } from "./render";
import { SourceError, type Asker, type Source } from "./source";
import { UI_HTML, UI_MIME, UI_URI } from "./ui";
import { VERSION } from "./version";

export const PROTOCOL_VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26"] as const;
const HANDSHAKE_LATEST = "2025-11-25";
const UI_EXTENSION = "io.modelcontextprotocol/ui";
const SERVER_INFO = { name: "whenboat", title: "WhenBoat", version: VERSION, websiteUrl: "https://whenboat.app" };

export const INSTRUCTIONS = [
  "WhenBoat answers one question for San Francisco Bay ferry riders: when to leave for the next boat you can catch.",
  "Use find_terminals to turn a place into a terminal id, when_to_leave for the answer, and ferry_timetable for a whole day's sailings.",
  "Quote the headline and detail as given (`Leave here in 12 min`, `Leave by 5:00 · 5:20 ferry`): they are already rounded down toward leaving early, and every time is in the terminal's time zone.",
  "minutes_to_terminal is how long the rider takes to reach the terminal; ask or use what you know about them, and say which number you used.",
  "A notice labelled `WhenBoat advisory` is the WhenBoat team's own banner, not the operator's words.",
  "Each result has a link to the WhenBoat board for that route; offer it when the rider wants to see more.",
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

const commonArgs = {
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
  at: {
    type: "string",
    format: "date-time",
    description:
      "Answer as of this instant (RFC 3339 with offset), up to 7 days ahead, to plan a later trip: `when should I leave tomorrow morning`. Default: now.",
  },
  lang: { type: "string", enum: [...LANGUAGES], description: "Language of every answer string. Default en." },
  clock: { type: "string", enum: ["12h", "24h"], description: "Time format. Default 12h." },
  time_zone: {
    type: "string",
    description:
      "The rider's IANA time zone, when it differs from the terminal's: the answer then says which zone its times are in.",
  },
};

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
      properties: { from: terminalArg("departure"), to: terminalArg("arrival"), ...commonArgs },
      required: ["from", "to"],
      additionalProperties: false,
    },
    annotations: { title: "When to leave for the ferry", ...ANNOTATIONS },
    _meta: { ui: { resourceUri: UI_URI }, "ui/resourceUri": UI_URI },
  },
  {
    name: "ferry_timetable",
    title: "Ferry timetable for a day",
    description:
      "Every sailing between two terminals on one service date (yesterday to six days ahead), each with its leave time for the rider and its arrival.",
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
        ...commonArgs,
      },
      required: ["from", "to"],
      additionalProperties: false,
    },
    annotations: { title: "Ferry timetable for a day", ...ANNOTATIONS },
  },
];

const UI_RESOURCE = {
  uri: UI_URI,
  name: "when-to-leave",
  title: "WhenBoat answer card",
  description: "The answer, the next boats and any notices, as WhenBoat shows them.",
  mimeType: UI_MIME,
};
const UI_META = { ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } } };

const ok = (id: Id, result: unknown): Reply => ({ jsonrpc: "2.0", id, result });
const fail = (id: Id, code: number, message: string, data?: unknown): Reply => ({
  jsonrpc: "2.0",
  id,
  error: { code, message, ...(data !== undefined ? { data } : {}) },
});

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

function askOptions(args: Record<string, unknown>, ctx: Context, source: Source): AskOptions {
  const from = str(args, "from");
  const to = str(args, "to");
  if (!from || !to) throw new UsageError("from and to are required");
  const lang = str(args, "lang") ?? "en";
  if (!isLang(lang)) throw new UsageError(`lang must be one of ${LANGUAGES.join(", ")}`);
  const clockArg = str(args, "clock") ?? "12h";
  if (clockArg !== "12h" && clockArg !== "24h") throw new UsageError("clock must be 12h or 24h");
  const realNow = ctx.now();
  let now = realNow;
  const at = str(args, "at");
  if (at !== undefined) {
    const t = Date.parse(at);
    if (!Number.isFinite(t) || !/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(at))
      throw new UsageError("at must be an RFC 3339 instant with an offset");
    if (t < realNow - 86_400_000 || t > realNow + 7 * 86_400_000)
      throw new UsageError("at must be within a day ago and a week ahead");
    now = t;
  }
  const tz = str(args, "time_zone");
  if (tz !== undefined) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
    } catch {
      throw new UsageError("time_zone must be an IANA zone such as America/Los_Angeles");
    }
  }
  return {
    source,
    from,
    to,
    now,
    lang: lang,
    clock: clockArg === "24h" ? "h24" : "h12",
    ...(int(args, "minutes_to_terminal") !== undefined ? { minutesToTerminal: int(args, "minutes_to_terminal") } : {}),
    ...(int(args, "margin_minutes") !== undefined ? { marginMinutes: int(args, "margin_minutes") } : {}),
    ...(tz !== undefined ? { deviceTimeZone: tz } : {}),
  };
}

const textResult = (text: string, structured?: unknown, isError = false) => ({
  content: [{ type: "text", text }],
  ...(structured !== undefined ? { structuredContent: structured } : {}),
  ...(isError ? { isError: true } : {}),
});

async function callTool(name: string, args: Record<string, unknown>, ctx: Context) {
  try {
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
  try {
    switch (message.method) {
      case "initialize": {
        const asked = typeof params.protocolVersion === "string" ? params.protocolVersion : HANDSHAKE_LATEST;
        const protocolVersion =
          (PROTOCOL_VERSIONS as readonly string[]).includes(asked) && asked !== "2026-07-28" ? asked : HANDSHAKE_LATEST;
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
        if (params.uri !== UI_URI) return fail(id, -32602, "Resource not found", { uri: params.uri });
        return ok(
          id,
          cacheable({ contents: [{ uri: UI_URI, mimeType: UI_MIME, text: UI_HTML, _meta: UI_META }] }, 3_600_000),
        );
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
