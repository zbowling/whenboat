"""The Palace of Fine Arts: an open rotunda of eight arches under a wide dome at the lagoon, between two curved colonnades
that carry great boxes on groups of four columns. The long hall behind them is a building of its own."""
import math
import numpy as np, shapely as sh

PLACE = (-122.4488, 37.80292)
TURN = 278.9
SITE = [(-108, 56), (-82, 56), (-82, 44), (-73, 26), (-48, 8), (-24, -2), (38, -2), (60, 9), (78, 20), (93, 42), (93, 56), (119, 56), (119, 72),
        (76, 72), (76, 50), (68, 36), (52, 21), (36, 15), (36, 46), (17, 66), (-9, 66), (-27, 47), (-27, 15), (-41, 21), (-56, 35), (-63, 50), (-63, 72), (-108, 72)]

STONE, LIGHT, SHADE, COLUMN, DOME, CEILING, PAVE = "e3c79c", "efdcb8", "c9a679", "cf9f7e", "dfb68e", "a9764f", "dccdb2"
X, Y = 4.2, 35.0  # the middle of the rotunda
# The boxes over the colonnades, from the rotunda outward.
WEST = (-24, 4.6), (-45.2, 14.9), (-62.1, 28.2), (-73.5, 47), (-72, 62.6), (-100.5, 64)
EAST = (35.4, 4.7), (56.5, 15), (73.8, 28.7), (85.5, 47.5), (84.6, 64), (111, 64.4)


def ring(r, z, n=8, start=22.5):
    return [(X + r * math.cos(math.radians(start + 360 * k / n)), Y + r * math.sin(math.radians(start + 360 * k / n)), z) for k in range(n)]


def arch(m, a, b, high, wide, crown, color, n):
    """A wall from a to b, left to right as seen, with a round arch `wide` open through its middle."""
    a, b = np.array(a[:2]), np.array(b[:2])
    long = np.linalg.norm(b - a)
    e = (b - a) / long

    def at(u, z):
        return (*(a + e * u), z)
    l, r, spring = long / 2 - wide / 2, long / 2 + wide / 2, crown - wide / 2
    m.face([at(0, -1), at(l, -1), at(l, high), at(0, high)], color)
    m.face([at(r, -1), at(long, -1), at(long, high), at(r, high)], color)
    t = np.linspace(math.pi, 0, n + 1)
    p = [(long / 2 + wide / 2 * math.cos(v), spring + wide / 2 * math.sin(v)) for v in t]
    for (u, z), (v, w) in zip(p, p[1:]):
        m.face([at(u, z), at(v, w), at(v, high), at(u, high)], color)
    return [at(l, -1), *(at(u, z) for u, z in p), at(r, -1)]


def rotunda(m, plain):
    outer, inner = ring(20.5, 0), ring(16.2, 0)
    m.prism([p[:2] for p in ring(27, 0, 8 if plain else 16)], -1, .7, PAVE)
    n = 2 if plain else 10
    for k in range(8):
        # Seen from outside, and from under the dome.
        a = arch(m, outer[k], outer[(k + 1) % 8], 26, 9.4, 20, STONE, n)
        b = a if plain else arch(m, inner[(k + 1) % 8], inner[k], 26, 9.4, 20, SHADE, n)[::-1]
        for (p, q), (r, s) in () if plain else zip(zip(a, a[1:]), zip(b, b[1:])):
            m.face([p, r, s, q], LIGHT)
        t = math.radians(22.5 + 45 * k)
        d, e = np.array([math.cos(t), math.sin(t)]), np.array([-math.sin(t), math.cos(t)])
        deg = 22.5 + 45 * k
        x, y = np.array([X, Y]) + d * 22
        if not plain:
            m.box(x, y, 5, 8.4, -1, 2.4, LIGHT, turn=deg)
        m.box(x, y, 4.6, 8, 20.4, 24.6, STONE, LIGHT, turn=deg)
        for side in (0,) if plain else (-1, 1):
            x, y = np.array([X, Y]) + d * 23 + e * side * 2.6
            m.taper(x, y, 1.05, .9, 2.4, 19, COLUMN, 4 if plain else 10)
            if not plain:
                m.taper(x, y, .95, 1.5, 19, 20.4, LIGHT, 8)
        if not plain:
            # A figure over each pier, and an urn before it.
            x, y = np.array([X, Y]) + d * 21.6
            m.taper(x, y, 1.1, .5, 28.4, 34.5, LIGHT, 6)
            x, y = np.array([X, Y]) + d * 28.4
            m.box(x, y, 2.6, 2.6, -1, 1.8, STONE, turn=deg)
            m.taper(x, y, .6, 1.5, 1.8, 3.6, LIGHT, 8)
    ceiling = ring(16.2, 25.9)
    m.face(ceiling[::-1], CEILING)
    for low, high, r0, r1, color in ((24.6, 26, 20.8, 22.6, LIGHT), (26, 28.4, 22.6, 22.6, STONE), (28.4, 38.4, 19.4, 19.4, STONE), (38.4, 39.8, 20.6, 20.6, LIGHT)):
        m.loft(ring(r0, low), ring(r1, high), color)
        m.face(ring(r1, high), LIGHT)
    if not plain:
        for k in range(8):
            a, b = (np.array(ring(19.4, 0)[j % 8][:2]) for j in (k, k + 1))
            m.panel(a + (b - a) * .14, a + (b - a) * .86, 29.8, 37.2, SHADE, .1)
            m.panel(a + (b - a) * .18, a + (b - a) * .82, 30.4, 36.6, LIGHT, .16)
    n = 12 if plain else 32
    m.taper(X, Y, 16.2, 16.2, 39.8, 41, STONE, n)
    m.dome(X, Y, 15.4, 41, 49.4, DOME, n, 3 if plain else 7)


def colonnade(m, spots, plain):
    line = sh.LineString(spots)
    if not plain:
        m.prism(line.buffer(3.4, cap_style="flat", join_style="mitre"), -1, .9, PAVE)
    beam = line.buffer(2.3, cap_style="flat", join_style="mitre")
    if not plain:
        under(m, beam, 15.2)
    m.prism(beam, 15.2, 17.4, STONE)
    if not plain:
        m.prism(line.buffer(2.9, cap_style="flat", join_style="mitre"), 17.4, 18.2, LIGHT)
    for k, (x, y) in enumerate(spots):
        a, b = np.array(spots[max(0, k - 1)]), np.array(spots[min(len(spots) - 1, k + 1)])
        turn = math.degrees(math.atan2(*(b - a)[::-1]))
        for u, v in ((-1, -1), (1, 1)) if plain else ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            c, s = math.cos(math.radians(turn)), math.sin(math.radians(turn))
            p = x + (u * c - v * s) * 2.5, y + (u * s + v * c) * 2.5
            m.taper(*p, .95, .8, .9, 14, COLUMN, 4 if plain else 8)
            if not plain:
                m.taper(*p, .85, 1.3, 14, 15.2, LIGHT, 6)
        if not plain:
            m.box(x, y, 7, 7, 15.2, 18.6, STONE, LIGHT, turn)
            under(m, sh.Polygon(m.corners(x, y, 7, 7, turn)), 15.2)
        m.box(x, y, 5.4, 5.4, 18.6, 22.6, LIGHT, SHADE, turn)
    if plain:
        return
    for a, b in zip(spots, spots[1:]):
        a, b = np.array(a), np.array(b)
        long = np.linalg.norm(b - a)
        e = (b - a) / long
        n = round((long - 8) / 5)
        for t in np.linspace(5.5, long - 5.5, n) if n > 1 else (long / 2,):
            for side in (-1, 1):
                p = a + e * t + np.array([-e[1], e[0]]) * side * 1.7
                m.taper(*p, .8, .7, .9, 14.2, COLUMN, 8)
                m.taper(*p, .72, 1.1, 14.2, 15.2, LIGHT, 6)


def under(m, area, z):
    """The lower side of something that stands on columns."""
    import mapbox_earcut
    v = np.asarray(area.exterior.coords)[:-1]
    for t in v[mapbox_earcut.triangulate_float64(v, np.array([len(v)], "u4"))].reshape(-1, 3, 2):
        a, b = t[1] - t[0], t[2] - t[0]
        t = t if a[0] * b[1] - a[1] * b[0] < 0 else t[::-1]
        m.face([(*p, z) for p in t], SHADE)


def draw(m, plain):
    rotunda(m, plain)
    colonnade(m, WEST, plain)
    colonnade(m, EAST, plain)
