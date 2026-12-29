"""San Francisco City Hall: a gray lead dome with gold ribs and a gold lantern on a ring of columns, over a long granite palace
with a colonnade all around and a pediment on six columns at each front. The front is on Polk Street and Civic Center Plaza,
at -y. Van Ness Avenue is at +y, and its front is the same."""
import math
import shapely as sh

PLACE = (-122.419256, 37.779274)
TURN = 99
SITE = [(-65.5, -47.8), (-17.5, -47.8), (-15, -51.5), (15, -51.5), (17.5, -47.8), (65.5, -47.8), (65.5, 44),
        (17.5, 44), (15, 50.5), (-15, 50.5), (-17.5, 44), (-65.5, 44)]

STONE, PALE, SHADE, ROOF, SKYLIGHT = "ded9ce", "ebe6db", "b7b1a6", "c9c6bd", "a5c0bf"
LEAD, GOLD, GLASS, DOOR = "78828b", "d9ae4e", "19455e", "4d4a45"
DOME = 0, -3  # its middle
COURTS = [(-37, -21, -20.5, 15), (20.5, -21, 37, 15)]
BASE, CAPITAL, CORNICE, ATTIC = 8, 17.6, 20.6, 25.2

HALF = [(61.4, 20.6), (63.7, 20.6), (63.7, 37.5), (61.4, 38.7), (60.5, 42.2), (48, 42.2), (48, 41)]
BODY = [(61.4, -24.1), *HALF, *[(-x, y) for x, y in HALF[::-1]], (-61.4, -24.1), (-63.7, -24.1), (-63.7, -42.1),
        (-61.4, -42.4), (-60.3, -46.2), (-48, -46.2), (-48, -45), (48, -45), (48, -46.2), (60.3, -46.2), (61.4, -42.4), (63.7, -42.1),
        (63.7, -24.1)]


def grown(by, courts=True):
    area = sh.Polygon(BODY).buffer(by, join_style="mitre")
    return area.difference(sh.union_all([sh.box(*c) for c in COURTS])) if courts else area


def column(m, x, y, r, low, high, n=7):
    m.loft(m.ring(x, y, r, low, n), m.ring(x, y, r * .86, high, n), PALE)


def row(m, a, b, count, back):
    """A colonnade from a to b with a window on each floor between the columns. `back` is how far behind the wall is."""
    long = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / long, (b[1] - a[1]) / long
    step = long / count

    def on(at, deep):
        return a[0] + dx * at - dy * deep, a[1] + dy * at + dx * deep
    for k in range(count + 1):
        column(m, *on(k * step, .75), .72, BASE, CAPITAL)
    for k in range(count):
        at = (k + .5) * step
        for low, high in ((9, 12.6), (13.8, 16.6)):
            m.panel(on(at - .95, back), on(at + .95, back), low, high, GLASS, .1)
        m.panel(on(at - .9, 0), on(at + .9, 0), 2.2, 6, GLASS, .1)
        m.panel(on(at - .8, .7), on(at + .8, .7), 21.8, 23.7, GLASS, .1)


def pavilion(m, a, b):
    """The flat end of a side: two windows between piers under a low pediment."""
    long = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / long, (b[1] - a[1]) / long

    def on(at, out):
        return a[0] + dx * at + dy * out, a[1] + dy * at - dx * out
    for at in (.24, .5, .76):
        for low, high in ((2.2, 6), (9, 12.6), (13.8, 16.6)):
            m.panel(on(long * at - .85, 0), on(long * at + .85, 0), low, high, GLASS, .1 if low < 8 else -1.1)
    for at in (.1, .37, .63, .9):
        column(m, *on(long * at, -.6), .72, BASE, CAPITAL)
    low, top = CORNICE, CORNICE + 2.7
    p, q, r, s = on(.4, .7), on(long - .4, .7), on(long - .4, -1), on(.4, -1)
    c, d = on(long / 2, .7), on(long / 2, -1)
    m.face([(*p, low), (*q, low), (*c, top)], PALE)
    m.face([(*q, low), (*r, low), (*d, top), (*c, top)], ROOF)
    m.face([(*s, low), (*p, low), (*c, top), (*d, top)], ROOF)


def portico(m, side, plain):
    """The middle of a front. `side` is -1 for the back, which is the front turned around."""
    def at(x, y):
        return side * x, side * (y + .5) - .5

    def box(x, y, wide, deep, *rest):
        m.box(*at(x, y), wide, deep, *rest)

    box(0, -35, 31, 24, -1, 28.4, STONE, ROOF)
    for x in (-14.25, 14.25):
        box(x, -48, 2.5, 2, -1, 28.4, STONE, ROOF)
    box(0, -47, 26, 5, -1, BASE, STONE, PALE)
    box(0, -47.2, 26.4, 5, 21.6, 25.2, PALE)
    box(0, -47.2, 27.8, 6.2, 25.2, 26, PALE, ROOF)
    # The pediment, its field set back, and the long roof behind it.
    a, b, back = 13.9, -50.3, -23
    for s in (-1, 1):
        lean = [(s * a, b, 26), (s * a, back, 26), (0, back, 32), (0, b, 32)]
        m.face([(*at(x, y), z) for x, y, z in (lean if s > 0 else lean[::-1])], ROOF)
        rim = [(s * a, b, 26), (0, b, 32), (0, b, 31), (s * (a - 2.3), b, 26)]
        m.face([(*at(x, y), z) for x, y, z in (rim if s > 0 else rim[::-1])], PALE)
    m.face([(*at(x, b + .5), z) for x, z in ((-a, 26), (a, 26), (0, 32))], SHADE)
    if plain:
        for x in (-5.8, 0, 5.8):
            m.panel(at(x - 1.6, -47), at(x + 1.6, -47), 9, 17, GLASS, .1)
        return
    box(0, -36, 32.4, 27.4, 24.6, 25.6, PALE)
    for x, high in ((-4.6, 28), (-2.2, 29), (0, 30.4), (2.2, 29), (4.6, 28), (-7, 27.2), (7, 27.2)):
        box(x, b + .4, 1.3, .5, 26, high, PALE)  # the figures, as plain blocks
    for x in (-11.3, -8.8, -2.9, 2.9, 8.8, 11.3):
        column(m, *at(x, -48.9), .95, BASE + .3, 21.6, 9)
    for x in (-5.8, 0, 5.8):
        p, q = at(x - 1.6, -47), at(x + 1.6, -47)
        m.panel(at(x - 2, -47), at(x + 2, -47), 8.6, 16, PALE, .08, 2)
        m.panel(p, q, 8.6, 15.6, GLASS, .16, 1.6)
        m.panel(at(x - 1.1, -47), at(x + 1.1, -47), 17.4, 20.4, SHADE, .1, 1.1)
        m.panel(at(x - 1.7, -49.5), at(x + 1.7, -49.5), 0, 6.4, GOLD, .08, 1.7)
        m.panel(at(x - 1.4, -49.5), at(x + 1.4, -49.5), 0, 6.1, DOOR, .16, 1.4)
    box(0, -49.9, 20, .5, BASE, BASE + 1, GOLD)
    for s in (-1, 1):
        for low, high in ((2.2, 6), (9.5, 13.5)):
            x = s * 14.3
            m.panel(at(x - .7, -49), at(x + .7, -49), low, high, GLASS, .1)


def dome(m, plain):
    x, y = DOME
    n = 16 if plain else 32
    m.box(x, y, 41, 40, 20, 34.4, STONE, ROOF)
    m.taper(x, y, 19.5, 19.5, 34, 35.8, PALE, 8, 22.5, ROOF)
    m.taper(x, y, 17.2, 17.2, 35.5, 38.2, STONE, n, top=PALE)
    m.taper(x, y, 14, 14, 38, 48, STONE, n)
    m.taper(x, y, 16.4, 16.8, 47.4, 51.6 if plain else 49.6, PALE, n, top=PALE)
    if not plain:
        m.taper(x, y, 16, 16, 49.6, 51.6, STONE, n, top=PALE)
    m.taper(x, y, 14.2, 13.9, 51.4, 56.4, STONE, n)
    m.taper(x, y, 14.6, 14.6, 56.4, 57.3, PALE, n, top=PALE)

    def skin(r):
        return 57 + 14 * math.sqrt(max(0, 1 - (r / 13.4) ** 2))
    steps = 3 if plain else 7
    radii = [13.4 * math.cos(math.radians(74) * k / steps) for k in range(steps + 1)]
    for a, b in zip(radii, radii[1:]):
        m.loft(m.ring(x, y, a, skin(a), n), m.ring(x, y, b, skin(b), n), LEAD)
    m.taper(x, y, 4.3, 4.3, skin(radii[-1]) - .8, 71.6, GOLD, 12, top=GOLD)
    m.taper(x, y, 2.4, 2.4, 71.6, 79, DOOR, 8)
    m.taper(x, y, 3.1, 3.1, 77.6, 78.8, GOLD, 8 if plain else 12, top=GOLD)
    m.taper(x, y, 2.1, 1.1, 78.8, 83.4, GOLD, 8)
    m.taper(x, y, 1, .3, 83.4, 90.5, LEAD, 8, top=GOLD)
    m.taper(x, y, .5, 0, 90.4, 93.7, GOLD, 6)

    def out(r, t):
        return x + r * math.cos(t), y + r * math.sin(t)
    for k in range(8 if plain else 16):
        t = 2 * math.pi * k / (8 if plain else 16)
        for a, b in zip(radii, radii[1:]):  # a gold rib
            u, v = .28 / a, .28 / b
            m.face([(*out(a + .12, t - u), skin(a) + .12), (*out(a + .12, t + u), skin(a) + .12),
                    (*out(b + .12, t + v), skin(b) + .2), (*out(b + .12, t - v), skin(b) + .2)], GOLD)
    if plain:
        return
    m.taper(x, y, 13.75, 13.6, 57.3, 57.9, GOLD, n)
    for k in range(8):
        t = 2 * math.pi * (k + .5) / 8
        m.box(*out(2.8, t), .7, .7, 71.6, 77.8, GOLD, turn=math.degrees(t))
        m.taper(*out(3.6, t), .4, 0, 71.6, 74.4, GOLD, 4)
    for k in range(16):
        t = 2 * math.pi * k / 16
        for s in (-1, 1):
            column(m, *out(15.6, t + s * .055), .55, 38.2, 47.4, 6)
        m.box(*out(15.5, t), 1.1, 1.7, 51.6, 53.6, PALE, turn=math.degrees(t))
        t += math.pi / 16
        for r, half, low, high, color in ((13.95, 1.5, 39.4, 45.6, PALE), (14.03, 1.1, 39.8, 45, GLASS), (14.02, .9, 52.8, 55.2, SHADE)):
            m.panel(out(r, t - half / r), out(r, t + half / r), low, high, color, .1)
        a, b = 10.6, 9.4  # a round gold window
        m.face([(*out(a + .15, t - .075), skin(a) + .15), (*out(a + .15, t + .075), skin(a) + .15),
                (*out(b + .15, t + .085), skin(b) + .2), (*out(b + .15, t - .085), skin(b) + .2)], GOLD)


def draw(m, plain):
    if plain:
        m.prism(grown(0), -1, ATTIC, STONE, ROOF)
        for y in (-45, 41):
            for s in (-1, 1):
                a, b = sorted((s * 17.5, s * 47), reverse=y > 0)
                m.panel((a, y), (b, y), 9, 16.8, SHADE, .1)
    else:
        m.prism(grown(0), -1, BASE, STONE, PALE)
        m.prism(grown(-1.6), BASE, CAPITAL, STONE)
        m.prism(grown(0), CAPITAL, CORNICE, PALE)
        m.prism(grown(.7), CORNICE - .8, CORNICE, PALE, PALE)
        m.prism(grown(-.7), CORNICE, ATTIC, STONE, ROOF)
        for s in (-1, 1):
            row(m, *sorted(((s * 17.6, -45), (s * 46.6, -45))), 7, 1.6)
            row(m, *sorted(((s * 17.6, 41), (s * 46.6, 41)), reverse=True), 7, 1.6)
            pavilion(m, *sorted(((s * 48, -46.2), (s * 60.3, -46.2))))
            pavilion(m, *sorted(((s * 48, 42.2), (s * 60.4, 42.2)), reverse=True))
        row(m, (61.4, -22.6), (61.4, 19.1), 10, 1.6)
        row(m, (-61.4, 19.1), (-61.4, -22.6), 10, 1.6)
        for a, b in (((63.7, -41.6), (63.7, -24.4)), ((63.7, 20.9), (63.7, 37.2)),
                     ((-63.7, -24.4), (-63.7, -41.6)), ((-63.7, 37.2), (-63.7, 20.9))):
            pavilion(m, a, b)
    # The roof around the courts: glass slopes outside, a ridge, and a flat inside.
    rings = [[(-a, -b - 2, z), (a, -b - 2, z), (a, b - 2, z), (-a, b - 2, z)] for a, b, z in
             ((60.6, 42.3, ATTIC), (58.6, 40.4, 26.4), (54.2, 36, 27.9), (50, 31.8, 26.6))]
    for a, b, color in zip(rings, rings[1:], (STONE, SKYLIGHT, SKYLIGHT)):
        m.loft(a, b, color)
    m.prism(sh.box(-50, -33.8, 50, 29.8).difference(sh.union_all([sh.box(*c) for c in COURTS])), ATTIC, 26.6, STONE, ROOF)
    for a, b, c, d in COURTS:
        m.box((a + c) / 2, (b + d) / 2, c - a, d - b, -1, 4, STONE, SKYLIGHT)
        if not plain:
            for y in range(-18, 14, 4):
                for x in (a, c):
                    for low in (6, 11, 16, 21):  # a guess
                        p, q = (y, y + 2) if x == a else (y + 2, y)
                        m.panel((x, p), (x, q), low, low + 2.6, GLASS, .1)
    portico(m, 1, plain)
    portico(m, -1, plain)
    dome(m, plain)
