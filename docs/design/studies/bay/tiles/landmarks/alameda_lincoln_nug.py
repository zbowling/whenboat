"""NUG on Lincoln Avenue: a narrow white two-story shop. What people know it by: the stepped parapet with two strips of red tile, the black
name with a round mark, the black-framed windows upstairs, two black awnings over shop windows with the doorway between them, and the long
plain white side wall on the driveway. The front is on Lincoln Avenue, at -y."""
import math

from landmarks.kit import Wall

PLACE = (-122.240372, 37.766168)
TURN = 146.4
SITE = [(-5.3, -13.3), (5.9, -13.3), (6.2, 13), (-3.3, 13), (-4.5, 3)]
MACHINES = [(1.4, 9.7, 4.3, 2.1, 5.5, 7.0)]
MACHINES: list = []  # the scan's are a tree over the back roof, and one drawn below
OUTLINE = [(-4.35, -11.9), (4.85, -11.9), (5.2, 12.5), (-2.5, 12.5), (-2.5, 3.6), (-3.55, 3.6)]

WHITE, CAP, ROOF, TILE, EAVE = "e9e7e2", "f1efea", "d4d4ca", "ab5a45", "5d4740"
BLACK, FRAME, GLASS, SHOP, PIPE = "2b2d2f", "3b3e40", "19455e", "19394e", "b9bab8"

W, E, S = -4.35, 4.85, -11.9
MID, STEP, N = -2.7, 3.6, 12.5
HEAD = 2.85  # over the doorway
DOOR = (-.85, 1.3)
TOP, LOW = 8.3, 7.75


def west(y):
    """The driveway wall, which runs in a little toward the back."""
    return W + (y - S) * .0516


def east(y):
    return E + (y - S) * .0143


def sash(w, x0, x1, z0, z1, panes, plain):
    """A black frame with its panes, each pair of edges a share of the width. Side panes have a rail across the middle."""
    w.flat(x0, x1, z0, z1, FRAME, 1)
    if plain:
        return
    wide = x1 - x0
    for a, b, rail in panes:
        a, b = x0 + wide * a, x0 + wide * b
        if rail:
            z = z0 + (z1 - z0) * rail
            w.flat(a, b, z0 + .17, z - .06, GLASS, 2)
            w.flat(a, b, z + .06, z1 - .17, GLASS, 2)
        else:
            w.flat(a, b, z0 + .17, z1 - .17, GLASS, 2)


def shopfront(w, x0, x1, plain):
    """Three wide panes with low lights over them, under a black awning."""
    w.flat(x0, x1, .65, 2.75, BLACK, 1)
    n = 1 if plain else 3
    wide = (x1 - x0 - .2) / n
    for k in range(n):
        a = x0 + .1 + k * wide
        w.flat(a + .06, a + wide - .06, .78, 2.0, SHOP, 2)
        w.flat(a + .06, a + wide - .06, 2.12, 2.65, SHOP, 2)


def awning(m, x0, x1):
    top, edge, foot, out = 3.2, 2.72, 2.5, S - .85
    m.face([(x0, out, edge), (x1, out, edge), (x1, S, top), (x0, S, top)], BLACK)
    m.face([(x0, out, foot), (x1, out, foot), (x1, out, edge), (x0, out, edge)], BLACK)
    m.face([(x0, S, edge), (x1, S, edge), (x1, out, edge), (x0, out, edge)], BLACK)
    m.face([(x0, S, edge), (x0, out, edge), (x0, S, top)], BLACK)
    m.face([(x1, out, edge), (x1, S, edge), (x1, S, top)], BLACK)


def name(m, plain):
    """NUG in strokes 15 cm wide, and the round mark left of it."""
    y, z0, z1, t = S - .16, 6.42, 7.08, .16
    if plain:
        m.panel((-1.25, S), (1.75, S), 6.5, 7, BLACK, .16)
        return

    def bar(a, b, low, high):
        m.face([(a, y, low), (b, y, low), (b, y, high), (a, y, high)], BLACK)

    def letter_n(a, b, low, high):
        bar(a, a + t, low, high)
        bar(b - t, b, low, high)
        m.face([(a + t, y, high - .24), (b - t, y, low), (b - t, y, low + .24), (a + t, y, high)], BLACK)

    letter_n(-.1, .45, z0, z1)
    bar(.58, .58 + t, z0, z1)
    bar(1.13 - t, 1.13, z0, z1)
    bar(.58 + t, 1.13 - t, z0, z0 + t)
    bar(1.25, 1.25 + t, z0, z1)
    bar(1.25 + t, 1.8, z1 - t, z1)
    bar(1.25 + t, 1.8, z0, z0 + t)
    bar(1.8 - t, 1.8, z0 + t, z0 + .38)
    bar(1.56, 1.8 - t, z0 + .24, z0 + .38)
    x, z, n = -.84, 6.77, 20
    for k in range(n):
        a, b = (2 * math.pi * i / n for i in (k, k + 1))
        m.face([(x + r * math.cos(u), y, z + r * math.sin(u)) for r, u in ((.47, a), (.62, a), (.62, b), (.47, b))], BLACK)
    letter_n(x - .31, x + .31, z - .3, z + .3)


def draw(m, plain):
    # The shop floor, open at the doorway, then the floor above and the lower rooms behind.
    a, b = DOOR
    m.prism([(W, S), (a, S), (a, S + 1), (b, S + 1), (b, S), (E, S), (east(MID), MID), (west(MID), MID)], -1, HEAD, WHITE)
    m.face([(a, S + 1, HEAD), (b, S + 1, HEAD), (b, S, HEAD), (a, S, HEAD)], WHITE)
    m.prism([(W, S), (E, S), (east(MID), MID), (west(MID), MID)], HEAD, 7.1, WHITE, ROOF)
    m.prism([(west(MID), MID), (east(MID), MID), (east(STEP), STEP), (west(STEP), STEP)], -1, 6.85, WHITE, ROOF)
    m.prism([(-2.5, STEP), (east(STEP), STEP), (east(N), N), (-2.5, N)], -1, 5.55, WHITE, ROOF)

    # The stepped parapet: corner blocks, the middle, and lower wall behind the tiles.
    back = S + 1.15
    m.prism([(W, S), (-3.35, S), (-3.35, back), (west(back), back)], 7.1, TOP, WHITE, CAP)
    m.prism([(3.75, S), (E, S), (east(back), back), (3.75, back)], 7.1, TOP, WHITE, CAP)
    m.box(.2, S + .3, 2.6, .6, 7.1, TOP + .08, WHITE, CAP)
    for x0, x1 in ((-3.35, -1.1), (1.5, 3.75)):
        m.box((x0 + x1) / 2, S + .2, x1 - x0, .4, 7.1, LOW, WHITE, CAP)
        m.face([(x0, S - .38, 7.45), (x1, S - .38, 7.45), (x1, S + .1, 8.05), (x0, S + .1, 8.05)], TILE)
        m.face([(x1, S + .4, LOW), (x0, S + .4, LOW), (x0, S + .1, 8.05), (x1, S + .1, 8.05)], TILE)
        m.box((x0 + x1) / 2, S - .15, x1 - x0, .4, 7.32, 7.45, EAVE)
    # Low walls along the roof's sides, and the raised block on the driveway side.
    for side, d in ((west, .25), (east, -.25)):
        p = [(side(back), back), (side(back) + d, back), (side(MID) + d, MID), (side(MID), MID)]
        m.prism(p if d > 0 else p[::-1], 7.1, 7.4, WHITE, CAP)
    m.prism([(west(-3.9), -3.9), (west(-3.9) + .9, -3.9), (west(MID) + .9, MID), (west(MID), MID)], 7.1, 7.9, WHITE, CAP)

    front = Wall(m, (W, S), (E, S))
    f = lambda x: x - W
    three = [(.065, .25, .55), (.31, .69, .68), (.75, .935, .55)]
    sash(front, f(-3.78), f(-.78), 4, 6, three, plain)
    sash(front, f(1.2), f(4.2), 4, 6, three, plain)
    sash(front, f(-.32), f(.77), 4.92, 5.82, [(.16, .84, 0)], plain)
    shopfront(front, f(-4.1), f(-1), plain)
    shopfront(front, f(1.47), f(4.62), plain)
    awning(m, W + .05, -.9)
    awning(m, 1.3, E - .05)
    name(m, plain)
    door = Wall(m, (a, S + 1), (b, S + 1))
    door.flat(0, b - a, 0, HEAD - .05, BLACK, 1)
    door.flat(.2, 1, .2, 2.2, SHOP, 2)
    door.flat(1.15, 1.95, .2, 2.2, SHOP, 2)

    # The driveway side has two windows upstairs. The other side is plain, and no photo shows the back.
    drive = Wall(m, (west(MID), MID), (W, S))
    s = lambda y: MID - y
    sash(drive, s(-7.75), s(-9.05), 4.1, 5.75, [(.13, .87, .5)], plain)
    sash(drive, s(-4.05), s(-5.85), 4.45, 5.55, [(.1, .9, 0)], plain)
    if plain:
        return
    for x0, x1 in ((-3.9, -.66), (1.08, 4.32)):  # sills
        front.block(f(x0), f(x1), 3.88, 3.99, .3, FRAME)
    m.rod((west(-2.2) - .1, -2.2, 0), (west(-2.2) - .1, -2.2, 6.5), .08, PIPE)
    # On the roof, from the photos; the scan is older.
    m.taper(-2.9, -4.7, .35, .35, 7.1, 8, CAP, 8)
    m.taper(-2.9, -4.7, .58, .58, 8, 8.45, CAP, 10)
    m.box(-1.9, -8.6, 1.5, 2.4, 7.1, 8.1, "8b8178", "a39a90")
    m.machine(2.4, 1.5, 1.6, 1.2, 6.85, 7.6)
