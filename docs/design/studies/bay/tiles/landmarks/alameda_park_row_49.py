"""Two-storey pale green corner block on Park Street, with shops below. People know it by the arched crest with blue medallions in the
middle of its roofline, the small blue gables and the row of tiles beside it, the cream belt of ornament between the storeys, the gray
awning on the corner and the bright blue restaurant sign. The front is at -y, and the side street is at -x."""
import math
from landmarks.kit import Wall

PLACE = (-122.243723, 37.763628)
TURN = 62.0
SITE = [(-9.4, -18.1), (-9.4, 18.1), (9.2, 18.1), (9.2, -19.6)]
MACHINES = [(-1.0, -7.3, 1.8, 1.8, 8.4, 9.3), (-0.5, -0.4, 3.6, 1.8, 8.4, 9.9), (2.6, -7.7, 1.8, 1.8, 8.4, 9.3), (-5.4, 14.5, 1.3, 2.3, 8.4, 10.4), (-0.4, 7.3, 2.9, 3.9, 8.4, 9.9), (5.9, 1.7, 0.9, 1.1, 8.4, 10.3), (5.2, 8.0, 2.0, 1.8, 8.4, 9.3)]
OUTLINE = [(-7.8, -16.95), (8.3, -16.95), (8.3, 17.4), (-7.8, 17.4)]
SLANT = (-.068, -16.95, 17.4)

WALL, DARK, CREAM, ROOF = "b5c4b2", "7f9585", "ebe6d6", "eaeaea"
GLASS, SHOP, FRAME, INK = "19455e", "19394e", "35433f", "3f444c"
BLUE, GABLE, TEAL, SIGN, GRAY, PINK = "5c6ea8", "55748c", "3fb5bd", "4fa3e0", "77757b", "d193bd"

W, E, S, N = -7.8, 8.3, -16.95, 17.4
FLAT, TOP, SILL = 8.4, 9.05, 5.85


def slab(m, w, x, shape, back, front, color):
    """An upright piece of roofline, its outline around x, from `back` to `front` metres out from the wall."""
    a, b = ([w.at(x + u, z, o) for u, z in shape] for o in (front, back))
    m.face(a, color)
    m.face(b[::-1], color)
    for k in range(len(shape)):
        j = (k + 1) % len(shape)
        m.face([a[k], b[k], b[j], a[j]], color)


def block(m, w, x0, x1, low, high, out, color):
    """A box on a wall, open at its back, which would lie too close to the wall."""
    a, b = ([w.at(x, z, o) for x, o in ((x0, -.05), (x0, out), (x1, out), (x1, -.05))] for z in (low, high))
    for k in range(3):
        m.face([a[k], a[k + 1], b[k + 1], b[k]], color)
    m.face(b, color)
    m.face(a[::-1], color)


def mirrored(half, low):
    """A symmetric outline from its right half, going up, with the middle of its foot first."""
    return [(0, low), *half, *[(-u, z) for u, z in half[::-1]]]


def ledge(m, out, low, high, color):
    """A band that runs along both streets and around the corner."""
    m.prism([(W - out, N - .15), (W - out, S - out), (E - .15, S - out), (E - .15, S + .2), (W + .2, S + .2), (W + .2, N - .15)], low, high, color)


def triple(w, x0, x1, plain):
    """A wide sash between two narrow ones, in a cream frame."""
    if plain:
        return w.flat(x0, x1, 5.95, 7.7, GLASS)
    side = (x1 - x0) * .2
    w.flat(x0, x1, 5.9, 7.8, CREAM)
    w.flat(x0 + .1, x0 + side, 6, 7.68, GLASS, 2)
    w.flat(x1 - side, x1 - .1, 6, 7.68, GLASS, 2)
    w.flat(x0 + side + .2, x1 - side - .2, 6, 7.68, GLASS, 2)
    w.flat(x0 + side + .2, x1 - side - .2, 6.95, 7.07, CREAM, 3)


def sash(w, x0, x1, low, high, plain):
    if plain:
        return w.flat(x0, x1, low, high, GLASS)
    w.flat(x0 - .1, x1 + .1, low - .12, high + .1, CREAM)
    w.flat(x0, x1, low, high, GLASS, 2)
    w.flat(x0, x1, (low + high) / 2 - .05, (low + high) / 2 + .05, CREAM, 3)


def strip(m, w, x):
    """A dark green panel with a diamond."""
    w.flat(x - .22, x + .22, 6.25, 7.8, DARK)
    m.face([w.at(x + u, 7.3 + v, .3) for u, v in ((0, -.2), (.16, 0), (0, .2), (-.16, 0))], INK)


def frieze(m, w, x0, x1, n):
    """Cream panels with a blue flower between brackets, under the sill."""
    w.flat(x0, x1, 4.75, 5.55, DARK)
    wide = (x1 - x0) / n
    for k in range(n):
        x = x0 + (k + .5) * wide
        w.flat(x - wide / 2 + .16, x + wide / 2 - .16, 5.02, 5.45, CREAM, 2)
        w.flat(x - .14, x + .14, 5.1, 5.38, BLUE, 3)
    for k in range(n + 1):
        x = min(max(x0 + k * wide, x0 + .1), x1 - .1)
        block(m, w, x - .1, x + .1, 4.85, 5.55, .45, CREAM)


def tiles(m, w, x0, x1, leave=()):
    """Short cream tiles standing in a row on the parapet."""
    n = round((x1 - x0) / .6)
    for k in range(n):
        x = x0 + (k + .5) * (x1 - x0) / n
        if all(abs(x - c) > r for c, r in leave):
            block(m, w, x - .13, x + .13, TOP, TOP + .2, .15, CREAM)


def gable(m, w, x, plain):
    """A small curved gable with a blue field."""
    half = [(.8, TOP), (.72, 9.2), (.42, 9.38), (.24, 9.75), (.1, 9.88)]
    slab(m, w, x, mirrored(half, TOP), -.25, .2, DARK)
    if not plain:
        m.face([w.at(x + u, z, .35) for u, z in ((-.5, 9.13), (.5, 9.13), (.28, 9.33), (.12, 9.68), (-.12, 9.68), (-.28, 9.33))], GABLE)


def crest(m, w, x, plain):
    """The arched crest: cream with blue medallions, a green rim and dark corbels below."""
    half = [(2.4, 9.1), (2.4, 9.6), (1.95, 9.65), (1.5, 10.02), (.95, 10.33), (.5, 10.47), (.42, 10.75), (.2, 10.92)]
    slab(m, w, x, mirrored(half, 9.1), -.3, .35, DARK)
    if plain:
        return
    inner = [(2.25, 9.22), (2.25, 9.47), (1.88, 9.5), (1.45, 9.83), (.9, 10.13), (.42, 10.27), (.3, 10.65), (.14, 10.78)]
    m.face([w.at(x + u, z, .5) for u, z in mirrored(inner, 9.22)], CREAM)
    for u, low, high, r in ((0, 9.45, 9.95, .17), (0, 10.2, 10.6, .15), (-.78, 9.5, 9.87, .13), (.78, 9.5, 9.87, .13), (-1.42, 9.4, 9.66, .12), (1.42, 9.4, 9.66, .12)):
        w.flat(x + u - r, x + u + r, low, high, BLUE, out=.65)
    for u in (-1.1, -.42, .42, 1.1):  # ribs between the medallions
        w.flat(x + u - .05, x + u + .05, 9.3, 9.9, DARK, out=.65)
    for k in range(6):
        u = x - 2 + k * .8
        block(m, w, u - .11, u + .11, 8.84, 9.1, .42, INK)


def awning(w, x0, x1, low, high, out, color):
    w.tiles(dict(color=color, out=out), x0, x1, low, high, False)


def front(m, plain):
    w = Wall(m, (W, S), (E, S))
    for x in (2.6, 13.55):
        triple(w, x - 1.15, x + 1.15, plain)
        gable(m, w, x, plain)
    for x in (5.5, 10.4):
        sash(w, x - .28, x + .28, 6.6, 7.7, plain)
    crest(m, w, 7.95, plain)
    awning(w, .65, 5.95, 2.8, 4.65, 1.15, GRAY)
    if plain:
        w.flat(7.2, 8.7, 6, 7.75, GLASS)
        w.flat(.5, 5.9, .5, 2.7, SHOP)
        w.flat(6.4, 15.2, .5, 4.6, SHOP)
        w.flat(8.8, 13, 2.95, 3.65, SIGN, 2)
        return
    for x in (.35, 4.92, 11.22, 15.75):
        block(m, w, x - .17, x + .17, 6.25, 8.8, .15, CREAM)
        block(m, w, x - .17, x + .17, SILL, 6.25, .15, DARK)
    for x in (.93, 4.3, 11.85, 15.25):
        strip(m, w, x)
    # The pair of windows in the middle, in a wide green frame with a cream edge.
    w.flat(6.75, 9.15, SILL, 8.25, CREAM)
    w.flat(6.87, 9.03, SILL, 8.13, DARK, 2)
    w.flat(7.15, 8.75, SILL, 7.85, CREAM, 3)
    for x in (7.25, 8.1):
        w.flat(x, x + .55, 5.97, 7.75, GLASS, 4)
        w.flat(x, x + .55, 6.85, 6.95, CREAM, 5)
    frieze(m, w, 0, w.long, 13)
    tiles(m, w, 0, w.long, ((2.6, .95), (13.55, .95), (7.95, 2.55)))

    # The corner shop under its awning.
    w.flat(.65, 1.6, .1, 2.7, SHOP)
    w.flat(1.95, 3.85, .6, 2.7, SHOP)
    w.flat(3.97, 5.85, .6, 2.7, SHOP)
    w.words("YOGOFINA", lambda u, v: w.at(.75 + u, 3.15 + v, 1.15 * (1 - (.35 + v) / 1.85) + .2), 4.8, .95, PINK)
    # The restaurant: high glass over a pale band, turquoise doors at both ends.
    w.flat(6.35, 15.3, .05, 4.7, FRAME)
    for k in range(8):
        x = 6.45 + k * 1.1
        w.flat(x, x + .95, 3.05, 4.58, SHOP, 2)
    w.flat(6.35, 15.3, 2.72, 2.95, CREAM, 2)
    for k in range(4):
        x = 7.95 + k * 1.45
        w.flat(x, x + 1.3, .75, 2.6, SHOP, 2)
    for x in (6.45, 13.9):
        w.flat(x, x + 1.3, .1, 2.6, TEAL, 2)
        w.flat(x + .3, x + 1, .45, 2.05, SHOP, 3)
    w.words("CHOLITA", lambda u, v: w.at(8.6 + u, 2.85 + v, .62), 4.7, .9, SIGN)
    for x in (.33, 6.17, 15.45, 15.8):
        block(m, w, x - .15, x + .15, -.5, 4.75, .3, CREAM)


def side(m, plain):
    w = Wall(m, (W, N), (W, S))
    for a, b in ((30.7, 33.2), (25.4, 27.9), (20.5, 22.9), (12, 14.5), (7.5, 10), (1.6, 4.2)):
        triple(w, a, b, plain)
    for x in (18.6, 16.4):
        sash(w, x - .45, x + .45, 6.3, 7.65, plain)
    gable(m, w, 31.9, plain)
    awning(w, .5, 5.4, 2.3, 3.7, 1.1, INK)
    awning(w, 6, 10.8, 2.3, 3, 1.1, "4b96c6")
    for a, b in ((.5, 5.2), (6.2, 10.8), (11.7, 15.4), (29.7, 33.9)):
        if plain:
            w.flat(a, b, .6, 2.7, SHOP)
    w.flat(0, 29.2, 4.68, 5.55, DARK)
    if plain:
        return
    w.flat(0, 29.2, 4.4, 4.68, CREAM)
    for a, b, n in ((.5, 5.2, 3), (6.2, 10.8, 3), (11.7, 15.4, 2)):
        wide = (b - a) / n
        for k in range(n):
            w.flat(a + k * wide + .06, a + (k + 1) * wide - .06, .35, 2.6, SHOP)
    w.flat(15.9, 16.9, .1, 2.6, DARK)
    for x in (29.95, 33.54, .6, 5.2):
        strip(m, w, x)
    for x in (29.37, 34.0, 5.9):
        block(m, w, x - .17, x + .17, 6.25, 8.8, .15, CREAM)
        block(m, w, x - .17, x + .17, SILL, 6.25, .15, DARK)
    frieze(m, w, 29.2, w.long, 4)
    for x in (23.9, 17.4, 10.8, 3):  # ornaments on the parapet
        block(m, w, x - .2, x + .2, 8.6, 9.4, .5, CREAM)
    tiles(m, w, 29.2, w.long, ((31.9, .95),))
    tiles(m, w, 0, 5.9, ((3, .4),))
    # The corner shop's window, and the blank panel over it.
    for k in range(3):
        w.flat(29.7 + k * 1.42, 29.7 + k * 1.42 + 1.3, .7, 2.75, SHOP)
    w.flat(29.5, 34, 2.85, 3.1, CREAM)
    w.flat(29.5, 34, 4.5, 4.7, CREAM)
    for x in (29.35, 34.02):
        block(m, w, x - .15, x + .15, -.5, 4.75, .3, CREAM)


def draw(m, plain):
    ring = lambda d, z: [(W + d, S + d, z), (E - d, S + d, z), (E - d, N - d, z), (W + d, N - d, z)]
    # The back and the wall over the neighbor are in no photo and stay plain.
    m.loft(ring(0, -1), ring(0, TOP), WALL)
    m.loft(ring(0, TOP), ring(.4, TOP), CREAM)
    m.loft(ring(.4, TOP), ring(.4, FLAT), WALL)
    m.face(ring(.4, FLAT), ROOF)
    ledge(m, .6, 5.55, SILL, CREAM)
    if not plain:
        ledge(m, .2, 8.8, TOP - .03, DARK)
    front(m, plain)
    side(m, plain)
