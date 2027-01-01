"""Hobnob on Park Street: a tall narrow tan front with a slanted blade sign in red neon letters and a cocktail glass, two upper windows, and
a pale panel with a dark sign over the shopfront. The front is on Park Street, at -y.

Known by: the leaning neon blade; the flat tan front, taller than both neighbors; two wide windows under a belt; the pale panel with
its black and gold sign; side walls that step down toward the back, brick on the left and tan boards on the right."""
import math
from landmarks.kit import Wall

PLACE = (-122.244162, 37.762972)
TURN = 61.1
SITE = [(5.5, -10.9), (-5.5, -10.9), (-5.5, 10.2), (5.5, 10.2)]
OUTLINE = [(4.0, -8.7), (4.0, 8.7), (-4.0, 8.7), (-4.0, -8.7)]

TAN, LINE, CAP, BOARDS, SEAM = "cfa986", "b08c6c", "7d5a4e", "d6bb96", "b99c78"
BRICK, COPING, ROOF, PALE, LEDGE = "a8705a", "8f9386", "aaaa9f", "d6d3cd", "b5b1a8"
GLASS, SHOP, FRAME, DOOR = "19455e", "19394e", "c9ccc9", "a3a9ad"
NEON, METAL, STRIP, DARK, GOLD = "ee4a3a", "a89a90", "cfc9be", "36343a", "d9a860"

FRONT, BACK, TOP = -8.7, 7.6, 10.4
INNER, LOW, HIGH, DEEP = (-8.95, -9.6), 5.45, 9.95, .75  # the blade: the side toward the wall at its foot and top, and how deep it is

# The strokes of the neon letters, from 0 to 1 across and up.
LEFT, RIGHT, FOOT, MID, HEAD = (0, 0, 0, 1), (1, 0, 1, 1), (0, 0, 1, 0), (0, .5, 1, .5), (0, 1, 1, 1)
LETTERS = {"H": [LEFT, RIGHT, MID], "O": [LEFT, RIGHT, FOOT, HEAD], "B": [LEFT, FOOT, MID, HEAD, (1, 0, 1, .4), (1, .6, 1, 1)], "N": [LEFT, RIGHT, (0, 1, 1, 0)]}


def slab(m, x0, x1, y0, y1, low, high, color, top=None, under=False):
    """A box by its sides. `under` closes its lower side, where the street sees it from below."""
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, low, high, color, top)
    if under:
        m.face([(x0, y0, low), (x0, y1, low), (x1, y1, low), (x1, y0, low)], color)


def inner(z):
    return INNER[0] + (INNER[1] - INNER[0]) * (z - LOW) / (HIGH - LOW)


def blade(m, plain):
    """The leaning sign, the same on both sides. Its letters are larger than the real ones, which would break up."""
    x = -.15
    # Outer edge, then the edge toward the wall.
    m.blade([(x, inner(LOW), LOW), (x, inner(LOW) - DEEP, LOW), (x, inner(HIGH) - DEEP, HIGH), (x, inner(HIGH), HIGH)], .5, METAL)
    m.blade([(x, FRONT + .1, 7.65), (x, inner(7.65) - .1, 7.65), (x, inner(9) - .1, 9), (x, FRONT + .1, 9)], .2, CAP)
    for side in (-1, 1):
        # u runs from left to right as read: away from the wall on one side, toward it on the other.
        def spot(u, z, out):
            return (x + side * out, inner(z) - (u if side < 0 else DEEP - u), z)
        if plain:
            m.face([spot(u, z, .42) for u, z in ((.15, 5.7), (DEEP - .15, 5.7), (DEEP - .15, 9.75), (.15, 9.75))], NEON)
        else:
            wide, high, thick = .44, .44, .16
            for k, letter in enumerate("HOBNOB"):
                foot = 9.28 - k * .71
                for a, b, d, e in LETTERS[letter]:
                    a, b, d, e = .155 + a * wide, foot + b * high, .155 + d * wide, foot + e * high
                    n = math.hypot(d - a, e - b)
                    u, v = (d - a) / n * thick / 2, (e - b) / n * thick / 2
                    m.face([spot(p, q, .42) for p, q in ((a - u + v, b - v - u), (d + u + v, e + v - u), (d + u - v, e + v + u), (a - u - v, b - v + u))], NEON)
        # The cocktail glass between the column and the wall.
        mid = -9.02
        def glass(u, z):
            return (x + side * .26, mid + side * u, z)
        for shape in ([(-.08, 8.3), (.08, 8.3), (.3, 8.85), (-.3, 8.85)], [(-.08, 7.95), (.08, 7.95), (.08, 8.3), (-.08, 8.3)],
                      [(-.25, 7.8), (.25, 7.8), (.25, 7.96), (-.25, 7.96)]):
            m.face([glass(*p) for p in shape], NEON)


def draw(m, plain):
    # The hall: a low pitched roof between side walls that step down from the front. The scan has the ridge just under the front's top.
    m.gable(-.075, (-8 + BACK) / 2, 7.15, BACK + 8, -1, 8.45, 10.25, BOARDS, ROOF, over=0)
    slab(m, -4, 4, BACK, 8.7, -1, 7.4, BOARDS, ROOF)  # the lower back, which no photo shows
    for y0, y1, high in ((-8, -5.6, 9.6), (-5.6, -2.7, 9.15), (-2.7, BACK, 8.7)):
        slab(m, -4, -3.65, y0, y1, -1, high - .6, BRICK)
        slab(m, -4, -3.65, y0, y1, high - .6, high, COPING)
    slab(m, 3.4, 4, -8, BACK, -1, 4.1, BOARDS)
    for y0, y1, high in ((-8, -6.5, 9.6), (-6.5, -4.6, 9.1), (-4.6, BACK, 8.6)):
        slab(m, 3.5, 3.84, y0, y1, 4, high, BOARDS)
        if not plain:
            for k in range(12):  # the joints of its boards, fewer than there are
                z = 4.5 + .45 * k
                if z + .2 < high:
                    m.panel((3.84, y0), (3.84, y1), z, z + .12, SEAM, .16)

    # The front: piers and a tall top around a recess with the windows.
    slab(m, -4, 4, -8.2, -8, -1, TOP - .1, TAN)
    slab(m, -4, 4, FRONT, -8.2, 7.45, TOP - .15, TAN, under=True)
    slab(m, -4, -3.5, FRONT, -8.2, -1, 7.45, TAN)
    slab(m, 3.5, 4, FRONT, -8.2, -1, 7.45, TAN)
    slab(m, -4, 4, FRONT - .15, -7.8, TOP - .15, TOP, CAP)
    slab(m, -3.7, 3.7, FRONT - .2, FRONT, 7.42, 7.65, LINE, under=True)
    wall = Wall(m, (-4, -8.2), (4, -8.2))
    for x0, x1 in ((.7, 3.15), (4.8, 7.25)):
        wall.flat(x0, x1, 5, 6.58, GLASS if plain else FRAME)
        if plain:
            continue
        wall.flat(x0 + .1, x1 - .1, 5.1, 6.48, GLASS, 2)
        wall.flat(x0, x1, 6.15, 6.27, FRAME, 3)
        for s in (.25, .77):
            wall.flat(x0 + (x1 - x0) * s - .05, x0 + (x1 - x0) * s + .05, 5, 6.15, FRAME, 3)
    face = Wall(m, (-4, FRONT), (4, FRONT))
    if not plain:  # the molding around the frieze
        for x0, x1, z0, z1 in ((.42, 7.58, 9.3, 9.42), (.42, 7.58, 8.18, 8.3), (.42, .54, 8.3, 9.3), (7.46, 7.58, 8.3, 9.3)):
            face.flat(x0, x1, z0, z1, LINE)

    # The pale panel, its sign and the ledge under it. The sign's gold script is too fine to draw, so it is a band.
    slab(m, -3.5, 3.5, FRONT, -8.2, 2.5, 4.95, TAN, under=True)
    slab(m, -3.7, 4, FRONT - .18, FRONT, 2.77, 4.95, PALE)
    slab(m, -1.32, 1.27, FRONT - .36, FRONT - .18, 3.55, 4.77, DARK, under=True)
    if not plain:
        m.panel((-.85, FRONT - .36), (.8, FRONT - .36), 4, 4.3, GOLD, .16)
    slab(m, -4, 4, FRONT - .5, FRONT, 2.5, 2.77, LEDGE, under=True)

    # The shopfront behind the parklet: a dark entry, three panes and a gray door.
    slab(m, -3.5, 3.5, -8.45, -8.2, -1, 2.5, PALE)
    shop = Wall(m, (-4, -8.45), (4, -8.45))
    shop.flat(.75, 2.65, .1, 2.4, SHOP)
    for x0, x1 in ((3.2, 4.12), (4.3, 5.2), (5.38, 6.28)):
        shop.flat(x0, x1, .25, 2.4, SHOP)
    shop.flat(6.65, 7.5, .1, 2.2, DOOR)

    blade(m, plain)
