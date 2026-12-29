"""The Bay Bridge, from the hill in San Francisco to the shore in Oakland. Usage: bridge.py OUT

It is built twice with the same triangles: at its real size, and as large as the map draws it from afar. The file holds
the first, and the way to the second as a morph target, so that the web can move it from one to the other as the map zooms.

The west span's sizes are those of the 1930s drawings in the Historic American Engineering Record (HAER CA-32, sheets 372,
374, 382 and 389), and the east span's are from Structure magazine, October 2007."""
import json, math, struct, sys
from pathlib import Path
import numpy as np
import frame as f
from shapes import paint

K = f.TALL / f.SCALE   # the table's height of a metre
MM = f.SCALE / 1000    # real metres in a thousandth of the table's
ROAD, UNDER, LINE, PAINT, LIGHT = "a6b3bb", "6d7c86", "f2f2ee", "93a3ac", "bbcbd0"
CABLE, STONE, FOOT, CREAM, RED = "d5e1e6", "c9c8bf", "59636a", "ece4cf", "c2452f"
WHITE, GIRDER, PATH_ = "eef1ef", "d3dadb", "d9cfb4"

# The way from the hill to the first pier: metres past f.SHORE, and to the left of the line from there to the pier.
ASIDE = (122, -8.8), (141, -8), (177, -6), (213, -2.7), (249, -.3), (285, 1), (321, .8), (412.4, 0)
START = f.BLOCK_TOP
# The west span in the table's thousandths: its road's height at the first pier and how steeply it leaves it, as the scan
# has them, and at the island.
PIER, CLIMB, ISLAND = f.PIER_TOP * 1000, .0366, 3.8
# The east span's middle and its road's height, as in models.py.
EAST = [(-36.4, -246.94, 3.8), (-31, -241, 3.8), (-26, -236, 3.8), (-10, -223, 3.7), (-5, -220.6, 3.6), (0, -219.1, 3.5), (8, -217.5, 3.3),
        (20, -215.6, 2.9), (32, -213.6, 2.6), (44, -211.6, 2.3), (54, -210, 1.9), (61, -209, .6)]
# The same at its real size: down to the highway in Oakland, as the map has the two roads' places and the scan their heights.
LOW = [*EAST[:3], (-20, -230.8, 3.75), (-10, -223, 3.55), (-5, -220.6, 3.35), (0, -219.1, 3.1), (8, -217.5, 2.65), (20, -215.5, 1.97),
       (32, -213.3, 1.3), (40, -211.99, .88), (47, -210.94, .64), (54, -210.13, .44), (55.3, -210, .42)]
SHORE, GROUND = 55, .00028  # metres from the end to where the bridge reaches land, and that land's height


class Way:
    """A line through points of the ground plane, in metres. `at` gives a place along it and to its left."""

    def __init__(self, points, start=0.):
        p = np.asarray(points, "f8")
        self.p, self.s = p, start + np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
        d = np.gradient(p, self.s, axis=0)
        self.n = np.column_stack([-d[:, 1], d[:, 0]]) / np.hypot(*d.T)[:, None]

    def at(self, s, v=0.):
        o, n = (np.array([np.interp(s, self.s, a[:, k]) for k in (0, 1)]) for a in (self.p, self.n))
        return o + n * v


class Model:
    def __init__(self, big):
        self.big, self.p, self.c = big, [], []

    def grow(self, real, map_):
        return map_ if self.big else real

    def quad(self, a, b, c, d, color):
        self.p.append(np.array([a, b, c, a, c, d], "f8"))
        self.c.append(np.broadcast_to(paint(color), (6, 3)))

    def ring(self, a, b, color, ends=False):
        """The sides between two rings of points with their heights, seen from outside when they run counterclockwise from above."""
        for k in range(len(a)):
            m = (k + 1) % len(a)
            self.quad(a[k], a[m], b[m], b[k], color)
        if ends:
            for k in range(1, len(b) - 2 + 1, 2):
                self.quad(b[0], b[k], b[k + 1], b[(k + 2) % len(b)], ends if isinstance(ends, str) else color)

    def bar(self, a, b, thick, color, sides=4):
        """A bar between two points with their heights."""
        thick *= self.grow(1, 3)
        real = np.array([1, 1, 1 / K])
        a, b = np.asarray(a) * real, np.asarray(b) * real
        d = (b - a) / max(np.linalg.norm(b - a), 1e-9)
        u = np.cross(d, [0, 0, 1])
        u = u / np.linalg.norm(u) if np.linalg.norm(u) > .05 else np.array([1., 0, 0])
        v = np.cross(d, u)
        turns = (np.arange(sides) + .5) * 2 * math.pi / sides
        ring = [(u * math.cos(t) + v * math.sin(t)) * thick / 2 / math.cos(math.pi / sides) for t in turns]
        self.ring([(a + q) / real for q in ring], [(b + q) / real for q in ring], color)


class Span(Model):
    """Parts placed along a way."""

    def __init__(self, big, way):
        super().__init__(big)
        self.way = way

    def spot(self, s, v, z):
        return (*self.way.at(s, v), z)

    def box(self, s, v, long, wide, low, high, color, top=None, long2=None, wide2=None):
        """A block along the way. The top may be of another size, and another color."""
        def ring(l, w, z):
            o, n = self.way.at(s, v), self.way.at(s, v + 1) - self.way.at(s, v)
            d = np.array([n[1], -n[0]])
            return [(*(o + d * i * l / 2 + n * j * w / 2), z) for i, j in ((1, -1), (1, 1), (-1, 1), (-1, -1))]
        self.ring(ring(long, wide, low), ring(long2 or long, wide2 or wide, high), color, top or color)


class West(Span):
    def __init__(self, big):
        shore, pier, island = (np.array(p) * f.SCALE for p in (f.SHORE, *f.BRIDGE))
        ahead = (pier - shore) / np.linalg.norm(pier - shore)
        t = np.arange(ASIDE[0][0], ASIDE[-1][0] - 5, 11.8)
        off = np.interp(t, *zip(*ASIDE))
        off = np.r_[off[0], (off[:-2] + 2 * off[1:-1] + off[2:]) / 4, off[-1]]
        hill = shore + ahead * t[:, None] + np.array([-ahead[1], ahead[0]]) * off[:, None]
        self.long = np.linalg.norm(island - pier)
        on = (island - pier) / self.long
        straight = pier + on * np.arange(0, self.long + 130, 12)[:, None]
        super().__init__(big, Way(np.vstack([hill, straight]), -np.hypot(*np.diff(np.vstack([hill, pier]), axis=0).T).sum()))
        self.hill = self.way.s[0]

    def swell(self, s):
        """From 0 at the hill to 1 at the first pier: how much of its size on the map the bridge can take."""
        return np.clip(1 - s / self.hill, 0, 1)

    def half(self, s):
        return 10.06 + self.grow(0, 1.75 * MM - 10.06) * self.swell(s)

    def road(self, s):
        """The upper road's height."""
        if s < 0:
            end = self.grow(PIER, 3.8)
            return (START * 1000 + (end - START * 1000) * self.swell(s)) / 1000
        if self.big:
            return .0038
        s, long = min(s, self.long) / MM, self.long / MM
        return (PIER + CLIMB * s + (ISLAND - PIER - CLIMB * long) * (s / long) ** 2) / 1000

    def deep(self, s):
        """From the upper road to the truss's lower edge."""
        return 10.7 * K + self.grow(0, .0016 - 10.7 * K) * self.swell(s)

    def over(self, s, h):
        """A height above the road."""
        return self.road(s) + h * K * self.grow(1, 3.28)

    def under(self, s):
        return self.road(s) - self.deep(s)

    def cable(self, s):
        """The cables' height in metres above the road: down to it at both piers and at the middle anchorage."""
        half = self.long / 2
        t = (s % half) / half if 0 < s < self.long else 0
        if .225 <= t <= .775:
            return 4.8 + 61.6 * ((t - .5) / .275) ** 2
        rise = min(t, 1 - t) / .225
        return .9 + 65.5 * (rise - .22 * rise * (1 - rise))

    def build(self):
        block = self.hill + 34
        first = [block + (0 - block) * i / 24 for i in range(24)]
        # Panels of 9.2 m, with a pair of ropes at each.
        main = [self.long * i / 322 for i in range(323)]
        self.roads([self.hill, *first, *main, self.long + 60, self.long + 118])
        self.truss([*first, *main])
        self.hold(block)
        half = self.long / 2
        towers = [half * (j + t) for j in (0, 1) for t in (.225, .775)]
        for k in (-1, 1):
            # A strand to each side of every hanger, so that the cable is smooth over the towers.
            stops = sorted({*main, *towers})
            for a, b in zip(stops, stops[1:]):
                self.bar(self.spot(a, k * self.half(a), self.over(a, self.cable(a))),
                         self.spot(b, k * self.half(b), self.over(b, self.cable(b))), 1.2, CABLE, 6)
            for s in main[1:-1]:
                if self.cable(s) > 4 and min(abs(s - t) for t in towers) > 6:
                    self.bar(self.spot(s, k * self.half(s), self.road(s)), self.spot(s, k * self.half(s), self.over(s, self.cable(s))), .4, CABLE)
            for s in [*first, *main][3::6]:
                if min(abs(s - t) for t in towers) > 6:
                    self.lamp_post(s, k)
        for s in towers:
            self.tower(s)
        self.anchorage(half)
        for s in (0, self.long):
            self.pier(s)

    def lamp_post(self, s, k):
        v, z = self.half(s) - .6, self.road(s)
        self.bar(self.spot(s, k * v, z), self.spot(s, k * v, self.over(s, 9)), .35, LIGHT)
        self.bar(self.spot(s, k * v, self.over(s, 9)), self.spot(s, k * (v - 2.6 * self.grow(1, 3)), self.over(s, 9.6)), .3, LIGHT)

    def roads(self, stops):
        for a, b in zip(stops, stops[1:]):
            for low, thick in ((0, 1.2), (1, .8)):
                z = [(self.under(s) + .9 * K if low else self.road(s)) + .25 * K for s in (a, b)]
                w = [self.half(s) - (.7 if low else 0) for s in (a, b)]
                if low and a == self.hill:
                    continue
                p = [self.spot(a, -w[0], z[0]), self.spot(b, -w[1], z[1]), self.spot(b, w[1], z[1]), self.spot(a, w[0], z[0])]
                self.quad(*p, UNDER if low else ROAD)
                q = [(x, y, h - thick * K * self.grow(1, 2.5)) for x, y, h in p]
                self.quad(q[3], q[2], q[1], q[0], UNDER)
                # The rails, seen from both sides.
                for i, j in ((0, 1), (2, 3)):
                    up = [(*p[k][:2], p[k][2] + (0 if low else .95 * K * self.grow(1, 2.5))) for k in (i, j)]
                    self.quad(q[i], q[j], up[1], up[0], LIGHT)
                    if not low:
                        self.quad(p[j], p[i], up[0], up[1], LIGHT)
            if b > self.long + 60:
                continue
            m = (a + b) / 2
            for lane in range(-3, 5, 2):
                v = lane / 5 + -.1 / 5
                for g, h in ((a, a + (m - a) * .5), (m, m + (b - m) * .5)):
                    t = .2 * self.grow(1, 3)
                    self.quad(*(self.spot(s, v * self.half(s) + d, self.road(s) + .4 * K) for s, d in ((g, -t), (h, -t), (h, t), (g, t))), LINE)

    def truss(self, stops):
        for i, (a, b) in enumerate(zip(stops, stops[1:])):
            for k in (-1, 1):
                ha, hb = (self.spot(s, k * self.half(s), self.road(s) - .7 * K) for s in (a, b))
                la, lb = (self.spot(s, k * self.half(s), self.under(s)) for s in (a, b))
                self.bar(ha, hb, 1.1, PAINT)
                self.bar(la, lb, 1.1, PAINT)
                self.bar(*((la, hb) if i % 2 else (ha, lb)), .75, PAINT)
                self.bar(la, ha, .55, PAINT)
            # Beams under the lower road, crossed from side to side.
            self.bar(self.spot(a, -self.half(a), self.under(a)), self.spot(a, self.half(a), self.under(a)), .8, PAINT)
            k = 1 if i % 2 else -1
            self.bar(self.spot(a, -k * self.half(a), self.under(a)), self.spot(b, k * self.half(b), self.under(b)), .5, PAINT)

    def loft(self, s, k, rings, color, top=None):
        """A post through (its middle to the left, length along the way, width, height) from the ground up."""
        made = []
        for v, long, wide, z in rings:
            made.append([self.spot(s + i * long / 2, k * v + j * wide / 2, z) for i, j in ((1, -1), (1, 1), (-1, 1), (-1, -1))])
        for i, (a, b) in enumerate(zip(made, made[1:])):
            self.ring(a, b, color, (top or color) if i == len(made) - 2 else False)

    def tower(self, s):
        """Two legs that lean together, 85 feet apart at the foot and 66 at the top, with unbroken crosses between them."""
        big, wide = self.grow(1, 2.6), self.half(s)
        foot, top, low = 12 * K, self.over(s, 70), self.under(s)
        # The concrete in the water, inside its timber fender.
        across = 2 * wide + 17 * big
        self.box(s, 0, 40 * self.grow(1, 1.5), across + 8, -.0012, 5 * K, FOOT)
        self.box(s, 0, 32 * self.grow(1, 1.5), across, 0, foot - 4 * K, STONE)

        def leg(z):
            """How far out the leg stands at a height, and its share of its size at the foot."""
            t = (z - foot) / (top - foot)
            flare = max(0, 1 - t / .3) ** 2
            return wide + self.grow(1.9 * (1 - t) + 1 * flare, 0), t, flare

        def rings(long, broad, end=top):
            out = []
            for t in (0, .04, .09, .16, .3, .65, 1):
                z = foot + (end - foot) * t
                v, share, flare = leg(z)
                out.append((v, (long[0] + (long[1] - long[0]) * share + 1.6 * flare) * big, (broad[0] + (broad[1] - broad[0]) * share + .8 * flare) * big, z))
            return out
        for k in (-1, 1):
            self.box(s, k * (wide + self.grow(2.9, 0)), 13 * big, 9 * big, foot - 4 * K, foot, STONE)
            # Each leg is a cross in plan.
            self.loft(s, k, rings((8.2, 4.6), (2.6, 2)), PAINT)
            self.loft(s, k, rings((4, 2.6), (4.8, 3.66), top - .5 * K), PAINT)
            for i in range(1, 9):  # the seams between its lengths
                z = foot + (top - foot) * i / 9
                v, t, _ = leg(z)
                self.box(s, k * v, (8.5 - 3.6 * t) * big, (2.9 - .6 * t) * big, z - .5 * K, z, LIGHT)
            self.box(s, k * wide, 5.4 * big, 4.3 * big, top, top + 3.4 * K * big, CREAM, long2=4.4 * big, wide2=3.4 * big)
        self.box(s, 0, 1.2 * big, 1.2 * big, top + .5 * K * big, top + 5 * K * big, RED)

        def strut(z, tall, long):
            self.box(s, 0, long * big, 2 * leg(z)[0], z, z + tall * K * big, PAINT)
        strut(top - 2 * K * big, 2, 2.4)
        strut(top - 7 * K * big, 1.6, 2.4)
        for i in (-3, -1, 1, 3):
            self.box(s, i * wide / 4.6, 2.4 * big, 1.1 * big, top - 7 * K * big, top, PAINT)
        strut(low - 2.6 * K * big, 2.6, 2.4)
        strut(foot + .5 * K, 2.6, 3.6)
        for a, b, n in ((self.over(s, 9), top - 6.4 * K * big, 3), (foot + 3 * K * big, low - 2.4 * K * big, 2)):
            for i in range(n):
                h, g = a + (b - a) * i / n, a + (b - a) * (i + 1) / n
                for k in (-1, 1):
                    self.bar(self.spot(s, k * (leg(h)[0] - 1.2 * big), h), self.spot(s, -k * (leg(g)[0] - 1.2 * big), g), self.grow(2.1, 1.7), PAINT)
                self.box(s, 0, 2.4 * big, 4 * big, (h + g) / 2 - 2 * K * big, (h + g) / 2 + 2 * K * big, PAINT)

    def anchorage(self, s):
        """The concrete island between the two bridges: tiers with a pylon at each corner, and the cables' housings on top."""
        w, l, top = self.half(s) + self.grow(3.6, 12), self.grow(1, 1.7), self.under(s) - .5 * K
        self.box(s, 0, 72 * l, 2 * w + 15, -.0012, 6 * K, FOOT)
        tiers = (0, .27, 60, 1.03), (.27, .36, 58, 1), (.36, .91, 56, .96), (.91, 1, 53, .92)
        for a, b, long, wide in tiers:
            self.box(s, 0, (long - 1.6) * l, 2 * w * wide - 1.6, top * a, top * b, STONE, long2=(long - 2.4) * l, wide2=2 * w * wide - 2)
            for i in (-1, 1):
                for k in (-1, 1):
                    self.box(s + i * (long / 2 - 3.4) * l, k * (w * wide - 3.4), 6.8 * l, 6.8, top * a, top * b, LIGHT, long2=6.4 * l, wide2=6.4)
        for k in (-1, 1):
            v = k * (self.half(s) + .9)
            low, high = self.under(s) + 1.5 * K, self.over(s, 6.2)
            self.box(s, v, 48 * l, 2.6 * self.grow(1, 2), low, high - 1.4 * K, STONE)
            self.box(s, v, 48 * l, 2.6 * self.grow(1, 2), high - 1.4 * K, high, STONE, long2=44 * l, wide2=1.6)
            for i in (-15.5, -5.2, 5.2, 15.5):
                self.box(s + i * l, v, 2 * l, 3.4 * self.grow(1, 2), low, high + .5 * K, LIGHT)

    def pier(self, s):
        wide, top = 2 * self.half(s) + self.grow(4, 16), self.under(s) - .4 * K
        big = self.grow(1, 2.6)
        self.box(s, 0, 20 * big, wide + 5, -.0003, 3 * K, STONE)
        self.box(s, 0, 15 * big, wide, 0, top, STONE, long2=11 * big, wide2=wide * .93)
        self.box(s, 0, 13 * big, wide, top - 2.4 * K, top, LIGHT)
        for k in (-1, 1):
            self.box(s, k * (wide / 2 - 1.6 * big), 9 * big, 3.2 * big, top, self.road(s) + 1.2 * K, STONE)

    def hold(self, block):
        """Between the hill and the first pier: the concrete block, and four braced legs."""
        middle, w = (self.hill + block) / 2, 12.5
        self.box(middle, 0, block - self.hill, 2 * w, f.FLAT, self.road(middle) - .5 * K, STONE)
        for i in range(-2, 3):
            for k in (-1, 1):
                self.box(middle + i * 7, k * (w + .3), 2.4, 1, f.FLAT, self.road(middle) - 3 * K, LIGHT)
        at = [block * .56, block * .44]
        foot = f.FLAT + 1.5 * K
        feet = {(s, k): self.spot(s, k * self.half(s) * 1.16, foot) for s in at for k in (-1, 1)}
        heads = {(s, k): self.spot(s, k * self.half(s), self.under(s)) for s in at for k in (-1, 1)}
        for (s, k), p in feet.items():
            self.box(s, k * self.half(s) * 1.16, 5, 5, 0, foot + K, STONE)
            self.bar(p, heads[s, k], 1.8, PAINT)
        legs = list(feet)
        for i, j in ((0, 1), (2, 3), (0, 2), (1, 3)):
            a, b = legs[i], legs[j]
            half = {q: tuple((np.array(feet[q]) + heads[q]) / 2) for q in (a, b)}
            self.bar(half[a], half[b], 1, PAINT)
            for p, q in ((a, b), (b, a)):
                self.bar(feet[p], half[q], .8, PAINT)
                self.bar(half[p], heads[q], .8, PAINT)


class East(Span):
    """Two roads side by side: hung from one tower at the island, then on piers to Oakland."""

    def __init__(self, big):
        p = np.array(EAST if big else LOW)
        # The bends are rounded.
        s = np.r_[0, np.cumsum(np.hypot(*np.diff(p[:, :2], axis=0).T))]
        fine = np.arange(0, s[-1], .3)
        q = np.stack([np.interp(fine, s, p[:, k]) for k in range(3)], 1)
        for _ in range(40):
            q[1:-1] = (q[:-2] + 2 * q[1:-1] + q[2:]) / 4
        q = np.vstack([q, p[-1]])
        super().__init__(big, Way(q[:, :2] * MM))
        self.high, self.long = q[:, 2] / 1000, self.way.s[-1]
        tower = np.array([-24, -234.375]) * MM
        self.tower_at = float(self.way.s[np.linalg.norm(self.way.p - tower, axis=1).argmin()])

    def half(self, s):
        """Half a road's width: it loses its shoulders before it meets the highway on the ground."""
        return .93 * MM if self.big else np.interp(self.long - s, [0, 200], [9, 12.5])

    def off(self, s):
        """From the middle to each road's: they leave the tunnel side by side, and part before the cables begin."""
        t = np.clip(s / 230, 0, 1)
        close = self.half(s) + .6
        return close + (self.apart(s) - close) * t * t * (3 - 2 * t)

    def apart(self, s):
        return 1.32 * MM if self.big else np.interp(self.long - s, [0, 420, 2000], [19.7, 20.8, 23.4])

    def road(self, s):
        return float(np.interp(s, self.way.s, self.high))

    def over(self, s, h):
        return self.road(s) + h * K * self.grow(1, 2.2)

    def build(self):
        hung = self.tower_at + 19.1 * MM
        stops = np.linspace(0, self.long, 170)
        for i, (a, b) in enumerate(zip(stops, stops[1:])):
            for k in (-1, 1):
                self.deck(a, b, k)
            if i % 2 == 0:
                for k in (-1, 1):
                    s, v = a, k * (self.off(a) + self.half(a) - 1)
                    self.bar(self.spot(s, v, self.road(s)), self.spot(s, v, self.over(s, 11)), .4, WHITE)
                    self.bar(self.spot(s, v, self.over(s, 11)), self.spot(s, v - k * 3 * self.grow(1, 3), self.over(s, 11.4)), .35, WHITE)
        for s in np.arange(210, hung, 30):  # the beams that tie the two roads together
            v, z = self.off(s) - self.half(s) + 1, self.road(s)
            self.box(s, 0, 10 * self.grow(1, 1.4), 2 * v, z - 5 * K, z - .6 * K, GIRDER)
        # The way for bicycles on the south side.
        for a, b in zip(stops[8:], stops[9:]):
            e = [-(self.off(s) + self.half(s)) for s in (a, b)]
            z = [self.road(s) - .2 * K for s in (a, b)]
            p = [self.spot(a, e[0] - 5, z[0]), self.spot(b, e[1] - 5, z[1]), self.spot(b, e[1] - .4, z[1]), self.spot(a, e[0] - .4, z[0])]
            self.quad(*p, PATH_)
            q = [(x, y, h - .9 * K) for x, y, h in p]
            self.quad(q[3], q[2], q[1], q[0], GIRDER)
            self.quad(q[0], q[1], (*p[1][:2], p[1][2] + 1.2 * K), (*p[0][:2], p[0][2] + 1.2 * K), WHITE)
        self.tower(self.tower_at)
        self.cables(self.tower_at)
        s = self.tower_at - 9.67 * MM
        self.pair(s)
        real = East(False)
        for s in np.arange(hung, real.long - SHORE - 40, 158):
            self.pair(s, real.road(s) < 20 * K)

    def deck(self, a, b, k):
        """A box girder: narrower below, with a road on top."""
        def side(s):
            o, w, z = self.off(s), self.half(s), self.road(s)
            deep = self.grow(max(1.7 * K, z - GROUND if s > self.long - SHORE else 5.2 * K if z > 20 * K else 2.6 * K), 6 * K)
            at = [(-w, 0), (w, 0), (w, -1.6 * K), (.55 * w, -deep), (-.55 * w, -deep), (-w, -1.6 * K)]
            return [self.spot(s, k * o + v, z + h + .25 * K) for v, h in at]
        p, q = side(a), side(b)
        self.quad(p[0], q[0], q[1], p[1], ROAD)
        for i in range(1, 6):
            j = (i + 1) % 6
            self.quad(p[i], q[i], q[j], p[j], GIRDER)
        if b == self.long:
            self.quad(q[4], q[3], q[1], q[0], GIRDER)
        for i in (0, 1):
            up = [(*r[i][:2], r[i][2] + 1.05 * K * self.grow(1, 2)) for r in (p, q)]
            c = [p[i], q[i], up[1], up[0]]
            self.quad(*c, LIGHT)
            self.quad(*c[::-1], LIGHT)
        n = max(1, round((b - a) / 14))
        for j in range(n):
            g = a + (b - a) * j / n
            h = g + (b - a) / n * .45
            t = .2 * self.grow(1, 3)
            for lane in range(-3, 5, 2):
                v = lane / 5 * .86
                self.quad(*(self.spot(s, k * self.off(s) + v * self.half(s) + d, self.road(s) + .4 * K)
                            for s, d in ((g, -t), (h, -t), (h, t), (g, t))), LINE)

    def pair(self, s, short=False):
        big = self.grow(1, 2.2)
        for k in (-1, 1):
            v, top = k * self.off(s), self.road(s) - 4.7 * K
            if short:
                self.box(s, v, 4 * big, 14 * big, 0, top + 2.5 * K, STONE)
                continue
            self.box(s, v, 20 * big, 17 * big, -.0006, 2.6 * K + .0002, STONE)
            self.box(s, v, 6.4 * big, 8 * big, 2 * K, top - 7 * K, STONE, long2=5.4 * big, wide2=7 * big)
            self.box(s, v, 5.4 * big, 7 * big, top - 7 * K, top, STONE, long2=9 * big, wide2=1.2 * self.half(s))

    def tower(self, s):
        """Four white shafts tied together."""
        big, top = self.grow(1, 1.9), self.over(s, 112)
        self.box(s, 0, 32 * big, 26 * big, -.0012, 5 * K, STONE, long2=27 * big, wide2=22 * big)
        low, high = 5 * K, top - 5 * K
        for i in (-1, 1):
            for j in (-1, 1):
                self.box(s + i * 3.7 * big, j * 3.4 * big, 5.4 * big, 4.8 * big, low, high, WHITE, long2=3.4 * big, wide2=3 * big)
        for h in np.arange(12, 170, 7.2):
            z = low + h * K * self.grow(1, 1.45)
            if z < high - 3 * K:
                n = 1 - .3 * (z - low) / (high - low)
                self.box(s, 0, 9.6 * big * n, 2.2 * big, z, z + 2.4 * K, GIRDER)
                self.box(s, 0, 2.4 * big, 8.6 * big * n, z, z + 2.4 * K, GIRDER)
        self.box(s, 0, 12 * big, 11 * big, high, top, WHITE, long2=10.4 * big, wide2=9 * big)
        self.box(s, 0, 1.6 * big, 1.6 * big, top, top + 4 * K * big, RED)

    def cables(self, s):
        for far, n in ((-9.67 * MM, 24), (19.1 * MM, 46)):
            for k in (-1, 1):
                last = None
                for i in range(n + 1):
                    t = i / n
                    at = s + far * t
                    edge = self.off(at) + self.half(at) + .6
                    h = 1.5 + 109 * (1 - t) ** 1.75
                    p = self.spot(at, k * (3 + (edge - 3) * t ** .8), self.over(at, h))
                    if last:
                        self.bar(last, p, 1.2, CABLE, 6)
                    if 0 < i < n:
                        self.bar(p, self.spot(at, k * edge, self.road(at)), .45, CABLE)
                    last = p


class Mouths(Model):
    """The two ends of the tunnel through Yerba Buena Island, whose hill is closed."""

    def build(self):
        turn, k = math.atan2(11, 10), 1000
        for x, sign, half, rise in ((1.6, -1, 15.5, 13), (7.75, 1, 31, 19)):
            def arc(d, r, up, foot):
                """An arch over the road, from its right foot to its left."""
                n = 12
                w, h = self.grow(r[0], r[1] * MM), self.grow(up[0] * K, up[1] / k)
                ring = [(w, foot), *((w * math.cos(i * math.pi / n), h * math.sin(i * math.pi / n)) for i in range(n + 1)), (-w, foot)]
                a = (x + d * sign) * MM
                return [(-41 * MM + a * math.cos(turn) - y * math.sin(turn), -252 * MM + a * math.sin(turn) + y * math.cos(turn),
                         (ISLAND + self.grow(.12, .3)) / k + z) for y, z in ring]
            stone = (half + 4, 2.45), (rise + 4, 1.75)
            back, front = arc(-1.3, *stone, -.002), arc(.12, *stone, -.002)
            dark = arc(.14, (half, 1.9), (rise, 1.25), -.0009)
            for a, b in zip(range(len(back)), [*range(1, len(back)), 0]):
                self.quad(*((back[a], front[a], front[b], back[b])[::sign]), "c9cdc4")
            for ring, color in ((front, "c9cdc4"), (dark, "102c48")):
                for a in range(len(ring) // 2):
                    b = len(ring) - 1 - a
                    if b - a > 1:
                        self.quad(*((ring[a], ring[a + 1], ring[b - 1], ring[b])[::sign]), color)


def both(kind):
    real, large = kind(False), kind(True)
    real.build()
    large.build()
    p, q = np.concatenate(real.p), np.concatenate(large.p)
    assert p.shape == q.shape, (p.shape, q.shape)
    return p, q, np.concatenate(real.c)


def main(out):
    p, q, c = (np.concatenate(v) for v in zip(both(West), both(East), both(Mouths)))

    def table(a):
        return np.column_stack([a[:, 0] / f.SCALE, a[:, 2], -a[:, 1] / f.SCALE])
    p, q = table(p), table(q)
    t = p.reshape(-1, 3, 3) * 1e4
    n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
    size = np.linalg.norm(n, axis=1)
    keep = np.repeat(size > 1e-9, 3)
    n = np.repeat(n / np.maximum(size, 1e-12)[:, None], 3, 0)
    p, q, n, c = p[keep], q[keep], n[keep], c[keep]
    _, first, same = np.unique(np.round(np.column_stack([p * 2e7, q * 2e7, n * 100, c * 4000])).astype("i8"), axis=0,
                               return_index=True, return_inverse=True)
    arrays = [(p[first], "VEC3"), (n[first], "VEC3"), (c[first], "VEC3"), ((q - p)[first], "VEC3")]
    body, views, accessors, size = [], [], [], 0
    for a, width in [*((a.astype("f4"), w) for a, w in arrays), (same.ravel().astype("u4"), "SCALAR")]:
        views.append({"buffer": 0, "byteOffset": size, "byteLength": a.nbytes})
        more = {"min": a.min(0).tolist(), "max": a.max(0).tolist()} if width == "VEC3" else {}
        accessors.append({"bufferView": len(views) - 1, "componentType": 5126 if width == "VEC3" else 5125, "count": len(a),
                          "type": width, **more})
        body.append(a.tobytes())
        size += a.nbytes
    head = json.dumps({
        "asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": [0]}], "nodes": [{"mesh": 0, "name": "tile"}],
        "meshes": [{"primitives": [{"attributes": {"POSITION": 0, "NORMAL": 1, "COLOR_0": 2}, "indices": 4, "targets": [{"POSITION": 3}]}],
                    "weights": [0]}],
        "buffers": [{"byteLength": size}], "bufferViews": views, "accessors": accessors}).encode()
    head += b" " * (-len(head) % 4)
    (Path(out) / "bridge.glb").write_bytes(
        struct.pack("<4sII", b"glTF", 2, 28 + len(head) + size) + struct.pack("<II", len(head), 0x4E4F534A) + head
        + struct.pack("<II", size, 0x4E4942) + b"".join(body))
    print("bridge", len(p) // 3, "triangles", len(first), "points")


if __name__ == "__main__":
    main(sys.argv[1])
