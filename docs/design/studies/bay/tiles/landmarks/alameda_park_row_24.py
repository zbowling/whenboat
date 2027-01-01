"""Gas station shop on Park Street: a low flat box in gray metal panels. What it is known by: the blank front of upright panels with
dark joints, the one shop window under a deep blue band, two pale doors with dark openings over them, the pier between, and the long
blank left wall with a pale ledge. The front faces Park Street, at -y. The pump canopy beside it is another building on the map."""
from landmarks.kit import Wall

PLACE = (-122.241415, 37.766449)
TURN = 61.5
SITE = [(-6.0, -11.2), (-6.0, 11.1), (6.0, 11.2), (6.0, -11.1)]
MACHINES = [(2.3, -6.3, 0.7, 2.7, 4.2, 5.0), (1.9, -3.5, 1.4, 1.1, 4.2, 5.3), (-0.1, 7.5, 5.3, 1.1, 4.6, 6.6)]
MACHINES: list = [(2.3, -6.3, .7, 2.7, 4.2, 5), (1.9, -3.5, 1.4, 1.1, 4.2, 5.2)]  # without the tall one at the back, which no photo has
OUTLINE = [(-4.4, -9.7), (4.4, -9.7), (4.4, 9.7), (-4.4, 9.7)]

METAL, PALE, JOINT, FOOT, ROOF = "b9bab6", "c6c9cb", "91938f", "5f605c", "dfdfd4"
DOOR, DARK, GLASS, BLUE, SIGN, BOARD = "c3c8d0", "3b4043", "19394e", "2d4fa3", "6f9fcb", "dcdfe0"

W, E, S, N = -4.4, 4.4, -9.7, 9.7
ROOFTOP, TOP, BACK = 4.2, 4.6, 5.6  # the roof, its parapet, and where the roof steps up to the parapet's height


def front(m, plain):
    w = Wall(m, (W, S), (E, S))
    w.flat(5.15, 7.5, 1, 2.28, GLASS, 2)
    w.flat(5.15, 7.5, 2.28, 3.1, BLUE, 2)
    for x in (.2, 3.55):  # doors, the opening over each, and the panel above
        w.flat(x, x + .95, .05, 2.2, DOOR)
        w.flat(x, x + .95, 2.2, 2.66, DARK)
        if not plain:
            w.flat(x, x + .95, 2.66, TOP - .1, PALE)
            w.flat(x + .78, x + .9, .95, 1.2, DARK, 2)
    if plain:
        return
    w.flat(5.15, 7.5, .2, 1, PALE)
    w.flat(6.26, 6.4, 1, 2.28, BOARD, 3)
    w.block(4.58, 5.1, -.5, TOP - .05, .25, METAL)  # the pier
    w.block(8.35, 8.8, -.5, TOP - .05, .25, METAL)
    for x in (1.15, 2, 2.75, 3.42):
        w.flat(x, x + .12, .2, TOP - .1, JOINT)
    w.flat(6.26, 6.38, 3.1, TOP - .1, JOINT)
    w.flat(7.52, 7.64, .2, TOP - .1, JOINT)
    w.flat(2.14, 2.73, 1.5, 2.64, BOARD)
    w.flat(7.68, 8.3, 2.7, 3.55, SIGN)
    w.flat(7.68, 8.3, 2.45, 2.7, BOARD)
    w.flat(7.72, 8.26, 1, 2.3, JOINT)  # a vent
    for a, b in ((1.27, 3.55), (5.1, 8.35)):
        w.flat(a, b, 0, .2, FOOT)


def draw(m, plain):
    m.prism(OUTLINE, -1, ROOFTOP, METAL, ROOF)
    m.box(0, (BACK + N) / 2, E - W, N - BACK, ROOFTOP - .05, TOP, METAL, ROOF)
    for x in (W + .15, E - .15):
        m.box(x, (S + BACK) / 2, .3, BACK - S, ROOFTOP - .05, TOP, METAL, PALE)
    m.box(0, S + .15, E - W - .6, .3, ROOFTOP - .05, TOP, METAL, PALE)
    front(m, plain)

    left = Wall(m, (W, N), (W, S))
    left.block(1.9, 17.4, 1.85, 2.1, .25, BOARD)
    if not plain:
        left.block(17.5, 17.75, -.5, TOP - .05, .2, PALE)
        left.flat(18.1, 18.8, 2.4, 3.9, BOARD)  # meters and pipes in the corner
        left.flat(18.1, 18.8, 1.3, 2.2, DARK)
        left.flat(1.75, 1.87, 0, TOP - .1, JOINT)
    # The right wall is seen only at a sharp angle and the back not at all, so both stay plain.
