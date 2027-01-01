"""Salvation Army Family Store: a long pale stucco box on Park Street. Rubble stone with wide windows wraps the right corner under a thin
cream canopy, dark fins stand over beige panels on the left, and FAMILY STORE is written in red over the door. The front is at -y, and
the parking lot is at +x."""
import math
from landmarks.kit import Wall

PLACE = (-122.237419, 37.770140)
TURN = 236.0
SITE = [(-16.8, 21.7), (16.9, 21.7), (16.8, -21.7), (-16.9, -21.7)]
MACHINES = [(13.1, -17.3, 1.0, 1.7, 6.9, 8.9)]
MACHINES: list = []  # the photos show nothing over the corner; the other two are in draw
OUTLINE = [(-15.3, 20.2), (-15.4, -20.2), (15.3, -20.2), (15.4, 20.2)]

WALL, COPING, ROOF = "cbd4d3", "b3bcba", "b5b5b5"
STONE, STONES, CANOPY = "7f6a58", ("a58d75", "c6b59c", "665445", "94795f"), "ddd5c6"
PANEL, FIN, FRAME, GLASS = "cbc4b7", "4d4641", "e0dacb", "19394e"
RED, DARK, CREAM = "b8383c", "453f46", "efe8da"
LOW, TOP, HEAD = 6.9, 7.25, 3.3  # roof, front parapet, underside of the canopy
RETURN = 4.8  # how far the stone and canopy go round the corner


def chance(k):
    return (math.sin(k * 12.9898) * 43758.5453) % 1


def rubble(m, w, x0, x1, z0, z1, holes, out, seed):
    """Loose stones on the brown, none behind a window or door. The lower ones are paler."""
    wide, tall = .6, .4
    for r in range(int((z1 - z0) / tall)):
        for c in range(int((x1 - x0) / wide)):
            k = seed + r * 97 + c * 13
            x, z = x0 + (c + .5 * (r % 2)) * wide + .06, z0 + r * tall + .05
            long, high = .38 + .18 * chance(k), .24 + .1 * chance(k + 1)
            if chance(k + 2) < .08 or x + long > x1 or any(x < b and x + long > a and z < d and z + high > e for a, b, e, d in holes):
                continue
            pick = STONES[int(chance(k + 3) * 4)] if z > 1.4 else STONES[int(chance(k + 3) * 3)]
            lean = .1 * chance(k + 4)
            m.face([w.at(x + lean, z, out), w.at(x + long, z + lean / 2, out), w.at(x + long - lean, z + high, out), w.at(x, z + high - lean, out)], pick)


def window(w, x0, x1, z0, z1, panes, layer, plain):
    if plain:
        return w.flat(x0, x1, z0, z1, GLASS, layer)
    w.flat(x0, x1, z0, z1, FRAME, layer)
    wide = (x1 - x0) / panes
    for k in range(panes):
        w.flat(x0 + k * wide + .09, x0 + (k + 1) * wide - .09, z0 + .12, z1 - .12, GLASS, layer + 1)


def draw(m, plain):
    m.prism(OUTLINE, -1, LOW, WALL, ROOF)
    # The parapet stands a little higher along the front and round the right corner.
    m.box(-.05, -20, 30.7, .4, LOW - .1, TOP, WALL, COPING)
    m.box(15.1, -18.4, .4, 3.2, LOW - .1, TOP, WALL, COPING)
    m.machine(-6, 1.3, 1.5, 3.6, LOW, 7.6)
    m.machine(-7.1, -3.7, 1.1, 1, LOW, 7.7)

    front, side = Wall(m, OUTLINE[1], OUTLINE[2]), Wall(m, OUTLINE[2], OUTLINE[3])
    f = 15.4  # the front's x = 0 on its wall

    # Left: beige panels with two windows behind seven fins, on a stone foot.
    front.block(.2, 10.9, -1, .45, .3, STONE)
    front.flat(f - 13.3, f - 5.7, .45, 5.4, PANEL)
    for a, b in ((-13.2, -9.6), (-8.15, -5.8)):
        front.flat(f + a, f + b, 1.75, 3.4, GLASS, 2)
    for k in range(7):
        x = f - 13.3 + k * 1.267
        if plain:
            front.flat(x - .09, x + .09, .45, 6.1, FIN, 3)
        else:
            front.block(x - .08, x + .08, .45, 6.1, .5, FIN)

    # Right: stone, the door and three windows. The stone goes round the corner.
    near, far = side.at(0, 0, .15), side.at(RETURN, 0, .15)
    m.prism([(-4.5, -20.35), (near[0], -20.35), far[:2], (-4.5, far[1])], -1, HEAD + .1, STONE)
    wide = [(4.9, 7.2), (8.5, 10.4), (11, 13.4)]
    for a, b in wide:
        window(front, f + a, f + b, 1.5, 3.1, 2, 2, plain)
    window(side, 1.1, 3.5, 1.45, 3.05, 2, 2, plain)
    door = (f - 1.4, f + 1.6)
    if plain:
        front.flat(*door, .05, 3.15, GLASS, 2)
    else:
        front.flat(*door, .05, 3.15, FRAME, 2)
        for a, b in ((.1, .85), (1, 2), (2.15, 2.9)):
            front.flat(door[0] + a, door[0] + b, .2, 2.2, GLASS, 3)
            front.flat(door[0] + a, door[0] + b, 2.35, 3.05, GLASS, 3)
        rubble(m, front, 10.95, front.long - .05, 0, HEAD, [(f + a, f + b, 1.5, 3.1) for a, b in wide] + [(*door, 0, 3.2)], .3, 1)
        rubble(m, side, .05, RETURN - .05, 0, HEAD, [(1.1, 3.5, 1.45, 3.05)], .3, 5000)
        rubble(m, front, .25, 10.85, .02, .45, [], .45, 9000)

    # The canopy, an L round the corner, seen from below too.
    for p in ([(-4.9, -20.9), (15.95, -20.9), (15.95, -20.1), (-4.9, -20.1)],
              [(15.2, -20.1), (15.95, -20.1), (15.95, -20.2 + RETURN), (15.2, -20.2 + RETURN)]):
        m.prism(p, HEAD, HEAD + .38, CANOPY)
        m.face([(*q, HEAD) for q in p[::-1]], CANOPY)

    # The side on the parking lot. Farther back than its last window no photo shows it, so it stays plain.
    for a, b, panes in ((-11, -8.8, 2), (-7.5, -5.2, 2), (-1.3, 2.9, 4), (4.1, 5.3, 1), (9.7, 10.9, 1)):
        window(side, a + 20.2, b + 20.2, 1.25, 2.8, panes, 1, plain)
    side.flat(6.9, 7.8, 0, 2.05, DARK)

    # Signs. The script "& Boutique" is too fine to draw, so FAMILY STORE takes its room too.
    if plain:
        front.flat(f - 4.5, f + 4.2, 5, 5.8, RED)
    else:
        for text, x, long in (("FAMILY", f - 4.7, 4.7), ("STORE", f + .5, 3.9)):
            front.words(text, lambda u, v, x=x: front.at(x + u, 4.9 + v, .15), long, 1, RED)
    side.flat(2.3, 6.8, 5.2, 6.2, DARK)
    if not plain:
        side.words("THRIFT", lambda u, v: side.at(2.35 + u, 5.2 + v, .3), 4.4, 1, CREAM)
    # The red shield beside it.
    m.face([side.at(x, z, .15) for x, z in ((1.6, 5), (2.15, 5.4), (2.15, 6.3), (1.05, 6.3), (1.05, 5.4))], RED)


# The left wall touches its neighbor and no photo shows the back, so both stay plain.
