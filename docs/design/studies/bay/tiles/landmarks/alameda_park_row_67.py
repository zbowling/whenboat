"""Ju Xi, a low black restaurant on a corner of Park Street. What it is known by:
- one storey of black block with a flat top and shallow piers,
- the lit sign on the front: an amber lotus, the name in red, an amber line below it,
- the open corner behind a yellow planter, with a single post,
- the strip of corrugated metal along both streets,
- the round lotus sign out from the corner,
- three wide windows in gray frames on the side street.
The front is on Park Street, at -y, and the side street is at -x."""
import math

from landmarks.kit import Wall

PLACE = (-122.245108, 37.761955)
TURN = 61.0
SITE = [(-6.9, -18.4), (6.6, -18.4), (6.6, 14.4), (-6.9, 14.4)]
MACHINES = [(0.8, -7.7, 1.1, 1.1, 4.2, 5.0)]
OUTLINE = [(-5.3, -14.1), (5.3, -15.0), (5.1, 15.0), (-5.3, 15.0)]

W, E, S, N = -5.2, 5.33, -16.2, 13.3
SLANT = (-.085, S, N)

BLACK, PIER, BLOCK, ROOF = "36393e", "42464b", "cdc4a6", "dfd4d4"
METAL, RIB, PAINT, FRAME = "80868b", "5c6166", "63686d", "7f858a"
YELLOW, WOOD = "ecc52f", "b57845"
AMBER, RED, GLASS, DARK = "f7a928", "e23a40", "19394e", "2b2d31"

STEP = .18  # between layers of paint, a little more than the least, since the front is on a slant
G = .15  # the sidewalk
FLAT, TOP = 4.2, G + 4.85  # the roof and the parapet round it
HEAD = G + 2.95  # the top of the openings
LOW, HIGH = G + 2.15, G + 3.2  # the metal strip
NOOK, DEEP = 2.5, 2.4  # the open corner, along the front and along the side
DOOR0, DOOR1, BACK = 4.6, 7.45, .9  # the entrance, from the corner, and how far back its doors are


def paint(wall, u0, u1, z0, z1, color, layer=1):
    wall.flat(u0, u1, z0, z1, color, out=STEP * layer)


def metal(wall, u0, u1, low, plain, color=METAL):
    """Corrugated metal: a pale sheet with darker ribs."""
    paint(wall, u0, u1, low, HIGH, color)
    if plain or color != METAL:
        return
    n = max(1, round((u1 - u0) / .36))
    for k in range(n):
        u = u0 + (k + .5) * (u1 - u0) / n
        paint(wall, u - .08, u + .08, low, HIGH, RIB, 2)


def lotus(m, spot, size, plain):
    """The lotus: pointed petals round a low middle. `spot` puts (right, up) on the sign."""
    if plain:
        m.face([spot(size * math.cos(t), size * .8 * math.sin(t)) for t in (math.pi / 3 * k for k in range(6))], AMBER)
        return
    for k in range(10):
        t = math.radians(90 + 36 * k)
        c, s = math.cos(t), math.sin(t)
        p = [(0, 0), (.55 * c + .25 * s, .55 * s - .25 * c), (c, s), (.55 * c - .25 * s, .55 * s + .25 * c)]
        m.face([spot(size * a, size * b * .85) for a, b in p], AMBER)


def name(m, wall, plain):
    """The sign on the front. The small line under the name is a plain bar."""
    low, high = G + 3.78, G + 4.4
    lotus(m, lambda u, v: wall.at(3.35 + u, G + 4.02 + v, .2), .52, plain)
    bar = lambda u0, u1, z0, z1, color=RED: wall.flat(u0, u1, z0, z1, color, out=.2)
    bar(4.3, 7.2, G + 3.47, G + 3.62, AMBER)
    if plain:
        bar(4.15, 7.3, low, high)
        return
    t = .16
    bar(4.35, 4.35 + t, low + t, high)  # J, drawn from its foot up
    bar(4.1, 4.35 + t, low, low + t)
    for u in (4.66, 4.94):  # U
        bar(u, u + t, low + t, high)
    bar(4.66, 4.94 + t, low, low + t)
    for a, b in ((5.4, 5.8), (5.8, 5.4)):  # X
        m.face([wall.at(u, z, .2) for u, z in ((a - .1, low), (a + .1, low), (b + .1, high), (b - .1, high))], RED)
    bar(6.03, 6.03 + t, low, high)  # I
    for u in (6.4, 6.95):  # the two characters, as simple marks
        bar(u, u + .44, high - .15, high)
        bar(u, u + .44, low + .16, low + .31)
        bar(u + .145, u + .295, low, high - .15)


def round_sign(m, plain):
    """The round sign out from the corner, over the crossing, the same on both sides."""
    k = math.sqrt(.5)
    x, y, z, r = W - .7 * k, S - .7 * k, G + 4.05, .46
    n = 8 if plain else 16

    def disc(out, size=r):
        return [(x + k * out + k * size * math.cos(a), y - k * out + k * size * math.cos(a), z + size * math.sin(a))
                for a in (2 * math.pi * i / n for i in range(n))]
    m.loft(disc(-.12), disc(.12), DARK)
    m.face(disc(.12), DARK)
    m.face(disc(-.12)[::-1], DARK)
    for way in (1, -1):
        lotus(m, lambda u, v: (x + way * k * .28 + way * k * u, y - way * k * .28 + way * k * u, z + v), .38, plain)
    if not plain:
        for h in (-.2, .2):
            m.rod((W + .1, S + .1, z + h), (x + k * .4, y + k * .4, z + h), .05, DARK, 4)


def draw(m, plain):
    nook_x, nook_y, d0, d1 = W + NOOK, S + DEEP, W + DOOR0, W + DOOR1
    # The ground floor, with the open corner and the entrance cut out, and the whole lot above.
    m.prism([(W, nook_y), (nook_x, nook_y), (nook_x, S), (d0, S), (d0, S + BACK), (d1, S + BACK), (d1, S), (E, S), (E, N), (W, N)],
            -1, HEAD, BLACK)
    m.prism([(W, S), (E, S), (E, N), (W, N)], HEAD, FLAT, BLACK, ROOF)
    for x0, x1, y1 in ((W, nook_x, nook_y), (d0, d1, S + BACK)):
        m.face([(x0, S, HEAD), (x0, y1, HEAD), (x1, y1, HEAD), (x1, S, HEAD)], BLACK)  # its ceiling
        m.face([(x0, S, G), (x1, S, G), (x1, y1, G), (x0, y1, G)], "a39c92")  # its floor
    t = .25  # the parapet
    for x, y, wide, deep in (((W + E) / 2, S + t / 2, E - W, t), ((W + E) / 2, N - t / 2, E - W, t),
                             (W + t / 2, (S + N) / 2, t, N - S - 2 * t), (E - t / 2, (S + N) / 2, t, N - S - 2 * t)):
        m.box(x, y, wide, deep, FLAT, TOP, BLACK)

    front, side = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S))
    long = N - S

    # Park Street.
    m.box(W + 1, S, 2.42, .42, HEAD, HIGH, METAL)  # over the open corner, on both streets
    m.box(W, S + .9, .42, 2.2, HEAD, HIGH, METAL)
    metal(front, NOOK + .28, DOOR0, LOW, plain)
    metal(front, DOOR0, DOOR1, HEAD, plain)
    metal(front, 7.9, E - W, LOW, plain)
    for u, v in ((NOOK - .17, NOOK + .28), (7.62, 7.9)):
        front.block(u, v, -1, TOP - .02, .3, PIER)
    doors = Wall(m, (d0, S + BACK), (d1, S + BACK))
    paint(doors, .1, DOOR1 - DOOR0 - .1, G, HEAD - .05, PIER)
    if plain:
        paint(doors, .2, DOOR1 - DOOR0 - .2, G + .1, HEAD - .15, GLASS, 2)
    else:
        for k in range(4):
            u = .18 + k * .63
            paint(doors, u, u + .55, G + .12, G + 2.2, GLASS, 2)
            paint(doors, u, u + .55, G + 2.33, HEAD - .15, GLASS, 2)
    name(m, front, plain)

    # The open corner: its back walls, the post and the planter with a wooden top.
    paint(Wall(m, (W, nook_y), (nook_x, nook_y)), .2, NOOK - .18, LOW, HEAD, RIB)
    m.face([(nook_x - .18, nook_y, LOW), (nook_x - .18, S + .3, LOW), (nook_x - .18, S + .3, HEAD), (nook_x - .18, nook_y, HEAD)], RIB)
    m.box(W + .2, S + .2, .2, .2, G + 1.1, HEAD, PIER)
    wide, end = .5, DEEP - .4
    for low, high, o, color in ((-1, G + 1, 0, YELLOW), (G + 1, G + 1.1, .08, WOOD)):
        m.box(W + 1, S + wide / 2 - .1, 2.2 + o, wide + o, low, high, color)
        m.box(W + wide / 2 - .1, S + end / 2 - .05, wide + o, end + .1 + o, low, high, color)

    # The side street, measured from the corner with Park Street.
    at = lambda s: long - s
    piers, windows = (2.4, 7.3, 12.1, 16.9, 21.7, 23.9), ((6.05, 8.7), (9.7, 12.35), (13.35, 16))
    for s0, s1, low in ((2.55, 6.05, LOW), (6.05, 8.7, G + 2.95), (8.7, 9.7, LOW), (9.7, 12.35, G + 2.95), (12.35, 13.35, LOW),
                        (13.35, 16, G + 2.95), (16, 16.75, LOW), (17.05, 18.45, LOW), (18.45, 20.25, G + 2.75), (20.25, 21.55, LOW)):
        metal(side, at(s1), at(s0), low, plain)
    for s0, s1, low in ((21.85, 23.75, LOW), (24.05, 27, LOW), (27, 29.4, G + 2.75)):
        metal(side, at(s1), at(s0), low, plain, PAINT)
    for s in piers:
        side.block(at(s) - .14, at(s) + (.2 if s == 2.4 else .14), HIGH if s in (7.3, 12.1) else -1, TOP - .02, .3, PIER)
    for s0, s1 in windows:
        paint(side, at(s1), at(s0), G + .8, G + 2.95, FRAME)
        paint(side, at(s1) + .2, at(s0) - .2, G + 1, G + 2.75, GLASS, 2)
    for s0, s1 in ((18.45, 20.25), (27, 29.4)):  # the two doorways, dark
        paint(side, at(s1), at(s0), G, G + 2.75, DARK)

    # The back is bare block in its own pale color under a dark edge.
    back = Wall(m, (E, N), (W, N))
    paint(back, 0, E - W, -1, TOP - .15, BLOCK)
    round_sign(m, plain)
