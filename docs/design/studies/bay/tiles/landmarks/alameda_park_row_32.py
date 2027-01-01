"""Mauve shops on Park Street, Alameda: a two-storey stucco front with a long band of windows under one thin dark canopy, dark piers at
both ends, a big black awning, a small teal one and a blue one over the shops, and a white corner with a black and gold sign. A flat
block stands at the street and a lower bow roof lies behind it. The front is on Park Street, at -y."""
from landmarks.kit import Wall

PLACE = (-122.242411, 37.765239)
TURN = 61.1
SITE = [(13.2, -23.2), (13.2, 22.2), (-13.2, 22.0), (-13.2, -21.4)]
MACHINES = [(-9.3, -14.3, 1.4, 4.7, 9.0, 9.9), (-5.9, -7.9, 0.7, 2.0, 7.6, 8.5), (0.0, -14.0, 1.1, 0.9, 9.0, 10.1), (2.6, -13.9, 2.3, 1.4, 9.0, 10.2), (5.4, -17.1, 1.8, 1.6, 9.0, 10.1), (7.3, -14.1, 2.3, 1.6, 9.0, 10.3), (9.4, -16.7, 1.3, 2.5, 9.0, 9.9), (-2.1, 12.9, 0.9, 1.8, 8.1, 8.8), (1.4, 11.7, 1.4, 4.1, 8.4, 9.4)]
OUTLINE = [(11.78, -19.65), (11.78, 20.6), (-11.62, 20.6), (-11.62, -19.65)]
SLANT = (-.09, -19.65, 20.6)

MAUVE, PEACH, DARK, CANOPY = "ab949a", "cda78a", "565d62", "737a7e"
BLACK, TEAL, BLUE, WHITE = "3a3d40", "55bdb7", "31528a", "d8dad8"
FRAME, GLASS, SHOP, GOLD, RED, ROOF = "b9b6b4", "19455e", "19394e", "d9b548", "a8403c", "eaeaea"

W, E, F, B = -11.62, 11.78, -19.65, 20.6
MID = -11  # where the front block ends
BELT, LOW, TOP = 5.35, 9, 10.3
BOW = [(W, 6.1), (-8, 7), (-4, 7.9), (.08, 8.6), (4, 7.9), (8, 7), (E, 6.1)]


def awning(m, wall, x0, x1, low, high, out, color, hem=.25):
    """A sloped awning with closed ends and a straight hem."""
    p = wall.at
    for shape in ([p(x0, low + hem, out), p(x1, low + hem, out), p(x1, high, .1), p(x0, high, .1)],
                  [p(x0, low, out), p(x1, low, out), p(x1, low + hem, out), p(x0, low + hem, out)],
                  [p(x0, low, .1), p(x1, low, .1), p(x1, low, out), p(x0, low, out)],
                  [p(x0, low, .1), p(x0, low, out), p(x0, low + hem, out), p(x0, high, .1)],
                  [p(x1, low, out), p(x1, low, .1), p(x1, high, .1), p(x1, low + hem, out)]):
        m.face(shape, color)


def badge(m, wall, x, t, wide, tall, low, high, out, color, lift, cut=0):
    """A plate on an awning's slope, `t` of the way up, with its corners cut off."""
    run, rise = out - .1, high - low
    long = (run * run + rise * rise) ** .5
    a, b, c = wide / 2, tall / 2, cut
    points = [(-a + c, -b), (a - c, -b), (a, -b + c), (a, b - c), (a - c, b), (-a + c, b), (-a, b - c), (-a, -b + c)] if c else [(-a, -b), (a, -b), (a, b), (-a, b)]
    m.face([wall.at(x + u, low + rise * t + v * rise / long + lift * run / long, out - run * t - v * run / long + lift * rise / long)
            for u, v in points], color)


def draw(m, plain):
    # The front block: a flat roof behind a parapet. Its left side is peach above the neighbor.
    m.prism([(W, F + .6), (E, F + .6), (E, MID), (W, MID)], -1, LOW, PEACH, ROOF)
    m.box((W + E) / 2, F + .3, E - W - 1.7, .6, -1, TOP, MAUVE)
    for x in (W + .425, E - .425):
        m.box(x, F + .3, .85, .6, 3.45, BELT, MAUVE)
        m.box(x, F + .3, .85, .6, -1, 3.45, DARK if x < 0 else WHITE)
        m.box(x, F + .2, .85, .8, BELT + .15, TOP + .15, DARK)
    for x in (W + .15, E - .15):
        m.box(x, (F + .6 - 13.5) / 2, .3, -13.5 - F - .6, LOW - .1, TOP, PEACH)

    # The bow roof behind, lower at the back. No photo shows these walls, so they stay plain.
    hip = [(x, B - (z - 6.1) * 2.4, z) for x, z in BOW]
    for (x0, z0), (x1, z1), p, q in zip(BOW, BOW[1:], hip, hip[1:]):
        m.face([(x0, MID, z0), (x1, MID, z1), q, p], ROOF)
    m.face(hip[::-1], ROOF)
    m.face([(W, B, -1), (W, MID, -1), (W, MID, 6.1), (W, B, 6.1)], PEACH)
    m.face([(E, MID, -1), (E, B, -1), (E, B, 6.1), (E, MID, 6.1)], PEACH)
    m.face([(E, B, -1), (W, B, -1), (W, B, 6.1), (E, B, 6.1)], PEACH)

    wall = Wall(m, (W, F), (E, F))
    # Upstairs: 5, 4 and 5 panes between dark piers, under one canopy with rounded ends.
    for x, n in ((3.75, 5), (9.6, 4), (14.45, 5)):
        wide = 1.06
        if plain:
            wall.flat(x, x + n * wide, 6.1, 7.75, GLASS, out=.17)
            continue
        wall.flat(x, x + n * wide, 6.1, 7.75, FRAME, out=.17)
        for k in range(n):
            for low, high in ((6.2, 6.85), (7, 7.75)):
                wall.flat(x + k * wide + .08, x + (k + 1) * wide - .08, low, high, GLASS, out=.17 * 2)
    for x in (9.05, 13.84):
        wall.block(x, x + .58, BELT + .2, 7.8, .5, DARK)
    shape = [(2.45, .0), (2.45, .7), (2.6, .95), (2.9, 1.1), (20.15, 1.1), (20.45, .95), (20.6, .7), (20.6, .0)]
    under, over = ([wall.at(x, z, out) for x, out in shape] for z in (7.8, 8.15))
    m.loft(under, over, CANOPY)
    m.face(over, CANOPY)
    m.face(under[::-1], DARK)
    wall.block(0, wall.long, BELT - .05, BELT + .15, .3, MAUVE)

    # The shops, left to right.
    wall.flat(.3, 9, 0, 4.9, BLACK, out=.17)
    wall.flat(9.4, 14, 0, 3.7, BLACK, out=.17)
    wall.flat(14.5, 17.9, 0, 4.9, BLACK, out=.17)
    wall.flat(17.9, wall.long - .6, 0, 3.45, WHITE, out=.17)
    awning(m, wall, .15, 9.25, 2.55, 5.1, 1.6, BLACK)
    awning(m, wall, 9.45, 14.1, 2.55, 3.9, 1.3, TEAL)
    awning(m, wall, 14.25, 17.75, 2.65, 5.15, 1.4, BLUE)
    wall.block(19.2, 21.7, 3.85, 4.9, .34, BLACK)
    if plain:
        wall.flat(2.4, 8.8, .5, 2.9, SHOP, out=.17 * 2)
        wall.flat(9.8, 13.8, .5, 2.9, SHOP, out=.17 * 2)
        wall.flat(14.8, 20, .3, 2.6, SHOP, out=.17 * 2)
        return
    wall.flat(1.1, 2, 0, 2.3, RED, out=.17 * 2)
    for x0, x1, low in ((2.3, 4.2, .5), (4.4, 5.3, .15), (5.5, 7.1, .5), (7.3, 8.9, .5), (9.7, 11.3, .5), (11.5, 12.4, .15),
                        (12.6, 13.8, .5), (14.7, 16.1, .5), (16.3, 17.6, .5)):
        wall.flat(x0, x1, low, 2.9, SHOP, out=.17 * 2)
    for x0, x1, high in ((9, 9.4, 3), (14, 14.5, 3)):
        wall.block(x0, x1, -1, high, .6, DARK)
    # The white corner: a dark door, a board of menus and a pier.
    wall.flat(17.85, 20.05, 0, 2.7, BLACK, out=.17 * 2)
    wall.flat(18.15, 18.75, .5, 2.55, SHOP, out=.17 * 3)
    wall.flat(18.95, 19.9, .15, 2.55, SHOP, out=.17 * 3)
    wall.flat(20.4, 21.5, 1, 2.3, DARK, out=.17 * 2)
    wall.block(22.1, wall.long, -1, 3.5, .36, WHITE)
    # The sign's script is too fine for letters: a gold word over a yellow strip.
    wall.flat(19.75, 21.3, 4.35, 4.68, GOLD, out=.52)
    wall.flat(19.6, 21.45, 4, 4.16, GOLD, out=.52)
    # The emblems on the awnings, without their words.
    badge(m, wall, 5, .52, 1.5, 1.15, 2.8, 5.1, 1.6, WHITE, .15, .4)
    badge(m, wall, 5, .52, .95, .65, 2.8, 5.1, 1.6, "8a4a50", .3, .2)
    badge(m, wall, 16, .5, 1.7, .45, 2.9, 5.15, 1.4, WHITE, .15)
    badge(m, wall, 16, .22, 1.7, .2, 2.9, 5.15, 1.4, WHITE, .15)
