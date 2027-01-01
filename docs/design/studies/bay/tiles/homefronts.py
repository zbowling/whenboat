"""The real fronts of ordinary homes: reads seen/homes.json, finds the wall that each belongs to, and draws its windows, doors, bays, porches, steps and gables there.

`mark` runs once the buildings of a tile are known. `draw` adds the parts to the near model, and `others` keeps fronts.py from drawing by rule what was seen.
photos/homes.py writes the file (photos/README.md)."""
import json, math, os
from pathlib import Path
import numpy as np, shapely as sh
import frame as f, fronts
from landmarks import kit

FILE = Path(__file__).resolve().parent / "seen/homes.json"
NEAR, TURN = 3., 12  # a wall fits within this many metres and degrees
LINE = ["at", "faces", "wide", "top", "roof", "wall", "trim", "gables", "parts"]


def entry(form):
    """A model's form as the file keeps it: the middle of the wall on the map and the way it faces, and everything measured from its left end and the ground."""
    a, b = np.array(form["a"]), np.array(form["b"])
    (x0, x1), low = form["ends"], form["foot"]
    along, r = b - a, lambda v: round(float(v), 2)
    parts = [[p[0], r(p[1] - x0), r(p[2] - x0), r(p[3] - low), r(p[4] - low), *(c.lstrip("#") for c in p[5:])]
             for p in form["parts"] if not (p[0] == "door" and form.get("door") == "guessed")]
    return dict(at=[round(float(v), 6) for v in f.degrees(*(a + b) / 2)], faces=round(math.degrees(math.atan2(along[1], -along[0])) % 360), wide=r(x1 - x0), top=r(form["top"] - low),
                roof=form.get("roof", "flat"), wall=(form.get("wall") or "e3dccf").lstrip("#"), trim=(form.get("trim") or "e3dccf").lstrip("#"),
                gables=[[r(g[0] - x0), r(g[1] - x0), r(g[2] - low)] for g in form.get("gables", [])], parts=parts)


def load(path=None):
    path = Path(path or os.environ.get("BAY_HOMES") or FILE)
    return json.loads(path.read_text())["homes"] if path.exists() else []


def save(homes, path=FILE):
    """One line a home, from west to east, so that two changes meet only where they touch the same one."""
    lines = ",\n".join("  " + json.dumps({k: t[k] for k in LINE}) for t in sorted(homes, key=lambda t: t["at"]))
    Path(path).write_text('{"homes": [\n' + lines + "\n]}\n")


def merged(old, new):
    """`new` in place of what was there at the same wall."""
    same = lambda t, n: math.dist(f.table(*t["at"]), f.table(*n["at"])) < NEAR and apart(t["faces"], n["faces"]) < TURN
    return [t for t in old if not any(same(t, n) for n in new)] + list(new)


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
    middles, along = np.array([(a + c) / 2 for _, a, c, _ in walls]), np.array([c - a for _, a, c, _ in walls])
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
        out[n] = dict(out[n], side=t["wall"], seen=dict(t, a=a, b=c, tall=high, ends=[0, t["wide"]], foot=0))
    return out


def draw(m, b):
    """What was seen on a building, over the walls that buildings.py drew."""
    if "seen" in b:
        dress(m, b, b["seen"])


def others(b, kind, over, facing):
    """`over` and `facing` of fronts.dress for a building that was seen: no windows by rule on that wall, and no door by rule on a home."""
    if "seen" not in b:
        return over, facing
    line = sh.LineString([b["seen"]["a"], b["seen"]["b"]]).buffer(2)
    sh.prepare(line)
    return (lambda b, x, y: np.where(sh.contains_xy(line, x, y), 999, over(b, x, y)),
            lambda middle, n: kind in ("shop", "store") and not sh.contains_xy(line, *middle) and facing(middle, n))


def over(b, a, c):
    """What the map has above the wall from a to c: how high the triangle of wall on it is, or 0, and the slope of a roof that leans back from it."""
    middle, along = (a + c) / 2, (c - a) / np.linalg.norm(c - a)
    for p in b["parts"] if b["kind"] == "home" else []:
        x0, y0, x1, y1 = p["box"]
        cos, sin = math.cos(b["turn"]), math.sin(b["turn"])
        d = middle - b["middle"]
        x, y = d[0] * cos + d[1] * sin + b["middle"][0], d[1] * cos - d[0] * sin + b["middle"][1]
        ends, sides = min(abs(y - y0), abs(y - y1)) < .2 and x0 < x < x1, min(abs(x - x0), abs(x - x1)) < .2 and y0 < y < y1
        if ends or sides:
            if p["kind"] == ("x" if ends else "y"):
                return p["rise"], 0.
            return 0., p["rise"] / (min(x1 - x0, y1 - y0) / 2 if p["kind"] == "hip" else (y1 - y0 if ends else x1 - x0) / 2)
    return 0., 0.


def small_gable(wall, u0, u1, low, rise, slope, paint, roof, here):
    """A triangle of wall over the eaves, just before their edge, with a small roof that runs back into the one behind it. On a flat roof it stands free, and before a wider gable it is only as deep as it stands out."""
    out, deep, mid, edge = .4, 0. if here else min(6., rise / slope) if slope else 1.5, (u0 + u1) / 2, .25
    at, face = wall.at, wall.m.face
    face([at(u0, low, out), at(u1, low, out), at(mid, low + rise, out)], paint)
    face([at(u1, low, -deep), at(u0, low, -deep), at(mid, low + rise, -deep)], paint)
    face([at(u0, low, 0), at(u1, low, 0), at(u1, low, out), at(u0, low, out)], paint)
    drop = edge * rise / (mid - u0)
    face([at(u0 - edge, low - drop, out + edge), at(mid, low + rise + .05, out + edge), at(mid, low + rise + .05, -deep), at(u0 - edge, low - drop, -deep)], roof)
    face([at(mid, low + rise + .05, out + edge), at(u1 + edge, low - drop, out + edge), at(u1 + edge, low - drop, -deep), at(mid, low + rise + .05, -deep)], roof)


def bay(wall, u0, u1, low, high, panes, paint, trim):
    """A bay window with slanted ends and the windows that were read on it, or by rule where none were."""
    if not panes:
        wall.bay(dict(color=paint, rows=max(1, round((high - low) / 3)), n=2), u0, u1, low, high, False)
        return
    out, lean = .8, min(.6, (u1 - u0) * .25)
    foot = [(u0, 0), (u0 + lean, out), (u1 - lean, out), (u1, 0)]
    ring = lambda z: [wall.at(u, z, o) for u, o in foot]
    wall.m.loft(ring(low), ring(high), paint)
    wall.m.face(ring(high), paint)
    wall.m.face(ring(low)[::-1], paint)
    for p0, p1, q0, q1 in panes:
        s, e = max(p0, u0 + lean + .05), min(p1, u1 - lean - .05)
        if e - s > max(.35, .6 * (p1 - p0)):
            (ua, oa), (ub, ob), (s, e) = foot[1], foot[2], ((v - u0 - lean) / (u1 - u0 - 2 * lean) for v in (s, e))
        else:  # most of it is around the corner, where it looks narrower than it is
            (ua, oa), (ub, ob) = foot[:2] if p0 + p1 < u0 + u1 else foot[2:]
            s, e = .15, .85
        for edge, color, layer in ((0, trim, 1), (.1, kit.GLASS, 2)):
            v0, v1, inset = max(q0, low + .05) + edge, min(q1, high - .05) - edge, edge / math.hypot(ub - ua, ob - oa)
            if v1 - v0 > .2:
                a, b = (wall.at(ua + (ub - ua) * v, 0, oa + (ob - oa) * v)[:2] for v in (s + inset, e - inset))
                wall.m.panel(a, b, v0, v1, color, kit.LAYER * layer)


def dress(m, b, t):
    """The parts of a front on the wall it was read for."""
    a, c = np.array(t["a"]), np.array(t["b"])
    foot = float(f.stand(*b["middle"], b["base"]))
    wall = kit.Wall(kit.Model(m, 0, 0, foot, 0), a, c)
    (x0, x1), low, top = t["ends"], t["foot"], t["top"]
    x = lambda v: min(1, max(0, (v - x0) / (x1 - x0))) * wall.long
    here, slope = over(b, a, c)
    grow = t["tall"] / (top - low)
    if t.get("gables") and not here and not slope:
        grow = min(1.1, grow)  # the scan has the wall behind a free gable as high as the gable is, or nearly
    eaves = min(t["tall"], (top - low) * grow)
    z = lambda v: max(0, (v - low) * grow)
    trim, paint = t.get("trim") or "f0ebe0", t["wall"]
    # Each gable: its ends, its height over the eaves as read and as drawn, and the wall that its windows lie on.
    gables = []
    for g0, g1, peak in t.get("gables", []):
        u0, u1 = x(g0), x(g1)
        if here and u1 - u0 > .6 * wall.long:
            gables.append((0, wall.long, peak - top, here, wall))
        elif u1 - u0 > 1.2:
            rise = min((peak - top) * grow, .6 * (u1 - u0))
            small_gable(wall, u0, u1, eaves, rise, slope, paint, b.get("roof") or b["parts"][0][3], here)
            gables.append((u0, u1, peak - top, rise, kit.Wall(wall.m, a + wall.n * .4, c + wall.n * .4)))
    gables.sort(key=lambda g: g[1] - g[0])  # a window goes on the smallest gable around it
    parts = sorted((p for p in t["parts"] if len(p) > 4), key=lambda p: p[0] not in ("brick", "bay"))
    panes = [(x(p[1]), x(p[2]), z(p[3]), z(p[4])) for p in parts if p[0] in ("win", "arch") and (p[3] + p[4]) / 2 <= top]
    bays = [(x(p[1]), x(p[2]), z(p[3]), z(p[4])) for p in parts if p[0] == "bay"]
    for kind, p0, p1, q0, q1, *color in parts:
        u0, u1, v0, v1 = x(p0), x(p1), z(q0), z(q1)
        color = color[0].lstrip("#") if color else trim
        if u1 - u0 < .2 or v1 - v0 < .15:
            continue
        if kind == "door" and (q1 - q0 < 1.5 or p1 - p0 < .5):
            kind = "win"
        if kind in ("win", "arch") and (q0 + q1) / 2 > top:
            for g0, g1, read, rise, plane in gables:
                mid, half = (g0 + g1) / 2, (g1 - g0) / 2
                if g0 < (u0 + u1) / 2 < g1:
                    v0, v1 = (eaves + max(.15, (q - top) / read * rise) for q in (q0, q1))
                    # Not past the slanted edges.
                    v1 = min(v1, eaves + rise * (1 - (max(abs(u0 - mid), abs(u1 - mid)) + .2) / half))
                    if v1 - v0 > .3:
                        plane.windows(dict(frame=trim), u0, u1, v0, v1, False)
                    break
            continue
        if kind in ("win", "arch"):
            if any(p < (u0 + u1) / 2 < q and r < (v0 + v1) / 2 < s for p, q, r, s in bays):
                continue
            wall.windows(dict(frame=trim, arch=.5 * (u1 - u0) if kind == "arch" else 0), u0, u1, v0, min(v1, t["tall"] - .1), False)
        elif kind == "door":
            wall.flat(u0 - .12, u1 + .12, v0, min(v1 + .12, t["tall"]), trim, 1)
            wall.flat(u0, u1, v0, min(v1, t["tall"] - .1), color, 2)
        elif kind == "garage":
            wall.flat(u0 - .12, u1 + .12, 0, v1 + .12, trim, 1)
            wall.flat(u0, u1, 0, v1, color, 2)
        elif kind == "bay":
            bay(wall, u0, u1, v0, min(v1, t["tall"] - .1), [w for w in panes if u0 < (w[0] + w[1]) / 2 < u1 and v0 < (w[2] + w[3]) / 2 < v1], paint, trim)
        elif kind == "porch":
            # A thin roof however tall it was read, on two posts. What hangs over a shop is an awning and has none.
            wall.block(u0, u1, v0, min(max(v1, v0 + .2), v0 + .35), 1.4, trim)
            for u in (u0 + .1, u1 - .1) if t.get("roof") != "flat" else ():
                wall.m.box(*wall.at(u, 0, 1.3)[:2], .16, .16, -.3, v0, trim)
        elif kind == "steps":
            n = max(1, min(6, round((v1 - v0) / .3)))
            for k in range(n):
                wall.block(u0, u1, -.3, (v1 - v0) * (k + 1) / n, .3 * (n - k) + .3, "cfc8b9")
        elif kind == "brick":
            wall.flat(u0, u1, v0, v1, color, .5)
