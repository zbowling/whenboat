"""Ark Chinese Restaurant on Park Street: a tall flat false front of gray corrugated sheets with a metal cap, a wide dark red awning with a
rounded top and ARK in gold, white piers beside a dark shopfront with a door set back between two windows, and a strip of white siding that
closes the gap to the shop on the left. Behind the front is a low house with a pitched roof. The front is on Park Street, at -y."""
import math

PLACE = (-122.242892, 37.764526)
TURN = 60.6
SITE = [(4.7, -13.3), (-4.7, -13.3), (-4.7, 12.6), (4.7, 12.7)]
MACHINES = [(1.1, 6.0, 0.7, 6.9, -105.2, -103.4)]
MACHINES: list = []  # the scan shows none: the line above is the slope of the back roof
OUTLINE = [(3.05, -11.6), (3.05, 11.1), (-3.15, 11.1), (-3.15, -11.6)]

SHEET, SEAM, CAP = "b9b5a8", "9f9a8d", "8f9293"
SIDING, GROOVE, PIER, TAN = "dcd9cf", "b9b6ac", "d3d4d3", "c9b384"
RED, GOLD, LAMP = "8a4450", "dcb566", "c99a3c"
GLASS, FRAME, ROOF, FLAT, BODY = "19394e", "6d6f6c", "cabfaa", "d3ccbd", "cfc9bc"

LEFT, W, E, S, N = -3.15, -2.7, 3.05, -11.6, 11.1
TOP, HEAD = 7.4, 2.85  # the false front's top in the scan, and the shopfront's
SEAM_AT = 5.45
DOOR = (-.75, 1.15, -.35, .75, S + 1.2)  # the recess at the front, at its back, and how deep it goes
PROFILE = [(0, 4.35), (.42, 4.27), (.75, 4), (.93, 3.6), (1.05, 2.68)]  # the awning from the wall down: out, height
LETTERS = {  # strokes in a box 1 wide and 1 high
    "A": [(.05, 0, .5, 1), (.95, 0, .5, 1), (.2, .25, .8, .25)],
    "R": [(.1, 0, .1, 1), (.1, .9, .9, .9), (.9, 1, .9, .4), (.1, .46, .9, .46), (.5, .46, .9, 0)],
    "K": [(.1, 0, .1, 1), (.15, .45, .85, 1), (.35, .55, .9, 0)]}


def awning(m, a, b, plain):
    points = PROFILE[:1] + PROFILE[2:] if plain else PROFILE
    for (o, z), (p, y) in zip(points, points[1:]):
        m.face([(a, S - p, y), (b, S - p, y), (b, S - o, z), (a, S - o, z)], RED)
    foot = (0, PROFILE[-1][1])
    for (o, z), (p, y) in zip(points, points[1:]):  # the ends
        m.face([(a, S - foot[0], foot[1]), (a, S - p, y), (a, S - o, z)][::-1], RED)
        m.face([(b, S - foot[0], foot[1]), (b, S - p, y), (b, S - o, z)], RED)
    o, z = PROFILE[-1]
    m.face([(a, S, z), (b, S, z), (b, S - o, z), (a, S - o, z)], RED)
    if plain:
        return
    (o0, z0), (o1, z1) = PROFILE[-2:]
    lean = (o1 - o0) / (z0 - z1)
    low, high, wide = 2.8, .74, .62
    for i, letter in enumerate("ARK"):
        at = a + .4 + i * .82
        for u0, v0, u1, v1 in LETTERS[letter]:
            x0, y0, x1, y1 = at + u0 * wide, low + v0 * high, at + u1 * wide, low + v1 * high
            n = math.hypot(x1 - x0, y1 - y0)
            c, d = -(y1 - y0) / n * .08, (x1 - x0) / n * .08
            p = [(x0 - c, y0 - d), (x1 - c, y1 - d), (x1 + c, y1 + d), (x0 + c, y0 + d)]
            m.face([(x, S - (o1 - lean * (z - z1)) - .17, z) for x, z in p], GOLD)


def shopfront(m, plain):
    a, b, c, d, back = DOOR
    # Windows beside the recess, their tan walls below, and the slanted sides of the recess.
    for p, q in (((-2.05, S), (a, S)), ((b, S), (2.5, S)), ((a, S), (c, back)), ((d, back), (b, S))):
        m.panel(p, q, -.5, .62, TAN, .15)
        m.panel(p, q, .72, 2.7, GLASS, .15)
    m.panel((c + .15, back), (d - .15, back), .1, 2.1, GLASS, .15)
    m.panel((c + .15, back), (d - .15, back), 2.25, 2.7, GLASS, .15)
    m.face([(a, S, HEAD), (c, back, HEAD), (d, back, HEAD), (b, S, HEAD)], FRAME)
    if not plain:
        for x in (W + .32, 2.775):  # small lit signs on the piers
            m.box(x, S - .15, .2, .7, 2.05, 2.62, LAMP)


def draw(m, plain):
    a, b, c, d, back = DOOR
    deep = S + .6  # the false front is a thin wall above the roof
    m.prism([(W, S), (a, S), (c, back), (d, back), (b, S), (E, S), (E, back + .5), (W, back + .5)], -1, HEAD, FRAME)
    m.prism([(W, S), (E, S), (E, deep), (W, deep)], HEAD, TOP - .2, SIDING)
    m.panel((W, S), (E, S), HEAD, TOP - .2, SHEET, .15)
    m.prism([(W - .1, S - .35), (E, S - .35), (E, deep + .1), (W - .1, deep + .1)], TOP - .2, TOP, CAP)
    m.face([(W - .1, S - .35, TOP - .2), (W - .1, deep, TOP - .2), (E, deep, TOP - .2), (E, S - .35, TOP - .2)], CAP)
    # The low wall of siding in the gap on the left.
    m.prism([(LEFT, S - .15), (W, S - .15), (W, .9), (LEFT, .9)], -1, 2.8, SIDING, FLAT)
    for x0, x1 in ((W, -2.05), (2.5, E)):
        m.prism([(x0, S - .15), (x1, S - .15), (x1, S), (x0, S)], -1, HEAD, PIER)
    shopfront(m, plain)
    awning(m, W + .1, E - .2, plain)

    # The house behind, and its lower back part. No photo shows them: shapes from the scan, walls plain.
    middle = (W + E) / 2
    m.gable(middle, (deep + .9) / 2, E - W, .9 - deep, HEAD, 5.1, 6.7, BODY, ROOF, over=0)
    m.prism([(W, back + .5), (E, back + .5), (E, .9), (W, .9)], -1, HEAD, BODY)
    m.gable(1.2, (.9 + N) / 2, 2 * (E - 1.2), N - .9, -1, 3.6, 5.3, BODY, ROOF, over=0)
    m.prism([(LEFT, .9), (1.2 - (E - 1.2), .9), (1.2 - (E - 1.2), N), (LEFT, N)], -1, 2.9, BODY, FLAT)
    if plain:
        return
    for k in range(1, 6):  # joints between the sheets
        x = W + k * (E - W) / 5.7
        m.panel((x - .08, S), (x + .08, S), 4.45, TOP - .2, SEAM, .3)
    m.panel((W, S), (E, S), SEAM_AT - .08, SEAM_AT + .08, SEAM, .3)
    for k in range(4):  # boards of the siding
        m.panel((LEFT + .1, S - .15), (W, S - .15), .4 + k * .6, .55 + k * .6, GROOVE, .15)
