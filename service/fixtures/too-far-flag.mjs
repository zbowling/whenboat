// flag/cases.json: the too-far flag (docs/domain/travel-time.md "The too-far flag").
//
// Hand-written, like everything build.mjs emits. The flag is the one short
// value the app saves for the surfaces that never see a location: a
// terminal, a way and a time. `read` pins what a surface without location
// takes from it, `surfaces` what the answer then says (the answer of a
// scenario named by `like`), and `write` what the app does with it.

export function tooFarFlagFixtures({ at, MON, TUE }) {
  const NOW = at(MON, "20:22");
  const SF = "sf-ferry-building";
  const SEA = "alameda-seaplane";
  const flag = (takenAt, over = {}) => ({ v: 1, terminal: SF, way: "walk", takenAt, ...over });
  const applies = (mode, until) => ({ mode, until, demo: { table: false, location: false } });

  const read = (id, note, flagValue, terminal, mode, expect) => ({
    id,
    note,
    flag: flagValue,
    terminal,
    mode,
    now: NOW,
    expect,
    // A Live Activity for a countdown to this terminal in this way ends exactly when the flag applies.
    liveActivityEnds: expect !== null,
  });

  const surface = (id, note, scenario, flagValue, mode, like, over = {}) => ({
    id,
    note,
    scenario,
    flag: flagValue,
    mode,
    now: NOW,
    like,
    ...over,
  });

  const write = (id, note, prev, args, expect) => ({ id, note, prev, now: NOW, ...args, expect });
  const args = (over) => ({ locationOn: true, terminal: SF, mode: "walk", tooFar: true, ...over });
  const WRITTEN = (over = {}) => ({ action: "write", flag: flag(at(MON, "20:22"), over) });

  return {
    description:
      "The too-far flag: { v: 1, terminal, way: walk | bike, takenAt }, the one short value the app saves for the surfaces that never see a location (docs/domain/travel-time.md \"The too-far flag\"). It holds no coordinates and no distance. read: tooFarFromFlag(flag, terminal, mode, now) → { mode, until, demo } | null, where terminal and mode are the surface's own (the trip's FROM and the way of getting there for it). It is non-null only when flag.v is 1, flag.way is walk or bike, flag.terminal is the terminal, flag.way is the mode, takenAt is not more than 5 s after now, and now < takenAt + 10 minutes (so a flag exactly 10 minutes old is stale). until = takenAt + 10 minutes, demo both false. liveActivityEnds: a Live Activity counting down to a sailing from this terminal in this way ends when the read is non-null (it is never brought back by itself). surfaces: the scenario's board, plan and now with its `tooFar` input replaced by the read, answer exactly as the scenario named by `like` expects (the answer, rows and text). write: nextTooFarFlag(prev, { locationOn, terminal, mode, tooFar, now }) → keep | clear | write { flag }: location off clears a saved flag; a too-far answer for a walk or bike writes the flag with takenAt = now to the whole second, but leaves a flag for the same terminal and way taken under 60 s ago alone (the first instant it is 60 s old it is written again); any other answer clears a flag that names this terminal and keeps one that names another.",
    read: [
      read(
        "fresh-walk",
        "Taken 61 s ago: counts until 8:31:00.",
        flag(at(MON, "20:21")),
        SF,
        "walk",
        applies("walk", at(MON, "20:31")),
      ),
      read("taken-now", "Taken this second.", flag(at(MON, "20:22")), SF, "walk", applies("walk", at(MON, "20:32"))),
      read(
        "fresh-bike",
        "The same by bike: ten minutes whatever the way (a fix counts 90 s, the flag 600 s).",
        flag(at(MON, "20:21"), { way: "bike" }),
        SF,
        "bike",
        applies("bike", at(MON, "20:31")),
      ),
      read(
        "one-second-short-of-ten-minutes",
        "Taken 9 min 59 s ago: still counts, until 8:22:01.",
        flag(at(MON, "20:12:01")),
        SF,
        "walk",
        applies("walk", at(MON, "20:22:01")),
      ),
      read(
        "exactly-ten-minutes",
        "Taken exactly 10 min ago: stale (until is now), so the usual answer shows.",
        flag(at(MON, "20:12")),
        SF,
        "walk",
        null,
      ),
      read("older", "Taken at 8:00: stale.", flag(at(MON, "20:00")), SF, "walk", null),
      read(
        "five-seconds-ahead",
        "Taken 5 s after now: within the clock's tolerance, counts.",
        flag(at(MON, "20:22:05")),
        SF,
        "walk",
        applies("walk", at(MON, "20:32:05")),
      ),
      read(
        "beyond-the-tolerance",
        "Taken 5.001 s after now: not believed.",
        flag(at(MON, "20:22:05.001")),
        SF,
        "walk",
        null,
      ),
      read(
        "another-terminal",
        "The flag names Alameda Seaplane; the surface follows the Ferry Building: ignored.",
        flag(at(MON, "20:21"), { terminal: SEA }),
        SF,
        "walk",
        null,
      ),
      read(
        "the-other-end-of-the-trip",
        "The same flag, for the surface whose FROM is Alameda Seaplane: counts.",
        flag(at(MON, "20:21"), { terminal: SEA }),
        SEA,
        "walk",
        applies("walk", at(MON, "20:31")),
      ),
      read(
        "another-way",
        "The flag says walk; this terminal's way for the surface is bike: ignored.",
        flag(at(MON, "20:21")),
        SF,
        "bike",
        null,
      ),
      read("a-drive", "The surface's way is drive: never too far.", flag(at(MON, "20:21")), SF, "drive", null),
      read(
        "bus-or-another-way",
        "The surface's way is the rider's own minutes (no mode): ignored.",
        flag(at(MON, "20:21")),
        SF,
        null,
        null,
      ),
      read(
        "a-drive-flag",
        "A flag that names drive is not one this reader knows: ignored.",
        flag(at(MON, "20:21"), { way: "drive" }),
        SF,
        "drive",
        null,
      ),
      read(
        "a-later-version",
        "v 2: a build that doesn't know it ignores it.",
        flag(at(MON, "20:21"), { v: 2 }),
        SF,
        "walk",
        null,
      ),
      read("no-flag", "Nothing saved: the usual answer.", null, SF, "walk", null),
    ],
    surfaces: [
      surface(
        "fresh-walk-says-too-far",
        "A widget, the watch or the tile for the Ferry Building trip on foot, with a flag taken 61 s ago: the app's too-far answer.",
        "too-far-walk",
        flag(at(MON, "20:21")),
        "walk",
        "too-far-walk",
      ),
      surface(
        "fresh-bike-says-too-far",
        "By bike.",
        "too-far-bike",
        flag(at(MON, "20:21"), { way: "bike" }),
        "bike",
        "too-far-bike",
      ),
      surface(
        "woodstock-dock-wording",
        "Woodstock's water shuttle: the hint says the dock. Its flag is its own (a Woodstock app group), here with the shuttle's terminal.",
        "too-far-dock",
        flag(at(TUE, "17:09"), { terminal: "alameda-bohol-circle" }),
        "walk",
        "too-far-dock",
        { now: at(TUE, "17:10") },
      ),
      surface(
        "exactly-ten-minutes-says-the-usual-time",
        "Taken exactly 10 min ago: the usual answer, the one `too-far-fix-expired` expects at this instant.",
        "too-far-walk",
        flag(at(MON, "20:12")),
        "walk",
        "too-far-fix-expired",
      ),
      surface(
        "another-terminal-says-the-usual-time",
        "The flag names Alameda Seaplane: ignored.",
        "too-far-walk",
        flag(at(MON, "20:21"), { terminal: SEA }),
        "walk",
        "too-far-fix-expired",
      ),
      surface(
        "another-way-says-the-usual-time",
        "The flag says bike, the surface walks: ignored.",
        "too-far-walk",
        flag(at(MON, "20:21"), { way: "bike" }),
        "walk",
        "too-far-fix-expired",
      ),
      surface(
        "before-the-horizon-says-the-usual-time",
        "A fresh flag, but the usual answer's boat is more than 90 minutes away: the usual time answers, as in the app.",
        "too-far-before-the-horizon",
        flag(at(MON, "18:04")),
        "walk",
        "too-far-before-the-horizon",
        { now: at(MON, "18:04:30") },
      ),
    ],
    write: [
      write(
        "first-too-far",
        "A too-far answer with nothing saved: write, to the whole second.",
        null,
        args({ now: at(MON, "20:22:00.500") }),
        WRITTEN(),
      ),
      write(
        "too-far-again-soon",
        "The same terminal and way, saved 30 s ago: leave it.",
        flag(at(MON, "20:21:30")),
        args(),
        { action: "keep" },
      ),
      write("too-far-again-at-59-seconds", "Saved 59 s ago: leave it.", flag(at(MON, "20:21:01")), args(), {
        action: "keep",
      }),
      write(
        "too-far-again-at-60-seconds",
        "Saved 60 s ago: write again.",
        flag(at(MON, "20:21:00")),
        args(),
        WRITTEN(),
      ),
      write(
        "too-far-in-another-way",
        "Saved for walk, the answer is too far to bike: write for bike.",
        flag(at(MON, "20:21:50")),
        args({ mode: "bike" }),
        WRITTEN({ way: "bike" }),
      ),
      write(
        "too-far-from-another-terminal",
        "Saved for Alameda Seaplane, the answer is too far for the Ferry Building: write the new one (one flag).",
        flag(at(MON, "20:21:50"), { terminal: SEA }),
        args(),
        WRITTEN(),
      ),
      write(
        "saved-from-the-future",
        "A saved flag taken after now (a clock moved back): write again.",
        flag(at(MON, "20:23")),
        args(),
        WRITTEN(),
      ),
      write(
        "too-far-by-drive-never",
        "A way that is never too far (drive): nothing is written.",
        null,
        args({ mode: "drive" }),
        { action: "keep" },
      ),
      write(
        "no-longer-too-far",
        "The answer isn't too far for the terminal the flag names (the rider moved, or chose another way): clear.",
        flag(at(MON, "20:21:50")),
        args({ tooFar: false }),
        { action: "clear" },
      ),
      write(
        "not-too-far-elsewhere",
        "The answer isn't too far for another terminal: the flag for this one stays.",
        flag(at(MON, "20:21:50"), { terminal: SEA }),
        args({ tooFar: false }),
        { action: "keep" },
      ),
      write("nothing-to-clear", "Not too far and nothing saved.", null, args({ tooFar: false }), { action: "keep" }),
      write(
        "location-off",
        "Location turned off: clear whatever is saved.",
        flag(at(MON, "20:21:50")),
        args({ locationOn: false, tooFar: false }),
        { action: "clear" },
      ),
      write(
        "location-off-nothing-saved",
        "Location off and nothing saved.",
        null,
        args({ locationOn: false, tooFar: false }),
        { action: "keep" },
      ),
    ],
  };
}
