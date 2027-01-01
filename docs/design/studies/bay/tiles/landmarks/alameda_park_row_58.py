"""Park Street deco shops: a low pale gray row of four shop bays.

What people know it by: the stepped white deco finials standing over the parapet on every pier; two pale gray bands between white
ledges; blank white boards over the two left shops and dark transom windows over the two right ones; the green awning and the
striped one beside it. The front is on Park Street, at -y. No photo shows the back, so it stays plain."""
from landmarks.kit import Wall

PLACE = (-122.244223, 37.762878)
TURN = 61.1
SITE = [(-9.2, -8.6), (-9.2, 9.3), (9.2, 9.3), (9.2, -9.9)]
MACHINES = [(-2.5, -2.2, 4.5, 1.1, 5.6, 6.6), (-0.7, -4.9, 1.4, 0.9, 5.6, 7.1), (3.8, -3.0, 2.5, 2.5, 5.6, 6.6)]
OUTLINE = [(-7.7, -6.6), (7.7, -7.8), (7.7, 7.8), (-7.7, 7.8)]
SLANT = (-.078, -7.2, 7.8)

W, E, S, N = -7.7, 7.7, -7.2, 7.8
GRAY, WHITE, BOARD, ROOF = "b9beb9", "e9e8e3", "dcdcd6", "dfdfdf"
GLASS, FRAME, GREEN, DARK, CREAM = "19394e", "59605f", "3d6f5b", "4a4643", "ece5d6"
WOOD = "8f6c4d"
LEDGE, TOP, CREST = 4.3, 5.95, 6.4
# Each pier's middle and half its width, from the front's left end.
PIERS = [(.2, .2), (3.35, .17), (6.95, .23), (10.7, .17), (15.15, .25)]


def finial(w, x, half, whole, plain):
    """A pier's head: a round-topped shaft between lower steps, cut off at the building's ends. The piers inside a pair of shops start
    again over the upper ledge; the others run up `whole`."""
    low, top = (LEDGE, CREST) if whole else (5.3, CREST - .12)
    out = .4 if whole else .3
    w.block(x - half, x + half, low, top - .15, out, WHITE)
    w.block(x - half * .6, x + half * .6, top - .15, top, out, WHITE)
    if plain:
        return
    for a, b, high in ((0, .17, 5.98), (.17, .34, 5.75), (.34, .5, 5.52)):
        for way in (-1, 1):
            p, q = sorted((x + way * (half + a), x + way * (half + b)))
            if q > .05 and p < w.long - .05:
                w.block(p, q, 5.3, high, .2, WHITE)


def draw(m, plain):
    m.prism([(W, S), (E, S), (E, N), (W, N)], -1, 5.6, GRAY, ROOF)
    # The parapet: along the front, and lower along the sides.
    m.box((W + E) / 2, S + .15, E - W, .3, 5.5, TOP, GRAY)
    w = Wall(m, (W, S - .05), (E, S - .05))  # clear of the body, so that the piers' ends don't share its sides

    # The bays between the piers.
    for k, ((x0, h0), (x1, h1)) in enumerate(zip(PIERS, PIERS[1:])):
        a, b = x0 + h0, x1 - h1
        if k < 2:
            w.flat(a, b, 2.65, 3.9, BOARD, 1)
            if not plain:
                w.flat(a, b, 2.65, 2.8, WHITE, 2)
        else:
            w.flat(a, b, 3, 3.95, FRAME, 1)
            w.flat(a + .1, b - .1, 3.08, 3.87, GLASS, 2)
            for c in () if plain else (.42,) if k == 2 else (.22, .5, .72):
                w.flat(a + (b - a) * c - .05, a + (b - a) * c + .05, 3.08, 3.87, FRAME, 3)
        # Shop fronts: mostly hidden behind the parklet, so their doors' places are rough.
        w.shop({"frame": FRAME, "n": 3, "base": .45, "door": [(2,), (0,), (2,), (1,)][k]}, a, b, .1, 2.6, plain)
    if not plain:
        w.flat(12.1, 13.2, .3, 2.2, WOOD, 3)

    # The ledges and the piers.
    w.block(0, w.long, 4.25, 4.42, .22, WHITE)
    w.block(0, w.long, 5.16, 5.3, .22, WHITE)
    for k, (x, half) in enumerate(PIERS):
        w.block(x - half, x + half, -.6, LEDGE, .4, WHITE)
        finial(w, x, half, k % 2 == 0, plain)

    if not plain:
        for x in PIERS[1][0], PIERS[3][0]:  # vents in the lower band
            w.flat(x - .14, x + .14, 4.68, 4.96, DARK)

    # The awnings: green, then dark and cream stripes.
    w.awning({"color": GREEN, "out": 1}, 6.95, 10.5, 2.55, 3, plain)
    a, b = 10.9, 15.1
    n = 1 if plain else 15
    w.awning({"color": DARK, "out": 1}, a, b, 2.55, 3, plain)
    if plain:
        return
    step = (b - a) / n
    for k in range(0, n, 2):
        p, q = a + k * step, a + (k + 1) * step
        m.face([w.at(p, 2.73, 1.02), w.at(q, 2.73, 1.02), w.at(q, 3.18, .04), w.at(p, 3.18, .04)], CREAM)
    # The small white hanging sign, without its words.
    w.block(12.95, 13.1, 3.25, 3.95, .95, WHITE)
