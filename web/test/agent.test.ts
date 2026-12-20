// The agent surfaces (web/agent: the `whenboat` CLI and the MCP server):
// every golden scenario they can express answers word for word as the
// fixtures say, terminal names resolve without guessing, and the MCP
// server speaks the protocol and declares what the directories require.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseInstant } from "../src/lib/engine/time";
import type { DepartureBoard } from "../src/lib/engine/types";
import { planOf, whenToLeave, timetable, terminals, UsageError } from "../agent/src/core";
import { handle, TOOLS } from "../agent/src/mcp";
import { renderLeave } from "../agent/src/render";
import type { Source, TerminalEntry } from "../agent/src/source";
import { liveSource, withFallback, SourceError } from "../agent/src/source";
import { matchTerminals, resolveTerminal } from "../agent/src/terminals";
import { UI_HTML, UI_MIME, UI_URI } from "../agent/src/ui";
import { VERSION } from "../agent/src/version";
import { parseArgs } from "../agent/src/cli";
import worker from "../agent/src/worker";
import { loadJSON, scenarioIds, scenarioPlan } from "./fixtures";

/** A Source that answers with one board, as GET /departures would. */
function boardSource(board: DepartureBoard, alerts: readonly unknown[] = []): Source {
  const terms: TerminalEntry[] = [
    { ...board.from, destinations: [board.to.id] },
    { ...board.to, destinations: [] },
  ];
  return {
    kind: "live",
    terminals: () => Promise.resolve(terms),
    retired: () => Promise.resolve([]),
    board: () => Promise.resolve(board),
    alerts: () => Promise.resolve({ alerts, fetchedAt: 0 }),
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- golden fixture JSON is untyped.
type Json = any;
/** Scenarios whose whole input is a board, a time and the typed minutes: what an agent can ask. */
const askable = (sc: Json) => sc.here == null && sc.tooFar == null;

describe("agent answers match the golden scenarios", () => {
  const ids = scenarioIds().filter((id) => askable(loadJSON(`scenarios/${id}.json`)));
  it("covers most scenarios", () => expect(ids.length).toBeGreaterThan(40));
  for (const id of ids) {
    const sc = loadJSON(`scenarios/${id}.json`);
    for (const [clock, key] of [
      ["h12", "h12"],
      ["h24", "h24"],
    ] as const) {
      it(`${id} [${key}]`, async () => {
        const r = await whenToLeave({
          source: boardSource(sc.board),
          from: sc.board.from.id,
          to: sc.board.to.id,
          now: parseInstant(sc.now),
          plan: scenarioPlan(sc),
          deviceTimeZone: sc.deviceTimeZone,
          clock,
        });
        const e = sc.expect;
        expect(r.state).toBe(e.state);
        expect({ headline: r.headline, detail: r.detail, next: r.next, notes: r.notes, zoneNote: r.zoneNote }).toEqual(
          e.text[key],
        );
        expect(r.spoken).toBe(e.spoken[key]);
        expect(r.leaveBy && Date.parse(r.leaveBy)).toBe(e.primary ? parseInstant(e.primary.leaveBy) : null);
        if (e.rows) {
          const words = new Map((e.rows[key] as Json[]).map((w) => [w.sailingId, w]));
          for (const row of r.rows.filter((x) => x.kind !== "departed")) {
            const w = [...words.values()].find((x) => x.status === row.status);
            expect(w, `row ${row.departs} ${row.status}`).toBeTruthy();
          }
        }
        // The text the CLI and the MCP result print carries the engine's words unchanged.
        const text = renderLeave(r);
        for (const line of [r.headline, r.detail, ...(r.next ? [r.next] : []), ...r.notes])
          expect(text).toContain(line);
        expect(r.link).toBe(`https://whenboat.app/?from=${sc.board.from.id}&to=${sc.board.to.id}`);
      });
    }
  }
});

describe("the agent's plan", () => {
  it("is the board's browsing plan when no minutes are given", () => {
    const browsing = loadJSON("scenarios/browsing-without-commute.json").plan;
    const p = planOf({ source: null as unknown as Source, from: "", to: "", now: 0, minutesToTerminal: undefined });
    expect({ ...p, accessMinutes: browsing.accessMinutes }).toEqual(browsing);
  });
  it("counts given minutes as the rider's own", () => {
    expect(
      planOf({ source: null as unknown as Source, from: "", to: "", now: 0, minutesToTerminal: 20 }).ownMinutes,
    ).toBe(true);
  });
});

describe("demo data", () => {
  it("keeps the engine's Demo marker in the footnote", async () => {
    const id = scenarioIds().find((x) => loadJSON(`scenarios/${x}.json`).board.schedule.synthetic === true)!;
    const sc = loadJSON(`scenarios/${id}.json`);
    const r = await whenToLeave({
      source: boardSource(sc.board),
      from: sc.board.from.id,
      to: sc.board.to.id,
      now: parseInstant(sc.now),
    });
    expect(r.synthetic).toBe(true);
    expect(r.footnote.some((s) => /demo/i.test(s))).toBe(true);
  });
});

const CATALOG: TerminalEntry[] = [
  { id: "sf-ferry-building", name: "San Francisco Ferry Building", shortName: "San Francisco" },
  { id: "south-san-francisco", name: "South San Francisco Ferry Terminal", shortName: "South San Francisco" },
  { id: "main-street-alameda", name: "Main Street Alameda Ferry Terminal", shortName: "Main Street Alameda" },
  { id: "alameda-seaplane", name: "Alameda Seaplane Lagoon Ferry Terminal", shortName: "Alameda Seaplane" },
  { id: "oakland", name: "Oakland Ferry Terminal", shortName: "Oakland" },
  {
    id: "jack-london-water-shuttle",
    name: "Jack London Square Water Shuttle Dock",
    shortName: "Jack London Water Shuttle",
  },
];

describe("terminal names", () => {
  const one = (q: string) => resolveTerminal(CATALOG, q).id;
  it("takes ids, whole names and words", () => {
    expect(one("oakland")).toBe("oakland");
    expect(one("Oakland Ferry Terminal")).toBe("oakland");
    expect(one("San Francisco")).toBe("sf-ferry-building");
    expect(one("sf")).toBe("sf-ferry-building");
    expect(one("SF Ferry Building")).toBe("sf-ferry-building");
    expect(one("ssf")).toBe("south-san-francisco");
    expect(one("main st")).toBe("main-street-alameda");
    expect(one("seaplane")).toBe("alameda-seaplane");
    expect(one("jls")).toBe("jack-london-water-shuttle");
  });
  it("never guesses between several", () => {
    expect(() => one("alameda")).toThrow(UsageError);
    expect(matchTerminals(CATALOG, "alameda").map((t) => t.id)).toEqual(["main-street-alameda", "alameda-seaplane"]);
    expect(() => one("vallejo")).toThrow(/no terminal matches/);
  });
  it("reads a retired id as its replacement", () => {
    expect(
      resolveTerminal(CATALOG, "alameda-main-street", {
        retired: [{ id: "alameda-main-street", replacedBy: "main-street-alameda" }],
      }).id,
    ).toBe("main-street-alameda");
  });
});

describe("pairs and ranges", () => {
  const sc = loadJSON(`scenarios/${scenarioIds()[0]}.json`);
  const src = boardSource(sc.board);
  const now = parseInstant(sc.now);
  it("refuses a pair with no direct boat and offers the destinations", async () => {
    await expect(whenToLeave({ source: src, from: sc.board.to.id, to: sc.board.from.id, now })).rejects.toThrow(
      /no direct boat/,
    );
  });
  it("refuses minutes outside the board's own bounds", async () => {
    await expect(
      whenToLeave({ source: src, from: sc.board.from.id, to: sc.board.to.id, now, minutesToTerminal: 500 }),
    ).rejects.toThrow(UsageError);
  });
  it("refuses a timetable date outside yesterday to a week ahead", async () => {
    await expect(
      timetable({ source: src, from: sc.board.from.id, to: sc.board.to.id, now, date: "2001-01-01" }),
    ).rejects.toThrow(UsageError);
  });
  it("lists terminals with their destinations", async () => {
    const list = await terminals(src);
    expect(list.find((t) => t.id === sc.board.from.id)?.destinations).toEqual([
      { id: sc.board.to.id, name: sc.board.to.name },
    ]);
  });
});

describe("live source", () => {
  it("asks only for the pair, from yesterday, and sends no credentials", async () => {
    const urls: string[] = [];
    const fake = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ apiVersion: 1, region: "sfbay", terminals: [], retired: [] }));
    }) as unknown as typeof fetch;
    const s = liveSource({ region: "sfbay", apiBase: "https://api.example/", fetch: fake, now: () => 0 });
    await s.board(
      { id: "oakland", name: "", shortName: "" },
      { id: "sf-ferry-building", name: "", shortName: "" },
      Date.parse("2026-12-21T16:00:00Z"),
    );
    expect(urls).toEqual([
      "https://api.example/v1/regions/sfbay/departures?from=oakland&to=sf-ferry-building&days=8&date=2026-12-20",
    ]);
  });
  it("falls back only when the API can't be reached", async () => {
    const down: Source = {
      ...boardSource(loadJSON(`scenarios/${scenarioIds()[0]}.json`).board),
      terminals: () => Promise.reject(new SourceError("down", true)),
    };
    const notFound: Source = { ...down, terminals: () => Promise.reject(new SourceError("unknown terminal", false)) };
    const bundled = { ...down, kind: "bundled" as const, terminals: () => Promise.resolve([]) };
    expect(await withFallback(down, () => bundled)((s) => s.terminals())).toEqual([]);
    await expect(withFallback(notFound, () => bundled)((s) => s.terminals())).rejects.toThrow(/unknown terminal/);
  });
});

describe("MCP server", () => {
  const sc = loadJSON(`scenarios/${scenarioIds()[0]}.json`);
  const ctx = { source: boardSource(sc.board), now: () => parseInstant(sc.now) };
  const call = (method: string, params?: object) =>
    handle({ jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) }, ctx);

  it("negotiates the handshake and the stateless discovery", async () => {
    const init = (await call("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "t", version: "1" },
    })) as Json;
    expect(init.result.protocolVersion).toBe("2025-06-18");
    expect(init.result.capabilities.extensions["io.modelcontextprotocol/ui"].mimeTypes).toEqual([UI_MIME]);
    const older = (await call("initialize", { protocolVersion: "1999-01-01" })) as Json;
    expect(older.result.protocolVersion).toBe("2025-11-25");
    const d = (await call("server/discover")) as Json;
    expect(d.result.supportedVersions).toContain("2026-07-28");
    expect(d.result.resultType).toBe("complete");
    expect(await handle({ jsonrpc: "2.0", method: "notifications/initialized" }, ctx)).toBeNull();
    expect(((await call("nope")) as Json).error.code).toBe(-32601);
  });
  it("declares every tool read-only with a title, as the connector directories require", async () => {
    const list = ((await call("tools/list")) as Json).result.tools;
    expect(list.map((t: Json) => t.name)).toEqual(["find_terminals", "when_to_leave", "ferry_timetable"]);
    for (const t of list) {
      expect(t.annotations).toMatchObject({
        title: t.title,
        readOnlyHint: true,
        destructiveHint: false,
        openWorldHint: false,
      });
      expect(t.inputSchema.type).toBe("object");
    }
    expect(TOOLS.find((t) => t.name === "when_to_leave")?._meta?.ui.resourceUri).toBe(UI_URI);
  });
  it("answers a tool call with the engine's text and the structured result", async () => {
    const r = (
      (await call("tools/call", {
        name: "when_to_leave",
        arguments: { from: sc.board.from.id, to: sc.board.to.id },
      })) as Json
    ).result;
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent.headline).toBe(r.content[0].text.split("\n")[2]);
  });
  it("turns a bad question into a tool error the model can act on", async () => {
    const r = (
      (await call("tools/call", { name: "when_to_leave", arguments: { from: "atlantis", to: sc.board.to.id } })) as Json
    ).result;
    expect(r.isError).toBe(true);
    expect(r.content[0].text).toMatch(/no terminal matches "atlantis"\. Terminals: /);
    const bad = (
      (await call("tools/call", { name: "when_to_leave", arguments: { from: "a", to: "b", at: "tomorrow" } })) as Json
    ).result;
    expect(bad.isError).toBe(true);
  });
  it("serves the answer card as a self-contained MCP App", async () => {
    const r = ((await call("resources/read", { uri: UI_URI })) as Json).result;
    expect(r.contents[0].mimeType).toBe(UI_MIME);
    expect(r.contents[0].text).toBe(UI_HTML);
    // No network, no inline handlers, text only through textContent.
    expect(UI_HTML).not.toMatch(/https?:\/\/(?!whenboat\.app\/)/);
    expect(UI_HTML).not.toMatch(/\son[a-z]+=|innerHTML|fetch\(/);
    expect(((await call("resources/read", { uri: "ui://other" })) as Json).error.code).toBe(-32602);
  });
});

describe("hosted Worker", () => {
  const env = { API_BASE: "https://api.example" };
  const post = (body: unknown, headers: Record<string, string> = {}) =>
    worker.fetch(
      new Request("https://mcp.example/mcp", {
        method: "POST",
        body: JSON.stringify(body),
        headers: { "content-type": "application/json", ...headers },
      }),
      env,
    );
  it("answers JSON-RPC over POST and accepts notifications", async () => {
    const r = await post({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    expect(r.status).toBe(200);
    expect(r.headers.get("access-control-allow-origin")).toBe("*");
    expect(((await r.json()) as Json).result.tools).toHaveLength(3);
    expect((await post({ jsonrpc: "2.0", method: "notifications/initialized" })).status).toBe(202);
  });
  it("refuses an unknown protocol version, a GET stream and bad JSON", async () => {
    expect(
      (await post({ jsonrpc: "2.0", id: 1, method: "tools/list" }, { "mcp-protocol-version": "1999-01-01" })).status,
    ).toBe(400);
    expect((await worker.fetch(new Request("https://mcp.example/mcp"), env)).status).toBe(405);
    expect(
      (await worker.fetch(new Request("https://mcp.example/mcp", { method: "POST", body: "{" }), env)).status,
    ).toBe(400);
  });
});

describe("CLI", () => {
  it("parses commands and options", () => {
    const a = parseArgs(["oakland", "sf", "-m", "20", "--margin=3", "--json", "--24h"]);
    expect(a.positional).toEqual(["oakland", "sf"]);
    expect(Object.fromEntries(a.flags)).toEqual({ minutes: "20", margin: "3", json: true, "24h": true });
    expect(() => parseArgs(["--bogus"])).toThrow(UsageError);
    expect(() => parseArgs(["--at"])).toThrow(/needs a value/);
  });
  it("keeps the package version in step", () => {
    const pkg = JSON.parse(readFileSync(new URL("../agent/package.json", import.meta.url), "utf8")) as {
      version: string;
    };
    expect(pkg.version).toBe(VERSION);
  });
});
