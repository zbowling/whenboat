"""Shapes for a landmark. Real metres from its PLACE, x along its own front, y to the back, z up from the lowest ground at
its site. TURN, in degrees counterclockwise from east, is where x points. Heights are stretched to fit the map as they are saved."""
import math
import numpy as np, shapely as sh
import frame as f


class Model:
    def __init__(self, mesh, x, y, foot, turn, ground=None, slant=None):
        """`ground`, for a thing that follows the land, is the table's height of the ground at a place. `slant` is for a lot whose front isn't
        square to its sides: how far the front goes back for each metre along x, then the front's y and the back's, which stays as drawn."""
        self.slant = slant
        self.mesh, self.x, self.y, self.foot, self.ground = mesh, x, y, foot, ground
        self.cos, self.sin = math.cos(math.radians(turn)), math.sin(math.radians(turn))

    def face(self, points, color):
        """A flat face, its corners counterclockwise as seen from outside."""
        p = np.array(points, "f8")
        if self.slant:
            by, front, back = self.slant
            p[:, 1] += by * p[:, 0] * np.clip((back - p[:, 1]) / (back - front), 0, 1)
        x, y = self.x + p[:, 0] * self.cos - p[:, 1] * self.sin, self.y + p[:, 0] * self.sin + p[:, 1] * self.cos
        foot = self.ground(x, y) if self.ground else self.foot
        q = np.column_stack([x, y, foot + p[:, 2] * f.TALL / f.SCALE])
        self.mesh.tri(np.concatenate([[q[0], q[i], q[i + 1]] for i in range(1, len(q) - 1)]), color)

    def loft(self, low, high, color):
        """Walls between two rings of as many points (x, y, z), counterclockwise from above."""
        for i in range(len(low)):
            j = (i + 1) % len(low)
            for t in ((low[i], low[j], high[j]), (low[i], high[j], high[i])):
                if np.linalg.norm(np.cross(np.subtract(t[1], t[0]), np.subtract(t[2], t[0]))) > 1e-6:
                    self.face(t, color)

    def prism(self, outline, low, high, color, top=None):
        """Walls along an outline, which is points or a shapely area and may have holes, and a flat roof in `top`'s color."""
        import mapbox_earcut
        area = outline if hasattr(outline, "geom_type") else sh.Polygon(outline)
        for q in sh.get_parts(area):
            q = sh.orient_polygons(q)
            rings = [np.asarray(r.coords)[:-1, :2] for r in (q.exterior, *q.interiors)]
            for r in rings:
                self.loft([(*p, low) for p in r], [(*p, high) for p in r], color)
            v = np.concatenate(rings)
            for t in v[mapbox_earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype("u4"))].reshape(-1, 3, 2):
                a, b = t[1] - t[0], t[2] - t[0]
                if a[0] * b[1] - a[1] * b[0] < 0:
                    t = t[::-1]
                self.face([(*p, high) for p in t], top or color)

    def box(self, x, y, wide, deep, low, high, color, top=None, turn=0):
        """A box by the middle of its base."""
        self.prism(self.corners(x, y, wide, deep, turn), low, high, color, top)

    @staticmethod
    def corners(x, y, wide, deep, turn=0):
        c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
        return [(x + a * wide / 2 * c - b * deep / 2 * s, y + a * wide / 2 * s + b * deep / 2 * c)
                for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    @staticmethod
    def ring(x, y, r, z, n=12, start=0):
        """Points around a circle, for `loft`. With n = 4 and start = 45 it is a square across its corners."""
        return [(x + r * math.cos(math.radians(start) + 2 * math.pi * i / n),
                 y + r * math.sin(math.radians(start) + 2 * math.pi * i / n), z) for i in range(n)]

    def machine(self, x, y, wide, deep, low, high):
        """A machine on a roof, as the generator's: a box with a pale lid and a dark fan."""
        self.box(x, y, wide, deep, low, high - .15, "988e7e")
        self.box(x, y, wide + .3, deep + .3, high - .15, high, "deddd3")
        self.box(x, y, wide * .5, deep * .5, high, high + .15, "615e55")

    def taper(self, x, y, r0, r1, low, high, color, n=12, start=0, top=None):
        """A round or many-sided tower, cone or spire. `r1` = 0 is a point."""
        a, b = self.ring(x, y, r0, low, n, start), self.ring(x, y, max(r1, 1e-6), high, n, start)
        self.loft(a, b, color)
        if r1 > .05:
            self.face(b, top or color)

    def dome(self, x, y, r, low, high, color, n=16, steps=4):
        rings = [self.ring(x, y, max(r * math.cos(t), 1e-6), low + (high - low) * math.sin(t), n)
                 for t in np.linspace(0, math.pi / 2, steps + 1)]
        for a, b in zip(rings, rings[1:]):
            self.loft(a, b, color)

    def gable(self, x, y, wide, deep, low, eaves, ridge, wall, roof, along="y", over=.4):
        """A box with a pitched roof, its ridge along x or y."""
        def p(u, v, z):
            return (x + u, y + v, z) if along == "y" else (x - v, y + u, z)
        a, b = (wide / 2, deep / 2) if along == "y" else (deep / 2, wide / 2)
        self.loft([p(-a, -b, low), p(a, -b, low), p(a, b, low), p(-a, b, low)],
                  [p(-a, -b, eaves), p(a, -b, eaves), p(a, b, eaves), p(-a, b, eaves)], wall)
        self.face([p(-a, -b, eaves), p(a, -b, eaves), p(0, -b, ridge)], wall)
        self.face([p(a, b, eaves), p(-a, b, eaves), p(0, b, ridge)], wall)
        drop = eaves - (ridge - eaves) / a * over
        self.face([p(a + over, -b - over, drop), p(a + over, b + over, drop), p(0, b + over, ridge), p(0, -b - over, ridge)], roof)
        self.face([p(-a - over, b + over, drop), p(-a - over, -b - over, drop), p(0, -b - over, ridge), p(0, b + over, ridge)], roof)

    def hip(self, x, y, wide, deep, eaves, ridge, roof, over=.4):
        """A hipped roof alone, on walls that end at `eaves`. As wide as it is deep, it is a pyramid."""
        a, b = wide / 2 + over, deep / 2 + over
        k = min(a, b)
        u, v = a - k, b - k
        low = [(x - a, y - b, eaves), (x + a, y - b, eaves), (x + a, y + b, eaves), (x - a, y + b, eaves)]
        self.loft(low, [(x - u, y - v, ridge), (x + u, y - v, ridge), (x + u, y + v, ridge), (x - u, y + v, ridge)], roof)

    def rod(self, a, b, r, color, n=5):
        """A post or beam between two points."""
        a, b = np.array(a, "f8"), np.array(b, "f8")
        d = (b - a) / np.linalg.norm(b - a)
        u = np.cross(d, (0, 0, 1) if abs(d[2]) < .9 else (1, 0, 0))
        u /= np.linalg.norm(u)
        v = np.cross(d, u)
        rings = [[tuple(q + r * (u * math.cos(t) + v * math.sin(t))) for t in 2 * math.pi * np.arange(n) / n] for q in (a, b)]
        self.loft(*rings, color)

    def panel(self, a, b, low, high, color, out=.12, arch=0):
        """A door, window, sign or stripe on a wall from a to b, which run left to right as seen from outside. `arch` is how
        many of its metres at the top are round."""
        a, b = np.array(a, "f8"), np.array(b, "f8")
        d = (b - a) / np.linalg.norm(b - a)
        n = np.array([d[1], -d[0]]) * out
        half, middle = (b - a) / 2, (a + b) / 2
        p = [(*(a + n), low), (*(b + n), low)]
        if arch:
            p += [(*(middle + n + half * math.cos(t)), high - arch + arch * math.sin(t)) for t in np.linspace(0, math.pi, 7)]
        else:
            p += [(*(b + n), high), (*(a + n), high)]
        self.face(p, color)

    def hull(self, sections, color, under=None, n=12):
        """A body along x, front to back: (x, middle z, half as wide, half as tall) for each section. `under` paints its lower side."""
        def ring(x, z, wide, tall):
            return [(x, wide * math.sin(2 * math.pi * k / n), z + tall * math.cos(2 * math.pi * k / n)) for k in range(n)]
        rings = [ring(*s) for s in sections]
        for a, b in zip(rings, rings[1:]):
            for k in range(n):
                j = (k + 1) % n
                shade = under if under and n / 4 < k + .5 < 3 * n / 4 else color
                for t in ((a[k], b[k], b[j]), (a[k], b[j], a[j])):
                    if np.linalg.norm(np.cross(np.subtract(t[1], t[0]), np.subtract(t[2], t[0]))) > 1e-6:
                        self.face(t[::-1], shade)
        self.face(rings[0], color)
        self.face(rings[-1][::-1], color)

    def blade(self, points, thick, color, under=None):
        """A wing or fin: a flat outline (x, y, z), `thick` metres through, seen from both sides."""
        p = np.asarray(points, "f8")
        normal = np.cross(p[1] - p[0], p[2] - p[0])
        normal *= thick / 2 / np.linalg.norm(normal)
        top, low = [tuple(q) for q in p + normal], [tuple(q) for q in p - normal]
        self.face(top, color)
        self.face(low[::-1], under or color)
        self.loft(low, top, color)


GLASS = "19394e"
LAYER = .15  # metres between two layers of paint


class Wall:
    """Parts on one wall, from a to b as seen from outside."""
    def __init__(self, model, a, b):
        self.m, self.a, self.long = model, np.array(a, "f8"), math.hypot(b[0] - a[0], b[1] - a[1])
        self.d = (np.array(b, "f8") - self.a) / self.long
        self.n = np.array([self.d[1], -self.d[0]])

    def at(self, x, z, out):
        return (*(self.a + self.d * x + self.n * out), z)

    def flat(self, x0, x1, z0, z1, color, layer=1, arch=0, out=None):
        x0, x1 = max(0, x0), min(self.long, x1)
        if x1 - x0 > .04 and z1 - z0 > .04:
            self.m.panel(self.at(x0, 0, 0)[:2], self.at(x1, 0, 0)[:2], z0, z1, color, LAYER * layer if out is None else out, arch)

    def block(self, x0, x1, z0, z1, out, color, top=None):
        """A box standing out from the wall."""
        x0, x1 = max(0, x0), min(self.long, x1)
        p = lambda z: [self.at(x, z, o) for x, o in ((x0, out), (x1, out), (x1, -.05), (x0, -.05))]
        self.m.loft(p(z0), p(z1), color)
        self.m.face(p(z1), top or color)
        self.m.face(p(z0)[::-1], color)

    def band(self, p, x0, x1, z0, z1, plain):
        self.flat(x0, x1, z0, z1, p["color"], p.get("layer", 1))

    def tiles(self, p, x0, x1, z0, z1, plain):
        """A sloped roof edge."""
        out, a, b = p.get("out", .8), max(0, x0), min(self.long, x1)
        self.m.face([self.at(a, z0, out), self.at(b, z0, out), self.at(b, z1, .02), self.at(a, z1, .02)], p["color"])
        self.m.face([self.at(a, z0, .02), self.at(b, z0, .02), self.at(b, z0, out), self.at(a, z0, out)], p["color"])
        self.m.face([self.at(a, z0, .02), self.at(a, z0, out), self.at(a, z1, .02)], p["color"])
        self.m.face([self.at(b, z0, out), self.at(b, z0, .02), self.at(b, z1, .02)], p["color"])

    awning = tiles

    def cornice(self, p, x0, x1, z0, z1, plain):
        self.block(x0, x1, z0, z1, p.get("out", .4), p["color"])

    def pier(self, p, x0, x1, z0, z1, plain):
        self.block(x0, x1, max(-.5, z0 if z0 > .6 else -.5), z1, p.get("out", .3), p["color"])

    box = cornice

    def balcony(self, p, x0, x1, z0, z1, plain):
        self.block(x0, x1, z0, z1, p.get("out", .9), p["color"])

    def door(self, p, x0, x1, z0, z1, plain):
        self.flat(x0, x1, z0, z1, p["color"], 1, p.get("arch", 0) and min(p["arch"], (x1 - x0) / 2))
        if not plain and x1 - x0 > .8:
            self.flat(x0 + .2, x1 - .2, z0 + .4, z1 - .25, GLASS, 2)

    def windows(self, p, x0, x1, z0, z1, plain):
        """`n` across and `rows` up, filling the box, `gap` of a window's width between them."""
        n, rows, gap = p.get("n", 1), p.get("rows", 1), p.get("gap", .5)
        wide = (x1 - x0) / (n + gap * (n - 1))
        tall = (z1 - z0) / (rows + .6 * (rows - 1))
        arch = min(p.get("arch", 0), wide / 2)
        edge = min(.15, wide * .12)
        for r in range(rows):
            low = z0 + r * tall * 1.6
            for k in range(n):
                a = x0 + k * wide * (1 + gap)
                if plain:
                    self.flat(a, a + wide, low, low + tall, GLASS, 1, arch)
                    continue
                self.flat(a, a + wide, low, low + tall, p["frame"], 1, arch)
                self.flat(a + edge, a + wide - edge, low + edge, low + tall - edge, GLASS, 2, max(0, arch - edge))
                if p.get("sash") and tall > 1:
                    self.flat(a, a + wide, low + tall * .5 - .05, low + tall * .5 + .05, p["frame"], 3)

    def shop(self, p, x0, x1, z0, z1, plain):
        """Glass in `n` bays over a low wall; `door` names the bays, from 0, that are doors."""
        n, base = p.get("n", 3), p.get("base", .5)
        self.flat(x0, x1, z0, z1, p["frame"])
        wide, doors = (x1 - x0) / n, p.get("door", [])
        if plain:
            return self.flat(x0 + .1, x1 - .1, z0 + base, z1 - .1, GLASS, 2)
        for k in range(n):
            self.flat(x0 + k * wide + .08, x0 + (k + 1) * wide - .08, z0 + (.1 if k in doors else base), z1 - .1, GLASS, 2)
            if k in doors:
                self.flat(x0 + k * wide + .08, x0 + (k + 1) * wide - .08, z0 + 2.15, z0 + 2.3, p["frame"], 3)

    def bay(self, p, x0, x1, z0, z1, plain):
        """A bay window with slanted ends, `rows` of windows up."""
        out, lean = p.get("out", .8), min(.6, (x1 - x0) * .25)
        foot = [(x0, 0), (x0 + lean, out), (x1 - lean, out), (x1, 0)]
        ring = lambda z: [self.at(x, z, o) for x, o in foot]
        self.m.loft(ring(z0), ring(z1), p["color"])
        self.m.face(ring(z1), p["color"])
        self.m.face(ring(z0)[::-1], p["color"])
        rows, n = p.get("rows", 1), p.get("n", 2)
        tall = (z1 - z0) / rows
        for r in range(rows):
            low, high = z0 + tall * (r + .25), z0 + tall * (r + .85)
            for (xa, oa), (xb, ob), count in zip(foot, foot[1:], (1, n, 1)):
                for k in range(count):
                    s, e = (k + .15) / count, (k + .85) / count
                    a, b = (self.at(xa + (xb - xa) * t, 0, oa + (ob - oa) * t)[:2] for t in (s, e))
                    self.m.panel(a, b, low, high, GLASS, LAYER)

    def sign(self, p, x0, x1, z0, z1, plain):
        layer = p.get("layer", 1)
        if p["back"] != "none":
            self.flat(x0, x1, z0, z1, p["back"], layer)
        elif plain:
            self.flat(x0, x1, z0, z1, p["ink"], layer)
        if not plain and p.get("text"):
            self.words(p["text"], lambda u, v: self.at(x0 + u, z0 + v, LAYER * (layer + (p["back"] != "none"))), x1 - x0, z1 - z0, p["ink"])

    def blade(self, p, x0, x1, z0, z1, plain):
        """A sign that stands out from the wall, read from both sides."""
        out, x = p.get("out", 1.1), min(self.long - .2, max(.2, (x0 + x1) / 2))
        ring = lambda z: [self.at(x + a, z, o) for a, o in ((-.12, .1 + out), (.12, .1 + out), (.12, .1), (-.12, .1))]
        self.m.loft(ring(z0), ring(z1), p["back"])
        self.m.face(ring(z1), p["back"])
        self.m.face(ring(z0)[::-1], p["back"])
        if p.get("text"):
            for face, start, way in ((-.12 - LAYER, .1, 1), (.12 + LAYER, .1 + out, -1)):
                self.words(p["text"], lambda u, v: self.at(x + face, z0 + v, start + way * u), out, z1 - z0, p["ink"])

    def words(self, text, spot, wide, tall, color):
        """Block letters in a box: as large as fit, in rows at each line break, one below the other if the box is narrow and tall."""
        rows = [r.strip() for r in str(text).upper().split("\n")]
        if not any(rows):
            return
        if tall > 2.2 * wide and len(rows) == 1:
            rows = list(rows[0].replace(" ", ""))
        most = max(len(r) for r in rows)
        high = min(tall * .86 / (len(rows) * 1.35 - .35), .9)
        step = min(wide * .92 / most, high * .95)
        broad, thick = step * .72, min(.16, max(.07, high * .2))
        z = (tall + high * (len(rows) * 1.35 - .35)) / 2 - high
        for row in rows:
            x = (wide - step * len(row) + step - broad) / 2
            for c in row:
                for a, b, d, e in LETTERS.get(c, ()):
                    a, b, d, e = x + a * broad, z + b * high, x + d * broad, z + e * high
                    long = math.hypot(d - a, e - b)
                    u, v = (d - a) / long * thick / 2, (e - b) / long * thick / 2
                    self.m.face([spot(*q) for q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], color)
                x += step
            z -= high * 1.35


def strokes(told):
    """Letters as strokes between the points of a grid three wide and three tall, numbered from the lower left."""
    spot = lambda c: (int(c) % 3 / 2, int(c) // 3 / 2)
    return {k: [(*spot(s[0]), *spot(s[1])) for s in v.split()] for k, v in told.items()}


LETTERS = strokes({
    "A": "06 28 68 35", "B": "06 67 74 34 02 52 45", "C": "06 68 02", "D": "06 67 75 51 01", "E": "06 68 34 02", "F": "06 68 34", "G": "06 68 02 25 45",
    "H": "06 28 35", "I": "17", "J": "28 02 03", "K": "06 38 32", "L": "06 02", "M": "06 28 64 48", "N": "06 28 62", "O": "06 28 68 02", "P": "06 68 85 35",
    "Q": "06 28 68 02 42", "R": "06 68 85 35 42", "S": "68 63 35 52 02", "T": "17 68", "U": "06 28 02", "V": "61 81", "W": "06 28 04 24", "X": "08 26",
    "Y": "64 84 14", "Z": "68 08 02", "0": "06 28 68 02", "1": "17", "2": "68 85 35 30 02", "3": "68 28 35 02", "4": "63 35 28", "5": "68 63 35 52 02",
    "6": "68 06 02 25 35", "7": "68 81", "8": "06 28 68 35 02", "9": "35 63 68 28", "&": "60 64 42 02", "-": "35", "'": "74", "+": "35 17", "/": "08", ".": "01"})
