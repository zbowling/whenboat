"""The words each store screenshot scene must show before its shot, per language.

Read from the engine catalog (service/fixtures/strings/<lang>.json) and
filled by the catalog's own rules, so a run in Spanish checks Spanish words:

  store-expect.py <repo> <lang> <app>             JSON {scene: [words]} for the Apple UI test
  store-expect.py <repo> <lang> <app> <scene> [shot]   one per line, for the Android script:
                                                        the place's words, or (shot) the headline's

Both check the spoken forms, each part of some element's accessibility
label (TalkBack's content description on Android): FROM speaks the caption
and the journey line, the answer panel its headline, the footnote its own
words (Apple only: on Android it is below the fold, out of the UI dump).
The figures are the store instant's (docs/release/ship-a-build.md section
7): 9:28 on Tue Dec 8, 20 min on foot (11 by bike) from Alameda Point to
Seaplane Lagoon for the 10:10 ferry, with the default 5 min margin.
"""

import json
import os
import re
import sys

# The figures every scene shows (see the docstring). `leave` is the headline's minutes.
WALK = {"mode": "walk", "n": 20, "leave": 17}
BIKE = {"mode": "bike", "n": 11, "leave": 26}


def catalog(repo, lang):
    with open(os.path.join(repo, "service", "fixtures", "strings", f"{lang}.json"), encoding="utf-8") as f:
        return json.load(f)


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


def spoken_words(cat, way, footnote):
    mode = fill(cat, f"mode.{way['mode']}")
    words = [
        fill(cat, "trip.near.spoken"),
        fill(cat, "leg.spoken.band", n=way["n"], mode=mode),
        fill(cat, "answer.spoken.leaveInMin", n=way["leave"]),
    ]
    if footnote:
        words.append(fill(cat, "footnote.spoken.fromHere", n=way["n"], mode=mode))
    return words


def main():
    repo, lang, app = sys.argv[1:4]
    cat = catalog(repo, lang)
    if app != "whenboat":
        scenes = {}
    elif len(sys.argv) > 4:
        # Android: before the shot the place's words, at the shot the headline.
        way = {"answer": WALK, "mode-picker": BIKE, "widget": WALK, "timetable": WALK}.get(sys.argv[4])
        words = spoken_words(cat, way, footnote=False) if way else []
        for word in words[2:] if sys.argv[5:] == ["shot"] else words[:2]:
            print(word)
        return
    else:
        scenes = {
            "answer": spoken_words(cat, WALK, footnote=True),
            "mode-picker": spoken_words(cat, BIKE, footnote=True),
            "reminder": [],
            "lock-screen": [],
        }
    print(json.dumps(scenes, ensure_ascii=False))


if __name__ == "__main__":
    main()
