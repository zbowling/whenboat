"""The Hunters Point crane: a long steel frame high over the pier, reaching out past both its sides on four towers, with
a second frame standing on it that is 137 m tall."""
import numpy as np

PLACE = (-122.361230, 37.719968)
TURN = 54
SITE = [(-117, -34.5), (112, -34.5), (112, 19.5), (-117, 19.5)]

STEEL, SHADE, FOOT = "c3c5bd", "a2a9a7", "c9c4b8"
WEST, EAST, SOUTH, NORTH = -112, 107, -29, 14  # the middles of the frame's four girders
LOW, HIGH, WIDE = 51.5, 59.5, 5.6
TOWERS, PIER = (-66, 47), 3.5
UPPER = -73.5  # where the second frame stands
TOP = 135


def girder(m, a, b, plain, low=LOW, high=HIGH, wide=WIDE, step=8.5):
    """A box of steel lattice between two points of the ground plan."""
    a, b = np.array(a, "f8"), np.array(b, "f8")
    long = np.linalg.norm(b - a)
    e = (b - a) / long
    side = np.array([-e[1], e[0]]) * wide / 2
    for s in (-1, 1):
        for z in (low, high):
            m.rod((*(a + side * s), z), (*(b + side * s), z), .75 if plain else .5, STEEL, 3 if plain else 4)
        n = round(long / (step * (3 if plain else 1)))
        for k in range(n):
            p, q = (a + e * long * t / n + side * s for t in (k, k + 1))
            up = k % 2
            m.rod((*p, high if up else low), (*q, low if up else high), .5 if plain else .3, SHADE, 3)
    if not plain:
        n = round(long / step)
        for k in range(n + 1):
            p = a + e * long * k / n
            m.rod((*(p - side), high), (*(p + side), high), .3, STEEL, 3)


def tower(m, x, y, plain):
    legs = [(x + u * 5.5, y + v * 3, x + u * 3.4, y + v * 2.6) for u, v in ((-1, -1), (1, -1), (1, 1), (-1, 1))]

    def at(k, t):
        a, b, c, d = legs[k % 4]
        return a + (c - a) * t, b + (d - b) * t, PIER + (LOW - PIER) * t
    for k in range(4):
        m.rod(at(k, 0), at(k, 1), .75, STEEL, 3 if plain else 4)
        if plain:
            continue
        for t in range(4):
            m.rod(at(k, t / 4), at(k + 1, (t + 1) / 4), .32, SHADE, 3)
            m.rod(at(k, (t + 1) / 4), at(k + 1, (t + 1) / 4), .32, SHADE, 3)
    m.box(x, y, 14, 8.5, .5, PIER + 1.2, FOOT)


def draw(m, plain):
    for y in (SOUTH, NORTH):
        girder(m, (WEST - 2.8, y), (EAST + 2.8, y), plain)
        for x in TOWERS:
            tower(m, x, y, plain)
    for x in (WEST, EAST):
        girder(m, (x, SOUTH), (x, NORTH), plain)
    # The second frame leans its two legs in toward a shorter beam at the top.
    middle = (SOUTH + NORTH) / 2
    for x in (UPPER - 2.4, UPPER + 2.4):
        for y, end in ((SOUTH, middle - 10), (NORTH, middle + 10)):
            m.rod((x, y, HIGH), (x, end, TOP), .9, STEEL, 3 if plain else 4)
        for z in (TOP, TOP - 6):
            t = (z - HIGH) / (TOP - HIGH)
            m.rod((x, SOUTH + (middle - 10 - SOUTH) * t, z), (x, NORTH + (middle + 10 - NORTH) * t, z), .7, STEEL, 3 if plain else 4)
    if not plain:
        for y, end in ((SOUTH, middle - 10), (NORTH, middle + 10)):
            for k in range(10):
                a, b = k / 10, (k + 1) / 10
                s = 2.4 if k % 2 else -2.4
                m.rod((UPPER + s, y + (end - y) * a, HIGH + (TOP - HIGH) * a), (UPPER - s, y + (end - y) * b, HIGH + (TOP - HIGH) * b), .32, SHADE, 3)
