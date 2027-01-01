"""The dining room beside Vietnam House: a long, low room of brown posts and glass under a flat canopy with a thin gray edge. The dark
underside slopes down to the door and is dotted with string lights, orange lamps and a yellow neon sign light the window, and planters
stand along the side on the parking lot. The front is on Park Street, at -y, and the A-frame's roof is at -x."""
from landmarks.kit import GLASS, Wall

PLACE = (-122.241424, 37.766250)
TURN = 63.1
SITE = [(-3.6, -8.8), (3.4, -8.8), (3.4, 7), (-3.6, 7)]
OUTLINE = [(2.3, 6.7), (-2.2, 6.7), (-2.3, -6.7), (2.3, -6.7)]

ROOF, EDGE, UNDER = "eadfdf", "a3a5a2", "4f4039"
WOOD, FRAME, RAIL, PIPE = "785a4b", "3f3a3b", "c4bdb4", "b4b2ad"
LIGHT, LAMP, YELLOW, VIOLET, BLUE = "f7e6b4", "f2a04c", "f2cf45", "e6dcf2", "5c94cf"
TAN, PLANTER, POT, LEAF, BLOOM = "c2a468", "8b7464", "b06a54", "72875a", "a2808e"

LEFT, RIGHT, FRONT, BACK = -1.5, 1.72, -7.1, 5.6  # the walls
OUT_E, OUT_S, OUT_N = 2.34, -7.9, 6.2  # the canopy's edges
HEAD, LOW, HIGH = 2.4, 3.02, 3.24  # the top of the glass, and the canopy


def bush(m, x, y, wide, deep, low, high, color):
    """A plant, wider in the middle than at its foot."""
    rings = [[(x + a * wide / 2 * k, y + b * deep / 2 * k, z) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
             for k, z in ((.7, low), (1, low + (high - low) * .45), (.45, high))]
    m.loft(rings[0], rings[1], color)
    m.loft(rings[1], rings[2], color)
    m.face(rings[2], color)


def entrance(m, plain):
    wall = Wall(m, (LEFT, FRONT), (RIGHT, FRONT))
    wall.flat(.2, 3.02, .02, HEAD + .08, FRAME)
    if plain:
        wall.flat(.35, 1.97, .3, 2.1, GLASS, 2)
        wall.flat(2.24, 2.95, 1.05, 2.1, GLASS, 2)
        return
    for a, b in ((.36, 1.08), (1.26, 1.97)):  # the two doors
        wall.flat(a, b, .28, 2.14, GLASS, 2)
    wall.flat(2.24, 2.95, 1.1, 2.14, GLASS, 2)
    wall.flat(2.24, 2.95, .45, .95, TAN, 2)
    wall.flat(2.3, 2.56, 1.45, 1.95, VIOLET, 3)
    wall.flat(2.355, 2.505, 1.52, 1.88, YELLOW, 4)
    wall.flat(2.64, 2.92, 1.62, 1.77, YELLOW, 3)
    wall.flat(2.7, 2.86, 1.77, 1.95, BLUE, 3)
    wall.block(0, .22, -1, HEAD + .1, .3, WOOD)
    wall.block(3, 3.22, -1, HEAD + .1, .3, WOOD)
    for x in (2.28, 2.59, 2.9):
        wall.block(x - .09, x + .09, 2.2, 2.42, .5, LAMP)
    for x, tall in ((-1.72, .42), (1.3, .38)):
        m.taper(x, FRONT - .55, .17, .23, -.3, tall, POT, 6)
        bush(m, x, FRONT - .55, .56, .5, tall, tall + .42, LEAF)


def side(m, plain):
    wall = Wall(m, (RIGHT, FRONT), (RIGHT, BACK))
    n = 10
    step = wall.long / n
    if plain:
        wall.flat(.2, wall.long - .2, .55, HEAD - .15, GLASS)
    else:
        for k in range(n):
            wall.flat(k * step + .14, (k + 1) * step - .14, .55, HEAD - .12, GLASS)
            wall.flat(k * step + .14, (k + 1) * step - .14, HEAD + .1, LOW - .02, UNDER)
            wall.flat((k + .5) * step - .08, (k + .5) * step + .08, 2.6, LOW - .02, PIPE, 2)  # strings of lights, unlit by day
        for k in range(n + 1):
            x = min(max(k * step, .1), wall.long - .1)
            wall.block(x - .09, x + .09, -1, LOW, .3, WOOD)
        wall.block(.19, wall.long - .19, HEAD - .1, HEAD + .06, .42, RAIL)
        m.rod((RIGHT + .2, FRONT - .2, -.2), (RIGHT + .2, FRONT - .2, 2.5), .08, PIPE)
        m.rod((RIGHT + .2, FRONT - .2, 2.45), (OUT_E - .1, FRONT + .5, LOW + .05), .08, PIPE)
    for k in range(5):
        y = FRONT + 1.3 + k * 2.5
        m.box(RIGHT + .68, y, .6, 2.25, -1, .42, PLANTER)
        if plain:
            m.box(RIGHT + .68, y, .5, 2, .42, .75, LEAF)
            continue
        for j, high in enumerate((.95, .75, .85)):
            bush(m, RIGHT + .68, y + (j - 1) * .7, .66, .68, .42, high + .1 * (k % 2), BLOOM if (j + k) % 3 == 1 else LEAF)


def canopy(m, plain):
    # Its left side runs into the A-frame's roof, and the front corner stops short of it.
    m.prism([(-3, OUT_S), (OUT_E, OUT_S), (OUT_E, OUT_N), (-3.5, OUT_N), (-3.5, FRONT), (-3, FRONT)], LOW, HIGH, EDGE, ROOF)
    # The dark underside over the door, sloping from the wall up to the canopy's edge.
    a, b, y0, y1, low = -2.3, RIGHT, FRONT, OUT_S + .15, HEAD + .1
    m.face([(a + .6, y0, low), (b, y0, low), (b + .3, y1, LOW), (a - .3, y1, LOW)][::-1], UNDER)
    m.face([(a + .6, y0, low), (b, y0, low), (b + .3, y1, LOW), (a - .3, y1, LOW)], UNDER)
    m.face([(b, y0, low), (b, y0, LOW), (b + .3, y1, LOW)][::-1], UNDER)
    m.face([(a + .6, y0, low), (a + .6, y0, LOW), (a - .3, y1, LOW)], UNDER)
    if plain:
        return
    for row, count in ((.28, 8), (.68, 9)):  # string lights
        y, z = y0 + (y1 - y0) * row - .2, low + (LOW - low) * row
        for k in range(count):
            x = -1.6 + 3.2 * (k + .5) / count
            m.panel((x - .075, y), (x + .075, y), z - .075, z + .075, LIGHT, 0)


def draw(m, plain):
    m.box((LEFT + RIGHT) / 2, (FRONT + BACK) / 2, RIGHT - LEFT, BACK - FRONT, -1, LOW, WOOD)
    # Between the room and the A-frame's sloping roof. No photo shows the back, so it stays plain.
    gap = [(-2.5, -1), (LEFT + .1, -1), (LEFT + .1, LOW), (-3.6, LOW), (-2.5, .95)]
    y0, y1 = FRONT + .3, BACK - .3
    m.face([(x, y0, z) for x, z in gap], UNDER)
    m.face([(x, y1, z) for x, z in gap][::-1], UNDER)
    entrance(m, plain)
    side(m, plain)
    canopy(m, plain)
