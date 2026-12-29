"""The Greek Theatre in Berkeley: concrete rows in a half circle set into the hill, around a round floor and a wide stage with
a wall of Doric columns behind it."""
import math
import numpy as np

PLACE = (-122.254277, 37.873678)
TURN = 310.1
HILL = 35.7  # as far as the rows reach from the middle
A, B = -10, 190  # where they start and end, in degrees


def arc(r, a=A, b=B, n=24):
    return [(r * math.cos(math.radians(t)), r * math.sin(math.radians(t))) for t in np.linspace(a, b, n + 1)]


STAGE = [(-24, -13), (-23, -26), (23, -26), (24, -13)]
OWN_GROUND = [*arc(HILL), *STAGE]
SITE = [*arc(37.2, -11, 191), (-25, -14), (-24.2, -27.2), (24.2, -27.2), (25, -14)]

FLOOR, ROW, RISE, AISLE, STONE, PALE, SHADE, BLUE, BOARD = "cfc9bb", "d9d3c5", "b3ac9d", "efe9dc", "d6cebd", "e8e1d2", "8d877b", "4f7fa6", "a3907a"
# Heights over the ground at the street side of the stage, by the scan.
LOW, DECK, TOP, RIM = 3.4, 5.2, 17.6, 14.6


def rows(m, inner, outer, low, high, n, parts):
    """Rising rows, each a step up and a flat seat, with narrow stairs between the blocks."""
    edges = []
    for a, b in zip(np.linspace(A, B, parts + 1), np.linspace(A, B, parts + 1)[1:]):
        edges += [(a, a + 1.8, AISLE), (a + 1.8, (a + b) / 2, ROW), ((a + b) / 2, b, ROW)]
    r = np.linspace(inner, outer, n + 1)
    z = np.linspace(low, high, n + 1)

    def at(radius, t, h):
        return radius * math.cos(math.radians(t)), radius * math.sin(math.radians(t)), h
    for k in range(n):
        for a, b, color in edges:
            m.face([at(r[k], b, z[k]), at(r[k], a, z[k]), at(r[k], a, z[k + 1]), at(r[k], b, z[k + 1])], RISE if color == ROW else AISLE)
            m.face([at(r[k], a, z[k + 1]), at(r[k + 1], a, z[k + 1]), at(r[k + 1], b, z[k + 1]), at(r[k], b, z[k + 1])], color)
        for t, way in ((A, 1), (B, -1)):
            q = [at(r[k], t, -2), at(r[k + 1], t, -2), at(r[k + 1], t, z[k + 1] + .7), at(r[k], t, z[k + 1] + .7)]
            m.face(q[::way], STONE)


def draw(m, plain):
    m.prism(OWN_GROUND, -3, LOW, STONE, FLOOR)
    if not plain:
        m.prism(arc(8.6, 0, 360, 24)[:-1], LOW, LOW + .12, BLUE)
        rows(m, 10, 17.4, LOW, 5, 4, 6)
        m.prism([*arc(19.4), *arc(17.4)[::-1]], LOW, 5, FLOOR)
    rows(m, 19.4, 34.4, 5, 13.4, 3 if plain else 16, 3 if plain else 7)
    # The walk behind the last row and the wall that holds the hill back.
    m.prism([*arc(HILL), *arc(34.4)[::-1]], -2, 13.5, STONE, FLOOR)
    m.prism([*arc(HILL), *arc(HILL - .5)[::-1]], 13.5, RIM, STONE, PALE)
    # The stage, its wall and the two wings.
    m.box(0, -15.5, 40, 15, LOW, DECK, STONE, BOARD)
    m.box(0, -24, 44.6, 2.6, -3, TOP - 1.2, STONE)
    m.box(0, -24, 45.6, 3.6, TOP - 1.2, TOP, PALE)
    for side in (-1, 1):
        m.box(side * 21.2, -18.4, 2.2, 9, -3, TOP - 1.2, STONE)
        m.box(side * 21.2, -18.4, 3.2, 10, TOP - 1.2, TOP, PALE)
    if plain:
        return
    m.box(0, -22.2, 40, 1.4, TOP - 3.6, TOP - 1.2, PALE)
    for x in np.linspace(-18.6, 18.6, 12):
        m.taper(x, -22.1, .62, .5, DECK, TOP - 4.1, PALE, 10)
        m.box(x, -22.1, 1.5, 1.5, TOP - 4.1, TOP - 3.6, PALE)
    for x, wide in ((-13.5, 2.4), (0, 3.4), (13.5, 2.4)):
        m.panel((x + wide / 2, -22.7), (x - wide / 2, -22.7), DECK, DECK + 5.2, SHADE, .1)
