// The hosted WhenBoat MCP server (wrangler.mcp.jsonc): Streamable HTTP at
// POST /mcp, stateless, no authentication (public timetable data only).
// Each request is answered on its own: the server keeps no session, stores
// nothing and logs no question (Workers Logs are off). Its only outbound
// calls are the public API's GETs for the pair asked about.
// Rules: docs/platforms/agents.md, "The MCP server".

import { systemNow } from "./clock";
import { handle, isSupported, type Reply, TOOLS, UNSUPPORTED_VERSION, unsupportedVersion } from "./mcp";
import { liveSource, only } from "./source";
import { REGION } from "./core";
import { VERSION } from "./version";

export interface Env {
  /** The WhenBoat API this deployment reads, without a trailing slash. */
  API_BASE: string;
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept, mcp-protocol-version, mcp-method, mcp-name, authorization",
  "access-control-expose-headers": "mcp-protocol-version",
  "access-control-max-age": "86400",
};

const MAX_BODY = 64 * 1024;

/**
 * The body as text, or null once it passes `max` bytes: counted as it
 * streams in, so a body without a Content-Length is never held whole.
 */
export async function readCapped(req: Request, max: number): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", ...CORS, ...extra },
  });

const rpcError = (status: number, code: number, message: string) =>
  json({ jsonrpc: "2.0", id: null, error: { code, message } }, status);

const ABOUT = `WhenBoat MCP server ${VERSION}

Ferry leave times for the San Francisco Bay, for AI assistants.
Add https://mcp.whenboat.app/mcp as a remote MCP server (no sign-in).
Tools: ${TOOLS.map((t) => t.name).join(", ")}.
Board: https://whenboat.app
`;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === "/" && (req.method === "GET" || req.method === "HEAD"))
      return new Response(ABOUT, { headers: { "content-type": "text/plain; charset=utf-8", ...CORS } });
    if (url.pathname !== "/mcp") return new Response("Not found\n", { status: 404, headers: CORS });
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
    // No server-to-client stream: this server never sends requests or notifications of its own.
    if (req.method !== "POST") return new Response(null, { status: 405, headers: { allow: "POST, OPTIONS", ...CORS } });

    const version = req.headers.get("mcp-protocol-version");
    if (version !== null && !isSupported(version)) return json(unsupportedVersion(null, version), 400);
    const length = Number(req.headers.get("content-length") ?? "0");
    if (length > MAX_BODY) return rpcError(413, -32600, "Request too large");

    const text = await readCapped(req, MAX_BODY);
    if (text === null) return rpcError(413, -32600, "Request too large");
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return rpcError(400, -32700, "Parse error");
    }

    const ctx = {
      ask: only(liveSource({ region: REGION, apiBase: env.API_BASE, now: systemNow })),
      now: systemNow,
    };
    if (Array.isArray(body)) {
      // JSON-RPC batches (2025-03-26) still answer, one reply per request.
      if (body.length === 0 || body.length > 16) return rpcError(400, -32600, "Invalid Request");
      const replies = (await Promise.all(body.map((m) => handle(m, ctx)))).filter((r): r is Reply => r !== null);
      return replies.length ? json(replies) : new Response(null, { status: 202, headers: CORS });
    }
    const reply = await handle(body, ctx);
    if (reply === null) return new Response(null, { status: 202, headers: CORS });
    const status = "error" in reply && reply.error.code === UNSUPPORTED_VERSION ? 400 : 200;
    return json(reply, status, version ? { "mcp-protocol-version": version } : {});
  },
};
