"""The beer garden in the passage between two Park Street buildings. Known by: the slanted dark red trellis roof with its rows of
small gaps, high on the left and low on the right; the yellow arch with a round badge over the gate; the grey gate posts between
two dark screens; the string lights; and the brown back wall with its cream end. The front is on Park Street, at -y."""
import math

PLACE = (-122.239027, 37.768442)
TURN = 236.1
SITE = [(-2.1, -3.1), (-4.5, -0.3), (-4.5, 8.1), (4.5, 8.1), (4.5, -7.8), (-2.1, -8.2)]
MACHINES: list = []  # what the scan took for a machine is the trellis itself
OUTLINE = [(-0.6, -2.5), (-0.6, -6.6), (3.0, -6.4), (3.0, 6.6), (-3.0, 6.6), (-3.0, 0.2)]

RED, TOP, GAP = "7d3a3a", "b5b5b5", "d9dde0"
BROWN, CREAM, TRIM, PAVING = "80523f", "dad0b4", "8f5545", "a89c8e"
YELLOW, BADGE, POST, SCREEN, LAMP = "f2c62e", "f8dc62", "b9b9b6", "19394e", "ffd88a"

WEST, EAST, FRONT, BACK = -.9, 3.15, -6.1, 5.2  # the trellis's edges. In the photos it reaches 50 to 80 cm over each neighbor's roof, more than here
THICK = .3
GATE = -6.1  # the y of the gate


def under(x):
    """The height of the trellis's lower side."""
    return 7.82 - .378 * (x - WEST)


def trellis(m, plain):
    ring = lambda d: [(WEST, FRONT, under(WEST) + d), (EAST, FRONT, under(EAST) + d), (EAST, BACK, under(EAST) + d), (WEST, BACK, under(WEST) + d)]
    low, high = ring(0), ring(THICK)
    m.loft(low, high, RED)
    m.face(high, TOP)
    m.face(low[::-1], RED)
    if plain:
        return
    rows, dashes = 7, 9
    for i in range(rows):
        x = WEST + .4 + (EAST - WEST - .8) * i / (rows - 1)
        for k in range(dashes):
            y = FRONT + .6 + (BACK - FRONT - 1.2) * (k + (i % 2) * .4) / dashes
            a, b, c, d = x - .09, x + .09, y, y + .6
            z = -.16
            m.face([(a, c, under(a) + z), (a, d, under(a) + z), (b, d, under(b) + z), (b, c, under(b) + z)], GAP)
            z = THICK + .16
            m.face([(a, c, under(a) + z), (b, c, under(b) + z), (b, d, under(b) + z), (a, d, under(a) + z)], RED)
    for y in (-3.2, 0):  # the pale beams under it
        m.rod((-.5, y, under(-.5) - .4), (2.9, y, under(2.9) - .4), .09, POST, 4)


def arch(m, plain):
    """The yellow arch, a part of a ring, with a round badge in its middle."""
    middle, half, rise, wide = 1.27, 1.2, .48, .34
    r = (half * half + rise * rise) / (2 * rise)
    foot, end = 3.4 - r, math.asin(half / r)
    n = 4 if plain else 10
    spot = lambda t, q, y: (middle + q * math.sin(t), y, foot + q * math.cos(t))
    y0, y1 = GATE - .3, GATE - .05
    turns = [-end + 2 * end * k / n for k in range(n + 1)]
    for s, t in zip(turns, turns[1:]):
        a, b = r - wide, r
        m.face([spot(s, a, y0), spot(t, a, y0), spot(t, b, y0), spot(s, b, y0)], YELLOW)
        m.face([spot(t, a, y1), spot(s, a, y1), spot(s, b, y1), spot(t, b, y1)], YELLOW)
        m.face([spot(s, b, y0), spot(t, b, y0), spot(t, b, y1), spot(s, b, y1)], YELLOW)
        m.face([spot(t, a, y0), spot(s, a, y0), spot(s, a, y1), spot(t, a, y1)], YELLOW)
    for t, way in ((-end, 1), (end, -1)):
        f = [spot(t, r - wide, y0), spot(t, r, y0), spot(t, r, y1), spot(t, r - wide, y1)]
        m.face(f[::way], YELLOW)
    if plain:
        return
    disc = [(middle + .34 * math.cos(math.tau * k / 8 + math.pi / 8), 3.29 + .34 * math.sin(math.tau * k / 8 + math.pi / 8)) for k in range(8)]
    front, back = [(x, y0 - .17, z) for x, z in disc], [(x, y1 + .17, z) for x, z in disc]
    m.face(front, BADGE)
    m.face(back[::-1], BADGE)
    for k in range(8):
        j = (k + 1) % 8
        m.face([front[j], front[k], back[k], back[j]], BADGE)


def gate(m, plain):
    for a, b in ((-.5, .15), (2.35, 2.95)):  # the dark screens beside the gate
        m.box((a + b) / 2, GATE, b - a, .12, 0, 2.55, SCREEN)
    if plain:
        return
    for x in (.22, 2.26):
        m.box(x, GATE, .16, .5, 0, 2.85, POST)
    for a, b in ((-.55, .14), (2.34, 2.95)):
        m.box((a + b) / 2, GATE, b - a, .46, 2.55, 2.7, POST)
        m.box((a + b) / 2, GATE, b - a, .46, .15, .4, POST)
    m.box(1.24, GATE, 1.9, .3, 2.4, 2.55, POST)
    for k in range(9):  # string lights inside
        x = -.35 + k * .4
        m.box(x, GATE + .9, .16, .16, 2.72 - .12 * (k % 2), 2.88 - .12 * (k % 2), LAMP)


def draw(m, plain):
    m.prism(OUTLINE, -1, .25, PAVING)
    trellis(m, plain)
    arch(m, plain)
    gate(m, plain)
    # The back wall: brown, and cream over that at its left end.
    m.box(1.55, 6.2, 2.5, .5, 0, 6.2, BROWN, TOP)
    m.box(-1.25, 6.2, 3.1, .5, 0, 5.8, BROWN)
    m.box(-1.25, 6.2, 3.1, .5, 5.8, 7.25, CREAM, TOP)
    # The wider part at the back left has a flat roof in the scan. No photo shows it, so it is plain.
    m.prism([(-3, .2), (-.8, -2.2), (-.8, 6.6), (-3, 6.6)], 7.3, 7.6, TRIM, TOP)
    m.box(-2.7, 3.2, .25, 5.3, 0, 7.3, BROWN)
    if plain:
        return
    m.box(-1.1, 5.9, 2.8, .25, 5.7, 5.95, TRIM)
    m.panel((.2, 6), (2.2, 6), .4, 2.6, SCREEN, .35)  # a guess: the photos show only a dark room there
