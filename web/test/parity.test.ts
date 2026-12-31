// What the board shows where the apps and the board were made to agree
// (docs/domain/commute-model.md "Cross-platform parity"): the region's
// default pair when no trip is known, and the one-time note after the move
// from commutes, in the apps' words. Expectations are the page's.
import { describe, expect, it } from "vitest";
import { DEFAULT_PAIR, defaultPair } from "../src/lib/client/route";
import { movedText } from "../src/lib/client/settings-ui";
import { enText } from "../src/lib/client/ui-strings";

const t = (id: string, destinations: string[] = []) => ({ id, destinations });

describe("the region's default pair", () => {
  it("San Francisco Ferry Building to Alameda Seaplane Lagoon, as on the apps", () => {
    const terms = [t("alameda-main-street", ["sf-ferry-building"]), t("alameda-seaplane", ["sf-ferry-building"])];
    terms.push(t("sf-ferry-building", ["alameda-main-street", "alameda-seaplane"]));
    expect(defaultPair(terms)).toEqual(DEFAULT_PAIR);
  });
  it("San Francisco's first destination when Alameda Seaplane isn't served from it", () => {
    expect(defaultPair([t("sf-ferry-building", ["oakland"]), t("oakland", ["sf-ferry-building"])])).toEqual({
      from: "sf-ferry-building",
      to: "oakland",
    });
  });
  it("the catalog's first terminal with a destination when San Francisco isn't in it, and none for no pair", () => {
    expect(defaultPair([t("lonely"), t("vallejo", ["mare-island"]), t("mare-island", [])])).toEqual({
      from: "lonely",
      to: "vallejo",
    });
    expect(defaultPair([t("a", ["gone"])])).toBeNull();
    expect(defaultPair([])).toBeNull();
  });
});

describe("the note after the move from commutes", () => {
  const name = (id: string) => ({ a: "Alameda Main Street", s: "San Francisco" })[id] ?? id;
  it("what was kept, and what wasn't, by name", () => {
    expect(movedText(["commute windows", "commute days", "place names", "commute a ⇄ s"], name)).toBe(
      `${enText("moved.kept")} Not carried over: commute windows, commute days, place names, your commute between Alameda Main Street and San Francisco.`,
    );
  });
  it("the retired heads-up gets its own line, never a `Not carried over` item", () => {
    expect(movedText(["headsUpRetired"], name)).toBe(`${enText("moved.kept")} ${enText("moved.headsUp")}`);
    expect(enText("moved.headsUp")).toBe(
      "The routine heads-up is retired. Leave alerts you set for a boat work as before.",
    );
  });
});
