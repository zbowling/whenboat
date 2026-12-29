"""Croll Building: tan clapboard over shops with stained glass, a brown mansard roof with round white dormers on the corner block, a
lower hotel wing with three flagpoles, and the neon Croll's sign. The front is on Central Avenue, at -y, and Webster Street is at -x."""
import math

PLACE = (-122.276629, 37.771608)
TURN = 357.9
SITE = [(-12, -10.2), (-8, -10.2), (-8, -8.6), (17, -8.6), (17, 8.2), (8.4, 8.2), (8.4, 20), (2, 20), (2, 24), (-10.4, 24), (-10.4, -8.4), (-12, -8.4)]

WALL, TRIM, MAROON = "dcc095", "f1e6d0", "864a45"
SHINGLE, TOP, FLAT, IRON = "75624f", "998a78", "c4bdb1", "6f6a66"
GLASS, SHOP, STAINED, BLUE, NEON, BOARD = "19455e", "19394e", "8d93b8", "4f8fc0", "dc5638", "f1e6d0"

W, E, S, N = -8.2, 10.3, -6.8, 4.9  # the corner block's walls
WING_E, WING_N = 7, 18.4
BELT, EAVES, KNEE, CREST = 4.8, 9.6, 12, 13.3


def along(a, b, s, out=0):
    """A point s metres along a wall from a to b, moved out from it."""
    n = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / n, (b[1] - a[1]) / n
    return a[0] + dx * s + dy * out, a[1] + dy * s - dx * out


def window(m, a, b, s, plain, wide=1, low=5.8, high=8.2):
    if not plain:
        m.panel(along(a, b, s - wide / 2 - .2), along(a, b, s + wide / 2 + .2), low - .25, high + .2, TRIM, .08)
        m.panel(along(a, b, s - wide / 2 - .35), along(a, b, s + wide / 2 + .35), high + .15, high + .4, TRIM, .2)
    m.panel(along(a, b, s - wide / 2), along(a, b, s + wide / 2), low, high, GLASS, .14)
    if not plain:
        m.panel(along(a, b, s - wide / 2), along(a, b, s + wide / 2), (low + high) / 2 - .05, (low + high) / 2 + .05, TRIM, .18)


def dormer(m, a, b, s, plain):
    """A round-headed white dormer standing on the eaves."""
    r, low, spring = .72, EAVES + .5, EAVES + 1.4
    n = 4 if plain else 8
    shape = [(-r - .12, low), (r + .12, low)] + [(r * math.cos(math.pi * k / n), spring + r * math.sin(math.pi * k / n)) for k in range(n + 1)]
    front = [(*along(a, b, s + u, .1), z) for u, z in shape]
    back = [(*along(a, b, s + u, -1.1), z) for u, z in shape]
    m.face(front, TRIM)
    for k in range(1, len(shape)):
        j = (k + 1) % len(shape)
        m.face([front[k], back[k], back[j], front[j]], TRIM)
    m.panel(along(a, b, s - .4, .1), along(a, b, s + .4, .1), low + .15, spring + .35, GLASS, .06, .4)


def shops(m, a, b, edges, awning, plain):
    """Shopfronts between pilasters: panels at the foot, wide glass, stained glass over it, and an awning."""
    long = math.dist(a, b)
    if plain:
        m.panel(a, b, .7, 3, SHOP, .06)
        m.panel(a, b, 3.1, 4, STAINED, .06)
        return
    for u, v in zip(edges, edges[1:]):
        p, q = u + .22, v - .22
        m.panel(along(a, b, p), along(a, b, q), .2, .75, MAROON, .06)
        m.panel(along(a, b, p), along(a, b, q), .85, 2.95, SHOP, .06)
        m.panel(along(a, b, p), along(a, b, q), 3.1, 4.05, STAINED, .06)
        for k in range(1, 3):  # leading in the stained glass
            s = p + (q - p) * k / 3
            m.panel(along(a, b, s - .05), along(a, b, s + .05), .85, 4.05, TRIM, .1)
        if awning:
            f = [(*along(a, b, p + .2, 1), 2.35), (*along(a, b, q - .2, 1), 2.35), (*along(a, b, q - .2, .1), 3.1), (*along(a, b, p + .2, .1), 3.1)]
            m.face(f, awning)
            m.face(f[::-1], awning)
    for s in edges:
        x, y = along(a, b, min(max(s, .2), long - .2), .05)
        m.box(x, y, .4, .4, -1, 4.2, TRIM)


def belt(m, a, b, plain):
    """Dark panels in the band over the shops."""
    if plain:
        return
    long = math.dist(a, b)
    n = round(long / 1.7)
    for k in range(n):
        s = (k + .5) * long / n
        m.panel(along(a, b, s - .6), along(a, b, s + .6), 4.3, 4.55, MAROON, .28)


def brackets(m, a, b, high):
    long = math.dist(a, b)
    n = round(long / 1.55)
    m.panel(a, b, high - 1, high - .75, MAROON, .06)
    for k in range(n + 1):
        x, y = along(a, b, .15 + (long - .3) * k / n, .3)
        m.box(x, y, .24, .6, high - .85, high - .2, TRIM, turn=0 if abs(a[1] - b[1]) < .1 else 90)


def railing(m, points, low, high):
    for a, b in zip(points, points[1:]):
        n = max(1, round(math.dist(a, b) / 1.1))
        m.rod((*a, high), (*b, high), .06, IRON, 3)
        for k in range(n + 1):
            p = [a[i] + (b[i] - a[i]) * k / n for i in (0, 1)]
            m.rod((*p, low), (*p, high + .1), .045, IRON, 3)


SCRIPT = {  # strokes, x and height from 0 to 1
    "C": [(.95, .82, .5, 1), (.5, 1, .08, .6), (.08, .6, .15, .15), (.15, .15, .55, 0), (.55, 0, 1, .2)],
    "r": [(.15, 0, .3, .55), (.3, .45, .85, .55)], "o": [(.1, .1, .25, .55), (.25, .55, .85, .5), (.85, .5, .7, .03), (.7, .03, .1, .1)],
    "l": [(.3, 0, .6, 1), (.3, .03, .8, .08)], "'": [(.3, .75, .5, 1)], "s": [(.85, .55, .3, .45), (.3, .45, .75, .15), (.75, .15, .1, .03)]}


def sign(m, plain):
    """The Croll's sign, out from the corner over the crossing, the same on both sides."""
    k = math.sqrt(.5)
    a, b = (W - .5, S - .5), (W - .5 - 2.9 * k, S - .5 - 2.9 * k)
    x, y = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2
    m.box(x, y, 2.9, .35, 6, 7.9, BOARD, turn=45)
    m.box(x, y, 1.9, .3, 5, 5.7, "3f6a58", turn=45)
    m.rod((W + .2, S + .2, 8.3), (x, y, 7.9), .07, IRON, 3)
    m.rod((W + .2, S + .2, 5.9), (x, y, 5.6), .07, IRON, 3)
    for p, q in ((a, b), (b, a)):
        if plain:
            m.panel(along(p, q, .4), along(p, q, 2.5), 6.5, 7.4, NEON, .24)
            continue
        for i, letter in enumerate("Croll's"):
            wide, at = (.6, .25) if i == 0 else (.36, .55 + .33 * i)
            for u0, v0, u1, v1 in SCRIPT[letter]:
                dx, dy = (u1 - u0) * wide, (v1 - v0) * 1.35
                n = math.hypot(dx, dy)
                c, d = -dy / n * .075, dx / n * .075
                m.face([(*along(p, q, at + u * wide + e * c, .26), 6.3 + v * 1.35 + e * d)
                        for u, v, e in ((u0, v0, -1), (u1, v1, -1), (u1, v1, 1), (u0, v0, 1))], NEON)


def draw(m, plain):
    # The corner block and its mansard.
    ring = lambda d, z: [(W + d, S + d, z), (E - d, S + d, z), (E - d, N - d, z), (W + d, N - d, z)]
    m.prism([p[:2] for p in ring(0, 0)], -1, EAVES, WALL)
    m.prism([p[:2] for p in ring(-.85, 0)], EAVES - .2, EAVES + .2, TRIM)
    slope = [ring(-.35, EAVES + .2), ring(.2, EAVES + 1), ring(.5, KNEE)]
    for a, b in zip(slope, slope[1:]):
        m.loft(a, b, SHINGLE)
    m.prism([p[:2] for p in ring(.3, 0)], KNEE - .05, KNEE + .2, TRIM)
    m.loft(ring(.5, KNEE + .2), ring(3.4, CREST), TOP)
    m.face(ring(3.4, CREST), TOP)
    m.box(-1.2, -1.2, 1.8, 1.4, 13, 14, FLAT)
    m.box(4.2, -.9, 1.8, 1.4, 13, 14, FLAT)

    # The hotel wing, the lift tower and stair behind it, and the one-storey ends.
    m.box((W + WING_E) / 2, (N + WING_N) / 2, WING_E - W, WING_N - N, -1, 9.1, WALL, FLAT)
    m.box(W - .1, (N + WING_N) / 2, 1.5, WING_N - N + .6, 9, 9.75, TRIM)
    m.box(5.4, 16, 3.3, 5.4, 8, 11, WALL, FLAT)
    m.box(5.6, 6.1, 3.4, 2.9, 8, 13, WALL, FLAT)
    m.box((W - .5 + 1.2) / 2, 21, 1.2 - W + .5, 5.4, -1, BELT, WALL, FLAT)
    m.box(13.1, .1, 6.2, 14.6, -1, 4.5, WALL, FLAT)
    # The shops stand out a little from the walls above.
    m.box((W - .5 + 10.6) / 2, S + 2, 10.6 - W + .5, 5, -1, BELT, WALL, FLAT)
    m.box(W + 1, 8.3, 3, 30.2, -1, BELT, WALL, FLAT)
    front, side = S - .5, W - .5
    m.box((side + 16.2) / 2, front + .1, 16.2 - side + .5, .9, BELT - .15, BELT + .1, TRIM)
    m.box(side + .1, (front + 23.7) / 2, .9, 23.7 - front + .3, BELT - .15, BELT + .1, TRIM)

    central, webster = ((side, front), (16.2, front)), ((side, 23.7), (side, front))
    shops(m, *central, [0, 3, 6.2, 8.2, 13, 16, 19.1, 22, 24.9], None, plain)
    shops(m, *webster, [0, 3.2, 6.4, 9.6, 12.8, 16, 19.2, 22.4, 25.8, 28.4, 31], None, plain)
    belt(m, *central, plain)
    belt(m, *webster, plain)
    if not plain:
        for wall, spots, color in ((webster, (1.6, 8, 11.2), BLUE), (central, (7.2, 14.5, 20.5), MAROON)):
            for s in spots:
                awning(m, *wall, s, color)
        for s in range(8):  # the scalloped canopy at the corner tavern
            u = 18.4 + s * 1.55
            f = [(*along(*webster, u, .9), 2.6), (*along(*webster, u + 1.55, .9), 2.6), (*along(*webster, u + 1.55, .1), 3.1), (*along(*webster, u, .1), 3.1)]
            m.face(f, BLUE if s % 2 else "a9cbe0")

    south, west, east, north = ((W, S), (E, S)), ((W, WING_N), (W, S)), ((E, S), (E, N)), ((E, N), (W, N))
    for x in (-4.2, -1.1, .1, 2.4, 5.6, 7.2, 8.9):
        window(m, *south, x - W, plain, .85)
    for y in (3.4, 1.3, -.9, -3.1, -5.2):
        window(m, *west, WING_N - y, plain, 1.1)
    for k in range(8):
        window(m, *west, 1.7 + k * 1.45, plain, .85, 5.8, 7.9)
    for s in (2.5, 6, 9.5):
        window(m, *east, s, plain)
    for s in (2.2, 5.2, 8.2, 11.2):  # the back's windows are a guess
        window(m, (WING_E, WING_N), (W, WING_N), s, plain)
    for x in (-5.4, -1.8, 1.6, 5, 8.2):
        dormer(m, *south, x - W, plain)
    for wall in (west, east):
        for y in (3, -.9, -4.8):
            dormer(m, *wall, WING_N - y if wall is west else y - S, plain)
    for x in (-5.4, -.6):
        dormer(m, *north, E - x, plain)

    for x, y in ((-6.6, 8), (-6.6, 12), (-6.6, 16.3)):
        m.rod((x, y, 9), (x, y, 17), .09, TRIM, 3 if plain else 5)
        m.face([(x, y, 15.6), (x, y + 1.5, 15.3), (x, y + 1.5, 16.4), (x, y, 16.8)], "e6dccb")
        m.face([(x, y, 16.8), (x, y + 1.5, 16.4), (x, y + 1.5, 15.3), (x, y, 15.6)], "e6dccb")
    sign(m, plain)
    if plain:
        return
    brackets(m, *south, EAVES)
    brackets(m, *west, EAVES)
    brackets(m, *east, EAVES)
    m.panel(along(*west, WING_N - N - .5), along(*west, WING_N - N - .1), BELT, EAVES - .3, MAROON, .1)
    for (x, y) in ((W, S), (E, S), (W, WING_N)):  # quoins
        for k in range(6):
            m.box(x, y, .8 if k % 2 else .55, .8 if k % 2 else .55, 5 + k * .62, 5.62 + k * .62, TRIM)
    m.panel(along(*west, 0), along(*west, WING_N - N), 9, 9.2, TRIM, .85)
    railing(m, [(W + 3.6, S + 3.6), (E - 3.6, S + 3.6), (E - 3.6, N - 3.6), (W + 3.6, N - 3.6), (W + 3.6, S + 3.6)], CREST - .1, CREST + .9)
    railing(m, [(10.8, front + .4), (15.9, front + .4), (15.9, 7.2)], 4.5, 5.6)
    railing(m, [(1, 23.4), (side + .3, 23.4), (side + .3, 18.8)], BELT, 5.9)


def awning(m, a, b, s, color):
    """A rounded shop awning."""
    turns = [math.pi / 2 * k / 3 for k in range(4)]
    ends = [[(*along(a, b, s + w, 1.1 * math.cos(t) + .1), 2.3 + .85 * math.sin(t)) for t in turns] for w in (-.95, .95)]
    for k in range(3):
        m.face([ends[0][k], ends[1][k], ends[1][k + 1], ends[0][k + 1]], color)
    m.face([(*along(a, b, s - .95, .1), 2.3), *ends[0]], color)
    m.face([(*along(a, b, s + .95, .1), 2.3), *ends[1]][::-1], color)
