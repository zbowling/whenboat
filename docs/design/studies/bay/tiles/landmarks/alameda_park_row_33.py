"""Shop with a red awning on Park Street. Known by:
- a low, wide front with a flat top, a little over the roof behind it
- a cream wall in a dark plum border
- a torn pale patch at the top of the wall, where a sign was
- a deep red awning with a dark scalloped edge, from side to side
- a dark glass front with a folding gate in the middle, between two grey-green piers
The front is on Park Street, at -y. Both sides and the back stand against other buildings, and no photo shows them, so they are plain."""
from landmarks.kit import Wall, GLASS

PLACE = (-122.242514, 37.765109)
TURN = 61.0
SITE = [(-6.8, 20.7), (6.8, 21.1), (6.8, -21.2), (-6.8, -20.2)]
MACHINES = [(0.2, -8.6, 1.0, 3.4, 6.5, 7.0), (2.8, -1.1, 1.1, 1.2, 6.2, 7.4)]
OUTLINE = [(-5.2, 19.3), (-5.2, -19.1), (5.4, -19.1), (5.4, 19.3)]
SLANT = (-.07, -19.1, 19.3)  # the street isn't square to the lot

CREAM, BORDER, SIDE, ROOF = "d3cfbf", "4c4453", "c9c4b8", "d4caca"
PALE, PINK = "ebeaf1", "e3d5cf"
RED, EDGE, UNDER = "942b3a", "3b373d", "5a2530"
PIER, TILE, BAR = "8b9c89", "2f3a38", "55656a"

W, E, S, N = -5.2, 5.4, -19.1, 19.3
LONG, MID = E - W, (W + E) / 2
STEP = 1.5  # where the roof drops toward the back
TOP, AWNING, LIP, HEM = 7.1, 4.2, 2.95, 2.6


def awning(m, w, plain):
    """Sloped red cloth with closed ends, and a dark edge that hangs from it."""
    a, b, out = 0, LONG, 1.1
    p = w.at
    m.face([p(a, LIP, out), p(b, LIP, out), p(b, AWNING, 0), p(a, AWNING, 0)], RED)
    m.face([p(a, LIP, .1), p(a, LIP, out), p(a, AWNING, 0)], RED)
    m.face([p(b, LIP, out), p(b, LIP, .1), p(b, AWNING, 0)], RED)
    m.face([p(a, LIP, .1), p(b, LIP, .1), p(b, LIP, out), p(a, LIP, out)], UNDER)
    m.face([p(a, HEM, out), p(b, HEM, out), p(b, LIP, out), p(a, LIP, out)], EDGE)
    if plain:
        return
    m.face([p(b, HEM, out - .05), p(a, HEM, out - .05), p(a, LIP, out - .05), p(b, LIP, out - .05)], EDGE)
    for x, way in ((a, 1), (b, -1)):
        q = [p(x, HEM, .1), p(x, HEM, out), p(x, LIP, out), p(x, LIP, .1)]
        m.face(q[::way], EDGE)
    n = 24  # scallops
    for k in range(n):
        u, wide = a + (b - a) * k / n, (b - a) / n
        m.face([p(u, HEM, out), p(u + wide * .3, HEM - .1, out), p(u + wide * .7, HEM - .1, out), p(u + wide, HEM, out)], EDGE)


def post(m, w, x0, x1, z0, z1, color):
    """A flat post or beam on the wall, its back open so that nothing lies in the wall's own plane."""
    ring = lambda z: [w.at(x0, z, 0), w.at(x0, z, .2), w.at(x1, z, .2), w.at(x1, z, 0)]
    low, high = ring(z0), ring(z1)
    for k in range(3):
        m.face([low[k], low[k + 1], high[k + 1], high[k]], color)
    m.face(high, color)
    m.face(low[::-1], color)


def patch(m, w, low, high, left, right):
    """What is left of the sign's paint: for each strip, how far down it reaches, with a torn lower edge."""
    at = lambda u: left + (right - left) * u
    for color, edge in (
            (PINK, [(.11, .16), (.17, .18)]),
            (PALE, [(.17, .22), (.19, .5), (.23, .44), (.25, .47), (.28, .36), (.36, .38), (.42, .31), (.48, .36), (.56, .29), (.62, .32), (.68, .24), (.8, .28)]),
            (PINK, [(.8, .19), (.88, .17), (.9, .12), (.99, .11)])):
        for (u, d), (v, e) in zip(edge, edge[1:]):
            m.face([w.at(at(u), high - (high - low) * d, .15), w.at(at(v), high - (high - low) * e, .15), w.at(at(v), high - .02, .15), w.at(at(u), high - .02, .15)], color)


def draw(m, plain):
    # The front half under a low ridge, and the lower back half.
    m.gable(MID, (S + .4 + STEP) / 2, LONG, STEP - S - .4, -1, 5.9, 6.75, SIDE, ROOF, over=0)
    m.gable(MID, (STEP + N) / 2, LONG, N - STEP, -1, 4.1, 5.5, SIDE, ROOF, over=0)
    m.box(MID, S + .2, LONG, .4, -1, TOP, CREAM, SIDE)
    for x in (W + .15, E - .15):
        m.box(x, (S + .4 + STEP) / 2, .3, STEP - S - .4, 5.9, TOP - .1, SIDE)

    w = Wall(m, (W, S), (E, S))
    left, right, high = .3, LONG - .4, TOP - .42
    post(m, w, 0, left, AWNING, high, BORDER)
    post(m, w, right, LONG, AWNING, high, BORDER)
    post(m, w, 0, LONG, high, TOP, BORDER)
    if plain:
        w.flat(left + (right - left) * .17, left + (right - left) * .8, high - .9, high, PALE)
    else:
        patch(m, w, AWNING, high, left, right)
    awning(m, w, plain)

    # Show windows at both ends, and a gate over the entrance between them.
    a, b = .45, LONG - .45
    w.flat(a, b, -.5, 3.6, TILE)
    if plain:
        w.flat(a + .1, b - .1, .5, 2.9, GLASS, 2)
    else:
        gate, end = a + 1.9, b - 2.2
        w.flat(a + .1, gate - .1, .5, 2.9, GLASS, 2)
        w.flat(end + .1, b - .1, .5, 2.9, GLASS, 2)
        mid = (gate + end) / 2
        w.flat(gate + .1, mid - .1, .25, 2.9, GLASS, 2)
        w.flat(mid + .1, end - .1, .25, 2.9, GLASS, 2)
        n = 9
        for k in range(n + 1):
            x = gate + (end - gate) * k / n
            thick = .08 if k in (0, n) else .06
            w.flat(x - thick, x + thick, .1, 2.9, BAR, 3)
        w.flat(gate + .1, end - .1, .15, .27, BAR, 3.9)
    post(m, w, 0, a, -1, HEM, PIER)
    post(m, w, b, LONG, -1, HEM, PIER)
