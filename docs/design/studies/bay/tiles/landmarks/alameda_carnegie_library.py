"""Alameda carnegie library: buff brick on a rough grey stone basement. The front on Santa Clara Avenue is at -y and Oak Street is at -x.

Known by: the pedimented portico with two round brick columns, a great arched window over a rectangular one on each side,
the raised stucco middle with its high parapet, the standing-seam metal roofs, and on Oak Street the small square windows
between two chimneys. No photo shows the +x side or the back, so their walls stay plain."""
import math

PLACE = (-122.243714, 37.765859)
TURN = 151.8
SITE = [(6.5, -12.8), (6.5, -14.5), (-6.7, -14.5), (-6.7, -12.8), (-12.7, -12.8), (-12.7, 11.3), (-7.3, 11.3), (-7.3, 11.8), (7.3, 11.8), (7.3, 11.3), (12.7, 11.3), (12.7, -12.8)]
MACHINES = [(-8.7, -0.8, 1.3, 2.7, 10.5, 11.0), (7.5, 5.0, 2.8, 5.4, 10.5, 11.5), (-2.0, -3.8, 0.7, 1.6, 14.2, 15.0)]
OUTLINE = [(5.0, -11.3), (11.2, -11.3), (11.2, 9.8), (5.8, 9.8), (5.8, 10.9), (1.1, 11.5), (-3.1, 11.5), (-5.8, 10.7), (-5.8, 9.8), (-11.2, 9.8), (-11.2, -11.3), (-5.2, -11.3), (-5.2, -13.0), (5.0, -13.0)]

BRICK, TRIM, STUCCO, STONE, JOINT = "decdac", "d0bfa0", "ded1b6", "8f8b7d", "b8a687"
PALE, SHADE = "f1e9d6", "b6a586"  # the columns, and the wall behind them
METAL, SEAM, GLASS, WHITE, STEP, SKY = "b4bdc1", "98a2a7", "19455e", "e6dfcd", "bab7ae", "8fb0bd"

W, E, S, N = -11.2, 11.2, -11.3, 9.8  # the main block
PF = -13.0  # the portico's front
BASE, ARCH, CORNICE, EAVES = 2.0, 9.1, 10.05, 10.5
ATTIC, PARAPET = 4.5, 15.3


def along(a, b, s, out=0):
    """A point s metres along a wall from a to b, moved out from it."""
    n = math.dist(a, b)
    dx, dy = (b[0] - a[0]) / n, (b[1] - a[1]) / n
    return a[0] + dx * s + dy * out, a[1] + dy * s - dx * out


def span(m, a, b, s, wide, low, high, color, out, arch=0):
    m.panel(along(a, b, s - wide / 2), along(a, b, s + wide / 2), low, high, color, out, arch)


def block(m, x0, x1, y0, y1, low, high, color, top=None):
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, low, high, color, top)


def slab(m, x0, x1, y0, y1, low, high, color):
    """A block that shows its underside."""
    block(m, x0, x1, y0, y1, low, high, color)
    m.face([(x0, y0, low), (x0, y1, low), (x1, y1, low), (x1, y0, low)], color)


def windows(m, a, b, s, plain):
    """One bay: a round-arched window over a rectangular one between two small columns."""
    if not plain:
        span(m, a, b, s, 3.4, 6.35, 8.45, TRIM, .15, 1.7)
    span(m, a, b, s, 2.8, 6.45, 8.1, GLASS, .3, 1.45)
    span(m, a, b, s, 1.5, 2.9, 5.35, GLASS, .15)
    if plain:
        return
    c, z = s, 6.55
    for k in range(1, 6):  # the fanlight's bars
        t = math.pi * k / 6
        p = [(c + r * math.cos(t) + e * math.sin(t), z + r * math.sin(t) - e * math.cos(t)) for r, e in ((.7, .05), (1.36, .05), (1.36, -.05), (.7, -.05))]
        m.face([(*along(a, b, u, .45), v) for u, v in p], WHITE)
    for k in range(8):
        t, v = math.pi * k / 8, math.pi * (k + 1) / 8
        p = [(c + r * math.cos(q), z + r * math.sin(q)) for r, q in ((.68, t), (.82, t), (.82, v), (.68, v))]
        m.face([(*along(a, b, u, .45), h) for u, h in p], WHITE)
    span(m, a, b, s, 2.9, 6.42, 6.55, WHITE, .45)
    span(m, a, b, s, .3, 8.1, 8.6, WHITE, .45)  # keystone
    span(m, a, b, s, 1.5, 4.55, 4.65, WHITE, .3)
    span(m, a, b, s, .08, 2.9, 4.55, WHITE, .3)
    for u in (-1.0, 1.0, -1.42, 1.42):
        x, y = along(a, b, s + u, .3)
        m.taper(x, y, .15, .13, 2.75, 5.45, BRICK if abs(u) > 1.3 else STUCCO, 6)
        m.box(x, y, .36, .36, 5.45, 5.7, TRIM)
    for low, high, out, wide, color in ((5.7, 6.05, .4, 4, TRIM), (6.05, 6.3, .55, 4, STUCCO), (2.55, 2.8, .4, 4, TRIM)):
        front = [along(a, b, s - wide / 2, out), along(a, b, s + wide / 2, out), along(a, b, s + wide / 2), along(a, b, s - wide / 2)]
        m.prism(front, low, high, color)
    span(m, a, b, s, 1.3, .4, 1.35, GLASS, .35)  # basement window


def pier(m, x0, x1, y0, y1, plain, face):
    """A banded brick pier on a stone foot. `face` is the walls (a, b) that show."""
    block(m, x0, x1, y0, y1, -1, BASE, STONE)
    block(m, x0 + .05, x1 - .05, y0 + .05, y1 - .05, BASE, ARCH, BRICK)
    if not plain:
        for a, b in face:
            z = BASE + .6
            while z < ARCH - .3:
                m.panel(a, b, z, z + .08, JOINT, .15)
                z += .6


def pediment(m, plain):
    half, y, back, low, peak = 5.75, PF - .3, -10.2, 10.4, 13.2
    m.face([(-half + .5, PF, low), (half - .5, PF, low), (0, PF, peak - .35)], BRICK)
    for side in (-1, 1):  # the raking cornices and the roof behind them
        a, b = (side * half, low), (0, peak)
        band = [(a[0], y, a[1]), (b[0], y, b[1]), (b[0], y, b[1] - .42), (a[0] - side * .9, y, a[1])]
        m.face(band if side > 0 else band[::-1], STUCCO)
        roof = [(a[0], y, a[1]), (a[0], back, a[1]), (b[0], back, b[1]), (b[0], y, b[1])]
        m.face(roof if side > 0 else roof[::-1], METAL)
    if plain:
        return
    ring = lambda r, x, z: [(x + r * math.cos(2 * math.pi * k / 10), PF - .15, z + r * math.sin(2 * math.pi * k / 10)) for k in range(10)]
    m.face(ring(.55, 0, 11.45), STUCCO)
    m.face([(x, p - .15, z) for x, p, z in ring(.32, 0, 11.45)], JOINT)
    for side in (-1, 1):  # the carved scrolls
        for x, r, z in ((1.1, .4, 11.05), (2.0, .34, 10.95), (2.9, .22, 10.8)):
            m.face(ring(r, side * x, z), STUCCO)
            m.face([(u, p - .15, v) for u, p, v in ring(r * .45, side * x, z)], JOINT)
    for k in range(23):  # dentils
        x = -5.2 + k * .47
        m.panel((x, PF - .14), (x + .22, PF - .14), 10.02, 10.2, STUCCO, .06)


def portico(m, plain):
    for side in (-1, 1):
        x0, x1 = sorted((side * 3.25, side * 5.3))
        inner = ((3.3, -11.3), (3.3, PF + .05)) if side > 0 else ((-3.3, PF + .05), (-3.3, -11.3))
        pier(m, x0, x1, PF, -11.2, plain, [((x0 + .05, PF + .05), (x1 - .05, PF + .05)), inner])
        x, y = side * 2.2, PF + .5
        m.box(x, y, 1.1, 1.0, -1, 1.85, STONE)
        m.taper(x, y, .52, .5, 1.85, 2.15, PALE, 8 if plain else 12)
        m.taper(x, y, .44, .38, 2.15, 8.45, PALE, 8 if plain else 12)
        m.taper(x, y, .39, .6, 8.45, 8.95, PALE, 8)
        m.box(x, y, 1.05, 1.05, 8.9, ARCH, PALE)
        cx = side * 3.75
        m.box(cx, -14.1, .8, .8, -1, 1.9, STONE)
        if not plain:  # the carved round tops beside the steps
            arc = [(cx + .42 * math.cos(math.pi * k / 8), -14.35, 1.9 + .55 * math.sin(math.pi * k / 8)) for k in range(9)]
            m.face(arc, STEP)
            back = [(x, -14.0, z) for x, _, z in arc]
            m.face(back[::-1], STEP)
            for k in range(8):
                m.face([arc[k], back[k], back[k + 1], arc[k + 1]], STEP)
    slab(m, -5.3, 5.3, PF, -11.2, ARCH, CORNICE, TRIM)
    slab(m, -5.75, 5.75, PF - .35, -11.2, CORNICE + .15, 10.4, STUCCO)
    m.panel((-5.3, PF), (5.3, PF), 9.45, 9.55, STUCCO, .15)
    pediment(m, plain)

    # Steps and the door.
    for k in range(1 if plain else 6):
        top = 1.4 if plain else .25 * (6 - k)
        y0 = -14.35 + .3 * (0 if plain else 5 - k)
        block(m, -3.5, 3.5, y0, -11.0, -1, top, STEP)
    a, b = (W, S), (E, S)
    span(m, a, b, -W, 6.5, BASE, ARCH, SHADE, .15)
    span(m, a, b, -W, 2.5, BASE + .05, 5.3, TRIM, .3)
    span(m, a, b, -W, 1.75, BASE + .05, 4.7, "33424a", .45)
    if not plain:
        span(m, a, b, -W, .08, BASE + .05, 3.7, WHITE, .6)
        span(m, a, b, -W, 1.75, 3.65, 3.78, WHITE, .6)
        span(m, a, b, -W, 2.9, 5.55, 5.85, TRIM, .3)
        span(m, a, b, -W, 2.6, 6.55, 8.1, JOINT, .3)
        span(m, a, b, -W, 2.3, 6.72, 7.93, SHADE, .45)


def attic(m, plain):
    """The raised middle: a stucco parapet around a metal hip roof with a glass skylight, front to back."""
    y0, y1, t = -10.2, 8.4, .45
    walls = [(-ATTIC, ATTIC, y0, y0 + t), (-ATTIC, ATTIC, y1 - t, y1), (-ATTIC, -ATTIC + t, y0 + t, y1 - t), (ATTIC - t, ATTIC, y0 + t, y1 - t)]
    for x0, x1, a, b in walls:
        block(m, x0, x1, a, b, 10.3, PARAPET - .35, STUCCO)
    for x0, x1, a, b in walls:
        block(m, x0 - .2, x1 + .2, a - .2, b + .2, PARAPET - .4, PARAPET, TRIM, STUCCO)
    if not plain:
        m.panel((-ATTIC, y0), (ATTIC, y0), 14.1, 14.3, TRIM, .15)
        m.panel((-ATTIC, y1), (-ATTIC, y0), 14.1, 14.3, TRIM, .15)
        m.panel((ATTIC, y0), (ATTIC, y1), 14.1, 14.3, TRIM, .15)
    mid, deep = (y0 + y1) / 2, y1 - y0 - 2 * t
    m.hip(0, mid, 2 * (ATTIC - t), deep, 13.9, 14.9, METAL, 0)
    m.gable(0, mid, 2.4, deep - 6, 14.3, 14.85, 15.35, WHITE, SKY, "y", 0)


def roofs(m, plain):
    """Low standing-seam hip roofs on the two sides."""
    for side in (-1, 1):
        x, wide, deep, mid = side * 7.75, 6.9, N - S, (S + N) / 2
        m.hip(x, mid, wide, deep, EAVES, 12.7, METAL, 0)
        if plain:
            continue
        rise, edge = 12.7 - EAVES, x + side * wide / 2
        for k in range(1, 20):  # seams down the outer slope
            y = S + k * deep / 20
            run = min(wide / 2, y - S, N - y)
            m.rod((edge, y, EAVES + .03), (edge - side * run, y, EAVES + rise * run / (wide / 2) + .03), .04, SEAM, 3)


def chimney(m, x, y):
    m.box(x, y, 1.1, 1.4, 10, 13.9, BRICK)
    m.box(x, y, 1.4, 1.7, 13.5, 13.75, TRIM)


def draw(m, plain):
    # The stone basement, the brick walls, the frieze and the cornice.
    block(m, W - .2, E + .2, S - .2, N + .2, -1, BASE, STONE, STEP)
    block(m, W, E, S, N, BASE, CORNICE, BRICK)
    slab(m, W - .35, E + .35, S - .35, N + .35, ARCH, ARCH + .25, TRIM)
    slab(m, W - .65, E + .65, S - .65, N + .65, CORNICE, EAVES, TRIM)
    if not plain:
        band = [(W - .45, S - .45), (-3.5, S - .45), (-3.5, S + .2), (3.5, S + .2), (3.5, S - .45), (E + .45, S - .45), (E + .45, N + .45), (W - .45, N + .45)]
        m.prism(band, BASE - .15, BASE + .05, STEP)

    # The end bays' piers, proud of the walls between.
    for x0, x1 in ((W - .2, -9.9), (-6.45, -5.2), (5.2, 6.45), (9.9, E + .2)):
        pier(m, x0, x1, S - .25, S + .5, plain, [((x0 + .05, S - .2), (x1 - .05, S - .2))])
    for y0, y1 in ((S - .25, -10), (-6.6, -5.3), (3.8, 5.1), (8.5, N + .2)):
        pier(m, W - .3, W + .5, y0, y1, plain, [((W - .25, y1 - .05), (W - .25, y0 + .05))])

    front = (W, S), (E, S)
    for x in (-8.15, 8.15):
        windows(m, *front, x - W, plain)
    oak = (W, N), (W, S)
    for y in (-8.3, 6.8):
        windows(m, *oak, N - y, plain)

    # Oak Street's middle: four tall windows with four small square ones above.
    for y in (-3.75, -1.95, .45, 2.25):
        span(m, *oak, N - y, .9, 3.7, 5.35, GLASS, .15)
        span(m, *oak, N - y, .9, 7.35, 8.55, GLASS, .15)
        if not plain:
            span(m, *oak, N - y, 1.1, 8.55, 8.75, STUCCO, .3)
            span(m, *oak, N - y, 1.1, 7.15, 7.35, STUCCO, .3)
            span(m, *oak, N - y, .9, 4.5, 4.6, WHITE, .3)
            span(m, *oak, N - y, .9, 2.4, 3.5, JOINT, .15)
            span(m, *oak, N - y, .7, .5, 1.4, GLASS, .35)
    span(m, *oak, N + .75, 9.0, 5.4, 5.75, STUCCO, .15)
    for y in (-5.0, 3.5):
        chimney(m, W + 1.2, y)

    portico(m, plain)
    attic(m, plain)
    roofs(m, plain)

    # The one-storey rounded bay at the back.
    # It ends short of the house behind as the map draws it (the scan has it 1.5 m deeper).
    bay = [(-5.8, N), (5.8, N), (5.8, 10.9), (1.1, 11.5), (-3.1, 11.5), (-5.8, 10.7)]
    m.prism(bay, -1, BASE, STONE)
    m.prism(bay, BASE, 6.1, JOINT)
    m.prism(bay, 6.1, 6.4, TRIM, METAL)
    span(m, (-5.8, 10.7), (-5.8, N), .45, .7, 2.6, 3.9, GLASS, .15, .25)
