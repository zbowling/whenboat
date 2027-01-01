"""Valero gas station on Park Street: a flat canopy on two posts, open underneath, over four pumps. People know it by the
blue band that ends in a yellow slash on a white edge, the name at the right of the front, the round emblem at its left, and the
pumps with their curved blue tops. The front is on Park Street, at -y, and Eagle Avenue is at +x. The shop behind is a building of its own."""
import math

from landmarks.kit import Wall

PLACE = (-122.239246, 37.768904)
TURN = 55.5
SITE = [(10.9, 6.7), (10.9, -7.8), (-10.9, -7.8), (-10.9, 6.7)]
MACHINES = [(-4.0, -0.0, 0.7, 2.9, 5.0, 5.7)]
OUTLINE = [(9.4, 5.2), (-9.4, 5.2), (-9.4, -5.2), (9.4, -5.2)]

WHITE, BLUE, YELLOW, NAME = "eeeeea", "2f88c4", "ecc136", "2b6ea6"
DECK, UNDER, POST, GREY = "b5b5b5", "cfd1d0", "35598a", "b3b5b5"
PIER, DARK, SCREEN, CURB, LEAF = "dcdddc", "343a42", "a9bcc6", "bdbab2", "5f7f55"

W, E, S, N = -7.8, 9.4, -6.4, 3.8  # the canopy's edges, from the scan
LOW, EDGE, ROOF, TOP = 4.55, 4.75, 5.05, 5.65
BAND = 5.08  # the blue starts here, over a white stripe
MIDDLE = (S + N) / 2
ISLANDS = ((-3.6, .3), (5.1, .2))  # x, and the ground there

LETTERS = {  # strokes on a grid one wide and one tall
    "V": [(0, 1, .5, 0), (.5, 0, 1, 1)], "A": [(0, 0, .5, 1), (.5, 1, 1, 0), (.2, .3, .8, .3)], "L": [(0, 1, 0, 0), (0, 0, 1, 0)],
    "E": [(0, 0, 0, 1), (0, 1, 1, 1), (0, .5, .9, .5), (0, 0, 1, 0)],
    "R": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 1, 1, .45), (1, .45, 0, .45), (.45, .45, 1, 0)],
    "O": [(0, 0, 0, 1), (0, 1, 1, 1), (1, 0, 1, 1), (0, 0, 1, 0)]}


def stroke(m, wall, x0, z0, x1, z1, out, color, thick=.16):
    long = math.hypot(x1 - x0, z1 - z0)
    u, v = (x1 - x0) / long * thick / 2, (z1 - z0) / long * thick / 2
    m.face([wall.at(*p, out) for p in ((x0 - u + v, z0 - v - u), (x1 + u + v, z1 + v - u), (x1 + u - v, z1 + v + u), (x0 - u - v, z0 - v + u))], color)


def paint(m, wall, points, color):
    m.face([wall.at(x, z, .15) for x, z in points], color)


def emblem(m, wall, x, plain):
    """The round sign: a white drum with a blue face and a white V."""
    n, z = 8 if plain else 18, 5.2
    disc = lambda r, out: [wall.at(x + r * math.cos(2 * math.pi * k / n), z + r * math.sin(2 * math.pi * k / n), out) for k in range(n)]
    back, front = disc(.56, 0), disc(.56, .3)
    for k in range(n):
        j = (k + 1) % n
        m.face([back[k], back[j], front[j], front[k]], WHITE)
    m.face(front, WHITE)
    m.face(disc(.44, .45), BLUE)
    if not plain:
        stroke(m, wall, x - .2, z + .2, x, z - .2, .6, WHITE)
        stroke(m, wall, x, z - .2, x + .2, z + .2, .6, WHITE)


def canopy(m, plain):
    ring = lambda d, z: [(W + d, S + d, z), (E - d, S + d, z), (E - d, N - d, z), (W + d, N - d, z)]
    m.loft(ring(.25, LOW), ring(0, EDGE), WHITE)
    m.loft(ring(0, EDGE), ring(0, TOP), WHITE)
    m.face(ring(.25, LOW)[::-1], UNDER)
    m.face(ring(.3, ROOF), DECK)
    m.loft(ring(.3, TOP), ring(.3, ROOF), WHITE)
    a, b = ring(0, TOP), ring(.3, TOP)
    for k in range(4):
        j = (k + 1) % 4
        m.face([a[k], a[j], b[j], b[k]], WHITE)

    front, right = Wall(m, (W, S), (E, S)), Wall(m, (E, S), (E, N))
    back, left = Wall(m, (E, N), (W, N)), Wall(m, (W, N), (W, S))
    deep = N - S
    paint(m, front, [(-.15, BAND), (9.2, BAND), (9.9, TOP), (-.15, TOP)], BLUE)
    paint(m, front, [(9.4, EDGE), (10.5, EDGE), (11.6, TOP), (10.5, TOP)], YELLOW)
    paint(m, right, [(4.3, BAND), (deep + .15, BAND), (deep + .15, TOP), (3.6, TOP)], BLUE)
    paint(m, right, [(3.1, EDGE), (4.1, EDGE), (3.2, TOP), (2.2, TOP)], YELLOW)
    paint(m, left, [(4.3, BAND), (deep + .15, BAND), (deep + .15, TOP), (3.6, TOP)], BLUE)
    paint(m, left, [(3.1, EDGE), (4.1, EDGE), (3.2, TOP), (2.2, TOP)], YELLOW)
    # No photo shows the back: the blue that comes round both of its corners goes on across it.
    paint(m, back, [(-.15, BAND), (E - W + .15, BAND), (E - W + .15, TOP), (-.15, TOP)], BLUE)
    emblem(m, front, 2.1, plain)
    emblem(m, right, 1.3, plain)
    if plain:
        front.flat(12.4, 15.9, 5, 5.45, NAME)
        return
    for k, letter in enumerate("VALERO"):
        for x0, z0, x1, z1 in LETTERS[letter]:
            stroke(m, front, 12.2 + k * .67 + x0 * .37, 4.94 + z0 * .6, 12.2 + k * .67 + x1 * .37, 4.94 + z1 * .6, .3, NAME, .16 if z0 == z1 else .2)


def pump(m, x, y, z, plain):
    """A pump for a car on each side, a white pier at its street end, and a curved blue top."""
    if plain:
        m.box(x, y, .8, 1.3, z, z + 2, PIER)
        m.box(x, y, 1.1, 1.6, z + 2, z + 2.55, BLUE)
        return
    m.box(x, y - .5, .8, .42, z, z + 2.05, PIER)
    m.box(x, y + .2, .66, 1, z, z + .75, BLUE)
    m.box(x, y + .2, .66, 1, z + .75, z + 1.65, DARK)
    m.box(x, y + .2, .5, .9, z + 1.65, z + 2.15, GREY)
    for a, b in (((x + .33, y - .2), (x + .33, y + .6)), ((x - .33, y + .6), (x - .33, y - .2))):
        m.panel(a, b, z + 1.15, z + 1.45, SCREEN, .15)
    # The top, higher at the street end, with a pale stripe under it.
    half, n = .58, 5
    ends = [(y - .9 + 1.72 * k / n, .1 * math.cos(math.pi * k / n)) for k in range(n + 1)]
    for low, high, color in ((1.98, 2.13, WHITE), (2.13, 2.56, BLUE)):
        for (y0, d0), (y1, d1) in zip(ends, ends[1:]):
            p = [[(x + s * half, y0, z + h + d0), (x + s * half, y1, z + h + d1)] for s in (1, -1) for h in (low, high)]
            m.face([p[0][0], p[0][1], p[1][1], p[1][0]], color)
            m.face([p[2][1], p[2][0], p[3][0], p[3][1]], color)
            if color == BLUE:
                m.face([p[1][0], p[1][1], p[3][1], p[3][0]], color)
            else:
                m.face([p[2][0], p[2][1], p[0][1], p[0][0]], color)
        for (yy, d), s in ((ends[0], 1), (ends[-1], -1)):
            m.face([(x - s * half, yy, z + low + d), (x + s * half, yy, z + low + d), (x + s * half, yy, z + high + d), (x - s * half, yy, z + high + d)], color)


def island(m, x, ground, plain):
    top = ground + .18
    m.box(x, MIDDLE, 1.3, 9.6, -1, top, CURB)
    m.box(x, MIDDLE, .36, .36, top - .1, 1.9, GREY)
    m.box(x, MIDDLE, .36, .36, 1.9, LOW + .1, POST)
    for y in (-2.7, 2.7):
        pump(m, x, MIDDLE + y, top, plain)
    if plain:
        return
    m.box(x, MIDDLE, 1, .72, 3.75, 4.05, DARK)  # lamps on the post
    for y in (-1.45, 1.45):
        m.box(x, MIDDLE + y, .5, .5, top, top + .95, NAME)  # bins
    for s in (-1, 1):
        y = MIDDLE + s * 4.25
        m.taper(x, y, .36, .42, top, top + .65, WHITE, 10, top=LEAF)
        m.taper(x, y, .36, .12, top + .6, top + 1.05, LEAF, 6)
        for d in (-.55, .55):
            m.box(x + d, y + s * .25, .15, .15, top - .1, top + 1.1, BLUE)


def draw(m, plain):
    canopy(m, plain)
    for x, ground in ISLANDS:
        island(m, x, ground, plain)
