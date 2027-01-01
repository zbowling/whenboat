"""Q's Halal Chicken: a low dark-red restaurant at the edge of a parking lot. People know it by the striped awning over the whole front
with a dark red valance, the charcoal half-round sign over the door, dark windows behind a hedge, a tan roof edge, the small half-round
sign standing on the roof at the corner by the lot, and the two slanting flagpoles. The front is at -y, the lot at -x. The blue house
behind and the juice shop at +x are other buildings."""
import math

from landmarks.kit import Wall

PLACE = (-122.243876, 37.764505)
TURN = 151.7
SITE = [(-8.3, -6.4), (-8.3, 5.9), (8.3, 5.9), (8.3, -6.4)]
MACHINES = [(-1.8, 2.4, 1.4, 0.7, 4.1, 5.3), (3.3, 0.7, 3.4, 0.9, 4.1, 5.8)]
OUTLINE = [(-6.8, -4.4), (6.8, -4.4), (6.8, 4.4), (-6.8, 4.4)]

WALL, VALANCE, CREAM, EDGE, ROOF = "7b5853", "6e433f", "e3d6c9", "c0a694", "9f9f95"
POST, GLASS, CHARCOAL, EMBER, HEDGE = "5c413d", "19394e", "50545d", "b5674f", "52705a"
W, E, S, N = -6.8, 6.8, -4.4, 4.4
TOP = 4.1
LIP, LOW, HEM = -5.5, 2.85, 2.5  # the awning's front edge, and the valance's top and foot
DOOR = -.2  # the middle of the door and of the sign over it


def awning(m, plain):
    """Stripes from the wall down to the valance, which hangs along the front."""
    n = 1 if plain else 54
    for k in range(n):
        a, b = W + (E - W) * k / n, W + (E - W) * (k + 1) / n
        m.face([(a, LIP, LOW), (b, LIP, LOW), (b, S, 3.75), (a, S, 3.75)], "ab8d85" if plain else (CREAM, "8a5a55")[k % 2])
    m.face([(W, S, LOW), (E, S, LOW), (E, LIP, LOW), (W, LIP, LOW)], VALANCE)
    m.face([(W, S, LOW), (W, LIP, LOW), (W, S, 3.75)], VALANCE)
    m.face([(E, LIP, LOW), (E, S, LOW), (E, S, 3.75)], VALANCE)
    m.box(0, LIP, E - W, .16, HEM, LOW + .02, VALANCE)
    if not plain:  # the words on the valance are too small to draw: a light bar for each
        for a, b in ((-6.3, -4.9), (-4.6, -3.1), (-2.8, -1.6), (1.1, 2.6), (2.9, 3.9), (4.2, 5.2), (5.5, 6.5)):
            m.panel((a, LIP - .08), (b, LIP - .08), HEM + .09, HEM + .27, CREAM, .16)


def half_round(r, tall, n):
    return [(r * math.cos(math.pi * k / n), tall * math.sin(math.pi * k / n)) for k in range(n + 1)]


def door_sign(m, plain):
    """The charcoal half-round awning over the door."""
    y, spring = LIP - .25, 2.85
    shape = [(-1.02, HEM - .05), (1.02, HEM - .05)] + [(u, spring + v) for u, v in half_round(1.02, .98, 4 if plain else 10)]
    front, back = [(DOOR + u, y, z) for u, z in shape], [(DOOR + u, S, z) for u, z in shape]
    m.face(front, CHARCOAL)
    for k in range(len(shape)):
        j = (k + 1) % len(shape)
        m.face([front[k], back[k], back[j], front[j]], CHARCOAL)
    if not plain:
        m.face([(DOOR + u, y - .16, 3.3 + v) for u, v in ((-.2, -.15), (.2, -.15), (.27, .05), (.05, .35), (-.22, .1))], EMBER)
        m.panel((DOOR - .5, y), (DOOR + .5, y), 2.72, 2.9, CREAM, .16)


def roof_sign(m, plain):
    """The half-round sign on the roof, which faces the corner."""
    x, y, k = -5.8, .9, math.sqrt(.5)

    def spot(u, out, z):
        return (x + u * k - out * k, y - u * k - out * k, z)
    for r, out, color in ((.95, .15, "4c5878"), (.78, .31, CREAM), (.48, .47, EMBER))[:1 if plain else 3]:
        shape = [(u, TOP + .1 + v) for u, v in half_round(r, r, 4 if plain else 10)]
        m.face([spot(u, out, z) for u, z in shape], color)
        if out < .2:
            m.face([spot(u, -out, z) for u, z in shape][::-1], color)
            m.loft([spot(u, -out, z) for u, z in shape], [spot(u, out, z) for u, z in shape], color)


def draw(m, plain):
    m.prism(OUTLINE, -1, TOP - .25, WALL)
    m.prism([(W - .2, S - .3), (E, S - .3), (E, N), (W - .2, N)], TOP - .25, TOP, EDGE, ROOF)  # the tan roof edge

    front, side = Wall(m, (W, S), (E, S)), Wall(m, (W, N), (W, S))
    if plain:
        front.flat(.3, 12.8, .8, 2.75, GLASS)
        side.flat(4.4, 7.5, .3, 3.6, GLASS)
    else:
        front.flat(.15, 12.85, 0, 2.8, POST)
        for a, b in ((-6.5, -4.8), (-4.6, -3), (-2.8, -1.35), (.9, 2.3), (2.5, 4.1), (4.3, 5.85)):
            front.flat(a - W, b - W, .7, 2.7, GLASS, 2)
        front.flat(DOOR - .9 - W, DOOR + .9 - W, .05, 2.75, EDGE, 2)
        for a, b in ((-.78, -.08), (.08, .78)):
            front.flat(DOOR + a - W, DOOR + b - W, .2, 2.6, GLASS, 3)
        # The side on the lot has two tall panes, and is plain toward the back.
        side.flat(4.3, 7.6, .2, 3.7, EDGE)
        for a, b in ((4.45, 5.87), (6.03, 7.45)):
            side.flat(a, b, .35, 3.55, GLASS, 2)
    for a, b in ((-6.6, -1.5), (1.1, 5.9)):
        m.box((a + b) / 2, S - .8, b - a, .4, -.5, .8, HEDGE)

    awning(m, plain)
    door_sign(m, plain)
    roof_sign(m, plain)
    if not plain:
        for x in (-6.4, 6.4):
            m.rod((x, S, TOP - .02), (x, S - 1.8, TOP + 1.1), .05, "d3cdc4", 4)
