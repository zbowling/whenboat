// Driver defaults (docs/domain/travel-time.md, "Driver defaults"): each
// terminal's park-and-walk minutes and
// boarding-line windows live in the region config and reach riders two ways:
// the web board's small bundled copy, and the shipped travel table the apps
// read. Both must say what the config says, or the same commute would get a
// different leave-by on the web and in an app.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { sfbay } from "../../src/regions/sfbay.ts";
import type { LineWindow } from "../../src/regions/types.ts";
import { decodeTravel, TRAVEL_DESTINATIONS, travelFileName } from "../../tools/lib/travel-files.ts";
import { SERVICE_ROOT } from "./feeds.ts";

const REPO = join(SERVICE_ROOT, "..");
interface Numbers {
  parkAndWalkMinutes: number;
  line?: LineWindow[];
}
const numbers = (a: Numbers): Numbers => ({
  parkAndWalkMinutes: a.parkAndWalkMinutes,
  ...(a.line?.length ? { line: a.line } : {}),
});
const config = Object.fromEntries(Object.entries(sfbay.access ?? {}).map(([id, a]) => [id, numbers(a)]));

/**
 * What the shipped table says where it lags the config, until it is rebuilt
 * from it (`npm run travel`, then `ship`; the merge checklist in
 * travel-time.md, "What is built, and what ships later"). The apps read the
 * table, so nothing here reaches their riders before that. Empty it once the
 * table is re-shipped: the last test below fails until it is.
 */
const SHIPPED_BEFORE_RESHIP: Record<string, Numbers> = {};

describe("the driver defaults", () => {
  it("are Seaplane's 3 min parking and its weekday-morning line window, and no other terminal's line", () => {
    expect(config["alameda-seaplane"]).toEqual({
      parkAndWalkMinutes: 3,
      line: [{ minutes: 8, days: [1, 2, 3, 4, 5], from: "06:00", to: "09:30" }],
    });
    for (const [id, a] of Object.entries(config)) if (id !== "alameda-seaplane") expect(a.line, id).toBeUndefined();
  });

  // Golden Gate Ferry: a plan's line is its from-terminal's (`planLine` looks the
  // plain slug up), so a Golden Gate pair has none as long as none of the terminals it leaves from lists
  // one. Its own placeholder parking minutes are untouched by the driver defaults.
  it("give no Golden Gate Ferry pair a line, and give Larkspur and Sausalito their provisional parking", () => {
    const goldenGate = {
      "sf-ferry-building@goldengateferry": 15,
      larkspur: 6,
      sausalito: 6,
      tiburon: 6,
      "angel-island": 0,
    };
    for (const [id, parkAndWalkMinutes] of Object.entries(goldenGate))
      expect(config[id], id).toEqual({ parkAndWalkMinutes });
    // The Ferry Building's plain entry is what every reader finds for a pair leaving San Francisco, either operator's.
    expect(config["sf-ferry-building"]).toEqual({ parkAndWalkMinutes: 15 });
  });

  it("are bundled with the web board exactly as the region config has them", () => {
    const bundled = JSON.parse(readFileSync(join(REPO, "web/src/data/sfbay-driver-defaults.json"), "utf8")) as {
      region: string;
      terminals: Record<string, Numbers>;
    };
    expect(bundled.region).toBe(sfbay.id);
    expect(bundled.terminals).toEqual(config);
  });
});

const tablePath = join(REPO, TRAVEL_DESTINATIONS[2].dir, travelFileName("sfbay"));

describe.skipIf(!existsSync(tablePath))("the shipped travel table's driver defaults", () => {
  const shipped = () =>
    Object.fromEntries(
      Object.entries(decodeTravel(new Uint8Array(readFileSync(tablePath))).terminals).map(([id, t]) => [
        id,
        numbers(t as Numbers),
      ]),
    );

  it("are the region config's, or exactly the older numbers recorded as waiting for the re-ship", () => {
    expect(shipped()).toEqual({ ...config, ...SHIPPED_BEFORE_RESHIP });
  });

  it("the waiting list names only real differences (empty it once the table is re-shipped)", () => {
    for (const [id, old] of Object.entries(SHIPPED_BEFORE_RESHIP)) expect(old, id).not.toEqual(config[id]);
  });
});
