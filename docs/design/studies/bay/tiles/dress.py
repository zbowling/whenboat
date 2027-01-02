"""Draws the front that a model read (photos/README.md) on a building's wall, out of few triangles: windows, doors, bays with their own windows, porches, steps with rails, and gables.
openings.py has checked the parts by then."""
import math
import numpy as np
import frame as f, openings

DARK = "3b3936"   # the shade in a recess, which no lamp lights like glass
STONE = "cfc8b9"
TREAD, RISE = .28, .18  # metres of a step
LANDING = 1.4     # metres that a porch stands out
RAIL = .9         # metres from the floor to a rail


def part(b, a, c):
    """The number of the part of a home whose wall runs from a to c, and whether that wall is at its end in y. None, None if it has no such part."""
    middle = (a + c) / 2
    for n, p in enumerate(b["parts"] if b["kind"] == "home" else []):
        x0, y0, x1, y1 = p["box"]
        cos, sin = math.cos(b["turn"]), math.sin(b["turn"])
        d = middle - b["middle"]
        x, y = d[0] * cos + d[1] * sin + b["middle"][0], d[1] * cos - d[0] * sin + b["middle"][1]
        ends, sides = min(abs(y - y0), abs(y - y1)) < .2 and x0 < x < x1, min(abs(x - x0), abs(x - x1)) < .2 and y0 < y < y1
        if ends or sides:
            return n, ends
    return None, None


def over(b, a, c):
    """What the map has above the wall from a to c: how high the triangle of wall on it is, or 0, and the slope of a roof that leans back from it."""
    n, ends = part(b, a, c)
    if n is None:
        return 0., 0.
    p = b["parts"][n]
    x0, y0, x1, y1 = p["box"]
    if p["kind"] == ("x" if ends else "y"):
        return p["rise"], 0.
    return 0., p["rise"] / (min(x1 - x0, y1 - y0) / 2 if p["kind"] == "hip" else (y1 - y0 if ends else x1 - x0) / 2)


def gable(wall, u0, u1, low, rise, paint, roof, out=.4, deep=0.):
    """A triangle of wall `out` metres before the wall, with a small roof that runs `deep` metres into what is behind."""
    mid, edge, at, face = (u0 + u1) / 2, .25, wall.at, wall.m.face
    face([at(u0, low, out), at(u1, low, out), at(mid, low + rise, out)], paint)
    if deep:
        face([at(u1, low, -deep), at(u0, low, -deep), at(mid, low + rise, -deep)], paint)
    face([at(u0, low, 0), at(u1, low, 0), at(u1, low, out), at(u0, low, out)], paint)
    drop = edge * rise / (mid - u0)
    face([at(u0 - edge, low - drop, out + edge), at(mid, low + rise + .05, out + edge), at(mid, low + rise + .05, -deep), at(u0 - edge, low - drop, -deep)], roof)
    face([at(mid, low + rise + .05, out + edge), at(u1 + edge, low - drop, out + edge), at(u1 + edge, low - drop, -deep), at(mid, low + rise + .05, -deep)], roof)


def block(wall, u0, u1, v0, v1, o0, o1, color):
    """A box before the wall, from o0 to o1 metres out. Nothing is drawn of its underside and its back."""
    p = lambda v: [wall.at(u, v, o) for u, o in ((u0, o1), (u1, o1), (u1, o0), (u0, o0))]
    low, high = p(v0), p(v1)
    for i, j in ((3, 0), (0, 1), (1, 2)):
        wall.m.face([low[i], low[j], high[j], high[i]], color)
    wall.m.face(high, color)


def glass(wall, a, b, v0, v1, trim, arch=0):
    """A window from a to b, points on the ground plan, with a frame. A tall one has a bar across and a wide one bars down, at least as thick as the apps can show."""
    from landmarks import kit
    a, b = np.array(a, "f8"), np.array(b, "f8")
    long, panel = np.linalg.norm(b - a), wall.m.panel
    d, edge = (b - a) / long, min(.15, long * .12)
    arch = min(arch, long / 2, v1 - v0 - .1)
    panel(a, b, v0, v1, trim, kit.LAYER, arch)
    panel(a + d * edge, b - d * edge, v0 + edge, v1 - edge, kit.GLASS, 2 * kit.LAYER, max(0, arch - edge))
    if arch:
        return
    panes = 1 if long < 1.7 else min(4, round(long / .95))
    for k in range(1, panes):
        at = long * k / panes
        panel(a + d * (at - .06), a + d * (at + .06), v0 + edge, v1 - edge, trim, 3 * kit.LAYER)
    if panes == 1 and v1 - v0 > 1.2 and long < 1.3:
        mid = (v0 + v1) / 2
        panel(a + d * edge, b - d * edge, mid - .06, mid + .06, trim, 3 * kit.LAYER)


def round_window(wall, mid, level, radius, trim):
    """Two disks on the gable, spaced like the frame and glass of a sash."""
    from landmarks import kit
    for r, out, color in ((radius, kit.LAYER, trim), (radius - .15, 2 * kit.LAYER, kit.GLASS)):
        wall.m.face([wall.at(mid + r * math.cos(a), level + r * math.sin(a), out)
                     for a in np.linspace(0, 2 * math.pi, 12, endpoint=False)], color)


def bay(wall, u0, u1, v0, v1, windows, paint, trim):
    """A bay with the windows that were read on it: those before its slanted ends go on those, and so do the first and last of three or more in a row.
    A row without any at the ends gets narrow ones there, and a bay without any gets rows by rule."""
    from landmarks import kit
    long = u1 - u0
    out, lean = min(.8, .32 * long), min(.6, .25 * long)
    foot = [(u0, 0), (u0 + lean, out), (u1 - lean, out), (u1, 0)]
    ring = lambda v: [wall.at(u, v, o) for u, o in foot]
    for i in range(3):
        wall.m.face([ring(v0)[i], ring(v0)[i + 1], ring(v1)[i + 1], ring(v1)[i]], paint)
    # Wrap the projecting cornice around both sloping sides of a bay.
    cap = lambda v: [wall.at(u + (-.12 if i < 2 else .12), v, o + (.16 if o else 0)) for i, (u, o) in enumerate(foot)]
    lower, upper = cap(v1 - .18), cap(v1)
    for i in range(3):
        wall.m.face([lower[i], lower[i + 1], upper[i + 1], upper[i]], trim)
    wall.m.face(upper, trim)
    if v0 > .1:
        wall.m.face(ring(v0)[::-1], trim)
    # Each face: where it starts and ends along the wall, and its ground plan.
    faces = [(p[0], q[0], np.array(wall.at(p[0], 0, p[1])[:2]), np.array(wall.at(q[0], 0, q[1])[:2])) for p, q in zip(foot, foot[1:])]

    def put(n, s, e, low, high, arch=0):
        _, _, a, b = faces[n]
        room = .12 / np.linalg.norm(b - a)
        s, e, low, high = max(s, room), min(e, 1 - room), max(low, v0 + .1), min(high, v1 - .1)
        if (e - s) * np.linalg.norm(b - a) > .25 and high - low > .3:
            if n == 1:
                glass(wall, a + (b - a) * s, a + (b - a) * e, low, high, trim, arch)
            else:  # a frame here would stand out past the bay when seen from the other side
                wall.m.panel(a + (b - a) * s, a + (b - a) * e, low, high, kit.GLASS, kit.LAYER)
    rows = []
    for w in sorted(windows, key=lambda w: w["v0"]):
        row = next((r for r in rows if min(w["v1"], r[0]["v1"]) - max(w["v0"], r[0]["v0"]) > .5 * min(w["v1"] - w["v0"], r[0]["v1"] - r[0]["v0"])), None)
        rows.append([w]) if row is None else row.append(w)
    for row in rows:
        low, high = min(w["v0"] for w in row), max(w["v1"] for w in row)
        if len(row) == 1 and row[0]["u1"] - row[0]["u0"] > .75 * long:
            # Read as one window over the whole bay: a pane to each slanted end, and the rest before.
            for n in range(3):
                put(n, 0, 1, low, high)
            continue
        ends = set()
        row.sort(key=lambda w: w["u0"])
        for w in row:
            mid = (w["u0"] + w["u1"]) / 2
            n = 0 if mid < faces[0][1] else 2 if mid > faces[2][0] else 1
            if len(row) > 2 and w in (row[0], row[-1]):
                n = 0 if w is row[0] else 2
            p, q = faces[n][:2]
            if n == 1:
                put(1, (w["u0"] - p) / (q - p), (w["u1"] - p) / (q - p), w["v0"], w["v1"], w["arch"])
            elif n not in ends:
                put(n, .12, .88, w["v0"], w["v1"])
            ends.add(n)
        for n in {0, 2} - ends:
            put(n, .2, .8, low, high)
    if not rows:
        count, n = max(1, round((v1 - v0) / 3)), max(1, round((long - 2 * lean) / 1.1))
        tall = (v1 - v0) / count
        for r in range(count):
            low, high = v0 + tall * (r + .28), v0 + tall * (r + .85)
            put(0, .15, .85, low, high)
            put(2, .15, .85, low, high)
            for k in range(n):
                put(1, (k + .1) / n, (k + .9) / n, low, high)


def entry(wall, p, trim):
    """An opening in the shade: a dark recess with a frame."""
    arch = .5 * (p["u1"] - p["u0"]) if p.get("arch") else 0
    wall.flat(p["u0"] - .14, p["u1"] + .14, p["v0"], p["v1"] + .14, trim, 1, arch and arch + .14)
    wall.flat(p["u0"], p["u1"], p["v0"], p["v1"], DARK, 2, arch)


def steps(wall, u0, u1, floor, out, tread, rail):
    """Steps from the ground up to a floor whose edge is `out` metres before the wall, with a rail at each side if it is high."""
    n = max(1, min(7, round(floor / RISE)))
    for k in range(n):
        block(wall, u0, u1, -.3, floor * (n - k) / (n + 1) if out else floor * (n - k) / n, out + k * TREAD if k else max(0, out - .05), out + (k + 1) * TREAD, tread)
    if rail and floor > .7:
        for u in (u0 + .06, u1 - .06):
            foot, top = wall.at(u, RAIL + floor / (n + 1), out + n * TREAD - .1), wall.at(u, floor + RAIL, out + .05)
            wall.m.rod(foot, top, .07, rail, 4)
            wall.m.rod(wall.at(u, -.1, out + n * TREAD - .1), foot, .07, rail, 4)


def lean_to(wall, u0, u1, v0, v1, roof, trim, out=LANDING + .15):
    """A roof that leans on the wall, from its edge over the posts up to where it was read to end."""
    at, face = wall.at, wall.m.face
    edge = v0 + .2
    face([at(u0, v0, out), at(u1, v0, out), at(u1, edge, out), at(u0, edge, out)], trim)
    face([at(u0, edge, out), at(u1, edge, out), at(u1, v1, 0), at(u0, v1, 0)], roof)
    for u, turn in ((u0, 1), (u1, -1)):
        face([at(u, v0, 0), at(u, v0, out), at(u, edge, out), at(u, v1, 0)][::turn], trim)
    face([at(u1, v0, 0), at(u0, v0, 0), at(u0, v0, out), at(u1, v0, out)], trim)


def crown(gables, u0, u1, most=math.inf):
    """The gable that was read over a porch from u0 to u1, if there is one: about as wide, and its peak not over `most`."""
    return next((g for g in gables if g[0] < (u0 + u1) / 2 < g[1] and g[1] - g[0] < 1.5 * (u1 - u0) + .6 and g[2] < most), None)


def porch(wall, p, parts, gables, paint, trim, roof, eaves, here, slope, flat, *, peaked=False, solid=False):
    """A roof over an entrance. With a door under it, it stands on posts on a floor as high as the door's sill. Without one it is an awning on the wall, and so it is on a shop: over a door at street level where the building's roof is `flat`, when it is as tall as cloth hangs or over glass that nearly reaches the ground."""
    u0, u1, v0, v1 = p["u0"], p["u1"], p["v0"], p["v1"]
    doors = [q for q in parts if q["kind"] in ("door", "entry") and u0 - .3 < (q["u0"] + q["u1"]) / 2 < u1 + .3 and v0 - q["v0"] >= 1.7]
    # Two doors under one roof can be a floor apart, and the floor is the upper one's.
    low = max((q["v0"] for q in doors), default=0)
    doors = [q for q in doors if q["v0"] > low - .6]
    deck = next((q for q in parts if q["kind"] == "balcony" and min(u1, q["u1"]) - max(u0, q["u0"]) > .5 * (u1 - u0) and 1.7 <= v0 - q["v0"] < 4), None)
    if deck:  # the roof over a porch's upper floor stands on that floor
        if top := crown([g for g in gables if g[1] - g[0] < .6 * wall.long], u0, u1):  # a wider one is the home's own
            gables.remove(top)
            rise = min(max(.5, top[2] - v0 - .2), .5 * (u1 - u0))
            block(wall, u0, u1, v0, v0 + .2, 0, LANDING, trim)
            gable(wall, u0, u1, v0 + .2, rise, paint, roof, out=LANDING, deep=min(6., max(0, v0 + .2 + rise - eaves) / slope) if slope else 0.)
        else:
            wall.block(u0, u1, v0, max(v1, v0 + .2), LANDING, trim)
        for u in np.linspace(u0 + .1, u1 - .1, max(2, round((u1 - u0) / 2.6) + 1)):
            if 0 < u - u0 - .1 < u1 - u0 - .3 and any(q["u0"] - .1 < u < q["u1"] + .1 for q in doors):
                continue  # not before the door
            wall.m.box(*wall.at(u, 0, LANDING - .1)[:2], .18, .18, deck["v0"], v0, trim)
        return
    if not doors:
        wall.block(u0, u1, v0, min(max(v1, v0 + .15), v0 + .3), .7, trim)
        return
    above = any(q["kind"] == "balcony" and min(u1, q["u1"]) - max(u0, q["u0"]) > .5 * (u1 - u0) and q["v1"] > v0 for q in parts)
    small = None if above else crown(gables, u0, u1, math.inf if peaked else eaves + 1.5)  # over an upper floor, the gable is that floor's
    if small:
        gables.remove(small)
        rise = min(max(.5, small[2] - v0 - .2), .5 * (u1 - u0))
    elif v1 - v0 > .8 and 1.5 < u1 - u0 < 4:
        rise = min(v1 - v0 - .2, .5 * (u1 - u0))  # as tall as that, it has a gable of its own
    else:
        rise = 0
    glazed = any(q["kind"] in ("win", "arch") and q["v0"] < .75 and q["v1"] < v0 + .5 and q["u1"] - q["u0"] > 1.5 and u0 < (q["u0"] + q["u1"]) / 2 < u1 for q in parts)
    if flat and low < .6 and not rise and u1 - u0 < 2.6 and v1 - v0 < .8 and not glazed:
        p["awning"] = True
        wall.block(u0, u1, v0, max(v1, v0 + .2), .9, trim)  # a slab over the door, which needs no posts
        return
    if flat and low < .6 and not rise and (v1 - v0 >= .8 or glazed):
        p["awning"] = True
        lean_to(wall, u0, u1, v0, max(v1, v0 + .5), p["color"], p["color"], .9)  # its own color where one was given, or the trim's
        return
    if rise:
        block(wall, u0, u1, v0, v0 + .2, 0, LANDING, trim)
        gable(wall, u0, u1, v0 + .2, rise, paint, roof, out=LANDING)
        if peaked:
            for end in (u0, u1):
                a, b = sorted((end, (u0 + u1) / 2))
                za, zb = (v0 + .2, v0 + .2 + rise) if end == u0 else (v0 + .2 + rise, v0 + .2)
                wall.m.face([wall.at(u, z, LANDING + .16) for u, z in
                             ((a, za - .18), (b, zb - .18), (b, zb), (a, za))], trim)
    elif v1 - v0 > .5:
        lean_to(wall, u0, u1, v0, v1, roof, trim)
    else:
        wall.block(u0, u1, v0, max(v1, v0 + .2), LANDING, trim)
    # What is below the floor shows, such as a garage, so that floor stands on the posts.
    below = [q for q in parts if q["kind"] in ("garage", "win", "door", "arch") and q not in doors and q["v1"] < low + .3 and min(u1, q["u1"]) - max(u0, q["u0"]) > .3]
    if low > .15:
        block(wall, u0, u1, low - .25 if below else -.3, low, 0, LANDING, trim if below else paint)
    count = max(2, round((u1 - u0) / 2.6) + 1)
    for u in np.linspace(u0 + .1, u1 - .1, count):
        if 0 < u - u0 - .1 < u1 - u0 - .3 and any(q["u0"] - .1 < u < q["u1"] + .1 for q in doors):
            continue  # not before the door
        base = low if low > .15 and not below else -.3
        block(wall, u - .1, u + .1, base, v0, LANDING - .2, LANDING, trim)
        if v0 - low > 1.5:
            block(wall, u - .16, u + .16, low, low + .3, LANDING - .26, LANDING + .06, trim)
    if peaked:
        for u, sign in ((u0 + .1, 1), (u1 - .1, -1)):
            block(wall, u - .16, u + .16, v0 - .2, v0, LANDING - .28, LANDING + .08, trim)
            wall.m.rod(wall.at(u, v0 - .64, LANDING - .1), wall.at(u + sign * .42, v0 - .09, LANDING - .1), .085, trim, 4)
    way = next((q for q in parts if q["kind"] == "steps" and min(u1, q["u1"]) - max(u0, q["u0"]) > -.3), None)
    if low > .7:
        # A rail along the floor's edge where the steps don't go up.
        s0, s1 = (way["u0"], way["u1"]) if way else (u0, u1)
        for a, b in ((u0 + .1, min(u1, s0)), (max(u0, s1), u1 - .1)):
            if b - a > .4:
                if solid:
                    block(wall, a, b, low, low + RAIL - .1, LANDING - .24, LANDING, paint)
                wall.m.rod(wall.at(a, low + RAIL, LANDING - .1), wall.at(b, low + RAIL, LANDING - .1), .07, trim, 4)


def balcony(wall, p, parts, trim):
    """A floor before the wall with a rail around it."""
    u0, u1, floor, top = p["u0"], p["u1"], p["v0"], max(p["v1"], p["v0"] + RAIL)
    if not any(q["kind"] == "porch" and abs(q["v1"] - floor) < .6 and min(u1, q["u1"]) - max(u0, q["u0"]) > .5 * (u1 - u0) for q in parts):
        wall.block(u0, u1, floor - .25, floor, LANDING, trim)  # otherwise the roof of the porch under it
    top, out = min(top, floor + 1.3), LANDING - .1
    spots = np.linspace(u0 + .1, u1 - .1, max(2, round((u1 - u0) / 1.5) + 1))
    for u in spots:
        wall.m.rod(wall.at(u, floor, out), wall.at(u, top, out), .07, trim, 4)
    for a, b in (((spots[0], out), (spots[-1], out)), ((spots[0], 0), (spots[0], out)), ((spots[-1], 0), (spots[-1], out))):
        wall.m.rod(wall.at(a[0], top, a[1]), wall.at(b[0], top, b[1]), .07, trim, 4)


def raised(wall, tall, paint, trim):
    """A wall that goes up past the roof and hides it, one layer before the map's wall: returns the wall to draw on."""
    from landmarks import kit
    a, c = wall.a + wall.n * kit.LAYER, wall.a + wall.d * wall.long + wall.n * kit.LAYER
    front = kit.Wall(wall.m, a, c)
    block(front, 0, front.long, -.5, tall, -.45, 0, paint)
    wall.m.face([front.at(front.long, 0, -.45), front.at(0, 0, -.45), front.at(0, tall, -.45), front.at(front.long, tall, -.45)], paint)
    return front


def dress(m, b, t):
    """The parts of a front on the wall it was read for. Returns openings.py's remarks."""
    from landmarks import kit
    a, c = np.array(t["a"]), np.array(t["b"])
    foot = float(f.stand(*b["middle"], b["base"]))
    wall = kit.Wall(kit.Model(m, 0, 0, foot, 0), a, c)
    (x0, x1), low, top = t["ends"], t["foot"], t["top"]
    x = lambda v: min(1, max(0, (v - x0) / (x1 - x0))) * wall.long
    here, slope = over(b, a, c)
    hides = t.get("front") == "false" and bool(here or slope)
    if hides:  # as high as it was read, and over the triangle of wall behind it
        t = dict(t, tall=max(top - low, t["tall"], t["tall"] + here + .1 if here < 2.5 else 0))
    grow = t["tall"] / (top - low)
    high = [g for g in t.get("gables", []) if g[2] > top + .3]
    if high and not here and not slope:
        # The scan has the wall behind a free gable as high as the gable is, or nearly.
        grow = min(grow, max(1.1, t["tall"] / (max(g[2] for g in high) - low)))
    eaves = min(t["tall"], (top - low) * grow)
    trim, paint, roof = t.get("trim") or "f0ebe0", t["wall"], b.get("roof") or b["parts"][0][3]
    if hides:
        wall, here, slope = raised(wall, t["tall"], paint, trim), 0, 0.
        a, c = wall.a, wall.a + wall.d * wall.long
    parts, said = openings.check(t)
    for p in parts:
        if p["kind"] == "steps":
            p["tread"] = (p["color"] or STONE).lstrip("#")
        p.update(u0=x(p["x0"]), u1=x(p["x1"]), v0=max(0, p["z0"] * grow), v1=max(0, p["z1"] * grow), color=(p["color"] or trim).lstrip("#"))
    if not hides and b.get("side") and b["side"].lstrip("#") != paint.lstrip("#"):  # the second front of a corner house, in a paint of its own
        parts.insert(0, dict(kind="brick", u0=0, u1=wall.long, v0=0, v1=t["tall"], color=paint.lstrip("#")))
    parts = [p for p in parts if p["u1"] - p["u0"] >= .2 and p["v1"] - p["v0"] >= .15]
    wanted = sorted(((x(g0), x(g1), (peak - low) * grow) for g0, g1, peak in t.get("gables", [])), key=lambda g: g[1] - g[0])
    of = lambda *kinds: [p for p in parts if p["kind"] in kinds]

    for p in of("brick"):
        wall.flat(p["u0"], p["u1"], p["v0"], p["v1"], p["color"], 1)
    clad = kit.Wall(wall.m, a + wall.n * kit.LAYER, c + wall.n * kit.LAYER)

    def on(p):
        """The wall that an opening is painted on: one layer farther out over brick, since the apps round places to 10 cm."""
        mid, level = (p["u0"] + p["u1"]) / 2, (p["v0"] + p["v1"]) / 2
        return clad if any(q["u0"] < mid < q["u1"] and (q["v0"] < level < q["v1"] or openings_shared(p, q) > .1) for q in of("brick")) else wall
    for p in of("cornice"):
        wall.block(p["u0"], p["u1"], p["v0"], max(p["v1"], p["v0"] + .2), .45 if p["v1"] > eaves - .6 else .3, trim)
    for p in of("awning"):
        lean_to(wall, p["u0"], p["u1"], p["v0"], max(p["v1"], p["v0"] + .5), p["color"], p["color"], .9)
    for p in of("balcony"):
        balcony(wall, p, parts, trim)
    for p in of("balcony"):
        # A gable over an open upper floor is the roof of that floor, also where only the gable was read.
        roofed = any(q["v0"] - p["v0"] >= 1.7 and min(p["u1"], q["u1"]) - max(p["u0"], q["u0"]) > .5 * (q["u1"] - q["u0"]) for q in of("porch"))
        if not roofed and eaves - p["v0"] >= 2 and (top := crown([g for g in wanted if g[1] - g[0] < .6 * wall.long], p["u0"], p["u1"])) and top[2] > eaves + .3:
            parts.append(dict(p, kind="porch", u0=max(0, min(p["u0"], top[0])), u1=min(wall.long, max(p["u1"], top[1])), v0=min(eaves - .2, p["v0"] + 3.9), v1=eaves))
    for p in of("porch"):
        porch(wall, p, parts, wanted, paint, trim, roof, eaves, here, slope, t.get("roof") == "flat",
              peaked=t.get("porchRoof") == "gable", solid=t.get("porchRail") == "solid")
    # Each gable: its ends, its height over the eaves as read and as drawn, and the wall that its windows lie on.
    gables = []
    for u0, u1, peak in wanted:
        rise = peak - eaves
        if rise < .3:
            continue
        if here and u1 - u0 > .6 * wall.long:
            gables.append((0, wall.long, rise, here, wall))
        elif u1 - u0 > 1.2:
            tall = min(rise, .6 * (u1 - u0))
            gable(wall, u0, u1, eaves, tall, paint, roof, deep=0. if here else min(6., tall / slope) if slope else 1.5)
            gables.append((u0, u1, rise, tall, kit.Wall(wall.m, a + wall.n * .4, c + wall.n * .4)))

    def attic(p):
        mid = (p["u0"] + p["u1"]) / 2
        for g0, g1, read, rise, plane in gables:
            if g0 < mid < g1:
                v0, v1 = (eaves + max(.15, (v - eaves) / read * rise) for v in (p["v0"], p["v1"]))
                peak, half = (g0 + g1) / 2, (g1 - g0) / 2
                v1 = min(v1, eaves + rise * (1 - (max(abs(p["u0"] - peak), abs(p["u1"] - peak)) + .2) / half))  # not past the slanted edges
                if v1 - v0 > .3:
                    # A circle stays round when a shallow roof compresses the attic.
                    diameter = min(p["u1"] - p["u0"], v1 - eaves - .1)
                    if t.get("attic") == "round" and diameter >= .6:
                        round_window(plane, mid, v1 - diameter / 2, diameter / 2, trim)
                    else:
                        glass(plane, plane.at(p["u0"], 0, 0)[:2], plane.at(p["u1"], 0, 0)[:2], v0, v1, trim)
                return
        lowered(p)

    def lowered(p):
        """A window across the eaves where no gable is, as in a raised part of the wall: right under them, if there is room."""
        v0, v1 = p["v0"] - (p["v1"] - eaves + .15), eaves - .15
        room = max([0, *(q["v1"] + .1 for q in of("win", "arch", "door", "garage", "porch") if q is not p and min(p["u1"], q["u1"]) > max(p["u0"], q["u0"]) and q["v0"] < p["v0"])])
        v0 = max(v0, room)
        if p["v0"] < eaves and v1 - v0 > .5:
            glass(wall, wall.at(p["u0"], 0, 0)[:2], wall.at(p["u1"], 0, 0)[:2], v0, v1, trim)
        else:
            said.append(("win-high", f"win at {p['x0']:.1f} to {p['x1']:.1f} m, {p['z0']:.1f} m up: left out, there is no wall", dict(p)))

    bays = [p for p in of("bay") if p["u1"] - p["u0"] > 1.2]
    for n, p in enumerate(bays):
        # On a triangle of wall it can be higher than the eaves. Otherwise it goes down under them, with its windows.
        side = max(abs(u - wall.long / 2) for u in (p["u0"], p["u1"])) / (wall.long / 2)
        high = max(0, p["v1"] - eaves - here * max(0, 1 - side) + .1)
        down = min(high, p["v0"])
        p.update(read=(p["v0"], p["v1"]), down=down, v0=p["v0"] - down, v1=p["v1"] - high, windows=[])
        if any(openings_shared(p, q) > .3 for q in bays[:n]):
            p["gone"] = True
    bays = [p for p in bays if "gone" not in p]
    for p in of("win", "arch"):
        p["arch"] = .5 * (p["u1"] - p["u0"]) if p["kind"] == "arch" else 0
        mid, level = (p["u0"] + p["u1"]) / 2, (p["v0"] + p["v1"]) / 2
        if home := next((q for q in bays if q["u0"] < mid < q["u1"] and q["read"][0] < level < q["read"][1]), None):
            home["windows"].append(dict(p, v0=p["v0"] - home["down"], v1=p["v1"] - home["down"]))
        elif level > eaves:
            attic(p)
        else:
            glass(wall, on(p).at(p["u0"], 0, 0)[:2], on(p).at(p["u1"], 0, 0)[:2], p["v0"], min(p["v1"], t["tall"] - .1), trim, p["arch"])
    for p in bays:
        bay(wall, p["u0"], p["u1"], p["v0"], p["v1"], p["windows"], paint, trim)
    for p in of("garage"):
        on(p).flat(p["u0"] - .12, p["u1"] + .12, p["v0"], p["v1"] + .12, trim, 1)
        on(p).flat(p["u0"], p["u1"], p["v0"], p["v1"], p["color"], 2)
    for p in of("entry"):
        entry(on(p), dict(p, v1=min(p["v1"], t["tall"] - .25)), trim)
    shade = of("entry")
    for p in of("door"):
        v1 = min(p["v1"], t["tall"] - .1)
        if any(openings_shared(p, q) > .5 for q in shade):  # the door at the back of a recess
            on(p).flat(p["u0"], p["u1"], p["v0"], v1, p["color"], 3)
            continue
        on(p).flat(p["u0"] - .12, p["u1"] + .12, p["v0"], min(p["v1"] + .12, t["tall"]), trim, 1)
        on(p).flat(p["u0"], p["u1"], p["v0"], v1, p["color"], 2)
        if p["u1"] - p["u0"] > 1.4:  # two doors, or the two halves of one
            mid = (p["u0"] + p["u1"]) / 2
            on(p).flat(mid - .06, mid + .06, p["v0"], v1, trim, 3)
    for p in of("steps"):
        floor, u0, u1, out = p["v1"], p["u0"], p["u1"], 0
        away = lambda q: max(0, u0 - q["u1"], q["u0"] - u1)
        level = lambda q: abs(q["v0"] - floor)
        porches = [(r, q) for r in of("porch") if "awning" not in r and away(r) < .3 for q in of("door", "entry") if r["u0"] - .3 < (q["u0"] + q["u1"]) / 2 < r["u1"] + .3 and r["v0"] - q["v0"] >= 1.7 and level(q) < 1.3]
        doors = [q for q in of("door", "entry") if away(q) < q.get("turns", openings.TURNS) and level(q) < 1.3]
        if porches:  # up to the porch's floor, and not past its ends
            r, door = min(porches, key=lambda s: level(s[1]))
            floor, out, u0, u1 = door["v0"], LANDING, max(u0, min(r["u0"], u1 - .9)), min(u1, max(r["u1"], u0 + .9))
        elif doors:
            door = min(doors, key=lambda q: (away(q), level(q)))
            floor = door["v0"]
            if away(door) < .5:  # they end at its sill, and are as wide
                u0, u1 = min(u0, door["u0"] - .1), max(u1, door["u1"] + .1)
            else:  # they end at a landing that leads along the wall to it
                out = 1.1
                block(wall, max(0, min(u0, door["u0"] - .1)), min(wall.long, max(u1, door["u1"] + .1)), -.3, floor, 0, out, paint)
        if floor > .1:
            steps(wall, max(0, u0), min(wall.long, u1), min(floor, 3.5), out, p["tread"], trim)
    return said


def openings_shared(p, q):
    """The share of the first that lies on the second."""
    wide, tall = min(p["u1"], q["u1"]) - max(p["u0"], q["u0"]), min(p["v1"], q["v1"]) - max(p["v0"], q["v0"])
    return max(0, wide) * max(0, tall) / ((p["u1"] - p["u0"]) * (p["v1"] - p["v0"]))
