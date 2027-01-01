"""Kung fu studio on a corner of Park Street: two storeys of red brick with a cut corner, a cream cornice and a cream ledge over dark shop
windows, round black awnings over every upper window, a cream door frame, a shield on the corner, and a long low brick wing down the side street.
The front on Park Street is at -y and the side street is at -x."""
import math

from landmarks.kit import Wall

PLACE = (-122.237996, 37.769509)
TURN = 236.7
SITE = [(9.0, 18.4), (9.0, -18.4), (-6.6, -18.4), (-9.0, -15.7), (-9.0, 18.4)]
MACHINES = [(3.6, -12.9, 1.9, 1.4, 7.1, 8.1)]
OUTLINE = [(7.6, 17.4), (-7.5, 17.4), (-7.5, -15.1), (-5.9, -16.7), (7.6, -16.7)]

BRICK, PLINTH, TRIM, ROOF = "9f604d", "8a5042", "e6dcc8", "b5b5b5"
BLACK, GLASS, SHOP, BROWN, WHITE = "35373b", "19455e", "19394e", "5d4a42", "ece8e0"
SILVER, PLUM, PINK = "d5d0cb", "5f5160", "eadfdd"
STROKES = {  # from and to, x and height from 0 to 1
    "K": [(0, 0, 0, 1), (0, .5, 1, 1), (0, .5, 1, 0)], "U": [(0, 0, 0, 1), (0, 0, 1, 0), (1, 0, 1, 1)], "N": [(0, 0, 0, 1), (0, 1, 1, 0), (1, 0, 1, 1)],
    "G": [(0, 0, 0, 1), (0, 1, 1, 1), (0, 0, 1, 0), (1, 0, 1, .5), (.5, .5, 1, .5)], "F": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .8, .5)]}

W, E, S, N = -7.5, 7.6, -16.7, 17.4
CUT_Y, CUT_X = -15.1, -5.9  # where the cut corner starts on each street
BACK = -8.6  # the back of the upper storey
WING, WING_TOP, UPPER, TOP = 4.9, 5.5, 7.1, 7.8  # roofs and the tops of their parapets, from the scan


def around(d, start, end):
    """The line of the two street walls, moved out by d, from y = start on the side street to x = end on the front."""
    return [(W - d, start), (W - d, CUT_Y - .414 * d), (CUT_X - .414 * d, S - d), (end, S - d)]


def ledge(m, d, start, end, low, high, color, inner=-.05):
    m.prism(around(d, start, end) + around(inner, start, end)[::-1], low, high, color)


def awning(m, wall, s, low, half, high, out, plain):
    """A round black awning: a quarter of an egg against the wall, with a short skirt."""
    n, k = (4, 2) if plain else (8, 3)
    low += .18

    def spot(i, j):
        t, u = math.pi * i / n, math.pi / 2 * j / k
        x, r = math.copysign(abs(math.cos(t)) ** .85, math.cos(t)), math.sin(t) ** .85 if 0 < i < n else 0
        return wall.at(s + half * x, low + high * r * math.cos(u), .02 + out * r * math.sin(u))

    for i in range(n):  # from the right end to the left
        for j in range(k):
            a, b, c, d = spot(i, j), spot(i + 1, j), spot(i + 1, j + 1), spot(i, j + 1)
            m.face([a, b, c] if i == 0 else [a, b, d] if i == n - 1 else [a, b, c, d], BLACK)
        a, b = spot(i, k), spot(i + 1, k)
        m.face([a, b, (*b[:2], low - .18), (*a[:2], low - .18)], BLACK)
    m.face([(*spot(i, k)[:2], low - .18) for i in range(n + 1)], BLACK)


def window(wall, s, low, high, wide, frame, plain):
    a, b = s - wide / 2, s + wide / 2
    if plain:
        wall.flat(a, b, low, high, GLASS)
        return
    wall.flat(a - .12, b + .12, low - .12, high + .12, frame)
    wall.flat(a, b, low, high, GLASS, 2)
    wall.flat(s - .06, s + .06, low, high, frame, 3)


def shield(m, wall, s, low, wide, tall, color, layer):
    rows = [(0, .06), (.3, .36), (.55, .5), (1, .5)]  # height and half width, from the tip up
    for (a, p), (b, q) in zip(rows, rows[1:]):
        m.face([wall.at(s + u * wide, low + v * tall, .15 * layer) for u, v in ((-p, a), (p, a), (q, b), (-q, b))], color)


def letters(m, wall, text, s, low, high, step, color):
    """Block letters with strokes 15 cm wide."""
    broad, t = .42, .075
    for c in text:
        for a, b, d, e in STROKES.get(c, ()):
            a, b, d, e = s + a * broad, low + b * high, s + d * broad, low + e * high
            long = math.hypot(d - a, e - b)
            u, v = (d - a) / long * t, (e - b) / long * t
            m.face([wall.at(x, z, .15) for x, z in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], color)
        s += step if c != " " else .45


def draw(m, plain):
    m.prism(OUTLINE, -1, WING, BRICK, ROOF)
    m.prism([(E, BACK), (W, BACK), (W, CUT_Y), (CUT_X, S), (E, S)], WING, UPPER, BRICK, ROOF)

    # The parapets: brick under a cream cornice on the upper storey, plain brick on the wing.
    wall = lambda d: [*around(d, BACK, E), (E, BACK)]
    inner = [*around(-.35, BACK - .35, E - .35), (E - .35, BACK - .35)]
    flat = lambda ring, z: [(*p, z) for p in ring]
    m.loft(flat(wall(0), UPPER), flat(wall(0), TOP - .35), BRICK)
    m.loft(flat(wall(.28), TOP - .35), flat(wall(.28), TOP), TRIM)
    for k in range(5):
        a, b, c, d = wall(.28)[k], wall(.28)[(k + 1) % 5], inner[(k + 1) % 5], inner[k]
        m.face([(*a, TOP), (*b, TOP), (*c, TOP), (*d, TOP)], TRIM)
        m.face([(*d, TOP), (*c, TOP), (*c, UPPER), (*d, UPPER)], BRICK)
        p, q = wall(0)[k], wall(0)[(k + 1) % 5]
        if k < 3:
            m.face([(*p, TOP - .35), (*q, TOP - .35), (*b, TOP - .35), (*a, TOP - .35)][::-1], TRIM)
    m.box(W + .15, (BACK + N) / 2, .3, N - BACK, WING, WING_TOP, BRICK)
    m.box((W + .3 + E) / 2, N - .15, E - W - .3, .3, WING, WING_TOP, BRICK)

    front, cut, side = Wall(m, (CUT_X, S), (E, S)), Wall(m, (W, CUT_Y), (CUT_X, S)), Wall(m, (W, N), (W, CUT_Y))
    f, g = lambda x: x - CUT_X, lambda y: N - y  # places along the front and the side

    # The shop: dark glass round the corner on a low brick wall, under the cream ledge.
    ledge(m, .5, -9.1, 6.8, 3.7, 4, TRIM)
    door, end = (-1.25, 2.1), 6.5
    ledge(m, .3, -10.2, door[0], -1, .6, PLINTH)
    front.block(f(door[1]), f(end), -1, .6, .3, PLINTH)
    ledge(m, .15, -10.2, end, .6, 3.4, SHOP, -.3)
    # The door between two cream posts with a dark slot in each.
    front.flat(f(door[0]) + .5, f(door[1]) - .5, 0, .6, SHOP)
    for x in (door[0], door[1] - .5):
        front.block(f(x), f(x) + .5, -1, 3.45, .3, TRIM)
        if not plain:
            front.flat(f(x) + .15, f(x) + .35, 1, 3, BROWN, 3)
    front.block(f(door[0]) + .5, f(door[1]) - .5, 3.2, 3.45, .3, TRIM)

    # Upper windows and their awnings.
    for x in (-4.8, -2.05, .65, 3.4, 6.1):
        window(front, f(x), 5.25, 6.25, 1.4, BROWN, plain)
        awning(m, front, f(x), 6.1, .95, .9, .85, plain)
    for y in (-13.5, -10.8):
        window(side, g(y), 5.25, 6.25, 1.4, BROWN, plain)
        awning(m, side, g(y), 6.1, .95, .9, .85, plain)

    # The wing's small white windows and two doors on the side street.
    for y in (-7.6, -5.3, 3.3, 6, 8.9):
        window(side, g(y), 1.9, 3.05, .95, WHITE, plain)
    for y, half in ((-1.9, 1.3), (15, 1.1)):
        side.flat(g(y) - half + .25, g(y) + half - .25, 0, 3, BROWN)
        if not plain:
            for a, b in ((-half + .4, -.08), (.08, half - .4)):
                side.flat(g(y) + a, g(y) + b, .3, 2.7, SHOP, 2)
        awning(m, side, g(y), 2.95, half, 1, .9, plain)

    # The signs. The front's says USA KUNG FU STUDIO in letters too small to draw.
    shield(m, cut, cut.long / 2, 5.05, 1.4, 1.4, SILVER, 1)
    rows = [(2.26, .5), (2.52, .95), (2.92, .95), (3.18, .5)]  # the oval sign: height and half width
    for (a, p), (b, q) in zip(rows, rows[1:]):
        m.face([cut.at(cut.long / 2 + u, z, .45) for u, z in ((-p, a), (p, a), (q, b), (-q, b))], PINK)
    shield(m, front, f(-1.6), 4.2, .9, .9, SILVER, 1)
    if plain:
        return
    shield(m, cut, cut.long / 2, 5.2, 1.08, 1.1, PLUM, 2)
    cut.flat(cut.long / 2 - .5, cut.long / 2 + .5, 5.62, 5.8, SILVER, 3)
    cut.flat(cut.long / 2 - .6, cut.long / 2 + .6, 2.65, 2.85, PLUM, 4)
    letters(m, front, "KUNG FU", f(-.7), 4.3, .6, .7, SILVER)
    # White posts where the glass turns the corner, and bars in the glass and the door.
    for s in (.1, cut.long - .1):
        cut.flat(s - .1, s + .1, .6, 3.4, WHITE, 2)
    side.flat(g(-12.7) - .07, g(-12.7) + .07, .6, 3.4, WHITE, 2)
    front.flat(f(.425) - .07, f(.425) + .07, 0, 2.5, BROWN, 2)
    front.flat(f(door[0]) + .5, f(door[1]) - .5, 2.5, 2.65, BROWN, 2)
