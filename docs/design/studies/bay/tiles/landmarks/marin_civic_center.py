"""The Marin County Civic Center by Frank Lloyd Wright, 1962 and 1969: two long wings from hill to hill, each under two blue barrel roofs with
rounded ends, rows of arches that get smaller with every floor, the library's dome where the wings meet and a gold spire beside it. Sizes
and heights are from the laser scan and the mapped outline."""
import math
import shapely as sh
from shapely import affinity

PLACE = (-122.530316, 37.997451)
LOW = 8.3  # the scan's height of the lowest ground at the site

WALL, SLAB, TRIM = "e3cdb6", "efe0cc", "c9a24e"
ROOF, RIB, GLASS, SHADE, PAVED = "6aa3c4", "7db2cf", "19455e", "8d7f78", "d8cbb8"
# Each wing: the way it runs, its barrels (middle, half as wide, top, end), the eaves, its floors from the top, and where it starts.
HALL = dict(turn=120.1, barrels=((-17.6, 10, 35.6, 273.6), (4.5, 9.2, 35.5, 249.7)), eaves=33.6, start=20, floors=(3.9, 4, 4.2))
OFFICES = dict(turn=258.6, barrels=((-3.9, 8.7, 43.4, 147.5), (15.2, 6.4, 42.9, 143.3)), eaves=40.6, start=19, floors=(3.9, 4, 4.2))
TERRACE = [(22, 8), (27, 17), (36, 22), (39, 64), (20, 56), (0, 48), (-6, 28)]
SPIRE = (23.5, 18)


def turned(shape, turn):
    return affinity.rotate(shape, turn, origin=(0, 0))


def plan(wing, more=0.):
    """A wing's outline, whose two barrels end round."""
    parts = [sh.union(sh.box(wing["start"], y - r, end, y + r), sh.Point(end, y).buffer(r, 4)) for y, r, _, end in wing["barrels"]]
    low, high = (f(y + s * r for y, r, _, _ in wing["barrels"]) for f, s in ((min, -1), (max, 1)))
    parts.append(sh.box(wing["start"], low, min(b[3] for b in wing["barrels"]) - 4, high))
    return turned(sh.union_all(parts).buffer(more, join_style="mitre"), wing["turn"])


_SITE = sh.union_all([plan(HALL, 1), plan(OFFICES, 1), sh.Point(0, 0).buffer(25.5, 4), sh.Polygon(TERRACE)]).simplify(.5)
SITE = [(round(x, 1), round(y, 1)) for x, y in _SITE.exterior.coords[:-1]]


def roof(m, wing, plain):
    c, s = math.cos(math.radians(wing["turn"])), math.sin(math.radians(wing["turn"]))
    at = lambda x, y, z: (x * c - y * s, x * s + y * c, z - LOW)
    eaves, start = wing["eaves"], wing["start"] - 6
    steps = (0, .55, 1) if plain else (0, .3, .55, .8, 1)
    around = 4 if plain else 8
    for y, r, top, end in wing["barrels"]:
        over = r + .9
        rise = [(over * k, top - (top - eaves) * k ** 2) for k in steps]
        for (a, za), (b, zb) in zip(rise, rise[1:]):
            m.face([at(start, y - a, za), at(start, y - b, zb), at(end, y - b, zb), at(end, y - a, za)], ROOF)
            m.face([at(start, y + a, za), at(end, y + a, za), at(end, y + b, zb), at(start, y + b, zb)], ROOF)
            for k in range(around):
                t, u = (-math.pi / 2 + math.pi * n / around for n in (k, k + 1))
                p = [(a, t, za), (b, t, zb), (b, u, zb), (a, u, za)] if a else [(0, t, za), (b, t, zb), (b, u, zb)]
                m.face([at(end + d * math.cos(w), y + d * math.sin(w), z) for d, w, z in p], ROOF)
    # The flat strip between the barrels, with the glass over the mall.
    (y0, r0, _, e0), (y1, r1, _, e1) = wing["barrels"]
    a, b = y0 + r0 * .62, y1 - r1 * .62
    end = min(e0, e1)
    m.face([at(start, a, eaves + .9), at(end, a, eaves + .9), at(end, b, eaves + .9), at(start, b, eaves + .9)], RIB)
    m.face([at(start + 14, (a + b) / 2 - 1.6, eaves + 1.2), at(end - 8, (a + b) / 2 - 1.6, eaves + 1.2),
            at(end - 8, (a + b) / 2 + 1.6, eaves + 1.2), at(start + 14, (a + b) / 2 + 1.6, eaves + 1.2)], GLASS)


def wall(m, a, b, wing, plain):
    """One long side, from left to right as seen from outside: a row of arches on each floor, and the tall ones that stand in the valleys."""
    long = math.dist(a, b)
    spot = lambda d: (a[0] + (b[0] - a[0]) * d / long, a[1] + (b[1] - a[1]) * d / long)
    bays = max(1, round(long / 8))
    wide = long / bays
    top = wing["eaves"] - LOW - 1
    for n, tall in enumerate(wing["floors"]):
        low = top - tall
        if plain:
            m.panel(a, b, low + .7, top - .9, GLASS, .3)
        else:
            many = bays * (2 if n == 0 else 1)
            step = long / many
            for k in range(many):
                side = step * (.2 if n == 0 else .11)
                m.panel(spot(k * step + side), spot((k + 1) * step - side), low + (1.1 if n == 0 else .5), top - .55, GLASS, .2, arch=1.2 if n == 0 else 1.7)
        top = low
    # Where a hill is as high as these, its ground covers them.
    if plain:
        m.panel(a, b, 0, top - 1.6, SHADE, .3)
    else:
        for k in range(bays):
            m.panel(spot(k * wide + .8), spot((k + 1) * wide - .8), -1, top - .7, SHADE, .2, arch=3)


def build(m, wing, plain):
    body = plan(wing, -1.2)
    m.prism(body, -4, wing["eaves"] - LOW, WALL)
    roof(m, wing, plain)
    edge = plan(wing, .9).simplify(.05)
    m.prism(edge, wing["eaves"] - LOW - .9, wing["eaves"] - LOW - .05, SLAB)
    if not plain:
        m.prism(plan(wing, 1.1), wing["eaves"] - LOW - .55, wing["eaves"] - LOW - .2, TRIM)
        top = wing["eaves"] - LOW - 1
        for tall in wing["floors"]:
            top -= tall
            m.prism(plan(wing, .2), top - .35, top + .25, SLAB)
    c, s = math.cos(math.radians(wing["turn"])), math.sin(math.radians(wing["turn"]))
    at = lambda x, y: (x * c - y * s, x * s + y * c)
    (y0, r0, _, e0), (y1, r1, _, e1) = wing["barrels"]
    low, high = y0 - r0 + 1.2, y1 + r1 - 1.2
    wall(m, at(wing["start"] + 4, low), at(e0, low), wing, plain)
    wall(m, at(e1, high), at(wing["start"] + 4, high), wing, plain)


def draw(m, plain):
    m.prism(TERRACE, -4, 30.9 - LOW, WALL, PAVED)
    build(m, HALL, plain)
    build(m, OFFICES, plain)
    # The library: a round wall with arches under a low dome.
    n = 16 if plain else 32
    m.taper(0, 0, 23.4, 23.4, -4, 35.4 - LOW, WALL, n)
    rings = [m.ring(0, 0, r, z - LOW, n) for r, z in ((25, 35), (21, 38.4), (15, 42.3), (8, 44.8), (1e-6, 45.6))]
    m.loft(m.ring(0, 0, 25, 34.2 - LOW, n), rings[0], SLAB)
    for a, b in zip(rings, rings[1:]):
        m.loft(a, b, ROOF)
    if not plain:
        m.loft(m.ring(0, 0, 25.2, 34.5 - LOW, n), m.ring(0, 0, 25.2, 34.8 - LOW, n), TRIM)
        for k in range(32):
            a, b = ((23.35 * math.cos(t), 23.35 * math.sin(t)) for t in (2 * math.pi * (k + .2) / 32, 2 * math.pi * (k + .8) / 32))
            m.panel(a, b, 30.4 - LOW, 33.9 - LOW, GLASS, .2, arch=1.3)
    # The spire, a mast in steps of blue and gold.
    x, y = SPIRE
    m.taper(x, y, 3, 2.2, 30 - LOW, 34 - LOW, SLAB, 3, 30)
    m.taper(x, y, 2, 1.1, 34 - LOW, 50 - LOW, TRIM, 3, 30)
    m.taper(x, y, 1.1, .12, 50 - LOW, 68.5 - LOW, TRIM, 3, 30)
