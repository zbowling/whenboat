// Boats an operator's alert calls suspended (docs/domain/suspensions.md):
// what a header says, what the service remembers between feeds
// (fixtures/suspensions), and what the poller stores and /alerts serves.
import { describe, expect, it } from "vitest";
import { handle } from "../../src/api/app.ts";
import { keys } from "../../src/lib/publish/layout.ts";
import { pollRealtime } from "../../src/lib/realtime/poll.ts";
import { saysResumed, saysSuspended, suspensionsAfter } from "../../src/lib/suspensions.ts";
import { getJSON } from "../../src/lib/store/types.ts";
import type { AlertsResponse, RealtimeAlert, RealtimeDoc, Suspension } from "../../src/lib/types.ts";
import { sfbay } from "../../src/regions/sfbay.ts";
import { encodeFeed } from "../shared/gtfsrt-encode.ts";
import { assertMatches } from "./contract.ts";
import { loadJSON } from "./feeds.ts";
import { at, fake511, MON_1650, seededStore } from "./helpers.ts";

const F = loadJSON("suspensions/cases.json") as {
  headers: { header: string; says: "suspended" | "resumed" | null }[];
  feeds: { id: string; steps: { now: string; alerts: RealtimeAlert[]; expect: Suspension[] }[] }[];
};

describe("what an alert's header says", () => {
  for (const { header, says } of F.headers)
    it(`${header} → ${says}`, () => {
      expect(saysSuspended(header)).toBe(says === "suspended");
      expect(saysResumed(header)).toBe(says === "resumed");
    });
});

describe("one alerts feed after another", () => {
  for (const c of F.feeds)
    it(c.id, () => {
      let list: Suspension[] = [];
      for (const s of c.steps) {
        list = suspensionsAfter(list, s.alerts, at(s.now), "America/Los_Angeles");
        expect(list, s.now).toEqual(s.expect);
      }
    });
});

describe("the poller and /alerts", () => {
  const MIN = 60_000;
  const until = at("2026-12-07T18:30:00-08:00");
  /** The feed at `now`: the suspension while `listed`. */
  const feed = (now: number, listed: boolean) =>
    new Response(
      encodeFeed({
        header: { timestamp: now / 1000 },
        entities: listed
          ? [
              {
                id: "s1",
                alert: {
                  headerText: [{ text: "The Alameda Seaplane ferry service has been suspended until further notice" }],
                  activePeriods: [{ start: MON_1650 / 1000, end: until / 1000 }],
                  informedEntities: [{ routeId: "SEA" }],
                },
              },
            ]
          : [],
      }) as Uint8Array<ArrayBuffer>,
    );

  it("stores the suspension, remembers it when the alert goes, and serves it from /alerts only", async () => {
    const { store } = await seededStore();
    const poll = (now: number, alerts: () => Response) =>
      pollRealtime(store, sfbay, {
        apiKey: "k",
        now: () => now,
        fetch: fake511({ tu: () => "delay", alerts }).fetch,
        random: () => 0.5,
      });
    const doc = async () => (await getJSON<RealtimeDoc>(store, keys.realtime("sfbay")))!.value;
    const get = async (path: string, now: number) => {
      const res = await handle(new Request(`https://api.whenboat.example/v1/regions/sfbay/${path}`), {
        store,
        env: { ENVIRONMENT: "development", REGIONS: "sfbay" },
        now: () => now,
        waitUntil: () => undefined,
      } as unknown as Parameters<typeof handle>[1]);
      return await res.json();
    };
    const one = MON_1650 + MIN;
    await poll(one, () => feed(one, true));
    const listed = (await doc()).suspensions!;
    expect(listed).toEqual([
      {
        route: listed[0]!.route,
        service: "ferry",
        start: "2026-12-07T16:50:00-08:00",
        until: "2026-12-07T18:30:00-08:00",
        state: "suspended",
      },
    ]);

    const two = MON_1650 + 4 * MIN;
    await poll(two, () => feed(two, false));
    const gone = [{ ...listed[0]!, state: "unconfirmed" }];
    expect((await doc()).suspensions).toEqual(gone);

    const body = (await get("alerts", two)) as AlertsResponse;
    assertMatches("/v1/regions/{region}/alerts", "get", 200, body);
    expect(body.suspensions).toEqual(gone);
    expect(await get("realtime", two)).not.toHaveProperty("suspensions");
    expect(((await get("alerts", until)) as AlertsResponse).suspensions).toEqual([]);

    // 511 refuses the feed: what is stored can't be confirmed.
    const three = MON_1650 + 7 * MIN;
    await poll(three, () => feed(three, true));
    expect((await doc()).suspensions).toEqual(listed);
    const four = MON_1650 + 10 * MIN;
    await poll(four, () => new Response("Not Found", { status: 404 }));
    expect((await doc()).suspensions).toEqual(gone);
  });
});
