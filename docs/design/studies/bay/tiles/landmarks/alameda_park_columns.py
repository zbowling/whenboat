"""Park Street corner with columns. The front, on Park Street, is at -y and the long side on the cross street at +x.
Known by: giant Ionic columns between two corner piers; a deep cornice with dentils under a tall parapet; a long row of arched
windows under square ones, between pilasters; a base of ochre tile; arched doorways and a shop under a flat beige fascia.
The back and the -x end are in no photo and stay plain."""

import math

PLACE = (-122.241425, 37.765344)
TURN = 236.3
SITE = [(-14.3, -24.3), (-14.3, 25.3), (14.3, 25.3), (14.2, -24.3)]
MACHINES = [(6.1, 21.6, 3.6, 2.6, 10.4, 12.4), (0.2, 19.0, 4.7, 3.1, 10.4, 12.4), (1.7, 9.4, 1.0, 2.9, 6.6, 7.5), (-5.7, 16.4, 1.8, 1.2, 10.4, 11.7), (1.8, 3.6, 1.0, 2.2, 6.6, 7.9), (1.8, -1.5, 0.8, 2.9, 6.6, 7.4), (1.7, -5.4, 1.0, 2.2, 6.6, 7.5)]
OUTLINE = [(-12.8, -20.8), (12.8, -20.8), (12.8, 24.7), (-12.8, 24.7)]

WALL, TRIM, COLUMN, SHADE = "b5ada0", "d3caba", "d1c9b9", "928a7d"
TILE, ROOF, FRAME, IRON = "845838", "d4d4ca", "b6b09f", "4a4a48"
GLASS, SHOP, DOOR, BRICK = "19455e", "19394e", "34383c", "83493d"

W, E, F, B = -12.75, 12.45, -20.3, 24.7  # wall planes
ROOFZ, TOP = 10.4, 11.8
COLUMNS = [-9.6, -6.4, -3.2, 0, 3.2, 6.4, 9.6]
BAYS = [-11.2, -8, -4.8, -1.6, 1.6, 4.8, 8, 10.75]  # front
SIDE = [-17.8 + 3.68 * k for k in range(11)]


def front(x0, x1):
    return (x0, F), (x1, F)


def side(y0, y1):
    return (E, y0), (E, y1)


def upper(m, wall, c, wide, plain):
    a, b = wall(c - wide / 2, c + wide / 2)
    if plain:
        m.panel(a, b, 5.9, 7.9, GLASS, .15)
        return
    m.panel(*wall(c - wide / 2 - .25, c + wide / 2 + .25), 5.65, 8.15, TRIM, .15)
    m.panel(a, b, 5.9, 7.9, FRAME, .3)
    m.panel(*wall(c - wide / 2 + .1, c + wide / 2 - .1), 6, 7.8, GLASS, .45)
    m.panel(a, b, 6.85, 6.97, FRAME, .6)
    m.panel(*wall(c - wide / 2 - .35, c + wide / 2 + .35), 5.5, 5.68, SHADE, .45)


def arched(m, wall, c, wide, plain, color=GLASS, low=1.45, high=4.6):
    a, b = wall(c - wide / 2, c + wide / 2)
    if plain:
        m.panel(a, b, low, high, color, .15, wide / 2)
        return
    m.panel(*wall(c - wide / 2 - .3, c + wide / 2 + .3), low - .15, high + .3, TRIM, .15, wide / 2 + .3)
    m.panel(a, b, low, high, color, .3, wide / 2)
    m.panel(a, b, high - wide / 2 - .06, high - wide / 2 + .06, FRAME, .45)
    if color == GLASS:
        m.panel(*wall(c - .04, c + .04), low, high - wide / 2 - .06, FRAME, .45)
        m.panel(a, b, low + .45, low + .53, IRON, .6)  # the small iron rail
        for k in range(5):
            u = c - wide / 2 + .1 + k * (wide - .2) / 4
            m.panel(*wall(u - .035, u + .035), low, low + .45, IRON, .6)


def disc(m, x, y, z, r, color, n=10):
    """A round face that looks to the front."""
    m.face([(x + r * math.cos(2 * math.pi * k / n), y, z + r * math.sin(2 * math.pi * k / n)) for k in range(n)], color)


def column(m, x, low, plain):
    y = F - .25
    if plain:
        m.taper(x, y, .52, .44, low, 8.9, COLUMN, 5, 18)
        return
    if low < 1:
        m.box(x, F - .15, 1.35, 1, -1, 1.15, TILE)
        m.box(x, y, 1.2, .9, 1.15, 1.4, TRIM)
        m.taper(x, y, .58, .5, 1.4, 1.65, TRIM, 10)
        low = 1.65
    m.taper(x, y, .5, .42, low, 8.4, COLUMN, 10)
    for s in (-.48, .48):  # the Ionic scrolls
        m.rod((x + s, F, 8.45), (x + s, F - .8, 8.45), .23, TRIM, 8)
        disc(m, x + s, F - .8, 8.45, .23, TRIM, 8)
    m.box(x, y - .05, 1.15, .95, 8.45, 8.9, TRIM)


def draw(m, plain):
    # The roof is around a long light well, which the scan shows.
    u0, u1, v0, v1 = -.3, 4.3, -8.5, 16.5
    for x0, y0, x1, y1 in ((W, F, u0, B), (u1, F, E, B), (u0, F, u1, v0), (u0, v1, u1, B)):
        m.prism([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], -1, ROOFZ, WALL, ROOF)
    m.prism([(u0, v0), (u1, v0), (u1, v1), (u0, v1)], -1, 6.6, WALL, ROOF)
    # Corner piers.
    m.box((11.65 + E + .35) / 2, F + .55, E + .35 - 11.65, 1.8, -1, 8.9, WALL)
    m.box((W - 11.95) / 2, F - .1, -11.95 - W, .8, -1, 8.9, WALL)

    # Entablature and parapet on the two street sides.
    def band(low, high, out, color):
        m.box((W + .2 + E + out) / 2, (F - out + F + .3) / 2, E + out - W - .2, out + .3, low, high, color)
        m.box((E - .3 + E + out) / 2, (F + .3 + B - .2) / 2, out + .3, B - .2 - F - .3, low, high, color)

    band(8.9, 9.95, .4, WALL)
    band(9.95, 10.2, .45, SHADE)
    band(10.25, 10.75, 1, TRIM)
    band(10.75, TOP, .3, WALL)
    band(TOP, TOP + .25, .55, TRIM)
    # Plain parapet at the back and the far end.
    m.box((W + E - .3) / 2, B - .15, E - .3 - W, .3, ROOFZ, TOP, WALL)
    m.box(W + .15, (F + .3 + B - .3) / 2, .3, B - F - .6, ROOFZ, TOP, WALL)

    if not plain:
        for k in range(47):  # dentils
            x = W + .5 + k * .53
            m.box(x, F - .65, .28, .35, 9.98, 10.25, TRIM)
        for k in range(78):
            y = F + .1 + k * .555
            m.box(E + .65, y, .35, .28, 9.98, 10.25, TRIM)
        for x in COLUMNS:  # round plaques in the frieze
            disc(m, x, F - .6, 9.45, .25, SHADE)

    shop = (-6.4, -3.2)
    for x in COLUMNS:
        column(m, x, 5.7 if x in shop else -1, plain)
    for c in BAYS:
        upper(m, front, c, 1.15 if abs(c) > 10 else 1.45, plain)
    arched(m, front, 10.75, 1.15, plain)
    arched(m, front, 8, 1.8, plain)
    arched(m, front, 4.8, 1.85, plain, DOOR, 0, 4.7)
    arched(m, front, 1.6, 1.85, plain, DOOR, 0, 4.7)
    m.panel(*front(1.05, 2.15), 0, 2.8, SHOP, .45)
    m.panel(*front(-11.9, -10.5), 0, 3.3, SHOP, .15)

    # The shop: dark glass over a brick foot, and a flat fascia over it.
    m.box(-4.8, F - .25, 8.6, .5, -1, 3.2, DOOR)
    m.box(-4.8, F - .35, 8.6, .8, 3.2, 5.6, SHADE)
    for x0, x1 in ((-8.85, -6.2), (-3.7, -.75)):
        m.panel((x0, F - .5), (x1, F - .5), -1, .7, BRICK, .15)
        m.panel((x0, F - .5), (x1, F - .5), .75, 3, SHOP, .15)
    m.panel((-5.9, F - .5), (-4, F - .5), 0, 3, SHOP, .15)

    # Ochre tile base.
    for x0, x1 in ((W + .4, -11.6), (5.7, E + .5)):
        m.box((x0 + x1) / 2, F - .3, x1 - x0, .8, -1, 1.15, TILE)
    m.box(E + .2, (F + B) / 2, .6, B - F - .4, -1, 1.15, TILE)
    if not plain:
        m.box(E + .15, (F + 1.8 + B - 1.6) / 2, .4, B - F - 3.4, 1.15, 1.35, TRIM)

    # The long side.
    for y in SIDE:
        arched(m, side, y, 1.85, plain)
        upper(m, side, y, 1.35, plain)
    if not plain:
        for y in [y + 1.84 for y in SIDE]:  # the corner pier stands for the first
            m.box(E + .12, y, .35, .85, 1.35, 8.45, COLUMN)
            m.box(E + .18, y, .5, 1.05, 8.45, 8.9, TRIM)
    m.box(E + .05, B - .8, .5, 1.6, 1.15, 8.9, WALL)
