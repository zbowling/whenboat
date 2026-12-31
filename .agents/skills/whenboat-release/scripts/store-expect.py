"""The words each store screenshot scene must show before its shot, per language.

Read from the engine catalog (service/fixtures/strings/<lang>.json) and
filled by the catalog's own rules, so a run in Spanish checks Spanish words:

  store-expect.py <repo> <lang> <app> apple                      JSON for the Apple UI test:
                                                                 {scene: {"place": [[alt, ...], ...], "shot": [...]}}
  store-expect.py <repo> <lang> <app> android <scene> place|shot one check per line, its alternatives
                                                                 separated by tabs, for the Android script
  store-expect.py <repo> <lang> clock                            h12 or h24: the language's own clock (H24),
                                                                 which every script sets explicitly
  store-expect.py <repo> instant HH:MM                           that minute on the story's day, as an ISO instant:
                                                                 the first Tuesday the bundled timetable covers,
                                                                 its boats checked against STORY_BOATS

Every scene has two lists. `place`: on the main screen, before the scene
does anything (the place and the answer settled: `NEAR YOU`, the journey
line, the headline, the footnote). `shot`: on the surface the shot shows,
just before it (the reminder sheet's ferry and alert time, the Live
Activity's or the live countdown's ferry and leave time, a timetable row,
the widget's headline). A check passes when any of its alternatives is part
of some element's accessibility label (Apple) or text or content
description (Android's UI dump): the spoken form where the element speaks
its own words (the panel, FROM, the footnote), the visible one where it
shows them (the sheet's summary, the Lock Screen, the shade, a widget,
whose description says `Leave 4:25 PM. 5:00 PM ferry`). Android binds a
time to its period with a no-break space; the check reads it as a space.

The figures are the store instant's (docs/release/ship-a-build.md section
7), worked out with the engine on the bundled timetable and travel table
(travel table tt-261205-d59d4878; re-derived on main after the
way of getting there became per departure terminal: the bands are the FROM
terminal's way's, Walk from Seaplane Lagoon and Larkspur, Bike from Seaplane
Lagoon in the mode-picker scene, which taps Walk again after its shot):

- WhenBoat, a Tuesday afternoon (Pacific), the default 5 min margin.
  Alameda Point (37.7788, -122.2863): 0.7 mi from Seaplane Lagoon, a
  12-30 min walk (the journey line says the 30), 14 min by bike. The 5:00 PM
  ferry: leave by 4:25 on foot, 4:41 by bike. On Android, at 4:18, that's
  `Leave here in 7 min` and `23 min`; on Apple, at 4:20, 5 and 21. The 3:50
  has arrived, so the main screen's table starts at the next ferry, not at a
  `departed` row. Larkspur (37.9443, -122.5209, Apple's timetable and dark
  scenes): 0.7 mi from the terminal, a 30 min walk, the 5:15 PM Golden Gate
  ferry, leave by 4:40 (`Leave here in 20 min`); its 3:45 arrives at 4:20,
  so Apple's instant is no earlier. Every value holds for a fix anywhere
  within 15 m of the spot at an accuracy of 3 to 16 m.
- The reminder sheet's alert is 5 minutes before the leave time, or at the
  leave time when that instant isn't ahead of the app's clock (`alert_at`,
  docs/domain/leave-time.md). On Android, at 4:17:30, it's 4:20. The iPhone's
  sheet has its own instant, 4:18 (`Leave here in 7 min` before it opens),
  so its alert is 4:20 too: at 4:20:00 it would be at the leave time. The
  iPad's, at 4:42, is 4:45.
- WhenBoat on iPad, 4:42 PM, the same place: the 5:00 can still be made by
  leaving now, and the headline is the 5:25's, leave by 4:50 on foot (`Leave
  here in 8 min`), 5:06 by bike (`24 min`). The 5:00 row's second line puts the
  screen's bottom between two rows of the timetable beside the clock, on foot
  and by bike; at 4:20 it cuts one in half.
- Woodstock, 4:57 PM: a 31 min walk to the
  Alameda dock from Alameda Landing, 19 min from nearer (later-boats); at
  Jack London Square the rider is at the dock (no journey
  line). The iPhone counts down at the dock (`Departs in 18 min`);
  Android's answer says `You're at the dock`. Woodstock's route block has
  no captions on either platform, so no `NEAR YOU` is checked. Its
  surfaces are checked with the catalog's own fixed words (a ferry, a
  leave-by), not figures, but for the reminder sheet's alert time: 5:10, for
  the 5:48.

Change a place or the instant and these figures change with it: re-derive
them with the engine (the travel band and the departures) before a run. The
date doesn't change them: `instant` takes only a day with the story's boats.

The clock is each language's own default on both platforms (the app's
`Clock: System`, and the status bar, which follows the device): 12-hour in
en, es, zh-Hant and tl (`4:25 PM`, `下午4:25`), 24-hour in zh-Hans and vi,
whose regions (zh_CN, vi_VN; Android's zh-Hans-CN, vi-VN) default to it
(`16:25`; CLDR's hour cycle, as iOS, macOS and Android read it).
H24 lists them; the figures are written in the language's clock, and the
scripts set that clock explicitly (`store-expect.py <repo> <lang> clock`:
the app's -WBClock on Apple, `time_12_24` on Android), so no setting on the
Mac or the emulator leaks in (the Mac app, launched with -AppleLocale
zh_CN, still drew 12 hours on a Mac set to 12).
"""

import datetime
import json
import os
import re
import sys
import zlib
import zoneinfo

# The figures (see the docstring). `n`: the journey line's minutes (the band's
# upper bound); `lo`: the band's lower bound; `leave`: the headline's minutes.
WALK = {"mode": "walk", "n": 30, "lo": 12}
BIKE = {"mode": "bike", "n": 14, "lo": 3}
# On a 24-hour clock: the boat Seaplane Lagoon's scenes leave for, and the walk's leave time.
FERRY = "17:00"
LEAVE_BY = "16:25"
# The headline's minutes at each platform's instant (4:20 PM on the iPhone and the Mac, 4:42 PM on the iPad, 4:18 PM on Android).
LEAVE_IN = {"apple": {"walk": 5, "bike": 21}, "ipad": {"walk": 8, "bike": 24}, "android": {"walk": 7, "bike": 23}}
# The iPad's, at 4:42 PM.
IPAD_FERRY = "17:25"
IPAD_LEAVE_BY = "16:50"
# The app's clock at each platform's reminder shot (Android's from half a minute before its status bar's).
CLOCK_AT = {"apple": "16:18:00", "ipad": "16:42:00", "android": "16:17:30"}
IPHONE_REMINDER_LEAVE_IN = 7  # the headline before the iPhone's sheet opens, at 4:18 PM
LEAD_MINUTES = 5  # an alert's lead (ReminderPlanner.leadMinutes)
# Apple's Larkspur scenes: the 5:15 PM Golden Gate ferry, on foot.
LARKSPUR_WALK = {"mode": "walk", "n": 30, "lo": 12, "leave": 20}
LARKSPUR_LEAVE_BY = "16:40"
WOODSTOCK_WALK = {"mode": "walk", "n": 31}
WOODSTOCK_ALERT = "17:10"
WOODSTOCK_NEAR = {"mode": "walk", "n": 19}  # Android's later-boats, nearer the dock
# The boats the figures are worked out from: consecutive departures and arrivals on the story's day, from the last
# one gone to the ones each scene leaves for.
STORY_BOATS = {
    ("alameda-seaplane", "sf-ferry-building"): [("15:50", "16:10"), (FERRY, "17:20"), (IPAD_FERRY, "17:45")],
    ("larkspur", "sf-ferry-building"): [("15:45", "16:20"), ("16:35", "17:10"), ("17:15", "17:50")],
    ("alameda-bohol-circle", "jack-london-water-shuttle"): [("17:26", "17:33"), ("17:48", "17:55")],
}
TUESDAY = 1
# The store languages whose locale's own clock is 24-hour (see the docstring).
H24 = {"zh-Hans", "vi"}


def day_boats(day, start, end):
    """The day file's departures and arrivals from `start` to `end`, in order."""
    boats = []
    for trip in day["trips"]:
        at = {}
        for stop in trip["stops"]:
            if stop["terminal"] == end and start in at:
                boats.append((at[start], (stop.get("arrival") or stop["departure"])[11:16]))
                break
            at.setdefault(stop["terminal"], (stop.get("departure") or stop["arrival"])[11:16])
    return sorted(boats)


def missing_boats(day):
    """The story's boats the day doesn't run one after another, as text."""
    missing = []
    for (start, end), story in STORY_BOATS.items():
        boats = day_boats(day, start, end)
        if not any(boats[i : i + len(story)] == story for i in range(len(boats))):
            missing.append(f"{start} to {end} at {', '.join(b[0] for b in story)}")
    return missing


def story_instant(repo, hm):
    """`hm` on the first Tuesday the bundled timetable covers with the day before it, which the app reads too."""
    path = os.path.join(repo, "apple", "WhenBoat", "Resources", "Timetable", "sfbay-snapshot.deflate")
    with open(path, "rb") as f:
        bundle = json.loads(zlib.decompress(f.read(), -zlib.MAX_WBITS))
    days = bundle["days"]
    one = datetime.timedelta(days=1)
    tuesdays = [d for d in map(datetime.date.fromisoformat, sorted(days)) if d.weekday() == TUESDAY and str(d - one) in days]
    if not tuesdays:
        sys.exit("store-expect.py: the bundled timetable covers no Tuesday")
    missing = missing_boats(days[str(tuesdays[0])])
    if missing:
        sys.exit(
            f"store-expect.py: the bundled timetable's {tuesdays[0]} doesn't run {'; '.join(missing)}: "
            "work the figures and STORY_BOATS out again, or set the STORE_NOW variables"
        )
    zone = zoneinfo.ZoneInfo(bundle["manifest"]["timeZone"])
    return datetime.datetime.combine(tuesdays[0], datetime.time.fromisoformat(hm), zone).isoformat()


def catalog(repo, lang):
    with open(os.path.join(repo, "service", "fixtures", "strings", f"{lang}.json"), encoding="utf-8") as f:
        cat = json.load(f)
    cat["_h24"] = lang in H24
    return cat


def clock(cat, hm):
    """A store figure (24-hour: `9:35`, `16:25`) on the language's clock: `09:35`, `16:25` on a
    24-hour one, as the engine writes it (two-digit hours); `9:35`, `4:25` on a 12-hour one."""
    h, m = hm.split(":")
    if not cat.get("_h24"):
        return f"{(int(h) - 1) % 12 + 1}:{m}"
    return f"{int(h):02d}:{m}"


def alert_at(platform, leave):
    """When the leave alert sounds, as the engine plans it: LEAD_MINUTES before `leave`,
    or at `leave` when that instant isn't ahead of the platform's clock."""
    h, m = (int(x) for x in leave.split(":"))
    early = h * 60 + m - LEAD_MINUTES
    ch, cm, cs = (int(x) for x in CLOCK_AT[platform].split(":"))
    if early * 60 <= ch * 3600 + cm * 60 + cs:
        return leave
    return f"{early // 60:02d}:{early % 60:02d}"


def form_index(value):
    """The catalog's plural rule (L10n.formIndex): `one` for exactly 1."""
    m = re.search(r"\d+", value)
    if not m:
        return "other"
    end = m.end()
    if end + 1 < len(value) and value[end] == "." and value[end + 1].isdigit():
        return "other"
    return "one" if m.group(0).lstrip("0") == "1" else "other"


def fill(cat, key, **params):
    template = cat["strings"][key]
    forms = cat.get("forms") or {}

    def one(m):
        name, form = m.group(1), m.group(2)
        value = str(params[name])
        return forms[form][form_index(value)] if form else value

    return re.sub(r"\{(\w+)(?:\|(\w+))?\}", one, template)


def literal(cat, key):
    """The longest run of a template's own words, without its placeholders (`leave by`, `前出發`)."""
    parts = re.split(r"\{[^}]*\}", cat["strings"][key])
    return max((p.strip(" ·:") for p in parts), key=len)


def full_time(cat, hm):
    """A time with its period, as the sheet shows it (`4:25 PM`, `4:25 p. m.`, `下午4:25`);
    on a 24-hour clock the time alone (`16:25`)."""
    if cat.get("_h24"):
        return clock(cat, hm)
    period = "time.am" if int(hm.split(":")[0]) < 12 else "time.pm"
    return fill(cat, "time.withPeriod", time=clock(cat, hm), period=fill(cat, period))


def place_words(cat, way, headline=True, footnote=False):
    mode = fill(cat, f"mode.{way['mode']}")
    words = [[fill(cat, "trip.near.spoken")], [fill(cat, "leg.spoken.band", n=way["n"], mode=mode)]]
    if headline:
        words.append([fill(cat, "answer.spoken.leaveInMin", n=way["leave"])])
    if footnote:
        words.append([fill(cat, "footnote.spoken.fromHere", n=way["n"], mode=mode)])
    return words


def ferry(cat, hm):
    """The ferry's label, on the clock (the Lock Screen, a row) or with its period (the sheet),
    mid-line or starting a line (`ferry.timeStart`: Spanish `Inicio de viaje a las 5:00`, a widget's line)."""
    return list(dict.fromkeys(fill(cat, key, time=t) for key in ("ferry.time", "ferry.timeStart") for t in (clock(cat, hm), full_time(cat, hm))))


def headline(cat, way):
    return [fill(cat, "answer.leaveInMin", n=way["leave"]), fill(cat, "answer.spoken.leaveInMin", n=way["leave"])]


def countdown(cat, leave, boat):
    """Android's live countdown's own line, whole (`Leave by 4:25 · 5:00 ferry`). The leave alert names
    the same ferry and leave time in a sentence, so either one alone would pass with the alert in the shade."""
    return fill(cat, "answer.detail.leaveBy", leave=clock(cat, leave), ferry=fill(cat, "ferry.time", time=clock(cat, boat)))


def glance_leave(cat, hm):
    """The widget's leave line: the row's words, capitalised (`Leave 4:25 PM`, `Sal a las 4:25`)."""
    cap = lambda t: t[:1].upper() + t[1:]
    return list(dict.fromkeys([cap(fill(cat, "row.leave", time=full_time(cat, hm))), cap(fill(cat, "row.leave", time=clock(cat, hm)))]))


def whenboat(cat, platform):
    # Android's clock runs up to the shot's half minute and stops only there, so its
    # headline is checked at the shot; its footnote is below the fold (out of the UI dump).
    ipad = platform == "ipad"
    apple = ipad or platform == "apple"
    WALK, BIKE = ({**way, "leave": LEAVE_IN[platform][way["mode"]]} for way in (globals()["WALK"], globals()["BIKE"]))
    boat, leave = (IPAD_FERRY, IPAD_LEAVE_BY) if ipad else (FERRY, LEAVE_BY)
    walk = clock(cat, leave)
    row = clock(cat, LARKSPUR_LEAVE_BY if apple and not ipad else leave)
    leave_row = [fill(cat, "row.spoken.leave", time=row), fill(cat, "row.leave", time=row)]
    far = place_words(cat, LARKSPUR_WALK if apple and not ipad else WALK, headline=apple)
    place = place_words(cat, WALK, headline=apple)
    sheet = place_words(cat, {**WALK, "leave": IPHONE_REMINDER_LEAVE_IN}) if platform == "apple" else place
    return {
        "answer": {"place": place_words(cat, WALK, headline=apple, footnote=apple), "shot": [] if apple else [headline(cat, WALK)]},
        # Bike, tapped in the mode row: its words once the row has it.
        "mode-picker": {
            "place": [],
            "shot": place_words(cat, BIKE, headline=apple, footnote=apple) + ([] if apple else [headline(cat, BIKE)]),
        },
        "reminder": {"place": sheet, "shot": [ferry(cat, boat), [full_time(cat, alert_at(platform, leave))]]},
        # The Lock Screen runs on the real clock, started a few minutes before 4:20
        # (`Leave here in 9 min` at 4:16): its place leaves the headline out, and the
        # figures are checked at the shot, the Live Activity's ferry and leave-by.
        "lock-screen": {"place": place_words(cat, WALK, headline=False), "shot": [ferry(cat, boat), [walk]]},
        "live-update": {"place": place, "shot": [[countdown(cat, leave, boat)]]},
        # The widget says the leave time itself: `Leave 4:25 PM`, then the ferry.
        "widget": {"place": place, "shot": [glance_leave(cat, leave), ferry(cat, boat)]},
        # Apple: Golden Gate Ferry's Larkspur, with its own figures; Android: Seaplane's own.
        "timetable": {"place": far, "shot": [leave_row]},
        "dark": {"place": far, "shot": []},
        "bike": {"place": [[fill(cat, "trip.near.spoken")]], "shot": []},
    }


def woodstock(cat, platform):
    # Woodstock's route block has no captions (no `NEAR YOU`, woodstock.md) on
    # either platform: the place shows in the journey line's walk, or, at the
    # dock, in the words each platform shows there.
    mode = fill(cat, f"mode.{WOODSTOCK_WALK['mode']}")
    walk = [[fill(cat, "leg.spoken.band", n=WOODSTOCK_WALK["n"], mode=mode)]]
    near = [[fill(cat, "leg.spoken.band", n=WOODSTOCK_NEAR["n"], mode=mode)]]
    # At Jack London Square the rider is at the dock: no journey line. The
    # iPhone counts down (`Departs in 18 min`); Android says `You're at the dock`.
    if platform in ("apple", "ipad"):
        at_dock = [[literal(cat, "gate.departsInMin"), literal(cat, "gate.spoken.departsInMin")]]
    else:
        at_dock = [[literal(cat, "gate.spoken.atDock"), literal(cat, "gate.atDock")]]
    # Mid-line or starting a line (the widget's: Spanish `Inicio de viaje a las 5:48`).
    ferry_word = list(dict.fromkeys(literal(cat, key) for key in ("ferry.time", "ferry.timeStart")))
    return {
        "towards-oakland": {"place": walk, "shot": []},
        # The main screen scrolled to its table, away from the dock: rows with leave times.
        "later-boats": {"place": near, "shot": [[literal(cat, "row.spoken.leave"), literal(cat, "row.leave")]]},
        "towards-alameda": {"place": at_dock, "shot": []},
        # The alert time of the 5:48 (leave by 5:15): a sheet on another boat also names a ferry.
        "reminder": {"place": walk, "shot": [ferry_word, [full_time(cat, WOODSTOCK_ALERT)]]},
        "timetable": {"place": walk, "shot": [[literal(cat, "row.spoken.leave"), literal(cat, "row.leave")]]},
        "dark": {"place": walk, "shot": []},
        "widget": {"place": walk, "shot": [[literal(cat, "row.leave").capitalize(), literal(cat, "row.leave")], ferry_word]},
    }


def main():
    if sys.argv[3:4] == ["clock"]:
        print("h24" if sys.argv[2] in H24 else "h12")
        return
    if sys.argv[2:3] == ["instant"]:
        print(story_instant(sys.argv[1], sys.argv[3]))
        return
    repo, lang, app, platform = sys.argv[1:5]
    cat = catalog(repo, lang)
    scenes = whenboat(cat, platform) if app == "whenboat" else woodstock(cat, platform)
    if platform in ("apple", "ipad"):
        print(json.dumps(scenes, ensure_ascii=False))
        return
    scene, phase = sys.argv[5], sys.argv[6]
    for alternatives in scenes.get(scene, {}).get(phase, []):
        print("\t".join(alternatives))


if __name__ == "__main__":
    main()
