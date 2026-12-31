// The timetable beside the answer (tt-scroll.ts): which row is centred,
// where that puts the list, and when the list moves by itself. Hand-worked
// cases from docs/platforms/web.md, "The timetable beside the answer".
import { describe, expect, it } from "vitest";
import { CenterPolicy, centerTarget, centerTop } from "../src/lib/client/tt-scroll";

const row = (sailingId: string, kind = "catchable", isAnswer = false) => ({ sailingId, kind, isAnswer });

describe("centerTarget", () => {
  it("is the answer's boat", () => {
    expect(centerTarget([row("a", "departed"), row("b", "missed"), row("c", "catchable", true), row("d")])).toBe("c");
  });

  it("with no answer row (a leave-now miss, a later day), is the first row that hasn't departed", () => {
    expect(centerTarget([row("a", "departed"), row("b", "departed"), row("c", "missed"), row("d")])).toBe("c");
    expect(centerTarget([row("a", "departed"), row("b", "cancelled"), row("c")])).toBe("b");
  });

  it("is tomorrow's first boat once today's have all sailed", () => {
    expect(centerTarget([row("mon-1", "departed"), row("mon-2", "departed"), row("tue-1"), row("tue-2")])).toBe(
      "tue-1",
    );
  });

  it("is nothing when nothing is listed or everything has sailed", () => {
    expect(centerTarget([])).toBeNull();
    expect(centerTarget([row("a", "departed")])).toBeNull();
  });
});

describe("centerTop", () => {
  const view = { height: 600, scrollHeight: 2400 };

  it("puts the row's middle in the middle of the area", () => {
    // Row 1000..1048: middle 1024, minus half the area (300).
    expect(centerTop(view, { top: 1000, height: 48 })).toBe(724);
  });

  it("can't take the first rows below the top", () => {
    expect(centerTop(view, { top: 26, height: 48 })).toBe(0);
  });

  it("can't take the last rows above the bottom", () => {
    expect(centerTop(view, { top: 2350, height: 48 })).toBe(1800);
  });

  it("doesn't move a list shorter than its area", () => {
    expect(centerTop({ height: 600, scrollHeight: 400 }, { top: 300, height: 48 })).toBe(0);
  });
});

describe("CenterPolicy", () => {
  const SIZE = "600/2400";

  it("centres on open, with a jump", () => {
    const p = new CenterPolicy();
    expect(p.decide("sf|alameda", "A1", SIZE)).toBe("open");
  });

  it("a tick (same boat, same size) never moves it", () => {
    const p = new CenterPolicy();
    p.decide("sf|alameda", "A1", SIZE);
    expect(p.decide("sf|alameda", "A1", SIZE)).toBeNull();
    expect(p.decide("sf|alameda", "A1", SIZE)).toBeNull();
  });

  it("untouched, it follows the next boat when the last one sails", () => {
    const p = new CenterPolicy();
    p.decide("sf|alameda", "A1", SIZE);
    expect(p.decide("sf|alameda", "A2", SIZE)).toBe("follow");
    expect(p.decide("sf|alameda", "A2", SIZE)).toBeNull();
  });

  it("untouched, it keeps the boat centred when the list's size changes (a resize, a new line)", () => {
    const p = new CenterPolicy();
    p.decide("sf|alameda", "A1", SIZE);
    expect(p.decide("sf|alameda", "A1", "500/2400")).toBe("layout");
    expect(p.decide("sf|alameda", "A1", "500/2400")).toBeNull();
    expect(p.decide("sf|alameda", "A1", "500/2450")).toBe("layout");
  });

  it("once the rider scrolls, no redraw, resize or sailed boat moves it", () => {
    const p = new CenterPolicy();
    p.decide("sf|alameda", "A1", SIZE);
    p.touch();
    expect(p.decide("sf|alameda", "A1", SIZE)).toBeNull();
    expect(p.decide("sf|alameda", "A1", "500/2400")).toBeNull();
    expect(p.decide("sf|alameda", "A2", SIZE)).toBeNull();
  });

  it("a new trip centres again with a glide, even after the rider scrolled, and starts untouched", () => {
    const p = new CenterPolicy();
    p.decide("sf|alameda", "A1", SIZE);
    p.touch();
    expect(p.decide("alameda|sf", "B1", SIZE)).toBe("trip");
    expect(p.decide("alameda|sf", "B2", SIZE)).toBe("follow");
  });

  it("re-centres a trip shown again (back to the first after a flip)", () => {
    const p = new CenterPolicy();
    p.decide("sf|alameda", "A1", SIZE);
    p.touch();
    p.decide("alameda|sf", "B1", SIZE);
    expect(p.decide("sf|alameda", "A1", SIZE)).toBe("trip");
  });

  it("does nothing with no row to centre, then centres the first one as on open", () => {
    const p = new CenterPolicy();
    expect(p.decide("sf|alameda", null, SIZE)).toBeNull();
    expect(p.decide("sf|alameda", "A1", SIZE)).toBe("open");
  });

  it("a notification's day holds the list where it put it, on its trip", () => {
    const p = new CenterPolicy();
    p.decide("sf|alameda", "A1", SIZE);
    p.hold("alameda|sf");
    expect(p.decide("alameda|sf", "B1", SIZE)).toBeNull();
    expect(p.decide("alameda|sf", "B2", SIZE)).toBeNull();
    // Another trip after that centres as usual.
    expect(p.decide("sf|alameda", "A1", SIZE)).toBe("trip");
  });

  it("centres again after a reset (the list just became a scroll area)", () => {
    const p = new CenterPolicy();
    p.decide("sf|alameda", "A1", SIZE);
    p.touch();
    p.reset();
    expect(p.decide("sf|alameda", "A1", SIZE)).toBe("open");
  });
});
