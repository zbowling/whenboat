"""Brick shops on Central Avenue. Known by: the curved parapet with its dark coping and the blank white arched panel under it; a short
tiled roof on brackets at each end; white-framed brick piers; a band of dark windows over the shopfronts; the long bare brick wall with
steel straps along the parking lot, at +x; and the low round roof behind the front. The front is at -y. No photo shows the back."""
import math
from landmarks.kit import Wall

PLACE = (-122.243582, 37.764181)
TURN = 152.0
SITE = [(-10.5, -22.8), (-10.5, 22.8), (10.5, 22.8), (10.5, -22.8)]
MACHINES = [(-2.3, -18.6, 2.7, 0.7, 6.0, 6.8)]
MACHINES: list = []  # the scan's find is the front parapet; the real ones are in draw
OUTLINE = [(-9.0, -21.3), (9.0, -21.3), (9.0, 21.3), (-9.0, 21.3)]

BRICK, RED, WHITE, DARK = "bb946c", "aa7c63", "e8e3da", "564e48"
TILE, RIDGE, FRAME, FOOT, GLASS, ROOF = "98695a", "ab7d6b", "4b4642", "4a5048", "19394e", "d4d4d4"
F, B = -21.0, -20.4  # the front wall; its piers stand out to -21.3
PIERS = ((-9, -8.1), (-5.4, -4.6), (4.6, 5.4), (8.1, 9))
BAYS = ((-8.1, -5.4), (5.4, 8.1))


def crest(x):
    """The parapet's top: level at its ends, round in the middle."""
    return 7.4 + (.82 * ((1 + math.cos(math.pi * x / 3.9)) / 2) ** .65 if abs(x) < 3.9 else 0)


def front(m, plain):
    """The parapet's middle and its coping, which covers the inner piers too, and the arched panel."""
    n = 8 if plain else 22
    xs = [-3.9 + 7.8 * k / n for k in range(n + 1)]
    for a, b in zip([-4.6, *xs], [*xs, 4.6]):
        m.face([(a, F, 4.5), (b, F, 4.5), (b, F, crest(b)), (a, F, crest(a))], BRICK)
        m.face([(b, B, 5), (a, B, 5), (a, B, crest(a)), (b, B, crest(b))], RED)
    xs, o, i = [-5.55, *xs, 5.55], F - .5, B + .15
    m.loft([(x, o, crest(x) - .22) for x in xs] + [(x, i, crest(x) - .22) for x in xs[::-1]],
           [(x, o, crest(x)) for x in xs] + [(x, i, crest(x)) for x in xs[::-1]], DARK)
    for a, b in zip(xs, xs[1:]):
        p, q = crest(a), crest(b)
        m.face([(a, o, p), (b, o, q), (b, i, q), (a, i, p)], DARK)
        m.face([(b, o, q - .22), (a, o, p - .22), (a, i, p - .22), (b, i, q - .22)], DARK)

    def arch(wide, low, spring, high, out, color):
        k = 6 if plain else 16
        top = lambda t: spring + (high - spring) * (1 - t * t) ** .8
        for j in range(k):
            t, u = 2 * j / k - 1, 2 * (j + 1) / k - 1
            m.face([(t * wide, F - out, low), (u * wide, F - out, low), (u * wide, F - out, top(u)), (t * wide, F - out, top(t))], color)

    arch(4.25, 5.35, 6.35, 7.6, .15, WHITE)
    if not plain:
        arch(4.0, 5.57, 6.27, 7.38, .3, BRICK)
        arch(3.82, 5.75, 6.18, 7.2, .45, WHITE)


def shops(m, w, plain):
    """Glass over a dark foot, the white band with diamonds, and the row of windows above it."""
    for x0, x1, panes in ((-8.1, -5.4, 3), (-4.6, 4.6, 9), (5.4, 8.1, 3)):
        a, b = x0 + 9, x1 + 9
        w.flat(a, b, -.5, .55, FOOT)
        w.flat(a, b, .55, 2.72, FRAME)
        w.flat(a, b, 2.72, 3.28, WHITE)
        w.flat(a, b, 3.28, 4.6, FRAME)
        w.flat(a, b, 4.6, 4.75, WHITE)
        if plain:
            w.flat(a + .1, b - .1, .6, 2.65, GLASS, 2)
            w.flat(a + .1, b - .1, 3.42, 4.55, GLASS, 2)
            continue
        step = (b - a) / panes
        for k in range(panes):
            w.flat(a + k * step + .07, a + (k + 1) * step - .07, 3.44, 4.52, GLASS, 2)
    if plain:
        return
    # Each shop's windows and doors, left to right: from, to and foot.
    for x0, x1, low in ((-8, -6.72, .65), (-6.58, -5.5, .65), (-4.5, -3.35, .65), (-3.2, -2.1, .65), (-1.95, -1.5, .1), (-1.35, -.15, .65),
                        (.15, 1.5, .65), (1.65, 2.25, .1), (2.4, 3.25, .1), (3.4, 4.5, .65), (5.5, 6.4, .1), (6.6, 8, .65)):
        w.flat(x0 + 9, x1 + 9, low, 2.6 if low > .5 else 2.1, GLASS, 2)
        if low < .5:
            w.flat(x0 + 9, x1 + 9, 2.25, 2.6, GLASS, 2)
    for x in (-6.75, -2.3, 2.3, 6.75):
        m.face([(x - .2, F - .3, 3), (x, F - .3, 2.8), (x + .2, F - .3, 3), (x, F - .3, 3.2)], FRAME)


def piers(m, w, plain):
    for k, (x0, x1) in enumerate(PIERS):
        a, b, end = x0 + 9, x1 + 9, k in (0, 3)
        top = 7.28 if end else 7.28
        m.box((x0 + x1) / 2, (F - .3 + B) / 2, x1 - x0, B - F + .3, -1, top, BRICK)
        w.flat(a + .1, b - .1, 2.72, 4.75, WHITE, out=.45)
        w.flat(a + .03, b - .03, 5.35, 7.15, WHITE, out=.45)
        if end:
            m.box((x0 + x1) / 2, (F - .45 + B) / 2, x1 - x0, B - F + .45, 7.28, 7.52, DARK)
        if plain:
            continue
        w.flat(a + .2, b - .2, 5.52, 6.97, BRICK, out=.6)
        w.flat(a, b, -.5, .55, FOOT, out=.45)
        x = (x0 + x1) / 2
        m.face([(x - .32, F - .6, 4.75), (x + .32, F - .6, 4.75), (x, F - .6, 5.12)], DARK)


def eaves(m, w, plain):
    """The short tiled roof over each end bay."""
    for x0, x1 in BAYS:
        a, b = x0 + 9, x1 + 9
        m.box((x0 + x1) / 2, (F + B) / 2, x1 - x0 + .4, B - F, 4.5, 7.25, BRICK)
        w.flat(a + .05, b - .05, 5.4, 6.1, WHITE)
        w.block(a, b, 6.36, 6.55, .6, WHITE)
        w.tiles({"color": TILE, "out": .75}, a, b, 6.56, 7.25, plain)
        if plain:
            continue
        x = (x0 + x1) / 2 + 9
        w.flat(x - .15, x + .15, 5.6, 5.9, BRICK, 2)
        for k in range(6):
            s = a + .2 + (b - a - .4) * k / 5
            w.block(s - .07, s + .07, 6.14, 6.36, .5, FRAME)
        for k in range(8):
            s = x0 + .17 + (x1 - x0 - .34) * k / 7
            m.rod((s, F - .76, 6.6), (s, F - .03, 7.28), .09, RIDGE, 4)


def lot_side(m, plain):
    """The bare wall along the parking lot: steel straps, a door and narrow windows between them, and the shops' signs near the street."""
    w = Wall(m, (9, -21.3), (9, 21.3))
    for k in range(6):  # the last two are behind trees in the photos
        s = 15.3 + 4 * k
        w.flat(s - .17, s + .17, -.5, 5.5, "6f5147")
        if k in (1, 2, 3):
            w.flat(s - 1.55, s - .65, 1.95, 3.75, WHITE)
            w.flat(s - 1.4, s - .8, 2.1, 3.6, GLASS, 2)
    w.flat(13.7, 14.7, -.5, 2.05, "7d5a50")
    w.flat(13.7, 14.7, 2.15, 3.8, FRAME)
    w.flat(13.85, 14.55, 2.3, 3.65, GLASS, 2)
    for low, high, color in ((3.95, 4.5, "c9604c"), (3.35, 3.85, FRAME), (2.8, 3.25, "84906f"), (1.95, 2.5, FRAME), (1.5, 1.85, FRAME)):
        w.flat(1.2, 2.85, low, high, color if plain else WHITE)
        if not plain:
            w.flat(1.3, 2.75, low + .08, high - .08, color, 2)


def draw(m, plain):
    # The long brick body, its low parapets and the round roof, which ends in a slope before the flat part at the back.
    m.box(0, (F + B) / 2, 17, B - F, -1, 5, BRICK)
    N, wall, inner = 21.3, 9, 8.6  # faces one by one, since the front is hidden behind the shops
    for a, b in (((wall, B), (wall, N)), ((wall, N), (-wall, N)), ((-wall, N), (-wall, B))):
        m.face([(*a, -1), (*b, -1), (*b, 6.6), (*a, 6.6)], RED)
    for a, b in (((inner, N - .4), (inner, B)), ((-inner, N - .4), (inner, N - .4)), ((-inner, B), (-inner, N - .4))):
        m.face([(*a, 5.9), (*b, 5.9), (*b, 6.6), (*a, 6.6)], RED)
    for x0, x1, y0 in ((-wall, -inner, B), (inner, wall, B), (-inner, inner, N - .4)):
        m.face([(x0, y0, 6.6), (x1, y0, 6.6), (x1, N, 6.6), (x0, N, 6.6)], DARK)
    m.face([(-inner, B, 6), (inner, B, 6), (inner, N - .4, 6), (-inner, N - .4, 6)], ROOF)
    half = [(8.6, 6.2), (5.7, 7.1), (2.9, 7.95), (1.2, 8.45)]
    bow = [(-x, z) for x, z in half] + [(0, 8.7)] + half[::-1]
    for (a, p), (b, q) in zip(bow, bow[1:]):
        m.face([(a, B, 6.05), (b, B, 6.05), (b, -17, q), (a, -17, p)], ROOF)
        m.face([(a, -17, p), (b, -17, q), (b, 13, q), (a, 13, p)], ROOF)
        m.face([(a, 13, p), (b, 13, q), (b, 14.8, 6.05), (a, 14.8, 6.05)], ROOF)
    for x in (-8.35, 8.35):  # the brick stacks behind the end piers
        m.box(x, -20.05, .85, 1.1, 5.9, 7.1, RED)
    if not plain:  # from the scan; the large one is in the photo from the parking lot
        m.box(5.1, -10, 2, 2.2, 6.8, 8.2, "988e7e", "b9b2a4")
        for x, y, wide, deep, low, high in ((-6.7, 7.8, .9, 1.1, 6.5, 7.6), (-6.7, 5.1, .9, 1.6, 6.5, 7.5), (-6.7, -8.4, 1.1, 1.8, 6.5, 8.2), (-4.5, -10.6, .7, 1.8, 7.2, 8.1)):
            m.machine(x, y, wide, deep, low, high)

    w = Wall(m, (-9, F), (9, F))
    front(m, plain)
    shops(m, w, plain)
    piers(m, w, plain)
    eaves(m, w, plain)
    lot_side(m, plain)
    w.flat(.15, 17.85, 4.77, 4.95, DARK, out=.45)
    for x, low, high, out, color in ((-.5, 3.1, 4.95, 1.2, FRAME), (-5, 3.45, 4.5, 1.1, WHITE), (8.6, 3.3, 4.2, .9, "84906f")):
        w.blade({"out": out, "back": color}, x + 8.9, x + 9.1, low, high, plain)
