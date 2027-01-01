"""Checks the openings of a front that a model read (photos/README.md) against each other and the ground, without a picture: what is a door has to be reachable, and what is a garage has to stand on the ground.
A part that can't be what it was called becomes what it can be, and an entrance that only its steps tell of becomes a plain recess."""

REACH = .6   # metres between a door's sill and the floor, landing or step that leads to it
LEAST = 1.5  # metres that a door is tall at the least, as read
TURNS = 1.8  # metres along the wall by which steps miss a raised door that they turn to
ARCHED = 3.2  # the same where an arch is the top of the door's opening, so that it is sure to be an entrance
SHADE = 84   # the brightest of red, green and blue, out of 255, in a color that may be no paint but a dark recess
ENTRY = 1.1, 2.1  # metres that an entrance is wide and tall when only its steps are known


def check(t):
    """The parts as dicts, in metres on the ruler with z from the ground: kind, x0, x1, z0, z1, color and `sure`. Then the remarks, as (code, words, the part as it was read)."""
    parts, said = [], []
    for n, p in enumerate(t["parts"]):
        q = dict(kind=p[0], x0=min(p[1:3]), x1=max(p[1:3]), z0=min(p[3:5]) - t["foot"], z1=max(p[3:5]) - t["foot"], color=p[5] if len(p) > 5 else None, sure=True, twice=n in t.get("sure", []), n=n)
        q["kind"] = "brick" if q["kind"] == "band" else q["kind"]  # both are another color on a part of the wall
        q["x0"], q["x1"] = max(q["x0"], t["ends"][0]), min(q["x1"], t["ends"][1])
        if q["x1"] - q["x0"] >= .2 and q["z1"] - q["z0"] >= .15 and q["kind"] in KINDS | {"entry"}:
            parts.append(q)
    say = lambda code, p, words: said.append((code, f"{p['kind']} at {p['x0']:.1f} to {p['x1']:.1f} m, {p['z0']:.1f} m up: {words}", dict(p)))
    eaves = t["top"] - t["foot"]
    some = lambda *kinds: [p for p in parts if p["kind"] in kinds]

    # Garages stand on the ground and a car fits through.
    for p in some("garage"):
        if p["twice"]:
            p["z0"] = p["z0"] if p["z0"] > .9 else 0
        elif p["z0"] > .9:
            say("garage-high", p, "drawn as a window")
            p["kind"] = "win"
        elif p["x1"] - p["x0"] < 1.7:
            say("garage-narrow", p, "drawn as a door")
            p["kind"] = "door"
        else:
            p["z0"] = 0
    # Doors are as tall as people.
    for p in some("door"):
        if not p["twice"] and (p["z1"] - p["z0"] < LEAST or wide(p) < .5):
            say("door-small", p, "drawn as a window")
            p["kind"] = "win"
    # A narrow window down to the ground, away from any door, is an entrance: glass beside a door stands right next to it.
    for p in some("win"):
        if p["z0"] < .2 and p["z1"] - p["z0"] >= LEAST and .6 <= wide(p) <= 1.4 and not any(beside(p, q) < 1 and q["z0"] < 1.2 for q in some("door", "garage")):
            say("win-ground", p, "drawn as a recess, since it starts at the ground")
            p.update(kind="entry", z0=0, z1=min([max(p["z1"], 2.), *(q["z0"] - .1 for q in parts if q is not p and q["z0"] >= p["z1"] and shared(dict(p, z0=0, z1=1), dict(q, z0=0, z1=1)) > 0)]))
    # A part read twice is drawn once.
    for p in some("win", "arch", "door", "garage"):
        for q in parts:
            if q is not p and q["kind"] in ("door", "garage") and (p["kind"] != "garage" or q["kind"] == "garage") and "gone" not in q and shared(p, q) > .6 * area(p) and (p["kind"] in ("win", "arch") and not passage(p, parts) or p["kind"] == q["kind"] and area(p) <= area(q)):
                say("twice", p, f"left out, a {q['kind']} is there")
                p["gone"] = True
                if p["kind"] == "win":
                    q["hides"] = p
                break
    parts = [p for p in parts if "gone" not in p]
    some = lambda *kinds: [p for p in parts if p["kind"] in kinds]

    # An arch over the steps or a porch's floor is a passage, with the door in its shade.
    for p in some("arch"):
        if passage(p, parts):
            say("passage", p, "drawn as a recess")
            p["kind"], p["arch"] = "entry", True
    # A dark door right beside another with a color of its own is the shade next to it.
    for p in some("door"):
        if not p["twice"] and dark(p) and any(q is not p and not dark(q) and beside(p, q) < .5 and abs(p["z0"] - q["z0"]) < .4 for q in some("door")):
            say("door-shade", p, "left out, as dark as the shade beside a door")
            parts.remove(p)
    doors = some("door")
    for p in doors:
        if p["z0"] > .7 and any(beside(p, q) < .05 and -.6 < q["z0"] - p["z1"] < .6 for q in some("arch")):
            p["turns"] = ARCHED
        p["by"] = led(p, parts)
    for p in doors:
        if p["by"] or p["twice"] and p["z0"] > 1.9:
            continue
        other = any(q["by"] for q in doors) or some("entry")
        if p["z0"] > 1.9:
            say("door-high", p, "drawn as a window, since nothing leads up to it")
            p["kind"] = "win"
        elif other and not p["twice"]:
            say("door-sill", p, "drawn as a window, since there is wall under it and another door has a way to it")
            p["kind"] = "win"
        elif t.get("door") == "guessed" and not p["twice"]:
            continue  # steps of our own are no evidence for it
        else:
            say("door-steps", p, "steps added")
            parts.append(dict(kind="steps", x0=p["x0"] - .2, x1=p["x1"] + .2, z0=0, z1=p["z0"], color=None, sure=False))
            p["by"] = "steps"
    # A guess stands only where something leads to it.
    if t.get("door") == "guessed":
        for p in [p for p in some("door") if not p["twice"] and p["by"] != "steps" and not under(p, some("porch"))]:
            say("door-guess", p, "left out, nothing shows it")
            parts.remove(p)
            if "hides" in p:
                parts.append(p["hides"])  # the window that was read there too
        for p in [p for p in some("door") if not p["twice"]]:
            say("door-guess", p, "drawn as a recess")
            p["kind"] = "entry"
            # An arch read right above it is the top of the same opening.
            if top := next((q for q in some("arch") if beside(p, q) < .05 and -.6 < q["z0"] - p["z1"] < .6), None):
                p.update(x0=min(p["x0"], top["x0"]), x1=max(p["x1"], top["x1"]), z1=top["z1"], arch=True)
                parts.remove(top)
    # Steps lead to an entrance.
    for p in some("steps"):
        if any(beside(p, q) < .5 and abs(q["z0"] - p["z1"]) < 1 or "turns" in q and q.get("by") == "steps" and beside(p, q) < q["turns"] for q in some("door", "entry")) or p["z1"] < .3:
            continue
        roofs = [q for q in some("porch") if beside(p, q) < .3]
        if any(under(q, roofs) and abs(q["z0"] - p["z1"]) < 1.2 for q in some("door", "entry")):
            continue  # they lead to the porch's floor
        mid = (p["x0"] + p["x1"]) / 2
        window = next((q for q in some("win", "arch") if q["x0"] - .3 < mid < q["x1"] + .3 and -.3 < q["z0"] - p["z1"] < .7), None)
        if window and window["z1"] - window["z0"] >= 1.7 and wide(window) < 1.8:
            say("steps-window", window, "drawn as a recess, since steps lead to it")
            window.update(kind="entry", z0=p["z1"], arch=window["kind"] == "arch")
            continue
        half = min(ENTRY[0], wide(p)) / 2
        new = dict(kind="entry", x0=mid - half, x1=mid + half, z0=p["z1"], z1=min(p["z1"] + ENTRY[1], eaves - .15), color=None, sure=False)
        if roof := under(new, roofs):
            new["z1"] = min(new["z1"], roof["z0"] - .1)
        if window or new["z1"] - new["z0"] < 1.7 or any(shared(new, q) > .05 for q in some("win", "arch", "garage", "door", "entry", "bay")):
            say("steps-blind", p, "left out, nothing was found at their top")
            parts.remove(p)
        else:
            say("steps-entry", p, "a recess added at their top")
            parts.append(new)
    # A roof with nothing under it, neither a door nor a window, is what shows of a porch that something hides.
    for p in some("porch"):
        if not any(min(p["x1"], q["x1"]) - max(p["x0"], q["x0"]) > .2 and q["z0"] < p["z0"] for q in parts if q["kind"] not in ("porch", "brick", "bay", "awning", "cornice")):
            say("porch-blind", p, "left out, nothing is under it")
            parts.remove(p)
    return parts, said


KINDS = {"win", "arch", "door", "garage", "bay", "porch", "steps", "brick", "awning", "cornice", "balcony"}


def wide(p):
    return p["x1"] - p["x0"]


def area(p):
    return wide(p) * (p["z1"] - p["z0"])


def dark(p):
    color = (p["color"] or "ffffff").lstrip("#")
    return max(int(color[k:k + 2], 16) for k in (0, 2, 4)) < SHADE


def shared(p, q):
    return max(0, min(p["x1"], q["x1"]) - max(p["x0"], q["x0"])) * max(0, min(p["z1"], q["z1"]) - max(p["z0"], q["z0"]))


def beside(p, q):
    """Metres between two parts along the wall, 0 where one is over the other."""
    return max(0, p["x0"] - q["x1"], q["x0"] - p["x1"])


def under(p, roofs):
    """The porch roof over an opening, if there is one."""
    return next((q for q in roofs if shared(dict(p, z0=0, z1=1), dict(q, z0=0, z1=1)) > .5 * wide(p) and q["z1"] > p["z0"] + 1.6), None)


def led(p, parts):
    """What leads to an opening: the ground, steps, or a porch whose steps are out of sight."""
    if p["z0"] <= REACH:
        return "ground"
    if any(q["kind"] == "steps" and beside(p, q) < (p.get("turns", TURNS) if p["z0"] > .7 else .8) and abs(q["z1"] - p["z0"]) <= max(REACH, .45 * p["z0"]) for q in parts):
        return "steps"
    if any(q["kind"] == "balcony" and beside(p, q) < .1 and abs(q["z0"] - p["z0"]) < .7 for q in parts):
        return "balcony"
    roof = under(p, [q for q in parts if q["kind"] == "porch"])
    far = roof and any(q["kind"] == "steps" and beside(roof, q) < .3 and abs(q["z1"] - p["z0"]) < 1.2 for q in parts)
    return "porch" if roof and (p["z0"] < 1.9 or far) else None


def passage(p, parts):
    """Whether an arched opening is one to walk through."""
    if p["kind"] != "arch" or p["z1"] - p["z0"] < 1.7:
        return False
    inside = any(q["kind"] == "door" and shared(p, q) > .5 * area(q) for q in parts)
    return inside or any(q["kind"] == "steps" and beside(p, q) < .1 and abs(q["z1"] - p["z0"]) < .4 for q in parts)
