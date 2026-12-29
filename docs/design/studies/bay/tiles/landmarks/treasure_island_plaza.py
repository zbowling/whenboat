"""The plaza at Treasure Island's ferry dock, between the water and the avenue: pale paving with darker bands, two lawns, planted beds
with a shade over each, a square of sand, benches and lamps. Drawn from aerial photos. Along the shore is u, southeast, and v is toward
the water."""
import math
import numpy as np, shapely as sh

PLACE = (-122.372109, 37.816679)
TURN = 0
DRAPE = True  # the ground rises toward the dock
ALONG = math.radians(-63.4)

PAVING, BAND, LAWN, EARTH, KERB, SAND = "e2ddd0", "d0cabb", "7fae63", "a7a673", "efebe1", "e6d6b0"
SHADE, POST = "4d5a56", "3d4a52"
GREENS = "7f9a5a", "94a565", "6a8a55", "b0a060"
BEDS = [(-62, -51), (-43, -33), (16.5, 26.5), (32.5, 42.5)]
LAWNS = [(-29.5, -13.5), (.5, 14)]


def at(u, v):
    c, s = math.cos(ALONG), math.sin(ALONG)
    return u * c + v * s, u * s - v * c


def quad(a, b, c, d):
    return sh.Polygon([at(a, b), at(c, b), at(c, d), at(a, d)])


SITE = [at(-66, -4.5), at(62, -4.5), at(62, 13.5), at(-66, 13.5)]


def spread(m, a, b, c, d, low, high, color, step=4.2):
    """A paved or planted area in small flat pieces, so that it follows the ground."""
    us, vs = (np.linspace(p, q, max(2, math.ceil((q - p) / step) + 1)) for p, q in ((a, c), (b, d)))
    for u0, u1 in zip(us, us[1:]):
        for v0, v1 in zip(vs, vs[1:]):
            for t in (((u0, v0), (u1, v0), (u1, v1)), ((u0, v0), (u1, v1), (u0, v1))):
                p = [(*at(*q), high) for q in t]
                turn = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0])
                m.face(p if turn > 0 else p[::-1], color)
    ring = [at(u, b) for u in us] + [at(c, v) for v in vs[1:]] + [at(u, d) for u in us[::-1][1:]] + [at(a, v) for v in vs[::-1][1:-1]]
    ring = ring if sh.Polygon(ring).exterior.is_ccw else ring[::-1]
    m.loft([(*q, low) for q in ring], [(*q, high) for q in ring], color)


def draw(m, plain):
    spread(m, -65, -4, 61, 13, -1.5, .5, PAVING)
    for a, b in LAWNS:
        spread(m, a, -1, b, 9.5, 0, .7, LAWN)
    for a, b in BEDS:
        spread(m, a, -1, b, 9.5, 0, .8, EARTH if plain else KERB)
    spread(m, 46, -3, 59.5, 11, 0, .64, SAND)
    if plain:
        return
    turn = math.degrees(ALONG)
    for u in range(-64, 46, 4):
        if not any(a - 1.5 < u < b + 1 for a, b in LAWNS + BEDS):
            spread(m, u, -3.8, u + .7, 12.6, 0, .56, BAND)
    spots = np.random.default_rng(3)
    for a, b in BEDS:
        spread(m, a + .4, -.6, b - .4, 9.1, .3, .96, EARTH)
        middle = (a + b) / 2
        for _ in range(40):
            u, v = spots.uniform(a + 1, b - 1), spots.uniform(.2, 8.3)
            if math.hypot(u - middle, v - 4.2) > 3:
                r = spots.uniform(.4, .8)
                m.dome(*at(u, v), r, .85, 1 + r * 1.2, GREENS[spots.integers(4)], 5, 1)
        spread(m, middle - 2.4, 2, middle + 2.4, 6.4, .3, 1.02, PAVING)
        for u in (-1.9, 1.9):
            for v in (2.5, 5.9):
                x, y = at(middle + u, v)
                m.rod((x, y, .6), (x, y, 3.3), .09, POST, 5)
        spread(m, middle - 2.4, 2, middle + 2.4, 6.4, 3.3, 3.5, SHADE)
        m.box(*at(middle, 4.2), 3, .6, 1, 1.45, "8b6f50", turn=turn)
    for u in (-47, -31.5, -11.5, -2, 15.2, 29.5, 44.3):
        x, y = at(u, 11)
        m.rod((x, y, .2), (x, y, 5), .09, POST, 5)
        m.dome(x, y, .28, 4.9, 5.3, "f7f2dc", 6, 2)
    for a, b in LAWNS:
        for u in (a + 3, b - 3):
            m.box(*at(u, 10.7), 2.2, .6, .5, .96, "8b6f50", turn=turn)
