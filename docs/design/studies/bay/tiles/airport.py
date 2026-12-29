"""Oakland's airport: its runways, taxiways and aprons with an open field's markings, its jet bridges and its control tower.

The FAA's circular 150/5340-1 sets the markings' sizes, here in metres."""
import numpy as np, shapely as sh
import frame as f

RUNWAY, TAXIWAY, APRON, BLAST = "7d868b", "a3a9a8", "c6c7c1", "8f979a"
WHITE, YELLOW = "f7f7f2", "e8b93c"
TOWER = .312538, -.526913  # the control tower, on the table
TALL = 72
# Strokes of the runway numbers in a box 6 wide and 18 high: each from one corner to another.
T, B, M, L1, L2, R1, R2 = ((0, 18), (6, 18)), ((0, 0), (6, 0)), ((0, 9), (6, 9)), ((0, 9), (0, 18)), ((0, 0), (0, 9)), ((6, 9), (6, 18)), ((6, 0), (6, 9))
STROKES = {"0": (T, B, L1, L2, R1, R2), "1": (((3, 0), (3, 18)), ((1, 15), (3, 18))), "2": (T, B, M, R1, L2), "3": (T, B, M, R1, R2),
           "5": (T, B, M, L1, R2), "8": (T, B, M, L1, L2, R1, R2), "L": (L1, L2, B), "R": (T, M, L1, L2, R1, ((2.5, 9), (6, 0)))}


def number(value, other):
    try:
        return float(str(value).split()[0])
    except (TypeError, ValueError):
        return other


class Field:
    def __init__(self, elements):
        """The airfield of an area's map elements, in real metres."""
        strips, self.taxi, self.aprons, self.stops, self.bridges = {}, [], [], [], []
        for x in elements:
            t = x["tags"]
            if "aeroway" not in t or len(x.get("geometry", ())) < 2:
                continue
            p = np.stack(f.table(*np.array([[g["lon"], g["lat"]] for g in x["geometry"]]).T), 1)
            closed = len(p) > 3 and np.allclose(p[0], p[-1])
            kind = t["aeroway"]
            if kind == "apron" and closed:
                self.aprons.append(sh.make_valid(sh.Polygon(p)))
            elif kind == "helipad" and closed:
                self.aprons.append(sh.make_valid(sh.Polygon(p)))
            elif kind == "runway" and not closed:
                strips.setdefault((t.get("ref", ""), number(t.get("width"), 45)), []).append(sh.LineString(p))
            elif kind in ("taxiway", "taxilane") and not closed:
                self.taxi.append((sh.LineString(p), number(t.get("width"), 23 if kind == "taxiway" else 14)))
            elif kind == "stopway" and not closed:
                self.stops.append(sh.LineString(p).buffer(number(t.get("width"), 45) / 2, cap_style="flat"))
            elif kind == "jet_bridge" and not closed:
                self.bridges.append(sh.LineString(p))
        self.runways = []
        for (ref, wide), lines in strips.items():
            p = np.concatenate([np.array(q.coords) for q in lines])
            # A runway is straight, however many pieces it is mapped in.
            d = np.linalg.svd(p - p.mean(0), full_matrices=False)[2][0]
            s = (p - p.mean(0)) @ d
            self.runways.append((ref, wide, p.mean(0) + d * s.min(), p.mean(0) + d * s.max()))
        way = [sh.LineString([a, b]).buffer(w / 2, cap_style="flat") for _, w, a, b in self.runways]
        self.runway = sh.union_all(way)
        # Taxiways widen where they turn.
        lanes = sh.union_all([q.buffer(w / 2, quad_segs=3) for q, w in self.taxi])
        self.taxiway = lanes.buffer(14, quad_segs=3).buffer(-14, quad_segs=3).simplify(.5).difference(self.runway)
        shoulder = sh.union_all([q.buffer(7, cap_style="flat") for q in way] + self.stops)
        self.parts = [(RUNWAY, self.runway), (TAXIWAY, self.taxiway), (BLAST, shoulder), (APRON, sh.union_all(self.aprons).buffer(1).simplify(.5))]
        self.paved = sh.union_all([q for _, q in self.parts])
        self.marks = [m for r in self.runways for m in stripes(*r)] + [m for q, _ in self.taxi for m in self.middle(q)]
        self.tree = sh.STRtree([sh.Polygon(q) for q, _ in self.marks]) if self.marks else None

    def middle(self, line):
        """A taxiway's yellow line, which stops at the runways."""
        for part in sh.get_parts(line.difference(self.runway.buffer(3))):
            if part.geom_type != "LineString" or part.length < 4:
                continue
            p = np.asarray(sh.segmentize(part, 40).coords)
            for a, b in zip(p, p[1:]):
                yield bar(a, b, .45), YELLOW

    def near(self, square):
        """The marks whose middle is in a tile."""
        if self.tree is None:
            return []
        some = [self.marks[k] for k in self.tree.query(square)]
        return [(q, c) for q, c in some if square.contains(sh.Point(q.mean(0)))]


def bar(a, b, half):
    a, b = np.asarray(a), np.asarray(b)
    d = (b - a) / (np.hypot(*(b - a)) or 1)
    n = np.array([-d[1], d[0]]) * half
    return np.array([a - n, b - n, b + n, a + n])


def stripes(ref, wide, a, b):
    long = np.hypot(*(b - a))
    names = ref.split("/") if "/" in ref else ["", ""]
    d = (b - a) / long
    # The number that heads along `d`: ten times it is the compass course.
    course = np.degrees(np.arctan2(*d)) % 360
    if names[0]:
        off = [abs((int(n.strip("LRC")) * 10 - course + 180) % 360 - 180) for n in names]
        names = names if off[0] < off[1] else names[::-1]
    big = wide > 30
    for k in (-1, 1):
        for s in np.arange(0, long, 60):
            yield (*side(a, d, s, min(s + 60, long), k * (wide / 2 - 1), .5),)
    for s in np.arange(95, long - 131, 61):
        yield (*side(a, d, s, s + 36.6, 0, .5),)
    for start, way, name in ((a, d, names[0]), (b, -d, names[1])):
        count = 6 if big else 3
        for k in range(count):
            for hand in (-1, 1):
                if long > 1300:
                    yield (*side(start, way, 6, 51, hand * (2.7 + k * (wide / 2 - 5) / count), .9),)
        digits, letter = name.strip("LRC"), name[len(name.strip("LRC")):]
        for text, low in ((letter, 57), (digits, 81 if letter else 57)):
            left = -(len(text) * 6 + (len(text) - 1) * 3.4) / 2
            for i, c in enumerate(text):
                for p, q in STROKES.get(c, ()):
                    p, q = (np.array(start) + way * (low + v[1]) + np.array([way[1], -way[0]]) * (left + i * 9.4 + v[0]) for v in (p, q))
                    u = (q - p) / np.hypot(*(q - p))
                    yield bar(p - u * .7, q + u * .7, .75), WHITE
        if big and long > 1500:
            for hand in (-1, 1):
                yield (*side(start, way, 310, 355, hand * 11, 3),)
                for k in range(3):
                    yield (*side(start, way, 155, 178, hand * (9 + 3.4 * k), .9),)


def side(start, way, s, e, off, half):
    n = np.array([-way[1], way[0]])
    return bar(np.array(start) + way * s + n * off, np.array(start) + way * e + n * off, half), WHITE


def bridge(m, line, foot, k):
    """A jet bridge: a closed walkway one floor up, on a round room at the terminal and two wheeled legs at the plane."""
    p = np.asarray(line.coords)
    way = sh.LineString(p)
    m.walls(way.buffer(1.7, cap_style="flat", join_style="mitre"), foot + 3.9 * k, foot + 7 * k, "e4e6e3")
    m.flat(way.buffer(1.7, cap_style="flat", join_style="mitre"), foot + 7 * k, "cfd3d1")
    m.walls(way.buffer(1.72, cap_style="flat", join_style="mitre"), foot + 5.1 * k, foot + 6.1 * k, "5d6c78")
    for t, r in ((0, 2.6), (way.length, 2.4)):
        spot = way.interpolate(t)
        m.walls(spot.buffer(r, quad_segs=2), foot + 3.7 * k, foot + 7.3 * k, "d5d8d5")
        m.flat(spot.buffer(r, quad_segs=2), foot + 7.3 * k, "bfc5c4")
    for t in (.12, .82):
        m.walls(way.interpolate(t * way.length).buffer(.6, quad_segs=1), foot - k, foot + 4 * k, "9aa3a5")


def tower(m, foot, k):
    """The control tower: a slim shaft, wider toward the top, and a cab with windows all around that lean out."""
    x, y = np.array(TOWER) * f.SCALE

    def ring(r, turn=0):
        a = np.arange(8) * np.pi / 4 + np.pi / 8 + turn
        return np.column_stack([x + r * np.cos(a), y + r * np.sin(a)])
    steps = [(-2, 6.2, "d9dbd6"), (6, 5.2, "d9dbd6"), (48, 4.6, "d9dbd6"), (55, 7.6, "eceeea"), (60, 7.9, "5f7484"), (60.4, 7.9, "eceeea"),
             (61.5, 7.2, "eceeea"), (65.5, 8.2, "4b6577"), (66.4, 8.6, "eceeea")]
    for (low, a, _), (high, b, color) in zip(steps, steps[1:]):
        p, q = ring(a), ring(b)
        for i in range(8):
            j = (i + 1) % 8
            u, v = [(*p[i], foot + low * k), (*p[j], foot + low * k)], [(*q[j], foot + high * k), (*q[i], foot + high * k)]
            m.tri([u[0], u[1], v[0]], color)
            m.tri([u[0], v[0], v[1]], color)
    m.flat(sh.Polygon(ring(8.6)), foot + 66.4 * k, "cdd2d0")
    spot = sh.Point(x, y)
    m.walls(spot.buffer(1.4, quad_segs=1), foot + 66 * k, foot + 68.5 * k, "eceeea")
    m.flat(spot.buffer(1.4, quad_segs=1), foot + 68.5 * k, "cdd2d0")
    m.walls(spot.buffer(.25, quad_segs=1), foot + 68 * k, foot + TALL * k, "b8463c")
