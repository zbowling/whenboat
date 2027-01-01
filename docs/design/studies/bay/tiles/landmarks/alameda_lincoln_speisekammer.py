"""Speisekammer: a red one-story restaurant on Lincoln Avenue, known by
- its long low red front with a raised middle that carries a cream sign in a brown frame
- a limp flag on a pole at each end of the sign
- the dark awning along the whole front
- the terrace before it, with white posts and rails on a low brick wall, open at the gate
- the brick chimney on the right and the side wall's stepped top
The front is at -y. No photo shows the back, so it is plain."""
from landmarks.kit import Wall

PLACE = (-122.240183, 37.765959)
TURN = 146.4
SITE = [(-11.8, -24), (-11.8, 12.4), (-10.2, 12.4), (-10.2, 17.1), (10.4, 17.1), (10.4, 5.8), (11.2, 5.8), (11.2, -24)]
MACHINES = [(-7.0, 1.7, 2.9, 2.4, 5.3, 6.6), (-0.4, 3.8, 4.4, 0.8, 4.2, 4.8), (4.0, 3.6, 2.9, 1.0, 4.2, 4.9), (-1.1, -2.4, 2.8, 2.5, 5.1, 6.3), (-6.0, -6.6, 3.0, 1.5, 4.2, 5.1), (5.3, -2.5, 3.9, 2.4, 5.1, 6.1), (-3.1, -8.4, 1.1, 3.6, 4.2, 4.8), (-4.6, -9.9, 0.8, 3.6, 4.2, 5.0), (-0.3, -7.2, 2.5, 1.2, 4.2, 5.8), (-5.8, -13.4, 3.3, 0.7, 4.2, 5.0), (4.7, -8.0, 2.2, 2.9, 4.2, 5.3)]
OUTLINE = [(-10.6, -16), (9.4, -16), (9.4, 4.6), (7.9, 4.6), (7.9, 15.6), (-8.7, 15.6), (-8.7, 8.5), (-9.6, 8.5), (-9.6, 4.6), (-10.6, 4.6)]

RED, COPING, CREAM, ROOF = "b86f61", "9c5a4f", "dcc58c", "eadfdf"
BRICK, CAP, WHITE, FLOOR = "a3604d", "b98772", "ebe8e1", "a39c92"
AWNING, UNDER, FRAME, BOARD, INK = "626a68", "4c5352", "6b473d", "f0e2b0", "4a4038"
GLASS, TIMBER, BLOCKS, DOOR = "19394e", "5b6661", "a9b5b3", "6a4c42"

W, E, S, N = -10.6, 9.4, -16, 4.6  # the main block's walls
LEFT, RIGHT, EDGE = -10, 9.7, -22.5  # the terrace
GATE = (.9, 3.4)
DECK, LOW, HAND, HIGH = .6, 1.15, 2, 3.2


def bar(m, a, b, low, high, thick, color, top=None):
    """An upright wall or a rail between two places, along x or y."""
    m.box((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, abs(a[0] - b[0]) + thick, abs(a[1] - b[1]) + thick, low, high, color, top)


def flag(m, x, stripes):
    m.rod((x, S + .3, 4.6), (x, S + .3, 7.8), .07, WHITE, 4)
    for low, high, color in stripes:  # it hangs, so it is narrow
        m.box(x + .27, S + .3, .42, .15, low, high, color)


def terrace(m, plain):
    m.prism([(LEFT, EDGE), (RIGHT, EDGE), (RIGHT, S), (LEFT, S)], -1, DECK, FLOOR)
    runs = [((LEFT, EDGE), (GATE[0], EDGE)), ((GATE[1], EDGE), (RIGHT, EDGE)), ((LEFT, EDGE), (LEFT, -17.2)), ((RIGHT, EDGE), (RIGHT, -18.8))]
    for a, b in runs:
        bar(m, a, b, -1, LOW, .35, BRICK, CAP)
        bar(m, a, b, HIGH - .18, HIGH, .18, WHITE)
        if not plain:
            bar(m, a, b, HAND - .15, HAND, .15, WHITE)
    bar(m, (GATE[0], EDGE), (GATE[1], EDGE), HIGH - .18, HIGH, .18, WHITE)
    posts = [(x, EDGE) for x in (LEFT, -7.5, -4.9, -2.4, .1, 3.4, 5.9, RIGHT)] + [(LEFT, -20), (LEFT, -17.2), (RIGHT, -18.8)]
    for x, y in posts:
        m.box(x, y, .17, .17, LOW, HIGH - .18, WHITE)
    if plain:
        return
    for x, y in [(x, EDGE) for x in (-8.75, -6.2, -3.65, -1.15, 4.65, 7.8)] + [(LEFT, -21.5), (LEFT, -18.6), (RIGHT, -20.9)]:
        m.box(x, y, .15, .15, LOW, HAND - .15, WHITE)
    for x, y in ((LEFT, EDGE), (-4.9, EDGE), (GATE[0], EDGE), (GATE[1], EDGE), (RIGHT, EDGE), (LEFT, -17.2), (RIGHT, -18.8)):
        m.box(x, y, .6, .6, -1, LOW + .15, BRICK, CAP)
    m.box(sum(GATE) / 2, EDGE - .3, GATE[1] - GATE[0] - .6, .6, -1, .4, FLOOR)  # the step at the gate


def openings(m, front, left):
    """What is under the awning, and the left side's two windows. x0, x1 are metres from the wall's left end."""
    def paned(x0, x1, low, high, n, frame=TIMBER):
        front.flat(x0, x1, low, high, frame)
        wide = (x1 - x0) / n
        for k in range(n):
            a, b = x0 + k * wide + .15, x0 + (k + 1) * wide - .15
            front.flat(a, b, low + .15, high - .15, GLASS, 2)
            front.flat((a + b) / 2 - .06, (a + b) / 2 + .06, low + .15, high - .15, frame, 3)
            front.flat(a, b, (low + high) / 2 - .06, (low + high) / 2 + .06, frame, 3)
    paned(3.5, 6.7, 1, 2.9, 2)
    paned(11.2, 15.5, 1, 2.9, 3)
    for x0, x1, n in ((7.6, 9.8, 2), (16.2, 17.3, 1)):
        front.flat(x0, x1, DECK, 2.9, DOOR)
        for k in range(n):
            a = x0 + k * (x1 - x0) / n
            front.flat(a + .2, a + (x1 - x0) / n - .2, 1.3, 2.7, GLASS, 2)
    # The left side, whose wall runs from the back to the front: glass blocks by the corner, and a window in the cream part.
    at = lambda y: 4.6 - y
    left.flat(at(-12.7), at(-15.6), .8, 3.1, BLOCKS)
    for k in range(6):
        for r in range(4):
            a = at(-12.7) + .12 + k * .47
            left.flat(a, a + .32, .92 + r * .55, 1.32 + r * .55, "6f8288", 2)
    left.flat(at(-7), at(-8.4), 1.7, 3, DOOR, 2)
    left.flat(at(-7.15), at(-8.25), 1.85, 2.85, GLASS, 3)


def draw(m, plain):
    roof = 4.2
    m.prism([(W, S), (E, S), (E, N), (W, N)], -1, roof, RED, ROOF)
    m.prism([(-9.6, N - .1), (7.9, N - .1), (7.9, 8.5), (-9.6, 8.5)], -1, 4.3, RED, ROOF)
    m.prism([(-8.7, 8.4), (7.9, 8.4), (7.9, 15.6), (-8.7, 15.6)], -1, 3.7, RED, ROOF)
    m.box(2.6, -2.2, 13.2, 5.8, roof, 5.05, CREAM, ROOF)  # the roof's higher parts, from the scan
    m.box(-7, 1.7, 5.9, 5.3, roof, 5.3, CREAM, ROOF)
    # The parapet. On the right it goes up a step, then down again.
    for a, b, top in (((W, S), (E, S), 4.9), ((W, S), (W, N), 4.95), ((E, S), (E, -13), 4.95), ((E, -13), (E, 1.3), 5.35), ((E, 1.3), (E, N), 4.95)):
        x0, x1, y0, y1 = a[0], b[0], a[1], b[1]
        if y0 == y1:
            m.box((x0 + x1) / 2, S + .2, x1 - x0, .4, 4, top, RED, COPING)
        else:
            m.box(x0 + (.2 if x0 < 0 else -.2), (y0 + y1) / 2, .4, y1 - y0, 4, top, RED, COPING)
    # The cream part of the left side.
    m.box(W, -3.25, .3, 15.3, -1, 5.1, CREAM)
    # The raised middle with rounded shoulders, a little before the wall.
    y0, y1 = S - .15, S + .4
    shape = [(-3.7, 4), (3.7, 4), (3.7, 4.95), (3.45, 5.05), (3.25, 5.35), (-3.25, 5.35), (-3.45, 5.05), (-3.7, 4.95)]
    m.face([(x, y0, z) for x, z in shape], RED)
    m.face([(x, y1, z) for x, z in shape[::-1]], RED)
    for (a, p), (b, q) in zip(shape, shape[1:] + shape[:1]):
        m.face([(a, y0, p), (a, y1, p), (b, y1, q), (b, y0, q)], COPING)
    sign = Wall(m, (-3.2, y0), (3.2, y0))
    sign.block(0, 6.4, 3.85, 5.15, .15, FRAME)
    sign.flat(.2, 6.2, 4.05, 4.95, BOARD, 2)
    if plain:
        sign.flat(.7, 5.7, 4.3, 4.7, INK, 3)
    else:
        sign.words("SPEISEKAMMER", lambda u, v: sign.at(.1 + u, 4.13 + v, .45), 6.2, .74, INK)

    front = Wall(m, (-10.3, S), (E, S))
    left = Wall(m, (W, N), (W, S))
    front.awning({"color": AWNING, "out": 1.1}, 1.4, 19.5, 3.15, 3.8, plain)
    front.block(1.4, 19.5, 2.95, 3.16, 1.1, AWNING)
    if plain:
        front.flat(3.5, 17.3, 1, 2.9, GLASS)
    else:
        openings(m, front, left)
    terrace(m, plain)

    m.box(8.4, -2.7, .9, .9, 4, 7.3, BRICK)
    m.box(8.4, -2.7, .6, .6, 7.3, 7.6, UNDER)
    m.box(8.4, -2.7, 1, 1, 7.6, 7.75, UNDER)
    flag(m, -3.3, ((7, 7.6, "4f6285"), (6.7, 7, "b8504a"), (6.4, 6.7, WHITE), (6.1, 6.4, "b8504a")))
    flag(m, 3.2, ((7.1, 7.6, "3f3b3a"), (6.6, 7.1, "b8403a"), (6.1, 6.6, "e3b944")))
