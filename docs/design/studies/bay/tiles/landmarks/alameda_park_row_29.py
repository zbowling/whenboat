"""Shingled shop row on Park Street, Alameda: one low storey with three shops. The front is on Park Street, at -y.

Known by: the tall, dark, mossy shingled mansard over the whole front; the white pizza sign and the red and white Quick sign on it; pebbled
gray piers between the shops; brick, tile and red bases under the glass."""
import math

from landmarks.kit import Wall

PLACE = (-122.240941, 37.766059)
TURN = 236.4
SITE = [(-4.9, 3.5), (-13.7, 3.5), (-13.6, 15.0), (13.7, 15.0), (13.6, -15.0), (-4.9, -15.0)]
MACHINES = [(5.6, 2.7, 0.8, 1.1, 4.6, 5.4), (1.6, 0.7, 1.4, 1.1, 4.6, 5.6)]
OUTLINE = [(-3.4, 5.0), (-3.4, -13.5), (12.1, -13.5), (12.2, 13.5), (-12.1, 13.5), (-12.2, 5.0)]

PEBBLE, SIDE, ROOF, COPING = "9c9d90", "c9c3b6", "dfdfdf", "cfccc4"
MOSS, GUTTER = ("54513f", "4f4c3d", "5a5642"), "3b3a34"
GLASS, FRAME, PAPER, BRICK, RED, WOOD = "19394e", "55504a", "c9b994", "a0604c", "a53a3d", "6b4536"
WHITE, GREEN, INK, SIGNRED = "eeeee6", "3f6b50", "4a4a4a", "bf3a45"

W, E, FRONT, BACK = -3.4, 12.1, -13.5, 13.5
GLAZING = FRONT + .55  # the shopfronts stand back between the piers
HEAD, EAVES, TOP = 2.75, 3.45, 5.6
LIP, CREST = FRONT - .5, FRONT + .35  # the mansard's foot and top


def mansard(m, plain):
    rows, across = (1, 1) if plain else (6, 31)
    spot = lambda i, k: (W + (E - W) * i / across, LIP + (CREST - LIP) * k / rows, EAVES + (TOP - EAVES) * k / rows)
    for k in range(rows):
        for i in range(across):
            m.face([spot(i, k), spot(i + 1, k), spot(i + 1, k + 1), spot(i, k + 1)], MOSS[(i * 7 + k * 5 + i * k) % 3])
    low = EAVES - .2
    for x, way in ((W, 1), (E, -1)):  # the ends
        m.face([(x, LIP, low), (x, LIP, EAVES), (x, CREST, TOP), (x, GLAZING, TOP), (x, GLAZING, low)][::way], MOSS[1])
    m.face([(W, LIP, low), (E, LIP, low), (E, LIP, EAVES), (W, LIP, EAVES)], GUTTER)
    m.face([(W, FRONT, low), (E, FRONT, low), (E, LIP, low), (W, LIP, low)], GUTTER)
    m.face([(W, CREST, TOP), (E, CREST, TOP), (E, GLAZING, TOP), (W, GLAZING, TOP)], MOSS[1])
    m.face([(E, GLAZING, 4.6), (W, GLAZING, 4.6), (W, GLAZING, TOP), (E, GLAZING, TOP)], COPING)


def shop(w, x0, x1, door, base, high, color, pane, plain):
    """A shopfront from x0 to x1 in the drawing's x: a wide window, a door and a narrow window, over a base."""
    a, b, c, d = x0 - W, door[0] - W, door[1] - W, x1 - W
    if plain:
        w.flat(a, d, high, HEAD, pane, 1)
        w.flat(a, d, 0, high, color, 1)
        return
    w.flat(a, d, 0, HEAD, FRAME, 1)
    for p, q in ((a, b - .1), (c + .1, d)):
        w.flat(p, q, 0, high, color, 2)
        w.flat(p + .1, q - .1, high + .1, HEAD - .1, pane, 2)
    w.flat(b, c, .05, 2.2, base, 2)


def board(m, x0, x1, low, high, color):
    """A sign box standing on the mansard. Gives its face."""
    y = LIP - .05
    m.box((x0 + x1) / 2, y + .4, x1 - x0, .8, low, high, color)
    return Wall(m, (x0, y), (x1, y))


# Strokes between the points of a grid, 0 to 1 across and up.
LETTERS = {"P": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, .45), (1, .45, 0, .45)], "I": [(.5, 0, .5, 1)], "Z": [(0, 1, 1, 1), (1, 1, 0, 0), (0, 0, 1, 0)],
           "A": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, 0), (0, .45, 1, .45)], "Q": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, 0), (1, 0, 0, 0), (.5, 0, .5, -.25)],
           "U": [(0, 1, 0, 0), (0, 0, 1, 0), (1, 0, 1, 1)], "C": [(1, 1, 0, 1), (0, 1, 0, 0), (0, 0, 1, 0)], "K": [(0, 0, 0, 1), (0, .45, 1, .9), (0, .55, 1, .1)]}


def letters(m, w, text, x, z, broad, high, color, layer):
    """Block letters with strokes 15 cm thick. `broad` and `high` are measured to the strokes' outer edges."""
    half = .075
    for c in text:
        wide = 2 * half if c == "I" else broad
        for a, b, d, e in LETTERS[c]:
            a, d = (x + half + v * (wide - 2 * half) for v in (a, d))
            b, e = (z + half + v * (high - 2 * half) for v in (b, e))
            n = math.hypot(d - a, e - b)
            if a == d or b == e:
                b, e = min(b, e), max(b, e)
                shape = [(min(a, d) - half, b - half), (max(a, d) + half, b - half), (max(a, d) + half, e + half), (min(a, d) - half, e + half)]
            elif abs(d - a) > abs(e - b):  # a slanted stroke, cut upright at its ends
                c = half * n / abs(d - a)
                shape = [(a, b - c), (d + half, e - c), (d + half, e + c), (a, b + c)]
            else:  # or cut level, from the top down to the left
                c = half * n / abs(e - b)
                shape = [(d - c, e), (d + c, e), (a + c, b), (a - c, b)]
            m.face([w.at(u, v, .15 * layer) for u, v in shape], color)
        x += wide + .1


def draw(m, plain):
    # The shops' block, with the back wing behind the neighbor on the left. The scan has low parapets around the roof.
    m.prism([(W, 5), (W, GLAZING), (E, GLAZING), (E, BACK), (-12.1, BACK), (-12.1, 5)], -1, 4.6, SIDE, ROOF)
    m.prism([(-12.1, 10.8), (E, 10.8), (E, BACK), (-12.1, BACK)], 4.5, 5.2, SIDE, ROOF)
    m.box((-12.1 + W) / 2, 7.9, W + 12.1, 5.8, 4.5, 4.95, SIDE, ROOF)
    for x in (W + .2, E - .2):
        m.box(x, (GLAZING + 10.8) / 2, .4, 10.8 - GLAZING, 4.5, 5.15, SIDE, COPING)

    # Pebbled piers and the beam over the shops.
    for x0, x1 in ((W, -2.6), (1.8, 2.4), (6.7, 7.2), (11.4, E)):
        m.box((x0 + x1) / 2, (FRONT + GLAZING) / 2, x1 - x0, GLAZING - FRONT, -1, HEAD, PEBBLE)
    m.box((W + E) / 2, (FRONT + GLAZING) / 2, E - W, GLAZING - FRONT, HEAD, EAVES - .2, PEBBLE)
    mansard(m, plain)

    w = Wall(m, (W, GLAZING), (E, GLAZING))
    shop(w, -2.6, 1.8, (.35, 1.25), "4a4741", .75, BRICK, PAPER, plain)  # an empty shop, its windows papered
    shop(w, 2.4, 6.7, (5.1, 6.1), WOOD, .4, BRICK, GLASS, plain)
    shop(w, 7.2, 11.4, (9.5, 10.4), WOOD, .75, RED, GLASS, plain)

    pizza = board(m, 3.15, 5.75, 3.75, 4.95, WHITE)
    quick = board(m, 8.2, 10.9, 3.75, 5.05, WHITE)
    quick.flat(0, 2.7, 4.33, 5.05, SIGNRED, 1)
    if plain:
        pizza.flat(.3, 2.3, 4.2, 4.6, GREEN, 1)
        return
    pizza.flat(0, 2.6, 3.75, 3.95, GREEN, 1)
    letters(m, pizza, "PIZZA", .11, 4.1, .46, .7, GREEN, 1)
    letters(m, quick, "QUICK", .16, 4.47, .46, .53, WHITE, 2)
    quick.flat(.3, 2.4, 3.97, 4.15, INK, 1)  # Sales, service, repairs: too small to write

    # Inside the shop windows: the papered window's bar and dark top, the door's paper, the phone shop's white band.
    w.flat(.8, 3.65, 2.35, 2.65, GLASS, 3)
    w.flat(2.15, 2.3, .85, 2.35, FRAME, 3)
    w.flat(3.95, 4.45, .45, 2.05, PAPER, 3)
    w.flat(8.7, 9.3, .4, 2, GLASS, 3)
    w.flat(10.7, 12.7, 2.2, 2.65, WHITE, 3)
    w.flat(14, 14.7, 2.2, 2.65, WHITE, 3)
    w.flat(11.1, 11.7, .95, 2.05, "b9c9cf", 3)
    w.flat(13.1, 13.6, 1.3, 1.9, WHITE, 3)

    # The banners under the eaves.
    b = Wall(m, (W, FRONT), (E, FRONT))
    b.flat(6.2, 8.9, 2.7, 3.2, "d9dfcc", 1)
    b.flat(6.45, 8.65, 2.86, 3.04, GREEN, 2)
    b.flat(13, 14.7, 2.7, 3.2, WHITE, 1)
    b.flat(13.1, 13.75, 2.8, 3.1, INK, 2)
    b.flat(13.9, 14.6, 2.8, 3.1, SIGNRED, 2)
