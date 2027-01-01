"""A one-storey corner shop on Park Street in Alameda: three yellow arched shop windows on the front at -y and a fourth round the corner on the
lane at +x, dark brick laid in chevrons above with cream quatrefoils and dark green finials, and a long plain side wall half pink, half pale blue."""
import math

from landmarks.kit import Wall

PLACE = (-122.241563, 37.766100)
TURN = 61.1
SITE = [(7.2, -13.2), (-7.2, -12.6), (-7.2, 12.2), (-1.8, 12.2), (-1.8, 15), (7.2, 15)]
MACHINES = [(1.9, 8.1, 3.8, 1.7, 6.0, 8.0)]
MACHINES: list = []  # the scan has only the parapet there
OUTLINE = [(5.7, -10.7), (5.7, 10.7), (-5.7, 10.7), (-5.7, -10.0)]
SLANT = (-.0614, -10.35, 10.7)

BRICK, DARK, YELLOW, CREAM, GREEN = "7a523b", "60402f", "dfbd72", "ead7a6", "3f5048"
MARBLE, PINK, BLUE, GREY, ROOF = "4b524e", "b08c8a", "b3bcd6", "939ca3", "dfdfdf"
GLASS, BAR, ORANGE, SQUARE, PURPLE, PALE = "19394e", "5b6b66", "dd7434", "45438f", "a566a2", "f0e6d6"

W, E, S, N = -5.7, 5.7, -10.35, 10.7
BAY = 4.2  # how far the brick and the arches go round the corner
IN = .45  # how far the shop windows stand back
HEAD, BAND, ROOFTOP, TOP = 4.05, 4.35, 6, 6.6
FRONT, SIDE = [.3, 3.9, 7.4, 11.1], [.3, 3.9]  # the middles of the piers


def shell(m):
    """The walls, set back under the brick where the shop windows are, and the roof behind its parapet."""
    y = S + BAY
    low = [(W, S + IN), (E - IN, S + IN), (E - IN, y), (E, y), (E, N), (W, N)]
    for (a, b), color in zip(zip(low, low[1:] + low[:1]), (MARBLE, MARBLE, YELLOW, PINK, PINK, PINK)):
        m.face([(*a, -1), (*b, -1), (*b, HEAD), (*a, HEAD)], color)
    high = [(W, S), (E, S), (E, y), (E, N), (W, N), (W, S)]
    for a, b, color in zip(high, high[1:], (BRICK, BRICK, PINK, PINK, PINK)):
        m.face([(*a, HEAD), (*b, HEAD), (*b, TOP), (*a, TOP)], color)
    m.face([(W, S + IN, HEAD), (E, S + IN, HEAD), (E, S, HEAD), (W, S, HEAD)], YELLOW)
    m.face([(E - IN, y, HEAD), (E, y, HEAD), (E, S + IN, HEAD), (E - IN, S + IN, HEAD)], YELLOW)
    ring = lambda d, z: [(W + d, S + d, z), (E - d, S + d, z), (E - d, N - d, z), (W + d, N - d, z)]
    m.loft(ring(0, TOP), ring(.35, TOP), CREAM)
    m.loft(ring(.35, TOP), ring(.35, ROOFTOP), ROOF)
    m.face(ring(.35, ROOFTOP), ROOF)
    m.box(2.3, 12.5, 6.6, 3.6, -1, 3.2, PINK, ROOF)  # the low part at the back


def lunette(m, w, x0, x1, low, spring, rise, color, out, plain):
    """A pane or frame with a round head."""
    n, middle, half = 6 if plain else 14, (x0 + x1) / 2, (x1 - x0) / 2
    m.face([w.at(x0, low, out), w.at(x1, low, out)]
           + [w.at(middle + half * math.cos(math.pi * k / n), spring + rise * math.sin(math.pi * k / n), out) for k in range(n + 1)], color)


def shopfront(m, w, x0, x1, plain, door=None, bars=()):
    """One arched bay between two piers: marble at the foot, a window, a beam and a lunette."""
    lunette(m, w, x0, x1, .62, 2.75, 1.27, YELLOW, -.28, plain)
    w.flat(x0 + .1, x1 - .1, .7, 2.43, GLASS, out=-.11)
    lunette(m, w, x0 + .2, x1 - .2, 2.74, 2.75, 1.06, GLASS, -.11, plain)
    if plain:
        return
    w.flat(x0, x1, 2.66, 2.78, GREEN, out=.06)
    for s in bars:
        w.flat(s - .06, s + .06, .7, 2.43, BAR, out=.06)
    middle, half = (x0 + x1) / 2, (x1 - x0) / 2 - .2
    for k in (-.6, -.2, .2, .6):
        w.flat(middle + k * half - .05, middle + k * half + .05, 2.78, 2.75 + 1.06 * math.sqrt(1 - k * k) - .06, BAR, out=.06)
    if door:
        a, b = door
        w.flat(a, b, 0, .7, YELLOW, out=.06)
        for s in (a, b - .13):
            w.flat(s, s + .13, .7, 2.2, YELLOW, out=.06)
        w.flat(a + .13, b - .13, 2.07, 2.2, YELLOW, out=.06)


def stripe(m, w, x0, z0, x1, z1):
    """A slanting course of dark bricks."""
    if x1 < x0:
        x0, z0, x1, z1 = x1, z1, x0, z0
    m.face([w.at(x0, z0 - .1, .17), w.at(x1, z1 - .1, .17), w.at(x1, z1 + .1, .17), w.at(x0, z0 + .1, .17)], DARK)


def brickwork(m, w, piers, plain):
    """The quatrefoil over the middle of each bay with chevrons round it, and a finial over each pier."""
    for a, b in zip(piers, piers[1:]):
        x, z = (a + b) / 2, 5.37
        w.flat(x - .32, x + .32, z - .17, z + .17, CREAM, out=.17)
        if plain:
            continue
        w.flat(x - .17, x + .17, z + .17, z + .32, CREAM, out=.17)
        w.flat(x - .17, x + .17, z - .32, z - .17, CREAM, out=.17)
        m.face([w.at(x + u, z + v, .34) for u, v in ((0, -.2), (.2, 0), (0, .2), (-.2, 0))], GREEN)
        for side in (-1, 1):
            stripe(m, w, x, 4.9, x + side * .5, 4.47)
            stripe(m, w, x + side * .46, 5.13, x + side * 1.2, 4.49)
            stripe(m, w, x + side * .46, 5.6, x + side * 1, 6.05)
    for x in piers:
        w.flat(x - .22, x + .22, 4.75, 5.3, CREAM, out=.17)
        if plain:
            continue
        w.flat(x - .13, x + .13, 5.3, 5.5, CREAM, out=.17)
        w.block(x - .2, x + .2, BAND, 4.55, .34, GREEN)
        w.block(x - .07, x + .07, 4.55, 5.3, .34, GREEN)
        w.block(x - .14, x + .14, 4.75, 4.87, .4, GREEN)
        w.block(x - .14, x + .14, 5.03, 5.13, .4, GREEN)
        if w.at(x, 0, 0)[0] > E - .7 and w.at(x, 0, 0)[1] < S + .7:
            continue  # the corner has one block for both walls
        m.loft(*([w.at(u, z, o) for u, o in ((x - .17, .4), (x + .17, .4), (x + .17, .1), (x - .17, .1))] for z in (6.2, TOP + .12)), GREEN)
        m.face([w.at(u, TOP + .12, o) for u, o in ((x - .17, .4), (x + .17, .4), (x + .17, -.2), (x - .17, -.2))], GREEN)


def sign(m, plain):
    """The orange sign that hangs out over the sidewalk. Its name is too fine for letters, so it is a pale line beside the blue square."""
    x, near, far, low, high = FRONT[2] + W - .1, S - .35, S - 1.85, 4.55, 5.8
    m.box(x, (near + far) / 2, .24, near - far, low, high, ORANGE)
    if plain:
        return
    m.rod((x, S, 5.6), (x, near, 5.6), .05, GREEN, 3)
    for side in (-1, 1):
        u = x + side * .27
        # The blue square is at the left end, so near the wall on one side and at the street on the other.
        for a, b, z0, z1, color in ((.1, .6, 5.05, 5.6, SQUARE), (.65, 1.4, 5.2, 5.45, PALE)):
            p, q = (far + a, far + b) if side > 0 else (near - a, near - b)
            m.face([(u, p, z0), (u, q, z0), (u, q, z1), (u, p, z1)], color)


def draw(m, plain):
    shell(m)
    front, side = Wall(m, (W, S), (E, S)), Wall(m, (E, S), (E, N))
    for w, piers, end in ((front, FRONT, front.long), (side, SIDE, BAY)):
        for k, (a, b) in enumerate(zip(piers, piers[1:])):
            last = w is front and k == 2
            bars = ((a + b) / 2,) if w is side else (a + 2.75,) if k == 0 else (a + 2.5,) if last else ()
            shopfront(m, w, a + .21, b - .21, plain, (a + .6, a + 1.55) if last else None, bars)
        for x in piers:
            # Posts from the back of the shop windows out past the brick.
            p = lambda z: [w.at(s, z, o) for s, o in ((max(0, x - .23), .25), (min(end, x + .23), .25), (min(end, x + .23), -IN), (max(0, x - .23), -IN))]
            m.loft(p(-1), p(HEAD), YELLOW)
            if not plain:
                w.block(x - .25, x + .25, 2.64, 2.8, .42, GREEN)
        w.block(0, end, HEAD, BAND, .3, CREAM)
        brickwork(m, w, piers, plain)
        w.block(0, w.long, 6.3, TOP + .02, .2, CREAM)
    m.box(E, S, .6, .6, HEAD, BAND, CREAM)
    m.box(E - .1, S + .1, .5, .5, -1, HEAD, YELLOW)
    # The corner's block: its two outer sides, and all of it above the parapet.
    a, b, c = (E - .19, S - .39), (E + .39, S - .39), (E + .39, S + .19)
    for p, q in ((a, b), (b, c)):
        m.face([(*p, 6.2), (*q, 6.2), (*q, TOP + .03), (*p, TOP + .03)], GREEN)
    m.box(E + .1, S - .1, .58, .58, TOP + .03, TOP + .14, GREEN)
    if not plain:
        front.flat(.56, 3.64, 2.38, 2.95, PURPLE, out=.34)
    sign(m, plain)

    # The side wall: pale blue below, pink left bare above, and a grey patch.
    long = side.long
    side.flat(BAY + .05, 8.5, -.5, 3.45, BLUE)
    side.flat(8.5, 11, -.5, 2.35, BLUE)
    side.flat(11, 16.4, -.5, .5, BLUE)
    side.flat(11, 16.4, .5, 2.35, GREY)
    side.flat(16.4, long, -.5, 3.95, BLUE)
    Wall(m, (5.6, 10.7), (5.6, 14.3)).flat(0, 3.6, -.5, 2.9, BLUE)
    for a, b, low, high in ((5.5, 6.8, 2.45, 4.1), (8.75, 10, 2.45, 4.05), (11.5, 12.75, 2.5, 4.05), (16.6, 18.1, 2.6, 5.2)):
        side.flat(a, b, low, high, YELLOW, 2)
        side.flat(a + .3, b - .3, low + .22, high - .25, GLASS, 3)
        if not plain:
            side.block(a - .1, b + .1, low - .12, low + .05, .5, PALE)
            side.block(a - .1, b + .1, high - .08, high + .1, .5, YELLOW)
    # No photo shows the back, so it stays plain.
