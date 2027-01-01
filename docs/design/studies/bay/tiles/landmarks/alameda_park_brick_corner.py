"""Brick corner shops on Park Street: one floor of tan brick with a stepped parapet and a row of white discs, dark awnings with white
names, a black tiled corner with the Hayashi entrance, red Hayashi sign and paper lanterns, a sushi picture window and Linguini's
checkered shopfront. The Park Street front is at -y, the cross street at -x; the other two sides show in no photo and stay plain."""
import math

PLACE = (-122.241291, 37.765670)
TURN = 236.3
SITE = [(9.2, 14.1), (9.2, -14.1), (-9.2, -14.1), (-9.2, 14.1)]
MACHINES = [(4.0, 4.3, 3.9, 2.2, 5.2, 6.1), (-0.4, 2.5, 0.8, 2.1, 5.2, 5.7), (-0.5, -6.6, 1.4, 1.5, 5.2, 6.5), (-3.2, -2.5, 1.1, 1.1, 5.2, 6.8)]
OUTLINE = [(7.7, 13.6), (-7.7, 13.6), (-7.7, -11.2), (7.7, -11.2)]

W, E, S, N = -7.7, 7.7, -11.2, 13.6
BRICK, BAND, COPING, ROOF = "bd9067", "a87d58", "d0b08a", "d4d4d2"
BLACK, AWNING, SLOPE, WHITE = "45454a", "38393a", "484c40", "f4f1ea"
GLASS, FRAME, RED, LANTERN = "19394e", "6b6b6e", "cf4a30", "c25548"

FRONT = ((W, S), (E, S))  # s is measured from the corner
SIDE = ((W, N), (W, S))  # s is measured from the back

# Block letters as bars (left, bottom, right, top) in a cell of 3 by 5
BARS = {
    "H": [(0, 0, .9, 5), (2.1, 0, 3, 5), (.9, 2, 2.1, 3)],
    "A": [(0, 0, .9, 5), (2.1, 0, 3, 5), (.9, 4, 2.1, 5), (.9, 1.8, 2.1, 2.8)],
    "Y": [(0, 2.5, .9, 5), (2.1, 2.5, 3, 5), (.9, 2, 2.1, 3), (1.05, 0, 1.95, 2)],
    "S": [(0, 4, 3, 5), (0, 3, .9, 4), (0, 2, 3, 3), (2.1, 1, 3, 2), (0, 0, 3, 1)],
    "I": [(1.05, 0, 1.95, 5)],
    "L": [(0, 0, .9, 5), (.9, 0, 3, 1)],
    "N": [(0, 0, .9, 5), (2.1, 0, 3, 5), (.9, 3.2, 1.4, 5), (1.25, 1.8, 1.75, 3.4), (1.6, 0, 2.1, 2)],
    "G": [(0, 0, .9, 5), (.9, 4, 3, 5), (.9, 0, 3, 1), (2.1, 1, 3, 2.6), (1.5, 1.8, 2.1, 2.6)],
    "U": [(0, 0, .9, 5), (2.1, 0, 3, 5), (.9, 0, 2.1, 1)],
}


def along(wall, s, out=0):
    a, b = wall
    n = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / n, (b[1] - a[1]) / n
    return a[0] + dx * s + dy * out, a[1] + dy * s - dx * out


def paint(m, wall, u, v, low, high, color, out):
    m.panel(along(wall, u), along(wall, v), low, high, color, out)


def words(m, wall, text, middle, low, tall, color, out, wide=.36, gap=.13):
    widths = [wide * .4 if c == "I" else wide for c in text]
    s = middle - (sum(widths) + gap * (len(text) - 1)) / 2
    for c, w in zip(text, widths):
        left = s - (wide - w) / 2  # an I is drawn in the middle of a narrow cell
        for x0, y0, x1, y1 in BARS[c]:
            paint(m, wall, left + x0 / 3 * wide, left + x1 / 3 * wide, low + y0 / 5 * tall, low + y1 / 5 * tall, color, out)
        s += w + gap


def awning(m, wall, u, v, plain, out=.85, top=3.7, fold=3.15, low=2.6):
    a, b = along(wall, u, .05), along(wall, v, .05)
    c, d = along(wall, u, out), along(wall, v, out)
    m.face([(*c, fold), (*d, fold), (*b, top), (*a, top)], SLOPE)
    m.face([(*c, low), (*d, low), (*d, fold), (*c, fold)], AWNING)
    if not plain:
        m.face([(*a, low), (*c, low), (*c, fold), (*a, top)], AWNING)
        m.face([(*d, low), (*b, low), (*b, top), (*d, fold)], AWNING)
        m.face([(*a, fold), (*b, fold), (*d, low), (*c, low)], AWNING)  # under side


def lantern(m, wall, s, color):
    x, y = along(wall, s, .6)
    m.taper(x, y, .08, .16, 1.98, 2.18, color, 6)
    m.taper(x, y, .16, .08, 2.18, 2.45, color, 6)


def shopfront(m, wall, u, v, low, high, bays, plain):
    paint(m, wall, u, v, low, high, GLASS, .3)
    if not plain:
        for k in range(bays + 1):
            s = u + (v - u) * k / bays
            paint(m, wall, s - .06, s + .06, low, high, FRAME, .46)


def draw(m, plain):
    m.prism(OUTLINE, -1, 5.15, BRICK, ROOF)
    # the parapet's raised middle on Park Street
    m.box(.2, S + .25, 4.9, .5, 5.15, 5.55, BRICK, COPING)
    long, side = E - W, N - S
    for wall, n in ((FRONT, long), (SIDE, side)):
        paint(m, wall, 0, n, 4.93, 5.15, COPING, .15)
        if not plain:
            paint(m, wall, 0, n, 4.55, 4.7, BAND, .15)
            for k in range(int(n / 1.55)):
                s = .7 + k * 1.55
                if wall is SIDE and side - 5.2 < s < side - .7:
                    continue  # the sign hangs here
                paint(m, wall, s, s + .22, 3.95, 4.17, WHITE, .3)
    if not plain:
        for u, v in ((6.3, 7.4), (8.1, 9.2)):
            paint(m, FRONT, u, v, 4.72, 4.9, BAND, .3)

    # the black tiled corner
    front_corner, side_corner = 5.4, 5.7
    paint(m, FRONT, 0, front_corner, 0, 3.6, BLACK, .15)
    paint(m, SIDE, side - side_corner, side, 0, 3.6, BLACK, .15)
    shopfront(m, FRONT, 1.2, 5.2, .15, 2.55, 4, plain)
    shopfront(m, SIDE, side - 4.9, side - .7, .15, 2.55, 4, plain)
    awning(m, FRONT, 0, front_corner, plain)
    awning(m, SIDE, side - side_corner, side, plain)

    # sushi picture window and Linguini's
    shopfront(m, FRONT, 5.8, 10.1, .55, 2.6, 3, plain)
    awning(m, FRONT, 5.65, 10.4, plain)
    shopfront(m, FRONT, 10.85, 13.6, 1.15, 2.6, 3, plain)
    paint(m, FRONT, 13.85, 14.9, .05, 2.6, FRAME, .15)
    paint(m, FRONT, 14.0, 14.75, .15, 2.4, GLASS, .3)
    awning(m, FRONT, 10.6, long - .15, plain)

    # the four hooded windows on the cross street, from the back
    for u, v in ((.7, 4.7), (5.5, 9.1), (10.1, 13.5), (14.8, 18.0)):
        middle = (u + v) / 2
        paint(m, SIDE, middle - 1.15, middle + 1.15, .85, 2.5, BAND, .15)
        shopfront(m, SIDE, middle - 1, middle + 1, .95, 2.45, 2, plain)
        awning(m, SIDE, u, v, plain, .7)

    # the red sign over the corner on the cross street
    middle = side - 2.9
    paint(m, SIDE, middle - 1.9, middle + 1.9, 3.74, 4.08, BLACK, .15)
    words(m, SIDE, "HAYASHI", middle, 4.12, .7, RED, .3, .44, .14)
    paint(m, SIDE, middle - .3, middle + .35, 4.88, 5.12, WHITE, .32)

    # a roof unit toward the back
    m.box(1.5, 8, 2.2, 1.8, 5.15, 5.95, "b9b7b2", "c9c7c2")
    if plain:
        return

    words(m, FRONT, "HAYASHI", front_corner / 2, 2.63, .5, WHITE, 1.02, .45, .15)
    words(m, SIDE, "HAYASHI", side - side_corner / 2, 2.63, .5, WHITE, 1.02, .48, .18)
    words(m, FRONT, "LINGUINI", (10.6 + long - .15) / 2, 2.63, .5, WHITE, 1.02, .45, .14)

    # white cards in the entrance windows
    for wall, s in ((FRONT, 2.5), (FRONT, 4.5), (SIDE, side - 3.3), (SIDE, side - 1.5)):
        paint(m, wall, s - .3, s + .3, 1.05, 1.75, WHITE, .62)
    # sushi on the picture window, and the OPEN light
    for s, z, wide, color in ((6.3, 1.0, .9, "d98278"), (7.3, 1.35, .9, "e3a064"), (8.4, 1.6, .8, "e8e2d4"), (9.1, .95, .6, "9a948c")):
        paint(m, FRONT, s, s + wide, z, z + .42, color, .62)
    paint(m, FRONT, 6.2, 7.3, 2.0, 2.4, RED, .62)
    # checkered tiles under Linguini's window
    paint(m, FRONT, 10.85, 13.6, .2, 1.1, WHITE, .15)
    for row in range(3):
        for k in range(row % 2, 9, 2):
            u = 10.85 + k * 2.75 / 9
            paint(m, FRONT, u, u + 2.75 / 9, .2 + row * .3, .5 + row * .3, BLACK, .3)

    for s, color in ((.4, LANTERN), (3.2, WHITE), (5.2, LANTERN), (5.95, WHITE), (7.8, LANTERN), (9.95, WHITE)):
        lantern(m, FRONT, s, color)
    for back, color in ((.4, LANTERN), (1.7, WHITE), (3.0, LANTERN), (4.3, WHITE), (5.3, LANTERN), (7.9, LANTERN), (12.4, WHITE)):
        lantern(m, SIDE, side - back, color)
