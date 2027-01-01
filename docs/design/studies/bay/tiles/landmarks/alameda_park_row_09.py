"""Brick shop with a roof terrace on Park Street, attached on its left, with a low shop row set back on its right. The front, at -y, is
Park Street. People know it by:
- dark brick on two storeys, the upper one set back behind a terrace
- three brick piers with tan caps along the terrace, and a thin railing between them
- two mirrored groups of French doors, side windows and transoms up there
- a wide shop and a narrow wooden door, both deep in the wall
- a taller tan block behind the brick"""
from landmarks.kit import GLASS, Wall

PLACE = (-122.238069, 37.769421)
TURN = 236.7
SITE = [(5.3, 18.4), (5.7, -18.4), (-5.7, -18.4), (-5.7, 18.4)]
MACHINES = [(1.6, -4.6, 1.4, 0.8, 9.0, 11.0), (1.7, -10.1, 1.1, 0.8, 9.0, 10.6)]
MACHINES: list = []  # the scan shows the lot before this building
OUTLINE = [(3.8, 16.9), (-4.2, 16.9), (-4.2, -16.9), (4.2, -16.9)]

BRICK, CAP, STUCCO, ROOF = "925f4f", "dcc294", "d9bf90", "b5b5b5"
FRAME, CURTAIN, WOOD, SILL = "5d4b45", "d6cfbb", "c08c50", "ece6da"
CREAM, GOLD, BLOCK, PAVING = "dccda6", "dcb764", "a5a5a0", "a9a49b"

W, E, F = -4.13, 4.1, -16.9  # side walls and the front
DEEP, UPPER, REAR, BACK = -15.2, -12.5, -.5, 16.9  # back of the doorways, front of the upper storey, the tan block
REAR_E = 3.8  # the shop row next door begins here
LINTEL, FLOOR, PIER, TOP, TALL = 3.5, 4.5, 5.75, 9.6, 12
SHOP, DOOR = (W + .84, W + 5.48), (W + 6.32, W + 7.44)  # the two openings


def block(m, x0, x1, y0, y1, low, high, color, top=None):
    m.box((x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, low, high, color, top)


def storey(m, x0, x1, y0, y1, high, wall):
    """A block with a parapet and a tan cap around its flat roof."""
    block(m, x0, x1, y0, y1, -1, high - .6, wall, ROOF)
    for a, b, c, d in ((x0, x1, y0, y0 + .3), (x0, x1, y1 - .3, y1), (x0, x0 + .3, y0, y1), (x1 - .3, x1, y0, y1)):
        block(m, a, b, c, d, high - .6, high - .2, wall)
        block(m, a, b, c - .1, d + .1, high - .2, high, CAP)  # flush at the sides, where the neighbors are


def draw(m, plain):
    storey(m, W, E, UPPER, REAR, TOP, BRICK)
    storey(m, W, REAR_E, REAR, BACK, TALL, STUCCO)  # its left and back sides are in no photo and stay plain

    # The ground floor in front, with its two deep openings, and the terrace on it.
    ring = [(W, F), (SHOP[0], F), (SHOP[0], DEEP), (SHOP[1], DEEP), (SHOP[1], F), (DOOR[0], F), (DOOR[0], DEEP), (DOOR[1], DEEP), (DOOR[1], F),
            (E, F), (E, UPPER), (W, UPPER)]
    m.prism(ring, -1, LINTEL, BRICK)
    block(m, W, E, F, UPPER, LINTEL, FLOOR, BRICK, PAVING)
    for a, b in (SHOP, DOOR):
        m.face([(a, F, LINTEL), (a, DEEP, LINTEL), (b, DEEP, LINTEL), (b, F, LINTEL)], CREAM)
        block(m, a, b, F, DEEP, -1, .12, PAVING)

    # Piers, the low walls between them, and the side walls of the terrace.
    piers = ((W, W + .95), (W + 3.78, W + 4.6), (W + 7.4, E))
    for a, b in piers:
        block(m, a, b, F, F + .6, FLOOR, PIER, BRICK)
        block(m, a - (.1 if a > W else 0), b + .1, F - .12, F + .7, PIER, PIER + .25, CAP)
    for a, b in ((piers[0][1], piers[1][0]), (piers[1][1], piers[2][0])):
        block(m, a, b, F, F + .35, FLOOR, FLOOR + .3, BRICK)
        block(m, a, b, F - .12, F + .45, FLOOR + .3, FLOOR + .45, SILL)
        if not plain:
            m.rod((a, F + .2, 5.75), (b, F + .2, 5.75), .05, FRAME, 4)
            for k in range(1, 4):
                x = a + (b - a) * k / 4
                m.rod((x, F + .2, FLOOR + .4), (x, F + .2, 5.75), .05, FRAME, 4)
    for a, b in ((W, W + .35), (E - .35, E)):
        block(m, a, b, F + .6, UPPER, FLOOR, PIER, BRICK)
    block(m, E - .45, E + .1, F + .7, UPPER, PIER, PIER + .25, CAP)

    # The upper front: on each side a pair of doors and a side window under transoms, the right half a mirror of the left.
    up = Wall(m, (W, UPPER), (E, UPPER))
    for flip in (False, True):
        def part(a, b, low, high, color, layer):
            if flip:
                a, b = up.long - b, up.long - a
            up.flat(a, b, low, high, color, layer)
        part(.45, 1.25, 5.8, 8.1, FRAME, 1)
        part(1.4, 3.45, FLOOR + .05, 8.1, FRAME, 1)
        part(.58, 1.12, 7.68, 7.98, GLASS, 2)
        part(1.53, 3.32, 7.68, 7.98, GLASS, 2)
        part(.58, 1.12, 5.95, 7.4, CURTAIN, 2)
        part(1.6, 2.25, 4.8, 7.2, CURTAIN, 2)
        part(2.6, 3.25, 4.8, 7.2, CURTAIN, 2)

    # The shop, in its opening.
    shop = Wall(m, (SHOP[0], DEEP), (SHOP[1], DEEP))
    shop.flat(0, shop.long, .12, LINTEL, FRAME, 1)
    if plain:
        shop.flat(.1, shop.long - .1, .4, 3.3, GLASS, 2)
    else:
        for k in range(3):
            shop.flat(.1 + k * 1.5, 1.45 + k * 1.5, 2.75, 3.35, GLASS, 2)
        shop.flat(.1, 1.1, .15, 2.45, WOOD, 2)
        shop.flat(.28, .92, .4, 2.25, GLASS, 3)
        shop.flat(1.25, 2.85, .45, 2.45, GLASS, 2)
        shop.flat(3, shop.long - .05, .45, 2.45, GLASS, 2)

    # The wooden door to the upstairs.
    door = Wall(m, (DOOR[0], DEEP), (DOOR[1], DEEP))
    door.flat(0, door.long, .12, LINTEL, WOOD, 1)
    door.flat(.12, door.long - .12, 2.65, 3.35, GLASS, 2)
    door.flat(.3, door.long - .3, .75, 2.1, GLASS, 2)

    # The openings' left walls, which the street sees. Their right walls are in no photo and stay brick.
    for x, color in ((SHOP[0], CREAM), (DOOR[0], GOLD)):
        m.panel((x, F + .1), (x, DEEP - .5), 1, LINTEL - .05, color, .15)

    # Gray blocks at the foot of the open side.
    Wall(m, (E, F), (E, -7)).flat(0, 9.9, -1, 1.5, BLOCK, 1)

    if not plain:
        front = Wall(m, (W, F), (E, F))
        for x in (.42, 7.87):  # lamps
            front.block(x - .14, x + .14, 2.3, 2.6, .25, FRAME)
        front.block(.25, .53, 3.85, 4.13, .18, "c8574e")  # the alarm bell
