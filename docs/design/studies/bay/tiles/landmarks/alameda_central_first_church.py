"""First Church of Christ, Scientist, Alameda: a pale classical church on a lawn. The long front on Walnut Street is at -y, and Central
Avenue is at +x. People know it by
- the tall hall's low gable, which runs out level to both sides, with a wide arched window in its middle,
- the heavy gray cornice on both sides of that window, stopped by two carved ornaments,
- the long low front with a row of dark windows, and a porch with a column at its right end,
- the low reading room at the left, with two windows and a vent over each, and a bowed shop window on the lawn side,
- six tall columns over broad steps on Central Avenue."""
import math
from landmarks import kit

PLACE = (-122.247483, 37.765853)
TURN = 61.6
SITE = [(-19, -20.3), (-8, -20.3), (-8, -13.6), (19.6, -13.6), (19.6, -5.6), (24.6, -5.6), (24.6, 15.6), (20, 15.6), (20, 18.6), (-15, 18.6), (-20, 7), (-19.4, 0), (-17, -8), (-19, -8)]
MACHINES = [(-0.9, -4.4, 6.7, 1.3, 12.7, 13.5), (-1.8, 14.4, 6.0, 1.7, 11.8, 12.4), (1.9, 5.2, 1.2, 5.3, 12.7, 13.3), (6.2, 3.4, 1.6, 1.6, 12.3, 13.0), (6.1, 5.9, 1.6, 2.5, 12.3, 12.9)]
OUTLINE = [(-17.4, -18.9), (-9.7, -18.9), (-9.7, -11.7), (17.4, -12), (17.4, -6.8), (19.2, -6.8), (19.2, -4), (20.8, -4), (20.8, 14.2), (19.2, 14.2), (19.2, 17),
           (-13, 17), (-13, 14.4), (-15.9, 14.4), (-18.8, 6), (-18.2, 0), (-15.9, -6.5), (-13.5, -6.5), (-13.5, -10.5), (-17.4, -10.5)]

MACHINES: list = []  # the scan shows only the slopes of the roof behind its raised edges

WALL, TRIM, SHADE, ROOF = "ddd8cb", "ebe7dc", "a9a99d", "d4d4d4"
FRAME, GLASS, DOOR, STEP = "c4bfb0", "19394e", "8f8c80", "c9c2b4"

W, E, S, N, RIDGE = -7, 19.2, -6.8, 17, 3.9  # the hall
LOW, RIGHT = -11.7, -12  # the low front's wall, and its right part's
GABLE = [(W, 11.9), (-3.4, 12.2), (-2.2, 12.5), (RIDGE, 14.1), (10.2, 12.4), (11.4, 12.2), (E, 12.2)]


def slab(m, shape, y0, y1, low, color, top):
    """An upright wall across the building under a line of points (x, z)."""
    for (a, p), (b, q) in zip(shape, shape[1:]):
        m.face([(a, y0, low), (b, y0, low), (b, y0, q), (a, y0, p)], color)
        m.face([(b, y1, low), (a, y1, low), (a, y1, p), (b, y1, q)], color)
        m.face([(a, y0, p), (b, y0, q), (b, y1, q), (a, y1, p)], top)
    (a, p), (b, q) = shape[0], shape[-1]
    m.face([(a, y1, low), (a, y0, low), (a, y0, p), (a, y1, p)], color)
    m.face([(b, y0, low), (b, y1, low), (b, y1, q), (b, y0, q)], color)


def strip(m, shape, tall, y, out, color):
    """A molding that follows a line of points, its top on them."""
    for (a, p), (b, q) in zip(shape, shape[1:]):
        f = [(a, y - out, p - tall), (b, y - out, q - tall), (b, y - out, q), (a, y - out, p)]
        m.face(f, color)
        m.face([f[3], f[2], (b, y, q), (a, y, p)], color)
        m.face([(a, y, p - tall), (b, y, q - tall), f[1], f[0]], color)


def arched(m, x0, x1, low, spring, top, y, color, n=10):
    """A flat face with a low round top."""
    r, c = (x1 - x0) / 2, (x0 + x1) / 2
    m.face([(x0, y, low), (x1, y, low)] + [(c + r * math.cos(math.pi * k / n), y, spring + (top - spring) * math.sin(math.pi * k / n)) for k in range(n + 1)], color)


def window(w, x, wide, low, high, plain, cross=.68):
    """Dark panes in a pale frame, with a post and a bar near the top."""
    if plain:
        return w.flat(x - wide / 2, x + wide / 2, low, high, GLASS)
    w.flat(x - wide / 2 - .12, x + wide / 2 + .12, low - .12, high + .1, FRAME)
    w.flat(x - wide / 2, x + wide / 2, low, high, GLASS, 2)
    w.flat(x - .06, x + .06, low, high, FRAME, 3)
    z = low + (high - low) * cross
    w.flat(x - wide / 2, x + wide / 2, z - .06, z + .06, FRAME, 3)
    w.block(x - wide / 2 - .2, x + wide / 2 + .2, low - .3, low - .12, .25, TRIM)


def hall(m, plain):
    foot = [(W, S + .4), (E, S + .4), (E, N), (W, N)]
    m.loft([(*p, -1) for p in foot], [(*p, 9.4) for p in foot], WALL)
    a, b = S + .4, N - .4
    m.face([(W, a, 10.8), (RIDGE, a, 13.7), (RIDGE, b, 13.7), (W, b, 10.8)], ROOF)
    m.face([(RIDGE, a, 13.7), (E - .4, a, 9.5), (E - .4, b, 9.5), (RIDGE, b, 13.7)], ROOF)
    m.face([(W, b, 9.3), (W, a, 9.3), (W, a, 10.8), (W, b, 10.8)], WALL)
    slab(m, GABLE, S, S + .5, -1, WALL, TRIM)
    slab(m, [(W, 10.9), (RIDGE, 13.8), (E, 10.6)], N - .5, N, 9.3, WALL, TRIM)
    m.box(E - .25, (S + N) / 2, .5, N - S - .8, 9.3, 12.2, WALL, TRIM)
    front = kit.Wall(m, (W, S), (E, S))
    # The arched window, in three parts.
    c = RIDGE - W
    if not plain:
        arched(m, RIDGE - 3.1, RIDGE + 3.1, 5.4, 7.9, 9.7, S - .15, TRIM)
    arched(m, RIDGE - 2.7, RIDGE + 2.7, 5.9, 7.9, 9.3, S - .3, GLASS, 4 if plain else 10)
    # The gray band and cornice, which stop beside the window and go round the corner.
    sides = ((.4, c - 3.3), (c + 3.3, E - W - .5))  # the corner itself is the portico's
    for x0, x1 in sides:
        front.block(x0, x1, 7.8, 8.9, .15, SHADE)
        front.block(x0, x1, 8.9, 9.2, .65, TRIM if plain else SHADE)
    for o, low, high, color in ((.15, 7.8, 8.9, SHADE), (.65, 8.9, 9.2, SHADE), (.85, 9.2, 9.4, TRIM)):
        m.box(W + (.6 - o) / 2, S + (1 - o) / 2, .6 + o, 1 + o, low, high, color)
    if plain:
        return
    strip(m, GABLE, .3, S, .2, TRIM)
    for x in (RIDGE - 1.35, RIDGE + 1.35):
        m.panel((x - .15, S), (x + .15, S), 5.9, 9.05, TRIM, .45)
    for z in (6.9, 8):
        m.panel((RIDGE - 2.6, S), (RIDGE + 2.6, S), z - .06, z + .06, TRIM, .45)
    for x0, x1 in sides:
        front.block(x0, x1, 9.2, 9.4, .85, TRIM)
        for k in range(int((x1 - x0) / .5)):  # the row of small blocks under the cornice
            front.flat(x0 + .1 + k * .5, x0 + .35 + k * .5, 8.62, 8.82, TRIM, 2)
    for x in (c - 3.85, c + 3.85):
        front.block(x - .5, x + .5, 5.3, 8.9, .3, SHADE)
        front.block(x - .5, x + .5, 9.4, 9.75, .5, SHADE)
        front.block(x - .38, x + .38, 9.75, 10.15, .4, SHADE)
        front.block(x - .18, x + .18, 10.15, 10.5, .35, SHADE)
    window(front, 18.1 - W, .9, 1.7, 3.6, plain)


def portico(m, plain):
    """Central Avenue's columns. No photo sees behind them, so the wall there is plain."""
    x0, x1, y0, y1 = E - .35, 20.8, -4, 14.2
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, -1, 1.4, WALL, STEP)
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, 7.6, 12.2, WALL, TRIM)
    for y in (y0 + .9, y1 - .9):
        m.box((x0 + x1) / 2, y, x1 - x0, 1.8, 1.4, 7.6, WALL)
    for k in range(6):
        y = y0 + 2.75 + k * (y1 - y0 - 5.5) / 5
        m.taper(x1 - .55, y, .45, .38, 1.4, 7.6, TRIM, 4 if plain else 10, 45)
        if not plain:
            m.box(x1 - .55, y, 1, 1, 7.15, 7.6, TRIM)
            m.box(x1 - .55, y, 1, 1, 1.4, 1.65, TRIM)
    # The cornice goes round the hall's corner and the columns.
    for o, low, high, color in ((.15, 7.8, 8.9, SHADE), (.65, 8.9, 9.2, SHADE), (.85, 9.2, 9.4, TRIM))[:2 if plain else 3]:
        at = E + o - .15
        m.box((at + x1 + o) / 2, (y0 + y1) / 2, x1 + o - at, y1 - y0 + 2 * o, low, high, color)
        m.box(E - .9 + (o + .9) / 2, (S + N) / 2, o + .9, N - S + 2 * o, low, high, color)
    if not plain:
        m.box((E + .1 + x1 + .2) / 2, (y0 + y1) / 2, x1 + .1 - E, y1 - y0 + .4, 11.9, 12.25, TRIM)
        m.box(E - .25, (S + N) / 2, .9, N - S + .3, 11.9, 12.25, TRIM)
    # Steps between low walls.
    n = 2 if plain else 7
    for k in range(n):
        m.box(x1 + (k + 1) * 2.8 / n / 2, 5.1, (k + 1) * 2.8 / n, 14, -1, 1.4 - 1.4 * k / n - (.05 if k else .02), STEP)
    for y in (-2.3, 12.5):
        m.box(x1 + 1.4, y, 2.8, .8, -1, 1.1, WALL, TRIM)


def low_front(m, plain):
    k = -9.7  # where the reading room's wall meets it
    m.box((k - 1 + 11) / 2, (LOW + S) / 2, 12 - k, S - LOW, -1, 4.9, WALL, ROOF)
    m.box((k + 11) / 2, LOW + .25, 11 - k, .5, 4.8, 5.4, WALL, TRIM)
    # The right part, with the porch open to the east at its end.
    px, py, floor, lid = 14.9, RIGHT + .5, 1.2, 4.2
    m.prism([(11, RIGHT), (17.4, RIGHT), (17.4, py), (px, py), (px, S), (11, S)], floor - .1, lid, WALL)
    m.box(14.2, (RIGHT + S) / 2, 6.4, S - RIGHT, -1, floor, WALL, STEP)
    m.box(14.2, (RIGHT + S) / 2, 6.4, S - RIGHT, lid, 5.5, WALL, ROOF)
    m.box(14, (RIGHT + S) / 2 + .5, 5.6, S - RIGHT - 1, 5.4, 6.4, WALL, ROOF)
    m.box(16.95, RIGHT + .6, .9, 1.2, floor, lid, WALL)
    m.box(17, S - .4, .7, .8, floor, lid, WALL)
    m.taper(16.95, S - 1.35, .36, .31, floor, lid, TRIM, 4 if plain else 10)
    m.panel((px, py), (px, S), floor, lid, SHADE, .15)
    # The entry's raised wall at the left end.
    m.box(k + 2.3, LOW + 1, 4.6, 2, 4.8, 6, WALL, TRIM)

    left, right = kit.Wall(m, (k, LOW), (11, LOW)), kit.Wall(m, (11, RIGHT), (17.4, RIGHT))
    for x in range(7):
        window(left, -4.1 + 2.37 * x - k, 1, 1.4, 3.3, plain)
    for x in (12.9, 15):
        window(right, x - 11, 1.35, 1.4, 3.4, plain)
    left.flat(1.5, 3.3, .2, 3.4, DOOR if plain else GLASS)
    side = kit.Wall(m, (17.4, RIGHT), (17.4, S))
    if plain:
        left.block(0, 11 - k, 4.8, 5, .4, TRIM)
        return
    # Moldings: cornice, the band it rests on, and the foot.
    left.block(4.75, 11 - k, 5.2, 5.42, .45, TRIM)
    left.block(4.75, 11 - k, 4.75, 4.9, .2, TRIM)
    left.block(4.75, 11 - k, -1, 1, .2, WALL, TRIM)
    for w in (right, side):
        w.block(0, w.long, 5.15, 5.5, .5, TRIM)
        w.block(0, w.long, 4.45, 4.65, .25, TRIM)
    right.block(0, right.long, -1, 1, .25, WALL, TRIM)
    for x in (.15, 5.75):
        right.block(x, x + .5, 1, 4.45, .2, TRIM)
    # Pierced grilles over every other window, and plain panels between.
    for x in range(7):
        u = -4.1 + 2.37 * x - k
        left.flat(u - .5, u + .5, 4, 4.45, SHADE if x % 2 else TRIM)
    # The entry: double pilasters, a carved panel and a pair of doors deep in the wall.
    for x in (.15, .75, 3.6, 4.2):
        left.block(x, x + .42, -1, 4.6, .3, TRIM)
    left.block(0, 4.75, 4.6, 5.25, .35, WALL, TRIM)
    left.block(0, 4.75, 5.25, 5.45, .6, TRIM)
    left.flat(1.5, 3.3, 3.6, 4.35, SHADE)
    for x in (1.68, 2.45):
        left.flat(x, x + .67, .2, 2.5, TRIM, 2)
        left.flat(x + .17, x + .5, 1.2, 2.2, GLASS, 3)
    # The porch's steps and rails.
    for i in range(3):
        m.box(17.4 + .2 * (i + 1), -8.6, .4 * (i + 1), 2, -1, floor - .3 - .3 * i, STEP)
    for y in (-9.5, -7.7):
        m.rod((17.5, y, 2), (18.7, y, 1.1), .06, SHADE, 4)
        m.rod((18.7, y, 1.1), (18.7, y, -.5), .06, SHADE, 4)


def reading_room(m, plain):
    x0, x1, y0, y1 = -17.4, -9.7, -18.9, -10.5
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, -1, 5.2, WALL, ROOF)
    for a, b, wide, deep in ((-13.55, y0 + .2, x1 - x0, .4), (-13.55, y1 - .2, x1 - x0, .4), (x0 + .2, -14.7, .4, 7.6), (x1 - .2, -14.7, .4, 7.6)):
        m.box(a, b, wide, deep, 5.1, 5.8, WALL, TRIM)
    front, lawn = kit.Wall(m, (x0, y0), (x1, y0)), kit.Wall(m, (x1, y0), (x1, LOW))
    for x in (2.25, 5.3):
        window(front, x, 1.05, 1.3, 3.5, plain)
        if not plain:
            front.flat(x - .55, x + .55, 3.95, 4.55, TRIM)
            for z in (4.05, 4.3):
                front.flat(x - .45, x + .45, z, z + .15, "6f6e66", 2)
    # The bowed window on the lawn side, in five parts under a curved hood.
    bow = lambda s, o=0: (x1 + o + .5 * math.sin(math.pi * s), y0 + 1.5 + 3.6 * s)
    n = 1 if plain else 5
    if plain:
        lawn.flat(1.7, 4.9, 1.2, 3.4, GLASS)
    else:
        ring = [bow(k / n) for k in range(n + 1)] + [(x1 - .1, y0 + 5.1), (x1 - .1, y0 + 1.5)]
        m.prism(ring, -1, 4, WALL)
        hood = [bow(k / n, .3) for k in range(n + 1)] + [(x1 - .1, y0 + 5.1), (x1 - .1, y0 + 1.5)]
        m.prism(hood, 4, 4.25, TRIM)
        for k in range(n):
            a, b = bow(k / n), bow((k + 1) / n)
            at = lambda s: (a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s)
            m.panel(at(.0), at(1), 1.1, 3.4, FRAME, .15)
            m.panel(at(.12), at(.88), 1.2, 2.65, GLASS, .3)
            m.panel(at(.12), at(.88), 2.8, 3.3, GLASS, .3)
            m.panel(at(.0), at(1), 3.6, 3.8, SHADE, .15)  # its lettering, as a band
        for w in (front, lawn):
            w.block(0, w.long, 5.6, 5.82, .3, TRIM)
            w.block(0, w.long, 5.05, 5.17, .15, TRIM)
        lawn.block(5.5, 6.9, 2.75, 2.95, .8, SHADE)
    lawn.flat(5.75, 6.65, .2, 2.6, DOOR)


def draw(m, plain):
    hall(m, plain)
    portico(m, plain)
    low_front(m, plain)
    reading_room(m, plain)
    # The bowed wing behind, as the scan has it. No photo shows it.
    m.prism([(-15.9, -6.5), (W + .1, -6.5), (W + .1, 14.4), (-15.9, 14.4), (-18, 9), (-18.8, 6), (-18.7, 3), (-18.2, 0)], -1, 7.4, WALL, ROOF)
    m.box(-10, 15.6, 6.2, 2.8, -1, 4.3, WALL, ROOF)
    m.box(-11.5, -8.6, 4.2, 4.6, -1, 5, WALL, ROOF)
