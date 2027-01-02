"""The real fronts of ordinary homes: reads seen/homes.json, finds the wall that each belongs to, and has dress.py draw its windows, doors, bays, porches, steps and gables there.

`mark` runs once the buildings of a tile are known. `draw` adds the parts to the near model, and `others` keeps fronts.py from drawing by rule what was seen.
photos/homes.py writes the file (photos/README.md)."""
import json, math, os
from pathlib import Path
import numpy as np, shapely as sh
import daylight, dress, frame as f, fronts

FILE = Path(__file__).resolve().parent / "seen/homes.json"
NEAR, TURN = 3., 12  # a wall fits within this many metres and degrees
SKINS = {"boards", "shingles", "stucco", "brick"}  # what a wall is made of, which nothing draws yet
LINE = ["at", "faces", "wide", "top", "roof", "front", "skin", "wall", "trim", "door", "sure", "gables", "porchRoof", "porchRail", "attic", "parts"]


def entry(form):
    """A model's form as the file keeps it: the middle of the wall on the map and the way it faces, and everything measured from its left end and the ground."""
    a, b = np.array(form["a"]), np.array(form["b"])
    (x0, x1), low = form["ends"], form["foot"]
    along, r = b - a, lambda v: round(float(v), 2)
    parts = [[p[0], r(p[1] - x0), r(p[2] - x0), r(p[3] - low), r(p[4] - low), *(c.lstrip("#") for c in p[5:])]
             for p in form["parts"]]
    told = dict(at=[round(float(v), 6) for v in f.degrees(*(a + b) / 2)], faces=round(math.degrees(math.atan2(along[1], -along[0])) % 360), wide=r(x1 - x0), top=r(form["top"] - low),
                roof=form.get("roof", "flat"), wall=(form.get("wall") or "e3dccf").lstrip("#"), trim=(form.get("trim") or "e3dccf").lstrip("#"),
                gables=[[r(g[0] - x0), r(g[1] - x0), r(g[2] - low)] for g in form.get("gables", [])], parts=parts)
    for key in ("porchRoof", "porchRail", "attic"):
        if key in form:
            told[key] = form[key]
    return told | ({"door": "guessed"} if form.get("door") == "guessed" else {}) | ({"sure": form["sure"]} if form.get("sure") else {}) | (
        {"front": "false"} if form.get("front") == "false" else {}) | ({"skin": form["skin"]} if form.get("skin") in SKINS else {})


def load(path=None):
    path = Path(path or os.environ.get("BAY_HOMES") or FILE)
    return json.loads(path.read_text())["homes"] if path.exists() else []


def save(homes, path=FILE):
    """One line a home, from west to east, so that two changes meet only where they touch the same one."""
    lines = ",\n".join("  " + json.dumps({k: t[k] for k in LINE if k in t}) for t in sorted(homes, key=lambda t: t["at"]))
    Path(path).write_text('{"homes": [\n' + lines + "\n]}\n")


def shown(homes=None):
    """The ground under every front in the file, 60 cm to each side of its wall, in real metres."""
    out = []
    for t in load() if homes is None else homes:
        p, r = np.array([float(v) for v in f.table(*t["at"])]), math.radians(t["faces"])
        along = np.array([-math.cos(r), math.sin(r)]) * (t["wide"] / 2 + .6)
        out.append(sh.LineString([p - along, p + along]).buffer(.6, cap_style="flat"))
    return sh.union_all(out)


def merged(old, new):
    """`new` in place of what was there at the same wall."""
    same = lambda t, n: math.dist(f.table(*t["at"]), f.table(*n["at"])) < NEAR and apart(t["faces"], n["faces"]) < TURN

    def update(n):
        # A fresh survey can omit details that the short form does not ask for.
        previous = [t for t in old if same(t, n)]
        if len(previous) != 1:
            return n
        t = previous[0]
        keep = {k: t[k] for k in ("porchRoof", "porchRail", "attic") if k in t}

        def painted(part):
            if part[0] != "steps" or len(part) != 5:
                return part
            colors = [p[5] for p in t["parts"] if p[0] == "steps" and len(p) == 6
                      and min(p[2], part[2]) > max(p[1], part[1])]
            return part + colors if len(colors) == 1 else part

        return dict(keep | n, parts=[painted(p) for p in n["parts"]])

    return [t for t in old if not any(same(t, n) for n in new)] + [update(n) for n in new]


def apart(a, b):
    return abs((a - b + 180) % 360 - 180)


def sides(b):
    """A building's walls as (left end, right end, foot, top), seen from outside."""
    for area, low, high, _ in fronts.pieces(b):
        ring = np.asarray(sh.orient_polygons(area).exterior.coords)[:, :2]
        for a, c in zip(ring[:-1], ring[1:]):
            if low < 1 and math.hypot(*(c - a)) > 3.5:
                yield a, c, high


def mark(found, box, homes=None):
    """The same buildings, and those that a home in the file belongs to know it from here on."""
    homes = load() if homes is None else homes
    west, south, east, north = box
    spots = [(t, np.array([float(v) for v in f.table(*t["at"])])) for t in homes]
    spots = [(t, p) for t, p in spots if west - 20 < p[0] < east + 20 and south - 20 < p[1] < north + 20]
    if not spots:
        return found
    walls = [(n, a, c, high) for n, b in enumerate(found) if b["kind"] in ("home", "flat") for a, c, high in sides(b)]
    middles, along = np.array([(a + c) / 2 for _, a, c, _ in walls]).reshape(-1, 2), np.array([c - a for _, a, c, _ in walls]).reshape(-1, 2)
    long, faces = np.hypot(*along.T), np.degrees(np.arctan2(along[:, 1], -along[:, 0])) % 360
    out = list(found)
    for t, p in spots:
        away = np.hypot(*(middles - p).T)
        fits = (away < NEAR) & (apart(faces, t["faces"]) < TURN)
        if not fits.any():
            if west < p[0] < east and south < p[1] < north:
                print("no wall for the home at", t["at"], flush=True)
            continue
        k = np.where(fits, away, np.inf).argmin()
        n, a, c, high = walls[k]
        # A corner house can have two fronts. The first paints the walls that no front shows.
        before = out[n].get("seen", [])
        out[n] = dict(out[n], side=before[0]["wall"] if before else t["wall"], seen=[*before, dict(t, a=a, b=c, tall=high, ends=[0, t["wide"]], foot=0)])
        if t.get("front") == "false":
            out[n]["flush"] = True  # no eaves that would stick out of a wall that hides the roof
        elif t.get("roof") == "hip" and not any(g[1] - g[0] > .6 * t["wide"] for g in t.get("gables", [])) and dress.part(b := out[n], a, c)[0] == 0:
            # The scan tells how high a roof is, but not whether it leans back from every side. A wing's roof has to reach the main one, so it stays.
            out[n]["parts"] = [dict(b["parts"][0], kind="hip"), *b["parts"][1:]]
    return out


def draw(m, b):
    """What was seen on a building, over the walls that buildings.py drew."""
    for t in b.get("seen", []):
        first = len(m.p)
        dress.dress(m, b, t)
        daylight.shade(m, first)


def others(b, kind, over, facing):
    """`over` and `facing` of fronts.dress for a building that was seen: no windows by rule on that wall, and no door by rule on a home."""
    if "seen" not in b:
        return over, facing
    line = sh.union_all([sh.LineString([t["a"], t["b"]]).buffer(2) for t in b["seen"]])
    sh.prepare(line)
    return (lambda b, x, y: np.where(sh.contains_xy(line, x, y), 999, over(b, x, y)),
            lambda middle, n: kind in ("shop", "store") and not sh.contains_xy(line, *middle) and facing(middle, n))
