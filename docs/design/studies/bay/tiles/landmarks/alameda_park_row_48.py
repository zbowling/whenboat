"""A low tan brick shop on Park Street. What people know it by:
- the parapet, rising from both ends to a raised step with a shield in the middle
- a row of five brown brick diamonds under it
- the long row of upper panes with white bars, and a large arch between two half arches on the left and again on the right
- white shopfronts set with small black diamonds, with a deep entry on the left
- pink terracotta along the top, over the panes and up both ends."""
import math

from landmarks.kit import Wall

PLACE = (-122.243596, 37.763736)
TURN = 61.3
SITE = [(-8.9, -14.7), (-9.3, 16.4), (6.8, 16.5), (6.8, 12.5), (9.3, 12.5), (9.1, -16.6)]
MACHINES = [(2.7, 12.9, 1.6, 0.9, 3.3, 5.3)]
OUTLINE = [(-7.4, -14.1), (7.55, -14.1), (7.35, 10.9), (5.3, 10.9), (5.3, 14.9), (.2, 14.9), (.2, 10.9), (-3.1, 10.9), (-3.1, 13), (-7.8, 13), (-7.8, 10.9)]
SLANT = (-.103, -14.1, 10.9)  # the street isn't square to the side walls

BRICK, BROWN, TAN, PINK = "c99f6e", "94634c", "dcc39a", "d8ad97"
WHITE, BLACK, ROOF, SIDE = "ece7dd", "45454a", "eaeaea", "b9a58c"
CLEAR, FROSTED, SHOP = "19455e", "8d9a9b", "19394e"

W, E, F, B = -7.4, 7.55, -14.1, 10.9
LINTEL, BAND, PANES, LEDGE = 2.95, 3.25, 4.7, 5
STEP = (5.18, 9.65)  # the raised middle, in metres from the left end
TOP = 7
LEFT, RIGHT = (.5, 1.03, 1.73, 2.42, 3.33, 4.25, 5.16, 6.07, 7), (7.92, 8.66, 9.47, 10.23, 10.98, 11.7, 12.43, 13.16, 13.87, 14.45)
BOW = [(-7.8, 5.65), (-5, 5.9), (-3, 6.3), (-1, 6.72), (.5, 6.85), (2, 6.68), (4, 6.28), (5.7, 5.9), (7.4, 5.65)]  # the roof, from the scan


def slab(m, shape, y0, y1, color, back=True):
    """A convex outline of x and z, counterclockwise from the street, drawn out from y0 to y1."""
    a, b = [(x, y0, z) for x, z in shape], [(x, y1, z) for x, z in shape]
    m.face(a, color)
    if back:
        m.face(b[::-1], color)
    for k in range(len(a)):
        j = (k + 1) % len(a)
        m.face([a[k], b[k], b[j], a[j]], color)


def diamond(m, w, x, z, wide, tall, color, layer=1):
    m.face([w.at(x + u, z + v, .15 * layer) for u, v in ((0, -tall), (wide, 0), (0, tall), (-wide, 0))], color)


def curve(m, w, x, z, wide, tall, start, end, n):
    """A white bar bent along part of an ellipse."""
    for k in range(n):
        t = [math.radians(start + (end - start) * i / n) for i in (k, k + 1)]
        ring = [(x + (wide + d) * math.cos(a), z + (tall + d) * math.sin(a)) for d, a in ((-.08, t[0]), (.08, t[0]), (.08, t[1]), (-.08, t[1]))]
        m.face([w.at(u, v, .3) for u, v in ring], WHITE)


def arches(m, w, bars):
    """A half arch, a whole arch over two panes, and a half arch."""
    a, b, c, d, e = bars
    curve(m, w, c, 3.75, c - b, .87, 0, 180, 10)
    curve(m, w, b, BAND, b - a, .62, 90, 180, 5)
    curve(m, w, d, BAND, e - d, .62, 0, 90, 5)


def glass(w, x0, x1, low=.75, high=2.8, out=.15):
    w.flat(x0, x1, low, high, SHOP, out=out)


def draw(m, plain):
    # The shops' floor, with the entry cut out of it, then the walls above and the bowed roof.
    entry = [(-5.4, F), (-3.2, F + 1.4), (-1.3, F + 1.4), (.3, F)]
    foot = [(W, F), *entry, (E, F), (7.35, B), (-7.8, B)]
    for k, (a, b) in enumerate(zip(foot, foot[1:] + foot[:1])):
        m.face([(*a, -1), (*b, -1), (*b, LINTEL), (*a, LINTEL)], WHITE if k < 5 else BRICK)
    m.face([(x, y, LINTEL) for x, y in entry], WHITE)
    m.loft([(W, F, LINTEL), (E, F, LINTEL), (7.35, B, LINTEL), (-7.8, B, LINTEL)], [(W, F, 5.65), (E, F, 5.65), (7.35, B, 5.65), (-7.8, B, 5.65)], BRICK)
    for (x0, z0), (x1, z1) in zip(BOW, BOW[1:]):
        f0, f1 = max(W, x0), x1
        m.face([(f0, F + .3, z0), (f1, F + .3, z1), (x1, B, z1), (x0, B, z0)], ROOF)
    m.face([(x, B, z) for x, z in BOW][::-1], SIDE)
    for spot in ((2.3, -7, 1.6, 1.1, 6.3, 8), (3.5, -1.4, 1.5, 1.2, 6.1, 8.3), (-1.9, 4.5, .9, .9, 6.3, 7.6)):  # from the scan, on the curved roof
        m.machine(*spot)
    # No photo shows the back: two low rooms from the scan, left plain.
    m.prism([(.2, B - .1), (5.3, B - .1), (5.3, 14.9), (.2, 14.9)], -1, 3.3, SIDE, ROOF)
    m.prism([(-7.6, B - .1), (-3.1, B - .1), (-3.1, 13), (-7.6, 13)], -1, 3.2, SIDE, ROOF)

    # The parapet and its coping.
    s0, s1 = W + STEP[0], W + STEP[1]
    for x0, x1, z0, z1 in ((W, s0, 5.95, 6.55), (s0, s1, TOP, TOP), (s1, E, 6.55, 5.95)):
        slab(m, [(x0, 5.6), (x1, 5.6), (x1, z1), (x0, z0)], F, F + .4, BRICK)
        slab(m, [(x0, z0 - .02), (x1, z1 - .02), (x1, z1 + .15), (x0, z0 + .15)], F - .15, F + .55, PINK)

    w = Wall(m, (W, F), (E, F))
    w.block(0, w.long, PANES, LEDGE, .2, PINK)
    w.block(.38, 14.57, 2.85, BAND, .15, WHITE)
    w.flat(.38, 7, BAND, PANES, CLEAR)
    w.flat(7, 14.57, BAND, PANES, FROSTED)
    for x in (0, w.long - .38):
        slab(m, [(W + x, -1), (W + x + .38, -1), (W + x + .38, 5.95), (W + x, 5.95)], F - .25, F, PINK, False)
    door = Wall(m, entry[1], entry[2])
    sides = [Wall(m, entry[0], entry[1]), Wall(m, entry[2], entry[3])]
    for side in sides:
        glass(side, .3, side.long - .3, out=.2)
    glass(door, .15, door.long - .15, .45, out=.2)
    glass(w, .8, 1.75)
    glass(w, 7.95, 9.95)
    glass(w, 10.7, 11.95)
    glass(w, 12.3, 13.55, .3)  # the right shop's door
    glass(w, 13.8, 14.25)
    if plain:
        return

    for x in (*LEFT, *RIGHT):
        w.flat(x - .08, x + .08, BAND, PANES, WHITE, 2)
    w.flat(.38, 14.57, BAND - .1, BAND + .08, WHITE, 2)
    arches(m, w, LEFT[4:])
    arches(m, w, RIGHT[3:8])
    for x0, x1 in ((.1, .3), (.86, 1.04), (door.long - .3, door.long - .1)):  # a pair of doors
        door.flat(x0, x1, .3, 2.8, WHITE, out=.38)

    # Black diamonds: in pairs over the shops, up the posts and along the foot of the windows.
    for k in range(13):
        for d in (-.2, .2):
            diamond(m, w, 1 + k * 1.08 + d, 3.05, .13, .14, BLACK, 2)
    for x in (.6, 10.32, 12.12, 13.68, 14.41):
        for k in range(5):
            diamond(m, w, x, .55 + k * .52, .13, .14, BLACK)
    for wall, x0, x1 in ((w, 1, 1.7), (w, 8.1, 9.8), (w, 10.9, 11.8), (sides[0], .4, 2.2), (sides[1], .4, 1.8)):
        n = max(1, round((x1 - x0) / .45))
        for k in range(n + 1):
            diamond(m, wall, x0 + (x1 - x0) * k / n, .48, .13, .14, BLACK, 1.35 if wall is not w else 1)

    # The brick diamonds, each with a pale middle, and the terracotta under the coping.
    for k in range(5):
        diamond(m, w, 7.42 + (k - 2) * .83, 5.88, .41, .42, BROWN)
        diamond(m, w, 7.42 + (k - 2) * .83, 5.88, .2, .21, TAN, 2)
    for x0, x1 in ((6, 6.95), (7.9, 8.85)):
        w.flat(x0, x1, 6.56, 6.8, PINK)
    for x in (5.85, 9):
        w.block(x - .15, x + .15, 6.4, TOP, .2, PINK)
    shield = [(7.42, 6.4), (7.65, 6.65), (7.67, 7.1), (7.55, 7.35), (7.29, 7.35), (7.17, 7.1), (7.19, 6.65)]
    slab(m, [(W + x, z) for x, z in shield], F - .35, F + .15, PINK)
    for x in (STEP[0] + .2, STEP[1] - .2):  # finials on the step's ends
        m.taper(W + x, F + .15, .2, .05, TOP + .1, TOP + .45, PINK, 4, 45)
    for x in (.2, w.long - .2):  # urns on the end piers
        m.taper(W + x, F, .1, .2, 5.95, 6.3, PINK, 6)
        m.taper(W + x, F, .2, .05, 6.3, 6.55, PINK, 6)
