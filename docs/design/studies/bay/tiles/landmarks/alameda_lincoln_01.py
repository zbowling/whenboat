"""Phoenix workshop on Lincoln Avenue: a long gray block building under a low barrel roof, its left wall running on past a glass showroom with
a flat, pale, overhanging roof. Known by that roof, the tall wall end beside it, the colored crown on the left wall, the white crown and name
on the right wall, the white crane on the showroom, and the fenced yard with its shade sail."""
import math
from landmarks.kit import Wall, GLASS

PLACE = (-122.241730, 37.767184)
TURN = 331.6
SITE = [(-9.0, 21.7), (8.9, 21.7), (9.0, -19.6), (4.7, -19.6), (4.7, -20.8), (-9.0, -21.9)]
OUTLINE = [(-7.5, 20.2), (-7.5, -20.2), (3.2, -19.4), (3.1, -14.4), (7.5, -14.4), (7.4, 20.2)]

LEFT, FRONT, RIGHT, INNER, BACK = "8b9092", "777b7d", "5d636d", "5b5f64", "83878a"
ROOF, SLAB, SOFFIT, FRAME, CURTAIN = "b5b5b5", "c3c4bf", "77797a", "53595d", "9eaaa6"
WHITE, RED, PEACH, BLUE = "ecebe5", "d0604e", "e6c4a2", "a9cfd8"
W, E, S, N = -7.5, 7.5, -14.4, 20.2
END = -19.8  # the left wall's end at the street
STEP = -8.8  # where its top steps down
LOW, HIGH = 3.15, 3.6  # the showroom's roof


def quad(m, a, b, z0, z1, color):
    m.face([(*a, z0), (*b, z0), (*b, z1), (*a, z1)], color)


def roof(m, plain):
    """A low barrel that sinks toward both ends."""
    n = 4 if plain else 8
    rows = []
    for y, crown in ((S + .2, 4.75), (-9, 5.65), (13, 5.65), (N, 4.5)):
        rows.append([(W + .2 + 14.6 * k / n, y, 4.2 + (crown - 4.2) * (1 - (2 * k / n - 1) ** 2)) for k in range(n + 1)])
    for a, b in zip(rows, rows[1:]):
        for k in range(n):
            m.face([a[k], a[k + 1], b[k + 1]], ROOF)
            m.face([a[k], b[k + 1], b[k]], ROOF)
    m.face(rows[-1][::-1], BACK)


def showroom(m, plain):
    front = Wall(m, (-7.2, -19.7), (3.3, -18.9))
    side = Wall(m, (3.3, -18.9), (3.3, S))
    m.prism([(-7.3, -19.7), (3.3, -18.9), (3.3, S + .1), (-7.3, S + .1)], -1, LOW, FRAME)
    slab = [(-8, -21.5), (3.9, -20.6), (3.9, S + .1), (-7.35, S + .1), (-7.35, -19.95), (-8, -19.95)]
    m.prism(slab, LOW, HIGH, SLAB, ROOF)
    m.face([(-7.35, S, LOW), (3.9, S, LOW), (3.9, -20.6, LOW), (-7.35, -21.45, LOW)], SOFFIT)
    m.face([(-8, -19.95, LOW), (-7.35, -19.95, LOW), (-7.35, -21.45, LOW), (-8, -21.5, LOW)], SOFFIT)
    if plain:
        front.flat(.1, 10.4, .3, 3, GLASS)
        side.flat(.1, 4.4, .3, 3, GLASS)
        return
    edges = [0, 1, 2, 3, 4, 5.7, 6.8, 7.9, 9.2, 10.5]
    for k, (a, b) in enumerate(zip(edges, edges[1:])):
        front.flat(a + .08, b - .08, 2.6, 3.08, GLASS)
        if k == 4:  # the double door
            front.flat(a + .1, a + .8, .3, 2.45, GLASS)
            front.flat(a + .9, b - .1, .3, 2.45, GLASS)
        else:  # curtains behind the panes
            front.flat(a + .08, b - .08, .4, 2.48, GLASS if k == 5 else CURTAIN)
    for k in range(3):
        side.flat(k * 1.5 + .1, k * 1.5 + 1.4, .4, 2.45, GLASS)
        side.flat(k * 1.5 + .1, k * 1.5 + 1.4, 2.6, 3.08, GLASS)
    # The name on the roof's edge is too small for letters: a white band.
    Wall(m, (-8, -21.5), (3.9, -20.6)).flat(7.6, 9.6, LOW + .1, HIGH - .08, WHITE)


def crane(m, plain):
    """The white crane on the showroom's roof, with a dark basket on its hook."""
    n = 3 if plain else 5
    for x in (1, 1.9):
        for y in (-19.3, -18.5):
            m.rod((x, y, HIGH - .1), (x + .1, y, 4.6), .08, WHITE, n)
    m.box(1.5, -18.9, 1.2, 1, 4.45, 4.65, WHITE)
    m.rod((1.3, -18.9, 4.6), (2, -19.4, 5.35), .09, WHITE, n)
    m.rod((1.9, -19.1, 4.6), (2, -19.4, 5.35), .09, WHITE, n)
    m.rod((2, -19.4, 5.35), (2.7, -19.9, 5.2), .09, WHITE, n)
    m.rod((2.6, -19.8, 5.2), (2.6, -19.8, 4.3), .06, FRAME, 3)
    m.box(2.6, -19.8, 1.1, .7, 3.95, 4.35, FRAME)


def crown(m):
    """Diamonds on the left wall, red below and white flames above."""
    def diamond(y, z, color, tall=.3, top=None):
        x = W - .15
        m.face([(x, y, z - tall), (x, y - .23, z), (x, y, z + (top or tall)), (x, y + .23, z)], color)
    mid = -15.2
    for k in range(6):
        diamond(mid - 1.25 + .5 * k, 3.8, RED)
        diamond(mid - 1.25 + .5 * k, 4.4, PEACH if k in (2, 3) else WHITE, top=(.65, .5, .3, .3, .5, .65)[k])
    for k in range(5):
        diamond(mid - 1 + .5 * k, 4.1, (WHITE, PEACH, WHITE, PEACH, WHITE)[k])
    diamond(mid, 4.7, WHITE, top=.35)
    for y, z, color in ((mid + 1, 3.25, RED), (mid - .7, 3.3, PEACH), (mid + .2, 3, BLUE), (mid + .2, 2.35, PEACH)):
        diamond(y, z, color)


def name(m):
    """A white lattice crown over the name on the right wall."""
    wall = Wall(m, (E, S), (E, N))
    wall.words("PHOENIX", lambda u, v: wall.at(2.5 + u, 2.2 + v, .15), 4.9, .95, WHITE)
    mid = 4.95
    def stroke(a, z0, b, z1):
        long = math.hypot(b - a, z1 - z0)
        u, v = (b - a) / long * .08, (z1 - z0) / long * .08
        m.face([wall.at(mid + p, z, .15) for p, z in ((a + v, z0 - u), (b + v, z1 - u), (b - v, z1 + u), (a - v, z0 + u))], WHITE)
    peaks = [(-2, 4.65), (-1.5, 3.45), (-1, 4.4), (-.5, 3.45), (0, 4.7), (.5, 3.45), (1, 4.4), (1.5, 3.45), (2, 4.65)]
    for a, b in zip(peaks, peaks[1:]):
        stroke(*a, *b)
    for k in range(4):  # the small diamonds between the points
        x = -1.5 + k
        stroke(x - .5, 3.45, x, 4.3)
        stroke(x, 4.3, x + .5, 3.45)


def yard(m, plain):
    """The picket fence, and the gray sail over the yard."""
    sail = [(4.1, -17.4, 2.55), (7.1, -17.2, 2.75), (7.3, -14.5, 3.5), (4.2, -14.5, 3.3)]
    m.face(sail, "8f9192")
    m.face(sail[::-1], "6f7274")
    for x, y, z in sail[:2]:
        m.rod((x, y, -.5), (x, y, z + .1), .08, FRAME, 3)
    for a, b in (((3.75, -18.8), (7.4, -18.3)), ((7.4, -18.3), (7.4, -14.6))):
        if plain:
            quad(m, a, b, .2, 2.3, "b9bcb8")
            quad(m, b, a, .2, 2.3, "b9bcb8")
            continue
        for z in (.55, 2):
            m.rod((*a, z), (*b, z), .07, "b9bcb8", 4)
        long = math.dist(a, b)
        n = round(long / .32)
        turn = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        for k in range(n + 1):
            x, y = (a[i] + (b[i] - a[i]) * k / n for i in (0, 1))
            m.box(x, y, .17, .12, -.3, 2.35, "c0c3bf", turn=turn)


def draw(m, plain):
    # The long building. Its back and the left wall behind the neighbor show in no photo and stay plain.
    roof(m, plain)
    m.box(-1.95, S + .15, 10.5, .3, 3.3, 5, FRONT)
    m.box(5.35, S + .15, 4.3, .3, -1, 5, FRONT)
    m.box(E - .15, (S + .3 + N) / 2, .3, N - S - .3, -1, 4.95, RIGHT)
    m.box(W + .15, (N + STEP) / 2, .3, N - STEP, -1, 4.7, LEFT)
    m.box(0, N - .15, 14.4, .3, -1, 4.2, BACK)
    # The left wall is taller toward the street and goes on past the front, beside the showroom.
    m.box(W + .15, (END + STEP) / 2, .3, STEP - END, -1, 5.4, LEFT)
    quad(m, (W + .45, END + .05), (W + .45, S), HIGH, 5.35, INNER)
    showroom(m, plain)
    crane(m, plain)
    yard(m, plain)
    # The dark opening to the yard.
    Wall(m, (3.9, S), (E, S)).flat(.4, 3.1, -.2, 3.1, "3f4a52")
    if plain:
        return
    Wall(m, (W, N), (W, END)).block(39.1, 39.4, .1, 5.3, .15, "6f7477")  # pipes by the wall's end
    crown(m)
    name(m)
    # What the scan has on the roof. It lies about 1 m toward +x of the walls there. One more, near the front,
    # would show over the parapet, and the photos have nothing there.
    for x, y, wide, deep, tall in ((3.6, -3.8, 1.6, 2.2, .6), (-3.5, -4, 1.6, 2.5, .6), (3.5, 2, 1.4, 2.2, .6),
                                   (0, 3.2, 1, 1.8, .7), (-3.7, 1.7, 1.1, 1.6, .6), (3.6, 7.6, 1.4, 2.2, .7), (.1, 12.6, .9, 1.8, .8)):
        z = 5.65 - 1.45 * (x / 7.3) ** 2
        m.machine(x, y, wide, deep, z - .4, z + tall)
