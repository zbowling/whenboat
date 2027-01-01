"""Veterans Memorial Building: a taller middle with three round-headed bays between fluted ochre pillars, red discs over the porch, its
name over the arches and a low tile roof; a wide flight of brick steps between tan walls; and cream two-storey wings with a tan foot, a
tan band at the top and one window to a bay. The front is on Central Avenue, at -y."""
import math

from landmarks.kit import Wall

PLACE = (-122.246493, 37.766191)
TURN = 331.8
SITE = [(23.5, -2.5), (23.5, -12.9), (17.0, -12.9), (17.0, -16.7), (1.1, -16.7), (1.1, -21.8), (-18.5, -21.8), (-18.5, -16.7), (-23.5, -16.7), (-23.5, -2.5), (-18.1, -2.5), (-18.1, 18.7), (1.1, 18.7), (1.1, 5.9), (2.9, 5.9), (2.9, 18.7), (21.6, 18.7), (21.6, -2.5)]
MACHINES = [(3.0, -11.6, 3.6, 2.4, 13.2, 14.9), (-19.0, -12.4, 1.2, 2.2, 13.2, 14.4), (5.2, 0.3, 0.7, 2.0, 9.0, 9.7), (-10.7, -4.9, 1.6, 0.7, 13.2, 13.9)]
OUTLINE = [(20.1, -5.3), (20.1, 17.2), (4.4, 17.2), (4.4, 4.4), (-0.4, 4.4), (-0.4, 17.2), (-16.6, 17.2), (-16.6, -3.9), (-22.0, -4.0), (-22.0, -15.2), (-17.0, -15.2), (-17.0, -17.2), (-0.3, -17.2), (-0.3, -15.2), (15.5, -15.2), (15.5, -11.4), (22.0, -11.4), (22.0, -5.3)]

WALL, TRIM, SHADE = "e6dcc8", "f0e8d8", "d3c8b2"
TAN, BAND, OCHRE, FLUTE = "cba374", "c0904f", "bd8d4f", "a5773d"
RED, BRICK, TREAD, TILE = "b2553f", "8f4b43", "a9665a", "c48a63"
FRAME, GLASS, DOOR, ROOF = "6b5046", "19455e", "5a4238", "dfdfdf"

W, E, FRONT = -22, 15.5, -15.2  # the two-storey front
L, R, FLANK = -17, -.3, -16.7  # the part of it that stands forward
A, B, MID = -14.3, -2.9, -17.3  # the taller middle
GROUND, FOOT, LANDING, FLOOR = 1.6, 2.75, 2.95, 3.4
BEAM, TOP, EAVES, RIDGE = 6.9, 13.2, 14.7, 16.7
PILLARS = ((-13.5, .8), (-10.25, 1.1), (-6.95, 1.1), (-3.7, .8))
BAYS = (-11.9, -8.6, -5.3)


def window(m, w, x, wide, low, high, plain, lintel=False):
    """Brown sashes, two or three panes across."""
    if plain:
        m.panel(w.at(x - wide / 2, 0, 0)[:2], w.at(x + wide / 2, 0, 0)[:2], low, high, GLASS, .15)
        return
    w.flat(x - wide / 2 - .1, x + wide / 2 + .1, low - .1, high + .1, FRAME, out=.15)
    w.flat(x - wide / 2 + .08, x + wide / 2 - .08, low + .08, high - .08, GLASS, out=.3)
    w.flat(x - wide / 2, x + wide / 2, (low + high) / 2 - .08, (low + high) / 2 + .08, FRAME, out=.45)
    w.block(x - wide / 2 - .2, x + wide / 2 + .2, low - .3, low - .1, .25, TRIM)
    if lintel:
        w.block(x - wide / 2 - .2, x + wide / 2 + .2, high + .1, high + .38, .25, BAND)


def disc(m, w, x, z, r, out, n=10):
    m.face([w.at(x + r * math.cos(2 * math.pi * k / n), z + r * math.sin(2 * math.pi * k / n), out) for k in range(n)], RED)


def bands(w, top, plain):
    """The tan foot, the ledge over it, the course between the floors and the tan band under the top."""
    w.flat(0, w.long, -.5, FOOT, TAN, out=.15)
    w.flat(0, w.long, top - .75, top - .25, BAND, out=.15)
    if not plain:
        w.block(0, w.long, 4, 4.18, .2, TRIM)
        w.block(0, w.long, 8.5, 8.68, .2, TRIM)
        w.block(0, w.long, top - 1.85, top - 1.7, .2, TRIM)
        w.block(0, w.long, top - .25, top + .05, .25, TRIM)


def bay(m, w, x, plain):
    """One bay of a wing: cellar windows, a tall window under a blind arch, a smaller one over it, and a red tile under the band."""
    window(m, w, x, 1.55, 4.5, 6.85, plain, True)
    window(m, w, x, 1.05, 9, 10.8, plain)
    if plain:
        return
    n = 8
    for k in range(n):  # the line of the arch
        p = [(x + r * math.cos(math.pi * (k + e) / n), 7.3 + r * math.sin(math.pi * (k + e) / n)) for r, e in ((.95, 0), (.95, 1), (.79, 1), (.79, 0))]
        m.face([w.at(*q, .15) for q in p], SHADE)
    for s in (-.55, .55):
        w.flat(x + s - .38, x + s + .38, 1.85, 2.5, GLASS, out=.3)
    w.flat(x - .25, x + .25, 11.75, 12.25, RED, out=.15)


def flank(m, x0, x1, x, plain):
    """The narrow part beside the middle, with one slim window to a floor."""
    m.box((x0 + x1) / 2, (FLANK - 5) / 2, x1 - x0, -5 - FLANK, -1, TOP + .5, WALL, ROOF)
    w = Wall(m, (x0, FLANK), (x1, FLANK))
    w.flat(0, w.long, TOP - .35, TOP + .25, BAND, out=.15)
    if not plain:
        w.block(0, w.long, TOP + .25, TOP + .55, .25, OCHRE)
        w.block(0, w.long, 4, 4.18, .2, TRIM)
    window(m, w, x - x0, .95, 4.5, 7.15, plain, True)
    window(m, w, x - x0, .95, 8.9, 11, plain)


def steps(m, plain):
    """Brick steps that widen toward the street, between tan walls."""
    n, low, high = (3 if plain else 9), -21, -18.2
    half = lambda y: 5.1 + 1.4 * (high - y) / (high - low)
    mid = (A + B) / 2
    for k in range(n):
        y0, y1 = low + (high - low) * k / n, low + (high - low) * (k + 1) / n
        z = GROUND + (LANDING - GROUND) * (k + 1) / n
        a = half(y0)
        m.prism([(mid - a, y0), (mid + a, y0), (mid + a, y1), (mid - a, y1)], -1, z, BRICK, TREAD)
    m.prism([(mid - 5.1, high), (mid + 5.1, high), (mid + 5.1, MID + .3), (mid - 5.1, MID + .3)], -1, LANDING, BRICK, TREAD)
    m.box(mid, MID + 1.1, 10, 1.8, -1, LANDING, BRICK, TREAD)
    y = -20.4
    m.prism([(L - .2, y), (mid - half(y), y), (mid - 5.1, high), (mid - 5.1, FLANK + .3), (L - .2, FLANK + .3)], -1, 3.1, TAN, TRIM)
    m.prism([(mid + half(y), y), (R + .2, y), (R + .2, FLANK + .3), (mid + 5.1, FLANK + .3), (mid + 5.1, high)], -1, 3.1, TAN, TRIM)


def middle(m, plain):
    """The porch, the three arched bays between pillars, the name and the tile roof."""
    back = MID + 1.8
    m.prism([(A, back), (B, back), (B, -7), (A, -7)], -1, BEAM, WALL)
    m.prism([(A, MID), (B, MID), (B, -7), (A, -7)], BEAM, EAVES, WALL, ROOF)
    m.face([(A, back, BEAM), (B, back, BEAM), (B, MID, BEAM), (A, MID, BEAM)], SHADE)
    for x0, x1 in ((A, PILLARS[0][0] + .2), (PILLARS[3][0] - .2, B)):
        m.box((x0 + x1) / 2, MID + .9, x1 - x0, 1.8, -1, BEAM, WALL)
    for x, wide in PILLARS:
        m.box(x, MID + .1, wide, .9, 3.3, 10.2, OCHRE)
        m.box(x, MID + .1, wide + .1, 1, LANDING - .1, 3.3, TRIM)
        m.box(x, MID + .1, wide + .16, 1.1, 10.2, 11, BAND)
        if not plain:
            n = 4 if wide > 1 else 3
            for k in range(n):  # fluting
                u = x + wide * ((k + .5) / n - .5)
                m.panel((u - .07, MID - .35), (u + .07, MID - .35), 3.5, 10, FLUTE, .15)
            m.panel((x - wide / 2, MID - .45), (x + wide / 2, MID - .45), 10.45, 10.75, FLUTE, .15)
    w, porch = Wall(m, (A, MID), (B, MID)), Wall(m, (A, back), (B, back))
    for c in BAYS:
        x = c - A
        if plain:
            w.flat(x - .9, x + .9, 8.9, 10.9, GLASS, out=.15)
            w.flat(x - 1.05, x + 1.05, 11, 12.4, SHADE, out=.15, arch=1.05)
            porch.flat(x - .85, x + .85, FLOOR, 6.3, DOOR, out=.15)
            disc(m, w, x, 7.9, .42, .15, 6)
            continue
        # The blind arch and its ribs.
        w.flat(x - 1.15, x + 1.15, 11, 12.6, TRIM, out=.15, arch=1.15)
        w.flat(x - .98, x + .98, 11, 12.43, SHADE, out=.3, arch=.98)
        for k in range(5):
            u = .36 * (k - 2)
            w.flat(x + u - .08, x + u + .08, 11.05, 11.4 + math.sqrt(.9 - u * u) - .05, TRIM, out=.45)
        for s in (-.55, .55):
            window(m, w, x + s, .8, 9, 10.85, plain)
        # The panel with its disc, and the porch's brackets.
        w.flat(x - .98, x + .98, 7.2, 8.55, TRIM, out=.15)
        w.flat(x - .85, x + .85, 7.33, 8.42, WALL, out=.3)
        disc(m, w, x, 7.88, .4, .45)
        for s in (-.95, .95):
            m.box(c + s, MID + .3, .3, .6, BEAM - .45, BEAM + .05, TRIM)
        # The door, up three more steps.
        for k in range(3):
            m.box(c, back - .55 + .25 * k, 2.2, .5, LANDING - .1, LANDING + .15 * (k + 1), BRICK, TREAD)
        porch.flat(x - 1, x + 1, FLOOR, 6.35, TAN, out=.15)
        porch.flat(x - .8, x + .8, FLOOR, 6.2, DOOR, out=.3)
        for s in (-.38, .38):
            porch.flat(x + s - .25, x + s + .25, 4.3, 5.9, "19394e", out=.45)
        porch.flat(x - .45, x + .45, 6.45, 6.8, RED, out=.15)
    if not plain:
        w.words("VETERANS MEMORIAL", lambda x, z: w.at(x + .35, z + 12.82, .15), w.long - .7, .9, FLUTE)
    m.box((A + B) / 2, (MID - 7) / 2, B - A + .5, -7 - MID + .5, EAVES - .45, EAVES, BAND)
    m.hip((A + B) / 2, (MID - 7) / 2, B - A, -7 - MID, EAVES, RIDGE, TILE, .6)


def draw(m, plain):
    # The front range, the hall behind its left half, the lower hall behind its right half, and what joins them.
    m.prism([(W, FRONT), (E, FRONT), (E, -5.3), (-.4, -5.3), (-.4, -4), (W, -4)], -1, TOP, WALL, ROOF)
    m.prism([(-16.6, -5), (-.4, -5), (-.4, 17.2), (-16.6, 17.2)], -1, 12.4, WALL, ROOF)
    m.prism([(-.4, -5.4), (4.4, -5.4), (4.4, -1), (-.4, -1)], -1, 12.5, WALL, ROOF)
    m.prism([(-.4, -1.1), (4.5, -1.1), (4.5, 4.4), (-.4, 4.4)], -1, 9, WALL, ROOF)
    m.prism([(4.4, -5.4), (20.1, -5.4), (20.1, 17.2), (4.4, 17.2)], -1, 9, WALL, ROOF)
    # The left hall's roof is a flat vault.
    n, half = (4 if plain else 8), 8.1
    curve = [(-8.5 - half + 2 * half * k / n, 12.4 + .9 * (1 - (2 * k / n - 1) ** 2)) for k in range(n + 1)]
    for (x0, z0), (x1, z1) in zip(curve, curve[1:]):
        m.face([(x0, -4, z0), (x1, -4, z1), (x1, 17.2, z1), (x0, 17.2, z0)], ROOF)
    m.face([(x, 17.2, z) for x, z in curve], WALL)
    # The one-storey end at the right, with its own door.
    m.prism([(15.4, -11.4), (22, -11.4), (22, -5.3), (15.4, -5.3)], -1, 7.4, WALL, ROOF)

    left, right = Wall(m, (W, FRONT), (L, FRONT)), Wall(m, (R, FRONT), (E, FRONT))
    for w in (left, right, Wall(m, (E, FRONT), (E, -11.4)), Wall(m, (W, -4), (W, FRONT))):  # no photo shows windows on the ends
        bands(w, TOP, plain)
    bay(m, left, -19.35 - W, plain)
    for x in (1.95, 5.5, 9.1, 12.6):
        bay(m, right, x - R, plain)
    flank(m, L, A + .1, -15.6, plain)
    flank(m, B - .1, R, -1.75, plain)
    middle(m, plain)
    steps(m, plain)

    end = Wall(m, (E, -11.4), (22, -11.4))
    end.flat(0, 4.4, -.5, 2.9, TAN, out=.15)
    window(m, end, 1.7, 1, 3.8, 5.9, plain)
    window(m, end, 3.6, 1, 3.8, 5.9, plain)
    end.flat(4.9, 6, 1.6, 3.9, DOOR, out=.15)
    disc(m, end, 5.45, 5.3, .42, .15, 6 if plain else 10)
    if not plain:
        end.flat(5.1, 5.8, 2.5, 3.6, "19394e", out=.3)
        end.block(4.6, 6.3, 4.05, 4.3, .4, TRIM)
        end.block(0, end.long, 6.55, 6.7, .2, TRIM)
