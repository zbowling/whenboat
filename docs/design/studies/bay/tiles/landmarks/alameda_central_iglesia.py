"""La Luz del Mundo church: a white mission-style house with
- a square bell tower on the corner, its open belfry under a tan band and a small white dome,
- curved parapet gables with a round ornament, one over the front and one over the big arched window on the side street,
- brown tile roofs and eaves, and a tiled porch between two stone plinths with lions,
- four-lobed ornaments at the tower's foot, a long sign band, and a low white fence around the corner garden.
The side street is at -y and the front, with the porch, at -x. No photo shows the back and the far end: they are plain."""
import math

from landmarks.kit import Wall

PLACE = (-122.246941, 37.766402)
TURN = 61.8
SITE = [(-26.8, -9.4), (21.7, -9.4), (21.7, 7.9), (-3.9, 7.9), (-3.9, 9.4), (-21.7, 8.2), (-26.8, 5.6)]
MACHINES = [(-8.6, -3.0, 1.3, 3.8, 8.3, 9.1), (-8.6, 2.4, 1.4, 3.4, 8.3, 9.2), (2.8, -0.5, 2.5, 2.3, 9.6, 10.5), (17.8, -4.5, 1.3, 1.1, 7.5, 9.0)]
OUTLINE = [(10.9, -7.4), (20.2, -7.3), (20.2, 6.4), (-5.4, 6.4), (-5.4, 7.9), (-9.1, 7.9), (-9.1, 6.7), (-20.2, 6.7), (-20.2, -7.4), (-15.2, -7.4), (-15.2, -6.5), (-9.4, -6.5), (-9.4, -7.9), (-0.8, -7.9), (-0.8, -6.4), (10.9, -6.4)]

WHITE, SHADE, TAN = "efece6", "e2ded6", "b9aa97"
INSIDE = "aea595"  # the belfry within
TILE, TOP, LOW, PINK = "93796a", "bfaa95", "ddd6cb", "cfae9f"
GLASS, DOOR, STONE, GOLD, LACE = "19455e", "8d7f74", "c2a88c", "a8935c", "c3d2c6"

S, N, W, MID, E, END = -6.4, 6.4, -16, -6.6, 10.9, 20.2  # the walls; MID is where the roof steps down
TX, TY, HALF = -17.8, -5.5, 1.9  # the tower


def window(w, x0, x1, z0, z1, plain, n=1, arch=0):
    """Tan frame, glass, posts between the panes and a sill."""
    if plain:
        return w.flat(x0, x1, z0, z1, GLASS, 1, arch)
    w.flat(x0 - .15, x1 + .15, z0 - .1, z1 + .15, TAN, 1, arch and arch + .1)
    w.flat(x0, x1, z0, z1, GLASS, 2, arch)
    for k in range(1, n):
        x = x0 + (x1 - x0) * k / n
        w.flat(x - .1, x + .1, z0, z1 - arch * .3, TAN, 3)
    w.block(x0 - .25, x1 + .25, z0 - .4, z0 - .1, .35, TAN)


def lobes(w, x, z, wide, tall, color, inner, first=1):
    """A round ornament with a lobe on each side, built of upright and level pieces that the apps' rounding leaves whole."""
    for layer, k, paint in ((first, 1, color), (first + 1, .66, inner)):
        a, b = k * wide / 2, k * tall / 2
        for u, v in ((a * .55, b), (a * .8, b * .72), (a, b * .42)):
            w.flat(x - u, x + u, z - v, z + v, paint, layer)


def gable(m, w, x, wide, low, high):
    """A curved parapet: shoulders, a hollow step, and a round top."""
    h, r = wide / 2, wide * .27
    spring = high - r
    half = [(h, low), (h, spring - .75), (h * .84, spring - .55), (h * .68, spring - .3), (h * .6, spring)]
    half += [(r * math.cos(t), spring + r * math.sin(t)) for t in (.4, .8, 1.2)] + [(.1, high)]
    for (u0, z0), (u1, z1) in zip(half, half[1:]):
        for out, way in ((.2, 1), (-.3, -1)):
            m.face([w.at(x - u0, z0, out), w.at(x + u0, z0, out), w.at(x + u1, z1, out), w.at(x - u1, z1, out)][::way], WHITE)
        m.face([w.at(x + u0, z0, .2), w.at(x + u0, z0, -.3), w.at(x + u1, z1, -.3), w.at(x + u1, z1, .2)], SHADE)
        m.face([w.at(x - u0, z0, -.3), w.at(x - u0, z0, .2), w.at(x - u1, z1, .2), w.at(x - u1, z1, -.3)], SHADE)
    m.face([w.at(x - .1, high, .2), w.at(x + .1, high, .2), w.at(x + .1, high, -.3), w.at(x - .1, high, -.3)], SHADE)


def roof(m, x0, y0, x1, y1, low, high, deep, east=True):
    """Tile slopes on all sides of a nearly flat top. Without `east` that side is upright against the next wall."""
    a = [(x0, y0, low), (x1, y0, low), (x1, y1, low), (x0, y1, low)]
    f = x1 - deep if east else x1
    b = [(x0 + deep, y0 + deep, high), (f, y0 + deep, high), (f, y1 - deep, high), (x0 + deep, y1 - deep, high)]
    m.loft(a, b, TILE)
    m.face(b, TOP)


def eaves(w, x0, x1, z, plain):
    w.tiles(dict(color=TILE, out=.95), x0, x1, z - .5, z + .05, plain)
    if not plain:
        n = max(2, round((x1 - x0) / 1.3))
        for k in range(n + 1):  # brackets
            x = x0 + .15 + (x1 - x0 - .3) * k / n
            w.block(x - .09, x + .09, z - .85, z - .5, .6, WHITE)


def tower(m, plain):
    x0, x1, y0, y1 = TX - HALF, TX + HALF, TY - HALF, TY + HALF
    m.box(TX, TY, 2 * HALF, 2 * HALF, -1, 8.5, WHITE)

    def eight(d, cut=.62):
        """A square with its corners cut, d metres in from the tower's sides."""
        h = HALF - d
        c = h - cut
        return [(TX + u, TY + v) for u, v in ((-c, -h), (c, -h), (h, -c), (h, c), (c, h), (-c, h), (-h, c), (-h, -c))]

    # The walls lean in to the belfry, which is open on its four sides.
    at = lambda p, z: [(*q, z) for q in p]
    m.loft(at(eight(-.05, .1), 8.4), at(eight(.06), 9.05), WHITE)
    m.face(at(eight(.06), 9.05), SHADE)
    p = eight(.06)
    for k in range(0, 8, 2):
        a, b, after = p[k], p[k + 1], p[(k + 2) % 8]
        w = Wall(m, a, b)
        mid, r = w.long / 2, .55
        if plain:
            m.face(at((a, b), 9.05) + at((b, a), 11.3), WHITE)
            w.flat(mid - r, mid + r, 9.1, 10.5, GLASS, 1, .5)
        else:
            arch = [(mid - r, 9.05)] + [(mid - r * math.cos(t), 9.95 + r * math.sin(t)) for t in (math.pi * i / 8 for i in range(9))] + [(mid + r, 9.05)]
            for out, way in ((0, 1), (-.45, -1)):
                for u0, u1 in ((0, mid - r), (mid + r, w.long)):
                    m.face([w.at(u0, 9.05, out), w.at(u1, 9.05, out), w.at(u1, 11.3, out), w.at(u0, 11.3, out)][::way], WHITE if way > 0 else INSIDE)
                for (u0, z0), (u1, z1) in zip(arch[1:-1], arch[2:-1]):
                    m.face([w.at(u0, z0, out), w.at(u1, z1, out), w.at(u1, 11.3, out), w.at(u0, 11.3, out)][::way], WHITE if way > 0 else INSIDE)
            for (u0, z0), (u1, z1) in zip(arch, arch[1:]):
                m.face([w.at(u0, z0, 0), w.at(u0, z0, -.45), w.at(u1, z1, -.45), w.at(u1, z1, 0)], INSIDE)
            for u0, u1 in ((0, mid - r), (mid + r, w.long)):  # the tan line at the arches' foot
                w.block(u0, u1, 9.9, 10.08, .16, TAN)
        m.face([(*b, 9.05), (*after, 9.05), (*after, 11.3), (*b, 11.3)], WHITE)
    m.prism(eight(.06), 11.3, 11.95, TAN)
    if not plain:
        m.prism(eight(-.16), 11.15, 11.35, TAN)
        m.prism(eight(-.16), 11.9, 12.12, TAN)
    m.dome(TX, TY, 1.6, 11.95, 13.65, WHITE, 8 if plain else 16, 2 if plain else 4)
    m.rod((TX, TY, 13.4), (TX, TY, 15), .08, "8b857c", 3)

    for w in (Wall(m, (x0, y0), (x1, y0)), Wall(m, (x0, y1), (x0, y0))):
        x = w.long / 2
        if not plain:
            lobes(w, x, 2.75, 1.25, 1.95, TAN, "d9dcda")
            w.block(0, w.long, 8.3, 8.5, .17, TAN)
            w.block(.05, w.long - .05, -.5, .7, .15, WHITE)


def fence(m, points):
    """Posts and rails around panels of white lace over green."""
    for a, b in zip(points, points[1:]):
        n = max(1, round(math.dist(a, b) / 2.1))
        at = lambda k: (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)
        x, y, long = (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, math.dist(a, b)
        turn = math.degrees(math.atan2(b[1] - a[1], b[0] - a[0]))
        m.box(x, y, long, .12, -.4, 1, LACE, turn=turn)
        m.box(x, y, long, .42, .98, 1.14, WHITE, turn=turn)
        for k in range(n + 1):
            m.box(*at(k), .44, .44, -.5, 1.3, WHITE)


def draw(m, plain):
    # The two-storey house, the hall behind it, and the low rooms at the far end.
    m.box((W + MID) / 2, 0, MID - W, N - S, -1, 8.3, WHITE)
    m.box((MID + E) / 2, 0, E - MID, N - S, -1, 7.6, WHITE)
    m.box((E + END) / 2, -.6, END - E, 13.6, -1, 5.6, WHITE, PINK)
    m.box((E + END) / 2, -1.5, END - E, 10, 5.5, 7.5, WHITE, PINK)
    roof(m, W, S, MID, N, 8.3, 10.3, 3.4)
    roof(m, MID - 2, S, E, N, 7.6, 9.6, 3.2)
    tower(m, plain)

    side, front = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S))
    u = lambda x: x - W  # along the side wall
    v = lambda y: N - y  # along the front
    eaves(side, 0, u(MID + .2), 8.3, plain)
    eaves(side, u(-5.4), u(-.95), 7.6, plain)
    eaves(side, u(4.55), u(E), 7.6, plain)
    eaves(front, 0, v(2.8), 8.3, plain)
    back = Wall(m, (E, N), (W, N))
    eaves(back, 0, E - MID, 7.6, True)
    eaves(back, E - MID, E - W, 8.3, True)
    gable(m, side, u(1.8), 5, 6.6, 9.6)
    gable(m, front, v(.3), 5, 7.6, 10.6)
    for x, y, high in ((-6.1, S + .45, 9.9), (8.8, S + .45, 8.8)):  # chimneys
        m.box(x, y, 1.1, .8, 7, high, WHITE)
        m.box(x, y, 1.4, 1.1, high - .2, high, WHITE)

    # The side street: openings of the house, then of the hall.
    for x in (-15.1, -13.3, -11.6):
        window(side, u(x - .6), u(x + .6), 5.6, 7.5, plain)
    window(side, u(-8.2), u(-7.1), 6.4, 7.5, plain, 2)
    window(side, u(-15.2), u(-11.8), 1.6, 4, plain, 3)
    window(side, u(-.5), u(4.1), 2.7, 6.3, plain, 5, 1.5)
    window(side, u(7.6), u(9), 1.7, 3.9, plain, 2)
    side.flat(u(-15.8), u(-9), 4.55, 5.1, TAN)
    if not plain:
        side.flat(u(-15.65), u(-9.15), 4.67, 4.98, WHITE, 2)  # its words are too small to draw
        for x in (-15.3, -9.5):
            side.flat(u(x - .25), u(x + .25), 4.67, 4.98, GOLD, 3)
        lobes(side, u(-4.6), 5.7, .9, 1.4, TAN, "d9dcda")
        lobes(side, u(8.5), 5.6, .9, 1.4, TAN, "d9dcda")
        lobes(side, u(1.8), 8.2, .8, 1.25, TAN, "d9dcda", 3)
        side.block(u(-15.9), u(-8.8), -.5, .7, .15, WHITE)

    # The side entrance: a plain white block with the door, and a tiled lean-to beside it.
    m.box(-7.65, -7.4, 2.5, 2.2, -1, 4.7, WHITE)
    m.box(-7.65, -7.4, 2.8, 2.5, 4.55, 4.85, WHITE, LOW)
    entry = Wall(m, (-8.9, -8.5), (-6.4, -8.5))
    entry.flat(.35, 1.5, .5, 3.2, DOOR)
    m.box(-4.5, -7.2, 3.8, 1.8, -1, 3.8, WHITE)
    lean = Wall(m, (-6.4, -8.1), (-2.6, -8.1))
    lean.flat(.35, 1.45, .6, 3.1, GLASS)
    lean.flat(1.9, 3.1, 1.5, 3.1, GLASS)
    if not plain:
        lean.flat(1.9, 3.1, .5, 1.3, TAN)
    Wall(m, (-6.2, S), (-2.05, S)).tiles(dict(color=TILE, out=2.5), 0, 4.15, 3.55, 4.75, plain)
    m.box(-2.7, -7.3, .8, 2, -1, 5, WHITE)
    far = Wall(m, (E, -7.4), (END, -7.4))
    window(far, 4.4, 5.8, 3, 4.6, plain)
    far.flat(.7, 2.3, .4, 2.9, SHADE)

    # The front: windows under the gable, and the porch.
    window(front, v(2), v(-1.3), 5.6, 7.3, plain, 4)
    window(front, v(5.8), v(4.8), 5.5, 7.2, plain)
    if not plain:
        lobes(front, v(.3), 9, 1.3, 1.3, TAN, "d9dcda", 3)
        front.flat(v(.95), v(-.35), 8.92, 9.08, TAN, 5)
        front.flat(v(.38), v(.22), 8.35, 9.65, TAN, 5)
    m.box(-17.3, -.2, 2.6, 6.6, -1, 3.9, WHITE)
    porch = Wall(m, (-18.6, 3.1), (-18.6, -3.5))
    porch.flat(2.6, 4.4, .7, 3.5, DOOR)
    if not plain:
        porch.flat(3, 4, .7, 3.2, GLASS, 2)
    Wall(m, (W, 3.6), (W, -3.8)).tiles(dict(color=TILE, out=4), 0, 7.4, 3.75, 5.3, plain)
    m.box(-17, 4, 1.1, .8, -1, 5, WHITE)
    for y in (2.6, -2.5):  # stone plinths, each with a lion
        m.box(-20, y, 2.6, 2, -1, 1.15, STONE)
        if not plain:
            m.box(-20, y, 2.96, 2.36, 1.1, 1.27, "d3bfa4")
            m.box(-20.1, y, 1.2, .5, 1.27, 1.75, "ddcdb4")
            m.taper(-20.6, y, .38, .26, 1.5, 2.2, "ddcdb4", 6)
    for k in range(3):
        m.box(-19.3 - .35 * k, .05, 1.5, 2.9, -1, .7 - .2 * k, "cdb398")
    if not plain:
        fence(m, [(-20.5, 5), (-26.2, 5), (-26.2, -8.8), (-9.3, -8.8)])
