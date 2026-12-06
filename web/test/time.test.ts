// zonedInstant follows java.time's ZonedDateTime.of (the Kotlin port uses it
// directly; Swift's Calendar agrees): an overlap takes the earlier instant, a
// gap moves the wall time forward by the gap. Zones east and west of UTC.
import { describe, expect, it } from "vitest";
import { localParts, parseInstant, zonedInstant } from "../src/lib/engine/time";

const at = (date: string, h: number, m: number, tz: string) => new Date(zonedInstant(date, h, m, tz)).toISOString();

describe("zonedInstant across DST", () => {
  it("ordinary times round-trip", () => {
    for (const tz of ["America/Los_Angeles", "Europe/London", "Australia/Sydney", "Asia/Kolkata", "UTC"]) {
      const ms = zonedInstant("2026-12-07", 16, 48, tz);
      expect(localParts(ms, tz)).toEqual({ year: 2026, month: 12, day: 7, hour: 16, minute: 48, second: 0 });
    }
    expect(zonedInstant("2026-12-07", 16, 48, "America/Los_Angeles")).toBe(parseInstant("2026-12-07T16:48:00-08:00"));
  });
  it("a gap moves forward by the gap (02:30 → 03:30)", () => {
    expect(at("2026-03-08", 2, 30, "America/Los_Angeles")).toBe("2026-03-08T10:30:00.000Z");
    expect(at("2026-03-29", 1, 30, "Europe/London")).toBe("2026-03-29T01:30:00.000Z");
    expect(at("2026-03-29", 2, 30, "Europe/Berlin")).toBe("2026-03-29T01:30:00.000Z");
    expect(at("2026-10-04", 2, 30, "Australia/Sydney")).toBe("2026-10-03T16:30:00.000Z");
  });
  it("a gap at midnight gives 01:00 (Santiago)", () => {
    expect(at("2026-09-06", 0, 0, "America/Santiago")).toBe("2026-09-06T04:00:00.000Z");
  });
  it("an overlap takes the earlier instant", () => {
    expect(at("2026-11-01", 1, 30, "America/Los_Angeles")).toBe("2026-11-01T08:30:00.000Z");
    expect(at("2026-10-25", 1, 30, "Europe/London")).toBe("2026-10-25T00:30:00.000Z");
    expect(at("2026-10-25", 2, 30, "Europe/Berlin")).toBe("2026-10-25T00:30:00.000Z");
    expect(at("2026-04-05", 2, 30, "Australia/Sydney")).toBe("2026-04-04T15:30:00.000Z");
  });
  it("just around the transitions", () => {
    expect(at("2026-03-08", 1, 59, "America/Los_Angeles")).toBe("2026-03-08T09:59:00.000Z");
    expect(at("2026-03-08", 3, 0, "America/Los_Angeles")).toBe("2026-03-08T10:00:00.000Z");
    expect(at("2026-03-29", 0, 59, "Europe/London")).toBe("2026-03-29T00:59:00.000Z");
    expect(at("2026-03-29", 2, 0, "Europe/London")).toBe("2026-03-29T01:00:00.000Z");
    expect(at("2026-10-25", 2, 0, "Europe/London")).toBe("2026-10-25T02:00:00.000Z");
  });
});
