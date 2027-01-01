"""Alameda Medical Offices, once the post office: pale stone, three tall arched doorways with green doors set back behind them, six
steps and a ramp, a low hipped tile roof with wide eaves, a stone chimney, and a long side of six arched windows between pilasters.
A flagpole and a small sign stand in front. The front is on Central Avenue, at -y, and Park Avenue is at +x."""
import math

PLACE = (-122.241875, 37.764175)
TURN = 326.6
SITE = [(16.8, 21.4), (-17.6, 21.4), (-17.6, -27.5), (16.8, -27.5)]
MACHINES = [(1.1, -7.5, 3.5, 3.5, 11.3, 12.4), (-2.5, -6.0, 2.4, 4.3, 11.3, 13.2), (3.8, -2.9, 1.9, 1.5, 11.3, 12.4), (1.6, -1.0, 2.6, 4.7, 11.3, 12.5), (4.6, -0.1, 2.4, 1.5, 11.3, 12.3), (-2.5, -2.7, 2.1, 1.5, 11.3, 12.5), (4.4, 2.6, 2.1, 1.5, 11.3, 12.3), (-2.5, -0.4, 2.2, 1.5, 11.3, 12.4), (1.8, 2.8, 1.9, 1.5, 11.3, 12.3), (-1.9, 2.5, 2.4, 2.4, 11.3, 12.7)]
OUTLINE = [(14, 18.8), (-11.5, 18.8), (-11.5, -17), (14, -17)]

WALL, TRIM, SHADE, STEP = "d3cec2", "e4dfd3", "bdb7aa", "dad5c9"
TILE, EDGE, DECK = "b87a62", "6a4c40", "cbc6ba"
GLASS, SHOP, GREEN, DOOR, FRAME, IRON = "19455e", "19394e", "3f5a4e", "6e4a3c", "5b4a42", "5d5a56"

W, E, S, N = -11.5, 14, -17, 18.8
C, MID = (W + E) / 2, (S + N) / 2
FLOOR, EAVES, RIDGE = 1.45, 9.25, 11.8
PITCH, HALF, SPRING, DEEP = 3.45, 1.48, 5.5, 1.6  # the doorways
EAST, WEST, SOUTH = ((E, S), (E, N)), ((W, N), (W, S)), ((W, S), (E, S))


def along(wall, s, out=0):
    """A point s metres along a wall, moved out from it."""
    (ax, ay), (bx, by) = wall
    n = math.dist(*wall)
    dx, dy = (bx - ax) / n, (by - ay) / n
    return ax + dx * s + dy * out, ay + dy * s - dx * out


def flat(m, wall, s, wide, low, high, color, out, arch=0):
    m.panel(along(wall, s - wide / 2), along(wall, s + wide / 2), low, high, color, out, arch)


def ledge(m, wall, s, wide, low, high, out, color=TRIM):
    """A block standing out from a wall."""
    x, y = along(wall, s, out / 2)
    m.box(x, y, wide, out, low, high, color, turn=0 if wall is SOUTH else 90)


def window(m, wall, s, plain, low=2.15, high=4.45, wide=1.5):
    """An ordinary window in a stone frame."""
    if not plain:
        flat(m, wall, s, wide + .5, low - .2, high + .2, TRIM, .15)
        ledge(m, wall, s, wide + .5, low - .35, low - .15, .3)
    flat(m, wall, s, wide, low, high, FRAME, .3)
    flat(m, wall, s, wide - .24, low + .12, high - .12, GLASS, .45)
    if not plain:
        flat(m, wall, s, wide - .3, (low + high) / 2 - .08, (low + high) / 2 + .08, FRAME, .6)


def porch(m, plain):
    """The stone front of the three doorways, open behind, and the green doors at the back of it."""
    n, side = 4 if plain else 12, 5.3
    edge = C - side

    def pier(a, b):
        """A pier, and the wall over it up to a point at the eaves, where the walls over the arches meet. Returns that point."""
        x = a if a < C - 5 else b if b > C + 5 else (a + b) / 2
        m.face([(a, S, FLOOR), (b, S, FLOOR), (b, S, SPRING), (a, S, SPRING)], WALL)
        m.face([(a, S, SPRING), (b, S, SPRING), (x, S, EAVES)], WALL)
        return x

    for k in (-1, 0, 1):
        x = C + k * PITCH
        arc = [(x - HALF * math.cos(math.pi * i / n), SPRING + HALF * math.sin(math.pi * i / n)) for i in range(n + 1)]
        # The pier to the left, the wall over the arch, and the arch's own depth.
        left = pier(edge, x - HALF)
        right = C + side if k == 1 else x + PITCH / 2
        edge = x + HALF
        for (a, za), (b, zb) in zip(arc, arc[1:]):
            m.face([(a, S, za), (b, S, zb), (left if b < x + .01 else right, S, EAVES)], WALL)  # no narrow strips, which rounding tilts
            m.face([(a, S, za), (a, S + .7, za), (b, S + .7, zb), (b, S, zb)], SHADE)
            if not plain:  # the moulding
                p = [(x + (u - x) * g, SPRING + (z - SPRING) * g) for u, z, g in ((a, za, 1.02), (b, zb, 1.02), (b, zb, 1.2), (a, za, 1.2))]
                m.face([(u, S - .16, z) for u, z in p], TRIM)
        m.face([(left, S, EAVES), (x, S, SPRING + HALF), (right, S, EAVES)], WALL)
        for a, b in ((x - HALF, 1), (x + HALF, -1)):
            f = [(a, S, FLOOR), (a, S + .7, FLOOR), (a, S + .7, SPRING), (a, S, SPRING)]
            m.face(f if b < 0 else f[::-1], SHADE)
    pier(edge, C + side)
    m.box(C, S + DEEP / 2, 2 * side, DEEP, -1, FLOOR, STEP)

    back = ((C - side, S + DEEP), (C + side, S + DEEP))
    for k in (-1, 0, 1):
        s = side + k * PITCH
        flat(m, back, s, 2.9, FLOOR, 7, GREEN, .15, 1.45)
        flat(m, back, s, 2.5, 5.45, 6.8, GLASS, .3, 1.25)
        flat(m, back, s, 1.5, FLOOR + .1, 3.9, DOOR, .3)
        if plain:
            continue
        for d in (-.37, .37):
            flat(m, back, s + d, .46, FLOOR + .9, 3.6, SHOP, .45)
        flat(m, back, s, 1.5, 4.15, 4.6, "2f463d", .3)
        for d in (-.75, 0, .75):  # bars in the round window
            flat(m, back, s + d, .15, 5.45, 6.75 - abs(d) * .4, GREEN, .45)
        x = along(back, s)[0]
        m.face([(x - 1.25, S + DEEP - .32, 4.85), (x + 1.25, S + DEEP - .32, 4.85), (x, S + DEEP - .32, 5.4)], "55725f")
    if plain:
        return
    for k in (-1.5, -.5, .5, 1.5):  # round columns with capitals
        x = C + k * PITCH
        m.taper(x, S + .1, .32, .28, FLOOR, SPRING - .35, TRIM, 8)
        m.box(x, S + .05, .8, .75, SPRING - .35, SPRING, TRIM)
        m.box(x, S + .05, .8, .75, FLOOR, FLOOR + .25, TRIM)
    for k in (-.5, .5):  # roundels
        m.face([(x, S - .17, z) for x, _, z in [(C + k * PITCH + .36 * math.cos(t * math.pi / 5), 0, 7.35 + .36 * math.sin(t * math.pi / 5)) for t in range(10)]], SHADE)
    flat(m, SOUTH, C - W, 10.9, 7.95, 8.35, SHADE, .15)
    ledge(m, SOUTH, C - W, 11, 8.35, 8.6, .25)


def steps(m, plain):
    low = .25
    for k in range(1 if plain else 6):
        top = FLOOR - .2 * k
        m.prism([(C - 6 - .25 * k, S - .7 - .36 * k), (C + 6.3 + .25 * k, S - .7 - .36 * k), (C + 6.3 + .25 * k, S), (C - 6 - .25 * k, S)],
                -1 if k == 5 or plain else top - .2, top, STEP)


def rail(m, a, b, n):
    """A railing between two points, each (x, y, z of its foot)."""
    for h in (.25, 1):
        m.rod((a[0], a[1], a[2] + h), (b[0], b[1], b[2] + h), .07, IRON, 3)
    for k in range(n + 1):
        p = [a[i] + (b[i] - a[i]) * k / n for i in range(3)]
        m.rod(p, (p[0], p[1], p[2] + 1), .05, IRON, 3)


def ramp(m, plain):
    """Up from the pavement to the left, back at an angle, then along the front and onto the top step."""
    end = C - 1.9
    low, near, far, top = (C - 4.3, S - 7.8, .35), (C - 10.3, S - 7.8, .75), (W - 2, S - 2.6, 1), (end, S - 2.6, FLOOR)
    inner = [(C - 4.3, S - 6.3, .35), (C - 9.6, S - 6.3, .75), (W - .2, S - 1.1, 1), (end, S - 1.1, FLOOR)]
    outer = [low, near, far, top]
    for a, b, c, d in zip(outer, outer[1:], inner[1:], inner):
        high = [a, d, c, b]
        m.loft([(x, y, -1) for x, y, _ in high], high, STEP)
        m.face(high, SHADE)
    m.box(C - 1.95, S - 1.2, .3, 2.4, -1, FLOOR, STEP)
    if not plain:
        for side in (outer, inner[:3]):
            for a, b in zip(side, side[1:]):
                rail(m, a, b, round(math.dist(a, b) / .7))
        for x in (C - 1.3, C + 1.9):  # handrails on the steps
            a, b = (x, S - .6, FLOOR + .9), (x, S - 2.7, 1.3)
            m.rod(a, b, .07, IRON, 3)
            for x, y, z in (a, b):
                m.rod((x, y, 0), (x, y, z), .06, IRON, 3)


def front(m, plain):
    for d in (-9.35, 9.35):
        s = C - W + d
        window(m, SOUTH, s, plain)
        if plain:
            continue
        ledge(m, SOUTH, s, 2.7, 4.95, 5.2, .45)
        for e in (-.9, .9):
            ledge(m, SOUTH, s + e, .25, 4.65, 4.95, .35)
        flat(m, SOUTH, s, 2.2, 6.1, 7.35, TRIM, .15)
        flat(m, SOUTH, s, 1.85, 6.28, 7.17, WALL, .3)
        flat(m, SOUTH, s, 2.8, 7.75, 8.2, SHADE, .15)
    for d in (-6.75, 6.75):
        flat(m, SOUTH, C - W + d, .42, 2.6, 4.2, GLASS if plain else FRAME, .15)


def side(m, wall, plain, low=3.65):
    """Six arched windows between pilasters, a narrow one below each, and an ordinary window at each end."""
    long = math.dist(*wall)
    pitch = 4.4
    for s in (2.35, long - 2.35):
        if wall is EAST or s > long / 2:
            window(m, wall, s, plain)
    for k in range(6):
        s = long / 2 + (k - 2.5) * pitch
        sill = 5.1 if wall is WEST and s < 19 else low  # over the low wing's roof
        if not plain:
            flat(m, wall, s, 3.3, sill - .1, 7.75, TRIM, .15, 1.65)
            ledge(m, wall, s, 3.3, sill - .3, sill - .05, .35)
        flat(m, wall, s, 2.6, sill, 7.35, FRAME, .3, 1.3)
        flat(m, wall, s, 2.3, sill + .12, 7.2, GLASS, .45, 1.15)
        if not plain:
            flat(m, wall, s, 2.2, 5.55, 5.8, FRAME, .6)
            for d in (-.4, .4):
                flat(m, wall, s + d, .15, sill + .1, 7.0, FRAME, .6)
        if sill == low:
            flat(m, wall, s, .6, 1.95, 3.2, GLASS, .15)
    if plain:
        return
    for k in range(7):
        s = long / 2 + (k - 3) * pitch
        ledge(m, wall, s, .55, 4.85 if wall is WEST and s < 19 else 1.5, 7.75, .2, WALL)
        ledge(m, wall, s, .85, 7.75, 8.15, .45)
    flat(m, wall, long / 2, 6 * pitch + .8, 8.35, 8.6, SHADE, .15)


def draw(m, plain):
    notch = [(C + 5.3, S), (C + 5.3, S + DEEP), (C - 5.3, S + DEEP), (C - 5.3, S)]
    m.prism([(W, S), *notch[::-1], (E, S), (E, N), (W, N)], -1, EAVES, WALL)
    porch(m, plain)
    steps(m, plain)
    ramp(m, plain)
    front(m, plain)
    side(m, EAST, plain)
    side(m, WEST, plain)  # only its near end shows in a photo, and the rest follows the east side
    # No photo shows the back, so it is plain.
    if not plain:
        for wall in (SOUTH, EAST, WEST):  # the foot of the walls
            if wall is not SOUTH:
                long = math.dist(*wall)
                a = 19 if wall is WEST else 0
                ledge(m, wall, (a + long) / 2, long - a, -1, 1.5, .2, "cbc5b8")

    # The roof: a stone moulding, a dark soffit, tiles, and a level deck behind the ridge.
    ring = lambda d, z: [(W - d, S - d, z), (E + d, S - d, z), (E + d, N + d, z), (W - d, N + d, z)]
    if not plain:
        m.prism([p[:2] for p in ring(.35, 0)], 8.75, 9.05, TRIM)
    m.face(ring(1.25, 9.05)[::-1], EDGE)
    m.loft(ring(1.25, 9.05), ring(1.25, EAVES + .05), EDGE)
    m.loft(ring(1.25, EAVES + .05), ring(-6.1, RIDGE), TILE)
    m.loft(ring(-6.1, RIDGE), ring(-6.4, RIDGE), TILE)
    m.loft(ring(-6.4, RIDGE), ring(-6.4, 11.3), DECK)
    m.face(ring(-6.4, 11.3), DECK)
    if not plain:  # ridge tiles on the hips
        for a, b in zip(ring(1.2, EAVES + .1), ring(-6.1, RIDGE + .05)):
            m.rod(a, b, .14, "a56a54", 4)
        top = ring(-6.1, RIDGE + .05)
        for a, b in zip(top, top[1:] + top[:1]):
            m.rod(a, b, .14, "a56a54", 4)

    x, y = 7.75, 3.7  # the chimney
    m.box(x, y, 2, 2.4, 10, 14.1, WALL)
    m.box(x, y, 2.5, 2.9, 14.1, 14.4, TRIM)
    if not plain:
        for d in (-.55, .55):
            m.panel((x + 1, y + d - .25), (x + 1, y + d + .25), 13.1, 13.8, FRAME, .15)
            m.panel((x + d * .8 - .22, y - 1.2), (x + d * .8 + .22, y - 1.2), 13.1, 13.8, FRAME, .15)

    # The low wing on the west side, with a flat roof that reaches over.
    m.box(W - 2, 9.1, 4, 17.6, -1, 4.2, "cfc5b2")
    m.box(W - 2.3, 9.1, 4.6, 18.4, 4.2, 4.6, EDGE, DECK)

    m.rod((W + .7, S - 8, 0), (W + .7, S - 8, 12.2), .1, TRIM, 4 if plain else 6)
    m.box(W + .7, S - 8, 1, 1, -1, .5, STEP)
    if not plain:
        m.dome(W + .7, S - 8, .2, 12.2, 12.45, EDGE, 6, 2)

    x, y = C + 10.8, S - 4.6  # the sign, read from both sides
    m.box(x, y, .4, 1.8, -1, 2.85, "f0eee8")
    for a, b in (((x + .2, y - .9), (x + .2, y + .9)), ((x - .2, y + .9), (x - .2, y - .9))):
        m.panel(a, b, 2.3, 2.85, "a9b3ba", .15)
        m.panel(a, b, 1.25, 1.55, "b8404a", .15)
