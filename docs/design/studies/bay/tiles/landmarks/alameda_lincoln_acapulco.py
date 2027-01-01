"""Acapulco restaurant: yellow stucco on two floors, a steep red tile edge around the roof on the street and the parking lot, a dark arched
entrance under a curved green sign, a diamond-shaped iron ornament, a gray tiled base, and three doors under small tiled hoods along the
parking lot, with a blue patch between the last two. The front is at -y and the parking lot at +x."""
import math

from landmarks.kit import GLASS, Wall

PLACE = (-122.248054, 37.769341)
TURN = 151.6
SITE = [(-9.9, 2.6), (-9.9, 13.3), (1.8, 13.3), (1.8, 12.5), (9.9, 12.5), (9.9, -12.5), (-5.4, -12.5), (-5.4, 2.6)]
MACHINES = [(3.1, -5.7, 2.3, 7.4, 6.0, 6.8)]
OUTLINE = [(-8.4, 4.1), (-3.9, 4.1), (-3.9, -11.0), (7.9, -11.0), (8.4, 11.0), (1.5, 11.0), (1.5, 9.8), (-8.4, 9.8)]

WALL, ROOF, TILE, RIB = "e6c069", "dfdfdf", "b65c46", "c8705a"
BASE, EDGE, SIGN, GREEN = "8f93a6", "4b5272", "9db8ab", "7f998f"
RED, DARK, WOOD, BLUE, BOARD, IRON, FRAME, BAR = "a4504c", "45424a", "94693f", "8499c6", "dfe3e2", "4a4543", "8f5a4a", "8b959b"

W, E, OUT, S, N = -4.2, 7.5, 8.3, -11.2, 11.5  # OUT is the parking lot's wall from STEP back, which stands before the front part's
STEP, NOOK = -2.9, -4.9
EAVES, CREST, DECK = 5.45, 6.95, 6.05


def tiles(m, a, b, plain, mitre=(0, 0)):
    """The steep tile edge over a wall from a to b, leaning back as it rises. `mitre` lengthens its ends around a corner."""
    w = Wall(m, a, b)
    low, high = .6, .15
    p = lambda x, z, o: w.at(x, z, o)
    s = [(-mitre[0] * o, w.long + mitre[1] * o) for o in (low, high)]
    m.face([p(s[0][0], EAVES, low), p(s[0][1], EAVES, low), p(s[1][1], CREST, high), p(s[1][0], CREST, high)], TILE)
    m.face([p(s[0][0], EAVES, 0), p(s[0][1], EAVES, 0), p(s[0][1], EAVES, low), p(s[0][0], EAVES, low)], WALL)
    m.face([p(s[1][0], CREST, high), p(s[1][1], CREST, high), p(w.long, CREST, -.3), p(0, CREST, -.3)], RIB)
    m.face([p(w.long, DECK - .2, -.3), p(0, DECK - .2, -.3), p(0, CREST, -.3), p(w.long, CREST, -.3)], WALL)
    if not mitre[0]:
        m.face([p(0, EAVES, 0), p(0, EAVES, low), p(0, CREST, high), p(0, CREST, -.3), p(0, EAVES, -.3)], WALL)
    if not mitre[1]:
        m.face([p(w.long, EAVES, low), p(w.long, EAVES, 0), p(w.long, EAVES, -.3), p(w.long, CREST, -.3), p(w.long, CREST, high)], WALL)
    if plain:
        return
    n = round(w.long / .55)
    for k in range(n):
        x, r = (k + .5) * w.long / n, .13
        foot, top = [p(x - r, EAVES, low), p(x, EAVES, low + .17), p(x + r, EAVES, low)], [p(x - r, CREST, high), p(x, CREST, high + .17), p(x + r, CREST, high)]
        m.face([foot[0], foot[1], top[1], top[0]], RIB)
        m.face([foot[1], foot[2], top[2], top[1]], RIB)
        m.face(foot[::-1], RIB)


def window(w, x0, x1, z0, z1, plain, frame=FRAME, arch=0):
    if plain:
        return w.flat(x0, x1, z0, z1, GLASS)
    w.windows({"frame": frame, "arch": arch}, x0, x1, z0, z1, plain)
    w.flat((x0 + x1) / 2 - .05, (x0 + x1) / 2 + .05, z0 + .1, z1 - .15, BAR, 3)


def hood(m, w, x0, x1, door, color, plain):
    """A door under a small tiled roof on two curved side walls."""
    w.flat(*door, .15, 2.25, RED)
    eaves, top, out = 2.7, 3.2, 1.1
    w.tiles({"color": TILE, "out": out + .15}, x0 - .15, x1 + .15, eaves, top, plain)
    if plain:
        return
    w.block(x0, x1, eaves - .2, eaves - .02, out, WALL)
    for x, inner in ((x0, 1), (x1 - .2, 0)):
        side = [(0, .9), (.2, 1.25), (.35, 1.75), (.65, 2.2), (out, 2.5), (0, 2.5)]
        for at, way in ((x, -1), (x + .2, 1)):
            f = [w.at(at, z, o) for o, z in side]
            m_color = color if x == x0 else WALL
            m.face(f if way > 0 else f[::-1], m_color)
        for (o0, z0), (o1, z1) in zip(side[:4], side[1:5]):
            m.face([w.at(x, z0, o0), w.at(x + .2, z0, o0), w.at(x + .2, z1, o1), w.at(x, z1, o1)], color if x == x0 else WALL)
    n = 4
    for k in range(n):  # the rows of tiles
        x = x0 + (k + .5) * (x1 - x0) / n
        a, b, r = out + .15, .05, .12
        for p, q in ((-r, 0), (0, r)):
            up = lambda d: .15 if d == 0 else 0
            m.face([w.at(x + p, eaves + up(p), a), w.at(x + q, eaves + up(q), a), w.at(x + q, top + up(q), b), w.at(x + p, top + up(p), b)], RIB)


def front(m, plain):
    w = Wall(m, (W, S), (E, S))
    x = lambda v: v - W
    w.flat(0, w.long, -.5, .85, BASE)
    w.flat(x(-3.6), x(-2.85), 0, 2.15, RED, 2)
    for a, b in ((-2.95, -1.7), (-.15, 1.05), (2.1, 3.35)):
        window(w, x(a), x(b), 3.7, 5.05, plain)
    # The window with the green surround.
    if not plain:
        w.flat(x(-2.4), x(-.1), 1.2, 2.85, GREEN)
        w.flat(x(-2.5), x(0), 2.6, 2.95, GREEN, 2)
    w.flat(x(-2.1), x(-.4), 1.45, 2.5, GLASS, 2)
    # The entrance.
    c = x(2.5)
    if not plain:
        w.flat(0, w.long, .85, .97, EDGE)
        w.flat(c - 1.6, c + 1.6, 0, 2.6, BASE, 2, 1.6)
    w.flat(c - 1.35, c + 1.35, 0, 2.35, DARK, 3, 1.35)
    if not plain:
        w.flat(c - .75, c + .45, .1, 2, WOOD, 4)
        w.flat(c - .2, c - .08, .1, 2, DARK, 5)
    # The sign over the arch, plain since its letters are too small to draw.
    mid, r0, r1, n = .65, 2.13, 2.75, 3 if plain else 8
    angle = [math.radians(-44 + 88 * k / n) for k in range(n + 1)]
    spot = lambda r, t, o: w.at(c + r * math.sin(t), mid + r * math.cos(t), o)
    for s, t in zip(angle, angle[1:]):
        m.face([spot(r0, s, .5), spot(r0, t, .5), spot(r1, t, .5), spot(r1, s, .5)], SIGN)
        if not plain:
            m.face([spot(r1, s, .5), spot(r1, t, .5), spot(r1, t, 0), spot(r1, s, 0)], GREEN)
            m.face([spot(r0, s, 0), spot(r0, t, 0), spot(r0, t, .5), spot(r0, s, .5)], GREEN)
    if not plain:
        m.face([spot(r0, angle[0], 0), spot(r0, angle[0], .5), spot(r1, angle[0], .5), spot(r1, angle[0], 0)], GREEN)
        m.face([spot(r0, angle[-1], .5), spot(r0, angle[-1], 0), spot(r1, angle[-1], 0), spot(r1, angle[-1], .5)], GREEN)
    # The iron ornament: a diamond with lobes.
    d, z = x(5.9), 2
    m.face([w.at(d + u, z + v, .15) for u, v in ((0, -.75), (.25, -.45), (.45, -.4), (.42, -.22), (.65, 0), (.42, .22), (.45, .4), (.25, .45), (0, .75), (-.25, .45), (-.45, .4), (-.42, .22), (-.65, 0), (-.42, -.22), (-.45, -.4), (-.25, -.45))], IRON)
    if not plain:
        m.face([w.at(d + u, z + v, .3) for u, v in ((0, -.22), (.2, 0), (0, .22), (-.2, 0))], GREEN)
        for a, b in ((W, W + .5), (E - .5, E)):  # the upper floor stands out a little at the corners
            w.block(x(a), x(b), 2.7, EAVES, .2, WALL)
        for s in (-.7, 4.7, 5.5):  # lamps
            w.block(x(s), x(s) + .2, 3.1, 3.4, .25, IRON)


def side(m, plain):
    """The wall along the parking lot."""
    w = Wall(m, (E, S), (E, STEP))
    y = lambda v: v - S
    for a, b in ((-10.8, -9.7), (-8.8, -7.35), (-4.75, -3.35)):
        window(w, y(a), y(b), 3.75, 5.0, plain)
    window(w, y(-8.5), y(-7.2), .8, 2.2, plain, arch=.3)
    w.block(y(-8.5), y(-6.8), 2.65, 3.35, .25, BOARD)
    if not plain:
        window(Wall(m, (E - .8, NOOK), (E - .8, STEP)), .15, 1.1, 1.2, 2.1, plain, BOARD)
        for s in (-9.35, -6):
            w.block(y(s), y(s) + .22, 4.5, 5, .25, IRON)
        m.panel((E + .15, STEP), (E + .55, STEP), 3.8, 5.1, GLASS, .15)

    w = Wall(m, (OUT, STEP), (OUT, N))
    y = lambda v: v - STEP
    for a, b in ((-2.5, -1.8), (3.1, 4.3), (8.2, 9.3)):
        window(w, y(a), y(b), 3.85 if a < 0 else 4.1, 5.05, plain)
    w.flat(y(5), y(9.7), 0, 3.85, BLUE)
    for a, b, door, color in ((-2.35, -.3, (-1.9, -.8), WALL), (2.3, 4.6, (3, 4.05), WALL), (9.5, 11.3, (9.95, 10.9), BLUE)):
        hood(m, w, y(a), y(b), [y(v) for v in door], color, plain)
    if not plain:
        for s in (1.2, 10.5):
            w.block(y(s), y(s) + .22, 4.5, 5, .25, IRON)


def draw(m, plain):
    # The front part, with a nook under its upper floor beside the step.
    m.prism([(W, S), (E, S), (E, NOOK), (E - .8, NOOK), (E - .8, STEP), (W, STEP)], -1, 3.45, WALL)
    m.prism([(W, S), (E, S), (E, STEP), (W, STEP)], 3.45, DECK, WALL, ROOF)
    m.face([(E - .8, NOOK, 3.44), (E - .8, STEP, 3.44), (E, STEP, 3.44), (E, NOOK, 3.44)], WALL)
    m.prism([(W, STEP), (OUT, STEP), (OUT, N), (1.2, N), (1.2, 4.3), (W, 4.3)], -1, DECK, WALL, ROOF)
    # The wing at the back left. No photo shows it, so it is plain.
    m.prism([(-8.5, 4.5), (1.2, 4.3), (1.2, 12.3), (-8.5, 12.9)], -1, 5.85, WALL, ROOF)
    m.box(-3.6, 8.2, 9.4, 4.2, 5.7, 6.55, WALL, ROOF)
    # The roof rises from the parking lot's side to a low ridge.
    a, b = -.5, N - .35
    m.face([(1.2, a, 6.6), (6.5, a, DECK), (6.5, b, DECK), (1.2, b, 6.6)], ROOF)
    m.face([(1.2, b, DECK - .2), (1.2, a, DECK - .2), (1.2, a, 6.6), (1.2, b, 6.6)], WALL)
    m.face([(1.2, a, DECK), (6.5, a, DECK), (1.2, a, 6.6)], WALL)
    m.face([(6.5, b, DECK), (1.2, b, DECK), (1.2, b, 6.6)], WALL)

    tiles(m, (W, S), (E, S), plain, (0, 1))
    tiles(m, (E, S), (E, STEP), plain, (1, 0))
    tiles(m, (OUT, STEP), (OUT, N), plain)
    m.box(W + .15, (S + STEP) / 2 + 1, .3, STEP - S + 2, DECK - .2, CREST - .05, WALL)  # the plain parapet over the neighbor
    front(m, plain)
    side(m, plain)
