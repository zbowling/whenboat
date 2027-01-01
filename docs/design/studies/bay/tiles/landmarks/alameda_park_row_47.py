"""Daisy's Mercantile on Park Street: a narrow two-storey shop of tan brick. Known by its heavy green cornice on brackets under a brick
parapet, the pale green bay window left of the middle, one window with a small striped awning beside it, the green band over the shop,
and the wide green and white striped awning over a recessed door. The front is at -y."""
import math

from landmarks.kit import Wall

PLACE = (-122.243514, 37.763815)
TURN = 61.9
SITE = [(-5.3, -14.2), (-4.8, 15.1), (5.2, 15.1), (5.2, -15.3)]
MACHINES = [(-1.1, 11.2, 1.1, 1.4, 8.3, 10.3)]
MACHINES: list = []  # the scan is level there
OUTLINE = [(-3.7, -13.2), (3.7, -13.2), (3.7, 13.6), (-3.3, 13.6)]
SLANT = (-.108, -13.2, 13.6)  # the street isn't square to the side walls

BRICK, LINE, SIDE, ROOF = "c99f6e", "b48a5c", "ab7460", "d4d4d4"
PALE, GREEN, DEEP, WHITE = "aed2b3", "76ab8d", "659480", "e6e9e1"
GLASS, SHOP, CREAM = "19455e", "19394e", "cfe0c8"

W, E, F, B = -3.7, 3.7, -13.2, 13.6
WELL = (-2.1, -2.5, 6.5)  # a light well on the left side: its inner wall and its two ends, from the scan
LOW = 3.8  # the light well's floor
TOP = 9.05


def left(y):
    """The left side wall, which runs in a little toward the back."""
    return W + .4 * (y - F) / (B - F)


def roof(y):
    """The roof falls from both ends to a low line in the middle."""
    return 8.7 - (y - F) / (1 - F) if y < 1 else 7.7 + .7 * (y - 1) / (B - 1)


def striped(m, wall, x0, x1, n, profile, plain):
    """A striped awning: `profile` is its (out, z) from the wall down to the hem."""
    at = lambda x, p: wall.at(x - W, p[1], p[0])
    if plain:
        n, profile = 1, [profile[0], profile[-1]]
    for k in range(n):
        a, b = x0 + (x1 - x0) * k / n, x0 + (x1 - x0) * (k + 1) / n
        for p, q in zip(profile, profile[1:]):
            m.face([at(a, q), at(b, q), at(b, p), at(a, p)], CREAM if plain else DEEP if k % 2 else WHITE)
    if plain:
        return
    low = profile[-1][1] + .15
    m.face([at(x0, (0, low)), at(x1, (0, low)), at(x1, (profile[-2][0], low)), at(x0, (profile[-2][0], low))], DEEP)
    foot = (profile[0][0], profile[-1][1])
    for x in (x0, x1):
        ring = [at(x, foot)] + [at(x, p) for p in reversed(profile)]
        m.face(ring, WHITE)
        m.face(ring[::-1], WHITE)


def body(m, plain):
    lx, y0, y1 = WELL
    # The ground floor, with the door set back from the street.
    ring = [(W, F), (-1, F), (-.75, F + 1.1), (.7, F + 1.1), (1, F), (E, F), (E, B), (left(B), B)]
    for a, b, color in zip(ring, ring[1:] + ring[:1], (BRICK, GREEN, PALE, GREEN, BRICK, SIDE, SIDE, SIDE)):
        m.face([(*a, -1), (*b, -1), (*b, LOW), (*a, LOW)], color)
    m.face([(left(y0), y0, LOW), (lx, y0, LOW), (lx, y1, LOW), (left(y1), y1, LOW)], ROOF)
    m.face([(-1, F, 3.1), (-.75, F + 1.1, 3.1), (.7, F + 1.1, 3.1), (1, F, 3.1)], PALE)
    # Upstairs, around the light well.
    ring = [(W, F), (E, F), (E, 1), (E, B), (left(B), B), (left(y1), y1), (lx, y1), (lx, 1), (lx, y0), (left(y0), y0)]
    for k, (a, b) in enumerate(zip(ring, ring[1:] + ring[:1])):
        m.face([(*a, LOW), (*b, LOW), (*b, roof(b[1])), (*a, roof(a[1]))], BRICK if k == 0 else SIDE)
    e = 0 if plain else .15  # the roof ends inside the parapets
    for a, b, p, q in ((F, y0, W + e, left(y0) + e), (y0, 1, lx, lx), (1, y1, lx, lx), (y1, B, left(y1) + e, left(B) + e)):
        m.face([(p, a, roof(a)), (E - e, a, roof(a)), (E - e, b, roof(b)), (q, b, roof(b))], ROOF)
    # Parapets, high behind the front and lower farther back.
    m.prism([(W, F), (E, F), (E, F + .4), (W, F + .4)], 8.6, TOP, BRICK, LINE)


def parapets(m):
    y0, y1 = WELL[1:]
    for a, b, high in ((F + .4, -6.5, 8.95), (-6.5, B, 8.5)):
        m.prism([(E - .3, a), (E, a), (E, b), (E - .3, b)], 7.6, high, SIDE, LINE)
    for a, b, high in ((F + .4, -6.5, 8.95), (-6.5, y0, 8.5), (y1, B, 8.5)):
        m.prism([(left(a), a), (left(a) + .3, a), (left(b) + .3, b), (left(b), b)], 7.6, high, SIDE, LINE)
    m.prism([(3.1, -12.2), (3.65, -12.2), (3.65, -11.3), (3.1, -11.3)], 8.4, 9.5, SIDE, LINE)  # a chimney


def bay(m, wall, plain):
    ring = lambda z, more=0: [wall.at(x - W, z, o) for x, o in ((-2.4 - more, 0), (-1.75 - more / 2, .6 + more), (-.3 + more / 2, .6 + more), (.35 + more, 0))]
    parts = [(3.9, 6.7, 0, PALE)] if plain else [(3.98, 6.65, 0, PALE), (3.72, 3.98, .18, GREEN), (6.65, 6.8, .2, GREEN), (6.8, 6.97, .38, PALE)]
    for low, high, more, color in parts:
        m.loft(ring(low, more), ring(high, more), color)
        m.face(ring(high, more), color)
        m.face(ring(low, more)[::-1], color)
    foot = [p[:2] for p in ring(0)]
    for k, (a, b) in enumerate(zip(foot, foot[1:])):
        side = Wall(m, a, b)
        edge = .17 if k == 1 else .2
        if plain:
            side.flat(edge, side.long - edge, 4.68, 6.48, GLASS, out=.17)
        else:
            side.flat(edge, side.long - edge, 4.68, 5.48, GLASS, out=.17)
            side.flat(edge, side.long - edge, 5.63, 6.48, GLASS, out=.17)
            side.flat(edge, side.long - edge, 4.15, 4.48, GREEN, out=.17)


def shop(m, front, plain):
    if plain:
        front.flat(.6, 2.7, .5, 3, SHOP, out=.17)
        front.flat(4.75, 6.8, .5, 3, SHOP, out=.17)
        return
    for x0, x1 in ((-3.1, -1), (1, 3.1)):
        front.flat(x0 - W, x1 - W, -.6, 3.15, GREEN, out=.17)
        front.flat(x0 + .15 - W, x1 - .15 - W, .08, .4, CREAM, out=.34)
        half = (x1 - x0 - .45) / 2
        for a in (x0 + .15, x1 - .15 - half):
            front.flat(a - W, a + half - W, .6, 2.95, SHOP, out=.34)
    for a, b in (((-1, F), (-.75, F + 1.1)), ((.7, F + 1.1), (1, F))):
        side = Wall(m, a, b)
        side.flat(.2, side.long - .2, .6, 2.9, SHOP, out=.17)
    back = Wall(m, (-.75, F + 1.1), (.7, F + 1.1))
    for a in (.2, .8):
        back.flat(a, a + .45, .35, 2.5, SHOP, out=.17)


def draw(m, plain):
    body(m, plain)
    front = Wall(m, (W, F), (E, F))
    long = front.long
    bay(m, front, plain)
    shop(m, front, plain)

    # The band over the shop. Its faint lettering is too fine to draw.
    front.block(0, long, 3.2, 3.74, .2, GREEN)
    front.block(0, long, 3.74, 3.96, .42, PALE if plain else GREEN, PALE)
    striped(m, front, -3.1, 3.1, 23, [(.22, 3.2), (.62, 2.9), (.98, 2.5), (1.2, 2.16), (1.22, 1.97)], plain)

    # The single window, with its own little awning.
    x0, x1 = 1.41 - W, 2.49 - W
    if plain:
        front.flat(x0, x1, 4.85, 6.3, GLASS, out=.17)
    else:
        for a, b, low, high in ((x0 - .32, x0 - .16, 4.5, 6.7), (x1 + .16, x1 + .32, 4.5, 6.7), (x0 - .16, x1 + .16, 4.5, 4.64), (x0 - .16, x1 + .16, 6.55, 6.7)):
            front.flat(a, b, low, high, LINE, out=.17)
        front.flat(x0, x1, 4.78, 6.4, PALE, out=.17)
        front.flat(x0 + .13, x1 - .13, 4.93, 6.35, GLASS, out=.34)
        front.flat(x0 + .13, x1 - .13, 5.52, 5.67, PALE, out=.51)
        striped(m, front, 1.36, 2.54, 7, [(.2, 6.45), (.55, 6.25), (.68, 6.05), (.7, 5.9)], plain)

    # The cornice.
    front.block(0, long, 8.1, 8.42 if plain else 8.25, .65, GREEN, PALE)
    if plain:
        return
    front.block(0, long, 7.62, 8.1, .22, DEEP)
    n = 14
    for k in range(n):
        x = .35 + (long - .7) * k / (n - 1)
        front.block(x - .12, x + .12, 7.82, 8.1, .5, PALE)
    front.block(0, long, 8.25, 8.45, .82, PALE)
    # The sunk field of brick between the corners.
    front.flat(.35, .5, 4.1, 7.35, LINE, out=.17)
    front.flat(long - .5, long - .35, 4.1, 7.35, LINE, out=.17)
    front.flat(.35, long - .35, 7.35, 7.5, LINE, out=.17)
    parapets(m)
