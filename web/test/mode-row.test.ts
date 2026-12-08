// The mode row's one rule (docs/design/mode-picker.md "When it shows"):
// `locationInUse`, which Settings' `Getting there` reads too, so the two
// never disagree. The row itself is tested in e2e/mode-row.spec.ts.
import { describe, expect, it } from "vitest";
import type { HereStatus } from "../src/lib/client/here-session";
import { locationInUse } from "../src/lib/client/settings-ui";

const status = (o: Partial<HereStatus> = {}): HereStatus => ({
  access: "granted",
  refused: false,
  attempting: false,
  located: false,
  fresh: false,
  usable: false,
  failed: null,
  far: false,
  confirming: false,
  ...o,
});

const loc = (o: { supported?: boolean; on?: boolean; granted?: boolean; status?: Partial<HereStatus> } = {}) => ({
  supported: o.supported ?? true,
  on: () => o.on ?? true,
  granted: () => o.granted ?? true,
  status: () => status(o.status),
});

describe("locationInUse", () => {
  it("is the wish and the grant, with no refusal", () => {
    expect(locationInUse(loc())).toBe(true);
  });

  it("is off with no Geolocation API, the switch off, or no grant yet", () => {
    expect(locationInUse(loc({ supported: false }))).toBe(false);
    expect(locationInUse(loc({ on: false }))).toBe(false);
    expect(locationInUse(loc({ granted: false, status: { access: "prompt" } }))).toBe(false);
  });

  it("is off when the browser said no, even with a grant on record", () => {
    expect(locationInUse(loc({ status: { access: "denied" } }))).toBe(false);
    expect(locationInUse(loc({ status: { refused: true } }))).toBe(false);
  });

  it("needs no fix: far away, stale or not yet located, the row stays", () => {
    expect(locationInUse(loc({ status: { located: false, far: true, fresh: false } }))).toBe(true);
  });
});
