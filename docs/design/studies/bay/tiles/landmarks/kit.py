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
        self.box(x, y, wide, deep, low - .2, high - .15, "988e7e")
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
