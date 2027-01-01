"""The Launch Apartments: four floors around courtyards. The long front is on the street at -y; the corner frame is at -x.
Known by: gray-white blocks that step forward, wood-striped boxes on them, dark recesses with balconies between, the long striped
entrance block raised over a glass lobby and a passage, the word LAUNCH beside it, the PARKING entrance, and the tall light corner frame."""
from landmarks import kit

PLACE = (-122.251138, 37.776054)
TURN = 331.8
SITE = [(-19.1, 31.3), (-18.3, 47.6), (7.1, 47.6), (7.0, 20.4), (8.4, 19.0), (19.5, 18.9), (21.6, 20.4), (20.8, 45.7), (47.0, 46.6), (47.8, 20.6), (50.3, 17.2), (54.6, 17.1), (57.3, 19.8), (57.2, 46.8), (82.3, 46.8), (82.4, -35.1), (71.5, -35.1), (71.5, -47.6), (-82.3, -47.6), (-82.4, 47.6), (-55.7, 47.6), (-55.6, 32.9), (-54.7, 31.9)]
MACHINES = [(66.8, -44.7, 2.9, 0.7, 14.3, 16.3), (59.4, -44.7, 1.6, 0.7, 14.3, 15.1), (67.8, -30.7, 2.7, 0.7, 13.6, 15.6), (71.1, -21.1, 3.4, 6.5, 13.6, 15.6), (63.2, -24.5, 0.9, 1.6, -102.5, -101.2), (64.8, -22.0, 2.5, 1.6, -102.5, -101.7), (60.8, -20.3, 1.4, 2.5, -102.5, -101.9), (18.2, -41.8, 2.0, 0.9, 13.6, 14.4), (47.3, -14.4, 1.3, 3.8, -102.5, -100.5), (51.8, -12.5, 2.9, 2.9, -102.5, -100.5), (46.4, -11.2, 2.0, 1.4, -102.5, -101.6), (49.2, -8.0, 2.9, 1.8, -102.5, -100.5), (54.2, -4.2, 3.3, 3.2, -102.5, -100.5), (24.4, -20.3, 0.9, 1.8, -102.5, -100.7), (58.0, 0.2, 5.3, 4.4, -102.5, -100.5), (-1.2, -27.1, 1.4, 3.1, 13.6, 14.7), (47.8, -1.7, 0.9, 1.6, -102.5, -101.7), (63.6, 7.9, 6.3, 2.4, 13.6, 14.5), (-21.4, -36.5, 1.1, 1.1, 13.6, 14.2), (64.2, 11.5, 6.7, 3.5, 13.6, 15.6), (-21.1, -33.7, 0.7, 2.2, 13.6, 14.2), (56.1, 7.9, 1.6, 1.8, 13.6, 14.5), (22.5, -7.0, 0.7, 2.2, -102.5, -101.5), (56.0, 11.8, 1.6, 2.9, 13.6, 14.8), (48.4, 10.8, 5.6, 2.8, 13.6, 14.4), (42.8, 11.2, 6.0, 6.1, 13.6, 14.4), (-1.4, -13.1, 1.4, 3.8, 13.6, 14.7), (78.4, 33.4, 2.0, 1.8, 13.6, 14.3), (-21.2, -19.5, 2.5, 1.6, 13.6, 14.5), (-25.6, -22.0, 1.1, 1.4, 13.6, 14.4), (-0.4, -8.0, 1.4, 1.1, 13.6, 14.2), (28.3, 8.2, 2.7, 0.9, 13.6, 14.1), (-24.9, -17.8, 2.3, 2.0, 13.6, 14.4), (78.4, 39.2, 2.2, 4.1, 13.6, 14.8), (23.3, 8.8, 2.7, 1.6, 13.6, 14.1), (-39.6, -23.5, 1.6, 0.9, 13.6, 14.3), (-28.5, -17.9, 2.2, 1.1, 13.6, 14.2), (64.0, 35.0, 3.4, 3.6, 13.6, 14.4), (-45.7, -24.0, 2.0, 0.7, 13.6, 14.3), (-33.5, -14.4, 6.3, 3.5, 13.6, 15.5), (43.6, 27.3, 2.2, 1.6, 13.6, 14.3), (-50.6, -21.9, 1.1, 1.6, 13.6, 14.2), (-24.0, -6.2, 3.8, 3.4, 13.6, 14.6), (-22.2, -3.0, 3.1, 2.9, 13.6, 14.3), (42.0, 31.4, 2.0, 1.4, 13.6, 14.7), (-22.0, 1.2, 4.7, 4.9, 13.6, 14.6), (34.5, 29.7, 2.9, 1.2, 13.6, 14.3), (29.1, 30.0, 4.7, 2.3, 13.6, 14.2), (-74.9, -25.5, 1.1, 2.0, 13.6, 14.6), (-3.1, 13.1, 2.5, 2.2, 13.6, 14.9), (-54.7, -14.7, 0.9, 1.6, 13.6, 14.2), (38.6, 39.1, 2.3, 4.4, 13.6, 14.2), (-18.8, 7.8, 1.2, 2.7, 13.6, 14.6), (-37.3, 0.5, 4.1, 3.5, 13.6, 14.6), (-77.7, -22.5, 1.6, 2.0, 13.6, 15.6), (27.9, 34.6, 2.9, 2.3, 13.6, 14.3), (-17.4, 12.1, 1.6, 2.9, 13.6, 14.3), (30.2, 37.1, 1.1, 1.3, 13.6, 14.3), (40.5, 42.7, 4.0, 1.6, 13.6, 14.3), (-74.7, -17.5, 0.7, 1.6, 13.6, 14.6), (30.2, 39.2, 2.0, 1.1, 13.6, 14.9), (33.8, 42.0, 3.6, 1.1, 13.6, 14.6), (-46.9, -0.0, 2.2, 2.7, 13.6, 15.1), (-75.9, -14.1, 2.5, 2.4, 13.6, 14.6), (-39.0, 4.9, 1.4, 1.4, 13.6, 14.3), (25.0, 41.4, 1.5, 2.7, 13.6, 15.0), (-47.5, 2.6, 2.0, 2.1, 13.6, 14.8), (-52.3, 1.9, 2.7, 3.1, 13.6, 14.4), (-19.1, 20.4, 2.2, 1.1, 13.6, 14.4), (-57.6, 2.6, 1.1, 2.2, 13.6, 14.2), (3.8, 36.8, 0.7, 1.8, 13.6, 14.3), (-67.9, 2.8, 1.6, 2.7, 13.6, 14.3), (-74.4, 19.9, 0.7, 3.4, 13.6, 14.8), (-71.6, 22.9, 2.0, 2.5, 13.6, 14.3), (-75.0, 35.0, 1.9, 4.0, 13.6, 14.7), (-60.0, 41.2, 0.7, 1.4, 13.6, 14.9), (-70.7, 42.0, 1.8, 1.4, 13.6, 14.2)]
MACHINES: list = []  # the scan is older than the building, and what it has here are things of the old site
# The plan, from the map data, drawn in from the street at the front and the left end, where the blocks stand before it.
BACK, LEFT, F, L = -43.6, -80.3, -46.1, -80.9
PASS = (-25.1, -15.5)  # the passage to the court behind
WEST = [(-25.4, BACK), (-25.4, 30), (-55.4, 30.4), (-57.1, 32.2), (-57.2, 46.1), (LEFT, 46.1), (LEFT, BACK)]
EAST = [(-15.2, BACK), (70, BACK), (70, -33.6), (80.9, -33.6), (80.8, 45.3), (58.7, 45.3), (58.8, 19.2), (55.2, 15.5), (49.5, 15.8),
        (46.3, 20.1), (45.5, 45.1), (22.3, 44.3), (23.1, 19.6), (20, 17.4), (7.8, 17.5), (5.5, 19.8), (5.6, 46.1), (-15.2, 46.1)]
COURT = [(67.9, -26.7), (61.9, -26.6), (61.8, -33), (3, -32.5), (3.4, 5.9), (68.2, 5.3), (67.9, -26.7)]  # closed on all sides
AROUND = EAST[:4] + COURT + EAST[3:]  # one line that goes in to the court from a corner, around it and back
ROOF, HIGH = 13.6, 14.3
FLOORS = [(.5, 2.4), (3.7, 5.6), (6.8, 8.7), (9.9, 11.8)]

WALL, SIDING, BLACK, STEEL, TOP = "d6d3cf", "6f6f67", "45494b", "6a6e73", "dad8d2"
BROWN, TAN, MAUVE, GLASS, LOBBY, FRAME = "7a5f4a", "c59c70", "9c8477", "19455e", "19394e", "4c5051"
STRIPES = [(.5, TAN), (.65, None), (.5, MAUVE), (.3, None), (.35, TAN), (.9, None), (.75, TAN), (.4, MAUVE), (.7, None)]


def window(w, x0, x1, z0, z1, layer=1):
    """Dark frame, glass, and bars that split a wide one."""
    w.flat(x0, x1, z0, z1, FRAME, layer)
    w.flat(x0 + .12, x1 - .12, z0 + .12, z1 - .12, GLASS, layer + 1)
    if x1 - x0 > 1.2:
        x, z = x0 + (x1 - x0) * .6, z0 + (z1 - z0) * .35
        w.flat(x - .06, x + .06, z0 + .12, z1 - .12, FRAME, layer + 2)
        w.flat(x0 + .12, x1 - .12, z - .06, z + .06, FRAME, layer + 2)


def wood(w, x0, x1, bands):
    """Upright boards in three browns on a brown wall, in other places on each band of floors."""
    for r, (z0, z1) in enumerate(bands):
        x, k = x0 + .15, r * 4
        while x < x1 - .15:
            wide, color = STRIPES[k % len(STRIPES)]
            if color:
                w.flat(x, min(x + wide, x1 - .05), z0, z1, color)
            x, k = x + wide, k + 1


def block(m, x0, x1, low=-1, high=HIGH, color=WALL, out=0.0):
    """A part of the front that stands before the recesses."""
    m.box((x0 + x1) / 2, (F - out + BACK + .6) / 2, x1 - x0, BACK + .6 - F + out, low, high, color, TOP)
    if low > 0:
        y = F - out
        m.face([(x0, y, low), (x0, BACK, low), (x1, BACK, low), (x1, y, low)], color)
    return kit.Wall(m, (x0, F - out), (x1, F - out))


def bay(m, x0, x1, low, high, panes, plain):
    """A wood-striped box on a gray block, with the windows of its floors."""
    out = .8
    m.box((x0 + x1) / 2, F - out / 2 + .1, x1 - x0, out + .2, low, high, BROWN)
    if low > 0:
        m.face([(x0, F - out, low), (x0, F, low), (x1, F, low), (x1, F - out, low)], BROWN)
    w = kit.Wall(m, (x0, F - out), (x1, F - out))
    floors = [f for f in FLOORS if f[0] > low and f[1] < high]
    if plain:
        for z0, z1 in floors:
            w.flat(.6, x1 - x0 - .4, z0, z1, GLASS)
        return
    edges = [max(low, .1)] + [f[0] - .5 for f in floors[1:]] + [high - .05]
    wood(w, 0, x1 - x0, list(zip(edges, edges[1:])))
    for z0, z1 in floors:
        for a, b in panes:
            window(w, a, b, z0, z1, 2)


def recess(m, x0, x1, plain, first=0):
    """A dark recess with a balcony on each floor from `first`."""
    w = kit.Wall(m, (x0, BACK), (x1, BACK))
    w.flat(.02, x1 - x0 - .02, -1, ROOF - .05, BLACK)
    for z0, z1 in FLOORS[first:]:
        if not plain:
            w.flat(.4, x1 - x0 - .4, z0 - .3, z1 + .1, GLASS, 2)
            w.flat((x1 - x0) / 2 - .07, (x1 - x0) / 2 + .07, z0 - .3, z1 + .1, FRAME, 3)
            m.box((x0 + x1) / 2, (F + .2 + BACK) / 2, x1 - x0 - .4, BACK - F - .2, z0 - .55, z0 + .65, STEEL)


def gray(m, x0, x1, kind, plain, low=-1):
    """A gray-white block: a wood box at its left, windows at its right."""
    w, long = block(m, x0, x1, low), x1 - x0
    first = 1 if low > 0 else 0
    if kind == "wide":  # two windows in the box
        bay(m, x0 + .25, x0 + 4.8, 3.2 if first else -1, 11.1, [(.5, 1.1), (1.8, 4.1)], plain)
        right = (long - 3.3, long - .9)
    else:
        bay(m, x0 + .25, x0 + 3.5, -1, 10.5, [(.7, 2.8)], plain)
        right = (long - 2.9, long - .6)
    for i, (z0, z1) in enumerate(FLOORS[first:], first):
        if plain:
            w.flat(*right, z0, z1, GLASS)
            continue
        window(w, *right, z0, z1)
        if kind != "wide" and long > 7:
            window(w, 4.1, 4.75, z0, z1)
    if not plain:
        window(w, .7, 1.3, 11.5 if kind == "wide" else 10.75, 12.5 if kind == "wide" else 11.8)
        window(w, 1.7, 3.3, 11.5 if kind == "wide" else 10.75, 12.5 if kind == "wide" else 11.8)


STROKES = {  # from 0 to 1 across and up
    "L": [(0, 1, 0, 0), (0, 0, 1, 0)], "A": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, 0), (0, .5, 1, .5)], "U": [(0, 1, 0, 0), (0, 0, 1, 0), (1, 0, 1, 1)],
    "N": [(0, 0, 0, 1), (0, 1, 1, 0), (1, 0, 1, 1)], "C": [(1, 1, 0, 1), (0, 1, 0, 0), (0, 0, 1, 0)], "H": [(0, 0, 0, 1), (1, 0, 1, 1), (0, .5, 1, .5)],
    "P": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, .45), (0, .45, 1, .45)], "R": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, .45), (0, .45, 1, .45), (.4, .45, 1, 0)],
    "K": [(0, 0, 0, 1), (0, .4, 1, 1), (.3, .55, 1, 0)], "I": [(.5, 0, .5, 1)], "G": [(1, 1, 0, 1), (0, 1, 0, 0), (0, 0, 1, 0), (1, 0, 1, .5), (.5, .5, 1, .5)]}


def letters(m, text, spot, step, wide, high, thick, color):
    """Block letters, each stroke a bar; `spot` puts a place along and up the line of writing on the wall."""
    for i, c in enumerate(text):
        for a, b, d, e in STROKES[c]:
            a, b, d, e = i * step + a * wide, b * high, i * step + d * wide, e * high
            n = ((d - a) ** 2 + (e - b) ** 2) ** .5
            u, v = (d - a) / n * thick / 2, (e - b) / n * thick / 2
            m.face([spot(*q) for q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], color)


def frame(m, a, b, plain, edge, high, low=.3):
    """One side of a light frame around a dark wall of windows, which lies .6 back."""
    w = kit.Wall(m, a, b)
    (x0, x1), top = edge, high - 2.5
    for p, q, z0, z1 in ((0, x0, -1, high), (x1, w.long, -1, high), (x0, x1, top, high), (x0, x1, -1, low)):
        w.block(p, q, z0, z1, .6, WALL)
    w.flat(x0, x1, low, top, BLACK)
    for z0, z1 in FLOORS:
        if plain:
            w.flat(x0 + .3, x1 - .3, z0, z1, GLASS, 2)
        else:
            cut = x0 + (x1 - x0) * .68
            window(w, x0 + .2, cut - .1, z0, z1, 2)
            window(w, cut + .2, x1 - .2, z0, z1, 2)


def rows(m, a, b, plain, step=4.6):
    """The same floors and plain windows, for the sides no photo shows."""
    w = kit.Wall(m, a, b)
    n = int((w.long - 1) // step)
    if plain or n < 1:
        return
    for k in range(n):
        x = (w.long - n * step) / 2 + (k + .5) * step
        for z0, z1 in FLOORS:
            w.flat(x - 1.1, x + 1.1, z0, z1, FRAME, 2.6)
            w.flat(x - .98, x + .98, z0 + .12, z1 - .12, GLASS, 4.4)


def entrance(m, plain):
    """The long striped block over the passage and the lobby; its right end comes down to the ground."""
    low, x0, x1, foot = 5.2, PASS[0], 6.4, -1.7
    w = block(m, x0, x1, low, HIGH, BROWN, .2)
    m.box((foot + x1) / 2, (F - .2 + BACK) / 2, x1 - foot, BACK - F + .2, -1, low, BROWN)
    bands = [(low + .05, 8.95), (9, HIGH - .05)]
    if not plain:
        wood(w, 0, w.long, bands)
        wood(w, foot - x0, w.long, [(0, 3.05), (3.1, low)])
    for k in range(11):
        x = .75 + k * 2.84
        for i, (z0, z1) in enumerate(FLOORS):
            if i < 2 and x + x0 < foot + .2:
                continue
            if plain:
                w.flat(x, x + 2.2, z0, z1, GLASS)
            elif i % 2:
                window(w, x, x + 1.35, z0, z1, 2)
                window(w, x + 1.7, x + 2.3, z0, z1, 2)
            else:
                window(w, x, x + .6, z0, z1, 2)
                window(w, x + .95, x + 2.3, z0, z1, 2)
    # The lobby's glass and the black wall beside it stand a little back under the block.
    y = F + 1
    m.box((PASS[1] + foot) / 2, (y + BACK) / 2, foot - PASS[1], BACK - y, -1, low, BLACK)
    g = kit.Wall(m, (PASS[1], y), (foot, y))
    g.flat(.3, 8.2, .5, 3.5, LOBBY)
    g.flat(.3, 8.2, 3.8, 5, LOBBY)
    if not plain:
        for x in (2.8, 5.5):
            g.flat(x - .12, x + .12, .5, 5, BLACK, 2)
        for x in (1.55, 4.15, 6.85):
            g.flat(x - .06, x + .06, .5, 5, FRAME, 2)
        for a, b in ((9, 10.8), (11.4, 13.2)):
            window(g, a, b, .5, 2.7)
            window(g, a, b, 3.6, 5)
    side = kit.Wall(m, (PASS[1], BACK), (PASS[1], y))  # the lobby's glass turns into the passage
    side.flat(.2, side.long - .1, .5, 5, LOBBY)


def parking(m, plain):
    """The garage entrance under the gray block at 20.6, its wall running on below the balconies at the left."""
    w = block(m, 17.3, 20.9, -1, 3.2)
    block(m, 26.9, 30.2, -1, 3.2)
    block(m, 20.9, 26.9, 2.35, 3.2)
    kit.Wall(m, (20.9, BACK), (26.9, BACK)).flat(0, 6, -.5, 2.35, "ac9468")
    if plain:
        return
    kit.Wall(m, (20.9, BACK), (26.9, BACK)).flat(1.2, 5.6, .5, 1.9, BLACK, 2)  # the dark inside
    m.face([(20.9, F, .25), (26.9, F, .25), (26.9, BACK, .25), (20.9, BACK, .25)], "b9b2a2")
    for v, x in ((w, 1.5), (kit.Wall(m, (26.9, F), (30.2, F)), 1.6)):
        v.flat(x, x + 1.1, .1, 2.4, FRAME)
        v.flat(x + .2, x + .9, .4, 2.2, GLASS, 2)
    letters(m, "PARKING", lambda u, v: (21.75 + u, F - .3, 2.5 + v), .66, .38, .56, .12, BLACK)


def draw(m, plain):
    # Far away the walls have the map's own rows of windows.
    side = "cfc8ba" if plain else "cfcac3"
    m.prism(WEST, -1, ROOF, side, TOP)
    m.prism(AROUND, -1, ROOF, side, TOP)
    a, b = PASS
    m.prism([(a - .3, BACK + .3), (b + .3, BACK + .3), (b + .3, 30), (a - .3, 30)], 5.2, ROOF, side, TOP)
    m.face([(a, BACK, 5.2), (a, 30, 5.2), (b, 30, 5.2), (b, BACK, 5.2)], BROWN)
    m.panel((a - .3, BACK - .15), (a - .3, 29.9), 0, 5.2, BLACK, .3)
    m.panel((b + .3, 29.9), (b + .3, BACK), 0, 5.2, SIDING, .3)

    # The front, from the corner at the left.
    m.box(-76.87, (F + .6 + BACK + .3) / 2, 6.54, BACK - F - .3, -1, HIGH + .6, WALL, TOP)
    m.box(-77, (BACK + .5 - 38.3) / 2, 6.28, 4.8, ROOF - .1, HIGH + .6, WALL, TOP)
    frame(m, (L + .6, F + .6), (-73.6, F + .6), plain, (.9, 5), 14.9)
    frame(m, (L + .6, -38.1), (L + .6, F), plain, (1.9, 6.4), 14.9)
    w = block(m, -73.6, -70.6, -1, 14, SIDING)
    for z0, z1 in FLOORS:
        (w.flat if plain else lambda *q: window(w, *q[:4]))(.4, 2.5, z0, z1, GLASS)
    block(m, -70.6, -59, -1, 3.2, SIDING)
    w = block(m, -70.6, -59, 3.2, 9.4, WALL, .5)
    top = block(m, -70.6, -59, 9.4, 14.2, BROWN, .5)
    low = kit.Wall(m, (-70.6, F), (-59, F))
    if not plain:
        wood(top, 0, 11.6, [(9.45, 14.15)])
    for k, x in enumerate((.9, 4.8, 8.4)):
        for i, (z0, z1) in enumerate(FLOORS):
            v = (low, w, w, top)[i]
            v.flat(x, x + 2.1, z0, z1, GLASS) if plain else window(v, x, x + 2.1, z0, z1, 2 if i == 3 else 1)

    for x0, x1 in ((-59, -57), (-51.5, -48.9), (-40, -37), (6.4, 9.2)):
        recess(m, x0, x1, plain)
    gray(m, -57, -51.5, "small", plain)
    gray(m, -48.9, -40, "small", plain)
    gray(m, -37, -28, "small", plain)
    kit.Wall(m, (-28, BACK), (-25.1, BACK)).flat(0, 3, -1, ROOF - .05, BLACK)
    if not plain:  # the word reads downward beside the passage, its letters lying on their backs
        letters(m, "LAUNCH", lambda u, v: (-27.5 + v, BACK - .35, 9.2 - u), .76, .42, .95, .16, TAN)
    entrance(m, plain)
    gray(m, 9.2, 17.3, "small", plain)
    recess(m, 17.3, 20.6, plain, 1)
    gray(m, 20.6, 30.2, "wide", plain, 3.2)
    parking(m, plain)
    recess(m, 30.2, 33.5, plain, 1)
    gray(m, 33.5, 43.4, "wide", plain)

    w = block(m, 43.4, 50.2, -1, 14, SIDING)
    for z0, z1 in FLOORS:
        for p, q in ((.5, 1.1), (1.8, 3.4), (4.1, 6.3)):
            w.flat(p, q, z0, z1, GLASS) if plain else window(w, p, q, z0, z1)
    # The last block: dark strips of windows in a light wall over a dark ground floor.
    low = block(m, 50.2, 69.8, -1, 3.1, SIDING)
    w = block(m, 50.2, 69.8, 3.1, HIGH, WALL, .4)
    for x in (1.5, 6.4, 11.6, 16.6):
        w.flat(x, x + 2.8, 3.8, 12.5, BLACK)
        for z0, z1 in FLOORS[1:]:
            w.flat(x + .2, x + 2, z0 + .3, z1 + .3, GLASS, 2) if plain else window(w, x + .15, x + 2.1, z0 + .3, z1 + .3, 2)
        if not plain:
            window(low, x - .6, x, .5, 2.4)
        low.flat(x + .6, x + 2.8, .5, 2.4, GLASS) if plain else window(low, x + .6, x + 2.8, .5, 2.4)

    # The left end, as far as the photo shows it: a second frame, then dark siding, then gray.
    frame(m, (LEFT, -28.2), (LEFT, -36.7), plain, (1.6, 6.5), 14)
    w = kit.Wall(m, (LEFT, -16), (LEFT, -28.2))
    w.block(0, w.long, -1, ROOF + .1, .3, SIDING)
    w = kit.Wall(m, (LEFT - .3, -16), (LEFT - .3, -28.2))
    for x in (1, 4.9, 8.8):
        for z0, z1 in FLOORS:
            w.flat(x, x + 2.3, z0, z1, GLASS) if plain else window(w, x, x + 2.3, z0, z1)

    # No photo shows the other sides: the same floors, and nothing more.
    rows(m, (LEFT, 46.1), (LEFT, -16), plain)
    for ring in (WEST[1:-1], EAST[1:], COURT):
        for p, q in zip(ring, ring[1:]):
            if abs(p[0] - q[0]) + abs(p[1] - q[1]) > 7 and not p[0] == q[0] == LEFT:
                rows(m, p, q, plain)
