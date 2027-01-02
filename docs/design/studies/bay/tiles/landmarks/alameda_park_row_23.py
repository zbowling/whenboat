"""Alameda Marketplace: the long, low brick market hall on the corner of Park Street.

What it is known by: deep round arches in red brick, eight on the front and seven on the side; a round cream vent over each one; green
awnings across the arches, one of them white; the cream "marketplace" sign by the corner; and the tall narrow banners on the side.
The front is at -y and the side street at -x. No photo shows the right end or the back, so they are plain."""
import math

from landmarks.kit import Wall

PLACE = (-122.239448, 37.767734)
TURN = 236.6
SITE = [(-24.4, -20.9), (-24.3, 20.8), (24.4, 20.9), (24.1, -20.9)]
MACHINES = [(18.1, 5.3, 1.4, 1.0, 8.1, 8.9), (18.2, 3.3, 1.1, 0.8, 8.1, 8.9), (8.0, 11.9, 2.8, 7.2, 8.1, 9.0), (2.2, 11.9, 3.3, 7.2, 8.1, 9.0), (10.3, -1.4, 0.8, 1.1, 8.1, 9.0), (10.4, -3.4, 1.1, 1.1, 8.1, 9.0), (16.0, -14.7, 1.1, 1.5, 8.1, 9.3), (-7.7, 12.0, 4.4, 7.2, 8.1, 9.0), (2.2, -8.4, 1.4, 1.5, 8.1, 9.8), (-13.9, 11.9, 2.9, 7.2, 8.1, 9.0), (5.3, -14.8, 0.8, 1.1, 8.1, 9.0), (-8.4, 1.2, 2.8, 5.4, 8.1, 9.0), (-11.2, 0.0, 0.8, 1.8, 8.1, 8.8), (-14.1, 1.3, 3.1, 5.4, 8.1, 9.1), (-15.2, 5.6, 1.1, 1.0, 8.1, 8.8), (-19.8, 11.3, 1.5, 3.2, 8.1, 9.7), (-19.7, -4.2, 1.1, 1.4, 8.1, 9.8), (-16.5, -12.4, 1.4, 2.1, 8.1, 9.2)]

BRICK, SHADE, FILL, COPING = "95564b", "693e35", "955b50", "7f4b40"
ROOF, CREAM, VENT, BARS, GLASS = "b5b5b5", "efe3c8", "a9aca0", "99866c", "19394e"
GREEN, WHITE, DOOR = "3a634e", "e8e3d6", "6f4a42"

W, E, S, N = -22.9, 22.8, -19.4, 19.3
TOP, FLAT, EDGE = 8.9, 8.15, 6.4  # the parapet on the streets, the roof, and its low edge at the right and the back
DEEP, R, SPRING = .6, 2, 3.65  # how far the glass stands back, and the arches

# Each bay: what fills its arch, and its awning.
FRONT = [("window", GREEN), ("door", GREEN), ("door", GREEN), ("window", GREEN), ("window", WHITE), ("door", GREEN), ("door", GREEN), ("door", GREEN)]
SIDE = [("entry", GREEN), ("entry", GREEN), ("gate", None), ("gate", None), ("grille", None), ("window", GREEN), ("window", GREEN)]  # from the back to the corner


def disc(m, w, x, z, r, out, color, n):
    m.face([w.at(x + r * math.cos(2 * math.pi * k / n), z + r * math.sin(2 * math.pi * k / n), out) for k in range(n)], color)


def opening(m, w, x0, x1, c, base):
    """One bay of the brick front with a round arch cut through it, and the sides of the cut."""
    face = lambda p, color: m.face([w.at(*q) for q in p], color)
    for a, b in ((x0, c - R), (c + R, x1)):
        face([(a, -1, 0), (b, -1, 0), (b, TOP, 0), (a, TOP, 0)], BRICK)
    face([(c - R, -1, 0), (c + R, -1, 0), (c + R, base, 0), (c - R, base, 0)], BRICK)
    face([(c - R, base, 0), (c + R, base, 0), (c + R, base, -DEEP), (c - R, base, -DEEP)], SHADE)
    face([(c - R, base, 0), (c - R, base, -DEEP), (c - R, SPRING, -DEEP), (c - R, SPRING, 0)], SHADE)
    face([(c + R, base, -DEEP), (c + R, base, 0), (c + R, SPRING, 0), (c + R, SPRING, -DEEP)], SHADE)
    n = 10
    arc = [(c - R * math.cos(math.pi * k / n), SPRING + R * math.sin(math.pi * k / n)) for k in range(n + 1)]
    for (xa, za), (xb, zb) in zip(arc, arc[1:]):
        face([(xa, za, 0), (xb, zb, 0), (xb, TOP, 0), (xa, TOP, 0)], BRICK)
        face([(xa, za, -DEEP), (xb, zb, -DEEP), (xb, zb, 0), (xa, za, 0)], SHADE)


def filling(w, c, kind, base):
    """What stands in the arch: glass with its bars, or brick with a gate or a barred window."""
    glass, bars = .18 - DEEP, .18
    if kind in ("window", "door"):
        w.flat(c - R, c + R, base, SPRING + R, GLASS, out=glass, arch=R)
        for u in (-1, 0, 1):
            w.flat(c + u - .07, c + u + .07, SPRING, SPRING + math.sqrt(R * R - u * u) - .03, BARS, out=bars)
        w.flat(c - 1.72, c + 1.72, SPRING + .9, SPRING + 1.04, BARS, out=bars)
        w.flat(c - R, c + R, 2.6, 2.75, BARS, out=bars)
        for u in (-.9, .9) if kind == "door" else (0,):
            w.flat(c + u - .08, c + u + .08, base, 2.6, BARS, out=bars)
        return
    w.flat(c - R, c + R, base, SPRING + R, FILL, out=glass, arch=R)
    if kind == "entry":
        w.flat(c - 1.5, c + 1.5, base, 2.9, GLASS, out=bars)
    elif kind == "gate":
        w.flat(c - 1.1, c + 1.3, base, 3.3, DOOR, out=bars)
    else:
        w.flat(c - 1.1, c + 1.3, 2, 3.4, DOOR, out=bars)


def rib(m, w, x0, x1, z0, z1, out, color):
    """A strip standing out from the wall, without a back, since backs in one plane would flicker."""
    ring = lambda z: [w.at(x0, z, 0), w.at(x0, z, out), w.at(x1, z, out), w.at(x1, z, 0)]
    low, high = ring(z0), ring(z1)
    for k in range(3):
        m.face([low[k], low[k + 1], high[k + 1], high[k]], color)
    m.face(high, color)
    m.face(low[::-1], color)


def street(m, w, centers, bays, plain):
    edges = [0] + [(a + b) / 2 for a, b in zip(centers, centers[1:])] + [w.long]
    for (kind, awning), c, x0, x1 in zip(bays, centers, edges, edges[1:]):
        if plain:
            w.flat(x0, x1, -1, TOP, BRICK, out=0)
            w.flat(c - R, c + R, .4, SPRING + R, GLASS if kind in ("window", "door") else SHADE, arch=R)
            disc(m, w, c, 6.77, .5, .15, CREAM, 6)
        else:
            base = {"window": .6, "grille": .6}.get(kind, .1)
            opening(m, w, x0, x1, c, base)
            filling(w, c, kind, base)
            disc(m, w, c, 6.77, .54, .15, CREAM, 14)
            disc(m, w, c, 6.77, .32, .3, VENT, 10)
        if awning:
            if not plain:
                w.flat(c - R - .1, c + R + .1, 2.58, 2.81, awning, out=1.1)
            w.tiles({"out": 1.1, "color": awning}, c - R - .1, c + R + .1, 2.8, 3.75, plain)
    if plain:
        return
    for x in edges[1:-1]:
        rib(m, w, x - .42, x + .42, -1, TOP - .2, .2, BRICK)
    rib(m, w, 0, w.long, 7.5, 7.68, .35, COPING)
    rib(m, w, 0, w.long, TOP - .2, TOP + .05, .35, COPING)
    for c in centers:  # the lamps that light the brick
        rib(m, w, c + .6, c + .95, TOP + .05, TOP + .25, .8, "5f5a55")


LETTERS = {  # strokes between the points of a grid three wide and three tall, numbered from the lower left
    "M": "06 28 64 48", "A": "06 28 68 35", "R": "06 68 85 35 42", "K": "06 38 32", "E": "06 68 34 02", "T": "17 68", "P": "06 68 85 35", "L": "06 02",
    "C": "06 68 02"}


def letters(m, w, text, x, z, step):
    """Block letters with strokes 22 cm wide. On this slanted street thinner ones lose their upright strokes."""
    wide, high, half = step * .56, .7, .11
    for i, c in enumerate(text):
        for s in LETTERS[c].split():
            a, b, d, e = (v / 2 for k in s for v in (int(k) % 3, int(k) // 3))
            p, q = (x + i * step + a * wide, z + b * high), (x + i * step + d * wide, z + e * high)
            n = math.dist(p, q)
            u, v = (q[0] - p[0]) / n * half, (q[1] - p[1]) / n * half
            m.face([w.at(r[0] + k * u - j * v, r[1] + k * v + j * u, .52) for r, k, j in ((p, -1, -1), (q, 1, -1), (q, 1, 1), (p, -1, 1))], CREAM)


def draw(m, plain):
    # The hall behind its two brick fronts. The roof falls to a low edge at the right and the back, as in the scan.
    w, s, a, b = W + DEEP, S + DEEP, E - 2.6, N - 2.3
    m.loft([(w, s, -1), (E, s, -1), (E, N, -1), (w, N, -1)], [(w, s, EDGE), (E, s, EDGE), (E, N, EDGE), (w, N, EDGE)], BRICK)
    m.face([(w, s, FLAT), (a, s, FLAT), (a, b, FLAT), (w, b, FLAT)], ROOF)
    m.face([(a, s, FLAT), (E, s, EDGE), (E, N, EDGE), (a, b, FLAT)], ROOF)
    m.face([(a, b, FLAT), (E, N, EDGE), (w, N, EDGE), (w, b, FLAT)], ROOF)

    # The parapet's top, its inner side and its two ends.
    m.face([(W, S, TOP), (E, S, TOP), (E, s, TOP), (w, s, TOP)], COPING)
    m.face([(W, S, TOP), (w, s, TOP), (w, N, TOP), (W, N, TOP)], COPING)
    m.face([(E, s, EDGE), (w, s, EDGE), (w, s, TOP), (E, s, TOP)], SHADE)
    m.face([(w, s, EDGE), (w, N, EDGE), (w, N, TOP), (w, s, TOP)], SHADE)
    m.face([(E, S, -1), (E, s, -1), (E, s, TOP), (E, S, TOP)], BRICK)
    m.face([(w, N, -1), (W, N, -1), (W, N, TOP), (w, N, TOP)], BRICK)

    front, side = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S))
    street(m, front, [3.6 + 5.47 * k for k in range(8)], FRONT, plain)
    street(m, side, [3.6 + 5.34 * k for k in range(7)], SIDE, plain)

    # The sign, in capitals where the real one is in small letters.
    if plain:
        front.flat(3, 10.3, 7.8, 8.5, CREAM)
    else:
        letters(m, front, "MARKETPLACE", 2.55, 7.82, .8)

    for y in (-18.85, -8.1):  # the banners, square to the wall
        x0, x1 = W - 1.2, W - .36
        for low, high, color in ((5.5, 6.7, "c9cdc6"), (6.7, 8.65, "93b596")):
            m.box((x0 + x1) / 2, y, x1 - x0, .16, low, high, color)
