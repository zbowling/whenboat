"""A long, low shop on Park Street. Known by: the Welcome to Alameda mural on the cream wall over the car lot, the blue fascia over a recessed
corner shopfront, the gray block ends, the white wall over the parking lot, and the red brick planters. The front is on Park Street, at -y."""
from landmarks.kit import Wall

PLACE = (-122.237959, 37.770474)
TURN = 61.1
SITE = [(-7.2, 18.0), (7.2, 18.1), (7.2, -18.3), (-7.2, -16.5)]
OUTLINE = [(-5.7, 16.6), (-5.7, -15.1), (5.7, -16.6), (5.7, 16.6)]

CREAM, WHITE, BLOCK, SHADE, BLUE, RED = "ddd3bf", "dfe0e2", "929a98", "7f8886", "3f78a8", "a9564c"
BRICK, LEAF, SHOP, FRAME, ROOF, DARK = "ad5f50", "66794f", "19394e", "c9c8c2", "b5b5b5", "5b5f60"
SKY, BAND, SUN, SAND = "7fb4c6", "3f8450", "f3cb5c", "e6cf8c"

W, E, N, TOP, SOFFIT = -5.7, 5.7, 13.5, 5.25, 4.1
MURAL, WIDE, TALL = 7.1, 5.1, 2.7  # its start along the car lot's wall and its size

LETTERS = {  # strokes, x and height from 0 to 1
    "A": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, 0), (0, .5, 1, .5)], "L": [(0, 1, 0, 0), (0, 0, 1, 0)], "E": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .8, .5), (0, 0, 1, 0)],
    "M": [(0, 0, 0, 1), (0, 1, .5, .5), (.5, .5, 1, 1), (1, 1, 1, 0)], "D": [(0, 0, 0, 1), (0, 1, .7, 1), (.7, 1, 1, .7), (1, .7, 1, .3), (1, .3, .7, 0), (.7, 0, 0, 0)]}


def front(x):
    """The front's y: the street isn't square to the side walls."""
    return -13.7 - .9 * (x - W) / (E - W)


def quad(m, a, b, low, high, color):
    m.face([(*a, low), (*b, low), (*b, high), (*a, high)], color)


def swoosh(u):
    t = u / WIDE
    return .08 + 1.3 * t * t * (3 - 2 * t)


def mural(m, wall, plain):
    wall.flat(MURAL, MURAL + WIDE, 2.3, 2.3 + TALL, SKY)
    spot = lambda u, v, layer: wall.at(MURAL + u, 2.3 + v, .15 * layer)
    n = 3 if plain else 10
    for k in range(n):
        a, b = WIDE * k / n, WIDE * (k + 1) / n
        m.face([spot(a, swoosh(a), 2), spot(b, swoosh(b), 2), spot(b, swoosh(b) + 1.2, 2), spot(a, swoosh(a) + 1.2, 2)], BAND)
    # "Welcome to" is too small for letters here: a band for each word.
    m.face([spot(.25, 1.95, 2), spot(2.3, 2.1, 2), spot(2.3, 2.5, 2), spot(.25, 2.4, 2)], SUN)
    if plain:
        return
    m.face([spot(.5, 1.48, 2), spot(1.2, 1.53, 2), spot(1.2, 1.8, 2), spot(.5, 1.75, 2)], SUN)
    step, broad, high, thick = .69, .5, .88, .15
    for k, letter in enumerate("ALAMEDA"):  # climbing with the band
        at = .17 + k * step
        foot = swoosh(at + broad / 2) + .17
        for a, b, c, d in LETTERS[letter]:
            a, b, c, d = a * broad, b * high, c * broad, d * high
            long = ((c - a) ** 2 + (d - b) ** 2) ** .5
            u, v = (c - a) / long * thick / 2, (d - b) / long * thick / 2
            bar = [(a - u + v, b - v - u), (c + u + v, d + v - u), (c + u - v, d + v + u), (a - u - v, b - v + u)]
            m.face([spot(at + p, foot + q, 3) for p, q in bar], SUN)
    # The island with its palm.
    m.face([spot(3, .2, 2), spot(4.8, .2, 2), spot(4.4, .45, 2), spot(3.4, .45, 2)], SAND)


def draw(m, plain):
    sw, se, ne, nw = (W, front(W)), (E, front(E)), (E, N), (W, N)
    # Walls: white over the parking lot, cream over the car lot and behind, gray block at the front's ends.
    quad(m, nw, (W, sw[1] + .7), -1, TOP, WHITE)
    quad(m, (W, sw[1] + .7), sw, -1, TOP, BLOCK)
    quad(m, se, (E, se[1] + 2), -1, TOP, BLOCK)
    quad(m, (E, se[1] + 2), ne, -1, TOP, CREAM)
    quad(m, ne, nw, -1, TOP, CREAM)
    m.face([(*p, TOP) for p in (sw, se, ne, nw)], ROOF)
    quad(m, sw, se, SOFFIT, TOP, BLOCK)
    line = Wall(m, sw, se)
    line.block(0, line.long, SOFFIT, TOP + .05, .25, BLUE, ROOF)

    # The shopfront steps back under the fascia: a window, a block wall, and a deeper entry beside the end wall.
    f = lambda x, back: (x, front(x) + back)
    steps = [f(W, 0), f(W + .4, 0), f(W + .4, .7), f(-1, .8), f(1.6, .8), f(1.6, 2.1), f(E - .35, 2.1), f(E - .35, 0), f(E, 0)]
    for k, (a, b) in enumerate(zip(steps, steps[1:])):
        quad(m, a, b, -1, SOFFIT, SHADE if k in (4, 6) else BLOCK)
    m.face([(*p, SOFFIT) for p in (steps[1], steps[2], steps[3], steps[4], steps[5], steps[6], steps[7])], FRAME)
    window, entry = Wall(m, steps[2], steps[3]), Wall(m, steps[5], steps[6])
    window.shop({"frame": FRAME, "n": 3, "base": .7}, .1, window.long - .05, 0, 3.9, plain)
    entry.shop({"frame": FRAME, "n": 3, "base": .5, "door": [1]}, .3, entry.long - .3, 0, 3.2, plain)  # hidden in the photos, a guess
    for x0, x1 in ((W + .5, -3), (-2.8, -.3)):
        x, deep = (x0 + x1) / 2, .6
        m.box(x, front(x) + .35, x1 - x0, deep, -1, .7, BRICK)
        if not plain:
            m.box(x, front(x) + .35, x1 - x0 - .4, deep - .25, .7, 1.25, LEAF)

    lot = Wall(m, se, ne)
    mural(m, lot, plain)

    # Behind: a red band over a tall door and a window, and the low shed that the scan has there.
    back = Wall(m, ne, nw)
    back.flat(0, back.long, 4.7, TOP, RED)
    back.flat(.5, 2.2, 0, 4.5, DARK)
    back.flat(3.1, 5.2, 3.15, 4.5, SHOP)
    m.box(3.1, 15.05, 5, 3.1, -1, 3, CREAM, ROOF)
    if plain:
        return

    side = Wall(m, nw, sw)
    for k in range(6):  # parking signs
        y = -12.2 + 2.65 * k
        side.flat(N - y - .3, N - y + .3, 1.85, 2.25, "a3ab4e")
    for y in (-7.6, 2.9):
        side.block(N - y - .3, N - y + .3, 3.95, 4.2, .35, DARK)
    m.taper(3.2, -7.4, .16, .16, TOP - .05, 6.3, "6d5a50", 6)
    m.taper(3.2, -7.4, .28, .28, 6.3, 6.5, "6d5a50", 6)
