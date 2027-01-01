"""Alameda Brewing: a brick front with three wide arched windows over maroon awnings, a cream band above it with a raised middle and
brick-red caps, a long cream side wall with the round maroon Alameda Brewing sign, a white parking board with a red arrow over that,
and a tall maroon blade sign. The front is on Park Street, at -y. The slanted trellis and the yellow arch beside it are another building."""
import math
from landmarks.kit import Wall

PLACE = (-122.238875, 37.768451)
TURN = 236.2
SITE = [(9.1, -5.4), (6.8, -5.4), (6.8, -9.8), (9.2, -12.5), (9.2, -18.6), (-9.2, -18.6), (-9.2, 18.6), (9.1, 18.6)]
MACHINES = [(-0.5, 10.9, 2.9, 1.7, 7.4, 9.2), (-3.1, 9.8, 1.0, 2.1, 7.4, 8.2), (-1.9, 4.6, 3.2, 2.5, 7.4, 9.1), (-1.4, -9.0, 1.9, 1.4, 7.4, 8.6)]
OUTLINE = [(7.6, -3.9), (7.6, 17.1), (-7.7, 17.1), (-7.7, -17.1), (7.7, -17.1), (7.7, -13.1), (5.3, -10.3), (5.3, -3.9)]

CREAM, BRICK, ARCH, TRIM, BASE = "e6dcc1", "ad7767", "9d6556", "9c5646", "8e4c41"
AWNING, MAROON, JOINT, FRAME, GLASS = "722c36", "97343a", "b9ae94", "54403c", "19394e"
BOARD, ARROW, ROOF = "f0ede6", "c8333c", "b5b5b5"

W, E, S, N = -7.6, 7.6, -17.1, 17.1
BACK = [(E, -3.9), (E, N), (W, N)]  # the sides and the back, where it meets its neighbors
NOTCH = [(E, -13.1), (5.3, -10.3), (5.3, -3.9)]
BELT, TOP, CAP, MIDDLE = 5.2, 7.4, 7.7, 8.3
BAYS = ((.75, 4.2), (5.8, 9.4), (11, 14.45))  # the three openings, along the front

# Strokes between the points of a grid three wide and three tall, numbered from the lower left.
STROKES = dict(A="06 28 68 35", B="06 67 74 34 02 52 45", D="06 67 75 51 01", E="06 68 34 02", G="06 68 02 25 45", I="17", L="06 02", M="06 28 64 48",
               N="06 28 62", R="06 68 85 35 42", W="06 28 04 24")


def arched(m, wall, x0, x1, low, spring, crown, color, layer):
    """An opening with a flat arch."""
    mid, half = (x0 + x1) / 2, (x1 - x0) / 2
    top = [(mid + half * math.cos(t), rise(math.cos(t), spring, crown)) for t in (math.pi * k / 8 for k in range(9))]
    m.face([wall.at(x, z, .15 * layer) for x, z in [(x0, low), (x1, low), *top]], color)


def rise(u, spring, crown):
    return spring + (crown - spring) * (1 - u * u)


def stroke(m, wall, a, b, thick, color, layer):
    """A bar between two points (along the wall, height)."""
    n = math.dist(a, b)
    u, v = (b[0] - a[0]) / n * thick / 2, (b[1] - a[1]) / n * thick / 2
    m.face([wall.at(x, z, .15 * layer) for x, z in ((a[0] - u + v, a[1] - v - u), (b[0] + u + v, b[1] + v - u), (b[0] + u - v, b[1] + v + u), (a[0] - u - v, a[1] - v + u))], color)


def script(m, wall, x, z, tall, thick, layer):
    """The brewery's looped A, by its middle."""
    line = [(-.3, -.2), (-.48, -.24), (-.52, -.42), (-.36, -.5), (-.2, -.38), (.04, .44), (.18, .5), (.26, .4), (.24, -.34), (.36, -.5), (.54, -.4)]
    for a, b in zip(line, line[1:]):
        stroke(m, wall, *((x + u * tall, z + v * tall) for u, v in (a, b)), thick, MAROON, layer)
    stroke(m, wall, (x - .12 * tall, z - .1 * tall), (x + .44 * tall, z - .06 * tall), thick, MAROON, layer)


def around(m, wall, text, x, z, r, way):
    """Letters on a circle, over its top (way 1) or under its foot (way -1). They are larger than the real ones, to stay readable."""
    tall, step = .6, .59 / r
    for k, c in enumerate(text):
        turn = (k - (len(text) - 1) / 2) * step
        wide = .43 if c in "MW" else .3
        def spot(u, v):
            u, v = (u - .5) * wide, r * way + (v - .5) * (tall - .15)
            t = turn * way
            return x + u * math.cos(t) + v * math.sin(t), z - u * math.sin(t) + v * math.cos(t)
        for p, q in STROKES[c].split():
            p, q = (spot(int(i) % 3 / 2, int(i) // 3 / 2) for i in (p, q))
            stroke(m, wall, p, q, .15, MAROON, 1)


def rim(m, outline, thick, low, high, color):
    """A low wall along the inside of a roof's edge."""
    n, inner = len(outline), []
    for k, (x, y) in enumerate(outline):
        ways = []
        for a, b in ((outline[k - 1], (x, y)), ((x, y), outline[(k + 1) % n])):
            d = math.dist(a, b)
            ways.append(((a[1] - b[1]) / d, (b[0] - a[0]) / d))
        (a, b), (c, d) = ways
        k = thick / (1 + a * c + b * d)
        inner.append((x + (a + c) * k, y + (b + d) * k))
    for k in range(n):
        a, b, c, d = outline[k], outline[(k + 1) % n], inner[(k + 1) % n], inner[k]
        m.face([(*a, low), (*b, low), (*b, high), (*a, high)], color)
        m.face([(*c, low), (*d, low), (*d, high), (*c, high)], color)
        m.face([(*a, high), (*b, high), (*c, high), (*d, high)], color)


def draw(m, plain):
    whole = [(W, S), (E, S), *NOTCH, *BACK[0:]]
    m.prism([(W, S + .6), (E, S + .6), *NOTCH, *BACK], -1, BELT, CREAM)
    m.box(0, S + .3, E - W, .6, -1, BELT, BRICK)
    m.prism(whole, BELT, TOP, CREAM, ROOF)
    rim(m, whole, .35, TOP, CAP, TRIM)
    front, side, right = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S)), Wall(m, (E, S), (E, -13.1))

    # The raised middle, and the caps and belt. West of the side's yard stands a neighbor.
    m.box(0, S + .2, 5.5, .4, CAP, MIDDLE - .3, CREAM)
    m.box(0, S + .1, 5.7, .8, MIDDLE - .3, MIDDLE, TRIM)
    yard = N - .7
    for wall, x0, x1 in ((front, 0, front.long), (side, yard, side.long)):
        wall.block(x0, x1, CAP - .35, CAP, .25, TRIM)
        wall.block(x0, x1, BELT, BELT + .35, .25, TRIM)
    for low in (BELT, CAP - .35):
        m.box(W - .125, S - .125, .25, .25, low, low + .35, TRIM)
    side.flat(0, yard, CAP - .35, CAP, TRIM)
    side.flat(yard, side.long, -.9, 1.1, BASE)
    right.flat(0, 4, BELT, BELT + .35, TRIM)
    if not plain:
        front.flat(0, front.long, 6.28, 6.4, JOINT)
        side.flat(0, 28.3, 6.28, 6.4, JOINT)

    for k, (a, b) in enumerate(BAYS):
        arched(m, front, a - .25, b + .25, 3.75, 4.3, 5, ARCH, 1)
        arched(m, front, a, b, 3.75, 4.25, 4.75, GLASS, 2)
        front.awning(dict(color=AWNING, out=.95), a - .1, b + .1, 2.95, 3.8, plain)
        low = .1 if k == 1 else 1.2
        front.flat(a, b, low, 2.95, FRAME)
        if plain:
            front.flat(a + .1, b - .1, low + .1, 2.9, GLASS, 2)
            continue
        for j in range(1, 6):
            x = a + (b - a) * j / 6
            front.flat(x - .06, x + .06, 3.75, rise(j / 3 - 1, 4.25, 4.75), FRAME, 3)
        # Most of the middle opening is behind the tent in the street: its doors are a guess.
        n = 4 if k == 1 else 3
        for j in range(n):
            x, y = a + (b - a) * j / n + .1, a + (b - a) * (j + 1) / n - .1
            front.flat(x, y, low + (.3 if k == 1 else .12), 2.9, GLASS, 2)
    for x0, x1 in ((0, 5.8), (9.4, front.long)):
        front.flat(x0, x1, -.9, 1.1, BASE)

    m.box(4.9, S - .75, .3, .9, 5.05, 7.95, AWNING)  # the blade sign, whose letters no photo shows
    # The round sign and the parking board, whose words are too small to draw.
    script(m, side, 30.6, 3.3, 1.35, .16, 1)
    side.flat(28.6, 33.4, 5.65, 7.25, FRAME, out=.4)
    side.flat(28.75, 33.25, 5.8, 7.1, BOARD, out=.55)
    m.face([side.at(x, z, .7) for x, z in ((29, 6.45), (29.5, 6), (29.5, 6.2), (31.9, 6.2), (31.9, 6.7), (29.5, 6.7), (29.5, 6.9))], ARROW)
    if plain:
        return
    script(m, side, 32.6, 6.45, .75, .15, 4.7)
    around(m, side, "ALAMEDA", 30.6, 3.22, 1.5, 1)
    around(m, side, "BREWING", 30.6, 3.22, 1.5, -1)
    for x in (5, 10.2):  # lamps between the arches
        front.block(x - .12, x + .12, 2.4, 2.95, .3, FRAME)
